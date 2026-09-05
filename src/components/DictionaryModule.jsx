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

    <div className="flex flex-col h-full text-cyan-400 font-mono text-xs overflow-hidden p-6 bg-black/20 backdrop-blur-md">

     

      <div className="flex justify-between items-center mb-6 border-b border-cyan-500/30 pb-4">

        <div className="flex gap-4">

          {[

            { id: 'SHELL', icon: Terminal, label: 'Shell' },

            { id: 'WEB', icon: Globe, label: 'Web' },

            { id: 'SOCIAL', icon: MessageSquare, label: 'Social' }

          ].map(t => (

            <button

              key={t.id}

              onClick={() => { setActiveMode(`DICTIONARY_${t.id}`); resetInputs(); }}

              className={`flex items-center gap-2 px-4 py-2 rounded uppercase tracking-widest transition-all

              ${activeTab === t.id ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-500 shadow-[0_0_10px_cyan]' : 'opacity-40 hover:opacity-100'}`}

            >

              <t.icon size={14} /> {t.label}

            </button>

          ))}

        </div>

        <div className="flex items-center gap-4">

          <div className="text-[10px] text-cyan-600 font-black tracking-tighter uppercase">{status}</div>

          <button onClick={handleSync} className="flex items-center gap-2 bg-cyan-900/40 hover:bg-cyan-500/40 border border-cyan-500/50 px-4 py-2 rounded text-cyan-100 transition-all font-bold group">

            <Database size={14} className="group-hover:rotate-180 transition-transform duration-500" /> SYNC_CORE

          </button>

        </div>

      </div>



      <div className="bg-black/60 border border-cyan-500/20 rounded-lg p-5 mb-6 shadow-xl space-y-4">

        <div className="grid grid-cols-12 gap-4">

          <div className={`${activeTab === 'SOCIAL' ? 'col-span-5' : 'col-span-3'} space-y-1`}>

            <label className="text-[9px] uppercase text-cyan-700 ml-1">{activeTab === 'SOCIAL' ? 'User_Question' : 'Voice_Trigger'}</label>

            <input value={col1} onChange={e => setCol1(e.target.value)} className="w-full bg-black/80 border border-cyan-500/30 rounded px-3 py-2 text-cyan-100 outline-none focus:border-cyan-400" placeholder="..." />

          </div>

          <div className={`${activeTab === 'SOCIAL' ? 'col-span-5' : 'col-span-5'} space-y-1`}>

            <label className="text-[9px] uppercase text-cyan-700 ml-1">{activeTab === 'SOCIAL' ? 'Nexus_Response' : 'Execution_Path_URL'}</label>

            <input value={col2} onChange={e => setCol2(e.target.value)} className="w-full bg-black/80 border border-cyan-500/30 rounded px-3 py-2 text-cyan-100 outline-none focus:border-cyan-400" placeholder="..." />

          </div>

          {activeTab !== 'SOCIAL' && (

            <div className="col-span-3 space-y-1">

              <label className="text-[9px] uppercase text-cyan-700 ml-1">{botName}_Feedback</label>

              <input value={col3} onChange={e => setCol3(e.target.value)} className="w-full bg-black/80 border border-cyan-500/30 rounded px-3 py-2 text-cyan-100 outline-none focus:border-cyan-400" placeholder="..." />

            </div>

          )}

          <div className="col-span-1 flex items-end">

            <button onClick={handleCommit} className="w-full h-9 bg-cyan-500/20 border border-cyan-500/50 hover:bg-cyan-500 hover:text-black transition-all flex items-center justify-center">

              {editingIndex !== null ? <RefreshCw size={16} className="animate-pulse" /> : <Plus size={16} />}

            </button>

          </div>

        </div>

        {editingIndex !== null && (

          <button onClick={resetInputs} className="text-[9px] text-red-500 uppercase tracking-tighter underline">Cancel Editing</button>

        )}

      </div>



      <div className="relative mb-4">

        <Search className="absolute left-3 top-2 text-cyan-700" size={14} />

        <input

          type="text"

          placeholder={`SCANNING ${activeTab} REGISTRY...`}

          value={searchTerm}

          onChange={(e) => setSearchTerm(e.target.value)}

          className="w-full bg-cyan-950/10 border-b border-cyan-500/20 px-10 py-2 text-cyan-300 focus:outline-none focus:border-cyan-500 uppercase tracking-tighter"

        />

      </div>



      <div className="flex-1 overflow-y-auto pr-2 space-y-1 custom-scrollbar">

        {filteredList.map((item, i) => (

          <div key={i} className="grid grid-cols-12 gap-4 items-center bg-cyan-950/5 border border-cyan-500/10 p-3 rounded hover:bg-cyan-500/5 transition-all group">

            <div className="col-span-3 font-black text-cyan-200 truncate uppercase">{item.command || item.userQuery}</div>

            <div className="col-span-5 text-cyan-700 truncate text-[10px] italic">{item.path || item.response}</div>

            {activeTab !== 'SOCIAL' && <div className="col-span-3 text-cyan-500/60 truncate text-[10px]">{item.response}</div>}

            <div className="col-span-1 flex justify-end gap-3 opacity-0 group-hover:opacity-100 transition-opacity">

              <button onClick={() => handleEdit(item, i)} className="text-cyan-600 hover:text-green-400"><Pencil size={14} /></button>

              <button onClick={() => handleDelete(i)} className="text-cyan-900 hover:text-red-500"><Trash2 size={14} /></button>

            </div>

          </div>

        ))}

        {filteredList.length === 0 && (

          <div className="flex flex-col items-center justify-center h-40 opacity-20">

            <FolderOpen size={48} />

            <span className="text-[10px] uppercase tracking-widest mt-2">Registry_Empty</span>

          </div>

        )}

      </div>

    </div>

  );

};



export default DictionaryModule;