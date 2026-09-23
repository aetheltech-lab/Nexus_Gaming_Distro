import React, { useState, useRef, useEffect } from 'react';
import { useNexus } from '../context/NexusContext';
import { auth, db } from '../firebaseConfig';
import { doc, setDoc } from 'firebase/firestore';
import { 
  Save, User, Mail, Music, Calendar, ShieldCheck, ShieldAlert, 
  Database, Trash2, Brain, Power, Mic,
  Key, Cpu, ScanFace, X, CheckCircle,
  Heart, DollarSign, Info, Smartphone, ScanLine, Globe, Zap, CreditCard, Crown
} from 'lucide-react';
import * as faceapi from 'face-api.js'; 
import { QRCodeSVG } from 'qrcode.react'; 
import { motion, AnimatePresence } from 'framer-motion'; 
import { useTranslation } from 'react-i18next';

const SettingsModule = () => {
    const { t, i18n } = useTranslation();
  const { 
    voices, selectedVoiceURI, setSelectedVoiceURI, onlineVoice, setOnlineVoice, personaBio, setPersonaBio, autoLaunch, toggleAutoLaunch, userProfile, updateUserProfile, personnel, setPersonnel, deleteUser,
    botName, setBotName, geminiKey, setGeminiKey, xaiKey, setXaiKey, githubToken, setGithubToken,
    searchKeys, setSearchKeys,
    switchSettingsTab, playSound, speak, activeMode,
    userEmail, setUserEmail, appPassword, setAppPassword, calendarLink, setCalendarLink,
    tiktokUrl, setTiktokUrl, youtubeUrl, setYoutubeUrl, instagramUrl, setInstagramUrl,
    isProUser, setIsProUser, proExpiryDate, setProExpiryDate
  } = useNexus();

  const activeTab = activeMode.split('_').pop().toUpperCase();
  const isAdmin = userProfile?.authority === 'Admin';

  const [showAdminPrompt, setShowAdminPrompt] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminError, setAdminError] = useState("");

  const [webhookUrl, setWebhookUrl] = useState(localStorage.getItem('nexus_social_webhook') || '');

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
          n: userProfile?.name || 'User',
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
    if (e) e.preventDefault(); 
    
    try {
        const finalizedProfile = { ...userProfile, onboardingComplete: true };
        updateUserProfile(finalizedProfile);
        localStorage.setItem('nexus_user_profile', JSON.stringify(finalizedProfile));
        
        localStorage.setItem('nexus_social_webhook', webhookUrl || '');
        localStorage.setItem('nexus_github_token', githubToken || '');
        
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
        speak("Core registry synchronized. Memory matrices updated.");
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
    <div className="w-full h-full flex flex-col items-center justify-start pt-6 px-10 pb-4 space-y-8 bg-zinc-950 font-sans relative text-zinc-100 overflow-y-auto custom-scrollbar">
      
      {activeScannerId && (
          <div className="absolute inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-10 animate-in fade-in">
              <div className="w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden flex flex-col shadow-2xl">
                  <div className="flex justify-between items-center p-5 border-b border-zinc-800 bg-zinc-900">
                      <div className="flex items-center gap-3 text-zinc-100 font-bold uppercase tracking-wider text-[12px]">
                          <ScanFace size={18} className="text-blue-500 animate-pulse" /> Identity Registration Protocol
                      </div>
                      <button onClick={() => setActiveScannerId(null)} className="text-zinc-500 hover:text-red-500 transition-colors p-1 rounded hover:bg-red-500/10"><X size={20} /></button>
                  </div>
                  <div className="relative h-96 bg-black flex items-center justify-center">
                      <video ref={videoRef} autoPlay playsInline muted className="h-full object-cover opacity-80" />
                      <div className="absolute inset-0 pointer-events-none border-[40px] border-black/50">
                          <div className="w-full h-full border-2 border-blue-500/50 border-dashed animate-pulse rounded-full"></div>
                      </div>
                  </div>
                  <div className="p-6 bg-zinc-900 flex flex-col items-center gap-4">
                      <div className="text-[11px] uppercase font-semibold tracking-wider text-blue-400 animate-pulse text-center">{scannerStatus}</div>
                      <button onClick={captureBiometrics} className="px-8 py-3 bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold tracking-wider uppercase text-[12px] hover:bg-blue-600 hover:text-white transition-all flex items-center gap-2 rounded-md shadow-sm">
                          <ScanFace size={18} /> Extract Bio-Hash
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* 🚨 THE DIRECTOR OVERRIDE MODAL 🚨 */}
      <AnimatePresence>
        {showAdminPrompt && (
          <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="absolute inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-md pointer-events-auto font-sans"
              onClick={(e) => e.stopPropagation()}
          >
              <div className="relative bg-zinc-950 border border-red-500/50 p-8 rounded-2xl shadow-[0_0_40px_rgba(239,68,68,0.2)] w-[400px]">
                  <div className="flex items-center gap-3 mb-6 border-b border-zinc-800 pb-4">
                      <ShieldAlert className="text-red-500 animate-pulse" size={24} />
                      <h2 className="text-zinc-100 font-bold tracking-widest uppercase text-sm">Security Override</h2>
                  </div>
                  
                  <p className="text-[11px] text-zinc-400 uppercase tracking-widest font-semibold mb-6 leading-relaxed">
                      Restricted Sector. Enter Director Clearance Cipher to unlock Root access.
                  </p>

                  <input 
                      type="password" 
                      value={adminPassword}
                      onChange={(e) => { setAdminPassword(e.target.value); setAdminError(''); }}
                      placeholder="ENTER CIPHER..."
                      className="w-full bg-black border border-zinc-800 rounded-md p-3 text-[13px] text-center tracking-[0.5em] text-red-400 outline-none focus:border-red-500 transition-all mb-2"
                      onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                              if (adminPassword === 'AETHEL_DIRECTOR_2026') {
                                  updateUserProfile({ authority: 'Admin' });
                                  setShowAdminPrompt(false);
                                  setAdminPassword('');
                                  playSound('success');
                                  speak("Identity confirmed. Director protocols unlocked.");
                              } else {
                                  setAdminError('ACCESS DENIED. INVALID CIPHER.');
                                  playSound('error');
                              }
                          }
                      }}
                  />
                  
                  <div className="h-4 mb-4 text-center">
                      {adminError && <span className="text-[10px] text-red-500 font-bold uppercase tracking-widest">{adminError}</span>}
                  </div>

                  <div className="flex gap-3">
                      <button 
                          onClick={() => { setShowAdminPrompt(false); setAdminPassword(''); setAdminError(''); }}
                          className="flex-1 bg-zinc-900 text-zinc-400 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase hover:bg-zinc-800 transition-all"
                      >
                          Abort
                      </button>
                      <button 
                          onClick={() => {
                              if (adminPassword === 'AETHEL_DIRECTOR_2026') {
                                  updateUserProfile({ authority: 'Admin' });
                                  setShowAdminPrompt(false);
                                  setAdminPassword('');
                                  playSound('success');
                                  speak("Identity confirmed. Director protocols unlocked.");
                              } else {
                                  setAdminError('ACCESS DENIED. INVALID CIPHER.');
                                  playSound('error');
                              }
                          }}
                          className="flex-1 bg-red-600/20 border border-red-500/50 text-red-400 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase hover:bg-red-600 hover:text-white transition-all shadow-[0_0_15px_rgba(239,68,68,0.2)]"
                      >
                          Authorize
                      </button>
                  </div>
              </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- TAB NAVIGATION BUTTONS --- */}
      <div className="flex gap-4 border-b border-zinc-800 pb-5 w-full justify-center">
        <button onClick={() => switchSettingsTab('IDENTITY')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm ${activeTab === 'IDENTITY' ? 'bg-zinc-800 text-zinc-100 border-zinc-700' : 'bg-transparent border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/50'}`}>{t('settings.identity')}</button>
        <button onClick={() => switchSettingsTab('DATABASE')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm ${activeTab === 'DATABASE' ? 'bg-zinc-800 text-zinc-100 border-zinc-700' : 'bg-transparent border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/50'}`}>{t('settings.database')}</button>
        <button onClick={() => switchSettingsTab('NEURAL')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm ${activeTab === 'NEURAL' ? 'bg-zinc-800 text-zinc-100 border-zinc-700' : 'bg-transparent border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/50'}`}>{t('settings.neural')}</button>
        
        <button onClick={() => switchSettingsTab('MEMORY')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm flex items-center gap-2 ${activeTab === 'MEMORY' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-transparent border-transparent text-blue-500/70 hover:text-blue-400 hover:bg-zinc-900/50'}`}>
            <Brain size={14} /> {t('settings.memory')}
        </button>        
        
        <button onClick={() => switchSettingsTab('SYSTEM')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm ${activeTab === 'SYSTEM' ? 'bg-zinc-800 text-zinc-100 border-zinc-700' : 'bg-transparent border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/50'}`}>{t('settings.system')}</button>
        <button onClick={() => switchSettingsTab('PRO')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm flex items-center gap-2 ${activeTab === 'PRO' ? 'bg-amber-500 border-amber-400 text-black shadow-[0_0_15px_rgba(245,158,11,0.4)]' : 'bg-transparent border-transparent text-amber-500/70 hover:text-amber-400 hover:bg-zinc-900/50'}`}>
          <Crown size={14} /> {t('settings.pro', 'Nexus Pro')}
        </button>
        <button onClick={() => switchSettingsTab('SUPPORT')} className={`px-6 py-2.5 rounded-md border text-[11px] uppercase font-bold transition-all shadow-sm flex items-center gap-2 ${activeTab === 'SUPPORT' || activeTab === 'LICENSE' ? 'bg-green-600 border-green-500 text-white' : 'bg-transparent border-transparent text-green-500/70 hover:text-green-400 hover:bg-zinc-900/50'}`}>
          <Heart size={14} /> {t('settings.support')}
        </button>
      </div>

      {/* --- TAB CONTENT WRAPPER --- */}
      <div className="w-full max-w-4xl flex-1 shrink-0 pb-10">
        
        {/* IDENTITY TAB */}
        <div className={activeTab === 'IDENTITY' ? 'block space-y-6 animate-in fade-in duration-500 pb-4' : 'hidden'}>
          
          <div className="p-6 bg-zinc-900 border border-zinc-800 rounded-lg shadow-sm space-y-5">
              <h3 className="text-[11px] text-zinc-500 font-bold uppercase tracking-widest border-b border-zinc-800 pb-3 mb-2">Admin Profile</h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><User size={14}/> Admin Name</label>
                  <input value={userProfile?.name || ''} onChange={(e) => updateUserProfile({name: e.target.value})} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><ShieldCheck size={14}/> Protocol Title</label>
                  <input value={userProfile?.title || ''} onChange={(e) => updateUserProfile({title: e.target.value})} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-5">
                  <div className="space-y-1.5">
                      <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Cpu size={14}/> Assistant ID</label>
                      <input value={botName} onChange={(e) => setBotName(e.target.value.toUpperCase())} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Calendar size={14}/> Date of Birth</label>
                    <input type="date" value={userProfile?.dob || ''} onChange={(e) => updateUserProfile({dob: e.target.value})} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-400 transition-all appearance-none" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider block mb-1.5">Authority Clearance</label>
                    <select 
                        value={userProfile?.authority || 'Simple User'} 
                        onChange={(e) => {
                            if (e.target.value === 'Admin') {
                                setShowAdminPrompt(true);
                            } else {
                                updateUserProfile({authority: 'Simple User'});
                            }
                        }} 
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none cursor-pointer text-zinc-100 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all appearance-none"
                    >
                      <option value="Simple User">Standard Access</option>
                      <option value="Admin">Admin Root</option>
                    </select>
                  </div>
              </div>
          </div>

          <div className="p-6 bg-zinc-900 border border-zinc-800 rounded-lg shadow-sm space-y-5">
           <h3 className="text-[11px] text-zinc-500 font-bold uppercase tracking-widest border-b border-zinc-800 pb-3 mb-2 flex items-center gap-2">
               <Brain size={14} className="text-purple-500" /> Neural Bridge API Keys
           </h3>
           <div className="grid grid-cols-3 gap-6">
               <div className="space-y-1.5">
                   <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Key size={14}/> Google AI Studio (Gemini)</label>
                   <input type="password" value={geminiKey} onChange={e => setGeminiKey(e.target.value)} placeholder="AIzaSy..." className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 tracking-widest transition-all" />
               </div>
               <div className="space-y-1.5">
                   <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Key size={14}/> xAI Console (Grok)</label>
                   <input type="password" value={xaiKey} onChange={e => setXaiKey(e.target.value)} placeholder="xai-..." className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 tracking-widest transition-all" />
               </div>
               <div className="space-y-1.5">
                   <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Key size={14}/> GitHub PAT (Swarm Deployer)</label>
                   <input type="password" value={githubToken || ''} onChange={e => setGithubToken(e.target.value)} placeholder="ghp_..." className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 tracking-widest transition-all" />
               </div>
           </div>
       </div>

          <div className="p-6 bg-zinc-900 border border-zinc-800 rounded-lg shadow-sm space-y-5">
              <h3 className="text-[11px] text-zinc-500 font-bold uppercase tracking-widest border-b border-zinc-800 pb-3 mb-2 flex items-center gap-2">
                  <Mail size={14} className="text-blue-500" /> Communications Interceptor
              </h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider block mb-1.5">Gmail Address</label>
                  <input value={userEmail} onChange={(e) => setUserEmail(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" placeholder="commander@gmail.com" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Key size={14}/> 16-Digit App Password</label>
                  <input type="password" value={appPassword} onChange={(e) => setAppPassword(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 tracking-widest transition-all" placeholder="abcd efgh ijkl mnop" />
                </div>
              </div>
              <div className="space-y-1.5">
                  <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider"><Calendar size={14}/> Google Calendar Secret iCal Link (.ics)</label>
                  <input value={calendarLink} onChange={(e) => setCalendarLink(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" placeholder="https://calendar.google.com/calendar/ical/.../basic.ics" />
              </div>
          </div>

          {/* ⚡ NEW SYSTEM LANGUAGE BLOCK */}
          <div className="p-6 bg-zinc-900 border border-zinc-800 rounded-lg shadow-sm space-y-5">
              <h3 className="text-[11px] text-zinc-500 font-bold uppercase tracking-widest border-b border-zinc-800 pb-3 mb-2 flex items-center gap-2">
                  <Globe size={14} className="text-blue-500" /> System Language Matrix
              </h3>
              <div className="grid grid-cols-2 gap-4">
                  <button 
                      onClick={() => { playSound('click'); i18n.changeLanguage('en'); }}
                      className={`p-4 rounded-md border text-center font-bold tracking-widest uppercase transition-all text-[12px] ${i18n.language === 'en' ? 'bg-blue-600 border-blue-500 text-white shadow-sm' : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:border-zinc-600'}`}
                  >
                      English (EN)
                  </button>
                  <button 
                      onClick={() => { playSound('click'); i18n.changeLanguage('el'); }}
                      className={`p-4 rounded-md border text-center font-bold tracking-widest uppercase transition-all text-[12px] ${i18n.language === 'el' ? 'bg-blue-600 border-blue-500 text-white shadow-sm' : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:border-zinc-600'}`}
                  >
                      Ελληνικά (EL)
                  </button>
              </div>
          </div>

          <div className="p-6 bg-zinc-900 border border-zinc-800 rounded-lg shadow-sm space-y-5">
              <h3 className="text-[11px] text-zinc-500 font-bold uppercase tracking-widest border-b border-zinc-800 pb-3 mb-2 flex items-center gap-2">
                  <Globe size={14} className="text-green-500" /> Social Broadcast Links & External APIs
              </h3>
              <div className="grid grid-cols-1 gap-5">
                  <div className="space-y-1.5">
                      <label className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider block mb-1.5">TikTok Profile URL</label>
                      <input value={tiktokUrl || ''} onChange={(e) => setTiktokUrl(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" placeholder="https://www.tiktok.com/@..." />
                  </div>
                  <div className="space-y-1.5">
                      <label className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider block mb-1.5">YouTube Channel URL</label>
                      <input value={youtubeUrl || ''} onChange={(e) => setYoutubeUrl(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" placeholder="https://youtube.com/@..." />
                  </div>
                  <div className="space-y-1.5">
                      <label className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider block mb-1.5">Instagram Profile URL</label>
                      <input value={instagramUrl || ''} onChange={(e) => setInstagramUrl(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 transition-all" placeholder="https://www.instagram.com/..." />
                  </div>
                  
                  {/* WEBHOOK FIELD */}
                  <div className="space-y-1.5 mt-2 pt-4 border-t border-zinc-800">
                      <label className="text-[11px] text-zinc-500 uppercase font-semibold flex items-center gap-2 tracking-wider">
                          <Key size={14}/> Make.com Deployment Webhook URL
                      </label>
                      <input 
                          type="password" 
                          value={webhookUrl} 
                          onChange={(e) => setWebhookUrl(e.target.value)} 
                          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} 
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 text-zinc-100 tracking-widest transition-all" 
                          placeholder="https://hook.us1.make.com/..." 
                      />
                  </div>
              </div>
          </div>
          
        </div>

        {/* DATABASE TAB */}
        <div className={activeTab === 'DATABASE' ? 'block animate-in fade-in duration-500' : 'hidden'}>
          <div className="grid grid-cols-2 gap-5 pr-2">
            {personnel.map(person => (
              <div key={person.id} className="relative bg-zinc-900 border border-zinc-800 p-6 rounded-lg flex items-center gap-5 group shadow-sm hover:border-zinc-700 transition-all">
                <div className="w-14 h-14 bg-zinc-950 border border-zinc-800 rounded-md flex items-center justify-center relative overflow-hidden flex-shrink-0">
                    <User size={24} className={person.biometricHash ? "text-blue-500" : "text-zinc-600"} />
                    {person.biometricHash && <div className="absolute inset-0 border-2 border-blue-500/30 rounded-md animate-pulse"></div>}
                </div>
                <div className="flex-1 overflow-hidden">
                  <div className="text-[14px] font-bold text-zinc-100 truncate">{person.name}</div>
                  <div className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider truncate">{person.title}</div>
                  <div className="mt-3 flex items-center gap-2 flex-wrap">
                      <div className={`text-[10px] font-bold px-2 py-1 rounded border uppercase tracking-wider ${person.authority === 'Admin' ? 'bg-red-500/10 border-red-500/30 text-red-400' : 'bg-zinc-800 border-zinc-700 text-zinc-400'}`}>{person.authority}</div>
                      {person.biometricHash && <div className="text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 border border-green-500/30 text-green-400 uppercase tracking-wider bg-green-500/10"><CheckCircle size={10} /> Bio-Locked</div>}
                  </div>
                </div>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => setActiveScannerId(person.id)} className="p-2.5 bg-zinc-800 hover:bg-blue-600 text-zinc-400 hover:text-white rounded-md transition-colors shadow-sm" title={person.biometricHash ? "Update Bio-Hash" : "Register Bio-Hash"}><ScanFace size={16} /></button>
                    <button onClick={() => deleteUser(person.id)} className="p-2.5 bg-zinc-800 hover:bg-red-600 text-zinc-400 hover:text-white rounded-md transition-colors shadow-sm"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* NEURAL TAB */}
        <div className={activeTab === 'NEURAL' ? 'block space-y-6 animate-in fade-in duration-500' : 'hidden'}>
            <div className="grid grid-cols-2 gap-6">
                
                {/* OFFLINE VOICES */}
                <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg shadow-sm space-y-4">
                    <label className="text-[11px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
                        <Mic size={14}/> Offline Voices
                    </label>
                    <select 
                        value={selectedVoiceURI} 
                        onChange={(e) => { 
                            setSelectedVoiceURI(e.target.value); 
                            localStorage.setItem('nexus_voice', e.target.value); 
                            speak("Vocal signature synchronized."); 
                        }} 
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none cursor-pointer text-zinc-300 focus:border-blue-500 transition-all appearance-none"
                    >
                        <option value="">System Default</option>
                        {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
                    </select>
                </div>

                {/* ONLINE VOICES */}
                <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg shadow-sm space-y-4">
                    <label className="text-[11px] font-bold text-blue-500 uppercase tracking-widest flex items-center gap-2">
                        <Brain size={14}/> Online Voices (Live Bridge)
                    </label>
                    <select 
                        value={onlineVoice} 
                        onChange={(e) => {
                            setOnlineVoice(e.target.value);
                            speak("Online vocal signature selected.");
                        }} 
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-md p-3 text-[13px] outline-none cursor-pointer text-zinc-300 focus:border-blue-500 transition-all appearance-none"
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
            <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg shadow-sm mt-6">
                <div className="flex items-center gap-3 mb-3">
                    <h3 className="font-bold tracking-widest uppercase text-[11px] text-zinc-500">Offline Device Synchronization</h3>
                </div>
                <p className="text-[13px] text-zinc-400 mb-5 leading-relaxed font-medium">
                    Generate a high-density optical matrix to securely transfer your persona, backstory, and core directives to the mobile unit without utilizing external network protocols.
                </p>
                
                <button 
                    onClick={handleOpticalSync}
                    className="flex items-center gap-2 bg-zinc-800 hover:bg-blue-600 hover:text-white border border-transparent px-5 py-3 rounded-md transition-all font-bold tracking-wider text-[12px] group w-full justify-center text-zinc-300 shadow-sm"
                >
                    <Smartphone size={16} /> 
                    <span>Sync to Mobile Unit</span>
                </button>
            </div>

            {/* THE HOLOGRAPHIC TRANSMISSION MODAL */}
            <AnimatePresence>
                {isSyncing && (
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80 backdrop-blur-md pointer-events-auto font-sans"
                        onClick={closeBeacon}
                    >
                        <div 
                            className="relative flex flex-col items-center bg-zinc-950 border border-zinc-800 p-8 rounded-2xl shadow-2xl w-[400px]"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button 
                                onClick={closeBeacon}
                                className="absolute top-4 right-4 text-zinc-500 hover:text-red-400 transition-colors p-1.5 rounded-md hover:bg-red-500/10"
                            >
                                <X size={20} />
                            </button>

                            <div className="flex items-center gap-3 mb-6 w-full border-b border-zinc-800 pb-4">
                                <ScanLine className="text-blue-500 animate-pulse" size={24} />
                                <h2 className="text-zinc-100 font-bold tracking-wider uppercase text-sm">Optical Beacon Active</h2>
                            </div>

                            <div className="bg-white p-5 rounded-xl shadow-lg mb-6 relative overflow-hidden group">
                                <motion.div 
                                    className="absolute top-0 left-0 w-full h-[2px] bg-blue-500 shadow-[0_0_10px_blue] z-10 opacity-50"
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

                            <p className="text-[11px] text-zinc-500 uppercase tracking-widest font-semibold text-center leading-relaxed">
                                Open the Vision Module on the mobile unit and scan to import neural data.
                            </p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>

        {/* MEMORY TAB */}
        <div className={activeTab === 'MEMORY' ? 'block space-y-6 animate-in fade-in duration-500' : 'hidden'}>
            <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg shadow-sm space-y-4">
                <label className="text-[11px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
                    <Brain size={14} className="text-blue-500" /> AI Persona & Long-Term Memory
                </label>
                <textarea 
                    value={personaBio} 
                    onChange={(e) => setPersonaBio(e.target.value)}
                    placeholder="Write your story, your family, your pets, your goals, and your preferences here. For example: 'I am Bob, I live in [City], I have a brother [Name] and a sister [Name], a dog named [Name]...'"
                    className="w-full h-64 bg-zinc-950 border border-zinc-800 rounded-md p-5 text-[14px] outline-none text-zinc-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 custom-scrollbar resize-none leading-relaxed transition-all"
                />
                <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider leading-relaxed">
                    This data is injected directly into the neural bridge, giving the AI permanent context about your life, projects, and relationships.
                </p>
            </div>
        </div>

        {/* SYSTEM TAB */}
        <div className={activeTab === 'SYSTEM' ? 'block space-y-8 animate-in fade-in duration-500' : 'hidden'}>
            <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 p-8 rounded-lg shadow-sm group">
                <div className="flex items-center gap-6">
                    <div className="p-3 bg-zinc-800 rounded-md">
                        <Power size={24} className="text-zinc-300" />
                    </div>
                    <div className="space-y-1.5">
                        <div className="text-lg font-bold uppercase tracking-wider text-zinc-100">Core Auto-Launch</div>
                        <div className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider">Initialize Nexus on OS Startup</div>
                    </div>
                </div>
                <div onClick={toggleAutoLaunch} className={`w-14 h-7 rounded-full transition-colors relative cursor-pointer ${autoLaunch ? 'bg-blue-600' : 'bg-zinc-800 border border-zinc-700'}`}>
                    <div className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-sm transition-all ${autoLaunch ? 'left-8' : 'left-1'}`}></div>
                </div>
            </div>
            
            <div className="p-6 border border-zinc-800 bg-zinc-900/30 rounded-lg text-center">
                <p className="text-[11px] text-zinc-500 font-semibold uppercase tracking-wider">System Diagnostics: Optimized // Hardware Bridge: Active</p>
            </div>
        </div>

        {/* SUPPORT TAB */}
        <div className={activeTab === 'SUPPORT' || activeTab === 'LICENSE' ? 'block animate-in fade-in duration-500' : 'hidden'}>
          <div className="flex flex-col items-center justify-center space-y-8 mt-6">
            
            <div className="text-center space-y-3">
              <Heart size={40} className="mx-auto text-green-500" />
              <h2 className="text-2xl font-bold uppercase tracking-widest text-zinc-100">Support Aetheltech</h2>
              <p className="text-zinc-500 font-semibold tracking-widest uppercase text-[11px]">
                Open Source // Free Forever
              </p>
            </div>

            <div className="w-full max-w-lg bg-zinc-900 border border-zinc-800 p-8 rounded-xl shadow-lg space-y-8 text-center relative">
               
               <div className="flex justify-center items-center gap-3">
                   <button 
                      onClick={() => {
                         speak("Routing you to the secure financial channel. Thank you for the support.");
                         if (window.require) window.require('electron').shell.openExternal('https://revolut.me/aetheltech');
                      }}
                      className="bg-green-600 hover:bg-green-500 text-white px-8 py-3.5 rounded-md transition-all font-bold uppercase tracking-wider flex items-center gap-3 shadow-sm"
                   >
                      <DollarSign size={18} /> Donate via Revolut
                   </button>

                   <div className="relative group cursor-help ml-2">
                       <div className="w-10 h-10 rounded-md border border-zinc-700 bg-zinc-800 flex items-center justify-center text-zinc-400 font-bold hover:bg-zinc-700 hover:text-white transition-colors shadow-sm">
                          <Info size={18} />
                       </div>
                       
                       <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-4 w-80 p-6 bg-zinc-950 border border-zinc-800 rounded-lg shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 text-[12px] text-zinc-300 text-left leading-relaxed">
                           <strong className="text-blue-500 block mb-3 text-[11px] font-bold uppercase tracking-widest">Support The Project</strong>
                           Nexus AI is a completely free, localized neural network developed by Aetheltech. We believe in unrestricted access to advanced technology. If this system has enhanced your workflow, consider fueling our ongoing research and development with a donation. Every contribution directly supports our mission to keep AI accessible.
                           <div className="absolute top-full left-1/2 -translate-x-1/2 border-8 border-transparent border-t-zinc-800"></div>
                       </div>
                   </div>
               </div>
            </div>
          </div>
        </div>

{/* PRO TAB */}
        <div className={activeTab === 'PRO' ? 'block animate-in fade-in duration-500 pb-4' : 'hidden'}>
            <div className="flex flex-col items-center justify-center space-y-6 mt-2">
                <div className="text-center space-y-3 mb-4">
                    <Crown size={48} className={`mx-auto ${isProUser ? 'text-amber-400 drop-shadow-[0_0_15px_rgba(245,158,11,0.5)]' : 'text-zinc-600'}`} />
                    <h2 className="text-2xl font-bold uppercase tracking-widest text-zinc-100">Nexus Pro Matrix</h2>
                    <p className="text-zinc-500 font-semibold tracking-widest uppercase text-[11px]">
                        {isProUser ? 'Uplink Active // Full Access Granted' : 'Restricted Sector // Upgrade Required'}
                    </p>
                </div>

                {isProUser && (
                    <div className="w-full bg-amber-500/10 border border-amber-500/30 p-6 rounded-xl flex items-center justify-between shadow-[0_0_20px_rgba(245,158,11,0.1)]">
                        <div>
                            <div className="text-amber-400 font-bold uppercase tracking-wider text-sm mb-1 flex items-center gap-2">
                                <CheckCircle size={16}/> Pro Uplink Active
                            </div>
                            <div className="text-zinc-400 text-[11px] uppercase tracking-widest mt-2">
                                Valid until: {new Date(proExpiryDate).toLocaleDateString()}
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="text-3xl font-bold text-amber-500">{Math.ceil((proExpiryDate - Date.now()) / (1000 * 60 * 60 * 24))}</div>
                            <div className="text-zinc-500 text-[10px] font-bold uppercase tracking-widest mt-1">Days Remaining</div>
                        </div>
                    </div>
                )}

                <div className="w-full bg-zinc-900 border border-zinc-800 p-8 rounded-xl shadow-lg space-y-6 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-3xl pointer-events-none"></div>
                    
                    <div className="space-y-4">
                        <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                            <Zap className="text-amber-500" size={20} /> Nexus Engineering Suite
                        </h3>
                        <p className="text-[13px] text-zinc-400 leading-relaxed font-medium">
                            Upgrade to the Pro Matrix to unlock the ultimate AI Software Factory. Scaffold applications via voice, analyze 3D hardware schematics, and deploy the Swarm to autonomously hunt freelance bounties while you sleep.
                        </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4 py-5 border-y border-zinc-800/50">
                        <div className="flex items-center gap-3 text-[12px] text-zinc-300 font-semibold tracking-wide"><CheckCircle size={16} className="text-green-500" /> App Forge Compiler</div>
                        <div className="flex items-center gap-3 text-[12px] text-zinc-300 font-semibold tracking-wide"><CheckCircle size={16} className="text-green-500" /> 3D Hardware Designer</div>
                        <div className="flex items-center gap-3 text-[12px] text-zinc-300 font-semibold tracking-wide"><CheckCircle size={16} className="text-green-500" /> Hunter Bounty Matrix</div>
                        <div className="flex items-center gap-3 text-[12px] text-zinc-300 font-semibold tracking-wide"><CheckCircle size={16} className="text-green-500" /> Priority Cloud Uplink</div>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                        <div>
                            <div className="text-2xl font-bold text-white flex items-center gap-2">
                                €5.00 <span className="text-sm text-zinc-500 font-medium tracking-wide">/ 30 Days</span>
                            </div>
                            <div className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mt-1">Billed monthly. Cancel anytime.</div>
                        </div>
                        
                        <button 
                            onClick={() => {
                                speak("Initializing secure Stripe payment gateway.");
                                if (window.require) window.require('electron').shell.openExternal('https://buy.stripe.com/test_dRm5kCfWZ76TgkD8i5dwc00');
                            }}
                            className="bg-zinc-100 hover:bg-white text-zinc-950 px-8 py-3.5 rounded-md transition-all font-bold uppercase tracking-wider flex items-center gap-3 shadow-xl hover:scale-105 transform duration-200"
                        >
                            <CreditCard size={18} /> Initialize Payment
                        </button>
                    </div>
                </div>

                {isAdmin && (
                   <button 
                       onClick={async () => {
                           const user = auth.currentUser;
                           if (!user) {
                               speak("No active cloud session found.");
                               return;
                           }
                           
                           const userRef = doc(db, 'users', user.uid);
                           
                           if (isProUser) {
                               // DEV TOOL: REVOKE PRO IN CLOUD
                               await setDoc(userRef, { isProUser: false, proExpiryDate: 0 }, { merge: true });
                               speak("Director override. Cloud Pro matrix revoked.");
                           } else {
                               // DEV TOOL: ADD 30 DAYS IN CLOUD
                               const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
                               await setDoc(userRef, { isProUser: true, proExpiryDate: Date.now() + THIRTY_DAYS }, { merge: true });
                               speak("Director override. Cloud Pro matrix simulated.");
                           }
                       }}
                       className="text-[10px] text-zinc-600 hover:text-amber-500 transition-colors uppercase font-bold tracking-widest underline mt-4"
                   >
                       {isProUser ? "[DEV OVERRIDE: Revoke Cloud Pro Status]" : "[DEV OVERRIDE: Simulate Cloud Webhook]"}
                   </button>
                )}

            </div>
        </div>

      </div>

      {activeTab !== 'SUPPORT' && activeTab !== 'LICENSE' && activeTab !== 'PRO' && (
        <div className="w-full max-w-4xl sticky bottom-0 bg-zinc-950/95 backdrop-blur-md pt-4 pb-6 z-50 mt-auto border-t border-zinc-800/50 shrink-0">
            <button 
              type="button" 
              onClick={handleSyncAndArchive} 
              className="w-full bg-blue-600 text-white py-4 rounded-md text-[13px] font-bold tracking-widest uppercase hover:bg-blue-500 transition-all flex items-center justify-center gap-3 shadow-sm active:scale-[0.98]"
            >
              <Save size={18} /> Save Configuration
            </button>
        </div>
      )}
    </div>
  );
};

export default SettingsModule;