import React, { useEffect, useState } from 'react';
import { File, HardDrive, RefreshCw, ExternalLink, BrainCircuit, ArrowLeft, Trash2, Plus } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const VaultExplorer = () => {
    const { geminiKey, playSound, speak } = useNexus();
    
    // Core State
    const [files, setFiles] = useState([]);
    const [loading, setLoading] = useState(true);
    
    // MemPalace State
    const [activeView, setActiveView] = useState('FILES'); // 'FILES' or 'MEM_PALACE'
    const [memories, setMemories] = useState([]);
    const [newMemoryText, setNewMemoryText] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);

    // ⚡ FAULT-TOLERANT PATH RESOLVER
    const getVaultPath = () => {
        if (!window.require) return '';
        const os = window.require('os');
        const path = window.require('path');
        const fs = window.require('fs');
        
        const home = os.homedir();
        const possiblePaths = [
            path.join(home, 'Documents', 'NEXUS AI SAVES'),
            path.join(home, 'OneDrive', 'Documents', 'NEXUS AI SAVES'),
            path.join(home, 'OneDrive - Personal', 'Documents', 'NEXUS AI SAVES')
        ];
        
        for (let p of possiblePaths) {
            if (fs.existsSync(p)) return p;
        }
        return path.join(home, 'Documents', 'NEXUS AI SAVES'); // Fallback
    };

    const loadFiles = async () => {
        setLoading(true);
        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            const vaultFiles = await ipcRenderer.invoke('list-vault-files');
            setFiles(vaultFiles);
        }
        setLoading(false);
    };

    useEffect(() => {
        loadFiles();
    }, []);

    // ⚡ MEMORY PALACE: Load vectors from the physical JSON
    const loadMemories = () => {
        if (!window.require) return;
        const fs = window.require('fs');
        const path = window.require('path');
        
        const memFile = path.join(getVaultPath(), 'vector_memory.json');
        
        if (fs.existsSync(memFile)) {
            try {
                const data = JSON.parse(fs.readFileSync(memFile, 'utf8'));
                // Reverse so the newest memories appear at the top
                setMemories([...data].reverse());
            } catch (e) {
                console.error("[VAULT] Failed to parse memory vectors:", e);
                setMemories([]);
            }
        } else {
            setMemories([]);
        }
    };

    // ⚡ MEMORY PALACE: Add a new memory manually
    const handleAddMemory = async () => {
        if (!newMemoryText.trim() || !geminiKey) return;
        
        setIsProcessing(true);
        playSound('click');
        
        try {
            const { ipcRenderer } = window.require('electron');
            // This triggers the backend Embedding Engine to vectorize the text
            await ipcRenderer.invoke('store-semantic-memory', { 
                concept: newMemoryText, 
                apiKey: geminiKey 
            });
            
            setNewMemoryText('');
            loadMemories(); // Refresh the list
            speak("New directive processed and secured in the neural vault.");
        } catch (e) {
            console.error("[VAULT_ERROR]", e);
        }
        setIsProcessing(false);
    };

    // ⚡ MEMORY PALACE: Delete an existing memory
    const handleDeleteMemory = (id) => {
        if (!window.require) return;
        playSound('click');
        
        const fs = window.require('fs');
        const path = window.require('path');
        const memFile = path.join(getVaultPath(), 'vector_memory.json');
        
        try {
            let data = JSON.parse(fs.readFileSync(memFile, 'utf8'));
            data = data.filter(m => m.id !== id);
            fs.writeFileSync(memFile, JSON.stringify(data, null, 2));
            
            setMemories([...data].reverse());
        } catch (e) {
            console.error("[VAULT_DELETE_ERROR]", e);
        }
    };

    // ⚡ SMART ROUTER: Open File vs Open MemPalace UI
    const handleOpenFile = (filename) => {
        if (filename === 'vector_memory.json') {
            playSound('click');
            setActiveView('MEM_PALACE');
            loadMemories();
        } else {
            if (window.require) {
                window.require('electron').ipcRenderer.send('open-vault-file', filename);
            }
        }
    };

    // ==========================================
    // VIEW 1: MEMORY PALACE NEURAL DASHBOARD
    // ==========================================
    if (activeView === 'MEM_PALACE') {
        return (
            <div className="p-6 h-full flex flex-col font-mono text-cyan-500">
                
                {/* Header */}
                <div className="flex items-center justify-between mb-6 border-b border-purple-900/50 pb-4">
                    <div className="flex items-center gap-3">
                        <button 
                            onClick={() => { playSound('click'); setActiveView('FILES'); }} 
                            className="p-2 hover:bg-purple-900/30 rounded-full transition-colors mr-2"
                        >
                            <ArrowLeft size={20} className="text-purple-400" />
                        </button>
                        <BrainCircuit size={24} className="text-purple-400" />
                        <h2 className="text-lg font-black tracking-widest uppercase text-purple-100">MemPalace Subconscious</h2>
                    </div>
                </div>

                {/* Input Area */}
                <div className="mb-4 flex gap-2">
                    <input 
                        type="text"
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAddMemory()}
                        placeholder="Manually inject a core memory or preference..."
                        className="flex-1 bg-black/50 border border-purple-900/50 text-purple-100 px-4 py-3 rounded outline-none focus:border-purple-500 transition-colors text-sm placeholder:text-purple-900/50"
                        disabled={isProcessing}
                    />
                    <button 
                        onClick={handleAddMemory}
                        disabled={isProcessing || !newMemoryText.trim()}
                        className="px-4 bg-purple-900/30 border border-purple-500/50 rounded hover:bg-purple-600/30 transition-all text-purple-400 disabled:opacity-50"
                    >
                        {isProcessing ? <RefreshCw size={20} className="animate-spin" /> : <Plus size={20} />}
                    </button>
                </div>

                {/* Memory List */}
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-3">
                    {memories.length === 0 ? (
                        <div className="text-purple-600/50 text-xs uppercase text-center mt-10">The neural vault is empty.</div>
                    ) : (
                        memories.map((mem) => (
                            <div key={mem.id} className="bg-purple-950/10 border border-purple-900/30 p-4 rounded hover:border-purple-500/50 transition-all group relative">
                                <p className="text-sm text-purple-50 pr-8 leading-relaxed">{mem.text}</p>
                                <div className="text-[9px] text-purple-500/60 mt-3 uppercase tracking-widest flex items-center gap-4">
                                    <span>{new Date(mem.timestamp).toLocaleString()}</span>
                                    <span>ID: {mem.id.substring(0,8)}</span>
                                </div>
                                <button 
                                    onClick={() => handleDeleteMemory(mem.id)}
                                    className="absolute top-4 right-4 text-purple-900 hover:text-red-400 transition-colors"
                                    title="Delete Memory"
                                >
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        ))
                    )}
                </div>
            </div>
        );
    }

    // ==========================================
    // VIEW 2: STANDARD VAULT EXPLORER
    // ==========================================
    return (
        <div className="p-6 h-full flex flex-col font-mono text-cyan-500">
            <div className="flex items-center justify-between mb-6 border-b border-cyan-900/50 pb-4">
                <div className="flex items-center gap-3">
                    <HardDrive size={24} className="text-cyan-400" />
                    <h2 className="text-lg font-black tracking-widest uppercase">Nexus Secure Vault</h2>
                </div>
                <button onClick={loadFiles} className="text-cyan-600 hover:text-cyan-400 transition-colors p-2 hover:bg-cyan-900/30 rounded-full">
                    <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
                </button>
            </div>
            
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-2">
                {loading ? (
                    <div className="text-cyan-600/50 text-xs uppercase animate-pulse">Scanning Vault Directory...</div>
                ) : files.length === 0 ? (
                    <div className="text-cyan-600/50 text-xs uppercase text-center mt-10">The vault is currently empty.</div>
                ) : (
                    files.map((file, i) => (
                        <div 
                            key={i} 
                            onClick={() => handleOpenFile(file)}
                            className="flex items-center justify-between bg-cyan-950/20 border border-cyan-900/30 p-3 rounded hover:bg-cyan-900/60 hover:border-cyan-500 cursor-pointer transition-all group"
                        >
                            <div className="flex items-center gap-3">
                                {/* ⚡ Give vector_memory a special glowing Brain icon */}
                                {file === 'vector_memory.json' ? (
                                    <BrainCircuit size={16} className="text-purple-500 group-hover:text-purple-300 animate-pulse" />
                                ) : (
                                    <File size={16} className="text-cyan-600 group-hover:text-cyan-300 transition-colors" />
                                )}
                                
                                <span className={`text-sm ${file === 'vector_memory.json' ? 'text-purple-300 font-bold' : 'text-cyan-100'} group-hover:text-white transition-colors`}>
                                    {file}
                                </span>
                            </div>
                            <ExternalLink size={14} className="text-cyan-800 group-hover:text-cyan-400 opacity-0 group-hover:opacity-100 transition-all" />
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default VaultExplorer;