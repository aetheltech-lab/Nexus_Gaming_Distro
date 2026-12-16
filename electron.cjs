const { app, BrowserWindow, ipcMain, screen, session, shell, clipboard, desktopCapturer, dialog, safeStorage } = require('electron');
const { spawn, exec, execFile } = require('child_process');
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { keyboard, Key, mouse, Point } = require('@nut-tree-fork/nut-js');
const ExcelJS = require('exceljs');
const memoryCore = require('./MemoryCore.cjs');
const sentinel = require('./Sentinel.cjs');
const nodemailer = require('nodemailer');
const WebSocket = require('ws');
const sudo = require('sudo-prompt');
const argusMain = require('./electron/argusIpc.cjs');

// ⚡ CORE CHROMIUM FLAGS
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=4096 --expose-gc');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-features', 'AudioServiceOutOfProcess');

// ⚡ THE FIX: DATA ISOLATION PROTOCOL
if (!app.isPackaged) {
    app.setPath('userData', path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault'));
}

let mainWindow;
let visionWindow = null; 
let terminalWindow = null;
let airlockWindow = null; 
let telemetryWindow = null;
let coreIpcRegistered = false;

sentinel.setMainWindowGetter(() => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null));

const BLOCKED_EXEC_EXTENSIONS = new Set([
    '.exe', '.bat', '.cmd', '.ps1', '.vbs', '.vbe', '.js', '.jse',
    '.wsf', '.wsh', '.msi', '.scr', '.hta', '.com', '.pif', '.lnk', '.reg'
]);

function getNexusSavesDir() {
    const dir = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function getWritableRuntimeDir(folderName) {
    const base = app.isPackaged ? app.getPath('userData') : app.getAppPath();
    const dir = path.join(base, folderName);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function getEditableWorkspaceDir() {
    if (app.isPackaged) {
        const ws = path.join(app.getPath('documents'), 'Nexus_Workspace');
        if (!fs.existsSync(ws)) fs.mkdirSync(ws, { recursive: true });
        return ws;
    }
    return app.getAppPath();
}

function resolveContainedPath(baseDir, untrustedRelPath) {
    const root = path.resolve(baseDir);
    const cleaned = String(untrustedRelPath || '').trim();
    if (!cleaned || cleaned.includes('\0')) {
        throw new Error('Invalid file path.');
    }
    const resolved = path.resolve(root, cleaned);
    const rel = path.relative(root, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error('Access denied: path traversal outside workspace/vault is blocked.');
    }
    return resolved;
}

function sanitizeFlatFilename(rawName, fallbackName = `file_${Date.now()}.txt`) {
    const base = path.basename(String(rawName || '').replace(/\0/g, '').trim());
    if (!base || base === '.' || base === '..') return fallbackName;
    return base.replace(/[<>:"/\\|?*]/g, '_');
}

function openSafeLocalFile(targetPath) {
    if (!targetPath || !fs.existsSync(targetPath)) return false;
    const ext = path.extname(targetPath).toLowerCase();
    if (BLOCKED_EXEC_EXTENSIONS.has(ext)) {
        shell.showItemInFolder(targetPath);
        return true;
    }
    shell.openPath(targetPath);
    return true;
}

function openSafeExternalUrl(rawUrl, extraSchemes = []) {
    const candidate = String(rawUrl || '').trim();
    if (!candidate) return false;
    if (extraSchemes.includes('ms-settings:') && /^ms-settings:(network-wifi|bluetooth)$/i.test(candidate)) {
        shell.openExternal(candidate);
        return true;
    }
    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        return false;
    }
    const allowed = new Set(['https:', 'http:', ...extraSchemes]);
    if (!allowed.has(parsed.protocol)) {
        console.warn(`[SECURITY] Blocked external navigation to disallowed protocol: ${parsed.protocol}`);
        return false;
    }
    shell.openExternal(parsed.toString());
    return true;
}

function resolveUnpackedFfmpegPath() {
    const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
    return String(ffmpegInstaller.path || '').replace('app.asar', 'app.asar.unpacked');
}

function attachWindowSecurityGuards(win) {
    if (!win || win.isDestroyed()) return;
    win.webContents.on('will-navigate', (event, targetUrl) => {
        if (!argusMain.isAllowedRendererUrl(targetUrl)) {
            event.preventDefault();
        }
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
        openSafeExternalUrl(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-attach-webview', (event) => {
        event.preventDefault();
    });
    if (!app.isPackaged) {
        win.webContents.on('before-input-event', (event, input) => {
            if (input.type !== 'keyDown') return;
            const isCtrlShiftI = (input.control || input.meta) && input.shift && String(input.key).toUpperCase() === 'I';
            if (input.key === 'F12' || isCtrlShiftI) {
                event.preventDefault();
                win.webContents.toggleDevTools();
            }
        });
    }
}

// ⚡ OS DPAPI ENCRYPTED SECRETS VAULT FOR PUBLIC NEXUS AI
const NEXUS_SECRET_KEYS = ['geminiKey', 'xaiKey', 'githubToken', 'appPassword', 'orKey', 'webhookUrl'];

function getNexusSecretsPath() {
    return path.join(app.getPath('userData'), 'nexus-secrets.json');
}

function readEncryptedNexusSecrets() {
    const filePath = getNexusSecretsPath();
    const out = {};
    for (const k of NEXUS_SECRET_KEYS) out[k] = '';
    if (!fs.existsSync(filePath)) return out;
    try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const entries = raw?.secrets || {};
        for (const key of NEXUS_SECRET_KEYS) {
            const entry = entries[key];
            if (!entry) continue;
            if (entry.enc && safeStorage.isEncryptionAvailable()) {
                try {
                    out[key] = safeStorage.decryptString(Buffer.from(entry.data, 'base64'));
                } catch {
                    out[key] = '';
                }
            } else if (typeof entry.plain === 'string') {
                out[key] = entry.plain;
            }
        }
    } catch (err) {
        console.warn('[SECRETS_VAULT] Failed to read encrypted secrets:', err.message);
    }
    return out;
}

function writeEncryptedNexusSecrets(patch) {
    const current = readEncryptedNexusSecrets();
    const merged = { ...current };
    for (const key of NEXUS_SECRET_KEYS) {
        if (patch && Object.prototype.hasOwnProperty.call(patch, key)) {
            merged[key] = String(patch[key] ?? '');
        }
    }
    const serialized = { version: 1, updatedAt: new Date().toISOString(), secrets: {} };
    const canEncrypt = safeStorage.isEncryptionAvailable();
    for (const key of NEXUS_SECRET_KEYS) {
        const val = merged[key] || '';
        if (!val) continue;
        if (canEncrypt) {
            serialized.secrets[key] = {
                enc: true,
                data: safeStorage.encryptString(val).toString('base64')
            };
        } else {
            serialized.secrets[key] = { enc: false, plain: val };
        }
    }
    const filePath = getNexusSecretsPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(serialized, null, 2), 'utf8');
    return merged;
}

ipcMain.handle('nexus-secrets-load', async () => {
    return { success: true, secrets: readEncryptedNexusSecrets() };
});

ipcMain.handle('nexus-secrets-save', async (_event, patch) => {
    try {
        writeEncryptedNexusSecrets(patch || {});
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('verify-director-cipher', async (_event, candidate) => {
    const expected = String(process.env.NEXUS_DIRECTOR_CIPHER || '').trim();
    const provided = String(candidate || '').trim();
    if (!expected || !provided) return { authorized: false };
    const bufA = Buffer.from(expected, 'utf8');
    const bufB = Buffer.from(provided, 'utf8');
    if (bufA.length !== bufB.length) return { authorized: false };
    return { authorized: crypto.timingSafeEqual(bufA, bufB) };
});

ipcMain.handle('nexus-open-external', async (_event, rawUrl) => {
    return { success: openSafeExternalUrl(rawUrl, ['ms-settings:', 'whatsapp:']) };
});

ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
        return null;
    }
    return result.filePaths[0];
});

ipcMain.handle('get-vault-memories', async () => {
    return { success: true, memories: memoryCore.readMemories() };
});

ipcMain.handle('delete-vault-memory', async (_event, id) => {
    return memoryCore.deleteMemory(id);
});

ipcMain.handle('get-project-src-dir', async () => {
    const wsDir = getEditableWorkspaceDir();
    const srcCandidate = path.join(wsDir, 'src');
    return { success: true, dir: fs.existsSync(srcCandidate) ? srcCandidate : wsDir };
});

ipcMain.handle('check-network-latency', async () => {
    return new Promise((resolve) => {
        execFile('ping.exe', ['-n', '1', '-w', '1500', '8.8.8.8'], { windowsHide: true }, (error, stdout) => {
            if (error || !stdout) {
                resolve({ latency: '---' });
                return;
            }
            const match = stdout.match(/time[=<](\d+)ms/i);
            resolve({ latency: match && match[1] ? match[1] : '---' });
        });
    });
});

ipcMain.handle('dispatch-sub-agent', async (_event, { type, query }) => {
    try {
        const unpackedCandidate = path.join(__dirname, 'SubAgentWorker.cjs').replace('app.asar', 'app.asar.unpacked');
        const workerPath = fs.existsSync(unpackedCandidate) ? unpackedCandidate : path.join(__dirname, 'SubAgentWorker.cjs');
        if (!fs.existsSync(workerPath)) {
            return { success: false, error: 'SubAgentWorker module not found.' };
        }
        const worker = new Worker(workerPath);
        worker.on('message', (msg) => {
            if (msg?.status === 'SUCCESS' && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('orchestrator-report', msg.result);
            }
            worker.terminate().catch(() => {});
        });
        worker.on('error', (err) => {
            console.error('[SUB_AGENT_WORKER_ERROR]', err);
            worker.terminate().catch(() => {});
        });
        worker.postMessage({ type: String(type || 'OSINT_SWEEP'), query: String(query || '') });
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// ⚡ THE FIX: Replaced #00000000 with Civic Standard #09090b00 (zinc-950)
function createVisionWindow() {
    if (visionWindow && !visionWindow.isDestroyed()) { visionWindow.focus(); return; }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width } = primaryDisplay.bounds;

    visionWindow = new BrowserWindow({
        x: width - 520, y: 80, width: 500, height: 300,
        transparent: true, frame: false, resizable: true, movable: true, alwaysOnTop: true, hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: true, allowRunningInsecureContent: false, backgroundThrottling: true }
    });
    attachWindowSecurityGuards(visionWindow);

    if (app.isPackaged) visionWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'vision' });
    else visionWindow.loadURL('http://localhost:5173/#vision');

    visionWindow.on('closed', () => { visionWindow = null; });
}

function createTerminalWindow() {
    if (terminalWindow && !terminalWindow.isDestroyed()) { terminalWindow.focus(); return; }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    terminalWindow = new BrowserWindow({
        x: (width / 2) - 400, y: (height / 2) - 300, width: 800, height: 600,
        transparent: true, frame: false, resizable: true, movable: true, alwaysOnTop: true, hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: true, allowRunningInsecureContent: false, backgroundThrottling: true }
    });
    attachWindowSecurityGuards(terminalWindow);

    if (app.isPackaged) terminalWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'terminal' });
    else terminalWindow.loadURL('http://localhost:5173/#terminal');

    terminalWindow.on('closed', () => { terminalWindow = null; });
}

function createAirlockWindow() {
    if (airlockWindow && !airlockWindow.isDestroyed()) {
        if (airlockWindow.isMinimized()) airlockWindow.restore();
        airlockWindow.focus();
        return;
    }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    airlockWindow = new BrowserWindow({
        x: (width / 2) - 450,
        y: (height / 2) - 300,
        width: 900,
        height: 600,
        minWidth: 600,
        minHeight: 400,
        transparent: true,
        frame: false,
        resizable: true,
        movable: true,
        alwaysOnTop: true,
        hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            webSecurity: true,
            allowRunningInsecureContent: false,
            backgroundThrottling: false
        }
    });
    attachWindowSecurityGuards(airlockWindow);

    if (app.isPackaged) {
        airlockWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'airlock' });
    } else {
        airlockWindow.loadURL('http://localhost:5173/#airlock');
    }

    airlockWindow.on('closed', () => {
        airlockWindow = null;
    });
}

function createTelemetryWindow() {
    if (telemetryWindow && !telemetryWindow.isDestroyed()) {
        if (telemetryWindow.isMinimized()) telemetryWindow.restore();
        telemetryWindow.focus();
        return;
    }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    telemetryWindow = new BrowserWindow({
        x: (width / 2) - 225,
        y: (height / 2) - 325,
        width: 450,
        height: 650,
        minWidth: 300,
        minHeight: 400,
        transparent: true,
        frame: false,
        resizable: true,
        movable: true,
        alwaysOnTop: true,
        hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            webSecurity: true,
            allowRunningInsecureContent: false,
            backgroundThrottling: false
        }
    });
    attachWindowSecurityGuards(telemetryWindow);

    if (app.isPackaged) {
        telemetryWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'telemetry' });
    } else {
        telemetryWindow.loadURL('http://localhost:5173/#telemetry');
    }

    telemetryWindow.on('closed', () => {
        telemetryWindow = null;
    });
}

function getMultiMonitorBounds() {
    const displays = screen.getAllDisplays();
    const primary = screen.getPrimaryDisplay();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    displays.forEach(d => {
        minX = Math.min(minX, d.bounds.x);
        minY = Math.min(minY, d.bounds.y);
        maxX = Math.max(maxX, d.bounds.x + d.bounds.width);
        maxY = Math.max(maxY, d.bounds.y + d.bounds.height);
    });

    return {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        primaryOffset: {
            x: primary.bounds.x - minX,
            y: primary.bounds.y - minY,
            width: primary.bounds.width,
            height: primary.bounds.height
        }
    };
}

ipcMain.handle('get-display-layout', () => {
    return getMultiMonitorBounds();
});

const ALLOWED_PERMISSIONS = new Set([
    'media',
    'audioCapture',
    'videoCapture',
    'fullscreen',
    'clipboard-sanitized-write'
]);

function createWindow() {
    const multiBounds = getMultiMonitorBounds();

    mainWindow = new BrowserWindow({
        x: multiBounds.x,
        y: multiBounds.y,
        width: multiBounds.width,
        height: multiBounds.height,
        enableLargerThanScreen: true,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: { 
            preload: path.join(__dirname, 'argusPreload.cjs'),
            nodeIntegration: true, 
            contextIsolation: false, 
            backgroundThrottling: false, 
            webviewTag: false, 
            allowRunningInsecureContent: false, 
            webSecurity: true 
        }
    });
    attachWindowSecurityGuards(mainWindow);

    // Force Windows 11 window manager to span across all connected monitors (including negative X offsets)
    mainWindow.setBounds({
        x: multiBounds.x,
        y: multiBounds.y,
        width: multiBounds.width,
        height: multiBounds.height
    });

    const syncMultiMonitorBounds = () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const updated = getMultiMonitorBounds();
        mainWindow.setBounds({
            x: updated.x,
            y: updated.y,
            width: updated.width,
            height: updated.height
        });
        mainWindow.webContents.send('display-layout-updated', updated);
    };

    screen.on('display-added', syncMultiMonitorBounds);
    screen.on('display-removed', syncMultiMonitorBounds);
    screen.on('display-metrics-changed', syncMultiMonitorBounds);

    if (app.isPackaged) mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
    else mainWindow.loadURL('http://localhost:5173');

    mainWindow.once('ready-to-show', () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.setBounds({
            x: multiBounds.x,
            y: multiBounds.y,
            width: multiBounds.width,
            height: multiBounds.height
        });
        mainWindow.show();
        mainWindow.webContents.on('console-message', (_event, _level, message) => {
            const mutedWarnings = [
                'WebChannelConnection RPC',
                'transport errored',
                'Third-party cookie will be blocked'
            ];
            const shouldMute = mutedWarnings.some(warning => message.includes(warning));
            if (!shouldMute) {
                console.log(`[REACT_UI] ${message}`);
            }
        });

        mainWindow.webContents.on('render-process-gone', (_event, details) => {
            console.error(`\n[CRITICAL_OS_CRASH] Renderer process exited: ${details.reason} | Code: ${details.exitCode}\n`);
        });
    });

    mainWindow.on('closed', () => {
        screen.removeListener('display-added', syncMultiMonitorBounds);
        screen.removeListener('display-removed', syncMultiMonitorBounds);
        screen.removeListener('display-metrics-changed', syncMultiMonitorBounds);
        mainWindow = null;
    });

    registerCoreIpcHandlers();
}

function runPowerShellSafe(psScript, envVars = {}) {
    execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { windowsHide: true, env: { ...process.env, ...envVars } },
        (err) => {
            if (err) console.warn('[PS_EXEC_WARN]', err.message);
        }
    );
}

function registerCoreIpcHandlers() {
    if (coreIpcRegistered) return;
    coreIpcRegistered = true;

    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      if (typeof details.url === 'string' && details.url.includes('tradingview.com')) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* wss:; frame-src 'self' data: blob: https://s.tradingview.com https://*.tradingview.com; connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* wss:;"
          ]
        }
      });
    });

    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        const senderUrl = webContents?.getURL?.() || '';
        const allowed = argusMain.isAllowedRendererUrl(senderUrl) && ALLOWED_PERMISSIONS.has(permission);
        callback(allowed);
    });

    if (session.defaultSession.setPermissionCheckHandler) {
        session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
            const senderUrl = webContents?.getURL?.() || '';
            return argusMain.isAllowedRendererUrl(senderUrl) && ALLOWED_PERMISSIONS.has(permission);
        });
    }

    // ⚡ UNTANGLED AND CLEANED IPC WINDOW CONTROLLERS
    ipcMain.on('toggle-vision', () => visionWindow ? visionWindow.close() : createVisionWindow());
    ipcMain.on('toggle-terminal', () => terminalWindow ? terminalWindow.close() : createTerminalWindow());
    
    ipcMain.on('toggle-airlock', () => {
        airlockWindow ? airlockWindow.close() : createAirlockWindow();
    });

    ipcMain.on('minimize-airlock', () => {
        if (airlockWindow) airlockWindow.minimize();
    });

    ipcMain.on('maximize-airlock', () => {
        if (airlockWindow) {
            airlockWindow.isMaximized() ? airlockWindow.unmaximize() : airlockWindow.maximize();
        }
    });

    ipcMain.on('close-airlock', () => {
        if (airlockWindow) airlockWindow.close();
    });

    ipcMain.on('toggle-telemetry', () => {
        telemetryWindow ? telemetryWindow.close() : createTelemetryWindow();
    });
    
    ipcMain.on('minimize-telemetry', () => {
        if (telemetryWindow) telemetryWindow.minimize();
    });

    ipcMain.on('maximize-telemetry', () => {
        if (telemetryWindow) {
            telemetryWindow.isMaximized() ? telemetryWindow.unmaximize() : telemetryWindow.maximize();
        }
    });

    ipcMain.on('close-telemetry', () => {
        if (telemetryWindow) telemetryWindow.close();
    });
    
    ipcMain.on('broadcast-to-terminal', (_event, text) => {
        if (terminalWindow && !terminalWindow.isDestroyed()) terminalWindow.webContents.send('terminal-incoming-data', text);
    });

    ipcMain.on('relay-hud-command', (_event, cmd, payload) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('execute-hud-command', cmd, payload);
    });

    ipcMain.on('toggle-auto-launch', (_event, enable) => {
        app.setLoginItemSettings({ openAtLogin: Boolean(enable), path: app.getPath('exe') });
    });

    ipcMain.on('vision-speak', (_event, text) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('trigger-speak', text);
    });

    ipcMain.on('pc-control', (_event, action) => {
        switch(action) {
            case 'LOCK':
                execFile('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true }, () => {});
                break;
            case 'REBOOT':
                execFile('shutdown.exe', ['/r', '/t', '0'], { windowsHide: true }, () => {});
                break;
            case 'OFF':
                execFile('shutdown.exe', ['/s', '/t', '0'], { windowsHide: true }, () => {});
                break;
            case 'SLEEP':
                runPowerShellSafe('Add-Type -Assembly System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)');
                break;
            case 'MEDIA_TOGGLE':
                runPowerShellSafe('$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys([char]179)');
                break;
            case 'BOOST':
                try {
                    process.setPriority(os.constants.priority.HIGH_PRIORITY);
                    if (global.gc) global.gc();
                } catch {}
                break;
            case 'CLEAN':
                runPowerShellSafe(
                    'Clear-RecycleBin -Confirm:$false -ErrorAction SilentlyContinue; if ($env:NEXUS_TMP) { Remove-Item -LiteralPath (Join-Path $env:NEXUS_TMP "*") -Recurse -Force -ErrorAction SilentlyContinue }',
                    { NEXUS_TMP: os.tmpdir() }
                );
                break;
        }
    });

    ipcMain.on('relay-vision-command', (_event, cmd) => {
        if (visionWindow && !visionWindow.isDestroyed()) visionWindow.webContents.send('vision-command', cmd);
    });

    ipcMain.on('execute-agent-tool', async (_event, { tool, parameters = {} }) => { 
        switch(tool) {
            case 'OPEN_APPLICATION': {
                const safeApp = String(parameters.app_name || '').trim().slice(0, 100);
                if (!safeApp) break;
                const openScript = `
                    $target = $env:NEXUS_TARGET_APP
                    $escaped = [regex]::Escape($target)
                    $app = Get-StartApps | Where-Object { $_.Name -match $escaped } | Select-Object -First 1
                    if ($app) { explorer.exe "shell:AppsFolder\\$($app.AppID)" }
                    else { Start-Process -FilePath $target -ErrorAction SilentlyContinue }
                    Start-Sleep -Milliseconds 800
                    $wshell = New-Object -ComObject WScript.Shell
                    $ok = $wshell.AppActivate($target)
                    if (-not $ok) {
                        $proc = Get-Process | Where-Object { $_.Name -match $escaped -or $_.MainWindowTitle -match $escaped } | Select-Object -First 1
                        if ($proc) { $wshell.AppActivate($proc.Id) }
                    }
                `;
                runPowerShellSafe(openScript, { NEXUS_TARGET_APP: safeApp });
                break;
            }
            case 'SEARCH_INTELLIGENCE': {
                if (parameters.query) {
                    const cleanSearch = String(parameters.query).trim().slice(0, 200);
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('holographic-alert', `OSINT SCRAMBLE INITIATED: ${cleanSearch.toUpperCase()}`);
                    }

                    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanSearch)}`;
                    fetch(rssUrl)
                        .then(res => res.text())
                        .then(xml => {
                            const items = xml.split(/<item>/i).slice(1, 5);
                            if (items.length === 0) throw new Error('No intel found.');
                            const intelReport = items.map((item, index) => {
                                const titleMatch = item.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
                                const title = titleMatch ? titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').trim() : '';
                                return `INTEL DROP ${index + 1}: ${title}`;
                            }).join('\n\n');

                            if (mainWindow && !mainWindow.isDestroyed()) {
                                mainWindow.webContents.send('war-room-feed-ipc', {
                                    sender: 'SYSTEM',
                                    text: `[BACKGROUND OSINT REPORT COMPILED]\n\nTARGET QUERY: ${cleanSearch}\n\n${intelReport}\n\n[DIRECTIVE]: Synthesize this raw intelligence into a brief, vocal situation report.`
                                });
                            }
                        })
                        .catch(err => {
                            console.error('[OSINT_ENGINE_ERROR]', err);
                            if (mainWindow && !mainWindow.isDestroyed()) {
                                mainWindow.webContents.send('war-room-feed-ipc', {
                                    sender: 'SYSTEM',
                                    text: `[OSINT FAILURE]: Unable to acquire intelligence on "${cleanSearch}".`
                                });
                            }
                        });
                }
                break;
            }
            case 'STREAM_MEDIA': {
                if (parameters.query) {
                    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(String(parameters.query))}`;
                    openSafeExternalUrl(ytUrl);
                }
                break;
            }
            case 'FOCUS_APPLICATION': {
                const safeTarget = String(parameters.app_name || '').trim().slice(0, 100);
                if (!safeTarget) break;
                const focusScript = `
                    $target = $env:NEXUS_TARGET_APP
                    $escaped = [regex]::Escape($target)
                    $wshell = New-Object -ComObject WScript.Shell
                    $ok = $wshell.AppActivate($target)
                    if (-not $ok) {
                        $proc = Get-Process | Where-Object { $_.Name -match $escaped -or $_.MainWindowTitle -match $escaped } | Select-Object -First 1
                        if ($proc) { $wshell.AppActivate($proc.Id) }
                    }
                `;
                runPowerShellSafe(focusScript, { NEXUS_TARGET_APP: safeTarget });
                break;
            }
            case 'EMULATE_KEYSTROKES': {
                try {
                    if (parameters.target_app) {
                        const targetApp = String(parameters.target_app).trim().slice(0, 100);
                        runPowerShellSafe(
                            `$target = $env:NEXUS_TARGET_APP; $escaped = [regex]::Escape($target); $wshell = New-Object -ComObject WScript.Shell; $ok = $wshell.AppActivate($target); if (-not $ok) { $proc = Get-Process | Where-Object { $_.Name -match $escaped -or $_.MainWindowTitle -match $escaped } | Select-Object -First 1; if ($proc) { $wshell.AppActivate($proc.Id) } }`,
                            { NEXUS_TARGET_APP: targetApp }
                        );
                        await new Promise(resolve => setTimeout(resolve, 800));
                    } else {
                        await new Promise(resolve => setTimeout(resolve, 1500));
                    }
                    
                    clipboard.writeText(String(parameters.text || ''));
                    await keyboard.pressKey(Key.LeftControl); 
                    await keyboard.type(Key.V); 
                    await keyboard.releaseKey(Key.LeftControl);
                    await new Promise(resolve => setTimeout(resolve, 300));

                    if (parameters.press_enter) {
                        await keyboard.type(Key.Enter);
                    }
                } catch (error) { console.error('[ACTUATOR_ERROR]', error); }
                break;
            }
            case 'GENERATE_DIAGNOSTIC_REPORT': {
                try {
                    const desktopPath = app.getPath('desktop');
                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                    const reportPath = path.join(desktopPath, `Nexus_Diagnostic_${timestamp}.txt`);
                    const reportContent = `--- NEXUS SYSTEM DIAGNOSTIC REPORT ---\nDate: ${new Date().toLocaleString()}\n\n[DETECTED ANOMALY]:\n${parameters.issue || ''}\n\n[PROPOSED TECHNICAL FIX]:\n${parameters.suggested_fix || ''}\n--------------------------------------\n`;
                    fs.writeFileSync(reportPath, reportContent, 'utf8');
                    openSafeLocalFile(reportPath);
                } catch (error) { console.error('[DIAGNOSTIC_ERROR]', error); }
                break;
            }
            case 'CAPTURE_AND_QUEUE_SCREENSHOT': {
                try {
                    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 1920, height: 1080 } });
                    let targetSource = null;

                    if (parameters.app_name) {
                        targetSource = sources.find(s => s.id.startsWith('window') && s.name.toLowerCase().includes(String(parameters.app_name).toLowerCase()));
                    }
                    if (!targetSource) {
                        const screenSources = sources.filter(s => s.id.startsWith('screen'));
                        targetSource = screenSources[0];
                    }

                    if (!targetSource) throw new Error('Failed to acquire screen source.');

                    const imageBuffer = targetSource.thumbnail.toPNG();
                    const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');

                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                    const filename = `Capture_${timestamp}.png`;
                    const filepath = path.join(socialAssetsDir, filename);

                    fs.writeFileSync(filepath, imageBuffer);

                    const vaultDir = app.getPath('userData');
                    const queueFile = path.join(vaultDir, 'approval_queue.json');
                    let queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')) : [];

                    const newPost = {
                        id: `post_${Date.now()}`,
                        platform: parameters.platform || 'instagram',
                        drafted_text: parameters.drafted_text,
                        media_path: filepath,
                        status: 'AWAITING_DIRECTOR_APPROVAL',
                        timestamp: new Date().toISOString()
                    };
                    queue.push(newPost);
                    fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('trigger-speak', 'Screenshot captured and secured in the Airlock for your review.');
                    }
                } catch (error) {
                    console.error('[CAPTURE_TOOL_ERROR]', error);
                }
                break;
            }
            case 'OPEN_DIRECTORY': {
                try {
                    const dirMap = { 'documents': app.getPath('documents'), 'downloads': app.getPath('downloads'), 'pictures': app.getPath('pictures'), 'desktop': app.getPath('desktop') };
                    const targetDir = dirMap[String(parameters.path || '').toLowerCase()];
                    if (targetDir) shell.openPath(targetDir);
                } catch {}
                break;
            }
            case 'CLOSE_APPLICATION': {
                const killName = String(parameters.app_name || '').replace(/[^a-zA-Z0-9._ -]/g, '').trim().slice(0, 80);
                if (!killName) break;
                runPowerShellSafe(
                    'Get-Process | Where-Object { $_.Name -like "*$($env:NEXUS_KILL_APP)*" } | Stop-Process -Force -ErrorAction SilentlyContinue',
                    { NEXUS_KILL_APP: killName }
                );
                break;
            }
            case 'COMPOSE_COMMUNICATION': {
                const { email, subject, body } = parameters;
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('open-comm-link-ipc', {
                        to: String(email || ''),
                        subject: String(subject || ''),
                        body: String(body || '')
                    });
                }
                break;
            }
            case 'DISPATCH_MESSAGE': {
                const { phone, text } = parameters;
                if (text) {
                    const cleanPhone = String(phone || '').replace(/[^0-9+]/g, '');
                    const waUrl = cleanPhone
                        ? `whatsapp://send?phone=${encodeURIComponent(cleanPhone)}&text=${encodeURIComponent(String(text))}`
                        : `whatsapp://send?text=${encodeURIComponent(String(text))}`;
                    openSafeExternalUrl(waUrl, ['whatsapp:']);
                }
                break;
            }
        }
    });

// =====================================================================
// ⚡ THE BOUNTY HUNTER DAEMON (HYBRID OSINT + GEMINI JSON GENERATOR)
// =====================================================================

ipcMain.handle('force-bounty-scan', async (event, { geminiKey, networkFilter }) => {
    try {
        console.log(`[SWARM_ENGINE] Deploying Omni-Net Drone. Target Matrix: ${networkFilter || 'ALL'}...`);
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Deploying Swarm. Target Matrix: ${networkFilter || 'ALL'}...`);
        
        let bounties = [];

        // ====================================================================
        // 1. GITHUB BOUNTIES (Code Generation Mode)
        // ====================================================================
        if (!networkFilter || networkFilter === 'ALL' || networkFilter === 'GITHUB') {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Scanning GitHub for open bounties...`);
            const query = encodeURIComponent("is:issue is:open label:bounty language:javascript language:typescript language:react");
            const ghResponse = await fetch(`https://api.github.com/search/issues?q=${query}&sort=created&order=desc&per_page=15`, {
                headers: { 'User-Agent': 'Nexus-AI-Swarm', 'Accept': 'application/vnd.github.v3+json' }
            });
            
            if (ghResponse.ok) {
                const ghData = await ghResponse.json();
                let ghTargetsFound = 0;
                
                for (const issue of ghData.items) {
                    if (ghTargetsFound >= 2) break; // Limit to 2 per network to maintain speed
                    if ((issue.user && issue.user.login.includes('bot')) || issue.title.toLowerCase().includes('[radar]')) continue;

                    ghTargetsFound++;
                    const cleanBody = issue.body ? issue.body.replace(/\r?\n|\r/g, " ").substring(0, 1500) + "..." : "No description provided.";
                    
                    if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Tasking Gemini (Code Mode) for GitHub: ${issue.title.substring(0, 20)}...`);
                    
                    const prompt = `You are an elite, senior JavaScript/TypeScript/React engineer solving a GitHub issue for a bounty.
Title: ${issue.title}
Description: ${cleanBody}
Your task is to write the EXACT, full, corrected code file. Do NOT include markdown formatting, backticks, comments explaining the fix, or testing blocks. Provide ONLY the final production code.
Identify the target file path based on the context. If none is given, default to "index.js".
Return EXACTLY ONE JSON object with these keys: "commit_title", "commit_description", "file_path", "code".`;

                    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`;
                    const geminiRes = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(geminiKey || '').trim() },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt }] }],
                            generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
                        })
                    });

                    let draftedCode = "// Gemini failed to generate code.";
                    let prTitle = `Fix: ${issue.title}`;
                    let prDescription = "Automated fix generated by Nexus Swarm.";
                    let extractedFilePath = "index.js";

                    if (geminiRes.ok) {
                        const geminiData = await geminiRes.json();
                        const parsed = JSON.parse(geminiData.candidates[0].content.parts[0].text);
                        draftedCode = parsed.code;
                        prTitle = parsed.commit_title || prTitle;
                        prDescription = parsed.commit_description || prDescription;
                        extractedFilePath = parsed.file_path || extractedFilePath;
                    }

                    bounties.push({
                        id: `bnt_${issue.id}`,
                        platform: 'GitHub',
                        title: issue.title,
                        reward: 'Bounty Attached',
                        status: 'DRAFTED',
                        draftedCode: draftedCode,
                        prTitle: prTitle,
                        prDescription: prDescription,
                        filePath: extractedFilePath,
                        url: issue.html_url
                    });
                }
            }
        }

        // ====================================================================
        // 2. FREELANCE CONTRACTS (Proposal Generation Mode)
        // ====================================================================
        if (!networkFilter || networkFilter === 'ALL' || networkFilter === 'UPWORK') {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Scanning Freelance Matrix for active React/JS contracts...`);
            
            // Using Freelancer open API to bypass Upwork auth walls
            const flResponse = await fetch(`https://www.freelancer.com/api/projects/0.1/projects/active/?query=react%20javascript&compact=true&limit=15`);
            
            if (flResponse.ok) {
                const flData = await flResponse.json();
                let freelanceTargetsFound = 0;

                for (const job of flData.result.projects) {
                    if (freelanceTargetsFound >= 2) break;
                    if (job.title.toLowerCase().includes('urgent')) continue; 

                    freelanceTargetsFound++;
                    const cleanDesc = job.preview_description ? job.preview_description.substring(0, 1000) : "No description provided.";
                    const budget = job.budget ? `$${job.budget.minimum} - $${job.budget.maximum}` : "Negotiable";
                    
                    if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Tasking Gemini (Sales Mode) for Freelance Target: ${job.title.substring(0, 20)}...`);
                    
                    const prompt = `You are a senior software engineer and application architect bidding on a freelance project.
Job Title: ${job.title}
Job Description: ${cleanDesc}

Write a highly professional, concise, and technical cover letter to win this contract. 
Do NOT use generic greetings like 'Dear Hiring Manager'. Be direct, authoritative, and highlight capabilities in React, Electron, and robust application architecture.
End the proposal by asking one highly technical question about their project to prove expertise.
Return EXACTLY ONE JSON object with these keys: "proposal_title" (a strong subject line), "cover_letter" (the actual proposal text).`;

                    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`;
                    const geminiRes = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(geminiKey || '').trim() },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt }] }],
                            generationConfig: { temperature: 0.4, responseMimeType: "application/json" }
                        })
                    });

                    let draftedProposal = "// Gemini failed to draft proposal.";
                    let title = `Proposal: ${job.title}`;

                    if (geminiRes.ok) {
                        const geminiData = await geminiRes.json();
                        const parsed = JSON.parse(geminiData.candidates[0].content.parts[0].text);
                        draftedProposal = parsed.cover_letter;
                        title = parsed.proposal_title || title;
                    }

                    bounties.push({
                        id: `fw_${job.id}`,
                        platform: 'Upwork / Freelancer',
                        title: job.title,
                        reward: budget,
                        status: 'DRAFTED',
                        draftedCode: draftedProposal, // Hijacking the code box to display the cover letter!
                        prTitle: title,
                        filePath: "cover_letter.md",
                        url: `https://www.freelancer.com/projects/${job.seo_url}` 
                    });
                }
            }
        }

        // ====================================================================
        // 3. WEB3 & CRYPTO BOUNTIES (Smart Contract & DeFi Mode)
        // ====================================================================
        if (!networkFilter || networkFilter === 'ALL' || networkFilter === 'WEB3') {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Scanning Decentralized Matrix for Crypto Bounties...`);
            
            // ⚡ Locked query targeting actual smart contract & DeFi repositories
            const query = encodeURIComponent('is:issue is:open label:bounty "web3" OR "solidity" OR "smart contract" OR "defi"');
            const w3Res = await fetch(`https://api.github.com/search/issues?q=${query}&sort=created&order=desc&per_page=15`, {
                headers: { 'User-Agent': 'Nexus-Swarm-Web3', 'Accept': 'application/vnd.github.v3+json' }
            });
            
            if (w3Res.ok) {
                const w3Data = await w3Res.json();
                let w3Count = 0;
                for (const issue of (w3Data.items || [])) {
                    if (w3Count >= 2) break;
                    if (issue.user && issue.user.login.includes('bot')) continue;

                    w3Count++;
                    const cleanBody = issue.body ? issue.body.replace(/\r?\n|\r/g, " ").substring(0, 1200) : "No description provided.";
                    if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Tasking Gemini for Web3 Target: ${issue.title.substring(0, 25)}...`);
                    
                    let draftedCode = "// Code generation pending audit.";
                    let prTitle = `Fix(Web3): ${issue.title}`;
                    let prDescription = "Automated DeFi audit and patch by Nexus Swarm.";
                    let filePath = "Contract.sol";

                    try {
                        const prompt = `You are an elite Web3 security auditor and smart contract engineer. Solve this blockchain issue.
Issue Title: ${issue.title}
Context: ${cleanBody}

Provide the full corrected contract or script code. Do NOT output markdown code fences (no \`\`\`), no conversational filler.
Respond ONLY with a valid JSON object matching these exact keys:
{"commit_title": "string", "commit_description": "string", "file_path": "string", "code": "string"}`;

                        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(geminiKey || '').trim() },
                            body: JSON.stringify({
                                contents: [{ parts: [{ text: prompt }] }],
                                generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
                            })
                        });

                        if (geminiRes.ok) {
                            const rawJson = (await geminiRes.json()).candidates[0].content.parts[0].text;
                            const parsed = JSON.parse(rawJson);
                            draftedCode = parsed.code || draftedCode;
                            prTitle = parsed.commit_title || prTitle;
                            prDescription = parsed.commit_description || prDescription;
                            filePath = parsed.file_path || filePath;
                        }
                    } catch (err) {
                        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[WARN] Raw payload sanitization engaged for target ${issue.id}`);
                        draftedCode = `// Automated draft fallback for Web3 bounty: ${issue.title}\n// Manual audit recommended before on-chain deployment.`;
                    }

                    bounties.push({
                        id: `w3_${issue.id}`,
                        platform: 'Web3 / DeFi',
                        title: issue.title,
                        reward: 'Crypto / DeFi Bounty',
                        status: 'DRAFTED',
                        draftedCode: draftedCode,
                        prTitle: prTitle,
                        prDescription: prDescription,
                        filePath: filePath,
                        url: issue.html_url
                    });
                }
            }
        }

        // ====================================================================
        // 4. MICRO-SAAS ASSET FORGERY (Passive Income Mode)
        // ====================================================================
        if (networkFilter === 'SAAS' || (networkFilter === 'ALL' && bounties.length < 5)) {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Forging standalone Micro-SaaS Digital Assets...`);
            
            const prompt = `You are an elite software architect. Invent a highly marketable, standalone React/Tailwind Micro-SaaS component (e.g., an AI Pricing Table, a Analytics Dashboard UI, or a Cyber-Security Login Portal). 
Write the entire, production-ready React code in a single file. 
Return EXACTLY ONE JSON object: {"asset_name" (creative title), "sales_pitch" (a compelling 2-sentence pitch on why a developer would buy this on CodeCanyon or Gumroad), "file_path" (e.g., "NexusWidget.jsx"), "code" (the full React code)}.`;

            const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(geminiKey || '').trim() },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, responseMimeType: "application/json" } })
            });

            if (geminiRes.ok) {
                const parsed = JSON.parse((await geminiRes.json()).candidates[0].content.parts[0].text);
                bounties.push({
                    id: `saas_${Date.now()}`, platform: 'Micro-SaaS Asset', title: parsed.asset_name, reward: 'Passive Income (Sell Online)', status: 'FORGED',
                    draftedCode: parsed.code, prTitle: "N/A", prDescription: parsed.sales_pitch, filePath: parsed.file_path, url: "https://gumroad.com"
                });
            }
        }

        const cachePath = path.join(app.getPath('userData'), 'bounties_cache.json');
        fs.writeFileSync(cachePath, JSON.stringify(bounties, null, 2));

        console.log(`[SWARM_ENGINE] Secured ${bounties.length} targets. Written to thermal cache.`);
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Swarm returned. Secured ${bounties.length} valid targets.`);
        return { success: true, count: bounties.length };
    } catch (error) {
        console.error("[BOUNTY_HUNTER_ERROR]", error);
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `CRITICAL FRACTURE: ${error.message}`);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('read-bounty-cache', async () => {
    try {
        const cachePath = path.join(app.getPath('userData'), 'bounties_cache.json');
        if (fs.existsSync(cachePath)) {
            const data = fs.readFileSync(cachePath, 'utf8');
            return { success: true, bounties: JSON.parse(data) };
        }
        return { success: true, bounties: [] };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle('deploy-bounty-pr', async (event, { bounty, githubToken }) => {
    try {
        const platform = bounty.platform?.toLowerCase() || '';

        // ====================================================================
        // ROUTE 1: MICRO-SAAS ASSETS (Save to local Vault)
        // ====================================================================
        if (platform.includes('saas') || platform.includes('asset')) {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('bounty-hunter-log', `[SYSTEM] Packaging Micro-SaaS Asset...`);
            const vaultPath = path.join(getNexusSavesDir(), 'MicroSaaS_Forge');
            if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
            
            const safeAssetName = sanitizeFlatFilename(bounty.filePath, `Asset_${Date.now()}.jsx`);
            const filePath = path.join(vaultPath, safeAssetName);
            fs.writeFileSync(filePath, String(bounty.draftedCode || ''), 'utf8');
            
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] Asset forged and saved to Vault: ${filePath}`);
            return { success: true };
        }

        // ====================================================================
        // ROUTE 2: UPWORK / FREELANCE (Save Proposal to Vault)
        // ====================================================================
        if (platform.includes('upwork') || platform.includes('freelancer')) {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('bounty-hunter-log', `[SYSTEM] Securing Bid Proposal...`);
            const vaultPath = path.join(getNexusSavesDir(), 'Proposals');
            if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
            
            const safeBidName = sanitizeFlatFilename(`Bid_${bounty.id}.txt`, `Bid_${Date.now()}.txt`);
            const filePath = path.join(vaultPath, safeBidName);
            fs.writeFileSync(filePath, String(bounty.draftedCode || ''), 'utf8');
            
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] Proposal saved to Vault: ${filePath}`);
            return { success: true };
        }

        // ====================================================================
        // ROUTE 3: GITHUB & WEB3 (Standard Git PR Deployment)
        // ====================================================================
        if (!githubToken || githubToken.trim() === "") {
            throw new Error("GitHub PAT not configured. Please add your token in the Identity Settings.");
        }

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[NETWORK] Authenticating GitHub API Token...`);
        
        // Extract repo owner and name from the URL
        const urlParts = bounty.url.split('/');
        const originalOwner = urlParts[3];
        const repoName = urlParts[4];
        
        const headers = {
            'Authorization': `token ${githubToken}`,
            'Accept': 'application/vnd.github.v3+json',
            'User-Agent': 'Nexus-Swarm-Deployer'
        };

        // 1. Verify Identity
        const userRes = await fetch('https://api.github.com/user', { headers });
        if (!userRes.ok) throw new Error(`Authentication failed. Check your PAT in Identity Settings.`);
        const userData = await userRes.json();
        const myUsername = userData.login;

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[GIT] Identity confirmed: ${myUsername}. Forking repository: ${originalOwner}/${repoName}...`);
        
        // 2. Fork the repository
        const forkRes = await fetch(`https://api.github.com/repos/${originalOwner}/${repoName}/forks`, { method: 'POST', headers });
        if (!forkRes.ok) throw new Error("Failed to fork repository.");
        
        // Wait for GitHub to build the fork on their servers
        await new Promise(res => setTimeout(res, 5000));
        
        // 3. Get Default Branch & SHA
        const repoRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}`, { headers });
        const repoData = await repoRes.json();
        const defaultBranch = repoData.default_branch || "main";

        const branchRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/git/ref/heads/${defaultBranch}`, { headers });
        const branchData = await branchRes.json();
        const baseSha = branchData.object.sha;

        const uniqueBranch = `nexus-fix-${bounty.id}`;
        
        await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/git/refs`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                ref: `refs/heads/${uniqueBranch}`,
                sha: baseSha
            })
        }); 

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[GIT] Branching to ${uniqueBranch} and injecting payload into ${bounty.filePath}...`);

        // 4. Get File SHA 
        const fileRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/contents/${bounty.filePath}?ref=${uniqueBranch}`, { headers });
        let fileSha = null;
        if (fileRes.ok) {
            const fileData = await fileRes.json();
            fileSha = fileData.sha;
        }

        // 5. Commit the Code 
        const contentBase64 = Buffer.from(bounty.draftedCode).toString('base64');
        const updatePayload = {
            message: bounty.prTitle || "Fix applied",
            content: contentBase64,
            branch: uniqueBranch 
        };
        if (fileSha) updatePayload.sha = fileSha;

        const updateRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/contents/${bounty.filePath}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify(updatePayload)
        });
        if (!updateRes.ok) throw new Error(`Failed to commit file to your fork.`);

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[NETWORK] Submitting Pull Request from branch ${uniqueBranch}...`);

        // 6. Create Pull Request 
        const prPayload = {
            title: bounty.prTitle || "Fix applied",
            body: `${bounty.prDescription}\n\n*Automated deployment via Nexus AI Swarm.*`,
            head: `${myUsername}:${uniqueBranch}`, 
            base: repoData.source ? repoData.source.default_branch : "main"
        };

        const prRes = await fetch(`https://api.github.com/repos/${originalOwner}/${repoName}/pulls`, {
            method: 'POST',
            headers,
            body: JSON.stringify(prPayload)
        });

        if (!prRes.ok) {
            const err = await prRes.json();
            if (err.errors && err.errors[0] && err.errors[0].message.includes("A pull request already exists")) {
                if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] PR already exists. Code was updated!`);
                return { success: true };
            }
            throw new Error(`PR failed: ${err.message}`);
        }

        const prData = await prRes.json();
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] PR #${prData.number} deployed!`);
        
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// =====================================================================
// ⚡ MAINTAINER COMMS PROTOCOL (GITHUB PR NEGOTIATION)
// =====================================================================

ipcMain.handle('draft-maintainer-reply', async (event, { bounty, maintainerMessage, geminiKey }) => {
    try {
        if (!geminiKey) throw new Error("Gemini API Key missing.");

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[COMMS] Architecting response for PR: ${bounty.id}...`);

        const prompt = `You are an elite, senior JavaScript/TypeScript/React engineer. You recently submitted a Pull Request to fix the following issue:
Title: ${bounty.title}

Here is the exact code you submitted in the PR:
${bounty.draftedCode}

The repository maintainer just reviewed your PR and left the following comment/question:
"${maintainerMessage}"

Draft a highly professional, concise, and technical response to the maintainer. 
If they asked for code changes, include the revised code block in your response. 
Format the response in standard Markdown so it can be pasted directly into a GitHub comment. Do not include greetings like "Dear Maintainer", just get straight to the technical point.`;

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`;
        const geminiRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(geminiKey || '').trim() },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2 } 
            })
        });

        if (!geminiRes.ok) throw new Error(`Gemini API returned status: ${geminiRes.status}`);

        const geminiData = await geminiRes.json();
        const responseText = geminiData.candidates[0].content.parts[0].text;

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] Maintainer response drafted and ready for review.`);
        
        return { success: true, reply: responseText };
    } catch (err) {
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[ERROR] Comms Protocol Failed: ${err.message}`);
        return { success: false, error: err.message };
    }
});

    ipcMain.on('execute-shell', (_event, targetPath) => {
        openSafeExternalUrl(targetPath);
    });

    const getSimilarity = (str1, str2) => {
        const s1 = str1.toLowerCase().replace(/[^a-z0-9]/g, '');
        const s2 = str2.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (s1.length === 0 || s2.length === 0) return 0;
        let track = Array(s2.length + 1).fill(null).map(() => Array(s1.length + 1).fill(null));
        for (let i = 0; i <= s1.length; i++) track[0][i] = i;
        for (let j = 0; j <= s2.length; j++) track[j][0] = j;
        for (let j = 1; j <= s2.length; j++) {
            for (let i = 1; i <= s1.length; i++) {
                const indicator = s1[i - 1] === s2[j - 1] ? 0 : 1;
                track[j][i] = Math.min(track[j][i - 1] + 1, track[j - 1][i] + 1, track[j - 1][i - 1] + indicator);
            }
        }
        const distance = track[s2.length][s1.length];
        const longest = Math.max(s1.length, s2.length);
        return (longest - distance) / longest; 
    };

    ipcMain.on('smart-open-desktop', async (event, searchName) => {
        try {
            const directories = [getNexusSavesDir(), app.getPath('desktop')];
            const normalizedQuery = String(searchName || '').toLowerCase().replace(/^(the |name |named )+/g, '').replace(/[^a-z0-9]/g, ''); 
            if (!normalizedQuery) {
                event.reply('smart-open-reply', { success: false, message: 'No target file specified.' });
                return;
            }
            let foundPath = null; let highestScore = 0; let bestMatchPath = null;

            for (const dir of directories) {
                if (!fs.existsSync(dir)) continue;
                const files = fs.readdirSync(dir);
                for (const file of files) {
                    const normalizedFileName = path.parse(file).name.toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (!normalizedFileName) continue;
                    if (normalizedFileName.includes(normalizedQuery) || normalizedQuery.includes(normalizedFileName)) { foundPath = path.join(dir, file); break; }
                    const score = getSimilarity(normalizedQuery, normalizedFileName);
                    if (score > highestScore) { highestScore = score; bestMatchPath = path.join(dir, file); }
                }
                if (foundPath) break;
            }
            if (!foundPath && highestScore > 0.55 && bestMatchPath) foundPath = bestMatchPath;

            if (foundPath) {
                openSafeLocalFile(foundPath);
                event.reply('smart-open-reply', { success: true, file: path.basename(foundPath) });
            } else {
                event.reply('smart-open-reply', { success: false, message: 'I could not find a matching acoustic signature.' });
            }
        } catch {
            event.reply('smart-open-reply', { success: false, message: 'System error.' });
        }
    });

    ipcMain.on('app-quit', () => { app.quit(); });

    // ⚡ GLOBAL KILL SWITCH
    ipcMain.on('kill-nexus', () => {
        console.log('[SYSTEM] Hard termination requested. Eradicating all Nexus processes...');
        argusMain.shutdownArgusEngineProcesses();
        app.exit(0); // Uses exit(0) to instantly slaughter all background tasks
    });

    ipcMain.on('set-ignore-mouse-events', (event, ignore, options) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) win.setIgnoreMouseEvents(ignore, options);
    });
}

// ⚡ NEXUS PROTOCOL: SOTA VISUAL COMPUTER USE (Vision Agent)
ipcMain.handle('visual-click', async (event, { targetElement, apiKey }) => {
    try {
        console.log(`[VISION_AGENT] Scanning screen for UI element: "${targetElement}"`);
        
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
        if (!sources.length) throw new Error("No screen source available.");
        const primaryScreen = sources[0].thumbnail.toJPEG(100).toString('base64');
        const display = screen.getPrimaryDisplay().bounds;

        const fallbackModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
        let data = null;

        for (const model of fallbackModels) {
            console.log(`[VISION_AGENT] Requesting optical lock via ${model}...`);
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(apiKey || '').trim() },
                body: JSON.stringify({
                    contents: [{
                        parts: [
                            { text: `You are a spatial UI parser. Locate the exact center of the button, link, or text labeled "${targetElement}" in this screenshot. Return its position as normalized decimal coordinates between 0.000 and 1.000. Respond ONLY with a raw JSON object in this exact format: {"x": 0.500, "y": 0.500}. Do not include markdown formatting or backticks.` },
                            { inlineData: { mimeType: "image/jpeg", data: primaryScreen } }
                        ]
                    }],
                    generationConfig: { temperature: 0.0 }
                })
            });

            const json = await response.json();
            
            if (json.error) {
                const code = Number(json.error.code || response.status);
                if (code === 404 || code === 429 || code === 503 || String(json.error.message || '').toLowerCase().includes("high demand")) {
                    console.warn(`[VISION_AGENT] ${model} unavailable (${code}). Engaging fallback...`);
                    continue; 
                }
                throw new Error(json.error.message);
            }
            
            data = json;
            break; 
        }

        if (!data) throw new Error("All optical models are currently experiencing high demand. Strike aborted.");

        const rawText = data.candidates[0].content.parts[0].text.trim().replace(/```json|```/g, '');
        const coords = JSON.parse(rawText);

        if (typeof coords.x !== 'number' || typeof coords.y !== 'number' || Number.isNaN(coords.x) || Number.isNaN(coords.y)) {
            return { success: false, error: "Failed to map spatial coordinates." };
        }

        const targetX = Math.round(coords.x * display.width);
        const targetY = Math.round(coords.y * display.height);

        console.log(`[VISION_AGENT] Target acquired at [X:${targetX}, Y:${targetY}]. Executing strike.`);
        
        await mouse.setPosition(new Point(targetX, targetY));
        await new Promise(resolve => setTimeout(resolve, 150));
        await mouse.leftClick();

        return { success: true, coords: `X:${targetX}, Y:${targetY}` };
    } catch (error) {
        console.error("[VISION_AGENT_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ⚡ THE APPROVAL AIRLOCK PROTOCOL
ipcMain.handle('manage-approval-airlock', async (_event, args = {}) => {
    const vaultDir = app.getPath('userData');
    const queueFile = path.join(vaultDir, 'approval_queue.json');

    if (!fs.existsSync(queueFile)) {
        fs.mkdirSync(vaultDir, { recursive: true });
        fs.writeFileSync(queueFile, JSON.stringify([]));
    }

    try {
        let queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));

        if (args.action === 'QUEUE_POST') {
            const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
            let fullMediaPath = "";

            if (args.media_filename) {
                const safeMediaName = sanitizeFlatFilename(args.media_filename, '');
                const parsedRequest = path.parse(safeMediaName);
                const requestedName = parsedRequest.name.toLowerCase().replace(/[^a-z0-9]/g, '');
                
                const files = fs.readdirSync(socialAssetsDir);
                let bestMatch = null;

                for (const file of files) {
                    const actualName = path.parse(file).name.toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (actualName && actualName === requestedName) {
                        bestMatch = file;
                        break;
                    }
                }

                if (bestMatch) {
                    fullMediaPath = path.join(socialAssetsDir, bestMatch);
                } else if (safeMediaName) {
                    fullMediaPath = path.join(socialAssetsDir, safeMediaName);
                }
            }

            const newPost = {
                id: `post_${Date.now()}`,
                platform: args.platform || 'instagram',
                drafted_text: args.drafted_text || '',
                media_path: fullMediaPath,
                status: 'AWAITING_DIRECTOR_APPROVAL',
                timestamp: new Date().toISOString()
            };
            queue.push(newPost);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
            return { success: true, message: "Payload secured in the Approval Airlock." };
        }
        
        else if (args.action === 'UPDATE_POST') {
            const idx = queue.findIndex(q => q.id === args.id);
            if (idx !== -1) {
                if (typeof args.drafted_text === 'string') queue[idx].drafted_text = args.drafted_text;
                if (typeof args.platform === 'string') queue[idx].platform = args.platform;
                fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
            }
            return { success: true };
        }

        else if (args.action === 'READ_QUEUE') {
            const pending = queue.filter(q => q.status === 'AWAITING_DIRECTOR_APPROVAL');
            return { success: true, queue: pending };
        }
        
        else if (args.action === 'CLEAR_APPROVED' || args.action === 'DELETE_POST') {
            queue = queue.filter(q => q.id !== args.id);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
            return { success: true, message: "Airlock updated." };
        }
        return { success: false, error: "Unsupported Airlock action." };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

// ⚡ NEXUS PROTOCOL: WEBHOOK DEPLOYMENT GRID (TACTICAL FILE DROP BYPASS)
ipcMain.handle('deploy-social-post', async (_event, { id, webhookUrl, drafted_text, platform }) => {
    const cleanWebhook = String(webhookUrl || '').trim();
    if (!cleanWebhook) {
        return { success: false, error: "Make.com Webhook URL is missing. Please enter your Webhook URL in the Nexus Settings module." };
    }
    let parsedHook;
    try {
        parsedHook = new URL(cleanWebhook);
    } catch {
        return { success: false, error: "Invalid Webhook URL format." };
    }
    if (parsedHook.protocol !== 'https:') {
        return { success: false, error: "Security Guard: Webhook URL must use HTTPS." };
    }
    
    const vaultDir = app.getPath('userData');
    const queueFile = path.join(vaultDir, 'approval_queue.json');

    try {
        let queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
        const postIndex = queue.findIndex(q => q.id === id);

        if (postIndex === -1) {
            return { success: false, error: "Post ID not found in the Airlock. It may have already been deployed." };
        }

        const postToDeploy = queue[postIndex];
        const finalPlatform = String(platform || postToDeploy.platform || 'instagram').toLowerCase();
        const finalText = typeof drafted_text === 'string' ? drafted_text : postToDeploy.drafted_text;
        
        if (!postToDeploy.media_path || !fs.existsSync(postToDeploy.media_path)) {
            return { success: false, error: `Valid media file not found at path: ${postToDeploy.media_path}` };
        }

        const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
        const resolvedMedia = path.resolve(postToDeploy.media_path);
        const allowedRoots = [path.resolve(socialAssetsDir), path.resolve(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS')];
        if (!allowedRoots.some(root => resolvedMedia.startsWith(root + path.sep))) {
            return { success: false, error: "Security Guard: Media file must reside inside SOCIAL_MEDIA_ASSETS." };
        }

        const mediaFilename = path.basename(resolvedMedia);
        const isVideo = resolvedMedia.toLowerCase().endsWith('.mp4');

        const payload = {
            event: "social_deploy",
            post_id: postToDeploy.id,
            platform: finalPlatform,
            drafted_text: finalText,
            media_filename: mediaFilename
        };

        if (isVideo) {
            const fileBuffer = fs.readFileSync(resolvedMedia);
            const blob = new Blob([fileBuffer]);
            const formData = new FormData();
            formData.append('reqtype', 'fileupload');
            formData.append('fileToUpload', blob, mediaFilename);

            const uploadResponse = await fetch('https://catbox.moe/user/api.php', {
                method: 'POST',
                body: formData
            });
            
            const directDownloadUrl = await uploadResponse.text();
            if (!directDownloadUrl.startsWith('https://')) {
                throw new Error("Tactical File Drop failed. Response: " + directDownloadUrl);
            }
            payload.media_url = directDownloadUrl.trim(); 
        } else {
            const mediaBuffer = fs.readFileSync(resolvedMedia);
            payload.media_data = mediaBuffer.toString('base64');
        }

        const response = await fetch(parsedHook.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`Webhook rejected the payload. Status: ${response.status}`);
        }

        queue.splice(postIndex, 1);
        fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

        return { success: true, message: `The payload was successfully transmitted to the API Grid and cleared from the airlock.` };
        
    } catch (error) {
        console.error("[WEBHOOK_GRID_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ⚡ NEXUS PROTOCOL: GHOST SCRAPER (Dynamic Web Intelligence)
ipcMain.handle('ghost-scrape', async (_event, { url }) => {
    try {
        const parsed = new URL(String(url || '').trim());
        if (!['https:', 'http:'].includes(parsed.protocol)) {
            return { success: false, error: 'Only HTTP/HTTPS URLs are supported.' };
        }
        const hostLower = parsed.hostname.toLowerCase();
        if (
            hostLower === 'localhost' ||
            hostLower === '127.0.0.1' ||
            hostLower === '0.0.0.0' ||
            hostLower === '::1' ||
            hostLower.startsWith('169.254.') ||
            hostLower.startsWith('10.') ||
            hostLower.startsWith('192.168.') ||
            /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostLower)
        ) {
            return { success: false, error: 'Security Guard: Local/private network scraping is blocked.' };
        }

        const response = await fetch(parsed.toString(), {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }
        });

        if (!response.ok) {
            return { success: false, error: `Target firewall rejected request. Status: ${response.status}` };
        }

        const html = await response.text();
        
        let text = html.replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, '')
                       .replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, '')
                       .replace(/<[^>]+>/g, ' ')
                       .replace(/\s+/g, ' ')
                       .trim();

        const safeText = text ? text.substring(0, 4000) : "No readable text found on this page.";
        console.log(`[GHOST_SCRAPER] Successfully extracted ${safeText.length} characters of pure intelligence.`);
        
        return { success: true, text: safeText };

    } catch (err) {
        console.error("[GHOST_SCRAPER_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: THE ACTION ENGINE (Puppeteer Browser Automation)
ipcMain.handle('run-browser-action', async (event, { actions, headless = true }) => {
    let browser; // ⚡ Declared outside so the 'finally' block can always close it
    try {
        const puppeteerModule = await import('puppeteer');
        const puppeteer = puppeteerModule.default || puppeteerModule;

        console.log(`[ACTION_ENGINE] Launching stealth browser... Headless: ${headless}`);
        
        const browserCandidates = [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
        ];
        const systemBrowserPath = browserCandidates.find((p) => fs.existsSync(p));

        const launchOpts = {
            headless: headless ? 'new' : false,
            protocolTimeout: 120000,
            args: [
                '--disable-gpu',
                '--disable-dev-shm-usage'
            ]
        };
        try {
            browser = await puppeteer.launch(launchOpts);
        } catch {
            if (!systemBrowserPath) throw new Error('No Chromium/Edge/Chrome browser binary available on this workstation.');
            browser = await puppeteer.launch({ ...launchOpts, executablePath: systemBrowserPath });
        }
        const page = await browser.newPage();
        
        // Masquerade as a standard Windows Chrome browser to bypass bot-checks
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        await page.setViewport({ width: 1920, height: 1080 });

        let extractedData = {};

        // Loop through the commands sent by Jarvis
        for (let i = 0; i < actions.length; i++) {
            const action = actions[i];
            console.log(`[ACTION_ENGINE] Executing step ${i+1}: ${action.type}`);
            
            switch (action.type) {
                case 'goto': {
                    const navUrl = new URL(String(action.url || ''));
                    if (!['https:', 'http:'].includes(navUrl.protocol)) {
                        throw new Error('Only HTTP/HTTPS URLs are permitted in browser automation.');
                    }
                    await page.goto(navUrl.toString(), {
                        waitUntil: 'networkidle2', 
                        timeout: 60000
                    });
                    break;
                }
                case 'type':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.type(action.selector, action.text, { delay: 50 });
                    break;
                case 'click':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.click(action.selector);
                    if (action.waitForNavigation) {
                        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(()=>console.log("Nav timeout ignored."));
                    }
                    break;
                case 'wait':
                    await new Promise(r => setTimeout(r, action.ms || 1000));
                    break;
                case 'extract':
                    try {
                        await page.waitForSelector(action.selector, { timeout: 5000 });
                        const text = await page.$eval(action.selector, el => el.innerText || el.textContent);
                        extractedData[action.key || `step_${i}`] = text.trim();
                    } catch (extError) {
                        console.warn(`[ACTION_ENGINE] Extraction failed for selector: ${action.selector}.`);
                        extractedData[action.key || `step_${i}`] = "EXTRACTION_FAILED";
                    }
                    break;
                case 'select':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.select(action.selector, action.value);
                    break;
                case 'hover':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.hover(action.selector);
                    break;
                case 'press':
                    await page.keyboard.press(action.key);
                    if (action.waitForNavigation) {
                        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(()=>console.log("Nav timeout ignored."));
                    }
                    break;
                case 'scroll':
                    try {
                        await page.evaluate((y) => window.scrollBy(0, y), action.distance || 500);
                        await new Promise(r => setTimeout(r, 500));
                    } catch (scrollErr) {
                         console.warn(`[ACTION_ENGINE] Scroll context destroyed, likely due to navigation.`);
                    }
                    break;
                case 'evaluate':
                    try {
                        const evalResult = await page.evaluate(action.script);
                        if (action.key) extractedData[action.key] = evalResult;
                    } catch (evalErr) {
                        console.warn(`[ACTION_ENGINE] Evaluate failed.`);
                    }
                    break;
                case 'screenshot':
                    try {
                        const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
                        const shotPath = path.join(socialAssetsDir, `StealthCapture_${Date.now()}.png`);
                        await page.screenshot({ path: shotPath, fullPage: false, timeout: 15000 });
                        extractedData[action.key || `screenshot_${i}`] = `Screenshot saved to Armory: ${shotPath}`;
                    } catch {
                         console.warn(`[ACTION_ENGINE] Screenshot timed out or failed.`);
                         extractedData[action.key || `screenshot_${i}`] = "SCREENSHOT_FAILED";
                    }
                    break;
            }
        }

        console.log(`[ACTION_ENGINE] Sequence complete. Stealth browser secured.`);
        return { success: true, data: extractedData };

    } catch (error) {
        console.error("[ACTION_ENGINE_ERROR]", error);
        // ⚡ THE FIX: Instructs the AI to stop looping!
        return { success: false, error: `Action failed: ${error.message}. Do not retry this identical sequence.` };
    } finally {
        // ⚡ THE FIX: Guaranteed Zombie Process Killer
        if (browser) {
            await browser.close();
            console.log('[ACTION_ENGINE] Browser closed and background resources freed.');
        }
    }
});

// ⚡ NEXUS PROTOCOL: CONTINUOUS PERCEPTION LOOP (Full GUI Autonomy)
ipcMain.handle('engage-continuous-vision', async (event, { goal, apiKey }) => {
    console.log(`[AUTONOMY_ENGINE] Engaging continuous perception loop. Goal: "${goal}"`);
    
    const maxSteps = 10;
    let currentStep = 0;
    let actionLog = [];

    try {
        const display = screen.getPrimaryDisplay().bounds;
        const fallbackModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

        for (currentStep = 0; currentStep < maxSteps; currentStep++) {
            console.log(`[AUTONOMY_ENGINE] Step ${currentStep + 1}/${maxSteps} - Assessing environment...`);
            
            const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
            if (!sources.length) throw new Error("No screen source available.");
            const currentScreen = sources[0].thumbnail.toJPEG(100).toString('base64');

            let data = null;
            for (const model of fallbackModels) {
                console.log(`[AUTONOMY_ENGINE] Requesting visual reasoning via ${model}...`);
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(apiKey || '').trim() },
                    body: JSON.stringify({
                        contents: [{
                            parts: [
                                { text: `You are an autonomous GUI agent controlling a Windows machine. Your overarching goal is: "${goal}". Look at this current screenshot. What is the immediate next step required to progress toward this goal? Respond ONLY with a raw JSON object using one of these formats:
                                1. To click: {"action": "CLICK", "x": 0.500, "y": 0.500, "reason": "brief explanation"}
                                2. To type (assumes field is already focused): {"action": "TYPE", "text": "text to type", "press_enter": true, "reason": "brief explanation"}
                                3. To finish: {"action": "DONE", "reason": "Goal achieved"}
                                Coordinates must be normalized decimals between 0.000 and 1.000. Do not include markdown formatting or backticks.` },
                                { inlineData: { mimeType: "image/jpeg", data: currentScreen } }
                            ]
                        }],
                        generationConfig: { temperature: 0.0 }
                    })
                });

                const json = await response.json();
                
                if (json.error) {
                    const code = Number(json.error.code || response.status);
                    if (code === 404 || code === 429 || code === 503 || String(json.error.message || '').toLowerCase().includes("high demand")) {
                        console.warn(`[AUTONOMY_ENGINE] ${model} unavailable (${code}). Shifting neural routing...`);
                        continue; 
                    }
                    throw new Error(json.error.message);
                }
                
                data = json;
                break;
            }

            if (!data) throw new Error("All optical models are currently experiencing high demand. Autonomy loop severed.");

            const rawText = data.candidates[0].content.parts[0].text.trim().replace(/```json|```/g, '');
            const decision = JSON.parse(rawText);
            
            console.log(`[AUTONOMY_ENGINE] Decision: ${decision.action} - ${decision.reason}`);
            actionLog.push(`Step ${currentStep + 1}: ${decision.action} (${decision.reason})`);

            if (decision.action === 'DONE') {
                console.log(`[AUTONOMY_ENGINE] Goal achieved in ${currentStep + 1} steps.`);
                break;
            } 
            
            if (decision.action === 'CLICK') {
                const targetX = Math.round(decision.x * display.width);
                const targetY = Math.round(decision.y * display.height);
                await mouse.setPosition(new Point(targetX, targetY));
                await new Promise(resolve => setTimeout(resolve, 150));
                await mouse.leftClick();
            } 
            
            if (decision.action === 'TYPE') {
                clipboard.writeText(decision.text);
                await keyboard.pressKey(Key.LeftControl); 
                await keyboard.type(Key.V); 
                await keyboard.releaseKey(Key.LeftControl);
                await new Promise(resolve => setTimeout(resolve, 300));
                if (decision.press_enter) await keyboard.type(Key.Enter);
            }

            await new Promise(resolve => setTimeout(resolve, 2000));
        }

        if (currentStep >= maxSteps) {
            return { success: true, message: `Max steps reached. Sequence: ${actionLog.join(', ')}. Review the screen to verify completion.` };
        }

        return { success: true, message: `Goal successfully completed in ${currentStep + 1} steps. Sequence: ${actionLog.join(', ')}.` };

    } catch (error) {
        console.error("[AUTONOMY_ENGINE_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ⚡ NEXUS PROTOCOL: MODEL CONTEXT PROTOCOL (MCP) CONTROLLER
let mcpClient = null;
let mcpTransport = null;

ipcMain.handle('connect-mcp', async (event, { command, args }) => {
    try {
        console.log(`[MCP_CONTROLLER] Establishing Universal Uplink via: ${command} ${args.join(' ')}`);
        
        const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
        const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');

        mcpTransport = new StdioClientTransport({ command, args });
        
        mcpClient = new Client(
            { name: "Nexus-Core", version: app.getVersion() },
            { capabilities: { tools: {} } }
        );

        await mcpClient.connect(mcpTransport);
        
        const toolsResponse = await mcpClient.listTools();
        console.log(`[MCP_CONTROLLER] Uplink successful. Acquired ${toolsResponse.tools.length} external capabilities.`);
        
        return { success: true, tools: toolsResponse.tools };
    } catch (err) {
        console.error("[MCP_CONTROLLER_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('execute-mcp', async (event, { toolName, args }) => {
    if (!mcpClient) return { success: false, error: "No external MCP server is currently linked." };
    
    try {
        console.log(`[MCP_CONTROLLER] Firing external tool: ${toolName}`);
        const result = await mcpClient.callTool({ name: toolName, arguments: args });
        return { success: true, result };
    } catch (err) {
        console.error("[MCP_CONTROLLER_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('disconnect-mcp', async () => {
    if (mcpClient) {
        try { await mcpClient.close(); } catch(e) {}
        mcpClient = null;
        mcpTransport = null;
        console.log(`[MCP_CONTROLLER] External uplink severed.`);
    }
    return { success: true };
});

// --- SECURE BACKEND HANDLERS ---

// ⚡ NEXUS PROTOCOL: ISOLATED NEURAL FETCH (Prevents UI Audio Thread Crashes)
ipcMain.handle('isolated-neural-fetch', async (_event, { prompt, apiKey }) => {
    try {
        console.log("[BACKEND_API] Offloading heavy neural request to Node.js...");
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(apiKey || '').trim() },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2 }
            })
        });
        const data = await response.json();
        return { success: true, data };
    } catch (err) {
        console.error("[BACKEND_API_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: ZERO-COST REASONING (Ollama Swarm Interface)
ipcMain.handle('execute-swarm-worker', async (event, { prompt, model = 'phi3:mini' }) => {
    try {
        console.log(`[SWARM_ENGINE] Deploying local worker drone (${model})...`);
        
        // Default Ollama local port
        const url = 'http://127.0.0.1:11434/api/generate'; 
        
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: model,
                prompt: prompt,
                stream: false // We want the full answer at once for background tasks
            })
        });

        if (!response.ok) {
            throw new Error(`Local engine rejected the link. Status: ${response.status}`);
        }

        const data = await response.json();
        console.log(`[SWARM_ENGINE] Worker task complete. Payload secured.`);
        
        return { success: true, text: data.response };

    } catch (error) {
        console.error("[SWARM_ENGINE_ERROR]", error);
        return { 
            success: false, 
            error: "Failed to connect to the Sub-Agent Swarm. Ensure Ollama is running in the system tray." 
        };
    }
});

ipcMain.handle('generate-excel', async (event, { filename, headers, rows }) => {
    try {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Data');
        sheet.addRow(headers);
        const headerRow = sheet.getRow(1);
        headerRow.font = { bold: true };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
        rows.forEach(row => sheet.addRow(row));
        sheet.columns.forEach(column => { column.width = 25; });

        const vaultPath = getNexusSavesDir();
        const safeExcelBase = sanitizeFlatFilename(String(filename || 'report').replace(/\.xlsx$/i, ''), `report_${Date.now()}`);
        const finalPath = path.join(vaultPath, `${safeExcelBase}.xlsx`);
        await workbook.xlsx.writeFile(finalPath);
        openSafeLocalFile(finalPath);
        return { success: true, path: finalPath };
    } catch (error) { return { success: false, error: error.message }; }
});

// ⚡ NEXUS PROTOCOL: ANTI-VIRUS & FIREWALL ENGINE
ipcMain.handle("nexus-start-scan", async (_event, scanType, customPath) => {
    console.log(`[AV_ENGINE] Initiating ${scanType} Scan...`);
    const defenderExe = 'C:\\Program Files\\Windows Defender\\MpCmdRun.exe';
    if (!fs.existsSync(defenderExe)) {
        return { success: false, error: 'Windows Defender CLI (MpCmdRun.exe) was not found on this machine.' };
    }

    let defenderArgs = ['-Scan', '-ScanType'];
    switch(scanType) {
        case 'Quick':
            defenderArgs.push('1');
            break;
        case 'Full':
            defenderArgs.push('2');
            break;
        case 'Custom': {
            const cleanTarget = String(customPath || '').trim();
            if (!cleanTarget || !fs.existsSync(cleanTarget)) {
                return { success: false, error: 'Invalid or non-existent custom scan path.' };
            }
            defenderArgs.push('3', '-File', path.resolve(cleanTarget));
            break;
        }
        default:
            return { success: false, error: 'Invalid scan type' };
    }

    return new Promise((resolve) => {
        execFile(defenderExe, defenderArgs, { windowsHide: true, timeout: 600000 }, (error, stdout) => {
            const output = stdout ? stdout.toString() : '';
            // MpCmdRun returns exit code 2 when threats are detected
            if (error && error.code !== 2) {
                console.error(`[AV_ENGINE_ERROR]`, error);
                resolve({ success: false, error: error.message });
                return;
            }
            const threatCount = (error?.code === 2 || output.toLowerCase().includes("found some threats")) ? 1 : 0;
            console.log(`[AV_ENGINE] Scan complete. Threats found: ${threatCount}`);
            resolve({ success: true, threatsFound: threatCount });
        });
    });
});

// ⚡ NEXUS PROTOCOL: ACTIVE CYBER-SURVEILLANCE (PROCESS & NETWORK)
ipcMain.handle("nexus-scan-processes", async () => {
    console.log(`[AV_ENGINE] Sweeping active memory processes...`);
    // Grabs the top 30 processes by CPU/Memory usage
    const command = `powershell -Command "Get-Process | Sort-Object CPU -Descending | Select-Object -First 30 Name, Id, CPU, WorkingSet | ConvertTo-Json"`;
    
    return new Promise((resolve) => {
        exec(command, (error, stdout) => {
            if (error) {
                resolve({ success: false, error: error.message });
                return;
            }
            try {
                const processes = JSON.parse(stdout);
                resolve({ success: true, data: processes });
            } catch(e) {
                resolve({ success: false, error: "Failed to parse process memory." });
            }
        });
    });
});

ipcMain.handle("nexus-scan-network", async () => {
    console.log(`[AV_ENGINE] Sweeping active network ports...`);
    // Grabs active outbound ESTABLISHED connections
    const command = `powershell -Command "Get-NetTCPConnection -State Established | Select-Object LocalAddress, LocalPort, RemoteAddress, RemotePort, OwningProcess | ConvertTo-Json"`;
    
    return new Promise((resolve) => {
        exec(command, (error, stdout) => {
            if (error) {
                // If it fails, fallback to standard netstat
                exec('netstat -ano | findstr ESTABLISHED', (err, out) => {
                    if (err) return resolve({ success: false, error: err.message });
                    resolve({ success: true, fallback: true, data: out.substring(0, 2000) }); // Send raw text fallback
                });
                return;
            }
            try {
                const network = JSON.parse(stdout);
                resolve({ success: true, data: network });
            } catch(e) {
                resolve({ success: false, error: "Failed to parse network matrix." });
            }
        });
    });
});

ipcMain.handle("nexus-get-real-quarantine", async () => {
    // Pulls actual Windows Defender threat history
    const command = `powershell -Command "Get-MpThreatDetection | Select-Object InitialDetectionTime, ThreatName, Resources | ConvertTo-Json"`;
    return new Promise((resolve) => {
        exec(command, (error, stdout) => {
            if (error || !stdout.trim()) {
                resolve({ success: true, data: [] }); // Empty means no threats
                return;
            }
            try {
                let threats = JSON.parse(stdout);
                if (!Array.isArray(threats)) threats = [threats];
                resolve({ success: true, data: threats });
            } catch(e) {
                resolve({ success: true, data: [] });
            }
        });
    });
});

ipcMain.handle("nexus-get-firewall", async () => {
    return new Promise(resolve => {
        sudo.exec('netsh advfirewall show allprofiles', { name: 'Nexus Firewall Check' }, (err, out) => {
            if (err) return resolve("UNKNOWN");
            resolve(out.toString().includes("State                                 ON") ? "ACTIVE" : "OFFLINE");
        });
    });
});

ipcMain.handle("nexus-toggle-firewall", async (event, currentState) => {
    const newState = currentState === "ACTIVE" ? 'off' : 'on';
    const command = `netsh advfirewall set allprofiles state ${newState}`;
    return new Promise(resolve => {
        sudo.exec(command, { name: 'Nexus Security Firewall' }, (error) => {
            if (error) return resolve("ERROR");
            resolve(newState === 'on' ? "ACTIVE" : "OFFLINE");
        });
    });
});

// ⚡ NEXUS PROTOCOL: ZERO-DAY WATCHDOG (Real-Time Background Shield)
let watchdogWatcher = null;

ipcMain.handle("nexus-toggle-watchdog", async (event, enable) => {
    const downloadsPath = app.getPath('downloads');

    if (!enable) {
        if (watchdogWatcher) {
            watchdogWatcher.close();
            watchdogWatcher = null;
            console.log("[WATCHDOG] Zero-Day Shield deactivated.");
        }
        return { success: true, status: 'OFFLINE' };
    }

    if (watchdogWatcher) return { success: true, status: 'ACTIVE' }; // Already running

    console.log(`[WATCHDOG] Zero-Day Shield activated. Monitoring: ${downloadsPath}`);
    
    try {
        // Native Node.js file system watcher
        watchdogWatcher = fs.watch(downloadsPath, (eventType, filename) => {
            if (eventType === 'rename' && filename) {
                // Ignore temp download files (like .crdownload for Chrome)
                if (filename.endsWith('.crdownload') || filename.endsWith('.tmp')) return;

                const filePath = path.join(downloadsPath, filename);
                
                // Ensure the file actually exists (rename fires on creation and deletion)
                if (fs.existsSync(filePath)) {
                    console.log(`[WATCHDOG] Intercepted new file drop: ${filename}. Initiating micro-scan...`);
                    
                    const defenderExe = 'C:\\Program Files\\Windows Defender\\MpCmdRun.exe';
                    if (!fs.existsSync(defenderExe)) return;
                    
                    // Run execFile with argument array (immune to filename command injection)
                    execFile(defenderExe, ['-Scan', '-ScanType', '3', '-File', filePath], { windowsHide: true }, (error, stdout) => {
                        const output = stdout ? stdout.toString() : '';
                        if (error?.code === 2 || output.toLowerCase().includes("found some threats")) {
                            console.warn(`[WATCHDOG_ALERT] Malicious payload neutralized: ${filename}`);
                            if (mainWindow && !mainWindow.isDestroyed()) {
                                mainWindow.webContents.send('trigger-speak', `Critical alert. The Watchdog shield intercepted a malicious file in your downloads folder. Defender has neutralized the threat.`);
                            }
                        } else {
                            console.log(`[WATCHDOG] File verified clean: ${filename}`);
                        }
                    });
                }
            }
        });
        return { success: true, status: 'ACTIVE' };
    } catch (err) {
        console.error("[WATCHDOG_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: VERSION CONTROL ORCHESTRATOR
ipcMain.handle('execute-git-command', async (_event, { action, message, branch }) => {
    if (app.isPackaged) {
        return { success: false, error: "Git repository operations are only available in local source workspace mode." };
    }
    const util = require('util');
    const execFilePromise = util.promisify(execFile);
    const targetDir = app.getAppPath();
    const safeBranch = String(branch || 'main').trim();
    if (!/^[A-Za-z0-9._/-]{1,80}$/.test(safeBranch) || safeBranch.startsWith('-')) {
        return { success: false, error: "Invalid branch name." };
    }

    try {
        let stdout = '', stderr = '';
        if (action === 'status') {
            ({ stdout, stderr } = await execFilePromise('git', ['status', '-s'], { cwd: targetDir, windowsHide: true }));
        } else if (action === 'commit') {
            const safeMessage = String(message || 'Automated Nexus Neural Commit').slice(0, 240);
            await execFilePromise('git', ['add', '.'], { cwd: targetDir, windowsHide: true });
            ({ stdout, stderr } = await execFilePromise('git', ['commit', '-m', safeMessage], { cwd: targetDir, windowsHide: true }));
        } else if (action === 'push') {
            ({ stdout, stderr } = await execFilePromise('git', ['push', 'origin', safeBranch], { cwd: targetDir, windowsHide: true }));
        } else if (action === 'pull') {
            ({ stdout, stderr } = await execFilePromise('git', ['pull', 'origin', safeBranch], { cwd: targetDir, windowsHide: true }));
        } else {
            return { success: false, error: "Invalid Git action requested." };
        }

        const output = stdout.trim() || stderr.trim() || "Command executed successfully with no output.";
        return { success: true, output: `[Git ${action} result]:\n${output}` };
    } catch (error) {
        if (error.stdout && error.stdout.includes('nothing to commit')) {
            return { success: true, output: "Working tree is clean. There are no changes to commit." };
        }
        console.error("[GIT_ORCHESTRATOR_ERROR]", error);
        return { success: false, error: error.message || error.stderr };
    }
});

// ⚡ NEXUS PROTOCOL: BUILD & DEPLOYMENT AUTOMATOR
ipcMain.handle('execute-build-pipeline', async (_event, { action, version_type }) => {
    if (app.isPackaged) {
        return { success: false, error: "Build pipeline commands are only available in local source workspace mode." };
    }
    const util = require('util');
    const execFilePromise = util.promisify(execFile);
    const targetDir = app.getAppPath();

    try {
        let args = [];
        let successMessage = '';

        if (action === 'bump_version') {
            const allowedTypes = new Set(['patch', 'minor', 'major']);
            const type = String(version_type || 'patch').toLowerCase();
            if (!allowedTypes.has(type)) {
                return { success: false, error: "Invalid version bump type. Allowed: patch, minor, major." };
            }
            args = ['version', type];
            successMessage = `Successfully bumped package version (${type}).`;
        } else if (action === 'build') {
            args = ['run', 'build'];
            successMessage = 'Successfully compiled React UI and Vite assets.';
        } else if (action === 'package') {
            args = ['run', 'dist'];
            successMessage = 'Successfully packaged Electron executable via electron-builder.';
        } else {
            return { success: false, error: "Invalid deployment action requested." };
        }

        const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        const { stdout } = await execFilePromise(npmBin, args, { cwd: targetDir, maxBuffer: 1024 * 1024 * 10, windowsHide: true, shell: false });
        return { success: true, output: `[Deployment Pipeline: ${action}]\n${stdout}\n${successMessage}` };
    } catch (error) {
        console.error("[DEPLOYMENT_AUTOMATOR_ERROR]", error);
        return { success: false, error: error.message || error.stderr };
    }
});

// ⚡ NEXUS PROTOCOL: MASS TACTICAL PURGE
ipcMain.handle('empty-directory', async (_event, { target_folder }) => {
    try {
        let targetPath = '';
        if (target_folder === 'social_assets') {
            targetPath = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
        } else if (target_folder === 'sandbox') {
            targetPath = getWritableRuntimeDir('_NEXUS_SANDBOX');
        } else if (target_folder === 'backups') {
            targetPath = getWritableRuntimeDir('_NEXUS_BACKUPS');
        } else {
            return { success: false, error: "Access Denied. Target folder alias is not recognized by the security matrix." };
        }

        if (!fs.existsSync(targetPath)) {
            return { success: false, error: "The requested directory does not exist or is already completely empty." };
        }

        const files = fs.readdirSync(targetPath);
        let deletedCount = 0;
        for (const file of files) {
            const filePath = path.join(targetPath, file);
            if (fs.lstatSync(filePath).isFile()) {
                fs.unlinkSync(filePath);
                deletedCount++;
            }
        }
        return { success: true, message: `Successfully incinerated ${deletedCount} files from the ${target_folder} directory.` };
    } catch (err) {
        console.error("[PURGE_ERROR]", err);
        return { success: false, error: err.message };
    }
});

function resolveSafeEditableFile(filepath, mustExist = false) {
    const workspaceRoot = getEditableWorkspaceDir();
    const vaultRoot = getNexusSavesDir();
    let wsCandidate = null;
    let vaultCandidate = null;
    try { wsCandidate = resolveContainedPath(workspaceRoot, filepath); } catch {}
    try { vaultCandidate = resolveContainedPath(vaultRoot, filepath); } catch {}
    if (!wsCandidate && !vaultCandidate) {
        throw new Error('Access denied: path must remain inside workspace or NEXUS AI SAVES.');
    }
    if (wsCandidate && fs.existsSync(wsCandidate)) return wsCandidate;
    if (vaultCandidate && fs.existsSync(vaultCandidate)) return vaultCandidate;
    if (mustExist) return null;
    return wsCandidate || vaultCandidate;
}

// ⚡ NEXUS PROTOCOL: FAIL-SAFE AIRLOCK (FILE SYSTEM EDITOR)
ipcMain.handle('read-local-file', async (_event, { filepath }) => {
    try {
        const targetPath = resolveSafeEditableFile(filepath, true);
        if (!targetPath) {
            return { success: false, error: "File not found in workspace or Secure Vault." };
        }
        const content = fs.readFileSync(targetPath, 'utf8');
        return { success: true, content };
    } catch (err) { return { success: false, error: err.message }; }
});

ipcMain.handle('edit-local-file', async (_event, { filepath, new_content }) => {
    try {
        const targetPath = resolveSafeEditableFile(filepath, false);
        const backupDir = getWritableRuntimeDir('_NEXUS_BACKUPS');

        if (fs.existsSync(targetPath)) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const parsedPath = path.parse(targetPath);
            const backupFilename = `${parsedPath.name}_${timestamp}${parsedPath.ext}.bak`;
            fs.copyFileSync(targetPath, path.join(backupDir, backupFilename));
        } else {
            fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        }

        fs.writeFileSync(targetPath, String(new_content ?? ''), 'utf8');
        return { success: true, message: `File updated successfully. Safety backup securely stored in _NEXUS_BACKUPS.` };
    } catch (err) { return { success: false, error: err.message }; }
});

// ⚡ NEXUS PROTOCOL: INCREMENTAL FILE EDITOR (PATCH)
ipcMain.handle('patch-local-file', async (_event, { filepath, search_block, replacement_block }) => {
    try {
        const targetPath = resolveSafeEditableFile(filepath, true);
        if (!targetPath) return { success: false, error: "File not found in workspace or Secure Vault." };

        const content = fs.readFileSync(targetPath, 'utf8');
        const occurrences = content.split(search_block).length - 1;

        if (occurrences === 0) return { success: false, error: "Search block not found. Cannot patch." };
        if (occurrences > 1) return { success: false, error: `Ambiguous search block. Found ${occurrences} instances. Please provide a more specific search_block.` };

        const backupDir = getWritableRuntimeDir('_NEXUS_BACKUPS');
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const parsedPath = path.parse(targetPath);
        const backupPath = path.join(backupDir, `${parsedPath.name}_patch_${timestamp}${parsedPath.ext}.bak`);
        fs.copyFileSync(targetPath, backupPath);

        const newContent = content.replace(search_block, replacement_block);
        fs.writeFileSync(targetPath, newContent, 'utf8');
        return { success: true, message: `Patch applied successfully. Backup saved at ${backupPath}` };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: SECURE CLOUD STORAGE SYNC
ipcMain.handle('push-to-cloud', async (_event, { filename, customPath }) => {
    try {
        const safeName = sanitizeFlatFilename(filename, `Shared_${Date.now()}.txt`);
        const vaultPath = getNexusSavesDir();
        const sandboxPath = getWritableRuntimeDir('_NEXUS_SANDBOX');
        let sourceFile = path.join(vaultPath, safeName);

        if (customPath) {
            const resolvedCustom = path.resolve(String(customPath));
            const allowedSources = [path.resolve(vaultPath), path.resolve(sandboxPath)];
            if (!allowedSources.some(root => resolvedCustom.startsWith(root + path.sep))) {
                return { success: false, error: "Security Guard: Cloud sync only permits files from Vault or Sandbox." };
            }
            sourceFile = resolvedCustom;
        }

        if (!fs.existsSync(sourceFile)) {
            return { success: false, error: `The file ${safeName} does not exist locally.` };
        }

        const userHome = os.homedir();
        const possibleDrivePaths = [
            path.join(userHome, 'OneDrive'),
            path.join(userHome, 'OneDrive - Personal'),
            'G:\\My Drive',
            'H:\\My Drive',
            path.join(userHome, 'My Drive'),
            path.join(userHome, 'Google Drive')
        ];

        const drivePath = possibleDrivePaths.find(p => fs.existsSync(p));
        if (!drivePath) {
            return { success: false, error: "No active Cloud Sync folder (OneDrive or Google Drive) could be located on this workstation." };
        }

        const cloudVaultPath = path.join(drivePath, 'Nexus_Cloud_Vault');
        if (!fs.existsSync(cloudVaultPath)) fs.mkdirSync(cloudVaultPath, { recursive: true });

        const destFile = path.join(cloudVaultPath, safeName);
        fs.copyFileSync(sourceFile, destFile);
        return { success: true, cloudPath: destFile };
    } catch (error) {
        console.error("[CLOUD_SYNC_ERROR]", error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('revert-local-file', async (_event, { filepath }) => {
    try {
        const targetPath = resolveSafeEditableFile(filepath, false);
        const backupDir = getWritableRuntimeDir('_NEXUS_BACKUPS');
        if (!fs.existsSync(backupDir)) return { success: false, error: "No backup directory found." };

        const parsedPath = path.parse(targetPath);
        const backups = fs.readdirSync(backupDir).filter(f => f.startsWith(parsedPath.name + '_') && f.endsWith('.bak'));
        if (backups.length === 0) return { success: false, error: "No backups found for this file." };
        
        backups.sort((a, b) => fs.statSync(path.join(backupDir, b)).mtime.getTime() - fs.statSync(path.join(backupDir, a)).mtime.getTime());
        const latestBackup = path.join(backupDir, backups[0]);
        fs.copyFileSync(latestBackup, targetPath);
        return { success: true, message: "File successfully reverted to its previous stable state." };
    } catch (err) { return { success: false, error: err.message }; }
});

ipcMain.handle('list-vault-files', async () => {
    try {
        const vaultPath = getNexusSavesDir();
        return fs.readdirSync(vaultPath);
    } catch { return []; }
});

ipcMain.on('update-core-identity', (_event, bioText) => {
    memoryCore.updateIdentity(bioText);
});

// ⚡ NEXUS PROTOCOL: OPEN SOCIAL MEDIA ARMORY
ipcMain.handle('open-social-folder', async () => {
    try {
        const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
        shell.openPath(socialAssetsDir);
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.on('open-vault-file', (_event, filename) => {
    try {
        const safeName = sanitizeFlatFilename(filename, '');
        if (!safeName) return;
        const filePath = path.join(getNexusSavesDir(), safeName);
        openSafeLocalFile(filePath);
    } catch {}
});

ipcMain.handle('scrape-knowledge', async (event, query) => {
    try {
        const url = `https://en.wikipedia.org/w/api.php?format=json&action=query&prop=extracts&exintro&explaintext&redirects=1&titles=${encodeURIComponent(query)}`;
        const response = await fetch(url);
        const data = await response.json();
        const pages = data.query.pages;
        const pageId = Object.keys(pages)[0];

        if (pageId === "-1" || !pages[pageId].extract) return null;

        const extractedText = pages[pageId].extract.substring(0, 1500);
        if (terminalWindow) terminalWindow.webContents.send('terminal-incoming-data', `\n--- [OSINT UPLINK] ---\n${extractedText}\n----------------------\n`);
        return extractedText;
    } catch (error) { return null; }
});

ipcMain.handle('scan-comms', async (event, { target, email, password, calendarUrl }) => {
    try {
        if (target === 'emails') {
            if (!email || !password) return "Please configure your Gmail address and App Password in the Identity Settings.";
            try {
                const authHeader = 'Basic ' + Buffer.from(email + ':' + password).toString('base64');
                const response = await fetch('https://mail.google.com/mail/feed/atom', { headers: { 'Authorization': authHeader } });
                if (!response.ok) {
                    if (response.status === 401) return "Authentication failed. Please verify your 16-character App Password.";
                    return `Gmail error: ${response.status}`;
                }
                const xmlData = await response.text();
                const fullCountMatch = xmlData.match(/<fullcount>(\d+)<\/fullcount>/);
                const count = fullCountMatch ? parseInt(fullCountMatch[1]) : 0;
                if (count === 0) return "Your inbox is completely clear.";

                const entryRegex = /<entry>[\s\S]*?<title>(.*?)<\/title>[\s\S]*?<summary>(.*?)<\/summary>[\s\S]*?<name>(.*?)<\/name>[\s\S]*?<\/entry>/g;
                let match, emails = [], iterations = 0;
                while ((match = entryRegex.exec(xmlData)) !== null && iterations < 5) {
                    emails.push(`From ${match[3].replace(/<[^>]*>?/gm, '').trim()}, regarding: ${match[1].replace(/<[^>]*>?/gm, '').trim()}`);
                    iterations++;
                }
                return `You have ${count} unread emails. Here are the most recent: ${emails.join(" || ")}`;
            } catch (err) { return "Network fracture occurred reaching Gmail."; }
        }

        if (target === 'calendar') {
            if (!calendarUrl) return "Please configure your private Google Calendar iCal link in the Identity Settings.";
            try {
                const response = await fetch(calendarUrl);
                if (!response.ok) return "Failed to establish a connection with the Calendar server.";
                const icalData = await response.text();
                const nowLocal = new Date();
                const todayStr = `${nowLocal.getFullYear()}${String(nowLocal.getMonth() + 1).padStart(2, '0')}${String(nowLocal.getDate()).padStart(2, '0')}`;
                const dtStartPattern = new RegExp(`DTSTART(?:;[^:]*)?:${todayStr}`);
                const events = [];
                const eventBlocks = icalData.split('BEGIN:VEVENT');
                
                for (let i = 1; i < eventBlocks.length; i++) {
                    const block = eventBlocks[i];
                    if (dtStartPattern.test(block)) {
                        const summaryMatch = block.match(/SUMMARY:(.*)/);
                        events.push(summaryMatch ? summaryMatch[1].trim() : "Unnamed Event");
                    }
                }
                if (events.length === 0) return "Your schedule is completely clear for today.";
                return `You have ${events.length} events scheduled for today: ${events.join(', ')}.`;
            } catch (err) { return "Network fracture reaching Calendar."; }
        }
        return null;
    } catch (error) { return "A system error occurred."; }
});

ipcMain.handle('dispatch-email', async (event, { userEmail, appPassword, to, subject, body, attachmentPath }) => {
    try {
        const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: userEmail, pass: appPassword } });
        const mailOptions = { from: userEmail, to: to, subject: subject, text: body };

        if (attachmentPath) {
            const fs = require('fs');
            if (fs.existsSync(attachmentPath)) {
                const path = require('path');
                mailOptions.attachments = [{ filename: path.basename(attachmentPath), path: attachmentPath }];
            }
        }
        await transporter.sendMail(mailOptions);
        return { success: true };
    } catch (error) { return { success: false, error: error.message }; }
});

// ⚡ NEXUS PROTOCOL: TACTICAL WEB INTENT (CALENDAR)
ipcMain.handle('manage-calendar', async (event, args) => {
    const { title, startDate, endDate, isTentative } = args;

    try {
        const eventTitle = isTentative ? `[TBD] ${title}` : title;
        const calendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(eventTitle)}&dates=${startDate}/${endDate}&details=${encodeURIComponent("Drafted autonomously by Nexus AI Neural Bridge.")}`;

        shell.openExternal(calendarUrl);
        console.log(`[CALENDAR_INTENT] Opened browser for event: ${eventTitle}`);
        return { success: true };

    } catch (error) {
        console.error("[CALENDAR_INTENT] Failed to open URL:", error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('check-telemetry', async () => {
    try {
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        const usagePercent = ((usedMem / totalMem) * 100).toFixed(1);
        
        const uptime = os.uptime();
        const hours = Math.floor(uptime / 3600);
        const minutes = Math.floor((uptime % 3600) / 60);

        return {
            ramUsage: `${usagePercent}%`,
            freeMemGB: (freeMem / 1024 / 1024 / 1024).toFixed(2),
            uptime: `${hours}h ${minutes}m`,
            cpu: os.cpus()[0].model
        };
    } catch (error) {
        console.error("[TELEMETRY_ERROR]", error);
        return null;
    }
});

ipcMain.handle('log-missing-tool', async (event, { feature_name, description }) => {
    try {
        const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
        if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
        
        const wishlistPath = path.join(vaultPath, 'tool_wishlist.json');
        let wishlist = [];
        
        if (fs.existsSync(wishlistPath)) {
            const data = fs.readFileSync(wishlistPath, 'utf8');
            wishlist = JSON.parse(data);
        }
        
        wishlist.push({
            timestamp: new Date().toLocaleString(),
            feature_name: feature_name,
            description: description,
            status: "PENDING_DEVELOPMENT"
        });
        
        fs.writeFileSync(wishlistPath, JSON.stringify(wishlist, null, 4));
        console.log(`[TOOL_LOGGER] Successfully logged missing feature: ${feature_name}`);
        return true;
    } catch (error) {
        console.error("[TOOL_LOGGER_ERROR]", error);
        return false;
    }
});

ipcMain.handle('draft-and-validate-code', async (_event, { filename, code_content }) => {
    try {
        const sandboxPath = getWritableRuntimeDir('_NEXUS_SANDBOX');
        const safeName = sanitizeFlatFilename(filename, `draft_${Date.now()}.txt`);
        const filePath = path.join(sandboxPath, safeName);
        fs.writeFileSync(filePath, String(code_content ?? ''), 'utf8');

        if (safeName.endsWith('.js') || safeName.endsWith('.cjs')) {
            return new Promise((resolve) => {
                execFile(
                    process.execPath,
                    ['-c', filePath],
                    { windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 15000 },
                    (error, _stdout, stderr) => {
                        if (error) {
                            resolve({ success: false, error: stderr || error.message });
                        } else {
                            resolve({ success: true, path: filePath });
                        }
                    }
                );
            });
        }
        return { success: true, path: filePath, note: "Saved safely. Syntax pre-check bypassed for non-Node architecture." };
    } catch (err) {
        console.error("[SANDBOX_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('execute-sandbox-script', async (_event, { filename }) => {
    try {
        const sandboxPath = getWritableRuntimeDir('_NEXUS_SANDBOX');
        const safeName = sanitizeFlatFilename(filename, '');
        if (!safeName) return { success: false, error: "Invalid sandbox filename." };
        const filePath = path.join(sandboxPath, safeName);

        if (!fs.existsSync(filePath)) {
            return { success: false, error: `File ${safeName} not found in the Sandbox quarantine zone.` };
        }

        return new Promise((resolve) => {
            execFile(
                process.execPath,
                [filePath],
                { windowsHide: true, cwd: sandboxPath, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 60000 },
                (error, stdout, stderr) => {
                    if (error) {
                        resolve({ success: false, error: stderr || error.message });
                    } else {
                        if (terminalWindow && !terminalWindow.isDestroyed()) {
                            terminalWindow.webContents.send('terminal-incoming-data', `\n--- [SANDBOX EXECUTION: ${safeName}] ---\n${stdout}\n----------------------------------\n`);
                        }
                        resolve({ success: true, output: stdout });
                    }
                }
            );
        });
    } catch (err) {
        console.error("[SANDBOX_CRITICAL_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('delete-sandbox-file', async (_event, { filename }) => {
    try {
        const sandboxPath = getWritableRuntimeDir('_NEXUS_SANDBOX');
        const safeName = sanitizeFlatFilename(filename, '');
        if (!safeName) return { success: false, error: "Invalid sandbox filename." };
        const filePath = path.join(sandboxPath, safeName);

        if (!fs.existsSync(filePath)) {
            return { success: false, error: `File ${safeName} not found in the Sandbox.` };
        }

        fs.unlinkSync(filePath);
        return { success: true, message: `File ${safeName} successfully deleted from the sandbox.` };
    } catch (err) {
        console.error("[SANDBOX_CLEANUP_ERROR]", err);
        return { success: false, error: err.message };
    }
});

async function fetchGeoIpHttps() {
    const locResponse = await fetch('https://ipwho.is/');
    const locData = await locResponse.json();
    if (!locData || locData.success === false) throw new Error("Triangulation failed.");
    return {
        lat: Number(locData.latitude) || 0,
        lon: Number(locData.longitude) || 0,
        city: locData.city || 'Local Sector',
        country: locData.country || ''
    };
}

// ⚡ CORE SENSOR LOGIC (Shared by User Tool & Proactive Daemon)
async function getTacticalForecast() {
    try {
        const { lat, lon, city } = await fetchGeoIpHttps();

        const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m&hourly=temperature_2m,wind_speed_10m,precipitation_probability&timezone=auto&forecast_days=1`;
        const weatherResponse = await fetch(weatherUrl);
        const weatherData = await weatherResponse.json();
        
        const currentTemp = weatherData.current.temperature_2m;
        const currentWind = weatherData.current.wind_speed_10m;
        
        const currentHourIndex = new Date().getHours();
        let hourlyReport = [];
        
        for (let i = 1; i <= 6; i++) {
            const index = currentHourIndex + i;
            if (weatherData.hourly.time && index < weatherData.hourly.time.length) {
                hourlyReport.push(`+${i}h: Temp ${weatherData.hourly.temperature_2m[index]}°C, Wind ${weatherData.hourly.wind_speed_10m[index]}km/h, Rain ${weatherData.hourly.precipitation_probability[index]}%`);
            }
        }

        return `Target Location: ${city}. Current Conditions: ${currentTemp}°C, Wind ${currentWind} km/h. 6-Hour Forecast: ${hourlyReport.join(' | ')}`;
    } catch (error) {
        console.error("[TELEMETRY_ERROR]", error);
        return "System failed to triangulate weather data.";
    }
}

ipcMain.handle('acquire-tactical-forecast', async () => {
    return await getTacticalForecast();
}); 

// ⚡ NEXUS SENSOR: TECH & DEVELOPER INTELLIGENCE SCRAPER
ipcMain.handle('scan-tech-intelligence', async (event, { category }) => {
    try {
        console.log(`[OSINT] Deploying Intelligence Scraper for target: ${category}`);
        let url = '';
        let sourceName = '';

        switch(category?.toLowerCase()) {
            case 'google':
            case 'api':
                url = 'https://developers.googleblog.com/feeds/posts/default?alt=rss';
                sourceName = 'Google Developers';
                break;
            case 'security':
            case 'cybersecurity':
                url = 'https://feeds.feedburner.com/TheHackersNews';
                sourceName = 'The Hacker News';
                break;
            case 'react':
            case 'frontend':
                url = 'https://dev.to/feed/tag/react';
                sourceName = 'React Developer Community';
                break;
            default:
                url = 'https://feeds.feedburner.com/TheHackersNews';
                sourceName = 'Cybersecurity Intel';
        }

        const response = await fetch(url);
        if (!response.ok) throw new Error("Data stream unreachable.");
        
        const xml = await response.text();
        const items = xml.split(/<item>|<entry>/i);
        items.shift(); 

        let newsData = [];
        
        for (let i = 0; i < Math.min(3, items.length); i++) {
            const block = items[i];
            let titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            let title = titleMatch ? titleMatch[1] : 'Unknown Intel';
            title = title.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').trim();
            newsData.push(`Headline: ${title}`);
        }

        if (newsData.length === 0) return `No recent intelligence found on ${sourceName}.`;
        
        const finalReport = `Latest intelligence gathered from ${sourceName}: ${newsData.join(' | ')}.`;
        console.log(`[OSINT] Extraction Complete: Gathered ${newsData.length} headlines.`);
        
        return finalReport;

    } catch (error) {
        console.error("[OSINT_ERROR]", error);
        return "Failed to acquire developer intelligence due to a network fracture.";
    }
});

// ⚡ NEXUS PROTOCOL: WORLD NEXUS SWARM BROKER (V3 - Precision Geocoding)
const worldDataCache = new Map();

ipcMain.handle('nexus-fetch-world-data', async (event, { filter, targetLat, targetLng }) => {
    try {
        let centerLat = 0, centerLng = 0, centerCity = "Global Hub", country = "";
        const isCustomTarget = targetLat !== undefined && targetLat !== null;

        if (isCustomTarget) {
            centerLat = targetLat;
            centerLng = targetLng;
            // ⚡ THE FIX: Free Reverse Geocoding to get the exact City and Country of the clicked coordinates
            try {
                const geoUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${centerLat}&lon=${centerLng}&zoom=10&addressdetails=1`;
                const geoRes = await fetch(geoUrl, { headers: { 'User-Agent': `Nexus_Civic_OS/${app.getVersion()}` } });
                const geoData = await geoRes.json();
                if (geoData && geoData.address) {
                    centerCity = geoData.address.city || geoData.address.town || geoData.address.municipality || geoData.address.county || "Targeted Sector";
                    country = geoData.address.country || "";
                } else {
                    centerCity = `Sector [${centerLat.toFixed(1)}, ${centerLng.toFixed(1)}]`;
                }
            } catch (e) {
                centerCity = `Sector [${centerLat.toFixed(1)}, ${centerLng.toFixed(1)}]`;
            }
        } else {
            // Default HTTPS IP Triangulation
            try {
                const geo = await fetchGeoIpHttps();
                centerLat = geo.lat; centerLng = geo.lon;
                centerCity = geo.city; country = geo.country;
            } catch { console.warn("[WORLD_NEXUS] IP Triangulation failed."); }
        }

        // ⚡ THE FIX: Lock the search to "City, Country" (e.g., "Athens, Greece")
        const locationQuery = country ? `${centerCity}, ${country}` : centerCity;
        const cacheKey = locationQuery;
        let allFeedItems = [];

        if (worldDataCache.has(cacheKey) && (Date.now() - worldDataCache.get(cacheKey).timestamp < 300000)) {
            console.log(`[WORLD_NEXUS] Loading fresh data from thermal cache for ${locationQuery}...`);
            allFeedItems = worldDataCache.get(cacheKey).items;
        } else {
            console.log(`[WORLD_NEXUS] Deploying Swarm OSINT for ${locationQuery}...`);
            try {
                // Ghost-Scrape with Country verification
                const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(locationQuery)}+local+news`;
                const response = await fetch(rssUrl);
                const xml = await response.text();
                
                const items = xml.split(/<item>/i).slice(1, 6);
                let headlines = items.map(item => {
                    const titleMatch = item.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
                    return titleMatch ? titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').trim() : '';
                }).join(' | ');

                if (!headlines) headlines = "General infrastructure updates and community events.";

                const prompt = `You are a tactical logistics coordinator for a Civic OS. I will give you local news headlines for ${locationQuery}. 
Do NOT repeat the headlines. You must CONVERT these headlines into 3 actionable tasks for citizens. 
If a headline is about "flooding", create an "AID" signal for "Sandbag Deployment". If a headline is about "new tech", create a "GIG" signal.
Headlines: "${headlines}". 

Respond ONLY with a valid JSON array of exactly 3 objects. No markdown, no backticks, no other text.
CRITICAL: If a phone number is not explicitly mentioned in the text, you MUST output "No contact phone found" for the phone field. Do not invent numbers.
Format required: [{"type": "AID|GIG|BOUNTY", "title": "Actionable Task Name", "reward": "Reward Type", "contactName": "Name", "phone": "Number or 'No contact phone found'", "address": "Short Location"}]`;

                const swarmResponse = await fetch('http://127.0.0.1:11434/api/generate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: 'gemma2:2b', prompt: prompt, stream: false })
                });

                const swarmData = await swarmResponse.json();
                let rawJson = swarmData.response.replace(/```json/g, '').replace(/```/g, '').trim();
                
                const startIdx = rawJson.indexOf('[');
                const endIdx = rawJson.lastIndexOf(']');
                
                if (startIdx !== -1 && endIdx !== -1) {
                    const parsed = JSON.parse(rawJson.substring(startIdx, endIdx + 1));
                    
                    allFeedItems = parsed.map((item, index) => {
                        const offsets = [ [0.02, 0.02], [-0.01, 0.015], [0.04, -0.03], [-0.03, -0.02] ];
                        const off = offsets[index % 4];
                        
                        let safePhone = item.phone || 'No contact phone found';
                        if (safePhone.includes('555') || safePhone === '') safePhone = 'No contact phone found';

                        return {
                            id: Date.now() + index,
                            type: item.type === 'AID' || item.type === 'BOUNTY' ? item.type : 'GIG',
                            title: item.title || 'Unknown Signal',
                            location: `${centerCity} Sector ${index + 1}`,
                            reward: item.reward || 'Volunteer',
                            icon: item.type === 'BOUNTY' ? 'Briefcase' : (item.type === 'AID' ? 'AlertTriangle' : 'Zap'),
                            color: item.type === 'BOUNTY' ? 'text-green-500' : (item.type === 'AID' ? 'text-amber-500' : 'text-blue-500'),
                            lat: centerLat + off[0],
                            lng: centerLng + off[1],
                            contactName: item.contactName || 'Civic Coordinator',
                            phone: safePhone,
                            address: item.address || 'Location pending broadcast',
                            url: `https://google.com/search?q=${encodeURIComponent(locationQuery + ' ' + item.title)}`
                        };
                    });
                    
                    worldDataCache.set(cacheKey, { timestamp: Date.now(), items: allFeedItems });
                    console.log(`[SWARM_ENGINE] Gemma drone successfully synthesized ${allFeedItems.length} actionable signals for ${locationQuery}.`);
                } else {
                    throw new Error("Swarm failed to output valid JSON framework.");
                }
            } catch (err) {
                console.warn("[SWARM_ENGINE] Drone hallucination or network error. Injecting fail-safe grid data.", err.message);
                allFeedItems = [
                    { id: 101, type: 'AID', title: 'Emergency Infrastructure Review', location: `${centerCity} Primary`, reward: 'Volunteer', icon: 'AlertTriangle', color: 'text-amber-500', lat: centerLat + 0.02, lng: centerLng + 0.02, contactName: 'Grid Control', phone: 'No contact phone found', address: 'Central Command', url: `https://google.com/search?q=${encodeURIComponent(locationQuery)}` }
                ];
            }
        }

        let filteredFeed = allFeedItems;
        if (filter !== 'ALL') {
            if (filter === 'BOUNTIES') filteredFeed = allFeedItems.filter(item => item.type === 'BOUNTY');
            if (filter === 'CIVIC AID') filteredFeed = allFeedItems.filter(item => item.type === 'AID');
            if (filter === 'GIGS') filteredFeed = allFeedItems.filter(item => item.type === 'GIG');
        }

        const nodesMap = new Map();
        filteredFeed.forEach(item => {
            const nodeId = `node_${item.lat}_${item.lng}`;
            if (!nodesMap.has(nodeId)) {
                nodesMap.set(nodeId, {
                    id: nodeId, lat: item.lat, lng: item.lng, title: `${item.location} Hub`, description: `Active Signals: 1`, signals: [item]
                });
            } else {
                const existing = nodesMap.get(nodeId);
                existing.signals.push(item);
                existing.description = `Active Signals: ${existing.signals.length}`;
            }
        });

        if (!nodesMap.has(`base_${centerCity}`)) {
            nodesMap.set(`base_${centerCity}`, { id: `base_${centerCity}`, lat: centerLat, lng: centerLng, title: `${centerCity} Command`, description: 'Primary Node Online' });
        }

        return { success: true, feed: filteredFeed, nodes: Array.from(nodesMap.values()), centerConfig: { lat: centerLat, lng: centerLng, city: centerCity } };

    } catch (error) {
        console.error("[WORLD_NEXUS_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ============================================================================
// ⚡ OPT-IN DAILY BRIEFING & ARGUS MACRO RADAR (LOCAL HUD + TOPIC PICKER)
// ============================================================================
function getArgusRuntimeDataDir() {
    return argusMain.getArgusDataDir();
}

const DAILY_BRIEFING_TOPIC_IDS = [
    'WORLD_SECURITY',
    'GREECE',
    'CYBERSECURITY_CISA',
    'AI_TECH',
    'MARKETS_ARGUS',
    'ATHENS_WEATHER'
];

const DAILY_BRIEFING_TOPIC_SET = new Set(DAILY_BRIEFING_TOPIC_IDS);

function sanitizeDailyBriefingTopics(rawTopics) {
    if (!Array.isArray(rawTopics)) return [...DAILY_BRIEFING_TOPIC_IDS];
    const filtered = Array.from(
        new Set(
            rawTopics
                .map(t => String(t || '').trim().toUpperCase())
                .filter(t => DAILY_BRIEFING_TOPIC_SET.has(t))
        )
    );
    return filtered.length > 0 ? filtered : [...DAILY_BRIEFING_TOPIC_IDS];
}

function getDailyBriefingStatePath() {
    const dir = app.getPath('userData');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'daily_briefing_state.json');
}

function readDailyBriefingState() {
    const defaults = {
        enabled: false, // Strictly opt-in: OFF by default until enabled by user
        topics: [...DAILY_BRIEFING_TOPIC_IDS],
        unread: false,
        unreadCount: 0,
        lastGeneratedAt: null,
        lastReadAt: null,
        lastScheduledDate: '',
        latestBriefing: null
    };
    const stateFile = getDailyBriefingStatePath();
    try {
        if (fs.existsSync(stateFile)) {
            const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
            if (raw && typeof raw === 'object') {
                return {
                    ...defaults,
                    enabled: Boolean(raw.enabled),
                    topics: sanitizeDailyBriefingTopics(raw.topics),
                    unread: Boolean(raw.unread),
                    unreadCount: Math.max(0, Math.round(Number(raw.unreadCount) || 0)),
                    lastGeneratedAt: raw.lastGeneratedAt || null,
                    lastReadAt: raw.lastReadAt || null,
                    lastScheduledDate: String(raw.lastScheduledDate || ''),
                    latestBriefing: raw.latestBriefing && typeof raw.latestBriefing === 'object'
                        ? raw.latestBriefing
                        : null
                };
            }
        }
    } catch (err) {
        console.warn('[JARVIS_BRIEFING] Failed reading state:', err.message);
    }
    return defaults;
}

function writeDailyBriefingState(nextState) {
    const current = readDailyBriefingState();
    const merged = {
        ...current,
        ...(nextState && typeof nextState === 'object' ? nextState : {})
    };
    merged.enabled = Boolean(merged.enabled);
    merged.topics = sanitizeDailyBriefingTopics(merged.topics);
    merged.unread = Boolean(merged.unread);
    merged.unreadCount = merged.unread
        ? Math.max(1, Math.round(Number(merged.unreadCount) || 1))
        : 0;
    const stateFile = getDailyBriefingStatePath();
    fs.writeFileSync(stateFile, JSON.stringify(merged, null, 2), 'utf8');
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('daily-briefing-updated', merged);
    }
    return merged;
}

async function fetchRssTopTitles(url, maxItems = 3) {
    try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!res.ok) return [];
        const xml = await res.text();
        const blocks = xml.split(/<item>|<entry>/i).slice(1, maxItems + 1);
        return blocks.map(b => {
            const m = b.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim() : '';
        }).filter(Boolean);
    } catch {
        return [];
    }
}

function buildDeterministicBriefingFallback({
    dateFormatted,
    selectedSet,
    worldNews,
    greeceNews,
    greeceTechShipping,
    cisaKevSummary,
    cyberNews,
    aiTechNews,
    marketNews,
    oilCryptoNews,
    weatherSummary
}) {
    const lines = [`Daily Briefing — ${dateFormatted}`];
    const hasNewsSection =
        selectedSet.has('WORLD_SECURITY') ||
        selectedSet.has('GREECE') ||
        selectedSet.has('CYBERSECURITY_CISA') ||
        selectedSet.has('AI_TECH');
    if (hasNewsSection) {
        lines.push('', '📰 News & Intelligence');
        if (selectedSet.has('WORLD_SECURITY')) {
            lines.push(`- 🌍 World / Security: ${(worldNews.slice(0, 2).join(' • ')) || 'No critical geopolitical alerts in current feed.'}`);
        }
        if (selectedSet.has('GREECE')) {
            const grCombined = [...greeceNews.slice(0, 2), ...greeceTechShipping.slice(0, 1)].filter(Boolean);
            lines.push(`- 🇬🇷 Greece: ${grCombined.join(' • ') || 'Standard domestic & maritime activity.'}`);
        }
        if (selectedSet.has('CYBERSECURITY_CISA')) {
            const cyberCombined = [cisaKevSummary, ...(cyberNews.slice(0, 2))].filter(Boolean);
            lines.push(`- 🛡️ Cybersecurity / CISA: ${cyberCombined.join(' • ') || 'No new CISA KEV vulnerabilities flagged.'}`);
        }
        if (selectedSet.has('AI_TECH')) {
            lines.push(`- 🤖 AI / Tech: ${(aiTechNews.slice(0, 2).join(' • ')) || 'Standard semiconductor & AI model releases.'}`);
        }
    }
    if (selectedSet.has('MARKETS_ARGUS')) {
        lines.push(
            '',
            '📈 Markets — ARGUS Macro Focus',
            `- 📉 Global Markets: ${(marketNews.slice(0, 2).join(' • ')) || 'Awaiting macro catalyst confirmation.'}`,
            `- 🛢️ Commodities & Crypto: ${(oilCryptoNews.slice(0, 2).join(' • ')) || 'Monitoring Oil, Gold (XAU/USD), and BTC liquidity.'}`,
            '- 🎯 ARGUS Regime: HIGH VOLATILITY · CONFIRMATION REQUIRED (news is context only; ARGUS requires technical structure + risk gates).'
        );
    }
    if (selectedSet.has('ATHENS_WEATHER')) {
        lines.push('', '🌦️ Weather — Athens', `- ${weatherSummary}`);
    }
    return {
        briefingText: lines.join('\n'),
        argusRegime: 'HIGH_VOL_CONFIRM_REQUIRED',
        verdict: 'Live feeds compiled locally. Add or verify your Gemini API key in Settings for AI executive synthesis.',
        assetRadar: {
            AI_SEMIS: 'NEUTRAL',
            EQUITIES: 'NEUTRAL',
            OIL_ENERGY: 'NEUTRAL',
            CRYPTO: 'NEUTRAL',
            GOLD_METALS: 'NEUTRAL',
            FOREX: 'NEUTRAL'
        }
    };
}

async function executeJarvisDailyBriefingAndRadar(triggerSource = 'SCHEDULED', options = {}) {
    try {
        const currentState = readDailyBriefingState();
        if (triggerSource !== 'MANUAL_UI' && !currentState.enabled) {
            console.log(`[JARVIS_BRIEFING] Skipping ${triggerSource} run (opt-in toggle is OFF).`);
            return { success: false, skipped: true, reason: 'Daily Briefing is opt-in (off by default).', state: currentState };
        }

        const selectedTopics = sanitizeDailyBriefingTopics(options?.topics || currentState.topics);
        const selectedSet = new Set(selectedTopics);
        console.log(`[JARVIS_BRIEFING] Initiating Local Daily Briefing & ARGUS Macro Radar (${triggerSource}) | Topics: ${selectedTopics.join(', ')}...`);

        const [
            worldNews,
            greeceNews,
            cyberNews,
            aiTechNews,
            greeceTechShipping,
            marketNews,
            oilCryptoNews,
            athensWeatherRaw
        ] = await Promise.all([
            selectedSet.has('WORLD_SECURITY')
                ? fetchRssTopTitles('https://news.google.com/rss/search?q=NATO+OR+Ukraine+OR+US+China+geopolitics+site:reuters.com+OR+site:bbc.com+OR+site:theguardian.com+when:1d&hl=en-US&gl=US&ceid=US:en', 4)
                : Promise.resolve([]),
            selectedSet.has('GREECE')
                ? fetchRssTopTitles('https://www.ekathimerini.com/feed/', 4)
                : Promise.resolve([]),
            selectedSet.has('CYBERSECURITY_CISA')
                ? fetchRssTopTitles('https://feeds.feedburner.com/TheHackersNews', 4)
                : Promise.resolve([]),
            selectedSet.has('AI_TECH')
                ? fetchRssTopTitles('https://news.google.com/rss/search?q=Nvidia+OR+OpenAI+OR+Anthropic+OR+Google+Gemini+AI+semiconductors+when:1d&hl=en-US&gl=US&ceid=US:en', 4)
                : Promise.resolve([]),
            selectedSet.has('GREECE')
                ? fetchRssTopTitles('https://news.google.com/rss/search?q=Greece+technology+OR+Greek+shipping+maritime+ICT+Athens+when:2d&hl=en-US&gl=US&ceid=US:en', 3)
                : Promise.resolve([]),
            selectedSet.has('MARKETS_ARGUS')
                ? fetchRssTopTitles('https://news.google.com/rss/search?q=S%26P+500+OR+Nasdaq+OR+Federal+Reserve+OR+ECB+markets+when:1d&hl=en-US&gl=US&ceid=US:en', 4)
                : Promise.resolve([]),
            selectedSet.has('MARKETS_ARGUS')
                ? fetchRssTopTitles('https://news.google.com/rss/search?q=Brent+Crude+Oil+OR+Bitcoin+OR+Gold+XAU+when:1d&hl=en-US&gl=US&ceid=US:en', 4)
                : Promise.resolve([]),
            selectedSet.has('ATHENS_WEATHER')
                ? fetch('https://api.open-meteo.com/v1/forecast?latitude=37.93&longitude=23.75&current=temperature_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=Europe%2FAthens&forecast_days=1')
                    .then(r => r.ok ? r.json() : null).catch(() => null)
                : Promise.resolve(null)
        ]);

        let cisaKevSummary = '';
        if (selectedSet.has('CYBERSECURITY_CISA')) {
            try {
                const cisaRes = await fetch('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json');
                if (cisaRes.ok) {
                    const cisaJson = await cisaRes.json();
                    const latestVulns = (cisaJson.vulnerabilities || []).slice(-2);
                    cisaKevSummary = latestVulns.map(v => `${v.vendorProject} ${v.product} (${v.cveID}: ${v.shortDescription})`).join(' | ');
                }
            } catch {}
        }

        let weatherSummary = 'Athens: ~16–21°C, mild winds.';
        if (athensWeatherRaw && athensWeatherRaw.current) {
            const curT = athensWeatherRaw.current.temperature_2m;
            const curW = athensWeatherRaw.current.wind_speed_10m;
            const maxT = athensWeatherRaw.daily?.temperature_2m_max?.[0] ?? curT;
            const minT = athensWeatherRaw.daily?.temperature_2m_min?.[0] ?? curT;
            const rainP = athensWeatherRaw.daily?.precipitation_probability_max?.[0] ?? 0;
            weatherSummary = `Current: ${curT}°C | Range: ${minT}°C–${maxT}°C | Rain Prob: ${rainP}% | Wind: ${curW} km/h`;
        }

        const dateFormatted = new Date().toLocaleDateString('en-GB', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Athens'
        });

        const feedBlocks = [];
        const sectionRules = [];
        if (selectedSet.has('WORLD_SECURITY')) {
            feedBlocks.push(`🌍 WORLD/SECURITY FEEDS: ${worldNews.join(' | ') || 'Standard geopolitical monitoring'}`);
            sectionRules.push('- 🌍 World/security: concise summary of key global & security developments.');
        }
        if (selectedSet.has('GREECE')) {
            feedBlocks.push(`🇬🇷 GREECE (eKathimerini & Maritime/Tech): ${[...greeceNews, ...greeceTechShipping].join(' | ') || 'Standard domestic monitoring'}`);
            sectionRules.push('- 🇬🇷 Greece: concise domestic, tech & maritime highlights.');
        }
        if (selectedSet.has('CYBERSECURITY_CISA')) {
            feedBlocks.push(`🛡️ CYBERSECURITY (CISA KEV + HackerNews): ${cisaKevSummary} | ${cyberNews.join(' | ')}`);
            sectionRules.push('- 🛡️ Cybersecurity / CISA: active CISA KEV advisories & major security news.');
        }
        if (selectedSet.has('AI_TECH')) {
            feedBlocks.push(`🤖 AI/TECHNOLOGY: ${aiTechNews.join(' | ') || 'Standard AI & semiconductor updates'}`);
            sectionRules.push('- 🤖 AI/technology: key AI model, cloud & semiconductor developments.');
        }
        if (selectedSet.has('MARKETS_ARGUS')) {
            feedBlocks.push(`📈 MARKETS & EQUITIES: ${marketNews.join(' | ')}`);
            feedBlocks.push(`🛢️ OIL, GOLD & CRYPTO: ${oilCryptoNews.join(' | ')}`);
            sectionRules.push('📈 Markets — ARGUS Macro Focus (Equities, Oil, Crypto, Gold XAU/USD, FACT -> MARKET IMPACT -> ARGUS RELEVANCE causal chain, ARGUS regime, and reminder that news is context—not a standalone trade entry signal).');
        }
        if (selectedSet.has('ATHENS_WEATHER')) {
            feedBlocks.push(`🌦️ ATHENS WEATHER (Open-Meteo): ${weatherSummary}`);
            sectionRules.push('🌦️ Weather — Athens (Current, range, rain probability, wind, practical note).');
        }

        const prompt = `You are J.A.R.V.I.S., Chief Intelligence & Quantitative Officer inside Nexus AI.
Synthesize ONLY the user-selected topics below into a structured JSON response containing the Daily Executive Briefing and ARGUS Macro Radar.

TODAY'S DATE: ${dateFormatted}
SELECTED TOPICS: ${selectedTopics.join(', ')}
${feedBlocks.join('\n')}

CRITICAL RULES FOR THE BRIEFING TEXT:
1. Include ONLY sections for the selected topics (${selectedTopics.join(', ')}). Do NOT include unchecked topics.
2. Open with "Good morning. ${dateFormatted}" followed by:
${sectionRules.join('\n')}
3. Close with "Jarvis verdict:" (1 concise concluding sentence).

Respond ONLY with a valid JSON object matching this exact schema:
{
  "briefingText": "full formatted briefing string",
  "argusRegime": "RISK_ON" | "HIGH_VOL_CONFIRM_REQUIRED" | "RISK_OFF",
  "verdict": "short 1-sentence verdict",
  "assetRadar": {
    "AI_SEMIS": "BULLISH" | "BEARISH" | "NEUTRAL" | "AVOID",
    "EQUITIES": "BULLISH" | "BEARISH" | "NEUTRAL" | "AVOID",
    "OIL_ENERGY": "BULLISH" | "BEARISH" | "NEUTRAL" | "AVOID",
    "CRYPTO": "BULLISH" | "BEARISH" | "NEUTRAL" | "AVOID",
    "GOLD_METALS": "BULLISH" | "BEARISH" | "NEUTRAL" | "AVOID",
    "FOREX": "BULLISH" | "BEARISH" | "NEUTRAL" | "AVOID"
  }
}`;

        const encryptedSecrets = readEncryptedNexusSecrets();
        const dbFilePath = path.join(app.getPath('userData'), 'nexus_local_db.json');
        let storedDbKey = '';
        try {
            if (fs.existsSync(dbFilePath)) {
                storedDbKey = JSON.parse(fs.readFileSync(dbFilePath, 'utf8'))?.settings?.geminiKey || '';
            }
        } catch {}
        const gk = String(options?.apiKey || encryptedSecrets.geminiKey || storedDbKey || '').trim();

        let parsedRadar = null;
        if (gk) {
            try {
                const gRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': gk
                    },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }] }],
                        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
                    })
                });
                if (gRes.ok) {
                    const gData = await gRes.json();
                    const rawJson = gData.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    if (rawJson) parsedRadar = JSON.parse(rawJson);
                }
            } catch (gErr) {
                console.warn('[JARVIS_BRIEFING] Gemini synthesis fallback triggered:', gErr.message);
            }
        }

        if (!parsedRadar || !parsedRadar.briefingText) {
            parsedRadar = buildDeterministicBriefingFallback({
                dateFormatted,
                selectedSet,
                worldNews,
                greeceNews,
                greeceTechShipping,
                cisaKevSummary,
                cyberNews,
                aiTechNews,
                marketNews,
                oilCryptoNews,
                weatherSummary
            });
        }

        // Save argus_macro_radar.json locally so argus_mt5_bridge.py 5-Node Council reads it automatically
        const radarDir = getArgusRuntimeDataDir();
        if (!fs.existsSync(radarDir)) fs.mkdirSync(radarDir, { recursive: true });
        const radarFile = path.join(radarDir, 'argus_macro_radar.json');
        let priorRadar = {};
        try {
            if (fs.existsSync(radarFile)) {
                priorRadar = JSON.parse(fs.readFileSync(radarFile, 'utf8')) || {};
            }
        } catch {}

        const nowIso = new Date().toISOString();
        const radarPayload = {
            updatedAt: nowIso,
            updatedEpoch: Date.now() / 1000,
            topics: selectedTopics,
            argusRegime: selectedSet.has('MARKETS_ARGUS')
                ? (parsedRadar.argusRegime || 'HIGH_VOL_CONFIRM_REQUIRED')
                : (priorRadar.argusRegime || 'HIGH_VOL_CONFIRM_REQUIRED'),
            verdict: parsedRadar.verdict || '',
            assetRadar: selectedSet.has('MARKETS_ARGUS')
                ? (parsedRadar.assetRadar || {})
                : (priorRadar.assetRadar || {}),
            briefingText: parsedRadar.briefingText
        };
        fs.writeFileSync(radarFile, JSON.stringify(radarPayload, null, 2), 'utf8');

        const markReadNow = Boolean(options?.markRead);
        const updatedState = writeDailyBriefingState({
            topics: selectedTopics,
            latestBriefing: radarPayload,
            lastGeneratedAt: nowIso,
            unread: !markReadNow,
            unreadCount: markReadNow ? 0 : (currentState.unreadCount || 0) + 1
        });

        return { success: true, radar: radarPayload, state: updatedState };
    } catch (err) {
        console.error('[JARVIS_BRIEFING_ERROR]', err.message);
        return { success: false, error: err.message };
    }
}

ipcMain.handle('get-daily-briefing-state', async () => {
    const state = readDailyBriefingState();
    if (!state.latestBriefing) {
        try {
            const radarFile = path.join(getArgusRuntimeDataDir(), 'argus_macro_radar.json');
            if (fs.existsSync(radarFile)) {
                const existingRadar = JSON.parse(fs.readFileSync(radarFile, 'utf8'));
                if (existingRadar?.briefingText) {
                    state.latestBriefing = existingRadar;
                    state.lastGeneratedAt = existingRadar.updatedAt || null;
                }
            }
        } catch {}
    }
    return { success: true, state };
});

ipcMain.handle('save-daily-briefing-prefs', async (_event, payload = {}) => {
    const current = readDailyBriefingState();
    const nextEnabled = payload?.enabled !== undefined ? Boolean(payload.enabled) : current.enabled;
    const nextTopics = payload?.topics !== undefined
        ? sanitizeDailyBriefingTopics(payload.topics)
        : current.topics;
    const updated = writeDailyBriefingState({
        enabled: nextEnabled,
        topics: nextTopics
    });
    return { success: true, state: updated };
});

ipcMain.handle('mark-daily-briefing-read', async () => {
    const updated = writeDailyBriefingState({
        unread: false,
        unreadCount: 0,
        lastReadAt: new Date().toISOString()
    });
    return { success: true, state: updated };
});

ipcMain.handle('run-jarvis-daily-briefing', async (_event, payload = {}) => {
    if (payload && typeof payload === 'object') {
        const patch = {};
        if (payload.enabled !== undefined) patch.enabled = Boolean(payload.enabled);
        if (Array.isArray(payload.topics)) patch.topics = sanitizeDailyBriefingTopics(payload.topics);
        if (Object.keys(patch).length > 0) writeDailyBriefingState(patch);
    }
    return await executeJarvisDailyBriefingAndRadar('MANUAL_UI', payload || {});
});

// Opt-in morning scheduler (08:00 Europe/Athens — runs ONLY when user enabled the opt-in toggle)
setInterval(() => {
    try {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Athens',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).formatToParts(new Date());
        const map = {};
        for (const p of parts) map[p.type] = p.value;
        const todayKey = `${map.year}-${map.month}-${map.day}`;
        if (map.hour === '08' && Number(map.minute) < 5) {
            const st = readDailyBriefingState();
            if (st.enabled && st.lastScheduledDate !== todayKey) {
                writeDailyBriefingState({ lastScheduledDate: todayKey });
                executeJarvisDailyBriefingAndRadar('MORNING_SCHEDULE_0800');
            }
        }
    } catch {}
}, 60000);

app.whenReady().then(async () => {
    await session.defaultSession.clearCache();
    console.log('[SYSTEM] Chromium visual cache purged. Loading fresh UI payload.');

    argusMain.cleanupStaleEngineTempDirs(true);
    argusMain.registerArgusIpcHandlers();

    setInterval(() => {
        if (global.gc) global.gc();
    }, 300000); 

    const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
    if (!fs.existsSync(vaultPath)) {
        fs.mkdirSync(vaultPath, { recursive: true });
        setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('trigger-speak', "Attention. I have established a secure local directory named Nexus AI Saves within your Documents folder.");
            }
        }, 30000);
    }

    ipcMain.handle('init-semantic-memory', async (_event, apiKey) => {
        memoryCore.init(apiKey);
        return true;
    });
    
    ipcMain.handle('store-semantic-memory', async (_event, { concept, apiKey }) => await memoryCore.remember(concept, apiKey));
    ipcMain.handle('search-semantic-memory', async (_event, { query, apiKey }) => await memoryCore.searchSemanticMemory(query, apiKey));

    ipcMain.handle('capture-screen', async (_event, { appName, displayTarget, saveToArmory }) => {
        try {
            const sources = await desktopCapturer.getSources({ 
                types: ['window', 'screen'], 
                thumbnailSize: { width: 1920, height: 1080 } 
            });
            
            let targetSource = null;

            if (appName) {
                targetSource = sources.find(s => s.id.startsWith('window') && s.name.toLowerCase().includes(String(appName).toLowerCase()));
            }
            
            if (!targetSource) {
                const screenSources = sources.filter(s => s.id.startsWith('screen'));
                targetSource = screenSources[0]; 

                if (displayTarget) {
                    const targetStr = String(displayTarget).toLowerCase();
                    if (targetStr.includes('2') || targetStr.includes('right')) {
                        targetSource = screenSources.length > 1 ? screenSources[1] : screenSources[0];
                    } 
                    else if (targetStr.includes('3') || targetStr.includes('left')) {
                        targetSource = screenSources.length > 2 ? screenSources[2] : screenSources[0];
                    }
                }
            }
            
            if (!targetSource) return null;

            const imageBuffer = targetSource.thumbnail.toPNG();

            if (saveToArmory) {
                const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
                const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                const filename = `Capture_${timestamp}.png`;
                const filepath = path.join(socialAssetsDir, filename);
                
                fs.writeFileSync(filepath, imageBuffer);
                return { success: true, filename: filename, base64: imageBuffer.toString('base64') };
            }
            
            return { success: true, base64: imageBuffer.toString('base64') };

        } catch (error) { 
            console.error("[CAPTURE_ERROR]", error);
            return { success: false, error: error.message }; 
        }
    });

    ipcMain.handle('generate-promotional-video', async (_event, { app_name, caption_text, platform }) => {
        const ffmpeg = require('fluent-ffmpeg');
        ffmpeg.setFfmpegPath(resolveUnpackedFfmpegPath());

        try {
            const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            
            const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 1920, height: 1080 } });
            let targetSource = null;

            if (app_name) {
                targetSource = sources.find(s => s.id.startsWith('window') && s.name.toLowerCase().includes(String(app_name).toLowerCase()));
            }
            if (!targetSource) {
                const screenSources = sources.filter(s => s.id.startsWith('screen'));
                targetSource = screenSources[0];
            }

            if (!targetSource) throw new Error("Failed to acquire screen source.");

            const imageBuffer = targetSource.thumbnail.toPNG();
            const imageFilename = `Capture_${timestamp}.png`;
            const imagePath = path.join(socialAssetsDir, imageFilename);
            fs.writeFileSync(imagePath, imageBuffer);

            let spokenText = String(caption_text || '')
                .replace(/#\w+/g, '') 
                .replace(/(?:https?|ftp):\/\/[\n\S]+/g, '') 
                .replace(/[&<>"']/g, '') 
                .trim();
                
            if (!spokenText || spokenText.length < 2) {
                spokenText = "Here is the latest visual intelligence from the system.";
            }

            const audioPath = path.join(socialAssetsDir, `Voiceover_${timestamp}.mp3`);
            const videoFilename = `Promo_${timestamp}.mp4`;
            const videoPath = path.join(socialAssetsDir, videoFilename);

            const maxLength = 200;
            const textChunks = [];
            let currentChunk = '';
            const words = spokenText.split(' ');

            for (const word of words) {
                if ((currentChunk + word).length > maxLength) {
                    textChunks.push(currentChunk.trim());
                    currentChunk = '';
                }
                currentChunk += word + ' ';
            }
            if (currentChunk.trim().length > 0) textChunks.push(currentChunk.trim());

            const audioBuffers = [];
            for (const chunk of textChunks) {
                const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=en&total=1&idx=0&textlen=${chunk.length}&client=tw-ob`;
                const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                if (!response.ok) throw new Error(`TTS fetch failed: ${response.status}`);
                const arrayBuffer = await response.arrayBuffer();
                audioBuffers.push(Buffer.from(arrayBuffer));
            }

            const finalAudioBuffer = Buffer.concat(audioBuffers);
            fs.writeFileSync(audioPath, finalAudioBuffer);

            await new Promise((resolve, reject) => {
                ffmpeg()
                    .input(imagePath)
                    .loop() 
                    .input(audioPath)
                    .outputOptions([
                        '-c:v libx264',      
                        '-preset fast',      
                        '-c:a aac',          
                        '-b:a 192k',         
                        '-ar 44100',         
                        '-vf scale=trunc(iw/2)*2:trunc(ih/2)*2',
                        '-filter:a atempo=1.15',
                        '-pix_fmt yuv420p',  
                        '-shortest'          
                    ])
                    .save(videoPath)
                    .on('end', () => resolve())
                    .on('error', (err) => reject(err));
            });

            if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);

            const vaultDir = app.getPath('userData');
            const queueFile = path.join(vaultDir, 'approval_queue.json');
            let queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')) : [];

            const newPost = {
                id: `post_${Date.now()}`,
                platform: platform || 'youtube',
                drafted_text: caption_text,
                media_path: videoPath,
                status: 'AWAITING_DIRECTOR_APPROVAL',
                timestamp: new Date().toISOString()
            };
            queue.push(newPost);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

            return { success: true, filename: videoFilename, message: "Video generated and queued." };
        } catch (error) {
            console.error("[MEDIA_ENGINE_ERROR]", error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('get-primary-screen-id', async () => {
        try {
            const sources = await desktopCapturer.getSources({ types: ['screen'] });
            return sources[0]?.id || null;
        } catch {
            return null;
        }
    });

    ipcMain.handle('save-live-video', async (_event, { buffer, caption_text, platform }) => {
        const ffmpeg = require('fluent-ffmpeg');
        ffmpeg.setFfmpegPath(resolveUnpackedFfmpegPath());

        try {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const socialAssetsDir = getWritableRuntimeDir('SOCIAL_MEDIA_ASSETS');

            const webmPath = path.join(socialAssetsDir, `LivePromo_${timestamp}.webm`);
            fs.writeFileSync(webmPath, Buffer.from(buffer));

            const mp4Filename = `LivePromo_${timestamp}.mp4`;
            const mp4Path = path.join(socialAssetsDir, mp4Filename);

            await new Promise((resolve, reject) => {
                ffmpeg(webmPath)
                    .outputOptions([
                        '-c:v libx264', 
                        '-preset fast', 
                        '-c:a aac', 
                        '-b:a 192k', 
                        '-pix_fmt yuv420p'
                    ])
                    .save(mp4Path)
                    .on('end', () => resolve())
                    .on('error', (err) => reject(err));
            });

            if (fs.existsSync(webmPath)) fs.unlinkSync(webmPath);

            const vaultDir = app.getPath('userData');
            const queueFile = path.join(vaultDir, 'approval_queue.json');
            let queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')) : [];

            const newPost = {
                id: `post_${Date.now()}`,
                platform: platform || 'youtube',
                drafted_text: caption_text,
                media_path: mp4Path,
                status: 'AWAITING_DIRECTOR_APPROVAL',
                timestamp: new Date().toISOString()
            };
            queue.push(newPost);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

            return { success: true };
        } catch (error) {
            console.error("[LIVE_VIDEO_ERROR]", error);
            return { success: false, error: error.message };
        }
    });

    createWindow();
    sentinel.start();

    function startLocalNeuralTunnel() {
        const startPort = 8080;
        const maxPort = 8090;

        function attemptListen(currentPort) {
            if (currentPort > maxPort) {
                console.error(`[NEURAL_TUNNEL_ERROR] Could not find an open port between 8080 and ${maxPort}. Local Tunnel aborted.`);
                return;
            }

            const wss = new WebSocket.Server({
                host: '127.0.0.1',
                port: currentPort,
                verifyClient: (info) => {
                    const origin = String(info?.origin || '');
                    // Reject untrusted external web page cross-site WebSocket hijacking
                    if (!origin || origin === 'null' || origin.startsWith('file://') || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1') || origin.startsWith('capacitor://')) {
                        return true;
                    }
                    console.warn(`[SECURITY] Rejected cross-origin WebSocket connection from: ${origin}`);
                    return false;
                }
            });

            wss.on('listening', () => {
                console.log(`[NEURAL_TUNNEL] Established loopback uplink on 127.0.0.1:${currentPort}`);
            });

            wss.on('error', (err) => {
                try { wss.close(); } catch {}
                if (err.code === 'EADDRINUSE') {
                    attemptListen(currentPort + 1);
                } else {
                    console.error(`[NEURAL_TUNNEL_FATAL]`, err);
                }
            });

            wss.on('connection', (ws) => {
                ws.on('message', (message) => {
                    const text = String(message || '').slice(0, 2000);
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('mobile-command', text);
                    }
                });
                ws.on('close', () => { ws.terminate(); if (global.gc) global.gc(); });
                ws.on('error', () => ws.terminate());
                ws.send(JSON.stringify({ status: 'ACK', message: `PC Mainframe Linked on 127.0.0.1:${currentPort}.` }));
            });
        }

        attemptListen(startPort);
    }

    startLocalNeuralTunnel();
}); 

app.on('before-quit', () => {
    argusMain.shutdownArgusEngineProcesses();
});

app.on('will-quit', () => {
    argusMain.shutdownArgusEngineProcesses();
});

app.on('window-all-closed', () => {
    argusMain.shutdownArgusEngineProcesses();
    sentinel.stop(); 
    if (process.platform !== 'darwin') app.quit();
});