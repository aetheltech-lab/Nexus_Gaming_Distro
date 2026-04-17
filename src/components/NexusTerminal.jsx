import React, { useState, useEffect, useRef } from 'react';
import { useNexus } from '../context/NexusContext';
import { useGeminiText } from '../hooks/useGeminiText';

export const NexusTerminal = () => {
  const { userProfile, botName } = useNexus();
const apiKey = userProfile?.geminiKey || localStorage.getItem('nexus_gemini_key') || '';  // Notice we pull the new agentStatus variable here
  const { sendTextCommand, isProcessing, agentStatus } = useGeminiText(apiKey);
  
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    { role: 'system', content: `[${botName ? botName.toUpperCase() : 'NEXUS'} TERMINAL ONLINE] // TEXT ENGINE STANDING BY.` }
  ]);
  
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing, agentStatus]);

  const handleClose = () => {
    if (window.require) {
      window.require('electron').ipcRenderer.send('toggle-terminal');
    }
  };

  const executeCommand = async () => {
    if (!input.trim() || isProcessing) return;

    const userText = input.trim();
    setInput(''); 
    
    // ⚡ WE NOW SAVE THE HISTORY AND SEND IT TO THE AI
    const updatedMessages = [...messages, { role: 'user', content: userText }];
    setMessages(updatedMessages);

    // ⚡ PASS THE ENTIRE HISTORY TO THE AGENT
    const responseText = await sendTextCommand(updatedMessages, botName);
    
    setMessages(prev => [...prev, { role: 'assistant', content: responseText }]);
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-black/40 backdrop-blur-md border border-cyan-500/30 text-cyan-400 font-mono overflow-hidden shadow-[0_0_15px_rgba(0,255,255,0.1)]">
      
      <div 
        className="h-10 border-b border-cyan-500/30 flex items-center justify-between px-4 bg-gradient-to-r from-cyan-900/20 to-transparent" 
        style={{ WebkitAppRegion: 'drag' }}
      >
        <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-orange-500 animate-bounce' : 'bg-cyan-400 animate-pulse'}`}></div>
            <span className="text-xs font-bold tracking-widest text-cyan-300">
                {botName ? botName.toUpperCase() : 'NEXUS'} // DEV_TERMINAL
            </span>
        </div>
        <button 
            onClick={handleClose} 
            className="text-cyan-600 hover:text-red-500 transition-colors z-50 text-xl leading-none" 
            style={{ WebkitAppRegion: 'no-drag' }}
        >
          ×
        </button>
      </div>

      <div className="flex-1 p-4 overflow-y-auto space-y-4 select-text" style={{ WebkitAppRegion: 'no-drag' }}>
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div 
                className={`max-w-[85%] p-3 rounded-lg text-sm whitespace-pre-wrap ${
                    msg.role === 'user' 
                    ? 'bg-cyan-900/40 border border-cyan-500/30 text-cyan-100' 
                    : msg.role === 'system'
                    ? 'bg-transparent text-cyan-600 border-none font-bold text-xs tracking-widest'
                    : 'bg-black/50 border border-cyan-700/30 text-cyan-300'
                }`}
            >
              {msg.content}
            </div>
          </div>
        ))}
        
        {/* ⚡ REAL-TIME AGENT STATUS DISPLAY */}
        {isProcessing && (
            <div className="flex justify-start">
                <div className="bg-black/80 border border-orange-500/50 text-orange-400 p-3 rounded-lg text-xs font-bold tracking-widest uppercase animate-pulse shadow-[0_0_10px_rgba(249,115,22,0.3)]">
                    {agentStatus || 'Compiling logic...'}
                </div>
            </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="h-16 border-t border-cyan-500/30 p-2 flex gap-2 bg-black/50" style={{ WebkitAppRegion: 'no-drag' }}>
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Enter prompt or code request..."
          className="flex-1 bg-transparent border-none outline-none text-cyan-100 placeholder-cyan-800 px-3 font-mono text-sm"
          onKeyDown={(e) => {
              if (e.key === 'Enter') executeCommand();
          }}
          disabled={isProcessing}
        />
        <button 
            onClick={executeCommand}
            disabled={isProcessing || !input.trim()}
            className={`px-6 uppercase tracking-widest text-xs font-bold border rounded transition-all ${
                isProcessing || !input.trim() 
                ? 'border-cyan-900 text-cyan-900 bg-transparent cursor-not-allowed'
                : 'text-cyan-400 border-cyan-500/50 hover:bg-cyan-900/50 hover:text-cyan-100'
            }`}
        >
          Execute
        </button>
      </div>
    </div>
  );
};