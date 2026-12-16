import React, { useState, useEffect, useCallback } from 'react';
import {
  Newspaper,
  Bell,
  X,
  RefreshCw,
  Globe,
  MapPin,
  Shield,
  Cpu,
  TrendingUp,
  CloudSun,
  Check,
  Volume2
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const BRIEFING_PREFS_STORAGE_KEY = 'nexus_daily_briefing_prefs_v1';

export const BRIEFING_TOPICS = [
  { id: 'WORLD_SECURITY', label: 'World / Security', icon: Globe },
  { id: 'GREECE', label: 'Greece', icon: MapPin },
  { id: 'CYBERSECURITY_CISA', label: 'Cybersecurity / CISA', icon: Shield },
  { id: 'AI_TECH', label: 'AI / Tech', icon: Cpu },
  { id: 'MARKETS_ARGUS', label: 'Markets / ARGUS Macro', icon: TrendingUp },
  { id: 'ATHENS_WEATHER', label: 'Athens Weather', icon: CloudSun }
];

const DEFAULT_TOPIC_IDS = BRIEFING_TOPICS.map((t) => t.id);

const loadLocalFallbackPrefs = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(BRIEFING_PREFS_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const validSet = new Set(DEFAULT_TOPIC_IDS);
      const topics = Array.isArray(raw.topics)
        ? raw.topics.filter((id) => validSet.has(id))
        : DEFAULT_TOPIC_IDS;
      return {
        enabled: Boolean(raw.enabled),
        topics: topics.length > 0 ? topics : [...DEFAULT_TOPIC_IDS],
        unread: Boolean(raw.unread),
        unreadCount: Math.max(0, Number(raw.unreadCount) || 0),
        lastGeneratedAt: raw.lastGeneratedAt || null,
        latestBriefing: raw.latestBriefing || null
      };
    }
  } catch {}
  return {
    enabled: false,
    topics: [...DEFAULT_TOPIC_IDS],
    unread: false,
    unreadCount: 0,
    lastGeneratedAt: null,
    latestBriefing: null
  };
};

const persistLocalFallbackPrefs = (stateObj) => {
  try {
    localStorage.setItem(
      BRIEFING_PREFS_STORAGE_KEY,
      JSON.stringify({
        enabled: Boolean(stateObj.enabled),
        topics: Array.isArray(stateObj.topics) ? stateObj.topics : DEFAULT_TOPIC_IDS,
        unread: Boolean(stateObj.unread),
        unreadCount: Math.max(0, Number(stateObj.unreadCount) || 0),
        lastGeneratedAt: stateObj.lastGeneratedAt || null,
        latestBriefing: stateObj.latestBriefing || null
      })
    );
  } catch {}
};

const DailyBriefingCard = ({ geminiKey = '', speak = null, playSound = null }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeView, setActiveView] = useState('TOPICS'); // 'READER' | 'TOPICS'
  const [briefingState, setBriefingState] = useState(() => loadLocalFallbackPrefs());
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');

  const getIpc = () => {
    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        return window.require('electron').ipcRenderer;
      } catch {
        return null;
      }
    }
    return null;
  };

  const applyIncomingState = useCallback((nextState) => {
    if (!nextState || typeof nextState !== 'object') return;
    setBriefingState((prev) => {
      const merged = {
        ...prev,
        ...nextState,
        enabled: Boolean(nextState.enabled),
        topics:
          Array.isArray(nextState.topics) && nextState.topics.length > 0
            ? nextState.topics
            : prev.topics,
        unread: Boolean(nextState.unread),
        unreadCount: nextState.unread
          ? Math.max(1, Number(nextState.unreadCount) || 1)
          : 0
      };
      persistLocalFallbackPrefs(merged);
      return merged;
    });
  }, []);

  const markBriefingRead = useCallback(async () => {
    const ipc = getIpc();
    setBriefingState((prev) => {
      if (!prev.unread && !prev.unreadCount) return prev;
      const cleared = { ...prev, unread: false, unreadCount: 0 };
      persistLocalFallbackPrefs(cleared);
      return cleared;
    });
    if (ipc) {
      try {
        const res = await ipc.invoke('mark-daily-briefing-read');
        if (res?.state) applyIncomingState(res.state);
      } catch {}
    }
  }, [applyIncomingState]);

  useEffect(() => {
    const ipc = getIpc();
    if (!ipc) return undefined;

    ipc
      .invoke('get-daily-briefing-state')
      .then((res) => {
        if (res?.success && res.state) {
          applyIncomingState(res.state);
        }
      })
      .catch(() => {});

    const handlePush = (_event, pushedState) => {
      applyIncomingState(pushedState);
    };
    ipc.on('daily-briefing-updated', handlePush);
    return () => {
      ipc.removeListener('daily-briefing-updated', handlePush);
    };
  }, [applyIncomingState]);

  // Automatically clear unread state whenever user opens & views the Briefing reader tab
  useEffect(() => {
    if (isOpen && activeView === 'READER' && briefingState.unread) {
      markBriefingRead();
    }
  }, [isOpen, activeView, briefingState.unread, markBriefingRead]);

  const handleToggleCard = (e) => {
    if (e) e.stopPropagation();
    if (playSound) playSound('click');
    if (!isOpen) {
      const targetTab =
        briefingState.unread || briefingState.latestBriefing?.briefingText
          ? 'READER'
          : 'TOPICS';
      setActiveView(targetTab);
      setIsOpen(true);
      if (targetTab === 'READER' && briefingState.unread) {
        markBriefingRead();
      }
    } else {
      setIsOpen(false);
    }
  };

  const savePrefs = async (nextEnabled, nextTopics) => {
    const optimistic = {
      ...briefingState,
      enabled: Boolean(nextEnabled),
      topics: nextTopics
    };
    setBriefingState(optimistic);
    persistLocalFallbackPrefs(optimistic);

    const ipc = getIpc();
    if (ipc) {
      try {
        const res = await ipc.invoke('save-daily-briefing-prefs', {
          enabled: Boolean(nextEnabled),
          topics: nextTopics
        });
        if (res?.state) applyIncomingState(res.state);
      } catch {}
    }
  };

  const handleToggleOptIn = async () => {
    if (playSound) playSound('click');
    const nextEnabled = !briefingState.enabled;
    await savePrefs(nextEnabled, briefingState.topics);
    setStatusNotice(
      nextEnabled
        ? 'Daily Briefing enabled (runs locally at 08:00).'
        : 'Daily Briefing turned off.'
    );
  };

  const handleToggleTopic = async (topicId) => {
    if (playSound) playSound('click');
    const exists = briefingState.topics.includes(topicId);
    if (exists && briefingState.topics.length <= 1) {
      setStatusNotice('Keep at least 1 topic selected for your briefing.');
      return;
    }
    const nextTopics = exists
      ? briefingState.topics.filter((id) => id !== topicId)
      : [...briefingState.topics, topicId];
    setStatusNotice('');
    await savePrefs(briefingState.enabled, nextTopics);
  };

  const handleGenerateNow = async () => {
    if (isGenerating) return;
    if (playSound) playSound('click');
    setIsGenerating(true);
    setStatusNotice('Compiling selected topics locally...');

    const ipc = getIpc();
    if (!ipc) {
      setIsGenerating(false);
      setStatusNotice('Desktop bridge required to fetch live feeds.');
      return;
    }

    try {
      const res = await ipc.invoke('run-jarvis-daily-briefing', {
        topics: briefingState.topics,
        apiKey: geminiKey || '',
        markRead: activeView === 'READER'
      });
      if (res?.success) {
        if (res.state) applyIncomingState(res.state);
        setStatusNotice(
          activeView === 'READER'
            ? '✓ Daily Briefing updated.'
            : '✓ New briefing ready — open the Briefing tab to read.'
        );
      } else {
        setStatusNotice(res?.error || 'Could not generate briefing right now.');
      }
    } catch (err) {
      setStatusNotice(err?.message || 'Briefing generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const regime = briefingState.latestBriefing?.argusRegime || '';
  const regimeBadge =
    regime === 'RISK_ON'
      ? { label: 'ARGUS: RISK-ON', cls: 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' }
      : regime === 'RISK_OFF'
        ? { label: 'ARGUS: RISK-OFF', cls: 'bg-red-500/20 border-red-500/50 text-red-300' }
        : regime
          ? { label: 'ARGUS: CONFIRM REQUIRED', cls: 'bg-amber-500/20 border-amber-500/50 text-amber-300' }
          : null;

  return (
    <>
      {/* HUD BRIEFING PILL WITH UNREAD NOTIFICATION BADGE */}
      <div
        data-solid="true"
        onClick={(e) => e.stopPropagation()}
        className="absolute top-6 right-8 z-30 pointer-events-auto"
      >
        <button
          type="button"
          onClick={handleToggleCard}
          className={`relative flex items-center gap-2 px-3.5 py-1.5 rounded-full border backdrop-blur-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg ${
            briefingState.unread
              ? 'bg-amber-500/20 border-amber-400 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.45)]'
              : briefingState.enabled
                ? 'bg-cyan-950/75 border-cyan-400/70 text-cyan-200 hover:bg-cyan-900/80'
                : 'bg-zinc-950/80 border-zinc-700/80 text-zinc-300 hover:border-cyan-500/60 hover:text-cyan-200'
          }`}
          title="Open Daily Briefing & Topic Picker"
        >
          {briefingState.unread ? (
            <Bell size={13} className="text-amber-300 animate-bounce" />
          ) : (
            <Newspaper size={13} className={briefingState.enabled ? 'text-cyan-300' : 'text-zinc-400'} />
          )}
          <span>Daily Briefing</span>
          <span
            className={`text-[8px] px-1.5 py-0.5 rounded-full font-bold ${
              briefingState.enabled
                ? 'bg-emerald-500/25 text-emerald-300'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {briefingState.enabled ? 'ON' : 'OFF'}
          </span>

          {briefingState.unread && (
            <span
              data-testid="daily-briefing-unread-badge"
              className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[9px] font-black flex items-center justify-center shadow-[0_0_10px_rgba(239,68,68,0.9)] animate-pulse"
            >
              {briefingState.unreadCount || 1}
            </span>
          )}
        </button>
      </div>

      {/* INTERACTIVE BRIEFING & TOPIC-PICKER CARD */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            data-solid="true"
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-16 right-8 w-[380px] max-h-[76vh] bg-zinc-950/95 border border-cyan-500/50 rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.9)] backdrop-blur-2xl flex flex-col overflow-hidden z-50 pointer-events-auto font-sans"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Newspaper size={16} className="text-cyan-400" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                    Daily Briefing
                  </h3>
                  <p className="text-[9px] text-zinc-400 font-medium">
                    Local HUD Delivery · Opt-In Only
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* View Switcher Tabs */}
            <div className="grid grid-cols-2 border-b border-zinc-800 bg-zinc-950 text-[10px] font-bold uppercase tracking-wider">
              <button
                type="button"
                onClick={() => {
                  setActiveView('READER');
                  if (briefingState.unread) markBriefingRead();
                }}
                className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  activeView === 'READER'
                    ? 'border-cyan-400 text-cyan-300 bg-cyan-950/25'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>Briefing</span>
                {briefingState.unread && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[8px] font-black">
                    {briefingState.unreadCount || 1}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveView('TOPICS')}
                className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  activeView === 'TOPICS'
                    ? 'border-cyan-400 text-cyan-300 bg-cyan-950/25'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>Topics &amp; Schedule ({briefingState.topics.length})</span>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {activeView === 'TOPICS' ? (
                <>
                  {/* Opt-In Toggle Card */}
                  <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold text-zinc-100">
                        Morning Auto-Briefing (08:00)
                      </div>
                      <div className="text-[9.5px] text-zinc-400 mt-0.5 leading-snug">
                        Off by default. Turn on to prepare a local morning summary and update ARGUS Macro Radar automatically.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={briefingState.enabled}
                      onClick={handleToggleOptIn}
                      className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                        briefingState.enabled
                          ? 'bg-cyan-500'
                          : 'bg-zinc-800 border border-zinc-700'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                          briefingState.enabled ? 'left-5' : 'left-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Topic-Picker Grid */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Briefing Topics
                      </span>
                      <span className="text-[9px] text-cyan-400 font-semibold">
                        {briefingState.topics.length} of {BRIEFING_TOPICS.length} selected
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {BRIEFING_TOPICS.map((topic) => {
                        const selected = briefingState.topics.includes(topic.id);
                        const IconComp = topic.icon;
                        return (
                          <button
                            key={topic.id}
                            type="button"
                            onClick={() => handleToggleTopic(topic.id)}
                            className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all ${
                              selected
                                ? 'bg-cyan-950/50 border-cyan-500/60 text-cyan-100'
                                : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <IconComp
                                size={14}
                                className={selected ? 'text-cyan-400 shrink-0' : 'text-zinc-500 shrink-0'}
                              />
                              <span className="text-[10px] font-semibold truncate">
                                {topic.label}
                              </span>
                            </div>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-cyan-500 text-black'
                                  : 'border border-zinc-700 bg-zinc-950'
                              }`}
                            >
                              {selected && <Check size={11} strokeWidth={3} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : briefingState.latestBriefing?.briefingText ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    {regimeBadge && (
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[8.5px] font-black uppercase tracking-wider ${regimeBadge.cls}`}
                      >
                        {regimeBadge.label}
                      </span>
                    )}
                    {briefingState.lastGeneratedAt && (
                      <span className="text-[9px] text-zinc-400">
                        Updated{' '}
                        {new Date(briefingState.lastGeneratedAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800 text-[11px] text-zinc-200 leading-relaxed whitespace-pre-wrap select-text font-sans">
                    {briefingState.latestBriefing.briefingText}
                  </div>

                  {typeof speak === 'function' && (
                    <button
                      type="button"
                      onClick={() => speak(briefingState.latestBriefing.briefingText)}
                      className="w-full py-2 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Volume2 size={13} className="text-cyan-400" />
                      <span>Read Aloud</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="py-8 px-4 text-center space-y-2">
                  <Newspaper size={28} className="mx-auto text-zinc-600" />
                  <div className="text-xs font-bold text-zinc-300">
                    No Daily Briefing Generated Yet
                  </div>
                  <p className="text-[10px] text-zinc-400 leading-relaxed">
                    Choose your topics in <b>Topics &amp; Schedule</b>, optionally turn on the 08:00 opt-in toggle, or click <b>Generate Briefing Now</b> below.
                  </p>
                </div>
              )}

              {statusNotice && (
                <div className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[9.5px] text-cyan-300 font-medium">
                  {statusNotice}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-3 bg-zinc-900/90 border-t border-zinc-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleGenerateNow}
                disabled={isGenerating}
                className="flex-1 py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <RefreshCw size={12} className={isGenerating ? 'animate-spin' : ''} />
                <span>{isGenerating ? 'Generating...' : 'Generate Briefing Now'}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default DailyBriefingCard;
