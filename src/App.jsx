import 'regenerator-runtime/runtime';
import React, { useEffect, useCallback, useState, useRef } from 'react';
import { useNexus } from './context/NexusContext'; 
import { AnimatePresence, motion } from 'framer-motion';

import Reactor from './components/Reactor'; 
import NexusHUD from './components/NexusHUD'; 
import SectorWindow from './components/SectorWindow';  
import SettingsModule from './components/SettingsModule'; 
import VisionModule from './components/VisionModule'; 
import DictionaryModule from './components/DictionaryModule';
import NexusTerminal from './components/NexusTerminal';
import OnboardingTour from './components/OnboardingTour'; 
import CommLinkWindow from './components/CommLinkWindow'; 
import VaultExplorer from './components/VaultExplorer';
import ChatModule from './components/ChatModule';
import ErrorBoundary from './components/ErrorBoundary';
import ApprovalAirlock from './components/ApprovalAirlock';
import DesignerModule from './components/DesignerModule';
import TelemetryWindow from './components/TelemetryWindow';
// ⚡ FIX: ADDED MISSING IMPORT
import ProblemSolverModule from './components/ProblemSolverModule';
import './index.css';

const NexusInterface = () => {
  const { 
    activeMode, setActiveMode, playSound, speak, 
    userProfile, updateUserProfile, processVoiceInput, botName, toggleVision,
    userEmail, appPassword,
    isProUser, geminiKey,
    transmitTextToLiveBridge, 
    connectLiveBridge, disconnectLiveBridge, isLiveConnected,
    usagePercentage 
  } = useNexus();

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
                      activeMode.startsWith('DICTIONARY_') || 
                      activeMode === 'SENTINEL_CAM' ||
                      activeMode === 'VAULT_EXPLORER' ||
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

  const handleCommandLineCommand = useCallback((type, payload) => {
    processVoiceInput(payload);
  }, [processVoiceInput]);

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
    
    if (cmd === 'OPEN_SETTINGS') setActiveMode('SETTINGS_IDENTITY');
    else if (cmd === 'OPEN_DICTIONARY') setActiveMode('DICTIONARY_SHELL');
    else if (cmd === 'OPEN_VAULT') setActiveMode('VAULT_EXPLORER');
    else if (cmd === 'OPEN_FACTORY') setActiveMode('DESIGNER_MODULE');
    else if (cmd === 'OPEN_WAR_ROOM') setActiveMode('WAR_ROOM');
    else if (cmd === 'OPEN_SUPPORT') setActiveMode('SETTINGS_SUPPORT');
    else if (cmd === 'OPEN_SOLVER') setActiveMode('PROBLEM_SOLVER');
    else if (cmd === 'OPEN_VISION') {
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-vision');
    }
    else if (cmd === 'OPEN_TERMINAL') {
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-terminal');
    }
    else if (cmd === 'OPEN_AIRLOCK') {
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
      return (
          <div className="w-screen h-screen flex flex-col items-center justify-center bg-black/80 backdrop-blur-md pointer-events-auto" data-solid="true">
              <div className="w-[500px] h-1 bg-cyan-950 rounded-full overflow-hidden mb-8 border border-cyan-500/20">
                  <motion.div
                      initial={{ x: "-100%" }}
                      animate={{ x: "100%" }}
                      transition={{ duration: 1.5, ease: "linear", repeat: Infinity }}
                      className="w-1/2 h-full bg-cyan-400 shadow-[0_0_20px_cyan]"
                  />
              </div>
              <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1, repeat: Infinity }} className="text-4xl font-black tracking-[0.5em] uppercase text-cyan-400 mb-2">
                  NEXUS CORE
              </motion.div>
              <div className="text-[10px] text-cyan-600 tracking-widest uppercase font-bold mb-12">
                  System Architecture Locked. Awaiting Commander.
              </div>
              
              <motion.button 
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleSystemIgnition}
                  className="px-12 py-4 bg-cyan-950/40 border border-cyan-500/50 text-cyan-400 font-bold uppercase tracking-[0.3em] rounded-sm shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:bg-cyan-500/20 hover:shadow-[0_0_30px_rgba(6,182,212,0.6)] transition-all"
              >
                  Initialize System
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
    <div className="w-screen h-screen bg-transparent relative overflow-hidden font-mono text-cyan-500">
        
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

            {activeMode === 'CHAT' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[150] flex items-center justify-center">
                    <ChatModule onClose={() => setActiveMode('HOME')} />
                </div>
            )}

            {activeMode === 'SENTINEL_CAM' && (
                <div data-solid="true" className="pointer-events-auto absolute inset-0 z-[150] flex items-center justify-center">
                    <SectorWindow title="SENTINEL // SURVEILLANCE GRID" onClose={() => setActiveMode('HOME')}>
                        <div className="p-20 text-center animate-pulse text-cyan-500/50">
                            <h3 className="text-xl font-black mb-2 uppercase">Connecting to Feed...</h3>
                            <p className="text-[10px] uppercase tracking-[0.3em]">Encrypted RTSP Tunnel Establishing</p>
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
                    className="absolute inset-0 z-[400] flex flex-col items-center justify-center pointer-events-auto bg-black/40"
                >
                    <div className="w-96 h-1 bg-cyan-950 rounded-full overflow-hidden mb-6 border border-cyan-500/20">
                        <motion.div
                            initial={{ width: "0%" }}
                            animate={{ width: "100%" }}
                            transition={{ duration: 3.8, ease: "easeInOut" }}
                            className={`h-full ${activeMode === 'VISUALIZER_BOOST' ? 'bg-orange-500 shadow-[0_0_20px_orange]' : 'bg-cyan-400 shadow-[0_0_20px_cyan]'}`}
                        />
                    </div>
                    <motion.div
                        animate={{ opacity: [0.3, 1, 0.3] }}
                        transition={{ duration: 0.8, repeat: Infinity }}
                        className={`text-2xl font-black tracking-[0.5em] uppercase ${activeMode === 'VISUALIZER_BOOST' ? 'text-orange-400' : 'text-cyan-400'}`}
                    >
                        {activeMode === 'VISUALIZER_BOOST' ? 'Optimizing Core' : 'Purging Cache'}
                    </motion.div>
                    <div className="text-[10px] text-cyan-600 tracking-widest mt-3 uppercase font-bold">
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

// ⚡ THE GHOST TRAP: Global Error Boundary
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
        
        // Try to blast the error to the terminal as a fallback
        if (window.require) {
            try {
                window.require('electron').ipcRenderer.send('broadcast-to-terminal', `\n[FATAL REACT CRASH]: ${error.message}\n`);
            } catch(e) {}
        }
    }

    render() {
        if (this.state.hasError) {
            return (
                <div data-solid="true" className="absolute inset-0 z-[99999] flex flex-col items-start justify-start p-10 bg-black text-red-500 font-mono overflow-auto pointer-events-auto">
                    <h1 className="text-3xl font-black mb-4 tracking-widest uppercase text-red-600 drop-shadow-[0_0_10px_red]">Critical System Fracture</h1>
                    <p className="text-xl mb-6 text-red-400">The React Renderer encountered a fatal exception during execution.</p>
                    
                    <div className="bg-red-950/30 p-6 border border-red-500/50 rounded-lg w-full shadow-[inset_0_0_20px_rgba(255,0,0,0.2)]">
                        <h2 className="text-lg font-bold text-white mb-2 uppercase tracking-widest">Error Message:</h2>
                        <p className="text-white mb-6 whitespace-pre-wrap font-sans text-sm">{this.state.error && this.state.error.toString()}</p>
                        
                        <h2 className="text-lg font-bold text-white mb-2 uppercase tracking-widest">Component Stack Trace:</h2>
                        <pre className="text-xs text-red-300 whitespace-pre-wrap leading-relaxed">
                            {this.state.errorInfo && this.state.errorInfo.componentStack}
                        </pre>
                    </div>
                    
                    <button 
                        onClick={() => window.location.reload()} 
                        className="mt-8 px-8 py-3 bg-red-900 border border-red-500 text-white rounded hover:bg-red-800 hover:shadow-[0_0_15px_red] transition-all font-bold tracking-widest uppercase"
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
    if (window.location.href.includes('terminal')) return <NexusTerminal />;
    if (window.location.hash === '#airlock' || window.location.href.includes('airlock')) return <ApprovalAirlock />;
    if (window.location.hash === '#telemetry' || window.location.href.includes('telemetry')) return <TelemetryWindow />;
    
    // ⚡ Wrap the entire Nexus UI inside the Trap
    return (
        <GlobalErrorBoundary>
            <NexusInterface />
        </GlobalErrorBoundary>
    );
};

export default App;