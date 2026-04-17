import React, { useState, useRef, useEffect } from 'react';

const CommandInput = () => {
  const [input, setInput] = useState('');
  const [logs, setLogs] = useState([]); // Stores the history of "thoughts"
  const [finalResponse, setFinalResponse] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const logsEndRef = useRef(null); // Auto-scroll

  // Auto-scroll to bottom of logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleCommand = async (e) => {
    if (e.key === 'Enter' && input.trim()) {
      setIsLoading(true);
      setLogs([]); // Clear old logs
      setFinalResponse(null);
      
      const commandToSend = input;
      setInput(''); // Clear input immediately

      try {
        const response = await fetch('http://127.0.0.1:8000/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: commandToSend })
        });

        // 🚀 STREAM READER
        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          // Decode the chunk (it might contain multiple lines)
          const chunk = decoder.decode(value);
          const lines = chunk.split('\n').filter(line => line.trim() !== '');

          for (const line of lines) {
            try {
              const data = JSON.parse(line);
              
              if (data.type === 'log') {
                // Add to log list
                setLogs(prev => [...prev, { agent: data.agent, message: data.message }]);
              } else if (data.type === 'response') {
                // Show final result
                setFinalResponse(data.content);
                setIsLoading(false);
              } else if (data.type === 'error') {
                setLogs(prev => [...prev, { agent: 'ERROR', message: data.message }]);
                setIsLoading(false);
              }
            } catch (err) {
              console.error("JSON Parse Error:", err);
            }
          }
        }

      } catch (error) {
        console.error('Comms Error:', error);
        setLogs(prev => [...prev, { agent: 'SYSTEM', message: "❌ Connection Lost" }]);
        setIsLoading(false);
      }
    }
  };

  // Helper to color-code Agents
  const getAgentColor = (agent) => {
    switch(agent) {
      case 'RESEARCHER': return 'text-green-400';
      case 'ENGINEER': return 'text-orange-400';
      case 'GUARDIAN': return 'text-red-500';
      case 'ORCHESTRATOR': return 'text-blue-400';
      default: return 'text-cyan-600';
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto p-4 z-50 flex flex-col justify-end min-h-[200px]">
      
      {/* 1. AGENT LOGS (The Matrix Stream) */}
      <div className="flex flex-col gap-1 mb-4 max-h-[150px] overflow-y-auto px-2 mask-linear-fade">
        {logs.map((log, index) => (
          <div key={index} className="flex items-center gap-3 text-xs font-mono animate-fade-in-up">
            <span className={`font-bold ${getAgentColor(log.agent)} w-24 text-right`}>
              [{log.agent}]
            </span>
            <span className="text-cyan-100/80 border-l border-cyan-900/50 pl-2">
              {log.message}
            </span>
          </div>
        ))}
        <div ref={logsEndRef} />
      </div>

      {/* 2. FINAL RESPONSE CARD */}
      {finalResponse && (
        <div className="mb-4 p-4 bg-black/80 backdrop-blur-xl border border-cyan-500/50 rounded-lg text-cyan-100 shadow-[0_0_20px_rgba(6,182,212,0.2)] animate-scale-in">
          <div className="text-[10px] text-cyan-500 mb-2 uppercase tracking-widest border-b border-cyan-900/50 pb-1">
            Mission Report
          </div>
          <div className="font-sans whitespace-pre-wrap leading-relaxed">
            {finalResponse}
          </div>
        </div>
      )}

      {/* 3. INPUT FIELD */}
      <div className="relative group mt-2">
        <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-600 to-blue-600 rounded-lg blur opacity-30 group-hover:opacity-60 transition duration-300"></div>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleCommand}
          disabled={isLoading}
          placeholder={isLoading ? "AGENTS ACTIVE..." : "ENTER COMMAND..."}
          className="relative w-full bg-black/90 text-cyan-400 placeholder-cyan-800 border border-cyan-500/30 rounded-lg py-3 px-4 focus:outline-none focus:ring-1 focus:ring-cyan-400 font-mono shadow-inner tracking-wider"
          autoFocus
        />
        {isLoading && (
          <div className="absolute right-3 top-3.5">
             <div className="animate-spin h-4 w-4 border-2 border-cyan-500 border-t-transparent rounded-full"></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CommandInput;