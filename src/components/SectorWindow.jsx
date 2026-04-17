import React from 'react';
import { motion } from 'framer-motion';
import { X, Shield, Activity } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const SectorWindow = ({ title, onClose, children }) => {
  const { botName } = useNexus();

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2, ease: "circOut" }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
        {/* WINDOW CONTAINER */}
        <div className="relative w-full h-full max-w-[98vw] max-h-[95vh] bg-black/90 backdrop-blur-xl border border-cyan-500/30 rounded-lg overflow-hidden flex flex-col shadow-[0_0_50px_rgba(6,182,212,0.15)]">

            {/* --- DECORATIVE CORNERS --- */}
            <div className="absolute top-0 left-0 w-6 h-6 border-l-2 border-t-2 border-cyan-400 rounded-tl-md"></div>
            <div className="absolute top-0 right-0 w-6 h-6 border-r-2 border-t-2 border-cyan-400 rounded-tr-md"></div>
            <div className="absolute bottom-0 left-0 w-6 h-6 border-l-2 border-b-2 border-cyan-400 rounded-bl-md"></div>
            <div className="absolute bottom-0 right-0 w-6 h-6 border-r-2 border-b-2 border-cyan-400 rounded-br-md"></div>

            {/* --- HEADER BAR --- */}
            <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-cyan-950/80 to-transparent border-b border-cyan-500/30 select-none">
                <div className="flex items-center gap-3">
                    <Shield className="w-6 h-6 text-cyan-400 drop-shadow-[0_0_5px_rgba(6,182,212,0.8)]" />
                    <h2 className="text-2xl font-black tracking-[0.2em] text-cyan-100 font-mono uppercase">{title}</h2>
                </div>
                
                {/* Close Button */}
                <button 
                    onClick={onClose} 
                    className="group flex items-center justify-center w-10 h-10 rounded-full hover:bg-red-500/20 transition-colors"
                >
                    <X size={24} className="text-cyan-500 group-hover:text-red-400 transition-colors" />
                </button>
            </div>

            {/* --- CONTENT AREA --- */}
            <div className="flex-1 relative p-0 font-mono text-cyan-500 overflow-hidden bg-black/40">
                {/* Background Grid Effect */}
                <div className="absolute inset-0 opacity-10 pointer-events-none"
                    style={{ 
                        backgroundImage: 'linear-gradient(rgba(6,182,212,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(6,182,212,0.3) 1px, transparent 1px)', 
                        backgroundSize: '40px 40px' 
                    }}
                ></div>

                {/* Actual Content */}
                <div className="relative z-10 h-full w-full overflow-hidden">
                    {children}
                </div>
            </div>

            {/* --- FOOTER STATUS BAR: REBRANDED --- */}
            <div className="px-6 py-2 bg-black/90 border-t border-cyan-500/30 text-[10px] font-bold text-cyan-700 flex justify-between font-mono tracking-widest uppercase">
                 <span className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div>
                    Sector_Secured
                 </span>
                 <span className="flex items-center gap-4">
                    <span className="opacity-50 tracking-tighter">Encrypted_Uplink_Active</span>
                    <span className="text-cyan-500 font-black">{botName.toUpperCase()} CORE // V.4.0.0</span>
                 </span>
            </div>
        </div>
    </motion.div>
  );
};

export default SectorWindow;