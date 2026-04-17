import React from 'react';
import { useNexus } from '../context/NexusContext';

const Reactor = ({ isCompact = false }) => {
  // ⚡ Integrated with Nexus Privacy Protocols
  const { isListening, isSpeaking } = useNexus();

  // Dynamic values based on Hardware Mute state
  const themeColor = isListening ? 'cyan' : 'red';
  const glowIntensity = isListening ? 'shadow-[0_0_80px_rgba(6,182,212,0.4)]' : 'shadow-[0_0_80px_rgba(239,68,68,0.4)]';

  return (
    <div 
      className={`relative flex items-center justify-center rounded-full transition-all duration-1000 ease-in-out
        ${isCompact ? 'w-16 h-16' : 'w-64 h-64'}
      `}
    >
      {/* 1. Outer Glow - Shifts color to Red when Privacy Mode is active */}
      <div className={`absolute inset-0 rounded-full blur-xl transition-all duration-1000 
        ${isListening ? 'bg-cyan-500/10' : 'bg-red-500/10'} 
        ${isListening || isSpeaking ? 'opacity-100 ' + glowIntensity : 'opacity-40 shadow-none'}`}>
      </div>

      {/* 2. The Containment Ring - Holographic Glass-morphism */}
      <div className={`absolute inset-0 rounded-full border bg-black/40 backdrop-blur-sm transition-all duration-1000
        ${isListening ? 'border-cyan-400/30 shadow-[inset_0_0_20px_rgba(6,182,212,0.2)]' : 'border-red-900/40 shadow-[inset_0_0_20px_rgba(239,68,68,0.2)]'}`}>
      </div>

      {/* 3. The Spinning Outer Ring - Slows down significantly when muted */}
      <div className={`absolute inset-2 rounded-full border-2 border-dashed transition-all duration-1000 
        ${isListening 
            ? 'border-cyan-500/40 ' + (isCompact ? 'animate-[spin_4s_linear_infinite]' : 'animate-[spin_10s_linear_infinite]')
            : 'border-red-500/20 animate-[spin_30s_linear_infinite] opacity-30'}`}>
      </div>

      {/* 4. The Inner Core - Shifts to a Dim Warning Red when muted */}
      <div className={`relative rounded-full animate-pulse transition-all duration-1000
        ${isCompact ? 'w-6 h-6' : 'w-24 h-24'}
        ${!isListening 
            ? 'bg-red-500/80 shadow-[0_0_30px_#FF3131]' 
            : isSpeaking ? 'bg-white shadow-[0_0_60px_cyan]' : 'bg-white shadow-[0_0_40px_rgba(0,255,255,0.8)]'}
      `}>
         <div className={`absolute inset-0 blur-md rounded-full transition-colors duration-1000 ${isListening ? 'bg-cyan-300' : 'bg-red-600'}`}></div>
      </div>

      {/* 5. Warning Ping for Compact Mode */}
      {isCompact && !isListening && (
        <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-600 rounded-full border border-black animate-ping"></div>
      )}
    </div>
  );
};

export default Reactor;