import React, { useState, useEffect } from 'react';
import { useJarvis } from '../context/JarvisContext';

const LogsPanel = ({ onSetAlarm }) => {
  const { playSound, setActiveMode } = useJarvis();
  const [logText, setLogText] = useState('');
  
  useEffect(() => {
      const saved = localStorage.getItem('jarvis_incident_logs');
      if (saved) setLogText(saved);
  }, []);

  const handleSave = () => {
      localStorage.setItem('jarvis_incident_logs', logText);
      playSound('click');
      setActiveMode('HOME');
  };

  // Block clicks to prevent closing when typing
  const blockClicks = (e) => e.stopPropagation();

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/90">
      <div className="w-full max-w-4xl p-4 pointer-events-auto" onClick={blockClicks}>
        <div className="border-2 border-orange-500/40 shadow-[0_0_50px_rgba(255,165,0,0.2)] bg-black h-[70vh] flex flex-col relative">
          
          <div className="flex justify-between items-end p-6 border-b border-orange-500/30">
            <div>
              <h2 className="text-2xl font-orbitron text-orange-500 tracking-widest">INCIDENT LOGS</h2>
              <div className="text-orange-900 font-mono text-xs">SECURITY LEVEL: CLASSIFIED</div>
            </div>
            <button onClick={() => setActiveMode('HOME')} className="text-gray-500 border border-gray-500/30 px-3 py-1 text-[10px] hover:text-white uppercase font-bold">CLOSE</button>
          </div>

          <textarea 
              className="flex-1 bg-black text-orange-400 font-mono p-4 outline-none resize-none text-sm custom-scrollbar"
              placeholder="ENTER INCIDENT REPORT..."
              value={logText}
              onChange={(e) => setLogText(e.target.value)}
          />

          <div className="p-4 border-t border-orange-500/30 flex justify-end gap-4">
              <button onClick={handleSave} className="bg-orange-500/20 text-orange-500 border border-orange-500 px-6 py-2 text-xs font-bold hover:bg-orange-500/40">SAVE ENTRY</button>
          </div>
        </div>
      </div>
    </div>
  );
};
export default LogsPanel;