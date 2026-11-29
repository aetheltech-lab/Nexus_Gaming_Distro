import React, { useState, useEffect, useRef } from 'react';
import { 
    X, Users, DollarSign, Activity, ShieldAlert, 
    Crown, Map, Battery, Zap, Crosshair, Radar, AlertTriangle, 
    Database, Server, Settings, ArrowUpRight, Sliders, Save, Plus, Box, Trash2, ArchiveRestore, Clock, Phone, QrCode, Check, Download, Euro,
    Rocket, GitCommit, Cpu, Wand2, BrainCircuit, BarChart3, Monitor, Smartphone, Loader2, RefreshCw, Bug
} from "lucide-react";
import { useNexus } from '../context/NexusContext';
import DebuggerAgent from './DebuggerAgent';
import { QRCodeSVG } from 'qrcode.react';

// ⚡ FIREBASE CLOUD IMPORTS
import { db } from '../firebaseConfig';
import { collection, onSnapshot, doc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

const STANDBY_DIRECTOR_HTML = `<!DOCTYPE html><html><body style="background-color: #0c0a09; color: #a1a1aa; font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; border: 2px dashed #27272a; border-radius: 12px; padding: 24px;"><div><div style="font-size: 18px; font-weight: bold; letter-spacing: 1px; color: #f1f5f9; text-align: center;">Canvas Standby</div><div style="font-size: 13px; text-align: center; margin-top: 8px;">Awaiting build request...</div></div></body></html>`;

const DirectorHub = ({ onClose }) => {
  // ⚡ ADDED transmitToMobile for the Mobile Alerts
  const { personnel, isProUser, playSound, speak, transmitToMobile, geminiKey, modelName, userProfile, currentUser } = useNexus();
  const isAdmin = userProfile?.authority === 'Admin';
  const hasForgeAccess = isProUser || isAdmin;
  const [activeDivision, setActiveDivision] = useState('SOFTWARE');
  const qrContainerRef = useRef(null);

  useEffect(() => {
    const handleDivisionSwitch = (e) => {
      if (e?.detail) setActiveDivision(String(e.detail).toUpperCase());
    };
    window.addEventListener('SWITCH_DIRECTOR_DIVISION', handleDivisionSwitch);
    return () => window.removeEventListener('SWITCH_DIRECTOR_DIVISION', handleDivisionSwitch);
  }, []);

  const [fleet, setFleet] = useState([]);
  const [editingBike, setEditingBike] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [isAddingBike, setIsAddingBike] = useState(false);
  const [newBikeId, setNewBikeId] = useState('');
  
  // ⚡ ARCHIVE STATE
  const [isViewingArchive, setIsViewingArchive] = useState(false);
  // ⚡ QR CODE STATE
  const [viewingQrFor, setViewingQrFor] = useState(null);
  // ⚡ METRIC VAULT STATE
  const [activeMetricModal, setActiveMetricModal] = useState(null); // 'FLEET', 'RENTALS', 'MAINTENANCE', 'FINANCE'
  // ⚡ FORGE CANVAS STATE
  const [previewMode, setPreviewMode] = useState('MOBILE');
  const [isThinking, setIsThinking] = useState(false);
  const [isFetchingProposals, setIsFetchingProposals] = useState(false);
  
  // ⚡ LOCAL STORAGE PERSISTENCE
  const [forgeProposals, setForgeProposals] = useState(() => {
      try { return JSON.parse(localStorage.getItem('nexus_forge_proposals')) || []; } catch(e) { return []; }
  });
  const [activeProposal, setActiveProposal] = useState(() => {
      try { return JSON.parse(localStorage.getItem('nexus_active_proposal')) || null; } catch(e) { return null; }
  });
  const [deployedVentures, setDeployedVentures] = useState(() => {
      try { return JSON.parse(localStorage.getItem('nexus_deployed_ventures')) || []; } catch(e) { return []; }
  });
  const [airlockCount, setAirlockCount] = useState(0);

  // ⚡ SYNC STATE TO HARD DRIVE ON CHANGE
  useEffect(() => { localStorage.setItem('nexus_forge_proposals', JSON.stringify(forgeProposals)); }, [forgeProposals]);
  useEffect(() => { localStorage.setItem('nexus_active_proposal', JSON.stringify(activeProposal)); }, [activeProposal]);
  useEffect(() => { localStorage.setItem('nexus_deployed_ventures', JSON.stringify(deployedVentures)); }, [deployedVentures]);

  // ⚡ DYNAMICALLY FETCH AIRLOCK QUEUE LENGTH
  useEffect(() => {
      if (activeDivision === 'FORGE' && window.require) {
          window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { action: 'READ_QUEUE' })
              .then(res => { if (res.success) setAirlockCount(res.queue?.length || 0); })
              .catch(e => console.error("Failed to read Airlock telemetry:", e));
      }
  }, [activeDivision, isThinking]); // Re-check when thinking finishes (post-marketing dispatch)
  const currentCodeRef = useRef((() => {
    try { return localStorage.getItem('nexus_forge_code') || ""; } catch { return ""; }
  })());
  const [previewHtml, setPreviewHtml] = useState(() => {
    try {
      const savedCode = localStorage.getItem('nexus_forge_code');
      if (savedCode) return savedCode;
    } catch {}
    return STANDBY_DIRECTOR_HTML;
  });
  const [pastCustomers, setPastCustomers] = useState(() => {
      try {
          const saved = localStorage.getItem('nexus_past_customers');
          return saved ? JSON.parse(saved) : [];
      } catch { return []; }
  });

  useEffect(() => {
      localStorage.setItem('nexus_past_customers', JSON.stringify(pastCustomers));
  }, [pastCustomers]);

  // --- 🚨 FIREBASE: TENANT-ISOLATED REAL-TIME FLEET SYNC (ADMIN ONLY) 🚨 ---
  useEffect(() => {
      if (!currentUser?.uid || !isAdmin) {
          setFleet([]);
          return;
      }
      const fleetRef = collection(db, 'users', currentUser.uid, 'mobility_fleet');
      const unsubscribe = onSnapshot(fleetRef, (snapshot) => {
          const fleetData = [];
          snapshot.forEach(docSnap => {
              fleetData.push({ id: docSnap.id, ...docSnap.data() });
          });
          fleetData.sort((a, b) => a.id.localeCompare(b.id));
          setFleet(fleetData);
      }, (error) => {
          console.error("[FIREBASE] Fleet sync fracture:", error);
      });
      return () => unsubscribe();
  }, [currentUser?.uid, isAdmin]);

  // --- 🤖 AUTONOMOUS FLEET SENTINEL (LIVE BRIDGE) 🤖 ---
  const hasScannedFleet = useRef(false);

  useEffect(() => {
      // Only run the vocal scan once per session when you open the Hub
      if (fleet.length > 0 && !hasScannedFleet.current && activeDivision === 'MOBILITY') {
          hasScannedFleet.current = true;
          
          let criticalAlerts = [];
          let warningAlerts = [];

          fleet.forEach(bike => {
              if (bike.status === 'DEPLOYED' && bike.returnDate) {
                  const today = new Date();
                  today.setHours(0,0,0,0);
                  const rDate = new Date(bike.returnDate);
                  const diffTime = rDate - today;
                  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                  if (diffDays <= 0) criticalAlerts.push(bike);
                  else if (diffDays <= 5) warningAlerts.push({ bike, days: diffDays });
              }
          });

          if (criticalAlerts.length > 0 || warningAlerts.length > 0) {
              setTimeout(() => {
                  playSound('error');
                  let speech = "Director, fleet status update. ";
                  let mobileText = "🚨 MOBILITY FLEET ALERT\n";
                  
                  if (criticalAlerts.length > 0) {
                      const ids = criticalAlerts.map(b => b.id).join(' and ');
                      speech += `Critical warning. Asset ${ids} rental periods have expired. Immediate contact required. `;
                      criticalAlerts.forEach(b => {
                          mobileText += `[EXPIRED] ${b.id} (${b.rider}) - Call: ${b.contact}\n`;
                      });
                  }
                  
                  if (warningAlerts.length > 0) {
                      warningAlerts.forEach(w => {
                          speech += `Asset ${w.bike.id} has ${w.days} days remaining. `;
                          mobileText += `[${w.days} DAYS LEFT] ${w.bike.id} (${w.bike.rider})\n`;
                      });
                  }
                  
                  speak(speech);
                  transmitToMobile(mobileText, 'NEXUS_CORE');
              }, 1500); 
          }
      }
  }, [fleet, activeDivision, speak, playSound, transmitToMobile]);

  // --- CALCULATION LOGIC ---
  const activeProUsers = personnel.filter(p => p.authority === 'Admin').length + (isProUser ? 1 : 0);
  const monthlySoftwareRevenue = activeProUsers * 5;
  const dailyFleetRevenue = fleet.reduce((acc, bike) => acc + (bike.revenue || 0), 0);
  const activeRentals = fleet.filter(b => b.status === 'DEPLOYED').length;

  const handleKillSwitch = (bikeId) => {
      playSound('error');
      speak(`Warning. Initiating remote motor cut-off sequence for Electric Bicycle ${bikeId}.`);
  };

  const openEditModal = (bike) => {
      playSound('click');
      setEditingBike(bike);
      setEditForm(bike);
  };

  const handleSaveBike = async () => {
      if (!currentUser?.uid || !isAdmin || !editingBike?.id) return;
      try {
          const bikeRef = doc(db, 'users', currentUser.uid, 'mobility_fleet', editingBike.id);
          await updateDoc(bikeRef, {
              status: editForm.status,
              battery: editForm.battery || 100,
              revenue: editForm.revenue || 0,
              rider: editForm.rider || 'None',
              contact: editForm.contact || '',
              returnDate: editForm.returnDate || '',
              speed: editForm.speed || '0 km/h'
          });
          setEditingBike(null);
          playSound('click');
          speak(`Cloud registry updated.`);
      } catch (error) {
          console.error("[FIREBASE] Update failed:", error);
      }
  };

  const handleOpenAddModal = () => {
      playSound('click');
      const nextId = `EB-${(fleet.length + 1).toString().padStart(2, '0')}`;
      setNewBikeId(nextId);
      setIsAddingBike(true);
  };

  const handleRegisterNewAsset = async () => {
      if (!newBikeId.trim() || !currentUser?.uid || !isAdmin) return;
      const assetId = newBikeId.trim().toUpperCase();
      const newAsset = { status: 'STANDBY', battery: 100, speed: '0 km/h', rider: 'None', contact: '', returnDate: '', revenue: 0 };
      try {
          await setDoc(doc(db, 'users', currentUser.uid, 'mobility_fleet', assetId), newAsset);
          setIsAddingBike(false);
          playSound('click');
          speak(`New asset registered.`);
      } catch (error) {
          console.error("[FIREBASE] Registration failed:", error);
      }
  };

  const handleDecommissionAsset = async (bikeId) => {
      if (!currentUser?.uid || !isAdmin) return;
      try {
          await deleteDoc(doc(db, 'users', currentUser.uid, 'mobility_fleet', bikeId));
          setEditingBike(null);
          playSound('error');
          speak(`Asset ${bikeId} has been wiped from the cloud registry.`);
      } catch (error) {
          console.error("[FIREBASE] Decommission failed:", error);
      }
  };

  // ⚡ END RENTAL PROTOCOL
  const handleEndRental = async (bike) => {
      if (!currentUser?.uid || !isAdmin) return;
      try {
          const archiveRecord = {
              bikeId: bike.id,
              rider: bike.rider,
              contact: bike.contact || 'No Contact',
              returnDate: bike.returnDate || 'Unknown',
              archivedAt: new Date().toISOString()
          };
          setPastCustomers(prev => [...prev, archiveRecord]);

          const bikeRef = doc(db, 'users', currentUser.uid, 'mobility_fleet', bike.id);
          await updateDoc(bikeRef, {
              status: 'STANDBY',
              rider: 'None',
              contact: '',
              returnDate: ''
          });

          playSound('success');
          speak(`Rental concluded. Data archived locally. Asset ${bike.id} is ready for deployment.`);
      } catch (error) {
          console.error("[FIREBASE] Failed to end rental:", error);
      }
  };

  // ⚡ WIPE ARCHIVED RECORD
  const handleDeleteArchivedRecord = (timestamp) => {
      playSound('click');
      setPastCustomers(prev => prev.filter(record => record.archivedAt !== timestamp));
      speak("Archive record expunged from local memory.");
  };

  // ⚡ MASTER REVENUE RESET
  const handleResetFleetRevenue = async () => {
      if (!currentUser?.uid || !isAdmin) return;
      if (!window.confirm("WARNING: This will permanently wipe all revenue data across the entire fleet. Proceed?")) return;
      
      playSound('error');
      speak("Purging financial ledgers.");
      
      try {
          for (const bike of fleet) {
              if (bike.revenue > 0 || bike.pendingRevenue > 0) {
                  await updateDoc(doc(db, 'users', currentUser.uid, 'mobility_fleet', bike.id), {
                      revenue: 0,
                      pendingRevenue: 0
                  });
              }
          }
          setActiveMetricModal(null);
          speak("Financial ledgers have been reset to zero.");
      } catch (error) {
          console.error("Failed to reset revenue:", error);
      }
  };

  // ⚡ SAVE HIGH-RES QR CODE TO HARD DRIVE (100% OFFLINE VIA LOCAL SVG->CANVAS)
  const handleSaveQR = async () => {
      if (!viewingQrFor || !qrContainerRef.current) return;
      try {
          const svgEl = qrContainerRef.current.querySelector('svg');
          if (!svgEl) throw new Error('QR SVG element not mounted.');
          const serialized = new XMLSerializer().serializeToString(svgEl);
          const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
          const svgUrl = URL.createObjectURL(svgBlob);

          await new Promise((resolve, reject) => {
              const img = new Image();
              img.onload = () => {
                  const canvas = document.createElement('canvas');
                  canvas.width = 500;
                  canvas.height = 500;
                  const ctx = canvas.getContext('2d');
                  ctx.fillStyle = '#ffffff';
                  ctx.fillRect(0, 0, 500, 500);
                  ctx.drawImage(img, 25, 25, 450, 450);
                  URL.revokeObjectURL(svgUrl);
                  const pngUrl = canvas.toDataURL('image/png');
                  const link = document.createElement('a');
                  link.href = pngUrl;
                  link.download = `Aetheltech_QR_${viewingQrFor}.png`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                  resolve();
              };
              img.onerror = (err) => {
                  URL.revokeObjectURL(svgUrl);
                  reject(err);
              };
              img.src = svgUrl;
          });

          playSound('success');
          speak(`High resolution QR Code for asset ${viewingQrFor} saved to your local downloads.`);
      } catch (error) {
          console.error("Failed to save QR code:", error);
          playSound('error');
      }
  };

  // ⚡ CEO AGENT: DYNAMIC MORNING DEBRIEF
  const fetchMorningDebrief = async (forceRefresh = false) => {
      if (isFetchingProposals || (!forceRefresh && forgeProposals.length > 0) || !hasForgeAccess || !geminiKey?.trim()) return;
      setIsFetchingProposals(true);
      if (forceRefresh) {
          setForgeProposals([]);
          setActiveProposal(null);
      }
      try {
          const ceoPrompt = `You are the Nexus CEO Agent. Generate exactly 2 highly profitable, aesthetic Micro-SaaS ideas that a solo founder can build and sell today. Return ONLY a valid JSON array of objects. Do NOT wrap in markdown blocks.
          Format exactly like this: [{"name": "App Name", "tagline": "Short punchy tagline", "niche": "Target audience", "marketing": "Growth/Scraping strategy", "buildPrompt": "The exact prompt to give the Engineering Agent to build the UI"}]`;
          
          const cleanKey = geminiKey.trim();
          let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
              body: JSON.stringify({ contents: [{ parts: [{ text: ceoPrompt }] }] })
          });

          if (!response.ok && [404, 429, 503].includes(response.status)) {
              response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
                  body: JSON.stringify({ contents: [{ parts: [{ text: ceoPrompt }] }] })
              });
          }

          if (!response.ok) {
              const errorText = await response.text();
              throw new Error(`Google API Rejected Request: ${response.status} - ${errorText}`);
          }
          
          const data = await response.json();
          let rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
          rawJson = rawJson.replace(/```json/g, '').replace(/```/g, '').trim();
          
          setForgeProposals(JSON.parse(rawJson));
      } catch (error) {
          console.error("[CEO_AGENT_FRACTURE] Raw Error Details:", error);
      } finally {
          setIsFetchingProposals(false);
      }
  };

  useEffect(() => {
      if (activeDivision === 'FORGE') fetchMorningDebrief();
  }, [activeDivision]);

  // ⚡ DYNAMIC FORGE COMPILER & VOICE LISTENER
  const handleCompileForgeApp = async (inputPayload) => {
      if (isThinking || !hasForgeAccess || !geminiKey?.trim()) return;

      let promptText = "";
      let targetProposal = activeProposal; 

      if (typeof inputPayload === 'string') {
          promptText = inputPayload;
      } else if (inputPayload && inputPayload.buildPrompt) {
          promptText = inputPayload.buildPrompt;
          
          if (activeProposal && activeProposal.name !== inputPayload.name) {
              currentCodeRef.current = "";
              localStorage.removeItem('nexus_forge_code');
          }
          
          targetProposal = inputPayload;
      }

      if (!promptText) return;

      playSound('success');
      setIsThinking(true);
      setActiveProposal(targetProposal);
      speak("Forging App Architecture...");

      try {
          const cleanKey = geminiKey.trim();
          let codeContext = currentCodeRef.current 
              ? `\n\nCURRENT APP CODE TO MODIFY:\n\`\`\`html\n${currentCodeRef.current}\n\`\`\`\n\nYou MUST return the FULL, complete updated HTML code including your new changes. Do NOT return partial snippets.` 
              : '';

          const systemPrompt = `You are Nexus Forge Engineering Agent, an elite front-end architect.
Build or update a single-file interactive web application based exactly on this request: "${promptText}".
CRITICAL ARCHITECTURE RULES:
1. Return ONLY self-contained HTML containing Tailwind CSS via CDN, Lucide Icons, and vanilla JavaScript.
2. AESTHETIC FREEDOM: Dynamically adapt the UI style (e.g., Bento Grid, Spatial UI, Neumorphism, Liquid Glass, Corporate Minimalist) EXACTLY as the user requests. If no style is requested, default to a high-converting, modern SaaS aesthetic.
3. DO NOT use generic placeholder text if the user provides specific context.
4. Return ONLY valid raw HTML code. Do NOT wrap it in markdown blocks (\`\`\`html). Start directly with <!DOCTYPE html>.
5. ICON SAFETY RULE: When using Lucide icons, ONLY use standard UI primitives (e.g., Plus, Trash2, Zap, Check, Settings, User, FileText, ChevronRight, Search). NEVER use brand/social icons like Github, Twitter, or Discord, as they can cause npm bundling failures during production scaffolding.
${codeContext}`;

          let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
            body: JSON.stringify({ contents: [{ parts: [{ text: systemPrompt }] }] })
          });

          if (!response.ok && [404, 429, 503].includes(response.status)) {
            response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
              body: JSON.stringify({ contents: [{ parts: [{ text: systemPrompt }] }] })
            });
          }

          if (!response.ok) {
              const errorText = await response.text();
              throw new Error(`Google API Rejected Build: ${response.status} - ${errorText}`);
          }
          
          const data = await response.json();
          const rawHtmlRaw = data.candidates?.[0]?.content?.parts?.[0]?.text;
          
          if (rawHtmlRaw) {
              let rawHtml = rawHtmlRaw.trim();
              if (rawHtml.startsWith('```html')) rawHtml = rawHtml.replace(/^```html/, '').replace(/```$/, '').trim();
              else if (rawHtml.startsWith('```')) rawHtml = rawHtml.replace(/^```/, '').replace(/```$/, '').trim();
              
              currentCodeRef.current = rawHtml;
              localStorage.setItem('nexus_forge_code', rawHtml);
              setPreviewHtml(rawHtml);
              speak("Visual Canvas updated successfully.");

              // Persist rendered HTML safely into the isolated runtime sandbox
              if (window.require) {
                  try {
                      await window.require('electron').ipcRenderer.invoke('draft-and-validate-code', {
                          filename: 'ACTIVE_FORGE_UI.html',
                          code_content: rawHtml
                      });
                  } catch (e) {
                      console.error("Failed to stage Forge UI in sandbox:", e);
                  }
              }

              // ⚡ WAKE UP THE GROWTH AGENT (BACKGROUND AUTONOMOUS LOOP)
              if (typeof inputPayload !== 'string' && targetProposal) {
                  (async () => {
                      try {
                          const growthPrompt = `You are the Nexus Growth Agent. Your mission is to market a new Micro-SaaS called "${targetProposal.name}".
                          Tagline: ${targetProposal.tagline}
                          Niche: ${targetProposal.niche}
                          Strategy: ${targetProposal.marketing}
                          Write a highly engaging, viral promotional post for Instagram to acquire early users. Focus on the pain point it solves. Include relevant hashtags. Return ONLY the drafted post text.`;
                          
                          const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
                              body: JSON.stringify({ contents: [{ parts: [{ text: growthPrompt }] }] })
                          });
                          
                          const gData = await gRes.json();
                          let draftText = gData.candidates?.[0]?.content?.parts?.[0]?.text;
                          
                          if (draftText && window.require) {
                              draftText = draftText.replace(/^"|"$/g, '').trim();
                              const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { 
                                  action: 'QUEUE_POST', 
                                  platform: 'instagram', 
                                  drafted_text: draftText, 
                                  media_filename: 'Nexus_Canvas_Render.png' 
                              });
                              
                              if (result.success) {
                                  setAirlockCount(prev => prev + 1);
                                  setTimeout(() => {
                                      speak(`Director, the Growth Agent has successfully secured promotional assets in the Airlock for ${targetProposal.name}.`);
                                  }, 2500);
                              }
                          }
                      } catch (e) {
                          console.error("Growth Agent execution failed:", e);
                      }
                  })();
              }
          }
      } catch (err) {
          console.error("Build failed:", err);
          speak("Build sequence failed due to a network fracture.");
      } finally {
          setIsThinking(false);
      }
  };

// Listen for Live Bridge voice commands while inside DirectorHub
useEffect(() => {
    const handleVoiceCompile = (e) => {
        handleCompileForgeApp(e.detail);
    };
    window.addEventListener('TRIGGER_FORGE_COMPILE', handleVoiceCompile);
    return () => window.removeEventListener('TRIGGER_FORGE_COMPILE', handleVoiceCompile);
}, [hasForgeAccess, isThinking, geminiKey, modelName]);

  // ⚡ Missing function added per Autonomous Debugger Protocol
  const handleInitiateBuild = () => {
      if (!hasForgeAccess) return;
      handleCompileForgeApp("Active Milestone: Build Mark 1 Laboratory");
  };

  if (!isAdmin) {
      return (
          <div className="flex h-full w-full items-center justify-center bg-zinc-950 text-zinc-100 font-sans p-8">
              <div className="max-w-sm w-full bg-zinc-900 border border-red-500/40 rounded-xl p-8 text-center space-y-4">
                  <ShieldAlert className="mx-auto text-red-500" size={40} />
                  <h2 className="text-lg font-bold uppercase tracking-widest text-zinc-100">Restricted Sector</h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">Director Root clearance is required to access this command module.</p>
                  <button onClick={onClose} className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 py-2.5 rounded text-xs font-bold uppercase tracking-widest transition-colors">
                      Close Window
                  </button>
              </div>
          </div>
      );
  }

  return (
    <div className="flex h-full w-full bg-zinc-950 text-zinc-100 overflow-hidden font-sans relative z-[300]">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(0,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(0,255,255,0.03)_1px,transparent_1px)] bg-[size:40px_40px] pointer-events-none"></div>
      
      <button onClick={onClose} className="absolute top-6 right-6 z-50 text-zinc-400 hover:text-white bg-zinc-900/80 p-2.5 rounded-md border border-zinc-800 hover:bg-red-500/20 hover:border-red-500/50 transition-all shadow-sm">
        <X size={20} />
      </button>

      {/* SIDEBAR */}
      <div className="w-64 border-r border-zinc-800 bg-zinc-950/80 backdrop-blur-md flex flex-col relative z-10">
          <div className="p-6 border-b border-zinc-800 flex items-center gap-3">
              <div className="w-8 h-8 rounded bg-red-500/10 border border-red-500/30 flex items-center justify-center">
                  <ShieldAlert className="text-red-500" size={18} />
              </div>
              <div>
                  <h1 className="text-[12px] font-black tracking-widest uppercase text-red-500">Root Command</h1>
                  <div className="text-[9px] text-zinc-500 font-bold uppercase tracking-widest">Director Access</div>
              </div>
          </div>

          <div className="p-4 space-y-2">
              <button 
                  onClick={() => { setActiveDivision('SOFTWARE'); hasScannedFleet.current = false; }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-[11px] font-bold uppercase tracking-widest transition-all ${
                      activeDivision === 'SOFTWARE' 
                      ? 'bg-blue-500/10 border border-blue-500/30 text-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.1)]' 
                      : 'bg-transparent border border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
                  }`}
              >
                  <Server size={14} /> Nexus OS
              </button>
              
              <button 
                  onClick={() => { setActiveDivision('MOBILITY'); hasScannedFleet.current = false; }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-[11px] font-bold uppercase tracking-widest transition-all ${
                      activeDivision === 'MOBILITY' 
                      ? 'bg-green-500/10 border border-green-500/30 text-green-400 shadow-[0_0_15px_rgba(34,197,94,0.1)]' 
                      : 'bg-transparent border border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
                  }`}
              >
                  <Radar size={14} /> Mobility Fleet
              </button>

              {/* ⚡ NEXUS FORGE SIDEBAR BUTTON */}
              <button 
                  onClick={() => { setActiveDivision('FORGE'); hasScannedFleet.current = false; }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-[11px] font-bold uppercase tracking-widest transition-all ${
                      activeDivision === 'FORGE' 
                      ? 'bg-purple-500/10 border border-purple-500/30 text-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.1)]' 
                      : 'bg-transparent border border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
                  }`}
              >
                  <Rocket size={14} /> Nexus Forge
              </button>

              {/* ⚡ AUTONOMOUS DEBUGGER SIDEBAR BUTTON (ADMIN ONLY) */}
              {isAdmin && (
                  <button 
                      onClick={() => { setActiveDivision('DEBUGGER'); hasScannedFleet.current = false; }}
                      className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-[11px] font-bold uppercase tracking-widest transition-all ${
                          activeDivision === 'DEBUGGER' 
                          ? 'bg-red-500/10 border border-red-500/30 text-red-500 shadow-[0_0_15px_rgba(239,68,68,0.1)]' 
                          : 'bg-transparent border border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
                      }`}
                  >
                      <Bug size={14} /> Debugger Agent
                  </button>
              )}
          </div>
      </div>

      {/* MAIN CONTENT */}
      <div className="flex-1 flex flex-col relative z-10 overflow-y-auto custom-scrollbar">
          
          {/* SOFTWARE DIVISION */}
          {activeDivision === 'SOFTWARE' && (
              <div className="p-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-8 border-b border-zinc-800 pb-4">
                      <Database className="text-blue-500" size={24} />
                      <h2 className="text-2xl font-bold uppercase tracking-widest text-zinc-100">Global Software Roster</h2>
                  </div>

                  <div className="grid grid-cols-3 gap-6 mb-8">
                      <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-xl">
                          <div className="flex items-center justify-between mb-4">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">Total Local Users</span>
                              <Users className="text-zinc-400" size={16} />
                          </div>
                          <div className="text-3xl font-bold text-white">{personnel.length || 1}</div>
                      </div>
                      <div className="bg-blue-900/10 border border-blue-900/30 p-6 rounded-xl">
                          <div className="flex items-center justify-between mb-4">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-blue-500">Active Pro Uplinks</span>
                              <Crown className="text-blue-500" size={16} />
                          </div>
                          <div className="text-3xl font-bold text-blue-400">{activeProUsers}</div>
                      </div>
                      <div className="bg-green-900/10 border border-green-900/30 p-6 rounded-xl relative overflow-hidden">
                          <div className="absolute right-0 bottom-0 opacity-10"><DollarSign size={80} /></div>
                          <div className="flex items-center justify-between mb-4 relative z-10">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-green-500">Software MRR</span>
                              <Activity className="text-green-500" size={16} />
                          </div>
                          <div className="text-3xl font-bold text-green-400 relative z-10">€{monthlySoftwareRevenue}.00</div>
                      </div>
                  </div>

                  <div className="bg-zinc-900/30 border border-zinc-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                          <thead>
                              <tr className="border-b border-zinc-800 bg-zinc-900/50 text-[10px] uppercase font-bold tracking-widest text-zinc-500">
                                  <th className="p-4">User Identity</th>
                                  <th className="p-4">Clearance</th>
                                  <th className="p-4">Pro Status</th>
                                  <th className="p-4">System ID</th>
                              </tr>
                          </thead>
                          <tbody>
                              {personnel.map(user => (
                                  <tr key={user.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/20 transition-colors text-[13px] font-medium text-zinc-300">
                                      <td className="p-4">{user.name}</td>
                                      <td className="p-4 text-zinc-500">{user.title}</td>
                                      <td className="p-4">
                                          {user.authority === 'Admin' ? (
                                              <span className="bg-amber-500/10 text-amber-500 border border-amber-500/20 px-2 py-1 rounded text-[10px] uppercase font-bold tracking-wider flex items-center gap-1 w-max">
                                                  <Crown size={10} /> Active
                                              </span>
                                          ) : (
                                              <span className="bg-zinc-800 text-zinc-500 border border-zinc-700 px-2 py-1 rounded text-[10px] uppercase font-bold tracking-wider w-max block">
                                                  Free Tier
                                              </span>
                                          )}
                                      </td>
                                      <td className="p-4 text-[11px] text-zinc-600 font-mono">{user.id}</td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          )}

          {/* MOBILITY DIVISION */}
          {activeDivision === 'MOBILITY' && (
              <div className="p-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  
                  <div className="flex items-center justify-between mb-8 border-b border-zinc-800 pb-4 pr-4">
                      <div className="flex items-center gap-3">
                          <Map className="text-green-500" size={24} />
                          <h2 className="text-2xl font-bold uppercase tracking-widest text-zinc-100">Aetheltech Mobility Control</h2>
                      </div>
                      <div className="flex gap-3">
                          <button 
                              onClick={() => { playSound('click'); setIsViewingArchive(true); }}
                              className="bg-zinc-800/50 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/50 px-4 py-2 rounded text-[10px] font-bold tracking-widest uppercase transition-all flex items-center gap-2"
                          >
                              <ArchiveRestore size={14} /> Past Customers
                          </button>
                          <button 
                              onClick={handleOpenAddModal}
                              className="bg-green-500/10 hover:bg-green-500 text-green-500 hover:text-black border border-green-500/50 px-4 py-2 rounded text-[10px] font-bold tracking-widest uppercase transition-all shadow-sm flex items-center gap-2"
                          >
                              <Plus size={14} /> Add Asset
                          </button>
                      </div>
                  </div>

                  <div className="grid grid-cols-4 gap-6 mb-8">
                      {/* CLICKABLE TOTAL FLEET */}
                      <button onClick={() => { playSound('click'); setActiveMetricModal('FLEET'); }} className="bg-zinc-900/50 hover:bg-zinc-800/80 border border-zinc-800 hover:border-zinc-600 p-5 rounded-xl text-center transition-all cursor-pointer group shadow-sm">
                          <div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500 mb-2 group-hover:text-zinc-300 transition-colors">Total Fleet</div>
                          <div className="text-2xl font-bold text-white">{fleet.length}</div>
                      </button>

                      {/* CLICKABLE ACTIVE RENTALS */}
                      <button onClick={() => { playSound('click'); setActiveMetricModal('RENTALS'); }} className="bg-blue-900/10 hover:bg-blue-900/20 border border-blue-900/30 hover:border-blue-500/50 p-5 rounded-xl text-center transition-all cursor-pointer group shadow-sm">
                          <div className="text-[11px] font-bold uppercase tracking-widest text-blue-500 mb-2 group-hover:text-blue-400 transition-colors">Active Rentals</div>
                          <div className="text-2xl font-bold text-blue-400">{activeRentals}</div>
                      </button>

                      {/* CLICKABLE MAINTENANCE */}
                      <button onClick={() => { playSound('click'); setActiveMetricModal('MAINTENANCE'); }} className="bg-amber-900/10 hover:bg-amber-900/20 border border-amber-900/30 hover:border-amber-500/50 p-5 rounded-xl text-center transition-all cursor-pointer group shadow-sm">
                          <div className="text-[11px] font-bold uppercase tracking-widest text-amber-500 mb-2 group-hover:text-amber-400 transition-colors">Needs Maintenance</div>
                          <div className="text-2xl font-bold text-amber-400">{fleet.filter(b => b.status === 'MAINTENANCE').length}</div>
                      </button>

                      {/* CLICKABLE TOTAL YIELD (FINANCE) */}
                      <button onClick={() => { playSound('click'); setActiveMetricModal('FINANCE'); }} className="bg-green-900/10 hover:bg-green-900/20 border border-green-900/30 hover:border-green-500/50 p-5 rounded-xl text-center transition-all cursor-pointer group shadow-sm">
                          <div className="text-[11px] font-bold uppercase tracking-widest text-green-500 mb-2 group-hover:text-green-400 transition-colors">Total Yield</div>
                          <div className="text-2xl font-bold text-green-400">€{dailyFleetRevenue}</div>
                      </button>
                  </div>

                  {fleet.length === 0 ? (
                      <div className="p-10 border border-zinc-800 border-dashed rounded-xl flex flex-col items-center justify-center text-zinc-500 bg-zinc-900/20">
                          <Radar size={32} className="mb-4 text-zinc-600 animate-spin-slow" />
                          <h3 className="font-bold tracking-widest uppercase text-sm text-zinc-400 mb-2">Awaiting Telemetry</h3>
                          <p className="text-xs">No assets registered in the cloud database.</p>
                      </div>
                  ) : (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-20">
                          {fleet.map((bike) => {
                              // Dynamic UI for expiring rentals
                              let isExpiring = false;
                              let daysLeft = null;
                              if (bike.status === 'DEPLOYED' && bike.returnDate) {
                                  const today = new Date();
                                  today.setHours(0,0,0,0);
                                  const rDate = new Date(bike.returnDate);
                                  daysLeft = Math.ceil((rDate - today) / (1000 * 60 * 60 * 24));
                                  if (daysLeft <= 5) isExpiring = true;
                              }

                              return (
                              <div key={bike.id} className={`bg-zinc-900 border rounded-xl overflow-hidden relative group transition-colors animate-in fade-in ${
                                  bike.status === 'PAYMENT_PENDING' ? 'border-amber-500/80 shadow-[0_0_20px_rgba(245,158,11,0.2)]' :
                                  isExpiring ? 'border-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.1)]' : 
                                  'border-zinc-800 hover:border-zinc-700'
                              }`}>
                                  <div className={`px-4 py-2 flex items-center justify-between border-b ${
                                      bike.status === 'DEPLOYED' ? 'bg-blue-900/20 text-blue-400 border-blue-900/30' :
                                      bike.status === 'PAYMENT_PENDING' ? 'bg-amber-500/20 text-amber-400 border-amber-500/50 animate-pulse' :
                                      bike.status === 'STANDBY' ? 'bg-zinc-800/50 text-zinc-400 border-zinc-800' :
                                      'bg-amber-900/20 text-amber-400 border-amber-900/30'
                                  }`}>
                                      <span className="text-[12px] font-black tracking-widest">{bike.id}</span>
                                      <span className="text-[9px] uppercase font-bold tracking-widest px-2 py-0.5 rounded border border-current opacity-80">
                                          {bike.status.replace('_', ' ')}
                                      </span>
                                  </div>

                                  <div className="p-4 space-y-4">
                                      <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-zinc-400 text-[11px] font-bold uppercase tracking-widest">
                                              <Users size={14} className="text-purple-500" />
                                              Rider
                                          </div>
                                          <div className="text-[11px] font-mono text-zinc-100 truncate max-w-[100px] text-right">{bike.rider}</div>
                                      </div>
                                      
                                      <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-zinc-400 text-[11px] font-bold uppercase tracking-widest">
                                              <Clock size={14} className={isExpiring ? "text-red-500 animate-pulse" : "text-cyan-500"} />
                                              Return
                                          </div>
                                          <div className={`text-[11px] font-mono font-bold ${isExpiring ? 'text-red-400' : 'text-zinc-400'}`}>
                                              {bike.returnDate ? new Date(bike.returnDate).toLocaleDateString() : 'N/A'}
                                          </div>
                                      </div>

                                      <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-zinc-400 text-[11px] font-bold uppercase tracking-widest">
                                              <Phone size={14} className="text-green-500" />
                                              Contact
                                          </div>
                                          <div className="text-[11px] font-mono text-zinc-400 truncate max-w-[100px] text-right">{bike.contact || 'N/A'}</div>
                                      </div>
                                  </div>

                                  {/* ⚡ THE TACTICAL HOVER MENU */}
                                  <div className="absolute inset-0 bg-zinc-950/90 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-4 gap-3">
                                      
                                      {/* REVOLUT APPROVAL BUTTON */}
                                      {bike.status === 'PAYMENT_PENDING' && (
                                          <button 
                                              onClick={async (e) => { 
                                                  e.stopPropagation(); 
                                                  if (!currentUser?.uid || !isAdmin) return;
                                                  playSound('success');
                                                  await updateDoc(doc(db, 'users', currentUser.uid, 'mobility_fleet', bike.id), {
                                                      status: 'DEPLOYED',
                                                      revenue: (bike.revenue || 0) + (bike.pendingRevenue || 0),
                                                      pendingRevenue: 0
                                                  });
                                                  speak(`Payment verified. Asset ${bike.id} deployed.`);
                                              }}
                                              className="w-full bg-amber-500/10 hover:bg-amber-500 text-amber-500 hover:text-black border border-amber-500/50 py-3 rounded text-[11px] uppercase tracking-widest font-black flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(245,158,11,0.2)] animate-pulse hover:animate-none"
                                          >
                                              <Check size={14} /> Verify €{bike.pendingRevenue} & Deploy
                                          </button>
                                      )}

                                      {/* STANDARD CONTROLS */}
                                      {bike.status === 'DEPLOYED' && (
                                          <button 
                                              onClick={(e) => { e.stopPropagation(); handleEndRental(bike); }}
                                              className="w-full bg-green-500/10 hover:bg-green-500 text-green-500 hover:text-black border border-green-500/30 py-2 rounded text-[10px] uppercase tracking-widest font-bold flex items-center justify-center gap-2 transition-colors shadow-[0_0_10px_rgba(34,197,94,0.11)]"
                                          >
                                              <ArchiveRestore size={12} /> End Rental & Archive
                                          </button>
                                      )}
                                      <button 
                                          onClick={(e) => { e.stopPropagation(); openEditModal(bike); }}
                                          className="w-full bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-black border border-blue-500/30 py-2 rounded text-[10px] uppercase tracking-widest font-bold flex items-center justify-center gap-2 transition-colors shadow-[0_0_10px_rgba(59,130,246,0.11)]"
                                      >
                                          <Sliders size={12} /> Manual Override
                                      </button>
                                      <button 
                                          onClick={(e) => { e.stopPropagation(); setViewingQrFor(bike.id); playSound('click'); }}
                                          className="w-full bg-purple-500/10 hover:bg-purple-500 text-purple-400 hover:text-black border border-purple-500/30 py-2 rounded text-[10px] uppercase tracking-widest font-bold flex items-center justify-center gap-2 transition-colors"
                                      >
                                          <QrCode size={12} /> Print QR Code
                                      </button>
                                  </div>
                              </div>
                              );
                          })}
                      </div>
                  )}
              </div>
          )}

          {/* ⚡ NEXUS FORGE DIVISION ⚡ */}
          {activeDivision === 'FORGE' && (
              <div className="p-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-8 border-b border-zinc-800 pb-4">
                      <Rocket className="text-purple-500" size={24} />
                      <h2 className="text-2xl font-bold uppercase tracking-widest text-zinc-100">Nexus Forge: Autonomous Co-Founder</h2>
                  </div>

                  {/* HIGH-LEVEL METRICS */}
                  <div className="grid grid-cols-3 gap-6 mb-8">
                      <div className="bg-purple-900/10 border border-purple-500/30 p-6 rounded-xl">
                          <div className="flex items-center justify-between mb-4">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-purple-500">Active Ventures</span>
                              <Cpu className="text-purple-500" size={16} />
                          </div>
                          <div className="text-3xl font-bold text-purple-400">{deployedVentures.length}</div>
                      </div>
                      <div className="bg-amber-900/10 border border-amber-500/30 p-6 rounded-xl">
                          <div className="flex items-center justify-between mb-4">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-amber-500">Pending Approvals</span>
                              <AlertTriangle className="text-amber-500" size={16} />
                          </div>
                          <div className="text-3xl font-bold text-amber-400">{airlockCount}</div>
                      </div>
                      <div className="bg-green-900/10 border border-green-500/30 p-6 rounded-xl">
                          <div className="flex items-center justify-between mb-4">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-green-500">Autonomous MRR</span>
                              <DollarSign className="text-green-500" size={16} />
                          </div>
                          <div className="text-3xl font-bold text-green-400">€0.00</div>
                      </div>
                  </div>

                  <div className="flex gap-8">
                      {/* COLUMN 1: Vibe Mechanics & blue-prints */}
                      <div className="w-2/3 space-y-6">
                          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6">
                            
                            {/* ⚡ UPDATED HEADER WITH REFRESH BUTTON */}
                            <div className="flex items-center justify-between mb-6">
                                <div className="flex items-center gap-2">
                                    <GitCommit className="text-zinc-400" size={18} />
                                    <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-300">Morning Debrief & Task Ledger</h3>
                                </div>
                                <button 
                                    onClick={() => fetchMorningDebrief(true)}
                                    disabled={isFetchingProposals || isThinking}
                                    className="flex items-center gap-2 px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded text-[10px] uppercase font-bold tracking-widest text-zinc-400 hover:text-white transition-colors disabled:opacity-50"
                                >
                                    <RefreshCw size={12} className={isFetchingProposals ? "animate-spin" : ""} /> Rescan Market
                                </button>
                            </div>
                            
                            {/* ⚡ CEO AGENT DYNAMIC PROPOSALS */}
                            {isFetchingProposals ? (
                                <div className="border-2 border-dashed border-purple-500/50 bg-black/50 rounded-xl p-10 flex flex-col items-center justify-center text-purple-400">
                                    <Loader2 className="animate-spin mb-4" size={32} />
                                    <p className="text-xs uppercase font-bold tracking-widest">CEO Agent mapping market vectors...</p>
                                </div>
                            ) : (
                                <div className="space-y-6">
                                    {forgeProposals.map((proposal, idx) => {
                                        const isThisBuilding = activeProposal?.name === proposal.name;
                                        
                                        return (
                                        <div key={idx} className={`border ${isThisBuilding ? 'border-purple-500 shadow-[0_0_30px_rgba(168,85,247,0.2)]' : 'border-zinc-700 hover:border-purple-500'} bg-black rounded-xl p-6 transition-colors group`}>
                                            <div className="flex items-center gap-4 mb-4">
                                                <div className={`w-10 h-10 rounded-lg bg-zinc-900 border ${isThisBuilding ? 'border-purple-500' : 'border-zinc-700 group-hover:border-purple-500'} flex items-center justify-center transition-colors`}>
                                                    <BarChart3 className={isThisBuilding ? 'text-purple-400' : 'text-zinc-500 group-hover:text-purple-400'} size={20}/>
                                                </div>
                                                <div>
                                                    <h4 className="text-md font-bold text-white">{proposal.name}</h4>
                                                    <p className="text-[10px] uppercase font-bold text-zinc-500 tracking-widest">{proposal.tagline}</p>
                                                </div>
                                            </div>
                                            
                                            <div className="space-y-2 mb-6">
                                                <div className="flex items-start gap-2 text-xs text-zinc-400"><Users size={14} className="text-blue-500 shrink-0 mt-0.5"/> <span className="font-bold text-zinc-300">Target Niche:</span> {proposal.niche}</div>
                                                <div className="flex items-start gap-2 text-xs text-zinc-400"><BrainCircuit size={14} className="text-green-500 shrink-0 mt-0.5"/> <span className="font-bold text-zinc-300">Growth Strategy:</span> {proposal.marketing}</div>
                                            </div>

                                            {/* ⚡ CONDITIONAL UI BASED ON ACTIVE STATE */}
                                            {isThisBuilding && !isThinking ? (
                                                <div className="space-y-3">
                                                    <div className="bg-zinc-900 border border-purple-500/30 rounded p-3 text-[11px] font-mono text-zinc-300 leading-relaxed">
                                                        <span className="text-purple-400 font-bold uppercase tracking-widest block mb-1">Speak this to Jarvis:</span>
                                                        "Jarvis, the UI for {proposal.name} looks perfect. Execute the Zero-Friction Scaffolding SOP for {proposal.name.replace(/\s+/g, '')} and convert the Canvas code into a full React and Firebase project."
                                                    </div>
                                                    
                                                    <button 
                                                        onClick={() => {
                                                            // ⚡ Register Venture
                                                            if (!deployedVentures.includes(proposal.name)) {
                                                                setDeployedVentures([...deployedVentures, proposal.name]);
                                                            }
                                                            // ⚡ Open Airlock
                                                            window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'AIRLOCK' }));
                                                            if (window.require) window.require('electron').ipcRenderer.send('toggle-airlock');
                                                        }}
                                                        className="w-full bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded text-[11px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-[0_0_15px_rgba(37,99,235,0.3)]"
                                                    >
                                                        <Rocket size={14}/> Promote in Airlock
                                                    </button>
                                                </div>
                                            ) : (
                                                <button 
                                                    onClick={() => handleCompileForgeApp(proposal)} 
                                                    disabled={isThinking || !hasForgeAccess}
                                                    className="w-full bg-zinc-900 border border-zinc-700 hover:border-purple-500 hover:bg-purple-900/20 text-zinc-300 hover:text-purple-300 py-2.5 rounded text-[11px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    {isThisBuilding && isThinking ? (
                                                        <><Loader2 className="animate-spin" size={14}/> Forging {proposal.name}...</>
                                                    ) : (
                                                        <><Wand2 size={14}/> Approve & Pass to Engineering</>
                                                    )}
                                                </button>
                                            )}
                                        </div>
                                        );
                                    })}
                                </div>
                            )}
                          </div>
                      </div>

                      {/* COLUMN 2: Visual Forge Canvas */}
                      <div className="w-1/3 flex flex-col bg-zinc-950 rounded-xl border border-zinc-800 overflow-hidden relative">
                          {!hasForgeAccess && <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-8 text-center space-y-4"><Zap className="text-purple-500 animate-pulse" size={48}/><h4 className="text-xl font-bold uppercase tracking-widest text-white">Forge Canvas Locked</h4><p className="text-zinc-400 text-xs leading-relaxed max-w-xs mx-auto">Visual rendering requires the Nexus Pro Matrix.</p></div>}
                          
                          <div className="h-14 border-b border-zinc-800 bg-black flex items-center justify-between px-5">
                              <div className="flex border border-zinc-800 rounded bg-zinc-900 overflow-hidden">
                                  <button onClick={() => setPreviewMode('PC')} className={`px-3 py-1.5 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors ${previewMode === 'PC' ? 'bg-purple-900/50 text-purple-200' : 'text-zinc-500 hover:text-white'}`}><Monitor size={12}/> PC</button>
                                  <button onClick={() => setPreviewMode('MOBILE')} className={`px-3 py-1.5 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors ${previewMode === 'MOBILE' ? 'bg-purple-900/50 text-purple-200' : 'text-zinc-500 hover:text-white'}`}><Smartphone size={12}/> Mobile</button>
                              </div>
                          </div>
                          
                          <div className="flex-1 flex items-center justify-center p-6 bg-zinc-900 relative">
                              {isThinking && <div className="absolute inset-0 z-40 bg-black/80 flex flex-col items-center justify-center text-purple-500 text-xs uppercase font-bold tracking-widest gap-2"><Loader2 className="animate-spin" size={24}/> Forging App Architecture...</div>}
                              <div className={`relative bg-black overflow-hidden shadow-[0_0_30px_rgba(168,85,247,0.1)] ${previewMode === 'PC' ? 'w-full h-full rounded-md border border-zinc-800' : 'w-[320px] h-[640px] rounded-[2.5rem] border-[8px] border-zinc-800 shadow-[0_0_40px_rgba(0,0,0,0.5)]'}`}><iframe title="Forge Canvas" srcDoc={previewHtml} sandbox="allow-scripts allow-forms allow-modals" className="w-full h-full border-0 bg-zinc-950"/></div>
                          </div>
                      </div>
                  </div>
              </div>
          )}

      {/* ⚡ DEBUGGER DIVISION ⚡ */}
          {activeDivision === 'DEBUGGER' && isAdmin && (
              <div className="h-full w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <DebuggerAgent />
              </div>
          )}

      </div>

      {/* 🚨 ARCHIVE VIEWER MODAL 🚨 */}
      {isViewingArchive && (
          <div className="fixed inset-0 z-[500] bg-black/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in">
              <div className="bg-zinc-950 border border-zinc-700 rounded-xl w-full max-w-4xl max-h-[80vh] overflow-hidden shadow-2xl relative flex flex-col">
                  <div className="bg-zinc-900/50 border-b border-zinc-800 p-5 flex justify-between items-center shrink-0">
                      <div className="flex items-center gap-3">
                          <ArchiveRestore className="text-zinc-400" size={18} />
                          <h3 className="text-zinc-100 font-bold tracking-widest uppercase text-sm">Past Customers Archive</h3>
                      </div>
                      <button onClick={() => setIsViewingArchive(false)} className="text-zinc-500 hover:text-white transition-colors"><X size={18}/></button>
                  </div>
                  
                  <div className="p-6 overflow-y-auto custom-scrollbar flex-1 bg-[#050505]">
                      <div className="text-[10px] text-zinc-500 uppercase tracking-widest mb-6 bg-zinc-900/50 p-3 rounded border border-zinc-800">
                          Data is strictly stored locally on this machine to maintain EU privacy compliance.
                      </div>

                      {pastCustomers.length === 0 ? (
                          <div className="text-center text-zinc-500 py-10 uppercase tracking-widest font-bold text-xs border border-dashed border-zinc-800 rounded-lg">No archived records found.</div>
                      ) : (
                          <div className="border border-zinc-800 rounded-lg overflow-hidden">
                              <table className="w-full text-left border-collapse">
                                  <thead>
                                      <tr className="bg-zinc-900/80 border-b border-zinc-800 text-[10px] uppercase font-bold tracking-widest text-zinc-500">
                                          <th className="p-4">Asset ID</th>
                                          <th className="p-4">Rider Name</th>
                                          <th className="p-4">Contact Detail</th>
                                          <th className="p-4">Rental Concluded</th>
                                          <th className="p-4 text-right">Action</th>
                                      </tr>
                                  </thead>
                                  <tbody>
                                      {/* Reverse the array so newest archives show at the top */}
                                      {[...pastCustomers].reverse().map((record, i) => (
                                          <tr key={i} className="border-b border-zinc-900/50 hover:bg-zinc-800/30 transition-colors text-[12px] text-zinc-300">
                                              <td className="p-4 font-black text-white">{record.bikeId}</td>
                                              <td className="p-4">{record.rider}</td>
                                              <td className="p-4 font-mono text-cyan-400">{record.contact}</td>
                                              <td className="p-4 text-zinc-500">{new Date(record.archivedAt).toLocaleString()}</td>
                                              <td className="p-4 text-right">
                                                  <button 
                                                      onClick={() => handleDeleteArchivedRecord(record.archivedAt)}
                                                      className="p-2 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-black border border-red-500/30 rounded transition-colors"
                                                      title="Expunge Record"
                                                  >
                                                      <Trash2 size={14} />
                                                  </button>
                                              </td>
                                          </tr>
                                      ))}
                                  </tbody>
                              </table>
                          </div>
                      )}
                  </div>
              </div>
          </div>
      )}

      {/* 🚨 THE MANUAL OVERRIDE MODAL 🚨 */}
      {editingBike && (
          <div className="fixed inset-0 z-[500] bg-black/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in">
              <div className="bg-zinc-950 border border-blue-500/30 rounded-xl w-full max-w-md overflow-hidden shadow-[0_0_40px_rgba(59,130,246,0.15)] relative">
                  <div className="bg-zinc-900/50 border-b border-zinc-800 p-5 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                          <Sliders className="text-blue-500" size={18} />
                          <h3 className="text-zinc-100 font-bold tracking-widest uppercase text-sm">Override: {editingBike.id}</h3>
                      </div>
                      <button onClick={() => setEditingBike(null)} className="text-zinc-500 hover:text-red-400 transition-colors"><X size={18}/></button>
                  </div>
                  
                  <div className="p-6 space-y-5">
                      <div>
                          <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Fleet Status</label>
                          <select 
                              value={editForm.status}
                              onChange={(e) => setEditForm({...editForm, status: e.target.value})}
                              className="w-full bg-zinc-900 border border-zinc-800 rounded p-2.5 text-[12px] text-zinc-300 outline-none focus:border-blue-500 font-bold tracking-wider"
                          >
                              <option value="STANDBY">STANDBY (Idle)</option>
                              <option value="DEPLOYED">DEPLOYED (Active Rental)</option>
                              <option value="MAINTENANCE">MAINTENANCE (Offline)</option>
                          </select>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                          <div>
                              <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Active Rider</label>
                              <input 
                                  type="text" 
                                  value={editForm.rider}
                                  onChange={(e) => setEditForm({...editForm, rider: e.target.value})}
                                  className="w-full bg-zinc-900 border border-zinc-800 rounded p-2.5 text-[12px] text-zinc-300 outline-none focus:border-blue-500"
                              />
                          </div>
                          <div>
                              <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Contact</label>
                              <input 
                                  type="text" 
                                  value={editForm.contact}
                                  onChange={(e) => setEditForm({...editForm, contact: e.target.value})}
                                  className="w-full bg-zinc-900 border border-zinc-800 rounded p-2.5 text-[12px] text-zinc-300 outline-none focus:border-blue-500 font-mono"
                              />
                          </div>
                      </div>

                      <div>
                          <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Return Date</label>
                          <input 
                              type="date" 
                              value={editForm.returnDate || ''}
                              onChange={(e) => setEditForm({...editForm, returnDate: e.target.value})}
                              className="w-full bg-zinc-900 border border-zinc-800 rounded p-2.5 text-[12px] text-zinc-300 outline-none focus:border-blue-500 [color-scheme:dark]"
                          />
                      </div>
                  </div>

                  <div className="p-5 border-t border-zinc-800 bg-zinc-900/30 flex gap-3">
                      <button 
                          onClick={() => handleDecommissionAsset(editingBike.id)} 
                          className="px-4 py-2.5 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-black border border-red-500/50 rounded text-[11px] font-bold uppercase tracking-widest transition-colors shadow-sm flex items-center justify-center gap-2"
                          title="Decommission Asset"
                      >
                          <Trash2 size={14} /> WIPE
                      </button>
                      <button 
                          onClick={() => setEditingBike(null)} 
                          className="flex-1 px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-[11px] font-bold uppercase tracking-widest transition-colors"
                      >
                          Cancel
                      </button>
                      <button 
                          onClick={handleSaveBike} 
                          className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-[11px] font-bold uppercase tracking-widest transition-colors shadow-sm flex items-center justify-center gap-2"
                          >
                          <Save size={14} /> Update
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* 🚨 THE ADD ASSET MODAL 🚨 */}
      {isAddingBike && (
          <div className="fixed inset-0 z-[500] bg-black/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in">
              <div className="bg-zinc-950 border border-green-500/30 rounded-xl w-full max-w-md overflow-hidden shadow-[0_0_40px_rgba(34,197,94,0.15)] relative">
                  <div className="bg-zinc-900/50 border-b border-zinc-800 p-5 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                          <Box className="text-green-500" size={18} />
                          <h3 className="text-zinc-100 font-bold tracking-widest uppercase text-sm">Register Cloud Asset</h3>
                      </div>
                      <button onClick={() => setIsAddingBike(false)} className="text-zinc-500 hover:text-red-400 transition-colors"><X size={18}/></button>
                  </div>
                  
                  <div className="p-6 space-y-5">
                      <div>
                          <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Asset Designation (ID)</label>
                          <input 
                              type="text" 
                              value={newBikeId}
                              onChange={(e) => setNewBikeId(e.target.value)}
                              placeholder="e.g. EB-09"
                              className="w-full bg-zinc-900 border border-zinc-800 rounded p-2.5 text-[12px] text-zinc-300 outline-none focus:border-green-500 font-mono font-bold"
                          />
                      </div>
                  </div>

                  <div className="p-5 border-t border-zinc-800 bg-zinc-900/30 flex gap-3">
                      <button 
                          onClick={() => setIsAddingBike(false)}
                          className="flex-1 px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-[11px] font-bold uppercase tracking-widest transition-colors"
                          >
                          Cancel
                      </button>
                      <button 
                          onClick={handleRegisterNewAsset}
                          className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-500 text-white rounded text-[11px] font-bold uppercase tracking-widest transition-colors shadow-sm flex items-center justify-center gap-2"
                      >
                          <Plus size={14} /> Register Asset
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* 🚨 QR CODE GENERATOR MODAL 🚨 */}
      {viewingQrFor && (
          <div className="fixed inset-0 z-[600] bg-black/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in">
              <div className="bg-zinc-950 border border-purple-500/30 rounded-xl overflow-hidden shadow-[0_0_50px_rgba(168,85,247,0.15)] flex flex-col max-w-sm w-full">
                  <div className="bg-zinc-900/50 border-b border-zinc-800 p-5 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                          <QrCode className="text-purple-500" size={18} />
                          <h3 className="text-zinc-100 font-bold tracking-widest uppercase text-sm">Asset {viewingQrFor}</h3>
                      </div>
                      <button onClick={() => setViewingQrFor(null)} className="text-zinc-500 hover:text-white transition-colors"><X size={18}/></button>
                  </div>
                  
                  <div className="p-10 flex flex-col items-center bg-white relative">
                      <div ref={qrContainerRef} className="p-3 mb-4 border-4 border-black bg-white">
                          <QRCodeSVG
                              value={`https://aetheltech-lab.github.io/mobility/?asset=${encodeURIComponent(viewingQrFor)}`}
                              size={176}
                              bgColor="#ffffff"
                              fgColor="#000000"
                              level="H"
                          />
                      </div>
                      <p className="text-black font-black uppercase tracking-widest text-lg">{viewingQrFor}</p>
                      <p className="text-zinc-500 text-[10px] uppercase tracking-widest font-bold mt-1 mb-8">Scan to Deploy</p>
                      
                      {/* ⚡ NEW SAVE BUTTON */}
                      <button 
                          onClick={handleSaveQR}
                          className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3.5 rounded-lg text-[12px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-colors shadow-lg"
                      >
                          <Download size={16} /> Save High-Res PNG
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* 🚨 INTERACTIVE METRIC VAULTS 🚨 */}
      {activeMetricModal && (
          <div className="fixed inset-0 z-[600] bg-black/90 backdrop-blur-sm flex items-center justify-center p-8 animate-in fade-in">
              <div className="bg-zinc-950 border border-zinc-700 rounded-xl w-full max-w-4xl max-h-[80vh] overflow-hidden shadow-2xl relative flex flex-col">
                  <div className="bg-zinc-900/50 border-b border-zinc-800 p-5 flex justify-between items-center shrink-0">
                      <div className="flex items-center gap-3">
                          {activeMetricModal === 'FLEET' && <Database className="text-zinc-400" size={18} />}
                          {activeMetricModal === 'RENTALS' && <Activity className="text-blue-500" size={18} />}
                          {activeMetricModal === 'MAINTENANCE' && <AlertTriangle className="text-amber-500" size={18} />}
                          {activeMetricModal === 'FINANCE' && <DollarSign className="text-green-500" size={18} />}
                          <h3 className="text-zinc-100 font-bold tracking-widest uppercase text-sm">
                              {activeMetricModal} LEDGER
                          </h3>
                      </div>
                      <button onClick={() => setActiveMetricModal(null)} className="text-zinc-500 hover:text-white transition-colors"><X size={18}/></button>
                  </div>
                  
                  <div className="p-6 overflow-y-auto custom-scrollbar flex-1 bg-[#050505]">
                      
                      {/* FINANCE VAULT VIEW */}
                      {activeMetricModal === 'FINANCE' && (
                          <div className="space-y-6">
                              <div className="flex justify-between items-center bg-green-900/10 border border-green-500/30 p-6 rounded-xl">
                                  <div>
                                      <p className="text-[11px] text-green-500 font-bold uppercase tracking-widest mb-1">Gross Revenue (All Time)</p>
                                      <h2 className="text-4xl font-black text-green-400">€{dailyFleetRevenue}</h2>
                                  </div>
                                  <button 
                                      onClick={handleResetFleetRevenue}
                                      className="bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white border border-red-500/30 px-6 py-3 rounded uppercase font-bold tracking-widest text-[11px] transition-colors flex items-center gap-2"
                                  >
                                      <Trash2 size={16} /> Wipe Test Revenue
                                  </button>
                              </div>
                              <div className="text-center p-10 border border-dashed border-zinc-800 rounded-xl text-zinc-500">
                                  <DollarSign className="mx-auto mb-4 opacity-50" size={32} />
                                  <p className="text-xs uppercase tracking-widest font-bold">Advanced P&L Ledger pending deployment in Strike 2.</p>
                              </div>
                          </div>
                      )}

                      {/* RENTALS VAULT VIEW */}
                      {activeMetricModal === 'RENTALS' && (
                          <div>
                              <p className="text-xs text-zinc-500 uppercase tracking-widest mb-4">Currently Deployed Assets: {activeRentals}</p>
                              <div className="space-y-3">
                                  {fleet.filter(b => b.status === 'DEPLOYED').map(bike => (
                                      <div key={bike.id} className="bg-zinc-900 border border-zinc-800 p-4 rounded-lg flex justify-between items-center">
                                          <div>
                                              <span className="text-blue-400 font-black tracking-widest text-sm mr-4">{bike.id}</span>
                                              <span className="text-zinc-300 font-medium">{bike.rider}</span>
                                          </div>
                                          <div className="text-right text-xs">
                                              <div className="text-zinc-500 mb-1">Return: <span className="text-zinc-300 font-bold">{new Date(bike.returnDate).toLocaleDateString()}</span></div>
                                              <div className="text-green-500 font-bold">Yield: €{bike.revenue}</div>
                                          </div>
                                      </div>
                                  ))}
                                  {activeRentals === 0 && <p className="text-center text-zinc-600 text-xs py-10 uppercase tracking-widest">No active rentals.</p>}
                              </div>
                          </div>
                      )}

                      {/* FLEET VAULT VIEW */}
                      {activeMetricModal === 'FLEET' && (
                          <div className="space-y-3">
                              <table className="w-full text-left border-collapse">
                                  <thead>
                                      <tr className="bg-zinc-900/80 border-b border-zinc-800 text-[10px] uppercase font-bold tracking-widest text-zinc-500">
                                          <th className="p-4">Asset ID</th>
                                          <th className="p-4">Status</th>
                                          <th className="p-4">Active Rider</th>
                                          <th className="p-4">Total Yield</th>
                                      </tr>
                                  </thead>
                                  <tbody>
                                      {fleet.map((bike) => (
                                          <tr key={bike.id} className="border-b border-zinc-900/50 hover:bg-zinc-800/30 transition-colors text-[12px] text-zinc-300">
                                              <td className="p-4 font-black text-white">{bike.id}</td>
                                              <td className="p-4">
                                                  <span className={`px-2 py-1 rounded text-[9px] uppercase font-bold tracking-widest border ${
                                                      bike.status === 'STANDBY' ? 'bg-green-500/10 text-green-400 border-green-500/30' :
                                                      bike.status === 'DEPLOYED' ? 'bg-blue-500/10 text-blue-400 border-blue-500/30' :
                                                      bike.status === 'PAYMENT_PENDING' ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' :
                                                      'bg-red-500/10 text-red-400 border-red-500/30'
                                                  }`}>
                                                      {bike.status.replace('_', ' ')}
                                                  </span>
                                              </td>
                                              <td className="p-4">{bike.rider !== 'None' ? bike.rider : '--'}</td>
                                              <td className="p-4 font-bold text-green-400">€{bike.revenue || 0}</td>
                                          </tr>
                                      ))}
                                  </tbody>
                              </table>
                          </div>
                      )}

                      {/* MAINTENANCE VAULT VIEW */}
                      {activeMetricModal === 'MAINTENANCE' && (
                          <div className="space-y-4">
                              <p className="text-xs text-zinc-500 uppercase tracking-widest mb-4">Assets Requiring Service: {fleet.filter(b => b.status === 'MAINTENANCE').length}</p>
                              {fleet.filter(b => b.status === 'MAINTENANCE').map(bike => (
                                  <div key={bike.id} className="bg-zinc-900 border border-zinc-800 p-5 rounded-lg">
                                      <div className="flex justify-between items-center mb-4">
                                          <div className="flex items-center gap-3">
                                              <span className="text-red-400 font-black tracking-widest text-xl">{bike.id}</span>
                                              <span className="bg-red-500/20 text-red-500 border border-red-500/30 px-2 py-0.5 rounded text-[9px] uppercase font-bold tracking-widest flex items-center gap-1.5"><AlertTriangle size={10}/> Grounded</span>
                                          </div>
                                          <button 
                                              onClick={() => { setActiveMetricModal(null); openEditModal(bike); }}
                                              className="bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded text-[10px] font-bold uppercase tracking-widest transition-colors shadow-sm flex items-center gap-1.5"
                                          >
                                              Manual Override <Sliders size={12}/>
                                          </button>
                                      </div>
                                      
                                      {/* ⚡ DETAILED BREAKDOWN */}
                                      <div className="bg-zinc-950/50 border border-zinc-800 p-4 rounded-md space-y-3">
                                          <div className="flex items-start gap-3">
                                              <Box size={16} className="text-zinc-600 shrink-0 mt-0.5"/>
                                              <div>
                                                  <p className="text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Log Entries</p>
                                                  <p className="text-xs text-zinc-200 mt-1 whitespace-pre-wrap leading-relaxed">{bike.maintenanceNotes || 'No repair notes logged.'}</p>
                                                  </div>
                                          </div>
                                          <div className="flex items-center gap-3 border-t border-zinc-800 pt-3">
                                              <Euro size={16} className="text-red-500 shrink-0"/>
                                              <div>
                                                  <p className="text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Total Expense</p>
                                                  <p className="text-sm text-red-400 font-bold tracking-tight">€{bike.maintenanceCost || 0}</p>
                                              </div>
                                          </div>
                                      </div>
                                  </div>
                              ))}
                              {fleet.filter(b => b.status === 'MAINTENANCE').length === 0 && (
                                  <div className="text-center p-10 border border-dashed border-zinc-800 rounded-xl text-green-500 bg-green-500/5">
                                      <Check className="mx-auto mb-2" size={32} />
                                      <p className="text-xs uppercase tracking-widest font-bold">All assets are operational. No maintenance required.</p>
                                  </div>
                              )}
                          </div>
                      )}

                  </div>
              </div>
          </div>
      )}

    </div>
  );
};

export default DirectorHub;