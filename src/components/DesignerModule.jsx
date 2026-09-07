import React, { useState, useEffect, useRef } from 'react';
import { X, Database, CheckCircle2, Circle, FolderOpen, User, Cpu, Box, Play, ExternalLink } from 'lucide-react';
import HologramCanvas from './HologramCanvas';
import { useNexus } from '../context/NexusContext';

const DesignerModule = ({ onClose }) => {
  const { commsLog, transmitTextToLiveBridge, isLiveConnected, speak, geminiKey, botName } = useNexus();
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
          // Clean base64 header
          const cleanBase64 = base64Snapshot.replace(/^data:image\/\w+;base64,/, '');

          // ⚡ THE MASTERMIND ENGINEER PROMPT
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

          // 1. Auto-Populate Logistics / Bill of Materials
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

          // 2. Post the Step-by-Step Guide into the Live Chat
          const aiNameHeader = botName ? botName.toUpperCase() : 'NEXUS';
          const fullGuide = `### 🛠️ ${result.projectName.toUpperCase()} // FABRICATION SPECIFICATION\n\n${result.steps.map(s => `• ${s}`).join('\n\n')}`;
          window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
              detail: { sender: aiNameHeader, text: fullGuide } 
          }));

          // 3. AI speaks the engineering briefing over the Live Bridge generically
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

  const aiNameDisplay = botName || 'Nexus';

  return (
    <div className="flex h-screen w-screen bg-[#050505] text-white overflow-hidden font-mono relative z-[200]">
      
      <button 
        onClick={onClose}
        className="absolute top-4 right-4 z-50 text-cyan-500 hover:text-cyan-300 bg-black/50 p-2 rounded-full border border-cyan-900/50 hover:border-cyan-400 transition-all hover:shadow-[0_0_15px_rgba(6,182,212,0.5)]"
      >
        <X size={20} />
      </button>

      {/* LEFT PANEL: Hardware Vault & B.O.M. */}
      <div className="w-80 h-full border-r border-cyan-900/50 bg-black/80 p-4 flex flex-col z-20 shadow-[10px_0_30px_rgba(0,0,0,0.8)]">
        
        <div className="flex flex-col space-y-3 mb-4 border-b border-cyan-900/50 pb-4">
           <div className="flex justify-between items-center">
             <div className="flex items-center space-x-2 text-cyan-400">
              <Database size={20} />
              <h2 className="text-sm font-bold tracking-widest uppercase">Logistics</h2>
            </div>
            <span className="text-[10px] text-cyan-600 uppercase tracking-widest border border-cyan-800 px-2 rounded">
              {project.materials.filter(i => i.acquired).length} / {project.materials.length}
            </span>
          </div>
          <div className="flex items-center space-x-2 bg-cyan-950/30 p-2 border border-cyan-900/50 rounded">
            <FolderOpen size={14} className="text-cyan-600" />
            <span className="text-[10px] text-cyan-300 uppercase font-bold">{project.projectName}</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
          <h3 className="text-xs text-cyan-200 font-bold mb-4 tracking-wider uppercase border-b border-cyan-900/30 pb-2">
            Bill of Materials
          </h3>
          <ul className="space-y-3">
            {project.materials.map((item) => {
              // Universal Product Search Route
              const searchUrl = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(item.name)}`;

              return (
                <li key={item.id} className={`flex items-start space-x-3 p-2 rounded transition-colors duration-200 ${item.acquired ? 'bg-cyan-950/20 opacity-50' : 'hover:bg-cyan-900/20'}`}>
                  
                  {/* The Checkmark Toggle */}
                  <div onClick={() => toggleItem(item.id)} className="mt-0.5 flex-shrink-0 cursor-pointer hover:scale-110 transition-transform">
                    {item.acquired ? <CheckCircle2 size={14} className="text-cyan-500 drop-shadow-[0_0_5px_cyan]" /> : <Circle size={14} className="text-cyan-700 hover:text-cyan-400" />}
                  </div>

                  {/* Clickable Search Link - Routed to Native OS Browser */}
                  <a 
                    href="#"
                    onClick={(e) => {
                        e.preventDefault();
                        if (window.require) {
                            window.require('electron').shell.openExternal(searchUrl);
                        }
                    }}
                    className={`flex-1 text-xs tracking-wider transition-all duration-300 group flex items-center justify-between ${
                      item.acquired ? 'line-through text-gray-500 pointer-events-none' : 'text-cyan-100 hover:text-white'
                    }`}
                  >
                    <span>{item.name}</span>
                    {!item.acquired && (
                      <ExternalLink size={10} className="text-transparent group-hover:text-cyan-500 transition-colors" />
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* CENTER PANEL: 3D Holographic Canvas */}
      <div className="flex-1 h-full relative bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-cyan-950/20 via-[#050505] to-black z-10 overflow-hidden">
        <div className="absolute top-4 left-4 z-10 flex items-center space-x-2 text-cyan-500/50">
          <Box size={16} />
          <span className="text-xs tracking-widest uppercase">
            {isAnalyzing ? 'Reverse-Engineering Geometry...' : 'Core Rendering Engine'}
          </span>
          {isAnalyzing && <div className="w-2 h-2 rounded-full bg-cyan-400 animate-ping ml-2"></div>}
        </div>
        <div className="absolute inset-0">
          <HologramCanvas onAnalyzeModel={handleModelAnalysis} />
        </div>
      </div>

      {/* RIGHT PANEL: Live Engineer Chat */}
      <div className="w-96 h-full border-l border-cyan-900/50 bg-black/80 p-4 flex flex-col z-20 shadow-[-10px_0_30px_rgba(0,0,0,0.8)]">
        
        <div className="flex flex-col mb-4 border-b border-cyan-900/50 pb-4">
          <div className="flex items-center space-x-2 text-cyan-400">
            <Play size={20} className={isLiveConnected ? "text-cyan-400 animate-pulse" : "text-cyan-900"} />
            <h2 className="text-sm font-bold tracking-widest uppercase">Live Engineering Link</h2>
          </div>
          <p className="text-[9px] text-cyan-700 mt-2 uppercase tracking-widest">
            {isLiveConnected ? "Neural Bridge Established. Speak to interact." : "Live Bridge is Offline."}
          </p>
        </div>
        
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-4">
          {commsLog && commsLog.length > 0 ? commsLog.map((msg, idx) => {
             // Universal Sender ID check
             const isUser = msg.sender === 'JIM_MOBILE' || msg.sender === 'DIRECTOR' || msg.sender === 'USER' || msg.sender === 'JIM';
             
             return (
               <div key={idx} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                 <div className={`flex items-center space-x-2 mb-1 ${isUser ? 'flex-row-reverse space-x-reverse' : ''}`}>
                   {isUser ? <User size={12} className="text-cyan-600" /> : <Cpu size={12} className="text-cyan-400" />}
                   <span className="text-[9px] uppercase tracking-widest text-cyan-700 font-bold">
                     {isUser ? 'Commander' : aiNameDisplay}
                   </span>
                 </div>
                 <div className={`text-xs p-3 rounded-lg max-w-[90%] leading-relaxed tracking-wide shadow-md ${
                   isUser
                     ? 'bg-cyan-900/40 text-cyan-100 border border-cyan-800/50 rounded-tr-none' 
                     : 'bg-black/60 text-cyan-300 border border-cyan-900/50 rounded-tl-none'
                 }`}>
                   {msg.text}
                 </div>
               </div>
             );
          }) : (
            <div className="text-[10px] text-cyan-900 text-center uppercase tracking-widest mt-10">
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