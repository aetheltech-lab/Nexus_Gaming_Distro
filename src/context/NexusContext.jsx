import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { useLiveBridge } from '../hooks/useLiveBridge';
import { systemDictionary } from '../utils/dictionary';
// ⚡ NEW: The Native Web Speech Engine
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import 'regenerator-runtime/runtime';

const NexusContext = createContext();

export const useNexus = () => {
  const context = useContext(NexusContext);
  if (!context) throw new Error("useNexus must be used within a NexusProvider");
  return context;
};

// ⚡ FUZZY LOGIC: Levenshtein Distance Algorithm
const getSimilarity = (str1, str2) => {
  const s1 = str1.toLowerCase().replace(/\s+/g, '');
  const s2 = str2.toLowerCase().replace(/\s+/g, '');
  
  let track = Array(s2.length + 1).fill(null).map(() => Array(s1.length + 1).fill(null));
  for (let i = 0; i <= s1.length; i++) track[0][i] = i;
  for (let j = 0; j <= s2.length; j++) track[j][0] = j;
  for (let j = 1; j <= s2.length; j++) {
    for (let i = 1; i <= s1.length; i++) {
      const indicator = s1[i - 1] === s2[j - 1] ? 0 : 1;
      track[j][i] = Math.min(track[j][i - 1] + 1, track[j - 1][i] + 1, track[j - 1][i - 1] + indicator);
    }
  }
  const distance = track[s2.length][s1.length];
  const longest = Math.max(s1.length, s2.length);
  return (longest - distance) / longest; 
};

export const NexusProvider = ({ children }) => {
  // --- SYSTEM STATES ---
  const [isListening, setIsListening] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeMode, setActiveMode] = useState('HOME');
  const [logs, setLogs] = useState([]);
  const isSpeakingRef = useRef(false);
  const [networkStats, setNetworkStats] = useState({ bandwidth: '0.0', latency: '0' });

  // ⚡ NATIVE SPEECH RECOGNITION STATE
  const { transcript, finalTranscript, resetTranscript, listening } = useSpeechRecognition();
  const [voices, setVoices] = useState([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState(() => localStorage.getItem('nexus_voice') || '');
  const [autoLaunch, setAutoLaunch] = useState(() => localStorage.getItem('nexus_autolaunch') === 'true');

  const [isProUser, setIsProUser] = useState(() => localStorage.getItem('nexus_pro_status') === 'true' || false);

  // --- CORE DATA ---
  const [userProfile, setUserProfile] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_user_profile');
      return saved ? JSON.parse(saved) : { name: '', title: '', authority: 'Simple User', emailProvider: '', musicPlaylist: '', dob: '', onboardingComplete: false };
    } catch (e) { return { name: '', title: '', authority: 'Simple User', emailProvider: '', musicPlaylist: '', dob: '', onboardingComplete: false }; }
  });

  // ⚡ NEW: Online Voice State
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
  const [modelName, setModelName] = useState(() => localStorage.getItem('nexus_model_name') || 'gemini-1.5-flash');
  
  const addLog = (msg) => setLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 50));

  // ⚡ AGENT DISPATCHER
  const dispatchAgentAction = (toolName, parameters) => {
      addLog(`AGENT_ACTION: ${toolName}`);
      if (window.require) {
          window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: toolName, parameters });
      }
  };

  // ⚡ LIVE BRIDGE WIRING
  const { isLiveConnected, connectLiveBridge, disconnectLiveBridge } = useLiveBridge(geminiKey, dispatchAgentAction, botName, onlineVoice, personaBio);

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

      systemDictionary.shell.forEach(cmd => {
          uniqueShell.push(cmd);
          seenCommands.add(cmd.command);
      });

      (parsedUserDict.shell || []).forEach(cmd => {
          if (!seenCommands.has(cmd.command)) {
              uniqueShell.push(cmd);
              seenCommands.add(cmd.command);
          }
      });

      return {
        shell: uniqueShell,
        web: parsedUserDict.web || [],
        social: parsedUserDict.social || []
      };
    } catch (e) { 
      return { shell: [...systemDictionary.shell], web: [], social: [] }; 
    }
  });

  // --- PERSISTENCE LAYER ---
  useEffect(() => {
    localStorage.setItem('nexus_user_profile', JSON.stringify(userProfile));
    localStorage.setItem('nexus_personnel_db', JSON.stringify(personnel));
    localStorage.setItem('nexus_search_keys', JSON.stringify(searchKeys));
    localStorage.setItem('nexus_dict', JSON.stringify(dictionary));
    localStorage.setItem('nexus_bot_name', botName);
    localStorage.setItem('nexus_gemini_key', geminiKey);
    localStorage.setItem('nexus_model_name', modelName);
    localStorage.setItem('nexus_online_voice', onlineVoice); // Persist Online Voice
    localStorage.setItem('nexus_ai_persona', personaBio);
  }, [userProfile, personnel, searchKeys, dictionary, botName, geminiKey, modelName, onlineVoice, personaBio]);

  // ⚡ VOICE ENGINE INITIALIZATION
  useEffect(() => {
    const loadVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices();
      setVoices(availableVoices);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  // ⚡ CONTINUOUS LISTENING LOOP
  useEffect(() => {
    if (isListening && !listening && !isSpeakingRef.current) {
        SpeechRecognition.startListening({ continuous: true });
    } else if ((!isListening || isSpeakingRef.current) && listening) {
        SpeechRecognition.stopListening();
    }
  }, [isListening, listening, isSpeakingRef.current]);

  // ⚡ LIVE NETWORK TELEMETRY
  useEffect(() => {
    if (!isLiveConnected) return; 

    const pollNetwork = () => {
      const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      let currentBandwidth = '0.0';
      if (connection && connection.downlink) {
          currentBandwidth = connection.downlink.toFixed(1); 
      }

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

  // ⚡ INTERCEPT TRANSCRIPTS
  useEffect(() => {
    if (finalTranscript && !isSpeakingRef.current) {
        console.log("🧠 NEXUS HEARD:", finalTranscript); 
        processVoiceInput(finalTranscript);
        resetTranscript();
    }
  }, [finalTranscript]);

  const toggleAutoLaunch = () => {
      const newVal = !autoLaunch;
      setAutoLaunch(newVal);
      localStorage.setItem('nexus_autolaunch', String(newVal));
      if (window.require) {
          window.require('electron').ipcRenderer.send('toggle-auto-launch', newVal);
      }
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
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      const now = ctx.currentTime;
      if (type === 'success') {
        osc.frequency.setValueAtTime(400, now); osc.frequency.exponentialRampToValueAtTime(800, now + 0.1);
        gain.gain.setValueAtTime(0.1, now); gain.gain.linearRampToValueAtTime(0, now + 0.2);
        osc.start(now); osc.stop(now + 0.2);
      } else if (type === 'click') {
        osc.frequency.setValueAtTime(900, now);
        gain.gain.setValueAtTime(0.05, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
        osc.start(now); osc.stop(now + 0.05);
      }
    } catch (e) { console.warn("Audio Context blocked."); }
  };

  const speak = async (t) => { 
    if (!t) return;
    setIsSpeaking(true);
    isSpeakingRef.current = true;
    
    if (window.require) window.require('electron').ipcRenderer.send('jarvis-speak-status', 'SPEAKING');
    
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.pitch = 1.0; 
    u.rate = 1.0;
    
    const currentVoiceURI = localStorage.getItem('nexus_voice');
    if (currentVoiceURI) {
        const freshVoices = window.speechSynthesis.getVoices();
        const voice = freshVoices.find(v => v.voiceURI === currentVoiceURI);
        if (voice) u.voice = voice;
    }
    
    u.onend = () => {
      setIsSpeaking(false);
      isSpeakingRef.current = false;
      if (window.require) window.require('electron').ipcRenderer.send('jarvis-speak-status', 'LISTENING');
    };
    synth.speak(u);
  };

  const processVoiceInput = async (text) => {
    const input = text.trim().toLowerCase();
    if (!input) return;

    addLog(`ACOUSTIC_IN: "${input}"`);

    const THRESHOLD = 0.75; 

    if (isLiveConnected) {
      const shellMatch = dictionary.shell.find(item => 
        getSimilarity(input, item.command) >= THRESHOLD || input.includes(item.command.toLowerCase())
      );
      if (shellMatch && shellMatch.path === 'SYS_LIVE_TOGGLE') {
        disconnectLiveBridge();
        speak("Severing real-time neural bridge.");
      }
      return; 
    }

    const shellMatch = dictionary.shell.find(item => 
      getSimilarity(input, item.command) >= THRESHOLD || input.includes(item.command.toLowerCase())
    );
    
    if (shellMatch) {
      if (shellMatch.path === 'SYS_LIVE_TOGGLE') {
        if (!isProUser) {
          speak("Neural bridge activation requires a Nexus Pro subscription.");
          return;
        }
        if (isLiveConnected) {
          disconnectLiveBridge();
          speak("Severing real-time neural bridge.");
        } else {
          connectLiveBridge();
          speak(shellMatch.response);
        }
        return;
      }

      if (shellMatch.path === 'SYS_SILENCE') {
        setIsListening(false);
        speak(shellMatch.response);
        return;
      }

      if (shellMatch.path === 'OPEN_DICTIONARY') {
        setActiveMode('DICTIONARY_SHELL');
        speak(shellMatch.response);
        return;
      }

      if (shellMatch.path === 'OPEN_SETTINGS') {
        switchSettingsTab('IDENTITY');
        speak(shellMatch.response);
        return;
      }

      if (shellMatch.path === 'OPEN_VISION') {
        setActiveMode('HOME'); 
        speak(shellMatch.response);
        if (window.require) window.require('electron').ipcRenderer.send('toggle-vision');
        return;
      }

      if (shellMatch.path === 'OPEN_TERMINAL') {
        setActiveMode('HOME'); 
        speak(shellMatch.response);
        if (window.require) window.require('electron').ipcRenderer.send('toggle-terminal');
        return;
      }

      const hardwareCommands = ['SYS_LOCK', 'SYS_REBOOT', 'SYS_OFF', 'SYS_SLEEP', 'SYS_BOOST', 'SYS_CLEAN'];
      if (hardwareCommands.includes(shellMatch.path)) {
          speak(shellMatch.response);
          const action = shellMatch.path.replace('SYS_', ''); 
          if (window.require) window.require('electron').ipcRenderer.send('pc-control', action);
          
          if (action === 'BOOST') {
              setActiveMode('VISUALIZER_BOOST');
              setTimeout(() => setActiveMode('HOME'), 4000);
          } else if (action === 'CLEAN') {
              setActiveMode('VISUALIZER_CLEAN');
              setTimeout(() => setActiveMode('HOME'), 4000);
          }
          return;
      }

      speak(shellMatch.response);
      if (window.require) window.require('electron').ipcRenderer.send('execute-shell', shellMatch.path);
      return;
    }

    const webMatch = dictionary.web.find(item => 
      getSimilarity(input, item.command) >= THRESHOLD || input.includes(item.command.toLowerCase())
    );
    if (webMatch) {
      speak(webMatch.response);
      window.require('electron').shell.openExternal(webMatch.path);
      return;
    }

    const socialMatch = dictionary.social.find(item => 
      getSimilarity(input, item.userQuery.toLowerCase()) >= THRESHOLD || input.includes(item.userQuery.toLowerCase())
    );
    if (socialMatch) {
      let resp = socialMatch.response
        .replace('[user]', userProfile.name)
        .replace('[date of birth]', userProfile.dob || 'the designated date');
      speak(resp);
      return;
    }

    if (input.includes('setting') || input.includes('registry')) {
      switchSettingsTab('IDENTITY');
      speak("Opening settings registry, Sir.");
      return;
    }
  };

  useEffect(() => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      
      const handleVoiceCommand = (event, command) => {
        if (!isSpeakingRef.current) {
          processVoiceInput(command);
        }
      };

      const handleTriggerSpeak = (event, text) => {
        speak(text);
      };
      
      ipcRenderer.on('voice-command', handleVoiceCommand);
      ipcRenderer.on('trigger-speak', handleTriggerSpeak);
      
      return () => {
          ipcRenderer.removeListener('voice-command', handleVoiceCommand);
          ipcRenderer.removeListener('trigger-speak', handleTriggerSpeak);
      };
    }
  }, [dictionary, isLiveConnected]); 

  return (
    <NexusContext.Provider value={{ 
      logs, isListening, setIsListening, isSpeaking, speak, 
      activeMode, setActiveMode, switchSettingsTab,
      userProfile, updateUserProfile: (d) => setUserProfile(prev => ({...prev, ...d})),
      personnel, setPersonnel, deleteUser,
      dictionary, setDictionary, 
      botName, setBotName, geminiKey, setGeminiKey, modelName, setModelName,
      searchKeys, setSearchKeys, playSound, processVoiceInput,
      isLiveConnected, connectLiveBridge, disconnectLiveBridge,
      onlineVoice, setOnlineVoice, // ⚡ EXPORTED NEW STATE
      voices, selectedVoiceURI, setSelectedVoiceURI,
      autoLaunch, toggleAutoLaunch, networkStats, personaBio, setPersonaBio
    }}>
      {children}
    </NexusContext.Provider>
  );
};