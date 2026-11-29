import React from 'react';
import { motion } from 'framer-motion';
import { X, Shield } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import packageInfo from '../../package.json';

const SectorWindow = ({ title, onClose, children }) => {
  const { botName } = useNexus();

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans"
    >
        {/* CIVIC WINDOW CONTAINER */}
        <div className="relative w-full h-full max-w-[98vw] max-h-[95vh] bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden flex flex-col shadow-2xl">

            {/* --- CIVIC HEADER BAR --- */}
            <div className="flex items-center justify-between px-6 py-4 bg-zinc-900 border-b border-zinc-800 select-none">
                <div className="flex items-center gap-3">
                    <Shield className="w-5 h-5 text-blue-500" />
                    <h2 className="text-[14px] font-bold tracking-widest text-zinc-100 uppercase">{title}</h2>
                </div>
                
                {/* Close Button */}
                <button 
                    onClick={onClose} 
                    className="flex items-center justify-center w-8 h-8 rounded-md hover:bg-red-500/10 transition-colors"
                >
                    <X size={20} className="text-zinc-500 hover:text-red-400 transition-colors" />
                </button>
            </div>

            {/* --- CONTENT AREA --- */}
            <div className="flex-1 relative p-0 overflow-hidden bg-zinc-950">
                <div className="relative z-10 h-full w-full overflow-hidden">
                    {children}
                </div>
            </div>

            {/* --- CIVIC FOOTER STATUS BAR --- */}
            <div className="px-6 py-3 bg-zinc-900 border-t border-zinc-800 text-[10px] font-semibold text-zinc-500 flex justify-between tracking-wider uppercase">
                 <span className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div>
                    Sector Secured
                 </span>
                 <span className="flex items-center gap-4">
                    <span className="opacity-70">Encrypted Uplink Active</span>
                    <span className="text-blue-500 font-bold">{(botName || 'NEXUS').toUpperCase()} CORE // V.{packageInfo.version}</span>
                 </span>
            </div>
        </div>
    </motion.div>
  );
};

export default SectorWindow;