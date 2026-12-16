import React, { useState, useEffect, useRef } from 'react';
import { ChevronsUp, Power, RefreshCw, XCircle, Mail, Eye, Calendar, Globe, Wifi, Bluetooth, Lock, Database, Trash2, Moon, Book, Settings, MessageCircle, HelpCircle, Folder, Heart, Code, Map, Send, Box, Target, Shield, Briefcase, Crown, TrendingUp } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNexus } from '../context/NexusContext';
import { useTranslation } from 'react-i18next';
import DailyBriefingCard from './DailyBriefingCard';

const NexusHUD = ({ onCommand, onReplayTour }) => { 
  const nexus = useNexus();
  const { t } = useTranslation();
  
  const { 
    isListening = true, 
    setIsListening, 
    speak,
    botName = "NEXUS", 
    playSound = () => {},
    audioLevels = new Array(6).fill(0.1),
    networkStats, 
    dictionary,
    isLiveConnected,
    toggleMicMute,
    connectLiveBridge,
    disconnectLiveBridge,
    userProfile,
    geminiKey
  } = nexus || {};

  const isAdmin = userProfile?.authority === 'Admin';

  const [isOpen, setIsOpen] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [activeSector, setActiveSector] = useState(null); 
  const [selectedSector, setSelectedSector] = useState(null); 
  
  const [showHelpPanel, setShowHelpPanel] = useState(false);
  
  // ⚡ QUOTA BATTERY TRACKER
  const [quotaPercent, setQuotaPercent] = useState(100);

  // ⚡ REAL-TIME DIGITAL CLOCK
  const [time, setTime] = useState(new Date().toLocaleTimeString());

  const containerRef = useRef(null);

  // ⚡ CLOCK ENGINE
  useEffect(() => {
      const timer = setInterval(() => {
          setTime(new Date().toLocaleTimeString());
      }, 1000);
      return () => clearInterval(timer);
  }, []);

  // ⚡ QUOTA ENGINE
  useEffect(() => {
      const MAX_SECONDS = 3600; 
      
      const updateQuota = () => {
          const today = new Date().toDateString();
          const savedDate = localStorage.getItem('nexus_quota_date');
          let used = parseInt(localStorage.getItem('nexus_quota_used') || '0', 10);

          if (savedDate !== today) {
              used = 0;
              localStorage.setItem('nexus_quota_date', today);
          }

          if (isLiveConnected) {
              used += 1;
              localStorage.setItem('nexus_quota_used', used.toString());
          }

          const remaining = Math.max(0, 100 - (used / MAX_SECONDS) * 100);
          setQuotaPercent(remaining);
      };

      updateQuota(); 
      let interval = null;
      if (isLiveConnected) {
          interval = setInterval(updateQuota, 1000); 
      }
      return () => { if (interval) clearInterval(interval); };
  }, [isLiveConnected]);

  const CENTER = 400; 
  const INNER_RADIUS = 160; 
  const OUTER_RADIUS = 205; 
  const TICK_RADIUS = (INNER_RADIUS + OUTER_RADIUS) / 2.3;
  const SUB_INNER_RADIUS = 260; 
  const SUB_OUTER_RADIUS = 310; 

  // ⚡ THE UPDATED RADIAL MENU: DYNAMICALLY TRANSLATED
  const SECTORS = [
    { id: 'SYSTEM', label: 'SYSTEM', subItems: [
      { label: 'RESTART', icon: RefreshCw, action: 'SYS_REBOOT' }, 
      { label: 'OFF PC', icon: Power, action: 'SYS_OFF' },
      { label: 'SLEEP', icon: Moon, action: 'SYS_SLEEP' },
      { label: 'EXIT APP', icon: XCircle, action: 'SYS_KILL_APP' }
    ]},    
    { id: 'ENGINE', label: 'ENGINE', subItems: [
      { label: 'APP BUILDER', icon: Code, action: 'OPEN_APP_BUILDER', isOrangeBg: true }, 
      { label: t('hud.designer'), icon: Box, action: 'OPEN_DESIGNER', isOrangeBg: true },
      { label: 'BOUNTIES', icon: Briefcase, action: 'OPEN_BOUNTY_HUNTER', isOrangeBg: true }
    ]},   
    { id: 'COMMS', label: 'COMMS', subItems: [
      { label: 'EMAIL', icon: Mail, action: 'OPEN_EMAIL' }, 
      { label: 'POSTS', icon: Send, action: 'OPEN_APPROVAL_AIRLOCK' }
    ]},      
    { id: 'NETWORK', label: 'NETWORK', subItems: [
      { label: 'WIFI', icon: Wifi, action: 'TOGGLE_WIFI' }, 
      { label: 'BT', icon: Bluetooth, action: 'OPEN_BLUETOOTH' }, 
      { label: t('hud.world_nexus'), icon: Map, action: 'OPEN_WORLD_NEXUS' } 
    ]},    
    { id: 'SECURITY', label: 'SECURITY', subItems: [
      { label: 'LOCK', icon: Lock, action: 'SYS_LOCK' }, 
      { label: 'CAMERA', icon: Eye, action: 'OPEN_VISION' }
    ]},    
    { id: 'DATABASE', label: 'DATABASE', subItems: [
        { label: t('hud.vault'), icon: Folder, action: 'OPEN_VAULT' }, 
        { label: t('hud.logs'), icon: Database, action: 'OPEN_LOGS' },
        { label: 'CHAT', icon: MessageCircle, action: 'OPEN_TERMINAL' }, 
        { label: 'CLEAN', icon: Trash2, action: 'SYS_CLEAN' }
    ]},    
    { id: 'CIVIC', label: 'CIVIC', subItems: [
        { label: t('hud.problem_solver'), icon: Target, action: 'OPEN_SOLVER' },
        { label: t('hud.anti_virus'), icon: Shield, action: 'OPEN_AV' },
        { label: t('hud.calendar'), icon: Calendar, action: 'OPEN_CALENDAR' },
        { label: 'WEB', icon: Globe, action: 'OPEN_WEB' }
    ]},
    { id: 'SETTINGS', label: 'SETTINGS', subItems: [
        { label: t('hud.dictionary'), icon: Book, action: 'OPEN_DICTIONARY' }, 
        { label: t('hud.settings'), icon: Settings, action: 'OPEN_SETTINGS' },
        { label: 'HELP', icon: HelpCircle, action: 'TOGGLE_HELP' }
    ]}
  ];

  const handleMouseMove = (e) => {
    if (!isOpen || !containerRef.current || selectedSector !== null) return; 
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const dx = e.clientX - centerX;
    const dy = e.clientY - centerY;
    let angle = Math.atan2(dy, dx) * (180 / Math.PI);
    angle += 90; 
    if (angle < 0) angle += 360; 
    const sectorIndex = Math.floor(angle / 45);
    const distance = Math.sqrt(dx*dx + dy*dy);

    if (distance < OUTER_RADIUS && distance > INNER_RADIUS) {
        if (activeSector !== sectorIndex) setActiveSector(sectorIndex);
    } else {
        setActiveSector(null);
    }
  };

  const handleSectorClick = (index, id) => {
    if (selectedSector === index) setSelectedSector(null);
    else {
      setSelectedSector(index);
      setActiveSector(index); 
    }
  };

  const polarToCartesian = (centerX, centerY, radius, angleInDegrees) => {
    const angleInRadians = (angleInDegrees - 90) * (Math.PI / 180.0);
    return {
      x: centerX + (radius * Math.cos(angleInRadians)),
      y: centerY + (radius * Math.sin(angleInRadians))
    };
  };

  const describeArc = (x, y, innerRadius, outerRadius, startAngle, endAngle) => {
    const start = polarToCartesian(x, y, outerRadius, endAngle);
    const end = polarToCartesian(x, y, outerRadius, startAngle);
    const start2 = polarToCartesian(x, y, innerRadius, endAngle);
    const end2 = polarToCartesian(x, y, innerRadius, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";

    return [
      "M", start.x, start.y, 
      "A", outerRadius, outerRadius, 0, largeArcFlag, 0, end.x, end.y,
      "L", end2.x, end2.y,
      "A", innerRadius, innerRadius, 0, largeArcFlag, 1, start2.x, start2.y,
      "Z"
    ].join(" ");
  };

  useEffect(() => {
    const interval = setInterval(() => setRotation(r => (r + 0.2) % 360), 20);
    return () => clearInterval(interval);
  }, []);

  const toggleSystem = () => {
    setIsOpen(!isOpen);
    if (isOpen) {
        setActiveSector(null);
        setSelectedSector(null);
    }
  };

  return (
    <div 
        ref={containerRef}
        className="relative flex items-center justify-center w-full h-full bg-transparent overflow-visible select-none font-mono"
        onMouseMove={handleMouseMove}
        onClick={() => { 
          if(selectedSector !== null) setSelectedSector(null);
          if(showHelpPanel) setShowHelpPanel(false); 
        }}
    >
      
      <div className="absolute z-0 opacity-100 scale-100 pointer-events-none">
        <svg width="800" height="800" viewBox="0 0 800 800" className="overflow-visible">
           <circle cx={CENTER} cy={CENTER} r={TICK_RADIUS + 4} className="fill-none stroke-cyan-400/40 stroke-[1px]" />
           <circle cx={CENTER} cy={CENTER} r={TICK_RADIUS - 4} className="fill-none stroke-cyan-400/40 stroke-[5px]" />

           {[...Array(6)].map((_, i) => {
             const startDeg = 270 + (i * 15);
             const endDeg = startDeg + 15;
             const currentOpacity = audioLevels[i] || 0.1;
             const fillColor = isListening ? "fill-cyan-400" : "fill-red-500";

             return (
               <path
                 key={`voice-${i}`}
                 d={describeArc(CENTER, CENTER, 90, 100, startDeg + 1, endDeg - 1)}
                 className={`${fillColor} transition-colors duration-100 ease-linear`}
                 style={{ opacity: isListening ? currentOpacity + 0.2 : 0.4 }}
               />
             );
           })}

           {[...Array(72)].map((_, i) => {
              const deg = i * 5; 
              const isMajor = deg % 45 === 0; 
              const start = polarToCartesian(CENTER, CENTER, 90, deg);
              const end = polarToCartesian(CENTER, CENTER, 100, deg);
              const isVoiceSector = deg >= 270 && deg < 360;
              const tickColor = isVoiceSector ? 'stroke-black/80' : (isMajor ? 'stroke-cyan-300 opacity-100 drop-shadow-[0_0_5px_cyan]' : 'stroke-cyan-500 opacity-70');

              return (
                <line 
                  key={`tick-${i}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} 
                  className={tickColor} strokeWidth={isMajor ? 2 : 1}
                />
              );
           })}

            <g data-solid="true" 
              onClick={(e) => {
                e.stopPropagation();
                if (setIsListening) {
                    const newState = !isListening;
                    setIsListening(newState);
                    
                    if (isLiveConnected && toggleMicMute) {
                        toggleMicMute();
                    }

                    playSound('click');
                    if (newState && speak) speak("Acoustic sensors reactivated. I am listening.");
                    else if (!newState && speak) speak("Acoustic sensors muted.");
                }
              }}
              className="cursor-pointer pointer-events-auto group"
            >
                <path 
                    d={describeArc(CENTER, CENTER, 130, 145, 280, 350)}
                    className={`transition-all duration-300 stroke-[2px]
                        ${isListening 
                            ? 'fill-cyan-400/20 stroke-cyan-400/80 group-hover:fill-cyan-400/40 group-hover:stroke-cyan-300 shadow-[0_0_15px_cyan]' 
                            : 'fill-red-500/30 stroke-red-500/90 group-hover:fill-red-500/50 group-hover:stroke-red-400 shadow-[0_0_15px_red]'
                        }
                    `}
                />
            </g>

           {[...Array(72)].map((_, i) => {
              const deg = i * 5; 
              const isMajor = deg % 45 === 0; 
              const start = polarToCartesian(CENTER, CENTER, 133, deg);
              const end = polarToCartesian(CENTER, CENTER, 140, deg);
              const isInsideBox = deg >= 280 && deg <= 350;
              let tickColor = isMajor ? 'stroke-cyan-300 opacity-100' : 'stroke-cyan-600 opacity-70';
              if (isInsideBox) {
                  tickColor = isListening ? 'stroke-cyan-100 opacity-100' : 'stroke-white opacity-100';
              }
              return (
                <line 
                  key={`mid-tick-${i}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} 
                  className={`transition-colors duration-300 ${tickColor}`} strokeWidth={1}
                />
              );
           })}
        </svg>
      </div>

      <div className={`absolute z-0 transition-all duration-500 ease-out origin-center ${isOpen ? 'scale-100' : 'scale-95 pointer-events-none'}`}>
        <svg width="800" height="800" viewBox="0 0 800 800" className="overflow-visible">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => {
             const start = polarToCartesian(CENTER, CENTER, TICK_RADIUS - 2, deg);
             const end = polarToCartesian(CENTER, CENTER, TICK_RADIUS + 4, deg);
             return (
               <line 
                 key={i} x1={start.x} y1={start.y} x2={end.x} y2={end.y} 
                 className={`stroke-cyan-400/80 stroke-[2px] transition-all duration-300 ${isOpen ? 'opacity-100' : 'opacity-0'}`}
                 style={{ transitionDelay: isOpen ? `${i * 70}ms` : '0ms' }}
               />
             );
          })}
          {SECTORS.map((sector, index) => {
              const isActive = activeSector === index || selectedSector === index;
              const isSelected = selectedSector === index;
              const startAngle = index * 45; 
              const endAngle = startAngle + 45;
              const midAngle = startAngle + 22.5;
              let opacityClass = isOpen ? (isActive ? 'opacity-100' : 'opacity-0') : 'opacity-0';
              return (
                  <g data-solid="true" 
                    key={sector.id}
                    id={`sector-${sector.id.toLowerCase()}`}
                    className={`cursor-pointer transition-opacity duration-200 ${opacityClass}`}
                    onClick={(e) => { e.stopPropagation(); handleSectorClick(index, sector.id); }}
                  >
                    <path 
                      d={describeArc(CENTER, CENTER, INNER_RADIUS, OUTER_RADIUS, startAngle + 0.5, endAngle - 0.5)} 
                      className={`stroke-[2px] transition-all duration-300 ${isSelected ? 'fill-cyan-800/90 stroke-cyan-200 filter drop-shadow-[0_0_15px_rgba(6,182,212,0.8)]' : 'fill-cyan-900/70 stroke-cyan-500 hover:fill-cyan-800/80'}`}
                    />
                    {(() => {
                        const midRadius = (INNER_RADIUS + OUTER_RADIUS) / 2;
                        const pos = polarToCartesian(CENTER, CENTER, midRadius, midAngle);
                        return (
                            <foreignObject x={pos.x - 20} y={pos.y - 20} width="40" height="40" className="pointer-events-none">
                                <div className={`flex items-center justify-center w-full h-full transition-transform duration-300 ${isSelected ? 'rotate-90' : ''}`} style={{ transform: isSelected ? `rotate(${midAngle + 90}deg)` : `rotate(${midAngle}deg)` }}>
                                    <ChevronsUp className={`w-7 h-7 ${isSelected ? 'text-white drop-shadow-[0_0_5px_white]' : 'text-cyan-300'}`} />
                                </div>
                            </foreignObject>
                        );
                    })()}
                  </g>
              );
          })}
          <AnimatePresence>
            {selectedSector !== null && isOpen && (() => {
               const sectorStartAngle = selectedSector * 45;
               const sectorEndAngle = sectorStartAngle + 45;
               const wallStart_Inner = polarToCartesian(CENTER, CENTER, INNER_RADIUS, sectorStartAngle);
               const wallStart_Outer = polarToCartesian(CENTER, CENTER, SUB_OUTER_RADIUS, sectorStartAngle);
               const wallEnd_Inner = polarToCartesian(CENTER, CENTER, INNER_RADIUS, sectorEndAngle);
               const wallEnd_Outer = polarToCartesian(CENTER, CENTER, SUB_OUTER_RADIUS, sectorEndAngle);

               return (
               <g>
                 <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                    <line x1={wallStart_Inner.x} y1={wallStart_Inner.y} x2={wallStart_Outer.x} y2={wallStart_Outer.y} className="stroke-cyan-400/80 stroke-[2px] drop-shadow-[0_0_5px_cyan]" />
                    <line x1={wallEnd_Inner.x} y1={wallEnd_Inner.y} x2={wallEnd_Outer.x} y2={wallEnd_Outer.y} className="stroke-cyan-400/80 stroke-[2px] drop-shadow-[0_0_5px_cyan]" />
                 </motion.g>

                 {/* ⚡ THE COVERT ADMIN SLOT (RADIAL GHOST BUTTON) */}
                 {isAdmin && SECTORS[selectedSector].id === 'ENGINE' && (
                     <motion.g data-solid="true"
                         initial={{ opacity: 0, scale: 0.95 }}
                         animate={{ opacity: 1, scale: 1 }}
                         exit={{ opacity: 0, scale: 0.95 }}
                         transition={{ duration: 0.3, delay: 0.1 }}
                         onClick={(e) => { 
                             e.stopPropagation(); 
                             onCommand('OPEN_DIRECTOR_HUB'); 
                         }}
                         className="cursor-pointer group"
                     >
                         {/* Draws the curved button in the empty radial gap between 215 and 250 */}
                         <path 
                             d={describeArc(CENTER, CENTER, 215, 250, sectorStartAngle + 2, sectorEndAngle - 2)}
                             className="fill-amber-900/10 stroke-amber-500/30 stroke-[1px] hover:fill-amber-500/20 hover:stroke-amber-400 transition-colors duration-300"
                         />
                         {(() => {
                             const dirMidRadius = 232.5; 
                             const dirMidAngle = sectorStartAngle + 22.5; 
                             const pos = polarToCartesian(CENTER, CENTER, dirMidRadius, dirMidAngle);
                             return (
                                 <foreignObject x={pos.x - 30} y={pos.y - 20} width="60" height="40" className="pointer-events-none">
                                     <div className="flex flex-col items-center justify-center w-full h-full" style={{ transform: `rotate(${dirMidAngle + 90}deg)` }}>
                                         <Crown size={12} className="text-amber-500 group-hover:text-amber-300 mb-[2px] drop-shadow-[0_0_5px_rgba(245,158,11,0.8)] animate-pulse" />
                                         <span className="text-[7px] font-black text-amber-500 group-hover:text-amber-300 tracking-widest uppercase drop-shadow-[0_0_2px_rgba(245,158,11,0.8)]">ADMIN</span>
                                     </div>
                                 </foreignObject>
                             );
                         })()}
                     </motion.g>
                 )}

                 {/* ⚡ PUBLIC ARGUS TRADING PLATFORM SLOT IN CIVIC SECTOR */}
                 {SECTORS[selectedSector].id === 'CIVIC' && (
                     <motion.g data-solid="true"
                         initial={{ opacity: 0, scale: 0.95 }}
                         animate={{ opacity: 1, scale: 1 }}
                         exit={{ opacity: 0, scale: 0.95 }}
                         transition={{ duration: 0.3, delay: 0.1 }}
                         onClick={(e) => {
                             e.stopPropagation();
                             onCommand('OPEN_ARGUS');
                         }}
                         className="cursor-pointer group"
                     >
                         <path
                             d={describeArc(CENTER, CENTER, 215, 250, sectorStartAngle + 2, sectorEndAngle - 2)}
                             className="fill-cyan-950/80 stroke-cyan-400/80 stroke-[1.5px] hover:fill-cyan-700/80 hover:stroke-cyan-100 transition-colors duration-300 drop-shadow-[0_0_6px_rgba(6,182,212,0.6)]"
                         />
                         {(() => {
                             const argusMidRadius = 232.5;
                             const argusMidAngle = sectorStartAngle + 22.5;
                             const pos = polarToCartesian(CENTER, CENTER, argusMidRadius, argusMidAngle);
                             return (
                                 <foreignObject x={pos.x - 30} y={pos.y - 20} width="60" height="40" className="pointer-events-none">
                                     <div className="flex flex-col items-center justify-center w-full h-full" style={{ transform: `rotate(${argusMidAngle + 90}deg)` }}>
                                         <TrendingUp size={12} className="text-cyan-300 group-hover:text-white mb-[2px] drop-shadow-[0_0_5px_cyan]" />
                                         <span className="text-[7px] font-black text-cyan-300 group-hover:text-white tracking-widest uppercase drop-shadow-[0_0_2px_cyan]">{t('hud.argus', 'ARGUS')}</span>
                                     </div>
                                 </foreignObject>
                             );
                         })()}
                     </motion.g>
                 )}

                 {/* Standard Sub-Item Mapping Continues Below... */}
                 {SECTORS[selectedSector].subItems.map((item, i) => {
                    const subSpan = 45 / SECTORS[selectedSector].subItems.length;                    
                    const itemStartAngle = sectorStartAngle + (i * subSpan);
                    const itemEndAngle = itemStartAngle + subSpan;
                    const itemMidAngle = itemStartAngle + (subSpan / 2);
                    return (
                        <motion.g data-solid="true"
                            key={item.label}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={{ duration: 0.3, delay: i * 0.05 }}
                            onClick={(e) => { 
                                e.stopPropagation(); 
                                if (item.action === 'TOGGLE_HELP') setShowHelpPanel(prev => !prev);
                                else onCommand(item.action); 
                            }}
                            className="cursor-pointer group"
                        >
                            <path 
                                d={describeArc(CENTER, CENTER, SUB_INNER_RADIUS, SUB_OUTER_RADIUS, itemStartAngle + 0.2, itemEndAngle - 0.2)}
                                className={
                                    item.isOrangeBg 
                                    // ⚡ PRO MODULES: Orange Fill, Cyan Outline
                                    ? "fill-amber-900/40 stroke-cyan-400 stroke-[2px] hover:fill-amber-700/80 hover:stroke-cyan-100 transition-colors duration-200 drop-shadow-[0_0_5px_cyan]" 
                                    // ⚡ STANDARD MODULES: Black Fill, Cyan Outline
                                    : "fill-black/90 stroke-cyan-400 stroke-[2px] hover:fill-cyan-700/80 hover:stroke-cyan-100 transition-colors duration-200 drop-shadow-[0_0_5px_cyan]"
                                }
                            />
                            {(() => {
                                const midRadius = (SUB_INNER_RADIUS + SUB_OUTER_RADIUS) / 2;
                                const pos = polarToCartesian(CENTER, CENTER, midRadius, itemMidAngle);
                                return (
                                    <foreignObject x={pos.x - 24} y={pos.y - 24} width="48" height="48" className="pointer-events-none">
                                        <div className="flex flex-col items-center justify-center w-full h-full" style={{ transform: `rotate(${itemMidAngle + 90}deg)` }}>
                                            <item.icon size={18} className={
                                                item.isOrangeBg ? "text-amber-400 group-hover:text-white mb-[2px] drop-shadow-[0_0_5px_rgba(245,158,11,0.8)]"
                                                : item.isOrangeText ? "text-amber-500 group-hover:text-amber-300 mb-[2px] drop-shadow-[0_0_5px_rgba(245,158,11,0.8)]"
                                                : "text-cyan-300 group-hover:text-white mb-[2px] drop-shadow-[0_0_5px_cyan]"
                                            } />
                                            <span className={
                                                item.isOrangeBg ? "text-[8px] font-black text-amber-500 group-hover:text-amber-100 tracking-wider uppercase drop-shadow-[0_0_2px_rgba(245,158,11,0.8)]"
                                                : item.isOrangeText ? "text-[8px] font-black text-amber-500 group-hover:text-amber-300 tracking-wider uppercase drop-shadow-[0_0_2px_rgba(245,158,11,0.8)]"
                                                : "text-[8px] font-black text-cyan-400 group-hover:text-cyan-100 tracking-wider uppercase drop-shadow-[0_0_2px_cyan]"
                                            }>{item.label}</span>
                                        </div>
                                    </foreignObject>
                                );
                            })()}
                        </motion.g>
                    );
                 })}
               </g>
               )
            })()}
          </AnimatePresence>
        </svg>
      </div>

      {/* ⚡ CENTRAL REACTOR CORE */}
      <div id="reactor-core" data-solid="true" className="relative z-10 cursor-pointer group" onClick={toggleSystem}>
        
        <div 
          className={`absolute inset-0 border-[8px] border-r-transparent border-l-transparent rounded-full w-72 h-72 -m-12 transition-all duration-500
            ${isLiveConnected 
              ? 'border-t-cyan-300 border-b-cyan-300/50 shadow-[0_0_40px_rgba(34,211,238,0.6)] animate-pulse' 
              : 'border-t-cyan-500 border-b-cyan-600/50 shadow-[0_0_20px_rgba(6,182,212,0.4)]'}`} 
          style={{ transform: `rotate(${rotation}deg)` }}
        ></div>

        <div className="absolute inset-0 -m-12 w-72 h-72 pointer-events-none z-0">
            <svg width="288" height="288" className="overflow-visible">
                {[...Array(10)].map((_, i) => {
                    const startDeg = i * 36;
                    const endDeg = startDeg + 36;
                    
                    const isActive = (i * 10) < quotaPercent;

                    const colorClass = isLiveConnected
                        ? (isActive ? 'fill-cyan-300 drop-shadow-[0_0_10px_cyan]' : 'fill-cyan-900/40')
                        : (isActive ? 'fill-cyan-500 drop-shadow-[0_0_5px_cyan]' : 'fill-cyan-900/20');

                    return (
                        <path
                            key={`quota-seg-${i}`}
                            d={describeArc(144, 144, 125, 133, startDeg + 2, endDeg - 2)}
                            className={`transition-all duration-1000 ${colorClass}`}
                        />
                    );
                })}
            </svg>
        </div>
        
        <div className={`relative w-48 h-48 bg-black/80 border-4 rounded-full flex flex-col items-center justify-center transition-all duration-500 backdrop-blur-md overflow-hidden
          ${isLiveConnected 
            ? 'border-cyan-300/80 shadow-[0_0_70px_rgba(34,211,238,0.7)] group-hover:shadow-[0_0_100px_rgba(34,211,238,1)]' 
            : 'border-cyan-500/80 shadow-[0_0_60px_rgba(6,182,212,0.6)] group-hover:shadow-[0_0_90px_rgba(6,182,212,0.9)]'}
        `}>
            <motion.div 
              className="absolute inset-0 flex items-center justify-center z-0" 
              animate={{ scale: [1, 1.2, 1], opacity: [0.4, 0.8, 0.4] }} 
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            >
               <div className={`w-28 h-28 rounded-full blur-2xl transition-colors duration-500 ${isLiveConnected ? 'bg-cyan-300/80' : 'bg-cyan-500/50'}`}></div>
            </motion.div>

            <div className="absolute inset-0 w-full h-full pointer-events-none z-10">
                <svg width="100%" height="100%" viewBox="0 0 192 192">
                    {[...Array(60)].map((_, i) => {
                        const angle = i * 6; const r1 = 75; const r2 = 92; const rad = (angle - 90) * (Math.PI / 180);
                        const x1 = 96 + r1 * Math.cos(rad); const y1 = 96 + r1 * Math.sin(rad); const x2 = 96 + r2 * Math.cos(rad); const y2 = 96 + r2 * Math.sin(rad);
                        return (
                          <line 
                            key={i} x1={x1} y1={y1} x2={x2} y2={y2} 
                            className={`transition-colors duration-500 stroke-[6px] ${isLiveConnected ? 'stroke-cyan-300/80' : 'stroke-cyan-500/50'}`} 
                          />
                        );
                    })}
                </svg>
            </div>

            {/* ⚡ THE GREEN SUPPORT HEART */}
            <Heart 
                size={14} 
                className="relative z-20 mb-1 text-green-400 drop-shadow-[0_0_8px_green] cursor-pointer pointer-events-auto hover:scale-125 transition-transform" 
                onClick={(e) => { e.stopPropagation(); onCommand('OPEN_SUPPORT'); }}
            />

            <h1 className={`relative z-20 text-5xl font-black tracking-tighter transition-colors duration-500 font-sans transform scale-y-90 uppercase mt-1
              ${isLiveConnected ? 'text-white drop-shadow-[0_0_15px_rgba(34,211,238,1)]' : 'text-cyan-100 drop-shadow-[0_0_10px_rgba(6,182,212,0.8)]'}
            `}>{botName}</h1>
            
            <div className={`relative z-20 mt-1 text-[11px] font-black tracking-[0.2em] transition-colors duration-300 drop-shadow-[0_0_5px_rgba(0,0,0,1)]
              ${isLiveConnected ? 'text-cyan-200 drop-shadow-[0_0_8px_cyan]' : 'text-cyan-400'}`}>
              {time}
            </div>

            <button 
                onClick={(e) => {
                    e.stopPropagation();
                    if (isLiveConnected && disconnectLiveBridge) disconnectLiveBridge();
                    else if (!isLiveConnected && connectLiveBridge) connectLiveBridge();
                }}
                className={`relative z-20 mt-2 px-4 py-1 rounded-full text-[9px] font-black tracking-widest border transition-all duration-300 pointer-events-auto
                ${isLiveConnected 
                    ? 'bg-cyan-400/20 text-cyan-200 border-cyan-300/80 shadow-[0_0_15px_cyan] hover:bg-cyan-400/40' 
                    : 'bg-cyan-900/40 text-cyan-400 border-cyan-500/50 shadow-[0_0_10px_cyan] hover:bg-cyan-500/20'}`}
            >
                {isLiveConnected ? 'VOICE: ON' : 'VOICE: OFF'}
            </button>
        </div>

        <AnimatePresence>
          {isLiveConnected && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, y: -10 }}
              className="absolute top-full left-1/2 -translate-x-1/2 mt-28 -ml-24 flex flex-col items-center whitespace-nowrap pointer-events-none z-50 font-mono"
            >
              <div className="flex items-center space-x-2 text-cyan-300 font-black text-[11px] tracking-widest uppercase drop-shadow-[0_0_8px_cyan]">
                <span className="w-2.5 h-2.5 bg-cyan-300 rounded-full animate-pulse shadow-[0_0_10px_cyan]" />
                <span>Voice Assistant Active</span>
              </div>
              <div className="text-cyan-100/90 text-[10px] mt-1 tracking-wider font-bold drop-shadow-[0_0_5px_rgba(6,182,212,0.5)]">
                BANDWIDTH: {networkStats?.bandwidth || '0.0'} MB/S | LATENCY: {networkStats?.latency || '---'}MS
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      </div>

      <AnimatePresence>
        {showHelpPanel && (
          <motion.div data-solid="true" 
            initial={{ opacity: 0, x: 50 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 50 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className="absolute top-24 right-10 w-80 max-h-[70vh] bg-black/90 border-2 border-cyan-500/60 rounded-xl shadow-[0_0_40px_rgba(6,182,212,0.3)] backdrop-blur-2xl flex flex-col overflow-hidden z-40 pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-cyan-950/70 border-b-2 border-cyan-500/50 p-4 flex justify-between items-start">
              <div>
                <h2 className="text-cyan-100 font-black tracking-widest uppercase text-xs drop-shadow-[0_0_5px_cyan]">Voice Commands</h2>
                <p className="text-cyan-400/90 text-[10px] uppercase tracking-tighter mt-1 font-bold">Quick Command Guide</p>
              </div>
              <button 
                onClick={(e) => { 
                    e.stopPropagation(); 
                    if (onReplayTour) onReplayTour(); 
                    setShowHelpPanel(false); 
                }}
                className="w-6 h-6 flex items-center justify-center rounded bg-black/50 border border-cyan-500/50 text-cyan-400 font-bold hover:bg-cyan-500 hover:text-black transition-colors shadow-[0_0_10px_rgba(6,182,212,0.3)]"
                title="Replay Introduction"
              >
                !
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
              <div>
                <h3 className="text-[11px] font-black text-cyan-300 border-b-2 border-cyan-400/40 pb-1 mb-2 tracking-widest uppercase drop-shadow-[0_0_5px_cyan]">System &amp; Voice Assistant</h3>
                <ul className="space-y-3">
                  {dictionary?.shell?.map((cmd, i) => (
                    <li key={i} className="flex flex-col">
                      <span className="text-white text-xs font-black capitalize drop-shadow-[0_0_3px_cyan]">"{cmd.command}"</span>
                      <span className="text-cyan-400 text-[10px] italic uppercase tracking-tighter font-bold">{(cmd.action || 'Run command').replace('Execute Command: ', '')}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {dictionary?.web?.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-black text-cyan-300 border-b-2 border-cyan-400/40 pb-1 mb-2 tracking-widest uppercase drop-shadow-[0_0_5px_cyan]">Web Navigation</h3>
                  <ul className="space-y-2">
                    {dictionary.web.map((cmd, i) => (
                      <li key={i} className="flex justify-between items-center">
                        <span className="text-white text-xs font-black capitalize drop-shadow-[0_0_3px_cyan]">"{cmd.command}"</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="bg-cyan-950/50 border-t-2 border-cyan-500/40 p-3 text-center">
              <span className="text-cyan-300 text-[9px] uppercase tracking-widest font-bold">Say "Open Dictionary" or click Commands to edit.</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <DailyBriefingCard geminiKey={geminiKey} speak={speak} playSound={playSound} />

    </div>
  );
};

const areEqual = (prevProps, nextProps) => {
    return prevProps.onCommand === nextProps.onCommand && prevProps.onReplayTour === nextProps.onReplayTour;
};

export default React.memo(NexusHUD, areEqual);