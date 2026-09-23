import React, { useState, useEffect, useRef } from 'react';
import { X, Database, CheckCircle2, Circle, FolderOpen, User, Cpu, Box, Play, ExternalLink, Lock } from 'lucide-react';
import HologramCanvas from './HologramCanvas';
import { useNexus } from '../context/NexusContext';
import { useTranslation } from 'react-i18next'; 

const DesignerModule = ({ onClose }) => {
  const { commsLog, transmitTextToLiveBridge, isLiveConnected, speak, geminiKey, botName, isProUser, switchSettingsTab } = useNexus();
  const { t } = useTranslation(); 
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const messagesEndRef = useRef(null);

  // Universal Default Project
  const [project, setProject] = useState({
    id: 'default',
    projectName: "Project Blueprint",
    materials: [
      { id: 1, name: "Carbon Fiber Base Plate", acquired: false },
      { id: 2, name: "M4 Hex Fasteners (x20)", acquired: true },
      { id: 3, name: "Micro-Servo Motors", acquired: false },
      { id: 4, name: "LED Illumination Array", acquired: false },
      { id: 5, name: "Structural Adhesive", acquired: false }
    ]
  });

  // Auto-scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [commsLog]);

  const toggleItem = (id) => {
    const updatedMaterials = project.materials.map(item => 
      item.id === id ? { ...item, acquired: !item.acquired } : item
    );
    setProject({ ...project, materials: updatedMaterials });
  };

  // ⚡ NEXUS PROTOCOL: Listen for direct API updates to the Material Vault
  useEffect(() => {
    const handleMaterialUpdate = (e) => {
      const { action, item_name } = e.detail;
      
      if (action === 'ADD') {
        setProject(prev => ({
          ...prev,
          materials: [...prev.materials, { id: Date.now(), name: item_name, acquired: false }]
        }));
      } else if (action === 'REMOVE') {
        setProject(prev => ({
          ...prev,
          materials: prev.materials.filter(m => !m.name.toLowerCase().includes(item_name.toLowerCase()))
        }));
      }
    };

    window.addEventListener('MATERIAL_VAULT_UPDATE', handleMaterialUpdate);
    return () => window.removeEventListener('MATERIAL_VAULT_UPDATE', handleMaterialUpdate);
  }, []);

  const handleModelAnalysis = async (base64Snapshot) => {
      if (isAnalyzing) return;
      if (!geminiKey) {
          speak("API key missing. Please enter your Gemini key in the Identity settings.");
          return;
      }

      setIsAnalyzing(true);
      speak("Scanning visual schematic. Reverse-engineering structural assembly...");

      try {
          const cleanBase64 = base64Snapshot.replace(/^data:image\/\w+;base64,/, '');

          const aiAlias = botName || 'Nexus';
          const prompt = `You are ${aiAlias}, the Chief Systems, Mechanical, Aerodynamics, and Electronics Engineer for this laboratory. 
Your core directive is to act as the ultimate Mastermind. The user beside you has zero mechanical knowledge, so you must guide them step-by-step to build everything from scratch, acting like a real expert standing right next to them.

Analyze this technical photo/3D blueprint. Reverse-engineer the physical assembly and return a strictly formatted JSON response.

Return ONLY a valid JSON object matching this schema:
{
  "projectName": "Name of the project or hardware part",
  "vocalBriefing": "A sharp, encouraging, 2-sentence vocal briefing explaining what this assembly is and how we will build it together step-by-step.",
  "materials": [
    "Material 1",
    "Specific Screws or Fasteners",
    "Electronic components, wiring, servos, or LEDs",
    "Adhesives, primers, or paints"
  ],
  "steps": [
    "Step 1: Preparation or cutting...",
    "Step 2: Base chassis assembly...",
    "Step 3: Mechanical actuation or wiring...",
    "Step 4: Finishing and reinforcement..."
  ]
}
Do not wrap in markdown quotes. Return pure JSON only.`;

          const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;

          const response = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  contents: [{
                      parts: [
                          { text: prompt },
                          { inlineData: { mimeType: "image/png", data: cleanBase64 } }
                      ]
                  }],
                  generationConfig: { temperature: 0.2 }
              })
          });

          const data = await response.json();
          if (data.error) throw new Error(data.error.message);

          const rawText = data.candidates[0].content.parts[0].text.trim().replace(/```json|```/g, '');
          const result = JSON.parse(rawText);

          const newMaterials = (result.materials || []).map((name, index) => ({
              id: Date.now() + index,
              name: name,
              acquired: false
          }));

          setProject({
              id: 'proj_' + Date.now(),
              projectName: result.projectName || "Custom Hardware Assembly",
              materials: newMaterials
          });

          const aiNameHeader = botName ? botName.toUpperCase() : 'NEXUS';
          const fullGuide = `### 🛠️ ${result.projectName.toUpperCase()} // FABRICATION SPECIFICATION\n\n${result.steps.map(s => `• ${s}`).join('\n\n')}`;
          window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
              detail: { sender: aiNameHeader, text: fullGuide } 
          }));

          if (isLiveConnected) {
              transmitTextToLiveBridge(`[SYSTEM PROACTIVE DIRECTIVE]: You just finished scanning the 3D model/blueprint. Here is your engineering assessment: "${result.vocalBriefing}". Deliver this briefing to the user naturally, acting as their Chief Engineer.`);
          } else {
              speak(result.vocalBriefing);
          }

      } catch (error) {
          console.error("[DESIGNER_ANALYSIS_ERROR]", error);
          speak("Analysis failed due to a neural parsing error.");
      } finally {
          setIsAnalyzing(false);
      }
  };

  // 🚨 THE PRO MATRIX HARD GATEKEEPER 🚨
  if (!isProUser) {
      return (
          <div className="absolute inset-0 z-[999] bg-black/95 backdrop-blur-md flex items-center justify-center p-8 font-sans rounded-xl border border-amber-500/30">
              <div className="bg-zinc-950 border border-amber-500/50 p-8 rounded-2xl shadow-[0_0_40px_rgba(245,158,11,0.15)] max-w-sm w-full text-center relative overflow-hidden">
                  <button onClick={onClose} className="absolute top-4 right-4 text-zinc-500 hover:text-red-400 transition-colors">
                      <X size={20}/>
                  </button>
                  <Lock className="text-amber-500 mx-auto mb-4 drop-shadow-[0_0_15px_rgba(245,158,11,0.5)]" size={48}/>
                  <h2 className="text-xl font-bold uppercase tracking-widest text-zinc-100 mb-2">Pro Matrix Required</h2>
                  <p className="text-[12px] text-zinc-400 leading-relaxed mb-6 font-medium">
                      Advanced 3D structural analysis and hardware blueprint generation are exclusive to the <span className="text-amber-500 font-bold">Designer Module</span>.
                  </p>
                  <button 
                      onClick={() => {
                          if (switchSettingsTab) switchSettingsTab('PRO'); 
                      }}
                      className="w-full bg-amber-500/10 border border-amber-500/50 hover:bg-amber-500 hover:text-black text-amber-500 py-3 rounded-md text-[11px] font-bold tracking-widest uppercase transition-all shadow-sm"
                  >
                      Upgrade via Settings
                  </button>
              </div>
          </div>
      );
  }

  const aiNameDisplay = botName || 'Nexus';

  return (
    <div className="flex h-screen w-screen bg-zinc-950 text-zinc-100 overflow-hidden font-sans relative z-[200]">
      
      <button 
        onClick={onClose}
        className="absolute top-4 right-4 z-50 text-zinc-400 hover:text-white bg-zinc-900/80 p-2 rounded-md border border-zinc-800 hover:bg-red-500/20 hover:border-red-500/50 transition-all shadow-sm"
      >
        <X size={20} />
      </button>

      {/* LEFT PANEL: Hardware Vault & B.O.M. */}
      <div className="w-80 h-full border-r border-zinc-800 bg-zinc-950 p-5 flex flex-col z-20">
        
        <div className="flex flex-col space-y-4 mb-5 border-b border-zinc-800 pb-5">
           <div className="flex justify-between items-center">
             <div className="flex items-center space-x-2 text-zinc-100">
              <Database size={18} className="text-blue-500" />
              <h2 className="text-[13px] font-semibold tracking-wider uppercase">{t('designer.title', 'Logistics')}</h2>
            </div>
            <span className="text-[11px] text-zinc-400 uppercase font-medium bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded">
              {project.materials.filter(i => i.acquired).length} / {project.materials.length}
            </span>
          </div>
          <div className="flex items-center space-x-3 bg-zinc-900/50 p-3 border border-zinc-800 rounded-md">
            <FolderOpen size={16} className="text-zinc-500" />
            <span className="text-[12px] text-zinc-300 font-medium">{project.projectName}</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
          <h3 className="text-[11px] text-zinc-500 font-semibold mb-4 tracking-wider uppercase pb-2">
            {t('designer.materials', 'Bill of Materials')}
          </h3>
          <ul className="space-y-2">
            {project.materials.map((item) => {
              const searchUrl = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(item.name)}`;

              return (
                <li key={item.id} className={`flex items-center space-x-3 p-2.5 rounded-md border transition-all duration-200 ${
                  item.acquired ? 'bg-zinc-900/30 border-transparent opacity-60' : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
                }`}>
                  
                  <div onClick={() => toggleItem(item.id)} className="flex-shrink-0 cursor-pointer">
                    {item.acquired ? <CheckCircle2 size={16} className="text-green-500" /> : <Circle size={16} className="text-zinc-600 hover:text-blue-400 transition-colors" />}
                  </div>

                  <a 
                    href="#"
                    onClick={(e) => {
                        e.preventDefault();
                        if (window.require) {
                            window.require('electron').shell.openExternal(searchUrl);
                        }
                    }}
                    className={`flex-1 text-[12px] transition-all duration-300 group flex items-center justify-between ${
                      item.acquired ? 'line-through text-zinc-500 pointer-events-none' : 'text-zinc-300 hover:text-zinc-100'
                    }`}
                  >
                    <span className="truncate">{item.name}</span>
                    {!item.acquired && (
                      <ExternalLink size={12} className="text-transparent group-hover:text-zinc-400 transition-colors flex-shrink-0 ml-2" />
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* CENTER PANEL: 3D Canvas */}
      <div className="flex-1 h-full relative bg-zinc-900 z-10 overflow-hidden">
        <div className="absolute top-5 left-6 z-10 flex items-center space-x-3 text-zinc-500 bg-zinc-950/80 px-4 py-2 rounded-md border border-zinc-800 backdrop-blur-sm">
          <Box size={14} className={isAnalyzing ? "text-blue-500" : ""} />
          <span className="text-[11px] font-semibold tracking-wider uppercase">
            {isAnalyzing ? 'Analyzing Geometry...' : 'Rendering Engine'}
          </span>
          {isAnalyzing && <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping ml-1"></div>}
        </div>
        <div className="absolute inset-0">
          <HologramCanvas onAnalyzeModel={handleModelAnalysis} />
        </div>
      </div>

      {/* RIGHT PANEL: Live Chat */}
      <div className="w-96 h-full border-l border-zinc-800 bg-zinc-950 p-5 flex flex-col z-20">
        
        <div className="flex flex-col mb-5 border-b border-zinc-800 pb-5">
          <div className="flex items-center space-x-2 text-zinc-100">
            <Play size={18} className={isLiveConnected ? "text-blue-500 animate-pulse" : "text-zinc-600"} />
            <h2 className="text-[13px] font-semibold tracking-wider uppercase">Live Connection</h2>
          </div>
          <p className="text-[11px] text-zinc-500 mt-2 font-medium">
            {isLiveConnected ? "Audio bridge established. Speak to interact." : "Live Bridge is currently offline."}
          </p>
        </div>
        
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-5">
          {commsLog && commsLog.length > 0 ? commsLog.map((msg, idx) => {
             const isUser = msg.sender === 'JIM_MOBILE' || msg.sender === 'DIRECTOR' || msg.sender === 'USER' || msg.sender === 'JIM';
             
             return (
               <div key={idx} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                 <div className={`flex items-center space-x-2 mb-1.5 ${isUser ? 'flex-row-reverse space-x-reverse' : ''}`}>
                   {isUser ? <User size={12} className="text-zinc-500" /> : <Cpu size={12} className="text-blue-500" />}
                   <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500">
                     {isUser ? 'Commander' : aiNameDisplay}
                   </span>
                 </div>
                 <div className={`text-[13px] p-3.5 rounded-lg max-w-[90%] leading-relaxed shadow-sm ${
                   isUser
                     ? 'bg-blue-900/20 text-blue-100 border border-blue-800/50 rounded-tr-sm' 
                     : 'bg-zinc-900 text-zinc-300 border border-zinc-800 rounded-tl-sm'
                 }`}>
                   {msg.text}
                 </div>
               </div>
             );
          }) : (
            <div className="text-[11px] text-zinc-600 text-center uppercase tracking-wider font-semibold mt-10">
              No recent comms in the central log.
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

      </div>
    </div>
  );
};

export default DesignerModule;