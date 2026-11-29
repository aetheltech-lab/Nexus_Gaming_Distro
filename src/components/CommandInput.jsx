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

        let readingStream = true;
        while (readingStream) {
          const { done, value } = await reader.read();
          if (done) {
            readingStream = false;
            break;
          }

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
      default: return 'text-zinc-500';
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
            <span className="text-zinc-300 border-l border-zinc-700 pl-3">
              {log.message}
            </span>
          </div>
        ))}
        <div ref={logsEndRef} />
      </div>

      {/* 2. FINAL RESPONSE CARD */}
      {finalResponse && (
        <div className="mb-4 p-5 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-100 shadow-sm animate-scale-in">
  <div className="text-[11px] font-semibold text-zinc-400 mb-3 uppercase tracking-wider border-b border-zinc-800 pb-2">
    Execution Report
  </div>
          <div className="font-sans whitespace-pre-wrap leading-relaxed">
            {finalResponse}
          </div>
        </div>
      )}

      {/* 3. INPUT FIELD */}
      <div className="relative mt-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleCommand}
          disabled={isLoading}
          placeholder={isLoading ? "Agents processing..." : "Enter directive..."}
          className="w-full bg-zinc-950 text-zinc-100 placeholder-zinc-500 border border-zinc-800 rounded-md py-3 px-4 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 font-sans shadow-sm transition-all"
          autoFocus
        />
        {isLoading && (
          <div className="absolute right-4 top-3.5">
             <div className="animate-spin h-4 w-4 border-2 border-blue-500 border-t-transparent rounded-full"></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CommandInput;