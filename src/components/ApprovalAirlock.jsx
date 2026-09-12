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
    const interval = setInterval(fetchQueue, 10000);
    return () => clearInterval(interval);
  }, []);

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
    <div className="w-screen h-screen flex flex-col bg-zinc-950 overflow-hidden font-sans text-zinc-100 select-none">
      
      {/* ⚡ CIVIC TITLE BAR */}
      <div 
        className="h-10 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between px-4"
        style={{ WebkitAppRegion: 'drag' }}
      >
        <div className="flex items-center space-x-3 text-zinc-300">
          <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
          <span className="text-[11px] font-semibold tracking-wider uppercase text-zinc-400">Approval Airlock</span>
        </div>
        
        <div className="flex items-center space-x-4" style={{ WebkitAppRegion: 'no-drag' }}>
          <button onClick={() => handleWindowControl('minimize')} className="text-zinc-500 hover:text-zinc-300 transition-colors"><Minus size={14} /></button>
          <button onClick={() => handleWindowControl('maximize')} className="text-zinc-500 hover:text-zinc-300 transition-colors"><Square size={12} /></button>
          <button onClick={() => handleWindowControl('close')} className="text-zinc-500 hover:text-red-500 transition-colors"><X size={16} /></button>
        </div>
      </div>

      {/* ⚡ MAIN CONTENT AREA */}
      <div className="flex-1 flex overflow-hidden bg-zinc-950">
        
        {/* LEFT COLUMN: Queue List */}
        <div className="w-1/3 border-r border-zinc-800 bg-zinc-900/30 flex flex-col">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-zinc-400">Pending Payloads ({queue.length})</span>
            <button onClick={fetchQueue} className={`text-zinc-500 hover:text-zinc-300 transition-transform ${isRefreshing ? 'animate-spin' : ''}`}>
              <RefreshCw size={14} />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2">
            <AnimatePresence>
              {queue.length === 0 ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-4 text-center text-zinc-600 text-[11px] uppercase tracking-wider mt-10 font-medium">
                  Airlock is Empty
                </motion.div>
              ) : (
                queue.map((post, idx) => (
                  <motion.div 
                    key={post.id}
                    initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}
                    onClick={() => setActivePostIndex(idx)}
                    className={`p-3 rounded-md border cursor-pointer transition-all duration-200 ${
                      activePostIndex === idx 
                      ? 'bg-zinc-800 border-zinc-700 shadow-sm' 
                      : 'bg-transparent border-zinc-800/50 hover:bg-zinc-800/50 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold tracking-wide uppercase text-zinc-200 flex items-center">
                        {post.platform === 'instagram' ? <Instagram size={12} className="mr-2 text-pink-500" /> : <Youtube size={12} className="mr-2 text-red-500" />}
                        {post.platform}
                      </span>
                      <span className="text-[10px] text-zinc-500">{new Date(post.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate w-full flex items-center">
                      <ImageIcon size={12} className="mr-2 text-zinc-500 shrink-0" />
                      {post.media_path.split('\\').pop() || "Unknown Media"}
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* RIGHT COLUMN: Editor & Controls */}
        <div className="w-2/3 p-8 flex flex-col relative">
          {activePost ? (
            <>
              {/* Routing Toggle */}
              <div className="mb-6 flex items-center space-x-4">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-zinc-400">Target Bridge:</span>
                <div className="flex bg-zinc-900 border border-zinc-800 rounded-md p-1">
                  <button 
                    onClick={() => setActivePlatform('instagram')}
                    className={`px-4 py-1.5 rounded text-[11px] font-semibold tracking-wider uppercase transition-all flex items-center ${
                      activePlatform === 'instagram' ? 'bg-zinc-800 text-zinc-100 shadow-sm' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <Instagram size={14} className="mr-2" /> Instagram
                  </button>
                  <button 
                    onClick={() => setActivePlatform('youtube')}
                    className={`px-4 py-1.5 rounded text-[11px] font-semibold tracking-wider uppercase transition-all flex items-center ${
                      activePlatform === 'youtube' ? 'bg-zinc-800 text-zinc-100 shadow-sm' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <Youtube size={14} className="mr-2" /> YouTube
                  </button>
                </div>
              </div>

              {/* Payload Editor */}
              <div className="flex-1 flex flex-col mb-6 relative group">
                <div className="absolute top-4 right-4 text-zinc-500 pointer-events-none transition-opacity opacity-50">
                  <Edit3 size={16} />
                </div>
                <textarea 
                  value={editedText}
                  onChange={(e) => setEditedText(e.target.value)}
                  className="flex-1 w-full bg-zinc-900 border border-zinc-800 rounded-lg p-5 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all resize-none custom-scrollbar leading-relaxed"
                  style={{ WebkitAppRegion: 'no-drag' }}
                  placeholder="Review AI payload here. You can edit, copy, or paste..."
                />
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end space-x-4">
                <button 
                  onClick={handlePurge}
                  className="px-6 py-2.5 bg-zinc-900 border border-zinc-800 text-red-400 text-[11px] font-bold tracking-wider uppercase rounded-md flex items-center hover:bg-red-950/30 hover:border-red-900/50 transition-colors"
                >
                  <Trash2 size={14} className="mr-2" /> Purge
                </button>

                <button 
                  onClick={handleDeploy}
                  disabled={isDeploying}
                  className={`px-8 py-2.5 border border-transparent text-[11px] font-bold tracking-wider uppercase rounded-md flex items-center transition-all ${
                    isDeploying 
                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' 
                    : 'bg-blue-600 text-white hover:bg-blue-500 shadow-md'
                  }`}
                >
                  {isDeploying ? <RefreshCw size={14} className="mr-2 animate-spin" /> : <Send size={14} className="mr-2" />}
                  {isDeploying ? 'Transmitting...' : 'Deploy Payload'}
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-zinc-700">
              <Send size={48} className="mb-4 opacity-50" />
              <span className="text-[11px] uppercase tracking-widest font-semibold">Airlock Sealed</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ApprovalAirlock;