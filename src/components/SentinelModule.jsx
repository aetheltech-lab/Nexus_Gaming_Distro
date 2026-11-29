import React from 'react';
import { Shield, Activity, Cpu, HardDrive, Zap, Gauge, Monitor, Server } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import packageInfo from '../../package.json';

const SentinelModule = () => {
  const { desktopStats, telemetry } = useNexus();

  // Helper for percentage colors
  const getStatusColor = (val) => {
    if (val > 80) return 'text-red-500';
    if (val > 50) return 'text-amber-500';
    return 'text-blue-500';
  };

  const getBarColor = (val) => {
    if (val > 80) return 'bg-red-500';
    if (val > 50) return 'bg-amber-500';
    return 'bg-blue-600';
  };

  return (
    <div className="flex flex-col h-full p-8 text-zinc-300 font-sans bg-zinc-950 relative overflow-hidden animate-in fade-in duration-500">
        
        {/* CIVIC HEADER */}
        <div className="flex items-center justify-between mb-8 border-b border-zinc-800 pb-6 relative z-10">
            <div className="flex items-center gap-4">
                <div className="p-3 rounded-md bg-blue-500/10 border border-blue-500/20">
                    <Shield size={28} className="text-blue-500" />
                </div>
                <div>
                    <div className="text-2xl font-bold tracking-wider text-zinc-100 uppercase">Sentinel</div>
                    <div className="text-[11px] font-semibold text-zinc-500 tracking-widest uppercase mt-1">Hardware Security & Resource Monitor</div>
                </div>
            </div>
            
            <div className="flex flex-col items-end">
                <div className="flex items-center gap-2 mb-1.5">
                    <Activity size={16} className="text-blue-500 animate-pulse" />
                    <span className="text-[12px] font-bold tracking-wider uppercase text-zinc-300">System Pulse</span>
                </div>
                <div className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider">Real-Time Telemetry Active</div>
            </div>
        </div>

        {/* RESOURCE MATRIX GRID */}
        <div className="flex-1 relative z-10 grid grid-cols-12 gap-6">
            
            {/* LEFT COLUMN: PRIMARY METRICS */}
            <div className="col-span-12 lg:col-span-8 grid grid-cols-2 gap-6">
                
                {/* CPU MONITOR */}
                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-lg relative overflow-hidden group shadow-sm">
                    <div className="flex justify-between items-start mb-5">
                        <Cpu size={24} className="text-zinc-500 group-hover:text-zinc-400 transition-colors" />
                        <div className={`text-3xl font-bold tracking-tight ${getStatusColor(telemetry.cpu)}`}>{telemetry.cpu}%</div>
                    </div>
                    <div className="text-[11px] font-bold text-zinc-400 mb-3 tracking-widest uppercase">Processor Load</div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className={`h-full transition-all duration-1000 ${getBarColor(telemetry.cpu)}`} style={{ width: `${telemetry.cpu}%` }}></div>
                    </div>
                </div>

                {/* RAM MONITOR */}
                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-lg relative overflow-hidden group shadow-sm">
                    <div className="flex justify-between items-start mb-5">
                        <Server size={24} className="text-zinc-500 group-hover:text-zinc-400 transition-colors" />
                        <div className={`text-3xl font-bold tracking-tight ${getStatusColor(telemetry.ramUsage)}`}>{telemetry.ramUsage}%</div>
                    </div>
                    <div className="text-[11px] font-bold text-zinc-400 mb-3 tracking-widest uppercase">Memory Allocation</div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className={`h-full transition-all duration-1000 ${getBarColor(telemetry.ramUsage)}`} style={{ width: `${telemetry.ramUsage}%` }}></div>
                    </div>
                </div>

                {/* GPU MONITOR (Pulls from DesktopStats if available) */}
                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-lg relative overflow-hidden group shadow-sm">
                    <div className="flex justify-between items-start mb-5">
                        <Monitor size={24} className="text-zinc-500 group-hover:text-zinc-400 transition-colors" />
                        <div className="text-3xl font-bold tracking-tight text-blue-500">
                            {desktopStats?.gpu?.usage || 0}%
                        </div>
                    </div>
                    <div className="text-[11px] font-bold text-zinc-400 mb-3 tracking-widest uppercase">Graphics Core Load</div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-600 transition-all duration-1000" style={{ width: `${desktopStats?.gpu?.usage || 0}%` }}></div>
                    </div>
                    <div className="mt-3 text-[10px] font-medium text-zinc-500 truncate uppercase tracking-wider">
                        Device: {desktopStats?.gpu?.model || "Standard Controller"}
                    </div>
                </div>

                {/* STORAGE MONITOR */}
                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-lg relative overflow-hidden group shadow-sm">
                    <div className="flex justify-between items-start mb-5">
                        <HardDrive size={24} className="text-zinc-500 group-hover:text-zinc-400 transition-colors" />
                        <div className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider mt-1">Capacity Log</div>
                    </div>
                    <div className="text-[11px] font-bold text-zinc-400 mb-3 tracking-widest uppercase">Free Space: {telemetry.storageFree}</div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full bg-zinc-400" style={{ width: '65%' }}></div>
                    </div>
                </div>
            </div>

            {/* RIGHT COLUMN: SYSTEM HEALTH & POWER */}
            <div className="col-span-12 lg:col-span-4 space-y-6">
                
                {/* POWER STATUS */}
                <div className="bg-zinc-900 border border-zinc-800 p-6 border-l-4 border-l-blue-600 rounded-r-lg shadow-sm">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="p-1.5 bg-blue-500/10 rounded">
                            <Zap size={18} className="text-blue-500" />
                        </div>
                        <span className="font-bold tracking-widest uppercase text-zinc-200 text-[12px]">Power Registry</span>
                    </div>
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">Current Battery</span>
                        <span className="text-[14px] font-bold text-zinc-100">
                            {desktopStats?.battery?.percent || 100}%
                        </span>
                    </div>
                    <div className="w-full h-3 bg-zinc-950 rounded-sm border border-zinc-800 p-0.5 mb-4">
                        <div 
                            className="h-full bg-blue-600 rounded-sm"
                            style={{ width: `${desktopStats?.battery?.percent || 100}%` }}
                        />
                    </div>
                    <div className="text-[11px] font-semibold text-zinc-500 flex justify-between uppercase tracking-wider">
                        <span>Source: {desktopStats?.battery?.isCharging ? 'Charging' : 'Internal'}</span>
                        <span>Health: Optimal</span>
                    </div>
                </div>

                {/* SYSTEM SPECIFICATION OVERVIEW */}
                <div className="bg-zinc-900/30 border border-zinc-800 p-5 rounded-lg">
                    <div className="flex items-center gap-3 border-b border-zinc-800 pb-3 mb-4">
                        <Gauge size={16} className="text-zinc-500" />
                        <span className="font-bold tracking-widest text-[11px] text-zinc-400 uppercase">Terminal Info</span>
                    </div>
                    <div className="space-y-4">
                        <div className="flex justify-between text-[11px] font-semibold tracking-wider">
                            <span className="text-zinc-600 uppercase">Model:</span>
                            <span className="text-zinc-300 truncate w-32 text-right uppercase">{telemetry.model}</span>
                        </div>
                        <div className="flex justify-between text-[11px] font-semibold tracking-wider">
                            <span className="text-zinc-600 uppercase">Platform:</span>
                            <span className="text-zinc-300 uppercase">{telemetry.os}</span>
                        </div>
                        <div className="flex justify-between text-[11px] font-semibold tracking-wider">
                            <span className="text-zinc-600 uppercase">Uplink:</span>
                            <span className="text-green-500 uppercase">{telemetry.networkType}</span>
                        </div>
                    </div>
                </div>
            </div>

        </div>

        {/* SECURITY STATUS FOOTER */}
        <div className="mt-auto pt-5 border-t border-zinc-800 relative z-10 flex justify-between items-center text-[11px] font-semibold uppercase tracking-wider">
            <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
                <span className="text-zinc-500">Environment Shield: Operational</span>
            </div>
            <div className="text-zinc-600">
                NEXUS SENTINEL V{packageInfo.version}
            </div>
        </div>
    </div>
  );
};

export default SentinelModule;