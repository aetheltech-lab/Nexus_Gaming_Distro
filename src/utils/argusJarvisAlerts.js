// J.A.R.V.I.S.-style audio bell, voice synthesis, and lifecycle formatters for ARGUS.

let sharedBellAudioCtx = null;

const SPOKEN_ASSET_MAP = {
  'BTC/USD': 'Bitcoin',
  'ETH/USD': 'Ethereum',
  'SOL/USD': 'Solana',
  'BNB/USD': 'B N B',
  'XRP/USD': 'X R P',
  'DOGE/USD': 'Dogecoin',
  'AVAX/USD': 'Avalanche',
  'LINK/USD': 'Chainlink',
  'SUI/USD': 'Sui',
  'ADA/USD': 'Cardano',
  'AAVE/USD': 'Aave',
  'NEAR/USD': 'Near Protocol',
  'TON/USD': 'Toncoin',
  'XAU/USD': 'Gold',
  'XAG/USD': 'Silver',
  'WTI/USD': 'WTI Crude Oil',
  'EUR/USD': 'Euro Dollar',
  'GBP/USD': 'British Pound Dollar',
  'USD/JPY': 'Dollar Yen',
  'USD/CHF': 'Dollar Swiss Franc',
  'AUD/USD': 'Australian Dollar',
  'NZD/USD': 'New Zealand Dollar',
  'SPY': 'S and P 500 S P Y',
  'QQQ': 'Nasdaq Q Q Q',
  'NVDA': 'Nvidia',
  'TSLA': 'Tesla',
  'AAPL': 'Apple'
};

/**
 * Play a crisp dual-harmonic institutional trading bell chime via Web Audio API.
 */
export function playArgusPositionBell() {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!sharedBellAudioCtx || sharedBellAudioCtx.state === 'closed') {
      sharedBellAudioCtx = new AudioCtx();
    }
    const ctx = sharedBellAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const strikeHarmonic = (freq, startAt, peakGain, decaySec) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + decaySec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + decaySec + 0.02);
    };

    // Strike 1 (C6 + C7 + G7 metallic bell overtone)
    strikeHarmonic(1046.5, now, 0.16, 0.42);
    strikeHarmonic(2093.0, now, 0.07, 0.30);
    strikeHarmonic(3136.0, now, 0.035, 0.22);

    // Strike 2 (E6 + E7 ascending confirmation bell)
    strikeHarmonic(1318.5, now + 0.14, 0.18, 0.52);
    strikeHarmonic(2637.0, now + 0.14, 0.08, 0.38);
  } catch {
    // Ignore audio context restriction errors
  }
}

/**
 * Convert an ARGUS ticker symbol into a natural spoken asset name.
 * @param {string} symbol
 * @returns {string}
 */
export function getSpokenAssetName(symbol) {
  const clean = String(symbol || '').trim().toUpperCase();
  if (!clean) return 'Unknown Asset';
  if (SPOKEN_ASSET_MAP[clean]) return SPOKEN_ASSET_MAP[clean];
  return clean.replace(/\//g, ' ');
}

function formatSpokenPrice(rawPrice) {
  const n = Number(rawPrice);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1000) return n.toFixed(2).replace(/\.00$/, '');
  if (n >= 1) return n.toFixed(2).replace(/\.00$/, '');
  return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Format one or more opened positions into a composed J.A.R.V.I.S. speech alert.
 * @param {Array<object>} openedPositions
 * @param {string} honorific
 * @returns {string}
 */
export function buildJarvisPositionAnnouncement(openedPositions, honorific = 'Sir') {
  const list = Array.isArray(openedPositions) ? openedPositions.filter(Boolean) : [];
  if (list.length === 0) return '';

  const title = String(honorific || '').trim() || 'Sir';

  if (list.length === 1) {
    const pos = list[0];
    const side = String(pos.side || 'BUY').trim().toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const assetName = getSpokenAssetName(pos.symbol);
    const spokenPx = formatSpokenPrice(pos.entry_price ?? pos.entryPrice);
    const priceSuffix = spokenPx ? ` at ${spokenPx}` : '';
    return `${title}, I have opened a new ${side} position in ${assetName}${priceSuffix}.`;
  }

  const clauses = list.map((pos) => {
    const side = String(pos.side || 'BUY').trim().toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const assetName = getSpokenAssetName(pos.symbol);
    const spokenPx = formatSpokenPrice(pos.entry_price ?? pos.entryPrice);
    const priceSuffix = spokenPx ? ` at ${spokenPx}` : '';
    return `a ${side} position in ${assetName}${priceSuffix}`;
  });

  const joined =
    clauses.length === 2
      ? `${clauses[0]}, and ${clauses[1]}`
      : `${clauses.slice(0, -1).join(', ')}, and ${clauses[clauses.length - 1]}`;

  return `${title}, I have opened ${list.length} new positions: ${joined}.`;
}

function speakNativeFallback(text) {
  if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.pitch = 1.0;
    utter.rate = 1.0;
    const savedVoiceUri = localStorage.getItem('nexus_voice');
    if (savedVoiceUri) {
      const match = synth.getVoices().find((v) => v.voiceURI === savedVoiceUri);
      if (match) utter.voice = match;
    }
    synth.speak(utter);
  } catch {
    // Ignore speech synthesis errors
  }
}

/**
 * Vocalize a J.A.R.V.I.S. announcement through Gemini Live Bridge (if connected)
 * or Nexus offline speech synthesis.
 * @param {string} speechText
 * @param {object|null} nexus
 */
export function speakJarvisAnnouncement(speechText, nexus = null) {
  if (!speechText) return;

  if (nexus?.isLiveConnected && typeof nexus?.transmitTextToLiveBridge === 'function') {
    const sent = nexus.transmitTextToLiveBridge(
      `[J.A.R.V.I.S. ARGUS EXECUTION]: Vocalize this exact trade alert to the user immediately in a calm, composed J.A.R.V.I.S. tone: "${speechText}"`
    );
    if (!sent) {
      if (typeof nexus?.speak === 'function') {
        nexus.speak(speechText);
      } else {
        speakNativeFallback(speechText);
      }
    }
    return;
  }

  if (typeof nexus?.speak === 'function') {
    nexus.speak(speechText);
    return;
  }

  speakNativeFallback(speechText);
}

/**
 * Trigger bell chime, J.A.R.V.I.S. voice alert, and background holographic banner
 * when ARGUS opens one or more new positions.
 * @param {Array<object>} openedPositions
 * @param {{ nexus?: object|null, audioEnabled?: boolean, isHidden?: boolean }} options
 */
export function announceArgusPositionsViaJarvis(
  openedPositions,
  { nexus = null, audioEnabled = true, isHidden = false } = {}
) {
  const list = Array.isArray(openedPositions) ? openedPositions.filter(Boolean) : [];
  if (list.length === 0) return;

  if (isHidden && typeof window !== 'undefined') {
    const summary = list
      .map((p) => {
        const side = String(p.side || 'BUY').trim().toUpperCase();
        const px = formatTradePrice(p.entry_price ?? p.entryPrice);
        return px !== '—' ? `${side} ${p.symbol} @ $${px}` : `${side} ${p.symbol}`;
      })
      .join(' · ');
    window.dispatchEvent(
      new CustomEvent('NEXUS_HOLOGRAPHIC_ALERT', {
        detail: `⚡ ARGUS EXECUTION: Opened ${summary}`
      })
    );
  }

  if (!audioEnabled) return;

  playArgusPositionBell();
  const speechText = buildJarvisPositionAnnouncement(list, nexus?.userProfile?.title);
  if (!speechText) return;

  setTimeout(() => {
    speakJarvisAnnouncement(speechText, nexus);
  }, 480);
}

/**
 * Format an ISO-8601 timestamp, Unix epoch, or legacy time string for ledger cards & CSV.
 * @param {string|number|null|undefined} rawTs
 * @returns {{ short: string, full: string, iso: string }}
 */
export function formatTradeTimestamp(rawTs) {
  if (rawTs === null || rawTs === undefined || rawTs === '') {
    return { short: '', full: '', iso: '' };
  }

  let dateObj = null;
  if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 0) {
    const ms = rawTs < 1e12 ? rawTs * 1000 : rawTs;
    dateObj = new Date(ms);
  } else {
    const str = String(rawTs).trim();
    if (!str) return { short: '', full: '', iso: '' };
    const parsedMs = Date.parse(str);
    if (!Number.isNaN(parsedMs)) {
      dateObj = new Date(parsedMs);
    } else {
      return { short: str, full: str, iso: str };
    }
  }

  if (!dateObj || Number.isNaN(dateObj.getTime())) {
    return { short: '', full: '', iso: '' };
  }

  const short = dateObj.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  const utcIso = dateObj.toISOString();
  const full = `${dateObj.toLocaleString()} (${utcIso})`;
  return { short, full, iso: utcIso };
}

/**
 * Format hold duration from holdSeconds or open/close timestamps.
 * @param {number|null|undefined} holdSeconds
 * @param {string|number|null|undefined} openedAt
 * @param {string|number|null|undefined} closedAt
 * @returns {string}
 */
export function formatHoldDuration(holdSeconds, openedAt, closedAt) {
  let secs = Number(holdSeconds);
  if (!Number.isFinite(secs) || secs < 0) {
    const openMs = Date.parse(String(openedAt || ''));
    const closeMs = Date.parse(String(closedAt || ''));
    if (!Number.isNaN(openMs) && !Number.isNaN(closeMs) && closeMs >= openMs) {
      secs = Math.round((closeMs - openMs) / 1000);
    } else {
      return '';
    }
  }

  const total = Math.max(0, Math.round(secs));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const remSec = total % 60;
  if (mins < 60) return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hrs < 24) return `${hrs}h ${remMin}m`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return `${days}d ${remHrs}h`;
}

/**
 * Format asset price level preserving low-priced crypto and Forex precision.
 * @param {number|string|null|undefined} val
 * @returns {string}
 */
export function formatTradePrice(val) {
  if (val === null || val === undefined || val === '') return '—';
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val);
  const abs = Math.abs(n);
  if (abs >= 1000) {
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (abs >= 1) {
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 });
  }
  return n.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}
