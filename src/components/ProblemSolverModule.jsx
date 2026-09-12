import React, { useState, useEffect, useRef } from 'react';
import { X, Target, CheckCircle2, Circle, Activity, MessageSquare, ListTree, User, Cpu, Globe, Save, Zap } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { useTranslation } from 'react-i18next';

const ProblemSolverModule = ({ onClose }) => {
  const { isLiveConnected, transmitTextToLiveBridge, speak, geminiKey, botName } = useNexus();
  const { t } = useTranslation();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [problemInput, setProblemInput] = useState("");
  const [isSaving, setIsSaving] = useState(false); // ⚡ NEW STATE
  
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

  // ⚡ UPGRADE: The Sub-Agent Execution Trigger
  const handleExecuteStep = (stepText) => {
    if (!isLiveConnected) {
        speak("Live bridge is offline. Establish neural link to execute autonomous tasks.");
        return;
    }
    
    setLocalChat(prev => [...(prev || []), { 
        id: Date.now(), 
        sender: 'SYSTEM', 
        text: `[AGENT DEPLOYED] Executing task: ${stepText}` 
    }]);

    transmitTextToLiveBridge(`[AUTONOMOUS DIRECTIVE]: I am delegating a specific task to you from the Problem Solver matrix. You must autonomously execute this exact step right now: "${stepText}". Use your available system tools (like RUN_BROWSER_ACTION, SEARCH_INTELLIGENCE, or COMPOSE_COMMUNICATION) to fulfill it. Report back verbally when you have completed the task.`);
  };

  const extractSafeString = (val, fallback = "Unknown Variable") => {
      if (!val) return fallback;
      if (typeof val === 'string') return val;
      if (typeof val === 'object') return Object.values(val).join(': ');
      return String(val);
  };

  // ⚡ UPGRADE: Save to Nexus Secure Vault
  const handleSaveToVault = async () => {
    if (!window.require) return;
    setIsSaving(true);
    try {
        const { ipcRenderer } = window.require('electron');
        const filename = `${project.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_matrix.json`;
        const content = JSON.stringify(project, null, 2);
        
        // Push directly to Sandbox to save
        const result = await ipcRenderer.invoke('draft-and-validate-code', { 
            filename: filename, 
            code_content: content 
        });

        if (result.success) {
            setLocalChat(prev => [...(prev || []), { 
                id: Date.now(), 
                sender: 'SYSTEM', 
                text: `[VAULT] Matrix saved successfully: ${filename}` 
            }]);
        }
    } catch (e) {
        console.error("Save failed:", e);
    } finally {
        setIsSaving(false);
    }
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
      
      window.dispatchEvent(new CustomEvent('PAUSE_MIC_THREAD'));

      try {
          const aiAlias = botName ? String(botName) : 'Nexus';
          const prompt = `You are ${aiAlias}, an elite civic, scientific, and systemic problem-solving AI. Your goal is to help humans solve complex real-world problems by breaking them down into highly structured, actionable, and verified steps.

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
    <div className="flex h-screen w-screen bg-zinc-950 text-zinc-100 overflow-hidden font-sans relative z-[200]">
      
      <button 
        onClick={onClose}
        className="absolute top-4 right-4 z-50 text-zinc-400 hover:text-white bg-zinc-900/80 p-2 rounded-md border border-zinc-800 hover:bg-red-500/20 hover:border-red-500/50 transition-all shadow-sm"
      >
        <X size={20} />
      </button>

      {/* LEFT PANEL: Variables & Constraints */}
      <div className="w-80 h-full border-r border-zinc-800 bg-zinc-950 p-6 flex flex-col z-20">
        <div className="flex flex-col space-y-4 mb-6 border-b border-zinc-800 pb-5">
           <div className="flex justify-between items-center">
             <div className="flex items-center space-x-2 text-zinc-100">
              <Target size={18} className="text-blue-500" />
              <h2 className="text-[13px] font-semibold tracking-wider uppercase">{t('solver.variables', 'Variables')}</h2>
            </div>
            <span className="text-[11px] text-zinc-400 uppercase font-medium bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded">
              {safeConstraints.filter(i => i.identified).length} / {safeConstraints.length}
            </span>
          </div>
          <div className="text-sm font-semibold text-zinc-300 leading-snug bg-zinc-900/50 p-3 border border-zinc-800 rounded-md">
            {String(project?.title || "Untitled Protocol")}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
          <h3 className="text-[11px] text-zinc-500 font-semibold mb-4 tracking-wider uppercase pb-2 border-b border-zinc-800/50">
            {t('solver.constraints', 'Constraints & Resources')}
          </h3>
          <ul className="space-y-3">
            {safeConstraints.map((item) => (
              <li key={item.id} className="flex items-start space-x-3 group cursor-pointer" onClick={() => toggleConstraint(item.id)}>
                <div className="mt-0.5 flex-shrink-0 transition-transform group-hover:scale-110">
                  {item.identified 
                    ? <CheckCircle2 size={16} className="text-green-500" /> 
                    : <Circle size={16} className="text-zinc-600 group-hover:text-blue-400" />
                  }
                </div>
                <span className={`flex-1 text-[13px] leading-relaxed transition-colors ${item.identified ? 'text-zinc-500 line-through' : 'text-zinc-300 group-hover:text-white'}`}>
                  {String(item.name || "")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* CENTER PANEL: The Action Matrix */}
      <div className="flex-1 h-full flex flex-col bg-zinc-900/30 relative z-10">
        
        <div className="p-8 border-b border-zinc-800 bg-zinc-950">
          <div className="flex justify-between items-start mb-6">
              <div>
                  <h1 className="text-2xl font-bold text-white mb-2 flex items-center gap-3 tracking-wide">
                    <Globe className="text-blue-500" size={28} />
                    {t('solver.title', 'Problem Solver')}
                  </h1>
                  <p className="text-[13px] font-medium text-zinc-400">
                    {t('solver.subtitle', 'Describe a complex issue. The system will break it down into a structured matrix.')}
                  </p>
              </div>
              <button 
                  onClick={handleSaveToVault}
                  disabled={isSaving}
                  className="flex items-center gap-2 bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 px-4 py-2 rounded-md text-zinc-300 transition-colors shadow-sm"
              >
                  {isSaving ? <Activity size={16} className="animate-spin" /> : <Save size={16} />}
                  <span className="text-[11px] font-bold uppercase tracking-wider">{t('solver.save', 'Save to Vault')}</span>
              </button>
          </div>
          
          <div className="flex gap-4">
            <input 
              type="text" 
              value={problemInput}
              onChange={(e) => setProblemInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleProblemAnalysis()}
              placeholder={t('solver.placeholder', 'Enter parameters...')}
              className="flex-1 bg-zinc-900 border border-zinc-800 p-4 rounded-md text-[13px] text-zinc-100 placeholder-zinc-500 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all shadow-sm"
            />
            <button 
              onClick={(e) => {
                  e.preventDefault();
                  handleProblemAnalysis();
              }}
              className={`bg-blue-600 hover:bg-blue-500 text-white px-8 py-4 rounded-md font-bold uppercase tracking-wider text-[12px] transition-all shadow-sm flex items-center gap-2 ${isAnalyzing ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isAnalyzing ? <Activity size={18} className="animate-spin" /> : <ListTree size={18} />}
              {isAnalyzing ? t('solver.analyzing', 'Synthesizing...') : t('solver.analyze', 'Analyze')}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-12 custom-scrollbar bg-zinc-950">
          <div className="max-w-3xl mx-auto">
             {safeSteps.map((step, index) => (
                <div key={step.id} className="relative pl-8 py-4 group">
                  {index !== safeSteps.length - 1 && (
                    <div className="absolute left-[11px] top-10 bottom-[-10px] w-px bg-zinc-800 group-hover:bg-blue-900/50 transition-colors"></div>
                  )}
                  
                  <button 
                    onClick={() => toggleActionStep(step.id)}
                    className="absolute left-0 top-5 w-6 h-6 rounded-full bg-zinc-900 border-2 flex items-center justify-center transition-colors shadow-sm z-10"
                    style={{ borderColor: step.completed ? '#3b82f6' : '#3f3f46' }}
                  >
                    {step.completed && <div className="w-2.5 h-2.5 bg-blue-500 rounded-full" />}
                  </button>

                  <div className={`p-5 rounded-md border transition-all flex justify-between items-center ${
                    step.completed ? 'bg-zinc-900/40 border-zinc-800 opacity-60' : 'bg-zinc-900 border-zinc-800 shadow-sm hover:border-zinc-700'
                  }`}>
                    <h4 className={`text-[14px] font-medium leading-relaxed ${step.completed ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>
                      {String(step.text || "")}
                    </h4>
                    
                    {/* ⚡ THE EXECUTION BUTTON */}
                    {!step.completed && (
                      <button 
                        onClick={() => handleExecuteStep(step.text)}
                        className="ml-4 p-2 bg-blue-600/10 text-blue-400 hover:bg-blue-600 hover:text-white rounded-md transition-colors flex items-center gap-2 border border-blue-500/30 whitespace-nowrap shadow-sm group-hover:opacity-100 opacity-70"
                      >
                        <Zap size={14} className="animate-pulse" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Execute</span>
                      </button>
                    )}
                  </div>
                </div>
             ))}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Live Civic Chat */}
      <div className="w-96 h-full border-l border-zinc-800 bg-zinc-950 p-6 flex flex-col z-20">
        
        <div className="flex flex-col mb-6 border-b border-zinc-800 pb-5">
          <div className="flex items-center space-x-2 text-zinc-100">
            <MessageSquare size={18} className="text-blue-500" />
            <h2 className="text-[13px] font-semibold tracking-wider uppercase">{t('solver.chat_title', 'Collective Intel Link')}</h2>
          </div>
          <p className="text-[11px] font-medium text-zinc-500 mt-2">
            {isLiveConnected ? "Audio bridge established. Ready for collaboration." : "Live Bridge is currently offline."}
          </p>
        </div>
        
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-5">
          {localChat.length > 0 ? localChat.map((msg, idx) => {
             const isUser = msg?.sender === 'JIM_MOBILE' || msg?.sender === 'DIRECTOR' || msg?.sender === 'USER' || msg?.sender === 'JIM';
             
             return (
               <div key={idx} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                 <div className={`flex items-center space-x-2 mb-1.5 ${isUser ? 'flex-row-reverse space-x-reverse' : ''}`}>
                   {isUser ? <User size={12} className="text-zinc-500" /> : <Cpu size={12} className="text-blue-500" />}
                   <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                     {isUser ? 'Commander' : aiNameDisplay}
                   </span>
                 </div>
                 <div className={`p-3.5 rounded-lg max-w-[90%] text-[13px] leading-relaxed whitespace-pre-wrap shadow-sm ${
                   isUser
                     ? 'bg-blue-900/20 text-blue-100 border border-blue-800/50 rounded-tr-sm' 
                     : 'bg-zinc-900 text-zinc-300 border border-zinc-800 rounded-tl-sm'
                 }`}>
                   {String(msg?.text || "")}
                 </div>
               </div>
             );
          }) : (
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 text-center mt-10">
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