import React, { useState } from 'react';
import { Send, X, ShieldCheck, FileSpreadsheet, AlertTriangle, GripHorizontal } from 'lucide-react';
import { motion } from 'framer-motion'; // ⚡ NEW: Importing Framer Motion for physics

const CommLinkWindow = ({ draft, userEmail, appPassword, onCancel, onSuccess }) => {
    const [bodyText, setBodyText] = useState(draft?.body || "");
    const [isTransmitting, setIsTransmitting] = useState(false);
    const [error, setError] = useState(null);

    const handleAuthorize = async () => {
        setIsTransmitting(true);
        setError(null);

        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            
            const result = await ipcRenderer.invoke('dispatch-email', {
                userEmail: userEmail,
                appPassword: appPassword,
                to: draft.to,
                subject: draft.subject,
                body: bodyText,
                attachmentPath: draft.attachmentPath || null
            });

            setIsTransmitting(false);
            
            if (result.success) {
                onSuccess(); 
            } else {
                setError(result.error);
            }
        }
    };

    return (
        // ⚡ Reduced background opacity so you can see your HUD underneath
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm font-mono pointer-events-none">
            
            {/* ⚡ THE DRAG ENGINE */}
            <motion.div 
                drag 
                dragMomentum={false}
                className="w-full max-w-2xl bg-gray-950 border border-cyan-500/50 rounded-lg shadow-[0_0_50px_rgba(6,182,212,0.2)] flex flex-col overflow-hidden pointer-events-auto absolute"
            >
                
                {/* ⚡ THE GRAB HANDLE */}
                <div className="flex items-center justify-between px-4 py-3 bg-cyan-950/50 border-b border-cyan-900/50 cursor-grab active:cursor-grabbing">
                    <div className="flex items-center gap-2 text-cyan-400 pointer-events-none">
                        <GripHorizontal size={16} className="opacity-50" />
                        <ShieldCheck size={16} />
                        <span className="text-xs tracking-[0.2em] uppercase font-bold">Secure Comm-Link :: Awaiting Authorization</span>
                    </div>
                    {/* onPointerDown stops the drag event from interfering with clicking X */}
                    <button onClick={onCancel} onPointerDown={(e) => e.stopPropagation()} className="text-cyan-600 hover:text-red-500 transition-colors cursor-pointer p-1">
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 flex flex-col gap-4 bg-black/80">
                    <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-cyan-700 uppercase tracking-wider">Target Identity (To)</span>
                        <div className="text-sm text-cyan-100 bg-black/50 p-2 rounded border border-cyan-900/30">{draft?.to || "Unknown"}</div>
                    </div>

                    <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-cyan-700 uppercase tracking-wider">Subject Directive</span>
                        <div className="text-sm text-cyan-100 bg-black/50 p-2 rounded border border-cyan-900/30">{draft?.subject || "No Subject"}</div>
                    </div>

                    <div className="flex flex-col gap-1 flex-1">
                        <span className="text-[10px] text-cyan-700 uppercase tracking-wider">Transmission Payload (Body)</span>
                        <textarea 
                            className="w-full h-48 bg-black/50 text-cyan-100 border border-cyan-900/30 rounded p-3 text-sm focus:outline-none focus:border-cyan-500 custom-scrollbar resize-none"
                            value={bodyText}
                            onChange={(e) => setBodyText(e.target.value)}
                            onPointerDown={(e) => e.stopPropagation()} // Allows clicking inside the text box without dragging
                        />
                    </div>

                    {/* Attachment Badge */}
                    {draft?.attachmentName ? (
                        <div className="flex items-center gap-2 bg-green-950/20 border border-green-900/50 text-green-400 p-3 rounded mt-2">
                            <FileSpreadsheet size={16} />
                            <span className="text-xs">Attached Payload: <strong>{draft.attachmentName}</strong></span>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2 bg-orange-950/20 border border-orange-900/50 text-orange-400 p-3 rounded mt-2">
                            <AlertTriangle size={16} />
                            <span className="text-xs">No local files attached to this transmission.</span>
                        </div>
                    )}

                    {/* Error Banner */}
                    {error && (
                        <div className="flex items-center gap-2 bg-red-950/30 border border-red-900/50 text-red-400 p-3 rounded mt-2">
                            <AlertTriangle size={16} />
                            <span className="text-xs">{error}</span>
                        </div>
                    )}
                </div>

                {/* Footer Action */}
                <div className="px-6 py-4 bg-gray-950 border-t border-cyan-900/50 flex justify-end">
                    <button 
                        onClick={handleAuthorize}
                        onPointerDown={(e) => e.stopPropagation()}
                        disabled={isTransmitting}
                        className="flex items-center gap-2 bg-cyan-600 hover:bg-cyan-500 text-black px-6 py-2 rounded font-bold tracking-wider uppercase text-sm transition-all disabled:opacity-50 shadow-[0_0_15px_rgba(6,182,212,0.3)] hover:shadow-[0_0_20px_rgba(6,182,212,0.6)]"
                    >
                        {isTransmitting ? (
                            <span className="animate-pulse">Transmitting...</span>
                        ) : (
                            <>
                                <Send size={16} />
                                Authorize Transmission
                            </>
                        )}
                    </button>
                </div>

            </motion.div>
        </div>
    );
};

export default CommLinkWindow;