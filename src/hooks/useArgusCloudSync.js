import { useEffect, useRef, useState, useCallback } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import packageInfo from '../../package.json';

const IDLE_HEARTBEAT_MS = 120000;
const EVENT_DEBOUNCE_MS = 1500;
const PNL_DRIFT_MIN_INTERVAL_MS = 30000;
const PNL_DRIFT_MIN_ABS = 2.0;
const PNL_DRIFT_MIN_PCT = 0.0005;
const LOCAL_CHECK_INTERVAL_MS = 10000;
const COMMAND_TTL_MS = 60000;

const VALID_PRESETS = new Set([
  'QUANT_V4_1H_15M',
  'APEX_5M_HYBRID',
  'STOCHASTIC_SMC',
  'MARKOV_SMC_VOTING',
  'DESTROYER_ANGEL_MOTIF',
  'CUSTOM_MANUAL'
]);

const VALID_REINVEST_MODES = new Set(['AUTO', 'CUSTOM', 'FIXED_LOT']);

const toFiniteNum = (val, fallback = 0, decimals = 4) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return decimals === null ? num : Number(num.toFixed(decimals));
};

const buildPresetConfig = (preset, prevConfig, fixedLotSize) => {
  const base = prevConfig && typeof prevConfig === 'object' ? prevConfig : {};
  if (preset === 'CUSTOM_MANUAL') {
    const manualLot = Number(base.manualLotSize) || Number(fixedLotSize) || 0.1;
    const emaFast = Number(base.emaFast) || 9;
    const emaSlow = Number(base.emaSlow) || 21;
    const rsiLength = Number(base.rsiLength) || 14;
    const rsiBuyMax = Number(base.rsiBuyMax) || 64.0;
    return {
      ...base,
      enabled: true,
      strategyPreset: 'CUSTOM_MANUAL',
      emaFast,
      emaSlow,
      rsiLength,
      rsiBuyMax,
      minConviction: Number(base.minConviction) || 60.0,
      stopLossPct: Number(base.stopLossPct) || 0.70,
      takeProfitPct: Number(base.takeProfitPct) || 1.50,
      manualLotSize: manualLot,
      scriptText: `//@version=5\nstrategy("User Custom Manual Strategy", overlay=true)\nemaFast = ta.ema(close, ${emaFast})\nemaSlow = ta.ema(close, ${emaSlow})\nrsiVal  = ta.rsi(close, ${rsiLength})\nlongCond = emaFast > emaSlow and rsiVal <= ${rsiBuyMax}\nif (longCond)\n    strategy.entry("CUSTOM_MANUAL_LONG", strategy.long)`
    };
  }
  if (preset === 'DESTROYER_ANGEL_MOTIF') {
    return {
      ...base,
      enabled: true,
      strategyPreset: 'DESTROYER_ANGEL_MOTIF',
      rsiBuyMax: 65.0,
      minConviction: 62.0,
      stopLossPct: 0.60,
      takeProfitPct: 1.20,
      scriptText: `//@version=5\nstrategy("ARGUS Destroyer Angel Motif (M5 SFP -> MSS -> OB/FVG 2.0R)", overlay=true)\nswingL = ta.lowest(low[1], 16)\nif (low < swingL and close > swingL)\n    strategy.entry("DESTROYER_ANGEL_LONG", strategy.long)`
    };
  }
  if (preset === 'MARKOV_SMC_VOTING' || preset === 'STOCHASTIC_SMC') {
    return {
      ...base,
      enabled: true,
      strategyPreset: 'MARKOV_SMC_VOTING',
      rsiBuyMax: 65.0,
      minConviction: 62.0,
      stopLossPct: 0.65,
      takeProfitPct: 1.60,
      scriptText: `//@version=5\nstrategy("Unified Markov + SMC + Stochastic 8,3,3 Voting", overlay=true)\nsma20 = ta.sma(close, 20)\nk = ta.sma(ta.stoch(close, high, low, 8), 3)\nif (close > sma20 and k < 80)\n    strategy.entry("MARKOV_SMC_LONG", strategy.long)`
    };
  }
  if (preset === 'APEX_5M_HYBRID') {
    return {
      ...base,
      enabled: true,
      strategyPreset: 'APEX_5M_HYBRID',
      rsiBuyMax: 66.0,
      minConviction: 60.0,
      stopLossPct: 0.65,
      takeProfitPct: 1.50,
      scriptText: `//@version=5\nstrategy("ARGUS 5m Apex Whale & ECN Scalper", overlay=true)\nemaFast = ta.ema(close, 9)\nemaSlow = ta.ema(close, 21)\nrsiVal  = ta.rsi(close, 14)\nlongCond = emaFast >= emaSlow and rsiVal >= 40 and rsiVal <= 66\nif (longCond)\n    strategy.entry("ARGUS_5M_APEX", strategy.long)`
    };
  }
  return {
    ...base,
    enabled: true,
    strategyPreset: 'QUANT_V4_1H_15M',
    rsiBuyMax: 62.0,
    minConviction: 60.0,
    stopLossPct: 0.85,
    takeProfitPct: 1.50,
    scriptText: `//@version=5\nstrategy("ARGUS Quant V4 Institutional (1H/15m)", overlay=true)\nemaFast = ta.ema(close, 9)\nemaSlow = ta.ema(close, 21)\nemaMacro = ta.ema(close, 50)\nrsiVal  = ta.rsi(close, 14)\nlongCond = emaFast > emaSlow and close > emaMacro and rsiVal < 62.0\nif (longCond)\n    strategy.entry("ARGUS_V4_LONG", strategy.long)`
  };
};

const deduplicateLedger = (ledgerList) => {
  if (!Array.isArray(ledgerList)) return [];
  const seen = new Set();
  const out = [];
  for (const item of ledgerList) {
    if (!item || typeof item !== 'object') continue;
    const dedupKey = [
      String(item.position_id || item.client_order_id || item.id || '').trim(),
      String(item.record_type || item.action || '').trim(),
      String(item.closed_at || item.opened_at || item.timestamp || '').trim()
    ].join('::');
    if (dedupKey !== '::::' && seen.has(dedupKey)) continue;
    if (dedupKey !== '::::') seen.add(dedupKey);
    out.push({
      id: String(item.position_id || item.client_order_id || item.id || `entry-${out.length}`),
      position_id: String(item.position_id || ''),
      client_order_id: String(item.client_order_id || ''),
      record_type: String(item.record_type || ''),
      action: String(item.action || ''),
      side: String(item.side || ''),
      symbol: String(item.symbol || ''),
      qty: item.filled_qty ?? item.qty ?? '',
      entry_price: Number.isFinite(Number(item.entry_price)) ? Number(item.entry_price) : null,
      exit_price: Number.isFinite(Number(item.exit_price)) ? Number(item.exit_price) : null,
      gross_pnl: Number.isFinite(Number(item.gross_pnl)) ? toFiniteNum(item.gross_pnl, 0, 2) : null,
      commission: Number.isFinite(Number(item.commission)) ? toFiniteNum(item.commission, 0, 2) : null,
      swap: Number.isFinite(Number(item.swap)) ? toFiniteNum(item.swap, 0, 2) : null,
      net_pnl: Number.isFinite(Number(item.net_pnl)) ? toFiniteNum(item.net_pnl, 0, 2) : null,
      pl_usd: Number.isFinite(Number(item.pl_usd)) ? toFiniteNum(item.pl_usd, 0, 2) : null,
      pl_pct: Number.isFinite(Number(item.pl_pct)) ? toFiniteNum(item.pl_pct, 0, 2) : null,
      hold_seconds: Number.isFinite(Number(item.hold_seconds)) ? Math.round(Number(item.hold_seconds)) : null,
      opened_at: String(item.opened_at || ''),
      closed_at: String(item.closed_at || ''),
      timestamp: String(item.timestamp || ''),
      close_reason: String(item.close_reason || ''),
      risk_verdict: String(item.risk_verdict || ''),
      paper_order_status: String(item.paper_order_status || item.state || '')
    });
    if (out.length >= 25) break;
  }
  return out;
};

const buildStructuralSignature = (payload) => {
  const cfg = payload?.config || {};
  const guard = payload?.propGuard || {};
  const acct = payload?.account || {};
  const positions = Array.isArray(payload?.positions) ? payload.positions : [];
  const topLedger = Array.isArray(payload?.recentLedger) ? payload.recentLedger[0] : null;

  return JSON.stringify({
    activeBroker: payload?.activeBroker || '',
    accountMode: payload?.accountMode || '',
    currency: payload?.currency || '',
    config: {
      autopilotEnabled: Boolean(cfg.autopilotEnabled),
      strategyPreset: cfg.strategyPreset || '',
      riskPctPerTrade: Number(cfg.riskPctPerTrade || 0),
      reinvestMode: cfg.reinvestMode || '',
      customCapUsd: Number(cfg.customCapUsd || 0),
      fixedLotSize: Number(cfg.fixedLotSize || 0),
      chopFilter: cfg.chopFilter !== false,
      assetFilterMode: cfg.assetFilterMode || 'ALL',
      allowedAssets: Array.isArray(cfg.allowedAssets) ? [...cfg.allowedAssets].sort() : []
    },
    propGuard: {
      enabled: Boolean(guard.enabled),
      preset: guard.preset || '',
      startingCapital: Number(guard.startingCapital || 0),
      dailyLossPct: Number(guard.dailyLossPct || 0),
      maxLossPct: Number(guard.maxLossPct || 0),
      maxLossMode: guard.maxLossMode || 'STATIC',
      profitTargetPct: Number(guard.profitTargetPct || 0),
      dailyProfitCapPct: Number(guard.dailyProfitCapPct || 0),
      minHoldSeconds: Number(guard.minHoldSeconds || 0),
      maxDailyRequests: Number(guard.maxDailyRequests || 0),
      preWeekendClose: Boolean(guard.preWeekendClose),
      preWeekendCloseMinutes: Number(guard.preWeekendCloseMinutes || 0),
      maxAltcoinPositions: Number(guard.maxAltcoinPositions || 0),
      altcoinMaxRiskPct: Number(guard.altcoinMaxRiskPct || 0),
      altcoinTimeStopMinutes: Number(guard.altcoinTimeStopMinutes || 0),
      status: guard.status || '',
      locked: Boolean(guard.locked),
      lockType: guard.lockType || '',
      blockReason: guard.blockReason || ''
    },
    positionsCount: positions.length,
    positionsFingerprint: positions.map((p) => ({
      id: p.id || '',
      symbol: p.symbol || '',
      side: p.side || '',
      qty: Number(p.qty || 0),
      stop_price: Number(p.stop_price || 0),
      target_price: Number(p.target_price || 0),
      trailing_armed: Boolean(p.trailing_armed)
    })),
    closedFingerprint: {
      wins: Number(acct.wins || 0),
      losses: Number(acct.losses || 0),
      balanceUsd: Number(acct.balanceUsd || 0).toFixed(2),
      topLedgerId: topLedger?.id || '',
      topLedgerType: topLedger?.record_type || ''
    }
  });
};

const FORWARD_TEST_START_UTC_MS = Date.parse('2026-12-10T19:00:00.000Z'); // 2026-12-10 21:00 EET

export const buildRedactedOpsStatus = (livePayload = {}, nowMs = Date.now(), pcOnline = true) => {
  const cfg = livePayload.config || {};
  const pg = livePayload.propGuard || {};
  const allowed = Array.isArray(cfg.allowedAssets) ? cfg.allowedAssets : [];
  const countedMarket =
    cfg.assetFilterMode === 'CUSTOM' && allowed.length === 1 ? String(allowed[0]) : null;
  const rawMode = String(livePayload.accountMode || 'PAPER').toUpperCase();
  const guardPreset = String(pg.preset || '').toUpperCase();
  const accountMode =
    rawMode !== 'REAL'
      ? 'paper'
      : guardPreset.includes('FTMO') || guardPreset.includes('CHALLENGE')
        ? 'challenge'
        : 'live';

  return {
    schemaVersion: 1,
    generatedAt: new Date(nowMs).toISOString(),
    appVersion: String(livePayload.appVersion || '8.5.2'),
    argusVersion: String(livePayload.argusVersion || '1.3.1'),
    pcOnline: Boolean(pcOnline),
    forwardTest: {
      dayCount: Math.max(0, Math.floor((nowMs - FORWARD_TEST_START_UTC_MS) / 86400000)),
      countedMarket,
      preset: String(cfg.strategyPreset || 'QUANT_V4_1H_15M'),
      guardArmed: Boolean(pg.enabled),
      violationsCount: null,
      unreconciledOrdersCount: null,
      lastReconciliationAt: null
    },
    autopilotEnabled: Boolean(cfg.autopilotEnabled),
    accountMode
  };
};

export const useArgusCloudSync = ({
  currentUser = null,
  argusVersion = '1.3.1',
  brokerProvider = 'ROBOFOREX_MT5',
  brokerLabel = 'RoboForex MT5 ECN',
  brokerAccountMode = 'PAPER',
  currency = 'USD',
  statusMessage = '',
  argusSymbol = 'BTC/USD',
  argusAccount = {},
  dailyNetProfitUsd = 0,
  rawWeeklyProfitUsd = 0,
  dailyWins = 0,
  dailyLosses = 0,
  dailyWinRate = 0,
  platformFeeDueEur = 0,
  isFeeExemptPaperOrDemo = true,
  argusAutopilot = false,
  pineConfig = {},
  reinvestMode = 'AUTO',
  customReinvestCap = '200',
  fixedLotSize = '0.10',
  guardConfig = {},
  guardStatus = null,
  vaultModeProfiles = {},
  brokerLabelsMap = {},
  assetBasket = [],
  defaultGuardConfig = {},
  argusPositions = [],
  argusLedger = [],
  effectiveLicenseRevoked = false,
  revokedReason = '',
  isLicenseExpired = false,
  needsPersonalUseAcceptance = false,
  profitMilestonesStorageKey = 'argus_profit_milestones_v1',
  setArgusAutopilot,
  setPineConfig,
  setReinvestMode,
  setCustomReinvestCap,
  setFixedLotSize,
  setGuardConfig,
  setGuardStatus,
  setStatusMessage,
  setBridgeError,
  setBrokerProvider,
  setBrokerAccountMode,
  setVaultModeProfiles,
  setArgusL2Data,
  lastSavedVaultSelectionRef,
  prevGuardLockRef,
  seededMilestoneAnchorRef,
  invokeArgusBridge,
  syncAlpacaPaperState
}) => {
  const uid = currentUser?.uid || null;
  const [lastCloudSyncMs, setLastCloudSyncMs] = useState(0);
  const processedCmdIdsRef = useRef(new Set());
  const debounceTimerRef = useRef(null);
  const hasSyncedOnceRef = useRef(false);
  const lastStructuralSigRef = useRef('');
  const lastWriteAtMsRef = useRef(0);
  const lastSyncedEquityRef = useRef(0);
  const forceFullSyncRef = useRef(false);
  const writeInFlightRef = useRef(false);

  const latestRef = useRef({});
  latestRef.current = {
    uid,
    argusVersion,
    brokerProvider,
    brokerLabel,
    brokerAccountMode,
    currency,
    statusMessage,
    argusSymbol,
    argusAccount,
    dailyNetProfitUsd,
    rawWeeklyProfitUsd,
    dailyWins,
    dailyLosses,
    dailyWinRate,
    platformFeeDueEur,
    isFeeExemptPaperOrDemo,
    argusAutopilot,
    pineConfig,
    reinvestMode,
    customReinvestCap,
    fixedLotSize,
    guardConfig,
    guardStatus,
    vaultModeProfiles,
    brokerLabelsMap,
    assetBasket,
    defaultGuardConfig,
    argusPositions,
    argusLedger,
    effectiveLicenseRevoked,
    revokedReason,
    isLicenseExpired,
    needsPersonalUseAcceptance,
    profitMilestonesStorageKey,
    setArgusAutopilot,
    setPineConfig,
    setReinvestMode,
    setCustomReinvestCap,
    setFixedLotSize,
    setGuardConfig,
    setGuardStatus,
    setStatusMessage,
    setBridgeError,
    setBrokerProvider,
    setBrokerAccountMode,
    setVaultModeProfiles,
    setArgusL2Data,
    lastSavedVaultSelectionRef,
    prevGuardLockRef,
    seededMilestoneAnchorRef,
    invokeArgusBridge,
    syncAlpacaPaperState
  };

  const buildSafeLivePayload = useCallback(() => {
    const s = latestRef.current;
    const basket = Array.isArray(s.assetBasket) ? s.assetBasket : [];
    const availableBrokers = Object.entries(s.brokerLabelsMap || {}).map(([brokerKey, label]) => {
      const profile = s.vaultModeProfiles?.[brokerKey] || {};
      const paperConfigured =
        brokerKey === 'LOCAL_SIMULATION' ||
        brokerKey === 'KRAKEN_SPOT' ||
        Boolean(profile?.PAPER?.hasCredentials);
      const liveConfigured =
        brokerKey !== 'LOCAL_SIMULATION' && Boolean(profile?.REAL?.hasCredentials);
      return {
        broker: String(brokerKey),
        label: String(label || brokerKey),
        paperConfigured: Boolean(paperConfigured),
        liveConfigured: Boolean(liveConfigured)
      };
    });

    const cleanAllowedAssets = Array.isArray(s.pineConfig?.allowedAssets)
      ? s.pineConfig.allowedAssets.filter((sym) => basket.includes(sym))
      : [...basket];

    const gCfg = s.guardConfig || {};
    const gStat = s.guardStatus || {};

    return {
      pcOnline: true,
      lastHeartbeatMs: Date.now(),
      appVersion: String(packageInfo?.version || '8.5.2'),
      argusVersion: String(s.argusVersion || '1.3.1'),
      activeBroker: String(s.brokerProvider || 'ROBOFOREX_MT5'),
      brokerLabel: String(s.brokerLabel || s.brokerProvider || 'MT5 ECN'),
      accountMode: s.brokerAccountMode === 'REAL' ? 'REAL' : 'PAPER',
      currency: String(s.currency || 'USD').toUpperCase(),
      statusMessage: String(s.statusMessage || '').slice(0, 280),
      account: {
        balanceUsd: toFiniteNum(s.argusAccount?.balanceUsd, 0, 2),
        equityUsd: toFiniteNum(s.argusAccount?.equityUsd, 0, 2),
        unrealizedPlUsd: toFiniteNum(s.argusAccount?.unrealizedPlUsd, 0, 2),
        dailyNetProfitUsd: toFiniteNum(s.dailyNetProfitUsd, 0, 2),
        weeklyNetProfitUsd: toFiniteNum(s.rawWeeklyProfitUsd, 0, 2),
        wins: Math.max(0, Math.round(toFiniteNum(s.dailyWins, 0, 0))),
        losses: Math.max(0, Math.round(toFiniteNum(s.dailyLosses, 0, 0))),
        winRate: toFiniteNum(s.dailyWinRate, 0, 1),
        platformFeeDueEur: toFiniteNum(s.platformFeeDueEur, 0, 2),
        isFeeExempt: Boolean(s.isFeeExemptPaperOrDemo)
      },
      config: {
        autopilotEnabled: Boolean(s.argusAutopilot),
        strategyPreset: VALID_PRESETS.has(s.pineConfig?.strategyPreset)
          ? s.pineConfig.strategyPreset
          : 'APEX_5M_HYBRID',
        riskPctPerTrade: toFiniteNum(s.pineConfig?.riskPctPerTrade, 1.0, 2),
        reinvestMode: VALID_REINVEST_MODES.has(s.reinvestMode) ? s.reinvestMode : 'AUTO',
        customCapUsd: toFiniteNum(s.customReinvestCap, 0, 2),
        fixedLotSize: toFiniteNum(s.fixedLotSize, 0.1, 2),
        chopFilter: s.pineConfig?.chopFilter !== false,
        assetFilterMode: s.pineConfig?.assetFilterMode === 'CUSTOM' ? 'CUSTOM' : 'ALL',
        allowedAssets: cleanAllowedAssets.length > 0 ? cleanAllowedAssets : [...basket]
      },
      propGuard: {
        enabled: Boolean(gCfg.enabled),
        preset: String(gCfg.preset || 'CUSTOM_OFF'),
        startingCapital: toFiniteNum(gCfg.startingCapital || gStat.startingCapital, 0, 2),
        dailyLossPct: toFiniteNum(gCfg.dailyLossPct, 3.5, 2),
        dailyResetHourUtc: Math.max(0, Math.min(23, Math.round(toFiniteNum(gCfg.dailyResetHourUtc, 23, 0)))),
        maxLossPct: toFiniteNum(gCfg.maxLossPct, 8.0, 2),
        maxLossMode: gCfg.maxLossMode === 'TRAILING_EOD' ? 'TRAILING_EOD' : 'STATIC',
        profitTargetPct: toFiniteNum(gCfg.profitTargetPct, 0, 2),
        dailyProfitCapPct: toFiniteNum(gCfg.dailyProfitCapPct, 0, 2),
        minHoldSeconds: Math.max(0, Math.round(toFiniteNum(gCfg.minHoldSeconds, 0, 0))),
        maxDailyRequests: Math.max(100, Math.round(toFiniteNum(gCfg.maxDailyRequests, 1500, 0))),
        preWeekendClose: Boolean(gCfg.preWeekendClose),
        preWeekendCloseMinutes: Math.max(5, Math.round(toFiniteNum(gCfg.preWeekendCloseMinutes, 30, 0))),
        maxAltcoinPositions: Math.max(0, Math.min(6, Math.round(toFiniteNum(gCfg.maxAltcoinPositions, 2, 0)))),
        altcoinMaxRiskPct: toFiniteNum(gCfg.altcoinMaxRiskPct, 0.75, 2),
        altcoinTimeStopMinutes: Math.max(15, Math.round(toFiniteNum(gCfg.altcoinTimeStopMinutes, 60, 0))),
        status: String(gStat.status || (gCfg.enabled ? 'ARMED' : 'OFF')),
        locked: Boolean(gStat.locked),
        lockType: String(gStat.lockType || ''),
        dailyLossUsedPct: toFiniteNum(gStat.dailyLossUsedPct, 0, 2),
        remainingDailyRoomPct: toFiniteNum(
          gStat.remainingDailyRoomPct !== undefined ? gStat.remainingDailyRoomPct : gCfg.dailyLossPct,
          0,
          2
        ),
        maxLossUsedPct: toFiniteNum(gStat.maxLossUsedPct, 0, 2),
        totalProfitPct: toFiniteNum(gStat.totalProfitPct, 0, 2),
        mt5DailyRequests: Math.max(0, Math.round(toFiniteNum(gStat.mt5DailyRequests, 0, 0))),
        blockReason: String(gStat.blockReason || '').slice(0, 220)
      },
      availableBrokers,
      positions: (Array.isArray(s.argusPositions) ? s.argusPositions : []).slice(0, 12).map((pos, idx) => ({
        id: String(pos?.id || `pos-${idx}`),
        symbol: String(pos?.symbol || ''),
        side: String(pos?.side || 'BUY').toUpperCase(),
        qty: toFiniteNum(pos?.qty, 0, 4),
        entry_price: toFiniteNum(pos?.entry_price, 0, 6),
        current_price: toFiniteNum(pos?.current_price, 0, 6),
        stop_price: toFiniteNum(pos?.stop_price, 0, 6),
        target_price: toFiniteNum(pos?.target_price, 0, 6),
        trailing_armed: Boolean(pos?.trailing_armed),
        pl_usd: toFiniteNum(pos?.pl_usd, 0, 2),
        pl_pct: toFiniteNum(pos?.pl_pct, 0, 2),
        opened_at: String(pos?.opened_at || pos?.timestamp || '')
      })),
      recentLedger: deduplicateLedger(s.argusLedger)
    };
  }, []);

  const pushFullSnapshot = useCallback(async () => {
    const activeUid = latestRef.current.uid;
    if (!db || !activeUid || writeInFlightRef.current) return;
    writeInFlightRef.current = true;
    try {
      const liveRef = doc(db, 'users', activeUid, 'argus_state', 'live');
      const opsRef = doc(db, 'users', activeUid, 'ops_status', 'current');
      const payload = buildSafeLivePayload();
      const structuralSig = buildStructuralSignature(payload);
      const nowMs = Date.now();
      await Promise.all([
        setDoc(liveRef, payload, { merge: true }),
        setDoc(opsRef, buildRedactedOpsStatus(payload, nowMs, true))
      ]);
      hasSyncedOnceRef.current = true;
      lastStructuralSigRef.current = structuralSig;
      lastSyncedEquityRef.current = Number(payload?.account?.equityUsd || 0);
      lastWriteAtMsRef.current = nowMs;
      forceFullSyncRef.current = false;
      setLastCloudSyncMs(nowMs);
    } catch (error) {
      console.warn('[ARGUS_CLOUD_SYNC] State write skipped:', error?.message || error);
    } finally {
      writeInFlightRef.current = false;
    }
  }, [buildSafeLivePayload]);

  const pushIdleHeartbeat = useCallback(async () => {
    const activeUid = latestRef.current.uid;
    if (!db || !activeUid || writeInFlightRef.current) return;
    writeInFlightRef.current = true;
    try {
      const liveRef = doc(db, 'users', activeUid, 'argus_state', 'live');
      const opsRef = doc(db, 'users', activeUid, 'ops_status', 'current');
      const nowMs = Date.now();
      await Promise.all([
        setDoc(liveRef, { pcOnline: true, lastHeartbeatMs: nowMs }, { merge: true }),
        setDoc(opsRef, buildRedactedOpsStatus(buildSafeLivePayload(), nowMs, true))
      ]);
      lastWriteAtMsRef.current = nowMs;
      setLastCloudSyncMs(nowMs);
    } catch (error) {
      console.warn('[ARGUS_CLOUD_SYNC] Heartbeat write skipped:', error?.message || error);
    } finally {
      writeInFlightRef.current = false;
    }
  }, []);

  const scheduleDebouncedFullSync = useCallback(
    (delayMs = EVENT_DEBOUNCE_MS) => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        pushFullSnapshot();
      }, delayMs);
    },
    [pushFullSnapshot]
  );

  const evaluateSyncTriggers = useCallback(() => {
    const activeUid = latestRef.current.uid;
    if (!db || !activeUid) return;

    const payload = buildSafeLivePayload();
    const structuralSig = buildStructuralSignature(payload);

    // 1. Immediate (debounced 1.5s): first sync, post-command flush, or meaningful structural change
    if (
      !hasSyncedOnceRef.current ||
      forceFullSyncRef.current ||
      structuralSig !== lastStructuralSigRef.current
    ) {
      scheduleDebouncedFullSync(EVENT_DEBOUNCE_MS);
      return;
    }

    if (debounceTimerRef.current) return;

    const nowMs = Date.now();
    const elapsedMs = nowMs - lastWriteAtMsRef.current;

    // 2. Active Position P&L Drift (throttled to at most once every 30s)
    if (payload.positions.length > 0 && elapsedMs >= PNL_DRIFT_MIN_INTERVAL_MS) {
      const currentEquity = Number(payload.account?.equityUsd || 0);
      const prevEquity = Number(lastSyncedEquityRef.current || 0);
      const minDelta = Math.max(PNL_DRIFT_MIN_ABS, Math.abs(prevEquity) * PNL_DRIFT_MIN_PCT);
      if (Math.abs(currentEquity - prevEquity) >= minDelta) {
        pushFullSnapshot();
        return;
      }
    }

    // 3. Idle Heartbeat (every 120s when flat or unchanged)
    if (elapsedMs >= IDLE_HEARTBEAT_MS) {
      pushIdleHeartbeat();
    }
  }, [buildSafeLivePayload, pushFullSnapshot, pushIdleHeartbeat, scheduleDebouncedFullSync]);

  // Smart timer checks drift / 120s idle heartbeat locally + offline marker on unload/unmount
  useEffect(() => {
    hasSyncedOnceRef.current = false;
    lastStructuralSigRef.current = '';
    lastWriteAtMsRef.current = 0;
    lastSyncedEquityRef.current = 0;
    forceFullSyncRef.current = false;
    if (!db || !uid) return undefined;

    scheduleDebouncedFullSync(EVENT_DEBOUNCE_MS);
    const checkTimer = setInterval(evaluateSyncTriggers, LOCAL_CHECK_INTERVAL_MS);

    const markOffline = () => {
      try {
        const liveRef = doc(db, 'users', uid, 'argus_state', 'live');
        const opsRef = doc(db, 'users', uid, 'ops_status', 'current');
        const offMs = Date.now();
        setDoc(liveRef, { pcOnline: false, lastHeartbeatMs: offMs }, { merge: true }).catch(() => {});
        setDoc(opsRef, { pcOnline: false, generatedAt: new Date(offMs).toISOString() }, { merge: true }).catch(() => {});
      } catch {
        // Ignore shutdown write errors
      }
    };

    window.addEventListener('beforeunload', markOffline);
    return () => {
      clearInterval(checkTimer);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      window.removeEventListener('beforeunload', markOffline);
      markOffline();
    };
  }, [uid, evaluateSyncTriggers, scheduleDebouncedFullSync]);

  // Evaluate sync triggers whenever key structural or equity props change
  const allowedAssetsSig = Array.isArray(pineConfig?.allowedAssets)
    ? [...pineConfig.allowedAssets].sort().join(',')
    : '';
  const guardSig = [
    Boolean(guardConfig?.enabled),
    guardConfig?.preset || '',
    guardConfig?.startingCapital ?? 0,
    guardConfig?.dailyLossPct ?? 0,
    guardConfig?.maxLossPct ?? 0,
    guardConfig?.maxLossMode || 'STATIC',
    guardConfig?.profitTargetPct ?? 0,
    guardConfig?.dailyProfitCapPct ?? 0,
    guardConfig?.minHoldSeconds ?? 0,
    guardConfig?.maxDailyRequests ?? 0,
    Boolean(guardConfig?.preWeekendClose),
    guardConfig?.preWeekendCloseMinutes ?? 0,
    guardConfig?.maxAltcoinPositions ?? 0,
    guardConfig?.altcoinMaxRiskPct ?? 0,
    guardConfig?.altcoinTimeStopMinutes ?? 0,
    guardStatus?.status || '',
    Boolean(guardStatus?.locked),
    guardStatus?.lockType || '',
    guardStatus?.blockReason || ''
  ].join(':');
  const positionsSig = (Array.isArray(argusPositions) ? argusPositions : [])
    .slice(0, 12)
    .map(
      (p) =>
        `${p?.id || ''}:${p?.symbol || ''}:${p?.side || ''}:${p?.qty ?? 0}:${p?.stop_price ?? 0}:${p?.target_price ?? 0}:${Boolean(p?.trailing_armed)}`
    )
    .join('|');
  const topLedgerSig = Array.isArray(argusLedger) && argusLedger[0]
    ? `${argusLedger[0].position_id || argusLedger[0].client_order_id || argusLedger[0].id || ''}:${argusLedger[0].record_type || ''}`
    : '';

  useEffect(() => {
    if (!db || !uid) return;
    evaluateSyncTriggers();
  }, [
    uid,
    brokerProvider,
    brokerAccountMode,
    currency,
    argusAutopilot,
    pineConfig?.strategyPreset,
    pineConfig?.riskPctPerTrade,
    pineConfig?.chopFilter,
    pineConfig?.assetFilterMode,
    allowedAssetsSig,
    reinvestMode,
    customReinvestCap,
    fixedLotSize,
    guardSig,
    positionsSig,
    topLedgerSig,
    dailyWins,
    dailyLosses,
    argusAccount?.balanceUsd,
    argusAccount?.equityUsd,
    evaluateSyncTriggers
  ]);

  // Remote command executor: users/{uid}/argus_commands (status == 'PENDING')
  useEffect(() => {
    if (!db || !uid) return undefined;

    const commandsQ = query(
      collection(db, 'users', uid, 'argus_commands'),
      where('status', '==', 'PENDING')
    );

    const executeRemoteCommand = async (cmdId, cmdData) => {
      const s = latestRef.current;
      const cmdRef = doc(db, 'users', uid, 'argus_commands', cmdId);
      const finalizeCommand = async (status, resultMessage) => {
        try {
          await updateDoc(cmdRef, {
            status,
            resultMessage: String(resultMessage || ''),
            processedAtMs: Date.now()
          });
        } catch (err) {
          console.warn('[ARGUS_CLOUD_SYNC] Command doc update error:', err?.message || err);
        }
        forceFullSyncRef.current = true;
        scheduleDebouncedFullSync(EVENT_DEBOUNCE_MS);
      };

      // Cross-window deduplication guard so multi-window setups never execute twice
      const lockStorageKey = `argus_cloud_cmd_done_${cmdId}`;
      try {
        if (localStorage.getItem(lockStorageKey)) return;
        localStorage.setItem(lockStorageKey, String(Date.now()));
      } catch {
        // Ignore storage errors
      }

      const nowMs = Date.now();
      const expiresAtMs = Number(cmdData.expiresAtMs || (Number(cmdData.createdAtMs || 0) + COMMAND_TTL_MS));
      if (!expiresAtMs || nowMs > expiresAtMs) {
        await finalizeCommand('EXPIRED', 'Command expired before PC received it.');
        return;
      }

      const cmdType = String(cmdData.type || '').trim().toUpperCase();
      const payload = cmdData.payload && typeof cmdData.payload === 'object' ? cmdData.payload : {};

      try {
        if (cmdType === 'SET_AUTOPILOT') {
          const nextEnabled = Boolean(payload.enabled);
          if (!nextEnabled) {
            s.setArgusAutopilot(false);
            try {
              localStorage.setItem('argus_public_autopilot', 'false');
            } catch {
              // Ignore
            }
            s.setStatusMessage('Autopilot disarmed via Nexus Mobile.');
            await finalizeCommand('EXECUTED', 'Autopilot turned OFF.');
            return;
          }

          if (s.effectiveLicenseRevoked) {
            await finalizeCommand(
              'FAILED',
              `Cannot arm Autopilot: License revoked (${s.revokedReason || 'Terms violation'}).`
            );
            return;
          }
          if (s.isLicenseExpired) {
            await finalizeCommand(
              'FAILED',
              'Cannot arm Autopilot: Weekly license expired. Manage billing on Nexus AI Desktop or Aetheltech Portal.'
            );
            return;
          }
          if (s.needsPersonalUseAcceptance) {
            await finalizeCommand(
              'FAILED',
              'Accept the Personal-Use License Terms inside Nexus AI Desktop before arming Autopilot.'
            );
            return;
          }
          if (s.guardConfig?.enabled && s.guardStatus?.locked) {
            await finalizeCommand(
              'FAILED',
              'Prop Guard lock is active on this slot. Unlock Prop Guard before arming Autopilot.'
            );
            return;
          }
          if (
            s.brokerAccountMode === 'REAL' &&
            s.pineConfig?.strategyPreset === 'DESTROYER_ANGEL_MOTIF'
          ) {
            await finalizeCommand(
              'FAILED',
              'Walk-Forward Live Gate: DESTROYER_ANGEL_MOTIF is gated to PAPER/Backtester mode until multi-asset walk-forward PF > 1.0 across all target symbols.'
            );
            return;
          }

          s.setArgusAutopilot(true);
          try {
            localStorage.setItem('argus_public_autopilot', 'true');
          } catch {
            // Ignore
          }
          s.setStatusMessage('Autopilot armed via Nexus Mobile.');
          await finalizeCommand('EXECUTED', 'Autopilot turned ON.');
          return;
        }

        if (cmdType === 'SET_PRESET') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; strategy changes are disabled.');
            return;
          }
          const preset = String(payload.strategyPreset || '').trim().toUpperCase();
          if (!VALID_PRESETS.has(preset)) {
            await finalizeCommand('FAILED', `Unsupported strategy preset: ${preset || 'empty'}`);
            return;
          }
          if (s.brokerAccountMode === 'REAL' && preset === 'DESTROYER_ANGEL_MOTIF') {
            await finalizeCommand(
              'FAILED',
              'Walk-Forward Live Gate: DESTROYER_ANGEL_MOTIF is disabled for auto-LIVE Real-Money mode (switch to PAPER mode to test).'
            );
            return;
          }
          const updated = buildPresetConfig(preset, s.pineConfig, s.fixedLotSize);
          s.setPineConfig(updated);
          try {
            localStorage.setItem('argus_pine_config', JSON.stringify(updated));
          } catch {
            // Ignore
          }
          s.setStatusMessage(`Strategy preset switched to ${preset} via Nexus Mobile.`);
          if (s.brokerProvider === 'ALPACA') {
            s.syncAlpacaPaperState?.();
          } else {
            s.invokeArgusBridge?.('GET_L2', s.argusSymbol);
          }
          await finalizeCommand('EXECUTED', `Strategy preset set to ${preset}.`);
          return;
        }

        if (cmdType === 'SET_RISK_AND_SIZING') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; risk changes are disabled.');
            return;
          }
          const nextMode = VALID_REINVEST_MODES.has(payload.reinvestMode)
            ? payload.reinvestMode
            : s.reinvestMode;
          const nextRisk = toFiniteNum(
            Math.max(0.25, Math.min(3.0, Number(payload.riskPctPerTrade ?? s.pineConfig?.riskPctPerTrade ?? 1.0) || 1.0)),
            1.0,
            2
          );
          const nextCap = toFiniteNum(
            Math.max(0, Math.min(10000000, Number(payload.customCapUsd ?? s.customReinvestCap ?? 0) || 0)),
            0,
            2
          );
          const nextLot = toFiniteNum(
            Math.max(0.01, Math.min(100, Number(payload.fixedLotSize ?? s.fixedLotSize ?? 0.1) || 0.1)),
            0.1,
            2
          );
          const nextChop =
            payload.chopFilter !== undefined ? Boolean(payload.chopFilter) : s.pineConfig?.chopFilter !== false;

          s.setReinvestMode(nextMode);
          s.setCustomReinvestCap(String(nextCap));
          s.setFixedLotSize(nextLot.toFixed(2));
          const updatedPine = {
            ...(s.pineConfig || {}),
            riskPctPerTrade: nextRisk,
            chopFilter: nextChop,
            manualLotSize: nextLot
          };
          s.setPineConfig(updatedPine);

          try {
            localStorage.setItem('argus_reinvest_mode', nextMode);
            localStorage.setItem('argus_custom_reinvest_cap', String(nextCap));
            localStorage.setItem('argus_fixed_lot_size', nextLot.toFixed(2));
            localStorage.setItem('argus_pine_config', JSON.stringify(updatedPine));
          } catch {
            // Ignore
          }

          s.setStatusMessage(
            `Risk & Sizing updated via Nexus Mobile (${nextMode}, ${nextRisk.toFixed(2)}% risk, Chop ${nextChop ? 'ON' : 'OFF'}).`
          );
          await finalizeCommand('EXECUTED', `Updated ${nextMode} (${nextRisk.toFixed(2)}% risk).`);
          return;
        }

        if (cmdType === 'SET_ASSET_FILTER') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; asset filter changes are disabled.');
            return;
          }
          const mode = payload.assetFilterMode === 'CUSTOM' ? 'CUSTOM' : 'ALL';
          const basket = Array.isArray(s.assetBasket) ? s.assetBasket : [];
          const cleanList = Array.isArray(payload.allowedAssets)
            ? Array.from(new Set(payload.allowedAssets.filter((sym) => basket.includes(sym))))
            : [];

          if (mode === 'CUSTOM' && cleanList.length === 0) {
            await finalizeCommand('FAILED', 'Select at least 1 valid asset when using Only Selected mode.');
            return;
          }

          const finalAssets = mode === 'ALL' ? [...basket] : cleanList;
          const updatedPine = {
            ...(s.pineConfig || {}),
            assetFilterMode: mode,
            allowedAssets: finalAssets
          };
          s.setPineConfig(updatedPine);
          try {
            localStorage.setItem('argus_pine_config', JSON.stringify(updatedPine));
          } catch {
            // Ignore
          }
          s.setStatusMessage(
            mode === 'ALL'
              ? `Asset filter set to ALL ${basket.length} assets via Nexus Mobile.`
              : `Asset filter set to ${finalAssets.length} selected asset(s) via Nexus Mobile.`
          );
          await finalizeCommand(
            'EXECUTED',
            mode === 'ALL' ? `Trading all ${basket.length} assets.` : `Saved ${finalAssets.length} selected assets.`
          );
          return;
        }

        if (cmdType === 'UPDATE_PROP_GUARD') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; Prop Guard updates are disabled.');
            return;
          }
          if (!window.argus?.saveGuardConfig) {
            await finalizeCommand('FAILED', 'Desktop Prop Guard bridge unavailable.');
            return;
          }
          const rawCfg = payload.config && typeof payload.config === 'object' ? payload.config : {};
          const mergedCfg = {
            ...(s.defaultGuardConfig || {}),
            ...(s.guardConfig || {}),
            ...rawCfg,
            enabled: Boolean(rawCfg.enabled ?? s.guardConfig?.enabled),
            startingCapital: Math.max(0, Number(rawCfg.startingCapital ?? s.guardConfig?.startingCapital ?? 0) || 0),
            dailyLossPct: Math.max(0, Math.min(50, Number(rawCfg.dailyLossPct ?? s.guardConfig?.dailyLossPct ?? 3.5) || 0)),
            maxLossPct: Math.max(0, Math.min(80, Number(rawCfg.maxLossPct ?? s.guardConfig?.maxLossPct ?? 8.0) || 0)),
            profitTargetPct: Math.max(0, Math.min(200, Number(rawCfg.profitTargetPct ?? s.guardConfig?.profitTargetPct ?? 0) || 0)),
            minHoldSeconds: Math.max(0, Math.min(3600, Math.round(Number(rawCfg.minHoldSeconds ?? s.guardConfig?.minHoldSeconds ?? 0) || 0))),
            maxAltcoinPositions: Math.max(0, Math.min(6, Math.round(Number(rawCfg.maxAltcoinPositions ?? s.guardConfig?.maxAltcoinPositions ?? 2) || 0)))
          };

          const res = await window.argus.saveGuardConfig({
            broker: s.brokerProvider,
            accountMode: s.brokerAccountMode,
            config: mergedCfg
          });

          if (!res?.success) {
            await finalizeCommand('FAILED', res?.error || 'Could not save Prop Guard settings on PC.');
            return;
          }

          s.setGuardConfig({ ...(s.defaultGuardConfig || {}), ...(res.config || mergedCfg) });
          s.setStatusMessage(
            res.config?.enabled
              ? `Prop Guard updated & ARMED via Nexus Mobile (${s.brokerLabel}).`
              : `Prop Guard disabled via Nexus Mobile (${s.brokerLabel}).`
          );
          await finalizeCommand(
            'EXECUTED',
            res.config?.enabled ? 'Prop Guard saved & armed.' : 'Prop Guard disabled.'
          );
          return;
        }

        if (cmdType === 'UNLOCK_PROP_GUARD') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; Prop Guard unlock is disabled.');
            return;
          }
          if (!window.argus?.resetGuardLock) {
            await finalizeCommand('FAILED', 'Desktop Prop Guard reset bridge unavailable.');
            return;
          }
          const resetBaseline = Boolean(payload.resetBaseline);
          s.setArgusAutopilot(false);
          try {
            localStorage.setItem('argus_public_autopilot', 'false');
          } catch {
            // Ignore
          }

          const res = await window.argus.resetGuardLock({
            broker: s.brokerProvider,
            accountMode: s.brokerAccountMode,
            resetBaseline
          });

          if (!res?.success) {
            await finalizeCommand('FAILED', res?.error || 'Could not unlock Prop Guard on PC.');
            return;
          }

          const slotKey = `${s.brokerProvider}_${s.brokerAccountMode}`;
          if (s.prevGuardLockRef?.current) {
            s.prevGuardLockRef.current = {
              slotKey,
              seeded: true,
              locked: false,
              lockType: ''
            };
          }
          if (resetBaseline) {
            try {
              const raw = JSON.parse(localStorage.getItem(s.profitMilestonesStorageKey) || '{}');
              if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                const slotPrefix = `${slotKey}::`;
                Object.keys(raw).forEach((k) => {
                  if (k.startsWith(slotPrefix)) delete raw[k];
                });
                localStorage.setItem(s.profitMilestonesStorageKey, JSON.stringify(raw));
              }
            } catch {
              // Ignore
            }
            if (s.seededMilestoneAnchorRef) s.seededMilestoneAnchorRef.current = '';
          }

          s.setGuardStatus((prev) =>
            prev
              ? {
                  ...prev,
                  locked: false,
                  lockType: '',
                  entriesBlocked: false,
                  blockReason: '',
                  status: s.guardConfig?.enabled ? 'ARMED' : 'OFF'
                }
              : null
          );
          const msg = resetBaseline
            ? 'Guard unlocked & equity baseline reset. Autopilot remains OFF.'
            : 'Guard lock cleared. Autopilot remains OFF.';
          s.setStatusMessage(msg);
          await finalizeCommand('EXECUTED', msg);
          return;
        }

        if (cmdType === 'CLOSE_ALL_ARGUS_POSITIONS') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; remote position actions are disabled.');
            return;
          }
          if (s.brokerProvider === 'ALPACA') {
            await finalizeCommand(
              'FAILED',
              'Alpaca manual Close All is not supported remotely yet; manage Alpaca positions on Nexus AI Desktop.'
            );
            return;
          }
          await s.invokeArgusBridge?.('CLOSE_ALL_POSITIONS');
          await finalizeCommand('EXECUTED', 'Close All ARGUS positions command dispatched.');
          return;
        }

        if (cmdType === 'SWITCH_BROKER_SLOT') {
          if (s.effectiveLicenseRevoked) {
            await finalizeCommand('FAILED', 'License revoked; broker switching is disabled.');
            return;
          }
          const nextBroker = String(payload.broker || '').trim();
          const nextMode = String(payload.accountMode || '').trim().toUpperCase();
          if (!s.brokerLabelsMap?.[nextBroker] || (nextMode !== 'PAPER' && nextMode !== 'REAL')) {
            await finalizeCommand('FAILED', 'Invalid broker or account mode requested.');
            return;
          }
          if (nextMode === 'REAL' && (s.isLicenseExpired || s.needsPersonalUseAcceptance)) {
            await finalizeCommand(
              'FAILED',
              'Cannot switch to LIVE mode: accept license terms or settle expired fee on Nexus AI Desktop first.'
            );
            return;
          }
          if (!window.argus?.switchBrokerMode) {
            await finalizeCommand('FAILED', 'Desktop broker switch bridge unavailable.');
            return;
          }

          s.setArgusAutopilot(false);
          try {
            localStorage.setItem('argus_public_autopilot', 'false');
          } catch {
            // Ignore
          }

          const res = await window.argus.switchBrokerMode({
            broker: nextBroker,
            accountMode: nextMode
          });
          if (!res?.success) {
            await finalizeCommand(
              'FAILED',
              res?.error || `Missing saved credentials in PC Broker Vault for ${s.brokerLabelsMap[nextBroker]} (${nextMode}).`
            );
            return;
          }

          if (res.modeProfiles) {
            s.setVaultModeProfiles(res.modeProfiles);
          }
          if (s.lastSavedVaultSelectionRef) {
            s.lastSavedVaultSelectionRef.current = {
              brokerProvider: nextBroker,
              brokerAccountMode: nextMode
            };
          }
          s.setBrokerProvider(nextBroker);
          s.setBrokerAccountMode(nextMode);
          s.setArgusL2Data(null);
          s.setBridgeError(null);
          const label = s.brokerLabelsMap[nextBroker] || nextBroker;
          s.setStatusMessage(`Switched to ${label} (${nextMode}) via Nexus Mobile. Autopilot disarmed.`);
          await finalizeCommand('EXECUTED', `Switched to ${label} (${nextMode}). Autopilot OFF.`);
          return;
        }

        await finalizeCommand('FAILED', `Unknown remote command type: ${cmdType}`);
      } catch (err) {
        await finalizeCommand('FAILED', err?.message || 'Unexpected PC command execution error.');
      }
    };

    const unsubscribe = onSnapshot(
      commandsQ,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added' && change.type !== 'modified') return;
          const cmdId = change.doc.id;
          const data = change.doc.data();
          if (!data || data.status !== 'PENDING') return;
          if (processedCmdIdsRef.current.has(cmdId)) return;

          processedCmdIdsRef.current.add(cmdId);
          if (processedCmdIdsRef.current.size > 500) {
            const firstKey = processedCmdIdsRef.current.values().next().value;
            processedCmdIdsRef.current.delete(firstKey);
          }
          executeRemoteCommand(cmdId, data);
        });
      },
      (error) => {
        console.warn('[ARGUS_CLOUD_SYNC] Command listener error:', error?.message || error);
      }
    );

    return () => unsubscribe();
  }, [uid, scheduleDebouncedFullSync]);

  return {
    cloudSyncActive: Boolean(db && uid),
    lastCloudSyncMs
  };
};
