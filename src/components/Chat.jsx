import React, { useState, useEffect, useRef } from 'react';
import { Terminal as TerminalIcon, Send, Code, Monitor, Smartphone, Cpu, User, Zap, X, Loader2, Download, Share2, Lock, Crown } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { sendToBrain } from '../services/nexusBrain';
import { parseIntent } from '../utils/SemanticParser';
import { useTranslation } from 'react-i18next';

const Chat = ({ onClose }) => {
  // ⚡ ADDED isProUser to the context extraction
  const { botName, userProfile, modelName, geminiKey, playSound, speak, userEmail, appPassword, calendarLink, isLiveConnected, transmitTextToLiveBridge, connectLiveBridge, disconnectLiveBridge, isProUser, switchSettingsTab } = useNexus();
  const { t } = useTranslation();
  const adminName = userProfile?.name || 'User';

  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [previewMode, setPreviewMode] = useState('MOBILE');

  const [showProForgePrompt, setShowProForgePrompt] = useState(false);

  // ⚡ THE BEAM TO FORGE INTERCEPTOR
  const triggerAppForge = (botMessage = null) => {
      if (!isProUser) {
          setShowProForgePrompt(true);
          playSound('error');
          if (typeof speak === 'function') speak("App Forge rendering requires the Nexus Pro Matrix. Please upgrade.");
          return;
      }
      if (botMessage) {
          playSound('click');
          let code = botMessage;
          // Extract just the code if it's wrapped in markdown blocks
          const match = botMessage.match(/```(?:html)?\n([\s\S]*?)```/);
          if (match) code = match[1].trim();
          
          currentCodeRef.current = code;
          const blob = new Blob([code], { type: 'text/html' });
          setPreviewUrl(URL.createObjectURL(blob));
          if (typeof speak === 'function') speak("Code beamed to App Forge. Rendering live canvas.");
          setLogs(prev => [...prev, { role: 'system', content: `[APP FORGE] Neural code injected and rendered successfully.` }]);
      }
  };
  
  const [logs, setLogs] = useState(() => {
      try {
          const saved = localStorage.getItem('nexus_master_chat');
          return saved ? JSON.parse(saved) : [
              { role: 'system', content: `[${botName ? botName.toUpperCase() : 'NEXUS'} UNIFIED COMMS ONLINE] // CIVIC TACTICAL UI` },
              { role: 'bot', content: `Systems synchronized. Awaiting input, ${adminName}.` }
          ];
      } catch (e) {
          return [{ role: 'system', content: 'System Initialized.' }];
      }
  });

  const [previewUrl, setPreviewUrl] = useState(() => {
      try {
          const savedCode = localStorage.getItem('nexus_forge_code');
          if (savedCode) {
              const blob = new Blob([savedCode], { type: 'text/html' });
              return URL.createObjectURL(blob);
          }
      } catch(e) {}
      
      const standbyHtml = `<!DOCTYPE html><html><body style="background-color: #09090b; color: #f4f4f5; font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0;"><div style="border: 1px solid #27272a; padding: 24px; border-radius: 8px; text-align: center; background: #18181b;"><div style="font-size: 18px; font-weight: bold; letter-spacing: 1px; margin-bottom: 8px;">Canvas Standby</div><div style="font-size: 13px; color: #a1a1aa;">Use 'Compile App' or speak to Jarvis to inject render logic.</div></div></body></html>`;
      const blob = new Blob([standbyHtml], { type: 'text/html' });
      return URL.createObjectURL(blob);
  });

  const endRef = useRef(null);
  
  const getInitialForgeCode = () => {
      try { return localStorage.getItem('nexus_forge_code') || ""; } catch(e) { return ""; }
  };
  
  const currentCodeRef = useRef(getInitialForgeCode());
  const compileRef = useRef();

  // ⚡ DYNAMIC SYNC: Force override on mount
  useEffect(() => {
      const forgeCode = getInitialForgeCode();
      if (forgeCode) {
          currentCodeRef.current = forgeCode;
          const blob = new Blob([forgeCode], { type: 'text/html' });
          setPreviewUrl(URL.createObjectURL(blob));
      }
  }, []);

  useEffect(() => {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
      localStorage.setItem('nexus_master_chat', JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
      const handleLiveFeed = (e) => {
          const { sender, text } = e.detail || {};
          const safeText = typeof text === 'string' ? text : JSON.stringify(text ?? '');
          const role = (sender === 'USER' || sender === adminName) ? 'user' : 'bot';
          setLogs(prev => [...prev, { role, content: safeText }]);
      };

      const handleIncomingData = (event, newText) => {
          const safeText = typeof newText === 'string' ? newText : JSON.stringify(newText);
          setLogs(prev => [...prev, { role: 'system', content: safeText.trim() }]);
      };

      window.addEventListener('WAR_ROOM_FEED', handleLiveFeed);
      if (window.require) {
          window.require('electron').ipcRenderer.on('terminal-incoming-data', handleIncomingData);
      }

      return () => {
          window.removeEventListener('WAR_ROOM_FEED', handleLiveFeed);
          if (window.require) window.require('electron').ipcRenderer.removeListener('terminal-incoming-data', handleIncomingData);
      };
  }, [adminName]);

  // ⚡ NEW: Instant Web App Export
  const handleExportApp = () => {
      if (!currentCodeRef.current) return;
      playSound('click');
      const element = document.createElement("a");
      const file = new Blob([currentCodeRef.current], {type: 'text/html'});
      element.href = URL.createObjectURL(file);
      element.download = `Nexus_App_${Date.now()}.html`;
      document.body.appendChild(element);
      element.click();
      document.body.removeChild(element);
      setLogs(prev => [...prev, { role: 'system', content: `[SYSTEM] Application exported to local storage.` }]);
  };

  // ⚡ NEW: Share Logic (Hooks into your Cloud Sync)
  const handleShareApp = async () => {
      if (!currentCodeRef.current || !window.require) return;
      playSound('click');
      setIsThinking(true);
      try {
          const { ipcRenderer } = window.require('electron');
          const tempFilename = `Shared_Nexus_App_${Date.now()}.html`;
          
          // 1. Write temp file to sandbox and capture the path
          const writeResult = await ipcRenderer.invoke('draft-and-validate-code', { 
              filename: tempFilename, 
              code_content: currentCodeRef.current 
          });
          
          if (writeResult.success) {
              // 2. Push to Cloud using the exact absolute path we just generated
              const result = await ipcRenderer.invoke('push-to-cloud', { 
                  filename: tempFilename, 
                  customPath: writeResult.path 
              });
              
              if (result.success) {
                  setLogs(prev => [...prev, { role: 'system', content: `[SHARE LINK SECURED] App pushed to cloud vault. Ready for distribution.` }]);
              } else {
                  setLogs(prev => [...prev, { role: 'system', content: `[ERROR] Failed to generate share link: ${result.error}` }]);
              }
          } else {
              setLogs(prev => [...prev, { role: 'system', content: `[ERROR] Sandbox drafting failed.` }]);
          }
      } catch (err) {
          setLogs(prev => [...prev, { role: 'system', content: `[ERROR] Share protocol fractured.` }]);
      } finally {
          setIsThinking(false);
      }
  };

  useEffect(() => {
      compileRef.current = handleCompileApp;
  });

  // ⚡ THE UNIVERSAL BRIDGE: Listen to BOTH Chat and Forge frequencies!
  useEffect(() => {
      const handleTrigger = (e) => { 
          // If the Live Bridge fires an update, instantly feed it to the Chat Compiler
          if (compileRef.current && e.detail) compileRef.current(e.detail); 
      };
      
      window.addEventListener('TRIGGER_APP_COMPILER', handleTrigger);
      window.addEventListener('TRIGGER_FORGE_COMPILE', handleTrigger);
      
      return () => {
          window.removeEventListener('TRIGGER_APP_COMPILER', handleTrigger);
          window.removeEventListener('TRIGGER_FORGE_COMPILE', handleTrigger);
      };
  }, []);

  const handleCompileApp = async (externalPrompt = null) => {
    const userPrompt = typeof externalPrompt === 'string' ? externalPrompt : input.trim();
    if (!userPrompt || isThinking) return;
    
    if (typeof externalPrompt !== 'string') setInput("");
    
    setLogs(prev => [...prev, { role: 'user', content: `[APP COMPILE REQUEST]: ${userPrompt}` }]);
    setIsThinking(true);

    if (isLiveConnected) window.dispatchEvent(new Event('PAUSE_MIC_THREAD'));
    let renderSuccess = false;

    try {
      let codeContext = currentCodeRef.current 
        ? `\n\nCURRENT APP CODE TO MODIFY:\n\`\`\`html\n${currentCodeRef.current}\n\`\`\`\n\nYou MUST return the FULL, complete updated HTML code including your new changes. Do NOT return partial snippets.` 
        : '';

      // ⚡ THE MONETIZATION ENGINE: Free users get the watermark.
      const watermarkRule = isProUser 
        ? "" 
        : "\n4. WATERMARK PROTOCOL: You MUST include a fixed, glowing, non-intrusive watermark in the bottom right corner of the UI that says 'Created by Nexus AI'.";

      const systemPrompt = `You are Nexus App Builder, an expert front-end engineer. 
Build or update a single-file interactive web application based on this request: "${userPrompt}".
CRITICAL RULES:
1. Return ONLY a fully self-contained HTML string containing Tailwind CSS via CDN and vanilla JavaScript.
2. The UI must match a clean, modern, high-contrast "Civic Enterprise" aesthetic using solid dark zinc backgrounds and sharp borders.
3. Return ONLY valid raw HTML code. Do NOT wrap it in markdown. Start directly with <!DOCTYPE html> and end with </html>.${watermarkRule}${codeContext}`;

      // ⚡ THE ELITE AUTONOMOUS ROUTER (Sandbox -> 3.8 -> 2.5)
      let rawHtmlRaw = null;
      let response = null;

      try {
          // TIER 1: Attempt Antigravity Sandbox via Interactions API
          response = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions?key=${geminiKey}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ agent: "antigravity-preview-09-2026", input: systemPrompt, environment: "remote" })
          });
          
          if (response.ok) {
              const data = await response.json();
              rawHtmlRaw = data.output_text || data.candidates?.[0]?.content?.parts?.[0]?.text;
          }
      } catch (e) { 
          console.warn("[APP_FORGE] Antigravity network fracture."); 
      }

      // TIER 2: If Antigravity failed, threw 400, or is locked, route to 3.8-Flash
      if (!rawHtmlRaw) {
          console.warn("[APP_FORGE] Engaging gemini-3.8-flash...");
          response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiKey}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ contents: [{ parts: [{ text: systemPrompt }] }] })
          });
          
          // TIER 3: If 3.8-Flash is overloaded (503), hit the ultra-stable 2.5-Flash
          if (!response.ok && response.status === 503) {
              console.warn("[APP_FORGE] 3.8-Flash overloaded. Engaging gemini-2.5-flash...");
              response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ contents: [{ parts: [{ text: systemPrompt }] }] })
              });
          }

          if (!response.ok) {
              const errText = await response.text();
              throw new Error(`API ${response.status}: ${errText.slice(0, 100)}`);
          }

          const data = await response.json();
          rawHtmlRaw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      }
      if (rawHtmlRaw) {
        let rawHtml = rawHtmlRaw.trim();
        if (rawHtml.startsWith('```html')) rawHtml = rawHtml.replace(/^```html/, '').replace(/```$/, '').trim();
        else if (rawHtml.startsWith('```')) rawHtml = rawHtml.replace(/^```/, '').replace(/```$/, '').trim();

        currentCodeRef.current = rawHtml;

        const blob = new Blob([rawHtml], { type: 'text/html' });
        const blobUrl = URL.createObjectURL(blob);
        
        setPreviewUrl(blobUrl);
        renderSuccess = true;
        setLogs(prev => [...prev, { role: 'system', content: `[SUCCESS] Application compiled to Memory Blob and deployed.` }]);

        setTimeout(() => {
            if (isLiveConnected) {
                window.dispatchEvent(new Event('RESUME_MIC_THREAD'));
                setTimeout(() => {
                    if (transmitTextToLiveBridge) {
                        transmitTextToLiveBridge(`[SYSTEM NOTIFICATION]: I have successfully compiled and deployed the app requested by the user: "${userPrompt}". It is now actively rendering on the Canvas. Please give the user a very brief, 1-sentence vocal summary confirming the app is ready.`);
                    }
                }, 500);
            }
        }, 3500);

      } else {
        const reason = data.error?.message || data.candidates?.[0]?.finishReason || 'unknown sandbox rejection';
        setLogs(prev => [...prev, { role: 'system', content: `[ERROR] Model returned no content (reason: ${reason}).` }]);
      }
    } catch (err) {
      setLogs(prev => [...prev, { role: 'system', content: `[ERROR] Network fracture during compilation: ${err.message}` }]);
    } finally {
      setIsThinking(false);
      if (!renderSuccess && isLiveConnected) {
          window.dispatchEvent(new Event('RESUME_MIC_THREAD'));
      }
    }
  };

  const handleTransmit = async () => {
      if (!input.trim() || isThinking) return;

      const userMsg = input.trim();
      setInput("");
      setLogs(prev => [...prev, { role: 'user', content: userMsg }]);
      
      if (isLiveConnected && transmitTextToLiveBridge) {
          transmitTextToLiveBridge(userMsg);
          return;
      }

      setIsThinking(true);
      playSound('click');
      const lowerMsg = userMsg.toLowerCase();

      if ((lowerMsg.includes("check") || lowerMsg.includes("read") || lowerMsg.includes("scan")) && 
          (lowerMsg.includes("schedule") || lowerMsg.includes("calendar") || lowerMsg.includes("email") || lowerMsg.includes("inbox"))) {
          
          if (!window.require) {
              setIsThinking(false);
              setLogs(prev => [...prev, { role: 'bot', content: "Offline Comms Interceptor requires Native Application." }]);
              return; 
          }
          const { ipcRenderer, shell } = window.require('electron');
          const target = (lowerMsg.includes("email") || lowerMsg.includes("inbox")) ? 'emails' : 'calendar';
          if (target === 'emails') shell.openExternal('https://mail.google.com/mail/u/0/#inbox');
          else shell.openExternal('https://calendar.google.com/calendar/r/day');

          try {
              const scanResults = await ipcRenderer.invoke('scan-comms', { target, email: userEmail, password: appPassword, calendarUrl: calendarLink });
              setIsThinking(false);
              const finalResponse = scanResults || `I could not retrieve data for ${target}.`;
              speak(finalResponse);
              setLogs(prev => [...prev, { role: 'bot', content: finalResponse }]);
          } catch (err) {
              setIsThinking(false);
              setLogs(prev => [...prev, { role: 'bot', content: "Backend fracture reading comms." }]);
          }
          return; 
      }

      const semanticMatch = parseIntent(userMsg);
      if (semanticMatch.success) {
          setIsThinking(false);
          if (window.require) {
              const { ipcRenderer } = window.require('electron');
              if (semanticMatch.command === 'HOME') onClose();
              else ipcRenderer.send('relay-hud-command', semanticMatch.command); 
          }
          speak(semanticMatch.reply);
          setLogs(prev => [...prev, { role: 'bot', content: semanticMatch.reply }]);
          return;
      }

      try {
          const rawResponse = await sendToBrain(userMsg, geminiKey, botName, adminName, modelName);
          let cleanResponse = rawResponse;
          try {
              const jsonMatch = rawResponse.match(/\{ "action":.* \}/);
              if (jsonMatch) {
                  const command = JSON.parse(jsonMatch[0]);
                  cleanResponse = rawResponse.replace(jsonMatch[0], "");
                  if (window.require) {
                      window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: command.action, parameters: command.parameters || {} });
                  }
              }
          } catch (e) {}

          setIsThinking(false);
          speak(cleanResponse.trim()); 
          setLogs(prev => [...prev, { role: 'bot', content: cleanResponse.trim() }]);
      } catch (error) {
          setIsThinking(false);
          setLogs(prev => [...prev, { role: 'system', content: "API Unreachable in Offline Mode." }]);
      }
  };

  return (
    <div className="w-full h-full flex bg-zinc-950 font-sans text-zinc-100 overflow-hidden">
      <div className="w-[500px] flex flex-col border-r border-zinc-800 bg-zinc-950 relative z-10">
        <div className="p-4 border-b border-zinc-800 bg-zinc-900/50 flex justify-between items-center">
            <div className="flex items-center gap-3">
                <TerminalIcon className="text-cyan-400" size={20} />
                <div>
                    <h2 className="text-sm font-black tracking-widest text-cyan-400 uppercase">{t('chat.title', 'UNIFIED COMMS')}</h2>
                    <div className="flex items-center gap-2 mt-1">
                        <Zap size={10} className={isLiveConnected ? "text-cyan-300 animate-pulse" : "text-cyan-700"} />
                        <span className="text-[9px] tracking-widest uppercase text-cyan-600">
                            {isLiveConnected ? t('chat.bridge_active', 'LIVE BRIDGE ACTIVE') : t('chat.bridge_offline', 'OFFLINE INTERCEPTOR')}
                        </span>
                    </div>
                </div>
            </div>
            <div className="flex items-center gap-3">
                <button 
                    onClick={() => {
                        if (isLiveConnected && disconnectLiveBridge) disconnectLiveBridge();
                        else if (!isLiveConnected && connectLiveBridge) connectLiveBridge();
                    }}
                    className={`px-3 py-1 rounded text-[9px] font-bold uppercase tracking-widest border transition-colors ${
                        isLiveConnected 
    ? 'bg-blue-500/10 text-blue-400 border-blue-500/30 hover:bg-blue-500/20' 
    : 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:text-zinc-300 hover:border-zinc-700'
                    }`}
                >
                    {isLiveConnected ? 'Link: ON' : 'Link: OFF'}
                </button>
                <button onClick={onClose} className="p-2 text-cyan-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors">
                    <X size={18} />
                </button>
            </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar select-text">
            {logs.map((log, i) => (
                <div key={i} className={`flex ${log.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] p-3 rounded-md border ${
                        log.role === 'user' 
    ? 'bg-blue-900/20 border-blue-800/50 text-blue-100 shadow-sm' 
    : log.role === 'system'
        ? 'bg-transparent border-none text-zinc-500 text-[10px] italic py-1'
        : 'bg-zinc-900 border-zinc-800 text-zinc-300 shadow-sm'
                    }`}>
                        {log.role !== 'system' && (
                            <div className="flex items-center gap-2 mb-2 opacity-60">
                                {log.role === 'user' ? <User size={10} /> : <Cpu size={10} />}
                                <span className="text-[9px] font-black tracking-widest uppercase">
                                    {log.role === 'user' ? adminName : botName}
                                </span>
                            </div>
                        )}
                        <div className="text-xs leading-relaxed whitespace-pre-wrap">{log.content}</div>
                        
                        {/* ⚡ THE TACTICAL "BEAM TO FORGE" BUTTON */}
                        {log.role === 'bot' && log.content.includes('```') && (
                            <button 
                                onClick={() => triggerAppForge(log.content)}
                                className="mt-3 flex w-max items-center gap-2 bg-purple-500/10 border border-purple-500/50 hover:bg-purple-500 hover:text-black text-purple-400 px-4 py-2 rounded-md text-[10px] font-bold tracking-widest uppercase transition-all shadow-sm"
                            >
                                <Zap className="animate-pulse" size={14}/> Beam to App Forge
                            </button>
                        )}
                    </div>
                </div>
            ))}
            {isThinking && (
                <div className="flex items-center gap-2 text-cyan-600 text-[10px] animate-pulse">
                    <Loader2 className="animate-spin" size={12}/>
                    <span>PROCESSING DIRECTIVE...</span>
                </div>
            )}
            <div ref={endRef} />
        </div>

        <div className="p-4 border-t border-zinc-800 bg-zinc-950">
            <input 
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleTransmit()}
                placeholder={t('chat.placeholder', 'Enter command or directive...')}
                disabled={isThinking}
                className="w-full bg-zinc-900 border border-zinc-800 px-4 py-3 text-[13px] text-zinc-100 placeholder-zinc-500 rounded-md focus:outline-none focus:border-cyan-500 transition-colors mb-4 shadow-sm"
            />
            
            {/* ⚡ THE SLEEK TACTICAL INPUT BUTTONS */}
            <div className="flex gap-3">
                <button 
                    onClick={handleTransmit}
                    disabled={isThinking || !input.trim()}
                    className="flex-1 bg-blue-500/10 border border-blue-500/50 hover:bg-blue-500 hover:text-black text-blue-500 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                    <Send size={14}/> {t('chat.send', 'Transmit')}
                </button>
                <button 
                    onClick={() => {
                        if (!isProUser) triggerAppForge();
                        else handleCompileApp();
                    }}
                    disabled={isThinking || (!input.trim() && isProUser)}
                    className="flex-1 bg-green-500/10 border border-green-500/50 hover:bg-green-500 hover:text-black text-green-500 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                    <Code size={14}/> {t('chat.compile', 'Compile App')}
                </button>
            </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col bg-zinc-950 relative z-0 border-l border-zinc-800">
        
        {/* 🚨 THE PRO UPGRADE MODAL 🚨 */}
        {showProForgePrompt && (
            <div className="absolute inset-0 z-[999] bg-black/90 backdrop-blur-sm flex items-center justify-center p-8 font-sans animate-in fade-in">
                <div className="bg-zinc-950 border border-amber-500/50 p-8 rounded-2xl shadow-[0_0_40px_rgba(245,158,11,0.15)] max-w-sm w-full text-center relative overflow-hidden">
                    <button onClick={() => setShowProForgePrompt(false)} className="absolute top-4 right-4 text-zinc-500 hover:text-red-400 transition-colors"><X size={20}/></button>
                    <Crown className="text-amber-500 mx-auto mb-4 drop-shadow-[0_0_15px_rgba(245,158,11,0.5)]" size={48}/>
                    <h2 className="text-xl font-bold uppercase tracking-widest text-zinc-100 mb-2">Pro Matrix Required</h2>
                    <p className="text-[12px] text-zinc-400 leading-relaxed mb-6 font-medium">
                        Live visual rendering, PC/Mobile previews, and instant app packaging are exclusive to the <span className="text-amber-500 font-bold">App Forge</span>.
                    </p>
                    <button 
                        onClick={() => {
                            setShowProForgePrompt(false); 
                            switchSettingsTab('PRO'); 
                            // ⚡ REMOVED onClose() HERE SO IT DOES NOT OVERRIDE THE ROUTE
                        }}
                        className="w-full bg-amber-500/10 border border-amber-500/50 hover:bg-amber-500 hover:text-black text-amber-500 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase transition-all shadow-sm"
                    >
                        Upgrade via Settings
                    </button>
                </div>
            </div>
        )}

        {!isProUser ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 space-y-6 text-center">
                <div className="relative">
                    <div className="absolute inset-0 bg-amber-500/20 blur-3xl rounded-full"></div>
                    <Lock className="text-amber-500 relative z-10 drop-shadow-[0_0_15px_rgba(245,158,11,0.5)]" size={64}/>
                </div>
                <div className="space-y-3 mb-4">
                    <h2 className="text-3xl font-bold uppercase tracking-widest text-zinc-100">App Forge Locked</h2>
                    <p className="text-zinc-400 font-medium tracking-wide text-[13px] max-w-md mx-auto leading-relaxed">
                        The visual canvas and instant packaging pipeline require the <span className="text-amber-500 font-bold">Nexus Pro Matrix</span>. You can still generate raw code in the Unified Comms channel.
                    </p>
                </div>
                <button 
                    onClick={() => switchSettingsTab('PRO')}
                    className="bg-amber-500/10 border border-amber-500/50 hover:bg-amber-500 hover:text-black text-amber-500 px-8 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase transition-all shadow-[0_0_15px_rgba(245,158,11,0.2)]"
                >
                    Upgrade via Settings
                </button>
            </div>
        ) : (
            <>
                {/* ⚡ CIVIC CANVAS HEADER */}
                <div className="h-14 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between px-6">
                      <div className="flex items-center gap-2 text-[10px] text-cyan-600 font-bold uppercase tracking-widest">
                          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span> {t('chat.app_forge', 'App Forge')}
                      </div>
                      
                      <div className="flex items-center gap-4">
                          {/* View Toggles */}
                          <div className="flex border border-cyan-900 rounded bg-black overflow-hidden">
                              <button onClick={() => setPreviewMode('PC')} className={`px-3 py-1 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors ${previewMode === 'PC' ? 'bg-cyan-900 text-cyan-100' : 'text-cyan-700 hover:text-cyan-400'}`}>
                                  <Monitor size={12}/> PC
                              </button>
                              <button onClick={() => setPreviewMode('MOBILE')} className={`px-3 py-1 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors ${previewMode === 'MOBILE' ? 'bg-cyan-900 text-cyan-100' : 'text-cyan-700 hover:text-cyan-400'}`}>
                                  <Smartphone size={12}/> {t('chat.mobile', 'Mobile')}
                              </button>
                              <button onClick={() => setPreviewMode('CODE')} className={`px-3 py-1 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors ${previewMode === 'CODE' ? 'bg-cyan-900 text-cyan-100' : 'text-cyan-700 hover:text-cyan-400'}`}>
                                  <Code size={12}/> {t('chat.code', 'Code')}
                              </button>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex items-center gap-2">
                              <button onClick={handleExportApp} className="px-3 py-1 bg-cyan-950/50 border border-cyan-700 hover:bg-cyan-800 rounded text-cyan-400 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors">
                                  <Download size={12}/> {t('chat.export', 'Export')}
                              </button>
                              <button onClick={handleShareApp} className="px-3 py-1 bg-purple-950/50 border border-purple-700 hover:bg-purple-800 rounded text-purple-400 flex items-center gap-2 text-[10px] uppercase font-bold transition-colors">
                                  <Share2 size={12}/> {t('chat.share', 'Share')}
                              </button>
                          </div>
                      </div>
                  </div>
                  
                  <div className="flex-1 flex items-center justify-center p-6 bg-zinc-900 relative">
                      <div className={`relative bg-black overflow-hidden shadow-[0_0_30px_rgba(0,255,255,0.1)] ${
                          previewMode === 'PC' || previewMode === 'CODE'
                          ? 'w-full h-full rounded-md border border-cyan-500/40' 
                          : 'w-[375px] h-[812px] rounded-[3rem] border-[10px] border-gray-900 shadow-[0_0_50px_rgba(0,0,0,0.5)]'
                      }`}>
                          {previewMode === 'MOBILE' && <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-gray-900 rounded-b-2xl z-50"></div>}
                          
                          {/* ⚡ DYNAMIC RENDERER: Code View vs Canvas View */}
                          {previewMode === 'CODE' ? (
                              <div className="absolute inset-0 p-6 bg-gray-950 overflow-y-auto z-10 custom-scrollbar">
                                  <pre className="text-green-400 text-xs font-mono whitespace-pre-wrap select-text pb-20">
                                      {currentCodeRef.current || "/* No logic compiled yet. Awaiting directives... */"}
                                  </pre>
                              </div>
                          ) : (
                              <iframe 
                                  title="Canvas Preview"
                                  src={previewUrl}
                                  sandbox="allow-scripts allow-forms allow-modals allow-same-origin" 
                                  className="w-full h-full border-0 bg-gray-950 relative z-10"
                              />
                          )}
                      </div>
                  </div>
            </>
        )}
      </div>
    </div>
  );
};

export default Chat;