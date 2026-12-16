import 'regenerator-runtime/runtime';
import React, { useEffect, useCallback, useState, useRef } from 'react';
import { useNexus } from './context/NexusContext';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { GripHorizontal, X, Maximize2, Minimize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import BountyHunterModule from './components/BountyHunterModule';
import DirectorHub from './components/DirectorHub';
import AuthenticationGateway from './components/AuthenticationGateway';
import NexusAVModule from './components/NexusAVModule';
import WorldNexusModule from './components/WorldNexusModule';
import NexusHUD from './components/NexusHUD';
import SectorWindow from './components/SectorWindow';
import SettingsModule from './components/SettingsModule';
import VisionModule from './components/VisionModule';
import DictionaryModule from './components/DictionaryModule';
import OnboardingTour from './components/OnboardingTour';
import CommLinkWindow from './components/CommLinkWindow';
import VaultExplorer from './components/VaultExplorer';
import Chat from './components/Chat';
import ErrorBoundary from './components/ErrorBoundary';
import ApprovalAirlock from './components/ApprovalAirlock';
import DesignerModule from './components/DesignerModule';
import TelemetryWindow from './components/TelemetryWindow';
import ProblemSolverModule from './components/ProblemSolverModule';
import LogsPanel from './components/LogsPanel';
import MediaPanel from './components/MediaPanel';
import JarvisCalendar from './components/JarvisCalendar';
import ArgusModule from './components/ArgusModule';
import './index.css';

// ⚡ REUSABLE MULTI-MONITOR DRAGGABLE & RESIZABLE WINDOW CONTAINER ⚡
const DraggableModuleWindow = ({
  winId,
  title,
  zIndex,
  cascadeIndex,
  primaryBox,
  compact = false,
  isHidden = false,
  onFocus,
  onClose,
  children
}) => {
  const dragControls = useDragControls();
  const [isExpanded, setIsExpanded] = useState(false);
  const [customSize, setCustomSize] = useState(null);

  const baseW = compact
    ? Math.min(860, Math.round(primaryBox.width * 0.65))
    : Math.min(1620, Math.round(primaryBox.width * 0.88));
  const baseH = compact
    ? Math.min(580, Math.round(primaryBox.height * 0.65))
    : Math.min(920, Math.round(primaryBox.height * 0.86));

  const winW = isExpanded ? primaryBox.width - 24 : (customSize ? customSize.width : baseW);
  const winH = isExpanded ? primaryBox.height - 24 : (customSize ? customSize.height : baseH);

  const cascadeOffset = (cascadeIndex % 5) * 26;
  const initialLeft = primaryBox.x + Math.max(12, Math.round((primaryBox.width - baseW) / 2) + cascadeOffset);
  const initialTop = primaryBox.y + Math.max(12, Math.round((primaryBox.height - baseH) / 2) + cascadeOffset);

  const startResize = useCallback(
    (axis) => (e) => {
      if (isExpanded) return;
      e.stopPropagation();
      e.preventDefault();
      if (onFocus) onFocus();

      const startX = e.clientX;
      const startY = e.clientY;
      const startW = winW;
      const startH = winH;

      const handlePointerMove = (moveEvt) => {
        const dx = moveEvt.clientX - startX;
        const dy = moveEvt.clientY - startY;
        const nextW = axis === 'x' || axis === 'both' ? Math.max(420, Math.round(startW + dx)) : startW;
        const nextH = axis === 'y' || axis === 'both' ? Math.max(320, Math.round(startH + dy)) : startH;
        setCustomSize({ width: nextW, height: nextH });
      };

      const handlePointerUp = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    },
    [isExpanded, onFocus, winW, winH]
  );

  return (
    <motion.div
      drag={!isHidden && !isExpanded}
      dragControls={dragControls}
      dragListener={false}
      dragMomentum={false}
      data-solid={isHidden ? undefined : 'true'}
      onPointerDown={() => {
        if (!isHidden && onFocus) onFocus();
      }}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={isExpanded ? { opacity: 1, scale: 1, x: 0, y: 0 } : { opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.2 }}
      style={{
        position: 'absolute',
        left: isExpanded ? primaryBox.x + 12 : initialLeft,
        top: isExpanded ? primaryBox.y + 12 : initialTop,
        width: winW,
        height: winH,
        zIndex,
        transform: 'translateZ(0)',
        display: isHidden ? 'none' : 'flex',
        pointerEvents: isHidden ? 'none' : 'auto'
      }}
      className="flex-col bg-zinc-950 border-2 border-zinc-800 hover:border-cyan-500/40 rounded-2xl shadow-[0_25px_70px_rgba(0,0,0,0.85)] overflow-hidden"
    >
      {/* TOP MULTI-MONITOR DRAG HANDLE BAR */}
      <div
        onPointerDown={(e) => {
          if (onFocus) onFocus();
          dragControls.start(e);
        }}
        className="h-9 bg-zinc-900/95 border-b border-zinc-800 px-4 flex items-center justify-between cursor-grab active:cursor-grabbing select-none shrink-0 z-50"
      >
        <div className="flex items-center gap-2.5 pointer-events-none">
          <GripHorizontal size={15} className="text-cyan-400" />
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
          <span className="text-[10px] font-black tracking-[0.2em] uppercase text-zinc-200">
            {title}
          </span>
          <span className="text-[9px] font-mono text-zinc-500 uppercase ml-2">
            [Drag to Any Monitor]
          </span>
        </div>

        <div
          className="flex items-center gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="p-1 text-zinc-400 hover:text-cyan-400 hover:bg-zinc-800 rounded transition-colors"
            title={isExpanded ? 'Restore Window Size' : 'Fit to Current Monitor'}
          >
            {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
            title="Close Window"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* MODULE BODY (Overrides child w-screen/h-screen so it stays inside this resizable window) */}
      <div
        style={{ transform: 'translateZ(0)' }}
        className="flex-1 w-full h-full relative overflow-hidden bg-zinc-950 [&>div]:!w-full [&>div]:!h-full [&>div]:!max-w-full [&>div]:!max-h-full [&>div]:!relative [&>div]:!inset-auto"
      >
        {children}
      </div>

      {/* SMOOTH EDGE & CORNER RESIZE HANDLES */}
      {!isExpanded && (
        <>
          <div
            onPointerDown={startResize('x')}
            title="Drag to resize width"
            className="absolute top-9 right-0 bottom-4 w-1.5 cursor-ew-resize z-50 hover:bg-cyan-400/25 transition-colors"
          />
          <div
            onPointerDown={startResize('y')}
            title="Drag to resize height"
            className="absolute left-0 right-4 bottom-0 h-1.5 cursor-ns-resize z-50 hover:bg-cyan-400/25 transition-colors"
          />
          <div
            onPointerDown={startResize('both')}
            title="Drag corner to resize window"
            className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize z-50 flex items-end justify-end p-0.5 group"
          >
            <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-zinc-600 group-hover:border-cyan-400 rounded-br-sm transition-colors" />
          </div>
        </>
      )}
    </motion.div>
  );
};

const NexusInterface = () => {
  const {
    activeMode,
    setActiveMode,
    setIsListening,
    playSound,
    speak,
    userProfile,
    updateUserProfile,
    botName,
    toggleVision,
    userEmail,
    appPassword,
    geminiKey,
    transmitTextToLiveBridge,
    connectLiveBridge,
    disconnectLiveBridge,
    toggleMicMute,
    isLiveConnected,
    usagePercentage,
    currentUser,
    authLoading,
    openSafeExternal
  } = useNexus();

  const { t } = useTranslation();

  const [bootPhase, setBootPhase] = useState('LOADING');
  const [isTourActive, setIsTourActive] = useState(false);
  const [argusMounted, setArgusMounted] = useState(false);

  const [commLinkDraft, setCommLinkDraft] = useState(null);
  const videoRef = useRef(null);

  // Primary Monitor Bounding Box (within the multi-monitor virtual canvas)
  const [primaryBox, setPrimaryBox] = useState({
    x: 0,
    y: 0,
    width: typeof window !== 'undefined' ? window.innerWidth : 1920,
    height: typeof window !== 'undefined' ? window.innerHeight : 1080
  });

  // Multi-Window State: Allows opening & dragging multiple modules simultaneously
  const [openWindows, setOpenWindows] = useState([]);
  const [windowZOrder, setWindowZOrder] = useState([]);
  const [settingsTab, setSettingsTab] = useState('IDENTITY');
  const [dictTab, setDictTab] = useState('SHELL');
  const prevActiveModeRef = useRef('HOME');

  // Query Primary Monitor offset from Electron so windows spawn on the primary monitor
  useEffect(() => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      ipcRenderer
        .invoke('get-display-layout')
        .then((layout) => {
          if (layout && layout.primaryOffset) {
            setPrimaryBox(layout.primaryOffset);
          }
        })
        .catch(() => {});

      const handleLayoutUpdate = (_e, layout) => {
        if (layout && layout.primaryOffset) {
          setPrimaryBox(layout.primaryOffset);
        }
      };
      ipcRenderer.on('display-layout-updated', handleLayoutUpdate);
      return () => ipcRenderer.removeListener('display-layout-updated', handleLayoutUpdate);
    }
  }, []);

  const bringToFront = useCallback((winId) => {
    setWindowZOrder((prev) => [...prev.filter((id) => id !== winId), winId]);
  }, []);

  const openModuleWindow = useCallback(
    (rawMode) => {
      if (!rawMode || rawMode === 'HOME') return;

      let winId = rawMode;
      if (rawMode === 'APP_BUILDER') {
        winId = 'CHAT';
      } else if (rawMode === 'DIRECTOR_HUB' && userProfile?.authority !== 'Admin') {
        speak('Access restricted. Director clearance is required.');
        return;
      } else if (rawMode.startsWith('SETTINGS_')) {
        const sub = rawMode.split('_')[1] || 'IDENTITY';
        setSettingsTab(sub);
        setActiveMode(`SETTINGS_${sub}`);
        winId = 'SETTINGS';
      } else if (rawMode.startsWith('DICTIONARY_')) {
        const sub = rawMode.split('_')[1] || 'SHELL';
        setDictTab(sub);
        setActiveMode(`DICTIONARY_${sub}`);
        winId = 'DICTIONARY';
      }

      if (winId === 'ARGUS_COMMAND') {
        setArgusMounted(true);
      }

      setOpenWindows((prev) => (prev.includes(winId) ? prev : [...prev, winId]));
      setWindowZOrder((prev) => [...prev.filter((id) => id !== winId), winId]);
    },
    [setActiveMode, userProfile?.authority, speak]
  );

  const closeModuleWindow = useCallback(
    (winId) => {
      setWindowZOrder((prevZ) => {
        const nextZ = prevZ.filter((id) => id !== winId);
        if (nextZ.length === 0) {
          setActiveMode('HOME');
        } else {
          setActiveMode(nextZ[nextZ.length - 1]);
        }
        return nextZ;
      });
      setOpenWindows((prev) => prev.filter((id) => id !== winId));
    },
    [setActiveMode]
  );

  // Direct event listener so reopening a closed window (e.g. "Upgrade via Settings") always works
  useEffect(() => {
    const handleExplicitOpen = (e) => {
      if (e?.detail) openModuleWindow(String(e.detail));
    };
    window.addEventListener('NEXUS_OPEN_WINDOW', handleExplicitOpen);
    return () => window.removeEventListener('NEXUS_OPEN_WINDOW', handleExplicitOpen);
  }, [openModuleWindow]);

  // Synchronize external activeMode changes (Voice commands, Settings tab switches, etc.)
  useEffect(() => {
    const prev = prevActiveModeRef.current;
    prevActiveModeRef.current = activeMode;

    if (!activeMode) return;

    if (activeMode === 'HOME') {
      if (prev === 'LOGS_PANEL' || prev === 'MEDIA_PANEL') {
        closeModuleWindow(prev);
      }
      return;
    }

    if (activeMode === 'VISUALIZER_BOOST' || activeMode === 'VISUALIZER_CLEAN') {
      return;
    }

    openModuleWindow(activeMode);
  }, [activeMode, openModuleWindow, closeModuleWindow]);

  let alertGlowClass = '';
  if (usagePercentage >= 90) {
    alertGlowClass = 'shadow-[inset_0_0_120px_rgba(255,0,0,0.8)] animate-pulse';
  } else if (usagePercentage >= 80) {
    alertGlowClass = 'shadow-[inset_0_0_120px_rgba(168,85,247,0.8)] animate-pulse';
  }

  useEffect(() => {
    if (window.require && transmitTextToLiveBridge) {
      const { ipcRenderer } = window.require('electron');

      const handleProactiveVoice = (_event, prompt) => {
        console.log('[PROACTIVE_VOICE_DAEMON] Waking Live Bridge for critical system alert...');
        transmitTextToLiveBridge(prompt);
      };

      ipcRenderer.on('dispatch-proactive-voice', handleProactiveVoice);
      return () => ipcRenderer.removeListener('dispatch-proactive-voice', handleProactiveVoice);
    }
  }, [transmitTextToLiveBridge]);

  useEffect(() => {
    const applyDraft = (detail) => {
      if (!detail) return;
      setCommLinkDraft((prevDraft) => {
        const newDraft = { ...detail };
        if (!newDraft.attachmentPath && prevDraft && prevDraft.attachmentPath) {
          newDraft.attachmentPath = prevDraft.attachmentPath;
          newDraft.attachmentName = prevDraft.attachmentName;
        }
        return newDraft;
      });
    };
    const handleCommLink = (e) => applyDraft(e.detail);
    window.addEventListener('OPEN_COMM_LINK', handleCommLink);

    let ipcCleanup = null;
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      const handleIpcCommLink = (_e, payload) => applyDraft(payload);
      const handleIpcWarRoom = (_e, payload) => {
        if (payload) window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: payload }));
      };
      ipcRenderer.on('open-comm-link-ipc', handleIpcCommLink);
      ipcRenderer.on('war-room-feed-ipc', handleIpcWarRoom);
      ipcCleanup = () => {
        ipcRenderer.removeListener('open-comm-link-ipc', handleIpcCommLink);
        ipcRenderer.removeListener('war-room-feed-ipc', handleIpcWarRoom);
      };
    }
    return () => {
      window.removeEventListener('OPEN_COMM_LINK', handleCommLink);
      if (ipcCleanup) ipcCleanup();
    };
  }, []);

  const introSteps = [
    {
      title: 'Welcome to Nexus',
      description: 'This is your advanced holographic command interface. I am your neural assistant, standing by.',
      targetId: ''
    },
    {
      title: 'The Reactor Core',
      description: 'This central hub monitors your system status. Click the core to reveal your orbital sectors, including System Settings and Database tools.',
      targetId: 'reactor-core'
    },
    {
      title: 'Command Protocol',
      description: 'Open the Settings sector and select Help to view available voice commands or replay this introduction at any time.',
      targetId: 'reactor-core'
    }
  ];

  const completeTour = () => {
    setIsTourActive(false);
    updateUserProfile({ onboardingComplete: true });
    speak('Introduction sequence complete. Systems online. Awaiting your command.');
  };

  const handleReplayTour = useCallback(() => {
    setIsTourActive(true);
  }, []);

  useEffect(() => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });

      const handleMouseOver = (e) => {
        if (e.target.closest('[data-solid="true"]')) {
          ipcRenderer.send('set-ignore-mouse-events', false);
        } else {
          ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });
        }
      };

      document.addEventListener('mouseover', handleMouseOver);
      return () => document.removeEventListener('mouseover', handleMouseOver);
    }
  }, []);

  useEffect(() => {
    if (bootPhase === 'VIDEO') {
      if (videoRef.current) {
        videoRef.current.play().catch((err) => {
          console.error('[BOOT] Programmatic video play failed:', err);
          setBootPhase('READY');
          if (!userProfile.onboardingComplete) setIsTourActive(true);
        });
      }

      const fallbackTimer = setTimeout(() => {
        console.log('[BOOT] Video playback timeout fallback triggered.');
        setBootPhase('READY');
        if (!userProfile.onboardingComplete) {
          setIsTourActive(true);
        }
      }, 8000);
      return () => clearTimeout(fallbackTimer);
    }
  }, [bootPhase, userProfile.onboardingComplete]);

  useEffect(() => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      const handleVaultToggle = () => openModuleWindow('VAULT_EXPLORER');
      ipcRenderer.on('toggle-vault-ui', handleVaultToggle);
      return () => ipcRenderer.removeListener('toggle-vault-ui', handleVaultToggle);
    }
  }, [openModuleWindow]);

  // Escape closes only the top-most focused module window (unless an internal modal handled it)
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (commLinkDraft) {
          setCommLinkDraft(null);
        } else if (windowZOrder.length > 0) {
          const topWin = windowZOrder[windowZOrder.length - 1];
          closeModuleWindow(topWin);
        }
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [commLinkDraft, windowZOrder, closeModuleWindow]);

  const handleHudCommand = useCallback(
    (cmd, payload = null) => {
      if (!cmd) return;
      console.log(`[EXECUTING_CMD]: ${cmd}`);

      if (cmd === 'SYS_LIVE_TOGGLE') {
        if (isLiveConnected) {
          if (disconnectLiveBridge) disconnectLiveBridge();
        } else {
          if (connectLiveBridge) connectLiveBridge();
        }
        return;
      }

      if (cmd === 'SYS_SILENCE') {
        if (setIsListening) setIsListening(false);
        if (isLiveConnected && toggleMicMute) toggleMicMute();
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        return;
      }

      // MULTI-WINDOW MODULE ROUTER (Opens module without closing existing modules)
      if (cmd === 'OPEN_SETTINGS') { openModuleWindow('SETTINGS_IDENTITY'); return; }
      if (cmd === 'OPEN_DICTIONARY') { openModuleWindow('DICTIONARY_SHELL'); return; }
      if (cmd === 'OPEN_VAULT') { openModuleWindow('VAULT_EXPLORER'); return; }
      if (cmd === 'OPEN_DESIGNER') { openModuleWindow('DESIGNER_MODULE'); return; }
      if (cmd === 'OPEN_SUPPORT') { openModuleWindow('SETTINGS_SUPPORT'); return; }
      if (cmd === 'OPEN_SOLVER') { openModuleWindow('PROBLEM_SOLVER'); return; }
      if (cmd === 'OPEN_WORLD_NEXUS') { openModuleWindow('WORLD_NEXUS'); return; }
      if (cmd === 'OPEN_BOUNTY_HUNTER') { openModuleWindow('BOUNTY_HUNTER'); return; }
      if (cmd === 'OPEN_DIRECTOR_HUB') { openModuleWindow('DIRECTOR_HUB'); return; }
      if (cmd === 'OPEN_ARGUS' || cmd === 'OPEN_ARGUS_COMMAND') { openModuleWindow('ARGUS_COMMAND'); return; }
      if (cmd === 'CHECK_ARGUS_STATUS') {
        (async () => {
          try {
            const snapRes = window.argus?.getArgusLiveStatus
              ? await window.argus.getArgusLiveStatus()
              : (window.require
                  ? await window.require('electron').ipcRenderer.invoke('argus-live-status-read')
                  : null);
            if (snapRes?.success && snapRes.snapshot) {
              const s = snapRes.snapshot;
              const g = s.guard || {};
              const ccy = s.currency || 'USD';
              const eqStr = `${Number(s.equity || 0).toFixed(2)} ${ccy}`;
              const profitNum = Number(g.totalProfitPct || 0);
              const profitStr = `${profitNum >= 0 ? '+' : ''}${profitNum.toFixed(2)}%`;
              const targetNum = Number(g.profitTargetPct || 0);
              const ddNum = Math.abs(Number(g.dailyLossUsedPct || 0));
              const guardClause = g.locked
                ? `Prop Guard is locked on ${g.lockType || 'GUARD'}.`
                : g.enabled
                  ? `Daily drawdown is -${ddNum.toFixed(2)}%, and Prop Guard is armed.`
                  : 'Prop Guard is currently off.';
              const targetClause =
                targetNum > 0
                  ? ` toward your +${targetNum.toFixed(2)}% target (${Math.max(0, targetNum - profitNum).toFixed(2)}% remaining)`
                  : '';
              const alertBanner = `📊 ARGUS [${s.broker || 'ARGUS'} ${s.accountMode || 'PAPER'}]: Equity ${eqStr} | Profit ${profitStr}${targetNum > 0 ? `/+${targetNum.toFixed(2)}%` : ''} | ${g.locked ? `LOCKED (${g.lockType || 'GUARD'})` : `Daily DD -${ddNum.toFixed(2)}%`} | Pos ${Number(s.openPositionCount || 0)}`;
              const briefing =
                `Your ${s.broker || 'ARGUS'} ${s.accountMode || 'PAPER'} account equity stands at ${eqStr}, with ${profitStr} total profit${targetClause}. ` +
                `${guardClause} Open positions: ${Number(s.openPositionCount || 0)}, and Autopilot is ${s.autopilotEnabled ? 'armed' : 'on standby'}.`;
              window.dispatchEvent(new CustomEvent('NEXUS_HOLOGRAPHIC_ALERT', { detail: alertBanner }));
              speak(briefing);
            } else {
              const fallbackMsg = snapRes?.summary || 'ARGUS telemetry is not yet populated. Open Argus or run a market poll first.';
              window.dispatchEvent(new CustomEvent('NEXUS_HOLOGRAPHIC_ALERT', { detail: fallbackMsg }));
              speak(fallbackMsg);
            }
          } catch {
            speak('Unable to read Argus telemetry snapshot.');
          }
        })();
        return;
      }
      if (cmd === 'OPEN_LOGS') { openModuleWindow('LOGS_PANEL'); return; }
      if (cmd === 'OPEN_MEDIA') { openModuleWindow('MEDIA_PANEL'); return; }
      if (cmd === 'OPEN_AV') { openModuleWindow('NEXUS_AV'); return; }
      if (cmd === 'OPEN_CALENDAR') { openModuleWindow('CALENDAR_MODULE'); return; }
      if (cmd === 'OPEN_HOME' || cmd === 'HOME') {
        setOpenWindows([]);
        setWindowZOrder([]);
        setActiveMode('HOME');
        return;
      }
      if (
        cmd === 'OPEN_WAR_ROOM' ||
        cmd === 'OPEN_APP_BUILDER' ||
        cmd === 'OPEN_TERMINAL' ||
        cmd === 'OPEN_CHAT'
      ) {
        openModuleWindow('CHAT');
        return;
      }
      if (cmd === 'SECURITY') {
        openModuleWindow('SENTINEL_CAM');
        return;
      }

      if (!window.require) return;
      const { ipcRenderer } = window.require('electron');

      if (cmd === 'OPEN_VISION') { ipcRenderer.send('toggle-vision'); return; }
      if (cmd === 'OPEN_APPROVAL_AIRLOCK' || cmd === 'OPEN_AIRLOCK') { ipcRenderer.send('toggle-airlock'); return; }
      if (cmd === 'OPEN_TELEMETRY') { ipcRenderer.send('toggle-telemetry'); return; }
      if (cmd === 'OPEN_FILE' && payload) { ipcRenderer.send('smart-open-desktop', String(payload)); return; }
      if (cmd === 'CLOSE_APP' && payload) {
        ipcRenderer.send('execute-agent-tool', { tool: 'CLOSE_APPLICATION', parameters: { app_name: String(payload) } });
        return;
      }

      if (cmd === 'SYS_OFF') ipcRenderer.send('pc-control', 'OFF');
      else if (cmd === 'SYS_REBOOT') ipcRenderer.send('pc-control', 'REBOOT');
      else if (cmd === 'SYS_SLEEP') ipcRenderer.send('pc-control', 'SLEEP');
      else if (cmd === 'SYS_LOCK') ipcRenderer.send('pc-control', 'LOCK');
      else if (cmd === 'SYS_KILL_APP') ipcRenderer.send('kill-nexus');
      else if (cmd === 'OPEN_EMAIL') {
        openSafeExternal(userProfile.emailProvider || 'https://mail.google.com');
      } else if (cmd === 'OPEN_WEB') {
        openSafeExternal('https://www.google.com');
      } else if (cmd.startsWith('PLAY_YOUTUBE:')) {
        const query = cmd.slice('PLAY_YOUTUBE:'.length);
        openSafeExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`);
      } else if (cmd === 'TOGGLE_WIFI') {
        ipcRenderer.invoke('nexus-open-external', 'ms-settings:network-wifi').catch(() => {});
      } else if (cmd === 'OPEN_BLUETOOTH') {
        ipcRenderer.invoke('nexus-open-external', 'ms-settings:bluetooth').catch(() => {});
      } else if (cmd === 'MEDIA_PLAY' || cmd === 'MEDIA_PAUSE') {
        ipcRenderer.send('pc-control', 'MEDIA_TOGGLE');
      } else if (cmd === 'SYS_BOOST') {
        ipcRenderer.send('pc-control', 'BOOST');
        setActiveMode('VISUALIZER_BOOST');
        setTimeout(() => setActiveMode('HOME'), 4000);
      } else if (cmd === 'SYS_CLEAN') {
        ipcRenderer.send('pc-control', 'CLEAN');
        setActiveMode('VISUALIZER_CLEAN');
        setTimeout(() => setActiveMode('HOME'), 4000);
      }
    },
    [openModuleWindow, setActiveMode, setIsListening, toggleMicMute, toggleVision, userProfile, isLiveConnected, connectLiveBridge, disconnectLiveBridge, openSafeExternal, speak]
  );

  useEffect(() => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      const handleRelay = (_e, cmd, payload) => handleHudCommand(cmd, payload);

      ipcRenderer.on('execute-hud-command', handleRelay);
      return () => ipcRenderer.removeListener('execute-hud-command', handleRelay);
    }
  }, [handleHudCommand]);

  useEffect(() => {
    if (window.require && geminiKey) {
      const { ipcRenderer } = window.require('electron');

      const handleHeartbeat = async (_e, sysStats) => {
        try {
          const currentTime = new Date().toLocaleString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            timeZoneName: 'short'
          });

          const backgroundPrompt = `
                  You are Nexus AI. This is an autonomous heartbeat wakeup. 
                  The user has not spoken to you; you are initiating contact.
                  
                  [SYSTEM CLOCK]: ${currentTime}
                  
                  ${sysStats.memory}
                  
                  System Stats: ${sysStats.freemem}MB RAM available.
                  Task: Write a highly proactive voice greeting based STRICTLY on the Core Identity Directive and current time. 
                  CRITICAL RULE: Keep your response EXTREMELY short and military-concise. Maximum 1 or 2 sentences. Acknowledge the time of day, report system status, and suggest one brief action. 
                  Return ONLY the spoken text. No markdown. No quotes.
                  `;

          const response = await fetch(
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': geminiKey
              },
              body: JSON.stringify({ contents: [{ parts: [{ text: backgroundPrompt }] }] })
            }
          );

          const data = await response.json();

          if (data.candidates && data.candidates[0].content) {
            const aiThought = data.candidates[0].content.parts[0].text.trim();
            console.log('[HEARTBEAT_THOUGHT]', aiThought);
            speak(aiThought);
          } else {
            console.error('[HEARTBEAT_FRACTURE] Google rejected the prompt. See response above.');
          }
        } catch (err) {
          console.error('[HEARTBEAT_FRACTURE] Network error:', err);
        }
      };

      ipcRenderer.on('autonomous-heartbeat', handleHeartbeat);
      return () => ipcRenderer.removeListener('autonomous-heartbeat', handleHeartbeat);
    }
  }, [geminiKey, speak]);

  const handleSystemIgnition = async () => {
    try {
      playSound('startup');
      setBootPhase('VIDEO');
    } catch (e) {
      console.error('[BOOT] Ignition failed, forcing video:', e);
      setBootPhase('VIDEO');
    }
  };

  // Constrain Boot & Video screens to the Primary Monitor so they don't stretch across 3 monitors
  const primaryMonitorStyle = {
    position: 'absolute',
    left: primaryBox.x,
    top: primaryBox.y,
    width: primaryBox.width,
    height: primaryBox.height
  };

  if (bootPhase === 'LOADING') {
    if (authLoading) {
      return (
        <div
          style={primaryMonitorStyle}
          className="flex flex-col items-center justify-center bg-zinc-950 pointer-events-auto font-sans"
          data-solid="true"
        >
          <div className="w-1.5 h-24 bg-zinc-900/80 rounded-full overflow-hidden mb-8 border border-zinc-800/80 relative shadow-[0_0_15px_rgba(6,182,212,0.1)]">
            <motion.div
              animate={{ y: ['-100%', '200%'] }}
              transition={{ y: { duration: 1.5, repeat: Infinity, ease: 'linear' } }}
              className="w-full h-1/2 bg-cyan-400 rounded-full absolute top-0 left-0"
            />
          </div>
          <div className="text-[11px] text-zinc-500 tracking-widest uppercase font-semibold">
            Establishing secure uplink to Aetheltech servers...
          </div>
        </div>
      );
    }

    if (!currentUser) {
      return (
        <div
          style={primaryMonitorStyle}
          className="overflow-hidden [&>div]:!w-full [&>div]:!h-full"
          data-solid="true"
        >
          <AuthenticationGateway />
        </div>
      );
    }

    return (
      <div
        style={primaryMonitorStyle}
        className="flex flex-col items-center justify-center bg-zinc-950 pointer-events-auto font-sans"
        data-solid="true"
      >
        <div className="flex flex-col items-center justify-center mb-12 mt-8">
          <div className="w-1.5 h-24 bg-zinc-900/80 rounded-full overflow-hidden mb-8 border border-zinc-800/80 relative shadow-[0_0_15px_rgba(6,182,212,0.1)]">
            <motion.div
              initial={{ y: '-100%' }}
              animate={{
                y: '200%',
                opacity: [0.4, 1, 0.4],
                boxShadow: [
                  '0px 0px 10px 0px rgba(6, 182, 212, 0.4)',
                  '0px 0px 35px 5px rgba(6, 182, 212, 1)',
                  '0px 0px 10px 0px rgba(6, 182, 212, 0.4)'
                ]
              }}
              transition={{
                y: { duration: 1.5, ease: 'linear', repeat: Infinity },
                opacity: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' },
                boxShadow: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' }
              }}
              className="w-full h-1/2 bg-cyan-400 rounded-full absolute top-0 left-0"
            />
          </div>

          <div className="text-5xl md:text-6xl font-bold tracking-[0.6em] text-white ml-[0.6em] mb-6">
            NEXUS
          </div>

          <div className="text-[11px] text-zinc-500 tracking-widest uppercase font-semibold">
            {t('system.loading')}
          </div>
        </div>

        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={handleSystemIgnition}
          className="px-12 py-4 bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold uppercase tracking-widest rounded-md shadow-sm hover:bg-blue-600 hover:text-white hover:border-transparent transition-all text-[13px]"
        >
          {t('system.initialize')}
        </motion.button>
      </div>
    );
  }

  if (bootPhase === 'VIDEO') {
    return (
      <div style={primaryMonitorStyle} className="bg-black pointer-events-auto" data-solid="true">
        <video
          ref={videoRef}
          src="./intro.mp4"
          autoPlay
          playsInline
          preload="auto"
          className="w-full h-full object-cover"
          onEnded={() => {
            setBootPhase('READY');
            if (!userProfile.onboardingComplete) {
              setIsTourActive(true);
            }
          }}
          onError={(e) => {
            console.error('[BOOT] Video element onError triggered:', e);
            setBootPhase('READY');
            if (!userProfile.onboardingComplete) setIsTourActive(true);
          }}
        />
      </div>
    );
  }

  const getZIndex = (winId) => {
    const idx = windowZOrder.indexOf(winId);
    return 150 + (idx === -1 ? 1 : idx * 5);
  };

  const renderModuleContent = (winId) => {
    const handleClose = () => closeModuleWindow(winId);
    switch (winId) {
      case 'SETTINGS': {
        const settingsLabels = {
          IDENTITY: 'Profile',
          DATABASE: 'Users',
          NEURAL: 'Voice & Sync',
          MEMORY: 'Memory',
          SYSTEM: 'System',
          PRO: 'Nexus Pro',
          SUPPORT: 'Support',
          LICENSE: 'Support'
        };
        const settingsLabel = settingsLabels[settingsTab] || settingsTab;
        return {
          title: `Settings — ${settingsLabel}`,
          compact: false,
          node: (
            <SectorWindow title={`Settings — ${settingsLabel}`} onClose={handleClose}>
              <SettingsModule category={settingsTab} />
            </SectorWindow>
          )
        };
      }
      case 'DICTIONARY': {
        const dictLabels = { SHELL: 'Automations', WEB: 'Web', SOCIAL: 'Responses' };
        const dictLabel = dictLabels[dictTab] || dictTab;
        return {
          title: `Voice Commands — ${dictLabel}`,
          compact: false,
          node: (
            <SectorWindow title={`Voice Commands — ${dictLabel}`} onClose={handleClose}>
              <DictionaryModule />
            </SectorWindow>
          )
        };
      }
      case 'VAULT_EXPLORER':
        return {
          title: 'Saved Files & Memories',
          compact: false,
          node: (
            <SectorWindow title="Saved Files & Memories" onClose={handleClose}>
              <VaultExplorer />
            </SectorWindow>
          )
        };
      case 'BOUNTY_HUNTER':
        return {
          title: 'Bounty Hunter',
          compact: false,
          node: <BountyHunterModule onClose={handleClose} />
        };
      case 'DIRECTOR_HUB':
        return {
          title: 'Admin Control Center',
          compact: false,
          node: (
            <ErrorBoundary>
              <DirectorHub onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'NEXUS_AV':
        return {
          title: 'Nexus Anti-Virus',
          compact: false,
          node: (
            <ErrorBoundary>
              <NexusAVModule onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'DESIGNER_MODULE':
        return {
          title: '3D Designer',
          compact: false,
          node: <DesignerModule onClose={handleClose} />
        };
      case 'PROBLEM_SOLVER':
        return {
          title: 'Problem Solver',
          compact: false,
          node: (
            <ErrorBoundary>
              <ProblemSolverModule onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'LOGS_PANEL':
        return {
          title: 'Notes & Activity Logs',
          compact: true,
          node: (
            <ErrorBoundary>
              <LogsPanel isPopout={true} onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'MEDIA_PANEL':
        return {
          title: 'Quick App Launcher',
          compact: true,
          node: (
            <ErrorBoundary>
              <MediaPanel isPopout={true} onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'CALENDAR_MODULE':
        return {
          title: 'Calendar',
          compact: true,
          node: (
            <ErrorBoundary>
              <JarvisCalendar
                isPopout={true}
                onClose={handleClose}
                onDateSelect={(date) => {
                  console.log('Selected Date:', date);
                  handleClose();
                }}
              />
            </ErrorBoundary>
          )
        };
      case 'WORLD_NEXUS':
        return {
          title: 'World Map & Opportunities',
          compact: false,
          node: (
            <ErrorBoundary>
              <WorldNexusModule onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'CHAT':
        return {
          title: 'Chat & App Builder',
          compact: false,
          node: (
            <ErrorBoundary>
              <Chat onClose={handleClose} />
            </ErrorBoundary>
          )
        };
      case 'SENTINEL_CAM':
        return {
          title: 'Sentinel Camera Feed',
          compact: true,
          node: (
            <SectorWindow title="Sentinel Camera Feed" onClose={handleClose}>
              <div className="p-20 text-center animate-pulse text-zinc-500">
                <h3 className="text-lg font-bold mb-2 uppercase tracking-wider text-zinc-300">Connecting to Camera...</h3>
                <p className="text-[11px] uppercase tracking-widest font-semibold">Establishing Secure Video Stream</p>
              </div>
            </SectorWindow>
          )
        };
      default:
        return null;
    }
  };

  const argusIdx = Math.max(0, openWindows.indexOf('ARGUS_COMMAND'));
  const argusVisible = openWindows.includes('ARGUS_COMMAND');

  return (
    <div className="w-screen h-screen bg-transparent relative overflow-hidden font-sans pointer-events-none">
      <div className={`fixed inset-0 pointer-events-none z-50 transition-shadow duration-1000 ${alertGlowClass}`} />

      {/* ⚡ NEXUS HUD: Always Interactive & Freely Draggable Across All 3 Monitors ⚡ */}
      <div className="absolute inset-0 z-10 pointer-events-none">
        <motion.div
          drag
          dragMomentum={false}
          data-solid="true"
          className="absolute pointer-events-auto cursor-grab active:cursor-grabbing"
          style={{
            left: primaryBox.x + Math.round(primaryBox.width / 2) - 375,
            top: primaryBox.y + Math.round(primaryBox.height / 2) - 300,
            width: '750px',
            height: '600px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <NexusHUD onCommand={handleHudCommand} onReplayTour={handleReplayTour} />
        </motion.div>
      </div>

      {/* ⚡ MULTI-WINDOW MODULE RENDERER: Open, Resize & Drag Multiple Modules Across Any Monitor ⚡ */}
      <AnimatePresence>
        {openWindows
          .filter((winId) => winId !== 'ARGUS_COMMAND')
          .map((winId, idx) => {
            const config = renderModuleContent(winId);
            if (!config) return null;
            return (
              <DraggableModuleWindow
                key={winId}
                winId={winId}
                title={config.title}
                compact={config.compact}
                zIndex={getZIndex(winId)}
                cascadeIndex={idx}
                primaryBox={primaryBox}
                onFocus={() => bringToFront(winId)}
                onClose={() => closeModuleWindow(winId)}
              >
                {config.node}
              </DraggableModuleWindow>
            );
          })}

        {commLinkDraft && (
          <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[500]">
            <CommLinkWindow
              draft={commLinkDraft}
              userEmail={userEmail}
              appPassword={appPassword}
              onCancel={() => setCommLinkDraft(null)}
              onSuccess={() => {
                setCommLinkDraft(null);
                speak('Transmission authorized. The email has been securely dispatched.');
              }}
            />
          </div>
        )}
      </AnimatePresence>

      {/* ⚡ PERSISTENT ARGUS WINDOW (Stays mounted in background when closed so Autopilot & J.A.R.V.I.S. continue running) */}
      {argusMounted && (
        <DraggableModuleWindow
          winId="ARGUS_COMMAND"
          title="ARGUS Trading Platform"
          compact={false}
          isHidden={!argusVisible}
          zIndex={getZIndex('ARGUS_COMMAND')}
          cascadeIndex={argusIdx}
          primaryBox={primaryBox}
          onFocus={() => bringToFront('ARGUS_COMMAND')}
          onClose={() => closeModuleWindow('ARGUS_COMMAND')}
        >
          <ErrorBoundary>
            <ArgusModule
              onClose={() => closeModuleWindow('ARGUS_COMMAND')}
              isHidden={!argusVisible}
              embedded={true}
            />
          </ErrorBoundary>
        </DraggableModuleWindow>
      )}

      <AnimatePresence>
        {(activeMode === 'VISUALIZER_BOOST' || activeMode === 'VISUALIZER_CLEAN') && (
          <motion.div
            data-solid="true"
            initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(15px)' }}
            exit={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            style={primaryMonitorStyle}
            className="z-[600] flex flex-col items-center justify-center pointer-events-auto bg-black/60"
          >
            <div className="w-96 h-1.5 bg-zinc-900 rounded-full overflow-hidden mb-6 border border-zinc-800">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 3.8, ease: 'easeInOut' }}
                className={`h-full ${activeMode === 'VISUALIZER_BOOST' ? 'bg-amber-500' : 'bg-blue-500'}`}
              />
            </div>
            <motion.div
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ duration: 0.8, repeat: Infinity }}
              className={`text-xl font-bold tracking-[0.4em] uppercase ${activeMode === 'VISUALIZER_BOOST' ? 'text-amber-400' : 'text-blue-400'}`}
            >
              {activeMode === 'VISUALIZER_BOOST' ? 'Boosting Performance' : 'Cleaning Temporary Files'}
            </motion.div>
            <div className="text-[11px] text-zinc-500 tracking-widest mt-3 uppercase font-semibold">
              {activeMode === 'VISUALIZER_BOOST'
                ? 'Freeing Memory • Optimizing System Speed'
                : 'Emptying Recycle Bin • Clearing Temp Files'}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isTourActive && (
        <div data-solid="true" style={primaryMonitorStyle} className="pointer-events-auto z-[500]">
          <OnboardingTour steps={introSteps} onComplete={completeTour} />
        </div>
      )}
    </div>
  );
};

class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    console.error('Caught by Global Error Boundary:', error, errorInfo);

    if (window.require) {
      try {
        window
          .require('electron')
          .ipcRenderer.send('broadcast-to-terminal', `\n[FATAL REACT CRASH]: ${error.message}\n`);
      } catch (e) {}
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-solid="true"
          className="absolute inset-0 z-[99999] flex flex-col items-start justify-start p-10 bg-zinc-950 text-red-500 font-sans overflow-auto pointer-events-auto"
        >
          <h1 className="text-2xl font-bold mb-4 tracking-wider uppercase text-red-500">
            Something Went Wrong
          </h1>
          <p className="text-[14px] mb-6 text-red-400 font-medium">
            Nexus AI ran into an unexpected display error.
          </p>

          <div className="bg-red-500/10 p-6 border border-red-500/30 rounded-lg w-full shadow-sm">
            <h2 className="text-[12px] font-bold text-white mb-2 uppercase tracking-widest">
              Error Details:
            </h2>
            <p className="text-red-200 mb-6 whitespace-pre-wrap font-medium text-[13px]">
              {this.state.error && this.state.error.toString()}
            </p>

            <h2 className="text-[12px] font-bold text-white mb-2 uppercase tracking-widest">
              Technical Details:
            </h2>
            <pre className="text-[11px] text-red-300/80 whitespace-pre-wrap leading-relaxed">
              {this.state.errorInfo && this.state.errorInfo.componentStack}
            </pre>
          </div>

          <button
            onClick={() => window.location.reload()}
            className="mt-8 px-8 py-3 bg-red-600 border border-red-500 text-white rounded-md hover:bg-red-500 transition-all font-bold tracking-wider uppercase text-[12px] shadow-sm"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const App = () => {
  const hashRoute = (window.location.hash || '').toLowerCase();

  if (hashRoute === '#vision') {
    return (
      <GlobalErrorBoundary>
        <VisionModule />
      </GlobalErrorBoundary>
    );
  }
  if (hashRoute === '#telemetry') {
    return (
      <GlobalErrorBoundary>
        <TelemetryWindow />
      </GlobalErrorBoundary>
    );
  }
  if (hashRoute === '#terminal' || hashRoute === '#chat') {
    return (
      <GlobalErrorBoundary>
        <Chat onClose={() => window.close()} />
      </GlobalErrorBoundary>
    );
  }

  if (hashRoute === '#airlock') {
    return (
      <GlobalErrorBoundary>
        <div className="w-screen h-screen bg-[#050505] border-2 border-zinc-800 shadow-2xl pointer-events-auto overflow-hidden">
          <ApprovalAirlock />
        </div>
      </GlobalErrorBoundary>
    );
  }

  if (hashRoute === '#argus' || hashRoute.startsWith('#argus')) {
    return (
      <GlobalErrorBoundary>
        <div data-solid="true" className="w-screen h-screen bg-[#09090b] pointer-events-auto overflow-hidden">
          <ArgusModule onClose={() => window.close()} embedded={false} />
        </div>
      </GlobalErrorBoundary>
    );
  }

  return (
    <GlobalErrorBoundary>
      <NexusInterface />
    </GlobalErrorBoundary>
  );
};

export default App;
