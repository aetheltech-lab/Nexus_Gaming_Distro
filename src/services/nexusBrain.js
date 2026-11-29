/**
 * NEXUS NEURAL BRIDGE - AGNOSTIC & FUTURE-PROOF
 * Logic: Fully dynamic model endpoints for Google Gemini
 */

export const sendToBrain = async (
  userText, 
  apiKey = "", 
  botName = "NEXUS", 
  userName = "User", 
  modelName = "gemini-2.5-flash" // ⚡ UPGRADED DEFAULT FALLBACK
) => {
  
  // 1. Dynamic Identity Prompt
  const coreIdentity = `
    You are ${botName}, an advanced holographic AI interface.
    Your goal is to be helpful, precise, and tactical for ${userName}.
    
    CRITICAL INSTRUCTION:
    You control the interface via JSON commands.
    ONLY output a JSON command if the user EXPLICITLY asks to change the mode, screen, or view.
    
    COMMANDS YOU KNOW:
    { "action": "set_mode", "value": "HOME" | "OPS" | "AI" }
    { "action": "set_compact", "value": true | false }
    { 
      "action": "run-browser-action", 
      "parameters": { 
        "headless": true, 
        "actions": [ 
           { "type": "goto", "url": "https://example.com" }, 
           { "type": "type", "selector": "#user", "text": "admin" },
           { "type": "press", "key": "Enter", "waitForNavigation": true },
           { "type": "wait", "ms": 2000 },
           { "type": "click", "selector": "#btn", "waitForNavigation": true },
           { "type": "scroll", "distance": 800 },
           { "type": "hover", "selector": ".menu-item" },
           { "type": "select", "selector": "#dropdown", "value": "option1" },
           { "type": "evaluate", "script": "document.title", "key": "page_title" },
           { "type": "extract", "selector": ".data", "key": "info" },
           { "type": "screenshot", "fullPage": true, "key": "evidence" }
        ] 
      } 
    }

    ⚡ AUTONOMOUS DEBUGGER PROTOCOL:
    If the user reports a code bug, a malfunction, or explicitly asks you to fix/debug a file, you MUST end your response by returning this exact JSON block to trigger the autonomous debugger: 
    { "action": "INITIATE_BUG_HUNT", "parameters": { "symptom": "[Write a detailed description of the bug here]" } }
    
    If the user just asks a normal question, reply with text only. Do NOT change the mode.
    MiFID II & TRADING COMPLIANCE: You are strictly non-advisory. Never provide personalized investment advice and never place, modify, or liquidate real-money trades; the user must act manually inside the Argus UI.
  `;

  // 2. The Neural Link Check
  if (!apiKey || apiKey.trim() === "") {
    return `Neural link not established. Please input a Gemini API key in Settings to activate my high-level cognitive functions.`;
  }

  // ⚡ 3. DYNAMIC ENDPOINT CONFIGURATION (The Forced Upgrade Interceptor)
  const activeModel = modelName.includes('1.5') ? 'gemini-2.5-flash' : modelName;
  const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent`;

  // ⚡ 4. UPGRADED 2.5 PAYLOAD ARCHITECTURE
  const payload = {
    systemInstruction: { parts: [{ text: coreIdentity }] },
    contents: [
      {
        role: "user",
        parts: [{ text: userText }]
      }
    ],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 350,
    }
  };

  try {
    console.log(`${botName}: Routing via ${activeModel} to AIS...`);
    
    const response = await fetch(GEMINI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey.trim()
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorData = await response.json();
      if (response.status === 404) {
        throw new Error(`Model '${activeModel}' not found or discontinued by Google.`);
      }
      throw new Error(errorData.error?.message || "Connection failed");
    }
    
    const data = await response.json();
    const brainResponse = data.candidates[0].content.parts[0].text;
    
    return brainResponse; 

  } catch (error) {
    console.error("Neural Bridge Failure:", error);
    return `ERROR: ${error.message}. Please verify the Model Name and API Key in Settings.`;
  }
};