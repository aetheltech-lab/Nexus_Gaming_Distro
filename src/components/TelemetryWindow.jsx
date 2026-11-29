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
        const val = Math.max(1, parseInt(e.target.value, 10) || 1);
        setDailyLimit(val);
    };

    let barColor = 'bg-blue-500 shadow-sm';
    if (usagePercentage >= 90) {
        barColor = 'bg-red-500 shadow-sm';
    } else if (usagePercentage >= 80) {
        barColor = 'bg-amber-500 shadow-sm';
    }

    return (
        <div className="w-screen h-screen bg-zinc-950 border border-zinc-800 flex flex-col font-sans text-zinc-300 overflow-hidden rounded-xl shadow-2xl">
            
            <div className="h-12 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between px-5 select-none" style={{ WebkitAppRegion: 'drag' }}>
                <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full animate-pulse ${usagePercentage >= 90 ? 'bg-red-500' : usagePercentage >= 80 ? 'bg-amber-500' : 'bg-blue-500'}`}></div>
                    <span className="text-[12px] font-bold tracking-wider uppercase text-zinc-100">ITT // Internal Telemetry</span>
                </div>
                <div className="flex gap-5 text-zinc-500" style={{ WebkitAppRegion: 'no-drag' }}>
                    <button onClick={handleMinimize} className="hover:text-white transition-colors text-lg leading-none mt-[-4px]">—</button>
                    <button onClick={handleMaximize} className="hover:text-white transition-colors text-lg leading-none mt-[-2px]">□</button>
                    <button onClick={handleClose} className="hover:text-red-500 transition-colors text-lg leading-none">✕</button>
                </div>
            </div>

            <div className="flex-1 p-8 overflow-y-auto scrollbar-hide bg-zinc-950">
                
                <div className="mb-10 p-6 bg-zinc-900 border border-zinc-800 rounded-lg shadow-sm">
                    <div className="flex justify-between items-center text-[11px] uppercase tracking-wider font-bold mb-4">
                        <span className="text-zinc-400">Live API Quota Tracker (Main Audio)</span>
                        <span className={`text-[14px] ${usagePercentage >= 80 ? 'text-red-400' : 'text-blue-500'}`}>
                            {apiUsage} / {dailyLimit} RPD
                        </span>
                    </div>
                    
                    <div className="w-full h-2.5 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                        <div className={`h-full transition-all duration-700 ease-out ${barColor}`} style={{ width: `${Math.min(usagePercentage, 100)}%` }} />
                    </div>
                    
                    {usagePercentage >= 80 && (
                        <div className="mt-4 text-[11px] font-bold text-red-500 tracking-wider uppercase animate-pulse">
                            ⚠️ Warning: Approaching Rate Limit Threshold
                        </div>
                    )}
                </div>

                <div className="mb-4 flex items-center gap-2 border-b border-zinc-800 pb-3">
                    <span className="text-[12px] font-bold tracking-wider uppercase text-zinc-500">Active Nexus Neural Matrix</span>
                </div>
                
                <div className="space-y-3 text-[12px]">
                    <div className="grid grid-cols-4 gap-4 text-[10px] text-zinc-500 font-semibold tracking-wider uppercase px-4 py-2">
                        <div className="col-span-2">Model Designation</div>
                        <div>RPM (Min)</div>
                        <div>RPD (Day)</div>
                    </div>
                    
                    <div className="grid grid-cols-4 gap-4 items-center bg-zinc-900 p-4 border border-zinc-700 shadow-sm transition-all rounded-md">
                        <div className="col-span-2 text-zinc-100 font-bold flex flex-col">
                            <span>Gemini Live Audio Bridge</span>
                            <span className="text-[10px] text-zinc-500 font-medium tracking-wider mt-1 uppercase">Core Voice / Audio Bridge</span>
                        </div>
                        <div className="text-zinc-300 font-medium">15</div>
                        <div className="text-zinc-300 flex items-center">
                            <input 
                                type="number" 
                                min="1"
                                value={dailyLimit} 
                                onChange={handleManualLimitChange}
                                className="w-20 bg-zinc-950 border border-zinc-800 text-zinc-100 text-center rounded-md px-2 py-1 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 shadow-sm font-medium transition-all"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-4 gap-4 items-center bg-zinc-900/50 p-4 border border-zinc-800 hover:bg-zinc-900 transition-all rounded-md cursor-default">
                        <div className="col-span-2 text-zinc-300 flex flex-col">
                            <span className="font-bold">Gemini Embedding 001</span>
                            <span className="text-[10px] text-zinc-600 font-medium tracking-wider mt-1 uppercase">MemPalace / Vector Vault</span>
                        </div>
                        <div className="text-zinc-500 font-medium">100</div>
                        <div className="text-zinc-500 font-medium">1,000</div>
                    </div>
                    
                    <div className="grid grid-cols-4 gap-4 items-center bg-zinc-900/50 p-4 border border-zinc-800 hover:bg-zinc-900 transition-all rounded-md cursor-default">
                        <div className="col-span-2 text-zinc-300 flex flex-col">
                            <span className="font-bold">Gemini 2.5 Flash Vision</span>
                            <span className="text-[10px] text-zinc-600 font-medium tracking-wider mt-1 uppercase">Vision Agent Fallback Matrix</span>
                        </div>
                        <div className="text-zinc-500 font-medium">5</div>
                        <div className="text-zinc-500 font-medium">20</div>
                    </div>

                    <div className="grid grid-cols-4 gap-4 items-center bg-zinc-900/50 p-4 border border-zinc-800 hover:bg-zinc-900 transition-all rounded-md cursor-default">
                        <div className="col-span-2 text-zinc-300 flex flex-col">
                            <span className="font-bold">Gemini 2.5 Flash</span>
                            <span className="text-[10px] text-zinc-600 font-medium tracking-wider mt-1 uppercase">Proactive Heartbeat / Subconscious</span>
                        </div>
                        <div className="text-zinc-500 font-medium">15</div>
                        <div className="text-zinc-500 font-medium">500</div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TelemetryWindow;