import React, { useState, useEffect, useRef } from 'react'; 
import { Send, Cpu, Zap, X } from 'lucide-react';
import { useNexus } from '../context/NexusContext'; 
import { sendToBrain } from '../services/nexusBrain';
import { parseIntent } from '../utils/SemanticParser'; // ⚡ NEW IMPORT

const NexusTerminal = ({ onCommand }) => {
    const { botName, userProfile, modelName, playSound, speak, userEmail, appPassword, calendarLink } = useNexus();
    
    const adminName = userProfile?.name || 'Sir';

    const [input, setInput] = useState("");
    const [logs, setLogs] = useState([
        { role: 'system', content: `[${botName ? botName.toUpperCase() : 'NEXUS'} TERMINAL ONLINE] // STABLE OFFLINE MODE` },
        { role: 'bot', content: `Systems synchronized. Awaiting input, ${adminName}.` }
    ]);
    
    const [isThinking, setIsThinking] = useState(false);
    const endRef = useRef(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [logs]);

    useEffect(() => {
        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            const handleIncomingData = (event, newText) => {
                setLogs(prev => [...prev, { role: 'system', content: newText.trim() }]);
            };
            ipcRenderer.on('terminal-incoming-data', handleIncomingData);
            return () => ipcRenderer.removeListener('terminal-incoming-data', handleIncomingData);
        }
    }, []);

    const handleClose = () => {
        if (window.require) {
            window.require('electron').ipcRenderer.send('toggle-terminal');
        }
    };

    const handleSend = async () => {
        if (!input.trim()) return;

        const userMsg = input.trim();
        setLogs(prev => [...prev, { role: 'user', content: userMsg }]);
        setInput("");
        setIsThinking(true);
        playSound('click');

        const lowerMsg = userMsg.toLowerCase();

        // ⚡ GATE 1: ZERO-TOKEN COMMS INTERCEPTOR (Upgraded to Read-Only)
        const isReadRequest = lowerMsg.includes("check") || lowerMsg.includes("read") || lowerMsg.includes("what is") || lowerMsg.includes("scan");
        const isCommsTarget = lowerMsg.includes("schedule") || lowerMsg.includes("calendar") || lowerMsg.includes("email") || lowerMsg.includes("inbox");
        
        // Only intercept if the user specifically asks to CHECK or READ their data
        if (isReadRequest && isCommsTarget) {
            
            if (!window.require) {
                setIsThinking(false);
                const msg = "Comms Interceptor is only accessible from the compiled native Desktop Application, Sir.";
                speak(msg);
                setLogs(prev => [...prev, { role: 'bot', content: msg }]);
                return; 
            }

            const { ipcRenderer, shell } = window.require('electron');
            const target = (lowerMsg.includes("email") || lowerMsg.includes("inbox") || lowerMsg.includes("emails")) ? 'emails' : 'calendar';
            
            if (target === 'emails') {
                shell.openExternal('https://mail.google.com/mail/u/0/#inbox');
            } else {
                shell.openExternal('https://calendar.google.com/calendar/r/day');
            }

            try {
                const scanResults = await ipcRenderer.invoke('scan-comms', {
                    target: target,
                    email: userEmail,
                    password: appPassword,
                    calendarUrl: calendarLink
                });

                setIsThinking(false);
                const finalResponse = scanResults || `I could not retrieve data for ${target}.`;
                speak(finalResponse);
                setLogs(prev => [...prev, { role: 'bot', content: finalResponse }]);
            } catch (err) {
                console.error("🛑 [GATE 1 ERROR]:", err);
                setIsThinking(false);
                const msg = "A local backend fracture occurred while trying to read your comms.";
                speak(msg);
                setLogs(prev => [...prev, { role: 'bot', content: msg }]);
            }
            
            return; 
        }

// ⚡ GATE 2: THE SEMANTIC PARSER (Offline Natural Language)
        const semanticMatch = parseIntent(userMsg);
        if (semanticMatch.success) {
            setIsThinking(false);
            
            if (window.require) {
                const { ipcRenderer } = window.require('electron');
                
                if (semanticMatch.command === 'HOME') {
                    // Close the terminal UI
                    ipcRenderer.send('toggle-terminal');
                } else {
                    // ⚡ Fire the command through the relay tunnel to the Main Window
                    ipcRenderer.send('relay-hud-command', semanticMatch.command); 
                }
            }

            speak(semanticMatch.reply);
            setLogs(prev => [...prev, { role: 'bot', content: semanticMatch.reply }]);
            return;
        }

        // ⚡ GATE 3: ZERO-TOKEN OSINT WIKIPEDIA INTERCEPTOR
        if (lowerMsg.startsWith("who is") || lowerMsg.startsWith("what is") || lowerMsg.startsWith("tell me about")) {
             
             if (!window.require) {
                 setIsThinking(false);
                 const msg = "OSINT Scraper requires the compiled native Desktop Application.";
                 speak(msg);
                 setLogs(prev => [...prev, { role: 'bot', content: msg }]);
                 return; 
             }

             let query = userMsg.replace(/^(who is|what is|tell me about)\s+/i, '').replace(/\?$/, '').trim();
             const { ipcRenderer } = window.require('electron');
             
             try {
                 const extract = await ipcRenderer.invoke('scrape-knowledge', query);
                 setIsThinking(false);
                 if (extract) {
                     const finalResponse = `According to the database: ${extract}`;
                     speak(finalResponse);
                     setLogs(prev => [...prev, { role: 'bot', content: finalResponse }]);
                 } else {
                     const failMsg = `I could not locate local intelligence files for "${query}".`;
                     speak(failMsg);
                     setLogs(prev => [...prev, { role: 'bot', content: failMsg }]);
                 }
             } catch (err) {
                 console.error("🛑 [GATE 2 ERROR]:", err);
                 setIsThinking(false);
                 const msg = "A local backend fracture occurred while querying the OSINT database.";
                 speak(msg);
                 setLogs(prev => [...prev, { role: 'bot', content: msg }]);
             }
             
             return; 
        }

        // ⚡ GATE 4: FALLBACK TO THE STABLE REST API
        const geminiKey = localStorage.getItem('nexus_gemini_key') || '';
        
        try {
            const rawResponse = await sendToBrain(userMsg, geminiKey, botName, adminName, modelName);
            
            let cleanResponse = rawResponse;
            try {
                const jsonMatch = rawResponse.match(/\{ "action":.* \}/);
                if (jsonMatch) {
                    const command = JSON.parse(jsonMatch[0]);
                    cleanResponse = rawResponse.replace(jsonMatch[0], "");
                    
                    // ⚡ THE FIX: Send the tool execution command to the Electron Backend
                    if (window.require) {
                        window.require('electron').ipcRenderer.send('execute-agent-tool', {
                            tool: command.action,
                            parameters: command.parameters || {}
                        });
                    }
                }
            } catch (e) { console.warn("Agent command parse failed", e); }

            setIsThinking(false);
            speak(cleanResponse.trim()); 
            setLogs(prev => [...prev, { role: 'bot', content: cleanResponse.trim() }]);
        } catch (error) {
            setIsThinking(false);
            const errorMsg = "The Stable Neural API is currently unreachable. Please check your network.";
            speak(errorMsg);
            setLogs(prev => [...prev, { role: 'system', content: errorMsg }]);
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') handleSend();
    };

    return (
        <div className="w-full h-screen bg-black/95 flex flex-col font-mono relative overflow-hidden border border-cyan-500/30">
            
            <div 
                className="w-full h-12 flex items-center justify-between px-6 bg-cyan-950/20 border-b border-cyan-900/50" 
                style={{ WebkitAppRegion: 'drag' }}
            >
                <div className="flex items-center gap-2 text-cyan-700/80">
                    <Zap size={14} className="animate-pulse" />
                    <span className="text-[10px] tracking-[0.2em] uppercase">OFFLINE INTERCEPTOR :: ACTIVE</span>
                </div>
                
                <button 
                    onClick={handleClose} 
                    style={{ WebkitAppRegion: 'no-drag' }}
                    className="text-cyan-600 hover:text-red-500 transition-colors p-2 rounded-full hover:bg-red-500/10"
                >
                    <X size={18} />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 mb-2 space-y-4 pr-4 custom-scrollbar">
                {logs.map((log, i) => (
                    <div key={i} className={`flex ${log.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] p-3 rounded transition-all ${
                            log.role === 'user' 
                                ? 'bg-cyan-950/40 text-cyan-100 border-r-2 border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.1)]' 
                                : log.role === 'system'
                                    ? 'text-cyan-600/50 text-[10px] italic border-l border-cyan-900/30 pl-2'
                                    : 'bg-gray-950/80 border-l-2 border-cyan-400 text-cyan-300 shadow-[inset_0_0_10px_rgba(0,0,0,0.5)]'
                        }`}>
                            {log.role === 'bot' && (
                                <span className="text-[9px] font-black text-cyan-500 block mb-1 tracking-widest uppercase">
                                    {botName}
                                </span>
                            )}
                            <div className="text-xs leading-relaxed whitespace-pre-wrap">{log.content}</div>
                        </div>
                    </div>
                ))}
                {isThinking && (
                    <div className="flex items-center gap-2 text-cyan-600 text-[10px] animate-pulse">
                        <Cpu size={12} className="animate-spin-slow" />
                        <span>&gt; ROUTING THROUGH NEURAL MESH...</span>
                    </div>
                )}
                <div ref={endRef} />
            </div>

            <div className="flex items-center gap-3 border-t border-cyan-900/30 p-4 bg-black">
                <span className="text-cyan-500 font-bold">&gt;_</span>
                <input 
                    className="flex-1 bg-transparent text-cyan-100 focus:outline-none placeholder-cyan-900 text-sm uppercase tracking-tighter"
                    placeholder={`Transmit to ${botName}...`}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    autoFocus
                />
                <button onClick={handleSend} className="text-cyan-600 hover:text-cyan-400 transition-colors p-2 hover:bg-cyan-500/10 rounded-full">
                    <Send size={18} />
                </button>
            </div>
        </div>
    );
};

export default NexusTerminal;