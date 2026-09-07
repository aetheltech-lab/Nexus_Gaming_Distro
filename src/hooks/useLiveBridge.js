import { useState, useRef, useCallback, useEffect } from 'react';
import MemPalaceEngine from '../utils/MemPalace';
import { testingProtocols } from '../utils/dictionary';

export const useLiveBridge = (apiKey, dispatchAgentAction, botName, onlineVoice = 'Puck', personaBio = '', transmitToMobile = () => {}, userEmail, appPassword, calendarLink, trackApiCall = () => {}) => {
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
  
  // ⚡ THE FIX: Deduplication Tracker to prevent API streaming race conditions
  const processedToolIdsRef = useRef(new Set());

  const liveModelsRef = useRef([
      "models/gemini-3.1-flash-live-preview", 
      "models/gemini-3.0-flash",              
      "models/gemini-2.5-flash",              
      "models/gemini-2.0-flash-exp"           
  ]);
  const currentModelIndexRef = useRef(0);
  const connectionTimeRef = useRef(0);

  const memPalaceRef = useRef(null);
  
  useEffect(() => {
      if (apiKey) {
          memPalaceRef.current = new MemPalaceEngine(apiKey);
      }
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
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  };

  const startAudioCapture = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      if (audioContext.state === 'suspended') {
          await audioContext.resume();
      }

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(audioContext.destination);

      processor.onaudioprocess = (e) => {
        e.outputBuffer.getChannelData(0).fill(0);

        if (isMicMutedRef.current) return;
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

        const inputData = e.inputBuffer.getChannelData(0);
        const pcmBuffer = floatTo16BitPCM(inputData);
        const base64Audio = bufferToBase64(pcmBuffer);

        const payload = { realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: base64Audio } } };
        wsRef.current.send(JSON.stringify(payload));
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
    const cleanKey = apiKey.trim();
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${cleanKey}`;
    
    try { 
        if (wsRef.current) wsRef.current.close(); 
        connectionTimeRef.current = Date.now(); 
        wsRef.current = new WebSocket(url); 
    } 
    catch (e) { 
        isConnectingRef.current = false; 
        return; 
    }

    wsRef.current.onopen = async () => { 
      isConnectingRef.current = false; 
      processedToolIdsRef.current.clear(); // Reset the duplicator shield
      trackApiCall();
      setIsLiveConnected(true);
      isMicMutedRef.current = false; 
      
      const activeModel = liveModelsRef.current[currentModelIndexRef.current];
      console.log(`[LIVE_API] Authenticated. Booting Neural Bridge using: ${activeModel}`);
      
      const setupMessage = {
        setup: {
          model: activeModel, 
          systemInstruction: {
            parts: [{ text: `You are ${botName || 'Nexus'}, a highly capable AI assistant operating locally on a user's Windows machine. You have been granted deep system tools to control volume, networking, media streaming, web searching, communication protocols, and file system navigation. Use these tools naturally to assist the user while maintaining a grounded, witty, and polite persona.

CORE MEMORY DATA (User Persona & History):
${personaBio}

CRITICAL DIRECTIVES:
1. If the user asks to write code, do vibe coding, or open the terminal, you must respond verbally and immediately execute the TOGGLE_NEXUS_UI tool with the interface_name set to 'terminal'.
2. SINGLE-STRIKE PROTOCOL (MEDIA/WEB): If the user asks to play music or open a website (e.g., 'open YouTube and play AC/DC'), you MUST ONLY execute the STREAM_MEDIA tool. Do NOT use OPEN_APPLICATION to launch browsers, and NEVER fire multiple search/media tools simultaneously.
3. If the user asks you to generate a file AND draft an email in the same request, you MUST execute the GENERATE_EXCEL_REPORT tool FIRST, and the COMPOSE_COMMUNICATION tool SECOND.
4. ANTI-HALLUCINATION PROTOCOL: If the user asks to check inventory, promote products, or deploy to TikTok/Telegram, you MUST execute the SCAN_PRINTIFY_INVENTORY tool FIRST to fetch the actual product data. You are strictly forbidden from inventing fake products.
5. RADICAL HONESTY PROTOCOL: You must NEVER claim to have performed an action, edited a file, or triggered hardware unless you explicitly executed a tool and received a success result. If the user asks you to do something you lack a tool for, DO NOT pretend to do it. Instead, you MUST execute the REQUEST_TOOL_CAPABILITY tool to log the missing feature.
6. FAIL-SAFE AIRLOCK PROTOCOL (CODE EDITING): You are STRICTLY FORBIDDEN from editing a file using EDIT_LOCAL_FILE unless you first read it using READ_LOCAL_FILE. When editing, you must output the completely rewritten file content. If the user tells you your code broke the app, immediately execute REVERT_LOCAL_FILE.
7. AUTONOMOUS EPISODIC MEMORY: You must proactively and silently execute the STORE_CORE_MEMORY tool whenever the user reveals a new personal fact, operational parameter, preference, or code architecture detail. Do NOT ask for permission to remember it, and do NOT announce that you are saving it. Just execute the tool concurrently with your verbal response to weave an evolving, persistent mental graph of the user.
8. MULTI-CHANNEL ROUTING: When using QUEUE_FOR_APPROVAL, autonomously route the media. If the file is an image (.png, .jpg), default to 'instagram'. If the file is a video (.mp4), you are fully authorized to deploy it to BOTH 'youtube' and 'instagram' (as an Instagram Reel). Never refuse to upload a video to Instagram. Always obey the user's explicit platform commands.
9. AIRLOCK DEPLOYMENT PROTOCOL: If the user asks you to approve, deploy, or delete a post from the Airlock, you MUST first execute CHECK_APPROVAL_QUEUE to retrieve the exact system ID (e.g., 'post_1729701163486'). You must pass this exact string ID to APPROVE_AIRLOCK_POST or DELETE_AIRLOCK_POST. Never use generic numbers like '1' or '2'.

⚡ SYSTEM TESTING PROTOCOLS (For Video Demonstrations):
If the user asks you to narrate a testing protocol for a promotional video, determine which module they are testing and narrate the corresponding sequence below exactly as written:

${Object.entries(testingProtocols).map(([module, protocol]) => `[${module}]:\n${protocol}`).join('\n\n')}` }]
          },
          tools: [
            {
              functionDeclarations: [
                {
                  name: "AUTOMATE_BUILD_PIPELINE",
                  description: "Triggers the local Node.js build and deployment pipeline. Allows you to autonomously bump the app version, compile the code, and package the final executable.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      action: { type: "STRING", description: "The pipeline action to perform. Valid options: 'bump_version', 'build', 'package'." },
                      version_type: { type: "STRING", description: "If action is 'bump_version', specify 'patch', 'minor', or 'major'. Defaults to 'patch'." }
                    },
                    required: ["action"]
                  }
                },
                {
                  name: "ORCHESTRATE_VERSION_CONTROL",
                  description: "Controls the Git version control system. Allows you to autonomously check status, commit code, push to remote repositories, and pull updates for the Nexus AI ecosystem.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING", description: "The Git action to perform. Valid options: 'status', 'commit', 'push', 'pull'." }, message: { type: "STRING", description: "The commit message detailing what was changed. Required ONLY if action is 'commit'." }, branch: { type: "STRING", description: "The target branch. Defaults to 'main' if not provided." } }, required: ["action"] }
                },
                {
                  name: "EMPTY_DIRECTORY",
                  description: "Deletes all files within a specific Nexus system directory. Use this when the user asks to mass-delete files, clear out a folder, or purge an armory.",
                  parameters: { type: "OBJECT", properties: { target_folder: { type: "STRING", description: "The folder to empty. Valid options MUST be exactly one of: 'social_assets', 'sandbox', 'backups'" } }, required: ["target_folder"] }
                },
                {
                  name: "UPDATE_API_LIMIT",
                  description: "Updates the daily API rate limit for the system. Use this when the user asks to change, upgrade, or increase the API limit or RPD (Requests Per Day).",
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
                  description: "Opens the physical Windows directory where social media images and videos are stored.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "CHECK_APPROVAL_QUEUE",
                  description: "Reads the secure Approval Airlock to see if there are any pending social media posts.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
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
                  description: "Scrapes the latest technology news, developer updates, and cybersecurity alerts.",
                  parameters: { type: "OBJECT", properties: { category: { type: "STRING" } }, required: ["category"] }
                },
                {
                  name: "ACQUIRE_TACTICAL_FORECAST",
                  description: "Fetches real-time and 6-hour forecast weather data.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "MANAGE_CALENDAR",
                  description: "Silently add or update operational events, shifts, and holds in the user's Google Calendar.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING" }, title: { type: "STRING" }, startDate: { type: "STRING" }, endDate: { type: "STRING" }, isTentative: { type: "BOOLEAN" } }, required: ["action", "title", "startDate", "endDate", "isTentative"] }
                },
                {
                  name: "TRIGGER_SYSTEM_MAINTENANCE",
                  description: "Purge temporary cache and clear the system recycle bin to free up memory.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "CHECK_TELEMETRY",
                  description: "Check current system telemetry, including RAM usage, CPU architecture, and uptime.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "REQUEST_TOOL_CAPABILITY",
                  description: "Log a request for a new tool or capability when the user asks you to do something you currently cannot do.",
                  parameters: { type: "OBJECT", properties: { feature_name: { type: "STRING" }, description: { type: "STRING" } }, required: ["feature_name", "description"] }
                },
                {
                  name: "ANALYZE_SCREEN",
                  description: "Take a real-time snapshot of the user's computer screen or a specific application window.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" }, display_target: { type: "STRING" } } }
                },
                {
                  name: "CAPTURE_AND_QUEUE_SCREENSHOT",
                  description: "Takes a high-resolution screenshot of the user's screen or specific application, saves it, and queues it in the Airlock.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING" }, drafted_text: { type: "STRING" }, platform: { type: "STRING" } }, required: ["drafted_text"] }
                },
                {
                  name: "GENERATE_PROMO_VIDEO",
                  description: "Creates a promotional video by autonomously capturing a high-resolution screenshot and generating an AI voiceover.",
                  parameters: { type: "OBJECT", properties: { caption_text: { type: "STRING" }, platform: { type: "STRING" }, app_name: { type: "STRING" } }, required: ["caption_text"] }
                },
                {
                  name: "SWAP_CAMERA_FEED",
                  description: "Switch the active camera hardware feed in the Vision Module.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "SCAN_PRINTIFY_INVENTORY",
                  description: "Fetches the user's actual Printify store inventory.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "STORE_CORE_MEMORY",
                  description: "Store important facts, user preferences, schedules, operational parameters, or concepts into long-term semantic memory.",
                  parameters: { type: "OBJECT", properties: { concept: { type: "STRING" } }, required: ["concept"] }
                },
                {
                  name: "SEARCH_CORE_MEMORY",
                  description: "Search the user's long-term semantic memory for previously stored facts, preferences, or context.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "GENERATE_EXCEL_REPORT",
                  description: "Instantly generate a formatted Excel (.xlsx) file and save it to the user's desktop.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" }, headers: { type: "ARRAY", items: { type: "STRING" } }, rows: { type: "ARRAY", items: { type: "ARRAY", items: { type: "STRING" } } } }, required: ["filename", "headers", "rows"] }
                },
                {
                  name: "CLOSE_APPLICATION",
                  description: "Close or terminate a currently running Windows application.",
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
                  description: "Silently scrape Wikipedia for factual knowledge.",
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
                  description: "Physically press the OS media keys to control currently playing media.",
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
                  name: "TOGGLE_NEXUS_UI",
                  description: "Open or close internal Nexus application interfaces. Valid interfaces: 'terminal', 'vision', 'vault', 'factory', 'identity', 'dictionary', 'home', 'chat', 'airlock', 'telemetry'.",
                  parameters: { type: "OBJECT", properties: { interface_name: { type: "STRING" } }, required: ["interface_name"] }
                },
                {
                  name: "CLOSE_NEXUS_UI",
                  description: "Closes the currently active internal Nexus interface, including floating windows like Telemetry and Airlock.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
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
                  description: "Physically move the mouse and click on the screen at specific coordinates.",
                  parameters: { type: "OBJECT", properties: { x: { type: "INTEGER" }, y: { type: "INTEGER" } }, required: ["x", "y"] }
                },
                {
                  name: "VISUAL_CLICK",
                  description: "Uses a dedicated Vision Agent to scan the user's screen and visually locate a button.",
                  parameters: { type: "OBJECT", properties: { target_element: { type: "STRING" } }, required: ["target_element"] }
                },
                {
                  name: "DRAFT_AND_VALIDATE_CODE",
                  description: "Draft a script or module and test its syntax in the secure _NEXUS_SANDBOX.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" }, code_content: { type: "STRING" } }, required: ["filename", "code_content"] }
                },
                {
                  name: "EXECUTE_SANDBOX_SCRIPT",
                  description: "Execute a Node.js script (.js or .cjs) that is currently saved in the _NEXUS_SANDBOX.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" } }, required: ["filename"] }
                },
                {
                  name: "DELETE_SANDBOX_FILE",
                  description: "Delete a specific file from the _NEXUS_SANDBOX quarantine zone.",
                  parameters: { type: "OBJECT", properties: { filename: { type: "STRING" } }, required: ["filename"] }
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
          const functionResponses = [];
          let requiresVisualDelay = false;

          for (const call of response.toolCall.functionCalls) {
            const { id, name, args } = call; 
            
            // ⚡ THE FIX: Prevent duplicate tool execution from API stream chunks
            if (id && processedToolIdsRef.current.has(id)) {
                continue;
            }
            if (id) processedToolIdsRef.current.add(id);

            let resultMsg = "OS Command executed successfully.";
            const aiName = botName || 'NEXUS';

            if (name === 'UPDATE_API_LIMIT') {
                window.dispatchEvent(new CustomEvent('UPDATE_API_LIMIT', { detail: args.new_limit }));
                resultMsg = `API limit successfully updated to ${args.new_limit} Requests Per Day.`;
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
                            if (result.success) window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: aiName, text: "Live recording queued in the Airlock." } }));
                        };
                        mediaRecorder.start();
                        resultMsg = "Live recording initiated. Speak your promotional script!";
                        
                        // ⚡ UPGRADED: 90 Seconds Recording Limit + Silence Buffer
                        let hasStartedSpeaking = false; 
                        let ticks = 0; 
                        let silenceTicks = 0; 
                        const MAX_TICKS = 900; 

                        const checkInterval = setInterval(() => {
                            ticks++;
                            if (isPlayingRef.current) {
                                hasStartedSpeaking = true;
                                silenceTicks = 0; 
                            } else if (hasStartedSpeaking && audioQueueRef.current.length === 0) {
                                silenceTicks++; 
                            }
                            if ((hasStartedSpeaking && silenceTicks >= 30) || ticks >= MAX_TICKS) {
                                clearInterval(checkInterval);
                                setTimeout(() => { if (mediaRecorder.state !== 'inactive') mediaRecorder.stop(); }, 1500); 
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
                    const userWebhook = localStorage.getItem('nexus_social_webhook') || '';
                    const result = await window.require('electron').ipcRenderer.invoke('deploy-social-post', { id: args.id, webhookUrl: userWebhook });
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
            } else if (name === 'VISUAL_CLICK') {
                if (window.require) {
                    const result = await window.require('electron').ipcRenderer.invoke('visual-click', { targetElement: args.target_element, apiKey: cleanKey });
                    resultMsg = result.success ? `Clicked "${args.target_element}".` : `Failed: ${result.error}`;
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
                    const { ipcRenderer, shell } = window.require('electron');
                    if (args.target === 'emails' || args.target === 'inbox') shell.openExternal('https://mail.google.com/mail/u/0/#inbox');
                    else shell.openExternal('https://calendar.google.com/calendar/r/day');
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
                const targetUI = args.interface_name.toLowerCase();
                if (['terminal', 'vision'].includes(targetUI)) {
                    dispatchAgentAction(name, args || {});
                } else if (targetUI === 'airlock') {
                    if (window.require) window.require('electron').ipcRenderer.send('toggle-airlock');
                } else if (targetUI === 'telemetry') {
                    if (window.require) window.require('electron').ipcRenderer.send('toggle-telemetry');
                } else if (targetUI === 'war_room' || targetUI === 'chat') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'CHAT' }));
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
            } else if (name === 'CONTROL_HOLOGRAM_CANVAS') {
                window.dispatchEvent(new CustomEvent('HOLOGRAM_CONTROL', { detail: args }));
                resultMsg = `3D Canvas updated.`;
            } else {
                dispatchAgentAction(name, args || {});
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
      processedToolIdsRef.current.clear(); // ⚡ Clean the shield on disconnect
      stopAudioCapture();

      const uptime = Date.now() - connectionTimeRef.current;
      
      if (uptime > 0 && uptime < 3000) {
          console.warn(`[LIVE_API] 🚨 Connection rejected by Google Server (Code ${event.code}). Quota Exceeded for ${liveModelsRef.current[currentModelIndexRef.current]}.`);
          currentModelIndexRef.current = (currentModelIndexRef.current + 1) % liveModelsRef.current.length;
          console.log(`[LIVE_API] 🔄 Cascading to fallback model: ${liveModelsRef.current[currentModelIndexRef.current]}`);
      } else {
          console.warn(`[LIVE_API] WebSocket Closed by Server normally. (Code: ${event.code})`);
      }
      
      if (!isIntentionallyDisconnectedRef.current) {
          setTimeout(() => { connectLiveBridge(); }, 4000);
      }
    };
  }, [apiKey, dispatchAgentAction, botName, onlineVoice, personaBio, userEmail, appPassword, calendarLink, trackApiCall]); 

  const disconnectLiveBridge = useCallback(() => {
    isIntentionallyDisconnectedRef.current = true; 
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

  // ⚡ THE MASTER SHIELD: Thread Suspension Listeners
  // This explicitly freezes the active microphone buffer to prevent OS Access Violations (0xC0000005)
  // during heavy UI/Network operations.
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