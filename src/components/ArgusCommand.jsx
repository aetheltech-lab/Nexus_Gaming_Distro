import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  X, TrendingUp, TrendingDown, Activity,
  RefreshCw, Cpu, Settings, CheckCircle2, Key, ExternalLink, RotateCcw, AlertTriangle, Globe, Shield, Bell,
  Volume2, VolumeX, FileText, Download
} from 'lucide-react';
import '../utils/argusBridge';
import {
  announceArgusGuardLockViaJarvis,
  announceArgusPositionsViaJarvis,
  announceArgusProfitMilestoneViaJarvis,
  buildJarvisPositionAnnouncement,
  formatHoldDuration,
  formatTradePrice,
  formatTradeTimestamp,
  playArgusPositionBell,
  speakJarvisAnnouncement
} from '../utils/argusJarvisAlerts';

const ARGUS_APP_VERSION = '1.2.2';
const ARGUS_CHECKOUT_ENDPOINT = 'https://createarguscheckoutsession-gi3v637hra-uc.a.run.app';
const ARGUS_LICENSE_STATUS_ENDPOINT = 'https://checkarguslicensestatus-gi3v637hra-uc.a.run.app';
const LICENSE_DURATION_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const LICENSE_BG_POLL_MS = 15 * 60 * 1000;
const FOUNDER_TOKEN_DIGEST = 'c1425c6bdab49b718141051b39b08829dd65160be282d0b43be89108ed610e8c';
const FOUNDER_STATE_DIGEST = '357ad0ee517607a883b0976795a0bfbda8013ae7f172d8b41f264d2a57b7597e';
const PERSONAL_USE_TERMS_STORAGE_KEY = 'argus_personal_use_terms_v1';
const LICENSE_REVOKED_STORAGE_KEY = 'argus_license_revoked_v1';
const LIVE_ALTCOIN_ACK_STORAGE_KEY = 'argus_live_altcoin_ack_v1';
const PROFIT_MILESTONES_STORAGE_KEY = 'argus_profit_milestones_v1';

const sha256HexBrowser = async (text) => {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return '';
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

const formatShortSymbol = (sym) => {
  const s = String(sym || '').trim();
  return s.endsWith('/USD') ? s.replace('/USD', '') : s.replace('/', '');
};

const CRYPTO_MAJORS_SET = new Set(['BTC/USD', 'ETH/USD']);

const ALTCOIN_ASSETS_SET = new Set([
  'SOL/USD', 'BNB/USD', 'XRP/USD', 'DOGE/USD', 'AVAX/USD',
  'LINK/USD', 'SUI/USD', 'ADA/USD', 'AAVE/USD', 'NEAR/USD', 'TON/USD'
]);

const CRYPTO_ASSETS_SET = new Set([
  ...CRYPTO_MAJORS_SET,
  ...ALTCOIN_ASSETS_SET
]);

const KRAKEN_USDC_UNSUPPORTED_SET = new Set([
  'SUI/USD', 'AAVE/USD', 'NEAR/USD'
]);

const ALPACA_LOCKED_SPOT_FX_SET = new Set([
  'USD/JPY', 'USD/CHF', 'AUD/USD', 'NZD/USD'
]);

const ASSET_BASKET = [
  // Crypto Majors (2) + Curated Liquid Altcoins (11) = 13 Zero-Duplicate Crypto Assets
  'BTC/USD', 'ETH/USD', 'SOL/USD', 'BNB/USD', 'XRP/USD',
  'DOGE/USD', 'AVAX/USD', 'LINK/USD', 'SUI/USD', 'ADA/USD',
  'AAVE/USD', 'NEAR/USD', 'TON/USD',
  // Precious Metals, Energy & Forex (9)
  'XAU/USD', 'XAG/USD', 'WTI/USD', 'EUR/USD', 'GBP/USD',
  'USD/JPY', 'USD/CHF', 'AUD/USD', 'NZD/USD',
  // US Equities & Index ETFs (5)
  'SPY', 'QQQ', 'NVDA', 'TSLA', 'AAPL'
];

const LOCAL_SIM_PUBLIC_FREE_SET = new Set([
  ...CRYPTO_ASSETS_SET,
  'XAU/USD',
  'EUR/USD',
  'GBP/USD',
  'USD/JPY',
  'USD/CHF',
  'AUD/USD'
]);

const getAssetBrokerLockStatus = (
  symbol,
  brokerProvider,
  hasAlpacaKeys = false,
  krakenQuoteCcy = 'EUR'
) => {
  const symUpper = String(symbol || '').toUpperCase();
  if (brokerProvider === 'KRAKEN_SPOT') {
    if (!CRYPTO_ASSETS_SET.has(symUpper)) {
      return {
        locked: true,
        badge: '🔒 CRYPTO ONLY',
        reason: `${symUpper} is a Traditional Finance asset. Kraken Spot executes EU MiCA-compliant EUR/USDC Crypto Spot pairs only. Select MT5 or Alpaca for Stocks, Metals, Energy & Forex.`
      };
    }
    const cleanQuote = String(krakenQuoteCcy || 'EUR').toUpperCase() === 'USDC' ? 'USDC' : 'EUR';
    if (cleanQuote === 'USDC' && KRAKEN_USDC_UNSUPPORTED_SET.has(symUpper)) {
      return {
        locked: true,
        badge: '🔒 EUR ONLY',
        reason: `${symUpper} has no USDC spot pair on Kraken (USDT is disabled for EU MiCA compliance). Switch Kraken Quote Currency to EUR in Broker Vault to trade ${symUpper}.`
      };
    }
    return {
      locked: false,
      badge: `MiCA ${cleanQuote}`,
      reason: ''
    };
  }
  if (brokerProvider === 'ALPACA' && CRYPTO_ASSETS_SET.has(symUpper)) {
    return {
      locked: true,
      badge: '🔒 0.44% FEE',
      reason: `${symUpper} is locked on Alpaca: Alpaca charges a 0.44% round-trip crypto fee (and does not list all altcoins). Use Kraken Spot (EU MiCA EUR/USDC) or MT5 ECN for crypto.`
    };
  }
  if (brokerProvider === 'ALPACA' && ALPACA_LOCKED_SPOT_FX_SET.has(symUpper)) {
    return {
      locked: true,
      badge: '🔒 MT5 ONLY',
      reason: `${symUpper} is a spot Forex pair not supported on Alpaca Markets. Select any MT5 ECN broker to trade ${symUpper}.`
    };
  }
  if (
    brokerProvider === 'LOCAL_SIMULATION' &&
    symUpper === 'NZD/USD'
  ) {
    return {
      locked: true,
      badge: '🔒 MT5 ONLY',
      reason: 'NZD/USD requires an active MT5 broker terminal. Local Sandbox supports the 19 free public-feed assets (plus Stocks/Silver/Oil when Alpaca keys are saved).'
    };
  }
  if (
    brokerProvider === 'LOCAL_SIMULATION' &&
    !hasAlpacaKeys &&
    !LOCAL_SIM_PUBLIC_FREE_SET.has(symUpper)
  ) {
    return {
      locked: true,
      badge: '🔒 MT5/API',
      reason: `${symUpper} requires an active MT5 broker terminal or saved Alpaca keys in Broker Vault. Local Sandbox trades the 19 free public-feed assets (13 Crypto, Gold XAU/USD, EUR/USD, GBP/USD, USD/JPY, USD/CHF & AUD/USD).`
    };
  }
  return {
    locked: false,
    badge: brokerProvider === 'ALPACA' ? '0% FEE' : 'ECN',
    reason: ''
  };
};

const BROKER_LABELS = {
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

const MT5_SERVER_PLACEHOLDERS = {
  ROBOFOREX_MT5: { PAPER: 'RoboForex-Demo', REAL: 'RoboForex-ECN' },
  VANTAGE_MT5: { PAPER: 'VantageInternational-Demo', REAL: 'VantageInternational-Live' },
  ICMARKETS_MT5: { PAPER: 'ICMarketsSC-Demo', REAL: 'ICMarketsSC-MT5' },
  PEPPERSTONE_MT5: { PAPER: 'Pepperstone-Demo', REAL: 'Pepperstone-Edge01' },
  FTMO_MT5: { PAPER: 'FTMO-Demo', REAL: 'FTMO-Server' },
  EXNESS_MT5: { PAPER: 'Exness-MT5Trial', REAL: 'Exness-MT5Real' },
  TICKMILL_MT5: { PAPER: 'Tickmill-Demo', REAL: 'Tickmill-Live' },
  EXCLUSIVEMARKETS_MT5: { PAPER: 'ExclusiveMarkets-Demo', REAL: 'ExclusiveMarkets-Live' }
};

const getBrokerLabel = (brokerKey) =>
  BROKER_LABELS[brokerKey] || brokerKey || 'MT5 ECN';

const compareSemver = (candidate, current) => {
  const parse = (v) =>
    String(v || '0.0.0')
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(candidate);
  const b = parse(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

const filterActiveBulletins = (bulletins, activeBroker, nowMs = Date.now()) => {
  if (!Array.isArray(bulletins) || bulletins.length === 0) return [];
  const brokerUpper = String(activeBroker || 'ROBOFOREX_MT5').trim().toUpperCase();
  const isMt5 =
    brokerUpper !== 'ALPACA' &&
    brokerUpper !== 'KRAKEN_SPOT' &&
    brokerUpper !== 'LOCAL_SIMULATION';
  const severityRank = { HIGH: 0, MEDIUM: 1, INFO: 2 };

  return bulletins
    .filter((item) => {
      if (!item || typeof item !== 'object' || !item.tickerText) return false;
      if (item.startsAt) {
        const startMs = Date.parse(item.startsAt);
        if (!Number.isNaN(startMs) && nowMs < startMs) return false;
      }
      if (item.expiresAt) {
        const expMs = Date.parse(item.expiresAt);
        if (!Number.isNaN(expMs) && nowMs > expMs) return false;
      }
      const excluded = Array.isArray(item.excludeBrokers) ? item.excludeBrokers : [];
      if (excluded.includes(brokerUpper)) return false;

      const targets = Array.isArray(item.brokers) && item.brokers.length > 0 ? item.brokers : ['ALL'];
      if (targets.includes(brokerUpper)) return true;
      if (targets.includes('ALL_MT5') && isMt5) return true;
      if (targets.includes('ALL')) return true;
      return false;
    })
    .sort((a, b) => {
      const sevDiff = (severityRank[a.severity] ?? 2) - (severityRank[b.severity] ?? 2);
      if (sevDiff !== 0) return sevDiff;
      const aSpecific = Array.isArray(a.brokers) && a.brokers.includes(brokerUpper) ? 0 : 1;
      const bSpecific = Array.isArray(b.brokers) && b.brokers.includes(brokerUpper) ? 0 : 1;
      return aSpecific - bSpecific;
    });
};

const DEFAULT_GUARD_CONFIG = {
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

const GUARD_PRESETS = {
  FTMO_2STEP_SAFE: {
    enabled: true,
    preset: 'FTMO_2STEP_SAFE',
    dailyLossPct: 3.5,
    dailyResetHourUtc: 23,
    maxLossPct: 8.0,
    maxLossMode: 'STATIC',
    profitTargetPct: 10.0,
    dailyProfitCapPct: 0.0,
    minHoldSeconds: 60,
    maxDailyRequests: 1500,
    preWeekendClose: true,
    preWeekendCloseMinutes: 30
  },
  FTMO_1STEP_SAFE: {
    enabled: true,
    preset: 'FTMO_1STEP_SAFE',
    dailyLossPct: 2.0,
    dailyResetHourUtc: 23,
    maxLossPct: 8.0,
    maxLossMode: 'TRAILING_EOD',
    profitTargetPct: 10.0,
    dailyProfitCapPct: 2.0,
    minHoldSeconds: 60,
    maxDailyRequests: 1500,
    preWeekendClose: true,
    preWeekendCloseMinutes: 30
  },
  CUSTOM_OFF: {
    ...DEFAULT_GUARD_CONFIG,
    enabled: false,
    preset: 'CUSTOM_OFF'
  }
};

const ArgusCommand = ({ onClose, isHidden = false, nexus = null, embedded = false }) => {
  const [argusSymbol, setArgusSymbol] = useState('BTC/USD');
  const [argusL2Data, setArgusL2Data] = useState(null);
  const [assetSignalsMap, setAssetSignalsMap] = useState({});

  // Dynamic Capital & Reinvestment Governor ('AUTO' | 'CUSTOM' | 'FIXED_LOT')
  const [reinvestMode, setReinvestMode] = useState(() => {
    try {
      const saved = localStorage.getItem('argus_reinvest_mode');
      return saved === 'CUSTOM' || saved === 'FIXED_LOT' ? saved : 'AUTO';
    } catch {
      return 'AUTO';
    }
  });
  const [customReinvestCap, setCustomReinvestCap] = useState(() => {
    try {
      return localStorage.getItem('argus_custom_reinvest_cap') || '200';
    } catch {
      return '200';
    }
  });
  const [fixedLotSize, setFixedLotSize] = useState(() => {
    try {
      return localStorage.getItem('argus_fixed_lot_size') || '0.10';
    } catch {
      return '0.10';
    }
  });
  const [winRateTimeframe, setWinRateTimeframe] = useState('1D'); // '1D' | '7D' | '30D'

  // Compliance & Prop Firm Equity Guard State (Isolated Per Broker + Mode Slot)
  const [showGuardModal, setShowGuardModal] = useState(false);
  const [guardConfig, setGuardConfig] = useState(DEFAULT_GUARD_CONFIG);
  const [guardStatus, setGuardStatus] = useState(null);
  const [guardSaving, setGuardSaving] = useState(false);

  // Pine Script v5 Strategy & Indicator Studio State
  const [showPineModal, setShowPineModal] = useState(false);
  const [backtestRunning, setBacktestRunning] = useState(false);
  const [backtestResult, setBacktestResult] = useState(null);
  const [backtestMonths, setBacktestMonths] = useState(6);
  const [tvIndicators, setTvIndicators] = useState(['RSI', 'EMA']);
  const [pineConfig, setPineConfig] = useState(() => {
    const defaultPine = {
      enabled: true,
      strategyPreset: 'APEX_5M_HYBRID',
      emaFast: 9,
      emaSlow: 21,
      rsiLength: 14,
      rsiBuyMax: 64.0,
      rsiSellMin: 38.0,
      stopLossPct: 0.70,
      takeProfitPct: 1.50,
      minConviction: 60.0,
      manualLotSize: 0.10,
      riskPctPerTrade: 1.0,
      chopFilter: true,
      assetFilterMode: 'ALL',
      allowedAssets: [...ASSET_BASKET],
      scriptText: `//@version=5\nstrategy("ARGUS 5m Apex Whale & ECN Scalper", overlay=true)\nemaFast = ta.ema(close, 9)\nemaSlow = ta.ema(close, 21)\nrsiVal  = ta.rsi(close, 14)\nlongCond = emaFast >= emaSlow and rsiVal >= 40 and rsiVal <= 64\nif (longCond)\n    strategy.entry("ARGUS_5M_APEX", strategy.long)`
    };
    try {
      const saved = JSON.parse(localStorage.getItem('argus_pine_config') || 'null');
      if (saved && typeof saved === 'object') {
        const validPresets = new Set([
          'QUANT_V4_1H_15M',
          'APEX_5M_HYBRID',
          'STOCHASTIC_SMC',
          'MARKOV_SMC_VOTING',
          'CUSTOM_MANUAL'
        ]);
        const rawRisk = Number(saved.riskPctPerTrade);
        return {
          ...defaultPine,
          ...saved,
          enabled: true,
          strategyPreset: validPresets.has(saved.strategyPreset)
            ? saved.strategyPreset
            : 'APEX_5M_HYBRID',
          manualLotSize: Number(saved.manualLotSize) > 0 ? Number(saved.manualLotSize) : 0.10,
          riskPctPerTrade: Number.isFinite(rawRisk) && rawRisk >= 0.25 && rawRisk <= 3.0 ? rawRisk : 1.0,
          chopFilter: saved.chopFilter !== undefined ? Boolean(saved.chopFilter) : true,
          assetFilterMode: saved.assetFilterMode === 'CUSTOM' ? 'CUSTOM' : 'ALL',
          allowedAssets:
            saved.assetFilterMode === 'ALL'
              ? [...ASSET_BASKET]
              : Array.isArray(saved.allowedAssets) && saved.allowedAssets.length > 0
                ? saved.allowedAssets
                : [...ASSET_BASKET]
        };
      }
    } catch {}
    return defaultPine;
  });
  const [argusAccount, setArgusAccount] = useState({
    balanceUsd: 10000.0,
    equityUsd: 10000.0,
    weeklyNetProfitUsd: 0.0,
    unrealizedPlUsd: 0.0,
    wins: 0,
    losses: 0,
    totalClosed: 0,
    winRate: 0.0
  });
  const [argusPositions, setArgusPositions] = useState([]);
  const [argusLedger, setArgusLedger] = useState([]);
  const [statusMessage, setStatusMessage] = useState('Multi-Asset ECN Telemetry initialized.');
  const [brokerConnectionMessage, setBrokerConnectionMessage] = useState('');
  const [brokerReconciliationReport, setBrokerReconciliationReport] = useState(null);
  const [brokerAccountingReport, setBrokerAccountingReport] = useState(null);
  const [bridgeError, setBridgeError] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [autopilotWarnings, setAutopilotWarnings] = useState([]);
  const alpacaAutopilotInFlightRef = useRef(false);
  const alpacaIdleCycleInFlightRef = useRef(false);
  const telemetryInFlightRef = useRef(false);

  const [jarvisAlertsEnabled, setJarvisAlertsEnabled] = useState(() => {
    try {
      return localStorage.getItem('argus_jarvis_alerts_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [showJournalModal, setShowJournalModal] = useState(false);
  const announcedPositionKeysRef = useRef(new Set());
  const recentAnnouncedBySymbolSideRef = useRef(new Map());
  const seededSlotKeyRef = useRef('');
  const prevGuardLockRef = useRef({
    slotKey: '',
    seeded: false,
    locked: false,
    lockType: ''
  });
  const seededMilestoneAnchorRef = useRef('');

  // Settings, Client Email Binding & Encrypted Broker Vault
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isTestingBrokerConnection, setIsTestingBrokerConnection] = useState(false);
  const [vaultModalNotice, setVaultModalNotice] = useState(null);
  const [clientEmail, setClientEmail] = useState(() => {
    try {
      return (localStorage.getItem('argus_client_email') || '').trim().toLowerCase();
    } catch {
      return '';
    }
  });
  const [showLicenseModal, setShowLicenseModal] = useState(() => {
    try {
      const saved = (localStorage.getItem('argus_client_email') || '').trim();
      const termsOk = localStorage.getItem(PERSONAL_USE_TERMS_STORAGE_KEY) === 'true';
      const revokedRaw = JSON.parse(localStorage.getItem(LICENSE_REVOKED_STORAGE_KEY) || 'null');
      return !saved || !saved.includes('@') || !termsOk || Boolean(revokedRaw?.revoked);
    } catch {
      return true;
    }
  });
  const [personalUseTermsAccepted, setPersonalUseTermsAccepted] = useState(() => {
    try {
      return localStorage.getItem(PERSONAL_USE_TERMS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isLicenseRevoked, setIsLicenseRevoked] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(LICENSE_REVOKED_STORAGE_KEY) || 'null');
      return Boolean(parsed && parsed.revoked);
    } catch {
      return false;
    }
  });
  const [revokedReason, setRevokedReason] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(LICENSE_REVOKED_STORAGE_KEY) || 'null');
      return typeof parsed?.reason === 'string' ? parsed.reason : '';
    } catch {
      return '';
    }
  });
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);

  const [brokerProvider, setBrokerProvider] = useState('ROBOFOREX_MT5');
  const [brokerAccountMode, setBrokerAccountMode] = useState('PAPER');
  const [brokerVaultLoaded, setBrokerVaultLoaded] = useState(false);
  const [vaultModeProfiles, setVaultModeProfiles] = useState({
    ROBOFOREX_MT5: {
      PAPER: { hasCredentials: false, login: '', server: '' },
      REAL: { hasCredentials: false, login: '', server: '' }
    },
    ALPACA: {
      PAPER: { hasCredentials: false, apiKey: '' },
      REAL: { hasCredentials: false, apiKey: '' }
    },
    KRAKEN_SPOT: {
      PAPER: { hasCredentials: true, apiKey: 'MiCA EUR Public', quoteCurrency: 'EUR' },
      REAL: { hasCredentials: false, apiKey: '', quoteCurrency: 'EUR' }
    }
  });
  const [showLiveConfirmModal, setShowLiveConfirmModal] = useState(false);
  const [liveConfirmText, setLiveConfirmText] = useState('');
  const [liveRiskAccepted, setLiveRiskAccepted] = useState(false);
  const [liveAltcoinOptIn, setLiveAltcoinOptIn] = useState(false);
  const [liveAltcoinAckAccepted, setLiveAltcoinAckAccepted] = useState(() => {
    try {
      return localStorage.getItem(LIVE_ALTCOIN_ACK_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const brokerSelectionRef = useRef({
    brokerProvider: 'ROBOFOREX_MT5',
    brokerAccountMode: 'PAPER'
  });
  brokerSelectionRef.current = { brokerProvider, brokerAccountMode };

  const lastSavedVaultSelectionRef = useRef({
    brokerProvider: 'ROBOFOREX_MT5',
    brokerAccountMode: 'PAPER'
  });

  const selectedSymbolRef = useRef(argusSymbol);
  selectedSymbolRef.current = argusSymbol;

  const hasAlpacaFeedKeys = Boolean(
    vaultModeProfiles?.ALPACA?.PAPER?.hasCredentials ||
    vaultModeProfiles?.ALPACA?.REAL?.hasCredentials
  );

  const sizingConfigRef = useRef({ fixedLotSize, pineConfig });
  sizingConfigRef.current = { fixedLotSize, pineConfig };

  // Broker credentials remain in component memory only until saved.
  const [mt5Login, setMt5Login] = useState('');
  const [mt5Password, setMt5Password] = useState('');
  const [mt5Server, setMt5Server] = useState('');
  const [mt5TerminalPath, setMt5TerminalPath] = useState('');

  const [alpacaApiKey, setAlpacaApiKey] = useState('');
  const [alpacaSecretKey, setAlpacaSecretKey] = useState('');
  const [krakenApiKey, setKrakenApiKey] = useState('');
  const [krakenSecretKey, setKrakenSecretKey] = useState('');
  const [krakenQuoteCurrency, setKrakenQuoteCurrency] = useState('EUR');

  const [argusAutopilot, setArgusAutopilot] = useState(false);
  const isRealMode = brokerAccountMode === 'REAL';
  const isAlpacaPaper =
    brokerProvider === 'ALPACA' && brokerAccountMode === 'PAPER';
  const isAlpacaReal =
    brokerProvider === 'ALPACA' && brokerAccountMode === 'REAL';
  const isAlpacaBroker = brokerProvider === 'ALPACA';
  const isKrakenBroker = brokerProvider === 'KRAKEN_SPOT';
  const activeKrakenQuote =
    vaultModeProfiles?.KRAKEN_SPOT?.[brokerAccountMode]?.quoteCurrency === 'USDC'
      ? 'USDC'
      : krakenQuoteCurrency === 'USDC'
        ? 'USDC'
        : 'EUR';
  const argusQuantityMatchedPositions = argusPositions.filter(
    (position) => position.ownershipStatus === 'ARGUS_QUANTITY_MATCH'
  ).length;
  const isMt5Broker =
    brokerProvider !== 'ALPACA' &&
    brokerProvider !== 'KRAKEN_SPOT' &&
    brokerProvider !== 'LOCAL_SIMULATION';
  const argusExecMode = isAlpacaPaper
    ? 'ALPACA PAPER EXECUTION'
    : isAlpacaReal
      ? 'ALPACA LIVE EXECUTION (REAL)'
      : isKrakenBroker
        ? `KRAKEN SPOT ${activeKrakenQuote} (${brokerAccountMode})`
        : isMt5Broker
          ? `${getBrokerLabel(brokerProvider).toUpperCase()} (${brokerAccountMode})`
          : 'LOCAL SIMULATION';

  const paperSlotStatus =
    vaultModeProfiles?.[brokerProvider]?.PAPER || { hasCredentials: false };
  const liveSlotStatus =
    vaultModeProfiles?.[brokerProvider]?.REAL || { hasCredentials: false };

  const hasAnySavedBrokerSlot = useMemo(() => {
    return Object.entries(vaultModeProfiles || {}).some(([provKey, modes]) => {
      if (provKey === 'LOCAL_SIMULATION' || !modes) return false;
      if (provKey === 'KRAKEN_SPOT') {
        return Boolean(modes?.PAPER?.hasSavedApiKeys || modes?.REAL?.hasCredentials);
      }
      return Boolean(modes?.PAPER?.hasCredentials || modes?.REAL?.hasCredentials);
    });
  }, [vaultModeProfiles]);

  const [licenseDaysLeft, setLicenseDaysLeft] = useState(() => {
    try {
      const now = Date.now();
      let startMs = Number(localStorage.getItem('argus_license_cycle_start_ms'));
      if (!startMs || Number.isNaN(startMs) || startMs > now) {
        startMs = now;
        localStorage.setItem('argus_license_cycle_start_ms', String(startMs));
      }
      const elapsedDays = Math.floor((now - startMs) / MS_PER_DAY);
      return Math.max(0, LICENSE_DURATION_DAYS - elapsedDays);
    } catch {
      return LICENSE_DURATION_DAYS;
    }
  });

  const [founderPinVerified, setFounderPinVerified] = useState(() => {
    try {
      const token = localStorage.getItem('argus_founder_pin_verified') || '';
      return token === FOUNDER_STATE_DIGEST;
    } catch {
      return false;
    }
  });

  // 1. Separate 24-Hour Daily Performance Metrics
  const dailyNetProfitUsd = Number(
    argusAccount.dailyNetProfitUsd ?? argusAccount.realizedPlUsd ?? 0
  );
  const dailyWins = Number(argusAccount.dailyWins ?? argusAccount.wins ?? 0);
  const dailyLosses = Number(argusAccount.dailyLosses ?? argusAccount.losses ?? 0);
  const dailyClosed = Number(
    argusAccount.dailyClosed ?? (dailyWins + dailyLosses)
  );
  const dailyWinRate = Number(
    argusAccount.dailyWinRate ?? argusAccount.winRate ?? 0
  );

  // 2. Fee-Cleared Open Position Net Profit
  const openWinningNetUsd = argusPositions.reduce((sum, pos) => {
    const netVal =
      typeof pos.est_net_pl_usd === 'number'
        ? Number(pos.est_net_pl_usd)
        : Number(pos.pl_usd || 0);
    return netVal > 0 ? sum + netVal : sum;
  }, 0);
  const openUnrealizedUsd = Number(argusAccount.unrealizedPlUsd || 0);

  // 3. 7-Day Cumulative Daily Profit, 15% Platform Extraction & 85% Client Clear Profit
  const sevenDaySettledProfitUsd = Number(
    argusAccount.sevenDayTotalProfitUsd ??
    argusAccount.weeklyNetProfitUsd ??
    argusAccount.realizedPlUsd ??
    0
  );
  const positiveDailySum7dUsd = Number(
    argusAccount.positiveDailyProfit7dUsd ??
    Math.max(0, sevenDaySettledProfitUsd)
  );
  const rawWeeklyProfitUsd = Number.isFinite(sevenDaySettledProfitUsd)
    ? sevenDaySettledProfitUsd
    : 0;

  // Audit #6: Authentic High-Water Mark (HWM) Performance Fee on REAL accounts only.
  // Demo / Paper accounts are 100% exempt (€0.00 Due).
  // Unrealized open P/L is NEVER billed; losses are deducted from closed net profit.
  const isFeeExemptPaperOrDemo =
    brokerAccountMode !== 'REAL' ||
    brokerProvider === 'LOCAL_SIMULATION' ||
    Boolean(argusAccount.isDemo);
  const settledHwmVal = Math.max(0, Number(argusAccount.settledHighWaterMark || 0));
  const computedBillableUsd = isFeeExemptPaperOrDemo
    ? 0.0
    : Number(
        argusAccount.billableProfitUsd ??
        Math.max(0, sevenDaySettledProfitUsd - settledHwmVal)
      );
  const currentWindowBillableUsd = Math.max(
    0,
    Number.isFinite(computedBillableUsd) ? computedBillableUsd : 0
  );

  // Aggregate 7D Billable Profit across active REAL ARGUS Broker Windows under the same Client Email
  const [multiBrokerBillableTotalUsd, setMultiBrokerBillableTotalUsd] = useState(0);

  useEffect(() => {
    try {
      const slotKey = `${brokerProvider}_${brokerAccountMode}`;
      const rawLedger = JSON.parse(
        localStorage.getItem('argus_multi_broker_profit_v1') || '{}'
      );
      const ledger =
        rawLedger && typeof rawLedger === 'object' ? { ...rawLedger } : {};
      ledger[slotKey] = {
        billableUsd: isFeeExemptPaperOrDemo ? 0 : Number(currentWindowBillableUsd.toFixed(2)),
        accountMode: brokerAccountMode,
        isDemo: Boolean(argusAccount.isDemo),
        updatedAtMs: Date.now()
      };
      localStorage.setItem('argus_multi_broker_profit_v1', JSON.stringify(ledger));

      const nowMs = Date.now();
      const totalAcrossBrokers = Object.entries(ledger).reduce((acc, [key, entry]) => {
        if (!entry || typeof entry !== 'object') return acc;
        // Only REAL non-demo slots are ever billable
        if (!String(key).endsWith('_REAL') || entry.isDemo) return acc;
        if (nowMs - Number(entry.updatedAtMs || 0) > 7 * MS_PER_DAY) return acc;
        return acc + Math.max(0, Number(entry.billableUsd || 0));
      }, 0);
      setMultiBrokerBillableTotalUsd(Number(totalAcrossBrokers.toFixed(2)));
    } catch {
      setMultiBrokerBillableTotalUsd(isFeeExemptPaperOrDemo ? 0 : currentWindowBillableUsd);
    }
  }, [brokerProvider, brokerAccountMode, currentWindowBillableUsd, isFeeExemptPaperOrDemo, argusAccount.isDemo]);

  const effectiveWeeklyProfitUsd = isFeeExemptPaperOrDemo
    ? 0.0
    : Math.max(currentWindowBillableUsd, multiBrokerBillableTotalUsd);
  const acctCurrencyUpper = String(argusAccount.currency || 'USD').toUpperCase();
  const acctCcySymbol = acctCurrencyUpper === 'EUR' ? '€' : '$';
  const platformFeeDueUsd = isFeeExemptPaperOrDemo
    ? 0.0
    : Number(
        (argusAccount.platformFee15Usd !== undefined && currentWindowBillableUsd >= multiBrokerBillableTotalUsd
          ? Number(argusAccount.platformFee15Usd)
          : effectiveWeeklyProfitUsd * 0.15
        ).toFixed(2)
      );
  const platformFeeDueEur = isFeeExemptPaperOrDemo
    ? 0.0
    : Number(
        (argusAccount.platformFee15Eur !== undefined && currentWindowBillableUsd >= multiBrokerBillableTotalUsd
          ? Number(argusAccount.platformFee15Eur)
          : acctCurrencyUpper === 'EUR'
            ? effectiveWeeklyProfitUsd * 0.15
            : platformFeeDueUsd * 0.92
        ).toFixed(2)
      );
  const clientClearProfit85Usd = isFeeExemptPaperOrDemo
    ? Number(Math.max(0, sevenDaySettledProfitUsd).toFixed(2))
    : Number((effectiveWeeklyProfitUsd * 0.85).toFixed(2));

  const isFounderAdmin =
    founderPinVerified &&
    String(clientEmail || '').trim().toLowerCase() === 'aetheltech@gmail.com';
  const effectiveLicenseRevoked = !isFounderAdmin && isLicenseRevoked;
  const needsPersonalUseAcceptance = !isFounderAdmin && !personalUseTermsAccepted;
  const hasBillableFeeDue = !isFeeExemptPaperOrDemo && platformFeeDueEur >= 1.0;
  const isLicenseExpired = !isFounderAdmin && hasBillableFeeDue && licenseDaysLeft <= 0;
  const isLicenseExpiringSoon =
    !isFounderAdmin && hasBillableFeeDue && licenseDaysLeft > 0 && licenseDaysLeft <= 2;

  useEffect(() => {
    if (!effectiveLicenseRevoked) return;
    setArgusAutopilot(false);
    try {
      localStorage.setItem('argus_public_autopilot', 'false');
    } catch {}
    setShowLiveConfirmModal(false);
    setBridgeError(
      `LICENSE REVOKED: ${revokedReason || 'License revoked for Terms of Service violation.'} Contact aetheltech@gmail.com.`
    );
  }, [effectiveLicenseRevoked, revokedReason]);

  useEffect(() => {
    const checkLicenseTimer = () => {
      try {
        if (isFounderAdmin) {
          setLicenseDaysLeft(999);
          return;
        }
        const now = Date.now();
        if (isFeeExemptPaperOrDemo) {
          localStorage.setItem('argus_license_cycle_start_ms', String(now));
          setLicenseDaysLeft(LICENSE_DURATION_DAYS);
          return;
        }
        let startMs = Number(localStorage.getItem('argus_license_cycle_start_ms'));
        if (!startMs || Number.isNaN(startMs)) {
          startMs = now;
          localStorage.setItem('argus_license_cycle_start_ms', String(startMs));
        }
        const elapsedDays = Math.floor((now - startMs) / MS_PER_DAY);
        if (elapsedDays >= LICENSE_DURATION_DAYS && !hasBillableFeeDue) {
          localStorage.setItem('argus_license_cycle_start_ms', String(now));
          setLicenseDaysLeft(LICENSE_DURATION_DAYS);
          return;
        }
        const remaining = Math.max(0, LICENSE_DURATION_DAYS - elapsedDays);
        setLicenseDaysLeft(remaining);

        if (remaining <= 0 && hasBillableFeeDue) {
          setArgusAutopilot(false);
          localStorage.setItem('argus_public_autopilot', 'false');
          setBridgeError(
            'WEEKLY LICENSE EXPIRED: Autopilot and trading are suspended. Please settle your weekly 15% performance fee via PAY to unlock trading.'
          );
        }
      } catch {}
    };

    checkLicenseTimer();
    const licenseInterval = setInterval(checkLicenseTimer, 60000);
    return () => clearInterval(licenseInterval);
  }, [isFounderAdmin, isFeeExemptPaperOrDemo, hasBillableFeeDue]);
  useEffect(() => {
    try {
      // Remove legacy credential storage from older versions.
      localStorage.removeItem('argus_mt5_login');
      localStorage.removeItem('argus_mt5_password');
      localStorage.removeItem('argus_mt5_server');

      localStorage.setItem('argus_public_autopilot', 'false');
      localStorage.setItem('argus_public_exec_mode', 'LIVE_PAPER_ECN');
    } catch {}
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadBrokerSelection = async () => {
      try {
        if (!window.argus?.getBrokerVault) return;

        const result = await window.argus.getBrokerVault();

        if (cancelled || !result?.success) return;

        if (result.modeProfiles) {
          setVaultModeProfiles(result.modeProfiles);
        }

        const loadedBroker =
          result.activeBroker && BROKER_LABELS[result.activeBroker]
            ? result.activeBroker
            : 'ROBOFOREX_MT5';
        const loadedMode =
          result.accountMode === 'PAPER' || result.accountMode === 'REAL'
            ? result.accountMode
            : 'PAPER';

        lastSavedVaultSelectionRef.current = {
          brokerProvider: loadedBroker,
          brokerAccountMode: loadedMode
        };
        setBrokerProvider(loadedBroker);
        setBrokerAccountMode(loadedMode);
      } catch (error) {
        console.error('Could not load broker vault status:', error);
      } finally {
        if (!cancelled) {
          setBrokerVaultLoaded(true);
        }
      }
    };

    loadBrokerSelection();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setArgusAccount((current) => ({
      ...current,
      realizedPlUsd: 0.0,
      weeklyNetProfitUsd: 0.0,
      unrealizedPlUsd: 0.0,
      wins: 0,
      losses: 0,
      totalClosed: 0,
      winRate: 0.0
    }));
    setArgusPositions([]);
    setArgusLedger([]);
    setArgusL2Data(null);
    setBrokerConnectionMessage('');
    setBrokerReconciliationReport(null);
    setBrokerAccountingReport(null);
    setGuardStatus(null);
    setMt5LiveAdvisories([]);
    if (
      brokerProvider === 'ALPACA' &&
      (CRYPTO_ASSETS_SET.has(argusSymbol) || ALPACA_LOCKED_SPOT_FX_SET.has(argusSymbol))
    ) {
      setArgusSymbol('XAU/USD');
    } else if (
      brokerProvider === 'KRAKEN_SPOT' &&
      (!CRYPTO_ASSETS_SET.has(argusSymbol) ||
        (activeKrakenQuote === 'USDC' && KRAKEN_USDC_UNSUPPORTED_SET.has(argusSymbol)))
    ) {
      setArgusSymbol('BTC/USD');
    } else if (
      brokerProvider === 'LOCAL_SIMULATION' &&
      (argusSymbol === 'NZD/USD' || (!hasAlpacaFeedKeys && !LOCAL_SIM_PUBLIC_FREE_SET.has(argusSymbol)))
    ) {
      setArgusSymbol('BTC/USD');
    }
  }, [brokerProvider, brokerAccountMode, hasAlpacaFeedKeys, activeKrakenQuote]);

  useEffect(() => {
    const savedQuote = vaultModeProfiles?.KRAKEN_SPOT?.[brokerAccountMode]?.quoteCurrency;
    if (savedQuote === 'EUR' || savedQuote === 'USDC') {
      setKrakenQuoteCurrency(savedQuote);
    }
  }, [vaultModeProfiles, brokerAccountMode]);

  useEffect(() => {
    seededSlotKeyRef.current = '';
    announcedPositionKeysRef.current = new Set();
    recentAnnouncedBySymbolSideRef.current = new Map();
    prevGuardLockRef.current = {
      slotKey: '',
      seeded: false,
      locked: false,
      lockType: ''
    };
    seededMilestoneAnchorRef.current = '';
  }, [brokerProvider, brokerAccountMode]);

  useEffect(() => {
    setArgusL2Data((prev) =>
      prev && prev.symbol && prev.symbol !== argusSymbol ? null : prev
    );
  }, [argusSymbol]);

  useEffect(() => {
    if (!brokerVaultLoaded) return;
    let cancelled = false;

    const loadGuardForSlot = async () => {
      try {
        if (!window.argus?.getGuardConfig) return;
        const res = await window.argus.getGuardConfig({
          broker: brokerProvider,
          accountMode: brokerAccountMode
        });
        if (cancelled || !res?.success) return;
        setGuardConfig({
          ...DEFAULT_GUARD_CONFIG,
          ...(res.config || {})
        });
        const activeSlotKey = `${brokerProvider}_${brokerAccountMode}`;
        const persistedLocked = Boolean(res.runtimeState?.locked);
        const persistedLockType = persistedLocked
          ? String(res.runtimeState?.lockType || 'GUARD').trim().toUpperCase()
          : '';
        prevGuardLockRef.current = {
          slotKey: activeSlotKey,
          seeded: true,
          locked: persistedLocked,
          lockType: persistedLockType
        };
        if (res.runtimeState && res.runtimeState.locked) {
          setGuardStatus((prev) => ({
            ...(prev || {}),
            enabled: Boolean(res.config?.enabled),
            locked: true,
            lockType: res.runtimeState.lockType || '',
            blockReason: res.runtimeState.lockReason || '',
            status: `LOCKED:${res.runtimeState.lockType || 'GUARD'}`
          }));
        }
      } catch (err) {
        console.error('Could not load Compliance & Prop Guard config:', err);
      }
    };

    loadGuardForSlot();
    return () => {
      cancelled = true;
    };
  }, [brokerVaultLoaded, brokerProvider, brokerAccountMode]);

  useEffect(() => {
    if (!guardStatus || typeof guardStatus !== 'object') return;

    const slotKey = `${brokerProvider}_${brokerAccountMode}`;
    const isLocked = Boolean(guardStatus.locked);
    const lockType = isLocked
      ? String(guardStatus.lockType || 'GUARD').trim().toUpperCase()
      : '';

    // 1. Prop Guard lock transition detection (silent seed on first load / slot switch)
    if (
      prevGuardLockRef.current.slotKey !== slotKey ||
      !prevGuardLockRef.current.seeded
    ) {
      prevGuardLockRef.current = {
        slotKey,
        seeded: true,
        locked: isLocked,
        lockType
      };
    } else {
      const newlyLocked =
        isLocked &&
        (!prevGuardLockRef.current.locked ||
          (lockType && lockType !== prevGuardLockRef.current.lockType));
      prevGuardLockRef.current = {
        slotKey,
        seeded: true,
        locked: isLocked,
        lockType
      };
      if (newlyLocked && (guardConfig.enabled || guardStatus.enabled)) {
        announceArgusGuardLockViaJarvis(guardStatus, {
          brokerLabel: getBrokerLabel(brokerProvider),
          accountMode: brokerAccountMode,
          nexus,
          audioEnabled: jarvisAlertsEnabled,
          isHidden
        });
      }
    }

    // 2. Dynamic profit milestone alerts persisted per slot + starting baseline
    const totalProfitPct = guardStatus.totalProfitPct;
    if (typeof totalProfitPct !== 'number' || !Number.isFinite(totalProfitPct)) {
      return;
    }

    const startCap = Number(guardStatus.startingCapital || guardConfig.startingCapital || 0);
    if (!Number.isFinite(startCap) || startCap <= 0) return;

    const targetPct = Number(guardConfig.profitTargetPct || guardStatus.profitTargetPct || 0);
    const anchorKey = `${slotKey}::${startCap.toFixed(2)}::${targetPct.toFixed(2)}`;
    const ladder =
      targetPct > 0 && targetPct < 8 ? [1.5, 2.5, 3.5, 5.0] : [2.5, 5.0, 7.5, 10.0];

    let store = {};
    try {
      const raw = JSON.parse(localStorage.getItem(PROFIT_MILESTONES_STORAGE_KEY) || '{}');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        store = raw;
      }
    } catch {
      store = {};
    }

    const announcedSet = new Set(
      Array.isArray(store[anchorKey]) ? store[anchorKey].map((v) => Number(v)) : []
    );

    if (seededMilestoneAnchorRef.current !== anchorKey) {
      let seededDirty = false;
      ladder.forEach((m) => {
        if (totalProfitPct >= m && !announcedSet.has(m)) {
          announcedSet.add(m);
          seededDirty = true;
        }
      });
      if (seededDirty) {
        try {
          store[anchorKey] = Array.from(announcedSet).sort((a, b) => a - b);
          localStorage.setItem(PROFIT_MILESTONES_STORAGE_KEY, JSON.stringify(store));
        } catch {
          // Ignore storage quota errors.
        }
      }
      seededMilestoneAnchorRef.current = anchorKey;
      return;
    }

    if (!guardConfig.enabled || isLocked) return;

    const newlyCrossed = ladder.filter((m) => totalProfitPct >= m && !announcedSet.has(m));
    if (newlyCrossed.length > 0) {
      const highest = Math.max(...newlyCrossed);
      ladder.forEach((m) => {
        if (m <= highest) announcedSet.add(m);
      });
      try {
        store[anchorKey] = Array.from(announcedSet).sort((a, b) => a - b);
        localStorage.setItem(PROFIT_MILESTONES_STORAGE_KEY, JSON.stringify(store));
      } catch {
        // Ignore storage quota errors.
      }
      announceArgusProfitMilestoneViaJarvis(highest, guardStatus, {
        brokerLabel: getBrokerLabel(brokerProvider),
        accountMode: brokerAccountMode,
        targetPct,
        nexus,
        audioEnabled: jarvisAlertsEnabled,
        isHidden
      });
    }
  }, [
    guardStatus,
    guardConfig.enabled,
    guardConfig.startingCapital,
    guardConfig.profitTargetPct,
    brokerProvider,
    brokerAccountMode,
    jarvisAlertsEnabled,
    isHidden,
    nexus
  ]);

  const applyGuardPreset = (presetKey) => {
    const presetObj = GUARD_PRESETS[presetKey];
    if (!presetObj) return;
    setGuardConfig((prev) => ({
      ...prev,
      ...presetObj,
      startingCapital:
        presetKey === 'CUSTOM_OFF'
          ? prev.startingCapital
          : prev.startingCapital || Number(argusAccount.balanceUsd || 0) || 0
    }));
  };

  const handleSaveGuardConfig = async (e) => {
    e.preventDefault();
    if (!window.argus?.saveGuardConfig) {
      setShowGuardModal(false);
      return;
    }
    setGuardSaving(true);
    try {
      const res = await window.argus.saveGuardConfig({
        broker: brokerProvider,
        accountMode: brokerAccountMode,
        config: guardConfig
      });
      if (!res?.success) {
        setStatusMessage(res?.error || 'Could not save Compliance & Prop Guard settings.');
        return;
      }
      setGuardConfig({ ...DEFAULT_GUARD_CONFIG, ...(res.config || guardConfig) });
      setShowGuardModal(false);
      setStatusMessage(
        res.config?.enabled
          ? `🛡️ Prop & Compliance Guard ARMED for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode}) — Daily -${res.config.dailyLossPct}%, Max -${res.config.maxLossPct}% (${res.config.maxLossMode}), Min Hold ${res.config.minHoldSeconds}s.`
          : `Prop & Compliance Guard disabled for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode}).`
      );
    } catch (err) {
      setStatusMessage(err?.message || 'Unexpected error saving Compliance & Prop Guard.');
    } finally {
      setGuardSaving(false);
    }
  };

  const handleResetGuardLock = async (resetBaseline = false) => {
    if (!window.argus?.resetGuardLock) return;
    const confirmMsg = resetBaseline
      ? `Reset the Guard daily/starting equity baseline AND clear any active lock for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode})?`
      : `Manually unlock the active Compliance & Prop Guard lock for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode})?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await window.argus.resetGuardLock({
        broker: brokerProvider,
        accountMode: brokerAccountMode,
        resetBaseline
      });
      if (res?.success) {
        const slotKey = `${brokerProvider}_${brokerAccountMode}`;
        prevGuardLockRef.current = {
          slotKey,
          seeded: true,
          locked: false,
          lockType: ''
        };
        if (resetBaseline) {
          try {
            const raw = JSON.parse(localStorage.getItem(PROFIT_MILESTONES_STORAGE_KEY) || '{}');
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
              const slotPrefix = `${slotKey}::`;
              Object.keys(raw).forEach((k) => {
                if (k.startsWith(slotPrefix)) delete raw[k];
              });
              localStorage.setItem(PROFIT_MILESTONES_STORAGE_KEY, JSON.stringify(raw));
            }
          } catch {
            // Ignore storage errors.
          }
          seededMilestoneAnchorRef.current = '';
        }
        setGuardStatus((prev) =>
          prev
            ? {
                ...prev,
                locked: false,
                lockType: '',
                entriesBlocked: false,
                blockReason: '',
                status: guardConfig.enabled ? 'ARMED' : 'OFF'
              }
            : null
        );
        setStatusMessage(
          resetBaseline
            ? `Guard lock cleared & equity baseline reset for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode}).`
            : `Guard lock cleared for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode}). Autopilot remains OFF until you re-arm it.`
        );
      }
    } catch (err) {
      setStatusMessage(err?.message || 'Could not reset Guard lock.');
    }
  };

  const sanitizeEmailInput = (raw) =>
    String(raw || '')
      .replace(/[\r\n\t<>'"`\\]/g, '')
      .trim()
      .toLowerCase()
      .slice(0, 128);

  const isValidClientEmail = (email) =>
    /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email);

  const [appUpdateInfo, setAppUpdateInfo] = useState(null);
  const [rawBulletins, setRawBulletins] = useState([]);
  const [mt5LiveAdvisories, setMt5LiveAdvisories] = useState([]);
  const [bulletinsUpdatedAt, setBulletinsUpdatedAt] = useState('');
  const [bulletinsLoading, setBulletinsLoading] = useState(false);
  const [showAdvisoryModal, setShowAdvisoryModal] = useState(false);
  const [selectedBulletinId, setSelectedBulletinId] = useState(null);

  const refreshAdvisoryBulletins = useCallback(async (forceRefresh = false) => {
    if (!window.argus?.fetchBulletins) return;
    setBulletinsLoading(true);
    try {
      const res = await window.argus.fetchBulletins({ forceRefresh });
      if (res?.success && Array.isArray(res.bulletins)) {
        setRawBulletins(res.bulletins);
        setBulletinsUpdatedAt(res.updatedAt || '');
        if (
          res.latestArgusVersion &&
          compareSemver(res.latestArgusVersion, ARGUS_APP_VERSION) > 0
        ) {
          setAppUpdateInfo({
            updateAvailable: true,
            latestVersion: res.latestArgusVersion,
            downloadUrl: res.portalUrl || 'https://aetheltech-lab.github.io/Aetheltech_Portal/'
          });
        } else {
          setAppUpdateInfo(null);
        }
      }
    } catch {
      // Silent offline fallback so trading telemetry is never interrupted
    } finally {
      setBulletinsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAdvisoryBulletins(false);
    const advisoryTimer = setInterval(() => {
      refreshAdvisoryBulletins(false);
    }, 15 * 60 * 1000);
    return () => clearInterval(advisoryTimer);
  }, [refreshAdvisoryBulletins]);

  const activeBulletins = useMemo(() => {
    const liveList = Array.isArray(mt5LiveAdvisories) ? mt5LiveAdvisories : [];
    const hasLiveSwap = liveList.some((b) => b?.category === 'SWAP_NOTICE');
    const combined = [
      ...liveList,
      ...rawBulletins.filter(
        (b) => !(hasLiveSwap && String(b?.id || '').startsWith('auto-triple-swap-'))
      )
    ];
    return filterActiveBulletins(combined, brokerProvider);
  }, [mt5LiveAdvisories, rawBulletins, brokerProvider]);

  const advisoryDurationSec = useMemo(() => {
    const totalChars = activeBulletins.reduce(
      (sum, item) => sum + String(item.tickerText || '').length + 18,
      0
    );
    return Math.max(28, Math.min(120, Math.round(totalChars * 0.17)));
  }, [activeBulletins]);

  const handleRunStrategyBacktest = useCallback(async () => {
    if (!window.argus?.runStrategyBacktest) {
      setBridgeError('Historical backtest bridge unavailable. Restart the application.');
      return;
    }
    setBacktestRunning(true);
    setBacktestResult(null);
    try {
      const res = await window.argus.runStrategyBacktest({
        symbol: argusSymbol,
        broker: brokerProvider,
        accountMode: brokerAccountMode,
        months: Number(backtestMonths) || 6,
        riskPct: Number(pineConfig.riskPctPerTrade) || 1.0,
        pineConfig
      });
      setBacktestResult(res || { success: false, error: 'Empty backtest response.' });
    } catch (err) {
      setBacktestResult({
        success: false,
        error: err?.message || 'Backtest execution failed.'
      });
    } finally {
      setBacktestRunning(false);
    }
  }, [argusSymbol, brokerProvider, brokerAccountMode, backtestMonths, pineConfig]);

  const handleExportBacktestCsv = useCallback(() => {
    const trades = backtestResult?.allTrades || backtestResult?.recentTrades || [];
    if (!Array.isArray(trades) || trades.length === 0) {
      setStatusMessage('No backtest trades to export yet. Run a historical backtest first.');
      return;
    }
    const headers = [
      'Entry Time (UTC)',
      'Exit Time (UTC)',
      'Symbol',
      'Side',
      'Lots',
      'Entry Price',
      'Initial SL',
      'Exit Price',
      'P/L (R)',
      `P/L (${backtestResult?.accountCurrency || 'USD'})`,
      'Bars Held',
      'Exit Reason'
    ];
    const rows = trades.map((t) => [
      t.entryTime || '',
      t.exitTime || '',
      t.symbol || argusSymbol,
      t.side || '',
      t.lots ?? '',
      t.entryPrice ?? '',
      t.initialSl ?? '',
      t.exitPrice ?? '',
      t.pnlR ?? '',
      t.pnlCurrency ?? t.pnlUsd ?? '',
      t.barsHeld ?? '',
      t.reason || ''
    ]);
    const csvContent = [
      headers.join(','),
      ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const cleanSym = String(argusSymbol || 'ASSET').replace(/[^a-zA-Z0-9]/g, '_');
    const cleanPreset = String(backtestResult?.strategyPreset || pineConfig.strategyPreset || 'STRATEGY');
    link.href = url;
    link.setAttribute('download', `argus_backtest_${cleanSym}_${cleanPreset}_${backtestMonths}M.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${trades.length} backtest trade(s) to CSV.`);
  }, [backtestResult, argusSymbol, pineConfig.strategyPreset, backtestMonths]);

  const argusPositionsRef = useRef(argusPositions);
  argusPositionsRef.current = argusPositions;

  const getPositionIdentityKey = (pos) => {
    if (!pos || typeof pos !== 'object') return '';
    const sym = String(pos.symbol || '').trim().toUpperCase();
    const side = String(pos.side || 'BUY').trim().toUpperCase();
    const opened = String(pos.opened_at || pos.timestamp || '').trim();
    const rawId = String(pos.id || '').trim();
    return `${sym}::${side}::${opened || rawId || String(pos.entry_price || '')}`;
  };

  const processPositionOpenAlerts = useCallback(
    (payload, nextActivePositions, isExplicitTradeAction = false) => {
      const slotKey = `${brokerProvider}_${brokerAccountMode}`;
      const activeList = Array.isArray(nextActivePositions) ? nextActivePositions : [];
      const explicitNew = Array.isArray(payload?.newlyOpenedPositions)
        ? payload.newlyOpenedPositions.filter(Boolean)
        : [];
      const nowMs = Date.now();

      const activeSymSides = new Set(
        activeList.map(
          (p) => `${String(p?.symbol || '').trim().toUpperCase()}::${String(p?.side || 'BUY').trim().toUpperCase()}`
        )
      );
      for (const [symSide, ts] of recentAnnouncedBySymbolSideRef.current.entries()) {
        if (!activeSymSides.has(symSide) && nowMs - ts > 5000) {
          recentAnnouncedBySymbolSideRef.current.delete(symSide);
        }
      }

      if (seededSlotKeyRef.current !== slotKey) {
        seededSlotKeyRef.current = slotKey;
        const seededKeys = new Set();
        activeList.forEach((p) => {
          const k = getPositionIdentityKey(p);
          if (k) seededKeys.add(k);
        });
        announcedPositionKeysRef.current = seededKeys;

        if (explicitNew.length > 0) {
          explicitNew.forEach((p) => {
            const k = getPositionIdentityKey(p);
            if (k) announcedPositionKeysRef.current.add(k);
            const symSide = `${String(p?.symbol || '').trim().toUpperCase()}::${String(p?.side || 'BUY').trim().toUpperCase()}`;
            recentAnnouncedBySymbolSideRef.current.set(symSide, nowMs);
          });
          announceArgusPositionsViaJarvis(explicitNew, {
            nexus,
            audioEnabled: jarvisAlertsEnabled,
            isHidden
          });
          return;
        }

        if (!isExplicitTradeAction || activeList.length === 0) {
          return;
        }
      }

      const toAnnounce = [];
      const pushedSymSides = new Set();

      explicitNew.forEach((p) => {
        const k = getPositionIdentityKey(p);
        const symSide = `${String(p?.symbol || '').trim().toUpperCase()}::${String(p?.side || 'BUY').trim().toUpperCase()}`;
        const recentTs = recentAnnouncedBySymbolSideRef.current.get(symSide) || 0;
        if (k && !announcedPositionKeysRef.current.has(k) && nowMs - recentTs > 90000) {
          announcedPositionKeysRef.current.add(k);
          recentAnnouncedBySymbolSideRef.current.set(symSide, nowMs);
          pushedSymSides.add(symSide);
          toAnnounce.push(p);
        }
      });

      const nextActiveKeys = new Set();
      activeList.forEach((p) => {
        const k = getPositionIdentityKey(p);
        if (!k) return;
        nextActiveKeys.add(k);
        const symSide = `${String(p?.symbol || '').trim().toUpperCase()}::${String(p?.side || 'BUY').trim().toUpperCase()}`;
        const recentTs = recentAnnouncedBySymbolSideRef.current.get(symSide) || 0;
        if (
          !announcedPositionKeysRef.current.has(k) &&
          !pushedSymSides.has(symSide) &&
          nowMs - recentTs > 90000
        ) {
          recentAnnouncedBySymbolSideRef.current.set(symSide, nowMs);
          pushedSymSides.add(symSide);
          toAnnounce.push(p);
        }
      });

      const prunedKeys = new Set(nextActiveKeys);
      explicitNew.forEach((p) => {
        const k = getPositionIdentityKey(p);
        if (k) prunedKeys.add(k);
      });
      announcedPositionKeysRef.current = prunedKeys;

      if (toAnnounce.length > 0) {
        announceArgusPositionsViaJarvis(toAnnounce, {
          nexus,
          audioEnabled: jarvisAlertsEnabled,
          isHidden
        });
      }
    },
    [brokerProvider, brokerAccountMode, jarvisAlertsEnabled, isHidden, nexus]
  );

  const journalRows = useMemo(() => {
    const activeRows = (argusPositions || []).map((pos, idx) => {
      const openedRaw = pos.opened_at || pos.timestamp || '';
      const openedTs = formatTradeTimestamp(openedRaw);
      const plNum = Number(pos.pl_usd);
      const plPctNum = Number(pos.pl_pct);
      return {
        key: `open-${pos.id || idx}`,
        status: 'OPEN',
        side: String(pos.side || 'BUY').toUpperCase(),
        symbol: pos.symbol || '',
        qty: pos.qty ?? '',
        openedAtRaw: openedTs.iso || openedRaw,
        openedShort: openedTs.short || '—',
        openedFull: openedTs.full || openedRaw,
        entryPrice: pos.entry_price,
        closedAtRaw: '',
        closedShort: 'ACTIVE',
        closedFull: 'Position currently open',
        exitPrice: pos.current_price,
        isLiveMark: true,
        holdLabel: formatHoldDuration(null, openedRaw, new Date().toISOString()) || 'LIVE',
        plUsd: Number.isFinite(plNum) ? plNum : null,
        plPct: Number.isFinite(plPctNum) ? plPctNum : null,
        reason: pos.trailing_armed ? 'TRAILING SL ARMED' : 'ACTIVE POSITION',
        refId: pos.id || ''
      };
    });

    const ledgerRows = (argusLedger || []).map((item, idx) => {
      const hasExplicitClose =
        item.record_type === 'CLOSED_POSITION' ||
        (item.exit_price !== undefined && item.exit_price !== null && item.exit_price !== '') ||
        String(item.action || '').startsWith('CLOSE_') ||
        String(item.action || '').startsWith('LIQUIDATE_') ||
        String(item.action || '').startsWith('GUARD_');

      const rawAction = String(item.action || '').toUpperCase();
      const side =
        item.side ||
        (rawAction.includes('SELL') ? 'SELL' : rawAction.includes('BUY') ? 'BUY' : rawAction);
      const openedRaw = item.opened_at || (!hasExplicitClose ? item.timestamp : '') || '';
      const closedRaw = hasExplicitClose ? (item.closed_at || item.timestamp || '') : '';
      const openedTs = formatTradeTimestamp(openedRaw);
      const closedTs = formatTradeTimestamp(closedRaw);
      const plNum = Number(item.pl_usd);
      const plPctNum = Number(item.pl_pct);
      const holdLabel = hasExplicitClose
        ? formatHoldDuration(item.hold_seconds, openedRaw, closedRaw)
        : '';

      return {
        key: `ledger-${item.client_order_id || item.id || idx}`,
        status: hasExplicitClose ? 'CLOSED' : (item.paper_order_status || item.state || 'OPENED'),
        side,
        symbol: item.symbol || '',
        qty: item.filled_qty ?? item.qty ?? '',
        openedAtRaw: openedTs.iso || openedRaw,
        openedShort: openedTs.short || '—',
        openedFull: openedTs.full || openedRaw,
        entryPrice: item.entry_price,
        closedAtRaw: closedTs.iso || closedRaw,
        closedShort: hasExplicitClose ? (closedTs.short || '—') : '—',
        closedFull: closedTs.full || closedRaw,
        exitPrice: hasExplicitClose ? item.exit_price : null,
        isLiveMark: false,
        holdLabel: holdLabel || '—',
        plUsd: hasExplicitClose && Number.isFinite(plNum) ? plNum : null,
        plPct: hasExplicitClose && Number.isFinite(plPctNum) ? plPctNum : null,
        reason: item.close_reason || item.risk_verdict || item.paper_order_status || '—',
        refId: item.position_id || item.client_order_id || item.id || ''
      };
    });

    return [...activeRows, ...ledgerRows];
  }, [argusPositions, argusLedger]);

  const handleExportPositionJournalCsv = useCallback(() => {
    if (!journalRows.length) {
      setStatusMessage('No position or ledger records to export yet.');
      return;
    }
    const headers = [
      'Status',
      'Side',
      'Asset',
      'Qty / Lots',
      'Opened At (UTC/ISO)',
      'Open Price',
      'Closed At (UTC/ISO)',
      'Close Price',
      'Hold Duration',
      `Amount Gained/Lost (${argusAccount.currency || 'USD'})`,
      'P/L %',
      'Exit / Notes',
      'Position / Order ID'
    ];
    const csvRows = journalRows.map((row) => [
      row.status,
      row.side,
      row.symbol,
      row.qty ?? '',
      row.openedAtRaw || '',
      row.entryPrice ?? '',
      row.closedAtRaw || '',
      row.exitPrice ?? '',
      row.holdLabel || '',
      row.plUsd !== null ? row.plUsd.toFixed(2) : '',
      row.plPct !== null ? row.plPct.toFixed(2) : '',
      row.reason || '',
      row.refId || ''
    ]);
    const csvContent = [
      headers.join(','),
      ...csvRows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const cleanBroker = String(brokerProvider || 'ARGUS').toLowerCase();
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute('download', `argus_position_journal_${cleanBroker}_${dateStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${journalRows.length} position journal record(s) to CSV.`);
  }, [journalRows, argusAccount.currency, brokerProvider]);

  const invokeArgusBridge = useCallback(
    async (action = 'GET_L2', symOverride = null, forceSide = '') => {
      if (effectiveLicenseRevoked && action === 'FORCE_PAPER_TRADE') {
        setShowLicenseModal(true);
        setBridgeError(
          `Trading disabled — License Revoked: ${revokedReason || 'Terms of Service violation.'}`
        );
        return;
      }
      if (!window.argus?.invokeTelemetry) {
        setBridgeError('Secure ARGUS bridge unavailable. Restart the application.');
        return;
      }
      const isBackgroundPoll = action === 'GET_L2' && !symOverride;
      if (isBackgroundPoll && telemetryInFlightRef.current) {
        return;
      }
      if (isBackgroundPoll) {
        telemetryInFlightRef.current = true;
      }
      setIsSyncing(true);
      try {
        const targetSym = ASSET_BASKET.includes(symOverride || argusSymbol)
          ? (symOverride || argusSymbol)
          : 'BTC/USD';
        const res = await window.argus.invokeTelemetry({
          action,
          symbol: targetSym,
          broker: brokerProvider,
          accountMode: brokerAccountMode,
          autoPilotEnabled: effectiveLicenseRevoked ? false : argusAutopilot,
          reinvestMode,
          customCapUsd: Number(customReinvestCap) || 0,
          fixedLotSize: Number(fixedLotSize) || 0.10,
          riskPct: Number(pineConfig.riskPctPerTrade) || 1.0,
          pineConfig,
          forceSide
        });

        if (res && res.skipped) {
          return;
        }

        if (res && res.success) {
          setBridgeError(null);
          if (!res.l2?.symbol || res.l2.symbol === selectedSymbolRef.current) {
            setArgusL2Data(res.l2 || null);
          }
          if (res.l2?.marketSignals) {
            setAssetSignalsMap((prev) => ({ ...prev, ...res.l2.marketSignals }));
          } else if (res.l2?.symbol && res.l2?.signal) {
            setAssetSignalsMap((prev) => ({
              ...prev,
              [res.l2.symbol]: {
                signal: res.l2.signal,
                convictionScore: res.l2.convictionScore
              }
            }));
          }

          const liveSelection = brokerSelectionRef.current;
          const isAlpacaSelected = liveSelection.brokerProvider === 'ALPACA';

          if (!isAlpacaSelected) {
            if (res.account) setArgusAccount(res.account);
            const nextPositions = res.activePositions || [];
            setArgusPositions(nextPositions);
            setArgusLedger(res.ledger || []);
            if (
              action === 'RESET_PAPER_ACCOUNT' ||
              action === 'CLOSE_ALL_POSITIONS'
            ) {
              announcedPositionKeysRef.current = new Set();
              recentAnnouncedBySymbolSideRef.current = new Map();
              seededSlotKeyRef.current = `${liveSelection.brokerProvider}_${liveSelection.brokerAccountMode}`;
            } else {
              const isExplicitTrade =
                action === 'FORCE_PAPER_TRADE' || action === 'SCAN_ALL_MARKETS';
              processPositionOpenAlerts(res, nextPositions, isExplicitTrade);
            }
            if (Array.isArray(res.mt5Advisories)) {
              setMt5LiveAdvisories(res.mt5Advisories);
            }
            if (res.guardStatus) {
              setGuardStatus(res.guardStatus);
            }
            if (res.forceDisarmAutopilot || res.guardStatus?.locked) {
              setArgusAutopilot(false);
              localStorage.setItem('argus_public_autopilot', 'false');
            }

            if (res.statusMessage) {
              setStatusMessage(res.statusMessage);
            }
          }
        } else {
          setBridgeError((res && res.error) || 'Unknown telemetry error from Python bridge.');
        }
      } catch (err) {
        setBridgeError(err.message || 'IPC invocation failed.');
      } finally {
        if (isBackgroundPoll) {
          telemetryInFlightRef.current = false;
        }
        setIsSyncing(false);
      }
    },
    [
      argusSymbol,
      argusAutopilot,
      reinvestMode,
      customReinvestCap,
      fixedLotSize,
      pineConfig,
      brokerProvider,
      brokerAccountMode,
      processPositionOpenAlerts
    ]
  );

  const runAlpacaPaperAutopilot = useCallback(async () => {
    if (effectiveLicenseRevoked) {
      setArgusAutopilot(false);
      return;
    }
    if (alpacaAutopilotInFlightRef.current) {
      return;
    }

    if (brokerProvider !== 'ALPACA') {
      setBridgeError('Alpaca Autopilot requires the ALPACA broker.');
      return;
    }

    if (!window.argus?.runAlpacaPaperAutopilotStep) {
      setBridgeError(
        'Secure Alpaca Autopilot bridge is unavailable. Restart the application.'
      );
      return;
    }

    alpacaAutopilotInFlightRef.current = true;
    setIsSyncing(true);

    try {
      const result =
        await window.argus.runAlpacaPaperAutopilotStep(
          argusSymbol,
          brokerAccountMode,
          {
            reinvestMode,
            customCapUsd: Number(customReinvestCap) || 0,
            fixedLotSize: Number(sizingConfigRef.current.fixedLotSize) || 0.10,
            riskPct: Number(sizingConfigRef.current.pineConfig?.riskPctPerTrade) || 1.0,
            pineConfig: sizingConfigRef.current.pineConfig
          }
        );

      if (result?.skipped) {
        return;
      }

      if (!result?.success) {
        setArgusL2Data(null);
        setAutopilotWarnings([]);
        if (result?.status === 'SUBMISSION_UNCERTAIN') {
          setStatusMessage(
            result.message ||
            'Alpaca order outcome is uncertain. Reconciliation required.'
          );
        }

        setBridgeError(
          result?.error ||
          result?.message ||
          `Alpaca ${brokerAccountMode} Autopilot execution failed.`
        );
        return;
      }

      setBridgeError(null);

      if (Object.prototype.hasOwnProperty.call(result, 'l2')) {
        const nextL2 = result.l2 && typeof result.l2 === 'object' ? result.l2 : null;
        if (!nextL2?.symbol || nextL2.symbol === selectedSymbolRef.current) {
          setArgusL2Data(nextL2);
        }
        if (nextL2?.marketSignals) {
          setAssetSignalsMap((prev) => ({ ...prev, ...nextL2.marketSignals }));
        }
      }

      const cycleWarnings = [
        ...(Array.isArray(result.managementWarnings)
          ? result.managementWarnings.map(String)
          : []),
        ...(Array.isArray(result.scanErrors)
          ? result.scanErrors.map((item) =>
              `${item?.symbol || 'Market scan'}: ${item?.error || 'scan failed'}`
            )
          : []),
        ...(result.brokerStateWarning ? [String(result.brokerStateWarning)] : []),
        ...(result.telemetryWarning ? [`Selected-symbol telemetry: ${result.telemetryWarning}`] : [])
      ];
      setAutopilotWarnings(cycleWarnings);

      if (Array.isArray(result.activePositions)) {
        setArgusPositions(result.activePositions);
      }

      processPositionOpenAlerts(
        result,
        Array.isArray(result.activePositions)
          ? result.activePositions
          : argusPositionsRef.current,
        false
      );

      if (Array.isArray(result.ledger)) {
        setArgusLedger(result.ledger);
      }

      if (result.orderReconciliation) {
        setBrokerReconciliationReport(
          result.orderReconciliation
        );
      }

      if (result.guardStatus) {
        setGuardStatus(result.guardStatus);
      }

      if (result.forceDisarmAutopilot || result.guardStatus?.locked) {
        setArgusAutopilot(false);
        localStorage.setItem('argus_public_autopilot', 'false');
      }

      if (result.account) {
        setArgusAccount((current) => ({
          ...current,
          ...result.account,
          balanceUsd:
            result.account.balanceUsd ??
            current.balanceUsd,
          equityUsd:
            result.account.equityUsd ??
            current.equityUsd,
          unrealizedPlUsd:
            result.account.unrealizedPlUsd ??
            current.unrealizedPlUsd
        }));
      }

      setStatusMessage(
        result.message ||
        `Alpaca ${brokerAccountMode} Autopilot cycle completed.`
      );
    } catch (error) {
      setBridgeError(
        error?.message ||
        `Unexpected Alpaca ${brokerAccountMode} Autopilot error.`
      );
    } finally {
      setIsSyncing(false);
      alpacaAutopilotInFlightRef.current = false;
    }
  }, [
    brokerProvider,
    brokerAccountMode,
    argusSymbol,
    reinvestMode,
    customReinvestCap,
    fixedLotSize,
    pineConfig,
    processPositionOpenAlerts
  ]);

  const syncAlpacaPaperState = useCallback(async () => {
    if (brokerProvider !== 'ALPACA') {
      return;
    }

    if (!window.argus?.getAlpacaPaperState) {
      setBridgeError(
        'Secure Alpaca state bridge is unavailable. Restart the application.'
      );
      return;
    }

    setIsSyncing(true);

    try {
      const result =
        await window.argus.getAlpacaPaperState(brokerAccountMode, {
          reinvestMode,
          customCapUsd: Number(customReinvestCap) || 0,
          riskPct: Number(sizingConfigRef.current.pineConfig?.riskPctPerTrade) || 1.0
        });

      if (result?.skipped) {
        return;
      }

      if (!result?.success) {
        setBridgeError(
          result?.error ||
          `Could not synchronize Alpaca ${brokerAccountMode} positions.`
        );
        return;
      }

      setBridgeError(null);

      if (Array.isArray(result.activePositions)) {
        setArgusPositions(result.activePositions);
      }

      processPositionOpenAlerts(
        result,
        Array.isArray(result.activePositions)
          ? result.activePositions
          : argusPositionsRef.current,
        false
      );

      if (Array.isArray(result.ledger)) {
        setArgusLedger(result.ledger);
      }

      if (result.orderReconciliation) {
        setBrokerReconciliationReport(
          result.orderReconciliation
        );
      }

      if (result.guardStatus) {
        setGuardStatus(result.guardStatus);
      }

      if (result.forceDisarmAutopilot || result.guardStatus?.locked) {
        setArgusAutopilot(false);
        localStorage.setItem('argus_public_autopilot', 'false');
      }

      if (result.account) {
        setArgusAccount((current) => ({
          ...current,
          ...result.account,
          balanceUsd:
            result.account.balanceUsd ??
            current.balanceUsd,
          equityUsd:
            result.account.equityUsd ??
            current.equityUsd,
          unrealizedPlUsd:
            result.account.unrealizedPlUsd ??
            current.unrealizedPlUsd
        }));
      }

      setStatusMessage(
        `Alpaca ${brokerAccountMode} broker state synchronized — ` +
        `${result.positionCount ?? result.activePositions?.length ?? 0} open position(s).`
      );
    } catch (error) {
      setBridgeError(
        error?.message ||
        `Unexpected Alpaca ${brokerAccountMode} state synchronization error.`
      );
    } finally {
      setIsSyncing(false);
    }
  }, [brokerProvider, brokerAccountMode, processPositionOpenAlerts]);

  const runAlpacaPaperIdleCycle = useCallback(async () => {
    if (alpacaIdleCycleInFlightRef.current) return;
    alpacaIdleCycleInFlightRef.current = true;
    try {
      await invokeArgusBridge('GET_L2');
      await syncAlpacaPaperState();
    } finally {
      alpacaIdleCycleInFlightRef.current = false;
    }
  }, [invokeArgusBridge, syncAlpacaPaperState]);

  const handleResetAlpacaBaseline = useCallback(async () => {
    if (!window.argus?.resetAlpacaPaperBaseline) {
      setBridgeError('Reset baseline bridge unavailable. Restart the application.');
      return;
    }
    if (
      !window.confirm(
        `Reset Alpaca ${brokerAccountMode} Weekly Net Profit, Win/Loss stats, and Ledger view to start fresh from $0.00 (0W / 0L)? Historical SQLite audit records are preserved.`
      )
    ) {
      return;
    }
    setIsSyncing(true);
    try {
      const res = await window.argus.resetAlpacaPaperBaseline(brokerAccountMode);
      if (!res?.success) {
        setBridgeError(res?.error || 'Could not reset Alpaca baseline.');
        return;
      }
      setArgusAccount((current) => ({
        ...current,
        realizedPlUsd: 0.0,
        weeklyNetProfitUsd: 0.0,
        wins: 0,
        losses: 0,
        totalClosed: 0,
        winRate: 0.0
      }));
      setArgusLedger([]);
      setStatusMessage(
        res.message || 'Alpaca P/L & Win-Rate baseline reset to $0.00 (0W / 0L).'
      );
      await syncAlpacaPaperState();
    } catch (err) {
      setBridgeError(err?.message || 'Unexpected error resetting Alpaca baseline.');
    } finally {
      setIsSyncing(false);
    }
  }, [syncAlpacaPaperState, brokerAccountMode]);

  const handleToggleLivePaperButton = useCallback(async () => {
    // 1-Click Instant Kill-Switch from LIVE (REAL) back to PAPER
    if (brokerAccountMode === 'REAL') {
      setArgusAutopilot(false);
      localStorage.setItem('argus_public_autopilot', 'false');
      if (window.argus?.switchBrokerMode) {
        const res = await window.argus.switchBrokerMode({
          broker: brokerProvider,
          accountMode: 'PAPER'
        });
        if (res?.modeProfiles) {
          setVaultModeProfiles(res.modeProfiles);
        }
      }
      lastSavedVaultSelectionRef.current = {
        brokerProvider,
        brokerAccountMode: 'PAPER'
      };
      setBrokerAccountMode('PAPER');
      setBridgeError(null);
      setStatusMessage(
        `Switched ${getBrokerLabel(brokerProvider)} back to PAPER mode. Autopilot disarmed.`
      );
      return;
    }

    if (effectiveLicenseRevoked) {
      setShowLicenseModal(true);
      setBridgeError(
        `Cannot switch to LIVE mode: ${revokedReason || 'License revoked for Terms of Service violation.'}`
      );
      return;
    }

    if (needsPersonalUseAcceptance) {
      setShowLicenseModal(true);
      setStatusMessage(
        'Please accept the Personal-Use Single-Account License Terms before enabling Live trading.'
      );
      return;
    }

    // Switching PAPER -> REAL: verify Live credentials exist in vault first
    let currentLiveSlot = vaultModeProfiles?.[brokerProvider]?.REAL;
    if (window.argus?.getBrokerVault) {
      try {
        const latestVault = await window.argus.getBrokerVault();
        if (latestVault?.modeProfiles) {
          setVaultModeProfiles(latestVault.modeProfiles);
          currentLiveSlot = latestVault.modeProfiles?.[brokerProvider]?.REAL;
        }
      } catch {}
    }

    if (!currentLiveSlot?.hasCredentials) {
      const brokerName = getBrokerLabel(brokerProvider);
      setBrokerAccountMode('REAL');
      setVaultModalNotice({
        type: 'info',
        text: `No saved LIVE (${brokerName}) credentials found. Enter and save your Live ${brokerName} credentials below first.`
      });
      setShowSettingsModal(true);
      setStatusMessage(
        `No saved LIVE (${brokerName}) credentials found. Please enter and save your Live ${brokerName} credentials in the Broker Vault first.`
      );
      return;
    }

    setLiveConfirmText('');
    setLiveRiskAccepted(false);
    setLiveAltcoinOptIn(false);
    setShowLiveConfirmModal(true);
  }, [
    brokerAccountMode,
    brokerProvider,
    vaultModeProfiles,
    effectiveLicenseRevoked,
    needsPersonalUseAcceptance,
    revokedReason
  ]);

  const handleConfirmLiveSwitch = useCallback(async () => {
    if (effectiveLicenseRevoked || needsPersonalUseAcceptance) {
      setShowLiveConfirmModal(false);
      setShowLicenseModal(true);
      return;
    }
    if (!liveRiskAccepted || liveConfirmText.trim().toUpperCase() !== 'LIVE') {
      return;
    }
    const needsAltAck = liveAltcoinOptIn || brokerProvider === 'KRAKEN_SPOT';
    if (needsAltAck && !liveAltcoinAckAccepted) {
      return;
    }
    if (liveAltcoinAckAccepted) {
      try {
        localStorage.setItem(LIVE_ALTCOIN_ACK_STORAGE_KEY, 'true');
      } catch {}
    }

    setArgusAutopilot(false);
    localStorage.setItem('argus_public_autopilot', 'false');

    // Keep curated altcoins deselected by default when entering LIVE mode unless explicitly opted in
    if (!liveAltcoinOptIn) {
      setPineConfig((prev) => {
        const baseList =
          prev.assetFilterMode === 'CUSTOM' && Array.isArray(prev.allowedAssets) && prev.allowedAssets.length > 0
            ? prev.allowedAssets
            : [...ASSET_BASKET];
        const majorsAndTradFiOnly = baseList.filter((sym) => !ALTCOIN_ASSETS_SET.has(sym));
        const nextAllowed = majorsAndTradFiOnly.length > 0 ? majorsAndTradFiOnly : ['BTC/USD', 'ETH/USD'];
        const updated = {
          ...prev,
          assetFilterMode: 'CUSTOM',
          allowedAssets: nextAllowed
        };
        try {
          localStorage.setItem('argus_pine_config', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }

    if (window.argus?.switchBrokerMode) {
      const res = await window.argus.switchBrokerMode({
        broker: brokerProvider,
        accountMode: 'REAL'
      });
      if (!res?.success) {
        setShowLiveConfirmModal(false);
        if (res?.missingCredentials) {
          setBrokerAccountMode('REAL');
          setShowSettingsModal(true);
        }
        setBridgeError(
          res?.error || 'Could not switch to LIVE (Real Money) mode.'
        );
        return;
      }
      if (res.modeProfiles) {
        setVaultModeProfiles(res.modeProfiles);
      }
    }

    lastSavedVaultSelectionRef.current = {
      brokerProvider,
      brokerAccountMode: 'REAL'
    };
    setBrokerAccountMode('REAL');
    setShowLiveConfirmModal(false);
    setLiveConfirmText('');
    setLiveRiskAccepted(false);
    setBridgeError(null);

    const brokerName = getBrokerLabel(brokerProvider);
    setStatusMessage(
      liveAltcoinOptIn
        ? `🔴 LIVE REAL-MONEY MODE ARMED on ${brokerName} (Altcoin Pool Opt-In Active). Click AUTOPILOT: ON when ready.`
        : `🔴 LIVE REAL-MONEY MODE ARMED on ${brokerName} (Altcoins deselected by default for safety; enable individually if desired).`
    );
  }, [
    liveRiskAccepted,
    liveConfirmText,
    liveAltcoinOptIn,
    liveAltcoinAckAccepted,
    brokerProvider,
    effectiveLicenseRevoked,
    needsPersonalUseAcceptance
  ]);

  useEffect(() => {
    if (!brokerVaultLoaded) return;
    if (isHidden && !argusAutopilot) return;

    if (isAlpacaBroker) {
      if (argusAutopilot && !effectiveLicenseRevoked) {
        runAlpacaPaperAutopilot();
      } else {
        runAlpacaPaperIdleCycle();
      }
    } else {
      invokeArgusBridge('GET_L2');
    }

    const timer = setInterval(() => {
      if (isAlpacaBroker) {
        if (argusAutopilot && !effectiveLicenseRevoked) {
          runAlpacaPaperAutopilot();
        } else {
          runAlpacaPaperIdleCycle();
        }
        return;
      }

      // Continuous Autopilot & L2 Telemetry loop for RoboForex MT5 and Simulation modes
      invokeArgusBridge('GET_L2');
    }, 10000);

    return () => clearInterval(timer);
  }, [
    brokerVaultLoaded,
    isHidden,
    invokeArgusBridge,
    runAlpacaPaperAutopilot,
    runAlpacaPaperIdleCycle,
    argusAutopilot,
    effectiveLicenseRevoked,
    isAlpacaBroker
  ]);

  const handleCancelSettingsModal = useCallback(() => {
    const persisted = lastSavedVaultSelectionRef.current || {
      brokerProvider: 'ROBOFOREX_MT5',
      brokerAccountMode: 'PAPER'
    };
    setBrokerProvider(persisted.brokerProvider);
    setBrokerAccountMode(persisted.brokerAccountMode);
    setMt5Login('');
    setMt5Password('');
    setMt5Server('');
    setMt5TerminalPath('');
    setAlpacaApiKey('');
    setAlpacaSecretKey('');
    setKrakenApiKey('');
    setKrakenSecretKey('');
    setVaultModalNotice(null);
    setShowSettingsModal(false);
  }, []);

  useEffect(() => {
    if (isHidden) return undefined;

    const handleInternalModalEscape = (e) => {
      if (e.key !== 'Escape') return;

      if (showJournalModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowJournalModal(false);
        return;
      }
      if (showAdvisoryModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowAdvisoryModal(false);
        return;
      }
      if (showLiveConfirmModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowLiveConfirmModal(false);
        return;
      }
      if (showGuardModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowGuardModal(false);
        return;
      }
      if (showPineModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowPineModal(false);
        return;
      }
      if (showSettingsModal) {
        e.preventDefault();
        e.stopPropagation();
        handleCancelSettingsModal();
        return;
      }
      if (showLicenseModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowLicenseModal(false);
      }
    };

    window.addEventListener('keydown', handleInternalModalEscape, true);
    return () => window.removeEventListener('keydown', handleInternalModalEscape, true);
  }, [
    isHidden,
    showJournalModal,
    showAdvisoryModal,
    showLiveConfirmModal,
    showGuardModal,
    showPineModal,
    showSettingsModal,
    showLicenseModal,
    handleCancelSettingsModal
  ]);

  const checkCloudLicenseStatus = useCallback(async (emailToVerify, silent = false) => {
    const cleanEmail = sanitizeEmailInput(emailToVerify || clientEmail);
    if (!isValidClientEmail(cleanEmail)) return false;

    try {
      let data = null;
      if (window.argus?.checkLicenseStatus) {
        data = await window.argus.checkLicenseStatus(cleanEmail);
      } else {
        const res = await fetch(
          `${ARGUS_LICENSE_STATUS_ENDPOINT}?clientEmail=${encodeURIComponent(cleanEmail)}`
        );
        data = await res.json();
      }

      if (data?.success && data?.revoked === true) {
        const reason =
          String(data.revokedReason || '').trim() ||
          'License revoked for Terms of Service violation.';
        try {
          localStorage.setItem(
            LICENSE_REVOKED_STORAGE_KEY,
            JSON.stringify({ revoked: true, reason })
          );
          localStorage.setItem('argus_public_autopilot', 'false');
        } catch {}
        setIsLicenseRevoked(true);
        setRevokedReason(reason);
        setArgusAutopilot(false);
        setShowLiveConfirmModal(false);
        setShowLicenseModal(true);
        setBridgeError(`LICENSE REVOKED: ${reason} Contact aetheltech@gmail.com.`);
        return false;
      }

      if (data?.success && data?.revoked === false) {
        try {
          localStorage.removeItem(LICENSE_REVOKED_STORAGE_KEY);
        } catch {}
        setIsLicenseRevoked(false);
        setRevokedReason('');
      }

      if (data?.success && data?.licensed) {
        const unlockedAtMs = Number(data.unlockedAtMs) || Date.now();
        const lastSettledUnlockMs = Number(localStorage.getItem('argus_last_settled_unlock_ms') || 0);
        if (unlockedAtMs > lastSettledUnlockMs) {
          localStorage.setItem('argus_last_settled_unlock_ms', String(unlockedAtMs));
          if (!isFeeExemptPaperOrDemo && window.argus?.settleHighWaterMark && sevenDaySettledProfitUsd > 0) {
            try {
              const hwmRes = await window.argus.settleHighWaterMark({
                broker: brokerProvider,
                accountMode: 'REAL',
                settledProfit: sevenDaySettledProfitUsd
              });
              const nextHwm = Number(
                hwmRes?.settledHighWaterMark ?? Math.max(settledHwmVal, sevenDaySettledProfitUsd)
              );
              setArgusAccount((prev) => ({
                ...prev,
                settledHighWaterMark: nextHwm,
                billableProfitUsd: 0,
                platformFee15Eur: 0,
                platformFee15Usd: 0
              }));
            } catch {}
          }
          try {
            const rawMulti = JSON.parse(localStorage.getItem('argus_multi_broker_profit_v1') || '{}');
            if (rawMulti && typeof rawMulti === 'object') {
              const cleared = {};
              Object.entries(rawMulti).forEach(([k, v]) => {
                cleared[k] = v && typeof v === 'object' ? { ...v, billableUsd: 0 } : v;
              });
              localStorage.setItem('argus_multi_broker_profit_v1', JSON.stringify(cleared));
              setMultiBrokerBillableTotalUsd(0);
            }
          } catch {}
          if (brokerProvider === 'ALPACA') {
            syncAlpacaPaperState();
          } else {
            invokeArgusBridge('GET_L2');
          }
        }
        localStorage.setItem('argus_license_cycle_start_ms', String(unlockedAtMs));
        setLicenseDaysLeft(Number(data.daysRemaining) || LICENSE_DURATION_DAYS);
        setBridgeError(null);
        if (!needsPersonalUseAcceptance) {
          setShowLicenseModal(false);
        }
        if (!silent) {
          setStatusMessage(`Cloud license verified for ${cleanEmail} (${data.daysRemaining || 7} days active).`);
        }
        return true;
      }
    } catch {
      // Ignore transient network errors during background polling
    }
    return false;
  }, [
    clientEmail,
    brokerProvider,
    isFeeExemptPaperOrDemo,
    settledHwmVal,
    sevenDaySettledProfitUsd,
    needsPersonalUseAcceptance,
    syncAlpacaPaperState,
    invokeArgusBridge
  ]);

  // Poll Firebase automatically on startup, every 15 minutes in background, and every 8s while modal/expired
  useEffect(() => {
    const cleanEmail = sanitizeEmailInput(clientEmail);
    if (!isValidClientEmail(cleanEmail)) return;

    checkCloudLicenseStatus(cleanEmail, true);

    const bgPollTimer = setInterval(() => {
      checkCloudLicenseStatus(cleanEmail, true);
    }, LICENSE_BG_POLL_MS);

    let activeModalTimer = null;
    if ((showLicenseModal || isLicenseExpired) && !effectiveLicenseRevoked) {
      activeModalTimer = setInterval(() => {
        checkCloudLicenseStatus(cleanEmail, false);
      }, 8000);
    }

    return () => {
      clearInterval(bgPollTimer);
      if (activeModalTimer) clearInterval(activeModalTimer);
    };
  }, [clientEmail, showLicenseModal, isLicenseExpired, effectiveLicenseRevoked, checkCloudLicenseStatus]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setVaultModalNotice(null);

    const cleanEmail = sanitizeEmailInput(clientEmail);
    if (isValidClientEmail(cleanEmail)) {
      localStorage.setItem('argus_client_email', cleanEmail);
      setClientEmail(cleanEmail);
    }

    if (!window.argus?.saveBrokerVault) {
      lastSavedVaultSelectionRef.current = {
        brokerProvider,
        brokerAccountMode
      };
      setShowSettingsModal(false);
      setStatusMessage('Client profile saved locally.');
      return;
    }

    const brokerName = getBrokerLabel(brokerProvider);
    const slotAlreadyConfigured =
      Boolean(vaultModeProfiles?.[brokerProvider]?.[brokerAccountMode]?.hasCredentials) ||
      brokerProvider === 'LOCAL_SIMULATION' ||
      (brokerProvider === 'KRAKEN_SPOT' && brokerAccountMode === 'PAPER');

    const credentials =
      brokerProvider === 'ALPACA'
        ? {
            apiKey: alpacaApiKey.replace(/[^a-zA-Z0-9_-]/g, '').trim().slice(0, 128),
            secretKey: alpacaSecretKey.trim()
          }
        : brokerProvider === 'KRAKEN_SPOT'
          ? {
              apiKey: krakenApiKey.replace(/[^a-zA-Z0-9+/=_-]/g, '').trim().slice(0, 160),
              secretKey: krakenSecretKey.replace(/[^a-zA-Z0-9+/=_-]/g, '').trim().slice(0, 256),
              quoteCurrency: krakenQuoteCurrency === 'USDC' ? 'USDC' : 'EUR'
            }
          : {
              login: mt5Login.replace(/[^0-9]/g, '').slice(0, 32),
              password: mt5Password,
              server: mt5Server.replace(/[\r\n\t<>'"`]/g, '').trim().slice(0, 128),
              terminalPath: mt5TerminalPath.replace(/[\r\n\t<>'"`]/g, '').trim().slice(0, 260)
            };

    const hasAnyFieldInput =
      brokerProvider === 'ALPACA'
        ? Boolean(credentials.apiKey || credentials.secretKey)
        : brokerProvider === 'KRAKEN_SPOT'
          ? Boolean(credentials.apiKey || credentials.secretKey || brokerAccountMode === 'PAPER')
          : brokerProvider === 'LOCAL_SIMULATION'
            ? true
            : Boolean(
                credentials.login ||
                credentials.password ||
                credentials.server ||
                credentials.terminalPath
              );

    try {
      let result = null;
      if (
        !hasAnyFieldInput &&
        slotAlreadyConfigured &&
        window.argus?.switchBrokerMode
      ) {
        result = await window.argus.switchBrokerMode({
          broker: brokerProvider,
          accountMode: brokerAccountMode
        });
      } else {
        result = await window.argus.saveBrokerVault({
          broker: brokerProvider,
          accountMode: brokerAccountMode,
          credentials
        });
      }

      if (!result?.success) {
        const errMsg =
          result?.error ||
          `Please enter valid ${brokerName} (${brokerAccountMode}) credentials before saving.`;
        setVaultModalNotice({ type: 'error', text: errMsg });
        setBrokerConnectionMessage(errMsg);
        setStatusMessage(errMsg);
        return;
      }

      if (result.modeProfiles) {
        setVaultModeProfiles(result.modeProfiles);
      }

      lastSavedVaultSelectionRef.current = {
        brokerProvider,
        brokerAccountMode
      };

      // Clear sensitive inputs after successful encryption and storage.
      setMt5Login('');
      setMt5Password('');
      setMt5TerminalPath('');
      setAlpacaApiKey('');
      setAlpacaSecretKey('');
      setKrakenApiKey('');
      setKrakenSecretKey('');

      // Blank allows the vault to retain an existing server on later saves.
      setMt5Server('');

      setVaultModalNotice(null);
      setArgusL2Data(null);
      setBridgeError(null);
      setShowSettingsModal(false);

      setStatusMessage(
        hasAnyFieldInput
          ? `${brokerName} credentials saved in the encrypted broker vault (${brokerAccountMode} slot).`
          : `Switched active Broker Vault profile to ${brokerName} (${brokerAccountMode}).`
      );

      syncAlpacaPaperState();
      invokeArgusBridge('GET_L2', argusSymbol, {
        broker: brokerProvider,
        accountMode: brokerAccountMode
      })
        .then((l2Res) => {
          if (l2Res?.success && !l2Res?.skipped) {
            setArgusL2Data(l2Res);
          }
        })
        .catch(() => {});
    } catch (error) {
      const errMsg = error?.message || 'Unexpected broker vault error.';
      setVaultModalNotice({ type: 'error', text: errMsg });
      setBrokerConnectionMessage(errMsg);
      setStatusMessage(errMsg);
    }
  };

  const handleTestBrokerConnection = async () => {
    if (isTestingBrokerConnection) return;

    if (!window.argus?.testBrokerConnection) {
      const unavailMsg = 'Broker connection test bridge is unavailable.';
      setVaultModalNotice({ type: 'error', text: unavailMsg });
      setBrokerConnectionMessage(unavailMsg);
      return;
    }

    const brokerLabel = getBrokerLabel(brokerProvider);
    const slotAlreadyConfigured = Boolean(
      vaultModeProfiles?.[brokerProvider]?.[brokerAccountMode]?.hasCredentials
    );

    if (brokerProvider !== 'LOCAL_SIMULATION') {
      if (brokerProvider === 'ALPACA') {
        const hasFullTyped = Boolean(alpacaApiKey.trim() && alpacaSecretKey.trim());
        const hasPartialTyped =
          Boolean(alpacaApiKey.trim() || alpacaSecretKey.trim()) && !hasFullTyped;
        if (hasPartialTyped || (!slotAlreadyConfigured && !hasFullTyped)) {
          const msg = `Enter both ${brokerLabel} (${brokerAccountMode}) API Key ID and Secret Key before testing.`;
          setVaultModalNotice({ type: 'error', text: msg });
          setBrokerConnectionMessage(msg);
          return;
        }
      } else if (brokerProvider === 'KRAKEN_SPOT') {
        const hasFullTyped = Boolean(krakenApiKey.trim() && krakenSecretKey.trim());
        const hasPartialTyped =
          Boolean(krakenApiKey.trim() || krakenSecretKey.trim()) && !hasFullTyped;
        if (
          hasPartialTyped ||
          (brokerAccountMode === 'REAL' && !slotAlreadyConfigured && !hasFullTyped)
        ) {
          const msg =
            brokerAccountMode === 'REAL'
              ? `Enter both ${brokerLabel} LIVE Trade-Only API Key and Private Key before testing.`
              : `Complete both Kraken API Key and Private Key fields (or leave both blank for Paper public feed).`;
          setVaultModalNotice({ type: 'error', text: msg });
          setBrokerConnectionMessage(msg);
          return;
        }
      } else {
        const cleanLogin = mt5Login.replace(/[^0-9]/g, '').trim();
        const hasFullTyped = Boolean(cleanLogin && mt5Password);
        const hasPartialTyped =
          Boolean(cleanLogin || mt5Password) && !hasFullTyped && !slotAlreadyConfigured;
        if (hasPartialTyped || (!slotAlreadyConfigured && !hasFullTyped)) {
          const msg = `Enter both ${brokerLabel} (${brokerAccountMode}) Account Login ID and Master Password before testing.`;
          setVaultModalNotice({ type: 'error', text: msg });
          setBrokerConnectionMessage(msg);
          return;
        }
      }
    }

    const hasUnsavedInputs =
      brokerProvider === 'ALPACA'
        ? Boolean(alpacaApiKey.trim() || alpacaSecretKey.trim())
        : brokerProvider === 'KRAKEN_SPOT'
          ? Boolean(
              (krakenApiKey.trim() && krakenSecretKey.trim()) ||
              brokerAccountMode === 'PAPER'
            )
          : brokerProvider === 'LOCAL_SIMULATION'
            ? true
            : Boolean(
                mt5Login.replace(/[^0-9]/g, '').trim() ||
                mt5Password ||
                (slotAlreadyConfigured && (mt5Server.trim() || mt5TerminalPath.trim()))
              );

    setIsTestingBrokerConnection(true);
    setVaultModalNotice({
      type: 'info',
      text: `Testing ${brokerLabel} (${brokerAccountMode}) connection...`
    });
    setBrokerConnectionMessage(
      `Testing saved ${brokerLabel} (${brokerAccountMode}) connection...`
    );
    setBrokerReconciliationReport(null);
    setBrokerAccountingReport(null);

    try {
      if (hasUnsavedInputs && window.argus?.saveBrokerVault) {
        const pendingCredentials =
          brokerProvider === 'ALPACA'
            ? {
                apiKey: alpacaApiKey.replace(/[^a-zA-Z0-9_-]/g, '').trim().slice(0, 128),
                secretKey: alpacaSecretKey.trim()
              }
            : brokerProvider === 'KRAKEN_SPOT'
              ? {
                  apiKey: krakenApiKey.replace(/[^a-zA-Z0-9+/=_-]/g, '').trim().slice(0, 160),
                  secretKey: krakenSecretKey.replace(/[^a-zA-Z0-9+/=_-]/g, '').trim().slice(0, 256),
                  quoteCurrency: krakenQuoteCurrency === 'USDC' ? 'USDC' : 'EUR'
                }
              : {
                  login: mt5Login.replace(/[^0-9]/g, '').slice(0, 32),
                  password: mt5Password,
                  server: mt5Server.replace(/[\r\n\t<>'"`]/g, '').trim().slice(0, 128),
                  terminalPath: mt5TerminalPath.replace(/[\r\n\t<>'"`]/g, '').trim().slice(0, 260)
                };

        const saveRes = await window.argus.saveBrokerVault({
          broker: brokerProvider,
          accountMode: brokerAccountMode,
          credentials: pendingCredentials
        });
        if (!saveRes?.success) {
          const saveErr =
            saveRes?.error || `Could not save ${brokerLabel} credentials before testing.`;
          setVaultModalNotice({ type: 'error', text: saveErr });
          setBrokerConnectionMessage(saveErr);
          return;
        }
        if (saveRes.modeProfiles) {
          setVaultModeProfiles(saveRes.modeProfiles);
        }
        lastSavedVaultSelectionRef.current = {
          brokerProvider,
          brokerAccountMode
        };
        setMt5Password('');
        setAlpacaSecretKey('');
        setKrakenSecretKey('');
      } else if (slotAlreadyConfigured && window.argus?.switchBrokerMode) {
        const switchRes = await window.argus.switchBrokerMode({
          broker: brokerProvider,
          accountMode: brokerAccountMode
        });
        if (switchRes?.modeProfiles) {
          setVaultModeProfiles(switchRes.modeProfiles);
        }
        lastSavedVaultSelectionRef.current = {
          brokerProvider,
          brokerAccountMode
        };
      }

      const result = await window.argus.testBrokerConnection({
        broker: brokerProvider,
        accountMode: brokerAccountMode
      });

      if (!result?.success) {
        const failMsg = result?.error || `${brokerLabel} connection test failed.`;
        setVaultModalNotice({ type: 'error', text: failMsg });
        setBrokerConnectionMessage(failMsg);
        return;
      }

      setArgusL2Data(null);
      setBridgeError(null);
      setBrokerReconciliationReport(
        result.orderReconciliation || {
          status: 'COMPLETE'
        }
      );
      setBrokerAccountingReport(result.brokerAccounting || null);
      if (Array.isArray(result.mt5Advisories)) {
        setMt5LiveAdvisories(result.mt5Advisories);
      }

      const account = result.account || {};
      if (result.account) {
        setArgusAccount((current) => ({
          ...current,
          ...account,
          balanceUsd: Number(account.balanceUsd ?? account.cash ?? current.balanceUsd),
          equityUsd: Number(account.equityUsd ?? account.equity ?? current.equityUsd),
          unrealizedPlUsd: Number(account.unrealizedPlUsd ?? current.unrealizedPlUsd),
          realizedPlUsd: Number(account.realizedPlUsd ?? current.realizedPlUsd ?? 0),
          weeklyNetProfitUsd: Number(account.weeklyNetProfitUsd ?? current.weeklyNetProfitUsd),
          wins: Number(account.wins ?? current.wins),
          losses: Number(account.losses ?? current.losses),
          totalClosed: Number(account.totalClosed ?? current.totalClosed),
          winRate: Number(account.winRate ?? current.winRate)
        }));
      }

      const positionCount =
        result.positionCount ?? account.positionCount ?? 0;
      const openOrderCount =
        result.openOrderCount ?? account.openOrderCount ?? 0;

      const verifiedMsg =
        `${brokerLabel} ${result.accountMode || brokerAccountMode} connection verified. ` +
        `Status: ${account.status || 'ACTIVE'} | ` +
        `Account: ${account.accountNumberMasked || 'Verified'} | ` +
        `Positions: ${positionCount} | ` +
        `Open Orders: ${openOrderCount}.`;

      setVaultModalNotice({ type: 'success', text: verifiedMsg });
      setBrokerConnectionMessage(verifiedMsg);
      setStatusMessage(verifiedMsg);

      invokeArgusBridge('GET_L2', argusSymbol, {
        broker: brokerProvider,
        accountMode: brokerAccountMode
      })
        .then((l2Res) => {
          if (l2Res?.success && !l2Res?.skipped) {
            setArgusL2Data(l2Res);
          }
        })
        .catch(() => {});
    } catch (error) {
      const errMsg =
        error?.message ||
        `Unexpected ${brokerLabel} connection-test error.`;
      setVaultModalNotice({ type: 'error', text: errMsg });
      setBrokerConnectionMessage(errMsg);
    } finally {
      setIsTestingBrokerConnection(false);
    }
  };

  const handleClearBrokerProfile = async () => {
    const brokerToClear = brokerProvider;
    const modeToClear = brokerAccountMode;
    const brokerName = getBrokerLabel(brokerToClear);

    if (
      !window.confirm(
        `Permanently clear the saved ${brokerName} (${modeToClear}) credentials from this device?`
      )
    ) {
      return;
    }

    if (!window.argus?.clearBrokerVault) {
      setStatusMessage('Secure broker vault clear bridge is unavailable.');
      return;
    }

    try {
      const result = await window.argus.clearBrokerVault({
        broker: brokerToClear,
        accountMode: modeToClear
      });

      if (!result?.success) {
        setStatusMessage(
          result?.error || `Could not clear the ${brokerName} (${modeToClear}) profile.`
        );
        return;
      }

      if (result.modeProfiles) {
        setVaultModeProfiles(result.modeProfiles);
      }

      setMt5Login('');
      setMt5Password('');
      setMt5Server('');
      setMt5TerminalPath('');
      setAlpacaApiKey('');
      setAlpacaSecretKey('');
      setKrakenApiKey('');
      setKrakenSecretKey('');

      setShowSettingsModal(false);

      const nextBrk =
        result.activeBroker && BROKER_LABELS[result.activeBroker]
          ? result.activeBroker
          : brokerProvider;
      const nextMd =
        result.accountMode === 'PAPER' || result.accountMode === 'REAL'
          ? result.accountMode
          : 'PAPER';
      lastSavedVaultSelectionRef.current = {
        brokerProvider: nextBrk,
        brokerAccountMode: nextMd
      };
      setBrokerProvider(nextBrk);
      setBrokerAccountMode(nextMd);
      setArgusL2Data(null);
      setVaultModalNotice(null);

      setStatusMessage(
        `${brokerName} (${modeToClear}) slot cleared.`
      );
    } catch (error) {
      setStatusMessage(
        error?.message || `Unexpected error clearing ${brokerName}.`
      );
    }
  };

  const handleStripeCheckout = async () => {
    if (effectiveLicenseRevoked) {
      setShowLicenseModal(true);
      setBridgeError(
        `License Revoked: ${revokedReason || 'Terms of Service violation.'} Contact aetheltech@gmail.com.`
      );
      return;
    }

    if (needsPersonalUseAcceptance) {
      setShowLicenseModal(true);
      setStatusMessage(
        'Please confirm the Personal-Use Single-Account License Terms before proceeding to Stripe.'
      );
      return;
    }

    if (isFeeExemptPaperOrDemo) {
      setBridgeError(null);
      setStatusMessage(
        'Demo & Paper accounts are 100% free (€0.00 Due) and never require fee settlement.'
      );
      return;
    }

    if (platformFeeDueEur < 1.0) {
      setBridgeError(null);
      setStatusMessage(
        'No performance fee is currently due (€0.00 above High-Water Mark).'
      );
      return;
    }

    const cleanEmail = sanitizeEmailInput(clientEmail);
    if (!isValidClientEmail(cleanEmail)) {
      setShowLicenseModal(true);
      setStatusMessage('Please enter a valid licensed client email to generate your weekly invoice.');
      return;
    }

    localStorage.setItem('argus_client_email', cleanEmail);
    setClientEmail(cleanEmail);
    setIsCheckoutLoading(true);
    setBridgeError(null);

    const checkoutFeeCentsEur = Math.round(platformFeeDueEur * 100);
    const checkoutProfitUsd = Number(effectiveWeeklyProfitUsd.toFixed(2));

    setStatusMessage(
      `Generating locked 15% performance fee checkout session (€${(checkoutFeeCentsEur / 100).toFixed(2)})...`
    );

    try {
      let data = null;
      if (window.argus?.createStripeCheckoutSession) {
        data = await window.argus.createStripeCheckoutSession({
          clientEmail: cleanEmail,
          weeklyProfitUsd: checkoutProfitUsd,
          feeCentsEur: checkoutFeeCentsEur
        });
      } else {
        const response = await fetch(ARGUS_CHECKOUT_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientEmail: cleanEmail,
            weeklyProfitUsd: checkoutProfitUsd,
            feeCentsEur: checkoutFeeCentsEur
          })
        });
        data = await response.json();
      }

      if (!data?.success || !data?.checkoutUrl) {
        throw new Error(data?.error || 'Could not generate Stripe checkout session.');
      }

      if (!window.argus?.openStripeCheckout) {
        setStatusMessage('Secure checkout bridge unavailable.');
        return;
      }

      const result = await window.argus.openStripeCheckout(data.checkoutUrl);
      if (!result?.success) {
        setBridgeError(result?.error || 'Could not open Stripe checkout.');
        setStatusMessage(result?.error || 'Could not open Stripe checkout.');
      } else {
        setShowLicenseModal(true);
        setStatusMessage('Stripe checkout opened in your browser. Complete payment to auto-unlock ARGUS TRADING PLATFORM.');
      }
    } catch (e) {
      const errMsg = e?.message || 'Could not open Stripe checkout.';
      setBridgeError(`Stripe Checkout Error: ${errMsg}`);
      setStatusMessage(errMsg);
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  const getTradingViewChartUrl = (sym) => {
    const clean = ASSET_BASKET.includes(sym) ? sym : 'BTC/USD';
    const tvMap = {
      'BTC/USD': 'COINBASE:BTCUSD',
      'ETH/USD': 'COINBASE:ETHUSD',
      'SOL/USD': 'COINBASE:SOLUSD',
      'BNB/USD': 'KRAKEN:BNBUSD',
      'XRP/USD': 'KRAKEN:XRPUSD',
      'DOGE/USD': 'COINBASE:DOGEUSD',
      'AVAX/USD': 'COINBASE:AVAXUSD',
      'LINK/USD': 'COINBASE:LINKUSD',
      'SUI/USD': 'COINBASE:SUIUSD',
      'ADA/USD': 'COINBASE:ADAUSD',
      'AAVE/USD': 'COINBASE:AAVEUSD',
      'NEAR/USD': 'COINBASE:NEARUSD',
      'TON/USD': 'KRAKEN:TONUSD',
      'XAU/USD': 'OANDA:XAUUSD',
      'XAG/USD': 'OANDA:XAGUSD',
      'WTI/USD': 'TVC:USOIL',
      'EUR/USD': 'FX:EURUSD',
      'GBP/USD': 'FX:GBPUSD',
      'USD/JPY': 'FX:USDJPY',
      'USD/CHF': 'FX:USDCHF',
      'AUD/USD': 'FX:AUDUSD',
      'NZD/USD': 'FX:NZDUSD',
      'SPY': 'AMEX:SPY',
      'QQQ': 'NASDAQ:QQQ',
      'NVDA': 'NASDAQ:NVDA',
      'TSLA': 'NASDAQ:TSLA',
      'AAPL': 'NASDAQ:AAPL'
    };
    const studyCodeMap = {
      RSI: 'RSI@tv-basicstudies',
      EMA: 'MAExp@tv-basicstudies',
      MACD: 'MACD@tv-basicstudies',
      BB: 'BB@tv-basicstudies',
      VWAP: 'VWAP@tv-basicstudies',
      ICHIMOKU: 'IchimokuCloud@tv-basicstudies',
      STOCH: 'StochasticRSI@tv-basicstudies'
    };
    const activeStudies = (tvIndicators.length ? tvIndicators : ['RSI', 'EMA'])
      .map((k) => studyCodeMap[k])
      .filter(Boolean)
      .join('%1F');
    const tvSymbol = tvMap[clean] || 'COINBASE:BTCUSD';
    return `https://s.tradingview.com/widgetembed/?frameElementId=tradingview_argus&symbol=${encodeURIComponent(
      tvSymbol
    )}&interval=5&hidesidetoolbar=0&symboledit=1&saveimage=0&toolbarbg=09090b&studies=${encodeURIComponent(
      activeStudies
    ).replace(/%251F/g, '%1F')}&theme=dark&style=1&timezone=Europe%2FAthens&withdateranges=1&showpopupbutton=0`;
  };

  return (
    <div
      data-solid="true"
      className={`flex ${embedded ? 'h-full w-full' : 'h-screen w-screen'} bg-zinc-950 text-zinc-100 select-text overflow-hidden font-sans relative z-[200]`}
    >
      <div className="flex-1 p-5 bg-zinc-900/20 relative flex flex-col overflow-hidden">
        
        {/* HEADER & LICENSE STATUS BAR */}
        <div className="flex items-start justify-between mb-3 border-b border-zinc-800 pb-3 shrink-0 pr-10">
          <div className="flex items-start gap-3.5">
            <div className="p-1 rounded-xl bg-black border border-cyan-500/40 shadow-[0_0_15px_rgba(34,211,238,0.3)] flex items-center justify-center overflow-hidden h-10 w-28">
              {/* Custom ARGUS Reactor Logo */}
              <img src="./nexus-icon.ico" alt="ARGUS Logo" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-black uppercase tracking-widest text-cyan-400 flex items-center gap-2">
                  ARGUS TRADING PLATFORM <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">v{ARGUS_APP_VERSION} · Made by Aetheltech</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setShowLicenseModal(true)}
                  className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 transition-colors"
                  title="Manage Client License & Billing Email"
                >
                  {isFounderAdmin
                    ? `FOUNDER ADMIN (UNLIMITED) · ${clientEmail}`
                    : effectiveLicenseRevoked
                      ? `LICENSE REVOKED · ${clientEmail || 'SUSPENDED'}`
                      : isFeeExemptPaperOrDemo
                        ? `DEMO / PAPER MODE (FREE UNLIMITED) · ${clientEmail || 'UNBOUND'}`
                        : !hasBillableFeeDue
                          ? `LIVE LICENSE ACTIVE (€0.00 DUE) · ${clientEmail || 'UNBOUND'}`
                          : `LICENSE: ${licenseDaysLeft} DAYS REMAINING ${clientEmail ? `· ${clientEmail}` : '· UNBOUND'}`}
                </button>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 flex items-center gap-1">
                  <Globe size={11} />{' '}
                  {argusL2Data?.source ||
                    (isAlpacaPaper
                      ? 'ALPACA PAPER'
                      : isAlpacaBroker
                        ? 'ALPACA LIVE'
                        : isKrakenBroker
                          ? `KRAKEN SPOT (${activeKrakenQuote})`
                          : isMt5Broker
                            ? getBrokerLabel(brokerProvider).toUpperCase()
                            : 'LOCAL SANDBOX')}
                </span>
                <span
                  className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 flex items-center gap-1.5"
                  title="5-Node Recon Council (Veronica ML, Friday, Edith, Karen, Ultron) operating silently in background"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  5-NODE COUNCIL: {argusL2Data?.macroRegime || 'ACTIVE'}
                </span>
              </div>
              <p className="text-zinc-400 text-[10px] font-mono mt-1">
                STATUS: <span className="text-cyan-300">{statusMessage}</span>
              </p>

              {brokerConnectionMessage && (
                <p className="text-zinc-400 text-[10px] font-mono mt-1">
                  BROKER TEST: <span className="text-emerald-300">{brokerConnectionMessage}</span>
                </p>
              )}

              {brokerReconciliationReport && (
                <div className="mt-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-[10px] font-mono space-y-1">
                  <div className="font-bold text-zinc-200">
                    ORDER RECONCILIATION:{' '}
                    <span
                      className={
                        brokerReconciliationReport.status === 'COMPLETE'
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {brokerReconciliationReport.status || 'UNKNOWN'}
                    </span>
                  </div>

                  {brokerReconciliationReport.status === 'REPORT_MISSING' ? (
                    <p className="text-amber-300">
                      The engine did not return a reconciliation report.
                      Check that the rebuilt engine is being used.
                    </p>
                  ) : (
                    <>
                      <div className="text-zinc-400">
                        Local non-terminal orders:{' '}
                        {brokerReconciliationReport.localNonTerminalOrderCount ?? '—'}
                      </div>

                      <div className="text-zinc-400">
                        Matched in broker snapshots:{' '}
                        {brokerReconciliationReport.brokerSnapshotMatchedCount ?? '—'}
                      </div>

                      <div className="text-zinc-400">
                        Individual lookups attempted:{' '}
                        {brokerReconciliationReport.individualLookupAttemptCount ?? '—'}
                      </div>

                      <div className="text-zinc-400">
                        Individual lookups succeeded:{' '}
                        {brokerReconciliationReport.individualLookupSuccessCount ?? '—'}
                      </div>

                      <div className="text-zinc-400">
                        Non-terminal orders remaining:{' '}
                        {brokerReconciliationReport.remainingNonTerminalOrderCount ?? '—'}
                      </div>

                      {Array.isArray(
                        brokerReconciliationReport.individualLookupWarnings
                      ) &&
                        brokerReconciliationReport.individualLookupWarnings.length > 0 && (
                          <div className="pt-2 text-amber-300 space-y-1">
                            <div className="font-bold">LOOKUP WARNINGS</div>

                            {brokerReconciliationReport.individualLookupWarnings.map(
                              (item, index) => (
                                <div key={`${item.clientOrderId || 'warning'}-${index}`}>
                                  {item.clientOrderId
                                    ? `${item.clientOrderId}: `
                                    : ''}
                                  {item.warning || 'Lookup failed.'}
                                </div>
                              )
                            )}
                          </div>
                        )}
                    </>
                  )}
                </div>
              )}

              {brokerAccountingReport && (
                <details className="mt-2 rounded-lg border border-amber-500/30 bg-zinc-950/70 p-3 text-[10px] font-mono">
                  <summary className="cursor-pointer font-bold text-amber-300">
                    BROKER ACCOUNTING AUDIT · {brokerAccountingReport.accountingStatus || 'STATUS UNKNOWN'}
                  </summary>
                  <div className="mt-2 space-y-1 text-zinc-300">
                    <div>Autopilot orders with broker fills: {brokerAccountingReport.ordersWithBrokerFills ?? '—'} / {brokerAccountingReport.autopilotOrderCount ?? '—'}</div>
                    <div>Gross price-movement P/L: {brokerAccountingReport.grossPriceMovementPnlUsd != null ? `$${brokerAccountingReport.grossPriceMovementPnlUsd}` : 'Unavailable'}</div>
                    <div>Cash-flow P/L before separate USD fees: {brokerAccountingReport.cashFlowPnlBeforeSeparateUsdFeesUsd != null ? `$${brokerAccountingReport.cashFlowPnlBeforeSeparateUsdFeesUsd}` : 'Unavailable'}</div>
                    <div>BUY base-fee matches: {brokerAccountingReport.buyFeeMatchCount ?? '—'} / {brokerAccountingReport.buyFeeExpectedCount ?? '—'} (inferred, not order-linked)</div>
                    <div>
                      Unattributed USD CFEE: {brokerAccountingReport.unattributedUsdCfeeActivityCount ?? '—'} record(s), {brokerAccountingReport.unattributedUsdCfeeTotalUsd != null ? `USD ${brokerAccountingReport.unattributedUsdCfeeTotalUsd}` : 'value unavailable'}
                    </div>

                    {brokerAccountingReport.feeActivityDateWindow && (
                      <div className="text-zinc-400">
                        Candidate date window: {brokerAccountingReport.feeActivityDateWindow.fromDate} through {brokerAccountingReport.feeActivityDateWindow.throughDate}
                      </div>
                    )}

                    {Array.isArray(brokerAccountingReport.unattributedUsdCfeeDateSummary) && (
                      <div className="mt-1 rounded border border-zinc-800 p-2">
                        <div className="mb-1 font-bold text-zinc-200">
                          Unattributed fees by date
                        </div>

                        {brokerAccountingReport.unattributedUsdCfeeDateSummary.map((item) => (
                          <div
                            key={item.date}
                            className="flex flex-wrap justify-between gap-x-3 text-zinc-400"
                          >
                            <span>{item.date}</span>
                            <span>
                              {item.count} record(s) · USD {item.netAmountUsd}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {Array.isArray(brokerAccountingReport.unattributedUsdCfeeDetails) &&
                      brokerAccountingReport.unattributedUsdCfeeDetails.length > 0 && (
                        <details className="mt-2 rounded border border-zinc-800 p-2">
                          <summary className="cursor-pointer font-bold text-cyan-300">
                            Inspect individual fee records
                          </summary>

                          <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
                            {brokerAccountingReport.unattributedUsdCfeeDetails.map((fee, index) => (
                              <div
                                key={`${fee.activityId || 'fee'}-${index}`}
                                className="break-words border-b border-zinc-800 pb-2"
                              >
                                <div className="text-zinc-200">
                                  {fee.date} · USD {fee.netAmountUsd}
                                </div>

                                <div className="text-zinc-400">
                                  {fee.description || 'No description'}
                                </div>

                                <div className="text-zinc-500">
                                  Activity ID: {fee.activityId || '—'}
                                  {' · '}
                                  Order ID: {fee.orderId || 'Not provided'}
                                </div>

                                <div className="text-zinc-500">
                                  Symbol: {fee.symbol || 'Not provided'}
                                  {' · '}
                                  Quantity: {fee.quantity ?? '—'}
                                  {' · '}
                                  Reference price: {fee.priceUsd ?? '—'}
                                </div>
                              </div>
                            ))}
                          </div>

                          {brokerAccountingReport.unattributedUsdCfeeDetailsTruncated && (
                            <div className="mt-2 text-amber-300">
                              Showing the first 100 records. The aggregate includes all matching records.
                            </div>
                          )}
                        </details>
                      )}
                    <div className="pt-1 font-bold text-amber-300">Net realized P/L: NOT VERIFIED</div>
                    <div className="text-zinc-500">USD-denominated fee activities are not assigned to ARGUS without defensible attribution.</div>
                    {Array.isArray(brokerAccountingReport.warnings) && brokerAccountingReport.warnings.length > 0 && (
                      <ul className="mt-1 space-y-1 text-amber-200">
                        {brokerAccountingReport.warnings.slice(0, 4).map((warning, index) => (
                          <li key={`${index}-${warning}`} className="break-words">• {warning}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {appUpdateInfo?.updateAvailable && (
              <button
                type="button"
                onClick={() => {
                  const portalHref =
                    appUpdateInfo.downloadUrl || 'https://aetheltech-lab.github.io/Aetheltech_Portal/';
                  if (window.argus?.openAdvisoryUrl) {
                    window.argus.openAdvisoryUrl(portalHref);
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400 text-amber-300 text-[9px] font-mono font-black uppercase flex items-center gap-1 animate-pulse"
                title="New Nexus AI update available on the Aetheltech Portal"
              >
                <ExternalLink size={12} /> Nexus AI Update
              </button>
            )}

            <button
              onClick={() => {
                if (isAlpacaBroker) {
                  syncAlpacaPaperState();
                } else {
                  invokeArgusBridge('GET_L2');
                }
              }}
              disabled={isSyncing}
              className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 transition-all flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase"
              title="Force Sync Telemetry"
            >
              <RefreshCw size={14} className={isSyncing ? 'animate-spin text-cyan-400' : ''} /> Sync
            </button>

            <button
              type="button"
              onClick={async () => {
                if (window.argus?.openNewWindow) {
                  const res = await window.argus.openNewWindow();
                  if (res?.success) {
                    setStatusMessage('Opened a new independent ARGUS window for multi-broker trading.');
                  }
                }
              }}
              className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-purple-500/40 text-purple-300 transition-all flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase"
              title="Open a second or third ARGUS Window to trade another Broker simultaneously under the same license email"
            >
              + New Window
            </button>

            <div className="flex items-center rounded-lg border border-zinc-700 bg-zinc-900 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setJarvisAlertsEnabled((prev) => {
                    const next = !prev;
                    try {
                      localStorage.setItem('argus_jarvis_alerts_enabled', next ? 'true' : 'false');
                    } catch {}
                    setStatusMessage(
                      next
                        ? 'J.A.R.V.I.S. voice & bell alerts enabled for new ARGUS positions.'
                        : 'J.A.R.V.I.S. voice & bell alerts muted.'
                    );
                    return next;
                  });
                }}
                className={`px-2.5 py-2 transition-all flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase ${
                  jarvisAlertsEnabled
                    ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400'
                }`}
                title="Toggle J.A.R.V.I.S. bell chime & voice alert when ARGUS opens a position"
              >
                {jarvisAlertsEnabled ? <Volume2 size={14} className="text-cyan-400" /> : <VolumeX size={14} className="text-zinc-500" />}
                {jarvisAlertsEnabled ? 'J.A.R.V.I.S. Voice: ON' : 'Voice Muted'}
              </button>
              <button
                type="button"
                onClick={() => {
                  playArgusPositionBell();
                  const sampleText = buildJarvisPositionAnnouncement(
                    [{ symbol: argusSymbol || 'BTC/USD', side: 'BUY' }],
                    nexus?.userProfile?.title
                  );
                  setTimeout(() => {
                    speakJarvisAnnouncement(sampleText, nexus);
                  }, 480);
                  setStatusMessage(`Tested J.A.R.V.I.S. bell & voice alert: "${sampleText}"`);
                }}
                className="px-2 py-2 border-l border-zinc-700 bg-zinc-950 hover:bg-zinc-800 text-[9px] font-mono font-bold uppercase text-cyan-200 transition-colors"
                title="Test J.A.R.V.I.S. bell chime and voice confirmation"
              >
                Test
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowGuardModal(true)}
              className={`p-2 rounded-lg border transition-all flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase ${
                guardConfig.enabled && guardStatus?.locked
                  ? 'bg-red-950/80 hover:bg-red-900/80 border-red-500 text-red-200 animate-pulse'
                  : guardConfig.enabled && (guardStatus?.preTradeRoomBlocked || guardStatus?.requestCapReached)
                    ? 'bg-amber-950/70 hover:bg-amber-900/70 border-amber-500/60 text-amber-200'
                    : guardConfig.enabled
                      ? 'bg-emerald-950/60 hover:bg-emerald-900/60 border-emerald-500/50 text-emerald-300'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300'
              }`}
              title={`Compliance & Prop Firm Equity Guard for ${getBrokerLabel(brokerProvider)} (${brokerAccountMode})`}
            >
              <Shield size={14} />
              {guardConfig.enabled && guardStatus?.locked
                ? 'Guard Locked'
                : guardConfig.enabled
                  ? `Guard · DD -${Number(guardStatus?.dailyLossUsedPct || 0).toFixed(2)}%`
                  : 'Prop Guard'}
            </button>

            <button
              onClick={() => {
                setVaultModalNotice(null);
                setShowSettingsModal(true);
              }}
              className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-cyan-400 transition-all flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase"
            >
              <Settings size={14} /> Broker Vault
            </button>

            <div className="bg-black border border-emerald-500/40 px-3.5 py-1.5 rounded-lg flex flex-col items-end font-mono">
              <span className="text-[8px] font-black uppercase tracking-widest text-emerald-400">
                {isFeeExemptPaperOrDemo
                  ? '15% Performance Fee (Demo/Paper Exempt)'
                  : '15% Performance Fee (7D Real HWM)'}
              </span>
              <span className="text-xs font-black text-emerald-300">
                {isFeeExemptPaperOrDemo
                  ? '€0.00 Due (Demo/Paper Exempt)'
                  : `€${platformFeeDueEur.toFixed(2)} Due ($${platformFeeDueUsd.toFixed(2)})`}
              </span>
              <span className="text-[8px] text-zinc-400">
                {isFeeExemptPaperOrDemo
                  ? `Closed 7D: ${rawWeeklyProfitUsd >= 0 ? '+' : '-'}${acctCcySymbol}${Math.abs(rawWeeklyProfitUsd).toFixed(2)} · 0% Demo Fee`
                  : `Billable > HWM: ${acctCcySymbol}${effectiveWeeklyProfitUsd.toFixed(2)} · Clear: ${acctCcySymbol}${clientClearProfit85Usd.toFixed(2)}`}
              </span>
            </div>

            <button
              onClick={() => {
                const clean = String(clientEmail || '').trim().toLowerCase();
                if (!clean || !clean.includes('@')) {
                  setShowLicenseModal(true);
                  setStatusMessage('Please enter your licensed client email first.');
                } else {
                  handleStripeCheckout();
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg font-black tracking-widest uppercase text-[10px] bg-cyan-500 hover:bg-cyan-400 text-black transition-all shadow-[0_0_15px_rgba(34,211,238,0.4)] cursor-pointer"
            >
              <ExternalLink size={13} /> PAY
            </button>
          </div>
        </div>

        {/* REMOTE LICENSE REVOCATION BANNER */}
        {effectiveLicenseRevoked && (
          <div className="mb-2.5 px-3.5 py-2.5 rounded-lg border-2 border-red-500 bg-red-950/90 text-red-100 text-xs font-mono flex items-center justify-between shrink-0 shadow-[0_0_20px_rgba(239,68,68,0.35)]">
            <span className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-400 shrink-0" />
              <span>
                <strong>LICENSE REVOKED:</strong> {revokedReason || 'License revoked for Terms of Service violation.'}{' '}
                All trading (Live, Paper, Demo &amp; Sandbox) is suspended. Contact{' '}
                <strong className="underline">aetheltech@gmail.com</strong>.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowLicenseModal(true)}
              className="px-3 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-black uppercase shrink-0 ml-2"
            >
              View Notice
            </button>
          </div>
        )}

        {/* LICENSE EXPIRATION / WARNING BANNER */}
        {(isLicenseExpiringSoon || isLicenseExpired) && (
          <div
            className={`mb-2.5 px-3.5 py-2 rounded-lg border text-xs font-mono flex items-center justify-between shrink-0 ${
              isLicenseExpired
                ? 'bg-red-950/80 border-red-500 text-red-200'
                : 'bg-amber-950/60 border-amber-500/60 text-amber-200'
            }`}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle size={14} className={isLicenseExpired ? 'text-red-400' : 'text-amber-400'} />
              {isLicenseExpired
                ? 'LICENSE EXPIRED (0 DAYS LEFT): Automatic trading is halted. Settle your weekly 15% fee to resume operations.'
                : `LICENSE WARNING (${licenseDaysLeft} DAY${licenseDaysLeft === 1 ? '' : 'S'} LEFT): Please settle your weekly 15% performance fee before the counter expires to avoid trading interruption.`}
            </span>
            <button
              onClick={handleStripeCheckout}
              className="px-3 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-black text-[10px] font-black uppercase"
            >
              PAY NOW
            </button>
          </div>
        )}

        {/* ERROR BANNER */}
        {bridgeError && (
          <div className="mb-2.5 px-3.5 py-2 rounded-lg bg-red-950/60 border border-red-500/50 text-red-200 text-xs font-mono flex items-center justify-between shrink-0">
            <span className="flex items-center gap-2">
              <AlertTriangle size={14} className="text-red-400" /> {bridgeError}
            </span>
            <button
              onClick={() => {
                if (isAlpacaBroker) {
                  syncAlpacaPaperState();
                } else {
                  invokeArgusBridge('GET_L2');
                }
              }}
              className="px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 text-[10px] font-bold uppercase"
            >
              Retry
            </button>
          </div>
        )}

        {guardConfig.enabled && (guardStatus?.locked || guardStatus?.preTradeRoomBlocked || guardStatus?.requestCapReached) && (
          <div
            className={`mb-2.5 px-3.5 py-2 rounded-lg border text-[10px] font-mono flex items-center justify-between gap-3 shrink-0 ${
              guardStatus?.locked
                ? 'bg-red-950/70 border-red-500 text-red-100'
                : 'bg-amber-950/50 border-amber-500/60 text-amber-100'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Shield size={14} className={guardStatus?.locked ? 'text-red-400 shrink-0' : 'text-amber-400 shrink-0'} />
              <span className="truncate">
                {guardStatus?.blockReason || `Compliance & Prop Guard active (${guardStatus?.status}).`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowGuardModal(true)}
                className="px-2.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-600 text-zinc-200 text-[9px] font-bold uppercase"
              >
                Guard Settings
              </button>
              {guardStatus?.locked && (
                <button
                  type="button"
                  onClick={() => handleResetGuardLock(false)}
                  className="px-2.5 py-1 rounded bg-red-500/30 hover:bg-red-500/50 border border-red-400 text-white text-[9px] font-black uppercase"
                >
                  Unlock
                </button>
              )}
            </div>
          </div>
        )}

        {autopilotWarnings.length > 0 && (
          <div className="mb-2.5 px-3.5 py-2 rounded-lg bg-amber-950/40 border border-amber-500/40 text-amber-100 text-[10px] font-mono shrink-0">
            <div className="font-black uppercase tracking-wider text-amber-300 mb-1">
              Autopilot warnings · {autopilotWarnings.length}
            </div>
            <ul className="space-y-1">
              {autopilotWarnings.slice(0, 4).map((warning, index) => (
                <li key={`${index}-${warning}`} className="break-words">• {warning}</li>
              ))}
            </ul>
            {autopilotWarnings.length > 4 && (
              <div className="mt-1 text-amber-400">
                +{autopilotWarnings.length - 4} additional warning(s)
              </div>
            )}
          </div>
        )}

        {/* 5-CARD ACCOUNT, DAILY (24H) & 7-DAY WEEKLY TELEMETRY STRIP */}
        <div className="grid grid-cols-5 gap-2.5 mb-3 shrink-0 font-mono">
          {/* CARD 1: ACCOUNT EQUITY & R-MULTIPLE / TRAIL SL EXIT */}
          <div className="bg-black border border-zinc-800 p-2.5 rounded-xl shadow-inner flex flex-col justify-between">
            <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-zinc-500">
              <span>
                Account Equity ({isAlpacaReal ? 'Alpaca Live' : isAlpacaPaper ? 'Alpaca Paper' : isRealMode ? `${getBrokerLabel(brokerProvider)} Live` : isMt5Broker ? `${getBrokerLabel(brokerProvider)} Demo` : 'Local Sim'})
              </span>
              <span className="text-cyan-400">Bal: {acctCcySymbol}{Number(argusAccount.balanceUsd).toLocaleString()}</span>
            </div>
            <div className="text-base font-black text-white mt-0.5">
              {acctCcySymbol}{Number(argusAccount.equityUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="flex items-center justify-between text-[8px] text-zinc-400">
              <span>
                Open P&amp;L:{' '}
                <strong className={argusAccount.unrealizedPlUsd >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {argusAccount.unrealizedPlUsd >= 0 ? '+' : '-'}{acctCcySymbol}{Math.abs(Number(argusAccount.unrealizedPlUsd)).toFixed(2)}
                </strong>
              </span>
              <span className="text-cyan-300" title="Reversal Harvest requires >= +0.50R; smaller gains tighten hardware Trailing SL to breakeven+costs">
                Exit: &gt;= +0.50R / Trail SL
              </span>
            </div>
          </div>

          {/* CARD 2: DAILY (1D) / WEEKLY (7D) / MONTHLY (30D) WIN-RATE & P/L TRACKER */}
          <div className="bg-black border border-cyan-500/30 p-2.5 rounded-xl shadow-inner flex flex-col justify-between">
            <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-cyan-400">
              <span>
                {winRateTimeframe === '1D'
                  ? 'Daily (24h)'
                  : winRateTimeframe === '7D'
                    ? 'Weekly (7D)'
                    : 'Monthly (30D)'}{' '}
                Win Rate
              </span>
              <div className="flex items-center gap-0.5">
                {['1D', '7D', '30D'].map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setWinRateTimeframe(tf)}
                    className={`px-1 py-0.2 rounded text-[7px] font-black border ${
                      winRateTimeframe === tf
                        ? 'bg-cyan-500 text-black border-cyan-300'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>
            {(() => {
              const tfProfit =
                winRateTimeframe === '1D'
                  ? dailyNetProfitUsd
                  : winRateTimeframe === '7D'
                    ? rawWeeklyProfitUsd
                    : Number(argusAccount.monthlyNetProfitUsd ?? rawWeeklyProfitUsd);
              const tfWins =
                winRateTimeframe === '1D'
                  ? dailyWins
                  : winRateTimeframe === '7D'
                    ? Number(argusAccount.weeklyWins7d ?? argusAccount.wins ?? 0)
                    : Number(argusAccount.monthlyWins ?? argusAccount.wins ?? 0);
              const tfLosses =
                winRateTimeframe === '1D'
                  ? dailyLosses
                  : winRateTimeframe === '7D'
                    ? Number(argusAccount.weeklyLosses7d ?? argusAccount.losses ?? 0)
                    : Number(argusAccount.monthlyLosses ?? argusAccount.losses ?? 0);
              const tfWinRate =
                winRateTimeframe === '1D'
                  ? dailyWinRate
                  : winRateTimeframe === '7D'
                    ? Number(argusAccount.weeklyWinRate7d ?? argusAccount.winRate ?? 0)
                    : Number(argusAccount.monthlyWinRate ?? argusAccount.winRate ?? 0);
              return (
                <>
                  <div className={`text-base font-black mt-0.5 ${tfProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {tfProfit >= 0 ? '+' : '-'}{acctCcySymbol}{Math.abs(tfProfit).toFixed(2)}
                  </div>
                  <div className="flex items-center justify-between text-[8px] text-zinc-400">
                    <span>
                      Win: <strong className="text-white">{tfWinRate}%</strong> ({tfWins}W/{tfLosses}L)
                    </span>
                    <span className="text-amber-300">{tfWins + tfLosses} Trades</span>
                  </div>
                </>
              );
            })()}
          </div>

          {/* CARD 3: 7-DAY TOTAL DAILY PROFIT, 15% EXTRACTION & 85% CLEAR PROFIT */}
          <div className="bg-black border border-emerald-500/30 p-2.5 rounded-xl shadow-inner flex flex-col justify-between">
            <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-emerald-400">
              <span>7-Day Total Profit</span>
              <span className="text-zinc-400">
                {argusAccount.winRate ?? 0}% ({argusAccount.wins ?? 0}W/{argusAccount.losses ?? 0}L)
              </span>
            </div>
            <div className="flex items-baseline justify-between mt-0.5">
              <span className={`text-base font-black ${effectiveWeeklyProfitUsd > 0 || rawWeeklyProfitUsd >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {effectiveWeeklyProfitUsd > 0
                  ? `+${acctCcySymbol}${effectiveWeeklyProfitUsd.toFixed(2)}`
                  : `${rawWeeklyProfitUsd >= 0 ? '+' : '-'}${acctCcySymbol}${Math.abs(rawWeeklyProfitUsd).toFixed(2)}`}
              </span>
              <span className="text-[8px] text-amber-300 font-bold">
                {isFeeExemptPaperOrDemo ? 'Fee: €0.00 (Demo)' : `15% Fee: -${acctCcySymbol}${platformFeeDueUsd.toFixed(2)}`}
              </span>
            </div>
            <div className="flex items-center justify-between text-[8px] text-zinc-300">
              <span>
                {isFeeExemptPaperOrDemo ? (
                  <>Net (100%): <strong className="text-emerald-300">{rawWeeklyProfitUsd >= 0 ? '+' : '-'}{acctCcySymbol}{Math.abs(rawWeeklyProfitUsd).toFixed(2)}</strong></>
                ) : (
                  <>Clear (85%): <strong className="text-emerald-300">+{acctCcySymbol}{clientClearProfit85Usd.toFixed(2)}</strong></>
                )}
              </span>
              <span className="text-zinc-500">Settled: {rawWeeklyProfitUsd >= 0 ? '+' : '-'}{acctCcySymbol}{Math.abs(rawWeeklyProfitUsd).toFixed(2)}</span>
            </div>
          </div>

          {/* CARD 4: ACTIVE POSITIONS (3 CRYPTO + 3 STOCKS/FX/GOLD = 6 TOTAL + ISOLATED ALTCOIN POOL) */}
          <div className="bg-black border border-zinc-800 p-2.5 rounded-xl shadow-inner flex flex-col justify-between">
            <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-zinc-500">
              <span>Active Pools (3+3)</span>
              <span className="text-emerald-400">Multi-Stage Trail ON</span>
            </div>
            {(() => {
              const cryptoOpen = argusPositions.filter((p) => {
                const s = String(p.symbol || '').toUpperCase();
                return CRYPTO_ASSETS_SET.has(s);
              }).length;
              const altcoinOpen = argusPositions.filter((p) => {
                const s = String(p.symbol || '').toUpperCase();
                return ALTCOIN_ASSETS_SET.has(s);
              }).length;
              const maxAltPool = Number(guardConfig?.maxAltcoinPositions ?? 2);
              const tradfiOpen = Math.max(0, argusPositions.length - cryptoOpen);
              return (
                <div className="flex items-baseline justify-between mt-0.5">
                  <span className="text-base font-black text-white">
                    {argusPositions.length} / 6 Open
                  </span>
                  <span className="text-[8px] text-zinc-400 font-bold">
                    Crypto {cryptoOpen}/3 (Alts {altcoinOpen}/{maxAltPool}) · FX/Eq {tradfiOpen}/3
                  </span>
                </div>
              );
            })()}
            <div className="text-[8px] text-cyan-400 truncate">
              Risk: {Number(pineConfig.riskPctPerTrade || 1.0).toFixed(2)}% (Alt Cap {Number(guardConfig?.altcoinMaxRiskPct ?? 0.75).toFixed(2)}%)
              {Number(argusAccount.manualPositionCount || 0) > 0
                ? ` · +${argusAccount.manualPositionCount} Manual`
                : ' · Magic Isolated'}
            </div>
          </div>

          {/* CARD 5: CAPITAL, RISK % PER TRADE, REINVEST & LOT GOVERNOR */}
          <div className="bg-black border border-cyan-500/30 p-2.5 rounded-xl shadow-inner flex flex-col justify-between">
            <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-cyan-400">
              <span>Risk &amp; Sizing</span>
              <button
                type="button"
                onClick={() => {
                  const next =
                    reinvestMode === 'AUTO'
                      ? 'CUSTOM'
                      : reinvestMode === 'CUSTOM'
                        ? 'FIXED_LOT'
                        : 'AUTO';
                  setReinvestMode(next);
                  localStorage.setItem('argus_reinvest_mode', next);
                }}
                className={`px-1.5 py-0.5 rounded text-[7px] font-black uppercase border transition-all ${
                  reinvestMode === 'AUTO'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400'
                    : reinvestMode === 'CUSTOM'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                      : 'bg-purple-500/20 text-purple-300 border-purple-400'
                }`}
                title="Cycle between AUTO-REINVEST, CUSTOM CAP ($ Reserve), and FIXED LOT SIZE"
              >
                {reinvestMode === 'AUTO'
                  ? '● AUTO-RISK'
                  : reinvestMode === 'CUSTOM'
                    ? '🔒 CUSTOM CAP'
                    : '⚖️ FIXED LOT'}
              </button>
            </div>

            {reinvestMode === 'CUSTOM' ? (
              <div className="flex items-center gap-1 mt-0.5">
                <span className="text-[9px] text-amber-300 font-bold">Cap $:</span>
                <input
                  type="number"
                  min="10"
                  step="10"
                  value={customReinvestCap}
                  onChange={(e) => {
                    setCustomReinvestCap(e.target.value);
                    localStorage.setItem('argus_custom_reinvest_cap', e.target.value);
                  }}
                  className="w-full bg-zinc-950 border border-amber-500/50 focus:border-cyan-400 rounded px-1.5 py-0.5 text-[10px] font-black text-white outline-none"
                />
              </div>
            ) : reinvestMode === 'FIXED_LOT' ? (
              <div className="flex items-center gap-1 mt-0.5">
                <span className="text-[9px] text-purple-300 font-bold">Lots:</span>
                <input
                  type="number"
                  min="0.01"
                  max="50"
                  step="0.01"
                  value={fixedLotSize}
                  onChange={(e) => {
                    setFixedLotSize(e.target.value);
                    localStorage.setItem('argus_fixed_lot_size', e.target.value);
                  }}
                  className="w-full bg-zinc-950 border border-purple-500/50 focus:border-cyan-400 rounded px-1.5 py-0.5 text-[10px] font-black text-white outline-none"
                />
              </div>
            ) : (
              <div className="flex items-center justify-between gap-1 mt-0.5">
                <span className="text-[8px] text-emerald-300 font-bold">Risk/Trade %:</span>
                <input
                  type="number"
                  min="0.25"
                  max="3.00"
                  step="0.25"
                  value={pineConfig.riskPctPerTrade ?? 1.0}
                  onChange={(e) => {
                    const val = Math.max(0.25, Math.min(3.0, Number(e.target.value) || 1.0));
                    const updated = { ...pineConfig, riskPctPerTrade: val };
                    setPineConfig(updated);
                    localStorage.setItem('argus_pine_config', JSON.stringify(updated));
                  }}
                  className="w-16 bg-zinc-950 border border-emerald-500/50 focus:border-cyan-400 rounded px-1.5 py-0.5 text-[10px] font-black text-white outline-none text-right"
                  title="Monetary Stop-Loss Risk % per trade (0.25% - 3.00% of Account Equity)"
                />
              </div>
            )}

            <div className="flex items-center justify-between text-[8px] text-zinc-400 truncate">
              {reinvestMode === 'CUSTOM' ? (
                <span>
                  Pocket Reserve:{' '}
                  <strong className="text-emerald-300">
                    {acctCcySymbol}{Math.max(0, Number(argusAccount.equityUsd || 0) - (Number(customReinvestCap) || 0)).toFixed(2)}
                  </strong>
                </span>
              ) : reinvestMode === 'FIXED_LOT' ? (
                <span className="text-purple-300 truncate">
                  Fixed {Number(fixedLotSize || 0.1).toFixed(2)} Lot ({acctCcySymbol}{(Number(fixedLotSize || 0.1) * 5000).toFixed(0)} slot)
                </span>
              ) : (
                <span className="text-emerald-300 truncate">
                  SL Risk: {acctCcySymbol}{((Number(argusAccount.equityUsd || 10000) * Number(pineConfig.riskPctPerTrade || 1.0)) / 100).toFixed(2)} / trade
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 3-COLUMN WORKSPACE */}
        <div className="flex-1 grid grid-cols-12 gap-3 min-h-0 overflow-hidden">
          
          {/* COL 1 (4 Cols): 27-ASSET SELECTOR & L2 ORDER BOOK */}
          <div className="col-span-4 bg-black border border-cyan-500/30 rounded-xl p-3.5 flex flex-col justify-between shadow-inner min-h-0 h-full overflow-hidden font-mono">
            <div>
              <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5 mb-1.5">
                <span className="text-[11px] font-black uppercase tracking-widest text-cyan-400 flex items-center gap-1.5">
                  <Activity size={14} /> 27-Asset Institutional ECN
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMode =
                        pineConfig.assetFilterMode === 'CUSTOM' ? 'ALL' : 'CUSTOM';
                      if (nextMode === 'ALL' && isRealMode && !liveAltcoinAckAccepted) {
                        const ok = window.confirm(
                          'Live Altcoin Risk Acknowledgment: Enabling all 27 assets in LIVE mode includes curated liquid altcoins (wider volatility/slippage than BTC/ETH, protected by the $50M volume gate & isolated altcoin pool). Confirm opt-in?'
                        );
                        if (!ok) return;
                        setLiveAltcoinAckAccepted(true);
                        try {
                          localStorage.setItem(LIVE_ALTCOIN_ACK_STORAGE_KEY, 'true');
                        } catch {}
                      }
                      const nextAllowed =
                        nextMode === 'CUSTOM' &&
                        (!Array.isArray(pineConfig.allowedAssets) ||
                          pineConfig.allowedAssets.length === 0 ||
                          pineConfig.allowedAssets.length === ASSET_BASKET.length)
                          ? [argusSymbol]
                          : pineConfig.allowedAssets || [...ASSET_BASKET];
                      const updated = {
                        ...pineConfig,
                        assetFilterMode: nextMode,
                        allowedAssets: nextAllowed
                      };
                      setPineConfig(updated);
                      localStorage.setItem('argus_pine_config', JSON.stringify(updated));
                    }}
                    className={`text-[8px] px-2 py-0.5 rounded font-black uppercase border transition-all ${
                      pineConfig.assetFilterMode === 'CUSTOM'
                        ? 'bg-cyan-500 text-black border-cyan-300'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:text-white'
                    }`}
                    title="Switch between trading ALL 27 assets or ONLY your manually selected assets"
                  >
                    {pineConfig.assetFilterMode === 'CUSTOM'
                      ? `🎯 ONLY SELECTED (${(pineConfig.allowedAssets || []).length}/${ASSET_BASKET.length})`
                      : `🌐 TRADE ALL ${ASSET_BASKET.length}`}
                  </button>
                  {pineConfig.assetFilterMode === 'CUSTOM' && (
                    <button
                      type="button"
                      onClick={() => {
                        const updated = {
                          ...pineConfig,
                          assetFilterMode: 'CUSTOM',
                          allowedAssets: [argusSymbol]
                        };
                        setPineConfig(updated);
                        localStorage.setItem('argus_pine_config', JSON.stringify(updated));
                      }}
                      className="text-[7px] px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-amber-500/40 font-bold uppercase"
                      title="Trade only the currently viewed symbol"
                    >
                      Only {formatShortSymbol(argusSymbol)}
                    </button>
                  )}
                </div>
              </div>

              {isAlpacaBroker && (
                <div className="mb-1.5 px-2 py-1 rounded bg-amber-950/40 border border-amber-500/30 text-[8px] text-amber-200 flex items-center justify-between">
                  <span>🔒 Crypto &amp; Spot FX Locked on Alpaca</span>
                  <span className="text-emerald-300 font-bold">✓ 10 Stocks, Gold, Silver, Oil, EUR &amp; GBP (0% Fee)</span>
                </div>
              )}

              {isKrakenBroker && (
                <div className="mb-1.5 px-2 py-1 rounded bg-emerald-950/40 border border-emerald-500/35 text-[8px] text-emerald-200 flex items-center justify-between">
                  <span>✓ EU MiCA {activeKrakenQuote} Spot ({activeKrakenQuote === 'EUR' ? '13' : '10'} Pairs · USDT Disabled)</span>
                  <span className="text-zinc-400 font-bold">🔒 TradFi on MT5/Alpaca</span>
                </div>
              )}

              {brokerProvider === 'LOCAL_SIMULATION' && !hasAlpacaFeedKeys && (
                <div className="mb-1.5 px-2 py-1 rounded bg-cyan-950/40 border border-cyan-500/30 text-[8px] text-cyan-200 flex items-center justify-between">
                  <span>✓ 19 Free Live Feeds (13 Crypto, Gold, EUR, GBP, JPY, CHF, AUD)</span>
                  <span className="text-zinc-400 font-bold">🔒 Stocks/Silver/Oil/NZD need MT5 or Alpaca</span>
                </div>
              )}

              {/* 27-ASSET COLOR-CODED SELECTOR & DYNAMIC BROKER CAPABILITY GRID */}
              <div className="grid grid-cols-5 gap-1 mb-2.5 max-h-28 overflow-y-auto custom-scrollbar pr-0.5">
                {ASSET_BASKET.map((sym) => {
                  const lockInfo = getAssetBrokerLockStatus(
                    sym,
                    brokerProvider,
                    hasAlpacaFeedKeys,
                    activeKrakenQuote
                  );
                  const isBrokerLocked = lockInfo.locked;
                  const symSignal =
                    (sym === argusSymbol && argusL2Data?.signal) ||
                    assetSignalsMap[sym]?.signal ||
                    'WAIT';
                  const isSelected = argusSymbol === sym;
                  const isCustomFilter = pineConfig.assetFilterMode === 'CUSTOM';
                  const isAssetEnabled =
                    !isBrokerLocked &&
                    (!isCustomFilter ||
                      (Array.isArray(pineConfig.allowedAssets) &&
                        pineConfig.allowedAssets.includes(sym)));

                  const colorClasses = isBrokerLocked
                    ? 'bg-zinc-950 text-zinc-600 border-red-900/40 opacity-45 cursor-not-allowed'
                    : !isAssetEnabled
                      ? 'bg-zinc-950 text-zinc-600 border-zinc-800 opacity-40'
                      : symSignal === 'BUY'
                        ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.35)]'
                        : symSignal === 'SELL'
                          ? 'bg-red-500/25 text-red-300 border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.35)]'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40';

                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => {
                        if (isBrokerLocked) {
                          setStatusMessage(lockInfo.reason);
                          return;
                        }
                        setArgusSymbol(sym);
                        if (isCustomFilter) {
                          const currentList = Array.isArray(pineConfig.allowedAssets)
                            ? pineConfig.allowedAssets.filter(
                                (item) =>
                                  !getAssetBrokerLockStatus(
                                    item,
                                    brokerProvider,
                                    hasAlpacaFeedKeys,
                                    activeKrakenQuote
                                  ).locked
                              )
                            : [];
                          const exists = currentList.includes(sym);
                          if (!exists && isRealMode && ALTCOIN_ASSETS_SET.has(sym) && !liveAltcoinAckAccepted) {
                            const ok = window.confirm(
                              `Live Altcoin Risk Acknowledgment: Enable ${sym} in LIVE (Real Money) mode? Altcoins exhibit higher volatility & spread risk than BTC/ETH and are governed by the $50M volume gate and isolated altcoin risk pool.`
                            );
                            if (!ok) {
                              invokeArgusBridge('GET_L2', sym);
                              return;
                            }
                            setLiveAltcoinAckAccepted(true);
                            try {
                              localStorage.setItem(LIVE_ALTCOIN_ACK_STORAGE_KEY, 'true');
                            } catch {}
                          }
                          const nextList = exists
                            ? currentList.length > 1
                              ? currentList.filter((item) => item !== sym)
                              : currentList
                            : [...currentList, sym];
                          const updated = {
                            ...pineConfig,
                            allowedAssets: nextList
                          };
                          setPineConfig(updated);
                          localStorage.setItem('argus_pine_config', JSON.stringify(updated));
                        }
                        invokeArgusBridge('GET_L2', sym);
                      }}
                      className={`py-1 rounded text-[8px] font-mono font-black border transition-all text-center truncate px-0.5 flex items-center justify-center gap-0.5 ${colorClasses} ${
                        isSelected && !isBrokerLocked ? 'ring-2 ring-cyan-300 scale-[1.03] z-10' : 'opacity-90 hover:opacity-100'
                      }`}
                      title={
                        isBrokerLocked
                          ? lockInfo.reason
                          : isCustomFilter
                            ? `${sym} · Click to toggle trading ON/OFF (${isAssetEnabled ? 'ENABLED' : 'SKIPPED'})`
                            : `${sym} · Signal: ${symSignal}`
                      }
                    >
                      {isBrokerLocked ? (
                        <span className="text-red-400">🔒</span>
                      ) : isCustomFilter ? (
                        <span className={isAssetEnabled ? 'text-cyan-300' : 'text-zinc-600'}>
                          {isAssetEnabled ? '✓' : '×'}
                        </span>
                      ) : (
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            symSignal === 'BUY'
                              ? 'bg-emerald-400 animate-ping'
                              : symSignal === 'SELL'
                                ? 'bg-red-400 animate-ping'
                                : 'bg-amber-400'
                          }`}
                        />
                      )}
                      <span>{formatShortSymbol(sym)}</span>
                    </button>
                  );
                })}
              </div>

              {/* SIGNAL LIGHTS */}
              <div className="grid grid-cols-3 gap-2 mb-2">
                <div
                  className={`p-2 rounded-xl border text-center flex flex-col items-center justify-center ${
                    argusL2Data?.signal === 'BUY'
                      ? 'bg-emerald-500/25 border-2 border-emerald-400 text-emerald-300 animate-pulse'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-600 opacity-45'
                  }`}
                >
                  <TrendingUp size={14} />
                  <span className="text-[10px] font-black uppercase mt-0.5">BUY</span>
                </div>
                <div
                  className={`p-2 rounded-xl border text-center flex flex-col items-center justify-center ${
                    !argusL2Data?.signal || argusL2Data?.signal === 'WAIT'
                      ? 'bg-amber-500/20 border-2 border-amber-400 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-600 opacity-45'
                  }`}
                >
                  <Activity size={14} />
                  <span className="text-[10px] font-black uppercase mt-0.5">WAIT</span>
                </div>
                <div
                  className={`p-2 rounded-xl border text-center flex flex-col items-center justify-center ${
                    argusL2Data?.signal === 'SELL'
                      ? 'bg-red-500/25 border-2 border-red-500 text-red-300 animate-pulse'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-600 opacity-45'
                  }`}
                >
                  <TrendingDown size={14} />
                  <span className="text-[10px] font-black uppercase mt-0.5">SELL</span>
                </div>
              </div>
            </div>

            {/* L2 DEPTH METRICS */}
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-1.5 pr-1 text-[10px]">
              <div className="p-2 rounded bg-zinc-950 border border-zinc-800 text-[9px] text-zinc-300 leading-relaxed">
                <span className="text-cyan-400 font-bold">L2 VERDICT ({argusSymbol}): </span>
                {argusL2Data?.reason || 'Scanning multi-asset ECN depth...'}
              </div>

              <div className="p-2 rounded bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span className="text-zinc-400">Live Mid Price</span>
                <span className="text-white font-black text-xs">
                  ${argusL2Data?.midPrice !== undefined ? Number(argusL2Data.midPrice).toLocaleString() : '--'}
                </span>
              </div>

              <div className="p-2 rounded bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span className="text-zinc-400">
                  {CRYPTO_ASSETS_SET.has(argusSymbol)
                    ? 'Order Book Imbalance'
                    : 'Candle Volume / Impulse Delta'}
                </span>
                <span
                  className={`font-black ${
                    (argusL2Data?.imbalancePct || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {(argusL2Data?.imbalancePct || 0) >= 0 ? '+' : ''}
                  {argusL2Data?.imbalancePct ?? 0}%
                </span>
              </div>

              <div className="p-2 rounded bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span className="text-zinc-400">CVD Delta</span>
                <span
                  className={`font-black ${
                    (argusL2Data?.cvdDelta || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {(argusL2Data?.cvdDelta || 0) >= 0 ? '+' : ''}
                  {argusL2Data?.cvdDelta ?? 0}
                </span>
              </div>

              {argusL2Data?.convictionScore !== undefined && (
                <div className="p-2 rounded bg-zinc-950 border border-cyan-500/30 flex items-center justify-between">
                  <span className="text-cyan-300 font-bold">Quant V4 + Council Conviction</span>
                  <span
                    className={`font-black ${
                      Number(argusL2Data.convictionScore) >= 62
                        ? 'text-emerald-400'
                        : Number(argusL2Data.convictionScore) >= 40
                          ? 'text-amber-300'
                          : 'text-zinc-400'
                    }`}
                  >
                    {argusL2Data.convictionScore} / 100
                    {argusL2Data?.mlWinProb !== undefined
                      ? ` · ML ${Math.round(Number(argusL2Data.mlWinProb) * 100)}%`
                      : ''}
                  </span>
                </div>
              )}

              {argusL2Data?.quantRegime && (
                <div className="p-2 rounded bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                  <span className="text-zinc-400">
                    {pineConfig?.strategyPreset === 'APEX_5M_HYBRID'
                      ? '5m Apex + 1H Structure & RSI'
                      : '1H / 15m Structure & RSI'}
                  </span>
                  <span
                    className={`font-black ${
                      argusL2Data.quantRegime.bullishTrend
                        ? 'text-emerald-400'
                        : argusL2Data.quantRegime.bearishTrend
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {argusL2Data.quantRegime.bullishTrend
                      ? 'BULLISH'
                      : argusL2Data.quantRegime.bearishTrend
                        ? 'BEARISH'
                        : 'NEUTRAL'}{' '}
                    · RSI {argusL2Data.quantRegime.rsi14}
                  </span>
                </div>
              )}

              {/* SILENT 5-NODE COUNCIL: SMT DIVERGENCE + ICT SWEEP / FVG */}
              <div className="p-2 rounded bg-zinc-950 border border-purple-500/30 space-y-1 text-[9px]">
                <div className="flex items-center justify-between">
                  <span className="text-purple-300 font-bold">SMT Liquidity Divergence</span>
                  <span className="text-white font-black">
                    {argusL2Data?.ictSmt?.smt_divergence || argusL2Data?.smtDivergence || 'MONITORING'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">ICT Sweep / FVG Displacement</span>
                  <span className="text-cyan-300 font-bold">
                    {argusL2Data?.ictSmt?.liquidity_sweep || argusL2Data?.liquiditySweep || 'NONE'} ·{' '}
                    {argusL2Data?.ictSmt?.fvg_state || argusL2Data?.fvgState || 'NONE'}
                  </span>
                </div>
              </div>

              {/* L2 VOLUME BUBBLES & 3-BROKER GOLD TRIANGULATION */}
              <div className="p-2 rounded bg-zinc-950 border border-zinc-800 space-y-1 text-[9px]">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">L2 Volume Bubble &amp; Whale Ratio</span>
                  <span
                    className={`font-black ${
                      String(argusL2Data?.volumeBubble || '').includes('BULLISH')
                        ? 'text-emerald-400'
                        : String(argusL2Data?.volumeBubble || '').includes('BEARISH')
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {argusL2Data?.volumeBubble || 'STANDARD_FLOW'}{' '}
                    {argusL2Data?.bubbleWhaleRatio ? `(${argusL2Data.bubbleWhaleRatio}x)` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Session Timing &amp; Rate Gate</span>
                  <span className="text-emerald-300 font-bold">
                    {argusL2Data?.executionTiming?.timing_grade || argusL2Data?.timingGrade || 'OPTIMAL_ECN'}
                  </span>
                </div>
              </div>
            </div>

            {/* EXECUTION & AUTOPILOT CONTROLS */}
            <div className="pt-2 mt-2 border-t border-zinc-800 space-y-2 shrink-0">
              {!isAlpacaBroker ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => invokeArgusBridge('FORCE_PAPER_TRADE', argusSymbol, 'BUY')}
                    disabled={isSyncing || effectiveLicenseRevoked}
                    className="py-2 px-2 rounded-lg text-[9px] font-black uppercase bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 border border-emerald-400 transition-all"
                  >
                    ▲ {isRealMode ? 'Live' : 'Paper'} BUY {formatShortSymbol(argusSymbol)}
                  </button>

                  <button
                    onClick={() => invokeArgusBridge('FORCE_PAPER_TRADE', argusSymbol, 'SELL')}
                    disabled={isSyncing || effectiveLicenseRevoked}
                    className="py-2 px-2 rounded-lg text-[9px] font-black uppercase bg-red-500/20 hover:bg-red-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-red-300 border border-red-400 transition-all"
                  >
                    ▼ {isRealMode ? 'Live' : 'Paper'} SELL {formatShortSymbol(argusSymbol)}
                  </button>
                </div>
              ) : (
                <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[9px] text-zinc-400 text-center">
                  Alpaca ({brokerAccountMode}) execution uses the autonomous Quant V4 Autopilot route.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    if (effectiveLicenseRevoked) {
                      setShowLicenseModal(true);
                      setBridgeError(
                        `Cannot enable Autopilot: License Revoked (${revokedReason || 'Terms violation'}).`
                      );
                      return;
                    }
                    if (isLicenseExpired) {
                      setBridgeError(
                        'Cannot enable Autopilot: Weekly license counter has expired. Click PAY to settle dues.'
                      );
                      return;
                    }
                    if (!argusAutopilot && needsPersonalUseAcceptance) {
                      setShowLicenseModal(true);
                      setStatusMessage(
                        'Please accept the Personal-Use Single-Account License Terms before arming Autopilot.'
                      );
                      return;
                    }
                    if (!argusAutopilot && guardConfig.enabled && guardStatus?.locked) {
                      setShowGuardModal(true);
                      setStatusMessage(
                        'Prop Guard Lock is active on this account slot. Review your drawdown or click Unlock before re-arming Autopilot.'
                      );
                      return;
                    }
                    const next = !argusAutopilot;
                    setArgusAutopilot(next);
                    localStorage.setItem('argus_public_autopilot', String(next));
                  }}
                  disabled={effectiveLicenseRevoked || isLicenseExpired}
                  className={`py-2 px-2 rounded-lg text-[9px] font-black uppercase border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                    argusAutopilot
                      ? 'bg-emerald-500 text-black border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:text-white'
                  }`}
                >
                  {effectiveLicenseRevoked
                    ? '✖ LICENSE REVOKED'
                    : isLicenseExpired
                      ? '✖ LICENSE EXPIRED'
                      : argusAutopilot
                        ? '● AUTOPILOT: ON'
                        : '○ AUTOPILOT: OFF'}
                </button>

                <button
                  type="button"
                  onClick={handleToggleLivePaperButton}
                  disabled={!isRealMode && effectiveLicenseRevoked}
                  title={
                    isRealMode
                      ? 'Click to disarm LIVE mode and return to PAPER mode immediately'
                      : effectiveLicenseRevoked
                        ? 'Live mode disabled while license is revoked'
                        : 'Click to switch from PAPER to LIVE (Real Money) trading'
                  }
                  className={`py-2 px-2 rounded-lg text-[9px] font-black uppercase border transition-all text-center disabled:opacity-40 disabled:cursor-not-allowed ${
                    isRealMode
                      ? 'bg-red-500/25 hover:bg-red-500/35 border-2 border-red-500 text-red-200 shadow-[0_0_12px_rgba(239,68,68,0.45)] animate-pulse cursor-pointer'
                      : 'bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400 text-emerald-300 cursor-pointer'
                  }`}
                >
                  {isRealMode
                    ? '🔴 LIVE REAL · SWITCH PAPER'
                    : '🧪 PAPER MODE · GO LIVE'}
                </button>
              </div>
            </div>
          </div>

          {/* COL 2 (5 Cols): TRADINGVIEW CHART & PINE STUDIO TRIGGER */}
          <div className="col-span-5 bg-black border border-zinc-800 rounded-xl p-3 flex flex-col justify-between shadow-inner min-h-0 h-full overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2 mb-2 shrink-0 font-mono">
              <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                Live TradingView Candles ({argusSymbol})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowPineModal(true)}
                  className="text-[9px] px-2.5 py-0.5 rounded bg-purple-950/80 hover:bg-purple-900 text-purple-200 border border-purple-500/50 font-black uppercase transition-all"
                  title="Open ARGUS Pine Script v5 Indicator & Strategy Studio"
                >
                  ⚡ Pine Studio
                </button>
                <span className="text-[9px] px-2 py-0.5 rounded bg-zinc-900 text-zinc-300 border border-zinc-700">
                  5m FEED
                </span>
              </div>
            </div>
            <div className="flex-1 min-h-0 rounded-lg overflow-hidden border border-zinc-800 bg-zinc-950">
              <iframe
                key={argusSymbol}
                title={`TradingView_${argusSymbol}`}
                src={getTradingViewChartUrl(argusSymbol)}
                className="w-full h-full border-0"
                allowTransparency="true"
                scrolling="no"
              />
            </div>
          </div>

          {/* COL 3 (3 Cols): POSITIONS & LEDGER */}
          <div className="col-span-3 bg-black border border-zinc-800 rounded-xl p-3.5 flex flex-col justify-between shadow-inner min-h-0 h-full overflow-hidden font-mono">
            <div className="flex flex-col min-h-0 h-1/2 pb-2 border-b border-zinc-800">
              <div className="flex items-center justify-between mb-2 shrink-0">
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
                    {isAlpacaBroker
                      ? `Broker Positions (${argusPositions.length}/6)`
                      : `Open Positions (${argusPositions.length}/6)`}
                  </span>
                  <div className="text-[8px] uppercase tracking-wide text-zinc-500 mt-0.5">
                    3 Crypto Pool + 3 Stocks/FX/Gold Pool (Max 6)
                  </div>
                </div>
                {argusPositions.length > 0 && !isAlpacaBroker && (
                  <button
                    onClick={() => invokeArgusBridge('CLOSE_ALL_POSITIONS')}
                    title="Closes only positions opened by ARGUS (filtered by Magic Number). Manual positions on your MT5 account are never touched."
                    className="text-[8px] px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/40 text-red-300 border border-red-500/40 font-bold uppercase"
                  >
                    Close ARGUS Positions
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-1.5 pr-1 text-[9px]">
                {argusPositions.length === 0 ? (
                  <div className="p-3 rounded bg-zinc-950 border border-zinc-900 text-zinc-500 text-center">
                    {isAlpacaBroker
                      ? `No open Alpaca (${brokerAccountMode}) positions.`
                      : 'No open positions. Select a symbol or enable Autopilot.'}
                  </div>
                ) : (
                  argusPositions.map((pos, i) => {
                    const openedTs = formatTradeTimestamp(pos.opened_at || pos.timestamp);
                    const liveHold = formatHoldDuration(
                      null,
                      pos.opened_at || pos.timestamp,
                      new Date().toISOString()
                    );
                    return (
                      <div key={pos.id || i} className="p-2 rounded bg-zinc-950 border border-cyan-500/30 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-black ${pos.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                            {pos.side} {pos.symbol}
                          </span>
                          {isAlpacaBroker && pos.ownershipLabel && (
                            <span className={`text-[7px] font-black uppercase ${
                              pos.ownershipStatus === 'ARGUS_QUANTITY_MATCH'
                                ? 'text-emerald-300'
                                : pos.ownershipStatus === 'SHARED_ACCOUNT_MISMATCH'
                                  ? 'text-amber-300'
                                  : 'text-zinc-400'
                            }`}>
                              {pos.ownershipLabel}
                            </span>
                          )}
                          <span className={`font-black ${pos.pl_usd >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {pos.pl_usd >= 0 ? '+' : '-'}{acctCcySymbol}{Math.abs(Number(pos.pl_usd)).toFixed(2)} ({pos.pl_pct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[8px] text-zinc-400">
                          <span>Open Px: ${formatTradePrice(pos.entry_price)}</span>
                          <span>Now: ${formatTradePrice(pos.current_price)}</span>
                        </div>
                        {openedTs.short && (
                          <div className="flex items-center justify-between text-[7px] text-zinc-500" title={openedTs.full}>
                            <span>Opened: {openedTs.short}</span>
                            {liveHold && <span>Age: {liveHold}</span>}
                          </div>
                        )}
                        {(pos.stop_price > 0 || pos.target_price > 0) && (
                          <div className="flex items-center justify-between text-[8px] pt-0.5 border-t border-zinc-900">
                            <span className={pos.trailing_armed ? 'text-emerald-300 font-bold' : 'text-zinc-500'}>
                              {pos.trailing_armed ? '🔒 Trail SL:' : 'SL:'} ${pos.stop_price}
                            </span>
                            <span className="text-cyan-300 font-bold">
                              Dyn TP: ${pos.target_price}
                            </span>
                          </div>
                        )}
                        {isAlpacaBroker && typeof pos.est_net_pl_usd === 'number' && (
                          <div className="flex items-center justify-between text-[8px] pt-0.5 border-t border-zinc-900">
                            <span className="text-zinc-500">Est. Net (after 0.44% fees):</span>
                            <span className={`font-bold ${pos.est_net_pl_usd >= 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
                              {pos.est_net_pl_usd >= 0 ? '+' : '-'}${Math.abs(Number(pos.est_net_pl_usd)).toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex flex-col min-h-0 h-1/2 pt-2">
              <div className="flex items-center justify-between gap-1.5 mb-2 shrink-0">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 truncate">
                  {isAlpacaBroker
                    ? `Alpaca (${brokerAccountMode}) Orders`
                    : 'Execution Ledger'} ({argusLedger.length})
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowJournalModal(true)}
                    title="Open Detailed Position Lifecycle Journal & Export CSV"
                    className="text-[8px] px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/40 font-bold flex items-center gap-1"
                  >
                    <FileText size={9} /> Journal / CSV
                  </button>
                  {isAlpacaBroker ? (
                    <button
                      onClick={handleResetAlpacaBaseline}
                      disabled={isSyncing}
                      title="Reset Alpaca P/L & Win-Rate Baseline to $0.00 (0W / 0L)"
                      className="text-[8px] px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-cyan-300 border border-cyan-500/40 flex items-center gap-1"
                    >
                      <RotateCcw size={9} /> Reset P&amp;L
                    </button>
                  ) : (
                    <button
                      onClick={() => invokeArgusBridge('RESET_PAPER_ACCOUNT')}
                      className="text-[8px] px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border border-zinc-700 flex items-center gap-1"
                    >
                      <RotateCcw size={9} /> Reset $10k
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-1.5 pr-1 text-[9px]">
                {argusLedger.length === 0 ? (
                  <div className="p-3 rounded bg-zinc-950 border border-zinc-900 text-zinc-500 text-center">
                    No trades logged yet.
                  </div>
                ) : (
                  argusLedger.map((item, idx) => {
                    const isBrokerLedger = isAlpacaBroker;
                    const hasExplicitClose =
                      item.record_type === 'CLOSED_POSITION' ||
                      (item.exit_price !== undefined &&
                        item.exit_price !== null &&
                        item.exit_price !== '') ||
                      String(item.action || '').startsWith('CLOSE_') ||
                      String(item.action || '').startsWith('LIQUIDATE_') ||
                      String(item.action || '').startsWith('GUARD_');

                    const rawAction = String(item.action || '').toUpperCase();
                    const side =
                      item.side ||
                      (rawAction.includes('SELL')
                        ? 'SELL'
                        : rawAction.includes('BUY')
                          ? 'BUY'
                          : rawAction);

                    const openedRaw =
                      item.opened_at || (!hasExplicitClose ? item.timestamp : '') || '';
                    const closedRaw = hasExplicitClose
                      ? item.closed_at || item.timestamp || ''
                      : '';
                    const openedTs = formatTradeTimestamp(openedRaw);
                    const closedTs = formatTradeTimestamp(closedRaw);
                    const holdStr = hasExplicitClose
                      ? formatHoldDuration(item.hold_seconds, openedRaw, closedRaw)
                      : '';

                    const plNum = Number(item.pl_usd);
                    const plPctNum = Number(item.pl_pct);
                    const hasPl = hasExplicitClose && Number.isFinite(plNum);

                    const averageFillPrice = Number(item.entry_price);
                    const hasFillPrice =
                      item.entry_price !== null &&
                      item.entry_price !== undefined &&
                      item.entry_price !== '' &&
                      Number.isFinite(averageFillPrice);

                    return (
                      <div
                        key={item.client_order_id || item.position_id || item.id || idx}
                        className={`p-2 rounded bg-zinc-950 border space-y-1 ${
                          hasExplicitClose
                            ? hasPl && plNum >= 0
                              ? 'border-emerald-500/30'
                              : 'border-red-500/30'
                            : 'border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-white">
                            {hasExplicitClose ? `CLOSED ${side}` : item.action} {item.symbol}
                          </span>

                          {hasPl ? (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[8px] font-black shrink-0 ${
                                plNum >= 0
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                                  : 'bg-red-500/15 text-red-300 border border-red-500/35'
                              }`}
                            >
                              {plNum >= 0 ? 'GAINED' : 'LOST'}{' '}
                              {plNum >= 0 ? '+' : '-'}
                              {acctCcySymbol}
                              {Math.abs(plNum).toFixed(2)}
                              {Number.isFinite(plPctNum)
                                ? ` (${plPctNum >= 0 ? '+' : ''}${plPctNum.toFixed(2)}%)`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-[8px] text-cyan-400 shrink-0">
                              {item.paper_order_status || item.state || 'OPENED'}
                            </span>
                          )}
                        </div>

                        {hasExplicitClose ? (
                          <>
                            <div className="flex items-center justify-between gap-2 text-[8px] text-zinc-300">
                              <span>
                                Opened @ ${formatTradePrice(item.entry_price)} → Closed @ $
                                {formatTradePrice(item.exit_price)}
                              </span>
                              {(item.filled_qty ?? item.qty) !== undefined &&
                                (item.filled_qty ?? item.qty) !== '' && (
                                  <span className="text-zinc-400 shrink-0">
                                    Qty: {item.filled_qty ?? item.qty}
                                  </span>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[7px] text-zinc-400">
                              <span title={openedTs.full}>
                                Opened: {openedTs.short || '—'}
                              </span>
                              <span title={closedTs.full}>
                                Closed: {closedTs.short || '—'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[7px] text-zinc-500 pt-0.5 border-t border-zinc-900">
                              <span>Hold: {holdStr || '—'}</span>
                              <span className="truncate text-right" title={item.close_reason || item.risk_verdict || ''}>
                                Exit: {item.close_reason || item.risk_verdict || item.paper_order_status || 'CLOSED'}
                              </span>
                            </div>

                            {(item.position_id || item.client_order_id) && (
                              <div
                                className="text-[7px] text-zinc-600 break-all"
                                title={item.position_id || item.client_order_id}
                              >
                                {item.position_id || item.client_order_id}
                              </div>
                            )}
                          </>
                        ) : isBrokerLedger ? (
                          <>
                            <div className="flex items-center justify-between gap-2 text-[8px] text-zinc-400">
                              <span>
                                Filled: {item.filled_qty ?? '—'}
                              </span>

                              <span className="text-right">
                                {hasFillPrice
                                  ? `Avg fill: $${formatTradePrice(averageFillPrice)}`
                                  : 'Awaiting fill'}
                              </span>
                            </div>

                            {item.client_order_id && (
                              <div
                                className="text-[7px] text-zinc-600 break-all"
                                title={item.client_order_id}
                              >
                                {item.client_order_id}
                              </div>
                            )}

                            {(openedTs.short || item.timestamp) && (
                              <div className="text-[7px] text-zinc-500" title={openedTs.full}>
                                Opened: {openedTs.short || item.timestamp}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="flex items-center justify-between text-[8px] text-zinc-400">
                              <span>Open Px: ${formatTradePrice(item.entry_price)}</span>
                              <span>
                                {item.risk_verdict} ({item.reward_risk_ratio} R:R)
                              </span>
                            </div>
                            {(openedTs.short || item.timestamp) && (
                              <div className="text-[7px] text-zinc-500" title={openedTs.full}>
                                Opened: {openedTs.short || item.timestamp}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* BLOOMBERG-STYLE PURPLE BROKER & MARKET ADVISORY TICKER */}
        <div className="mt-2 h-7 shrink-0 w-full rounded-lg bg-purple-950/35 border border-purple-500/45 shadow-[0_0_16px_rgba(168,85,247,0.16)] flex items-center overflow-hidden font-mono">
          <button
            type="button"
            onClick={() => {
              setSelectedBulletinId(null);
              setShowAdvisoryModal(true);
            }}
            className="h-full px-2.5 bg-purple-950/95 hover:bg-purple-900/85 border-r border-purple-500/40 text-purple-200 text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 z-10 transition-colors"
            title="Open Broker & Market Advisory Center"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                activeBulletins.some((b) => b.severity === 'HIGH')
                  ? 'bg-fuchsia-400 animate-ping'
                  : 'bg-purple-400'
              }`}
            />
            <Bell size={11} className="text-purple-300 shrink-0" />
            <span>
              ADVISORY · {getBrokerLabel(brokerProvider).split(' ')[0].toUpperCase()} ({activeBulletins.length})
            </span>
          </button>

          <div
            className="argus-advisory-viewport flex-1 min-w-0 h-full overflow-hidden flex items-center"
            title="Hover to pause · Click any advisory for full schedule and official broker link"
          >
            {activeBulletins.length > 0 ? (
              <div
                className="argus-advisory-track"
                style={{ '--advisory-duration': `${advisoryDurationSec}s` }}
              >
                {[0, 1].map((dupIdx) => (
                  <div key={dupIdx} className="flex items-center shrink-0">
                    {activeBulletins.map((item) => (
                      <button
                        key={`${dupIdx}-${item.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedBulletinId(item.id);
                          setShowAdvisoryModal(true);
                        }}
                        className="inline-flex items-center gap-2 px-4 text-[10px] text-purple-100 hover:text-white whitespace-nowrap bg-transparent border-0 cursor-pointer transition-colors"
                      >
                        <span
                          className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${
                            item.severity === 'HIGH'
                              ? 'bg-purple-500/40 border border-purple-300/70 text-white'
                              : item.severity === 'MEDIUM'
                                ? 'bg-fuchsia-500/25 border border-fuchsia-400/50 text-fuchsia-200'
                                : 'bg-zinc-900/90 border border-purple-500/40 text-purple-300'
                          }`}
                        >
                          {item.severity}
                        </span>
                        <span>{item.tickerText}</span>
                        <span className="text-purple-500/70 pl-2">◆</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSelectedBulletinId(null);
                  setShowAdvisoryModal(true);
                }}
                className="px-3 text-[9px] text-purple-300/80 hover:text-purple-100 truncate bg-transparent border-0 cursor-pointer"
              >
                {bulletinsLoading
                  ? 'Syncing official broker & market holiday advisories...'
                  : `No active holiday or maintenance advisories for ${getBrokerLabel(brokerProvider)} · Click to inspect or refresh`}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedBulletinId(null);
              setShowAdvisoryModal(true);
            }}
            className="h-full px-2.5 bg-purple-950/90 hover:bg-purple-900/80 border-l border-purple-500/35 text-[8px] font-black uppercase tracking-wider text-purple-200 shrink-0 z-10 transition-colors"
          >
            Details
          </button>
        </div>

        {/* REGULATORY DISCLAIMER & AETHELTECH FOOTER */}
        <div className="mt-1.5 pt-1.5 border-t border-zinc-800/80 shrink-0 w-full flex items-center justify-between gap-4 text-[8px] font-mono text-zinc-500 px-1">
          <span className="shrink-0">© 2026 Aetheltech Software Company. All rights reserved.</span>
          <span
            className="text-zinc-500 truncate"
            title="Non-advisory technical execution software (MiFID II / EU MiCA). Users are solely responsible for API key permissions, trading risk, and local tax reporting (including Greek AADE obligations)."
          >
            NON-ADVISORY EXECUTION SOFTWARE (MiFID II / EU MiCA): Personal single-user license. Users remain responsible for API permissions, trading risk &amp; local tax reporting (incl. Greek AADE).
          </span>
          <span className="text-cyan-500/80 font-bold shrink-0">ARGUS TRADING PLATFORM v{ARGUS_APP_VERSION}</span>
        </div>
      </div>

      {/* SETTINGS MODAL (4-SLOT ISOLATED PAPER & LIVE VAULT) */}
      {showSettingsModal && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-950 border border-cyan-500/50 rounded-2xl p-6 shadow-2xl font-mono max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3 mb-4">
              <h3 className="text-sm font-black uppercase tracking-widest text-cyan-400 flex items-center gap-2">
                <Key size={16} /> Encrypted Broker Vault (Paper &amp; Live)
              </h3>
              <button
                type="button"
                onClick={handleCancelSettingsModal}
                className="text-zinc-500 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {!hasAnySavedBrokerSlot && (
              <div className="mb-3.5 p-2.5 rounded-lg bg-cyan-950/35 border border-cyan-500/40 text-[9px] text-cyan-100 leading-relaxed">
                <strong className="text-cyan-300 uppercase">First-Time Nexus AI Vault Notice:</strong>{' '}
                Nexus AI stores broker credentials in its own isolated Windows DPAPI-encrypted Broker Vault. Select your broker platform below, enter your credentials, and click <strong>Test Connection</strong> or <strong>Save Vault</strong>.
              </div>
            )}

            <form onSubmit={handleSaveSettings} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1">
                    Broker Platform
                  </label>
                  <select
                    value={brokerProvider}
                    onChange={(e) => {
                      setVaultModalNotice(null);
                      setBrokerProvider(e.target.value);
                    }}
                    className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="ALPACA">Alpaca Markets (0%-Fee US Stocks, Gold GLD &amp; FX ETFs)</option>
                    <option value="KRAKEN_SPOT">Kraken Spot (EU MiCA — EUR &amp; USDC Crypto Spot)</option>
                    <option value="ROBOFOREX_MT5">RoboForex MT5 ECN</option>
                    <option value="VANTAGE_MT5">Vantage Markets MT5 (Raw ECN / Standard)</option>
                    <option value="ICMARKETS_MT5">IC Markets Global MT5</option>
                    <option value="PEPPERSTONE_MT5">Pepperstone MT5</option>
                    <option value="FTMO_MT5">FTMO MT5</option>
                    <option value="EXNESS_MT5">Exness MT5</option>
                    <option value="TICKMILL_MT5">Tickmill MT5</option>
                    <option value="EXCLUSIVEMARKETS_MT5">Exclusive Markets MT5</option>
                    <option value="LOCAL_SIMULATION">Local Sandbox Simulation (Offline Practice Only)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1">
                    Credential Slot / Mode
                  </label>
                  <select
                    value={brokerAccountMode}
                    onChange={(e) => {
                      setVaultModalNotice(null);
                      setBrokerAccountMode(e.target.value);
                    }}
                    className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="PAPER">PAPER (Demo / Sandbox)</option>
                    <option value="REAL">LIVE (Real Money)</option>
                  </select>
                </div>
              </div>

              {/* VAULT SLOT STATUS INDICATORS */}
              <div className="grid grid-cols-2 gap-2 text-[9px]">
                <div
                  className={`p-2 rounded-lg border ${
                    paperSlotStatus.hasCredentials
                      ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300'
                      : 'border-zinc-800 bg-black text-zinc-500'
                  }`}
                >
                  <div className="font-black uppercase">PAPER VAULT SLOT</div>
                  <div className="truncate mt-0.5">
                    {paperSlotStatus.hasCredentials
                      ? `✓ Saved (${paperSlotStatus.apiKey || paperSlotStatus.login || 'Configured'})`
                      : 'Not configured'}
                  </div>
                </div>

                <div
                  className={`p-2 rounded-lg border ${
                    liveSlotStatus.hasCredentials
                      ? 'border-red-500/50 bg-red-950/25 text-red-300'
                      : 'border-zinc-800 bg-black text-zinc-500'
                  }`}
                >
                  <div className="font-black uppercase">LIVE (REAL) VAULT SLOT</div>
                  <div className="truncate mt-0.5">
                    {liveSlotStatus.hasCredentials
                      ? `✓ Saved (${liveSlotStatus.apiKey || liveSlotStatus.login || 'Configured'})`
                      : 'Not configured'}
                  </div>
                </div>
              </div>

              {brokerAccountMode === 'REAL' && (
                <div className="border border-red-500/50 bg-red-950/30 rounded-lg p-2.5 text-[9px] text-red-200 leading-relaxed">
                  <strong className="text-red-400 uppercase">🔴 LIVE CREDENTIAL SLOT SELECTED:</strong>{' '}
                  Credentials saved under <strong>LIVE (Real Money)</strong> are stored in a separate encrypted slot from your Paper account and execute real-money orders when Live Mode is armed.
                </div>
              )}

              {isMt5Broker && (
                <div className="space-y-3">
                  <div className="border-t border-zinc-800 pt-3">
                    <label className="block text-[9px] font-black uppercase tracking-wider text-zinc-300 mb-1">
                      MT5 {brokerAccountMode === 'REAL' ? 'LIVE' : 'DEMO / PAPER'} Account Login ID
                    </label>
                    <input
                      type="text"
                      value={mt5Login}
                      onChange={(e) => setMt5Login(e.target.value)}
                      placeholder="e.g. 59396428"
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-zinc-300 mb-1">
                      MT5 {brokerAccountMode === 'REAL' ? 'LIVE' : 'DEMO / PAPER'} Master Password
                    </label>
                    <input
                      type="password"
                      value={mt5Password}
                      onChange={(e) => setMt5Password(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-zinc-300 mb-1">
                      {getBrokerLabel(brokerProvider)} Server Name
                    </label>
                    <input
                      type="text"
                      value={mt5Server}
                      onChange={(e) => setMt5Server(e.target.value)}
                      placeholder={
                        MT5_SERVER_PLACEHOLDERS[brokerProvider]?.[brokerAccountMode] ||
                        (brokerAccountMode === 'REAL' ? 'Broker-Live' : 'Broker-Demo')
                      }
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                      MT5 Terminal Path (Optional)
                    </label>
                    <input
                      type="text"
                      value={mt5TerminalPath}
                      onChange={(e) => setMt5TerminalPath(e.target.value)}
                      placeholder="Leave blank for autodetection"
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>
              )}

              {brokerProvider === 'KRAKEN_SPOT' && (
                <div className="border-t border-zinc-800 pt-3 space-y-3">
                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-emerald-400 mb-1">
                      EU MiCA Regulated Quote Currency (USDT Strictly Disabled)
                    </label>
                    <select
                      value={krakenQuoteCurrency}
                      onChange={(e) => setKrakenQuoteCurrency(e.target.value === 'USDC' ? 'USDC' : 'EUR')}
                      className="w-full bg-black border border-emerald-500/40 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    >
                      <option value="EUR">EUR — Euro Spot Pairs (All 13 Crypto Majors &amp; Altcoins)</option>
                      <option value="USDC">USDC — MiCA Regulated USD Coin (10 Supported Pairs)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1">
                      Kraken {brokerAccountMode === 'REAL' ? 'LIVE Trade-Only' : 'Optional Validation'} API Key
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={krakenApiKey}
                      onChange={(e) => setKrakenApiKey(e.target.value)}
                      placeholder={brokerAccountMode === 'REAL' ? 'Enter Kraken Trade-Only API Key' : 'Optional in Paper Mode (uses live Kraken public feed)'}
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1">
                      Kraken {brokerAccountMode === 'REAL' ? 'LIVE' : 'Optional'} Private Key (Base64)
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={krakenSecretKey}
                      onChange={(e) => setKrakenSecretKey(e.target.value)}
                      placeholder="Base64 API Private Key"
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/35 text-[8px] text-zinc-300 leading-relaxed">
                    <strong className="text-emerald-300 uppercase">Mandatory Non-Custodial Key Guard:</strong>{' '}
                    Enable ONLY <strong>Query Funds</strong>, <strong>Query Open Orders &amp; Trades</strong>, and <strong>Create &amp; Modify Orders</strong>.{' '}
                    <strong className="text-red-300">Leave &ldquo;Withdraw Funds&rdquo; DISABLED</strong> — ARGUS probes read-only <code>WithdrawStatus</code> on connect and hard-rejects any key with withdrawal rights.
                  </div>
                </div>
              )}

              {brokerProvider === 'ALPACA' && (
                <div className="border-t border-zinc-800 pt-3 space-y-3">
                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1">
                      Alpaca {brokerAccountMode === 'REAL' ? 'LIVE (Real Money)' : 'PAPER'} API Key ID
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={alpacaApiKey}
                      onChange={(e) => setAlpacaApiKey(e.target.value)}
                      placeholder={brokerAccountMode === 'REAL' ? 'Enter Live API Key ID (AK...)' : 'Enter Paper API Key ID (PK...)'}
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1">
                      Alpaca {brokerAccountMode === 'REAL' ? 'LIVE (Real Money)' : 'PAPER'} Secret Key
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={alpacaSecretKey}
                      onChange={(e) => setAlpacaSecretKey(e.target.value)}
                      placeholder={`Enter ${brokerAccountMode === 'REAL' ? 'Live' : 'Paper'} Secret Key`}
                      className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <p className="text-[9px] text-zinc-500">
                    Paper and Live credentials are saved in separate encrypted slots so you can switch between Paper and Live anytime without re-typing keys.
                  </p>
                </div>
              )}

              {(vaultModalNotice || brokerConnectionMessage) && (
                <div
                  className={`p-2.5 rounded-lg border text-[10px] leading-relaxed break-words ${
                    vaultModalNotice?.type === 'error'
                      ? 'bg-red-950/60 border-red-500/60 text-red-200'
                      : vaultModalNotice?.type === 'success'
                        ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
                        : 'bg-cyan-950/45 border-cyan-500/45 text-cyan-100'
                  }`}
                >
                  {vaultModalNotice?.text || brokerConnectionMessage}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isTestingBrokerConnection}
                  onClick={handleTestBrokerConnection}
                  className="px-3 py-2 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/70 disabled:opacity-50 disabled:cursor-not-allowed border border-cyan-500/40 text-cyan-300 text-[10px] font-bold uppercase flex items-center gap-1.5"
                >
                  {isTestingBrokerConnection ? (
                    <>
                      <RefreshCw size={12} className="animate-spin text-cyan-300" />
                      Testing...
                    </>
                  ) : (
                    'Test Connection'
                  )}
                </button>

                <button
                  type="button"
                  disabled={isTestingBrokerConnection}
                  onClick={handleClearBrokerProfile}
                  className="px-3 py-2 rounded-lg bg-red-950/60 hover:bg-red-900/70 disabled:opacity-50 border border-red-500/40 text-red-300 text-[10px] font-bold uppercase"
                >
                  Clear Profile
                </button>

                <button
                  type="button"
                  disabled={isTestingBrokerConnection}
                  onClick={handleCancelSettingsModal}
                  className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-400 text-[10px] font-bold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isTestingBrokerConnection}
                  className="px-5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-black text-[10px] font-black uppercase tracking-widest shadow-[0_0_15px_rgba(34,211,238,0.4)] flex items-center gap-1.5"
                >
                  <CheckCircle2 size={13} /> Save Vault
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TWO-STEP LIVE TRADING CONFIRMATION GATE MODAL */}
      {showLiveConfirmModal && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-950 border-2 border-red-500 rounded-2xl p-6 shadow-[0_0_30px_rgba(239,68,68,0.35)] font-mono space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-black uppercase tracking-widest text-red-400 flex items-center gap-2">
                <AlertTriangle size={18} className="text-red-400" /> Confirm LIVE (Real Money) Mode
              </h3>
              <button
                type="button"
                onClick={() => setShowLiveConfirmModal(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-red-950/30 border border-red-500/40 text-[10px] text-red-200 space-y-1.5 leading-relaxed">
              <div>
                You are switching <strong>{getBrokerLabel(brokerProvider)}</strong> from{' '}
                <span className="text-emerald-300 font-bold">PAPER</span> to{' '}
                <span className="text-red-400 font-black">LIVE (REAL MONEY)</span> execution.
              </div>
              <div className="text-zinc-300">
                • Active Vault Slot:{' '}
                <span className="text-white font-bold">
                  {liveSlotStatus.apiKey || liveSlotStatus.login || 'Verified Live Key'}
                </span>
              </div>
              <div className="text-zinc-300">
                • Strategy: <span className="text-cyan-300 font-bold">Quant V4 Daily Harvester (24h Max Hold)</span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-[10px] text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={liveRiskAccepted}
                onChange={(e) => setLiveRiskAccepted(e.target.checked)}
                className="mt-0.5 accent-red-500"
              />
              <span>
                I understand that enabling Live Mode will route real-money market orders to my connected{' '}
                <strong>{getBrokerLabel(brokerProvider)}</strong> account when Autopilot is turned ON.
              </span>
            </label>

            <div className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800 space-y-2 text-[9px]">
              <label className="flex items-start gap-2 text-cyan-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={liveAltcoinOptIn}
                  onChange={(e) => setLiveAltcoinOptIn(e.target.checked)}
                  className="mt-0.5 accent-cyan-400"
                />
                <span>
                  <strong>Optional Altcoin Live Opt-In:</strong> Keep curated liquid altcoins enabled on entry to Live Mode (if unchecked, altcoins start deselected by default for safety).
                </span>
              </label>

              {(liveAltcoinOptIn || brokerProvider === 'KRAKEN_SPOT') && (
                <label className="flex items-start gap-2 text-amber-200 cursor-pointer select-none pt-1.5 border-t border-zinc-800">
                  <input
                    type="checkbox"
                    checked={liveAltcoinAckAccepted}
                    onChange={(e) => setLiveAltcoinAckAccepted(e.target.checked)}
                    className="mt-0.5 accent-amber-400"
                  />
                  <span>
                    I acknowledge crypto/altcoin execution risks (volatility, order-book slippage, exchange fees), confirm my Kraken/broker API key has <strong>Withdraw Funds disabled</strong>, and accept responsibility for local tax reporting (incl. Greek AADE).
                  </span>
                </label>
              )}
            </div>

            <div>
              <label className="block text-[9px] font-black uppercase tracking-wider text-red-400 mb-1">
                Type &ldquo;LIVE&rdquo; to unlock Real-Money Execution
              </label>
              <input
                type="text"
                value={liveConfirmText}
                onChange={(e) => setLiveConfirmText(e.target.value)}
                placeholder="Type LIVE in capital letters"
                className="w-full bg-black border border-red-500/50 focus:border-red-400 rounded-lg px-3 py-2 text-xs text-white outline-none uppercase"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLiveConfirmModal(false)}
                className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[10px] font-bold uppercase"
              >
                Stay in Paper Mode
              </button>
              <button
                type="button"
                disabled={
                  !liveRiskAccepted ||
                  liveConfirmText.trim().toUpperCase() !== 'LIVE' ||
                  ((liveAltcoinOptIn || brokerProvider === 'KRAKEN_SPOT') && !liveAltcoinAckAccepted)
                }
                onClick={handleConfirmLiveSwitch}
                className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-widest shadow-[0_0_15px_rgba(239,68,68,0.5)]"
              >
                Arm Live Mode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLIENT EMAIL BINDING & AUTO-UNLOCK LICENSE MODAL */}
      {showLicenseModal && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-950 border border-cyan-500/50 rounded-2xl p-6 shadow-2xl font-mono space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-black uppercase tracking-widest text-cyan-400 flex items-center gap-2">
                <Key size={16} /> Client License &amp; Automated Billing
              </h3>
              {clientEmail && clientEmail.includes('@') && !needsPersonalUseAcceptance && (
                <button
                  type="button"
                  onClick={() => setShowLicenseModal(false)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            {effectiveLicenseRevoked && (
              <div className="p-3 rounded-lg bg-red-950/70 border border-red-500 text-[10px] text-red-100 space-y-1 leading-relaxed">
                <div className="font-black uppercase tracking-wider text-red-300 flex items-center gap-1.5">
                  <AlertTriangle size={14} /> License Revoked — Trading Suspended
                </div>
                <div>{revokedReason || 'License revoked for Terms of Service violation.'}</div>
                <div className="text-zinc-300">
                  Contact <strong className="text-white">aetheltech@gmail.com</strong> to appeal or request a commercial multi-account license.
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-[9px] font-black uppercase tracking-wider text-cyan-400">
                Registered B2B Client Email
              </label>
              <input
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="client@company.com"
                className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
              />
              <p className="text-[9px] text-zinc-400 leading-relaxed">
                Used exclusively for weekly license verification and Stripe invoice receipts. Broker credentials remain encrypted locally on your device.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-black border border-zinc-800 space-y-1 text-[10px]">
              <div className="flex justify-between text-zinc-400">
                <span>Weekly Verified Performance (Real HWM):</span>
                <span className="text-white font-bold">
                  {isFeeExemptPaperOrDemo
                    ? `${acctCcySymbol}0.00 (Demo/Paper Exempt)`
                    : `${acctCcySymbol}${effectiveWeeklyProfitUsd.toFixed(2)} ${acctCurrencyUpper}`}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>15% Weekly Telemetry Fee Due:</span>
                <span className="text-emerald-400 font-black">
                  {isFeeExemptPaperOrDemo
                    ? '€0.00 EUR (Exempt)'
                    : `€${platformFeeDueEur.toFixed(2)} EUR`}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Current License Counter:</span>
                <span className="text-cyan-300 font-bold">
                  {effectiveLicenseRevoked ? 'REVOKED' : `${licenseDaysLeft} Days Remaining`}
                </span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800 text-[9px] text-zinc-300 cursor-pointer select-none leading-relaxed">
              <input
                type="checkbox"
                checked={personalUseTermsAccepted}
                onChange={(e) => {
                  const accepted = Boolean(e.target.checked);
                  setPersonalUseTermsAccepted(accepted);
                  try {
                    localStorage.setItem(PERSONAL_USE_TERMS_STORAGE_KEY, String(accepted));
                  } catch {}
                }}
                className="mt-0.5 accent-cyan-400 shrink-0"
              />
              <span>
                I confirm this ARGUS license is for personal, single-user trading on my own authorized accounts, and will not be connected to commercial third-party trade-copiers, PAMM/MAM master accounts, or public signal-rebroadcasting services without written authorization from Aetheltech. I understand ARGUS is non-advisory execution software (MiFID II / EU MiCA) and that I remain responsible for my API permissions, trading risk, and applicable local tax reporting (including Greek AADE crypto/capital-gains obligations).
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={needsPersonalUseAcceptance && !String(clientEmail || '').includes('#')}
                onClick={async () => {
                  const rawInput = String(clientEmail || '').trim().toLowerCase();
                  let isFounderTokenMatch = false;
                  if (rawInput.includes('#')) {
                    if (window.argus?.verifyFounderToken) {
                      try {
                        const vRes = await window.argus.verifyFounderToken(rawInput);
                        isFounderTokenMatch = Boolean(vRes?.valid);
                      } catch {}
                    }
                    if (!isFounderTokenMatch) {
                      const digest = await sha256HexBrowser(`ARGUS_FOUNDER_SALT_V1::${rawInput}`);
                      isFounderTokenMatch = digest === FOUNDER_TOKEN_DIGEST;
                    }
                  }
                  if (isFounderTokenMatch) {
                    const founderEmail = 'aetheltech@gmail.com';
                    localStorage.setItem('argus_client_email', founderEmail);
                    localStorage.setItem('argus_founder_pin_verified', FOUNDER_STATE_DIGEST);
                    localStorage.setItem(PERSONAL_USE_TERMS_STORAGE_KEY, 'true');
                    localStorage.removeItem(LICENSE_REVOKED_STORAGE_KEY);
                    setClientEmail(founderEmail);
                    setFounderPinVerified(true);
                    setPersonalUseTermsAccepted(true);
                    setIsLicenseRevoked(false);
                    setRevokedReason('');
                    setLicenseDaysLeft(999);
                    setBridgeError(null);
                    setShowLicenseModal(false);
                    setStatusMessage('Founder Admin Unlimited License unlocked.');
                    return;
                  }
                  if (!personalUseTermsAccepted) {
                    setStatusMessage('Please accept the Personal-Use Single-Account License Terms first.');
                    return;
                  }
                  const clean = rawInput.split('#')[0].trim();
                  if (!clean || !clean.includes('@')) {
                    setStatusMessage('Please enter a valid corporate email address.');
                    return;
                  }
                  if (clean !== 'aetheltech@gmail.com') {
                    localStorage.removeItem('argus_founder_pin_verified');
                    setFounderPinVerified(false);
                  }
                  localStorage.setItem('argus_client_email', clean);
                  setClientEmail(clean);
                  const unlocked = await checkCloudLicenseStatus(clean, false);
                  if (!unlocked) {
                    if (!effectiveLicenseRevoked) {
                      setShowLicenseModal(false);
                    }
                    setStatusMessage(`Client email bound to ${clean}.`);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed border border-zinc-700 text-zinc-200 text-[10px] font-bold uppercase"
              >
                Save &amp; Check Status
              </button>

              <button
                type="button"
                disabled={isCheckoutLoading || effectiveLicenseRevoked || needsPersonalUseAcceptance}
                onClick={handleStripeCheckout}
                className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-black text-[10px] font-black uppercase tracking-widest shadow-[0_0_15px_rgba(34,211,238,0.4)] flex items-center gap-1.5"
              >
                <ExternalLink size={13} /> {isCheckoutLoading ? 'Generating...' : 'Pay Via Stripe'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PINE SCRIPT V5 INDICATOR & STRATEGY STUDIO MODAL */}
      {showPineModal && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="w-full max-w-2xl bg-zinc-950 border border-purple-500/50 rounded-2xl p-6 shadow-2xl font-mono space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-black uppercase tracking-widest text-purple-300 flex items-center gap-2">
                ⚡ ARGUS Pine Script v5 Strategy &amp; Indicator Studio
              </h3>
              <button
                type="button"
                onClick={() => setShowPineModal(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* FIXED STRATEGIES & MANUAL CUSTOM STRATEGY SELECTOR DROPDOWN */}
            <div className="p-3 rounded-xl bg-black border border-purple-500/40 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[9px] font-black uppercase tracking-wider text-purple-300">
                  Execution Strategy Engine (Fixed Presets or Manual Custom Strategy)
                </label>
                <span className="text-[8px] px-2 py-0.5 rounded bg-purple-950 text-purple-200 border border-purple-500/40 font-bold">
                  {pineConfig.strategyPreset === 'CUSTOM_MANUAL'
                    ? '🛠️ MANUAL / CUSTOM STRATEGY UNLOCKED'
                    : pineConfig.strategyPreset === 'MARKOV_SMC_VOTING'
                      ? '🔀 MARKOV + SMC 11-INDICATOR VOTING ACTIVE'
                      : pineConfig.strategyPreset === 'STOCHASTIC_SMC'
                        ? '📡 STOCHASTIC 8,3,3 + SMC REGIME ACTIVE'
                        : pineConfig.strategyPreset === 'APEX_5M_HYBRID'
                          ? '⚡ 5M APEX WHALE & SCALPER ACTIVE'
                          : '🛡️ 1H/15M INSTITUTIONAL ACTIVE'}
                </span>
              </div>
              <select
                value={pineConfig.strategyPreset || 'APEX_5M_HYBRID'}
                onChange={(e) => {
                  const preset = e.target.value;
                  if (preset === 'CUSTOM_MANUAL') {
                    setPineConfig({
                      ...pineConfig,
                      enabled: true,
                      strategyPreset: 'CUSTOM_MANUAL',
                      emaFast: pineConfig.emaFast || 9,
                      emaSlow: pineConfig.emaSlow || 21,
                      rsiLength: pineConfig.rsiLength || 14,
                      rsiBuyMax: pineConfig.rsiBuyMax || 64.0,
                      minConviction: pineConfig.minConviction || 60.0,
                      stopLossPct: pineConfig.stopLossPct || 0.70,
                      takeProfitPct: pineConfig.takeProfitPct || 1.50,
                      manualLotSize: pineConfig.manualLotSize || Number(fixedLotSize) || 0.10,
                      scriptText: `//@version=5\nstrategy("User Custom Manual Strategy", overlay=true)\nemaFast = ta.ema(close, ${pineConfig.emaFast || 9})\nemaSlow = ta.ema(close, ${pineConfig.emaSlow || 21})\nrsiVal  = ta.rsi(close, ${pineConfig.rsiLength || 14})\nlongCond = emaFast > emaSlow and rsiVal <= ${pineConfig.rsiBuyMax || 64.0}\nif (longCond)\n    strategy.entry("CUSTOM_MANUAL_LONG", strategy.long)`
                    });
                  } else if (preset === 'STOCHASTIC_SMC') {
                    setPineConfig({
                      ...pineConfig,
                      enabled: true,
                      strategyPreset: 'STOCHASTIC_SMC',
                      rsiBuyMax: 65.0,
                      minConviction: 60.0,
                      stopLossPct: 0.65,
                      takeProfitPct: 1.50,
                      scriptText: `//@version=5\nstrategy("Stochastic 8,3,3 + SMC Regime Strategy", overlay=true)\n// H1 Regime Filter (EMA50/200 + EMA21 Slope) blocks sideways markets\n// Votes: BOS M15 (4), CHoCH M5 (3), Stoch 8,3,3 (2), EMA 9/21 M5 (2), Engulfing M5 (2), RSI M5 (2), BOS H1 (1), EMA H1 (1)\nk = ta.sma(ta.stoch(close, high, low, 8), 3)\nd = ta.sma(k, 3)\nif (k < 20 or k > d)\n    strategy.entry("STOCH_SMC_LONG", strategy.long)`
                    });
                  } else if (preset === 'MARKOV_SMC_VOTING') {
                    setPineConfig({
                      ...pineConfig,
                      enabled: true,
                      strategyPreset: 'MARKOV_SMC_VOTING',
                      rsiBuyMax: 65.0,
                      minConviction: 62.0,
                      stopLossPct: 0.65,
                      takeProfitPct: 1.60,
                      scriptText: `//@version=5\nstrategy("Switching Markov Chains + 2-Level SMC Voting", overlay=true)\n// Level 1 Filters: H1 EMA50/200 Regime + M15 Markov (Volatility & Efficiency Ratio) + M5 SMA20 + M5 3-Candle Filter\n// Level 2 Voting (17 Max Votes): BOS M15 (4, Tie-Breaker), CHoCH M5 (3), RSI M5 (2), EMA 9/21 M5 (2), Engulfing M5 (2), Stoch 8,3,3 M5 (2), BOS H1 (1), EMA H1 (1)\nsma20 = ta.sma(close, 20)\nif (close > sma20)\n    strategy.entry("MARKOV_SMC_LONG", strategy.long)`
                    });
                  } else if (preset === 'APEX_5M_HYBRID') {
                    setPineConfig({
                      ...pineConfig,
                      enabled: true,
                      strategyPreset: 'APEX_5M_HYBRID',
                      rsiBuyMax: 66.0,
                      minConviction: 60.0,
                      stopLossPct: 0.65,
                      takeProfitPct: 1.50,
                      scriptText: `//@version=5\nstrategy("ARGUS 5m Apex Whale & ECN Scalper", overlay=true)\nemaFast = ta.ema(close, 9)\nemaSlow = ta.ema(close, 21)\nrsiVal  = ta.rsi(close, 14)\nlongCond = emaFast >= emaSlow and rsiVal >= 40 and rsiVal <= 66\nif (longCond)\n    strategy.entry("ARGUS_5M_APEX", strategy.long)`
                    });
                  } else {
                    setPineConfig({
                      ...pineConfig,
                      enabled: true,
                      strategyPreset: 'QUANT_V4_1H_15M',
                      rsiBuyMax: 62.0,
                      minConviction: 60.0,
                      stopLossPct: 0.85,
                      takeProfitPct: 1.50,
                      scriptText: `//@version=5\nstrategy("ARGUS Quant V4 Institutional (1H/15m)", overlay=true)\nemaFast = ta.ema(close, 9)\nemaSlow = ta.ema(close, 21)\nemaMacro = ta.ema(close, 50)\nrsiVal  = ta.rsi(close, 14)\nlongCond = emaFast > emaSlow and close > emaMacro and rsiVal < 62.0\nif (longCond)\n    strategy.entry("ARGUS_V4_LONG", strategy.long)`
                    });
                  }
                }}
                className="w-full bg-zinc-950 border border-purple-500/50 focus:border-cyan-400 rounded-lg px-3 py-2 text-xs text-white font-bold outline-none"
              >
                <option value="QUANT_V4_1H_15M">
                  Preset 1: Quant V4 Institutional (1H / 15m Structural Trend)
                </option>
                <option value="APEX_5M_HYBRID">
                  Preset 2: 5m Apex Whale &amp; ECN Scalper (5m Swing-Wave + 0%-Fee Stock/ETF Scalper)
                </option>
                <option value="STOCHASTIC_SMC">
                  Preset 3: Stochastic Strategy (Stochastic 8,3,3 + CHoCH/BOS SMC + H1 Regime Filter)
                </option>
                <option value="MARKOV_SMC_VOTING">
                  Preset 4: Switching Markov Chains Strategy (2-Level Markov + 11-Indicator SMC Voting)
                </option>
                <option value="CUSTOM_MANUAL">
                  Preset 5: Manual / Custom Strategy (Unlock Custom Parameters, Lot Size &amp; Pine Script)
                </option>
              </select>
              <p className="text-[8px] text-zinc-400 leading-relaxed">
                {pineConfig.strategyPreset === 'CUSTOM_MANUAL'
                  ? 'Manual / Custom Strategy Mode: Unlocks custom EMA Fast/Slow, RSI Ceiling, Min Conviction, Stop-Loss %, Take-Profit %, Manual Lot Size, and Custom Pine Script below without interfering with Fixed Presets 1–4.'
                  : '🔒 Fixed Preset Active: Manual inputs below are locked so they cannot interfere with this preset. Select "Preset 5: Manual / Custom Strategy" above to unlock custom parameters and manual lot size.'}
              </p>

              {/* UNIVERSAL RISK % & CHOP FILTER (APPLIES ACROSS ALL PRESETS 1–5) */}
              <div className="pt-2 mt-1 border-t border-zinc-800 grid grid-cols-2 gap-3 items-center text-[9px]">
                <label className="flex items-center gap-2 text-emerald-300 font-bold cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pineConfig.chopFilter !== false}
                    onChange={(e) => {
                      const updated = { ...pineConfig, chopFilter: e.target.checked };
                      setPineConfig(updated);
                      localStorage.setItem('argus_pine_config', JSON.stringify(updated));
                    }}
                    className="accent-emerald-400"
                  />
                  <span>Universal Chop &amp; Efficiency Filter (Blocks Sideways Markets)</span>
                </label>

                <div className="flex items-center justify-end gap-2">
                  <span className="text-cyan-300 font-bold">Risk % Per Trade (SL Risk):</span>
                  <input
                    type="number"
                    min="0.25"
                    max="3.00"
                    step="0.25"
                    value={pineConfig.riskPctPerTrade ?? 1.0}
                    onChange={(e) => {
                      const val = Math.max(0.25, Math.min(3.0, Number(e.target.value) || 1.0));
                      const updated = { ...pineConfig, riskPctPerTrade: val };
                      setPineConfig(updated);
                      localStorage.setItem('argus_pine_config', JSON.stringify(updated));
                    }}
                    className="w-16 bg-zinc-950 border border-cyan-500/50 rounded px-2 py-1 text-white font-black text-right"
                  />
                </div>
              </div>
            </div>

            {/* WALK-FORWARD HISTORICAL BACKTESTER (v1.1.2 MULTI-MONTH ENGINE) */}
            <div className="p-3 rounded-xl bg-black border border-cyan-500/40 space-y-2 text-[9px]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="font-black uppercase tracking-wider text-cyan-300">
                    📊 Multi-Month Walk-Forward Backtester ({argusSymbol} · {pineConfig.strategyPreset || 'APEX_5M_HYBRID'})
                  </span>
                  <div className="text-[8px] text-zinc-400">
                    Bisect zero-lookahead H1/M15 alignment · Next-bar open fills · Spread Gate · Risk Lot Sizing · Gap Protection
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
                    {[1, 3, 6, 12].map((mVal) => (
                      <button
                        key={mVal}
                        type="button"
                        onClick={() => setBacktestMonths(mVal)}
                        className={`px-2 py-1 rounded text-[8px] font-black uppercase transition-all ${
                          backtestMonths === mVal
                            ? 'bg-cyan-500 text-black'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                        title={`Simulate ${mVal} month(s) of historical candles (cached locally in argus_bt_cache)`}
                      >
                        {mVal}M
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={backtestRunning}
                    onClick={handleRunStrategyBacktest}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-black font-black uppercase tracking-wider text-[9px] shrink-0"
                  >
                    {backtestRunning ? `Simulating ${backtestMonths}M...` : `Run ${backtestMonths}M Backtest`}
                  </button>

                  {backtestResult?.success && (backtestResult.allTrades?.length > 0 || backtestResult.recentTrades?.length > 0) && (
                    <button
                      type="button"
                      onClick={handleExportBacktestCsv}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/50 text-emerald-300 font-black uppercase tracking-wider text-[8px] shrink-0"
                      title="Export all simulated trades to CSV"
                    >
                      📥 Export CSV
                    </button>
                  )}
                </div>
              </div>

              {backtestResult && (
                backtestResult.success ? (
                  <div className="space-y-2 pt-1">
                    {backtestResult.historyWarning && (
                      <div className="text-[8px] text-amber-300 bg-amber-950/40 border border-amber-500/40 rounded px-2 py-1 flex items-center justify-between">
                        <span>⚠️ {backtestResult.historyWarning}</span>
                        <span className="text-zinc-400">{backtestResult.barsEvaluated} bars</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[8px] text-zinc-400 px-0.5">
                      <span>
                        Window: <strong className="text-zinc-200">{backtestResult.dataFrom || '—'} → {backtestResult.dataTo || '—'}</strong> ({backtestResult.barsEvaluated} × {backtestResult.timeframe} bars)
                      </span>
                      <span>
                        Gates Blocked — Chop: <strong className="text-amber-300">{backtestResult.skippedByChopGate ?? 0}</strong> · Spread: <strong className="text-cyan-300">{backtestResult.skippedBySpreadGate ?? 0}</strong> · Risk: <strong className="text-purple-300">{backtestResult.skippedByRiskGate ?? 0}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-6 gap-1.5 text-center">
                      <div className="p-1.5 rounded bg-zinc-950 border border-zinc-800">
                        <div className="text-[7px] text-zinc-400 uppercase">Trades</div>
                        <div className="text-[10px] font-black text-white">
                          {backtestResult.totalTrades} ({backtestResult.wins}W/{backtestResult.losses}L)
                        </div>
                      </div>
                      <div className="p-1.5 rounded bg-zinc-950 border border-zinc-800">
                        <div className="text-[7px] text-zinc-400 uppercase">Win Rate</div>
                        <div className={`text-[10px] font-black ${Number(backtestResult.winRate) >= 50 ? 'text-emerald-400' : 'text-amber-300'}`}>
                          {backtestResult.winRate}%
                        </div>
                      </div>
                      <div className="p-1.5 rounded bg-zinc-950 border border-zinc-800">
                        <div className="text-[7px] text-zinc-400 uppercase">Profit Factor</div>
                        <div className={`text-[10px] font-black ${Number(backtestResult.profitFactor) >= 1.2 ? 'text-emerald-400' : 'text-amber-300'}`}>
                          {backtestResult.profitFactor}
                        </div>
                      </div>
                      <div className="p-1.5 rounded bg-zinc-950 border border-zinc-800">
                        <div className="text-[7px] text-zinc-400 uppercase">Expectancy (R)</div>
                        <div className={`text-[10px] font-black ${Number(backtestResult.expectancyR) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {Number(backtestResult.expectancyR) >= 0 ? '+' : ''}{backtestResult.expectancyR}R
                        </div>
                      </div>
                      <div className="p-1.5 rounded bg-zinc-950 border border-zinc-800">
                        <div className="text-[7px] text-zinc-400 uppercase">Max Drawdown</div>
                        <div className="text-[10px] font-black text-amber-300">
                          -{backtestResult.maxDrawdownPct}% ({backtestResult.maxDrawdownR}R)
                        </div>
                      </div>
                      <div className="p-1.5 rounded bg-zinc-950 border border-zinc-800">
                        <div className="text-[7px] text-zinc-400 uppercase">Net Return</div>
                        <div className={`text-[10px] font-black ${Number(backtestResult.netReturnPct) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {Number(backtestResult.netReturnPct) >= 0 ? '+' : ''}{backtestResult.netReturnPct}% ({Number(backtestResult.netReturnR) >= 0 ? '+' : ''}{backtestResult.netReturnR}R)
                        </div>
                      </div>
                    </div>

                    {Array.isArray(backtestResult.monthlyBreakdown) && backtestResult.monthlyBreakdown.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pt-0.5">
                        {backtestResult.monthlyBreakdown.map((mb) => (
                          <div
                            key={mb.month}
                            className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 shrink-0 text-[8px] flex items-center gap-1.5"
                          >
                            <span className="text-zinc-400 font-bold">{mb.month}:</span>
                            <span className={Number(mb.netR) >= 0 ? 'text-emerald-400 font-black' : 'text-red-400 font-black'}>
                              {Number(mb.netR) >= 0 ? '+' : ''}{mb.netR}R
                            </span>
                            <span className="text-zinc-500">
                              ({mb.wins}W/{mb.losses}L · {mb.winRate}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[9px] text-red-300 bg-red-950/40 border border-red-500/40 rounded p-2">
                    {backtestResult.error || 'Backtest could not complete.'}
                  </div>
                )
              )}
            </div>

            {(() => {
              const isManualUnlocked = pineConfig.strategyPreset === 'CUSTOM_MANUAL';
              return (
                <div className={`space-y-3 transition-opacity ${isManualUnlocked ? 'opacity-100' : 'opacity-45 pointer-events-none select-none'}`}>
                  {/* CHART INDICATOR OVERLAY TOGGLES */}
                  <div>
                    <div className="text-[9px] font-black uppercase tracking-wider text-cyan-400 mb-1.5 flex items-center justify-between">
                      <span>Active TradingView Chart Indicators (Click to Toggle)</span>
                      {!isManualUnlocked && (
                        <span className="text-amber-300 text-[8px]">🔒 Select Preset 5 (Manual) to Edit</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['RSI', 'EMA', 'MACD', 'BB', 'VWAP', 'ICHIMOKU', 'STOCH'].map((ind) => {
                        const active = tvIndicators.includes(ind);
                        return (
                          <button
                            key={ind}
                            type="button"
                            disabled={!isManualUnlocked}
                            onClick={() => {
                              setTvIndicators((prev) =>
                                prev.includes(ind) ? prev.filter((x) => x !== ind) : [...prev, ind]
                              );
                            }}
                            className={`px-2.5 py-1 rounded text-[9px] font-black border transition-all ${
                              active
                                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400'
                                : 'bg-black text-zinc-500 border-zinc-800 hover:text-white'
                            }`}
                          >
                            {active ? '✓ ' : '+ '}
                            {ind}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* LIVE ENGINE EXECUTION PARAMETERS + MANUAL LOT SIZE */}
                  <div className="grid grid-cols-4 gap-2 text-[9px]">
                    <div>
                      <label className="block text-zinc-400 mb-1">EMA Fast / Slow</label>
                      <div className="grid grid-cols-2 gap-1">
                        <input
                          type="number"
                          min="2"
                          max="100"
                          disabled={!isManualUnlocked}
                          value={pineConfig.emaFast ?? 9}
                          onChange={(e) => setPineConfig({ ...pineConfig, emaFast: Number(e.target.value) })}
                          className="w-full bg-black border border-zinc-800 rounded px-1.5 py-1 text-white"
                          title="Fast EMA Period"
                        />
                        <input
                          type="number"
                          min="5"
                          max="200"
                          disabled={!isManualUnlocked}
                          value={pineConfig.emaSlow ?? 21}
                          onChange={(e) => setPineConfig({ ...pineConfig, emaSlow: Number(e.target.value) })}
                          className="w-full bg-black border border-zinc-800 rounded px-1.5 py-1 text-white"
                          title="Slow EMA Period"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-zinc-400 mb-1">Max BUY RSI Ceiling</label>
                      <input
                        type="number"
                        step="0.5"
                        disabled={!isManualUnlocked}
                        value={pineConfig.rsiBuyMax}
                        onChange={(e) => setPineConfig({ ...pineConfig, rsiBuyMax: Number(e.target.value) })}
                        className="w-full bg-black border border-zinc-800 rounded px-2 py-1 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-400 mb-1">Min Conviction (0-100)</label>
                      <input
                        type="number"
                        step="1"
                        disabled={!isManualUnlocked}
                        value={pineConfig.minConviction}
                        onChange={(e) => setPineConfig({ ...pineConfig, minConviction: Number(e.target.value) })}
                        className="w-full bg-black border border-zinc-800 rounded px-2 py-1 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-purple-300 font-bold mb-1">Manual Lot Size (Lots)</label>
                      <input
                        type="number"
                        min="0.01"
                        max="100"
                        step="0.01"
                        disabled={!isManualUnlocked}
                        value={pineConfig.manualLotSize ?? 0.10}
                        onChange={(e) => setPineConfig({ ...pineConfig, manualLotSize: Number(e.target.value) })}
                        className="w-full bg-black border border-purple-500/60 rounded px-2 py-1 text-white font-bold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-[9px]">
                    <div>
                      <label className="block text-zinc-400 mb-1">Stop-Loss (%)</label>
                      <input
                        type="number"
                        step="0.05"
                        disabled={!isManualUnlocked}
                        value={pineConfig.stopLossPct}
                        onChange={(e) => setPineConfig({ ...pineConfig, stopLossPct: Number(e.target.value) })}
                        className="w-full bg-black border border-zinc-800 rounded px-2 py-1 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-400 mb-1">Take-Profit (%)</label>
                      <input
                        type="number"
                        step="0.10"
                        disabled={!isManualUnlocked}
                        value={pineConfig.takeProfitPct}
                        onChange={(e) => setPineConfig({ ...pineConfig, takeProfitPct: Number(e.target.value) })}
                        className="w-full bg-black border border-zinc-800 rounded px-2 py-1 text-white"
                      />
                    </div>
                  </div>

                  {/* PINE SCRIPT EDITOR */}
                  <div>
                    <label className="block text-[9px] font-black uppercase tracking-wider text-purple-300 mb-1">
                      Custom Pine Script v5 Strategy Definition
                    </label>
                    <textarea
                      rows={5}
                      disabled={!isManualUnlocked}
                      value={pineConfig.scriptText}
                      onChange={(e) => setPineConfig({ ...pineConfig, scriptText: e.target.value })}
                      className="w-full bg-black border border-zinc-800 focus:border-purple-400 rounded-lg p-3 text-[10px] text-emerald-300 font-mono outline-none"
                    />
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-between pt-2">
              <span className="text-[9px] text-zinc-500">
                Parameters sync directly into the ARGUS Quant V4 Python Engine.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPineModal(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[10px] font-bold uppercase"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('argus_pine_config', JSON.stringify(pineConfig));
                    if (
                      pineConfig.strategyPreset === 'CUSTOM_MANUAL' &&
                      Number(pineConfig.manualLotSize) > 0
                    ) {
                      const lotStr = String(pineConfig.manualLotSize);
                      setFixedLotSize(lotStr);
                      setReinvestMode('FIXED_LOT');
                      localStorage.setItem('argus_fixed_lot_size', lotStr);
                      localStorage.setItem('argus_reinvest_mode', 'FIXED_LOT');
                    }
                    setShowPineModal(false);
                    setStatusMessage(
                      pineConfig.strategyPreset === 'CUSTOM_MANUAL'
                        ? `Custom Manual Strategy compiled & applied (Lot Size: ${Number(pineConfig.manualLotSize || 0.1).toFixed(2)}).`
                        : `Preset Strategy (${pineConfig.strategyPreset}) compiled & applied.`
                    );
                    invokeArgusBridge('GET_L2', argusSymbol);
                  }}
                  className="px-5 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-black text-[10px] font-black uppercase tracking-widest"
                >
                  Compile &amp; Apply Strategy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMPLIANCE & PROP FIRM EQUITY GUARD MODAL (PER BROKER + MODE SLOT) */}
      {showGuardModal && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="w-full max-w-2xl bg-zinc-950 border border-emerald-500/50 rounded-2xl p-6 shadow-2xl font-mono space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 className="text-sm font-black uppercase tracking-widest text-emerald-400 flex items-center gap-2">
                  <Shield size={16} /> Compliance &amp; Prop Firm Equity Guard
                </h3>
                <p className="text-[9px] text-zinc-400 mt-0.5">
                  Isolated Profile Slot:{' '}
                  <strong className="text-cyan-300">
                    {getBrokerLabel(brokerProvider)} ({brokerAccountMode})
                  </strong>{' '}
                  — rules saved here never affect other brokers or windows.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuardModal(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* LIVE GUARD TELEMETRY STRIP */}
            {guardStatus && (
              <div className="grid grid-cols-5 gap-2 text-center text-[9px]">
                <div className="p-2 rounded-lg bg-black border border-zinc-800">
                  <div className="text-[7px] text-zinc-500 uppercase">Status</div>
                  <div className={`font-black mt-0.5 ${guardStatus.locked ? 'text-red-400' : guardConfig.enabled ? 'text-emerald-400' : 'text-zinc-400'}`}>
                    {guardStatus.status || (guardConfig.enabled ? 'ARMED' : 'OFF')}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-black border border-zinc-800">
                  <div className="text-[7px] text-zinc-500 uppercase">Daily DD Used</div>
                  <div className="font-black text-amber-300 mt-0.5">
                    -{Number(guardStatus.dailyLossUsedPct || 0).toFixed(2)}%
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-black border border-zinc-800">
                  <div className="text-[7px] text-zinc-500 uppercase">Daily Room Left</div>
                  <div className="font-black text-cyan-300 mt-0.5">
                    {Number(guardStatus.remainingDailyRoomPct || 0).toFixed(2)}%
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-black border border-zinc-800">
                  <div className="text-[7px] text-zinc-500 uppercase">Max DD / Total P/L</div>
                  <div className="font-black text-white mt-0.5">
                    -{Number(guardStatus.maxLossUsedPct || 0).toFixed(2)}% / {Number(guardStatus.totalProfitPct || 0) >= 0 ? '+' : ''}{Number(guardStatus.totalProfitPct || 0).toFixed(2)}%
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-black border border-zinc-800">
                  <div className="text-[7px] text-zinc-500 uppercase">MT5 Reqs Today</div>
                  <div className="font-black text-purple-300 mt-0.5">
                    {guardStatus.mt5DailyRequests ?? 0} / {guardConfig.maxDailyRequests}
                  </div>
                </div>
              </div>
            )}

            {/* STARTER PRESET AUTOFILL BUTTONS */}
            <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-wider text-cyan-400">
                  Quick Starter Presets (Fully Editable)
                </span>
                <label className="flex items-center gap-2 text-[10px] font-black cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(guardConfig.enabled)}
                    onChange={(e) =>
                      setGuardConfig((prev) => ({
                        ...prev,
                        enabled: e.target.checked,
                        preset: e.target.checked
                          ? prev.preset === 'CUSTOM_OFF'
                            ? 'CUSTOM'
                            : prev.preset
                          : 'CUSTOM_OFF'
                      }))
                    }
                    className="accent-emerald-400"
                  />
                  <span className={guardConfig.enabled ? 'text-emerald-400' : 'text-zinc-400'}>
                    {guardConfig.enabled ? '● GUARD ENABLED' : '○ GUARD OFF'}
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => applyGuardPreset('FTMO_2STEP_SAFE')}
                  className={`p-2 rounded-lg border text-left text-[9px] transition-all ${
                    guardConfig.enabled && guardConfig.preset === 'FTMO_2STEP_SAFE'
                      ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-cyan-500/50'
                  }`}
                >
                  <div className="font-black">FTMO 2-Step Safe</div>
                  <div className="text-[8px] text-zinc-400 mt-0.5">-3.5% Daily · -8% Static · +10% TP · 60s Hold</div>
                </button>
                <button
                  type="button"
                  onClick={() => applyGuardPreset('FTMO_1STEP_SAFE')}
                  className={`p-2 rounded-lg border text-left text-[9px] transition-all ${
                    guardConfig.enabled && guardConfig.preset === 'FTMO_1STEP_SAFE'
                      ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-cyan-500/50'
                  }`}
                >
                  <div className="font-black">FTMO 1-Step Safe</div>
                  <div className="text-[8px] text-zinc-400 mt-0.5">-2% Daily · -8% EOD Trail · +2% Day Cap · 60s</div>
                </button>
                <button
                  type="button"
                  onClick={() => applyGuardPreset('CUSTOM_OFF')}
                  className={`p-2 rounded-lg border text-left text-[9px] transition-all ${
                    !guardConfig.enabled
                      ? 'bg-zinc-900 border-zinc-600 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                  }`}
                >
                  <div className="font-black">Custom / Off</div>
                  <div className="text-[8px] text-zinc-500 mt-0.5">Disable account-level guard on this slot</div>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveGuardConfig} className="space-y-3 text-[9px]">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-zinc-400 mb-1">Starting Capital (0 = Auto)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={guardConfig.startingCapital}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', startingCapital: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-amber-300 font-bold mb-1">Daily Loss Guard (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.25"
                    value={guardConfig.dailyLossPct}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', dailyLossPct: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-black border border-amber-500/40 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Daily Reset Hour (UTC 0-23)</label>
                  <input
                    type="number"
                    min="0"
                    max="23"
                    step="1"
                    value={guardConfig.dailyResetHourUtc}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', dailyResetHourUtc: Math.max(0, Math.min(23, Number(e.target.value) || 0)) })
                    }
                    title="23 UTC = 00:00 CET (Prague / FTMO midnight reset)"
                    className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-red-300 font-bold mb-1">Max Drawdown Guard (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="80"
                    step="0.25"
                    value={guardConfig.maxLossPct}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', maxLossPct: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-black border border-red-500/40 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Max Drawdown Mode</label>
                  <select
                    value={guardConfig.maxLossMode}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', maxLossMode: e.target.value })
                    }
                    className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    <option value="STATIC">Static (From Starting Capital)</option>
                    <option value="TRAILING_EOD">Trailing End-of-Day (EOD Peak)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-emerald-300 font-bold mb-1">Profit Target Lock % (0 = Off)</label>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    step="0.5"
                    value={guardConfig.profitTargetPct}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', profitTargetPct: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-black border border-emerald-500/40 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-zinc-400 mb-1">Daily Profit Cap % (Consistency)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.25"
                    value={guardConfig.dailyProfitCapPct}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', dailyProfitCapPct: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-black border border-zinc-800 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-cyan-300 font-bold mb-1">Minimum Hold Time (TP Gate)</label>
                  <select
                    value={guardConfig.minHoldSeconds}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', minHoldSeconds: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-black border border-cyan-500/40 focus:border-cyan-400 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    <option value={0}>Off (0s — Instant TP)</option>
                    <option value={45}>45 Seconds (Quick-Strike Safe)</option>
                    <option value={60}>60 Seconds (Prop Recommended)</option>
                    <option value={120}>120 Seconds (Strict Prop)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-purple-300 font-bold mb-1">MT5 Max Requests / Day</label>
                  <input
                    type="number"
                    min="100"
                    max="10000"
                    step="100"
                    value={guardConfig.maxDailyRequests}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', maxDailyRequests: Number(e.target.value) || 1500 })
                    }
                    title="FTMO limit is 2,000/day; 1,500 leaves a safe buffer."
                    className="w-full bg-black border border-purple-500/40 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-black border border-cyan-500/30 space-y-2">
                <div className="text-[9px] font-black uppercase tracking-wider text-cyan-400">
                  Isolated Altcoin Risk Pool &amp; Multi-Stage Exit Controls (v1.2.2)
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-zinc-400 mb-1">Max Concurrent Altcoins (0-6)</label>
                    <input
                      type="number"
                      min="0"
                      max="6"
                      step="1"
                      value={guardConfig.maxAltcoinPositions ?? 2}
                      onChange={(e) =>
                        setGuardConfig({
                          ...guardConfig,
                          preset: 'CUSTOM',
                          maxAltcoinPositions: Math.max(0, Math.min(6, Number(e.target.value)))
                        })
                      }
                      className="w-full bg-zinc-950 border border-zinc-800 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-amber-300 font-bold mb-1">Altcoin Max Risk / Trade (%)</label>
                    <input
                      type="number"
                      min="0.25"
                      max="2.00"
                      step="0.05"
                      value={guardConfig.altcoinMaxRiskPct ?? 0.75}
                      onChange={(e) =>
                        setGuardConfig({
                          ...guardConfig,
                          preset: 'CUSTOM',
                          altcoinMaxRiskPct: Math.max(0.25, Math.min(2.0, Number(e.target.value) || 0.75))
                        })
                      }
                      className="w-full bg-zinc-950 border border-amber-500/40 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-emerald-300 font-bold mb-1">Momentum Time-Stop (Min)</label>
                    <input
                      type="number"
                      min="15"
                      max="360"
                      step="5"
                      value={guardConfig.altcoinTimeStopMinutes ?? 60}
                      onChange={(e) =>
                        setGuardConfig({
                          ...guardConfig,
                          preset: 'CUSTOM',
                          altcoinTimeStopMinutes: Math.max(15, Math.min(360, Number(e.target.value) || 60))
                        })
                      }
                      className="w-full bg-zinc-950 border border-emerald-500/40 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-black border border-zinc-800 flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(guardConfig.preWeekendClose)}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preset: 'CUSTOM', preWeekendClose: e.target.checked })
                    }
                    className="accent-cyan-400"
                  />
                  <span>Pre-Weekend Auto-Flat (Close ARGUS positions before Friday 16:45 ET close)</span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-zinc-400">Minutes before:</span>
                  <input
                    type="number"
                    min="5"
                    max="180"
                    step="5"
                    value={guardConfig.preWeekendCloseMinutes}
                    onChange={(e) =>
                      setGuardConfig({ ...guardConfig, preWeekendCloseMinutes: Number(e.target.value) || 30 })
                    }
                    className="w-16 bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-white text-right"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 text-[8px] text-zinc-400 leading-relaxed">
                <strong className="text-zinc-200">Safety &amp; Compliance Notice:</strong> Server-side Stop-Losses remain active from second 0 even when Minimum Hold Time is enabled (only Take-Profit and software profit exits wait for the hold timer). Equity Guards use proactive safety buffers to reduce drawdown breaches, but cannot guarantee protection against flash crashes, weekend gaps, slippage, or internet outages. Users remain solely responsible for configuring unique parameters and complying with their broker or prop-firm Terms of Service.
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleResetGuardLock(false)}
                    className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 text-[9px] font-bold uppercase"
                  >
                    Unlock Guard
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResetGuardLock(true)}
                    className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 text-[9px] font-bold uppercase"
                  >
                    Reset Baseline
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGuardModal(false)}
                    className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[10px] font-bold uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={guardSaving}
                    className="px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5"
                  >
                    <CheckCircle2 size={13} /> {guardSaving ? 'Saving...' : 'Save Guard Profile'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PURPLE BROKER & MARKET ADVISORY CENTER MODAL */}
      {showAdvisoryModal && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="w-full max-w-2xl bg-zinc-950 border border-purple-500/60 rounded-2xl p-6 shadow-[0_0_32px_rgba(168,85,247,0.22)] font-mono space-y-4 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-purple-500/30 pb-3 shrink-0">
              <div>
                <h3 className="text-sm font-black uppercase tracking-widest text-purple-300 flex items-center gap-2">
                  <Bell size={16} className="text-purple-400" /> Broker &amp; Market Advisory Center
                </h3>
                <p className="text-[9px] text-zinc-400 mt-0.5">
                  Active Broker Filter:{' '}
                  <strong className="text-purple-200">{getBrokerLabel(brokerProvider)}</strong>
                  {bulletinsUpdatedAt
                    ? ` · Feed Updated: ${new Date(bulletinsUpdatedAt).toLocaleString()}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={bulletinsLoading}
                  onClick={() => refreshAdvisoryBulletins(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-950/70 hover:bg-purple-900/70 border border-purple-500/40 text-purple-200 text-[9px] font-bold uppercase flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw size={12} className={bulletinsLoading ? 'animate-spin' : ''} /> Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdvisoryModal(false)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-3 pr-1">
              {activeBulletins.length === 0 ? (
                <div className="p-6 rounded-xl bg-black border border-zinc-800 text-center text-[10px] text-zinc-400">
                  No active maintenance windows, holiday schedule changes, or swap notices for{' '}
                  <strong className="text-white">{getBrokerLabel(brokerProvider)}</strong> right now.
                </div>
              ) : (
                activeBulletins.map((item) => {
                  const isHighlighted = selectedBulletinId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-xl bg-black border space-y-2.5 transition-all ${
                        isHighlighted
                          ? 'border-purple-400 ring-1 ring-purple-400/50 bg-purple-950/20'
                          : 'border-purple-500/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[8px] font-black uppercase ${
                                item.severity === 'HIGH'
                                  ? 'bg-purple-500/35 border border-purple-400 text-white'
                                  : item.severity === 'MEDIUM'
                                    ? 'bg-fuchsia-500/25 border border-fuchsia-400/60 text-fuchsia-200'
                                    : 'bg-zinc-900 border border-purple-500/40 text-purple-300'
                              }`}
                            >
                              {item.severity}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 text-[8px] font-bold uppercase">
                              {item.category}
                            </span>
                            {item.expiresAt && (
                              <span className="text-[8px] text-zinc-500">
                                Active through {new Date(item.expiresAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs font-black uppercase tracking-wider text-purple-100">
                            {item.title}
                          </h4>
                        </div>

                        {item.officialUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.argus?.openAdvisoryUrl) {
                                window.argus.openAdvisoryUrl(item.officialUrl);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-950/70 hover:bg-purple-800/70 border border-purple-400/50 text-purple-200 text-[9px] font-black uppercase flex items-center gap-1 shrink-0"
                          >
                            Official Notice <ExternalLink size={11} />
                          </button>
                        )}
                      </div>

                      {Array.isArray(item.details) && item.details.length > 0 ? (
                        <ul className="space-y-1 text-[10px] text-zinc-300 leading-relaxed pl-1">
                          {item.details.map((line, idx) => (
                            <li key={`${item.id}-d-${idx}`}>• {line}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[10px] text-zinc-300 leading-relaxed">{item.tickerText}</p>
                      )}

                      {Array.isArray(item.affectedSymbols) && item.affectedSymbols.length > 0 && (
                        <div className="pt-1.5 border-t border-zinc-900 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[8px] uppercase text-zinc-500 font-bold">Affected:</span>
                          {item.affectedSymbols.map((sym) => (
                            <span
                              key={`${item.id}-${sym}`}
                              className="px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-500/30 text-purple-200 text-[8px] font-bold"
                            >
                              {sym}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[8px] text-zinc-500 leading-relaxed">
                Informational advisory only — does not alter execution automatically. Always confirm exact holiday hours and overnight swap rates in your broker terminal.
              </span>
              <button
                type="button"
                onClick={() => setShowAdvisoryModal(false)}
                className="px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-black text-[10px] font-black uppercase tracking-widest shrink-0"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showJournalModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 font-mono"
          onClick={() => setShowJournalModal(false)}
        >
          <div
            className="w-full max-w-6xl max-h-[88vh] flex flex-col rounded-2xl border border-amber-500/45 bg-zinc-950 p-5 shadow-2xl space-y-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-3 shrink-0">
              <div>
                <h2 className="text-sm font-black uppercase tracking-widest text-amber-300 flex items-center gap-2">
                  <FileText size={16} className="text-amber-400" />
                  ARGUS Detailed Position &amp; Trade Journal
                </h2>
                <p className="text-[10px] text-zinc-400 mt-0.5">
                  Full lifecycle audit for {getBrokerLabel(brokerProvider)} ({brokerAccountMode}) — open time, entry price, close time, close price, hold duration, and exact gain/loss.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportPositionJournalCsv}
                  disabled={journalRows.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/50 text-amber-200 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                >
                  <Download size={12} /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setShowJournalModal(false)}
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white"
                  title="Close Journal (Esc)"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[9px] shrink-0">
              <span className="px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 font-bold">
                Active Open: {journalRows.filter((r) => r.status === 'OPEN').length}
              </span>
              <span className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-zinc-200 font-bold">
                Closed / Logged: {journalRows.filter((r) => r.status !== 'OPEN').length}
              </span>
              {(() => {
                const closedWithPl = journalRows.filter(
                  (r) => r.status === 'CLOSED' && typeof r.plUsd === 'number'
                );
                const netClosed = closedWithPl.reduce((acc, r) => acc + r.plUsd, 0);
                return (
                  <span
                    className={`px-2.5 py-1 rounded border font-bold ${
                      netClosed >= 0
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-red-500/10 border-red-500/30 text-red-300'
                    }`}
                  >
                    Journal Realized P&amp;L ({closedWithPl.length} closed):{' '}
                    {netClosed >= 0 ? '+' : '-'}
                    {acctCcySymbol}
                    {Math.abs(netClosed).toFixed(2)}
                  </span>
                );
              })()}
            </div>

            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar rounded-xl border border-zinc-800 bg-black/70">
              {journalRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-zinc-500">
                  No open or closed ARGUS positions recorded yet for this account slot.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-[10px]">
                  <thead className="sticky top-0 z-10 bg-zinc-900/95 border-b border-zinc-800 text-[9px] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Side / Asset</th>
                      <th className="py-2.5 px-3">Qty</th>
                      <th className="py-2.5 px-3">Opened At</th>
                      <th className="py-2.5 px-3 text-right">Open Price</th>
                      <th className="py-2.5 px-3">Closed At</th>
                      <th className="py-2.5 px-3 text-right">Close / Mark Px</th>
                      <th className="py-2.5 px-3 text-right">Hold</th>
                      <th className="py-2.5 px-3 text-right">Gained / Lost</th>
                      <th className="py-2.5 px-3">Exit / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {journalRows.map((row) => {
                      const hasPl = typeof row.plUsd === 'number';
                      const hasPct = typeof row.plPct === 'number';
                      const isWin = hasPl && row.plUsd >= 0;
                      return (
                        <tr
                          key={row.key}
                          className="hover:bg-zinc-900/55 transition-colors align-middle"
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${
                                row.status === 'OPEN'
                                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                                  : row.status === 'CLOSED'
                                    ? isWin
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                      : 'bg-red-500/15 text-red-300 border-red-500/35'
                                    : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-bold text-white">
                            <span
                              className={
                                row.side === 'BUY'
                                  ? 'text-emerald-400 mr-1'
                                  : row.side === 'SELL'
                                    ? 'text-red-400 mr-1'
                                    : 'text-zinc-300 mr-1'
                              }
                            >
                              {row.side}
                            </span>
                            {row.symbol}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-zinc-400">
                            {row.qty !== '' && row.qty !== null && row.qty !== undefined
                              ? row.qty
                              : '—'}
                          </td>
                          <td
                            className="py-2 px-3 whitespace-nowrap text-zinc-300"
                            title={row.openedFull}
                          >
                            {row.openedShort}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-right text-zinc-200 font-bold">
                            {row.entryPrice !== null &&
                            row.entryPrice !== undefined &&
                            row.entryPrice !== ''
                              ? `$${formatTradePrice(row.entryPrice)}`
                              : '—'}
                          </td>
                          <td
                            className="py-2 px-3 whitespace-nowrap text-zinc-300"
                            title={row.closedFull}
                          >
                            {row.closedShort}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-right text-zinc-200 font-bold">
                            {row.exitPrice !== null &&
                            row.exitPrice !== undefined &&
                            row.exitPrice !== '' ? (
                              <>
                                ${formatTradePrice(row.exitPrice)}
                                {row.isLiveMark && (
                                  <span className="ml-1 text-[8px] text-cyan-400">
                                    (LIVE)
                                  </span>
                                )}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-right text-zinc-400">
                            {row.holdLabel}
                          </td>
                          <td
                            className={`py-2 px-3 whitespace-nowrap text-right font-black ${
                              !hasPl
                                ? 'text-zinc-500'
                                : isWin
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                            }`}
                          >
                            {hasPl ? (
                              <>
                                {row.plUsd >= 0 ? '+' : '-'}
                                {acctCcySymbol}
                                {Math.abs(row.plUsd).toFixed(2)}
                                {hasPct
                                  ? ` (${row.plPct >= 0 ? '+' : ''}${row.plPct.toFixed(2)}%)`
                                  : ''}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td
                            className="py-2 px-3 max-w-[220px] truncate text-zinc-400"
                            title={row.refId ? `${row.reason} | ID: ${row.refId}` : row.reason}
                          >
                            {row.reason}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[9px] text-zinc-500">
                Showing {journalRows.length} total position / execution record(s). Hover timestamps for exact UTC ISO-8601 values.
              </span>
              <button
                type="button"
                onClick={() => setShowJournalModal(false)}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[10px] font-black uppercase tracking-widest shrink-0"
              >
                Close Journal
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        onClick={onClose}
        className="absolute top-5 right-5 z-50 text-zinc-500 hover:text-white bg-black p-2 rounded-md border border-zinc-800 transition-colors"
      >
        <X size={18} />
      </button>
    </div>
  );
};

export default ArgusCommand;