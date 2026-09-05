import React, { useState, useEffect, useRef } from 'react';
import { Terminal, Send, Zap, Heart } from 'lucide-react';
import { useNexus } from '../context/NexusContext'; 

const NeuralCommandLine = ({ onCommand }) => {
  // ⚡ THE FIX: We pull the actual hard-disconnect and connect functions straight from the system engine
  const { playSound, botName, isLiveConnected, dictionary, speak, connectLiveBridge, disconnectLiveBridge } = useNexus(); 
  const [input, setInput] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);

  // --- 🧠 THE NEXUS COMMAND PARSER ---
  const processCommand = (text) => {
    const lower = text.toLowerCase().trim();
    const rawInput = text.trim();

    if (lower.startsWith('monitor') || lower.startsWith('security') || lower.startsWith('status') || lower.startsWith('hardware')) {
        onCommand('SECURITY_MONITOR', "");
        return { success: true, type: 'SECURITY', msg: 'ACCESSING HARDWARE REGISTRY' };
    }

    if (lower === 'settings' || lower === 'config' || lower === 'setup') {
        onCommand('NAV', 'SETTINGS');
        return { success: true, type: 'SYSTEM', msg: 'ACCESSING CONFIGURATION' };
    }
    
    if (lower === 'home' || lower === 'main' || lower === 'hud') {
        onCommand('NAV', 'HOME');
        return { success: true, type: 'SYSTEM', msg: 'RETURNING TO BASE' };
    }

    if (lower === 'dictionary' || lower === 'registry' || lower === 'logic') {
        onCommand('NAV', 'DICTIONARY');
        return { success: true, type: 'SYSTEM', msg: 'ACCESSING COMMAND REGISTRY' };
    }

    if (lower === 'shutdown' || lower === 'exit' || lower === 'off' || lower === 'power down') {
        onCommand('SYS_SHUTDOWN', null);
        return { success: true, type: 'POWER', msg: 'TERMINATING SESSION...' };
    }

    // ⚡ CONVERSATION / NEURAL BRIDGE
    onCommand('CHAT', rawInput);
    return { success: true, type: 'NEURAL', msg: 'UPLINK ESTABLISHED' };
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) return;

    playSound('click'); 
    const result = processCommand(input);
    
    setInput('');
    console.log(`[${botName}_OS] EXEC_CMD: ${result.type} >> ${result.msg}`);
  };

  // ⚡ THE FIX: The UI button is now a physical hardware override switch. It bypasses the AI completely.
  const handleLiveToggle = () => {
      playSound('click');
      if (isLiveConnected) {
          console.log("[SYSTEM_OVERRIDE] Manually severing Live Bridge connection.");
          if (disconnectLiveBridge) disconnectLiveBridge();
      } else {
          console.log("[SYSTEM_OVERRIDE] Manually igniting Live Bridge connection.");
          if (connectLiveBridge) connectLiveBridge();
      }
  };

  const handleDonate = () => {
      playSound('success');
      if (speak) speak("Thank you for your support. Your generosity fuels our future.");
      if (window.require) {
          window.require('electron').shell.openExternal('https://revolut.me/aetheltech');
      }
  };

  useEffect(() => {
    const handleGlobalKey = (e) => {
        if (e.key === '/' && !isFocused) {
            e.preventDefault();
            inputRef.current?.focus();
            playSound('hover'); 
        }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [isFocused, playSound]);

  return (
    <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 w-[650px] z-50 pointer-events-auto relative">
        <form 
            onSubmit={handleSubmit}
            className={`
                relative flex items-center bg-cyan-950/40 border-2 rounded-lg backdrop-blur-xl transition-all duration-300
                ${isFocused 
                    ? 'border-cyan-400 shadow-[0_0_30px_rgba(6,182,212,0.6)] scale-105' 
                    : 'border-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.2)] scale-100 opacity-90 hover:opacity-100 hover:border-cyan-400'
                }
            `}
        >
            <div className="pl-4 pr-3 text-cyan-400 animate-pulse">
                <Terminal size={22} />
            </div>

            <button 
                type="button" 
                onClick={handleLiveToggle} 
                className={`flex items-center gap-2 px-4 py-1.5 mr-2 rounded font-black tracking-widest text-[10px] transition-all border-r border-cyan-500/50 
                ${isLiveConnected 
                    ? 'bg-orange-500/20 text-orange-400 shadow-[0_0_10px_rgba(249,115,22,0.4)] hover:bg-orange-500/40' 
                    : 'bg-cyan-900/40 text-cyan-300 hover:bg-cyan-500/30 hover:text-white'}`}
            >
                <Zap size={14} className={isLiveConnected ? "animate-pulse" : ""} /> 
                {isLiveConnected ? 'LIVE ON' : 'LIVE OFF'}
            </button>

            <input 
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onFocus={() => { setIsFocused(true); playSound('hover'); }} 
                onBlur={() => setIsFocused(false)}
                placeholder={`INPUT COMMAND FOR ${botName.toUpperCase()}...`}
                className="flex-1 bg-transparent border-none text-white font-bold font-mono text-sm px-2 py-4 focus:outline-none placeholder-cyan-500/70 uppercase tracking-wider"
                autoComplete="off"
            />

            <button type="submit" className="px-5 text-cyan-400 hover:text-white hover:scale-110 transition-all">
                <Send size={20} />
            </button>

            <div className="absolute -top-1.5 -left-1.5 w-3 h-3 border-t-2 border-l-2 border-cyan-300 shadow-[0_0_10px_cyan]"></div>
            <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 border-b-2 border-r-2 border-cyan-300 shadow-[0_0_10px_cyan]"></div>
        </form>
        
        <div className={`text-center mt-3 text-[11px] text-cyan-400 font-black tracking-[0.3em] transition-opacity duration-300 drop-shadow-[0_0_5px_rgba(6,182,212,0.8)] ${isFocused ? 'opacity-100' : 'opacity-0'}`}>
            COMM_LINK ACTIVE // {botName.toUpperCase()} NEURAL INTERFACE
        </div>

        <button 
            onClick={handleDonate}
            className="absolute bottom-5 -right-16 flex items-center justify-center w-12 h-12 bg-green-500/10 border border-green-500/50 rounded-full hover:bg-green-500 hover:text-black text-green-400 transition-all shadow-[0_0_15px_rgba(34,197,94,0.2)] hover:shadow-[0_0_30px_rgba(34,197,94,0.6)] group"
        >
            <Heart size={20} className="group-hover:animate-pulse" />
            
            <div className="absolute bottom-full mb-3 right-1/2 translate-x-1/2 w-max px-3 py-1.5 bg-black/90 border border-green-500/50 rounded text-[9px] font-black text-green-400 tracking-widest uppercase opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none shadow-xl">
                Support Aetheltech
            </div>
        </button>
    </div>
  );
};

export default NeuralCommandLine;