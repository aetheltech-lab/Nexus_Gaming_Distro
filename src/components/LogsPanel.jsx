import React, { useState, useEffect } from 'react';
import { useNexus } from '../context/NexusContext'; // ⚡ FIXED IMPORT
import { FileText, X, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const LogsPanel = ({ onSetAlarm, onClose, isPopout = false }) => {
  const { playSound, setActiveMode } = useNexus();
  const { t } = useTranslation();
  const [logText, setLogText] = useState('');
  const handleClose = onClose || (() => setActiveMode('HOME'));
  
  useEffect(() => {
      const saved = localStorage.getItem('jarvis_incident_logs');
      if (saved) setLogText(saved);
  }, []);

  const handleSave = () => {
      localStorage.setItem('jarvis_incident_logs', logText);
      playSound('click');
      handleClose();
  };

  const blockClicks = (e) => e.stopPropagation();

  return (
    <div className={isPopout ? "w-full h-full flex items-center justify-center bg-zinc-950 font-sans p-4" : "w-full h-full flex items-center justify-center bg-black/60 backdrop-blur-sm font-sans"}>
      <div className="w-full max-w-4xl h-full max-h-[82vh] p-2 pointer-events-auto" onClick={blockClicks}>
        <div className="bg-zinc-950 border border-zinc-800 shadow-2xl rounded-xl h-full flex flex-col relative overflow-hidden">
          
          <div className="flex justify-between items-center px-6 py-4 border-b border-zinc-800 bg-zinc-900">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-500/10 rounded-md">
                <FileText size={20} className="text-blue-500" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-zinc-100 tracking-wide uppercase">{t('logs.title', 'Notes & Activity Logs')}</h2>
                <div className="text-zinc-500 text-[11px] font-medium tracking-wider uppercase mt-0.5">{t('logs.subtitle', 'Saved Locally on Your PC')}</div>
              </div>
            </div>
            <button 
              onClick={handleClose} 
              className="text-zinc-500 hover:text-red-400 p-1.5 rounded-md hover:bg-red-500/10 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 p-6 bg-zinc-950">
            <textarea 
                className="w-full h-full bg-zinc-900/50 text-zinc-200 border border-zinc-800 rounded-md p-5 outline-none resize-none text-[13px] leading-relaxed custom-scrollbar focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all shadow-inner"
                placeholder="Write notes, reminders, or activity logs here..."
                value={logText}
                onChange={(e) => setLogText(e.target.value)}
            />
          </div>

          <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-950 flex justify-end gap-4">
              <button 
                onClick={handleSave} 
                className="flex items-center gap-2 bg-blue-600 text-white border border-transparent px-6 py-2.5 rounded-md text-[12px] font-bold tracking-wider uppercase hover:bg-blue-500 transition-colors shadow-sm"
              >
                <Save size={16} /> {t('logs.save', 'Save Notes')}
              </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LogsPanel;