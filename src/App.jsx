import 'regenerator-runtime/runtime';
import React, { useEffect, useCallback, useState } from 'react';
import { useNexus } from './context/NexusContext'; 
import { AnimatePresence, motion } from 'framer-motion'; 

import Reactor from './components/Reactor'; 
import NexusHUD from './components/NexusHUD'; 
import SectorWindow from './components/SectorWindow'; 
import NeuralCommandLine from './components/NeuralCommandLine'; 
import SettingsModule from './components/SettingsModule'; 
import VisionModule from './components/VisionModule'; 
import DictionaryModule from './components/DictionaryModule';
import { NexusTerminal } from './components/NexusTerminal';
import OnboardingTour from './components/OnboardingTour'; // ⚡ NEW: Import the Tour
import './index.css';

const NexusInterface = () => {
  const { 
    activeMode, setActiveMode, playSound, speak, 
    userProfile, updateUserProfile, processVoiceInput, botName, toggleVision 
  } = useNexus();

  // ⚡ BOOT SEQUENCE STATES
  const [bootPhase, setBootPhase] = useState('LOADING'); // LOADING -> VIDEO -> READY
  const [isTourActive, setIsTourActive] = useState(false); // ⚡ NEW: Tour State

  // ⚡ TOUR SCRIPT & TARGETS
  const introSteps = [
    {
      title: "Welcome to Nexus",
      description: "This is your advanced holographic command interface. I am your neural assistant, standing by.",
      targetId: "" // Empty targets center the tooltip perfectly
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
      speak("Introduction sequence complete. Awaiting your command, Gatekeeper.");
  };

  useEffect(() => {
    const runBootSequence = async () => {
        try { 
          await playSound('startup'); 
          
          speak("Initial checks completed. Backing up the configuration. Initializing databases. Establishing connection. Loading intro.");
          
          setTimeout(() => {
              setBootPhase('VIDEO');
          }, 7000);

        } catch (e) { 
          console.log("Boot sequence interrupted:", e); 
          setBootPhase('READY');
        }
    };
    runBootSequence();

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

  const isModalOpen = activeMode.startsWith('SETTINGS_') || 
                      activeMode.startsWith('DICTIONARY_') || 
                      activeMode === 'SENTINEL_CAM';

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && isModalOpen) setActiveMode('HOME');
    };
    if (isModalOpen) document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isModalOpen, setActiveMode]);

  const handleCommandLineCommand = useCallback((type, payload) => {
    processVoiceInput(payload);
  }, [processVoiceInput]);

  const handleHudCommand = useCallback((cmd) => {
    console.log(`[EXECUTING_CMD]: ${cmd}`);
    
    if (cmd === 'OPEN_SETTINGS') setActiveMode('SETTINGS_IDENTITY');
    else if (cmd === 'OPEN_DICTIONARY') setActiveMode('DICTIONARY_SHELL'); 
    else if (cmd === 'OPEN_VISION') {
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-vision');
    }
    else if (cmd === 'OPEN_TERMINAL') {
        const { ipcRenderer } = window.require('electron');
        ipcRenderer.send('toggle-terminal');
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
    
    // ⚡ NEW: Dynamic YouTube Search Protocol
    if (cmd.startsWith('PLAY_YOUTUBE:')) {
        const query = cmd.split(':')[1];
        speak(`Accessing YouTube for ${query}.`);
        shell.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`);
    }
    if (cmd === 'TOGGLE_WIFI') {
        speak("Opening network configuration panel.");
        shell.openExternal('ms-settings:network-wifi');
    }
    if (cmd === 'OPEN_BLUETOOTH') {
        speak("Accessing Bluetooth telemetry.");
        shell.openExternal('ms-settings:bluetooth');
    }

    if (cmd === 'MEDIA_PLAY' || cmd === 'MEDIA_PAUSE') {
        window.require('electron').ipcRenderer.send('pc-control', 'MEDIA_TOGGLE');
    }
    
    if (cmd === 'SYS_BOOST') {
        speak("Initiating system optimization protocols. Elevating core priority.");
        window.require('electron').ipcRenderer.send('pc-control', 'BOOST');
        setActiveMode('VISUALIZER_BOOST');
        setTimeout(() => setActiveMode('HOME'), 4000);
    }
    if (cmd === 'SYS_CLEAN') {
        speak("Purging temporary cache and system recycle bin.");
        window.require('electron').ipcRenderer.send('pc-control', 'CLEAN');
        setActiveMode('VISUALIZER_CLEAN');
        setTimeout(() => setActiveMode('HOME'), 4000);
    }

  }, [setActiveMode, toggleVision, userProfile, speak]);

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
                  AETHELTECH
              </motion.div>
              <div className="text-[10px] text-cyan-600 tracking-widest uppercase font-bold">
                  Initializing Core Subsystems...
              </div>
          </div>
      );
  }

  if (bootPhase === 'VIDEO') {
      return (
          <div className="w-screen h-screen bg-black pointer-events-auto" data-solid="true">
              <video 
                  src="./intro.mp4" 
                  autoPlay 
                  muted={false} 
                  className="w-full h-full object-cover"
                  onEnded={() => {
                      setBootPhase('READY');
                      // ⚡ THE LAUNCH LOGIC: Trigger tour if new user, otherwise greet normally
                      if (!userProfile.onboardingComplete) {
                          setIsTourActive(true);
                      } else {
                          speak(`${botName} online. Welcome back, ${userProfile.title || 'Sir'}.`);
                      }
                  }}
                  onError={() => {
                      setBootPhase('READY');
                      if (!userProfile.onboardingComplete) setIsTourActive(true);
                  }} 
              />
          </div>
      );
  }

  return (
    <div className="w-screen h-screen bg-transparent relative overflow-hidden font-mono text-cyan-500">
        
        <div className="absolute bottom-0 left-0 w-full z-[200] pointer-events-auto" data-solid="true">
             <NeuralCommandLine onCommand={handleCommandLineCommand} />
        </div>

        <motion.div className="absolute inset-0 z-10"
            animate={{ 
              opacity: isModalOpen ? 0.2 : 1, 
              scale: isModalOpen ? 0.95 : 1, 
              filter: isModalOpen ? "blur(15px)" : "blur(0px)" 
            }}
            transition={{ duration: 0.5 }}
            style={{ pointerEvents: activeMode === 'HOME' ? 'auto' : 'none' }}>
            <div className="w-full h-full flex items-center justify-center">
                {/* ⚡ NEW: Pass the replay function down to the HUD */}
                <NexusHUD onCommand={handleHudCommand} onReplayTour={() => setIsTourActive(true)} />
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

        {/* ⚡ THE HOLOGRAPHIC TOUR OVERLAY */}
        {isTourActive && (
            <div data-solid="true" className="absolute inset-0 pointer-events-auto z-[500]">
                 <OnboardingTour steps={introSteps} onComplete={completeTour} />
            </div>
        )}
    </div>
  );
};

const App = () => {
    if (window.location.href.includes('vision')) {
        return <VisionModule />;
    }
    if (window.location.href.includes('terminal')) {
        return <NexusTerminal />;
    }
    return <NexusInterface />;
};

export default App;