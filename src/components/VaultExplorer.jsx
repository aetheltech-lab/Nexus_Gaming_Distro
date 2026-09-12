import React, { useEffect, useState } from 'react';
import { File, HardDrive, RefreshCw, ExternalLink, BrainCircuit, ArrowLeft, Trash2, Plus } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { useTranslation } from 'react-i18next';

const VaultExplorer = () => {
    const { geminiKey, playSound, speak } = useNexus();
    const { t } = useTranslation();
    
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
            <div className="p-8 h-full flex flex-col font-sans text-zinc-300 bg-zinc-950">
                
                {/* Header */}
                <div className="flex items-center justify-between mb-6 border-b border-zinc-800 pb-5">
                    <div className="flex items-center gap-4">
                        <button 
                            onClick={() => { playSound('click'); setActiveView('FILES'); }} 
                            className="p-2 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 hover:text-white rounded-md transition-colors"
                        >
                            <ArrowLeft size={18} className="text-zinc-400" />
                        </button>
                        <div className="p-2 bg-purple-500/10 rounded-md">
                            <BrainCircuit size={20} className="text-purple-500" />
                        </div>
                        <div>
                            <h2 className="text-[14px] font-bold tracking-widest uppercase text-zinc-100">{t('vault.mem_palace', 'MemPalace Subconscious')}</h2>
                            <div className="text-[11px] font-semibold text-zinc-500 tracking-wider uppercase mt-1">{t('vault.mem_subtitle', 'Vector Memory Management')}</div>
                        </div>
                    </div>
                </div>

                {/* Input Area */}
                <div className="mb-6 flex gap-3">
                    <input 
                        type="text"
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAddMemory()}
                        placeholder={t('vault.mem_placeholder', 'Manually inject a core memory or preference...')}
                        className="flex-1 bg-zinc-900 border border-zinc-800 text-zinc-100 px-5 py-3 rounded-md outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/50 transition-all text-[13px] placeholder:text-zinc-600 shadow-sm"
                        disabled={isProcessing}
                    />
                    <button 
                        onClick={handleAddMemory}
                        disabled={isProcessing || !newMemoryText.trim()}
                        className="px-6 bg-zinc-900 border border-zinc-800 rounded-md hover:bg-purple-600 hover:text-white hover:border-purple-500 transition-all text-purple-500 disabled:opacity-50 flex items-center justify-center shadow-sm"
                    >
                        {isProcessing ? <RefreshCw size={18} className="animate-spin" /> : <Plus size={18} />}
                    </button>
                </div>

                {/* Memory List */}
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-4">
                    {memories.length === 0 ? (
                        <div className="text-zinc-600 text-[11px] font-bold uppercase tracking-wider text-center mt-10">{t('vault.mem_empty', 'The neural vault is empty.')}</div>
                    ) : (
                        memories.map((mem) => (
                            <div key={mem.id} className="bg-zinc-900/50 border border-zinc-800 p-5 rounded-lg hover:border-purple-500/50 transition-all group relative shadow-sm">
                                <p className="text-[13px] text-zinc-200 pr-10 leading-relaxed font-medium">{mem.text}</p>
                                <div className="text-[10px] text-zinc-500 mt-3 font-semibold uppercase tracking-wider flex items-center gap-5">
                                    <span>{new Date(mem.timestamp).toLocaleString()}</span>
                                    <span>ID: {mem.id.substring(0,8)}</span>
                                </div>
                                <button 
                                    onClick={() => handleDeleteMemory(mem.id)}
                                    className="absolute top-5 right-5 text-zinc-600 hover:text-red-500 transition-colors p-1 rounded-md hover:bg-red-500/10"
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
        <div className="p-8 h-full flex flex-col font-sans text-zinc-300 bg-zinc-950">
            <div className="flex items-center justify-between mb-6 border-b border-zinc-800 pb-5">
                <div className="flex items-center gap-4">
                    <div className="p-2 bg-blue-500/10 rounded-md">
                        <HardDrive size={20} className="text-blue-500" />
                    </div>
                    <div>
                        <h2 className="text-[14px] font-bold tracking-widest uppercase text-zinc-100">{t('vault.title', 'Nexus Secure Vault')}</h2>
                        <div className="text-[11px] font-semibold text-zinc-500 tracking-wider uppercase mt-1">{t('vault.subtitle', 'Local Encrypted Storage')}</div>
                    </div>
                </div>
                <button onClick={loadFiles} className="text-zinc-500 hover:text-white transition-colors p-2 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-md shadow-sm">
                    <RefreshCw size={16} className={loading ? "animate-spin text-blue-500" : ""} />
                </button>
            </div>
            
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-3">
                {loading ? (
                    <div className="text-zinc-600 text-[11px] font-bold uppercase tracking-wider animate-pulse flex items-center gap-2">
                        <RefreshCw size={14} className="animate-spin" /> {t('vault.scanning', 'Scanning Vault Directory...')}
                    </div>
                ) : files.length === 0 ? (
                    <div className="text-zinc-600 text-[11px] font-bold uppercase tracking-wider text-center mt-10">{t('vault.empty', 'The vault is currently empty.')}</div>
                ) : (
                    files.map((file, i) => (
                        <div 
                            key={i} 
                            onClick={() => handleOpenFile(file)}
                            className="flex items-center justify-between bg-zinc-900 border border-zinc-800 p-4 rounded-lg hover:bg-zinc-800 hover:border-zinc-700 cursor-pointer transition-all group shadow-sm"
                        >
                            <div className="flex items-center gap-4">
                                {/* ⚡ Give vector_memory a special glowing Brain icon */}
                                {file === 'vector_memory.json' ? (
                                    <div className="p-1.5 bg-purple-500/10 rounded-md">
                                        <BrainCircuit size={18} className="text-purple-500" />
                                    </div>
                                ) : (
                                    <div className="p-1.5 bg-zinc-800 rounded-md">
                                        <File size={18} className="text-zinc-400 group-hover:text-blue-400 transition-colors" />
                                    </div>
                                )}
                                
                                <span className={`text-[13px] font-semibold tracking-wide ${file === 'vector_memory.json' ? 'text-purple-400' : 'text-zinc-300'} group-hover:text-white transition-colors`}>
                                    {file}
                                </span>
                            </div>
                            <ExternalLink size={16} className="text-zinc-600 group-hover:text-zinc-300 opacity-0 group-hover:opacity-100 transition-all" />
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default VaultExplorer;