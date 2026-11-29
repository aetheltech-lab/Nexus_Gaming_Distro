import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { useLiveBridge } from '../hooks/useLiveBridge';
import { systemDictionary } from '../utils/dictionary';
import { useNeuralLink } from '../hooks/useNeuralLink';
import { useCognitiveObserver } from '../hooks/useCognitiveObserver';
import 'regenerator-runtime/runtime';
import packageInfo from '../../package.json';

import { auth, db } from '../firebaseConfig';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot, setDoc, collection, updateDoc, deleteDoc } from 'firebase/firestore';

const NexusContext = createContext();

export const useNexus = () => {
  const context = useContext(NexusContext);
  if (!context) throw new Error("useNexus must be used within a NexusProvider");
  return context;
};

export const useNexusOptional = () => useContext(NexusContext);

export const NexusProvider = ({ children }) => {
  const CURRENT_APP_VERSION = `v${packageInfo.version}`;
  const isChildWindow = typeof window !== 'undefined' && Boolean(window.location.hash && window.location.hash !== '#');

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const isLiveConnectedRef = useRef(false);
  const [activeMode, setActiveMode] = useState('HOME');
  const [logs, setLogs] = useState([]);
  const [networkStats, setNetworkStats] = useState({ bandwidth: '0.0', latency: '0' });
  const [agentNotification, setAgentNotification] = useState(null);

  // ⚡ AUTHENTICATION STATE (Declared first so Neural Link & Firestore listeners isolate per UID)
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const { commsLog, transmitToMobile } = useNeuralLink(isChildWindow ? null : currentUser?.uid);
  const lastProcessedMsgId = useRef(null);
  const isInitialCommsLoad = useRef(true);

  useEffect(() => {
    isInitialCommsLoad.current = true;
    lastProcessedMsgId.current = null;
  }, [currentUser?.uid]);

  const [voices, setVoices] = useState([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState(() => localStorage.getItem('nexus_voice') || '');
  const [autoLaunch, setAutoLaunch] = useState(() => localStorage.getItem('nexus_autolaunch') === 'true');
  const [isProUser, setIsProUser] = useState(false);
  const [proExpiryDate, setProExpiryDate] = useState(0);

  const [userProfile, setUserProfile] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_user_profile');
      return saved ? JSON.parse(saved) : { name: '', title: '', authority: 'Simple User', emailProvider: '', musicPlaylist: '', dob: '', onboardingComplete: false };
    } catch { return { name: '', title: '', authority: 'Simple User', emailProvider: '', musicPlaylist: '', dob: '', onboardingComplete: false }; }
  });

  const [onlineVoice, setOnlineVoice] = useState(() => localStorage.getItem('nexus_online_voice') || 'Puck');
  const [personaBio, setPersonaBio] = useState(() => localStorage.getItem('nexus_ai_persona') || '');
  
  // ⚡ MOBILITY FLEET STATE FOR NEURAL LINK (Scoped per Admin user)
  const [mobilityFleet, setMobilityFleet] = useState([]);

  const [personnel, setPersonnel] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_personnel_db');
      return saved ? JSON.parse(saved) : []; 
    } catch { return []; }
  });

  const [botName, setBotName] = useState(() => localStorage.getItem('nexus_bot_name') || 'NEXUS');
  const [geminiKey, setGeminiKey] = useState('');
  const [xaiKey, setXaiKey] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const secretsHydratedRef = useRef(false);

  const [userEmail, setUserEmail] = useState(() => localStorage.getItem('nexus_email') || '');
  const [appPassword, setAppPassword] = useState('');
  const [calendarLink, setCalendarLink] = useState(() => localStorage.getItem('nexus_calendar') || '');
  
  const [tiktokUrl, setTiktokUrl] = useState(() => localStorage.getItem('nexus_tiktok') || '');
  const [youtubeUrl, setYoutubeUrl] = useState(() => localStorage.getItem('nexus_youtube') || '');
  const [instagramUrl, setInstagramUrl] = useState(() => localStorage.getItem('nexus_instagram') || '');

  // Hydrate & migrate sensitive API keys into OS DPAPI-encrypted vault
  useEffect(() => {
    let cancelled = false;
    const hydrateSecrets = async () => {
      const legacyGemini = localStorage.getItem('nexus_gemini_key') || '';
      const legacyXai = localStorage.getItem('nexus_xai_key') || '';
      const legacyGithub = localStorage.getItem('nexus_github_token') || '';
      const legacyAppPass = localStorage.getItem('nexus_app_pass') || '';
      const legacyOrKey = localStorage.getItem('nexus_or_key') || '';
      const legacyWebhook = localStorage.getItem('nexus_social_webhook') || '';

      if (window.require) {
        try {
          const { ipcRenderer } = window.require('electron');
          const res = await ipcRenderer.invoke('nexus-secrets-load');
          const vault = res?.secrets || {};
          const nextGemini = vault.geminiKey || legacyGemini;
          const nextXai = vault.xaiKey || legacyXai;
          const nextGithub = vault.githubToken || legacyGithub;
          const nextAppPass = vault.appPassword || legacyAppPass;
          const migrationPatch = {};
          if (!vault.geminiKey && legacyGemini) migrationPatch.geminiKey = legacyGemini;
          if (!vault.xaiKey && legacyXai) migrationPatch.xaiKey = legacyXai;
          if (!vault.githubToken && legacyGithub) migrationPatch.githubToken = legacyGithub;
          if (!vault.appPassword && legacyAppPass) migrationPatch.appPassword = legacyAppPass;
          if (!vault.orKey && legacyOrKey) migrationPatch.orKey = legacyOrKey;
          if (!vault.webhookUrl && legacyWebhook) migrationPatch.webhookUrl = legacyWebhook;

          if (Object.keys(migrationPatch).length > 0 && !isChildWindow) {
            await ipcRenderer.invoke('nexus-secrets-save', migrationPatch);
          }

          localStorage.removeItem('nexus_gemini_key');
          localStorage.removeItem('nexus_xai_key');
          localStorage.removeItem('nexus_github_token');
          localStorage.removeItem('nexus_app_pass');
          localStorage.removeItem('nexus_or_key');
          localStorage.removeItem('nexus_social_webhook');
          localStorage.removeItem('nexus_pro_status');
          localStorage.removeItem('nexus_pro_expiry');

          if (!cancelled) {
            setGeminiKey(nextGemini);
            setXaiKey(nextXai);
            setGithubToken(nextGithub);
            setAppPassword(nextAppPass);
            secretsHydratedRef.current = true;
            if (nextGemini && !isChildWindow) {
              ipcRenderer.invoke('init-semantic-memory', nextGemini).catch(() => {});
            }
          }
          return;
        } catch (err) {
          console.warn('[SECRETS_VAULT] Renderer hydration fallback:', err);
        }
      }

      if (!cancelled) {
        setGeminiKey(legacyGemini);
        setXaiKey(legacyXai);
        setGithubToken(legacyGithub);
        setAppPassword(legacyAppPass);
        secretsHydratedRef.current = true;
      }
    };
    hydrateSecrets();
    return () => { cancelled = true; };
  }, [isChildWindow]);

  useEffect(() => {
    if (!secretsHydratedRef.current || isChildWindow) return;
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      ipcRenderer.invoke('nexus-secrets-save', {
        geminiKey,
        xaiKey,
        githubToken,
        appPassword
      }).catch(() => {});
      if (geminiKey) {
        ipcRenderer.invoke('init-semantic-memory', geminiKey).catch(() => {});
      }
    }
  }, [geminiKey, xaiKey, githubToken, appPassword, isChildWindow]);

  useEffect(() => { localStorage.setItem('nexus_email', userEmail); }, [userEmail]);
  useEffect(() => { localStorage.setItem('nexus_calendar', calendarLink); }, [calendarLink]);
  useEffect(() => { localStorage.setItem('nexus_tiktok', tiktokUrl); }, [tiktokUrl]);
  useEffect(() => { localStorage.setItem('nexus_youtube', youtubeUrl); }, [youtubeUrl]);
  useEffect(() => { localStorage.setItem('nexus_instagram', instagramUrl); }, [instagramUrl]);

  const [modelName, setModelName] = useState(() => localStorage.getItem('nexus_model_name') || 'gemini-2.5-flash');
  
  // --- 🚨 INTERNAL TELEMETRY TRACKER (ITT) ---
  const [dailyLimit, setDailyLimitState] = useState(() => Math.max(1, parseInt(localStorage.getItem('nexus_daily_limit'), 10) || 20));
  const setDailyLimit = (val) => {
    const safeLimit = Math.max(1, parseInt(val, 10) || 20);
    setDailyLimitState(safeLimit);
    localStorage.setItem('nexus_daily_limit', String(safeLimit));
  };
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
    } catch { setApiUsage(0); }
  }, []);

  // Sync state instantly across all multiple monitors/windows
  useEffect(() => {
      const handleStorageChange = (e) => {
          if (e.key === 'nexus_telemetry' && e.newValue) {
              try {
                  const newData = JSON.parse(e.newValue);
                  if (newData && newData.date === new Date().toLocaleDateString()) {
                      setApiUsage(newData.count || 0);
                  }
              } catch {}
          }
          if (e.key === 'nexus_daily_limit' && e.newValue) {
              setDailyLimitState(Math.max(1, parseInt(e.newValue, 10) || 20));
          }
      };
      window.addEventListener('storage', handleStorageChange);
      return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Voice Command Listener for changing limits
  useEffect(() => {
      const handleVoiceLimitUpdate = (e) => {
          setDailyLimit(e.detail);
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

  const usagePercentage = dailyLimit > 0 ? Math.min(999, Math.round((apiUsage / dailyLimit) * 100)) : 0;
  // -------------------------------------------

  // --- 🚨 PHASE 3: SECURE CLOUD UPLINK (FIREBASE) 🚨 ---
  useEffect(() => {
      let unsubscribeDoc = null;
      const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
          if (unsubscribeDoc) {
              unsubscribeDoc();
              unsubscribeDoc = null;
          }
          setCurrentUser(user);
          setAuthLoading(false);
          
          if (user) {
              console.log(`[FIREBASE_AUTH] Uplink established for UID: ${user.uid}`);
              const userRef = doc(db, 'users', user.uid);
              unsubscribeDoc = onSnapshot(userRef, (docSnap) => {
                  if (docSnap.exists()) {
                      const data = docSnap.data();
                      const expiry = Number(data.proExpiryDate || 0);
                      const validPro = Boolean(data.isProUser) && (expiry === 0 || expiry > Date.now());
                      setIsProUser(validPro);
                      setProExpiryDate(validPro ? expiry : 0);
                  } else if (!isChildWindow) {
                      setDoc(userRef, {
                          isProUser: false,
                          proExpiryDate: 0,
                          accountCreated: new Date().toISOString()
                      }, { merge: true });
                  }
              }, (error) => {
                  console.error("[FIREBASE_FRACTURE] Firestore listener failed:", error);
              });
          } else {
              console.log("[FIREBASE_AUTH] No active user. Enforcing Paywall.");
              setIsProUser(false);
              setProExpiryDate(0);
          }
      });
      return () => {
          if (unsubscribeDoc) unsubscribeDoc();
          unsubscribeAuth();
      };
  }, [isChildWindow]);

  // --- 🚨 PHASE 3: TENANT-ISOLATED MOBILITY LISTENER (ADMIN ONLY) 🚨 ---
  useEffect(() => {
      if (isChildWindow || !currentUser?.uid || userProfile?.authority !== 'Admin') {
          setMobilityFleet([]);
          return;
      }
      const fleetRef = collection(db, 'users', currentUser.uid, 'mobility_fleet');
      const unsubscribe = onSnapshot(fleetRef, (snapshot) => {
          const fleetData = [];
          snapshot.forEach(docSnap => {
              fleetData.push({ id: docSnap.id, ...docSnap.data() });
          });
          fleetData.sort((a, b) => a.id.localeCompare(b.id));
          setMobilityFleet(fleetData);
      }, (error) => {
          console.error("[FIREBASE_GLOBAL] Fleet sync fracture:", error);
      });
      return () => unsubscribe();
  }, [isChildWindow, currentUser?.uid, userProfile?.authority]);

  // ⚡ AUTONOMOUS FLEET MANAGEMENT (JARVIS COMMANDS — ADMIN ONLY, TENANT-SCOPED)
  useEffect(() => {
      if (isChildWindow) return;
      const handleFleetManagement = async (e) => {
          if (!currentUser?.uid || userProfile?.authority !== 'Admin') {
              speak('Director clearance and active cloud authentication are required to manage fleet assets.');
              return;
          }
          const { action, asset_id, status, maintenance_notes, maintenance_cost } = e.detail || {};
          if (!asset_id) return;
          
          const cleanId = String(asset_id).trim().toUpperCase();
          const bikeRef = doc(db, 'users', currentUser.uid, 'mobility_fleet', cleanId);
          
          try {
              if (action === 'ADD') {
                  await setDoc(bikeRef, {
                      status: status || 'STANDBY', battery: 100, speed: '0 km/h', rider: 'None', contact: '', returnDate: '', revenue: 0,
                      maintenanceNotes: maintenance_notes || '',
                      maintenanceCost: maintenance_cost || 0
                  });
                  speak(`Asset ${cleanId} registered to the cloud.`);
              } else if (action === 'UPDATE') {
                  const updates = {};
                  if (status) updates.status = status;
                  if (maintenance_notes) updates.maintenanceNotes = maintenance_notes;
                  if (maintenance_cost !== undefined) updates.maintenanceCost = maintenance_cost;
                  
                  await updateDoc(bikeRef, updates);
                  speak(`Asset ${cleanId} updated. ${status === 'MAINTENANCE' ? 'Grounded for repairs.' : ''}`);
              } else if (action === 'DELETE') {
                  await deleteDoc(bikeRef);
                  speak(`Asset ${cleanId} decommissioned and wiped from the cloud.`);
              }
          } catch (error) {
              console.error("Jarvis failed to manage fleet:", error);
              speak(`Error updating asset ${cleanId}.`);
          }
      };
      
      window.addEventListener('MANAGE_MOBILITY_FLEET', handleFleetManagement);
      return () => window.removeEventListener('MANAGE_MOBILITY_FLEET', handleFleetManagement);
  }, [isChildWindow, currentUser?.uid, userProfile?.authority]);

  const addLog = (msg) => setLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 50));

  const dispatchAgentAction = (toolName, parameters) => {
      addLog(`AGENT_ACTION: ${toolName}`);
      if (window.require) {
          window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: toolName, parameters });
      }
  };

  // ⚡ Live Bridge is the core of Nexus communication
  const { isLiveConnected, connectLiveBridge, disconnectLiveBridge, transmitTextToLiveBridge, toggleMicMute } = useLiveBridge(geminiKey, dispatchAgentAction, botName, onlineVoice, personaBio, transmitToMobile, userEmail, appPassword, calendarLink, trackApiCall, mobilityFleet);

  useEffect(() => {
      isLiveConnectedRef.current = isLiveConnected;
  }, [isLiveConnected]);

  // ⚡ THE SUBCONSCIOUS MIND IS IGNITED HERE (Main OS Window Only)
  useCognitiveObserver(isChildWindow ? null : geminiKey, !isChildWindow && isLiveConnected, transmitTextToLiveBridge, commsLog);

  const [searchKeys, setSearchKeys] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_search_keys');
      return saved ? JSON.parse(saved) : { cx: '', key: '' };
    } catch { return { cx: '', key: '' }; }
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
    } catch { return { shell: [...systemDictionary.shell], web: [], social: [] }; }
  });

  useEffect(() => {
    if (isChildWindow) return;
    localStorage.setItem('nexus_user_profile', JSON.stringify(userProfile));
    localStorage.setItem('nexus_personnel_db', JSON.stringify(personnel));
    localStorage.setItem('nexus_search_keys', JSON.stringify(searchKeys));
    localStorage.setItem('nexus_dict', JSON.stringify(dictionary));
    localStorage.setItem('nexus_bot_name', botName);
    localStorage.setItem('nexus_model_name', modelName);
    localStorage.setItem('nexus_online_voice', onlineVoice); 
    localStorage.setItem('nexus_ai_persona', personaBio);
  }, [isChildWindow, userProfile, personnel, searchKeys, dictionary, botName, modelName, onlineVoice, personaBio]);

// --- ⏳ AUTONOMOUS NEXUS PRO CLOCK ---
  useEffect(() => {
      if (isChildWindow || !isProUser || !proExpiryDate) return;

      const checkExpiry = () => {
          const now = Date.now();
          const timeRemaining = proExpiryDate - now;
          const daysRemaining = Math.ceil(timeRemaining / (1000 * 60 * 60 * 24));

          if (daysRemaining <= 0) {
              console.log("[NEXUS_PRO] Subscription expired. System locked to Free Tier.");
              setIsProUser(false);
              setProExpiryDate(0);
          } else if (daysRemaining <= 5) {
              setTimeout(() => {
                  const activeName = userProfile?.name || 'Commander';
                  speak(`${activeName}, your Nexus Pro uplink expires in ${daysRemaining} days. Please ensure your payment matrix is updated to maintain access to the Bounty Swarm.`);
                  setAgentNotification(`⚠️ PRO UPLINK EXPIRING: ${daysRemaining} DAYS REMAINING`);
                  playSound('error');
              }, 4000);
          }
      };
      
      checkExpiry();
  }, [isChildWindow, isProUser, proExpiryDate, userProfile?.name]); 
  // ------------------------------------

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
    if (isChildWindow || !isLiveConnected) return; 
    const pollNetwork = async () => {
      const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      let currentBandwidth = '0.0';
      if (connection && connection.downlink) currentBandwidth = connection.downlink.toFixed(1); 
      if (window.require) {
          try {
              const res = await window.require('electron').ipcRenderer.invoke('check-network-latency');
              setNetworkStats({ bandwidth: currentBandwidth, latency: res?.latency || '---' });
          } catch {
              setNetworkStats({ bandwidth: currentBandwidth, latency: '---' });
          }
      }
    };
    pollNetwork();
    const interval = setInterval(pollNetwork, 3000); 
    return () => clearInterval(interval);
  }, [isChildWindow, isLiveConnected]);

  const openSafeExternal = (rawUrl) => {
    const candidate = String(rawUrl || '').trim();
    if (!candidate) return false;
    if (window.require) {
      window.require('electron').ipcRenderer.invoke('nexus-open-external', candidate).catch(() => {});
      return true;
    }
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
        return true;
      }
    } catch {}
    return false;
  };

  const toggleAutoLaunch = () => {
      const newVal = !autoLaunch;
      setAutoLaunch(newVal);
      localStorage.setItem('nexus_autolaunch', String(newVal));
      if (window.require) window.require('electron').ipcRenderer.send('toggle-auto-launch', newVal);
      speak(newVal ? "Startup sequence registered." : "Startup sequence disabled.");
  };

  const switchSettingsTab = (tab) => {
    const target = `SETTINGS_${String(tab || 'IDENTITY').toUpperCase()}`;
    addLog(`ROUTING: ${target}`);
    setActiveMode(target);
    window.dispatchEvent(new CustomEvent('NEXUS_OPEN_WINDOW', { detail: target }));
    playSound('click');
  };

  const deleteUser = (id) => {
    setPersonnel(prev => prev.filter(user => user.id !== id));
    speak("Removing user identity from local archive.");
  };

  const playSound = (type) => {
    try {
      const audio = new window.Audio(`./sounds/${type}.wav`);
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

      if (isLiveConnectedRef.current) {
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

  const processVoiceInput = async (text) => {
    const input = String(text || '').trim(); 
    if (!input) return;

    addLog(`TEXT_IN: "${input}"`);

    if (isLiveConnected) {
        transmitTextToLiveBridge(input);
    } else {
        speak("The Live Bridge is currently offline. Please initialize the connection to interact.");
    }
  };

  useEffect(() => {
      if (isChildWindow) return;
      if (commsLog && commsLog.length > 0) {
          const latestMsg = commsLog[commsLog.length - 1];
          if (isInitialCommsLoad.current) {
              lastProcessedMsgId.current = latestMsg.id;
              isInitialCommsLoad.current = false;
              return;
          }
          if ((latestMsg.sender === 'USER_MOBILE' || latestMsg.sender === 'USER') && latestMsg.id !== lastProcessedMsgId.current) {
              lastProcessedMsgId.current = latestMsg.id;
              processVoiceInput(latestMsg.text);
          }
      }
  }, [isChildWindow, commsLog]);

  useEffect(() => {
    if (isChildWindow || !window.require) return;
    const { ipcRenderer } = window.require('electron');
    const handleMobileCommand = (_event, command) => processVoiceInput(command);
    const handleTriggerSpeak = (_event, text) => speak(text);
    const handleSmartReply = (_event, data) => {
        if (!isLiveConnected) {
            if (data.success) speak(`Opening ${data.file}.`);
            else speak(data.message);
        }
    };
    const handleHolographicAlert = (_event, message) => {
        setAgentNotification(message);
        playSound('success'); 
        setTimeout(() => setAgentNotification(null), 8000); 
    };
    const handleMobileAlert = (_event, message) => transmitToMobile(message, 'NEXUS_PC');
    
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
  }, [isChildWindow, dictionary, isLiveConnected, transmitToMobile]); 

  useEffect(() => {
      if (isChildWindow) return;
      const checkForUpdates = async () => {
          try {
              const response = await fetch('https://api.github.com/repos/aetheltech-lab/Nexus_Gaming_Distro/releases/latest');
              const data = await response.json();
              if (data.tag_name && data.tag_name !== CURRENT_APP_VERSION) {
                  const updateMsg = `UPDATE DETECTED: NEXUS ${data.tag_name} IS NOW AVAILABLE. PLEASE VISIT THE AETHELTECH PORTAL TO DOWNLOAD THE LATEST BUILD.`;
                  setAgentNotification(updateMsg);
                  playSound('success');
              }
          } catch {}
      };
      const updateTimer = setTimeout(checkForUpdates, 5000);
      return () => clearTimeout(updateTimer);
  }, [isChildWindow, CURRENT_APP_VERSION]);

  useEffect(() => {
      if (isChildWindow) return;
      const routeWindowMode = (target) => {
          setActiveMode(target);
          if (target !== 'HOME') {
              window.dispatchEvent(new CustomEvent('NEXUS_OPEN_WINDOW', { detail: target }));
          }
      };

      const handleModeSwitch = (e) => {
          const mode = String(e.detail || '').toUpperCase();
          if (!mode) return;
          console.log(`[LIVE_UI_ROUTER] Switching to: ${mode}`);
          
          if (mode === 'IDENTITY' || mode === 'SETTINGS' || mode === 'SETTINGS_IDENTITY') switchSettingsTab('IDENTITY');
          else if (mode === 'SETTINGS_PRO' || mode === 'PRO') switchSettingsTab('PRO');
          else if (mode === 'SETTINGS_SUPPORT' || mode === 'SUPPORT') switchSettingsTab('SUPPORT');
          else if (mode === 'DICTIONARY' || mode === 'DICTIONARY_SHELL') routeWindowMode('DICTIONARY_SHELL');
          else if (mode === 'VAULT' || mode === 'VAULT_EXPLORER') routeWindowMode('VAULT_EXPLORER');
          else if (mode === 'FACTORY' || mode === 'DESIGNER' || mode === 'DESIGNER_MODULE') routeWindowMode('DESIGNER_MODULE');
          else if (mode === 'HOME') routeWindowMode('HOME');
          else if (mode === 'CHAT' || mode === 'WAR_ROOM' || mode === 'APP_BUILDER' || mode === 'APP_FORGE') routeWindowMode('CHAT'); 
          else if (mode === 'PROBLEM_SOLVER' || mode === 'SOLVER') routeWindowMode('PROBLEM_SOLVER');
          else if (mode === 'WORLD_NEXUS') routeWindowMode('WORLD_NEXUS');
          else if (mode === 'NEXUS_AV' || mode === 'AV' || mode === 'ANTIVIRUS') routeWindowMode('NEXUS_AV');
          else if (mode === 'CALENDAR_MODULE' || mode === 'CALENDAR') routeWindowMode('CALENDAR_MODULE');
          else if (mode === 'LOGS_PANEL' || mode === 'LOGS') routeWindowMode('LOGS_PANEL');
          else if (mode === 'MEDIA_PANEL' || mode === 'MEDIA') routeWindowMode('MEDIA_PANEL');
          else if (mode === 'OPEN_BOUNTY_HUNTER' || mode === 'BOUNTY_HUNTER') routeWindowMode('BOUNTY_HUNTER');
          else if (mode === 'ARGUS' || mode === 'ARGUS_COMMAND' || mode === 'OPEN_ARGUS') routeWindowMode('ARGUS_COMMAND');
          else if (mode === 'AIRLOCK' || mode === 'APPROVAL_AIRLOCK') {
              if (window.require) window.require('electron').ipcRenderer.send('toggle-airlock');
          }
          else if (mode === 'OPEN_DIRECTOR_HUB' || mode === 'DIRECTOR_HUB') {
              if (userProfile?.authority === 'Admin') routeWindowMode('DIRECTOR_HUB');
              else speak('Access restricted. Director clearance is required.');
          }
          else if (mode === 'DEBUGGER') {
              if (userProfile?.authority === 'Admin') {
                  routeWindowMode('DIRECTOR_HUB');
                  setTimeout(() => {
                      window.dispatchEvent(new CustomEvent('SWITCH_DIRECTOR_DIVISION', { detail: 'DEBUGGER' }));
                  }, 150);
              } else {
                  speak('Access restricted. Director clearance is required.');
              }
          }
      };
      
      window.addEventListener('SWITCH_NEXUS_MODE', handleModeSwitch);
      return () => window.removeEventListener('SWITCH_NEXUS_MODE', handleModeSwitch);
  }, [isChildWindow, userProfile?.authority]);

  useEffect(() => {
      let hideTimer = null;
      const handleCustomAlert = (e) => {
          if (!e?.detail) return;
          setAgentNotification(String(e.detail));
          if (hideTimer) clearTimeout(hideTimer);
          hideTimer = setTimeout(() => setAgentNotification(null), 8000);
      };
      window.addEventListener('NEXUS_HOLOGRAPHIC_ALERT', handleCustomAlert);
      return () => {
          window.removeEventListener('NEXUS_HOLOGRAPHIC_ALERT', handleCustomAlert);
          if (hideTimer) clearTimeout(hideTimer);
      };
  }, []);

  return (
    <NexusContext.Provider value={{ 
      logs, isListening, setIsListening, isSpeaking, speak, 
      activeMode, setActiveMode, switchSettingsTab, openSafeExternal,
      userProfile, updateUserProfile: (d) => setUserProfile(prev => ({...prev, ...d})),
      personnel, setPersonnel, deleteUser,
      dictionary, setDictionary, 
      botName, setBotName, geminiKey, setGeminiKey, xaiKey, setXaiKey, githubToken, setGithubToken, modelName, setModelName,
      searchKeys, setSearchKeys, playSound, processVoiceInput,
      isLiveConnected, connectLiveBridge, disconnectLiveBridge, transmitTextToLiveBridge,
      onlineVoice, setOnlineVoice, 
      voices, selectedVoiceURI, setSelectedVoiceURI,
      autoLaunch, toggleAutoLaunch, networkStats, personaBio, setPersonaBio,
      commsLog, transmitToMobile,
      userEmail, setUserEmail, appPassword, setAppPassword, calendarLink, setCalendarLink,
      isProUser, setIsProUser, proExpiryDate, setProExpiryDate, toggleMicMute,
      tiktokUrl, setTiktokUrl, youtubeUrl, setYoutubeUrl, instagramUrl, setInstagramUrl,
      // ⚡ ITT EXPORTS
      apiUsage, dailyLimit, setDailyLimit, usagePercentage, trackApiCall, resetApiUsage,
      // ⚡ AUTH EXPORTS
      currentUser, authLoading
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