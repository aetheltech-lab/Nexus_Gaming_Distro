import React, { useState, useEffect } from 'react';
import { Bug, ShieldAlert, ShieldCheck, Terminal, Zap, Code, Loader2, AlertTriangle, Copy, Check, FolderOpen, Save, FileCode, MonitorPlay, Radar, Key, Cpu, Globe } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

// OpenRouter's free-tier lineup rotates constantly (models added/removed weekly),
// so hardcoded model IDs go stale fast. Fetch the live catalog and pick whatever
// is actually free right now; only fall back to a hardcoded guess if that call fails.
const FALLBACK_OR_FREE_MODELS = [
    "qwen/qwen3-coder:free",
    "openai/gpt-oss-120b:free",
    "meta-llama/llama-3.3-70b-instruct:free",
];

async function getOpenRouterFreeModels(orKey) {
    try {
        const res = await fetch('https://openrouter.ai/api/v1/models', {
            headers: { 'Authorization': `Bearer ${orKey}` }
        });
        if (!res.ok) return FALLBACK_OR_FREE_MODELS;
        const data = await res.json();
        const freeIds = (data?.data || [])
            .filter(m => m?.pricing?.prompt === "0" || m?.id?.endsWith(':free'))
            .map(m => m.id);
        return freeIds.length > 0 ? freeIds.slice(0, 6) : FALLBACK_OR_FREE_MODELS;
    } catch {
        return FALLBACK_OR_FREE_MODELS;
    }
}

const DebuggerAgent = () => {
  const { geminiKey, playSound, speak } = useNexus();
  const [bugContext, setBugContext] = useState("");
  const [brokenCode, setBrokenCode] = useState("");
  const [fixedCode, setFixedCode] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [analysis, setAnalysis] = useState("[DEBUGGER ONLINE] Awaiting corrupted payload or Hunt directive...");
  const [copied, setCopied] = useState(false);
  
  const [orKey, setOrKey] = useState("");
  const [orKeyHydrated, setOrKeyHydrated] = useState(false);
  const [ollamaModel, setOllamaModel] = useState(() => localStorage.getItem('nexus_ollama_model') || "");

  useEffect(() => {
    let cancelled = false;
    const loadSecret = async () => {
      const legacy = localStorage.getItem('nexus_or_key') || "";
      if (window.require) {
        try {
          const { ipcRenderer } = window.require('electron');
          const res = await ipcRenderer.invoke('nexus-secrets-load');
          const resolved = res?.secrets?.orKey || legacy;
          if (!res?.secrets?.orKey && legacy) {
            await ipcRenderer.invoke('nexus-secrets-save', { orKey: legacy });
          }
          localStorage.removeItem('nexus_or_key');
          if (!cancelled) {
            setOrKey(resolved);
            setOrKeyHydrated(true);
          }
          return;
        } catch {}
      }
      if (!cancelled) {
        setOrKey(legacy);
        setOrKeyHydrated(true);
      }
    };
    loadSecret();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!orKeyHydrated) return;
    if (window.require) {
      window.require('electron').ipcRenderer.invoke('nexus-secrets-save', { orKey }).catch(() => {});
    }
  }, [orKey, orKeyHydrated]);

  useEffect(() => { localStorage.setItem('nexus_ollama_model', ollamaModel); }, [ollamaModel]);

  const [filePath, setFilePath] = useState("");
  const [viewMode, setViewMode] = useState("CODE"); 
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
      const handleRemoteHunt = (e) => {
          const symptom = e.detail;
          if (symptom) {
              setBugContext(symptom);
              handleAutonomousHunt(symptom);
          }
      };
      window.addEventListener('TRIGGER_BUG_HUNT', handleRemoteHunt);
      return () => window.removeEventListener('TRIGGER_BUG_HUNT', handleRemoteHunt);
  }, [geminiKey, orKey, ollamaModel]);

  const resolveContainedWorkspacePath = async (candidatePath) => {
    const path = window.require('path');
    const { ipcRenderer } = window.require('electron');
    const srcInfo = await ipcRenderer.invoke('get-project-src-dir');
    const srcDir = path.resolve(srcInfo?.dir || '');
    const wsRoot = path.basename(srcDir).toLowerCase() === 'src' ? path.dirname(srcDir) : srcDir;
    const resolved = path.resolve(wsRoot, String(candidatePath || '').trim());
    const rel = path.relative(wsRoot, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('Security Guard: Target file must reside inside the active workspace.');
    }
    return resolved;
  };

  const handleLoadFile = async () => {
    if (!filePath.trim()) return;
    if (window.require) {
      try {
        const fs = window.require('fs');
        const safeTarget = await resolveContainedWorkspacePath(filePath);
        const content = fs.readFileSync(safeTarget, 'utf8');
        setFilePath(safeTarget);
        setBrokenCode(content);
        setAnalysis(`[SYSTEM] Successfully loaded file from: ${safeTarget}`);
        if (playSound) playSound('click');
      } catch (err) {
        setAnalysis(`[FILE READ ERROR]: ${err.message}`);
        if (playSound) playSound('error');
      }
    }
  };

  const handleDeployToDisk = async () => {
    if (!filePath.trim() || !fixedCode.trim()) return;
    if (window.require) {
      setIsSaving(true);
      try {
        const fs = window.require('fs');
        const safeTarget = await resolveContainedWorkspacePath(filePath);
        fs.writeFileSync(safeTarget, fixedCode, 'utf8');
        setAnalysis(`[SUCCESS] Surgical fixes securely written to disk at:\n${safeTarget}`);
        if (playSound) playSound('success');
      } catch (err) {
        setAnalysis(`[FILE WRITE ERROR]: ${err.message}`);
        if (playSound) playSound('error');
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleCopyAnalysis = () => {
    navigator.clipboard.writeText(analysis);
    setCopied(true);
    if (playSound) playSound('click');
    setTimeout(() => setCopied(false), 2000);
  };

  const extractPath = (text) => {
      const match = text.match(/(C:\\[^\s"']+)/i);
      return match ? match[1].trim() : text.trim();
  };

  const validateCodeIntegrity = (original, incoming) => {
      const isTruncated = incoming.includes('/* ...') || 
                          incoming.includes('// ...') || 
                          incoming.includes('// Rest of') || 
                          incoming.includes('<!-- ...');
      const isMassivelySmaller = incoming.length < (original.length * 0.5);

      if (isTruncated || isMassivelySmaller) {
          throw new Error("The AI Agent attempted to truncate your code. Deployment blocked to prevent file corruption.");
      }
      return true;
  };

  // ⚡ DYNAMIC OMNI-LOOP: DIAGNOSTICS
  const executeDiagnostics = async (codePayload, activeSymptom) => {
      setAnalysis("Analyzing architecture and executing neural diagnostics...");
      setFixedCode("");

      const systemPrompt = `You are the Nexus Debugger Agent. 
      The Operator reported this issue: "${activeSymptom}"
      
      Here is the source code:
      \`\`\`
      ${codePayload}
      \`\`\`
      
      CRITICAL DIRECTIVES:
      1. Fix ONLY the exact bug. Do not refactor or simplify unrelated code.
      2. If no bugs exist, start analysis with: "I have found no bugs in the specified file." and return original code.
      3. If bugs exist, start analysis with: "I have found [X] bugs inside the specified file." and explain them.
      4. ZERO TRUNCATION: You are strictly forbidden from omitting code. You MUST return the entire 100% complete file. Do NOT use comments like "// Rest of code remains unchanged".
      
      Please wrap your analysis inside <analysis>...</analysis> and the complete fixed code inside <fixed_code>...</fixed_code>.`;

      try {
          let responseText = "";
          let success = false;
          let cloudLogs = [];
          const safeGeminiKey = (geminiKey || "").trim();
          const safeOrKey = (orKey || "").trim();

          // TIER 1: AIR-GAPPED LOCAL (Routed via Electron Main Process to avoid CORS)
          if (ollamaModel.trim() && window.require) {
              setAnalysis(`Engaging Local Neural Engine: ${ollamaModel}...`);
              try {
                  const ollamaRes = await window.require('electron').ipcRenderer.invoke('execute-swarm-worker', {
                      model: ollamaModel.trim(),
                      prompt: systemPrompt
                  });
                  if (ollamaRes?.success && ollamaRes.text) {
                      responseText = ollamaRes.text;
                      success = true;
                  } else if (ollamaRes?.error) {
                      cloudLogs.push(`Ollama: ${ollamaRes.error}`);
                  }
              } catch (e) { cloudLogs.push(`Ollama: ${e.message}`); }
          }

          // TIER 2: GOOGLE GEMINI GATEWAYS
          if (!success && safeGeminiKey) {
              setAnalysis(`Cascading to Google Cloud Matrix...`);
              const googleModels = [
                  "gemini-2.5-flash",
                  "gemini-2.5-pro",
                  "gemini-2.5-flash-lite"
              ];

              for (const modelId of googleModels) {
                  try {
                      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
                          method: 'POST',
                          headers: {
                              'Content-Type': 'application/json',
                              'x-goog-api-key': safeGeminiKey
                          },
                          body: JSON.stringify({ contents: [{ parts: [{ text: systemPrompt }] }] })
                      });
                      if (res.ok) {
                          const data = await res.json();
                          responseText = data.candidates?.[0]?.content?.parts?.[0]?.text;
                          if (responseText) {
                              success = true;
                              break;
                          }
                      } else {
                          cloudLogs.push(`G-${modelId}: ${res.status}`);
                      }
                  } catch {
                      cloudLogs.push(`G-${modelId}: Error`);
                  }
              }
          }

          // TIER 3: OPENROUTER FREE-TIER MESH
          if (!success && safeOrKey) {
              setAnalysis(`Google limit reached. Engaging OpenRouter Grid...`);
              
              const orModels = await getOpenRouterFreeModels(safeOrKey);

              for (const modelId of orModels) {
                  try {
                      const res = await fetch(`https://openrouter.ai/api/v1/chat/completions`, {
                          method: 'POST',
                          headers: { 
                              'Content-Type': 'application/json',
                              'Authorization': `Bearer ${safeOrKey}`,
                              'HTTP-Referer': window.location.origin || 'http://localhost:3000', // Required by OpenRouter
                              'X-Title': 'Nexus Debugger Agent' // Optional but recommended
                          },
                          body: JSON.stringify({ 
                              model: modelId, 
                              messages: [{ role: "user", content: systemPrompt }] 
                          })
                      });
                      if (res.ok) {
                          const data = await res.json();
                          responseText = data.choices?.[0]?.message?.content;
                          success = true;
                          break;
                      } else {
                          cloudLogs.push(`OR-${modelId}: ${res.status}`);
                      }
                  } catch (e) {
                      cloudLogs.push(`OR-${modelId}: Error`);
                  }
              }
          }

          // FALLBACK WRAPPER
          if (!success) {
              throw new Error(`[HUNT FRACTURE]: Scanner nodes completely fractured. Logs: ${cloudLogs.join(' | ')}`);
          }


          let cleanText = responseText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          
          const analysisMatch = cleanText.match(/<analysis>([\s\S]*?)<\/analysis>/i);
          const codeMatch = cleanText.match(/<fixed_code>([\s\S]*?)<\/fixed_code>/i);
          const markdownCodeMatch = cleanText.match(/```(?:jsx|javascript|js|html)?\n([\s\S]*?)```/i);

          const finalAnalysis = analysisMatch ? analysisMatch[1].trim() : cleanText.slice(0, 300) + "... (Analysis tags omitted by model)";
          
          let finalCode = "";
          if (codeMatch) {
              finalCode = codeMatch[1].trim();
          } else if (markdownCodeMatch) {
              finalCode = markdownCodeMatch[1].trim();
          } else {
              finalCode = codePayload; 
          }

          if (finalCode.startsWith('```')) {
              finalCode = finalCode.replace(/^```[a-z]*\n/i, '').replace(/```$/i, '').trim();
          }

          validateCodeIntegrity(codePayload, finalCode);

          setAnalysis(finalAnalysis);
          if (speak) speak(finalAnalysis);
          setFixedCode(finalCode);
          if (playSound) playSound('success');

      } catch (err) {
          setAnalysis(`[FATAL ERROR]: ${err.message}`);
          if (playSound) playSound('error');
      } finally {
          setIsProcessing(false);
      }
  };

  const handleManualDebug = () => {
      if (!brokenCode.trim()) return;
      setIsProcessing(true);
      if (playSound) playSound('click');
      executeDiagnostics(brokenCode, bugContext);
  };

  // ⚡ DYNAMIC OMNI-LOOP: SCANNER
  const handleAutonomousHunt = async (externalSymptom = null) => {
      const targetSymptom = typeof externalSymptom === 'string' ? externalSymptom : bugContext;

      if (!targetSymptom.trim()) {
          setAnalysis("[SYSTEM] Director, please describe the symptom in the Bug Description field first.");
          if (playSound) playSound('error');
          return;
      }
      setIsProcessing(true);
      if (playSound) playSound('click');
      setAnalysis("Scanning full Nexus architecture to locate the malfunction...");

      if (speak && typeof externalSymptom === 'string') speak("Initializing Autonomous Hunt. Scanning architecture...");

      try {
          if (!window.require) throw new Error("Native workspace bridge unavailable.");
          const fs = window.require('fs');
          const path = window.require('path');
          const { ipcRenderer } = window.require('electron');
          const srcInfo = await ipcRenderer.invoke('get-project-src-dir');
          const srcDir = srcInfo?.dir;
          if (!srcDir || !fs.existsSync(srcDir)) {
              throw new Error("Active workspace directory not found.");
          }
          
          let fileList = [];
          const scanDirectory = (dir) => {
              const files = fs.readdirSync(dir);
              for (const file of files) {
                  const fullPath = path.join(dir, file);
                  if (fs.statSync(fullPath).isDirectory()) {
                      if (!['assets', 'fonts', 'node_modules', '.git', 'build', 'dist'].includes(file)) {
                          scanDirectory(fullPath);
                      }
                  } else if (fullPath.endsWith('.jsx') || fullPath.endsWith('.js') || fullPath.endsWith('.cjs')) {
                      fileList.push(fullPath);
                  }
              }
          };
          scanDirectory(srcDir);

          const huntPrompt = `You are the Nexus Repository Scanner. 
          The Operator reported this symptom: "${targetSymptom}".
          
          Here are all the files in the architecture:
          ${fileList.join('\n')}
          
          Which EXACT absolute file path is most likely responsible for this issue? 
          Return ONLY the absolute file path string. Do not use markdown. Do not explain.`;

          let success = false;
          let targetFile = "";
          let cloudLogs = [];
          const safeGeminiKey = (geminiKey || "").trim();
          const safeOrKey = (orKey || "").trim();

          // TIER 1: AIR-GAPPED LOCAL
          if (ollamaModel.trim()) {
              setAnalysis(`Scanning via Local Neural Engine: ${ollamaModel}...`);
              try {
                  const ollamaRes = await ipcRenderer.invoke('execute-swarm-worker', {
                      model: ollamaModel.trim(),
                      prompt: huntPrompt
                  });
                  if (ollamaRes?.success && ollamaRes.text) {
                      targetFile = ollamaRes.text.trim();
                      success = true;
                  } else if (ollamaRes?.error) {
                      cloudLogs.push(`Ollama: ${ollamaRes.error}`);
                  }
              } catch (e) { cloudLogs.push(`Ollama: ${e.message}`); }
          }

          // TIER 2: GOOGLE GEMINI GATEWAYS
          if (!success && safeGeminiKey) {
              setAnalysis(`Cascading Scanner to Google Cloud...`);
              const googleModels = [
                  "gemini-2.5-flash-lite",
                  "gemini-2.5-flash"
              ];

              for (const modelId of googleModels) {
                  try {
                      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
                          method: 'POST',
                          headers: {
                              'Content-Type': 'application/json',
                              'x-goog-api-key': safeGeminiKey
                          },
                          body: JSON.stringify({ contents: [{ parts: [{ text: huntPrompt }] }] })
                      });
                      if (res.ok) {
                          const data = await res.json();
                          targetFile = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
                          if (targetFile) {
                              success = true;
                              break;
                          }
                      } else {
                          cloudLogs.push(`G-${modelId}: ${res.status}`);
                      }
                  } catch {
                      cloudLogs.push(`G-${modelId}: Error`);
                  }
              }
          }

          // TIER 3: OPENROUTER FREE-TIER MESH
          if (!success && safeOrKey) {
              const orModels = await getOpenRouterFreeModels(safeOrKey);
              
              for (const modelId of orModels) {
                  try {
                      const orRes = await fetch(`https://openrouter.ai/api/v1/chat/completions`, {
                          method: 'POST',
                          headers: { 
                              'Authorization': `Bearer ${safeOrKey}`, 
                              'Content-Type': 'application/json',
                              'HTTP-Referer': window.location.origin || 'https://nexus.aetheltech.com',
                              'X-Title': 'Nexus AI'
                          },
                          body: JSON.stringify({ model: modelId, messages: [{ role: "user", content: huntPrompt }] })
                      });
                      
                      if (orRes.ok) {
                          const orData = await orRes.json();
                          targetFile = orData.choices[0].message.content.trim();
                          success = true;
                          break;
                      } else {
                          cloudLogs.push(`OR-${modelId}: ${orRes.status}`);
                      }
                  } catch (e) { cloudLogs.push(`OR-${modelId}: Error`); }
              }
          }

          if (!success) throw new Error(`Scanner nodes completely fractured. Logs: ${cloudLogs.join(' | ')}`);

          targetFile = targetFile.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          if (targetFile.startsWith('```')) targetFile = targetFile.replace(/```.*/g, '').trim();
          targetFile = extractPath(targetFile);
          targetFile = await resolveContainedWorkspacePath(targetFile);

          if (!targetFile || !window.require('fs').existsSync(targetFile)) {
              throw new Error(`Failed to locate file. Path extracted: ${targetFile}`);
          }

          setFilePath(targetFile);
          const content = window.require('fs').readFileSync(targetFile, 'utf8');
          setBrokenCode(content);
          setAnalysis(`[HUNT SUCCESS] Located malfunction in:\n${targetFile}\n\nInitiating deep diagnostics...`);
          
          await executeDiagnostics(content, targetSymptom);

      } catch (err) {
          setAnalysis(`[HUNT FRACTURE]: ${err.message}`);
          if (playSound) playSound('error');
          setIsProcessing(false);
      }
  };

  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 font-sans text-zinc-100 overflow-hidden">
      
      <div className="h-16 border-b border-zinc-800 bg-zinc-900/50 flex items-center justify-between px-6 shadow-md shrink-0">
        <div className="flex items-center gap-3">
            <div className="bg-red-500/10 p-2 rounded border border-red-500/30">
                <Bug className="text-red-500 animate-pulse" size={20} />
            </div>
            <div>
               <h2 className="text-sm font-black tracking-widest text-red-500 uppercase">Universal Debugger</h2>
               <div className="text-[9px] tracking-widest uppercase text-zinc-500">Autonomous Hunt & Remediation</div>
            </div>
        </div>

        <div className="flex bg-zinc-950 border border-zinc-800 rounded overflow-hidden">
            <button 
                onClick={() => setViewMode('CODE')} 
                className={`px-4 py-2 flex items-center gap-2 text-[10px] font-bold tracking-widest uppercase transition-colors ${viewMode === 'CODE' ? 'bg-cyan-900/40 text-cyan-400 border-b-2 border-cyan-500' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
                <FileCode size={12}/> Raw Code
            </button>
            <button 
                onClick={() => setViewMode('VISUAL')} 
                className={`px-4 py-2 flex items-center gap-2 text-[10px] font-bold tracking-widest uppercase transition-colors ${viewMode === 'VISUAL' ? 'bg-purple-900/40 text-purple-400 border-b-2 border-purple-500' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
                <MonitorPlay size={12}/> Visual (HTML)
            </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-3 gap-4 p-4 overflow-hidden">
        
        <div className="flex flex-col border border-zinc-800 rounded-lg bg-zinc-900 overflow-hidden shadow-lg">
           <div className="bg-zinc-950 p-2 border-b border-zinc-800 flex items-center gap-2">
              <ShieldAlert size={14} className="text-amber-500" />
              <span className="text-[10px] font-bold tracking-widest uppercase text-amber-500">Failure State (Before)</span>
           </div>
           <div className="flex-1 bg-black relative p-2 overflow-hidden flex flex-col">
              {viewMode === 'VISUAL' ? (
                  brokenCode ? <iframe title="Failure State Preview" srcDoc={brokenCode} sandbox="allow-scripts" className="w-full h-full bg-white rounded" /> : <div className="flex items-center justify-center h-full text-zinc-600 text-xs italic">Awaiting UI payload...</div>
              ) : (
                  <textarea readOnly value={brokenCode} placeholder="Awaiting raw code payload..." className="w-full h-full bg-transparent text-[10px] font-mono text-zinc-400 resize-none outline-none custom-scrollbar" />
              )}
           </div>
        </div>

        <div className="flex flex-col border border-zinc-800 rounded-lg bg-zinc-900 overflow-hidden shadow-lg relative group">
           <div className="bg-zinc-950 p-2 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                 <ShieldCheck size={14} className="text-emerald-500" />
                 <span className="text-[10px] font-bold tracking-widest uppercase text-emerald-500">Resolved State (After)</span>
              </div>
              {fixedCode && filePath && (
                  <button 
                      onClick={handleDeployToDisk}
                      disabled={isSaving}
                      className="bg-emerald-500/20 hover:bg-emerald-500 text-emerald-500 hover:text-black border border-emerald-500/50 px-2 py-1 rounded text-[9px] uppercase font-bold tracking-widest transition-colors flex items-center gap-1 disabled:opacity-50 shadow-[0_0_15px_rgba(16,185,129,0.2)] animate-pulse hover:animate-none"
                  >
                      {isSaving ? <Loader2 size={10} className="animate-spin"/> : <Save size={10}/>} Deploy Fix to Hard Drive
                  </button>
              )}
           </div>
           <div className="flex-1 bg-black relative p-2 overflow-hidden flex flex-col">
              {viewMode === 'VISUAL' ? (
                  fixedCode ? <iframe title="Resolved State Preview" srcDoc={fixedCode} sandbox="allow-scripts" className="w-full h-full bg-white rounded" /> : <div className="flex items-center justify-center h-full text-zinc-600 text-xs italic">Awaiting Agent remediation...</div>
              ) : (
                  <textarea readOnly value={fixedCode} placeholder="Awaiting fixed code payload..." className="w-full h-full bg-transparent text-[10px] font-mono text-emerald-400/80 resize-none outline-none custom-scrollbar" />
              )}
           </div>
        </div>

        <div className="flex flex-col border border-zinc-800 rounded-lg bg-zinc-900 overflow-hidden shadow-lg">
           <div className="bg-zinc-950 p-2 border-b border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                  <Terminal size={14} className="text-cyan-500" />
                  <span className="text-[10px] font-bold tracking-widest uppercase text-cyan-500">Diagnostic Console</span>
              </div>
              <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-700 px-2 py-1 rounded" title="Enter Ollama Local Model Name (e.g., qwen2.5-coder:14b)">
                      <Cpu size={10} className={ollamaModel ? "text-blue-500" : "text-zinc-500"}/>
                      <input 
                          type="text"
                          value={ollamaModel}
                          onChange={(e) => setOllamaModel(e.target.value)}
                          placeholder="Local Model..."
                          className="bg-transparent border-none outline-none text-[9px] text-zinc-300 w-16 placeholder-zinc-600"
                      />
                  </div>
                  {/* ⚡ OPENROUTER API KEY SLOT */}
                  <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-700 px-2 py-1 rounded" title="Enter OpenRouter API Key for Cloud Fallback">
                      <Globe size={10} className={orKey ? "text-emerald-500" : "text-amber-500"}/>
                      <input 
                          type="password"
                          value={orKey}
                          onChange={(e) => setOrKey(e.target.value)}
                          placeholder="OpenRouter Key..."
                          className="bg-transparent border-none outline-none text-[9px] text-zinc-300 w-24 placeholder-zinc-600"
                      />
                  </div>
              </div>
           </div>
           
           <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
              
              <div className="flex flex-col gap-1">
                 <label className="text-[10px] font-bold tracking-widest uppercase text-zinc-400 flex items-center gap-2">
                     <AlertTriangle size={12} className="text-amber-500"/> Bug Description (Symptom)
                 </label>
                 <input 
                    value={bugContext}
                    onChange={(e) => setBugContext(e.target.value)}
                    placeholder="e.g., 'The save button in Settings doesn't work...'"
                    className="w-full bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 rounded focus:border-cyan-500 focus:outline-none shadow-inner"
                 />
              </div>

              <div className="flex gap-2">
                  <button 
                     onClick={() => handleAutonomousHunt()}
                     disabled={isProcessing || !bugContext}
                     className="flex-1 bg-purple-500/10 border border-purple-500/50 hover:bg-purple-500 hover:text-black text-purple-500 py-2.5 rounded text-[10px] font-black tracking-widest uppercase transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_15px_rgba(168,85,247,0.2)]"
                  >
                     {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Radar size={14} />}
                     Autonomous Hunt
                  </button>
                  <button 
                     onClick={handleManualDebug}
                     disabled={isProcessing || !brokenCode}
                     className="flex-1 bg-red-500/10 border border-red-500/50 hover:bg-red-500 hover:text-black text-red-500 py-2.5 rounded text-[10px] font-black tracking-widest uppercase transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                     <Zap size={14} /> Manual Debug
                  </button>
              </div>

              <div className="flex flex-col gap-1">
                 <label className="text-[10px] font-bold tracking-widest uppercase text-zinc-400 flex items-center justify-between">
                     <div className="flex items-center gap-2"><FolderOpen size={12} className="text-blue-500"/> Target File Path (Optional)</div>
                 </label>
                 <div className="flex gap-2">
                     <input 
                        value={filePath}
                        onChange={(e) => setFilePath(e.target.value)}
                        placeholder="Auto-filled by Hunt or paste manually..."
                        className="flex-1 bg-zinc-950 border border-zinc-800 px-3 py-2 text-[10px] font-mono text-zinc-300 placeholder-zinc-700 rounded focus:border-cyan-500 focus:outline-none shadow-inner"
                     />
                     <button 
                        onClick={handleLoadFile}
                        className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-3 py-2 rounded text-[10px] font-bold uppercase tracking-widest transition-colors"
                     >
                        Load
                     </button>
                 </div>
              </div>

              <div className="flex flex-col gap-1 flex-1">
                 <label className="text-[10px] font-bold tracking-widest uppercase text-zinc-400 flex items-center gap-2">
                     <Code size={12} className="text-zinc-500"/> Code Payload
                 </label>
                 <textarea 
                    value={brokenCode}
                    onChange={(e) => setBrokenCode(e.target.value)}
                    placeholder="Load a file, use Auto-Hunt, or paste code..."
                    className="w-full h-full min-h-[100px] bg-zinc-950 border border-zinc-800 px-3 py-2 text-[10px] text-zinc-100 placeholder-zinc-600 rounded focus:border-cyan-500 focus:outline-none font-mono resize-none custom-scrollbar shadow-inner"
                 />
              </div>

              <div className="mt-2 bg-black border border-zinc-800 rounded p-3 shadow-inner relative group">
                 <div className="flex items-center justify-between mb-2">
                    <div className="text-[9px] font-bold tracking-widest uppercase text-cyan-700">Agent Analysis</div>
                    <button 
                       onClick={handleCopyAnalysis} 
                       className="text-zinc-500 hover:text-cyan-400 transition-colors bg-zinc-900 border border-zinc-700 px-2 py-1 rounded flex items-center gap-1"
                       title="Copy to Clipboard"
                    >
                       {copied ? <><Check size={12} className="text-green-500"/> <span className="text-[9px] uppercase font-bold text-green-500">Copied</span></> : <><Copy size={12}/> <span className="text-[9px] uppercase font-bold">Copy</span></>}
                    </button>
                 </div>
                 <p className="text-xs text-zinc-300 leading-relaxed font-mono select-text whitespace-pre-wrap">
                    {analysis}
                 </p>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

export default DebuggerAgent;
