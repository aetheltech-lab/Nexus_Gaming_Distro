import React, { useState, useEffect } from 'react';
import { Shield, Activity, ShieldAlert, ShieldCheck, Zap, HardDrive, X, Server, Search, CheckCircle, Trash2, Settings2, Volume2, Lock, ToggleLeft, ToggleRight, Radar, Eye } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { useTranslation } from 'react-i18next';

const formatQuarantineList = (rawList) => {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item, index) => ({
    id: item?.id ?? index,
    name: item?.name || item?.ThreatName || 'Unknown Threat',
    date: item?.date || (item?.InitialDetectionTime ? new Date(item.InitialDetectionTime).toLocaleString() : 'Unknown Date'),
    severity: item?.severity || 'CRITICAL',
    resource: item?.resource || (Array.isArray(item?.Resources) ? item.Resources[0] : item?.Resources) || 'Unknown Location'
  }));
};

const NexusAVModule = ({ onClose }) => {
  const { playSound, usagePercentage, speak, geminiKey } = useNexus();
  const { t } = useTranslation(); 
  const [activeTab, setActiveTab] = useState('DASHBOARD');
  const [scanStatus, setScanStatus] = useState('IDLE'); 
  const [firewallStatus, setFirewallStatus] = useState('VERIFYING...');
  const [threats, setThreats] = useState([]);
  const [sysTelemetry, setSysTelemetry] = useState(null);
  
  // Surveillance State
  const [isHunting, setIsHunting] = useState(false);
  const [huntReport, setHuntReport] = useState(null);

  // Settings State
  const [settings, setSettings] = useState({
    autoQuarantine: true,
    voiceAlerts: true,
    deepHeuristics: true,
    zeroDayWatchdog: false
  });

  useEffect(() => {
    try {
      const savedSettings = localStorage.getItem('nexus_av_settings');
      if (savedSettings) setSettings((prev) => ({ ...prev, ...JSON.parse(savedSettings) }));
    } catch {}

    let telemetryTimer = null;
    const pollSysStats = async () => {
      if (!window.require) return;
      try {
        const stats = await window.require('electron').ipcRenderer.invoke('check-telemetry');
        if (stats) setSysTelemetry(stats);
      } catch {}
    };

    const initBackendData = async () => {
      if (window.require) {
        const { ipcRenderer } = window.require('electron');
        await pollSysStats();
        const fStatus = await ipcRenderer.invoke('nexus-get-firewall');
        setFirewallStatus(fStatus);

        const qData = await ipcRenderer.invoke('nexus-get-real-quarantine');
        if (qData.success && Array.isArray(qData.data)) {
            setThreats(formatQuarantineList(qData.data));
        }
      }
    };
    initBackendData();
    telemetryTimer = setInterval(pollSysStats, 10000);
    return () => {
      if (telemetryTimer) clearInterval(telemetryTimer);
    };
  }, []);

  const toggleSetting = async (key) => {
    playSound('click');
    const newValue = !settings[key];
    const newSettings = { ...settings, [key]: newValue };
    setSettings(newSettings);
    localStorage.setItem('nexus_av_settings', JSON.stringify(newSettings));

    // ⚡ Tell the backend to spin up the Watchdog
    if (key === 'zeroDayWatchdog' && window.require) {
        const { ipcRenderer } = window.require('electron');
        await ipcRenderer.invoke('nexus-toggle-watchdog', newValue);
        if (settings.voiceAlerts) {
            speak(newValue ? "Zero-Day Watchdog shield activated. Monitoring inbound file drops." : "Watchdog shield deactivated.");
        }
    }
  };

  const toggleFirewall = async () => {
    if (window.require) {
      playSound('click');
      if (settings.voiceAlerts) speak(`Requesting permission to modify firewall protocols.`);
      setFirewallStatus('UPDATING...');
      const { ipcRenderer } = window.require('electron');
      const newStatus = await ipcRenderer.invoke('nexus-toggle-firewall', firewallStatus);
      setFirewallStatus(newStatus);
      if (settings.voiceAlerts) speak(`Firewall is now ${newStatus.toLowerCase()}.`);
    }
  };

  // ⚡ CYBER-SURVEILLANCE: AI THREAT HUNTING
  const engageThreatHunt = async () => {
      playSound('click');
      setIsHunting(true);
      setHuntReport(null);
      if (settings.voiceAlerts) speak("Engaging active cyber-surveillance. Sweeping RAM processes and network ports.");

      if (window.require && geminiKey) {
          const { ipcRenderer } = window.require('electron');
          
          // 1. Rip Processes and Network
          const procRes = await ipcRenderer.invoke('nexus-scan-processes');
          await ipcRenderer.invoke('nexus-scan-network');

          if (procRes.success) {
              const procSummary = procRes.data.map(p => p.Name).slice(0, 15).join(', ');
              
              // 2. Feed to Gemini for Analysis
              const aiPrompt = `You are Nexus AI, an elite cybersecurity defense system. Analyze these top 15 running processes: [${procSummary}]. State if anything looks inherently malicious, extremely unusual for a Windows PC, or if it is a clean baseline. Keep your response to a strict 2-sentence military-style briefing.`;
              
              try {
                  const aiRes = await ipcRenderer.invoke('isolated-neural-fetch', { prompt: aiPrompt, apiKey: geminiKey });
                  if (aiRes.success && aiRes.data.candidates) {
                      const report = aiRes.data.candidates[0].content.parts[0].text.trim();
                      setHuntReport(report);
                      if (settings.voiceAlerts) speak(report);
                  }
              } catch (e) {
                  setHuntReport("Neural analysis failed. Manual review required.");
              }
          }
      }
      setIsHunting(false);
  };

  const handleScan = async (type) => {
    if (scanStatus === 'SCANNING') return;
    playSound('click');
    setScanStatus('SCANNING');
    if (settings.voiceAlerts) speak(`Initiating ${type} system scan via Windows OS kernel.`);

    if (!window.require) {
        setScanStatus('IDLE');
        return;
    }

    try {
        const { ipcRenderer } = window.require('electron');
        let targetPath = null;
        if (type === 'Custom') {
            targetPath = await ipcRenderer.invoke('select-folder');
            if (!targetPath) {
                setScanStatus('IDLE');
                return;
            }
        }

        const result = await ipcRenderer.invoke('nexus-start-scan', type, targetPath);
        if (result?.success) {
            if (result.threatsFound > 0) {
                setScanStatus('THREAT_FOUND');
                if (settings.voiceAlerts) speak("Warning. Malicious anomaly detected. It has been secured by Defender.");
                const qData = await ipcRenderer.invoke('nexus-get-real-quarantine');
                if (qData?.success) setThreats(formatQuarantineList(qData.data));
            } else {
                setScanStatus('CLEAN');
                if (settings.voiceAlerts) speak("Scan complete. System architecture is secure.");
            }
        } else {
            setScanStatus('IDLE');
        }
    } catch (err) {
        console.error('[AV_SCAN_UI_ERROR]', err);
        setScanStatus('IDLE');
    }
  };

  const getStatusColor = () => {
    if (scanStatus === 'SCANNING') return 'text-amber-500';
    if (scanStatus === 'THREAT_FOUND') return 'text-red-500';
    return 'text-green-500';
  };

  const getStatusIcon = () => {
    if (scanStatus === 'SCANNING') return <Activity size={64} className="text-amber-500 animate-pulse" />;
    if (scanStatus === 'THREAT_FOUND') return <ShieldAlert size={64} className="text-red-500 animate-bounce" />;
    return <ShieldCheck size={64} className="text-green-500 drop-shadow-[0_0_15px_rgba(34,197,94,0.3)]" />;
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-zinc-300 font-sans relative overflow-hidden animate-in fade-in duration-500">
      
      {/* HEADER */}
      <div className="flex items-center justify-between px-8 py-6 border-b border-zinc-800 bg-zinc-900/50">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-red-500/10 rounded-md border border-red-500/20">
            <Shield className="text-red-500" size={28} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-wider text-zinc-100 uppercase">{t('av.title')}</h1>
            <h2 className="text-[11px] font-semibold text-zinc-500 tracking-widest uppercase mt-1">{t('av.subtitle')}</h2>
          </div>
        </div>
        <button onClick={onClose} className="text-zinc-500 hover:text-red-400 p-2 rounded-md hover:bg-red-500/10 transition-colors shadow-sm">
          <X size={24} />
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        
        {/* SIDEBAR */}
        <div className="w-64 border-r border-zinc-800 bg-zinc-950 flex flex-col p-4 space-y-2">
          {[
            { id: 'DASHBOARD', key: 'av.dashboard' }, 
            { id: 'INTELLIGENCE', key: 'av.intelligence' }, 
            { id: 'FIREWALL', key: 'av.firewall' }, 
            { id: 'QUARANTINE', key: 'av.quarantine' }, 
            { id: 'SETTINGS', key: 'av.settings' }
          ].map(tab => (
            <button 
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`text-left px-5 py-4 rounded-md text-[12px] font-bold tracking-wider uppercase transition-all shadow-sm ${
                activeTab === tab.id 
                ? 'bg-red-600 border-red-500 text-white' 
                : 'bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {t(tab.key)}
            </button>
          ))}
        </div>

        {/* CONTENT AREA */}
        <div className="flex-1 p-8 overflow-y-auto custom-scrollbar bg-zinc-900/30">
          
          {/* DASHBOARD TAB */}
          {activeTab === 'DASHBOARD' && (
            <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in">
              <div className="flex items-center justify-center gap-12 bg-zinc-900 border border-zinc-800 p-10 rounded-xl shadow-sm">
                <div className="flex flex-col items-center gap-3">
                  <div className="relative w-24 h-24 flex items-center justify-center bg-zinc-950 rounded-full border border-zinc-800 shadow-inner">
                    <span className="text-xl font-bold text-zinc-300">{Math.min(100, Math.round(usagePercentage || 0))}%</span>
                  </div>
                  <span className="text-[10px] font-bold tracking-widest uppercase text-zinc-500">{t('av.cpu_load')}</span>
                </div>

                <div className="flex flex-col items-center gap-4 px-12 border-x border-zinc-800/50">
                  {getStatusIcon()}
                  <span className={`text-lg font-bold tracking-widest uppercase ${getStatusColor()}`}>
                    {scanStatus === 'SCANNING' ? t('av.scan_progress') : scanStatus === 'THREAT_FOUND' ? t('av.threat_detected') : t('av.system_protected')}
                  </span>
                </div>

                <div className="flex flex-col items-center gap-3">
                  <div className="relative w-24 h-24 flex items-center justify-center bg-zinc-950 rounded-full border border-zinc-800 shadow-inner">
                    <span className="text-xl font-bold text-zinc-300">{sysTelemetry?.ramUsage || '0%'}</span>
                  </div>
                  <span className="text-[10px] font-bold tracking-widest uppercase text-zinc-500">{t('av.ram_alloc')}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-6">
                <button onClick={() => handleScan('Quick')} disabled={scanStatus === 'SCANNING'} className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg hover:border-red-500 hover:bg-zinc-800 transition-all group disabled:opacity-50 flex flex-col items-center gap-3">
                  <Zap size={24} className="text-zinc-500 group-hover:text-red-500 transition-colors" />
                  <span className="text-[12px] font-bold tracking-wider uppercase text-zinc-300">{t('av.quick_scan')}</span>
                </button>
                <button onClick={() => handleScan('Full')} disabled={scanStatus === 'SCANNING'} className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg hover:border-red-500 hover:bg-zinc-800 transition-all group disabled:opacity-50 flex flex-col items-center gap-3">
                  <HardDrive size={24} className="text-zinc-500 group-hover:text-red-500 transition-colors" />
                  <span className="text-[12px] font-bold tracking-wider uppercase text-zinc-300">{t('av.full_scan')}</span>
                </button>
                <button onClick={() => handleScan('Custom')} disabled={scanStatus === 'SCANNING'} className="bg-zinc-900 border border-zinc-800 p-6 rounded-lg hover:border-red-500 hover:bg-zinc-800 transition-all group disabled:opacity-50 flex flex-col items-center gap-3">
                  <Search size={24} className="text-zinc-500 group-hover:text-red-500 transition-colors" />
                  <span className="text-[12px] font-bold tracking-wider uppercase text-zinc-300">{t('av.custom_scan')}</span>
                </button>
              </div>
            </div>
          )}

          {/* INTELLIGENCE TAB (THE NEW CYBER RADAR) */}
          {activeTab === 'INTELLIGENCE' && (
            <div className="max-w-4xl bg-zinc-900 border border-zinc-800 rounded-xl p-8 shadow-sm animate-in fade-in">
              <div className="flex items-center justify-between mb-6 border-b border-zinc-800 pb-4">
                <div className="flex items-center gap-3">
                    <Radar size={20} className="text-blue-500" />
                    <h3 className="text-[14px] font-bold tracking-widest text-zinc-100 uppercase">Active Cyber-Surveillance</h3>
                </div>
                <button onClick={engageThreatHunt} disabled={isHunting} className="px-6 py-2 bg-blue-600 text-white font-bold tracking-wider uppercase text-[11px] rounded hover:bg-blue-500 disabled:opacity-50 flex items-center gap-2">
                    <Eye size={14} /> {isHunting ? 'Sweeping...' : 'Engage Threat Hunt'}
                </button>
              </div>

              {isHunting ? (
                  <div className="flex flex-col items-center justify-center py-16 text-blue-500 space-y-4">
                      <Radar size={48} className="animate-spin duration-3000" />
                      <div className="text-[12px] font-bold tracking-widest uppercase animate-pulse">Monitoring Active Memory & Outbound Packets...</div>
                  </div>
              ) : huntReport ? (
                  <div className="bg-zinc-950 border border-blue-500/30 p-6 rounded-lg">
                      <h4 className="text-[11px] text-blue-400 font-bold uppercase tracking-widest mb-3">AI Intelligence Briefing</h4>
                      <p className="text-[13px] text-zinc-300 leading-relaxed font-mono">{huntReport}</p>
                  </div>
              ) : (
                  <div className="text-center py-12 text-zinc-600">
                      <p className="text-[12px] font-bold tracking-widest uppercase">Surveillance engines standby. Click Engage to rip system memory.</p>
                  </div>
              )}
            </div>
          )}

          {/* FIREWALL TAB */}
          {activeTab === 'FIREWALL' && (
            <div className="max-w-2xl bg-zinc-900 border border-zinc-800 rounded-xl p-8 shadow-sm animate-in fade-in">
              <div className="flex items-center gap-3 mb-6 border-b border-zinc-800 pb-4">
                <Server size={20} className="text-red-500" />
                <h3 className="text-[14px] font-bold tracking-widest text-zinc-100 uppercase">Network Firewall</h3>
              </div>
              <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-6 rounded-lg shadow-sm">
                <div>
                  <div className="text-[13px] font-bold text-zinc-200 uppercase tracking-wider mb-1">Windows Defender Firewall</div>
                  <div className={`text-[11px] font-semibold tracking-widest uppercase ${firewallStatus === 'ACTIVE' ? 'text-green-500' : 'text-red-500'}`}>
                    Status: {firewallStatus}
                  </div>
                </div>
                <button onClick={toggleFirewall} className="px-6 py-2.5 bg-zinc-800 border border-zinc-700 rounded-md text-[11px] font-bold uppercase tracking-wider hover:bg-zinc-700 transition-colors shadow-sm text-zinc-300">
                  Toggle State
                </button>
              </div>
            </div>
          )}

          {/* QUARANTINE TAB */}
          {activeTab === 'QUARANTINE' && (
            <div className="max-w-4xl bg-zinc-900 border border-zinc-800 rounded-xl p-8 shadow-sm animate-in fade-in">
              <div className="flex items-center gap-3 mb-6 border-b border-zinc-800 pb-4">
                <ShieldAlert size={20} className="text-red-500" />
                <h3 className="text-[14px] font-bold tracking-widest text-zinc-100 uppercase">Defender Threat Vault</h3>
              </div>
              
              {threats.length === 0 ? (
                <div className="text-center p-12 text-zinc-600 bg-zinc-950 border border-zinc-800 rounded-lg shadow-sm">
                  <CheckCircle size={32} className="mx-auto mb-3 text-zinc-700" />
                  <p className="text-[12px] font-bold tracking-widest uppercase">The quarantine vault is completely clear.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {threats.map((threat) => (
                      <div key={threat.id} className="flex items-center justify-between bg-zinc-950 border border-red-500/30 p-4 rounded-lg shadow-sm">
                          <div>
                              <div className="flex items-center gap-2 mb-1">
                                  <span className="text-[10px] bg-red-500 text-white px-2 py-0.5 rounded font-bold tracking-wider">{threat.severity}</span>
                                  <span className="text-[13px] font-bold text-red-400 font-mono">{threat.name}</span>
                              </div>
                              <div className="text-[11px] text-zinc-500 tracking-wider font-semibold">Location: {threat.resource || 'Unknown'}</div>
                              <div className="text-[10px] text-zinc-600 tracking-wider uppercase font-semibold mt-1">Intercepted: {threat.date}</div>
                          </div>
                      </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SETTINGS TAB */}
          {activeTab === 'SETTINGS' && (
            <div className="max-w-4xl bg-zinc-900 border border-zinc-800 rounded-xl p-8 shadow-sm animate-in fade-in">
              <div className="flex items-center gap-3 mb-6 border-b border-zinc-800 pb-4">
                <Settings2 size={20} className="text-blue-500" />
                <h3 className="text-[14px] font-bold tracking-widest text-zinc-100 uppercase">Defense Matrix Parameters</h3>
              </div>
              
              <div className="space-y-4">
                  <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-5 rounded-lg">
                      <div className="flex items-center gap-4">
                          <Lock size={18} className={settings.autoQuarantine ? "text-green-500" : "text-zinc-600"} />
                          <div>
                              <div className="text-[12px] font-bold text-zinc-200 uppercase tracking-wider mb-1">Autonomous Quarantine</div>
                              <div className="text-[11px] text-zinc-500 tracking-wide font-medium">Automatically isolate malicious files upon detection by Windows OS.</div>
                          </div>
                      </div>
                      <button onClick={() => toggleSetting('autoQuarantine')} className="text-zinc-400 hover:text-zinc-200 transition-colors">
                          {settings.autoQuarantine ? <ToggleRight size={32} className="text-green-500" /> : <ToggleLeft size={32} />}
                      </button>
                  </div>

                  <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-5 rounded-lg">
                      <div className="flex items-center gap-4">
                          <Volume2 size={18} className={settings.voiceAlerts ? "text-blue-500" : "text-zinc-600"} />
                          <div>
                              <div className="text-[12px] font-bold text-zinc-200 uppercase tracking-wider mb-1">Vocal Threat Briefings</div>
                              <div className="text-[11px] text-zinc-500 tracking-wide font-medium">Nexus AI will verbally announce scan status and active intelligence reports.</div>
                          </div>
                      </div>
                      <button onClick={() => toggleSetting('voiceAlerts')} className="text-zinc-400 hover:text-zinc-200 transition-colors">
                          {settings.voiceAlerts ? <ToggleRight size={32} className="text-blue-500" /> : <ToggleLeft size={32} />}
                      </button>
                  </div>
                  {/* Deep Heuristics Toggle */}
                  <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-5 rounded-lg">
                      <div className="flex items-center gap-4">
                          <Activity size={18} className={settings.deepHeuristics ? "text-amber-500" : "text-zinc-600"} />
                          <div>
                              <div className="text-[12px] font-bold text-zinc-200 uppercase tracking-wider mb-1">Deep Heuristics Engine</div>
                              <div className="text-[11px] text-zinc-500 tracking-wide font-medium">Utilize advanced AI pattern recognition to detect zero-day anomalies. (Requires higher CPU allocation).</div>
                          </div>
                      </div>
                      <button onClick={() => toggleSetting('deepHeuristics')} className="text-zinc-400 hover:text-zinc-200 transition-colors">
                          {settings.deepHeuristics ? <ToggleRight size={32} className="text-amber-500" /> : <ToggleLeft size={32} />}
                      </button>
                  </div>

                  {/* Zero-Day Watchdog Toggle */}
                  <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-5 rounded-lg">
                      <div className="flex items-center gap-4">
                          <Eye size={18} className={settings.zeroDayWatchdog ? "text-purple-500" : "text-zinc-600"} />
                          <div>
                              <div className="text-[12px] font-bold text-zinc-200 uppercase tracking-wider mb-1">Zero-Day Watchdog</div>
                              <div className="text-[11px] text-zinc-500 tracking-wide font-medium">Silent daemon monitors your Downloads folder and auto-scans new files the millisecond they arrive.</div>
                          </div>
                      </div>
                      <button onClick={() => toggleSetting('zeroDayWatchdog')} className="text-zinc-400 hover:text-zinc-200 transition-colors">
                          {settings.zeroDayWatchdog ? <ToggleRight size={32} className="text-purple-500" /> : <ToggleLeft size={32} />}
                      </button>
                  </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export default NexusAVModule;