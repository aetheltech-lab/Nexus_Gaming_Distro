import React, { useEffect, useState } from 'react';
import { useNexus } from '../context/NexusContext';

const TelemetryWindow = () => {
    const { apiUsage, dailyLimit, setDailyLimit, usagePercentage } = useNexus();
    const [ipcRenderer, setIpcRenderer] = useState(null);

    useEffect(() => {
        if (window.require) {
            setIpcRenderer(window.require('electron').ipcRenderer);
        }
    }, []);

    const handleMinimize = () => ipcRenderer?.send('minimize-telemetry');
    const handleMaximize = () => ipcRenderer?.send('maximize-telemetry');
    const handleClose = () => ipcRenderer?.send('close-telemetry');

    const handleManualLimitChange = (e) => {
        const val = parseInt(e.target.value) || 0;
        setDailyLimit(val);
        localStorage.setItem('nexus_daily_limit', val);
    };

    let barColor = 'bg-cyan-400 shadow-[0_0_15px_cyan]';
    if (usagePercentage >= 90) {
        barColor = 'bg-red-500 shadow-[0_0_15px_red]';
    } else if (usagePercentage >= 80) {
        barColor = 'bg-purple-500 shadow-[0_0_15px_purple]';
    }

    return (
        <div className="w-screen h-screen bg-black/80 backdrop-blur-md border border-cyan-500/30 flex flex-col font-mono text-cyan-500 overflow-hidden rounded-lg shadow-[0_0_40px_rgba(0,0,0,0.8)]">
            
            <div className="h-10 bg-cyan-950/80 border-b border-cyan-500/40 flex items-center justify-between px-4 select-none" style={{ WebkitAppRegion: 'drag' }}>
                <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full animate-pulse ${usagePercentage >= 90 ? 'bg-red-500 shadow-[0_0_8px_red]' : usagePercentage >= 80 ? 'bg-purple-500 shadow-[0_0_8px_purple]' : 'bg-cyan-400 shadow-[0_0_8px_cyan]'}`}></div>
                    <span className="text-xs font-bold tracking-[0.2em] uppercase text-cyan-50">ITT // Internal Telemetry</span>
                </div>
                <div className="flex gap-4 text-cyan-400" style={{ WebkitAppRegion: 'no-drag' }}>
                    <button onClick={handleMinimize} className="hover:text-white transition-colors text-lg leading-none mt-[-4px]">—</button>
                    <button onClick={handleMaximize} className="hover:text-white transition-colors text-lg leading-none mt-[-2px]">□</button>
                    <button onClick={handleClose} className="hover:text-red-500 transition-colors text-lg leading-none">✕</button>
                </div>
            </div>

            <div className="flex-1 p-6 overflow-y-auto scrollbar-hide">
                
                <div className="mb-8 p-5 bg-cyan-950/30 border border-cyan-500/30 rounded-lg shadow-inner">
                    <div className="flex justify-between items-center text-[10px] uppercase tracking-[0.3em] font-bold mb-3">
                        <span className="text-cyan-300">Live API Quota Tracker (Main Audio)</span>
                        <span className={`text-lg ${usagePercentage >= 80 ? 'text-red-400' : 'text-cyan-400'}`}>
                            {apiUsage} / {dailyLimit} RPD
                        </span>
                    </div>
                    
                    <div className="w-full h-2 bg-black rounded-full overflow-hidden border border-cyan-900/50">
                        <div className={`h-full transition-all duration-700 ease-out ${barColor}`} style={{ width: `${Math.min(usagePercentage, 100)}%` }} />
                    </div>
                    
                    {usagePercentage >= 80 && (
                        <div className="mt-3 text-xs text-red-400 tracking-widest uppercase animate-pulse">
                            ⚠️ Warning: Approaching Rate Limit Threshold
                        </div>
                    )}
                </div>

                <div className="mb-2 flex items-center gap-2 border-b border-cyan-900/50 pb-2">
                    <span className="text-xs font-bold tracking-[0.2em] uppercase text-cyan-600">Active Nexus Neural Matrix</span>
                </div>
                
                <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-4 gap-4 text-[9px] text-cyan-700 tracking-widest uppercase px-3 py-1">
                        <div className="col-span-2">Model Designation</div>
                        <div>RPM (Min)</div>
                        <div>RPD (Day)</div>
                    </div>
                    
                    <div className="grid grid-cols-4 gap-4 items-center bg-cyan-950/20 p-3 border border-cyan-400/50 shadow-[0_0_10px_rgba(6,182,212,0.1)] transition-all rounded">
                        <div className="col-span-2 text-cyan-50 font-bold flex flex-col">
                            <span>Gemini 3.1 Flash Live</span>
                            <span className="text-[9px] text-cyan-600 font-normal tracking-wider mt-1">Core Voice / Audio Bridge</span>
                        </div>
                        <div className="text-cyan-400">15</div>
                        <div className="text-cyan-400 flex items-center">
                            <input 
                                type="number" 
                                value={dailyLimit} 
                                onChange={handleManualLimitChange}
                                className="w-16 bg-black border border-cyan-500/50 text-cyan-400 text-center rounded px-1 outline-none focus:border-cyan-300 shadow-inner"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-4 gap-4 items-center bg-cyan-950/10 p-3 border border-cyan-900/30 hover:bg-cyan-900/40 transition-all rounded cursor-default">
                        <div className="col-span-2 text-cyan-200 flex flex-col">
                            <span className="font-bold">Gemini Embedding 2</span>
                            <span className="text-[9px] text-cyan-700 tracking-wider mt-1">MemPalace / Vector Vault</span>
                        </div>
                        <div className="text-cyan-600">100</div>
                        <div className="text-cyan-600">1,000</div>
                    </div>
                    
                    <div className="grid grid-cols-4 gap-4 items-center bg-cyan-950/10 p-3 border border-cyan-900/30 hover:bg-cyan-900/40 transition-all rounded cursor-default">
                        <div className="col-span-2 text-cyan-200 flex flex-col">
                            <span className="font-bold">Gemini 3.7 / 3.5 Flash</span>
                            <span className="text-[9px] text-cyan-700 tracking-wider mt-1">Vision Agent Fallback Matrix</span>
                        </div>
                        <div className="text-cyan-600">5</div>
                        <div className="text-cyan-600">20</div>
                    </div>

                    <div className="grid grid-cols-4 gap-4 items-center bg-cyan-950/10 p-3 border border-cyan-900/30 hover:bg-cyan-900/40 transition-all rounded cursor-default">
                        <div className="col-span-2 text-cyan-200 flex flex-col">
                            <span className="font-bold">Gemini 2.5 Flash</span>
                            <span className="text-[9px] text-cyan-700 tracking-wider mt-1">Proactive Heartbeat / Subconscious</span>
                        </div>
                        <div className="text-cyan-600">15</div>
                        <div className="text-cyan-600">500</div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TelemetryWindow;