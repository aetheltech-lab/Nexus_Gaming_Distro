import React, { useState, useRef, useEffect } from 'react';
import { useNexus } from '../context/NexusContext';
import { db } from '../firebaseConfig.js'; 
import { doc, getDoc } from 'firebase/firestore'; 
import { 
  Save, User, Mail, Music, Calendar, ShieldCheck, 
  Database, Trash2, UserPlus, Brain, Activity, Power, Mic,
  Key, ExternalLink, Cpu, RefreshCw, ScanFace, X, CheckCircle,
  Heart, DollarSign, Info, Smartphone, ScanLine, ShoppingBag, Globe
} from 'lucide-react';
import * as faceapi from 'face-api.js'; 
import { QRCodeSVG } from 'qrcode.react'; 
import { motion, AnimatePresence } from 'framer-motion'; 

const SettingsModule = () => {
  const { 
    voices, selectedVoiceURI, setSelectedVoiceURI, onlineVoice, setOnlineVoice, personaBio, setPersonaBio, autoLaunch, toggleAutoLaunch, userProfile, updateUserProfile, personnel, setPersonnel, deleteUser,
    botName, setBotName, geminiKey, setGeminiKey, xaiKey, setXaiKey,
    searchKeys, setSearchKeys,
    switchSettingsTab, playSound, speak, activeMode,
    userEmail, setUserEmail, appPassword, setAppPassword, calendarLink, setCalendarLink,
    etsyKey, setEtsyKey, printifyKey, setPrintifyKey, tiktokUrl, setTiktokUrl, youtubeUrl, setYoutubeUrl, instagramUrl, setInstagramUrl,
    tgApiId, setTgApiId, tgApiHash, setTgApiHash, tgPhone, setTgPhone, ytApiKey, setYtApiKey
  } = useNexus();

  const activeTab = activeMode.split('_').pop().toUpperCase();
  const isAdmin = userProfile?.authority === 'Admin';

  // ⚡ ADDED WEBHOOK STATE: Pulls from localStorage on load
  const [webhookUrl, setWebhookUrl] = useState(localStorage.getItem('nexus_social_webhook') || '');

  useEffect(() => {
      localStorage.setItem('nexus_pro_status', 'true');
  }, []);

  const [activeScannerId, setActiveScannerId] = useState(null);
  const [scannerStatus, setScannerStatus] = useState("INITIALIZING OPTICAL UPLINK...");
  const videoRef = useRef(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [qrPayload, setQrPayload] = useState('');

  const handleOpticalSync = () => {
      playSound('click');
      speak("Compiling neural memory payload. Establishing optical transmission beacon.");
      
      const safeBio = personaBio && personaBio.length > 600 
          ? personaBio.substring(0, 600) + "..." 
          : (personaBio || '');

      const syncData = {
          n: userProfile?.name || 'Sir',
          t: userProfile?.title || 'Admin',
          b: safeBio,
          bot: botName || 'Nexus'
      };
      
      setQrPayload(JSON.stringify(syncData));
      setIsSyncing(true);
  };

  const closeBeacon = () => {
      playSound('click');
      setIsSyncing(false);
      setQrPayload('');
  };

  const handleSyncAndArchive = (e) => {
    if (e) e.preventDefault(); // ⚡ Stops any hidden page reloads
    
    try {
        const finalizedProfile = { ...userProfile, onboardingComplete: true };
        updateUserProfile(finalizedProfile);
        localStorage.setItem('nexus_user_profile', JSON.stringify(finalizedProfile));
        
        // ⚡ SAVE THE WEBHOOK SAFELY
        localStorage.setItem('nexus_social_webhook', webhookUrl || '');
        
        // ⚡ Safe fallback in case personnel array is undefined
        const safePersonnel = personnel || [];
        const exists = safePersonnel.find(p => p.name === finalizedProfile.name);
        
        if (!exists && finalizedProfile.name) {
          const newUser = { ...finalizedProfile, id: Date.now(), biometricHash: null }; 
          setPersonnel(prev => [...(prev || []), newUser]);
        }

        if (window.require && personaBio) {
            window.require('electron').ipcRenderer.send('update-core-identity', personaBio);
        }
        
        playSound('success');
        speak("Core registry synchronized. Memory matrices updated, Sir.");
    } catch (error) {
        console.error("[SETTINGS_CRASH_AVERTED] Error during save:", error);
    }
  };

  useEffect(() => {
      let stream = null;

      const igniteScanner = async () => {
          if (!activeScannerId) return;

          try {
              faceapi.env.monkeyPatch({
                  Canvas: HTMLCanvasElement, Image: HTMLImageElement, ImageData: ImageData, Video: HTMLVideoElement,
                  createCanvasElement: () => document.createElement('canvas'), createImageElement: () => document.createElement('img')
              });

              setScannerStatus("LOADING NEURAL SHARDS...");
              await Promise.all([
                  faceapi.nets.tinyFaceDetector.loadFromUri('./models'),
                  faceapi.nets.faceLandmark68TinyNet.loadFromUri('./models'),
                  faceapi.nets.faceRecognitionNet.loadFromUri('./models')
              ]);

              setScannerStatus("AWAITING FACIAL LOCK. LOOK AT CAMERA.");
              stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
              if (videoRef.current) videoRef.current.srcObject = stream;
          } catch (err) {
              setScannerStatus("CAMERA UPLINK FAILED. CHECK PERMISSIONS.");
              console.error(err);
          }
      };

      igniteScanner();

      return () => { if (stream) stream.getTracks().forEach(track => track.stop()); };
  }, [activeScannerId]);

  const captureBiometrics = async () => {
      if (!videoRef.current) return;
      setScannerStatus("EXTRACTING 128-DIMENSIONAL HASH...");
      try {
          const detections = await faceapi.detectSingleFace(
              videoRef.current, new faceapi.TinyFaceDetectorOptions()
          ).withFaceLandmarks(true).withFaceDescriptor();

          if (detections) {
              const hashArray = Array.from(detections.descriptor);
              setPersonnel(prev => prev.map(p => p.id === activeScannerId ? { ...p, biometricHash: hashArray } : p));
              playSound('success');
              setScannerStatus("BIOMETRIC HASH SECURED AND ARCHIVED.");
              speak("Biometric profile updated successfully.");
              setTimeout(() => setActiveScannerId(null), 2000);
          } else {
              setScannerStatus("NO FACE DETECTED. PLEASE ADJUST LIGHTING.");
              playSound('error');
          }
      } catch (error) {
          console.error("[BIOMETRIC_ERROR]", error);
          setScannerStatus("EXTRACTION FAILED. CHECK CONSOLE.");
          playSound('error');
      }
  };

  return (
    <div className="w-full h-full flex flex-col items-center justify-start pt-6 px-10 space-y-8 bg-black/20 font-mono relative">
      
      {activeScannerId && (
          <div className="absolute inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-10 animate-in fade-in">
              <div className="w-full max-w-2xl bg-cyan-950/30 border border-cyan-500/50 rounded-lg overflow-hidden flex flex-col shadow-[0_0_50px_rgba(6,182,212,0.2)]">
                  <div className="flex justify-between items-center p-4 border-b border-cyan-500/30 bg-black/50">
                      <div className="flex items-center gap-3 text-cyan-400 font-bold uppercase tracking-widest text-xs">
                          <ScanFace size={16} className="animate-pulse" /> Identity Registration Protocol
                      </div>
                      <button onClick={() => setActiveScannerId(null)} className="text-gray-400 hover:text-red-500 transition-colors"><X size={20} /></button>
                  </div>
                  <div className="relative h-96 bg-black flex items-center justify-center">
                      <video ref={videoRef} autoPlay playsInline muted className="h-full object-cover opacity-80" />
                      <div className="absolute inset-0 pointer-events-none border-[40px] border-black/50">
                          <div className="w-full h-full border-2 border-cyan-500/30 border-dashed animate-pulse rounded-full"></div>
                      </div>
                  </div>
                  <div className="p-6 bg-black/80 flex flex-col items-center gap-4">
                      <div className="text-[10px] uppercase font-mono tracking-widest text-cyan-300 animate-pulse text-center">{scannerStatus}</div>
                      <button onClick={captureBiometrics} className="px-8 py-3 bg-cyan-500/20 border border-cyan-500 text-cyan-100 font-bold tracking-widest uppercase text-xs hover:bg-cyan-500 hover:text-black transition-all flex items-center gap-2">
                          <ScanFace size={18} /> Extract Bio-Hash
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* --- TAB NAVIGATION BUTTONS --- */}
      <div className="flex gap-4 border-b border-cyan-500/10 pb-4 w-full justify-center">
        <button onClick={() => switchSettingsTab('IDENTITY')} className={`px-6 py-2 border border-cyan-500/20 text-[10px] uppercase font-bold transition-all ${activeTab === 'IDENTITY' ? 'bg-cyan-500/20 text-white border-cyan-500/50 shadow-[0_0_10px_cyan]' : 'text-cyan-800 hover:text-cyan-500'}`}>Identity</button>
        <button onClick={() => switchSettingsTab('DATABASE')} className={`px-6 py-2 border border-cyan-500/20 text-[10px] uppercase font-bold transition-all ${activeTab === 'DATABASE' ? 'bg-cyan-500/20 text-white border-cyan-500/50 shadow-[0_0_10px_cyan]' : 'text-cyan-800 hover:text-cyan-500'}`}>Database</button>
        <button onClick={() => switchSettingsTab('NEURAL')} className={`px-6 py-2 border border-cyan-500/20 text-[10px] uppercase font-bold transition-all ${activeTab === 'NEURAL' ? 'bg-cyan-500/20 text-white border-cyan-500/50 shadow-[0_0_10px_cyan]' : 'text-cyan-800 hover:text-cyan-500'}`}>Neural</button>
        
        <button onClick={() => switchSettingsTab('MEMORY')} className={`px-6 py-2 border border-cyan-500/20 text-[10px] uppercase font-bold transition-all flex items-center gap-2 ${activeTab === 'MEMORY' ? 'bg-purple-500/20 text-white border-purple-500/50 shadow-[0_0_10px_purple]' : 'text-purple-900 hover:text-purple-500'}`}>
            <Brain size={12} /> Memory
        </button>        
        
        <button onClick={() => switchSettingsTab('SYSTEM')} className={`px-6 py-2 border border-cyan-500/20 text-[10px] uppercase font-bold transition-all ${activeTab === 'SYSTEM' ? 'bg-cyan-500/20 text-white border-cyan-500/50 shadow-[0_0_10px_cyan]' : 'text-cyan-800 hover:text-cyan-500'}`}>System</button>
        <button onClick={() => switchSettingsTab('SUPPORT')} className={`px-6 py-2 border text-[10px] uppercase font-bold transition-all flex items-center gap-2 ${activeTab === 'SUPPORT' || activeTab === 'LICENSE' ? 'bg-green-500/20 text-green-100 border-green-500/50 shadow-[0_0_10px_green]' : 'border-cyan-500/20 text-cyan-800 hover:text-green-500'}`}>
          <Heart size={12} /> Support
        </button>
      </div>

      {/* --- TAB CONTENT WRAPPER --- */}
      <div className="w-full max-w-4xl min-h-[400px]">
        
        {/* IDENTITY TAB */}
        <div className={activeTab === 'IDENTITY' ? 'block space-y-6 animate-in fade-in duration-500 max-h-[500px] overflow-y-auto custom-scrollbar pr-2 pb-4' : 'hidden'}>
          
          <div className="p-4 bg-cyan-950/20 border border-cyan-500/30 rounded space-y-4">
              <h3 className="text-[10px] text-cyan-400 font-bold uppercase tracking-widest border-b border-cyan-900/50 pb-2 mb-2">Admin Profile</h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1">
                  <label className="text-[9px] text-cyan-700 uppercase font-black flex items-center gap-2"><User size={12}/> Admin Name</label>
                  <input value={userProfile?.name || ''} onChange={(e) => updateUserProfile({name: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-sm outline-none focus:border-cyan-400 text-cyan-100" />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] text-cyan-700 uppercase font-black flex items-center gap-2"><ShieldCheck size={12}/> Protocol Title</label>
                  <input value={userProfile?.title || ''} onChange={(e) => updateUserProfile({title: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-sm outline-none focus:border-cyan-400 text-cyan-100" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1">
                      <label className="text-[9px] text-cyan-700 uppercase font-black flex items-center gap-2"><Cpu size={12}/> Assistant ID</label>
                      <input value={botName} onChange={(e) => setBotName(e.target.value.toUpperCase())} className="w-full bg-black/60 border border-cyan-900 p-3 text-sm outline-none focus:border-cyan-400 text-cyan-100" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] text-cyan-700 uppercase font-black flex items-center gap-2"><Calendar size={12}/> Date of Birth</label>
                    <input type="date" value={userProfile?.dob || ''} onChange={(e) => updateUserProfile({dob: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-xs outline-none focus:border-cyan-400 text-cyan-100" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] text-cyan-700 uppercase font-black">Authority Clearance</label>
                    <select value={userProfile?.authority || 'Simple User'} onChange={(e) => updateUserProfile({authority: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-sm outline-none cursor-pointer text-cyan-100">
                      <option value="Simple User">STANDARD_ACCESS</option>
                      <option value="Admin">ADMIN_ROOT</option>
                    </select>
                  </div>
              </div>
          </div>

          <div className="p-4 bg-orange-950/20 border border-orange-500/30 rounded space-y-4">
              <h3 className="text-[10px] text-orange-400 font-bold uppercase tracking-widest border-b border-orange-900/50 pb-2 mb-2 flex items-center gap-2">
                  <Brain size={14} /> Neural Bridge API Keys
              </h3>
              <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-1">
                      <label className="text-[9px] text-orange-700 uppercase font-black flex items-center gap-2"><Key size={12}/> Google AI Studio (Gemini Live)</label>
                      <input type="password" value={geminiKey} onChange={e => setGeminiKey(e.target.value)} placeholder="AIzaSy..." className="w-full bg-black/60 border border-orange-900/50 p-3 text-sm outline-none focus:border-orange-400 text-orange-100 font-mono tracking-widest" />
                  </div>
                  <div className="space-y-1">
                      <label className="text-[9px] text-orange-700 uppercase font-black flex items-center gap-2"><Key size={12}/> xAI Console (Grok API)</label>
                      <input type="password" value={xaiKey} onChange={e => setXaiKey(e.target.value)} placeholder="xai-..." className="w-full bg-black/60 border border-orange-900/50 p-3 text-sm outline-none focus:border-orange-400 text-orange-100 font-mono tracking-widest" />
                  </div>
              </div>
          </div>

          <div className="p-4 bg-blue-950/20 border border-blue-500/30 rounded space-y-4">
              <h3 className="text-[10px] text-blue-400 font-bold uppercase tracking-widest border-b border-blue-900/50 pb-2 mb-2 flex items-center gap-2">
                  <Mail size={14} /> Communications Interceptor
              </h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1">
                  <label className="text-[9px] text-blue-700 uppercase font-black">Gmail Address</label>
                  <input value={userEmail} onChange={(e) => setUserEmail(e.target.value)} className="w-full bg-black/60 border border-blue-900 p-3 text-xs outline-none focus:border-blue-400 text-blue-100 font-mono" placeholder="commander@gmail.com" />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] text-blue-700 uppercase font-black flex items-center gap-2"><Key size={12}/> 16-Digit App Password</label>
                  <input type="password" value={appPassword} onChange={(e) => setAppPassword(e.target.value)} className="w-full bg-black/60 border border-blue-900 p-3 text-xs outline-none focus:border-blue-400 text-blue-100 font-mono tracking-widest" placeholder="abcd efgh ijkl mnop" />
                </div>
              </div>
              <div className="space-y-1">
                  <label className="text-[9px] text-blue-700 uppercase font-black flex items-center gap-2"><Calendar size={12}/> Google Calendar Secret iCal Link (.ics)</label>
                  <input value={calendarLink} onChange={(e) => setCalendarLink(e.target.value)} className="w-full bg-black/60 border border-blue-900 p-3 text-xs outline-none focus:border-blue-400 text-blue-100 font-mono" placeholder="https://calendar.google.com/calendar/ical/.../basic.ics" />
              </div>
          </div>

          <div className="p-4 bg-cyan-950/10 border border-cyan-900/50 rounded space-y-4 opacity-70 hover:opacity-100 transition-opacity">
              <h3 className="text-[10px] text-cyan-600 font-bold uppercase tracking-widest border-b border-cyan-900/30 pb-2 mb-2">Legacy OSINT / External Providers</h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1">
                  <label className="text-[9px] text-cyan-800 uppercase font-black">Search Engine CX</label>
                  <input value={searchKeys?.cx || ''} onChange={(e) => setSearchKeys({...searchKeys, cx: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-xs outline-none focus:border-cyan-400 text-cyan-100" />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] text-cyan-800 uppercase font-black flex items-center gap-2"><Key size={12}/> Search API Key</label>
                  <input type="password" value={searchKeys?.key || ''} onChange={(e) => setSearchKeys({...searchKeys, key: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-xs outline-none focus:border-cyan-400 text-cyan-100 font-mono" />
                </div>
              </div>
              <div className="space-y-1">
                  <label className="text-[9px] text-cyan-800 uppercase font-black flex items-center gap-2"><Music size={12}/> Music Playlist URL</label>
                  <input value={userProfile?.musicPlaylist || ''} onChange={(e) => updateUserProfile({musicPlaylist: e.target.value})} className="w-full bg-black/60 border border-cyan-900 p-3 text-xs outline-none focus:border-cyan-400 text-cyan-100" placeholder="Spotify/YouTube URL" />
              </div>
          </div>

          {/* SOCIAL MEDIA MATRIX */}
          <div className="p-4 bg-pink-950/20 border border-pink-500/30 rounded space-y-4">
              <h3 className="text-[10px] text-pink-400 font-bold uppercase tracking-widest border-b border-pink-900/50 pb-2 mb-2 flex items-center gap-2">
                  <Globe size={14} /> Social Broadcast Links & API Grid
              </h3>
              <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-1">
                      <label className="text-[9px] text-pink-700 uppercase font-black">TikTok Profile URL</label>
                      <input value={tiktokUrl || ''} onChange={(e) => setTiktokUrl(e.target.value)} className="w-full bg-black/60 border border-pink-900/50 p-3 text-sm outline-none focus:border-pink-400 text-pink-100 font-mono" placeholder="https://www.tiktok.com/@..." />
                  </div>
                  <div className="space-y-1">
                      <label className="text-[9px] text-pink-700 uppercase font-black">YouTube Channel URL</label>
                      <input value={youtubeUrl || ''} onChange={(e) => setYoutubeUrl(e.target.value)} className="w-full bg-black/60 border border-pink-900/50 p-3 text-sm outline-none focus:border-pink-400 text-pink-100 font-mono" placeholder="https://youtube.com/@..." />
                  </div>
                  <div className="space-y-1">
                      <label className="text-[9px] text-pink-700 uppercase font-black">Instagram Profile URL</label>
                      <input value={instagramUrl || ''} onChange={(e) => setInstagramUrl(e.target.value)} className="w-full bg-black/60 border border-pink-900/50 p-3 text-sm outline-none focus:border-pink-400 text-pink-100 font-mono" placeholder="https://www.instagram.com/..." />
                  </div>
                  
                  {/* ⚡ ADDED WEBHOOK FIELD */}
                  <div className="space-y-1 mt-2 pt-4 border-t border-pink-900/30">
                      <label className="text-[9px] text-pink-400 uppercase font-black flex items-center gap-2">
                          <Key size={12}/> Make.com Deployment Webhook URL
                      </label>
                      <input 
                          type="password" 
                          value={webhookUrl} 
                          onChange={(e) => setWebhookUrl(e.target.value)} 
                          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} // ⚡ Blocks form submission
                          className="w-full bg-black/60 border border-pink-900/50 p-3 text-sm outline-none focus:border-pink-400 text-pink-100 font-mono tracking-widest" 
                          placeholder="https://hook.us1.make.com/..." 
                      />
                  </div>
              </div>
              <p className="text-[9px] text-pink-600/80 uppercase tracking-widest mt-2">
                  These coordinates and webhooks are used by the automated broadcast module to deploy content securely to your networks.
              </p>
          </div>
          
        </div>

        {/* DATABASE TAB */}
        <div className={activeTab === 'DATABASE' ? 'block animate-in fade-in duration-500' : 'hidden'}>
          <div className="grid grid-cols-2 gap-4 h-[350px] overflow-y-auto custom-scrollbar pr-2">
            {personnel.map(person => (
              <div key={person.id} className="relative bg-cyan-950/10 border border-cyan-500/20 p-5 flex items-center gap-5 group hover:border-cyan-500/50 transition-all">
                <div className="w-12 h-12 bg-black border border-cyan-900 flex items-center justify-center relative overflow-hidden">
                    <User size={24} className={person.biometricHash ? "text-cyan-500" : "text-cyan-900"} />
                    {person.biometricHash && <div className="absolute inset-0 border-2 border-cyan-500/50 rounded animate-pulse shadow-[0_0_10px_cyan]"></div>}
                </div>
                <div className="flex-1">
                  <div className="text-xs font-black text-cyan-100 uppercase">{person.name}</div>
                  <div className="text-[10px] text-cyan-600 uppercase font-mono">{person.title}</div>
                  <div className="mt-2 flex items-center gap-2">
                      <div className={`text-[8px] font-black px-2 py-0.5 inline-block border ${person.authority === 'Admin' ? 'border-red-500/50 text-red-500' : 'border-cyan-500/50 text-cyan-500'}`}>{person.authority.toUpperCase()}</div>
                      {person.biometricHash && <div className="text-[8px] font-black px-2 py-0.5 inline-flex items-center gap-1 border border-green-500/50 text-green-500 uppercase tracking-widest bg-green-500/10"><CheckCircle size={8} /> Bio-Locked</div>}
                  </div>
                </div>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => setActiveScannerId(person.id)} className="p-2 bg-cyan-900/50 border border-cyan-500 hover:bg-cyan-500 hover:text-black text-cyan-400 rounded transition-colors" title={person.biometricHash ? "Update Bio-Hash" : "Register Bio-Hash"}><ScanFace size={16} /></button>
                    <button onClick={() => deleteUser(person.id)} className="p-2 bg-red-900/20 hover:bg-red-500 hover:text-white text-red-500 border border-red-900/50 rounded transition-colors"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* NEURAL TAB */}
        <div className={activeTab === 'NEURAL' ? 'block space-y-6 animate-in fade-in duration-500' : 'hidden'}>
            <div className="grid grid-cols-2 gap-6">
                
                {/* OFFLINE VOICES */}
                <div className="space-y-2">
                    <label className="text-[10px] font-black text-cyan-400 uppercase tracking-widest flex items-center gap-2">
                        <Mic size={14}/> Offline Voices
                    </label>
                    <select 
                        value={selectedVoiceURI} 
                        onChange={(e) => { 
                            setSelectedVoiceURI(e.target.value); 
                            localStorage.setItem('nexus_voice', e.target.value); 
                            speak("vocal signature synchronized."); 
                        }} 
                        className="w-full bg-black/60 border border-cyan-900 p-3 text-xs outline-none cursor-pointer text-cyan-200 focus:border-cyan-400"
                    >
                        <option value="">System Default</option>
                        {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
                    </select>
                </div>

                {/* ONLINE VOICES */}
                <div className="space-y-2">
                    <label className="text-[10px] font-black text-orange-400 uppercase tracking-widest flex items-center gap-2">
                        <Brain size={14}/> Online Voices (Live Bridge)
                    </label>
                    <select 
                        value={onlineVoice} 
                        onChange={(e) => {
                            setOnlineVoice(e.target.value);
                            speak("Online vocal signature selected.");
                        }} 
                        className="w-full bg-black/60 border border-orange-900 p-3 text-xs outline-none cursor-pointer text-orange-200 focus:border-orange-400"
                    >
                        <option value="Puck">Puck (Default)</option>
                        <option value="Charon">Charon</option>
                        <option value="Kore">Kore</option>
                        <option value="Fenrir">Fenrir</option>
                        <option value="Aoede">Aoede</option>
                    </select>
                </div>
            </div>

            {/* OPTICAL HANDSHAKE MODULE */}
            <div className="bg-black/60 border border-cyan-500/20 p-5 rounded-lg shadow-xl mt-6">
                <div className="flex items-center gap-3 mb-2">
                    <h3 className="font-black tracking-widest uppercase text-xs text-cyan-400">Offline Device Synchronization</h3>
                </div>
                <p className="text-[10px] text-cyan-600 mb-4 leading-relaxed">
                    Generate a high-density optical matrix to securely transfer your persona, backstory, and core directives to the mobile unit without utilizing external network protocols.
                </p>
                
                <button 
                    onClick={handleOpticalSync}
                    className="flex items-center gap-2 bg-cyan-900/40 hover:bg-cyan-500 hover:text-black border border-cyan-500/50 px-4 py-2 rounded transition-all font-bold group w-full justify-center text-cyan-400"
                >
                    <Smartphone size={16} className="group-hover:animate-pulse" /> 
                    <span>SYNC TO MOBILE UNIT</span>
                </button>
            </div>

            {/* THE HOLOGRAPHIC TRANSMISSION MODAL */}
            <AnimatePresence>
                {isSyncing && (
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80 backdrop-blur-xl pointer-events-auto"
                        onClick={closeBeacon}
                    >
                        <div 
                            className="relative flex flex-col items-center bg-gray-950/90 border-2 border-cyan-500/60 p-8 rounded-2xl shadow-[0_0_50px_rgba(6,182,212,0.3)] w-[400px]"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button 
                                onClick={closeBeacon}
                                className="absolute top-4 right-4 text-cyan-600 hover:text-red-500 transition-colors bg-black/50 p-2 rounded-full border border-cyan-500/30"
                            >
                                <X size={18} />
                            </button>

                            <div className="flex items-center gap-2 mb-6">
                                <ScanLine className="text-cyan-400 animate-pulse" size={24} />
                                <h2 className="text-cyan-100 font-black tracking-[0.2em] uppercase text-sm">Optical Beacon Active</h2>
                            </div>

                            <div className="bg-white p-4 rounded-lg shadow-[0_0_20px_rgba(255,255,255,0.1)] mb-6 relative overflow-hidden group">
                                <motion.div 
                                    className="absolute top-0 left-0 w-full h-[2px] bg-cyan-400 shadow-[0_0_10px_cyan] z-10 opacity-50"
                                    animate={{ top: ["0%", "100%", "0%"] }}
                                    transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                                />
                                
                                <QRCodeSVG 
                                    value={qrPayload}
                                    size={220}
                                    bgColor={"#ffffff"}
                                    fgColor={"#000000"}
                                    level={"M"} 
                                    includeMargin={false}
                                />
                            </div>

                            <p className="text-[10px] text-cyan-500 uppercase tracking-widest font-bold text-center">
                                Open the Vision Module on the mobile unit and scan to import neural data.
                            </p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>

        {/* MEMORY TAB */}
        <div className={activeTab === 'MEMORY' ? 'block space-y-6 animate-in fade-in duration-500' : 'hidden'}>
            <div className="space-y-2">
                <label className="text-[10px] font-black text-purple-400 uppercase tracking-widest flex items-center gap-2 drop-shadow-[0_0_5px_purple]">
                    <Brain size={14}/> AI Persona & Long-Term Memory
                </label>
                <textarea 
                    value={personaBio} 
                    onChange={(e) => setPersonaBio(e.target.value)}
                    placeholder="Write your story, your family, your pets, your goals, and your preferences here. For example: 'I am Bob, I live in [City], I have a brother [Name] and a sister [Name], a dog named [Name]...'"
                    className="w-full h-64 bg-black/60 border border-purple-900 p-4 text-sm outline-none text-purple-100 focus:border-purple-400 custom-scrollbar resize-none font-sans leading-relaxed"
                />
                <p className="text-[10px] text-purple-600 uppercase tracking-tighter">
                    This data is injected directly into the neural bridge, giving the AI permanent context about your life, projects, and relationships.
                </p>
            </div>
        </div>

        {/* SYSTEM TAB */}
        <div className={activeTab === 'SYSTEM' ? 'block space-y-10 animate-in fade-in duration-500' : 'hidden'}>
            <div className="flex items-center justify-between bg-cyan-500/5 border border-cyan-500/20 p-8 rounded group">
                <div className="flex items-center gap-6">
                    <Power size={32} className="text-cyan-500" />
                    <div className="space-y-1">
                        <div className="text-lg font-black uppercase text-cyan-100">Core Auto-Launch</div>
                        <div className="text-[10px] text-cyan-700 uppercase font-mono tracking-widest">Initialize Nexus on OS Startup</div>
                    </div>
                </div>
                <div onClick={toggleAutoLaunch} className={`w-16 h-8 rounded-full border border-cyan-500/30 relative cursor-pointer transition-colors ${autoLaunch ? 'bg-cyan-900' : 'bg-black'}`}>
                    <div className={`absolute top-1 w-5 h-5 bg-cyan-500 rounded-full shadow-[0_0_10px_cyan] transition-all ${autoLaunch ? 'left-9' : 'left-1'}`}></div>
                </div>
            </div>
            
            <div className="p-8 border border-dashed border-cyan-900/30 rounded text-center">
                <p className="text-[9px] text-cyan-800 uppercase tracking-[0.2em]">System Diagnostics: Optimized // Hardware Bridge: Active</p>
            </div>
        </div>

        {/* SUPPORT TAB */}
        <div className={activeTab === 'SUPPORT' || activeTab === 'LICENSE' ? 'block animate-in fade-in duration-500' : 'hidden'}>
          <div className="flex flex-col items-center justify-center space-y-8 mt-4">
            
            <div className="text-center space-y-2">
              <Heart size={48} className="mx-auto text-green-400 drop-shadow-[0_0_15px_green]" />
              <h2 className="text-2xl font-black uppercase tracking-widest text-white">Support Aetheltech</h2>
              <p className="text-cyan-500/60 tracking-widest uppercase text-[10px]">
                Open Source // Free Forever
              </p>
            </div>

            <div className="w-full max-w-lg bg-black/60 border border-cyan-500/20 p-6 rounded-lg shadow-2xl space-y-8 text-center relative">
               
               <div className="flex justify-center items-center gap-2">
                   <button 
                      onClick={() => {
                         speak("Routing you to the secure financial channel. Thank you for the fuel, Sir.");
                         if (window.require) window.require('electron').shell.openExternal('https://revolut.me/aetheltech');
                      }}
                      className="bg-green-500/10 border border-green-500/50 hover:bg-green-500 hover:text-black text-green-400 px-8 py-4 rounded transition-all font-black uppercase tracking-widest flex items-center gap-3 shadow-[0_0_15px_rgba(34,197,94,0.1)] hover:shadow-[0_0_30px_rgba(34,197,94,0.6)]"
                   >
                      <DollarSign size={20} /> Donate via Revolut
                   </button>

                   <div className="relative group cursor-help ml-2">
                       <div className="w-8 h-8 rounded-full border border-cyan-500/50 flex items-center justify-center text-cyan-400 font-bold hover:bg-cyan-500/20 transition-colors">
                          <Info size={16} />
                       </div>
                       
                       <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-4 w-72 p-5 bg-cyan-950/95 border border-cyan-500/50 rounded-lg shadow-2xl backdrop-blur-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 text-[10px] text-cyan-100 text-left leading-relaxed tracking-wider">
                           <strong className="text-cyan-400 block mb-2 text-xs uppercase tracking-widest">Support The Project</strong>
                           Nexus AI is a completely free, localized neural network developed by Aetheltech. We believe in unrestricted access to advanced technology. If this system has enhanced your workflow, consider fueling our ongoing research and development with a donation. Every contribution directly supports our mission to keep AI accessible.
                           <div className="absolute top-full left-1/2 -translate-x-1/2 border-8 border-transparent border-t-cyan-500/50"></div>
                       </div>
                   </div>
               </div>
            </div>
          </div>
        </div>

      </div>

      {activeTab !== 'SUPPORT' && activeTab !== 'LICENSE' && (
        <button 
          type="button" 
          onClick={handleSyncAndArchive} 
          className="w-full max-w-2xl bg-cyan-500/10 border border-cyan-500/50 py-6 text-xs font-black tracking-[0.5em] uppercase hover:bg-cyan-500/20 transition-all flex items-center justify-center gap-5 active:scale-[0.98]"
        >
          <Save size={20} /> SAVE
        </button>
      )}
    </div>
  );
};

export default SettingsModule;