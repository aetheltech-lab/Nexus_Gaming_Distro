import React, { useState, useEffect, useRef } from 'react';
import { sendToBrain } from '../services/nexusBrain'; // Updated path
import { Send, Cpu, Terminal, Zap } from 'lucide-react';
import { useNexus } from '../context/NexusContext'; // Access Registry

const NeuralTerminal = ({ onCommand }) => {
    // ⚡ Get dynamic identity and keys from Context
    const { botName, userName, geminiKey, modelName, playSound } = useNexus();
    
    const [input, setInput] = useState("");
    const [logs, setLogs] = useState([
        { sender: 'sys', text: `NEURAL LINK ESTABLISHED // MODEL: ${modelName.toUpperCase()}` },
        { sender: 'bot', text: `Systems synchronized. Awaiting input, ${userName}.` }
    ]);
    const [isThinking, setIsThinking] = useState(false);
    const endRef = useRef(null);

    // Auto-scroll to bottom
    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [logs]);

    const handleSend = async () => {
        if (!input.trim()) return;

        const userMsg = input;
        setLogs(prev => [...prev, { sender: 'user', text: userMsg }]);
        setInput("");
        setIsThinking(true);
        playSound('click');

        // ⚡ Pass all dynamic settings to the Brain
        const rawResponse = await sendToBrain(userMsg, geminiKey, botName, userName, modelName);

        let cleanResponse = rawResponse;
        try {
            const jsonMatch = rawResponse.match(/\{ "action":.* \}/);
            if (jsonMatch) {
                const command = JSON.parse(jsonMatch[0]);
                console.log("NEXUS AGENT COMMAND:", command);
                
                cleanResponse = rawResponse.replace(jsonMatch[0], "");
                if (onCommand) onCommand(command);
            }
        } catch (e) {
            console.warn("Nexus Command parse failed", e);
        }

        setIsThinking(false);
        setLogs(prev => [...prev, { sender: 'bot', text: cleanResponse.trim() }]);
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') handleSend();
    };

    return (
        <div className="w-full h-full bg-black/90 p-6 flex flex-col font-mono relative">
            {/* Header: Dynamic Model Info */}
            <div className="absolute top-4 right-4 flex items-center gap-2 text-cyan-700/50">
                <Zap size={14} className="animate-pulse" />
                <span className="text-[10px] tracking-[0.2em] uppercase">{modelName} :: CLOUD_LINK</span>
            </div>

            {/* Chat Logs */}
            <div className="flex-1 overflow-y-auto mb-4 space-y-4 pr-2 custom-scrollbar">
                {logs.map((log, i) => (
                    <div key={i} className={`flex ${log.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] p-3 rounded transition-all ${
                            log.sender === 'user' 
                                ? 'bg-cyan-950/40 text-cyan-100 border-r-2 border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.1)]' 
                                : log.sender === 'sys'
                                    ? 'text-cyan-600/50 text-[10px] italic border-l border-cyan-900/30 pl-2'
                                    : 'bg-gray-950 border-l-2 border-cyan-400 text-cyan-300 shadow-[inset_0_0_10px_rgba(0,0,0,0.5)]'
                        }`}>
                            {log.sender === 'bot' && (
                                <span className="text-[9px] font-black text-cyan-500 block mb-1 tracking-widest uppercase">
                                    {botName}
                                </span>
                            )}
                            <div className="text-xs leading-relaxed">{log.text}</div>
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

            {/* Input Field */}
            <div className="flex items-center gap-3 border-t border-cyan-900/30 pt-4">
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

export default NeuralTerminal;