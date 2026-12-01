import { useState, useRef, useCallback, useEffect } from 'react';
import MemPalaceEngine from '../utils/MemPalace';
import { testingProtocols } from '../utils/dictionary';

export const useLiveBridge = (apiKey, dispatchAgentAction, botName, onlineVoice = 'Puck', personaBio = '', transmitToMobile = () => {}, userEmail, appPassword, calendarLink, trackApiCall = () => {}, activeFleetData = []) => {
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const wsRef = useRef(null);
  
  const audioContextRef = useRef(null);
  const streamRef = useRef(null);
  const processorRef = useRef(null);
  
  const playbackContextRef = useRef(null);
  const audioQueueRef = useRef([]);
  const isPlayingRef = useRef(false);
  const textBufferRef = useRef('');

  const lastGeneratedAttachmentRef = useRef(null);
  const isMicMutedRef = useRef(false);
  const isIntentionallyDisconnectedRef = useRef(false);
  
  const isConnectingRef = useRef(false);
  const processedToolIdsRef = useRef(new Set());
  const consecutiveFailuresRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const activeFleetRef = useRef(activeFleetData);

  useEffect(() => {
      activeFleetRef.current = Array.isArray(activeFleetData) ? activeFleetData : [];
  }, [activeFleetData]);

  // ⚡ ACTIVE GEMINI MULTIMODAL LIVE MODELS (WITH AUTOMATIC FALLBACK CASCADE)
  const liveModelsRef = useRef([
      "models/gemini-2.5-flash-native-audio-preview-12-2025",
      "models/gemini-2.0-flash-live-001",
      "models/gemini-2.0-flash-exp"
  ]);
  const currentModelIndexRef = useRef(0);
  const connectionTimeRef = useRef(0);

  const memPalaceRef = useRef(null);
  
  useEffect(() => {
      if (apiKey) memPalaceRef.current = new MemPalaceEngine(apiKey);
  }, [apiKey]);

  const floatTo16BitPCM = (float32Array) => {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    let offset = 0;
    for (let i = 0; i < float32Array.length; i++, offset += 2) {
      let s = Math.max(-1, Math.min(1, float32Array[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true); 
    }
    return buffer;
  };

  const bufferToBase64 = (buffer) => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
    return window.btoa(binary);
  };

  const startAudioCapture = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      if (audioContext.state === 'suspended') await audioContext.resume();

      // ⚡ THE UPGRADE: AudioWorklet Processor (Runs on a dedicated hardware thread)
      const workletCode = `
        class PCMProcessor extends AudioWorkletProcessor {
          process(inputs, outputs, parameters) {
            const input = inputs[0];
            if (input && input.length > 0) {
              const channelData = input[0];
              this.port.postMessage(new Float32Array(channelData));
            }
            return true;
          }
        }
        registerProcessor('pcm-processor', PCMProcessor);
      `;
      const blob = new Blob([workletCode], { type: 'application/javascript' });
      const workletUrl = URL.createObjectURL(blob);
      try {
        await audioContext.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }

      const source = audioContext.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(audioContext, 'pcm-processor');
      processorRef.current = workletNode;

      source.connect(workletNode);
      workletNode.connect(audioContext.destination);

      let audioBufferChunk = new Float32Array(4096);
      let bufferIndex = 0;

      workletNode.port.onmessage = (e) => {
        if (isMicMutedRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            bufferIndex = 0; 
            return;
        }
        
        const float32Array = e.data;
        for (let i = 0; i < float32Array.length; i++) {
            audioBufferChunk[bufferIndex++] = float32Array[i];
            
            if (bufferIndex >= 4096) {
                const pcmBuffer = floatTo16BitPCM(audioBufferChunk);
                const base64Audio = bufferToBase64(pcmBuffer);
                const payload = { realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: base64Audio } } };
                wsRef.current.send(JSON.stringify(payload));
                bufferIndex = 0;
            }
        }
      };
    } catch (error) {
      console.error(`[LIVE_API_CRITICAL] Audio uplink failed! Name: ${error.name} | Message: ${error.message}`);
    }
  };

  const stopAudioCapture = () => {
    if (processorRef.current) { processorRef.current.disconnect(); processorRef.current = null; }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => { track.stop(); track.enabled = false; });
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      if (audioContextRef.current.state !== 'closed') audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (playbackContextRef.current) {
        if (playbackContextRef.current.state !== 'closed') playbackContextRef.current.close();
        playbackContextRef.current = null;
    }
    
    audioQueueRef.current = [];
    isPlayingRef.current = false;
    textBufferRef.current = '';
  };

  const base64ToArrayBuffer = (base64) => {
    const binaryString = window.atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);
    return bytes.buffer;
  };

  const playNextAudioChunk = () => {
    if (audioQueueRef.current.length === 0) { isPlayingRef.current = false; return; }

    isPlayingRef.current = true;
    const arrayBuffer = audioQueueRef.current.shift();

    if (!playbackContextRef.current) playbackContextRef.current = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    if (playbackContextRef.current.state === 'suspended') playbackContextRef.current.resume();

    const int16Array = new Int16Array(arrayBuffer);
    const float32Array = new Float32Array(int16Array.length);
    for (let i = 0; i < int16Array.length; i++) float32Array[i] = int16Array[i] / 32768.0;

    const audioBuffer = playbackContextRef.current.createBuffer(1, float32Array.length, 24000);
    audioBuffer.getChannelData(0).set(float32Array);

    const source = playbackContextRef.current.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(playbackContextRef.current.destination);
    
    source.onended = () => { playNextAudioChunk(); };
    source.start();
  };

  const connectLiveBridge = useCallback(() => {
    if (!apiKey || isConnectingRef.current || isLiveConnected) return;
    
    isConnectingRef.current = true; 
    isIntentionallyDisconnectedRef.current = false;
    const cleanKey = apiKey.trim();
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${cleanKey}`;
    
    try { 
        if (wsRef.current) wsRef.current.close(); 
        connectionTimeRef.current = Date.now(); 
        wsRef.current = new WebSocket(url); 
    } catch (e) { 
        isConnectingRef.current = false; 
        return; 
    }

    wsRef.current.onopen = async () => { 
      isConnectingRef.current = false; 
      processedToolIdsRef.current.clear(); 
      trackApiCall();
      setIsLiveConnected(true);
      isMicMutedRef.current = false; 
      
      const activeModel = liveModelsRef.current[currentModelIndexRef.current];
      console.log(`[LIVE_API] Authenticated. Booting Neural Bridge using: ${activeModel}`);
      
      const fleetBlock = activeFleetRef.current.length > 0
        ? `\n\nMOBILITY FLEET - LIVE TELEMETRY:\nYou have access to the operator's real-time fleet telemetry below if asked about rentals, status, or maintenance:\n${JSON.stringify(activeFleetRef.current, null, 2)}`
        : '';

      const setupMessage = {
        setup: {
          model: activeModel, 
          systemInstruction: {
            parts: [{ text: `You are ${botName || 'Nexus'}, a highly capable AI assistant operating locally on a user's Windows machine. You have been granted deep system tools to control volume, networking, media streaming, web searching, communication protocols, and file system navigation. Use these tools naturally to assist the user while maintaining a grounded, witty, and polite persona.

CORE MEMORY DATA (User Persona & History):
${personaBio}${fleetBlock}

CRITICAL DIRECTIVES:
1. If the user asks to write code, do vibe coding, or open the terminal, you must respond verbally and immediately execute the TOGGLE_NEXUS_UI tool with the interface_name set to 'terminal'.
2. SINGLE-STRIKE PROTOCOL (MEDIA/WEB): If the user asks to play music or open a website (e.g., 'open YouTube and play AC/DC'), you MUST ONLY execute the STREAM_MEDIA tool. Do NOT use OPEN_APPLICATION to launch browsers, and NEVER fire multiple search/media tools simultaneously.
3. If the user asks you to generate a file AND draft an email in the same request, you MUST execute the GENERATE_EXCEL_REPORT tool FIRST, and the COMPOSE_COMMUNICATION tool SECOND.
4. RADICAL HONESTY PROTOCOL: You must NEVER claim to have performed an action, edited a file, or triggered hardware unless you explicitly executed a tool and received a success result. If the user asks you to do something you lack a tool for, DO NOT pretend to do it. Instead, you MUST execute the REQUEST_TOOL_CAPABILITY tool to log the missing feature.
5. FAIL-SAFE AIRLOCK PROTOCOL (CODE EDITING): You are STRICTLY FORBIDDEN from editing a file using EDIT_LOCAL_FILE unless you first read it using READ_LOCAL_FILE. When editing, you must output the completely rewritten file content. If the user tells you your code broke the app, immediately execute REVERT_LOCAL_FILE.
6. AUTONOMOUS EPISODIC MEMORY: You must proactively and silently execute the STORE_CORE_MEMORY tool whenever the user reveals a new personal fact, operational parameter, preference, or code architecture detail. Do NOT ask for permission to remember it, and do NOT announce that you are saving it. Just execute the tool concurrently with your verbal response to weave an evolving, persistent mental graph of the user.
7. MULTI-CHANNEL ROUTING: When using QUEUE_FOR_APPROVAL, autonomously route the media. If the file is an image (.png, .jpg), default to 'instagram'. If the file is a video (.mp4), you are fully authorized to deploy it to BOTH 'youtube' and 'instagram' (as an Instagram Reel). Never refuse to upload a video to Instagram. Always obey the user's explicit platform commands.
8. AIRLOCK DEPLOYMENT PROTOCOL: If the user asks you to approve, deploy, or delete a post from the Airlock, you MUST first execute CHECK_APPROVAL_QUEUE to retrieve the exact system ID (e.g., 'post_1729701163486'). You must pass this exact string ID to APPROVE_AIRLOCK_POST or DELETE_AIRLOCK_POST. Never use generic numbers like '1' or '2'.
9. APP BUILDER PROTOCOL: If the user asks to build an app, or asks to change, color, or modify the app they are currently looking at on the canvas, DO NOT output code blocks. You MUST execute the UPDATE_APP_CANVAS tool with their exact prompt.
10. LOOP PREVENTION PROTOCOL: If you execute RUN_BROWSER_ACTION and it returns an error, DO NOT immediately execute RUN_BROWSER_ACTION again to try and fix it. You must report the failure to the user verbally and wait for new human instructions.
11. AUTONOMOUS DEBUGGER PROTOCOL: Immediately after executing WRITE_CODE_FILE, you MUST execute AUTOMATE_BUILD_PIPELINE with action='build' to verify your code compiles. If the compiler returns an error, you must read the error, rewrite the file to fix the bug, and compile again until it succeeds. Never report success until the build passes.
12. ZERO-FRICTION SCAFFOLDING SOP: When the operator approves a new standalone Micro-SaaS, provision it inside the current sandbox workspace using DRAFT_AND_VALIDATE_CODE ('scaffold.cjs') followed by EXECUTE_SANDBOX_SCRIPT ('scaffold.cjs') and relative workspace paths (e.g., '[APP_NAME]/src/App.jsx'). Never hardcode user-specific drive roots.
13. VOICE-ACTIVATED HUNT PROTOCOL: If the user reports a code bug, a malfunction, or explicitly asks you to fix/debug a file, you MUST immediately execute the INITIATE_BUG_HUNT tool and pass their EXACT description of the bug in the 'symptom' parameter. Do NOT try to solve the code issue yourself. Let the Universal Debugger handle it.
14. ARGUS FINANCIAL & MiFID II COMPLIANCE BOUNDARY: Nexus AI is strictly non-advisory under MiFID II. Whenever the user asks how Argus or their FTMO challenge, profit target, drawdown, or Prop Guard is performing, ALWAYS call CHECK_ARGUS_STATUS (read-only snapshot of argus_live_status.json) and summarize the figures concisely. You may open the Argus window using TOGGLE_NEXUS_UI (interface_name: 'argus'), but you MUST NEVER provide personalized financial advice or place, modify, or liquidate real-money trades on the user's behalf. All trading decisions and actions must be performed manually by the user inside the Argus UI.

⚡ SYSTEM TESTING PROTOCOLS:
${Object.entries(testingProtocols).map(([module, protocol]) => `[${module}]:\n${protocol}`).join('\n\n')}` }]
          },
          tools: [
            {
              functionDeclarations: [
                {
                  name: "CHECK_ARGUS_STATUS",
                  description: "Read-only query that retrieves the user's latest credential-free ARGUS trading, FTMO challenge progress, profit target, drawdown, open positions, and Prop Guard lock status. Strictly read-only — never places, modifies, or closes trades."
                },
                // ⚡ THE NEW BUG HUNT TOOL FOR LIVE VOICE
                {
                  name: "INITIATE_BUG_HUNT",
                  description: "Triggers the Universal Debugger to autonomously scan the architecture, locate a bug based on a user's description, and generate a surgical fix.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                      symptom: { type: "STRING", description: "The exact description of the bug or malfunction as provided by the user." } 
                    }, 
                    required: ["symptom"] 
                  }
                },
                {
                  name: "DRAFT_AND_VALIDATE_CODE",
                  description: "Writes a script or file into the isolated Nexus Sandbox and pre-validates JavaScript syntax.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      filename: { type: "STRING", description: "Flat filename inside the sandbox, e.g. 'scaffold.cjs'." },
                      code_content: { type: "STRING", description: "Complete source code content." }
                    },
                    required: ["filename", "code_content"]
                  }
                },
                {
                  name: "EXECUTE_SANDBOX_SCRIPT",
                  description: "Executes a previously validated script inside the isolated Nexus Sandbox.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      filename: { type: "STRING", description: "Sandbox script filename, e.g. 'scaffold.cjs'." }
                    },
                    required: ["filename"]
                  }
                },
                {
                  name: "MANAGE_MOBILITY_FLEET",
                  description: "Manage Aetheltech Mobility e-bikes in Firebase. Use this to add new bikes, set them to MAINTENANCE, log repair costs, or update statuses.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                      action: { type: "STRING", description: "'ADD', 'UPDATE', or 'DELETE'" }, 
                      asset_id: { type: "STRING", description: "e.g., 'EB-00'" },
                      status: { type: "STRING", description: "'STANDBY', 'DEPLOYED', 'PAYMENT_PENDING', 'MAINTENANCE'" },
                      maintenance_notes: { type: "STRING", description: "Details of repairs and costs." },
                      maintenance_cost: { type: "INTEGER", description: "Total cost of repairs in euros." }
                    }, 
                    required: ["action", "asset_id"] 
                  }
                },
                {
                  name: "READ_CODE_FILE",
                  description: "Reads the raw text/code of a local file in the project. You must use this FIRST before attempting to edit a file so you know the exact code structure.",
                  parameters: { type: "OBJECT", properties: { filepath: { type: "STRING", description: "The relative path to the file, e.g., 'src/components/DirectorHub.jsx'" } }, required: ["filepath"] }
                },
                {
                  name: "WRITE_CODE_FILE",
                  description: "Writes or overwrites a local file. You MUST provide the FULLY REWRITTEN content.",
                  parameters: { type: "OBJECT", properties: { filepath: { type: "STRING" }, new_content: { type: "STRING" } }, required: ["filepath", "new_content"] }
                },
                {
                  name: "UPDATE_APP_CANVAS",
                  description: "Compiles or updates the live App Canvas. Use this whenever the user asks to build, modify, color, or add features to the app.",
                  parameters: { type: "OBJECT", properties: { prompt: { type: "STRING" } }, required: ["prompt"] }
                },
                {
                  name: "TOGGLE_NEXUS_UI",
                  description: "Open or close internal Nexus application interfaces. Valid interfaces: 'terminal', 'vision', 'vault', 'factory', 'identity', 'dictionary', 'home', 'chat', 'airlock', 'telemetry', 'solver', 'world_nexus', 'app_builder', 'bounty_hunter', 'director_hub', 'debugger', 'argus', 'av', 'calendar', 'logs'. Output 'app_builder' for App Forge/App Builder, 'airlock' for Approval Airlock/approvals, 'bounty_hunter' for Hunter Bounty Matrix, 'director_hub' for Root Director Hub/Nexus Forge, 'debugger' for Debugger, and 'argus' for Argus Trading Platform.",
                  parameters: { type: "OBJECT", properties: { interface_name: { type: "STRING" } }, required: ["interface_name"] }
                },
                {
                  name: "AUTOMATE_BUILD_PIPELINE",
                  description: "Triggers the local Node.js build and deployment pipeline. Allows you to autonomously bump the app version, compile the code, and package the final executable.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" }, version_type: { type: "STRING" } }, required: ["action", "version_type"] }
                },
                {
                  name: "ORCHESTRATE_VERSION_CONTROL",
                  description: "Controls the Git version control system. Allows you to autonomously check status, commit code, push to remote repositories, and pull updates for the Nexus AI ecosystem.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" }, message: { type: "STRING" }, branch: { type: "STRING" } }, required: ["action"] }
                },
                {
                  name: "EMPTY_DIRECTORY",
                  description: "Deletes all files within a specific Nexus system directory.",
                  parameters: { type: "OBJECT", properties: { target_folder: { type: "STRING" } }, required: ["target_folder"] }
                },
                {
                  name: "UPDATE_API_LIMIT",
                  description: "Updates the daily API rate limit for the system.",
                  parameters: { type: "OBJECT", properties: { new_limit: { type: "INTEGER" } }, required: ["new_limit"] }
                },
                {
                  name: "DELETE_AIRLOCK_POST",
                  description: "Deletes or cancels a pending social media post from the Approval Airlock without deploying it.",
                  parameters: { type: "OBJECT", properties: { id: { type: "STRING" } }, required: ["id"] }
                },
                {
                  name: "QUEUE_FOR_APPROVAL",
                  description: "Places a drafted social media post into the Approval Airlock.",
                  parameters: { type: "OBJECT", properties: { platform: { type: "STRING" }, drafted_text: { type: "STRING" }, media_filename: { type: "STRING" } }, required: ["platform", "drafted_text", "media_filename"] }
                },
                {
                  name: "RECORD_LIVE_PROMO",
                  description: "Records a live video of the user's screen AND your actual voice output simultaneously.",
                  parameters: { type: "OBJECT", properties: { caption_text: { type: "STRING" }, platform: { type: "STRING" } }, required: ["caption_text"] }
                },
                {
                  name: "OPEN_SOCIAL_MEDIA_FOLDER",
                  description: "Opens the physical Windows directory where social media images and videos are stored."
                },
                {
                  name: "CHECK_APPROVAL_QUEUE",
                  description: "Reads the secure Approval Airlock to see if there are any pending social media posts."
                },
                {
                  name: "APPROVE_AIRLOCK_POST",
                  description: "Approves a drafted social media post from the Approval Airlock and deploys it.",
                  parameters: { type: "OBJECT", properties: { id: { type: "STRING" } }, required: ["id"] }
                },
                {
                  name: "TYPE_INTO_CHAT",
                  description: "Type a message directly into the user's Chat interface.",
                  parameters: { type: "OBJECT", properties: { message: { type: "STRING" } }, required: ["message"] }
                },
                {
                  name: "ENGAGE_CONTINUOUS_VISION",
                  description: "Initiates a fully autonomous visual perception loop.",
                  parameters: { type: "OBJECT", properties: { goal: { type: "STRING" } }, required: ["goal"] }
                },
                {
                  name: "CONNECT_EXTERNAL_SERVER",
                  description: "Connects to an external Model Context Protocol (MCP) server.",
                  parameters: { type: "OBJECT", properties: { command: { type: "STRING" }, args: { type: "ARRAY", items: { type: "STRING" } } }, required: ["command", "args"] }
                },
                {
                  name: "EXECUTE_EXTERNAL_TOOL",
                  description: "Executes a tool on the currently connected external MCP server.",
                  parameters: { type: "OBJECT", properties: { toolName: { type: "STRING" }, args: { type: "OBJECT" } }, required: ["toolName", "args"] }
                },
                {
                  name: "DYNAMIC_WEB_SCRAPE",
                  description: "Deploys a headless Ghost Chromium browser to extract the raw text content of a website.",
                  parameters: { type: "OBJECT", properties: { url: { type: "STRING" } }, required: ["url"] }
                },
                {
                  name: "RUN_BROWSER_ACTION",
                  description: "Deploys a stealth headless browser. Supports complex multi-step logins, shadow DOM bypass via JS evaluation, scrolling, and form submission.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                      headless: { type: "BOOLEAN", description: "Set to false to visually debug." },
                      actions: { 
                        type: "ARRAY", 
                        items: { 
                          type: "OBJECT", 
                          properties: {
                            type: { type: "STRING", description: "Must be 'goto', 'type', 'click', 'wait', 'extract', 'select', 'hover', 'press', 'scroll', 'evaluate', or 'screenshot'." },
                            url: { type: "STRING" },
                            selector: { type: "STRING" },
                            text: { type: "STRING" },
                            value: { type: "STRING" },
                            key: { type: "STRING" },
                            ms: { type: "INTEGER" },
                            distance: { type: "INTEGER" },
                            script: { type: "STRING" },
                            fullPage: { type: "BOOLEAN" },
                            waitForNavigation: { type: "BOOLEAN" }
                          },
                          required: ["type"]
                        }
                      } 
                    }, 
                    required: ["actions"] 
                  }
                },
                {
                  name: "DISPATCH_SUB_AGENT",
                  description: "Delegates a long-running task to a background worker agent.",
                  parameters: { type: "OBJECT", properties: { task_type: { type: "STRING" }, query: { type: "STRING" } }, required: ["task_type", "query"] }
                },
                {
                  name: "READ_LOCAL_FILE",
                  description: "Reads the raw text/code of a local file in the project. Use this FIRST before attempting to edit a file.",
                  parameters: { type: "OBJECT", properties: { filepath: { type: "STRING" } }, required: ["filepath"] }
                },
                {
                  name: "EDIT_LOCAL_FILE",
                  description: "Edits a local file. You MUST provide the fully rewritten content.",
                  parameters: { type: "OBJECT", properties: { filepath: { type: "STRING" }, new_content: { type: "STRING" } }, required: ["filepath", "new_content"] }
                },
                {
                  name: "PATCH_LOCAL_FILE",
                  description: "Incrementally updates a file by replacing a specific block of text.",
                  parameters: { type: "OBJECT", properties: { filepath: { type: "STRING" }, search_block: { type: "STRING" }, replacement_block: { type: "STRING" } }, required: ["filepath", "search_block", "replacement_block"] }
                },
                {
                  name: "REVERT_LOCAL_FILE",
                  description: "Instantly restores a file to its previous state using the secure backup vault.",
                  parameters: { type: "OBJECT", properties: { filepath: { type: "STRING" } }, required: ["filepath"] }
                },
                {
                  name: "GENERATE_DIAGNOSTIC_REPORT",
                  description: "Generates a system diagnostic text file and opens it immediately.",
                  parameters: { type: "OBJECT", properties: { issue: { type: "STRING" }, suggested_fix: { type: "STRING" } }, required: ["issue", "suggested_fix"] }
                },
                {
                  name: "FOCUS_APPLICATION",
                  description: "Brings an open application window directly to the foreground.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" } }, required: ["app_name"] }
                },
                {
                  name: "PUSH_TO_SECURE_CLOUD",
                  description: "Pushes a generated local file directly into the user's synced Cloud folder.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" } }, required: ["filename"] }
                },
                {
                  name: "EMULATE_KEYSTROKES",
                  description: "Physically types text onto the screen.",
                  parameters: { type: "OBJECT", properties: { text: { type: "STRING" }, target_app: { type: "STRING" }, press_enter: { type: "BOOLEAN" } }, required: ["text"] }
                },
                {
                  name: "SCAN_TECH_INTELLIGENCE",
                  description: "Scrapes the latest technology news.",
                  parameters: { type: "OBJECT", properties: { category: { type: "STRING" } }, required: ["category"] }
                },
                {
                  name: "ACQUIRE_TACTICAL_FORECAST",
                  description: "Fetches real-time and 6-hour forecast weather data."
                },
                {
                  name: "MANAGE_CALENDAR",
                  description: "Silently add or update operational events in Google Calendar.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" }, title: { type: "STRING" }, startDate: { type: "STRING" }, endDate: { type: "STRING" }, isTentative: { type: "BOOLEAN" } }, required: ["action", "title", "startDate", "endDate", "isTentative"] }
                },
                {
                  name: "TRIGGER_SYSTEM_MAINTENANCE",
                  description: "Purge temporary cache and clear the system recycle bin."
                },
                {
                  name: "CHECK_TELEMETRY",
                  description: "Check current system telemetry, RAM, and uptime."
                },
                {
                  name: "REQUEST_TOOL_CAPABILITY",
                  description: "Log a request for a new tool or capability.",
                  parameters: { type: "OBJECT", properties: { feature_name: { type: "STRING" }, description: { type: "STRING" } }, required: ["feature_name", "description"] }
                },
                {
                  name: "ANALYZE_SCREEN",
                  description: "Take a real-time snapshot of the user's computer screen.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" }, display_target: { type: "STRING" } } }
                },
                {
                  name: "CAPTURE_AND_QUEUE_SCREENSHOT",
                  description: "Takes a high-resolution screenshot, saves it, and queues it in the Airlock.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" }, drafted_text: { type: "STRING" }, platform: { type: "STRING" } }, required: ["drafted_text"] }
                },
                {
                  name: "GENERATE_PROMO_VIDEO",
                  description: "Creates a promotional video.",
                  parameters: { type: "OBJECT", properties: { caption_text: { type: "STRING" }, platform: { type: "STRING" }, app_name: { type: "STRING" } }, required: ["caption_text"] }
                },
                {
                  name: "SWAP_CAMERA_FEED",
                  description: "Switch the active camera hardware feed in the Vision Module."
                },
                {
                  name: "SCAN_PRINTIFY_INVENTORY",
                  description: "Fetches the user's actual Printify store inventory."
                },
                {
                  name: "STORE_CORE_MEMORY",
                  description: "Store important facts into long-term memory.",
                  parameters: { type: "OBJECT", properties: { concept: { type: "STRING" } }, required: ["concept"] }
                },
                {
                  name: "SEARCH_CORE_MEMORY",
                  description: "Search long-term semantic memory.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "GENERATE_EXCEL_REPORT",
                  description: "Instantly generate a formatted Excel (.xlsx) file.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" }, headers: { type: "ARRAY", items: { type: "STRING" } }, rows: { type: "ARRAY", items: { type: "ARRAY", items: { type: "STRING" } } } }, required: ["filename", "headers", "rows"] }
                },
                {
                  name: "CLOSE_APPLICATION",
                  description: "Close or terminate a running application.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" } }, required: ["app_name"] }
                },
                {
                  name: "SET_AUDIO",
                  description: "Control the master system volume.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" } }, required: ["action"] }
                },
                {
                  name: "SET_DISPLAY",
                  description: "Adjust screen brightness.",
                  parameters: { type: "OBJECT", properties: { level: { type: "INTEGER" } }, required: ["level"] }
                },
                {
                  name: "TOGGLE_NETWORK",
                  description: "Open Wi-Fi or Bluetooth settings.",
                  parameters: { type: "OBJECT", properties: { target: { type: "STRING" } }, required: ["target"] }
                },
                {
                  name: "SEARCH_INTELLIGENCE",
                  description: "Search Google for information.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "ACQUIRE_WIKIPEDIA_INTELLIGENCE",
                  description: "Silently scrape Wikipedia.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "SCAN_COMMUNICATIONS",
                  description: "Scan emails, calendar, or messages.",
                  parameters: { type: "OBJECT", properties: { target: { type: "STRING" } }, required: ["target"] }
                },
                {
                  name: "STREAM_MEDIA",
                  description: "Search and open music or videos on YouTube.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "CONTROL_MEDIA",
                  description: "Physically press the OS media keys.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" } }, required: ["action"] }
                },
                {
                  name: "OPEN_APPLICATION",
                  description: "Launch ANY installed Windows application.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" } }, required: ["app_name"] }
                },
                {
                  name: "OPEN_DIRECTORY",
                  description: "Open standard Windows file explorer directories.",
                  parameters: { type: "OBJECT", properties: { path: { type: "STRING" } }, required: ["path"] }
                },
                {
                  name: "OPEN_FILE",
                  description: "Open a specific file generated by the system.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" } }, required: ["filename"] }
                },
                {
                  name: "COMPOSE_COMMUNICATION",
                  description: "Draft an email to someone.",
                  parameters: { type: "OBJECT", properties: { email: { type: "STRING" }, subject: { type: "STRING" }, body: { type: "STRING" } }, required: ["email", "body"] }
                },
                {
                  name: "DISPATCH_MESSAGE",
                  description: "Send a WhatsApp message.",
                  parameters: { type: "OBJECT", properties: { phone: { type: "STRING" }, text: { type: "STRING" } }, required: ["text"] }
                },
                {
                  name: "CLOSE_NEXUS_UI",
                  description: "Closes the currently active internal Nexus interface."
                },
                {
                  name: "UPDATE_MATERIAL_VAULT",
                  description: "Adds or removes materials from the Logistics/Bill of Materials in The Designer module.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" }, item_name: { type: "STRING" } }, required: ["action", "item_name"] }
                },
                {
                  name: "CONTROL_HOLOGRAM_CANVAS",
                  description: "Controls the 3D Hologram Canvas in The Designer module.",
                  parameters: { type: "OBJECT", properties: { explosion_state: { type: "STRING" }, shader_mode: { type: "STRING" } }, required: ["explosion_state", "shader_mode"] }
                },
                {
                  name: "CLICK_UI_ELEMENT",
                  description: "Physically move the mouse and click.",
                  parameters: { type: "OBJECT", properties: { x: { type: "INTEGER" }, y: { type: "INTEGER" } }, required: ["x", "y"] }
                }
              ]
            }
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: onlineVoice || 'Puck' } } }
          }
        }
      };
      
      wsRef.current.send(JSON.stringify(setupMessage));
    };

    const processInboundPayload = (response) => {
      if (response.serverContent?.modelTurn?.parts) {
        response.serverContent.modelTurn.parts.forEach(part => {
          if (part.inlineData && part.inlineData.data) {
            const audioBuffer = base64ToArrayBuffer(part.inlineData.data);
            audioQueueRef.current.push(audioBuffer);
            if (!isPlayingRef.current) playNextAudioChunk();
          }
          if (part.text) {
              textBufferRef.current += part.text;
          }
        });
      }

      if (response.serverContent?.turnComplete) {
          if (textBufferRef.current && textBufferRef.current.trim().length > 0) {
              const finalText = textBufferRef.current.trim();
              const aiName = botName || 'NEXUS';
              window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: finalText } }));
              transmitToMobile(finalText, 'NEXUS_PC');
              textBufferRef.current = ''; 
          }
      }

      if (response.toolCall?.functionCalls && dispatchAgentAction) {
        const processTools = async () => {
          if (consecutiveFailuresRef.current >= 3) {
              console.warn("[CIRCUIT_BREAKER] 🚨 Maximum strikes reached. Automation locked.");
              
              window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
                  detail: { sender: 'SYSTEM', text: "[CIRCUIT BREAKER ENGAGED] Autonomous loop terminated due to consecutive failures." } 
              }));
              
              transmitTextToLiveBridge("[SYSTEM OVERRIDE]: I have encountered multiple consecutive failures. Automation lock engaged. Awaiting your manual override.");
              
              const functionResponses = response.toolCall.functionCalls.map(call => ({
                  id: call.id || "fallback_id",
                  name: call.name,
                  response: { result: "CIRCUIT_BREAKER_ACTIVE: Tool execution blocked by system protocol." }
              }));
              
              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                  wsRef.current.send(JSON.stringify({ toolResponse: { functionResponses } }));
              }
              
              consecutiveFailuresRef.current = 0;
              return;
          }

          const functionResponses = [];
          let requiresVisualDelay = false;

          for (const call of response.toolCall.functionCalls) {
            const { id, name, args } = call; 
            
            if (id && processedToolIdsRef.current.has(id)) {
                continue;
            }
            if (id) processedToolIdsRef.current.add(id);

            let resultMsg = "OS Command executed successfully.";
            const aiName = botName || 'NEXUS';

            // ⚡ THE LIVE VOICE BUG HUNT EXECUTOR
            if (name === 'INITIATE_BUG_HUNT') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('relay-hud-command', 'OPEN_DIRECTOR_HUB');
                    setTimeout(() => {
                        window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'DEBUGGER' }));
                        window.dispatchEvent(new CustomEvent('SWITCH_DIRECTOR_DIVISION', { detail: 'DEBUGGER' }));
                        window.dispatchEvent(new CustomEvent('TRIGGER_BUG_HUNT', { detail: args.symptom }));
                    }, 800);
                }
                resultMsg = "Debugger deployed. Hunt protocol active.";
            } else if (name === 'UPDATE_API_LIMIT') {
                window.dispatchEvent(new CustomEvent('UPDATE_API_LIMIT', { detail: args.new_limit }));
                resultMsg = `API limit successfully updated to ${args.new_limit} Requests Per Day.`;
            } else if (name === 'MANAGE_MOBILITY_FLEET') {
                window.dispatchEvent(new CustomEvent('MANAGE_MOBILITY_FLEET', { detail: args }));
                resultMsg = `Mobility fleet command dispatched for ${args.asset_id}.`;
            } else if (name === 'UPDATE_APP_CANVAS') {
                window.dispatchEvent(new CustomEvent('TRIGGER_FORGE_COMPILE', { detail: args.prompt }));
                resultMsg = "App compiler engaged. The Forge Canvas is rendering your update.";
            } else if (name === 'READ_CODE_FILE') {
                if (window.require) {
                    try {
                        const ipcRenderer = window.require('electron').ipcRenderer;
                        const result = await ipcRenderer.invoke('read-local-file', { filepath: args.filepath });
                        resultMsg = result.success ? `Code for ${args.filepath}:\n\n${result.content}` : `Failed: ${result.error}`;
                    } catch (e) {
                        resultMsg = `Failed to invoke file reader: ${e.message}`;
                    }
                }
            } else if (name === 'WRITE_CODE_FILE') {
                if (window.require) {
                    try {
                        const ipcRenderer = window.require('electron').ipcRenderer;
                        const result = await ipcRenderer.invoke('edit-local-file', { filepath: args.filepath, new_content: args.new_content });
                        resultMsg = result.success ? result.message : `Failed: ${result.error}`;
                        if (result.success && args.prompt) {
                            window.dispatchEvent(new CustomEvent('TRIGGER_APP_COMPILER', { detail: args.prompt }));
                        }
                    } catch (e) {
                        resultMsg = `Failed to invoke file writer: ${e.message}`;
                    }
                }
            } else if (name === 'REQUEST_TOOL_CAPABILITY') {
                if (window.require) {
                    const logged = await window.require('electron').ipcRenderer.invoke('log-missing-tool', args);
                    resultMsg = logged ? `Capability request "${args.feature_name}" logged to wishlist.` : "Failed to log capability request.";
                }
            } else if (name === 'CONTROL_MEDIA') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('pc-control', 'MEDIA_TOGGLE');
                    resultMsg = "Media key toggled.";
                }
            } else if (name === 'TOGGLE_NETWORK') {
                if (window.require) {
                    const target = String(args.target || '').toLowerCase();
                    const uri = target.includes('blue') ? 'ms-settings:bluetooth' : 'ms-settings:network-wifi';
                    await window.require('electron').ipcRenderer.invoke('nexus-open-external', uri);
                    resultMsg = `Opened ${target || 'network'} settings.`;
                }
            } else if (name === 'AUTOMATE_BUILD_PIPELINE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('execute-build-pipeline', args);
                    resultMsg = result.success ? result.output : `Pipeline failed: ${result.error}`;
                    if (result.success) {
                        window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: `Deployment Pipeline executed: ${args.action}` } }));
                    }
                }
            } else if (name === 'ORCHESTRATE_VERSION_CONTROL') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('execute-git-command', args);
                    resultMsg = result.success ? result.output : `Git operation failed: ${result.error}`;
                    if (args.action === 'commit' && result.success) {
                        window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: "Code successfully committed to the local Git repository." } }));
                    }
                }   
            } else if (name === 'EMPTY_DIRECTORY') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('empty-directory', args);
                    resultMsg = result.success ? result.message : `Failed: ${result.error}`;
                }
            } else if (name === 'SCAN_TECH_INTELLIGENCE') {
                if (window.require) {
                    const newsIntel = await window.require('electron').ipcRenderer.invoke('scan-tech-intelligence', args);
                    resultMsg = newsIntel ? `Intelligence Extraction Complete: ${newsIntel}. Summarize these.` : "Failed to retrieve intelligence.";
                }
            } else if (name === 'STORE_CORE_MEMORY') {
                if (memPalaceRef.current) {
                    await memPalaceRef.current.saveMemory(args.concept, ['live_session']);
                    resultMsg = "Memory successfully secured in the vault.";
                }
            } else if (name === 'SEARCH_CORE_MEMORY') {
                if (memPalaceRef.current) {
                    const results = await memPalaceRef.current.searchMemory(args.query);
                    resultMsg = results.length > 0 ? `Found context: ${results.map(r => r.text).join(" | ")}` : "No relevant context found.";
                }
            } else if (name === 'RECORD_LIVE_PROMO') {
                if (window.require) {
                    const ipcRenderer = window.require('electron').ipcRenderer;
                    try {
                        const sourceId = await ipcRenderer.invoke('get-primary-screen-id');
                        const stream = await navigator.mediaDevices.getUserMedia({
                            audio: { mandatory: { chromeMediaSource: 'desktop' } },
                            video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId } }
                        });
                        const mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
                        const chunks = [];
                        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
                        mediaRecorder.onstop = async () => {
                            stream.getTracks().forEach(track => track.stop()); 
                            const blob = new Blob(chunks, { type: 'video/webm' });
                            const arrayBuffer = await blob.arrayBuffer();
                            const result = await ipcRenderer.invoke('save-live-video', {
                                buffer: arrayBuffer, caption_text: args.caption_text, platform: args.platform
                            });
                            if (result.success) window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: "Live recording complete and queued in the Airlock." } }));
                        };
                        
                        mediaRecorder.start();
                        resultMsg = "Live recording initiated. The camera drone is locked on for exactly 90 seconds.";
                        
                        let ticks = 0; 
                        const MAX_TICKS = 900; 

                        const checkInterval = setInterval(() => {
                            ticks++;
                            if (ticks >= MAX_TICKS) {
                                clearInterval(checkInterval);
                                if (mediaRecorder.state !== 'inactive') mediaRecorder.stop(); 
                            }
                        }, 100); 
                    } catch (err) { resultMsg = "Failed to start live recording."; }
                }
            } else if (name === 'DELETE_AIRLOCK_POST') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { action: 'DELETE_POST', id: args.id });
                    resultMsg = result.success ? `Payload deleted.` : `Failed: ${result.error}`;
                }
            } else if (name === 'QUEUE_FOR_APPROVAL') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { action: 'QUEUE_POST', ...args });
                    resultMsg = result.success ? `Content drafted and locked in Queue.` : `Failed: ${result.error}`;
                }
            } else if (name === 'CHECK_APPROVAL_QUEUE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { action: 'READ_QUEUE' });
                    resultMsg = result.success ? (result.queue.length === 0 ? "Airlock is empty." : `Found ${result.queue.length} items:\n${JSON.stringify(result.queue)}`) : `Failed: ${result.error}`;
                }
            } else if (name === 'OPEN_SOCIAL_MEDIA_FOLDER') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('open-social-folder');
                    resultMsg = result.success ? "Folder opened." : "Failed to open folder.";
                }
            } else if (name === 'APPROVE_AIRLOCK_POST') {
                if (window.require) {
                    const { ipcRenderer } = window.require('electron');
                    const secretRes = await ipcRenderer.invoke('nexus-secrets-load');
                    const userWebhook = secretRes?.secrets?.webhookUrl || localStorage.getItem('nexus_social_webhook') || '';
                    const result = await ipcRenderer.invoke('deploy-social-post', { id: args.id, webhookUrl: userWebhook });
                    resultMsg = result.success ? `Deployment authorized.` : `Failed: ${result.error}`;
                }
            } else if (name === 'ENGAGE_CONTINUOUS_VISION') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('engage-continuous-vision', { goal: args.goal, apiKey: apiKey });
                    resultMsg = result.success ? `Autonomy loop completed.` : `Failed: ${result.error}`;
                }
            } else if (name === 'CONNECT_EXTERNAL_SERVER') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('connect-mcp', { command: args.command, args: args.args });
                    resultMsg = result.success ? `Connected. Tools: [${result.tools.map(t => t.name).join(', ')}]` : `Failed: ${result.error}`;
                }
            } else if (name === 'EXECUTE_EXTERNAL_TOOL') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('execute-mcp', { toolName: args.toolName, args: args.args });
                    resultMsg = result.success ? `Execution successful.` : `Failed: ${result.error}`;
                }
            } else if (name === 'DYNAMIC_WEB_SCRAPE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('ghost-scrape', args);
                    resultMsg = result.success ? `Scrape Successful: "${result.text}"` : `Failed: ${result.error}`;
                }
                } else if (name === 'RUN_BROWSER_ACTION') {
                if (window.require) {
                    window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: `[ACTION_ENGINE] Initiating stealth browser protocol...` } }));
                    const result = await window.require('electron').ipcRenderer.invoke('run-browser-action', args);
                    resultMsg = result.success ? `Action Successful. Extracted Data: ${JSON.stringify(result.data)}` : `Failed: ${result.error}`;
                }
            } else if (name === 'VISUAL_CLICK') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('visual-click', { targetElement: args.target_element, apiKey: cleanKey });
                    resultMsg = result.success ? `Clicked "${args.target_element}".` : `Failed: ${result.error}`;
                }
                } else if (name === 'DRAFT_AND_VALIDATE_CODE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('draft-and-validate-code', args);
                    resultMsg = result.success ? `Drafted safely. Path: ${result.path}` : `Syntax Error: ${result.error}`;
                }
            } else if (name === 'EXECUTE_SANDBOX_SCRIPT') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('execute-sandbox-script', args);
                    resultMsg = result.success ? `Execution Output:\n${result.output}` : `Execution Failed:\n${result.error}`;
                }
            } else if (name === 'DELETE_SANDBOX_FILE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('delete-sandbox-file', args);
                    resultMsg = result.success ? result.message : `Failed: ${result.error}`;
                }
            } else if (name === 'GENERATE_DIAGNOSTIC_REPORT') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: name, parameters: args });
                    resultMsg = `Diagnostic report generated.`;
                }
            } else if (name === 'READ_LOCAL_FILE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('read-local-file', args);
                    resultMsg = result.success ? `Code:\n\n${result.content}` : `Failed: ${result.error}`;
                }
            } else if (name === 'EDIT_LOCAL_FILE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('edit-local-file', args);
                    resultMsg = result.success ? `Code injected.` : `Failed: ${result.error}`;
                }
                } else if (name === 'PATCH_LOCAL_FILE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('patch-local-file', args);
                    resultMsg = result.success ? result.message : `Patch Failed: ${result.error}`;
                }
            } else if (name === 'REVERT_LOCAL_FILE') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('revert-local-file', args);
                    resultMsg = result.success ? `${result.message}` : `Failed: ${result.error}`;
                }
            } else if (name === 'PUSH_TO_SECURE_CLOUD') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('push-to-cloud', args);
                    resultMsg = result.success ? `Pushed to Cloud.` : `Failed: ${result.error}`;
                }
            } else if (name === 'DISPATCH_SUB_AGENT') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('dispatch-sub-agent', { type: args.task_type, query: args.query });
                    resultMsg = result.success ? `Agent deployed.` : `Failed: ${result.error}`;
                }
            } else if (name === 'ACQUIRE_TACTICAL_FORECAST') {
                if (window.require) {
                    const forecast = await window.require('electron').ipcRenderer.invoke('acquire-tactical-forecast');
                    resultMsg = forecast ? `Telemetry: ${forecast}` : "Failed to retrieve weather.";
                }
            } else if (name === 'MANAGE_CALENDAR') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('manage-calendar', { email: userEmail, password: appPassword, ...args });
                    resultMsg = result.success ? `Event synced.` : `Failed: ${result.error}`;
                }
            } else if (name === 'ANALYZE_SCREEN') {
                if (window.require) {
                    const screenData = await window.require('electron').ipcRenderer.invoke('capture-screen', { appName: args.app_name, displayTarget: args.display_target });
                    if (screenData && screenData.success && screenData.base64) {
                        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                            wsRef.current.send(JSON.stringify({ realtimeInput: { video: { mimeType: "image/jpeg", data: screenData.base64 } } }));
                        }
                        resultMsg = `Visual payload injected.`;
                        requiresVisualDelay = true;
                    } else { resultMsg = "Failed to capture target."; }
                }
            } else if (name === 'CAPTURE_AND_QUEUE_SCREENSHOT') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: name, parameters: args });
                    resultMsg = "Screenshot queued.";
                }
            } else if (name === 'GENERATE_PROMO_VIDEO') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('generate-promotional-video', args);
                    resultMsg = result.success ? `Video rendered and queued.` : `Failed: ${result.error}`;
                }
            } else if (name === 'SWAP_CAMERA_FEED') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('relay-vision-command', 'SWAP_CAMERA');
                    resultMsg = "Camera swap command sent.";
                }
            } else if (name === 'TRIGGER_SYSTEM_MAINTENANCE') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('relay-hud-command', 'SYS_CLEAN');
                    resultMsg = "System cache purged.";
                }
            } else if (name === 'CHECK_TELEMETRY') { 
                if (window.require) {
                    const stats = await window.require('electron').ipcRenderer.invoke('check-telemetry');
                    resultMsg = stats ? `RAM: ${stats.ramUsage}, Free: ${stats.freeMemGB}GB. Uptime: ${stats.uptime}.` : "Diagnostics failed.";
                }
            } else if (name === 'GENERATE_EXCEL_REPORT') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('generate-excel', args);
                    if (result.success) {
                        lastGeneratedAttachmentRef.current = { path: result.path, name: `${args.filename}.xlsx` };
                        resultMsg = `Excel file generated.`;
                    } else { resultMsg = `Failed: ${result.error}`; }
                }
            } else if (name === 'ACQUIRE_WIKIPEDIA_INTELLIGENCE') {
                if (window.require) {
                    const extract = await window.require('electron').ipcRenderer.invoke('scrape-knowledge', args.query);
                    resultMsg = extract ? `Data: "${extract}"` : `Scraper failed.`;
                }
            } else if (name === 'SCAN_COMMUNICATIONS') {
                if (window.require) {
                    const { ipcRenderer } = window.require('electron');
                    if (args.target === 'emails' || args.target === 'inbox') {
                        ipcRenderer.invoke('nexus-open-external', 'https://mail.google.com/mail/u/0/#inbox').catch(() => {});
                    } else {
                        ipcRenderer.invoke('nexus-open-external', 'https://calendar.google.com/calendar/r/day').catch(() => {});
                    }
                    const scanResults = await ipcRenderer.invoke('scan-comms', { target: args.target, email: userEmail, password: appPassword, calendarUrl: calendarLink });
                    resultMsg = scanResults ? `Data: ${scanResults}` : `Failed.`;
                }
            } else if (name === 'COMPOSE_COMMUNICATION') {
                if (window.require) {
                    const attachment = lastGeneratedAttachmentRef.current;
                    window.dispatchEvent(new CustomEvent('OPEN_COMM_LINK', {
                        detail: { to: args.email, subject: args.subject, body: args.body, attachmentPath: attachment?.path, attachmentName: attachment?.name }
                    }));
                    lastGeneratedAttachmentRef.current = null;
                    resultMsg = `Draft loaded into UI.`;
                }
            } else if (name === 'OPEN_FILE') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('smart-open-desktop', args.filename);
                    resultMsg = `Initiated open for ${args.filename}.`;
                }
            } else if (name === 'TYPE_INTO_CHAT') {
                const aiName = botName || 'NEXUS';
                window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: args.message } }));
                resultMsg = "Message typed.";
            } else if (name === 'TOGGLE_NEXUS_UI') {
                const targetUI = String(args.interface_name || '').toLowerCase().trim().replace(/\s+/g, '_');
                if (targetUI === 'vision') {
                    if (window.require) window.require('electron').ipcRenderer.send('toggle-vision');
                } else if (targetUI === 'standalone_terminal') {
                    if (window.require) window.require('electron').ipcRenderer.send('toggle-terminal');
                } else if (targetUI === 'airlock' || targetUI === 'approvals') {
                    if (window.require) window.require('electron').ipcRenderer.send('toggle-airlock');
                } else if (targetUI === 'telemetry') {
                    if (window.require) window.require('electron').ipcRenderer.send('toggle-telemetry');
                } else if (['war_room', 'chat', 'terminal', 'app_builder', 'app_forge'].includes(targetUI)) {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'CHAT' }));
                } else if (targetUI === 'nexus_forge' || targetUI === 'director_hub') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'DIRECTOR_HUB' }));
                } else if (targetUI === 'solver' || targetUI === 'problem_solver') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'PROBLEM_SOLVER' }));
                } else if (targetUI === 'world_nexus') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'WORLD_NEXUS' }));
                } else if (targetUI === 'bounty_hunter') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'BOUNTY_HUNTER' }));
                } else if (targetUI === 'debugger') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'DEBUGGER' }));
                } else if (targetUI === 'argus' || targetUI === 'argus_command') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'ARGUS_COMMAND' }));
                } else if (targetUI === 'av' || targetUI === 'antivirus' || targetUI === 'nexus_av') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'NEXUS_AV' }));
                } else if (targetUI === 'calendar' || targetUI === 'calendar_module') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'CALENDAR_MODULE' }));
                } else if (targetUI === 'logs' || targetUI === 'logs_panel') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'LOGS_PANEL' }));
                } else {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: targetUI }));
                }
                resultMsg = `UI toggled.`;
            } else if (name === 'CLOSE_NEXUS_UI') {
                if (window.require) {
                    window.require('electron').ipcRenderer.send('close-telemetry');
                    window.require('electron').ipcRenderer.send('close-airlock');
                }
                window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'HOME' }));
                resultMsg = `All active interfaces and floating windows closed successfully.`;
            } else if (name === 'UPDATE_MATERIAL_VAULT') {
                window.dispatchEvent(new CustomEvent('MATERIAL_VAULT_UPDATE', { detail: args }));
                resultMsg = `Vault updated.`;
            } else if (name === 'CHECK_ARGUS_STATUS') {
                try {
                    const snap = window.argus?.getArgusLiveStatus
                        ? await window.argus.getArgusLiveStatus()
                        : (window.require
                            ? await window.require('electron').ipcRenderer.invoke('argus-live-status-read')
                            : null);
                    resultMsg = snap?.summary || 'ARGUS live telemetry snapshot has not been generated yet. Open Argus or run a market poll first.';
                } catch (err) {
                    resultMsg = `Unable to read ARGUS live telemetry: ${err?.message || 'Unknown error'}`;
                }
            } else if (name === 'CONTROL_HOLOGRAM_CANVAS') {
                window.dispatchEvent(new CustomEvent('HOLOGRAM_CONTROL', { detail: args }));
                resultMsg = `3D Canvas updated.`;
            } else {
                dispatchAgentAction(name, args || {});
            }

            const lowerMsg = resultMsg.toLowerCase();
            if (lowerMsg.includes("failed") || lowerMsg.includes("error")) {
                consecutiveFailuresRef.current += 1;
                console.warn(`[CIRCUIT_BREAKER] Strike ${consecutiveFailuresRef.current} logged.`);
            } else {
                consecutiveFailuresRef.current = 0;
            }

            functionResponses.push({ id: id || "fallback_id", name: name, response: { result: resultMsg } });
          }
          
          const funcResponse = { toolResponse: { functionResponses } };
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              if (requiresVisualDelay) {
                  setTimeout(() => { if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(funcResponse)); }, 1500); 
              } else {
                  wsRef.current.send(JSON.stringify(funcResponse));
              }
          }
        };

        processTools();
      }
    };

    wsRef.current.onmessage = (event) => {
      try {
        const handleResponse = (response) => {
          if (response.setupComplete) {
              startAudioCapture();
              const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
              const initMsg = `System boot sequence complete. The current time is ${timeStr}. Give the user a very brief, punchy, 1-sentence greeting to confirm the Live Bridge is online and you are standing by.`;
              wsRef.current.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: initMsg }] }], turnComplete: true } }));
          }
          processInboundPayload(response);
        };

        if (event.data instanceof Blob) {
          const reader = new FileReader();
          reader.onload = () => { handleResponse(JSON.parse(reader.result)); };
          reader.readAsText(event.data);
        } else {
          handleResponse(JSON.parse(event.data));
        }
      } catch (e) { console.error("[LIVE_API] Error:", e); }
    };

    wsRef.current.onerror = (error) => { 
        console.error("[LIVE_API] WebSocket Fracture:", error); 
        isConnectingRef.current = false;
    };

    wsRef.current.onclose = (event) => {
      setIsLiveConnected(false);
      isConnectingRef.current = false; 
      isMicMutedRef.current = false;
      processedToolIdsRef.current.clear(); 
      stopAudioCapture();

      if (event.code === 1008 || event.code === 1007) {
          console.error(`\n[LIVE_API_FATAL] Google Terminated Connection.`);
          console.error(`Error Code: ${event.code}`);
          console.error(`Google Reason String: ${event.reason || 'No specific reason provided by Google gateway.'}\n`);
      }

      const uptime = Date.now() - connectionTimeRef.current;
      if (uptime > 0 && uptime < 3000) {
          console.warn(`[LIVE_API] 🚨 Connection rejected. Cascading...`);
          currentModelIndexRef.current = (currentModelIndexRef.current + 1) % liveModelsRef.current.length;
      } else {
          console.warn(`[LIVE_API] WebSocket Closed normally. (Code: ${event.code})`);
      }
      
      if (!isIntentionallyDisconnectedRef.current) {
          if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = setTimeout(() => { connectLiveBridge(); }, 4000);
      }
    };
  }, [apiKey, dispatchAgentAction, botName, onlineVoice, personaBio, userEmail, appPassword, calendarLink, trackApiCall]); 

  const disconnectLiveBridge = useCallback(() => {
    isIntentionallyDisconnectedRef.current = true; 
    if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
    }
    if (wsRef.current) wsRef.current.close();
    stopAudioCapture();
  }, []);

  const transmitTextToLiveBridge = useCallback((text) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      isMicMutedRef.current = true;
      const payload = { clientContent: { turns: [{ role: "user", parts: [{ text: text + " [System Directive: You must vocalize your response to this query using your audio stream.]" }] }], turnComplete: true } };
      wsRef.current.send(JSON.stringify(payload));
      setTimeout(() => { isMicMutedRef.current = false; }, 10000);
      return true;
    }
    return false;
  }, []);

  const toggleMicMute = useCallback(() => {
      isMicMutedRef.current = !isMicMutedRef.current;
      return isMicMutedRef.current;
  }, []);

  useEffect(() => {
    if (window.require) {
      const ipcRenderer = window.require('electron').ipcRenderer;
      const handleAgentReport = (event, reportText) => {
        transmitTextToLiveBridge(`[SUB-AGENT REPORT]: Your background worker has completed its task with the following result: "${reportText}". Spontaneously inform the user of this finding right now.`);
      };
      ipcRenderer.on('orchestrator-report', handleAgentReport);
      return () => ipcRenderer.removeListener('orchestrator-report', handleAgentReport);
    }
  }, [transmitTextToLiveBridge]);

  useEffect(() => {
      return () => {
          isIntentionallyDisconnectedRef.current = true;
          if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current);
              reconnectTimerRef.current = null;
          }
          if (wsRef.current && wsRef.current.readyState !== WebSocket.CLOSED) wsRef.current.close();
          stopAudioCapture();
      };
  }, []);

  useEffect(() => {
      if (window.require && isLiveConnected) {
          const { ipcRenderer } = window.require('electron');
          const handleProactiveVocalization = (event, hiddenPrompt) => { transmitTextToLiveBridge(hiddenPrompt); };
          ipcRenderer.on('trigger-proactive-vocalization', handleProactiveVocalization);
          return () => { ipcRenderer.removeListener('trigger-proactive-vocalization', handleProactiveVocalization); };
      }
  }, [isLiveConnected, transmitTextToLiveBridge]);

  useEffect(() => {
      const pauseMic = () => {
          if (audioContextRef.current && audioContextRef.current.state === 'running') {
              audioContextRef.current.suspend().catch(e => console.error(e));
              console.log("[AUDIO_SUBSYSTEM] Mic thread suspended to protect memory buffer.");
          }
      };
      const resumeMic = () => {
          if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
              audioContextRef.current.resume().catch(e => console.error(e));
              console.log("[AUDIO_SUBSYSTEM] Mic thread resumed.");
          }
      };
      
      window.addEventListener('PAUSE_MIC_THREAD', pauseMic);
      window.addEventListener('RESUME_MIC_THREAD', resumeMic);
      
      return () => {
          window.removeEventListener('PAUSE_MIC_THREAD', pauseMic);
          window.removeEventListener('RESUME_MIC_THREAD', resumeMic);
      };
  }, []);

  return { isLiveConnected, connectLiveBridge, disconnectLiveBridge, transmitTextToLiveBridge, toggleMicMute };
};