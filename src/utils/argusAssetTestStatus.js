// ARGUS asset test status (traffic lights) — honest labelling, NOT a lock.
// Updated 21 Dec 2026 from Preset 1 (QUANT_V4_1H_15M: Conv 65, RSI 66/34, 0.5% risk) backtests.
// Green = tested, passed across 3M/6M/12M. Yellow = tested, thin edge, caution.
// Red = tested, failed. Grey = not tested yet (insufficient contiguous history).
// Users may still select/trade any asset; this only informs their choice.
// Past backtest results do not guarantee future performance.
export const ARGUS_ASSET_TEST_STATUS_DATE = '21 Dec 2026';

export const ARGUS_ASSET_TEST_STATUS = {
  // Tested — passed (1)
  'XAU/USD': {
    level: 'green',
    label: 'Tested — passed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 1.40 (117t, 2.2% DD), 6M PF 1.22, 3M PF 1.17 (21 Dec 2026)'
  },

  // Tested — thin edge, caution (3)
  'EUR/USD': {
    level: 'yellow',
    label: 'Tested — thin edge, caution',
    detail: 'Preset 1 (FTMO MT5): 12M PF 1.07 (156t), 6M PF 1.18 (71t), 3M PF 1.42 (21 Dec 2026)'
  },
  'XAG/USD': {
    level: 'yellow',
    label: 'Tested — thin edge, caution',
    detail: 'Preset 1 (FTMO MT5): 12M PF 1.06 (123t), 6M PF 1.23 (52t), 3M PF 1.11 (21 Dec 2026)'
  },
  NVDA: {
    level: 'yellow',
    label: 'Tested — thin edge, caution',
    detail: 'Preset 1 (FTMO MT5): 12M PF 1.10 (45t, 4.0% DD), 6M PF 1.19 (21t) (21 Dec 2026)'
  },

  // Tested — failed: Metals, Energy, FX & Equities (8)
  'WTI/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 0.99 (134t), 6M PF 0.93 (64t) (21 Dec 2026)'
  },
  'AUD/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 0.89 (193t, 11.6% DD) despite 6M PF 1.32 (21 Dec 2026)'
  },
  'GBP/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 0.81 (149t), 3M PF 0.88 despite 6M PF 1.21 (21 Dec 2026)'
  },
  'NZD/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 0.88 (194t), 6M PF 0.95 (94t) (21 Dec 2026)'
  },
  'USD/CHF': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 6M PF 0.80 (84t, 6.5% DD) (21 Dec 2026)'
  },
  'USD/JPY': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 6M PF 0.56 (76t, 9.1% DD) (21 Dec 2026)'
  },
  TSLA: {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 0.89 (42t, 3.9% DD) (21 Dec 2026)'
  },
  AAPL: {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (FTMO MT5): 12M PF 0.85 (36t, 2.7% DD) (21 Dec 2026)'
  },

  // Tested — failed: Crypto (12)
  'XRP/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.94, 106 trades (21 Dec 2026)'
  },
  'LINK/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.86, 145 trades (21 Dec 2026)'
  },
  'AAVE/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.70, 138 trades (21 Dec 2026)'
  },
  'SOL/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.69, 121 trades (21 Dec 2026)'
  },
  'BTC/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.68, 99 trades (21 Dec 2026)'
  },
  'DOGE/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.66, 109 trades (21 Dec 2026)'
  },
  'ETH/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.63, 91 trades (21 Dec 2026)'
  },
  'SUI/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.62, 147 trades (21 Dec 2026)'
  },
  'NEAR/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.60, 89 trades (21 Dec 2026)'
  },
  'ADA/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.54, 147 trades (21 Dec 2026)'
  },
  'AVAX/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.52, 137 trades (21 Dec 2026)'
  },
  'BNB/USD': {
    level: 'red',
    label: 'Tested — failed',
    detail: 'Preset 1 (Binance 6M): PF 0.41, 110 trades (21 Dec 2026)'
  }
  // Not tested yet (grey fallback): TON/USD (0.19M archive), SPY & QQQ (0.14M IEX fallback)
};

export const getArgusAssetTestStatus = (symbol) =>
  ARGUS_ASSET_TEST_STATUS[String(symbol || '').toUpperCase()] || {
    level: 'grey',
    label: 'Not tested yet',
    detail: 'No full Preset 1 backtest verdict yet (21 Dec 2026)'
  };

export const ARGUS_ASSET_TEST_DOT_CLASS = {
  green: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]',
  yellow: 'bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.9)]',
  red: 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.9)]',
  grey: 'bg-zinc-500'
};