import React, { useState } from 'react';
import {
  Save, Trash2, Plus, Terminal, Globe, Search,
  Pencil, RefreshCw, MessageSquare, Database, FolderOpen
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const DictionaryModule = () => {
  const {
    dictionary, setDictionary, activeMode, setActiveMode,
    playSound, botName, speak
  } = useNexus();

  const activeTab = activeMode.split('_').pop().toUpperCase();

  const [status, setStatus] = useState('SYSTEM_READY');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingIndex, setEditingIndex] = useState(null);

  const [col1, setCol1] = useState('');
  const [col2, setCol2] = useState('');
  const [col3, setCol3] = useState('');

  const handleCommit = () => {
    if (!col1 || !col2) {
      setStatus("INPUT_REQUIRED");
      return;
    }

    const category = activeTab.toLowerCase();
    const newItem = activeTab === 'SOCIAL'
      ? { userQuery: col1, response: col2 }
      : { command: col1, path: col2, response: col3 || "Executing command." };

    setDictionary(prev => {
      const updatedList = [...(prev[category] || [])];
      if (editingIndex !== null) {
        updatedList[editingIndex] = newItem;
        setStatus("ENTRY_UPDATED");
      } else {
        updatedList.push(newItem);
        setStatus("ENTRY_ADDED");
      }
      return { ...prev, [category]: updatedList };
    });

    resetInputs();
    playSound('success');
  };

  const resetInputs = () => {
    setCol1(''); setCol2(''); setCol3('');
    setEditingIndex(null);
  };

  const handleEdit = (item, index) => {
    setEditingIndex(index);
    if (activeTab === 'SOCIAL') {
      setCol1(item.userQuery);
      setCol2(item.response);
    } else {
      setCol1(item.command);
      setCol2(item.path);
      setCol3(item.response);
    }
    setStatus("EDIT_MODE_ACTIVE");
    playSound('click');
  };

  const handleDelete = (index) => {
    const category = activeTab.toLowerCase();
    setDictionary(prev => ({
      ...prev,
      [category]: prev[category].filter((_, i) => i !== index)
    }));
    setStatus("ENTRY_PURGED");
    playSound('click');
  };

  const handleSync = () => {
    localStorage.setItem('nexus_dict', JSON.stringify(dictionary));
    setStatus("CORE_SYNC_COMPLETE");
    playSound('success');
    speak("Dictionary logic synchronized to local database.");
  };

  const currentList = dictionary[activeTab.toLowerCase()] || [];
  const filteredList = currentList.filter(item => {
    const search = searchTerm.toLowerCase();
    if (activeTab === 'SOCIAL') {
      return item.userQuery.toLowerCase().includes(search) || item.response.toLowerCase().includes(search);
    }
    return item.command.toLowerCase().includes(search) || item.path.toLowerCase().includes(search);
  });

  return (
    <div className="flex flex-col h-full text-zinc-300 font-sans text-[13px] overflow-hidden p-8 bg-zinc-950">
      
      <div className="flex justify-between items-center mb-6 border-b border-zinc-800 pb-5">
        <div className="flex gap-4">
          {[
            { id: 'SHELL', icon: Terminal, label: 'Shell' },
            { id: 'WEB', icon: Globe, label: 'Web' },
            { id: 'SOCIAL', icon: MessageSquare, label: 'Social' }
          ].map(t => (
            <button
              key={t.id}
              onClick={() => { setActiveMode(`DICTIONARY_${t.id}`); resetInputs(); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-md font-bold uppercase tracking-wider transition-all border
              ${activeTab === t.id ? 'bg-zinc-800 text-zinc-100 border-zinc-700 shadow-sm' : 'bg-transparent border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/50'}`}
            >
              <t.icon size={14} /> {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-5">
          <div className="text-[11px] text-blue-500 font-bold tracking-widest uppercase">{status.replace(/_/g, ' ')}</div>
          <button onClick={handleSync} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 border border-transparent px-5 py-2.5 rounded-md text-white transition-colors shadow-sm font-bold tracking-wider text-[11px] uppercase group">
            <Database size={14} className="group-hover:rotate-180 transition-transform duration-500" /> Sync Core
          </button>
        </div>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-6 mb-6 shadow-sm space-y-4">
        <div className="grid grid-cols-12 gap-5">
          <div className={`${activeTab === 'SOCIAL' ? 'col-span-5' : 'col-span-3'} space-y-1.5`}>
            <label className="text-[11px] uppercase font-semibold text-zinc-500 tracking-wider ml-1">{activeTab === 'SOCIAL' ? 'User Question' : 'Voice Trigger'}</label>
            <input value={col1} onChange={e => setCol1(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md px-4 py-2.5 text-[13px] text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all" placeholder="..." />
          </div>
          <div className={`${activeTab === 'SOCIAL' ? 'col-span-5' : 'col-span-5'} space-y-1.5`}>
            <label className="text-[11px] uppercase font-semibold text-zinc-500 tracking-wider ml-1">{activeTab === 'SOCIAL' ? 'System Response' : 'Execution Path / URL'}</label>
            <input value={col2} onChange={e => setCol2(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md px-4 py-2.5 text-[13px] text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all" placeholder="..." />
          </div>
          {activeTab !== 'SOCIAL' && (
            <div className="col-span-3 space-y-1.5">
              <label className="text-[11px] uppercase font-semibold text-zinc-500 tracking-wider ml-1">{botName} Feedback</label>
              <input value={col3} onChange={e => setCol3(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-md px-4 py-2.5 text-[13px] text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all" placeholder="..." />
            </div>
          )}
          <div className="col-span-1 flex items-end">
            <button onClick={handleCommit} className="w-full h-[42px] bg-zinc-800 border border-zinc-700 hover:bg-blue-600 hover:border-transparent hover:text-white text-zinc-400 rounded-md transition-all flex items-center justify-center shadow-sm">
              {editingIndex !== null ? <RefreshCw size={18} className="animate-spin" /> : <Plus size={18} />}
            </button>
          </div>
        </div>
        {editingIndex !== null && (
          <button onClick={resetInputs} className="text-[11px] font-semibold text-red-400 hover:text-red-300 uppercase tracking-wider underline">Cancel Editing</button>
        )}
      </div>

      <div className="relative mb-5">
        <Search className="absolute left-4 top-3.5 text-zinc-500" size={16} />
        <input
          type="text"
          placeholder={`Search ${activeTab.charAt(0) + activeTab.slice(1).toLowerCase()} Registry...`}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-11 py-3 text-[13px] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-all shadow-sm"
        />
      </div>

      <div className="flex-1 overflow-y-auto pr-2 space-y-2 custom-scrollbar">
        {filteredList.map((item, i) => (
          <div key={i} className="grid grid-cols-12 gap-5 items-center bg-zinc-900/50 border border-zinc-800 p-4 rounded-md hover:bg-zinc-900 transition-colors group shadow-sm">
            <div className="col-span-3 font-bold text-zinc-100 truncate">{item.command || item.userQuery}</div>
            <div className="col-span-5 text-zinc-400 truncate text-[12px]">{item.path || item.response}</div>
            {activeTab !== 'SOCIAL' && <div className="col-span-3 text-zinc-500 truncate text-[12px] italic">{item.response}</div>}
            <div className="col-span-1 flex justify-end gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => handleEdit(item, i)} className="text-zinc-500 hover:text-blue-400 transition-colors"><Pencil size={16} /></button>
              <button onClick={() => handleDelete(i)} className="text-zinc-600 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
        {filteredList.length === 0 && (
          <div className="flex flex-col items-center justify-center h-40 text-zinc-600">
            <FolderOpen size={40} className="mb-3 opacity-50" />
            <span className="text-[12px] uppercase font-semibold tracking-wider">Registry is Empty</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default DictionaryModule;