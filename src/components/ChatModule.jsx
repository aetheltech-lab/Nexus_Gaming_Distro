import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, Plus, Trash2, Cpu, User, X } from 'lucide-react';
import { motion, useDragControls } from 'framer-motion';
import { useNexus } from '../context/NexusContext'; 

const ChatModule = ({ onClose }) => {
    const { transmitTextToLiveBridge, botName } = useNexus(); 
    const dragControls = useDragControls(); 

    // ⚡ BULLETPROOF STATE INITIALIZATION
    const [sessions, setSessions] = useState(() => {
        try {
            const saved = localStorage.getItem('nexus_chat_sessions');
            const parsed = saved ? JSON.parse(saved) : null;
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed;
            }
            return [{ id: 1, title: 'Current Session', messages: [] }];
        } catch (e) {
            return [{ id: 1, title: 'Current Session', messages: [] }];
        }
    });

    const [activeSessionId, setActiveSessionId] = useState(sessions[0]?.id || 1);
    const [inputMessage, setInputMessage] = useState('');
    const chatEndRef = useRef(null);

    // ⚡ FALLBACK SAFEGUARDS (Prevents the White Screen of Death)
    const safeSessions = sessions.length > 0 ? sessions : [{ id: 1, title: 'Current Session', messages: [] }];
    const activeSession = safeSessions.find(s => s.id === activeSessionId) || safeSessions[0];

    useEffect(() => {
        localStorage.setItem('nexus_chat_sessions', JSON.stringify(safeSessions));
    }, [safeSessions]);

    useEffect(() => {
        const handleLiveFeed = (e) => {
            const { sender, text } = e.detail; 
            
            setSessions(prevSessions => {
                const currentSessions = prevSessions.length > 0 ? prevSessions : [{ id: 1, title: 'Current Session', messages: [] }];
                return currentSessions.map(session => {
                    if (session.id === activeSessionId) {
                        const newMessages = [...(session.messages || []), { id: Date.now(), sender, text }];
                        let title = session.title;
                        if (title === 'Current Session' && (sender === 'USER' || sender === 'JIM') && text.length > 0) {
                            title = text.slice(0, 25) + (text.length > 25 ? '...' : '');
                        }
                        return { ...session, title, messages: newMessages };
                    }
                    return session;
                });
            });
        };

        window.addEventListener('WAR_ROOM_FEED', handleLiveFeed);
        return () => window.removeEventListener('WAR_ROOM_FEED', handleLiveFeed);
    }, [activeSessionId]);

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [activeSession?.messages]);

    const handleSendMessage = (e) => {
        e.preventDefault();
        if (!inputMessage.trim()) return;

        const text = inputMessage.trim();
        setInputMessage('');

        // Immediately log user message in the local UI
        window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: 'USER', text } }));
        
        // Fire directly to Live Bridge
        if (transmitTextToLiveBridge) {
            transmitTextToLiveBridge(text);
        }
    };

    const createNewChat = () => {
        const newSession = {
            id: Date.now(),
            title: 'New Conversation',
            messages: [{ id: Date.now(), sender: 'NEXUS', text: `Neural session initialized. How can I assist you today?` }]
        };
        setSessions([newSession, ...safeSessions]);
        setActiveSessionId(newSession.id);
    };

    const deleteChat = (e, id) => {
        e.stopPropagation();
        const filtered = safeSessions.filter(s => s.id !== id);
        
        if (filtered.length === 0) {
            // ⚡ FIX: Safely create a new default session if all are deleted
            const fallbackSession = { id: Date.now(), title: 'Current Session', messages: [] };
            setSessions([fallbackSession]);
            setActiveSessionId(fallbackSession.id);
        } else {
            setSessions(filtered);
            if (activeSessionId === id) setActiveSessionId(filtered[0].id);
        }
    };

    const aiNameDisplay = botName || 'Nexus';

    return (
        <motion.div 
            drag
            dragControls={dragControls}
            dragListener={false} 
            dragMomentum={false}
            className="w-[800px] h-[500px] flex bg-black/95 font-mono rounded-lg border border-cyan-500/50 shadow-[0_0_40px_rgba(6,182,212,0.3)] overflow-hidden text-cyan-400 pointer-events-auto"
        >
            {/* Sidebar: Conversation History */}
            <div className="w-60 border-r border-cyan-500/20 bg-black/80 flex flex-col">
                <div 
                    onPointerDown={(e) => dragControls.start(e)}
                    style={{ touchAction: 'none' }}
                    className="p-3 border-b border-cyan-500/20 flex items-center justify-between cursor-grab active:cursor-grabbing"
                >
                    <span className="text-[10px] uppercase font-bold tracking-widest text-cyan-500 flex items-center gap-2 pointer-events-none">
                        <MessageSquare size={12} /> Sessions
                    </span>
                    <button 
                        onPointerDown={(e) => e.stopPropagation()} 
                        onClick={createNewChat}
                        className="p-1 hover:bg-cyan-500/25 rounded border border-cyan-500/40 text-cyan-400 transition-all cursor-pointer"
                        title="New Chat"
                    >
                        <Plus size={14} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
                    {safeSessions.map(session => (
                        <div
                            key={session.id}
                            onClick={() => setActiveSessionId(session.id)}
                            className={`group flex items-center justify-between p-2 rounded cursor-pointer text-xs transition-all ${session.id === activeSessionId ? 'bg-cyan-950/60 border border-cyan-500/40 text-cyan-200' : 'hover:bg-cyan-950/20 text-gray-400'}`}
                        >
                            <span className="truncate flex-1">{session.title}</span>
                            <button 
                                onClick={(e) => deleteChat(e, session.id)}
                                className="opacity-0 group-hover:opacity-100 hover:text-red-400 transition-all p-1"
                            >
                                <Trash2 size={12} />
                            </button>
                        </div>
                    ))}
                </div>
            </div>

            {/* Main Chat Area */}
            <div className="flex-1 flex flex-col bg-black/60">
                {/* Draggable Header with Close Button */}
                <div 
                    onPointerDown={(e) => dragControls.start(e)}
                    style={{ touchAction: 'none' }}
                    className="p-3 border-b border-cyan-500/20 bg-black/80 flex items-center justify-between cursor-grab active:cursor-grabbing"
                >
                    <span className="text-xs uppercase font-bold tracking-widest text-cyan-300 pointer-events-none">
                        // CORE: NEURAL CHAT STREAM
                    </span>
                    <div className="flex items-center gap-3">
                        <span className="text-[9px] text-cyan-600 uppercase tracking-widest pointer-events-none">
                            Live Bridge Active
                        </span>
                        <button 
                            onPointerDown={(e) => e.stopPropagation()} 
                            onClick={onClose}
                            className="p-1 text-cyan-400 hover:text-red-400 hover:bg-red-950/40 border border-cyan-500/30 hover:border-red-500/50 rounded transition-all cursor-pointer"
                            title="Close Window"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>

                {/* Message Log */}
                <div 
                    className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar select-text cursor-auto"
                    style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                >
                    {(activeSession?.messages || []).map((msg) => {
                        const isUser = msg.sender === 'JIM' || msg.sender === 'USER';
                        return (
                            <motion.div 
                                initial={{ opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                key={msg.id}
                                className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                            >
                                <div className={`w-7 h-7 rounded flex items-center justify-center shrink-0 border ${isUser ? 'bg-cyan-950 border-cyan-500/50 text-cyan-400' : 'bg-orange-950 border-orange-500/50 text-orange-400'}`}>
                                    {isUser ? <User size={14} /> : <Cpu size={14} />}
                                </div>
                                <div className={`max-w-[75%] p-3 rounded text-xs leading-relaxed border ${isUser ? 'bg-cyan-950/20 border-cyan-500/30 text-cyan-100' : 'bg-gray-900/40 border-gray-700/50 text-gray-200'}`}>
                                    <div className="text-[9px] uppercase font-bold tracking-widest mb-1 opacity-60">
                                        {isUser ? 'You' : aiNameDisplay}
                                    </div>
                                    <div className="whitespace-pre-wrap">{msg.text}</div>
                                </div>
                            </motion.div>
                        );
                    })}
                    <div ref={chatEndRef} />
                </div>

                {/* Input Bar */}
                <form onSubmit={handleSendMessage} className="p-3 border-t border-cyan-500/20 bg-black/80 flex gap-2">
                    <input 
                        type="text"
                        value={inputMessage}
                        onChange={(e) => setInputMessage(e.target.value)}
                        placeholder={`Type a message to ${aiNameDisplay}...`}
                        className="flex-1 bg-black border border-cyan-900 px-3 py-2 text-xs text-white rounded outline-none focus:border-cyan-400"
                    />
                    <button 
                        type="submit"
                        className="bg-cyan-950 border border-cyan-500/50 px-4 py-2 rounded text-cyan-400 hover:bg-cyan-500 hover:text-black transition-all flex items-center gap-1 text-xs font-bold uppercase"
                    >
                        <Send size={12} /> Send
                    </button>
                </form>
            </div>
        </motion.div>
    );
};

export default ChatModule;