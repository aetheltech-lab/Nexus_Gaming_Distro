import React, { useState, useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, LayersControl } from 'react-leaflet';
import L from 'leaflet'; // ⚡ Required for custom colored pins
import { Globe, AlertTriangle, Briefcase, Zap, MapPin, Filter, Activity, X, RefreshCw, Crosshair, User, Phone, ExternalLink, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNexus } from '../context/NexusContext';

// ⚡ CUSTOM COLORED PINS (SVG injection into Leaflet)
const createSvgPin = (colorClass) => {
    let fill = '#3b82f6'; // Default Blue (GIG)
    if (colorClass.includes('green')) fill = '#22c55e'; // Green (BOUNTY)
    if (colorClass.includes('amber')) fill = '#f59e0b'; // Orange (AID)
    
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill}" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3" fill="white"/></svg>`;
    
    return L.divIcon({
        html: svg,
        className: 'custom-svg-icon',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -30]
    });
};

const MapRecenter = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => { map.setView(center, zoom, { animate: true, duration: 1.5 }); }, [center, zoom, map]);
  return null;
};

const MapInteractionTracker = ({ onMapClick }) => {
    useMapEvents({ click(e) { onMapClick(e.latlng.lat, e.latlng.lng); } });
    return null;
};

const WorldNexusModule = ({ onClose }) => {
  const { t } = useTranslation();
  const { openSafeExternal } = useNexus();
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [feedItems, setFeedItems] = useState([]);
  const [mapNodes, setMapNodes] = useState([]);
  const [isSyncing, setIsSyncing] = useState(true);
  const [expandedSignalId, setExpandedSignalId] = useState(null); // ⚡ Tracks which feed item is clicked
  
  const [mapCenter, setMapCenter] = useState([0, 0]); 
  const [mapZoom, setMapZoom] = useState(2);
  const [clickCoords, setClickCoords] = useState(null);
  const currentCoordsRef = useRef(null);

  const fetchLiveTopography = async (overrideLat = null, overrideLng = null) => {
    if (!window.require) return;
    setIsSyncing(true);
    
    const targetLat = overrideLat !== null ? overrideLat : (currentCoordsRef.current ? currentCoordsRef.current.lat : null);
    const targetLng = overrideLng !== null ? overrideLng : (currentCoordsRef.current ? currentCoordsRef.current.lng : null);

    try {
        const { ipcRenderer } = window.require('electron');
        const result = await ipcRenderer.invoke('nexus-fetch-world-data', { filter: activeFilter, targetLat, targetLng });
        
        if (result.success) {
            setFeedItems(result.feed);
            setMapNodes(result.nodes);
            
            if (overrideLat !== null || (!currentCoordsRef.current && targetLat === null)) {
                setMapCenter([result.centerConfig.lat, result.centerConfig.lng]);
                setMapZoom(11); 
            }
        }
    } catch (error) {
        console.error("[WORLD_NEXUS_ERROR]", error);
    } finally {
        setIsSyncing(false);
    }
  };

  useEffect(() => {
      fetchLiveTopography();
      const syncInterval = setInterval(() => { fetchLiveTopography(); }, 30000);
      return () => clearInterval(syncInterval);
  }, [activeFilter]);

  const handleMapClick = (lat, lng) => {
      const newCoords = { lat, lng };
      setClickCoords(newCoords);
      currentCoordsRef.current = newCoords;
      fetchLiveTopography(lat, lng);
  };

  const handleResetLocation = () => {
      setClickCoords(null);
      currentCoordsRef.current = null;
      fetchLiveTopography(null, null);
  };

  const handleDispatchToSolver = (sig) => {
    // 1. Switch HUD mode directly to PROBLEM_SOLVER (Passing a pure string so toUpperCase() works)
    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { 
      detail: 'PROBLEM_SOLVER' 
    }));

    // 2. Wait 600ms for the Problem Solver UI to finish mounting, then inject the target
    setTimeout(() => {
      const solverQuery = `${sig.type} Directive: ${sig.title} at ${sig.location}. Contact entity: ${sig.contactName}. Objective: formulate immediate action protocol.`;
      window.dispatchEvent(new CustomEvent('SOLVER_AUTO_ANALYZE', { 
        detail: { query: solverQuery } 
      }));
    }, 600);
  };

  const getIcon = (iconName, color, size = 14) => {
      const iconMap = {
          'Briefcase': <Briefcase size={size} className={color} />,
          'AlertTriangle': <AlertTriangle size={size} className={color} />,
          'Zap': <Zap size={size} className={color} />
      };
      return iconMap[iconName] || <Activity size={size} className={color} />;
  };

  return (
    <div className="h-full w-full flex gap-6 p-6 text-zinc-300 font-sans bg-zinc-950 relative animate-fade-in">
      
      <button onClick={onClose} className="absolute top-8 right-8 z-[9999] p-2 bg-zinc-900 border border-zinc-800 rounded-md text-zinc-400 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/30 transition-all shadow-sm">
        <X size={20} />
      </button>

      {/* LEFT COLUMN: The Map Grid */}
      <div className="flex-grow flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden shadow-sm relative">
        <div className="flex items-center gap-3 p-4 border-b border-zinc-800 bg-zinc-950">
          <Globe className="text-blue-500" size={20} />
          <h2 className="text-[14px] font-bold tracking-widest text-zinc-100 uppercase">{t('world.title', 'Global Topography Grid')}</h2>
          <div className="ml-auto mr-12 flex items-center gap-4">
             {clickCoords && (
                 <button onClick={handleResetLocation} className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-bold text-amber-500 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-1 rounded border border-amber-500/30 transition-colors">
                     <Crosshair size={12} /> Reset to Local
                 </button>
             )}
             <button onClick={() => fetchLiveTopography()} className="text-zinc-500 hover:text-blue-400 transition-colors" title="Force Sync">
                 <RefreshCw size={14} className={isSyncing ? "animate-spin" : ""} />
             </button>
            <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${isSyncing ? 'bg-amber-400 animate-pulse' : 'bg-blue-400 animate-ping'}`}></span>
                  <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isSyncing ? 'bg-amber-500' : 'bg-blue-600'}`}></span>
                </span>
                <span className="text-[11px] text-zinc-400 uppercase tracking-wider font-semibold">
                    {isSyncing ? t('world.syncing', 'Scanning...') : t('world.subtitle', 'Live Sync')}
                </span>
            </div>
          </div>
        </div>

        <div className="flex-grow relative z-0">
          <MapContainer center={mapCenter} zoom={mapZoom} zoomControl={false} style={{ height: '100%', width: '100%', background: '#e5e5e5' }}>
            <MapRecenter center={mapCenter} zoom={mapZoom} />
            <MapInteractionTracker onMapClick={handleMapClick} />
            
            <LayersControl position="bottomleft">
              <LayersControl.BaseLayer checked name="Default (Street)">
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap' />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="Satellite">
                <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution='&copy; Esri' />
              </LayersControl.BaseLayer>
            </LayersControl>
            
            {mapNodes.map(node => {
                // ⚡ Dynamically pick pin color based on the first signal in the node
                const nodeColorClass = node.signals && node.signals.length > 0 ? node.signals[0].color : 'text-blue-500';
                
                return (
                <Marker key={node.id} position={[node.lat, node.lng]} icon={createSvgPin(nodeColorClass)}>
                  <Popup className="tactical-popup">
                      <div className="flex flex-col gap-2 min-w-[240px]">
                          <strong className="text-zinc-900 border-b border-zinc-200 pb-1.5 mb-1 text-[13px] uppercase tracking-wider">{node.title}</strong>
                          {node.signals && node.signals.length > 0 ? (
                              node.signals.map(sig => (
                                  <div key={sig.id} className="bg-zinc-50 border border-zinc-200 rounded p-2.5 shadow-sm">
                                      <div className="flex justify-between items-start mb-2">
                                          <div>
                                              <span className="text-[11px] font-bold text-zinc-500 mr-1 uppercase">{sig.type}:</span>
                                              <span className="text-[12px] font-bold text-zinc-900">{sig.title}</span> 
                                          </div>
                                          <span className="text-[11px] text-blue-600 font-bold ml-2">{sig.reward}</span>
                                      </div>
                                      <div className="space-y-1.5 text-[11px] text-zinc-600 mb-3 border-t border-zinc-200 pt-2 mt-1">
                                          <div className="flex items-center gap-2"><User size={12} className="text-zinc-400" /> <span className="font-medium text-zinc-800">{sig.contactName}</span></div>
                                          <div className="flex items-center gap-2"><Phone size={12} className="text-zinc-400" /> <span>{sig.phone}</span></div>
                                          <div className="flex items-center gap-2"><MapPin size={12} className="text-zinc-400" /> <span className="truncate">{sig.address}</span></div>
                                      </div>
                                      <div className="flex gap-2">
  <button onClick={(e) => { e.stopPropagation(); handleDispatchToSolver(sig); }} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded text-[10px] uppercase font-bold tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow-sm">
      <Zap size={12} /> Solve in Matrix
  </button>
  <button onClick={(e) => { e.stopPropagation(); if (sig.url) openSafeExternal(sig.url); }} className="p-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded transition-colors" title="Open Source Link">
      <ExternalLink size={12} />
  </button>
</div>
                                  </div>
                              ))
                          ) : ( <div className="text-[11px] text-zinc-500 italic">{node.description}</div> )}
                      </div>
                  </Popup>
                </Marker>
            )})}
          </MapContainer>
        </div>
      </div>

      {/* RIGHT COLUMN: Opportunity Feed */}
      <div className="w-[400px] flex flex-col gap-4 pt-12">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-2.5 mb-4">
            <Filter size={16} className="text-blue-500" />
            <h3 className="text-[12px] font-bold text-zinc-200 uppercase tracking-wider">{t('world.filters', 'Signal Filters')}</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* ⚡ RENAMED TAB TO 'GIGS' */}
            {['ALL', 'BOUNTIES', 'CIVIC AID', 'GIGS'].map(filter => (
              <button 
                key={filter} onClick={() => setActiveFilter(filter)}
                className={`px-3 py-1.5 rounded-md text-[11px] font-bold tracking-wider transition-all border ${activeFilter === filter ? 'bg-blue-600 border-blue-500 text-white shadow-sm' : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}`}
              >
                {t(`world.filter_${filter.toLowerCase().replace(' ', '_')}`, filter)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-grow flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-zinc-800 bg-zinc-950 flex items-center gap-2.5">
            <Activity size={16} className="text-blue-500" />
            <h3 className="text-[12px] font-bold text-zinc-200 uppercase tracking-wider">{t('world.feed_title', 'Live Network Feed')}</h3>
          </div>
          
          <div className="flex-grow overflow-y-auto p-4 space-y-3 custom-scrollbar bg-zinc-900/50">
            {feedItems.length > 0 ? feedItems.map(item => (
              
              // ⚡ INTERACTIVE FEED CARD: Click to expand
              <div 
                key={item.id} 
                onClick={() => setExpandedSignalId(expandedSignalId === item.id ? null : item.id)}
                className={`p-4 rounded-lg bg-zinc-950 border transition-all cursor-pointer group shadow-sm ${expandedSignalId === item.id ? 'border-blue-500/50 bg-zinc-900' : 'border-zinc-800 hover:border-zinc-700'}`}
              >
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    {getIcon(item.icon, item.color)}
                    <span className={`text-[11px] font-bold tracking-wider ${item.color}`}>{item.type}</span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400 font-semibold">{item.reward}</span>
                </div>
                
                <h4 className={`font-medium text-[13px] mb-2.5 transition-colors ${expandedSignalId === item.id ? 'text-white' : 'text-zinc-200 group-hover:text-white'}`}>{item.title}</h4>
                
                <div className="flex items-center justify-between text-[11px] text-zinc-500 font-medium">
                  <div className="flex items-center gap-1.5"><MapPin size={12} /> <span>{item.location}</span></div>
                  <ChevronDown size={14} className={`transition-transform duration-300 ${expandedSignalId === item.id ? 'rotate-180 text-blue-400' : ''}`} />
                </div>

                {/* ⚡ THE EXPANDABLE TACTICAL DATA */}
                {expandedSignalId === item.id && (
                    <div className="mt-4 pt-4 border-t border-zinc-800/80 animate-fade-in space-y-3">
                        <div className="space-y-2 text-[11px] text-zinc-400">
                            <div className="flex items-center gap-2"><User size={12} className="text-zinc-500" /> <span className="text-zinc-300 font-medium">{item.contactName}</span></div>
                            <div className="flex items-center gap-2"><Phone size={12} className="text-zinc-500" /> <span className="text-zinc-300">{item.phone}</span></div>
                            <div className="flex items-center gap-2"><MapPin size={12} className="text-zinc-500" /> <span className="text-zinc-300">{item.address}</span></div>
                        </div>
                        <div className="flex gap-2 pt-1">
  <button 
      onClick={(e) => { e.stopPropagation(); handleDispatchToSolver(item); }} 
      className="flex-1 bg-blue-600/20 hover:bg-blue-600 text-blue-400 hover:text-white border border-blue-500/40 py-2 rounded text-[10px] uppercase font-bold tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow-sm"
  >
      <Zap size={12} /> Route to Problem Solver
  </button>
  <button 
      onClick={(e) => { e.stopPropagation(); if (item.url) openSafeExternal(item.url); }} 
      className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded border border-zinc-700 transition-colors"
      title="Open Source Link"
  >
      <ExternalLink size={12} />
  </button>
</div>
                    </div>
                )}
              </div>
            )) : (
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 text-center mt-10">
                    {t('world.no_signals', 'No active signals found for this sector.')}
                </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default WorldNexusModule;