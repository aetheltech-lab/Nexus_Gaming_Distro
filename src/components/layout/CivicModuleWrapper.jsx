import React from 'react';
import { X } from 'lucide-react';
import { motion } from 'framer-motion';

const CivicModuleWrapper = ({ title, subtitle, icon: Icon, onClose, children }) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="absolute inset-0 z-50 w-full h-full bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-blue-500/30 overflow-hidden"
    >
      {/* ⚡ CIVIC HEADER: Clean, structured, highly legible */}
      <header className="flex items-center justify-between px-8 py-5 border-b border-zinc-800 bg-zinc-950/95 z-10">
        <div className="flex items-center gap-4">
          {Icon && (
            <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-lg">
              <Icon size={22} strokeWidth={2} />
            </div>
          )}
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">{title}</h1>
            {subtitle && <p className="text-sm text-zinc-400 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        
        {/* Escape Hatch (Satisfies SOP Step 1) */}
        <button 
          onClick={onClose} 
          className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 border border-transparent hover:border-zinc-700 rounded-md transition-all duration-200 flex items-center gap-2"
        >
          <span className="text-xs font-medium uppercase tracking-wider hidden sm:block">Close</span>
          <X size={20} />
        </button>
      </header>

      {/* ⚡ CONTENT CANVAS: Flat, solid, scrolling container */}
      <main className="flex-1 overflow-y-auto bg-zinc-950 custom-scrollbar">
        <div className="max-w-7xl mx-auto w-full p-8">
          {children}
        </div>
      </main>
    </motion.div>
  );
};

export default CivicModuleWrapper;