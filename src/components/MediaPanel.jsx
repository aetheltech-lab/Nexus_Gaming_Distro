import React from 'react';
import { useNexus } from '../context/NexusContext';
import { LayoutGrid, X } from 'lucide-react';

const MediaPanel = ({ onClose, isPopout = false }) => {
  const { playSound, installedApps = [], launchPackage, setActiveMode, botName } = useNexus();
  const safeApps = Array.isArray(installedApps) ? installedApps : [];

  const getIconClass = (iconString) => {
      if (!iconString) return 'fas fa-microchip';
      if (iconString.includes('fa-')) return iconString;
      const solids = ['university', 'wallet', 'passport', 'briefcase', 'id-card', 'signal', 'shopping-bag', 'film', 'cut', 'music', 'brain', 'robot', 'calendar-alt', 'sticky-note', 'camera', 'images', 'map-marker-alt', 'envelope', 'clock'];
      if (solids.includes(iconString)) return `fas fa-${iconString}`;
      return `fab fa-${iconString}`;
  };

  const handleAppClick = (app) => { 
    playSound('click'); 
    if (typeof launchPackage === 'function') {
      launchPackage(app.id, app.name);
    } else if (window.require && app?.name) {
      window.require('electron').ipcRenderer.send('execute-agent-tool', {
        tool: 'OPEN_APPLICATION',
        parameters: { app_name: app.name }
      });
    }
  };
  
  const handleClose = () => { 
    playSound('click'); 
    if (onClose) onClose();
    else setActiveMode('HOME'); 
  };

  const blockClicks = (e) => e.stopPropagation();

  return (
    <div className={isPopout ? "w-full h-full flex items-center justify-center bg-zinc-950 font-sans p-4" : "w-full h-full flex items-center justify-center bg-black/60 backdrop-blur-sm font-sans"}>
      <div className="w-full max-w-4xl p-4 pointer-events-auto" onClick={blockClicks}>
        <div className="bg-zinc-950 border border-zinc-800 shadow-2xl relative overflow-hidden flex flex-col max-h-[85vh] rounded-xl">
          
          <div className="flex justify-between items-center p-6 border-b border-zinc-800 bg-zinc-900">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-500/10 rounded-md">
                <LayoutGrid size={20} className="text-blue-500" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-zinc-100 tracking-wide uppercase">{botName} Grid</h2>
                <div className="text-zinc-500 text-[11px] font-medium tracking-wider uppercase mt-0.5">Application Registry</div>
              </div>
            </div>
            
            <div className="flex items-center gap-6">
               <div className="text-right">
                 <span className="text-blue-500 font-bold text-lg">{safeApps.length} </span>
                 <span className="text-zinc-500 text-[11px] uppercase font-semibold tracking-wider">Registered</span>
               </div>
               <button 
                 onClick={handleClose} 
                 className="text-zinc-500 hover:text-red-400 p-1.5 rounded-md hover:bg-red-500/10 transition-colors"
               >
                 <X size={20} />
               </button>
            </div>
          </div>

          <div className="p-6 overflow-y-auto custom-scrollbar bg-zinc-950 flex-1">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              
              <button 
                onClick={() => { playSound('click'); /* Future App Drawer trigger */ }} 
                className="group relative bg-blue-500/10 border-2 border-blue-500/30 hover:border-blue-500 hover:bg-blue-500/20 p-4 rounded-lg transition-all duration-200 flex flex-col items-center justify-center h-32 shadow-sm"
              >
                  <div className="text-3xl text-blue-500 mb-3 group-hover:scale-110 transition-transform"><i className="fas fa-plus"></i></div>
                  <div className="text-[11px] text-blue-400 font-bold tracking-wider uppercase">Register Protocol</div>
              </button>

              {safeApps.map((app) => (
                <button 
                  key={app.id} 
                  onClick={() => handleAppClick(app)} 
                  className="group relative bg-zinc-900 border border-zinc-800 hover:border-zinc-600 hover:bg-zinc-800 p-4 rounded-lg transition-all duration-200 flex flex-col items-center justify-center h-32 shadow-sm"
                >
                  <div className="text-3xl text-zinc-400 mb-3 group-hover:text-zinc-100 group-hover:scale-110 transition-all">
                    <i className={getIconClass(app.icon || 'android')}></i>
                  </div>
                  <div className="text-[11px] text-zinc-500 font-bold tracking-wider group-hover:text-zinc-300 text-center truncate w-full px-2 uppercase transition-colors">
                    {app.name}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="px-6 py-3 bg-zinc-900 border-t border-zinc-800 text-[10px] text-zinc-600 font-semibold flex justify-between uppercase tracking-wider">
            <span>Grid Render Scale: 1.0</span>
            <span>Uplink Security: Verified</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MediaPanel;