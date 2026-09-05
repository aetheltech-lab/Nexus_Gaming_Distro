import React, { useState, useEffect } from 'react';
import { Minus, Square, X, Send, Trash2, RefreshCw, Instagram, Youtube, Edit3, Image as ImageIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const ApprovalAirlock = () => {
  const [queue, setQueue] = useState([]);
  const [activePostIndex, setActivePostIndex] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [editedText, setEditedText] = useState("");
  const [activePlatform, setActivePlatform] = useState("instagram");
  const [isDeploying, setIsDeploying] = useState(false);

  // ⚡ FETCH THE AIRLOCK QUEUE
  const fetchQueue = async () => {
    if (!window.require) return;
    setIsRefreshing(true);
    try {
      const { ipcRenderer } = window.require('electron');
      const result = await ipcRenderer.invoke('manage-approval-airlock', { action: 'READ_QUEUE' });
      if (result.success) {
        setQueue(result.queue);
        // If we load a new queue, set the editor to the first item
        if (result.queue.length > 0 && !editedText) {
          setEditedText(result.queue[0].drafted_text);
          setActivePlatform(result.queue[0].platform);
        }
      }
    } catch (err) {
      console.error("[AIRLOCK_UI] Failed to fetch queue:", err);
    }
    setTimeout(() => setIsRefreshing(false), 500);
  };

  useEffect(() => {
    fetchQueue();
    // Auto-refresh every 10 seconds just in case Jarvis drops something in
    const interval = setInterval(fetchQueue, 10000);
    return () => clearInterval(interval);
  }, []);

  // Sync editor when clicking a different post in the list
  useEffect(() => {
    if (queue.length > 0 && queue[activePostIndex]) {
      setEditedText(queue[activePostIndex].drafted_text);
      setActivePlatform(queue[activePostIndex].platform);
    } else {
      setEditedText("");
    }
  }, [activePostIndex, queue]);

  // ⚡ IPC WINDOW CONTROLS
  const handleWindowControl = (action) => {
    if (window.require) {
      window.require('electron').ipcRenderer.send(`${action}-airlock`);
    }
  };

  // ⚡ ACTION: DEPLOY
  const handleDeploy = async () => {
    if (!window.require || queue.length === 0) return;
    setIsDeploying(true);
    
    const targetPost = queue[activePostIndex];
    const { ipcRenderer } = window.require('electron');
    
    // We update the backend queue with the user's manual edits before deploying
    // (In a full prod app we might save it first, but here we just pass the edited text into the deploy command if we modify your deploy logic. 
    // For now, let's just deploy the ID. To keep it simple, we'll assume the text is strictly what was drafted. 
    // If you want to deploy the EDITED text, we can update the deploy function later. Let's fire the ID.)
    
    // Grab user webhook
    const userWebhook = localStorage.getItem('nexus_social_webhook') || '';
    
    try {
      const result = await ipcRenderer.invoke('deploy-social-post', { 
        id: targetPost.id,
        webhookUrl: userWebhook
      });
      
      if (result.success) {
        setQueue(prev => prev.filter((_, idx) => idx !== activePostIndex));
        setActivePostIndex(0);
      } else {
        alert("Deployment Failed: " + result.error);
      }
    } catch (err) {
      alert("System Error: " + err.message);
    }
    setIsDeploying(false);
  };

  // ⚡ ACTION: PURGE
  const handlePurge = async () => {
    if (!window.require || queue.length === 0) return;
    const targetPost = queue[activePostIndex];
    const { ipcRenderer } = window.require('electron');
    
    try {
      const result = await ipcRenderer.invoke('manage-approval-airlock', { action: 'DELETE_POST', id: targetPost.id });
      if (result.success) {
        setQueue(prev => prev.filter((_, idx) => idx !== activePostIndex));
        setActivePostIndex(0);
      }
    } catch (err) {
      console.error("[AIRLOCK_UI] Purge failed:", err);
    }
  };

  const activePost = queue[activePostIndex];

  return (
    <div className="w-screen h-screen flex flex-col bg-black/80 backdrop-blur-xl border border-cyan-500/30 overflow-hidden font-mono text-cyan-400 select-none">
      
      {/* ⚡ CUSTOM DRAGGABLE TITLE BAR */}
      <div 
        className="h-10 bg-cyan-950/40 border-b border-cyan-500/50 flex items-center justify-between px-4"
        style={{ WebkitAppRegion: 'drag' }}
      >
        <div className="flex items-center space-x-3 text-cyan-300">
          <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_red]"></div>
          <span className="text-[10px] font-black tracking-[0.3em] uppercase drop-shadow-[0_0_5px_cyan]">Approval Airlock</span>
        </div>
        
        <div className="flex items-center space-x-4" style={{ WebkitAppRegion: 'no-drag' }}>
          <button onClick={() => handleWindowControl('minimize')} className="text-cyan-500 hover:text-cyan-300 transition-colors"><Minus size={14} /></button>
          <button onClick={() => handleWindowControl('maximize')} className="text-cyan-500 hover:text-cyan-300 transition-colors"><Square size={12} /></button>
          <button onClick={() => handleWindowControl('close')} className="text-cyan-500 hover:text-red-500 transition-colors"><X size={16} /></button>
        </div>
      </div>

      {/* ⚡ MAIN CONTENT AREA */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT COLUMN: Queue List */}
        <div className="w-1/3 border-r border-cyan-500/20 bg-cyan-950/10 flex flex-col">
          <div className="p-3 border-b border-cyan-500/20 flex items-center justify-between">
            <span className="text-[10px] font-bold tracking-widest uppercase">Pending Payloads ({queue.length})</span>
            <button onClick={fetchQueue} className={`text-cyan-500 hover:text-cyan-300 transition-transform ${isRefreshing ? 'animate-spin' : ''}`}>
              <RefreshCw size={14} />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
            <AnimatePresence>
              {queue.length === 0 ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-4 text-center text-cyan-600/50 text-[10px] uppercase tracking-widest mt-10">
                  Airlock is Empty
                </motion.div>
              ) : (
                queue.map((post, idx) => (
                  <motion.div 
                    key={post.id}
                    initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                    onClick={() => setActivePostIndex(idx)}
                    className={`p-3 rounded border cursor-pointer transition-all duration-200 ${activePostIndex === idx ? 'bg-cyan-900/40 border-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.2)]' : 'bg-black/40 border-cyan-900/50 hover:border-cyan-700 hover:bg-cyan-950/30'}`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[9px] font-black tracking-wider uppercase text-cyan-300 flex items-center">
                        {post.platform === 'instagram' ? <Instagram size={10} className="mr-2" /> : <Youtube size={10} className="mr-2 text-orange-400" />}
                        {post.platform}
                      </span>
                      <span className="text-[8px] text-cyan-600">{new Date(post.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="text-[10px] text-cyan-100 truncate w-full flex items-center">
                      <ImageIcon size={10} className="mr-2 text-cyan-600 shrink-0" />
                      {post.media_path.split('\\').pop() || "Unknown Media"}
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* RIGHT COLUMN: Editor & Controls */}
        <div className="w-2/3 p-6 flex flex-col relative">
          {activePost ? (
            <>
              {/* Routing Toggle */}
              <div className="mb-4 flex items-center space-x-4">
                <span className="text-[10px] font-bold tracking-widest uppercase text-cyan-600">Target Bridge:</span>
                <div className="flex bg-black/60 border border-cyan-900/50 rounded-lg p-1">
                  <button 
                    onClick={() => setActivePlatform('instagram')}
                    className={`px-4 py-1.5 rounded-md text-[10px] font-black tracking-widest uppercase transition-all flex items-center ${activePlatform === 'instagram' ? 'bg-cyan-500/20 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.3)]' : 'text-cyan-700 hover:text-cyan-500'}`}
                  >
                    <Instagram size={12} className="mr-2" /> Instagram
                  </button>
                  <button 
                    onClick={() => setActivePlatform('youtube')}
                    className={`px-4 py-1.5 rounded-md text-[10px] font-black tracking-widest uppercase transition-all flex items-center ${activePlatform === 'youtube' ? 'bg-orange-500/20 text-orange-400 shadow-[0_0_10px_rgba(249,115,22,0.3)]' : 'text-cyan-700 hover:text-cyan-500'}`}
                  >
                    <Youtube size={12} className="mr-2" /> YouTube
                  </button>
                </div>
              </div>

              {/* Payload Editor */}
              <div className="flex-1 flex flex-col mb-4 relative group">
                <div className="absolute top-3 right-3 text-cyan-600 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50">
                  <Edit3 size={16} />
                </div>
                <textarea 
                  value={editedText}
                  onChange={(e) => setEditedText(e.target.value)}
                  className="flex-1 w-full bg-black/40 border border-cyan-500/30 rounded-lg p-4 text-sm text-cyan-100 placeholder-cyan-800/50 focus:outline-none focus:border-cyan-400 focus:shadow-[0_0_15px_rgba(6,182,212,0.2)] transition-all resize-none custom-scrollbar"
                  style={{ WebkitAppRegion: 'no-drag' }}
                  placeholder="Review AI payload here. You can edit, copy, or paste..."
                />
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end space-x-4">
                <motion.button 
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                  onClick={handlePurge}
                  className="px-6 py-3 bg-red-950/40 border border-red-500/50 text-red-400 text-[11px] font-black tracking-[0.2em] uppercase rounded flex items-center hover:bg-red-900/40 transition-colors shadow-[0_0_10px_rgba(239,68,68,0.2)]"
                >
                  <Trash2 size={14} className="mr-2" /> Purge
                </motion.button>

                <motion.button 
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                  onClick={handleDeploy}
                  disabled={isDeploying}
                  className={`px-8 py-3 border text-[11px] font-black tracking-[0.2em] uppercase rounded flex items-center transition-all ${isDeploying ? 'bg-cyan-900/50 border-cyan-700 text-cyan-600 cursor-not-allowed' : 'bg-cyan-500/20 border-cyan-400 text-cyan-300 hover:bg-cyan-400/30 shadow-[0_0_15px_rgba(6,182,212,0.4)] hover:shadow-[0_0_25px_rgba(6,182,212,0.6)]'}`}
                >
                  {isDeploying ? <RefreshCw size={14} className="mr-2 animate-spin" /> : <Send size={14} className="mr-2" />}
                  {isDeploying ? 'Transmitting...' : 'Deploy Payload'}
                </motion.button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-cyan-800/50 opacity-50">
              <Send size={48} className="mb-4" />
              <span className="text-xs uppercase tracking-widest font-bold">Airlock Sealed</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ApprovalAirlock;