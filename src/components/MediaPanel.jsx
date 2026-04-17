import React, { useState } from 'react';
import { useNexus } from '../context/NexusContext'; // Linked to Nexus
import AppDrawer from './AppDrawer';

const MediaPanel = () => {
  // ⚡ Integrated with Nexus Registry
  const { playSound, installedApps, launchPackage, setActiveMode, botName } = useNexus();
  const [showDrawer, setShowDrawer] = useState(false);

  // --- ICON LOGIC: Preserved from original ---
  const getIconClass = (iconString) => {
      if (!iconString) return 'fas fa-microchip';
      if (iconString.includes('fa-')) return iconString;
      const solids = ['university', 'wallet', 'passport', 'briefcase', 'id-card', 'signal', 'shopping-bag', 'film', 'cut', 'music', 'brain', 'robot', 'calendar-alt', 'sticky-note', 'camera', 'images', 'map-marker-alt', 'envelope', 'clock'];
      if (solids.includes(iconString)) return `fas fa-${iconString}`;
      return `fab fa-${iconString}`;
  };

  const handleAppClick = (app) => { 
    playSound('click'); 
    launchPackage(app.id, app.name); 
  };
  
  const handleClose = () => { 
    playSound('click'); 
    setActiveMode('HOME'); 
  };

  const blockClicks = (e) => e.stopPropagation();

  return (
    <>
    {showDrawer && <AppDrawer onClose={() => setShowDrawer(false)} />}
    
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/90">
      <div className="w-full max-w-4xl p-4 pointer-events-auto" onClick={blockClicks}>
        <div className="border-2 border-cyan/40 shadow-[0_0_100px_rgba(0,0,0,1)] relative overflow-hidden flex flex-col max-h-[85vh]" style={{backgroundColor: '#000000', opacity: 1, zIndex: 60, position: 'relative'}}>
          
          {/* DECORATIVE CORNERS */}
          <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-cyan"></div>
          <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-cyan"></div>
          <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-cyan"></div>
          <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-cyan"></div>

          {/* HEADER: REBRANDED FOR NEXUS */}
          <div className="flex justify-between items-end p-6 border-b border-cyan/30 bg-black z-10">
            <div>
              <h2 className="text-2xl font-orbitron text-cyan tracking-widest uppercase">{botName} Grid</h2>
              <div className="text-cyan-dim font-mono text-xs uppercase tracking-tighter">Neural_Interface_Synchronized</div>
            </div>
            <div className="text-right flex flex-col items-end gap-2">
               <button onClick={handleClose} className="text-gray-500 border border-gray-500/30 px-3 py-1 text-[10px] hover:text-white hover:border-white transition-all bg-black uppercase font-bold">Close_Terminal</button>
               <div>
                 <span className="text-cyan font-bold text-xl">{installedApps.length} </span>
                 <span className="text-cyan-dim text-[10px] uppercase">Registered_Protocols</span>
               </div>
            </div>
          </div>

          {/* APP GRID */}
          <div className="p-6 overflow-y-auto custom-scrollbar bg-black">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              
              {/* SYSTEM DRAWER TRIGGER */}
              <button onClick={() => { playSound('click'); setShowDrawer(true); }} className="group relative bg-cyan/20 border-2 border-cyan hover:bg-cyan/40 p-4 transition-all duration-200 flex flex-col items-center justify-center h-32 shadow-[0_0_15px_rgba(0,229,255,0.4)]">
                  <div className="text-4xl text-cyan mb-3 group-hover:scale-110 transition-transform"><i className="fas fa-th"></i></div>
                  <div className="font-orbitron text-xs text-cyan tracking-wider text-center font-bold uppercase">+ Register_Protocol</div>
              </button>

              {/* DYNAMIC APP LIST */}
              {installedApps.map((app) => (
                <button key={app.id} onClick={() => handleAppClick(app)} className="group relative bg-gray-900 border border-cyan/20 hover:border-cyan hover:bg-cyan/10 p-4 transition-all duration-200 flex flex-col items-center justify-center h-32">
                  <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-cyan opacity-50 group-hover:opacity-100"></div>
                  <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-cyan opacity-50 group-hover:opacity-100"></div>
                  <div className="absolute bottom-0 left-0 w-2 h-2 border-b border-l border-cyan opacity-50 group-hover:opacity-100"></div>
                  <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-cyan opacity-50 group-hover:opacity-100"></div>
                  
                  <div className="text-4xl text-cyan mb-3 group-hover:scale-110 transition-transform shadow-cyan/50 drop-shadow-md">
                    <i className={getIconClass(app.icon || 'android')}></i>
                  </div>
                  <div className="font-orbitron text-xs text-cyan-dim tracking-wider group-hover:text-cyan text-center truncate w-full px-2 uppercase">
                    {app.name}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* FOOTER DECORATION */}
          <div className="px-6 py-2 bg-black border-t border-cyan/10 text-[8px] text-cyan/30 font-mono flex justify-between uppercase">
            <span>Grid_Render_Scale: 1.0</span>
            <span>Uplink_Security: Verified</span>
          </div>
        </div>
      </div>
    </div>
    </>
  );
};

export default MediaPanel;