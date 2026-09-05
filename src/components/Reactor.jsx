import React from 'react';
import { useNexus } from '../context/NexusContext';

const Reactor = ({ isCompact = false }) => {
  // ⚡ Integrated with Nexus Privacy Protocols and the Live Bridge
  const { isListening, isSpeaking, isLiveConnected } = useNexus();

  // Dynamic values based on Hardware Mute and Live state
  const glowIntensity = !isListening 
      ? 'shadow-[0_0_80px_rgba(239,68,68,0.4)]'
      : isLiveConnected 
          ? 'shadow-[0_0_120px_rgba(34,211,238,0.9)]' // ⚡ Bright Cyan Live Glow
          : 'shadow-[0_0_80px_rgba(6,182,212,0.4)]';

  return (
    <div 
      className={`relative flex items-center justify-center rounded-full transition-all duration-1000 ease-in-out
        ${isCompact ? 'w-16 h-16' : 'w-64 h-64'}
      `}
    >
      {/* 1. Outer Glow - Shifts to extreme cyan when Live */}
      <div className={`absolute inset-0 rounded-full blur-xl transition-all duration-1000 
        ${isListening ? 'bg-cyan-500/10' : 'bg-red-500/10'} 
        ${isListening || isSpeaking ? 'opacity-100 ' + glowIntensity : 'opacity-40 shadow-none'}`}>
      </div>

      {/* 2. The Containment Ring - Holographic Glass-morphism */}
      <div className={`absolute inset-0 rounded-full border bg-black/40 backdrop-blur-sm transition-all duration-1000
        ${isListening 
            ? isLiveConnected 
                ? 'border-cyan-300/80 shadow-[inset_0_0_50px_rgba(34,211,238,0.6)]' // ⚡ Pure Cyan Containment
                : 'border-cyan-400/30 shadow-[inset_0_0_20px_rgba(6,182,212,0.2)]' 
            : 'border-red-900/40 shadow-[inset_0_0_20px_rgba(239,68,68,0.2)]'}`}>
      </div>

      {/* 3. The Spinning Outer Ring - Spins faster when Live */}
      <div className={`absolute inset-2 rounded-full border-2 border-dashed transition-all duration-1000 
        ${isListening 
            ? (isLiveConnected ? 'border-cyan-300/90 ' : 'border-cyan-500/40 ') + (isCompact ? 'animate-[spin_4s_linear_infinite]' : (isLiveConnected ? 'animate-[spin_5s_linear_infinite]' : 'animate-[spin_10s_linear_infinite]'))
            : 'border-red-500/20 animate-[spin_30s_linear_infinite] opacity-30'}`}>
      </div>

      {/* 4. The Inner Core - Maximum brightness Cyan pulse when Live */}
      <div className={`relative rounded-full transition-all duration-1000
        ${isCompact ? 'w-6 h-6' : 'w-24 h-24'}
        ${!isListening 
            ? 'bg-red-500/80 shadow-[0_0_30px_#FF3131] animate-pulse' 
            : isLiveConnected
                ? 'bg-cyan-100 shadow-[0_0_100px_rgba(34,211,238,1)] animate-[pulse_1.5s_cubic-bezier(0.4,0,0.6,1)_infinite]' 
                : isSpeaking 
                    ? 'bg-white shadow-[0_0_60px_cyan] animate-pulse' 
                    : 'bg-white shadow-[0_0_40px_rgba(0,255,255,0.8)] animate-pulse'}
      `}>
         <div className={`absolute inset-0 blur-md rounded-full transition-colors duration-1000 ${!isListening ? 'bg-red-600' : isLiveConnected ? 'bg-cyan-200' : 'bg-cyan-300'}`}></div>
      </div>

      {/* 5. Warning Ping for Compact Mode */}
      {isCompact && !isListening && (
        <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-600 rounded-full border border-black animate-ping"></div>
      )}
      
      {/* 6. Live Bridge Active Ping for Compact Mode */}
      {isCompact && isLiveConnected && isListening && (
        <div className="absolute -top-1 -right-1 w-3 h-3 bg-cyan-300 rounded-full border border-black animate-ping shadow-[0_0_10px_cyan]"></div>
      )}
    </div>
  );
};

export default Reactor;