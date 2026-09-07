import React, { useState, useEffect, useRef } from 'react';
import { X, Target, CheckCircle2, Circle, Activity, MessageSquare, ListTree, User, Cpu, Globe } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const ProblemSolverModule = ({ onClose }) => {
  const { isLiveConnected, transmitTextToLiveBridge, speak, geminiKey, botName } = useNexus();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [problemInput, setProblemInput] = useState("");
  
  const [localChat, setLocalChat] = useState([]);
  const messagesEndRef = useRef(null);

  const [project, setProject] = useState({
    id: 'default',
    title: "Community Infrastructure Framework",
    constraints: [
      { id: 1, name: "Budget: Grant-Funded ($0 currently)", identified: true },
      { id: 2, name: "Scope: Local Municipality", identified: true },
      { id: 3, name: "Key Hurdle: Regulatory Approval", identified: false }
    ],
    actionSteps: [
      { id: 1, text: "Phase 1: Needs Assessment & Data Gathering", completed: true },
      { id: 2, text: "Phase 2: Draft Initial Civic Proposal", completed: false },
      { id: 3, text: "Phase 3: Formulate Mutual Aid Network", completed: false },
      { id: 4, text: "Phase 4: Execution & Deployment", completed: false }
    ]
  });

  useEffect(() => {
      const handleFeed = (e) => {
          if (!e.detail || !e.detail.text) return;
          const { sender, text } = e.detail;
          setLocalChat(prev => [...(prev || []), { id: Date.now() + Math.random(), sender, text }]);
      };
      window.addEventListener('WAR_ROOM_FEED', handleFeed);
      return () => window.removeEventListener('WAR_ROOM_FEED', handleFeed);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [localChat]);

  const toggleConstraint = (id) => {
    if (!project || !project.constraints) return;
    const updated = project.constraints.map(item => 
      item.id === id ? { ...item, identified: !item.identified } : item
    );
    setProject({ ...project, constraints: updated });
  };

  const toggleActionStep = (id) => {
    if (!project || !project.actionSteps) return;
    const updated = project.actionSteps.map(item => 
      item.id === id ? { ...item, completed: !item.completed } : item
    );
    setProject({ ...project, actionSteps: updated });
  };

  const extractSafeString = (val, fallback = "Unknown Variable") => {
      if (!val) return fallback;
      if (typeof val === 'string') return val;
      if (typeof val === 'object') return Object.values(val).join(': ');
      return String(val);
  };

  const handleProblemAnalysis = async () => {
      const currentInput = String(problemInput).trim();
      if (!currentInput || isAnalyzing) return;
      
      if (!geminiKey) {
          if (!isLiveConnected) {
              try { speak("API key missing. Please verify your settings."); } catch(e) {}
          }
          return;
      }

      setIsAnalyzing(true);
      setProblemInput("");

      setLocalChat(prev => [...(prev || []), { id: Date.now(), sender: 'USER', text: currentInput }]);
      
      // 1. Suspend the microphone thread safely to prevent C++ Access Violations
      window.dispatchEvent(new CustomEvent('PAUSE_MIC_THREAD'));

      try {
          const aiAlias = botName ? String(botName) : 'Nexus';
          const prompt = `You are ${aiAlias}, an elite civic, scientific, and systemic problem-solving AI. Your goal is to help humans solve complex real-world problems (climate, education, health, local coordination) by breaking them down into highly structured, actionable, and verified steps.

Analyze the following problem from the user: "${currentInput}"

Return ONLY a valid JSON object matching this strict schema:
{
  "title": "A clear, professional title for this project/problem",
  "vocalBriefing": "A highly professional, 2-sentence vocal briefing synthesizing the problem and outlining our approach.",
  "constraints": [
    "Budget/Resource Constraint...",
    "Geographic or Scope Constraint...",
    "Primary obstacle or risk factor..."
  ],
  "actionSteps": [
    "Phase 1: [Specific, actionable first step]",
    "Phase 2: [Next logical step]",
    "Phase 3: [Implementation or coordination]",
    "Phase 4: [Review or scaling]"
  ]
}
Do not wrap in markdown quotes. Return pure JSON only.`;

          let data;

          if (window.require) {
              const { ipcRenderer } = window.require('electron');
              const result = await ipcRenderer.invoke('isolated-neural-fetch', { prompt, apiKey: geminiKey });
              if (!result.success) throw new Error(result.error);
              data = result.data;
          } else {
              throw new Error("Backend IPC tunnel disconnected.");
          }

          if (data.error) throw new Error(data.error.message);
          if (!data.candidates || !data.candidates[0] || !data.candidates[0].content) {
              throw new Error("Invalid payload returned from Neural Net.");
          }

          const rawText = data.candidates[0].content.parts[0].text.trim().replace(/```json|```/g, '');
          const result = JSON.parse(rawText);

          const safeConstraintsArray = Array.isArray(result.constraints) ? result.constraints : [];
          const newConstraints = safeConstraintsArray.map((item, index) => ({
              id: Date.now() + index,
              name: extractSafeString(item, `Identified Constraint ${index + 1}`),
              identified: false
          }));

          const safeStepsArray = Array.isArray(result.actionSteps) ? result.actionSteps : [];
          const newSteps = safeStepsArray.map((item, index) => ({
              id: Date.now() + 100 + index,
              text: extractSafeString(item, `Execution Phase ${index + 1}`),
              completed: false
          }));

          const safeTitle = extractSafeString(result.title, "Civic Action Plan");
          const safeBriefing = extractSafeString(result.vocalBriefing, "Strategy matrix formulated. Awaiting execution.");

          // 2. Trigger the heavy DOM paint operations
          setProject({
              id: 'proj_' + Date.now(),
              title: safeTitle,
              constraints: newConstraints,
              actionSteps: newSteps
          });

          setLocalChat(prev => [...(prev || []), { 
              id: Date.now() + 1, 
              sender: aiAlias, 
              text: `Matrix Generated: ${safeTitle}\n\n${safeBriefing}` 
          }]);

          setIsAnalyzing(false);

          // ⚡ THE FINAL SHIELD: The Render Buffer (Upgraded to 2 Seconds)
          // Give React exactly 2000ms to completely finish drawing the UI and free up the CPU.
          // Once the dust settles, we wake the microphone up and speak.
          setTimeout(() => {
              window.dispatchEvent(new CustomEvent('RESUME_MIC_THREAD'));

              if (isLiveConnected && typeof transmitTextToLiveBridge === 'function') {
                  try {
                      transmitTextToLiveBridge(`[SYSTEM DIRECTIVE]: You just analyzed a complex problem. Here is your 2-sentence assessment: "${safeBriefing}". Deliver this briefing to the user in a calm, professional tone.`);
                  } catch(e) {
                      console.error(e);
                  }
              } else {
                  speak(safeBriefing);
              }
          }, 2000);

      } catch (error) {
          console.error("[SOLVER_ANALYSIS_ERROR]", error);
          setIsAnalyzing(false);
          
          // Instantly resume mic on failure since there's no DOM to paint
          window.dispatchEvent(new CustomEvent('RESUME_MIC_THREAD'));
          
          if (!isLiveConnected) {
              try { speak("Synthesis failed. The problem parameters could not be structured at this time."); } catch(e){}
          }
      }
  };

  const aiNameDisplay = botName ? String(botName) : 'Nexus';
  const safeConstraints = project?.constraints || [];
  const safeSteps = project?.actionSteps || [];

  return (
    <div className="flex h-screen w-screen bg-slate-950 text-slate-200 overflow-hidden font-sans relative z-[200]">
      
      <button 
        onClick={onClose}
        className="absolute top-4 right-4 z-50 text-slate-400 hover:text-slate-100 bg-slate-900 p-2 rounded-full border border-slate-700 hover:border-slate-500 transition-colors shadow-sm"
      >
        <X size={18} />
      </button>

      {/* LEFT PANEL: Variables & Constraints */}
      <div className="w-80 h-full border-r border-slate-800 bg-slate-900/50 p-6 flex flex-col z-20">
        <div className="flex flex-col space-y-3 mb-6 border-b border-slate-800 pb-4">
           <div className="flex justify-between items-center">
             <div className="flex items-center space-x-2 text-blue-400">
              <Target size={20} />
              <h2 className="text-sm font-semibold tracking-wide uppercase">Variables</h2>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              {safeConstraints.filter(i => i.identified).length} / {safeConstraints.length}
            </span>
          </div>
          <div className="text-lg font-medium text-slate-100 leading-snug pt-2">
            {String(project?.title || "Untitled Protocol")}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
          <h3 className="text-xs text-slate-500 font-semibold mb-4 tracking-wider uppercase">
            Constraints & Resources
          </h3>
          <ul className="space-y-3">
            {safeConstraints.map((item) => (
              <li key={item.id} className="flex items-start space-x-3 group">
                <button onClick={() => toggleConstraint(item.id)} className="mt-0.5 flex-shrink-0 transition-transform hover:scale-110">
                  {item.identified 
                    ? <CheckCircle2 size={16} className="text-blue-500" /> 
                    : <Circle size={16} className="text-slate-600 group-hover:text-blue-400" />
                  }
                </button>
                <span className={`flex-1 text-sm transition-colors ${item.identified ? 'text-slate-500 line-through' : 'text-slate-300'}`}>
                  {String(item.name || "")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* CENTER PANEL: The Action Matrix */}
      <div className="flex-1 h-full flex flex-col bg-slate-950 relative z-10">
        
        <div className="p-8 border-b border-slate-800 bg-slate-900/30">
          <h1 className="text-2xl font-light text-white mb-2 flex items-center gap-3">
            <Globe className="text-blue-500" size={28} />
            Global Problem Solver
          </h1>
          <p className="text-sm text-slate-400 mb-6">Describe a complex issue. The system will break it down into a structured, actionable matrix.</p>
          
          <div className="flex gap-4">
            <input 
              type="text" 
              value={problemInput}
              onChange={(e) => setProblemInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleProblemAnalysis()}
              placeholder="e.g., How do we establish a local food bank with zero funding?"
              className="flex-1 bg-slate-900 border border-slate-700 p-4 rounded-lg text-slate-200 outline-none focus:border-blue-500 transition-colors shadow-inner"
            />
            <button 
              onClick={(e) => {
                  e.preventDefault();
                  handleProblemAnalysis();
              }}
              className={`bg-blue-600 hover:bg-blue-500 text-white px-8 py-4 rounded-lg font-medium transition-colors shadow-sm flex items-center gap-2 ${isAnalyzing ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isAnalyzing ? <Activity size={18} className="animate-spin" /> : <ListTree size={18} />}
              {isAnalyzing ? 'Synthesizing...' : 'Analyze'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-12 custom-scrollbar">
          <div className="max-w-3xl mx-auto">
             {safeSteps.map((step, index) => (
                <div key={step.id} className="relative pl-8 py-4 group">
                  {index !== safeSteps.length - 1 && (
                    <div className="absolute left-[11px] top-10 bottom-[-10px] w-0.5 bg-slate-800 group-hover:bg-blue-900/50 transition-colors"></div>
                  )}
                  
                  <button 
                    onClick={() => toggleActionStep(step.id)}
                    className="absolute left-0 top-5 w-6 h-6 rounded-full bg-slate-900 border-2 flex items-center justify-center transition-colors shadow-sm z-10"
                    style={{ borderColor: step.completed ? '#3b82f6' : '#475569' }}
                  >
                    {step.completed && <div className="w-2.5 h-2.5 bg-blue-500 rounded-full" />}
                  </button>

                  <div className={`p-5 rounded-lg border transition-all ${
                    step.completed ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-900 border-slate-700 shadow-sm hover:border-slate-500'
                  }`}>
                    <h4 className={`text-base leading-relaxed ${step.completed ? 'text-slate-500' : 'text-slate-200'}`}>
                      {String(step.text || "")}
                    </h4>
                  </div>
                </div>
             ))}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Live Civic Chat */}
      <div className="w-96 h-full border-l border-slate-800 bg-slate-900/50 p-6 flex flex-col z-20">
        
        <div className="flex flex-col mb-6 border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-2 text-blue-400">
            <MessageSquare size={20} />
            <h2 className="text-sm font-semibold tracking-wide uppercase">Collective Intel Link</h2>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            {isLiveConnected ? "Neural Bridge Active. Ready for collaboration." : "Live Bridge Offline."}
          </p>
        </div>
        
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-5 font-mono text-[11px]">
          {localChat.length > 0 ? localChat.map((msg, idx) => {
             const isUser = msg?.sender === 'JIM_MOBILE' || msg?.sender === 'DIRECTOR' || msg?.sender === 'USER' || msg?.sender === 'JIM';
             
             return (
               <div key={idx} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                 <div className={`flex items-center space-x-2 mb-1.5 ${isUser ? 'flex-row-reverse space-x-reverse' : ''}`}>
                   {isUser ? <User size={12} className="text-slate-400" /> : <Cpu size={12} className="text-blue-400" />}
                   <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                     {isUser ? 'User' : aiNameDisplay}
                   </span>
                 </div>
                 <div className={`p-3 rounded max-w-[90%] leading-relaxed whitespace-pre-wrap ${
                   isUser
                     ? 'bg-blue-900/20 text-blue-100 border border-blue-800/30 rounded-tr-none' 
                     : 'bg-slate-800 text-slate-300 border border-slate-700 rounded-tl-none'
                 }`}>
                   {String(msg?.text || "")}
                 </div>
               </div>
             );
          }) : (
            <div className="text-xs text-slate-600 text-center mt-10">
              No recent insights in the log.
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

      </div>
    </div>
  );
};

export default ProblemSolverModule;