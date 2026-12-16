// Restricted renderer API for ARGUS TRADING PLATFORM.
const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_ACTIONS = new Set([
  'GET_L2',
  'FORCE_PAPER_TRADE',
  'SCAN_ALL_MARKETS',
  'CLOSE_ALL_POSITIONS',
  'RESET_PAPER_ACCOUNT',
  'RUN_STRATEGY_BACKTEST',
  'SETTLE_HIGH_WATER_MARK'
]);

const ALLOWED_BROKERS = new Set([
  'ALPACA',
  'KRAKEN_SPOT',
  'ROBOFOREX_MT5',
  'VANTAGE_MT5',
  'ICMARKETS_MT5',
  'PEPPERSTONE_MT5',
  'FTMO_MT5',
  'EXNESS_MT5',
  'TICKMILL_MT5',
  'EXCLUSIVEMARKETS_MT5',
  'LOCAL_SIMULATION'
]);

const ALLOWED_STRATEGY_PRESETS = new Set([
  'QUANT_V4_1H_15M',
  'APEX_5M_HYBRID',
  'STOCHASTIC_SMC',
  'MARKOV_SMC_VOTING',
  'DESTROYER_ANGEL_MOTIF',
  'CUSTOM_MANUAL'
]);

const ALLOWED_TRADE_DIRECTIONS = new Set([
  'BOTH',
  'BUY_ONLY',
  'SELL_ONLY'
]);

const ALLOWED_SIZING_MODES = new Set([
  'RISK_PCT_EQUITY',
  'FIXED_CURRENCY_RISK',
  'FIXED_LOT'
]);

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

function sanitizeBroker(rawBroker, fallback = 'ROBOFOREX_MT5') {
  return ALLOWED_BROKERS.has(rawBroker) ? rawBroker : fallback;
}

const CANONICAL_PAIR_ALIASES = Object.freeze({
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

function normalizeArgusSymbol(rawSymbol) {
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
  if (CANONICAL_PAIR_ALIASES[compact]) {
    return CANONICAL_PAIR_ALIASES[compact];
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

function sanitizeSymbol(rawSymbol, fallback = 'BTC/USD') {
  return normalizeArgusSymbol(rawSymbol) || fallback;
}

function sanitizeAccountMode(rawMode) {
  if (rawMode === 'REAL' || rawMode === 'PAPER') {
    return rawMode;
  }
  return undefined;
}

function sanitizeReinvestMode(rawMode) {
  if (rawMode === 'CUSTOM' || rawMode === 'FIXED_LOT') return rawMode;
  return 'AUTO';
}

function sanitizeCustomCapUsd(rawCap) {
  const num = Number(rawCap);
  return Number.isFinite(num) && num >= 0 ? Math.min(10000000, num) : 0;
}

function sanitizeFixedLotSize(rawLot) {
  const num = Number(rawLot);
  return Number.isFinite(num) && num > 0 ? Math.min(100, Math.max(0.01, num)) : 0.10;
}

function sanitizeRiskPct(rawRisk) {
  const num = Number(rawRisk);
  return Number.isFinite(num) && num >= 0.25 ? Math.min(3.0, Math.max(0.25, num)) : 1.0;
}

function sanitizeGuardConfig(rawGuard) {
  const src = rawGuard && typeof rawGuard === 'object' ? rawGuard : {};
  const clampNum = (v, def, min, max, decimals = 2) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Number(Math.min(max, Math.max(min, n)).toFixed(decimals));
  };
  const clampInt = (v, def, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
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

function sanitizePineConfig(rawPine) {
  if (!rawPine || typeof rawPine !== 'object') return null;
  const num = (v, def, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const preset = ALLOWED_STRATEGY_PRESETS.has(rawPine.strategyPreset)
    ? rawPine.strategyPreset
    : 'APEX_5M_HYBRID';
  const tradeDirection = ALLOWED_TRADE_DIRECTIONS.has(rawPine.tradeDirection)
    ? rawPine.tradeDirection
    : 'BOTH';
  const sizingMode = ALLOWED_SIZING_MODES.has(rawPine.sizingMode)
    ? rawPine.sizingMode
    : 'RISK_PCT_EQUITY';
  const emaFast = Math.round(num(rawPine.emaFast, 9, 2, 100));
  const emaSlow = Math.max(emaFast + 1, Math.round(num(rawPine.emaSlow, 21, 5, 200)));
  const rawAllowed = Array.isArray(rawPine.allowedAssets)
    ? rawPine.allowedAssets
    : [];
  const allowedAssets = Array.from(
    new Set(
      rawAllowed
        .filter((s) => typeof s === 'string' && s.trim())
        .map((s) => sanitizeSymbol(s))
    )
  ).slice(0, 64);

  return {
    enabled: Boolean(rawPine.enabled),
    strategyPreset: preset,
    tradeDirection,
    sizingMode,
    fixedRiskCurrency: Number(num(rawPine.fixedRiskCurrency, 50.0, 1.0, 100000.0).toFixed(2)),
    emaFast,
    emaSlow,
    rsiLength: Math.round(num(rawPine.rsiLength, 14, 2, 50)),
    rsiBuyMax: num(rawPine.rsiBuyMax, 65.0, 10.0, 95.0),
    rsiSellMin: num(rawPine.rsiSellMin, 35.0, 5.0, 90.0),
    stopLossPct: num(rawPine.stopLossPct, 0.70, 0.15, 10.0),
    takeProfitPct: num(rawPine.takeProfitPct, 1.50, 0.25, 25.0),
    minConviction: num(rawPine.minConviction, 60.0, 30.0, 98.0),
    trailingEnabled: Boolean(rawPine.trailingEnabled),
    trailingActivationR: Number(num(rawPine.trailingActivationR, 1.0, 0.25, 5.0).toFixed(2)),
    trailingDistancePct: Number(num(rawPine.trailingDistancePct, 0.40, 0.05, 5.0).toFixed(2)),
    manualLotSize: num(rawPine.manualLotSize, 0.10, 0.01, 100.0),
    riskPctPerTrade: sanitizeRiskPct(rawPine.riskPctPerTrade ?? 1.0),
    chopFilter: rawPine.chopFilter !== false,
    assetFilterMode: rawPine.assetFilterMode === 'CUSTOM' ? 'CUSTOM' : 'ALL',
    allowedAssets
  };
}

function normalizeTelemetryRequest(input) {
  const payload =
    input && typeof input === 'object' ? input : {};

  const action = ALLOWED_ACTIONS.has(payload.action)
    ? payload.action
    : 'GET_L2';

  const symbol = sanitizeSymbol(payload.symbol);

  return {
    action,
    symbol,
    broker: ALLOWED_BROKERS.has(payload.broker) ? payload.broker : undefined,
    accountMode: sanitizeAccountMode(payload.accountMode),
    autoPilotEnabled: payload.autoPilotEnabled === true,
    reinvestMode: sanitizeReinvestMode(payload.reinvestMode),
    customCapUsd: sanitizeCustomCapUsd(payload.customCapUsd),
    fixedLotSize: sanitizeFixedLotSize(payload.fixedLotSize),
    riskPct: sanitizeRiskPct(payload.riskPct ?? payload?.pineConfig?.riskPctPerTrade ?? 1.0),
    pineConfig: sanitizePineConfig(payload.pineConfig),
    forceSide:
      payload.forceSide === 'BUY' || payload.forceSide === 'SELL'
        ? payload.forceSide
        : ''
  };
}

const argusApi = {
  openNewWindow() {
    return ipcRenderer.invoke('argus-open-new-window');
  },

  invokeTelemetry(payload) {
    return ipcRenderer.invoke(
      'argus-orderflow-telemetry',
      normalizeTelemetryRequest(payload)
    );
  },

  openStripeCheckout(url) {
    if (typeof url !== 'string' || url.length > 2048) {
      return Promise.resolve({
        success: false,
        error: 'Invalid checkout URL.'
      });
    }

    return ipcRenderer.invoke('argus-open-external', url);
  },

  fetchBulletins(options = {}) {
    const payload = options && typeof options === 'object' ? options : {};
    return ipcRenderer.invoke('argus-fetch-bulletins', {
      forceRefresh: Boolean(payload.forceRefresh)
    });
  },

  openAdvisoryUrl(url) {
    if (typeof url !== 'string' || url.length > 2048) {
      return Promise.resolve({
        success: false,
        error: 'Invalid advisory URL.'
      });
    }

    return ipcRenderer.invoke('argus-open-advisory-url', url);
  },

  createStripeCheckoutSession(input) {
    const payload =
      input && typeof input === 'object' ? input : {};
    const clientEmail =
      typeof payload.clientEmail === 'string'
        ? payload.clientEmail.trim().toLowerCase().slice(0, 160)
        : '';
    const weeklyProfitUsd = Number.isFinite(Number(payload.weeklyProfitUsd))
      ? Math.max(0, Number(payload.weeklyProfitUsd))
      : 0;
    const realizedProfitUsd = Number.isFinite(Number(payload.realizedProfitUsd))
      ? Math.max(0, Number(payload.realizedProfitUsd))
      : weeklyProfitUsd;
    const feeCentsEur = Number.isFinite(Number(payload.feeCentsEur))
      ? Math.max(0, Math.round(Number(payload.feeCentsEur)))
      : 0;
    const rawAcctHash =
      typeof payload.clientAccountHash === 'string'
        ? payload.clientAccountHash.trim().toLowerCase()
        : '';
    const clientAccountHash = /^[a-f0-9]{64}$/.test(rawAcctHash) ? rawAcctHash : '';
    const accountCurrency =
      String(payload.accountCurrency || 'USD').trim().toUpperCase() === 'EUR' ? 'EUR' : 'USD';

    return ipcRenderer.invoke('argus-create-checkout-session', {
      clientEmail,
      weeklyProfitUsd,
      realizedProfitUsd,
      feeCentsEur,
      clientAccountHash,
      accountCurrency
    });
  },

  checkLicenseStatus(emailOrInput) {
    const isObj = emailOrInput && typeof emailOrInput === 'object';
    const rawEmail = isObj ? emailOrInput.clientEmail : emailOrInput;
    const cleanEmail =
      typeof rawEmail === 'string'
        ? rawEmail.trim().toLowerCase().slice(0, 160)
        : '';
    const rawAcctHash =
      isObj && typeof emailOrInput.clientAccountHash === 'string'
        ? emailOrInput.clientAccountHash.trim().toLowerCase()
        : '';
    const clientAccountHash = /^[a-f0-9]{64}$/.test(rawAcctHash) ? rawAcctHash : '';
    const realizedProfitUsd =
      isObj && Number.isFinite(Number(emailOrInput.realizedProfitUsd))
        ? Math.max(0, Number(emailOrInput.realizedProfitUsd))
        : 0;
    const accountCurrency =
      isObj && String(emailOrInput.accountCurrency || 'USD').trim().toUpperCase() === 'EUR'
        ? 'EUR'
        : 'USD';

    return ipcRenderer.invoke('argus-check-license-status', {
      clientEmail: cleanEmail,
      clientAccountHash,
      realizedProfitUsd,
      accountCurrency
    });
  },

  verifyFounderToken(token) {
    const cleanToken =
      typeof token === 'string' ? token.trim().toLowerCase().slice(0, 200) : '';
    return ipcRenderer.invoke('argus-verify-founder-token', {
      token: cleanToken
    });
  },

  getArgusLiveStatus() {
    return ipcRenderer.invoke('argus-live-status-read');
  },

  getBrokerVault() {
    return ipcRenderer.invoke('argus-broker-vault-status');
  },

  getGuardConfig(options = {}) {
    const payload = options && typeof options === 'object' ? options : {};
    return ipcRenderer.invoke('argus-guard-config-get', {
      broker: ALLOWED_BROKERS.has(payload.broker) ? payload.broker : undefined,
      accountMode: sanitizeAccountMode(payload.accountMode)
    });
  },

  saveGuardConfig(input = {}) {
    const payload = input && typeof input === 'object' ? input : {};
    return ipcRenderer.invoke('argus-guard-config-save', {
      broker: ALLOWED_BROKERS.has(payload.broker) ? payload.broker : undefined,
      accountMode: sanitizeAccountMode(payload.accountMode),
      config: sanitizeGuardConfig(payload.config)
    });
  },

  resetGuardLock(options = {}) {
    const payload = options && typeof options === 'object' ? options : {};
    return ipcRenderer.invoke('argus-guard-reset-lock', {
      broker: ALLOWED_BROKERS.has(payload.broker) ? payload.broker : undefined,
      accountMode: sanitizeAccountMode(payload.accountMode),
      resetBaseline: Boolean(payload.resetBaseline)
    });
  },

  switchBrokerMode(input = {}) {
    const payload =
      input && typeof input === 'object' ? input : {};
    const broker = ALLOWED_BROKERS.has(payload.broker)
      ? payload.broker
      : undefined;
    const accountMode =
      payload.accountMode === 'REAL' ? 'REAL' : 'PAPER';

    return ipcRenderer.invoke('argus-broker-switch-mode', {
      broker,
      accountMode
    });
  },

  testBrokerConnection(options = {}) {
    const payload =
      options && typeof options === 'object' ? options : {};
    const broker = ALLOWED_BROKERS.has(payload.broker)
      ? payload.broker
      : undefined;
    const accountMode = sanitizeAccountMode(payload.accountMode);

    return ipcRenderer.invoke('argus-test-broker-connection', {
      action: 'TEST_BROKER_CONNECTION',
      broker,
      accountMode
    });
  },

  getAlpacaQuote(symbol, accountMode) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'GET_ALPACA_QUOTE',
        broker: 'ALPACA',
        accountMode: sanitizeAccountMode(accountMode),
        symbol: sanitizeSymbol(symbol)
      }
    );
  },

  submitAlpacaPaperTestOrder() {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'SUBMIT_ALPACA_PAPER_TEST_ORDER',
        broker: 'ALPACA',
        accountMode: 'PAPER',
        symbol: 'BTC/USD'
      }
    );
  },

  runAlpacaPaperAutopilotStep(symbol, accountMode, capitalConfig = {}) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'RUN_ALPACA_PAPER_AUTOPILOT_STEP',
        broker: 'ALPACA',
        accountMode: sanitizeAccountMode(accountMode),
        symbol: sanitizeSymbol(symbol),
        reinvestMode: sanitizeReinvestMode(capitalConfig?.reinvestMode),
        customCapUsd: sanitizeCustomCapUsd(capitalConfig?.customCapUsd),
        fixedLotSize: sanitizeFixedLotSize(capitalConfig?.fixedLotSize),
        riskPct: sanitizeRiskPct(capitalConfig?.riskPct ?? capitalConfig?.pineConfig?.riskPctPerTrade ?? 1.0),
        pineConfig: sanitizePineConfig(capitalConfig?.pineConfig)
      }
    );
  },

  getAlpacaPaperState(accountMode, capitalConfig = {}) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'GET_ALPACA_PAPER_STATE',
        broker: 'ALPACA',
        accountMode: sanitizeAccountMode(accountMode),
        reinvestMode: sanitizeReinvestMode(capitalConfig?.reinvestMode),
        customCapUsd: sanitizeCustomCapUsd(capitalConfig?.customCapUsd),
        fixedLotSize: sanitizeFixedLotSize(capitalConfig?.fixedLotSize),
        riskPct: sanitizeRiskPct(capitalConfig?.riskPct ?? capitalConfig?.pineConfig?.riskPctPerTrade ?? 1.0),
        pineConfig: sanitizePineConfig(capitalConfig?.pineConfig)
      }
    );
  },

  resetAlpacaPaperBaseline(accountMode) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'RESET_ALPACA_PAPER_BASELINE',
        broker: 'ALPACA',
        accountMode: sanitizeAccountMode(accountMode)
      }
    );
  },

  getMt5State(symbol, accountMode, broker, capitalConfig = {}) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'GET_MT5_STATE',
        broker: ALLOWED_BROKERS.has(broker) ? broker : undefined,
        accountMode: sanitizeAccountMode(accountMode),
        symbol: sanitizeSymbol(symbol),
        pineConfig: sanitizePineConfig(capitalConfig?.pineConfig)
      }
    );
  },

  runMt5AutopilotStep(symbol, accountMode, broker, capitalConfig = {}) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'RUN_MT5_AUTOPILOT_STEP',
        broker: ALLOWED_BROKERS.has(broker) ? broker : undefined,
        accountMode: sanitizeAccountMode(accountMode),
        symbol: sanitizeSymbol(symbol),
        reinvestMode: sanitizeReinvestMode(capitalConfig?.reinvestMode),
        customCapUsd: sanitizeCustomCapUsd(capitalConfig?.customCapUsd),
        fixedLotSize: sanitizeFixedLotSize(capitalConfig?.fixedLotSize),
        riskPct: sanitizeRiskPct(capitalConfig?.riskPct ?? capitalConfig?.pineConfig?.riskPctPerTrade ?? 1.0),
        pineConfig: sanitizePineConfig(capitalConfig?.pineConfig)
      }
    );
  },

  getKrakenSpotState(symbol, accountMode, capitalConfig = {}) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'GET_KRAKEN_SPOT_STATE',
        broker: 'KRAKEN_SPOT',
        accountMode: sanitizeAccountMode(accountMode),
        symbol: sanitizeSymbol(symbol),
        pineConfig: sanitizePineConfig(capitalConfig?.pineConfig)
      }
    );
  },

  runKrakenSpotAutopilotStep(symbol, accountMode, capitalConfig = {}) {
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'RUN_KRAKEN_SPOT_AUTOPILOT_STEP',
        broker: 'KRAKEN_SPOT',
        accountMode: sanitizeAccountMode(accountMode),
        symbol: sanitizeSymbol(symbol),
        reinvestMode: sanitizeReinvestMode(capitalConfig?.reinvestMode),
        customCapUsd: sanitizeCustomCapUsd(capitalConfig?.customCapUsd),
        fixedLotSize: sanitizeFixedLotSize(capitalConfig?.fixedLotSize),
        riskPct: sanitizeRiskPct(capitalConfig?.riskPct ?? capitalConfig?.pineConfig?.riskPctPerTrade ?? 1.0),
        pineConfig: sanitizePineConfig(capitalConfig?.pineConfig)
      }
    );
  },

  runStrategyBacktest(options = {}, extraOptions = {}) {
    const payload =
      typeof options === 'string'
        ? { ...(extraOptions && typeof extraOptions === 'object' ? extraOptions : {}), symbol: options }
        : options && typeof options === 'object'
          ? options
          : {};
    const rawSymbolInput = payload.symbol ?? payload.instrument ?? payload.asset;
    const hasExplicitSymbol = typeof rawSymbolInput === 'string' && rawSymbolInput.trim().length > 0;
    const normalizedSymbol = hasExplicitSymbol
      ? normalizeArgusSymbol(rawSymbolInput)
      : 'BTC/USD';
    if (!normalizedSymbol) {
      return Promise.resolve({
        success: false,
        symbol: String(rawSymbolInput || ''),
        error: `Invalid backtest symbol: ${String(rawSymbolInput || '')}`
      });
    }
    const rawMonths = Number(payload.months);
    const months = Number.isFinite(rawMonths) && rawMonths >= 1
      ? Math.min(12, Math.max(1, Math.round(rawMonths)))
      : 6;
    const cleanPine = sanitizePineConfig(payload.pineConfig);
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'RUN_STRATEGY_BACKTEST',
        broker: ALLOWED_BROKERS.has(payload.broker) ? payload.broker : 'ROBOFOREX_MT5',
        accountMode: sanitizeAccountMode(payload.accountMode) || 'PAPER',
        symbol: normalizedSymbol,
        months,
        reinvestMode: sanitizeReinvestMode(payload.reinvestMode),
        fixedLotSize: sanitizeFixedLotSize(payload.fixedLotSize ?? cleanPine?.manualLotSize ?? 0.10),
        riskPct: sanitizeRiskPct(payload.riskPct ?? cleanPine?.riskPctPerTrade ?? 1.0),
        pineConfig: cleanPine
      }
    );
  },

  settleHighWaterMark(brokerOrOptions, accountModeArg, settledProfitValArg) {
    let broker;
    let accountMode;
    let rawProfit;
    if (brokerOrOptions && typeof brokerOrOptions === 'object') {
      broker = ALLOWED_BROKERS.has(brokerOrOptions.broker)
        ? brokerOrOptions.broker
        : 'ROBOFOREX_MT5';
      accountMode = sanitizeAccountMode(brokerOrOptions.accountMode) || 'REAL';
      rawProfit = Number(
        brokerOrOptions.settledProfit ??
        brokerOrOptions.settledProfitVal ??
        0
      );
    } else {
      broker = ALLOWED_BROKERS.has(brokerOrOptions)
        ? brokerOrOptions
        : 'ROBOFOREX_MT5';
      accountMode = sanitizeAccountMode(accountModeArg) || 'REAL';
      rawProfit = Number(settledProfitValArg ?? 0);
    }
    const settledProfit = Number.isFinite(rawProfit) && rawProfit > 0 ? rawProfit : 0;
    return ipcRenderer.invoke(
      'argus-test-broker-connection',
      {
        action: 'SETTLE_HIGH_WATER_MARK',
        broker,
        accountMode,
        settledProfit
      }
    );
  },

  saveBrokerVault(input) {
    const payload =
      input && typeof input === 'object' ? input : {};

    const broker = sanitizeBroker(payload.broker, 'ROBOFOREX_MT5');

    const accountMode =
      payload.accountMode === 'REAL'
        ? 'REAL'
        : 'PAPER';

    const raw =
      payload.credentials &&
      typeof payload.credentials === 'object'
        ? payload.credentials
        : {};

    const text = (value, maxLength) =>
      typeof value === 'string'
        ? value.slice(0, maxLength)
        : '';

    const credentials =
      broker === 'ALPACA'
        ? {
            apiKey: text(raw.apiKey, 256).replace(/[^A-Za-z0-9_-]/g, '').trim(),
            secretKey: text(raw.secretKey, 512).trim()
          }
        : broker === 'KRAKEN_SPOT'
          ? {
              apiKey: text(raw.apiKey, 256).replace(/[^A-Za-z0-9+/=_-]/g, '').trim(),
              secretKey: text(raw.secretKey, 512).replace(/[^A-Za-z0-9+/=_-]/g, '').trim(),
              quoteCurrency: String(raw.quoteCurrency || 'EUR').trim().toUpperCase() === 'USDC' ? 'USDC' : 'EUR'
            }
          : {
              login: text(raw.login, 128).replace(/[^\d]/g, '').trim(),
              password: text(raw.password, 512),
              server: text(raw.server, 160).replace(/[<>'"`;|&$]/g, '').trim(),
              terminalPath: text(raw.terminalPath, 1024).replace(/[<>'"`;|&$]/g, '').trim()
            };

    return ipcRenderer.invoke(
      'argus-broker-vault-save',
      {
        broker,
        accountMode,
        credentials
      }
    );
  },

  clearBrokerVault(brokerOrPayload) {
    if (typeof brokerOrPayload === 'object' && brokerOrPayload !== null) {
      const allowedBroker = sanitizeBroker(brokerOrPayload.broker, 'ROBOFOREX_MT5');
      const accountMode = sanitizeAccountMode(brokerOrPayload.accountMode);
      return ipcRenderer.invoke('argus-broker-vault-clear', {
        broker: allowedBroker,
        accountMode
      });
    }

    const allowedBroker = sanitizeBroker(brokerOrPayload, 'ROBOFOREX_MT5');

    return ipcRenderer.invoke(
      'argus-broker-vault-clear',
      allowedBroker
    );
  }
};

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('argus', argusApi);
} else if (typeof window !== 'undefined') {
  window.argus = argusApi;
}