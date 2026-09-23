import 'regenerator-runtime/runtime';
import React, { useEffect, useCallback, useState, useRef } from 'react';
import { useNexus } from './context/NexusContext'; 
import { AnimatePresence, motion } from 'framer-motion';

import BountyHunterModule from './components/BountyHunterModule';
import { useTranslation } from 'react-i18next';
import DirectorHub from './components/DirectorHub';
import AuthenticationGateway from './components/AuthenticationGateway';
import NexusAVModule from './components/NexusAVModule';
import WorldNexusModule from './components/WorldNexusModule';
import Reactor from './components/Reactor'; 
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
import LogsPanel from './components/LogsPanel'; // ⚡ ADDED: Required for Logs
import MediaPanel from './components/MediaPanel'; // ⚡ ADDED: Required for Grid
import JarvisCalendar from './components/JarvisCalendar'; // ⚡ ADDED: Required for Calendar
import './index.css';

const NexusInterface = () => {
  const { 
    activeMode, setActiveMode, playSound, speak, 
    userProfile, updateUserProfile, processVoiceInput, botName, toggleVision,
    userEmail, appPassword,
    isProUser, geminiKey,
    transmitTextToLiveBridge, 
    connectLiveBridge, disconnectLiveBridge, isLiveConnected,
    usagePercentage,
    currentUser, authLoading // ⚡ ADDED AUTH VARIABLES
  } = useNexus();

  const { t } = useTranslation();

  const [bootPhase, setBootPhase] = useState('LOADING'); 
  const [isTourActive, setIsTourActive] = useState(false); 
  
  const [commLinkDraft, setCommLinkDraft] = useState(null);
  const videoRef = useRef(null);

  let alertGlowClass = '';
  if (usagePercentage >= 90) {
      alertGlowClass = 'shadow-[inset_0_0_120px_rgba(255,0,0,0.8)] animate-pulse'; 
  } else if (usagePercentage >= 80) {
      alertGlowClass = 'shadow-[inset_0_0_120px_rgba(168,85,247,0.8)] animate-pulse'; 
  }

  useEffect(() => {
    if (window.require && transmitTextToLiveBridge) {
        const { ipcRenderer } = window.require('electron');
        
        const handleProactiveVoice = (event, prompt) => {
            console.log("[PROACTIVE_VOICE_DAEMON] Waking Live Bridge for critical system alert...");
            transmitTextToLiveBridge(prompt);
        };

        ipcRenderer.on('dispatch-proactive-voice', handleProactiveVoice);
        return () => ipcRenderer.removeListener('dispatch-proactive-voice', handleProactiveVoice);
    }
  }, [transmitTextToLiveBridge]);

  useEffect(() => {
      const handleCommLink = (e) => {
          setCommLinkDraft(prevDraft => {
              const newDraft = { ...e.detail };
              if (!newDraft.attachmentPath && prevDraft && prevDraft.attachmentPath) {
                  newDraft.attachmentPath = prevDraft.attachmentPath;
                  newDraft.attachmentName = prevDraft.attachmentName;
              }
              return newDraft;
          });
      };
      window.addEventListener('OPEN_COMM_LINK', handleCommLink);
      return () => window.removeEventListener('OPEN_COMM_LINK', handleCommLink);
  }, []);

  const introSteps = [
    {
      title: "Welcome to Nexus",
      description: "This is your advanced holographic command interface. I am your neural assistant, standing by.",
      targetId: "" 
    },
    {
      title: "The Reactor Core",
      description: "This central hub monitors your system status. Click the core to reveal your orbital sectors, including System Settings and Database tools.",
      targetId: "reactor-core"
    },
    {
      title: "Command Protocol",
      description: "Access this menu to view available voice commands. You can also click the exclamation mark inside to replay this introduction at any time.",
      targetId: "help-button"
    }
  ];

  const completeTour = () => {
      setIsTourActive(false);
      updateUserProfile({ onboardingComplete: true });
      speak("Introduction sequence complete. Systems online. Awaiting your command.");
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
              videoRef.current.play().catch(err => {
                  console.error("[BOOT] Programmatic video play failed:", err);
                  setBootPhase('READY');
                  if (!userProfile.onboardingComplete) setIsTourActive(true);
              });
          }

          const fallbackTimer = setTimeout(() => {
              console.log("[BOOT] Video playback timeout fallback triggered.");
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
          const handleVaultToggle = () => setActiveMode('VAULT_EXPLORER');
          ipcRenderer.on('toggle-vault-ui', handleVaultToggle);
          return () => ipcRenderer.removeListener('toggle-vault-ui', handleVaultToggle);
      }
  }, [setActiveMode]);

  const isModalOpen = activeMode.startsWith('SETTINGS_') ||
                      activeMode === 'NEXUS_AV' || 
                      activeMode.startsWith('DICTIONARY_') || 
                      activeMode === 'SENTINEL_CAM' ||
                      activeMode === 'VAULT_EXPLORER' ||
                      activeMode === 'PROBLEM_SOLVER' ||
                      activeMode === 'WORLD_NEXUS' ||
                      activeMode === 'DESIGNER_MODULE' ||
                      activeMode === 'LOGS_PANEL' ||
                      activeMode === 'MEDIA_PANEL' ||
                      activeMode === 'CALENDAR_MODULE' ||
                      activeMode === 'CHAT' ||
                      activeMode === 'BOUNTY_HUNTER' ||
                      activeMode === 'DIRECTOR_HUB' ||
                      commLinkDraft !== null;

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
          if (commLinkDraft) setCommLinkDraft(null);
          else if (isModalOpen) setActiveMode('HOME');
      }
    };
    if (isModalOpen) document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isModalOpen, setActiveMode, commLinkDraft]);

  const handleHudCommand = useCallback((cmd) => {
    console.log(`[EXECUTING_CMD]: ${cmd}`);
    
    if (cmd === 'SYS_LIVE_TOGGLE') {
        if (isLiveConnected) {
            console.log("[SYSTEM] Voice command severing Live Bridge.");
            if (disconnectLiveBridge) disconnectLiveBridge();
        } else {
            console.log("[SYSTEM] Voice command igniting Live Bridge.");
            if (connectLiveBridge) connectLiveBridge();
        }
        return; 
    }
    
    // ⚡ ROUTER MAPPING
    if (cmd === 'OPEN_SETTINGS') setActiveMode('SETTINGS_IDENTITY');
    else if (cmd === 'OPEN_DICTIONARY') setActiveMode('DICTIONARY_SHELL');
    else if (cmd === 'OPEN_VAULT') setActiveMode('VAULT_EXPLORER');
    else if (cmd === 'OPEN_DESIGNER') setActiveMode('DESIGNER_MODULE'); // Fixed mapping
    else if (cmd === 'OPEN_SUPPORT') setActiveMode('SETTINGS_SUPPORT');
    else if (cmd === 'OPEN_SOLVER') setActiveMode('PROBLEM_SOLVER');
    else if (cmd === 'OPEN_WORLD_NEXUS') setActiveMode('WORLD_NEXUS');
    else if (cmd === 'OPEN_BOUNTY_HUNTER') setActiveMode('BOUNTY_HUNTER');
    else if (cmd === 'OPEN_DIRECTOR_HUB') setActiveMode('DIRECTOR_HUB');
    else if (cmd === 'OPEN_LOGS') setActiveMode('LOGS_PANEL'); // ⚡ ADDED
    else if (cmd === 'OPEN_MEDIA') setActiveMode('MEDIA_PANEL'); // ⚡ ADDED
    else if (cmd === 'OPEN_AV') setActiveMode('NEXUS_AV');
    else if (cmd === 'OPEN_CALENDAR') setActiveMode('CALENDAR_MODULE'); // ⚡ ADDED
    else if (cmd === 'OPEN_WAR_ROOM' || cmd === 'OPEN_APP_BUILDER' || cmd === 'OPEN_TERMINAL' || cmd === 'OPEN_CHAT') {
        setActiveMode('CHAT');
    }
    else if (cmd === 'OPEN_VISION') {
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-vision');
    }
    else if (cmd === 'OPEN_APPROVAL_AIRLOCK' || cmd === 'OPEN_AIRLOCK') { // ⚡ FIXED MAPPING
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-airlock');
    }
    else if (cmd === 'OPEN_TELEMETRY') { 
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-telemetry');
    }
    else if (cmd === 'SECURITY') setActiveMode('SENTINEL_CAM');

    const { ipcRenderer } = window.require('electron');
    if (cmd === 'SYS_OFF') ipcRenderer.send('pc-control', 'OFF');
    if (cmd === 'SYS_REBOOT') ipcRenderer.send('pc-control', 'REBOOT');
    if (cmd === 'SYS_SLEEP') ipcRenderer.send('pc-control', 'SLEEP');
    if (cmd === 'SYS_LOCK') ipcRenderer.send('pc-control', 'LOCK');
    if (cmd === 'SYS_KILL_APP') {
        window.require('electron').ipcRenderer.send('kill-nexus');
    } 

    const { shell } = window.require('electron');
    if (cmd === 'OPEN_EMAIL') shell.openExternal(userProfile.emailProvider || 'https://gmail.com');
    if (cmd === 'OPEN_WEB') shell.openExternal('https://google.com'); 
    
    if (cmd.startsWith('PLAY_YOUTUBE:')) {
        const query = cmd.split(':')[1];
        shell.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`);
    }
    if (cmd === 'TOGGLE_WIFI') {
        shell.openExternal('ms-settings:network-wifi');
    }
    if (cmd === 'OPEN_BLUETOOTH') {
        shell.openExternal('ms-settings:bluetooth');
    }

    if (cmd === 'MEDIA_PLAY' || cmd === 'MEDIA_PAUSE') {
        window.require('electron').ipcRenderer.send('pc-control', 'MEDIA_TOGGLE');
    }
    
    if (cmd === 'SYS_BOOST') {
        window.require('electron').ipcRenderer.send('pc-control', 'BOOST');
        setActiveMode('VISUALIZER_BOOST');
        setTimeout(() => setActiveMode('HOME'), 4000);
    }
    if (cmd === 'SYS_CLEAN') {
        window.require('electron').ipcRenderer.send('pc-control', 'CLEAN');
        setActiveMode('VISUALIZER_CLEAN');
        setTimeout(() => setActiveMode('HOME'), 4000);
    }

  }, [setActiveMode, toggleVision, userProfile, isLiveConnected, connectLiveBridge, disconnectLiveBridge]);

  useEffect(() => {
      if (window.require) {
          const { ipcRenderer } = window.require('electron');
          const handleRelay = (e, cmd) => handleHudCommand(cmd);
          
          ipcRenderer.on('execute-hud-command', handleRelay);
          return () => ipcRenderer.removeListener('execute-hud-command', handleRelay);
      }
  }, [handleHudCommand]);

  useEffect(() => {
      if (window.require && geminiKey) {
          const { ipcRenderer } = window.require('electron');

          const handleHeartbeat = async (e, sysStats) => {
              try {
                  const currentTime = new Date().toLocaleString('en-US', { 
                      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', 
                      hour: '2-digit', minute: '2-digit', timeZoneName: 'short' 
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
                  
                  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ contents: [{ parts: [{ text: backgroundPrompt }] }] })
                  });
                  
                  const data = await response.json();
                  
                  if (data.candidates && data.candidates[0].content) {
                      const aiThought = data.candidates[0].content.parts[0].text.trim();
                      console.log("[HEARTBEAT_THOUGHT]", aiThought);
                      speak(aiThought);
                  } else {
                      console.error("[HEARTBEAT_FRACTURE] Google rejected the prompt. See response above.");
                  }
              } catch (err) {
                  console.error("[HEARTBEAT_FRACTURE] Network error:", err);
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
          console.error("[BOOT] Ignition failed, forcing video:", e);
          setBootPhase('VIDEO');
      }
  };

if (bootPhase === 'LOADING') {

// ⚡ ENFORCE THE AUTHENTICATION GATEWAY
  if (authLoading) {
      return (
          <div className="w-screen h-screen flex flex-col items-center justify-center bg-zinc-950 pointer-events-auto font-sans" data-solid="true">
              <div className="w-1.5 h-24 bg-zinc-900/80 rounded-full overflow-hidden mb-8 border border-zinc-800/80 relative shadow-[0_0_15px_rgba(6,182,212,0.1)]">
                  <motion.div 
                      animate={{ y: ["-100%", "200%"] }} 
                      transition={{ y: { duration: 1.5, repeat: Infinity, ease: "linear" } }} 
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
      return <AuthenticationGateway />;
  }

      return (
          <div className="w-screen h-screen flex flex-col items-center justify-center bg-zinc-950 pointer-events-auto font-sans" data-solid="true">
              <div className="flex flex-col items-center justify-center mb-12 mt-8">
                  
                  {/* ⚡ THE NEW VERTICAL SCANNER ⚡ */}
                  <div className="w-1.5 h-24 bg-zinc-900/80 rounded-full overflow-hidden mb-8 border border-zinc-800/80 relative shadow-[0_0_15px_rgba(6,182,212,0.1)]">
                      <motion.div 
                          initial={{ y: "-100%" }}
                          animate={{ 
                              y: "200%", 
                              opacity: [0.4, 1, 0.4], 
                              boxShadow: [
                                  "0px 0px 10px 0px rgba(6, 182, 212, 0.4)", 
                                  "0px 0px 35px 5px rgba(6, 182, 212, 1)", 
                                  "0px 0px 10px 0px rgba(6, 182, 212, 0.4)"
                              ] 
                          }} 
                          transition={{ 
                              y: { duration: 1.5, ease: "linear", repeat: Infinity },
                              opacity: { duration: 1.5, repeat: Infinity, ease: "easeInOut" },
                              boxShadow: { duration: 1.5, repeat: Infinity, ease: "easeInOut" }
                          }} 
                          className="w-full h-1/2 bg-cyan-400 rounded-full absolute top-0 left-0"
                      />
                  </div>
                  
                  {/* NEXUS Brand Text */}
                  <div className="text-5xl md:text-6xl font-bold tracking-[0.6em] text-white ml-[0.6em] mb-6">
                      NEXUS
                  </div>

                  {/* Translated Loading Subtext */}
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
                  {t('system.initialize')} {/* ⚡ TRANSLATED */}
              </motion.button>
          </div>
      );
  }

  if (bootPhase === 'VIDEO') {
      return (
          <div className="w-screen h-screen bg-black pointer-events-auto" data-solid="true">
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
                      console.error("[BOOT] Video element onError triggered:", e);
                      setBootPhase('READY');
                      if (!userProfile.onboardingComplete) setIsTourActive(true);
                  }} 
              />
          </div>
      );
  }

  return (
    <div className="w-screen h-screen bg-transparent relative overflow-hidden font-sans">
        
        {/* 🚨 THE EARLY WARNING HUD OVERLAY 🚨 */}
        <div className={`fixed inset-0 pointer-events-none z-50 transition-shadow duration-1000 ${alertGlowClass}`} />

        <motion.div className="absolute inset-0 z-10"
            animate={{ 
              opacity: isModalOpen ? 0.2 : 1, 
              scale: isModalOpen ? 0.95 : 1, 
              filter: isModalOpen ? "blur(15px)" : "blur(0px)" 
            }}
            transition={{ duration: 0.5 }}
            style={{ pointerEvents: activeMode === 'HOME' && !commLinkDraft ? 'auto' : 'none' }}>
            
            <div className="w-full h-full relative pointer-events-none">
                <motion.div 
                    drag 
                    dragMomentum={false} 
                    data-solid="true" 
                    className="absolute pointer-events-auto cursor-grab active:cursor-grabbing"
                    style={{
                        top: "50%",
                        left: "50%",
                        marginTop: "-160px",
                        marginLeft: "-160px",
                        width: "750px",
                        height: "600px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                    }}
                >
                    <NexusHUD onCommand={handleHudCommand} onReplayTour={handleReplayTour} />
                </motion.div>
            </div>
        </motion.div>

        <AnimatePresence>
            {activeMode.startsWith('SETTINGS_') && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[150] flex items-center justify-center">
                    <SectorWindow title={`CORE // ${activeMode.split('_')[1]} REGISTRY`} onClose={() => setActiveMode('HOME')}>
                        <SettingsModule category={activeMode.split('_')[1]} />
                    </SectorWindow>
                </div>
            )}

            {activeMode === 'BOUNTY_HUNTER' && (
                <motion.div key="bounty_hunter" data-solid="true" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.3 }} className="fixed inset-0 z-[150] flex items-center justify-center pointer-events-auto">
                    <BountyHunterModule onClose={() => setActiveMode('HOME')} />
                </motion.div>
            )}

            {/* ⚡ NEW: THE DIRECTOR HUB */}
            {activeMode === 'DIRECTOR_HUB' && (
                <motion.div key="director_hub" data-solid="true" initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 50 }} transition={{ duration: 0.4 }} className="fixed inset-0 z-[300] flex items-center justify-center pointer-events-auto">
                    <ErrorBoundary>
                        <DirectorHub onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </motion.div>
            )}

            {activeMode === 'NEXUS_AV' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center bg-black/90 backdrop-blur-md">
                    <ErrorBoundary>
                        <NexusAVModule onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </div>
            )}

            {activeMode.startsWith('DICTIONARY_') && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[150] flex items-center justify-center">
                    <SectorWindow title={`CORE // ${activeMode.split('_')[1]} DICTIONARY`} onClose={() => setActiveMode('HOME')}>
                        <DictionaryModule />
                    </SectorWindow>
                </div>
            )}

            {activeMode === 'VAULT_EXPLORER' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[150] flex items-center justify-center">
                    <SectorWindow title={`CORE // SECURE VAULT`} onClose={() => setActiveMode('HOME')}>
                        <VaultExplorer />
                    </SectorWindow>
                </div>
            )}

            {activeMode === 'DESIGNER_MODULE' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center">
                    <DesignerModule onClose={() => setActiveMode('HOME')} />
                </div>
            )}

            {activeMode === 'PROBLEM_SOLVER' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center">
                    <ErrorBoundary>
                        <ProblemSolverModule onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </div>
            )}

            {/* ⚡ NEW COMPONENT RENDERS ADDED HERE */}
            {activeMode === 'LOGS_PANEL' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center">
                    <ErrorBoundary>
                        <LogsPanel onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </div>
            )}

            {activeMode === 'MEDIA_PANEL' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center">
                    <ErrorBoundary>
                        <MediaPanel onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </div>
            )}

            {activeMode === 'CALENDAR_MODULE' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center">
                    <ErrorBoundary>
                        <JarvisCalendar onClose={() => setActiveMode('HOME')} onDateSelect={(date) => {
                            console.log("Selected Date:", date);
                            setActiveMode('HOME');
                        }}/>
                    </ErrorBoundary>
                </div>
            )}

            {activeMode === 'WORLD_NEXUS' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center bg-black/90 backdrop-blur-md">
                    <ErrorBoundary>
                        <WorldNexusModule onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </div>
            )}

            {activeMode === 'CHAT' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[200] flex items-center justify-center bg-black/90 backdrop-blur-md">
                    <ErrorBoundary>
                        <Chat onClose={() => setActiveMode('HOME')} />
                    </ErrorBoundary>
                </div>
            )}

            {activeMode === 'SENTINEL_CAM' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[150] flex items-center justify-center">
                    <SectorWindow title="SENTINEL // SURVEILLANCE GRID" onClose={() => setActiveMode('HOME')}>
                        <div className="p-20 text-center animate-pulse text-zinc-500">
                            <h3 className="text-lg font-bold mb-2 uppercase tracking-wider text-zinc-300">Connecting to Feed...</h3>
                            <p className="text-[11px] uppercase tracking-widest font-semibold">Encrypted RTSP Tunnel Establishing</p>
                        </div>
                    </SectorWindow>
                </div>
            )}

            {commLinkDraft && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[300]">
                    <CommLinkWindow 
                        draft={commLinkDraft}
                        userEmail={userEmail}
                        appPassword={appPassword}
                        onCancel={() => setCommLinkDraft(null)}
                        onSuccess={() => {
                            setCommLinkDraft(null);
                            speak("Transmission authorized. The email has been securely dispatched.");
                        }}
                    />
                </div>
            )}
        </AnimatePresence>

        <AnimatePresence>
            {(activeMode === 'VISUALIZER_BOOST' || activeMode === 'VISUALIZER_CLEAN') && (
                <motion.div
                    data-solid="true"
                    initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
                    animate={{ opacity: 1, backdropFilter: "blur(15px)" }}
                    exit={{ opacity: 0, backdropFilter: "blur(0px)" }}
                    className="absolute inset-0 z-[400] flex flex-col items-center justify-center pointer-events-auto bg-black/60"
                >
                    <div className="w-96 h-1.5 bg-zinc-900 rounded-full overflow-hidden mb-6 border border-zinc-800">
                        <motion.div
                            initial={{ width: "0%" }}
                            animate={{ width: "100%" }}
                            transition={{ duration: 3.8, ease: "easeInOut" }}
                            className={`h-full ${activeMode === 'VISUALIZER_BOOST' ? 'bg-amber-500' : 'bg-blue-500'}`}
                        />
                    </div>
                    <motion.div
                        animate={{ opacity: [0.3, 1, 0.3] }}
                        transition={{ duration: 0.8, repeat: Infinity }}
                        className={`text-xl font-bold tracking-[0.4em] uppercase ${activeMode === 'VISUALIZER_BOOST' ? 'text-amber-400' : 'text-blue-400'}`}
                    >
                        {activeMode === 'VISUALIZER_BOOST' ? 'Optimizing Core' : 'Purging Cache'}
                    </motion.div>
                    <div className="text-[11px] text-zinc-500 tracking-widest mt-3 uppercase font-semibold">
                        {activeMode === 'VISUALIZER_BOOST' ? 'Reallocating CPU Priority // Forcing Garbage Collection' : 'Emptying Recycle Bin // Clearing Temp Directories'}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>

        {isTourActive && (
            <div data-solid="true" className="absolute inset-0 pointer-events-auto z-[500]">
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
        console.error("Caught by Global Error Boundary:", error, errorInfo);
        
        if (window.require) {
            try {
                window.require('electron').ipcRenderer.send('broadcast-to-terminal', `\n[FATAL REACT CRASH]: ${error.message}\n`);
            } catch(e) {}
        }
    }

    render() {
        if (this.state.hasError) {
            return (
                <div data-solid="true" className="absolute inset-0 z-[99999] flex flex-col items-start justify-start p-10 bg-zinc-950 text-red-500 font-sans overflow-auto pointer-events-auto">
                    <h1 className="text-2xl font-bold mb-4 tracking-wider uppercase text-red-500">Critical System Fracture</h1>
                    <p className="text-[14px] mb-6 text-red-400 font-medium">The React Renderer encountered a fatal exception during execution.</p>
                    
                    <div className="bg-red-500/10 p-6 border border-red-500/30 rounded-lg w-full shadow-sm">
                        <h2 className="text-[12px] font-bold text-white mb-2 uppercase tracking-widest">Error Message:</h2>
                        <p className="text-red-200 mb-6 whitespace-pre-wrap font-medium text-[13px]">{this.state.error && this.state.error.toString()}</p>
                        
                        <h2 className="text-[12px] font-bold text-white mb-2 uppercase tracking-widest">Component Stack Trace:</h2>
                        <pre className="text-[11px] text-red-300/80 whitespace-pre-wrap leading-relaxed">
                            {this.state.errorInfo && this.state.errorInfo.componentStack}
                        </pre>
                    </div>
                    
                    <button 
                        onClick={() => window.location.reload()} 
                        className="mt-8 px-8 py-3 bg-red-600 border border-red-500 text-white rounded-md hover:bg-red-500 transition-all font-bold tracking-wider uppercase text-[12px] shadow-sm"
                    >
                        Reboot Subsystem
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

const App = () => {
    if (window.location.href.includes('vision')) return <VisionModule />;
    if (window.location.href.includes('terminal') || window.location.href.includes('chat')) {
        return <Chat onClose={() => window.close()} />;
    }
    
    // ⚡ THE FIX: Trap the Airlock in the Error Boundary and force a solid tactical background
    if (window.location.hash === '#airlock' || window.location.href.includes('airlock')) {
        return (
            <GlobalErrorBoundary>
                <div className="w-screen h-screen bg-[#050505] border-2 border-zinc-800 shadow-2xl pointer-events-auto overflow-hidden">
                    <ApprovalAirlock />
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