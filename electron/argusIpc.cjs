const {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  safeStorage
} = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const { fileURLToPath } = require('url');

const ARGUS_CHECKOUT_ENDPOINT =
  'https://createarguscheckoutsession-gi3v637hra-uc.a.run.app';
const ARGUS_LICENSE_STATUS_ENDPOINT =
  'https://checkarguslicensestatus-gi3v637hra-uc.a.run.app';
const ARGUS_BULLETINS_ENDPOINT =
  'https://aetheltech-lab.github.io/Aetheltech_Portal/bulletins.json';
const ALPACA_STATUSPAGE_ENDPOINT =
  'https://status.alpaca.markets/api/v2/summary.json';
const ARGUS_BULLETINS_CACHE_TTL_MS = 5 * 60 * 1000;
const ALPACA_CALENDAR_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let alpacaCalendarCache = { fetchedAtMs: 0, items: [] };
const ARGUS_ADVISORY_ALLOWED_HOSTS = new Set([
  'aetheltech-lab.github.io',
  'ftmo.com',
  'www.ftmo.com',
  'nyse.com',
  'www.nyse.com',
  'cmegroup.com',
  'www.cmegroup.com',
  'exclusivemarkets.com',
  'www.exclusivemarkets.com',
  'roboforex.com',
  'www.roboforex.com',
  'vantagemarkets.com',
  'www.vantagemarkets.com',
  'icmarkets.com',
  'www.icmarkets.com',
  'pepperstone.com',
  'www.pepperstone.com',
  'exness.com',
  'www.exness.com',
  'tickmill.com',
  'www.tickmill.com',
  'alpaca.markets',
  'status.alpaca.markets',
  'kraken.com',
  'www.kraken.com',
  'status.kraken.com'
]);
const MIN_STRIPE_CHARGE_CENTS_EUR = 100;
let bulletinsMemoryCache = { fetchedAtMs: 0, payload: null };

const activeEngineChildren = new Set();
const engineTaskQueue = [];
let engineTaskRunning = false;
let priorityTaskPendingCount = 0;
const pendingEngineDedupeKeys = new Set();
let argusHandlersRegistered = false;

/**
 * Dedicated storage folder for ARGUS vault, guard config, and SQLite ledger.
 * Stored under Electron's userData so the encrypted vault always pairs 1-to-1
 * with this app's Local State safeStorage master key and stays isolated from
 * legacy standalone installs.
 */
function getArgusDataDir() {
  const isStandaloneArgus =
    typeof app.getName === 'function' && app.getName() === 'argus-command';
  const dir = isStandaloneArgus
    ? app.getPath('userData')
    : path.join(app.getPath('userData'), 'argus-command');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    // Ignore directory creation errors
  }
  return dir;
}

function getArgusEngineTempDir() {
  const dir = path.join(getArgusDataDir(), 'engine-tmp');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    // Ignore directory creation errors
  }
  return dir;
}

function cleanupStaleEngineTempDirs(forceAll = false) {
  if (!forceAll && activeEngineChildren.size > 0) return;
  const dir = getArgusEngineTempDir();
  try {
    const entries = fs.readdirSync(dir);
    const cutoffMs = Date.now() - 2 * 60 * 1000;
    for (const name of entries) {
      if (!name.startsWith('_MEI')) continue;
      const fullPath = path.join(dir, name);
      try {
        const stat = fs.statSync(fullPath);
        if (forceAll || stat.mtimeMs < cutoffMs) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // Folder may still be locked by an exiting process; retry next cycle
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function killProcessTree(child) {
  return new Promise((resolve) => {
    if (!child || !child.pid) {
      resolve();
      return;
    }
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    const pid = child.pid;
    let done = false;
    const finishKill = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const safetyTimer = setTimeout(finishKill, 3000);
    child.once('exit', () => {
      clearTimeout(safetyTimer);
      finishKill();
    });
    try {
      if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        });
        killer.once('close', () => {
          clearTimeout(safetyTimer);
          finishKill();
        });
        killer.once('error', () => {
          try {
            child.kill();
          } catch {
            // Ignore fallback kill errors
          }
          clearTimeout(safetyTimer);
          finishKill();
        });
      } else {
        child.kill('SIGKILL');
        clearTimeout(safetyTimer);
        finishKill();
      }
    } catch {
      try {
        child.kill();
      } catch {
        // Ignore fallback kill errors
      }
      clearTimeout(safetyTimer);
      finishKill();
    }
  });
}

function shutdownArgusEngineProcesses() {
  engineTaskQueue.length = 0;
  priorityTaskPendingCount = 0;
  pendingEngineDedupeKeys.clear();
  for (const child of activeEngineChildren) {
    killProcessTree(child);
  }
  activeEngineChildren.clear();
}

function drainEngineQueue() {
  if (engineTaskRunning || engineTaskQueue.length === 0) return;
  const job = engineTaskQueue.shift();
  engineTaskRunning = true;

  Promise.resolve()
    .then(() => job.run())
    .then(
      (result) => {
        if (job.dedupeKey) pendingEngineDedupeKeys.delete(job.dedupeKey);
        if (job.priority) {
          priorityTaskPendingCount = Math.max(0, priorityTaskPendingCount - 1);
        }
        engineTaskRunning = false;
        job.resolve(result);
        drainEngineQueue();
      },
      (err) => {
        if (job.dedupeKey) pendingEngineDedupeKeys.delete(job.dedupeKey);
        if (job.priority) {
          priorityTaskPendingCount = Math.max(0, priorityTaskPendingCount - 1);
        }
        engineTaskRunning = false;
        job.resolve({
          success: false,
          error: err?.message || 'Unexpected ARGUS engine queue error.'
        });
        drainEngineQueue();
      }
    );
}

function enqueueEngineTask({ dedupeKey = null, priority = false, run }) {
  if (!priority && priorityTaskPendingCount > 0) {
    return Promise.resolve({
      success: true,
      skipped: true,
      reason: 'ENGINE_BUSY_SKIPPED'
    });
  }
  if (dedupeKey && pendingEngineDedupeKeys.has(dedupeKey)) {
    return Promise.resolve({
      success: true,
      skipped: true,
      reason: 'ENGINE_BUSY_SKIPPED'
    });
  }
  if (dedupeKey) {
    pendingEngineDedupeKeys.add(dedupeKey);
  }
  if (priority) {
    priorityTaskPendingCount += 1;
  }
  return new Promise((resolve) => {
    const job = { dedupeKey, priority: Boolean(priority), run, resolve };
    if (priority) {
      engineTaskQueue.unshift(job);
    } else {
      engineTaskQueue.push(job);
    }
    drainEngineQueue();
  });
}

function resolveArgusEnginePath() {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'argus_engine', 'argus_engine.exe'),
        path.join(process.resourcesPath, 'argus_engine.exe')
      ]
    : [
        path.join(PROJECT_ROOT, 'build', 'python', 'argus_engine', 'argus_engine.exe'),
        path.join(PROJECT_ROOT, 'build', 'python', 'argus_engine.exe')
      ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

// =========================================================
// IPC RATE LIMITING & INPUT SANITIZATION
// =========================================================

const ipcRateBuckets = new Map();

function checkIpcRateLimit(channel, maxRequests = 30, windowMs = 10000) {
  const now = Date.now();
  const bucket = ipcRateBuckets.get(channel) || [];
  const active = bucket.filter((ts) => now - ts < windowMs);
  if (active.length >= maxRequests) {
    ipcRateBuckets.set(channel, active);
    return false;
  }
  active.push(now);
  ipcRateBuckets.set(channel, active);
  return true;
}

function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed);
}

const CANONICAL_IPC_PAIR_ALIASES = Object.freeze({
  XAUUSD: 'XAU/USD',
  GOLD: 'XAU/USD',
  PAXGUSD: 'XAU/USD',
  PAXGUSDT: 'XAU/USD',
  XAGUSD: 'XAG/USD',
  SILVER: 'XAG/USD',
  WTIUSD: 'WTI/USD',
  XTIUSD: 'WTI/USD',
  USOIL: 'WTI/USD',
  USOUSD: 'WTI/USD',
  WTI: 'WTI/USD',
  EURUSD: 'EUR/USD',
  GBPUSD: 'GBP/USD',
  USDJPY: 'USD/JPY',
  USDCHF: 'USD/CHF',
  AUDUSD: 'AUD/USD',
  NZDUSD: 'NZD/USD',
  BTCUSD: 'BTC/USD',
  XBTUSD: 'BTC/USD',
  BTCUSDT: 'BTC/USD',
  ETHUSD: 'ETH/USD',
  ETHUSDT: 'ETH/USD',
  SOLUSD: 'SOL/USD',
  SOLUSDT: 'SOL/USD',
  BNBUSD: 'BNB/USD',
  BNBUSDT: 'BNB/USD',
  XRPUSD: 'XRP/USD',
  XRPUSDT: 'XRP/USD',
  DOGEUSD: 'DOGE/USD',
  DOGEUSDT: 'DOGE/USD',
  AVAXUSD: 'AVAX/USD',
  AVAXUSDT: 'AVAX/USD',
  LINKUSD: 'LINK/USD',
  LINKUSDT: 'LINK/USD',
  SUIUSD: 'SUI/USD',
  SUIUSDT: 'SUI/USD',
  ADAUSD: 'ADA/USD',
  ADAUSDT: 'ADA/USD',
  AAVEUSD: 'AAVE/USD',
  AAVEUSDT: 'AAVE/USD',
  NEARUSD: 'NEAR/USD',
  NEARUSDT: 'NEAR/USD',
  TONUSD: 'TON/USD',
  TONUSDT: 'TON/USD'
});

function normalizeIpcArgusSymbol(rawSymbol) {
  if (typeof rawSymbol !== 'string') return '';
  let cleaned = rawSymbol
    .replace(/\([^)]*\)/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 40);
  if (!cleaned) return '';
  if (cleaned.includes(':')) {
    cleaned = cleaned.split(':').pop().trim();
  }
  cleaned = cleaned
    .replace(/(\.CASH|\.PRO|\.ECN|\.RAW|\.STD|-STD|-ECN|\.NYSE|\.NAS|\.US|_I|\.I|\.E|\.M|\.R|\.A|\.S|\.C|[+#])+$/g, '')
    .trim();
  if (/^[A-Z0-9]{2,6}[_-][A-Z0-9]{3,4}$/.test(cleaned)) {
    cleaned = cleaned.replace(/[_-]/, '/');
  }
  const compact = cleaned.replace(/[^A-Z0-9]/g, '');
  if (CANONICAL_IPC_PAIR_ALIASES[compact]) {
    return CANONICAL_IPC_PAIR_ALIASES[compact];
  }
  if (
    (compact.endsWith('USD') || compact.endsWith('EUR')) &&
    compact.length >= 6 &&
    compact.length <= 7 &&
    !cleaned.includes('/')
  ) {
    cleaned = `${compact.slice(0, -3)}/${compact.slice(-3)}`;
  }
  return /^[A-Z0-9][A-Z0-9._-]{0,14}(\/[A-Z0-9]{1,10})?$/.test(cleaned)
    ? cleaned
    : '';
}

function buildSanitizedEngineEnv(overrides = {}) {
  const allowedHostKeys = [
    'SYSTEMROOT',
    'SystemRoot',
    'WINDIR',
    'windir',
    'COMSPEC',
    'PATHEXT',
    'PATH',
    'Path',
    'APPDATA',
    'LOCALAPPDATA',
    'USERPROFILE',
    'HOMEDRIVE',
    'HOMEPATH',
    'PROGRAMFILES',
    'PROGRAMFILES(X86)',
    'PROGRAMW6432',
    'COMMONPROGRAMFILES',
    'TEMP',
    'TMP',
    'NUMBER_OF_PROCESSORS',
    'PROCESSOR_ARCHITECTURE',
    'OS'
  ];

  const cleanEnv = {};
  for (const key of allowedHostKeys) {
    if (process.env[key] !== undefined) {
      cleanEnv[key] = process.env[key];
    }
  }

  return {
    ...cleanEnv,
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
    MT5_LOGIN: '',
    MT5_PASSWORD: '',
    MT5_SERVER: '',
    ...overrides
  };
}

function httpsJsonRequest(
  urlString,
  { method = 'GET', body = null, timeoutMs = 15000, extraHeaders = {} } = {}
) {
  return new Promise((resolve, reject) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(urlString);
    } catch {
      reject(new Error('Invalid endpoint URL.'));
      return;
    }

    if (parsedUrl.protocol !== 'https:') {
      reject(new Error('Only HTTPS endpoints are permitted.'));
      return;
    }

    const payloadBuffer =
      body !== null
        ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
        : null;

    const headers = {
      Accept: 'application/json',
      'User-Agent': 'ArgusTradingPlatform-Desktop/1.3.1',
      'X-Argus-Client': 'ARGUS_COMMAND_DESKTOP_V1',
      ...(extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {})
    };

    if (payloadBuffer) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(payloadBuffer.length);
    }

    const req = https.request(
      {
        protocol: parsedUrl.protocol,
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 443,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        method,
        headers,
        timeout: timeoutMs
      },
      (res) => {
        const chunks = [];
        let totalBytes = 0;

        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > 256 * 1024) {
            req.destroy(new Error('Response exceeded maximum allowed size.'));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = rawText ? JSON.parse(rawText) : {};
          } catch {
            parsed = null;
          }

          if (res.statusCode >= 200 && res.statusCode < 300 && parsed) {
            resolve(parsed);
            return;
          }

          const errMessage =
            (parsed && (parsed.error || parsed.message)) ||
            `Server returned HTTP ${res.statusCode || 'unknown'}.`;
          reject(new Error(errMessage));
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Cloud billing endpoint timed out.'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (payloadBuffer) {
      req.write(payloadBuffer);
    }
    req.end();
  });
}

// =========================================================
// RENDERER ORIGIN VALIDATION & STANDALONE MULTI-WINDOW HOST
// =========================================================

function isAllowedRendererUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);

    if (parsed.username || parsed.password) {
      return false;
    }

    if (parsed.protocol === 'file:') {
      const actualPath = path
        .resolve(fileURLToPath(parsed))
        .replace(/\.asar\.unpacked([\\/])/i, '.asar$1');
      const appRoot =
        typeof app?.getAppPath === 'function' ? app.getAppPath() : PROJECT_ROOT;
      const rootDirs = Array.from(
        new Set([
          path.resolve(PROJECT_ROOT),
          path.resolve(appRoot)
        ])
      );
      const expectedCandidates = [];
      for (const rootDir of rootDirs) {
        const cleanRoot = rootDir.replace(/\.asar\.unpacked([\\/]|$)/i, '.asar$1');
        expectedCandidates.push(
          path.resolve(path.join(cleanRoot, 'dist', 'index.html')),
          path.resolve(path.join(cleanRoot, 'frontend-dist', 'index.html'))
        );
      }

      return expectedCandidates.some((expectedPath) =>
        process.platform === 'win32'
          ? actualPath.toLowerCase() === expectedPath.toLowerCase()
          : actualPath === expectedPath
      );
    }

    if (!app.isPackaged) {
      const host = parsed.hostname.toLowerCase();
      return (
        parsed.protocol === 'http:' &&
        (host === 'localhost' || host === '127.0.0.1') &&
        (parsed.port === '5173' || parsed.port === '5174') &&
        (parsed.pathname === '/' || parsed.pathname === '/index.html')
      );
    }

    return false;
  } catch {
    return false;
  }
}

function isTrustedRenderer(event, channelName = 'argus-ipc') {
  if (!event?.senderFrame) {
    console.warn(`[ARGUS_IPC_WARN] Rejected IPC call on "${channelName}": missing senderFrame.`);
    return false;
  }
  if (event.senderFrame !== event.sender?.mainFrame) {
    console.warn(
      `[ARGUS_IPC_WARN] Rejected IPC call on "${channelName}": subframe origin "${event.senderFrame.url || 'unknown'}".`
    );
    return false;
  }

  const senderUrl = event.senderFrame.url || '';
  const allowed = isAllowedRendererUrl(senderUrl);
  if (!allowed) {
    console.warn(
      `[ARGUS_IPC_WARN] Rejected IPC call on "${channelName}": untrusted renderer URL "${senderUrl}".`
    );
  }
  return allowed;
}

function resolveArgusPreloadPath() {
  const candidates = [
    path.join(PROJECT_ROOT, 'argusPreload.cjs'),
    path.join(PROJECT_ROOT, 'preload.cjs')
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function resolveArgusHtmlEntry() {
  const nexusDist = path.join(PROJECT_ROOT, 'dist', 'index.html');
  const standaloneDist = path.join(PROJECT_ROOT, 'frontend-dist', 'index.html');
  if (fs.existsSync(nexusDist)) return { path: nexusDist, isNexus: true };
  return { path: standaloneDist, isNexus: false };
}

function createArgusStandaloneWindow() {
  const iconCandidate = fs.existsSync(path.join(PROJECT_ROOT, 'public', 'nexus-icon.ico'))
    ? path.join(PROJECT_ROOT, 'public', 'nexus-icon.ico')
    : path.join(PROJECT_ROOT, 'icon.ico');
  const isStandaloneArgus =
    typeof app.getName === 'function' && app.getName() === 'argus-command';
  const entry = resolveArgusHtmlEntry();

  const argusWindow = new BrowserWindow({
    title: isStandaloneArgus ? 'ARGUS TRADING PLATFORM' : 'ARGUS TRADING PLATFORM — NEXUS AI',
    width: 1440,
    height: 900,
    backgroundColor: '#09090b',
    transparent: false,
    frame: true,
    alwaysOnTop: false,
    autoHideMenuBar: true,
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    webPreferences: {
      preload: resolveArgusPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false
    }
  });

  argusWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedRendererUrl(targetUrl)) {
      event.preventDefault();
    }
  });

  argusWindow.webContents.setWindowOpenHandler(() => ({
    action: 'deny'
  }));

  argusWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  const loadOpts = entry.isNexus ? { hash: 'argus' } : undefined;
  if (app.isPackaged) {
    argusWindow.loadFile(entry.path, loadOpts);
  } else {
    const devUrl = entry.isNexus ? 'http://localhost:5173/#argus' : 'http://localhost:5174';
    argusWindow.loadURL(devUrl).catch(() => {
      if (fs.existsSync(entry.path)) {
        argusWindow.loadFile(entry.path, loadOpts);
      }
    });

    argusWindow.webContents.on(
      'did-fail-load',
      (_event, _errorCode, _errorDescription, validatedURL, isMainFrame) => {
        if (
          isMainFrame &&
          typeof validatedURL === 'string' &&
          (validatedURL.startsWith('http://localhost:5173') ||
            validatedURL.startsWith('http://localhost:5174')) &&
          fs.existsSync(entry.path)
        ) {
          argusWindow.loadFile(entry.path, loadOpts);
        }
      }
    );
  }

  return argusWindow;
}

// =========================================================
// SECURE BROKER VAULT
// =========================================================

const MT5_BROKER_PROVIDERS = new Set([
  'ROBOFOREX_MT5',
  'VANTAGE_MT5',
  'ICMARKETS_MT5',
  'PEPPERSTONE_MT5',
  'FTMO_MT5',
  'EXNESS_MT5',
  'TICKMILL_MT5',
  'EXCLUSIVEMARKETS_MT5'
]);

const BROKER_VAULT_PROVIDERS = new Set([
  ...MT5_BROKER_PROVIDERS,
  'ALPACA',
  'KRAKEN_SPOT',
  'LOCAL_SIMULATION'
]);

const BROKER_DISPLAY_NAMES = {
  ALPACA: 'Alpaca Markets',
  KRAKEN_SPOT: 'Kraken Spot (EU MiCA)',
  ROBOFOREX_MT5: 'RoboForex MT5 ECN',
  VANTAGE_MT5: 'Vantage Markets MT5',
  ICMARKETS_MT5: 'IC Markets MT5',
  PEPPERSTONE_MT5: 'Pepperstone MT5',
  FTMO_MT5: 'FTMO MT5',
  EXNESS_MT5: 'Exness MT5',
  TICKMILL_MT5: 'Tickmill MT5',
  EXCLUSIVEMARKETS_MT5: 'Exclusive Markets MT5',
  LOCAL_SIMULATION: 'Local Sandbox Simulation'
};

const MT5_DEFAULT_SERVERS = {
  ROBOFOREX_MT5: { PAPER: 'RoboForex-Demo', REAL: 'RoboForex-ECN' },
  VANTAGE_MT5: { PAPER: 'VantageInternational-Demo', REAL: 'VantageInternational-Live' },
  ICMARKETS_MT5: { PAPER: 'ICMarketsSC-Demo', REAL: 'ICMarketsSC-MT5' },
  PEPPERSTONE_MT5: { PAPER: 'Pepperstone-Demo', REAL: 'Pepperstone-Edge01' },
  FTMO_MT5: { PAPER: 'FTMO-Demo', REAL: 'FTMO-Server' },
  EXNESS_MT5: { PAPER: 'Exness-MT5Trial', REAL: 'Exness-MT5Real' },
  TICKMILL_MT5: { PAPER: 'Tickmill-Demo', REAL: 'Tickmill-Live' },
  EXCLUSIVEMARKETS_MT5: { PAPER: 'ExclusiveMarkets-Demo', REAL: 'ExclusiveMarkets-Live' }
};

const BROKER_VAULT_MODES = new Set([
  'PAPER',
  'REAL'
]);

function brokerVaultPath() {
  return path.join(getArgusDataDir(), 'broker-vault.json');
}

function defaultBrokerVault() {
  return {
    version: 1,
    activeBroker: 'ROBOFOREX_MT5',
    accountMode: 'PAPER',
    profiles: {},
    updatedAt: null
  };
}

function readBrokerVault() {
  const file = brokerVaultPath();

  if (!fs.existsSync(file)) {
    return defaultBrokerVault();
  }

  const parsed = JSON.parse(
    fs.readFileSync(file, 'utf8')
  );

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !parsed.profiles ||
    typeof parsed.profiles !== 'object'
  ) {
    throw new Error(
      'Broker vault file is invalid. Existing data was preserved.'
    );
  }

  return {
    ...defaultBrokerVault(),
    ...parsed,
    profiles: parsed.profiles
  };
}

function writeBrokerVault(vault) {
  const file = brokerVaultPath();
  const temporaryFile = `${file}.tmp`;

  fs.mkdirSync(path.dirname(file), {
    recursive: true,
    mode: 0o700
  });

  const payloadString = JSON.stringify(vault, null, 2);
  fs.writeFileSync(
    temporaryFile,
    payloadString,
    { encoding: 'utf8', mode: 0o600 }
  );

  fs.renameSync(temporaryFile, file);
}

async function ensureBrokerEncryptionAvailable() {
  if (typeof safeStorage.isAsyncEncryptionAvailable === 'function') {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error(
        'Operating-system secure credential encryption is unavailable.'
      );
    }
    return;
  }

  if (
    typeof safeStorage.isEncryptionAvailable !== 'function' ||
    !safeStorage.isEncryptionAvailable()
  ) {
    throw new Error(
      'Operating-system secure credential encryption is unavailable.'
    );
  }
}

async function encryptBrokerSecret(value) {
  await ensureBrokerEncryptionAvailable();
  const plain = String(value || '');

  if (typeof safeStorage.encryptStringAsync === 'function') {
    const encrypted = await safeStorage.encryptStringAsync(plain);
    return encrypted.toString('base64');
  }

  const encrypted = safeStorage.encryptString(plain);
  return encrypted.toString('base64');
}

// Secrets stay in the Electron main process and never return to React.
async function decryptBrokerSecret(encryptedValue) {
  await ensureBrokerEncryptionAvailable();

  if (!encryptedValue) {
    return '';
  }

  try {
    const buf = Buffer.from(encryptedValue, 'base64');
    if (typeof safeStorage.decryptStringAsync === 'function') {
      const decrypted = await safeStorage.decryptStringAsync(buf);
      return decrypted.result;
    }

    return safeStorage.decryptString(buf);
  } catch {
    throw new Error(
      'Saved broker credentials were encrypted under a different Windows profile or installation and cannot be decrypted here. Open Broker Vault and re-save your API keys.'
    );
  }
}

function maskBrokerValue(value) {
  const text = String(value || '');

  if (!text) {
    return '';
  }

  if (text.length <= 4) {
    return '*'.repeat(text.length);
  }

  return `${'*'.repeat(Math.max(4, text.length - 4))}${text.slice(-4)}`;
}

function brokerProfileSlotKey(broker, accountMode) {
  const cleanBroker = BROKER_VAULT_PROVIDERS.has(broker)
    ? broker
    : 'ROBOFOREX_MT5';
  const cleanMode = accountMode === 'REAL' ? 'REAL' : 'PAPER';
  return `${cleanBroker}_${cleanMode}`;
}

function resolveBrokerProfile(vault, broker, accountMode) {
  const cleanBroker = BROKER_VAULT_PROVIDERS.has(broker)
    ? broker
    : 'ROBOFOREX_MT5';
  const cleanMode = accountMode === 'REAL' ? 'REAL' : 'PAPER';
  const slotKey = brokerProfileSlotKey(cleanBroker, cleanMode);

  if (vault?.profiles?.[slotKey]?.encrypted) {
    return vault.profiles[slotKey];
  }

  // Seamless backward compatibility for existing single-slot v1 profiles
  const legacyProfile = vault?.profiles?.[cleanBroker];
  if (legacyProfile?.encrypted) {
    const legacyMode = legacyProfile.accountMode === 'REAL' ? 'REAL' : 'PAPER';
    if (legacyMode === cleanMode) {
      return legacyProfile;
    }
  }

  return null;
}

function safeBrokerProfileStatus(profile, broker, fallbackMode = 'PAPER') {
  const mode = profile?.accountMode === 'REAL' ? 'REAL' : fallbackMode;
  if (broker === 'LOCAL_SIMULATION') {
    return { hasCredentials: true, accountMode: 'PAPER' };
  }
  if (broker === 'KRAKEN_SPOT') {
    const quoteCurrency = profile?.display?.quoteCurrency === 'USDC' ? 'USDC' : 'EUR';
    const hasSavedKeys = Boolean(
      profile?.encrypted?.apiKey &&
      profile?.encrypted?.secretKey
    );
    return {
      hasCredentials: mode === 'PAPER' ? true : hasSavedKeys,
      hasSavedApiKeys: hasSavedKeys,
      apiKey: profile?.display?.apiKey || (mode === 'PAPER' ? `MiCA ${quoteCurrency} Public` : ''),
      quoteCurrency,
      accountMode: mode
    };
  }
  if (!profile || !profile.encrypted) {
    return MT5_BROKER_PROVIDERS.has(broker)
      ? {
          hasCredentials: false,
          login: '',
          server: '',
          terminalPathConfigured: false,
          accountMode: mode
        }
      : {
          hasCredentials: false,
          apiKey: '',
          accountMode: mode
        };
  }

  if (MT5_BROKER_PROVIDERS.has(broker)) {
    return {
      hasCredentials: Boolean(
        profile.encrypted.login &&
        profile.encrypted.password &&
        profile.encrypted.server
      ),
      login: profile.display?.login || '',
      server: profile.display?.server || '',
      terminalPathConfigured: Boolean(
        profile.display?.terminalPathConfigured
      ),
      accountMode: mode
    };
  }

  return {
    hasCredentials: Boolean(
      profile.encrypted.apiKey &&
      profile.encrypted.secretKey
    ),
    apiKey: profile.display?.apiKey || '',
    accountMode: mode
  };
}

function buildVaultStatusResponse(vault) {
  const activeBroker = BROKER_VAULT_PROVIDERS.has(vault.activeBroker)
    ? vault.activeBroker
    : 'ROBOFOREX_MT5';
  const activeMode = vault.accountMode === 'REAL' ? 'REAL' : 'PAPER';

  const profiles = {};
  const modeProfiles = {};

  for (const prov of BROKER_VAULT_PROVIDERS) {
    const paperStat = safeBrokerProfileStatus(
      resolveBrokerProfile(vault, prov, 'PAPER'),
      prov,
      'PAPER'
    );
    const realStat = safeBrokerProfileStatus(
      resolveBrokerProfile(vault, prov, 'REAL'),
      prov,
      'REAL'
    );
    modeProfiles[prov] = { PAPER: paperStat, REAL: realStat };
    profiles[prov] = activeMode === 'REAL' ? realStat : paperStat;
  }

  return {
    success: true,
    encryptionAvailable: true,
    activeBroker,
    accountMode: activeMode,
    profiles,
    modeProfiles
  };
}

async function loadBrokerRuntimeProfile(requestedBroker = null, requestedMode = null) {
  const vault = readBrokerVault();
  const broker =
    requestedBroker && BROKER_VAULT_PROVIDERS.has(requestedBroker)
      ? requestedBroker
      : vault.activeBroker || 'ROBOFOREX_MT5';

  const accountMode =
    requestedMode && BROKER_VAULT_MODES.has(requestedMode)
      ? requestedMode
      : vault.accountMode === 'REAL'
        ? 'REAL'
        : 'PAPER';

  if (broker === 'LOCAL_SIMULATION') {
    return {
      broker: 'LOCAL_SIMULATION',
      accountMode: 'PAPER',
      credentials: {}
    };
  }

  const profile = resolveBrokerProfile(vault, broker, accountMode);
  const modeLabel = accountMode === 'REAL' ? 'LIVE (Real Money)' : 'PAPER';
  const brokerTitle = BROKER_DISPLAY_NAMES[broker] || broker;

  if (broker === 'KRAKEN_SPOT') {
    const quoteCurrency = profile?.display?.quoteCurrency === 'USDC' ? 'USDC' : 'EUR';
    const hasEncKeys = Boolean(
      profile?.encrypted?.apiKey &&
      profile?.encrypted?.secretKey
    );
    if (accountMode === 'REAL' && !hasEncKeys) {
      throw new Error(
        `Saved Kraken Spot ${modeLabel} credentials are not configured yet. Open Broker Vault, select Kraken Spot (${modeLabel}), and save a Trade-Only API Key & Private Key (Withdraw Funds OFF).`
      );
    }
    let apiKey = '';
    let secretKey = '';
    if (hasEncKeys) {
      apiKey = await decryptBrokerSecret(profile.encrypted.apiKey);
      secretKey = await decryptBrokerSecret(profile.encrypted.secretKey);
      if (accountMode === 'REAL' && (!apiKey || !secretKey)) {
        throw new Error(
          `Saved Kraken Spot ${modeLabel} credentials could not be decrypted.`
        );
      }
    }
    return {
      broker: 'KRAKEN_SPOT',
      accountMode,
      credentials: {
        apiKey,
        secretKey,
        quoteCurrency
      }
    };
  }

  if (broker === 'ALPACA') {
    if (
      !profile?.encrypted?.apiKey ||
      !profile?.encrypted?.secretKey
    ) {
      throw new Error(
        `Saved Alpaca ${modeLabel} credentials are not configured yet. Open Broker Vault, select ${modeLabel}, and save your Alpaca ${modeLabel} API Key ID and Secret Key.`
      );
    }

    const apiKey = await decryptBrokerSecret(
      profile.encrypted.apiKey
    );
    const secretKey = await decryptBrokerSecret(
      profile.encrypted.secretKey
    );

    if (!apiKey || !secretKey) {
      throw new Error(
        `Saved Alpaca ${modeLabel} credentials could not be decrypted.`
      );
    }

    return {
      broker: 'ALPACA',
      accountMode,
      credentials: {
        apiKey,
        secretKey
      }
    };
  }

  if (MT5_BROKER_PROVIDERS.has(broker)) {
    if (
      !profile?.encrypted?.login ||
      !profile?.encrypted?.password
    ) {
      throw new Error(
        `Saved ${brokerTitle} (${modeLabel}) credentials are not configured yet. Open Broker Vault, select ${brokerTitle} (${modeLabel}), and save your MT5 Account Login ID, Master Password, and Server Name.`
      );
    }

    const defaultSrv =
      MT5_DEFAULT_SERVERS[broker]?.[accountMode] ||
      (accountMode === 'REAL' ? `${broker}-Live` : `${broker}-Demo`);
    const login = await decryptBrokerSecret(profile.encrypted.login);
    const password = await decryptBrokerSecret(profile.encrypted.password);
    const server = profile.encrypted.server
      ? await decryptBrokerSecret(profile.encrypted.server)
      : defaultSrv;
    const terminalPath = profile.encrypted.terminalPath
      ? await decryptBrokerSecret(profile.encrypted.terminalPath)
      : '';

    if (!login || !password) {
      throw new Error(
        `Saved ${brokerTitle} ${modeLabel} credentials could not be decrypted.`
      );
    }

    return {
      broker,
      accountMode,
      credentials: {
        login,
        password,
        server: server || defaultSrv,
        terminalPath: terminalPath || ''
      }
    };
  }

  throw new Error(
    `The credentials you added are not supported by any of our Platforms (${broker}).`
  );
}

// =========================================================
// COMPLIANCE & PROP FIRM EQUITY GUARD STORAGE (PER SLOT)
// =========================================================

const ALLOWED_GUARD_PRESETS = new Set([
  'CUSTOM_OFF',
  'CUSTOM',
  'FTMO_2STEP_SAFE',
  'FTMO_1STEP_SAFE'
]);

const ALLOWED_MAX_LOSS_MODES = new Set([
  'STATIC',
  'TRAILING_EOD'
]);

function guardConfigPath() {
  return path.join(getArgusDataDir(), 'argus_guard_config.json');
}

function guardStatePath() {
  return path.join(getArgusDataDir(), 'argus_guard_runtime_state.json');
}

function liveStatusPath() {
  return path.join(getArgusDataDir(), 'argus_live_status.json');
}

function readArgusLiveStatusSnapshot() {
  const candidates = [
    liveStatusPath(),
    path.join(app.getPath('appData'), 'argus-command', 'argus_live_status.json')
  ];
  const targetFile = candidates.find((p) => fs.existsSync(p));
  if (!targetFile) {
    return {
      success: true,
      exists: false,
      activeSlot: null,
      updatedAt: null,
      snapshot: null,
      summary: 'ARGUS live telemetry snapshot has not been generated yet. Open Argus or run a market poll first.'
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(targetFile, 'utf8'));
    const activeSlotKey = raw?.activeSlot || null;
    const slotData =
      (activeSlotKey && raw?.slots && raw.slots[activeSlotKey]) ||
      (raw?.slots ? Object.values(raw.slots)[0] : null) ||
      null;
    if (!slotData) {
      return {
        success: true,
        exists: true,
        activeSlot: activeSlotKey,
        updatedAt: raw?.updatedAt || null,
        snapshot: null,
        summary: 'ARGUS live status file exists, but no broker telemetry slot is populated yet.'
      };
    }
    const guard = slotData.guard || {};
    const totalProfitNum = Number(guard.totalProfitPct || 0);
    const totalProfitStr = `${totalProfitNum >= 0 ? '+' : ''}${totalProfitNum.toFixed(2)}%`;
    const profitTargetNum = Number(guard.profitTargetPct || 0);
    const targetRemainingNum = Math.max(0, profitTargetNum - totalProfitNum);
    const targetClause =
      profitTargetNum > 0
        ? ` (Target: +${profitTargetNum.toFixed(2)}% | Remaining: ${targetRemainingNum.toFixed(2)}%)`
        : '';
    const dailyDdUsedNum = Math.abs(Number(guard.dailyLossUsedPct || 0));
    const dailyRoomNum = Math.max(0, Number(guard.remainingDailyRoomPct || 0));
    const maxDdUsedNum = Math.abs(Number(guard.maxLossUsedPct || 0));
    const maxLossLimitNum = Number(guard.maxLossPct || 0);
    const maxModeStr = guard.maxLossMode || 'STATIC';
    const startingCapNum = Number(guard.startingCapital || 0);
    const lockReasonLine = guard.locked
      ? `\n- Lock Reason: ${guard.blockReason || guard.lockType || 'GUARD_LOCKED'}`
      : '';
    const guardDesc = guard.locked
      ? `LOCKED (${guard.lockType || 'GUARD'})`
      : guard.enabled
        ? `ARMED (${guard.status || 'OK'}, Daily DD -${dailyDdUsedNum.toFixed(2)}%)`
        : 'OFF';
    const openSyms = Array.isArray(slotData.openSymbols) && slotData.openSymbols.length > 0
      ? slotData.openSymbols.join(', ')
      : 'None';
    const ccy = slotData.currency || 'USD';
    const altOpen = Number(slotData.openAltcoinCount || 0);
    const altMax = Number(slotData.maxAltcoinPositions ?? 2);
    const altRisk = Number(slotData.altcoinMaxRiskPct ?? 0.75).toFixed(2);
    const summary =
      `[ARGUS READ-ONLY TELEMETRY — ${slotData.broker || 'UNKNOWN'} ${slotData.accountMode || 'PAPER'} (${ccy})]\n` +
      `- Equity: ${Number(slotData.equity || 0).toFixed(2)} ${ccy} | Balance: ${Number(slotData.balance || 0).toFixed(2)} ${ccy}${startingCapNum > 0 ? ` | Starting Capital: ${startingCapNum.toFixed(2)} ${ccy}` : ''}\n` +
      `- Total Profit: ${totalProfitStr}${targetClause}\n` +
      `- Daily DD Used: -${dailyDdUsedNum.toFixed(2)}% (Room Left: ${dailyRoomNum.toFixed(2)}%) | Max DD Used: -${maxDdUsedNum.toFixed(2)}%${maxLossLimitNum > 0 ? `/${maxLossLimitNum.toFixed(2)}% (${maxModeStr})` : ''}\n` +
      `- Unrealized P/L: ${Number(slotData.unrealizedPl || 0).toFixed(2)} ${ccy} | Daily Net: ${Number(slotData.dailyNetProfit || 0).toFixed(2)} ${ccy}\n` +
      `- Open Positions: ${Number(slotData.openPositionCount || 0)} (${openSyms}) | Altcoin Pool: ${altOpen}/${altMax} (Max Risk ${altRisk}%)\n` +
      `- Autopilot: ${slotData.autopilotEnabled ? 'ON' : 'OFF'} (${slotData.strategyPreset || 'QUANT_V4'})\n` +
      `- Prop Guard: ${guardDesc}${lockReasonLine}\n` +
      `- Status: ${slotData.statusMessage || 'Operational'} (Updated: ${slotData.updatedAt || raw.updatedAt || 'unknown'})`;
    return {
      success: true,
      exists: true,
      activeSlot: activeSlotKey,
      updatedAt: slotData.updatedAt || raw.updatedAt || null,
      snapshot: slotData,
      summary
    };
  } catch (err) {
    return {
      success: false,
      exists: true,
      error: err.message || 'Unable to read argus_live_status.json.'
    };
  }
}

function defaultGuardProfile() {
  return {
    enabled: false,
    preset: 'CUSTOM_OFF',
    startingCapital: 0,
    dailyLossPct: 3.5,
    dailyResetHourUtc: 23,
    maxLossPct: 8.0,
    maxLossMode: 'STATIC',
    profitTargetPct: 0.0,
    dailyProfitCapPct: 0.0,
    minHoldSeconds: 0,
    maxDailyRequests: 1500,
    preWeekendClose: false,
    preWeekendCloseMinutes: 30,
    maxAltcoinPositions: 2,
    altcoinMaxRiskPct: 0.75,
    altcoinTimeStopMinutes: 60
  };
}

function sanitizeGuardProfile(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clampNum = (val, fallback, min, max, decimals = 2) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    const clamped = Math.min(max, Math.max(min, n));
    return Number(clamped.toFixed(decimals));
  };
  const clampInt = (val, fallback, min, max) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  return {
    enabled: Boolean(src.enabled),
    preset: ALLOWED_GUARD_PRESETS.has(src.preset) ? src.preset : 'CUSTOM',
    startingCapital: clampNum(src.startingCapital, 0, 0, 100000000, 2),
    dailyLossPct: clampNum(src.dailyLossPct, 3.5, 0, 50, 2),
    dailyResetHourUtc: clampInt(src.dailyResetHourUtc, 23, 0, 23),
    maxLossPct: clampNum(src.maxLossPct, 8.0, 0, 80, 2),
    maxLossMode: ALLOWED_MAX_LOSS_MODES.has(src.maxLossMode)
      ? src.maxLossMode
      : 'STATIC',
    profitTargetPct: clampNum(src.profitTargetPct, 0.0, 0, 200, 2),
    dailyProfitCapPct: clampNum(src.dailyProfitCapPct, 0.0, 0, 100, 2),
    minHoldSeconds: clampInt(src.minHoldSeconds, 0, 0, 600),
    maxDailyRequests: clampInt(src.maxDailyRequests, 1500, 100, 10000),
    preWeekendClose: Boolean(src.preWeekendClose),
    preWeekendCloseMinutes: clampInt(src.preWeekendCloseMinutes, 30, 5, 180),
    maxAltcoinPositions: clampInt(src.maxAltcoinPositions, 2, 0, 6),
    altcoinMaxRiskPct: clampNum(src.altcoinMaxRiskPct, 0.75, 0.25, 2.0, 2),
    altcoinTimeStopMinutes: clampInt(src.altcoinTimeStopMinutes, 60, 15, 360)
  };
}

function writeJsonFileAtomic(filePath, payload) {
  const tempFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), {
    encoding: 'utf8',
    mode: 0o600
  });
  fs.renameSync(tempFile, filePath);
}

function readGuardConfigStore() {
  const file = guardConfigPath();
  if (!fs.existsSync(file)) {
    return { version: 1, slots: {}, updatedAt: null };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.slots && typeof parsed.slots === 'object') {
      return parsed;
    }
  } catch {
    // Fallback to clean structure if corrupted
  }
  return { version: 1, slots: {}, updatedAt: null };
}

function readGuardRuntimeStateStore() {
  const file = guardStatePath();
  if (!fs.existsSync(file)) {
    return { version: 1, slots: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.slots && typeof parsed.slots === 'object') {
      return parsed;
    }
  } catch {
    // Fallback to clean state
  }
  return { version: 1, slots: {} };
}

// =========================================================
// BROKER & MARKET ADVISORY BULLETINS (OFFICIAL JSON FEED)
// =========================================================

function isAllowedAdvisoryUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2048) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      !ARGUS_ADVISORY_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function sanitizeBulletinPayload(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(src.bulletins) ? src.bulletins : [];
  const allowedSeverities = new Set(['HIGH', 'MEDIUM', 'INFO']);

  const bulletins = list
    .filter((item) => item && typeof item === 'object' && typeof item.tickerText === 'string')
    .slice(0, 30)
    .map((item, idx) => {
      const sev = String(item.severity || 'INFO').trim().toUpperCase();
      return {
        id: String(item.id || `bulletin-${idx}`).slice(0, 80),
        brokers: Array.isArray(item.brokers)
          ? item.brokers.map((b) => String(b || '').trim().toUpperCase()).filter(Boolean).slice(0, 20)
          : ['ALL'],
        excludeBrokers: Array.isArray(item.excludeBrokers)
          ? item.excludeBrokers.map((b) => String(b || '').trim().toUpperCase()).filter(Boolean).slice(0, 20)
          : [],
        severity: allowedSeverities.has(sev) ? sev : 'INFO',
        category: String(item.category || 'ADVISORY').trim().toUpperCase().slice(0, 32),
        title: String(item.title || 'BROKER ADVISORY').trim().slice(0, 140),
        tickerText: String(item.tickerText || '').trim().slice(0, 420),
        details: Array.isArray(item.details)
          ? item.details.map((line) => String(line || '').trim().slice(0, 320)).filter(Boolean).slice(0, 15)
          : [],
        affectedSymbols: Array.isArray(item.affectedSymbols)
          ? item.affectedSymbols.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean).slice(0, 20)
          : [],
        officialUrl: isAllowedAdvisoryUrl(item.officialUrl) || '',
        startsAt: typeof item.startsAt === 'string' ? item.startsAt.slice(0, 40) : '',
        expiresAt: typeof item.expiresAt === 'string' ? item.expiresAt.slice(0, 40) : ''
      };
    });

  return {
    schemaVersion: Number(src.schemaVersion || 1),
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt.slice(0, 40) : '',
    latestArgusVersion:
      typeof src.latestArgusVersion === 'string'
        ? src.latestArgusVersion.trim().slice(0, 24)
        : '',
    portalUrl: isAllowedAdvisoryUrl(src.portalUrl) || 'https://aetheltech-lab.github.io/Aetheltech_Portal/',
    bulletins
  };
}

function formatUtcDateIso(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nthWeekdayUtc(year, monthIndex, weekday, nth) {
  const firstWd = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const offset = (weekday - firstWd + 7) % 7;
  return new Date(Date.UTC(year, monthIndex, 1 + offset + (nth - 1) * 7));
}

function lastWeekdayUtc(year, monthIndex, weekday) {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  const offset = (lastDay.getUTCDay() - weekday + 7) % 7;
  return new Date(Date.UTC(year, monthIndex, lastDay.getUTCDate() - offset));
}

function observedExchangeDateUtc(year, monthIndex, day) {
  const dt = new Date(Date.UTC(year, monthIndex, day));
  const wd = dt.getUTCDay();
  if (wd === 6) return new Date(Date.UTC(year, monthIndex, day - 1));
  if (wd === 0) return new Date(Date.UTC(year, monthIndex, day + 1));
  return dt;
}

function getEasterSundayUtc(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function buildAutoExchangeEventsForYear(year) {
  const easter = getEasterSundayUtc(year);
  const goodFriday = new Date(easter.getTime() - 2 * 24 * 60 * 60 * 1000);
  const thanksgiving = nthWeekdayUtc(year, 10, 4, 4);
  const blackFriday = new Date(thanksgiving.getTime() + 24 * 60 * 60 * 1000);

  const events = [
    { name: "New Year's Day", date: observedExchangeDateUtc(year, 0, 1), kind: 'FULL_CLOSE' },
    { name: 'Martin Luther King Jr. Day', date: nthWeekdayUtc(year, 0, 1, 3), kind: 'FULL_CLOSE' },
    { name: "Presidents' Day", date: nthWeekdayUtc(year, 1, 1, 3), kind: 'FULL_CLOSE' },
    { name: 'Good Friday', date: goodFriday, kind: 'FULL_CLOSE' },
    { name: 'Memorial Day', date: lastWeekdayUtc(year, 4, 1), kind: 'FULL_CLOSE' },
    { name: 'Juneteenth National Independence Day', date: observedExchangeDateUtc(year, 5, 19), kind: 'FULL_CLOSE' },
    { name: 'Independence Day', date: observedExchangeDateUtc(year, 6, 4), kind: 'FULL_CLOSE' },
    { name: 'Labor Day', date: nthWeekdayUtc(year, 8, 1, 1), kind: 'FULL_CLOSE' },
    { name: 'Thanksgiving Day', date: thanksgiving, kind: 'FULL_CLOSE' },
    { name: 'Black Friday (Day After Thanksgiving)', date: blackFriday, kind: 'EARLY_CLOSE', closeEt: '13:00 ET' },
    { name: 'Christmas Day', date: observedExchangeDateUtc(year, 11, 25), kind: 'FULL_CLOSE' }
  ];

  const jul3 = new Date(Date.UTC(year, 6, 3));
  if (jul3.getUTCDay() >= 1 && jul3.getUTCDay() <= 4) {
    events.push({ name: 'Independence Day Eve', date: jul3, kind: 'EARLY_CLOSE', closeEt: '13:00 ET' });
  }
  const dec24 = new Date(Date.UTC(year, 11, 24));
  if (dec24.getUTCDay() >= 1 && dec24.getUTCDay() <= 4) {
    events.push({ name: 'Christmas Eve', date: dec24, kind: 'EARLY_CLOSE', closeEt: '13:00 ET' });
  }

  return events;
}

function generateAutomatedMarketAdvisories(nowMs = Date.now()) {
  const now = new Date(nowMs);
  const todayMidnightMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const lookaheadEndMs = todayMidnightMs + 7 * 24 * 60 * 60 * 1000;
  const year = now.getUTCFullYear();
  const events = [
    ...buildAutoExchangeEventsForYear(year),
    ...buildAutoExchangeEventsForYear(year + 1)
  ];

  const items = [];

  for (const ev of events) {
    const evMs = ev.date.getTime();
    if (evMs < todayMidnightMs || evMs > lookaheadEndMs) continue;

    const dateIso = formatUtcDateIso(ev.date);
    const daysAway = Math.round((evMs - todayMidnightMs) / (24 * 60 * 60 * 1000));
    const dayLabel = daysAway === 0 ? 'TODAY' : daysAway === 1 ? 'TOMORROW' : `IN ${daysAway} DAYS`;
    const severity = daysAway <= 2 ? 'HIGH' : 'MEDIUM';
    const expiresAt = new Date(evMs + 28 * 60 * 60 * 1000).toISOString();

    if (ev.kind === 'EARLY_CLOSE') {
      items.push({
        id: `auto-early-close-${dateIso}`,
        brokers: ['ALL'],
        excludeBrokers: [],
        severity,
        category: 'EARLY_CLOSE',
        title: `AUTO CALENDAR: ${ev.name.toUpperCase()} EARLY CLOSE (${dateIso})`,
        tickerText: `AUTO MARKET CALENDAR (${dayLabel} · ${dateIso}): ${ev.name} — US Equities close early at ${ev.closeEt}; expect early Metals/Oil closes & wider CFD spreads`,
        details: [
          `Automatically detected from official US/CME exchange holiday rules for ${dateIso}.`,
          `US Equities & ETFs (SPY, QQQ, NVDA, TSLA, AAPL) close early at ${ev.closeEt}.`,
          'Metals (XAU/USD, XAG/USD), WTI Oil, and Index CFDs typically observe early holiday cutoffs — check your MT5 contract specification for exact broker server times.',
          'PROP GUARD TIP: If avoiding weekend or holiday gaps, flatten manual or Autopilot positions before the early close.'
        ],
        affectedSymbols: ['SPY', 'QQQ', 'NVDA', 'TSLA', 'AAPL', 'XAU/USD', 'XAG/USD', 'WTI/USD'],
        officialUrl: 'https://www.nyse.com/markets/hours-calendars',
        startsAt: '',
        expiresAt
      });
    } else {
      items.push({
        id: `auto-holiday-${dateIso}`,
        brokers: ['ALL'],
        excludeBrokers: [],
        severity,
        category: 'HOLIDAY_HOURS',
        title: `AUTO CALENDAR: ${ev.name.toUpperCase()} MARKET HOLIDAY (${dateIso})`,
        tickerText: `AUTO MARKET CALENDAR (${dayLabel} · ${dateIso}): ${ev.name} — US Equities CLOSED all day; expect shortened Metals/Oil sessions & thinner holiday liquidity`,
        details: [
          `Automatically detected from official US/CME exchange holiday rules for ${dateIso}.`,
          'US Equities & ETFs (SPY, QQQ, NVDA, TSLA, AAPL) are CLOSED all day.',
          'CME Metals (Gold/Silver), Energy (WTI Oil), and Index CFDs typically close early on US holidays — verify exact broker server hours in MT5.',
          '24/7 Crypto markets remain open, though liquidity may be thinner than normal.'
        ],
        affectedSymbols: ['SPY', 'QQQ', 'NVDA', 'TSLA', 'AAPL', 'XAU/USD', 'XAG/USD', 'WTI/USD'],
        officialUrl: 'https://www.nyse.com/markets/hours-calendars',
        startsAt: '',
        expiresAt
      });
    }
  }

  const utcDay = now.getUTCDay();
  const utcHour = now.getUTCHours();
  const todayIso = formatUtcDateIso(now);
  if (utcDay === 3 && utcHour < 23) {
    items.push({
      id: `auto-triple-swap-${todayIso}`,
      brokers: ['ALL_MT5'],
      excludeBrokers: [],
      severity: 'INFO',
      category: 'SWAP_NOTICE',
      title: `TRIPLE-SWAP WEDNESDAY ROLLOVER (${todayIso})`,
      tickerText: 'AUTO SWAP NOTICE: Triple-Swap Wednesday — holding FX/Metals CFD positions past 22:00 UTC (17:00 ET) rollover typically incurs 3x overnight swap charges',
      details: [
        'Most institutional MT5 brokers apply triple overnight financing on Wednesday rollover (22:00 UTC / 17:00 ET) to account for weekend settlement.',
        'Check Swap Long / Swap Short inside MT5 Market Watch → Specification before holding positions overnight.'
      ],
      affectedSymbols: ['XAU/USD', 'XAG/USD', 'EUR/USD', 'GBP/USD', 'WTI/USD'],
      officialUrl: '',
      startsAt: '',
      expiresAt: new Date(todayMidnightMs + 24 * 60 * 60 * 1000).toISOString()
    });
  }

  if (utcDay === 5 && utcHour >= 10 && utcHour < 23) {
    items.push({
      id: `auto-weekend-close-${todayIso}`,
      brokers: ['ALL_MT5', 'ALPACA'],
      excludeBrokers: [],
      severity: 'MEDIUM',
      category: 'WEEKEND_CLOSE',
      title: `FRIDAY MARKET CLOSE & WEEKEND GAP ADVISORY (${todayIso})`,
      tickerText: 'AUTO SESSION NOTICE: Friday FX/Metals/Equities close approaching (16:45 ET) — spreads widen near market close; verify Prop Guard Pre-Weekend Auto-Flat if holding CFDs',
      details: [
        'Traditional Forex, Metals (XAU/USD, XAG/USD), Oil, and US Equities close for the weekend on Friday afternoon (US Eastern time).',
        'Liquidity thins and broker spreads widen during the final 30–60 minutes before close.',
        'Enable Pre-Weekend Auto-Flat in Prop Guard if your funded account prohibits holding positions over the weekend.'
      ],
      affectedSymbols: ['XAU/USD', 'XAG/USD', 'WTI/USD', 'EUR/USD', 'GBP/USD', 'SPY', 'QQQ', 'NVDA'],
      officialUrl: '',
      startsAt: '',
      expiresAt: new Date(todayMidnightMs + 24 * 60 * 60 * 1000).toISOString()
    });
  }

  if (utcDay === 0 || utcDay === 6) {
    items.push({
      id: `auto-weekend-crypto-shift-${todayIso}`,
      brokers: ['ALL'],
      excludeBrokers: [],
      severity: 'INFO',
      category: 'WEEKEND_SESSION',
      title: `WEEKEND MARKET SCHEDULE — 24/7 CRYPTO ACTIVE (${todayIso})`,
      tickerText: 'AUTO SESSION NOTICE: Weekend schedule active — Forex, Metals & US Equities are closed until Sunday 17:00 ET; 24/7 Crypto Spot & CFD markets remain operational',
      details: [
        'Traditional Forex, Precious Metals (XAU/USD, XAG/USD), WTI Oil, and US Equities are closed over the weekend.',
        '24/7 Crypto markets remain active on Kraken Spot (EU MiCA EUR/USDC), Local Sandbox, and supported 24/7 MT5 crypto feeds.'
      ],
      affectedSymbols: ['BTC/USD', 'ETH/USD', 'SOL/USD', 'XRP/USD', 'LINK/USD', 'AVAX/USD'],
      officialUrl: 'https://aetheltech-lab.github.io/Aetheltech_Portal/',
      startsAt: '',
      expiresAt: new Date(todayMidnightMs + 24 * 60 * 60 * 1000).toISOString()
    });
  }

  items.push({
    id: `auto-nexus-argus-guard-baseline-${todayIso}`,
    brokers: ['ALL'],
    excludeBrokers: [],
    severity: 'INFO',
    category: 'OPERATIONAL_STATUS',
    title: 'NEXUS AI · ARGUS v1.3.1 EXECUTION & RISK GUARDRAILS',
    tickerText: 'NEXUS AI · ARGUS v1.3.1 ACTIVE: 27 liquid markets · EU MiCA Kraken Spot (EUR/USDC Trade-Only Guard) · $50M Liquidity & L2 Slippage Gates · Verify Prop Guard & broker rollover specs before overnight holds',
    details: [
      'ARGUS v1.3.1 runs natively inside Nexus AI with OS-encrypted Windows DPAPI Broker Vault isolation.',
      'All automated holiday, swap, spread-spike, and broker status advisories compute locally even when offline.',
      'Always verify symbol contract specifications and Prop Guard drawdown thresholds for your active broker slot.'
    ],
    affectedSymbols: [],
    officialUrl: 'https://aetheltech-lab.github.io/Aetheltech_Portal/',
    startsAt: '',
    expiresAt: new Date(todayMidnightMs + 24 * 60 * 60 * 1000).toISOString()
  });

  return items;
}

async function fetchOfficialAlpacaStatusAdvisories() {
  try {
    const data = await httpsJsonRequest(ALPACA_STATUSPAGE_ENDPOINT, {
      method: 'GET',
      timeoutMs: 7000
    });
    const out = [];
    const incidents = Array.isArray(data?.incidents) ? data.incidents : [];
    const maintenances = Array.isArray(data?.scheduled_maintenances)
      ? data.scheduled_maintenances
      : [];

    for (const inc of incidents.slice(0, 5)) {
      if (!inc || String(inc.status || '').toLowerCase() === 'resolved') continue;
      const impact = String(inc.impact || 'minor').toUpperCase();
      const latestBody =
        Array.isArray(inc.incident_updates) && inc.incident_updates[0]?.body
          ? String(inc.incident_updates[0].body).replace(/\s+/g, ' ').trim().slice(0, 260)
          : '';
      out.push({
        id: `alpaca-status-inc-${String(inc.id || out.length).slice(0, 40)}`,
        brokers: ['ALPACA'],
        excludeBrokers: [],
        severity: impact === 'CRITICAL' || impact === 'MAJOR' ? 'HIGH' : 'MEDIUM',
        category: 'BROKER_STATUS',
        title: `ALPACA STATUS INCIDENT: ${String(inc.name || 'Service Advisory').slice(0, 100)}`,
        tickerText: `ALPACA OFFICIAL STATUS [${impact}]: ${String(inc.name || 'Active Incident').slice(0, 160)}${latestBody ? ` — ${latestBody.slice(0, 140)}` : ''}`,
        details: [
          `Status: ${String(inc.status || 'investigating').toUpperCase()} · Impact: ${impact}`,
          ...(latestBody ? [latestBody] : []),
          'Live feed directly from official status.alpaca.markets API.'
        ],
        affectedSymbols: [],
        officialUrl: 'https://status.alpaca.markets',
        startsAt: '',
        expiresAt: ''
      });
    }

    for (const m of maintenances.slice(0, 4)) {
      if (!m || String(m.status || '').toLowerCase() === 'completed') continue;
      const schedFor = m.scheduled_for ? String(m.scheduled_for) : '';
      out.push({
        id: `alpaca-status-maint-${String(m.id || out.length).slice(0, 40)}`,
        brokers: ['ALPACA'],
        excludeBrokers: [],
        severity: 'MEDIUM',
        category: 'MAINTENANCE',
        title: `ALPACA SCHEDULED MAINTENANCE: ${String(m.name || 'Platform Window').slice(0, 95)}`,
        tickerText: `ALPACA MAINTENANCE${schedFor ? ` (${schedFor.slice(0, 16).replace('T', ' ')} UTC)` : ''}: ${String(m.name || 'Scheduled Maintenance').slice(0, 180)}`,
        details: [
          `Scheduled: ${schedFor || 'Upcoming'} · Status: ${String(m.status || 'scheduled').toUpperCase()}`,
          'Live feed directly from official status.alpaca.markets API.'
        ],
        affectedSymbols: [],
        officialUrl: 'https://status.alpaca.markets',
        startsAt: '',
        expiresAt: m.scheduled_until ? String(m.scheduled_until) : ''
      });
    }

    return out;
  } catch {
    return [];
  }
}

async function fetchOfficialAlpacaCalendarAdvisories(forceRefresh = false) {
  const nowMs = Date.now();
  if (
    !forceRefresh &&
    alpacaCalendarCache.fetchedAtMs > 0 &&
    nowMs - alpacaCalendarCache.fetchedAtMs < ALPACA_CALENDAR_CACHE_TTL_MS
  ) {
    return alpacaCalendarCache.items;
  }

  try {
    const vault = readBrokerVault();
    const prof =
      resolveBrokerProfile(vault, 'ALPACA', 'PAPER') ||
      resolveBrokerProfile(vault, 'ALPACA', 'REAL');
    if (!prof?.encrypted?.apiKey || !prof?.encrypted?.secretKey) {
      return [];
    }

    const apiKey = await decryptBrokerSecret(prof.encrypted.apiKey);
    const secretKey = await decryptBrokerSecret(prof.encrypted.secretKey);
    if (!apiKey || !secretKey) return [];

    const startDt = new Date(nowMs);
    const endDt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000);
    const startIso = formatUtcDateIso(startDt);
    const endIso = formatUtcDateIso(endDt);
    const baseUrl =
      prof.accountMode === 'REAL'
        ? 'https://api.alpaca.markets'
        : 'https://paper-api.alpaca.markets';

    const calRows = await httpsJsonRequest(
      `${baseUrl}/v2/calendar?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`,
      {
        method: 'GET',
        timeoutMs: 7000,
        extraHeaders: {
          'APCA-API-KEY-ID': apiKey,
          'APCA-API-SECRET-KEY': secretKey
        }
      }
    );

    if (!Array.isArray(calRows)) return [];

    const openMap = new Map();
    for (const row of calRows) {
      if (row && typeof row.date === 'string') {
        openMap.set(row.date, row);
      }
    }

    const items = [];
    const todayMidnightMs = Date.UTC(
      startDt.getUTCFullYear(),
      startDt.getUTCMonth(),
      startDt.getUTCDate()
    );

    for (let offset = 0; offset <= 7; offset += 1) {
      const dayDt = new Date(todayMidnightMs + offset * 24 * 60 * 60 * 1000);
      const wd = dayDt.getUTCDay();
      if (wd === 0 || wd === 6) continue;

      const dIso = formatUtcDateIso(dayDt);
      const entry = openMap.get(dIso);
      const expiresAt = new Date(dayDt.getTime() + 28 * 60 * 60 * 1000).toISOString();

      if (!entry) {
        items.push({
          id: `alpaca-cal-closed-${dIso}`,
          brokers: ['ALL'],
          excludeBrokers: [],
          severity: offset <= 2 ? 'HIGH' : 'MEDIUM',
          category: 'HOLIDAY_HOURS',
          title: `EXCHANGE CALENDAR VERIFIED: US EQUITIES CLOSED (${dIso})`,
          tickerText: `OFFICIAL EXCHANGE CALENDAR (${dIso}): US Equity markets CLOSED all day (verified via Alpaca /v2/calendar)`,
          details: [
            `Verified directly via Alpaca official /v2/calendar API: ${dIso} is a non-trading exchange holiday.`,
            'US Equities & ETFs remain closed all day; check MT5 contract specs for Metals/Oil holiday hours.'
          ],
          affectedSymbols: ['SPY', 'QQQ', 'NVDA', 'TSLA', 'AAPL'],
          officialUrl: 'https://www.nyse.com/markets/hours-calendars',
          startsAt: '',
          expiresAt
        });
      } else if (typeof entry.close === 'string' && entry.close < '16:00') {
        items.push({
          id: `alpaca-cal-early-${dIso}`,
          brokers: ['ALL'],
          excludeBrokers: [],
          severity: offset <= 2 ? 'HIGH' : 'MEDIUM',
          category: 'EARLY_CLOSE',
          title: `EXCHANGE CALENDAR VERIFIED: EARLY CLOSE ${entry.close} ET (${dIso})`,
          tickerText: `OFFICIAL EXCHANGE CALENDAR (${dIso}): US Equity markets close early at ${entry.close} ET (verified via Alpaca /v2/calendar)`,
          details: [
            `Verified directly via Alpaca official /v2/calendar API: Session ${entry.open || '09:30'}–${entry.close} ET.`,
            'Expect thinner liquidity and earlier Metals/Oil cutoffs across CFD brokers.'
          ],
          affectedSymbols: ['SPY', 'QQQ', 'NVDA', 'TSLA', 'AAPL', 'XAU/USD', 'XAG/USD', 'WTI/USD'],
          officialUrl: 'https://www.nyse.com/markets/hours-calendars',
          startsAt: '',
          expiresAt
        });
      }
    }

    alpacaCalendarCache = { fetchedAtMs: nowMs, items };
    return items;
  } catch {
    return alpacaCalendarCache.items || [];
  }
}

function mergeAutomatedAndRemoteBulletins(remoteBulletins, autoItems, alpacaStatusItems, alpacaCalItems) {
  const merged = [];
  const seenIds = new Set();
  const coveredHolidayDates = new Set();

  const extractDate = (idStr) => {
    const match = String(idStr || '').match(/\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : '';
  };

  const pushUnique = (item) => {
    if (!item || !item.id || seenIds.has(item.id)) return;
    seenIds.add(item.id);
    merged.push(item);
  };

  for (const item of alpacaStatusItems) pushUnique(item);

  const nowMs = Date.now();
  for (const item of remoteBulletins) {
    if (item.expiresAt) {
      const exp = Date.parse(item.expiresAt);
      if (!Number.isNaN(exp) && nowMs > exp) continue;
    }
    pushUnique(item);
    if (
      (item.category === 'HOLIDAY_HOURS' || item.category === 'EARLY_CLOSE') &&
      Array.isArray(item.brokers) &&
      item.brokers.includes('ALL')
    ) {
      const text = `${item.id} ${item.title} ${item.tickerText}`.toLowerCase();
      if (text.includes('thanksgiving')) {
        coveredHolidayDates.add('THANKSGIVING');
      }
      const d = extractDate(item.id);
      if (d) coveredHolidayDates.add(d);
    }
  }

  for (const item of alpacaCalItems) {
    const d = extractDate(item.id);
    const isThanksgivingWindow =
      coveredHolidayDates.has('THANKSGIVING') &&
      d &&
      (d.endsWith('-11-26') || d.endsWith('-11-27'));
    if (isThanksgivingWindow || (d && coveredHolidayDates.has(d))) continue;
    if (d) coveredHolidayDates.add(d);
    pushUnique(item);
  }

  for (const item of autoItems) {
    const d = extractDate(item.id);
    const isThanksgivingWindow =
      coveredHolidayDates.has('THANKSGIVING') &&
      String(item.title || '').toLowerCase().includes('thanksgiving');
    if (
      (item.category === 'HOLIDAY_HOURS' || item.category === 'EARLY_CLOSE') &&
      (isThanksgivingWindow || (d && coveredHolidayDates.has(d)))
    ) {
      continue;
    }
    pushUnique(item);
  }

  return merged;
}

/**
 * Register all 15 ARGUS IPC handlers idempotently on Electron ipcMain.
 */
function registerArgusIpcHandlers() {
  if (argusHandlersRegistered) return;
  argusHandlersRegistered = true;

  ipcMain.handle('argus-guard-config-get', async (event, payload = {}) => {
    if (!isTrustedRenderer(event, 'argus-guard-config-get')) {
      return { success: false, error: 'Untrusted renderer.' };
    }
    if (!checkIpcRateLimit('argus-guard-config-get', 30, 10000)) {
      return { success: false, error: 'Rate limit exceeded.' };
    }
    try {
      const vault = readBrokerVault();
      const broker = BROKER_VAULT_PROVIDERS.has(payload?.broker)
        ? payload.broker
        : vault.activeBroker || 'ROBOFOREX_MT5';
      const accountMode =
        payload?.accountMode === 'REAL' || payload?.accountMode === 'PAPER'
          ? payload.accountMode
          : vault.accountMode === 'REAL'
            ? 'REAL'
            : 'PAPER';
      const slotKey = brokerProfileSlotKey(broker, accountMode);
      const store = readGuardConfigStore();
      const runtimeStore = readGuardRuntimeStateStore();
      const config = store.slots[slotKey]
        ? sanitizeGuardProfile(store.slots[slotKey])
        : defaultGuardProfile();
      const runtimeState = runtimeStore.slots[slotKey] || null;
      return {
        success: true,
        broker,
        accountMode,
        slotKey,
        config,
        runtimeState
      };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Unable to load Compliance & Prop Guard configuration.'
      };
    }
  });

  ipcMain.handle('argus-guard-config-save', async (event, payload = {}) => {
    if (!isTrustedRenderer(event, 'argus-guard-config-save')) {
      return { success: false, error: 'Untrusted renderer.' };
    }
    if (!checkIpcRateLimit('argus-guard-config-save', 15, 10000)) {
      return { success: false, error: 'Too many guard save requests.' };
    }
    try {
      const vault = readBrokerVault();
      const broker = BROKER_VAULT_PROVIDERS.has(payload?.broker)
        ? payload.broker
        : vault.activeBroker || 'ROBOFOREX_MT5';
      const accountMode =
        payload?.accountMode === 'REAL' || payload?.accountMode === 'PAPER'
          ? payload.accountMode
          : vault.accountMode === 'REAL'
            ? 'REAL'
            : 'PAPER';
      const slotKey = brokerProfileSlotKey(broker, accountMode);
      const cleanConfig = sanitizeGuardProfile(payload?.config || {});
      const store = readGuardConfigStore();
      store.slots[slotKey] = {
        ...cleanConfig,
        updatedAt: new Date().toISOString()
      };
      store.updatedAt = new Date().toISOString();
      writeJsonFileAtomic(guardConfigPath(), store);

      return {
        success: true,
        broker,
        accountMode,
        slotKey,
        config: cleanConfig
      };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Unable to save Compliance & Prop Guard configuration.'
      };
    }
  });

  ipcMain.handle('argus-guard-reset-lock', async (event, payload = {}) => {
    if (!isTrustedRenderer(event, 'argus-guard-reset-lock')) {
      return { success: false, error: 'Untrusted renderer.' };
    }
    if (!checkIpcRateLimit('argus-guard-reset-lock', 10, 10000)) {
      return { success: false, error: 'Too many guard reset requests.' };
    }
    try {
      const vault = readBrokerVault();
      const broker = BROKER_VAULT_PROVIDERS.has(payload?.broker)
        ? payload.broker
        : vault.activeBroker || 'ROBOFOREX_MT5';
      const accountMode =
        payload?.accountMode === 'REAL' || payload?.accountMode === 'PAPER'
          ? payload.accountMode
          : vault.accountMode === 'REAL'
            ? 'REAL'
            : 'PAPER';
      const slotKey = brokerProfileSlotKey(broker, accountMode);
      const resetBaseline = Boolean(payload?.resetBaseline);
      const runtimeStore = readGuardRuntimeStateStore();
      const existing = runtimeStore.slots[slotKey];

      if (existing && typeof existing === 'object') {
        if (resetBaseline) {
          delete runtimeStore.slots[slotKey];
        } else {
          existing.locked = false;
          existing.lockType = '';
          existing.lockReason = '';
          existing.lockedPeriodKey = '';
          existing.unlockedAt = new Date().toISOString();
          runtimeStore.slots[slotKey] = existing;
        }
        writeJsonFileAtomic(guardStatePath(), runtimeStore);
      }

      return {
        success: true,
        broker,
        accountMode,
        slotKey,
        resetBaseline
      };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Unable to reset Compliance & Prop Guard lock.'
      };
    }
  });

  ipcMain.handle('argus-open-new-window', async (event) => {
    if (!isTrustedRenderer(event, 'argus-open-new-window')) {
      return { success: false, error: 'Untrusted renderer.' };
    }
    if (!checkIpcRateLimit('argus-open-new-window', 6, 10000)) {
      return { success: false, error: 'Please wait a moment before opening another window.' };
    }
    try {
      createArgusStandaloneWindow();
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Could not open a new ARGUS window.'
      };
    }
  });

  ipcMain.handle('argus-broker-vault-status', async (event) => {
    if (!isTrustedRenderer(event, 'argus-broker-vault-status')) {
      return {
        success: false,
        error: 'Untrusted renderer.'
      };
    }

    if (!checkIpcRateLimit('argus-broker-vault-status', 30, 10000)) {
      return {
        success: false,
        error: 'Rate limit exceeded. Please wait a moment.'
      };
    }

    try {
      await ensureBrokerEncryptionAvailable();
      const vault = readBrokerVault();
      return buildVaultStatusResponse(vault);
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Unable to read broker vault.'
      };
    }
  });

  ipcMain.handle(
    'argus-broker-vault-save',
    async (event, payload = {}) => {
      if (!isTrustedRenderer(event, 'argus-broker-vault-save')) {
        return {
          success: false,
          error: 'Untrusted renderer.'
        };
      }

      if (!checkIpcRateLimit('argus-broker-vault-save', 15, 10000)) {
        return {
          success: false,
          error: 'Too many save requests. Please wait a moment.'
        };
      }

      try {
        if (
          !payload ||
          !BROKER_VAULT_PROVIDERS.has(payload.broker) ||
          !BROKER_VAULT_MODES.has(payload.accountMode)
        ) {
          throw new Error(
            'Invalid broker or account mode.'
          );
        }

        await ensureBrokerEncryptionAvailable();

        const broker = payload.broker;
        const mode = payload.accountMode;
        const slotKey = brokerProfileSlotKey(broker, mode);
        const credentials =
          payload.credentials &&
          typeof payload.credentials === 'object'
            ? payload.credentials
            : {};

        const vault = readBrokerVault();

        for (const legacyBroker of BROKER_VAULT_PROVIDERS) {
          const legacyProf = vault.profiles[legacyBroker];
          if (legacyProf?.encrypted) {
            const legacyMode = legacyProf.accountMode === 'REAL' ? 'REAL' : 'PAPER';
            const legacySlot = brokerProfileSlotKey(legacyBroker, legacyMode);
            if (!vault.profiles[legacySlot]) {
              vault.profiles[legacySlot] = legacyProf;
            }
          }
        }

        const existing = resolveBrokerProfile(vault, broker, mode);
        const modeLabel = mode === 'REAL' ? 'LIVE (Real Money)' : 'PAPER';

        let profile;

        if (broker === 'LOCAL_SIMULATION') {
          vault.activeBroker = 'LOCAL_SIMULATION';
          vault.accountMode = 'PAPER';
          vault.updatedAt = new Date().toISOString();
          writeBrokerVault(vault);
          return {
            ...buildVaultStatusResponse(vault),
            broker: 'LOCAL_SIMULATION',
            accountMode: 'PAPER',
            display: {}
          };
        }

        if (MT5_BROKER_PROVIDERS.has(broker)) {
          const brokerTitle = BROKER_DISPLAY_NAMES[broker] || broker;
          const login = String(credentials.login || '').replace(/[^\d]/g, '').trim();
          const password = String(credentials.password || '');
          const server = String(credentials.server || '').replace(/[<>'"`;|&$]/g, '').trim();
          const terminalPath = String(
            credentials.terminalPath || ''
          ).replace(/[<>'"`;|&$]/g, '').trim();

          if (
            !login &&
            !existing?.encrypted?.login
          ) {
            throw new Error(
              `${brokerTitle} ${modeLabel} Account Login ID is required.`
            );
          }

          if (
            !password &&
            !existing?.encrypted?.password
          ) {
            throw new Error(
              `${brokerTitle} ${modeLabel} Master Password is required.`
            );
          }

          const defaultSrv =
            MT5_DEFAULT_SERVERS[broker]?.[mode] ||
            (mode === 'REAL' ? `${broker}-Live` : `${broker}-Demo`);
          const resolvedServer =
            server ||
            existing?.display?.server ||
            defaultSrv;

          const encrypted = {
            login: login
              ? await encryptBrokerSecret(login)
              : existing.encrypted.login,

            password: password
              ? await encryptBrokerSecret(password)
              : existing.encrypted.password,

            server: server
              ? await encryptBrokerSecret(server)
              : existing?.encrypted?.server ||
                await encryptBrokerSecret(resolvedServer),

            terminalPath: terminalPath
              ? await encryptBrokerSecret(terminalPath)
              : existing?.encrypted?.terminalPath || ''
          };

          const resolvedLogin =
            login
              ? maskBrokerValue(login)
              : existing?.display?.login || '';

          profile = {
            broker,
            accountMode: mode,
            encrypted,
            display: {
              login: resolvedLogin,
              server: resolvedServer,
              terminalPathConfigured: Boolean(
                terminalPath ||
                existing?.display?.terminalPathConfigured
              )
            },
            updatedAt: new Date().toISOString()
          };
        } else if (broker === 'KRAKEN_SPOT') {
          const rawQuote = String(credentials.quoteCurrency || existing?.display?.quoteCurrency || 'EUR').trim().toUpperCase();
          if (rawQuote.includes('USDT')) {
            throw new Error(
              'EU MiCA Compliance Guard: USDT spot trading is disabled on Kraken Spot. Select EUR or USDC.'
            );
          }
          const quoteCurrency = rawQuote === 'USDC' ? 'USDC' : 'EUR';
          const apiKey = String(credentials.apiKey || '').replace(/[^A-Za-z0-9+/=_-]/g, '').trim();
          const secretKey = String(credentials.secretKey || '').replace(/[^A-Za-z0-9+/=_-]/g, '').trim();

          if (mode === 'REAL') {
            if (!apiKey && !existing?.encrypted?.apiKey) {
              throw new Error(`Kraken Spot ${modeLabel} Trade-Only API Key is required.`);
            }
            if (!secretKey && !existing?.encrypted?.secretKey) {
              throw new Error(`Kraken Spot ${modeLabel} Private Key (Base64) is required.`);
            }
          }

          const encrypted = {
            apiKey: apiKey
              ? await encryptBrokerSecret(apiKey)
              : existing?.encrypted?.apiKey || '',
            secretKey: secretKey
              ? await encryptBrokerSecret(secretKey)
              : existing?.encrypted?.secretKey || ''
          };
          const resolvedApiKey = apiKey
            ? maskBrokerValue(apiKey)
            : existing?.display?.apiKey || '';

          profile = {
            broker: 'KRAKEN_SPOT',
            accountMode: mode,
            encrypted,
            display: {
              apiKey: resolvedApiKey,
              quoteCurrency
            },
            updatedAt: new Date().toISOString()
          };
        } else {
          const apiKey = String(
            credentials.apiKey || ''
          ).replace(/[^A-Za-z0-9_-]/g, '').trim();

          const secretKey = String(
            credentials.secretKey || ''
          ).trim();

          if (
            !apiKey &&
            !existing?.encrypted?.apiKey
          ) {
            throw new Error(
              `Alpaca ${modeLabel} API Key ID is required.`
            );
          }

          if (
            !secretKey &&
            !existing?.encrypted?.secretKey
          ) {
            throw new Error(
              `Alpaca ${modeLabel} Secret Key is required.`
            );
          }

          const resolvedApiKey =
            apiKey
              ? maskBrokerValue(apiKey)
              : existing?.display?.apiKey || '';

          profile = {
            broker,
            accountMode: mode,
            encrypted: {
              apiKey: apiKey
                ? await encryptBrokerSecret(apiKey)
                : existing.encrypted.apiKey,

              secretKey: secretKey
                ? await encryptBrokerSecret(secretKey)
                : existing.encrypted.secretKey
            },
            display: {
              apiKey: resolvedApiKey
            },
            updatedAt: new Date().toISOString()
          };
        }

        vault.profiles[slotKey] = profile;
        vault.profiles[broker] = profile;
        vault.activeBroker = broker;
        vault.accountMode = mode;
        vault.updatedAt = new Date().toISOString();

        writeBrokerVault(vault);

        return {
          ...buildVaultStatusResponse(vault),
          broker,
          accountMode: mode,
          display: profile.display
        };
      } catch (error) {
        return {
          success: false,
          error:
            error.message ||
            'Unable to save broker credentials.'
        };
      }
    }
  );

  ipcMain.handle(
    'argus-broker-switch-mode',
    async (event, payload = {}) => {
      if (!isTrustedRenderer(event, 'argus-broker-switch-mode')) {
        return {
          success: false,
          error: 'Untrusted renderer.'
        };
      }

      if (!checkIpcRateLimit('argus-broker-switch-mode', 15, 10000)) {
        return {
          success: false,
          error: 'Too many mode switch requests. Please wait a moment.'
        };
      }

      try {
        await ensureBrokerEncryptionAvailable();
        const vault = readBrokerVault();

        const targetBroker = BROKER_VAULT_PROVIDERS.has(payload?.broker)
          ? payload.broker
          : vault.activeBroker || 'ROBOFOREX_MT5';
        const targetMode = payload?.accountMode === 'REAL' ? 'REAL' : 'PAPER';

        const targetProfile = resolveBrokerProfile(vault, targetBroker, targetMode);
        const status = safeBrokerProfileStatus(targetProfile, targetBroker, targetMode);

        if (targetMode === 'REAL' && !status.hasCredentials) {
          const brokerLabel =
            BROKER_DISPLAY_NAMES[targetBroker] || targetBroker;
          return {
            success: false,
            missingCredentials: true,
            broker: targetBroker,
            accountMode: targetMode,
            error: `No saved LIVE (${brokerLabel}) credentials found. Please enter and save your Live ${brokerLabel} credentials in the Broker Vault first.`
          };
        }

        vault.activeBroker = targetBroker;
        vault.accountMode = targetMode;
        if (targetProfile) {
          vault.profiles[targetBroker] = targetProfile;
        }
        vault.updatedAt = new Date().toISOString();

        writeBrokerVault(vault);
        return buildVaultStatusResponse(vault);
      } catch (error) {
        return {
          success: false,
          error: error.message || 'Unable to switch broker account mode.'
        };
      }
    }
  );

  ipcMain.handle(
    'argus-broker-vault-clear',
    async (event, brokerOrPayload) => {
      if (!isTrustedRenderer(event, 'argus-broker-vault-clear')) {
        return {
          success: false,
          error: 'Untrusted renderer.'
        };
      }

      const broker =
        typeof brokerOrPayload === 'string'
          ? brokerOrPayload
          : brokerOrPayload?.broker;
      const requestedMode =
        typeof brokerOrPayload === 'object' && brokerOrPayload !== null
          ? brokerOrPayload.accountMode
          : null;

      if (!BROKER_VAULT_PROVIDERS.has(broker)) {
        return {
          success: false,
          error: 'Unsupported broker.'
        };
      }

      try {
        const vault = readBrokerVault();

        if (requestedMode && BROKER_VAULT_MODES.has(requestedMode)) {
          const slotKey = brokerProfileSlotKey(broker, requestedMode);
          delete vault.profiles[slotKey];
          if (vault.profiles[broker]?.accountMode === requestedMode) {
            delete vault.profiles[broker];
          }
          if (vault.activeBroker === broker && vault.accountMode === requestedMode) {
            vault.accountMode = 'PAPER';
          }
        } else {
          delete vault.profiles[broker];
          delete vault.profiles[brokerProfileSlotKey(broker, 'PAPER')];
          delete vault.profiles[brokerProfileSlotKey(broker, 'REAL')];
          if (vault.activeBroker === broker) {
            vault.accountMode = 'PAPER';
          }
        }

        vault.updatedAt = new Date().toISOString();
        writeBrokerVault(vault);

        return buildVaultStatusResponse(vault);
      } catch (error) {
        return {
          success: false,
          error:
            error.message ||
            'Unable to clear broker credentials.'
        };
      }
    }
  );

  ipcMain.handle(
    'argus-test-broker-connection',
    async (event, requestPayload = {}) => {
      if (!isTrustedRenderer(event, 'argus-test-broker-connection')) {
        return {
          success: false,
          error: 'Untrusted renderer.'
        };
      }

      if (!checkIpcRateLimit('argus-test-broker-connection', 25, 10000)) {
        return {
          success: false,
          error: 'Broker request rate limit exceeded. Please wait a moment.'
        };
      }

      const allowedRuntimeActions = new Set([
        'TEST_BROKER_CONNECTION',
        'GET_ALPACA_QUOTE',
        'SUBMIT_ALPACA_PAPER_TEST_ORDER',
        'RUN_ALPACA_PAPER_AUTOPILOT_STEP',
        'GET_ALPACA_PAPER_STATE',
        'RESET_ALPACA_PAPER_BASELINE',
        'GET_MT5_STATE',
        'RUN_MT5_AUTOPILOT_STEP',
        'GET_KRAKEN_SPOT_STATE',
        'RUN_KRAKEN_SPOT_AUTOPILOT_STEP',
        'RUN_STRATEGY_BACKTEST',
        'SETTLE_HIGH_WATER_MARK'
      ]);

      const requestedAction =
        typeof requestPayload?.action === 'string'
          ? requestPayload.action
          : 'TEST_BROKER_CONNECTION';

      if (!allowedRuntimeActions.has(requestedAction)) {
        return {
          success: false,
          error: 'Unsupported broker runtime action.'
        };
      }

      const rawSymbolField =
        typeof requestPayload?.symbol === 'string'
          ? requestPayload.symbol.trim()
          : '';

      const requestedSymbol = rawSymbolField
        ? normalizeIpcArgusSymbol(rawSymbolField)
        : 'BTC/USD';

      if (
        !requestedSymbol ||
        !/^[A-Z0-9][A-Z0-9._-]{0,14}(\/[A-Z0-9]{1,10})?$/
          .test(requestedSymbol)
      ) {
        return {
          success: false,
          symbol: rawSymbolField,
          error: 'Invalid market-data symbol.'
        };
      }

      const requestedBroker =
        requestPayload?.broker && BROKER_VAULT_PROVIDERS.has(requestPayload.broker)
          ? requestPayload.broker
          : null;

      const requestedMode =
        requestPayload?.accountMode === 'REAL' ||
        requestPayload?.accountMode === 'PAPER'
          ? requestPayload.accountMode
          : null;

      try {
        let runtimeProfile;
        if (
          requestedAction === 'RUN_STRATEGY_BACKTEST' ||
          requestedAction === 'SETTLE_HIGH_WATER_MARK'
        ) {
          try {
            runtimeProfile = await loadBrokerRuntimeProfile(requestedBroker, requestedMode);
          } catch {
            runtimeProfile = {
              broker: requestedBroker || 'ROBOFOREX_MT5',
              accountMode: requestedMode || 'PAPER',
              credentials: {}
            };
          }
          if (requestedAction === 'RUN_STRATEGY_BACKTEST' && runtimeProfile.broker !== 'ALPACA') {
            try {
              const vaultSnap = readBrokerVault();
              const alpacaSlot =
                vaultSnap.profiles?.ALPACA_PAPER ||
                vaultSnap.profiles?.ALPACA_REAL ||
                vaultSnap.profiles?.ALPACA;
              if (alpacaSlot) {
                const dataProf = await loadBrokerRuntimeProfile(
                  'ALPACA',
                  alpacaSlot.accountMode === 'REAL' ? 'REAL' : 'PAPER'
                );
                if (dataProf?.credentials?.apiKey && dataProf?.credentials?.secretKey) {
                  runtimeProfile.marketDataCredentials = dataProf.credentials;
                }
              }
            } catch {
              // Optional read-only market-data credentials for stock/ETF backtests
            }
          }
        } else {
          runtimeProfile = await loadBrokerRuntimeProfile(requestedBroker, requestedMode);
        }
        runtimeProfile.symbol = requestedSymbol;

        const enginePath = resolveArgusEnginePath();

        if (!fs.existsSync(enginePath)) {
          return {
            success: false,
            error: 'Standalone ARGUS engine was not found.'
          };
        }

        const argusDataDir = getArgusDataDir();
        fs.mkdirSync(argusDataDir, { recursive: true });
        const engineTmpDir = getArgusEngineTempDir();

        const backgroundBrokerActions = new Set([
          'GET_ALPACA_PAPER_STATE',
          'RUN_ALPACA_PAPER_AUTOPILOT_STEP',
          'GET_MT5_STATE',
          'RUN_MT5_AUTOPILOT_STEP',
          'GET_KRAKEN_SPOT_STATE',
          'RUN_KRAKEN_SPOT_AUTOPILOT_STEP'
        ]);
        const isBackgroundAction = backgroundBrokerActions.has(requestedAction);
        const senderId = event?.sender?.id || 0;
        const dedupeKey = isBackgroundAction
          ? `broker:${senderId}:${runtimeProfile.broker}:${runtimeProfile.accountMode}:${requestedAction}`
          : null;

        return await enqueueEngineTask({
          dedupeKey,
          priority: !isBackgroundAction,
          run: () =>
            new Promise((resolve) => {
              let child = null;
              let stdoutData = '';
              let stderrData = '';
              let timer = null;
              let settled = false;
              let aborted = false;

              const finishResult = (result) => {
                if (settled) return;
                settled = true;
                if (timer) {
                  clearTimeout(timer);
                  timer = null;
                }
                if (child && child.stdin && !child.stdin.destroyed) {
                  try {
                    child.stdin.end();
                  } catch {
                    // Ignore stdin cleanup errors.
                  }
                }
                resolve(result);
              };

              try {
                child = spawn(enginePath, [], {
                  env: buildSanitizedEngineEnv({
                    TEMP: engineTmpDir,
                    TMP: engineTmpDir,
                    ARGUS_ACTION: requestedAction,
                    ARGUS_SYMBOL: requestedSymbol,
                    ARGUS_BROKER: runtimeProfile.broker,
                    ARGUS_ACCOUNT_MODE: runtimeProfile.accountMode,
                    ARGUS_KRAKEN_QUOTE: runtimeProfile.credentials?.quoteCurrency || 'EUR',
                    ARGUS_LIVE_TRADING_ENABLED:
                      runtimeProfile.accountMode === 'REAL' ? 'true' : 'false',
                    ARGUS_REINVEST_MODE:
                      requestPayload?.reinvestMode === 'CUSTOM' ||
                      requestPayload?.reinvestMode === 'FIXED_LOT'
                        ? requestPayload.reinvestMode
                        : 'AUTO',
                    ARGUS_CUSTOM_CAP_USD: String(
                      Number.isFinite(Number(requestPayload?.customCapUsd))
                        ? Math.max(0, Number(requestPayload.customCapUsd))
                        : 0
                    ),
                    ARGUS_FIXED_LOT_SIZE: String(
                      Number.isFinite(Number(requestPayload?.fixedLotSize))
                        ? Math.max(0.01, Number(requestPayload.fixedLotSize))
                        : 0.10
                    ),
                    ARGUS_RISK_PCT: String(
                      Number.isFinite(Number(requestPayload?.riskPct))
                        ? Math.min(3.0, Math.max(0.25, Number(requestPayload.riskPct)))
                        : 1.0
                    ),
                    ARGUS_SIZING_MODE:
                      requestPayload?.pineConfig?.sizingMode === 'FIXED_CURRENCY_RISK' ||
                      requestPayload?.pineConfig?.sizingMode === 'FIXED_LOT'
                        ? requestPayload.pineConfig.sizingMode
                        : 'RISK_PCT_EQUITY',
                    ARGUS_FIXED_RISK_CURRENCY: String(
                      Number.isFinite(Number(requestPayload?.pineConfig?.fixedRiskCurrency))
                        ? Math.min(100000, Math.max(1, Number(requestPayload.pineConfig.fixedRiskCurrency)))
                        : 50
                    ),
                    ARGUS_BACKTEST_MONTHS: String(
                      Number.isFinite(Number(requestPayload?.months))
                        ? Math.min(12, Math.max(1, Math.round(Number(requestPayload.months))))
                        : 6
                    ),
                    ARGUS_PINE_CONFIG: requestPayload?.pineConfig
                      ? JSON.stringify(requestPayload.pineConfig)
                      : '',
                    ARGUS_SETTLED_PROFIT: String(
                      Number.isFinite(Number(requestPayload?.settledProfit))
                        ? Math.max(0, Number(requestPayload.settledProfit))
                        : 0
                    ),
                    ARGUS_STATE_FILE: path.join(
                      argusDataDir,
                      'argus_paper_state.json'
                    ),
                    ARGUS_ORDER_LEDGER_FILE: path.join(
                      argusDataDir,
                      'argus_order_ledger.sqlite3'
                    ),
                    ARGUS_GUARD_CONFIG_FILE: guardConfigPath(),
                    ARGUS_GUARD_STATE_FILE: guardStatePath(),
                    ARGUS_LIVE_STATUS_FILE: liveStatusPath()
                  }),
                  cwd: argusDataDir,
                  windowsHide: true,
                  stdio: ['pipe', 'pipe', 'pipe']
                });

                const runtimeTimeoutMs =
                  requestedAction === 'RUN_STRATEGY_BACKTEST'
                    ? 120000
                    : requestedAction === 'RUN_ALPACA_PAPER_AUTOPILOT_STEP' ||
                        requestedAction === 'RUN_MT5_AUTOPILOT_STEP'
                      ? 45000
                      : 25000;

                activeEngineChildren.add(child);
                child.once('exit', () => {
                  activeEngineChildren.delete(child);
                  cleanupStaleEngineTempDirs(false);
                });

                timer = setTimeout(async () => {
                  if (aborted || settled) return;
                  aborted = true;
                  timer = null;
                  if (child && child.exitCode === null) {
                    await killProcessTree(child);
                  }
                  finishResult({
                    success: false,
                    error:
                      requestedAction === 'RUN_ALPACA_PAPER_AUTOPILOT_STEP' ||
                      requestedAction === 'RUN_MT5_AUTOPILOT_STEP'
                        ? 'Autopilot execution timed out.'
                        : 'Broker connection test timed out.'
                  });
                }, runtimeTimeoutMs);

                child.stdout.on('data', async (data) => {
                  if (aborted || settled) return;
                  stdoutData += data.toString();

                  if (stdoutData.length > 1000000) {
                    aborted = true;
                    if (timer) {
                      clearTimeout(timer);
                      timer = null;
                    }
                    if (child && child.exitCode === null) {
                      await killProcessTree(child);
                    }
                    finishResult({
                      success: false,
                      error:
                        'Broker connection response exceeded the permitted size.'
                    });
                  }
                });

                child.stderr.on('data', (data) => {
                  if (stderrData.length < 50000) {
                    stderrData += data.toString();
                  }
                });

                child.on('error', (error) => {
                  if (aborted || settled) return;
                  finishResult({
                    success: false,
                    error: `Failed to start ARGUS engine: ${error.message}`
                  });
                });

                child.on('close', (exitCode) => {
                  if (aborted || settled) return;

                  const output = stdoutData.trim();

                  if (!output) {
                    finishResult({
                      success: false,
                      error:
                        stderrData.trim() ||
                        `ARGUS engine returned no broker output (code ${exitCode}).`
                    });
                    return;
                  }

                  try {
                    const parsed = JSON.parse(output);

                    if (exitCode !== 0 || parsed.success !== true) {
                      finishResult({
                        success: false,
                        broker: parsed.broker || runtimeProfile.broker,
                        accountMode:
                          parsed.accountMode || runtimeProfile.accountMode,
                        error:
                          parsed.error ||
                          parsed.message ||
                          stderrData.trim() ||
                          `Broker connection test failed (code ${exitCode}).`
                      });
                      return;
                    }

                    finishResult(parsed);
                  } catch (error) {
                    finishResult({
                      success: false,
                      error:
                        stderrData.trim() ||
                        `Invalid broker JSON: ${error.message}`
                    });
                  }
                });

                child.stdin.end(JSON.stringify(runtimeProfile));
              } catch (spawnErr) {
                finishResult({
                  success: false,
                  error:
                    spawnErr.message || 'Unable to launch ARGUS engine.'
                });
              }
            })
        });
      } catch (error) {
        return {
          success: false,
          error:
            error.message ||
            'Unable to test broker connection.'
        };
      }
    }
  );

  ipcMain.handle(
    'argus-create-checkout-session',
    async (event, payload = {}) => {
      if (!isTrustedRenderer(event, 'argus-create-checkout-session')) {
        return { success: false, error: 'Untrusted renderer.' };
      }

      if (!checkIpcRateLimit('argus-create-checkout-session', 6, 15000)) {
        return {
          success: false,
          error: 'Too many checkout requests. Please wait a few seconds.'
        };
      }

      try {
        const cleanEmail = String(payload?.clientEmail || '')
          .trim()
          .toLowerCase();

        if (!isValidEmail(cleanEmail)) {
          return {
            success: false,
            error: 'Please enter a valid licensed client email address.'
          };
        }

        const rawProfit = Number(payload?.weeklyProfitUsd || 0);
        const weeklyProfitUsd =
          Number.isFinite(rawProfit) && rawProfit > 0 ? rawProfit : 0;
        const rawRealized = Number(payload?.realizedProfitUsd ?? weeklyProfitUsd);
        const realizedProfitUsd =
          Number.isFinite(rawRealized) && rawRealized > 0 ? rawRealized : weeklyProfitUsd;

        const rawCents = Math.round(Number(payload?.feeCentsEur || 0));
        const feeCentsEur = Math.max(
          MIN_STRIPE_CHARGE_CENTS_EUR,
          Number.isFinite(rawCents) ? rawCents : MIN_STRIPE_CHARGE_CENTS_EUR
        );
        const rawAcctHash = String(payload?.clientAccountHash || '').trim().toLowerCase();
        const clientAccountHash = /^[a-f0-9]{64}$/.test(rawAcctHash) ? rawAcctHash : '';
        const accountCurrency =
          String(payload?.accountCurrency || 'USD').trim().toUpperCase() === 'EUR' ? 'EUR' : 'USD';

        const data = await httpsJsonRequest(ARGUS_CHECKOUT_ENDPOINT, {
          method: 'POST',
          body: {
            clientEmail: cleanEmail,
            weeklyProfitUsd,
            realizedProfitUsd,
            feeCentsEur,
            clientAccountHash,
            accountCurrency
          },
          timeoutMs: 15000
        });

        if (!data?.success || typeof data?.checkoutUrl !== 'string') {
          return {
            success: false,
            error:
              data?.error || 'Could not generate Stripe checkout session.'
          };
        }

        const parsedUrl = new URL(data.checkoutUrl);
        const allowedHosts = new Set([
          'buy.stripe.com',
          'checkout.stripe.com'
        ]);

        if (
          parsedUrl.protocol !== 'https:' ||
          !allowedHosts.has(parsedUrl.hostname.toLowerCase())
        ) {
          return {
            success: false,
            error: 'Returned checkout URL failed host verification.'
          };
        }

        return {
          success: true,
          checkoutUrl: parsedUrl.href,
          sessionId: data.sessionId || null,
          lockedAmountEur:
            data.lockedAmountEur || (feeCentsEur / 100).toFixed(2)
        };
      } catch (error) {
        return {
          success: false,
          error:
            error.message || 'Could not connect to Stripe billing service.'
        };
      }
    }
  );

  ipcMain.handle(
    'argus-check-license-status',
    async (event, payload = {}) => {
      if (!isTrustedRenderer(event, 'argus-check-license-status')) {
        return { success: false, error: 'Untrusted renderer.' };
      }

      if (!checkIpcRateLimit('argus-check-license-status', 20, 10000)) {
        return {
          success: false,
          error: 'License check rate limit exceeded.'
        };
      }

      try {
        const cleanEmail = String(payload?.clientEmail || '')
          .trim()
          .toLowerCase();

        if (!isValidEmail(cleanEmail)) {
          return {
            success: false,
            error: 'Valid client email is required.'
          };
        }

        const rawAcctHash = String(payload?.clientAccountHash || '').trim().toLowerCase();
        const clientAccountHash = /^[a-f0-9]{64}$/.test(rawAcctHash) ? rawAcctHash : '';
        const realizedProfitUsd = Number.isFinite(Number(payload?.realizedProfitUsd))
          ? Math.max(0, Number(payload.realizedProfitUsd))
          : 0;
        const accountCurrency =
          String(payload?.accountCurrency || 'USD').trim().toUpperCase() === 'EUR' ? 'EUR' : 'USD';

        const qs = new URLSearchParams({ clientEmail: cleanEmail });
        if (clientAccountHash) qs.set('clientAccountHash', clientAccountHash);
        if (realizedProfitUsd > 0) qs.set('realizedProfitUsd', realizedProfitUsd.toFixed(2));
        qs.set('accountCurrency', accountCurrency);

        const targetUrl = `${ARGUS_LICENSE_STATUS_ENDPOINT}?${qs.toString()}`;

        const data = await httpsJsonRequest(targetUrl, {
          method: 'GET',
          timeoutMs: 10000
        });

        const cleanRevokedReason =
          typeof data?.revokedReason === 'string'
            ? data.revokedReason.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, 320)
            : '';
        return {
          success: Boolean(data?.success),
          licensed: Boolean(data?.licensed),
          revoked: Boolean(data?.revoked),
          feeOverdueLocked: Boolean(data?.feeOverdueLocked),
          revokedReason: cleanRevokedReason,
          status: data?.status || 'UNKNOWN',
          serverNowMs: Number(data?.serverNowMs || 0) || null,
          cycleStartMs: Number(data?.cycleStartMs || 0) || null,
          cycleExpiresAtMs: Number(data?.cycleExpiresAtMs || data?.expiresAtMs || 0) || null,
          unlockedAtMs: data?.unlockedAtMs || null,
          expiresAtMs: data?.expiresAtMs || null,
          daysRemaining: Number(data?.daysRemaining || 0),
          settledHighWaterMarkUsd:
            typeof data?.settledHighWaterMarkUsd === 'number'
              ? Number(data.settledHighWaterMarkUsd)
              : undefined,
          settledHighWaterMarkEur:
            typeof data?.settledHighWaterMarkEur === 'number'
              ? Number(data.settledHighWaterMarkEur)
              : undefined,
          realizedProfitFloorUsd:
            typeof data?.realizedProfitFloorUsd === 'number'
              ? Number(data.realizedProfitFloorUsd)
              : undefined,
          unpaidFeeEur:
            typeof data?.unpaidFeeEur === 'number' ? Number(data.unpaidFeeEur) : undefined,
          accountBound: Boolean(data?.accountBound),
          unlockPin: data?.unlockPin || null,
          lastPaymentEur: Number(data?.lastPaymentEur || 0)
        };
      } catch (error) {
        return {
          success: false,
          error: error.message || 'Unable to verify cloud license status.'
        };
      }
    }
  );

  ipcMain.handle('argus-verify-founder-token', async (event, payload = {}) => {
    if (!isTrustedRenderer(event, 'argus-verify-founder-token')) {
      return { valid: false, error: 'Untrusted renderer.' };
    }
    if (!checkIpcRateLimit('argus-verify-founder-token', 10, 10000)) {
      return { valid: false, error: 'Rate limit exceeded.' };
    }
    const rawToken = String(payload?.token || '').trim().toLowerCase();
    const digest = crypto
      .createHash('sha256')
      .update(`ARGUS_FOUNDER_SALT_V1::${rawToken}`)
      .digest('hex');
    return {
      valid: digest === 'c1425c6bdab49b718141051b39b08829dd65160be282d0b43be89108ed610e8c'
    };
  });

  ipcMain.handle('argus-live-status-read', async (event) => {
    if (!isTrustedRenderer(event, 'argus-live-status-read')) {
      return { success: false, error: 'Untrusted renderer.' };
    }
    return readArgusLiveStatusSnapshot();
  });

  ipcMain.handle('argus-open-external', async (event, rawUrl) => {
    if (!isTrustedRenderer(event, 'argus-open-external')) {
      return { success: false, error: 'Untrusted renderer.' };
    }

    if (!checkIpcRateLimit('argus-open-external', 6, 15000)) {
      return { success: false, error: 'Too many external browser requests.' };
    }

    try {
      if (typeof rawUrl !== 'string' || rawUrl.length > 2048) {
        return { success: false, error: 'Invalid checkout URL.' };
      }

      const parsed = new URL(rawUrl);
      const allowedHosts = new Set([
        'buy.stripe.com',
        'checkout.stripe.com'
      ]);

      if (
        parsed.protocol !== 'https:' ||
        !allowedHosts.has(parsed.hostname.toLowerCase()) ||
        parsed.username ||
        parsed.password
      ) {
        return { success: false, error: 'Checkout URL is not permitted.' };
      }

      await shell.openExternal(parsed.href);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Could not open Stripe checkout.'
      };
    }
  });

  ipcMain.handle('argus-fetch-bulletins', async (event, options = {}) => {
    if (!isTrustedRenderer(event, 'argus-fetch-bulletins')) {
      return { success: false, error: 'Untrusted renderer.' };
    }

    if (!checkIpcRateLimit('argus-fetch-bulletins', 12, 15000)) {
      return {
        success: Boolean(bulletinsMemoryCache.payload),
        cached: true,
        ...(bulletinsMemoryCache.payload || { bulletins: [] })
      };
    }

    const forceRefresh = Boolean(options?.forceRefresh);
    const nowMs = Date.now();
    if (
      !forceRefresh &&
      bulletinsMemoryCache.payload &&
      nowMs - bulletinsMemoryCache.fetchedAtMs < ARGUS_BULLETINS_CACHE_TTL_MS
    ) {
      return {
        success: true,
        cached: true,
        ...bulletinsMemoryCache.payload
      };
    }

    const autoItems = generateAutomatedMarketAdvisories(nowMs);
    const cacheBust = Math.floor(nowMs / ARGUS_BULLETINS_CACHE_TTL_MS);

    const [remoteRes, alpacaStatusRes, alpacaCalRes] = await Promise.allSettled([
      httpsJsonRequest(`${ARGUS_BULLETINS_ENDPOINT}?v=${cacheBust}`, {
        method: 'GET',
        timeoutMs: 8000
      }),
      fetchOfficialAlpacaStatusAdvisories(),
      fetchOfficialAlpacaCalendarAdvisories(forceRefresh)
    ]);

    const remoteClean =
      remoteRes.status === 'fulfilled'
        ? sanitizeBulletinPayload(remoteRes.value)
        : sanitizeBulletinPayload({ bulletins: [] });
    const alpacaStatusItems =
      alpacaStatusRes.status === 'fulfilled' ? alpacaStatusRes.value : [];
    const alpacaCalItems =
      alpacaCalRes.status === 'fulfilled' ? alpacaCalRes.value : [];

    const mergedBulletins = mergeAutomatedAndRemoteBulletins(
      remoteClean.bulletins,
      autoItems,
      alpacaStatusItems,
      alpacaCalItems
    );

    const combinedPayload = {
      schemaVersion: remoteClean.schemaVersion || 1,
      updatedAt: new Date(nowMs).toISOString(),
      latestArgusVersion: remoteClean.latestArgusVersion || '',
      portalUrl: remoteClean.portalUrl,
      bulletins: mergedBulletins
    };

    bulletinsMemoryCache = { fetchedAtMs: nowMs, payload: combinedPayload };
    return {
      success: true,
      cached: false,
      ...combinedPayload
    };
  });

  ipcMain.handle('argus-open-advisory-url', async (event, rawUrl) => {
    if (!isTrustedRenderer(event, 'argus-open-advisory-url')) {
      return { success: false, error: 'Untrusted renderer.' };
    }

    if (!checkIpcRateLimit('argus-open-advisory-url', 8, 15000)) {
      return { success: false, error: 'Too many advisory link requests.' };
    }

    const verifiedHref = isAllowedAdvisoryUrl(rawUrl);
    if (!verifiedHref) {
      return { success: false, error: 'Advisory URL is not on the official allowlist.' };
    }

    try {
      await shell.openExternal(verifiedHref);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.message || 'Could not open advisory URL.'
      };
    }
  });

  ipcMain.handle('argus-orderflow-telemetry', async (event, payload = {}) => {
    if (!isTrustedRenderer(event, 'argus-orderflow-telemetry')) {
      return { success: false, error: 'Untrusted renderer.' };
    }

    if (!checkIpcRateLimit('argus-orderflow-telemetry', 35, 10000)) {
      return {
        success: false,
        error: 'Telemetry rate limit exceeded.'
      };
    }

    let vault;
    try {
      vault = readBrokerVault();
    } catch {
      vault = defaultBrokerVault();
    }

    const activeBroker =
      payload?.broker && BROKER_VAULT_PROVIDERS.has(payload.broker)
        ? payload.broker
        : BROKER_VAULT_PROVIDERS.has(vault.activeBroker)
          ? vault.activeBroker
          : 'ROBOFOREX_MT5';
    const activeMode =
      payload?.accountMode === 'REAL' || payload?.accountMode === 'PAPER'
        ? payload.accountMode
        : vault.accountMode === 'REAL'
          ? 'REAL'
          : 'PAPER';

    let runtimeProfile = {
      broker: activeBroker,
      accountMode: activeMode,
      credentials: {}
    };

    if (MT5_BROKER_PROVIDERS.has(activeBroker)) {
      const mt5Prof = resolveBrokerProfile(vault, activeBroker, activeMode);
      if (mt5Prof?.encrypted?.login && mt5Prof?.encrypted?.password) {
        try {
          runtimeProfile = await loadBrokerRuntimeProfile(activeBroker, activeMode);
        } catch (credErr) {
          return {
            success: false,
            error: credErr.message || 'Unable to decrypt saved MT5 credentials.'
          };
        }
      }
    } else if (activeBroker === 'KRAKEN_SPOT') {
      try {
        runtimeProfile = await loadBrokerRuntimeProfile('KRAKEN_SPOT', activeMode);
      } catch (credErr) {
        return {
          success: false,
          error: credErr.message || 'Unable to load saved Kraken Spot profile.'
        };
      }
    }

    const alpacaDataProf =
      resolveBrokerProfile(vault, 'ALPACA', activeMode) ||
      resolveBrokerProfile(vault, 'ALPACA', 'PAPER');
    if (alpacaDataProf?.encrypted?.apiKey && alpacaDataProf?.encrypted?.secretKey) {
      try {
        const dataProfile = await loadBrokerRuntimeProfile(
          'ALPACA',
          alpacaDataProf.accountMode === 'REAL' ? 'REAL' : 'PAPER'
        );
        if (dataProfile?.credentials?.apiKey && dataProfile?.credentials?.secretKey) {
          runtimeProfile.marketDataCredentials = dataProfile.credentials;
        }
      } catch {
        // Optional read-only market data credentials; continue gracefully if absent
      }
    }

    const allowedActions = new Set([
      'GET_L2',
      'FORCE_PAPER_TRADE',
      'SCAN_ALL_MARKETS',
      'CLOSE_ALL_POSITIONS',
      'RESET_PAPER_ACCOUNT'
    ]);

    const requestedAction =
      typeof payload.action === 'string' ? payload.action : 'GET_L2';

    const action = allowedActions.has(requestedAction)
      ? requestedAction
      : 'GET_L2';

    const symbol =
      typeof payload.symbol === 'string' && payload.symbol.trim()
        ? normalizeIpcArgusSymbol(payload.symbol) || 'BTC/USD'
        : 'BTC/USD';
    runtimeProfile.symbol = symbol;

    const isBackgroundTelemetry = action === 'GET_L2';
    if (isBackgroundTelemetry && priorityTaskPendingCount > 0) {
      return {
        success: true,
        skipped: true,
        reason: 'ENGINE_BUSY_SKIPPED'
      };
    }
    const senderId = event?.sender?.id || 0;
    const dedupeKey = isBackgroundTelemetry
      ? `telemetry:${senderId}:${runtimeProfile.broker}:${runtimeProfile.accountMode}:${symbol}`
      : null;

    return await enqueueEngineTask({
      dedupeKey,
      priority: !isBackgroundTelemetry,
      run: () =>
        new Promise((resolve) => {
          let child = null;
          let settled = false;
          let aborted = false;
          let timer = null;
          let stdoutData = '';
          let stderrData = '';

          const finish = (result) => {
            if (settled) return;
            settled = true;
            if (timer) {
              clearTimeout(timer);
              timer = null;
            }
            if (child && child.stdin && !child.stdin.destroyed) {
              try {
                child.stdin.end();
              } catch {
                // Ignore stdin cleanup errors.
              }
            }
            resolve(result);
          };

          try {
            const enginePath = resolveArgusEnginePath();

            if (!fs.existsSync(enginePath)) {
              finish({
                success: false,
                error: 'Standalone ARGUS engine was not found.'
              });
              return;
            }

            const argusDataDir = getArgusDataDir();
            fs.mkdirSync(argusDataDir, { recursive: true });
            const engineTmpDir = getArgusEngineTempDir();

            const stateFile = path.join(
              argusDataDir,
              'argus_paper_state.json'
            );

            const childEnvironment = buildSanitizedEngineEnv({
              TEMP: engineTmpDir,
              TMP: engineTmpDir,
              ARGUS_ACTION: action,
              ARGUS_SYMBOL: symbol,
              ARGUS_BROKER: runtimeProfile.broker,
              ARGUS_ACCOUNT_MODE: runtimeProfile.accountMode,
              ARGUS_KRAKEN_QUOTE: runtimeProfile.credentials?.quoteCurrency || 'EUR',
              ARGUS_LIVE_TRADING_ENABLED:
                runtimeProfile.accountMode === 'REAL' ? 'true' : 'false',
              ARGUS_AUTOPILOT: payload.autoPilotEnabled ? 'true' : 'false',
              ARGUS_REINVEST_MODE:
                payload.reinvestMode === 'CUSTOM' ||
                payload.reinvestMode === 'FIXED_LOT'
                  ? payload.reinvestMode
                  : 'AUTO',
              ARGUS_CUSTOM_CAP_USD: String(
                Number.isFinite(Number(payload.customCapUsd))
                  ? Math.max(0, Number(payload.customCapUsd))
                  : 0
              ),
              ARGUS_FIXED_LOT_SIZE: String(
                Number.isFinite(Number(payload.fixedLotSize))
                  ? Math.max(0.01, Number(payload.fixedLotSize))
                  : 0.10
              ),
              ARGUS_RISK_PCT: String(
                Number.isFinite(Number(payload.riskPct))
                  ? Math.min(3.0, Math.max(0.25, Number(payload.riskPct)))
                  : 1.0
              ),
              ARGUS_SIZING_MODE:
                payload?.pineConfig?.sizingMode === 'FIXED_CURRENCY_RISK' ||
                payload?.pineConfig?.sizingMode === 'FIXED_LOT'
                  ? payload.pineConfig.sizingMode
                  : 'RISK_PCT_EQUITY',
              ARGUS_FIXED_RISK_CURRENCY: String(
                Number.isFinite(Number(payload?.pineConfig?.fixedRiskCurrency))
                  ? Math.min(100000, Math.max(1, Number(payload.pineConfig.fixedRiskCurrency)))
                  : 50
              ),
              ARGUS_PINE_CONFIG: payload.pineConfig
                ? JSON.stringify(payload.pineConfig)
                : '',
              ARGUS_FORCE_SIDE:
                payload.forceSide === 'BUY' || payload.forceSide === 'SELL'
                  ? payload.forceSide
                  : '',
              ARGUS_STATE_FILE: stateFile,
              ARGUS_ORDER_LEDGER_FILE: path.join(
                argusDataDir,
                'argus_order_ledger.sqlite3'
              ),
              ARGUS_GUARD_CONFIG_FILE: guardConfigPath(),
              ARGUS_GUARD_STATE_FILE: guardStatePath(),
              ARGUS_LIVE_STATUS_FILE: liveStatusPath()
            });

            child = spawn(enginePath, [], {
              env: childEnvironment,
              cwd: argusDataDir,
              windowsHide: true,
              stdio: ['pipe', 'pipe', 'pipe']
            });

            activeEngineChildren.add(child);
            child.once('exit', () => {
              activeEngineChildren.delete(child);
              cleanupStaleEngineTempDirs(false);
            });

            timer = setTimeout(async () => {
              if (aborted || settled) return;
              aborted = true;
              timer = null;
              if (child && child.exitCode === null) {
                await killProcessTree(child);
              }
              finish({
                success: false,
                error: 'ARGUS engine timed out after 45 seconds.'
              });
            }, 45000);

            child.stdout.on('data', async (data) => {
              if (aborted || settled) return;
              stdoutData += data.toString();

              if (stdoutData.length > 1000000) {
                aborted = true;
                if (timer) {
                  clearTimeout(timer);
                  timer = null;
                }
                if (child && child.exitCode === null) {
                  await killProcessTree(child);
                }
                finish({
                  success: false,
                  error: 'ARGUS engine response exceeded the permitted size.'
                });
              }
            });

            child.stderr.on('data', (data) => {
              if (stderrData.length < 50000) {
                stderrData += data.toString();
              }
            });

            child.on('error', (error) => {
              if (aborted || settled) return;
              finish({
                success: false,
                error: `Failed to start ARGUS engine: ${error.message}`
              });
            });

            child.on('close', (exitCode) => {
              if (aborted || settled) return;

              const output = stdoutData.trim();

              if (!output) {
                finish({
                  success: false,
                  error:
                    stderrData.trim() ||
                    `ARGUS engine exited without output (code ${exitCode}).`
                });
                return;
              }

              try {
                const parsed = JSON.parse(output);

                if (exitCode !== 0) {
                  finish({
                    success: false,
                    error:
                      parsed.error ||
                      stderrData.trim() ||
                      `ARGUS engine exited with code ${exitCode}.`
                  });
                  return;
                }

                finish(parsed);
              } catch (error) {
                finish({
                  success: false,
                  error:
                    stderrData.trim() ||
                    `ARGUS engine returned invalid JSON: ${error.message}`
                });
              }
            });

            child.stdin.end(JSON.stringify(runtimeProfile));
          } catch (error) {
            finish({
              success: false,
              error: error.message || 'Unexpected ARGUS IPC error.'
            });
          }
        })
    });
  });
}

module.exports = {
  registerArgusIpcHandlers,
  cleanupStaleEngineTempDirs,
  shutdownArgusEngineProcesses,
  createArgusStandaloneWindow,
  getArgusDataDir,
  readArgusLiveStatusSnapshot,
  isAllowedRendererUrl
};
