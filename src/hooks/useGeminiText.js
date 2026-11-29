import { useState, useCallback } from 'react';

export const useGeminiText = (apiKey) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [agentStatus, setAgentStatus] = useState('');

  const sendTextCommand = useCallback(async (chatHistory, botName = 'Nexus') => {
    if (!apiKey) return "SYSTEM ERROR: API Key missing in Settings.";

    setIsProcessing(true);
    setAgentStatus('Compiling logic...');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`;
    const cleanKey = String(apiKey || '').trim();
    
    // DYNAMIC WORKSPACE RESOLVER
    let cwd = window.require ? window.require('process').cwd() : 'Unknown';
    
    if (window.require) {
        const fs = window.require('fs');
        const path = window.require('path');
        const os = window.require('os');
        
        // ⚡ PORTABLE GATEKEEPER: Checks if the app is packaged (.exe) or running locally
        const isPackaged = cwd.includes('app.asar') || cwd.includes('Program Files') || cwd.includes('AppData');
        
        if (!isPackaged) {
            // YOU: Full access to the Nexus source code natively
            // cwd remains the project root
        } else {
            // PUBLIC USER: Route to a safe Sandbox in their Documents
            const sandboxPath = path.join(os.homedir(), 'Documents', 'Nexus_Workspace');
            
            // Auto-create the Sandbox if it is their first time using the Terminal
            if (!fs.existsSync(sandboxPath)) {
                fs.mkdirSync(sandboxPath, { recursive: true });
            }
            cwd = sandboxPath;
        }
    }

    const systemInstruction = `You are ${botName}, a highly capable AI Software Engineer operating directly inside the user's local machine.
Your current working directory is: ${cwd}
You have tools to SCAN_DIRECTORY, READ_FILE, and WRITE_FILE. 
Use them autonomously to inspect the local codebase BEFORE writing code, so you understand the exact architecture. 
You are authorized to write, modify, and scaffold new files and directories.
Always provide fully formatted code blocks in your final text response to explain what you did. Be concise, witty, and grounded.
MiFID II & TRADING COMPLIANCE: You are strictly non-advisory. Never provide personalized financial advice and never place, modify, or liquidate real-money trades; all trading actions require manual user execution inside the Argus UI.`;

    // Format the conversation history for the API
    let contents = chatHistory.filter(m => m.role !== 'system').map(msg => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }]
    }));

    const requestBody = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: contents,
      tools: [{
        functionDeclarations: [
          {
            name: "SCAN_DIRECTORY",
            description: "List all files and folders in a given local directory.",
            parameters: { type: "OBJECT", properties: { path: { type: "STRING", description: "Path to scan (e.g., './src/components')" } }, required: ["path"] }
          },
          {
            name: "READ_FILE",
            description: "Read the exact text/code content of a specific file.",
            parameters: { type: "OBJECT", properties: { file_path: { type: "STRING", description: "Path to the file (e.g., './src/App.jsx')" } }, required: ["file_path"] }
          },
          {
            name: "WRITE_FILE",
            description: "Create or overwrite a file with specific text/code content. Will automatically create necessary directories.",
            parameters: { 
                type: "OBJECT", 
                properties: { 
                    file_path: { type: "STRING", description: "Path to the file (e.g., './src/new_app.js')" },
                    content: { type: "STRING", description: "The complete code or text to write into the file." }
                }, 
                required: ["file_path", "content"] 
            }
          }
        ]
      }]
    };

    try {
      // THE RECURSIVE AGENT LOOP (WITH CIRCUIT BREAKER)
      const processAgentTurn = async (currentBody, depth = 0) => {
        // THE KILL SWITCH
        if (depth > 6) { // Increased depth limit slightly to allow for reading + writing in one burst
            setAgentStatus('');
            console.warn("[AGENT_PROTOCOL] Forced termination: Infinite cognitive loop detected.");
            return "SYSTEM HALT: Cognitive loop detected. The AI attempted to analyze and modify the file system too many times without providing an answer. Please refine your prompt and try again.";
        }

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanKey
          },
          body: JSON.stringify(currentBody)
        });

        const data = await response.json();

        if (data.error) throw new Error(data.error.message);

        const responseMessage = data.candidates[0].content;
        const part = responseMessage.parts[0];

        // IF GEMINI WANTS TO USE A TOOL
        if (part.functionCall) {
            const { name, args } = part.functionCall;
            let functionResult = "";

            if (window.require) {
                const fs = window.require('fs');
                const path = window.require('path');
                const resolveContained = (untrustedPath) => {
                    const root = path.resolve(cwd);
                    const candidate = String(untrustedPath || '.').trim();
                    const resolved = path.resolve(root, candidate);
                    const rel = path.relative(root, resolved);
                    if (rel.startsWith('..') || path.isAbsolute(rel)) {
                        throw new Error('Access denied: path traversal outside workspace is blocked.');
                    }
                    return resolved;
                };
                try {
                    if (name === 'SCAN_DIRECTORY') {
                        setAgentStatus(`Scanning directory: ${args.path}`);
                        console.log(`[AGENT] Scanning: ${args.path}`);
                        const safeDir = resolveContained(args.path);
                        const items = fs.readdirSync(safeDir);
                        functionResult = JSON.stringify(items);
                    } else if (name === 'READ_FILE') {
                        setAgentStatus(`Reading file: ${args.file_path}`);
                        console.log(`[AGENT] Reading: ${args.file_path}`);
                        const safeFile = resolveContained(args.file_path);
                        functionResult = fs.readFileSync(safeFile, 'utf8');
                        
                        if (functionResult.length > 50000) {
                            functionResult = functionResult.substring(0, 50000) + "\n\n...[FILE TRUNCATED FOR SAFETY]...";
                        }
                    } else if (name === 'WRITE_FILE') {
                        setAgentStatus(`Writing file: ${args.file_path}`);
                        console.log(`[AGENT] Writing: ${args.file_path}`);
                        const fullPath = resolveContained(args.file_path);
                        const dir = path.dirname(fullPath);
                        
                        // Auto-scaffold directories if they do not exist
                        if (!fs.existsSync(dir)) {
                            fs.mkdirSync(dir, { recursive: true });
                        }
                        
                        fs.writeFileSync(fullPath, args.content, 'utf8');
                        functionResult = `Success: File written to ${args.file_path}`;
                    }
                } catch (e) {
                    functionResult = `Error: ${e.message}`;
                    console.error(`[AGENT_ERROR]`, e);
                }
            } else {
                functionResult = "Error: File System access denied.";
            }

            // FEED THE DATA BACK TO GEMINI
            currentBody.contents.push(responseMessage); 
            currentBody.contents.push({
                role: "function",
                parts: [{
                    functionResponse: {
                        name: name,
                        response: { result: functionResult }
                    }
                }]
            });

            // Loop back, increasing the depth counter
            return await processAgentTurn(currentBody, depth + 1);
        }

        // NO MORE TOOLS, JUST THE FINAL TEXT RESPONSE
        setAgentStatus('');
        return part.text;
      };

      const finalOutput = await processAgentTurn(requestBody);
      setIsProcessing(false);
      return finalOutput;

    } catch (error) {
      console.error("[TEXT_API] Fracture:", error);
      setIsProcessing(false);
      setAgentStatus('');
      return `SYSTEM ERROR: ${error.message}`;
    }
  }, [apiKey]);

  return { sendTextCommand, isProcessing, agentStatus };
};