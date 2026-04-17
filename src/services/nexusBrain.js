/**
 * NEXUS NEURAL BRIDGE - AGNOSTIC & FUTURE-PROOF
 * Logic: Fully dynamic model endpoints for Google Gemini
 */

export const sendToBrain = async (
  userText, 
  apiKey = "", 
  botName = "NEXUS", 
  userName = "User", 
  modelName = "gemini-1.5-flash" // Default fallback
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
    
    If the user just asks a question, reply with text only. Do NOT change the mode.
  `;

  // 2. The Neural Link Check
  if (!apiKey || apiKey.trim() === "") {
    return `Neural link not established. Please input a Gemini API key in Settings to activate my high-level cognitive functions.`;
  }

  // ⚡ 3. DYNAMIC ENDPOINT CONFIGURATION
  // This allows the user to switch models (e.g., to gemini-2.0-pro) without a code update.
  const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

  const payload = {
    contents: [
      {
        parts: [{ text: `${coreIdentity}\n\nUser (${userName}): ${userText}\n${botName}:` }]
      }
    ],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 350,
    }
  };

  try {
    console.log(`${botName}: Routing via ${modelName} to AIS...`);
    
    const response = await fetch(GEMINI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorData = await response.json();
      // Handle the "Model Discontinued" or "Invalid Model" error specifically
      if (response.status === 404) {
        throw new Error(`Model '${modelName}' not found or discontinued by Google.`);
      }
      throw new Error(errorData.error?.message || "Connection failed");
    }
    
    const data = await response.json();
    const brainResponse = data.candidates[0].content.parts[0].text;
    
    return brainResponse; 

  } catch (error) {
    console.error("Neural Bridge Failure:", error);
    return `ERROR: ${error.message}. Sir, please verify the Model Name and API Key in Settings.`;
  }
};