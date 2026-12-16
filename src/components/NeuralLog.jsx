import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Cpu, User, MessageCircle } from 'lucide-react';

const NeuralLog = ({ logs, isVisible }) => {
    const scrollRef = useRef(null);

    // Auto-scroll to bottom of chat
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [logs]);

    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    initial={{ x: 500, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: 500, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 100, damping: 20 }}
                    className="absolute right-10 top-20 bottom-32 w-[400px] pointer-events-auto"
                >
                    {/* HOLOGRAPHIC CONTAINER */}
                    <div className="h-full w-full bg-black/80 backdrop-blur-md border border-cyan-500/30 rounded-lg overflow-hidden flex flex-col shadow-[0_0_30px_rgba(6,182,212,0.1)]">
                        
                        {/* HEADER: Updated for Nexus */}
                        <div className="px-4 py-3 bg-cyan-950/30 border-b border-cyan-500/20 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <MessageCircle size={16} className="text-cyan-400" />
                                <span className="text-xs font-bold tracking-[0.2em] text-cyan-200 uppercase">Chat Log</span>
                            </div>
                            <div className="flex items-center gap-1">
                                <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div>
                                <span className="text-[10px] text-cyan-600 font-mono uppercase">Connected</span>
                            </div>
                        </div>

                        {/* LOGS AREA */}
                        <div 
                            ref={scrollRef}
                            className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4 font-mono text-sm"
                        >
                            {logs.length === 0 && (
                                <div className="text-cyan-800 text-center mt-20 italic text-xs tracking-widest uppercase">
                                    Ready for Messages...
                                </div>
                            )}

                            {logs.map((log, idx) => (
                                <div key={idx} className={`flex gap-3 ${log.type === 'USER' ? 'flex-row-reverse' : 'flex-row'}`}>
                                    {/* AVATAR */}
                                    <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border 
                                        ${log.type === 'USER' ? 'bg-cyan-950/40 border-cyan-700' : 'bg-black border-cyan-500 shadow-[0_0_10px_rgba(6,182,212,0.3)]'}`}>
                                        {log.type === 'USER' ? <User size={14} className="text-cyan-400"/> : <Cpu size={14} className="text-cyan-400"/>}
                                    </div>

                                    {/* BUBBLE */}
                                    <div className={`max-w-[80%] p-3 rounded-md text-xs leading-relaxed border transition-all
                                        ${log.type === 'USER' 
                                            ? 'bg-cyan-950/30 border-cyan-800 text-cyan-100 shadow-[inset_0_0_10px_rgba(6,182,212,0.1)]' 
                                            : 'bg-black/60 border-cyan-500/30 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.05)]'
                                        }`}>
                                        {log.text}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* FOOTER DECORATION */}
                        <div className="p-2 border-t border-cyan-900/20 bg-cyan-950/10">
                            <div className="text-[8px] text-cyan-900 font-mono tracking-tighter uppercase">
                                Neural_Stream_Buffer: {logs.length} Blocks
                            </div>
                        </div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default NeuralLog;