import React, { useState, useEffect } from 'react';
import { X, Target, Code, Terminal, ExternalLink, Copy, CheckCircle2, ShieldAlert, Send, Radar, MessageSquare, Trash2, Box, FileText, Lock } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const BountyHunterModule = ({ onClose }) => {
  // ⚡ ADDED switchSettingsTab to extraction
  const { speak, isLiveConnected, geminiKey, isProUser, switchSettingsTab } = useNexus();
  const [bounties, setBounties] = useState([]);
  const [isScanning, setIsScanning] = useState(false);
  const [networkFilter, setNetworkFilter] = useState('ALL');
  const [copiedId, setCopiedId] = useState(null);
  const [terminalLogs, setTerminalLogs] = useState(["[SYSTEM] Bounty Hunter initialized. Reading thermal cache..."]);

  // ⚡ COMMS PROTOCOL STATE
  const [activeCommsId, setActiveCommsId] = useState(null);
  const [commsInput, setCommsInput] = useState("");
  const [commsOutput, setCommsOutput] = useState("");
  const [isCommsLoading, setIsCommsLoading] = useState(false);

  const handleCommsSubmit = async (bounty) => {
      if (!commsInput.trim()) return;
      setIsCommsLoading(true);
      
      if (window.require) {
          const { ipcRenderer } = window.require('electron');
          try {
              const result = await ipcRenderer.invoke('draft-maintainer-reply', { bounty, maintainerMessage: commsInput, geminiKey });
              if (result.success) {
                  setCommsOutput(result.reply);
              } else {
                  setCommsOutput(`[ERROR] ${result.error}`);
              }
          } catch (error) {
              setCommsOutput(`[SYSTEM FRACTURE] Neural link failed.`);
          }
      }
      setIsCommsLoading(false);
  };

  // ⚡ 1. LOAD THERMAL CACHE ON MOUNT (NO AUTO-SCAN)
  useEffect(() => {
    let isMounted = true;
    
    const loadCache = async () => {
      if (window.require) {
        const { ipcRenderer } = window.require('electron');
        
        const handleLog = (event, msg) => {
            setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
        };
        ipcRenderer.on('bounty-hunter-log', handleLog);
        
        try {
            const result = await ipcRenderer.invoke('read-bounty-cache');
            if (result.success && result.bounties && isMounted) {
                setBounties(result.bounties);
                setTerminalLogs(prev => [...prev, `[SYSTEM] Loaded ${result.bounties.length} cached targets.`]);
            }
        } catch (error) {
            console.error("[CACHE_LOAD_ERROR]", error);
        }
        
        return () => {
            ipcRenderer.removeListener('bounty-hunter-log', handleLog);
        };
      }
    };

    loadCache();
    return () => { isMounted = false; };
  }, []);

  // ⚡ 2. MANUAL SWARM DEPLOYMENT (HYBRID COMPUTE)
  const deploySwarm = async () => {
      if (!geminiKey) {
          setTerminalLogs(prev => [...prev, `[ERROR] Gemini API Key missing. Add it to Identity Settings.`]);
          return;
      }

      setIsScanning(true);
      setTerminalLogs(prev => [...prev, `[SYSTEM] Initiating manual Swarm scan...`]);

      if (window.require) {
          const { ipcRenderer } = window.require('electron');
          try {
              const result = await ipcRenderer.invoke('force-bounty-scan', { geminiKey, networkFilter });
              
              if (result.success) {
                  const cacheResult = await ipcRenderer.invoke('read-bounty-cache');
                  if (cacheResult.success && cacheResult.bounties) {
                      setBounties(cacheResult.bounties);
                      if (typeof speak === 'function' && !isLiveConnected) {
                          speak(`Commander, the swarm has returned. ${cacheResult.bounties.length} live bounties have been secured and processed by Gemini.`);
                      }
                  }
              }
          } catch (error) {
              console.error("[SWARM_UPLINK_FRACTURE]", error);
          }
      }
      setIsScanning(false);
  };

  const handleCopyCode = (id, code) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleOpenPlatform = (url) => {
    if (window.require) {
      window.require('electron').shell.openExternal(url);
    }
  };

  const handleDeploy = async (bounty) => {
    if (window.require) {
      const { ipcRenderer } = window.require('electron');
      setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] [SYSTEM] Initiating Auto-Deploy Protocol for ${bounty.id}...`]);
      
      const githubToken = localStorage.getItem('nexus_github_token') || "";
      
      try {
        const result = await ipcRenderer.invoke('deploy-bounty-pr', { bounty, githubToken });
        if (result.success) {
          setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] [SUCCESS] Pull Request deployed successfully. Awaiting payout.`]);
        } else {
          setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] [ERROR] Deployment failed: ${result.error}`]);
        }
      } catch (error) {
        setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] [ERROR] System fracture during deployment.`]);
      }
    }
  };

  const getPlatformColors = (platform) => {
      const p = platform?.toLowerCase() || '';
      if (p.includes('github')) return 'text-cyan-400 bg-cyan-900/20 border-cyan-800/50';
      if (p.includes('upwork') || p.includes('freelancer')) return 'text-green-400 bg-green-900/20 border-green-800/50';
      if (p.includes('web3') || p.includes('crypto')) return 'text-yellow-400 bg-yellow-900/20 border-yellow-800/50';
      if (p.includes('saas') || p.includes('asset')) return 'text-pink-400 bg-pink-900/20 border-pink-800/50';
      if (p.includes('bug') || p.includes('hackerone')) return 'text-red-400 bg-red-900/20 border-red-800/50';
      return 'text-purple-400 bg-purple-900/20 border-purple-800/50';
  };

  const getDeployLabels = (platform) => {
      const p = platform?.toLowerCase() || '';
      if (p.includes('saas') || p.includes('asset')) return { label: 'Forge Asset', icon: Box };
      if (p.includes('upwork') || p.includes('freelancer')) return { label: 'Save Proposal', icon: FileText };
      if (p.includes('bug') || p.includes('hackerone')) return { label: 'Save Report', icon: ShieldAlert };
      return { label: 'Deploy PR', icon: Send };
  };

  return (
    <div className="flex h-screen w-screen bg-zinc-950 text-zinc-100 overflow-hidden font-sans relative z-[200]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-blue-900/10 via-zinc-950 to-zinc-950 pointer-events-none"></div>

      <button onClick={onClose} className="absolute top-4 right-4 z-50 text-zinc-400 hover:text-white bg-zinc-900/80 p-2 rounded-md border border-zinc-800 hover:bg-red-500/20 hover:border-red-500/50 transition-all shadow-sm">
        <X size={20} />
      </button>

      <div className="flex-1 flex flex-col h-full relative z-10 p-8">
        
        {!isProUser ? (
            <div className="flex flex-col items-center justify-center h-full space-y-6">
                <div className="relative">
                    {/* ⚡ Updated to the Amber Pro Aesthetic */}
                    <div className="absolute inset-0 bg-amber-500/20 blur-3xl rounded-full"></div>
                    <Lock size={64} className="text-amber-500 relative z-10 drop-shadow-[0_0_15px_rgba(245,158,11,0.5)]" />
                </div>
                <div className="text-center space-y-3">
                    <h2 className="text-3xl font-bold uppercase tracking-widest text-zinc-100">Restricted Sector</h2>
                    <p className="text-zinc-400 font-medium tracking-wide text-sm max-w-md mx-auto leading-relaxed">
                        The Hunter Bounty Matrix requires an active <span className="text-amber-500 font-bold">Nexus Pro</span> uplink. 
                        Please upgrade your clearance level to deploy the autonomous Swarm.
                    </p>
                </div>
                {/* ⚡ Routed Button */}
                <button 
                    onClick={() => {
                        if (switchSettingsTab) switchSettingsTab('PRO');
                    }}
                    className="mt-6 bg-amber-500/10 border border-amber-500/50 hover:bg-amber-500 hover:text-black text-amber-500 px-8 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase transition-all shadow-[0_0_15px_rgba(245,158,11,0.2)]"
                >
                    Upgrade via Settings
                </button>
            </div>
        ) : (
            <>
                <div className="border-b border-zinc-800 pb-6 mb-6">
                  <div className="flex justify-between items-end">
                    <div>
                      <h1 className="text-3xl font-bold text-white mb-2 flex items-center gap-3 tracking-wide">
                        <Target className="text-cyan-500" size={32} />
                        Bounty Hunter Matrix
                      </h1>
                      <p className="text-[14px] font-medium text-zinc-400">
                        Hybrid Architecture: Local Swarm OSINT + Gemini Production Code Generator
                      </p>
                    </div>
                    
                    <div className="flex items-center gap-3">
                      <select 
                          value={networkFilter}
                          onChange={(e) => setNetworkFilter(e.target.value)}
                          className="bg-zinc-900 border border-zinc-800 text-zinc-300 text-[11px] font-bold uppercase tracking-wider px-3 py-2 rounded-md outline-none focus:border-cyan-500 transition-colors"
                      >
                          <option value="ALL">Omni-Net (All Targets)</option>
                          <option value="GITHUB">GitHub Bounties</option>
                          <option value="UPWORK">Freelance Contracts</option>
                          <option value="WEB3">Web3 & Crypto (DeFi)</option>
                          <option value="SAAS">Micro-SaaS Forge</option>
                          <option value="BUG_BOUNTY">Zero-Day / Bug Bounties</option>
                      </select>

                      <button 
                        onClick={() => { setBounties([]); setTerminalLogs(prev => [...prev, "[SYSTEM] Visual matrix purged. Ready for fresh deployment."]); }}
                        className="flex items-center gap-2 px-3 py-2 bg-zinc-900 hover:bg-red-900/50 border border-zinc-800 hover:border-red-500/50 text-zinc-400 hover:text-red-400 font-bold uppercase tracking-wider text-[11px] rounded-md transition-all"
                        title="Clear Matrix"
                      >
                        <Trash2 size={16} />
                      </button>

                      <button 
                        onClick={deploySwarm}
                        disabled={isScanning}
                        className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:bg-cyan-900 disabled:text-cyan-700 text-white font-bold uppercase tracking-wider text-[11px] rounded-md transition-all shadow-[0_0_10px_rgba(6,182,212,0.2)]"
                      >
                        <Radar size={16} className={isScanning ? "animate-spin" : ""} />
                        {isScanning ? "Scanning Matrix..." : "Deploy Swarm Scan"}
                      </button>
                      
                      <div className="flex items-center gap-3 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-md">
                        <Terminal size={16} className={isScanning ? "text-cyan-500 animate-pulse" : "text-zinc-500"} />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                          {isScanning ? "Active" : "Standby"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-black/80 border border-cyan-500/30 rounded-md h-32 overflow-y-auto font-mono text-[10px] text-cyan-400 p-3 mb-6 shadow-inner select-text cursor-text">
                    {terminalLogs.map((log, index) => (
                        <div key={index} className="opacity-80 hover:opacity-100">{log}</div>
                    ))}
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-6 pb-20">
                  {bounties.map((bounty) => (
                    <div key={bounty.id} className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-6 hover:border-cyan-500/30 transition-colors shadow-sm">
                      <div className="flex justify-between items-start mb-4">
                        <div>
                          <div className="flex items-center gap-2 mb-2">
                            <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border ${getPlatformColors(bounty.platform)}`}>
                              {bounty.platform}
                            </span>
                            <span className="text-[10px] uppercase font-bold tracking-wider text-green-400 bg-green-900/20 px-2 py-0.5 rounded border border-green-800/50">
                              REWARD: {bounty.reward}
                            </span>
                          </div>
                          <h2 className="text-lg font-semibold text-zinc-100">{bounty.title}</h2>
                        </div>
                        <button 
                          onClick={() => handleOpenPlatform(bounty.url)}
                          className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded border border-zinc-700 transition-colors flex items-center gap-2"
                        >
                          <ExternalLink size={14} />
                          <span className="text-[11px] font-bold uppercase tracking-wider">Inspect Source</span>
                        </button>
                      </div>

                      <div className="bg-zinc-950 border border-zinc-800 rounded-md overflow-hidden">
                        <div className="bg-zinc-900 px-4 py-2 border-b border-zinc-800 flex justify-between items-center">
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Code size={14} />
                            <span className="text-[11px] uppercase font-bold tracking-wider">Gemini Drafted Solution</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <button 
                              onClick={() => handleCopyCode(bounty.id, bounty.draftedCode)}
                              className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-wider text-blue-400 hover:text-white transition-colors"
                            >
                              {copiedId === bounty.id ? <CheckCircle2 size={12} className="text-green-500" /> : <Copy size={12} />}
                              {copiedId === bounty.id ? 'Copied to Clipboard' : 'Copy Payload'}
                            </button>

                            <button 
                              onClick={() => setActiveCommsId(activeCommsId === bounty.id ? null : bounty.id)}
                              className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-wider text-purple-400 bg-purple-500/10 border border-purple-500/30 px-3 py-1 rounded hover:bg-purple-500/20 hover:text-white transition-all shadow-[0_0_10px_rgba(168,85,247,0.1)]"
                            >
                              <MessageSquare size={12} />
                              Negotiate
                            </button>

                            <button 
                              onClick={() => handleDeploy(bounty)}
                              className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-wider text-green-400 bg-green-500/10 border border-green-500/30 px-3 py-1 rounded hover:bg-green-500/20 hover:text-white transition-all shadow-[0_0_10px_rgba(34,197,94,0.1)]"
                            >
                              {React.createElement(getDeployLabels(bounty.platform).icon, { size: 12 })}
                              {getDeployLabels(bounty.platform).label}
                            </button>
                          </div>
                        </div>
                        <pre className="p-4 text-[13px] text-zinc-300 font-mono overflow-x-auto whitespace-pre-wrap select-text cursor-text">
                          {bounty.draftedCode}
                        </pre>

                        {activeCommsId === bounty.id && (
                            <div className="mx-4 mb-4 mt-2 bg-zinc-950 border border-purple-500/30 rounded-md p-4 animate-in fade-in slide-in-from-top-2">
                                <div className="flex items-center gap-2 mb-3 text-purple-400">
                                    <MessageSquare size={14} />
                                    <span className="text-[11px] uppercase font-bold tracking-wider">Maintainer Comms Protocol</span>
                                </div>
                                <textarea 
                                    value={commsInput}
                                    onChange={(e) => setCommsInput(e.target.value)}
                                    placeholder="Paste the GitHub maintainer's comment or critique here..."
                                    className="w-full bg-black border border-zinc-800 rounded p-3 text-[12px] text-zinc-300 outline-none focus:border-purple-500 transition-colors resize-none h-20 mb-3 custom-scrollbar"
                                />
                                <div className="flex justify-between items-center">
                                    <button 
                                        onClick={() => handleCommsSubmit(bounty)}
                                        disabled={isCommsLoading || !commsInput.trim()}
                                        className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 disabled:bg-purple-900 text-white text-[10px] font-bold uppercase tracking-wider rounded transition-colors"
                                    >
                                        {isCommsLoading ? "Architecting Response..." : "Draft Reply"}
                                    </button>
                                </div>
                                
                                {commsOutput && (
                                    <div className="mt-4 p-3 bg-zinc-900 border border-zinc-700 rounded text-[12px] text-zinc-300 font-mono whitespace-pre-wrap select-text cursor-text relative">
                                        <div className="absolute top-2 right-2">
                                            <button onClick={() => navigator.clipboard.writeText(commsOutput)} className="text-zinc-500 hover:text-white transition-colors">
                                                <Copy size={14} />
                                            </button>
                                        </div>
                                        {commsOutput}
                                    </div>
                                )}
                            </div>
                        )}
                      </div>

                      <div className="mt-4 flex items-center gap-2 text-zinc-500 bg-black/20 p-3 rounded border border-zinc-800/50">
                         <ShieldAlert size={14} className="text-yellow-500/70" />
                         <span className="text-[11px] uppercase tracking-wider">Human Actuator Required: Review code before submitting to target platform.</span>
                      </div>
                    </div>
                  ))}
                </div>
            </>
        )}
      </div>
    </div>
  );
};

export default BountyHunterModule;