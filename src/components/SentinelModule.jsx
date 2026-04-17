import React from 'react';
import { Shield, Activity, Cpu, HardDrive, Zap, Gauge, Monitor, Server } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const SentinelModule = () => {
  const { desktopStats, telemetry } = useNexus();

  // Helper for percentage colors
  const getStatusColor = (val) => {
    if (val > 80) return 'text-red-500';
    if (val > 50) return 'text-amber-400';
    return 'text-cyan-400';
  };

  const getBarColor = (val) => {
    if (val > 80) return 'bg-red-500';
    if (val > 50) return 'bg-amber-400';
    return 'bg-cyan-500';
  };

  return (
    <div className="flex flex-col h-full p-8 text-cyan-500 font-mono bg-black/40 backdrop-blur-sm relative overflow-hidden animate-in fade-in duration-500">
        
        {/* GRID BACKGROUND */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,255,255,0.02)_1px,transparent_1px)] bg-[length:40px_40px] pointer-events-none"></div>

        {/* HEADER: REBRANDED TO SYSTEM SECURITY */}
        <div className="flex items-center justify-between mb-10 border-b border-cyan-900/50 pb-6 relative z-10">
            <div className="flex items-center gap-4">
                <div className="p-2 rounded-full bg-cyan-500/10 shadow-[0_0_20px_rgba(6,182,212,0.2)]">
                    <Shield size={32} className="text-cyan-400" />
                </div>
                <div>
                    <div className="text-3xl font-black tracking-[0.2em] text-cyan-100 uppercase">Sentinel</div>
                    <div className="text-xs text-cyan-600 tracking-[0.4em] mt-1">Hardware Security & Resource Monitor</div>
                </div>
            </div>
            
            <div className="flex flex-col items-end">
                <div className="flex items-center gap-2 mb-1">
                    <Activity size={14} className="text-cyan-400 animate-pulse" />
                    <span className="text-xs font-bold tracking-widest uppercase">System Pulse</span>
                </div>
                <div className="text-[10px] text-cyan-700 uppercase tracking-tighter">Real-Time Telemetry Active</div>
            </div>
        </div>

        {/* RESOURCE MATRIX GRID */}
        <div className="flex-1 relative z-10 grid grid-cols-12 gap-6">
            
            {/* LEFT COLUMN: PRIMARY METRICS */}
            <div className="col-span-12 lg:col-span-8 grid grid-cols-2 gap-6">
                
                {/* CPU MONITOR */}
                <div className="bg-cyan-950/10 border border-cyan-900/40 p-6 rounded-sm relative overflow-hidden group">
                    <div className="flex justify-between items-start mb-4">
                        <Cpu size={24} className="text-cyan-400" />
                        <div className={`text-2xl font-black ${getStatusColor(telemetry.cpu)}`}>{telemetry.cpu}%</div>
                    </div>
                    <div className="text-xs font-bold text-cyan-700 mb-2 tracking-widest uppercase">Processor Load</div>
                    <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                        <div className={`h-full transition-all duration-1000 ${getBarColor(telemetry.cpu)}`} style={{ width: `${telemetry.cpu}%` }}></div>
                    </div>
                </div>

                {/* RAM MONITOR */}
                <div className="bg-cyan-950/10 border border-cyan-900/40 p-6 rounded-sm relative overflow-hidden group">
                    <div className="flex justify-between items-start mb-4">
                        <Server size={24} className="text-cyan-400" />
                        <div className={`text-2xl font-black ${getStatusColor(telemetry.ramUsage)}`}>{telemetry.ramUsage}%</div>
                    </div>
                    <div className="text-xs font-bold text-cyan-700 mb-2 tracking-widest uppercase">Memory Allocation</div>
                    <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                        <div className={`h-full transition-all duration-1000 ${getBarColor(telemetry.ramUsage)}`} style={{ width: `${telemetry.ramUsage}%` }}></div>
                    </div>
                </div>

                {/* GPU MONITOR (Pulls from DesktopStats if available) */}
                <div className="bg-cyan-950/10 border border-cyan-900/40 p-6 rounded-sm relative overflow-hidden group">
                    <div className="flex justify-between items-start mb-4">
                        <Monitor size={24} className="text-cyan-400" />
                        <div className="text-2xl font-black text-cyan-400">
                            {desktopStats?.gpu?.usage || 0}%
                        </div>
                    </div>
                    <div className="text-xs font-bold text-cyan-700 mb-2 tracking-widest uppercase">Graphics Core Load</div>
                    <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                        <div className="h-full bg-cyan-500 transition-all duration-1000" style={{ width: `${desktopStats?.gpu?.usage || 0}%` }}></div>
                    </div>
                    <div className="mt-2 text-[9px] text-cyan-800 truncate uppercase tracking-tighter">
                        Device: {desktopStats?.gpu?.model || "Standard Controller"}
                    </div>
                </div>

                {/* STORAGE MONITOR */}
                <div className="bg-cyan-950/10 border border-cyan-900/40 p-6 rounded-sm relative overflow-hidden group">
                    <div className="flex justify-between items-start mb-4">
                        <HardDrive size={24} className="text-cyan-400" />
                        <div className="text-xs text-cyan-400 font-bold uppercase mt-1">Capacity Log</div>
                    </div>
                    <div className="text-xs font-bold text-cyan-700 mb-2 tracking-widest uppercase">Free Space: {telemetry.storageFree}</div>
                    <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                        <div className="h-full bg-cyan-600" style={{ width: '65%' }}></div>
                    </div>
                </div>
            </div>

            {/* RIGHT COLUMN: SYSTEM HEALTH & POWER */}
            <div className="col-span-12 lg:col-span-4 space-y-6">
                
                {/* POWER STATUS */}
                <div className="bg-cyan-900/10 border border-cyan-900/30 p-6 border-l-4 border-l-cyan-500">
                    <div className="flex items-center gap-3 mb-6">
                        <Zap size={20} className="text-cyan-400" />
                        <span className="font-black tracking-widest uppercase">Power Registry</span>
                    </div>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-cyan-700 uppercase">Current Battery</span>
                        <span className="text-sm font-bold text-cyan-100">
                            {desktopStats?.battery?.percent || 100}%
                        </span>
                    </div>
                    <div className="w-full h-3 bg-gray-800 rounded-sm border border-cyan-900/50 p-0.5 mb-4">
                        <div 
                            className="h-full bg-gradient-to-r from-cyan-600 to-cyan-400"
                            style={{ width: `${desktopStats?.battery?.percent || 100}%` }}
                        />
                    </div>
                    <div className="text-[10px] text-cyan-800 flex justify-between uppercase">
                        <span>Source: {desktopStats?.battery?.isCharging ? 'Charging' : 'Internal'}</span>
                        <span>Health: Optimal</span>
                    </div>
                </div>

                {/* SYSTEM SPECIFICATION OVERVIEW */}
                <div className="bg-black/40 border border-cyan-900/20 p-4">
                    <div className="flex items-center gap-2 border-b border-cyan-900/50 pb-2 mb-4">
                        <Gauge size={16} />
                        <span className="font-bold tracking-widest text-xs uppercase">Terminal Info</span>
                    </div>
                    <div className="space-y-3">
                        <div className="flex justify-between text-[10px]">
                            <span className="text-cyan-800 uppercase">Model:</span>
                            <span className="text-cyan-300 truncate w-32 text-right uppercase">{telemetry.model}</span>
                        </div>
                        <div className="flex justify-between text-[10px]">
                            <span className="text-cyan-800 uppercase">Platform:</span>
                            <span className="text-cyan-300 uppercase">{telemetry.os}</span>
                        </div>
                        <div className="flex justify-between text-[10px]">
                            <span className="text-cyan-800 uppercase">Uplink:</span>
                            <span className="text-green-500 uppercase">{telemetry.networkType}</span>
                        </div>
                    </div>
                </div>
            </div>

        </div>

        {/* SECURITY STATUS FOOTER */}
        <div className="mt-auto pt-6 border-t border-cyan-900/30 relative z-10 flex justify-between items-center text-[10px]">
            <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></div>
                <span className="text-cyan-800 uppercase tracking-widest">Environment Shield: Operational</span>
            </div>
            <div className="text-cyan-900 font-mono italic">
                NEXUS_SENTINEL_V4.0_STABLE
            </div>
        </div>
    </div>
  );
};

export default SentinelModule;