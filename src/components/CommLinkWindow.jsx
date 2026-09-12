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
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm font-sans pointer-events-none">
            
            {/* ⚡ THE DRAG ENGINE */}
            <motion.div 
                drag 
                dragMomentum={false}
                className="w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden pointer-events-auto absolute"
            >
                
                {/* ⚡ CIVIC SECURITY HEADER */}
                <div className="flex items-center justify-between px-5 py-4 bg-zinc-900 border-b border-zinc-800 cursor-grab active:cursor-grabbing">
                    <div className="flex items-center gap-3 text-zinc-100 pointer-events-none">
                        <GripHorizontal size={16} className="text-zinc-500" />
                        <ShieldCheck size={18} className="text-blue-500" />
                        <span className="text-[13px] tracking-wide uppercase font-semibold">Transmission Authorization Required</span>
                    </div>
                    <button onClick={onCancel} onPointerDown={(e) => e.stopPropagation()} className="text-zinc-500 hover:text-red-400 transition-colors cursor-pointer p-1 rounded hover:bg-red-500/10">
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-8 flex flex-col gap-5 bg-zinc-950">
                    <div className="flex flex-col gap-1.5">
                        <span className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider">Recipient (To)</span>
                        <div className="text-[13px] text-zinc-200 bg-zinc-900/50 p-3 rounded-md border border-zinc-800">{draft?.to || "Unknown"}</div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <span className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider">Subject</span>
                        <div className="text-[13px] text-zinc-200 bg-zinc-900/50 p-3 rounded-md border border-zinc-800">{draft?.subject || "No Subject"}</div>
                    </div>

                    <div className="flex flex-col gap-1.5 flex-1">
                        <span className="text-[11px] text-zinc-500 uppercase font-semibold tracking-wider">Message Payload</span>
                        <textarea 
                            className="w-full h-48 bg-zinc-900/50 text-zinc-200 border border-zinc-800 rounded-md p-4 text-[13px] leading-relaxed focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 custom-scrollbar resize-none transition-all"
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
                <div className="px-6 py-5 bg-zinc-950 border-t border-zinc-800 flex justify-end">
                    <button 
                        onClick={handleAuthorize}
                        onPointerDown={(e) => e.stopPropagation()}
                        disabled={isTransmitting}
                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-md font-bold tracking-wide uppercase text-[12px] transition-all disabled:opacity-50 shadow-sm"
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