import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { useLiveBridge } from '../hooks/useLiveBridge';
import { systemDictionary } from '../utils/dictionary';
import { useNeuralLink } from '../hooks/useNeuralLink';
import { useCognitiveObserver } from '../hooks/useCognitiveObserver';
import 'regenerator-runtime/runtime';

const NexusContext = createContext();

export const useNexus = () => {
  const context = useContext(NexusContext);
  if (!context) throw new Error("useNexus must be used within a NexusProvider");
  return context;
};

export const NexusProvider = ({ children }) => {
  const CURRENT_APP_VERSION = "v8.0.1";

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeMode, setActiveMode] = useState('HOME');
  const [logs, setLogs] = useState([]);
  const [networkStats, setNetworkStats] = useState({ bandwidth: '0.0', latency: '0' });
  const [agentNotification, setAgentNotification] = useState(null);
  
  const { commsLog, transmitToMobile } = useNeuralLink();
  const lastProcessedMsgId = useRef(null);
  const isInitialCommsLoad = useRef(true);

  const [voices, setVoices] = useState([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState(() => localStorage.getItem('nexus_voice') || '');
  const [autoLaunch, setAutoLaunch] = useState(() => localStorage.getItem('nexus_autolaunch') === 'true');
  const [isProUser, setIsProUser] = useState(() => localStorage.getItem('nexus_pro_status') === 'true' || false);

  const [userProfile, setUserProfile] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_user_profile');
      return saved ? JSON.parse(saved) : { name: '', title: '', authority: 'Simple User', emailProvider: '', musicPlaylist: '', dob: '', onboardingComplete: false };
    } catch (e) { return { name: '', title: '', authority: 'Simple User', emailProvider: '', musicPlaylist: '', dob: '', onboardingComplete: false }; }
  });

  const [onlineVoice, setOnlineVoice] = useState(() => localStorage.getItem('nexus_online_voice') || 'Puck');
  const [personaBio, setPersonaBio] = useState(() => localStorage.getItem('nexus_ai_persona') || '');

  const [personnel, setPersonnel] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_personnel_db');
      return saved ? JSON.parse(saved) : []; 
    } catch (e) { return []; }
  });

  const [botName, setBotName] = useState(() => localStorage.getItem('nexus_bot_name') || 'NEXUS');
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('nexus_gemini_key') || '');

  const [userEmail, setUserEmail] = useState(() => localStorage.getItem('nexus_email') || '');
  const [appPassword, setAppPassword] = useState(() => localStorage.getItem('nexus_app_pass') || '');
  const [calendarLink, setCalendarLink] = useState(() => localStorage.getItem('nexus_calendar') || '');
  
  const [tiktokUrl, setTiktokUrl] = useState(() => localStorage.getItem('nexus_tiktok') || '');
  const [youtubeUrl, setYoutubeUrl] = useState(() => localStorage.getItem('nexus_youtube') || '');
  const [instagramUrl, setInstagramUrl] = useState(() => localStorage.getItem('nexus_instagram') || '');

  useEffect(() => { localStorage.setItem('nexus_email', userEmail); }, [userEmail]);
  useEffect(() => { localStorage.setItem('nexus_app_pass', appPassword); }, [appPassword]);
  useEffect(() => { localStorage.setItem('nexus_calendar', calendarLink); }, [calendarLink]);
  useEffect(() => { localStorage.setItem('nexus_tiktok', tiktokUrl); }, [tiktokUrl]);
  useEffect(() => { localStorage.setItem('nexus_youtube', youtubeUrl); }, [youtubeUrl]);
  useEffect(() => { localStorage.setItem('nexus_instagram', instagramUrl); }, [instagramUrl]);

  const [modelName, setModelName] = useState(() => localStorage.getItem('nexus_model_name') || 'gemini-2.5-flash');
  
  // --- 🚨 INTERNAL TELEMETRY TRACKER (ITT) ---
  const [dailyLimit, setDailyLimit] = useState(() => parseInt(localStorage.getItem('nexus_daily_limit')) || 20);
  const [apiUsage, setApiUsage] = useState(0);

  useEffect(() => {
    try {
      const storedData = JSON.parse(localStorage.getItem('nexus_telemetry'));
      const today = new Date().toLocaleDateString();

      if (storedData && storedData.date === today) {
        setApiUsage(storedData.count || 0);
      } else {
        setApiUsage(0);
        localStorage.setItem('nexus_telemetry', JSON.stringify({ date: today, count: 0 }));
      }
    } catch (e) { setApiUsage(0); }
  }, []);

  // Sync state instantly across all multiple monitors/windows
  useEffect(() => {
      const handleStorageChange = (e) => {
          if (e.key === 'nexus_telemetry' && e.newValue) {
              const newData = JSON.parse(e.newValue);
              if (newData && newData.date === new Date().toLocaleDateString()) {
                  setApiUsage(newData.count);
              }
          }
          if (e.key === 'nexus_daily_limit' && e.newValue) {
              setDailyLimit(parseInt(e.newValue));
          }
      };
      window.addEventListener('storage', handleStorageChange);
      return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Voice Command Listener for changing limits
  useEffect(() => {
      const handleVoiceLimitUpdate = (e) => {
          const newLimit = parseInt(e.detail);
          setDailyLimit(newLimit);
          localStorage.setItem('nexus_daily_limit', newLimit);
      };
      window.addEventListener('UPDATE_API_LIMIT', handleVoiceLimitUpdate);
      return () => window.removeEventListener('UPDATE_API_LIMIT', handleVoiceLimitUpdate);
  }, []);

  const trackApiCall = () => {
    setApiUsage(prev => {
      const newCount = prev + 1;
      localStorage.setItem('nexus_telemetry', JSON.stringify({ date: new Date().toLocaleDateString(), count: newCount }));
      return newCount;
    });
  };

  const resetApiUsage = () => {
      setApiUsage(0);
      localStorage.setItem('nexus_telemetry', JSON.stringify({ date: new Date().toLocaleDateString(), count: 0 }));
  };

  const usagePercentage = (apiUsage / dailyLimit) * 100;
  // -------------------------------------------

  const addLog = (msg) => setLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 50));

  const dispatchAgentAction = (toolName, parameters) => {
      addLog(`AGENT_ACTION: ${toolName}`);
      if (window.require) {
          window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: toolName, parameters });
      }
  };

  // ⚡ Live Bridge is the core of Nexus communication
  const { isLiveConnected, connectLiveBridge, disconnectLiveBridge, transmitTextToLiveBridge, toggleMicMute } = useLiveBridge(geminiKey, dispatchAgentAction, botName, onlineVoice, personaBio, transmitToMobile, userEmail, appPassword, calendarLink, trackApiCall);

  // ⚡ THE SUBCONSCIOUS MIND IS IGNITED HERE
  useCognitiveObserver(geminiKey, isLiveConnected, transmitTextToLiveBridge, commsLog);

  const [searchKeys, setSearchKeys] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_search_keys');
      return saved ? JSON.parse(saved) : { cx: '', key: '' };
    } catch (e) { return { cx: '', key: '' }; }
  });

  const [dictionary, setDictionary] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_dict');
      const parsedUserDict = saved ? JSON.parse(saved) : { shell: [], web: [], social: [] };
      const uniqueShell = [];
      const seenCommands = new Set();
      systemDictionary.shell.forEach(cmd => { uniqueShell.push(cmd); seenCommands.add(cmd.command); });
      (parsedUserDict.shell || []).forEach(cmd => {
          if (!seenCommands.has(cmd.command)) { uniqueShell.push(cmd); seenCommands.add(cmd.command); }
      });
      return { shell: uniqueShell, web: parsedUserDict.web || [], social: parsedUserDict.social || [] };
    } catch (e) { return { shell: [...systemDictionary.shell], web: [], social: [] }; }
  });

  useEffect(() => {
    localStorage.setItem('nexus_user_profile', JSON.stringify(userProfile));
    localStorage.setItem('nexus_personnel_db', JSON.stringify(personnel));
    localStorage.setItem('nexus_search_keys', JSON.stringify(searchKeys));
    localStorage.setItem('nexus_dict', JSON.stringify(dictionary));
    localStorage.setItem('nexus_bot_name', botName);
    localStorage.setItem('nexus_gemini_key', geminiKey);
    localStorage.setItem('nexus_model_name', modelName);
    localStorage.setItem('nexus_online_voice', onlineVoice); 
    localStorage.setItem('nexus_ai_persona', personaBio);
  }, [userProfile, personnel, searchKeys, dictionary, botName, geminiKey, modelName, onlineVoice, personaBio]);

  useEffect(() => {
    let retryInterval;
    const loadVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices();
      if (availableVoices.length > 0) {
        setVoices(availableVoices);
        clearInterval(retryInterval); 
        console.log(`[AUDIO_SUBSYSTEM] Successfully extracted ${availableVoices.length} native system voices.`);
      }
    };
    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = loadVoices;
    }
    retryInterval = setInterval(loadVoices, 500);
    return () => clearInterval(retryInterval);
  }, []);

  useEffect(() => {
    if (!isLiveConnected) return; 
    const pollNetwork = () => {
      const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      let currentBandwidth = '0.0';
      if (connection && connection.downlink) currentBandwidth = connection.downlink.toFixed(1); 
      if (window.require) {
          const { exec } = window.require('child_process');
          exec('ping 8.8.8.8 -n 1', (error, stdout) => {
              let currentLatency = '---';
              if (!error && stdout) {
                  const match = stdout.match(/time=(\d+)ms/i) || stdout.match(/time<(\d+)ms/i);
                  if (match && match[1]) currentLatency = match[1];
              }
              setNetworkStats({ bandwidth: currentBandwidth, latency: currentLatency });
          });
      }
    };
    pollNetwork();
    const interval = setInterval(pollNetwork, 3000); 
    return () => clearInterval(interval);
  }, [isLiveConnected]);

  const toggleAutoLaunch = () => {
      const newVal = !autoLaunch;
      setAutoLaunch(newVal);
      localStorage.setItem('nexus_autolaunch', String(newVal));
      if (window.require) window.require('electron').ipcRenderer.send('toggle-auto-launch', newVal);
      speak(newVal ? "Startup sequence registered." : "Startup sequence disabled.");
  };

  const switchSettingsTab = (tab) => {
    const target = `SETTINGS_${tab.toUpperCase()}`;
    addLog(`ROUTING: ${target}`);
    setActiveMode(target);
    playSound('click');
  };

  const deleteUser = (id) => {
    setPersonnel(prev => prev.filter(user => user.id !== id));
    speak("Removing user identity from local archive.");
  };

  const playSound = (type) => {
    try {
      const audio = new window.Audio(`sounds/${type}.wav`);
      audio.play().catch(e => console.error("Audio play failed:", e));
    } catch (e) {
      console.error("Audio Error:", e);
    }
  };

  const speak = async (t) => { 
      if (!t) return;
      
      const aiAlias = botName ? botName.toUpperCase() : 'NEXUS';
      window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiAlias, text: t } }));

      if (window.require) {
          window.require('electron').ipcRenderer.send('broadcast-to-terminal', `\n[NEXUS_SYS]: ${t}\n`);
      }
      
      transmitToMobile(t, 'NEXUS_PC');

      if (isLiveConnected) {
          return; 
      }

      const synth = window.speechSynthesis;
      synth.cancel();

      let freshVoices = synth.getVoices();
      if (freshVoices.length === 0) {
          await new Promise(resolve => {
              synth.onvoiceschanged = () => { freshVoices = synth.getVoices(); resolve(); };
              setTimeout(resolve, 1500); 
          });
      }

      const u = new SpeechSynthesisUtterance(t);
      u.pitch = 1.0; 
      u.rate = 1.0;
      
      const currentVoiceURI = localStorage.getItem('nexus_voice');
      if (currentVoiceURI) {
          const voice = freshVoices.find(v => v.voiceURI === currentVoiceURI);
          if (voice) u.voice = voice;
      }
      
      synth.speak(u);
  };

  const processVoiceInput = async (text, isRemote = false) => {
    const input = text.trim(); 
    if (!input) return;

    addLog(`TEXT_IN: "${input}"`);

    if (isLiveConnected) {
        transmitTextToLiveBridge(input);
    } else {
        speak("The Live Bridge is currently offline. Please initialize the connection to interact.");
    }
  };

  useEffect(() => {
      if (commsLog && commsLog.length > 0) {
          const latestMsg = commsLog[commsLog.length - 1];
          if (isInitialCommsLoad.current) {
              lastProcessedMsgId.current = latestMsg.id;
              isInitialCommsLoad.current = false;
              return;
          }
          // Accept messages from the generic USER or legacy JIM tags
          if ((latestMsg.sender === 'USER_MOBILE' || latestMsg.sender === 'JIM_MOBILE' || latestMsg.sender === 'USER' || latestMsg.sender === 'JIM') && latestMsg.id !== lastProcessedMsgId.current) {
              lastProcessedMsgId.current = latestMsg.id;
              processVoiceInput(latestMsg.text, true);
          }
      }
  }, [commsLog]);

  useEffect(() => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      const handleMobileCommand = (event, command) => processVoiceInput(command, true);
      const handleTriggerSpeak = (event, text) => speak(text);
      const handleSmartReply = (event, data) => {
          if (!isLiveConnected) {
              if (data.success) speak(`Opening ${data.file}.`);
              else speak(data.message);
          }
      };
      const handleHolographicAlert = (event, message) => {
          setAgentNotification(message);
          playSound('success'); 
          setTimeout(() => setAgentNotification(null), 8000); 
      };
      const handleMobileAlert = (event, message) => transmitToMobile(message, 'NEXUS_PC');
      
      ipcRenderer.on('mobile-command', handleMobileCommand);
      ipcRenderer.on('trigger-speak', handleTriggerSpeak);
      ipcRenderer.on('smart-open-reply', handleSmartReply); 
      ipcRenderer.on('holographic-alert', handleHolographicAlert);
      ipcRenderer.on('agent-mobile-alert', handleMobileAlert); 
      
      return () => {
          ipcRenderer.removeListener('mobile-command', handleMobileCommand);
          ipcRenderer.removeListener('trigger-speak', handleTriggerSpeak);
          ipcRenderer.removeListener('smart-open-reply', handleSmartReply);
          ipcRenderer.removeListener('holographic-alert', handleHolographicAlert);
          ipcRenderer.removeListener('agent-mobile-alert', handleMobileAlert);
      };
    }
  }, [dictionary, isLiveConnected, transmitToMobile]); 

  // ⚡ FIX: Only auto-open the chat ONCE per session. Let the user close it!
  const hasAutoOpenedChat = useRef(false);

  useEffect(() => {
      if (isLiveConnected && !hasAutoOpenedChat.current) {
          setActiveMode('CHAT');
          hasAutoOpenedChat.current = true;
      } else if (!isLiveConnected) {
          hasAutoOpenedChat.current = false;
      }
  }, [isLiveConnected]); // NEVER put activeMode in this array!

  useEffect(() => {
      const checkForUpdates = async () => {
          try {
              const response = await fetch('https://api.github.com/repos/aetheltech-lab/Nexus_Gaming_Distro/releases/latest');
              const data = await response.json();
              if (data.tag_name && data.tag_name !== CURRENT_APP_VERSION) {
                  const updateMsg = `UPDATE DETECTED: NEXUS ${data.tag_name} IS NOW AVAILABLE. PLEASE VISIT THE AETHELTECH PORTAL TO DOWNLOAD THE LATEST BUILD.`;
                  setAgentNotification(updateMsg);
                  playSound('success');
              }
          } catch (error) {}
      };
      const updateTimer = setTimeout(checkForUpdates, 5000);
      return () => clearTimeout(updateTimer);
  }, []);

  useEffect(() => {
      const handleModeSwitch = (e) => {
          const mode = e.detail?.toUpperCase();
          console.log(`[LIVE_UI_ROUTER] Switching to: ${mode}`);
          
          if (mode === 'IDENTITY' || mode === 'SETTINGS') switchSettingsTab('IDENTITY');
          else if (mode === 'DICTIONARY') setActiveMode('DICTIONARY_SHELL');
          else if (mode === 'VAULT') setActiveMode('VAULT_EXPLORER');
          else if (mode === 'FACTORY' || mode === 'DESIGNER_MODULE') setActiveMode('DESIGNER_MODULE');
          else if (mode === 'HOME') setActiveMode('HOME');
          else if (mode === 'CHAT' || mode === 'WAR_ROOM') setActiveMode('CHAT'); 
          // ⚡ THE NEW FIREWALL EXEMPTIONS ⚡
          else if (mode === 'PROBLEM_SOLVER') setActiveMode('PROBLEM_SOLVER');
          else if (mode === 'WORLD_NEXUS') setActiveMode('WORLD_NEXUS');
          else if (mode === 'APP_BUILDER') setActiveMode('APP_BUILDER');
      };
      
      window.addEventListener('SWITCH_NEXUS_MODE', handleModeSwitch);
      return () => window.removeEventListener('SWITCH_NEXUS_MODE', handleModeSwitch);
  }, []);

  return (
    <NexusContext.Provider value={{ 
      logs, isListening, setIsListening, isSpeaking, speak, 
      activeMode, setActiveMode, switchSettingsTab,
      userProfile, updateUserProfile: (d) => setUserProfile(prev => ({...prev, ...d})),
      personnel, setPersonnel, deleteUser,
      dictionary, setDictionary, 
      botName, setBotName, geminiKey, setGeminiKey, modelName, setModelName,
      searchKeys, setSearchKeys, playSound, processVoiceInput,
      isLiveConnected, connectLiveBridge, disconnectLiveBridge, transmitTextToLiveBridge,
      onlineVoice, setOnlineVoice, 
      voices, selectedVoiceURI, setSelectedVoiceURI,
      autoLaunch, toggleAutoLaunch, networkStats, personaBio, setPersonaBio,
      commsLog, transmitToMobile,
      userEmail, setUserEmail, appPassword, setAppPassword, calendarLink, setCalendarLink,
      isProUser, toggleMicMute,
      tiktokUrl, setTiktokUrl, youtubeUrl, setYoutubeUrl, instagramUrl, setInstagramUrl,
      // ⚡ ITT EXPORTS
      apiUsage, dailyLimit, setDailyLimit, usagePercentage, trackApiCall, resetApiUsage
    }}>
      
      {agentNotification && (
        <div className="fixed top-12 right-12 z-[9999] w-80 p-5 rounded-2xl border border-cyan-500/50 bg-black/60 backdrop-blur-xl shadow-[0_0_30px_rgba(0,255,255,0.4)] pointer-events-none">
            <div className="flex items-center gap-3 mb-2">
                <div className="w-3 h-3 rounded-full bg-cyan-400 animate-ping"></div>
                <h3 className="text-cyan-400 font-bold text-xs tracking-[0.2em] uppercase">Sentinel Protocol</h3>
            </div>
            <p className="text-cyan-50 text-sm font-light leading-relaxed">{agentNotification}</p>
        </div>
      )}

      {children}
    </NexusContext.Provider>
  );
};