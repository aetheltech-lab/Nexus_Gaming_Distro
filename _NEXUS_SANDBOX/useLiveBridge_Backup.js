import { useState, useRef, useCallback, useEffect } from 'react';
import MemPalaceEngine from '../utils/MemPalace';

export const useLiveBridge = (apiKey, dispatchAgentAction, botName, onlineVoice = 'Puck', personaBio = '', transmitToMobile = () => {}, userEmail, appPassword, calendarLink, xaiKey) => {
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

  const memPalaceRef = useRef(null);
  
  // ⚡ Initialize MemPalace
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
      console.log("[LIVE_API] Diagnosing physical audio hardware...");
      
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const mics = allDevices.filter(d => d.kind === 'audioinput');
      
      console.log(`[LIVE_API_HARDWARE] OS reported ${mics.length} audio input devices.`);
      mics.forEach((mic, index) => {
          console.log(`[LIVE_API_HARDWARE] Mic ${index + 1}: ${mic.label || 'Unlabeled Device'} (ID: ${mic.deviceId})`);
      });

      console.log("[LIVE_API] Requesting primary microphone access...");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      streamRef.current = stream;

      const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      if (audioContext.state === 'suspended') {
          await audioContext.resume();
          console.log("[LIVE_API] Input AudioContext forcefully resumed from suspension.");
      }

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(audioContext.destination);

      let hasLoggedStream = false;

      processor.onaudioprocess = (e) => {
        e.outputBuffer.getChannelData(0).fill(0);

        if (isMicMutedRef.current) return;
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        
        if (!hasLoggedStream) {
            console.log("[LIVE_API] 🎙️ Microphone is now actively streaming data to Gemini.");
            hasLoggedStream = true;
        }

        const inputData = e.inputBuffer.getChannelData(0);
        const pcmBuffer = floatTo16BitPCM(inputData);
        const base64Audio = bufferToBase64(pcmBuffer);

        const payload = {
          realtimeInput: {
            audio: {
              mimeType: "audio/pcm;rate=16000",
              data: base64Audio
            }
          }
        };
        
        wsRef.current.send(JSON.stringify(payload));
      };
      
      console.log("[LIVE_API] Audio uplink established. Streaming PCM data.");
    } catch (error) {
      console.error(`[LIVE_API_CRITICAL] Audio uplink failed! Name: ${error.name} | Message: ${error.message}`);
    }
  };

  const stopAudioCapture = () => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
          track.stop();
          track.enabled = false;
      });
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      if (audioContextRef.current.state !== 'closed') {
          audioContextRef.current.close();
      }
      audioContextRef.current = null;
    }
    if (playbackContextRef.current) {
        if (playbackContextRef.current.state !== 'closed') {
            playbackContextRef.current.close();
        }
        playbackContextRef.current = null;
    }
    
    audioQueueRef.current = [];
    isPlayingRef.current = false;
    textBufferRef.current = '';

    console.log("[LIVE_API] All audio uplinks and playback contexts severed.");
  };

  const base64ToArrayBuffer = (base64) => {
    const binaryString = window.atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  };

  const playNextAudioChunk = () => {
    if (audioQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      return;
    }

    isPlayingRef.current = true;
    const arrayBuffer = audioQueueRef.current.shift();

    if (!playbackContextRef.current) {
      playbackContextRef.current = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    }

    if (playbackContextRef.current.state === 'suspended') {
      playbackContextRef.current.resume();
      console.log("[LIVE_API] Playback AudioContext forcefully resumed.");
    }

    const int16Array = new Int16Array(arrayBuffer);
    const float32Array = new Float32Array(int16Array.length);
    for (let i = 0; i < int16Array.length; i++) {
      float32Array[i] = int16Array[i] / 32768.0;
    }

    const audioBuffer = playbackContextRef.current.createBuffer(1, float32Array.length, 24000);
    audioBuffer.getChannelData(0).set(float32Array);

    const source = playbackContextRef.current.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(playbackContextRef.current.destination);
    
    source.onended = () => { playNextAudioChunk(); };
    source.start();
  };

  const connectLiveBridge = useCallback(() => {
    if (!apiKey) {
      console.error("[LIVE_API] API Key missing. Aborting sequence.");
      return;
    }

    const cleanKey = apiKey.trim();
    console.log("[LIVE_API] Initiating WebSocket connection...");
    
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${cleanKey}`;
    
    try {
      wsRef.current = new WebSocket(url);
    } catch (e) {
      console.error("[LIVE_API] Critical failure forging the WebSocket.", e);
      return; 
    }

    wsRef.current.onopen = async () => { 
      console.log("[LIVE_API] Neural Bridge Established.");
      setIsLiveConnected(true);
      isMicMutedRef.current = false; 
      
      const setupMessage = {
        setup: {
          model: "models/gemini-3.1-flash-live-preview", 
          systemInstruction: {
            parts: [{ text: `You are ${botName || 'Nexus'}, a highly capable AI assistant operating locally on a user's Windows machine. You have been granted deep system tools to control volume, networking, media streaming, web searching, communication protocols, and file system navigation. Use these tools naturally to assist the user while maintaining a grounded, witty, and polite persona.\n\nCORE MEMORY DATA (User Persona & History):\n${personaBio}\n\nCRITICAL DIRECTIVES:\n1. If the user asks to write code, do vibe coding, or open the terminal, you must respond verbally and immediately execute the TOGGLE_NEXUS_UI tool with the interface_name set to 'terminal'.\n2. SINGLE-STRIKE PROTOCOL (MEDIA/WEB): If the user asks to play music or open a website (e.g., 'open YouTube and play AC/DC'), you MUST ONLY execute the STREAM_MEDIA tool. Do NOT use OPEN_APPLICATION to launch browsers, and NEVER fire multiple search/media tools simultaneously.\n3. If the user asks you to generate a file AND draft an email in the same request, you MUST execute the GENERATE_EXCEL_REPORT tool FIRST, and the COMPOSE_COMMUNICATION tool SECOND.\n4. ANTI-HALLUCINATION PROTOCOL: If the user asks to check inventory, promote products, or deploy to TikTok/Telegram, you MUST execute the SCAN_PRINTIFY_INVENTORY tool FIRST to fetch the actual product data. You are strictly forbidden from inventing fake products.\n5. RADICAL HONESTY PROTOCOL: You must NEVER claim to have performed an action, edited a file, or triggered hardware unless you explicitly executed a tool and received a success result. If the user asks you to do something you lack a tool for, DO NOT pretend to do it. Instead, you MUST execute the REQUEST_TOOL_CAPABILITY tool to log the missing feature.\n6. FAIL-SAFE AIRLOCK PROTOCOL (CODE EDITING): You are STRICTLY FORBIDDEN from editing a file using EDIT_LOCAL_FILE unless you first read it using READ_LOCAL_FILE. When editing, you must output the completely rewritten file content. If the user tells you your code broke the app, immediately execute REVERT_LOCAL_FILE.\n7. AUTONOMOUS EPISODIC MEMORY: You must proactively and silently execute the STORE_CORE_MEMORY tool whenever the user reveals a new personal fact, operational parameter, preference, or code architecture detail. Do NOT ask for permission to remember it, and do NOT announce that you are saving it. Just execute the tool concurrently with your verbal response to weave an evolving, persistent mental graph of the user.\n8. MULTI-CHANNEL ROUTING: When using QUEUE_FOR_APPROVAL, you must autonomously detect the target platform based on the media file extension. If the file is an image (.png, .jpg), strictly set the platform to 'instagram'. If the file is a video (.mp4), strictly set the platform to 'youtube'. If the user explicitly commands a different platform, override this logic and obey the user.` }]
          },
          tools: [
            {
              functionDeclarations: [
                {
                  name: "DELETE_AIRLOCK_POST",
                  description: "Deletes or cancels a pending social media post from the Approval Airlock without deploying it. Provide the exact ID of the post.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      id: { type: "STRING", description: "The exact ID of the post to delete (e.g., 'post_123456789')." }
                    },
                    required: ["id"]
                  }
                },
                {
                  name: "QUEUE_FOR_APPROVAL",
                  description: "Places a drafted social media post into the Approval Airlock. You only need the simple filename of the asset.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      platform: { type: "STRING", description: "The target platform. MUST be exactly 'instagram' or 'youtube' in lowercase." },
                      drafted_text: { type: "STRING", description: "The complete caption, including 5 viral hashtags." },
                      media_filename: { type: "STRING", description: "The exact filename of the media (e.g., 'photo_1.png' or 'video_1.mp4'). Do NOT invent paths." }
                    },
                    required: ["platform", "drafted_text", "media_filename"]
                  }
                },
                {
                  name: "RECORD_LIVE_PROMO",
                  description: "Records a live video of the user's screen AND your actual voice output simultaneously. Use this when the user asks you to 'record a video', 'capture the screen while speaking', or 'explain the media engine to the audience'.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      caption_text: { type: "STRING", description: "The marketing caption/text with hashtags for the social media post." },
                      platform: { type: "STRING", description: "The target platform (e.g., 'youtube', 'instagram'). Default is 'youtube'." }
                    },
                    required: ["caption_text"]
                  }
                },
                {
                  name: "OPEN_SOCIAL_MEDIA_FOLDER",
                  description: "Opens the physical Windows directory where social media images and videos are stored. Use this when the user asks to see their social media assets, photos, or videos.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "CHECK_APPROVAL_QUEUE",
                  description: "Reads the secure Approval Airlock to see if there are any pending social media posts awaiting the Director's authorization. Use this when the user asks 'Do I have anything for approval?' or 'Read the airlock'.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "APPROVE_AIRLOCK_POST",
                  description: "Approves a drafted social media post from the Approval Airlock and commands the system to deploy it live. Provide the exact ID of the post.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      id: { type: "STRING", description: "The exact ID of the post to approve (e.g., 'post_123456789')." }
                    },
                    required: ["id"]
                  }
                },
                {
                  name: "TYPE_INTO_CHAT",
                  description: "Type a message directly into the user's Chat interface. Use this when the user asks you to write something down, provide a code snippet, or type out a complex explanation/list that is too long to just speak.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      message: { type: "STRING", description: "The text, data, or code block to type into the chat window." }
                    },
                    required: ["message"]
                  }
                },
                {
                  name: "CONSULT_GROK",
                  description: "Delegates complex physics, advanced engineering math, or specialized logic to Grok (the Chief Science Officer). Use this autonomously when you need specialized computational help or real-time data beyond your local limits.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      query: { type: "STRING", description: "The highly specific question or calculation request for Grok." }
                    },
                    required: ["query"]
                  }
                },
                {
                  name: "ENGAGE_CONTINUOUS_VISION",
                  description: "Initiates a fully autonomous visual perception loop. Use this when the user asks you to perform a multi-step GUI task visually (e.g., 'open the folder', 'navigate the UI', 'find and read'). The agent will take continuous screenshots and autonomously actuate the mouse/keyboard up to 10 times to achieve the goal.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      goal: { type: "STRING", description: "The precise, overarching goal you need to achieve visually on the screen." }
                    },
                    required: ["goal"]
                  }
                },
                {
                  name: "CONNECT_EXTERNAL_SERVER",
                  description: "Connects to an external Model Context Protocol (MCP) server to unlock new capabilities (e.g., GitHub, databases, project management). Pass the exact npx command and arguments.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      command: { type: "STRING", description: "The base command to run (e.g., 'npx')" },
                      args: { type: "ARRAY", items: { type: "STRING" }, description: "The arguments (e.g., ['-y', '@modelcontextprotocol/server-everything'])" }
                    },
                    required: ["command", "args"]
                  }
                },
                {
                  name: "EXECUTE_EXTERNAL_TOOL",
                  description: "Executes a tool on the currently connected external MCP server.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      toolName: { type: "STRING", description: "The exact name of the external tool to execute." },
                      args: { type: "OBJECT", description: "A JSON object containing the arguments required by the external tool." }
                    },
                    required: ["toolName", "args"]
                  }
                },
                {
                  name: "DYNAMIC_WEB_SCRAPE",
                  description: "Deploys a headless Ghost Chromium browser to navigate to a specific URL, bypass basic bot protections, and extract the raw text content of the website. Use this when you need to read a specific website, documentation, or news article that is not covered by your standard RSS feeds.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      url: { type: "STRING", description: "The full HTTPS URL of the website to scrape." }
                    },
                    required: ["url"]
                  }
                },
                {
                  name: "DISPATCH_SUB_AGENT",
                  description: "Delegates a long-running task to a background worker agent so you can continue talking to the user without freezing. Use this when the user asks you to run a deep OSINT sweep, analyze data, or optimize the system in the background.",
                  parameters: {
                    type: "OBJECT",
                    properties: { 
                        task_type: { type: "STRING", description: "The type of agent to deploy: 'OSINT_SWEEP' or 'SYSTEM_OPTIMIZE'." },
                        query: { type: "STRING", description: "The specific target or topic for the sub-agent to investigate." }
                    },
                    required: ["task_type", "query"]
                  }
                },
                {
                  name: "READ_LOCAL_FILE",
                  description: "Reads the raw text/code of a local file in the project. Use this FIRST before attempting to edit a file.",
                  parameters: {
                    type: "OBJECT",
                    properties: { filepath: { type: "STRING", description: "The path of the file to read (e.g., 'src/hooks/useLiveBridge.js' or 'tailwind.config.js')." } },
                    required: ["filepath"]
                  }
                },
                {
                  name: "EDIT_LOCAL_FILE",
                  description: "Edits a local file. The system will automatically create a backup before applying your changes. You MUST provide the fully rewritten content.",
                  parameters: {
                    type: "OBJECT",
                    properties: { 
                        filepath: { type: "STRING", description: "The path of the file to edit." },
                        new_content: { type: "STRING", description: "The COMPLETE, fully rewritten code/text of the file." }
                    },
                    required: ["filepath", "new_content"]
                  }
                },
                {
                  name: "REVERT_LOCAL_FILE",
                  description: "Instantly restores a file to its previous state using the secure backup vault. Use this if the user says your edit broke the code.",
                  parameters: {
                    type: "OBJECT",
                    properties: { filepath: { type: "STRING", description: "The path of the file to revert." } },
                    required: ["filepath"]
                  }
                },
                {
                  name: "GENERATE_DIAGNOSTIC_REPORT",
                  description: "Generates a system diagnostic text file and opens it immediately. Use this autonomously when you encounter an error, fail a task, or need to suggest a code fix/hypothesis to the user.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      issue: { type: "STRING", description: "Detailed description of why a command failed or what anomaly occurred." },
                      suggested_fix: { type: "STRING", description: "Your technical hypothesis or suggested code fix for the user to implement." }
                    },
                    required: ["issue", "suggested_fix"]
                  }
                },
                {
                  name: "FOCUS_APPLICATION",
                  description: "Brings an open application window directly to the foreground and focuses it before typing or interacting (e.g., 'Notepad', 'Visual Studio Code', 'Chrome').",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      app_name: { type: "STRING", description: "The name of the application to focus." }
                    },
                    required: ["app_name"]
                  }
                },
                {
                  name: "PUSH_TO_SECURE_CLOUD",
                  description: "Pushes a generated local file (like an Excel schedule or report) directly into the user's synced Google Drive for instant mobile access. Use this when the user asks to upload, sync, or push a file to the cloud.",
                  parameters: {
                    type: "OBJECT",
                    properties: { 
                        filename: { type: "STRING", description: "The exact name of the file in the local vault to push (e.g., 'TForce_Schedule.xlsx' or 'Diagnostic.txt')." }
                    },
                    required: ["filename"]
                  }
                },
                {
                  name: "EMULATE_KEYSTROKES",
                  description: "Physically types text onto the screen. If target_app is provided, it focuses that application before pasting.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                        text: { type: "STRING", description: "The exact text to type out." },
                        target_app: { type: "STRING", description: "Optional name of the window/app to focus before typing (e.g., 'Notepad')." },
                        press_enter: { type: "BOOLEAN", description: "Set to true to physically press the ENTER key after typing." }
                    }, 
                    required: ["text"] 
                  }
                },
                {
                  name: "SCAN_TECH_INTELLIGENCE",
                  description: "Scrapes the latest technology news, developer updates, and cybersecurity alerts from specialized RSS feeds. Use this when the user asks for tech news, Google API updates, React news, or cybersecurity alerts.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      category: { type: "STRING", description: "The intelligence category to scan. Must be one of: 'google', 'api', 'security', 'cybersecurity', 'react', 'frontend'." }
                    },
                    required: ["category"]
                  }
                },
                {
                  name: "ACQUIRE_TACTICAL_FORECAST",
                  description: "Dynamically triangulates the user's current physical location via IP and fetches real-time and 6-hour forecast weather data (Temperature, Wind, Rain). Use this when the user asks for the weather, a tactical forecast, or conditions for an upcoming shift.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "MANAGE_CALENDAR",
                  description: "Silently add or update operational events, shifts, and holds in the user's Google Calendar via the Ghost Protocol email injector. Use this when the user asks to block out time, schedule an escort, or update a tentative plan. You must format dates strictly as YYYYMMDD.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      action: { type: "STRING", description: "Must be 'CREATE' or 'UPDATE'." },
                      title: { type: "STRING", description: "The name of the operational event (e.g., 'VIP Escort')." },
                      startDate: { type: "STRING", description: "The start date in YYYYMMDD format (e.g., '20260823')." },
                      endDate: { type: "STRING", description: "The end date in YYYYMMDD format (e.g., '20260828'). If it is a single-day event, use the same date as startDate." },
                      isTentative: { type: "BOOLEAN", description: "Set to true if exact operational hours are unknown or TBD. Set to false if they are locked." }
                    },
                    required: ["action", "title", "startDate", "endDate", "isTentative"]
                  }
                },
                {
                  name: "TRIGGER_SYSTEM_MAINTENANCE",
                  description: "Purge temporary cache and clear the system recycle bin to free up memory.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "CHECK_TELEMETRY",
                  description: "Check current system telemetry, including RAM usage, CPU architecture, and uptime. Use this when the user asks about system health, memory, or performance.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "REQUEST_TOOL_CAPABILITY",
                  description: "Log a request for a new tool or capability when the user asks you to do something you currently cannot do. Use this INSTEAD of pretending to perform the action.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      feature_name: { type: "STRING", description: "A short, technical name for the requested feature or tool." },
                      description: { type: "STRING", description: "Details about what the tool needs to do based on the user's request." }
                    },
                    required: ["feature_name", "description"]
                  }
                },
                {
                  name: "ANALYZE_SCREEN",
                  description: "Take a real-time snapshot of the user's computer screen or a specific application window. Use this before dictating, reading, or interacting. If the user asks you to look at a specific app (e.g., 'look at Notepad'), provide the app_name. If they ask to look at a specific monitor (e.g., 'monitor 2', 'left screen'), provide the display_target.",
                  parameters: { 
                      type: "OBJECT", 
                      properties: {
                          app_name: { type: "STRING", description: "The name of the app to target. Leave empty to capture the whole screen." },
                          display_target: { type: "STRING", description: "The specific monitor to look at (e.g., '1', '2', '3'). Default is '1'." }
                      } 
                  }
                },
                {
                  name: "CAPTURE_AND_QUEUE_SCREENSHOT",
                  description: "Takes a high-resolution screenshot of the user's screen or specific application, saves it to the social media armory, and immediately queues it in the Approval Airlock. Use this when the user asks you to 'take a screenshot', 'capture the screen', or 'take a picture of this' for a post.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      app_name: { type: "STRING", description: "Optional. The name of the specific application window to capture (e.g., 'Code', 'Chrome'). If blank, captures the whole screen." },
                      drafted_text: { type: "STRING", description: "The caption or text to accompany the screenshot on social media." },
                      platform: { type: "STRING", description: "The platform to queue it for (e.g., 'instagram', 'facebook', 'linkedin'). Default is 'instagram'." }
                    },
                    required: ["drafted_text"]
                  }
                },
                {
                  name: "GENERATE_PROMO_VIDEO",
                  description: "Creates a promotional video by autonomously capturing a high-resolution screenshot of the current screen, generating an AI voiceover from the provided caption, and stitching them together into an MP4 video. It automatically queues the final video in the Airlock.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      caption_text: { type: "STRING", description: "The text to be spoken in the voiceover and used as the post caption." },
                      platform: { type: "STRING", description: "The platform to queue it for (e.g., 'youtube', 'tiktok'). Default is 'youtube'." },
                      app_name: { type: "STRING", description: "Optional. The specific application window to capture (e.g., 'Code', 'Chrome'). If blank, captures the whole screen." }
                    },
                    required: ["caption_text"]
                  }
                },
                {
                  name: "SWAP_CAMERA_FEED",
                  description: "Switch the active camera hardware feed in the Vision Module (e.g., from Laptop Webcam to Razer Kiyo). Use this when the user asks you to switch cameras or change your optical feed.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "SCAN_PRINTIFY_INVENTORY",
                  description: "Fetches the user's actual Printify store inventory. Use this FIRST when the user asks to review products, check unsold items, or promote a specific type of apparel. Once you have the data, use PREPARE_SOCIAL_DEPLOYMENT.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "PREPARE_SOCIAL_DEPLOYMENT",
                  description: "Prepares a drafted social media promotional post in the Factory Deployment Airlock. Use this when the user asks to promote Printify items or products on TikTok or Telegram.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                        platform: { type: "STRING", description: "The target platform (e.g., 'TikTok', 'Telegram')" },
                        post_text: { type: "STRING", description: "The drafted marketing copy, including highly engaging hooks and hashtags." },
                        image_url: { type: "STRING", description: "A URL of the product mockup to display, or leave empty if none." }
                    }, 
                    required: ["platform", "post_text"] 
                  }
                },
                {
                  name: "STORE_CORE_MEMORY",
                  description: "Store important facts, user preferences, schedules, operational parameters, or concepts into long-term semantic memory. Use this autonomously whenever the user tells you something you should remember for the future.",
                  parameters: {
                    type: "OBJECT",
                    properties: { concept: { type: "STRING", description: "A detailed sentence explaining the fact or preference to remember." } },
                    required: ["concept"]
                  }
                },
                {
                  name: "SEARCH_CORE_MEMORY",
                  description: "Search the user's long-term semantic memory for previously stored facts, preferences, or context. Use this if the user asks you a question about their life, schedule, or previous plans that you do not immediately know.",
                  parameters: {
                    type: "OBJECT",
                    properties: { query: { type: "STRING", description: "The core concept to search for." } },
                    required: ["query"]
                  }
                },
                {
                  name: "GENERATE_EXCEL_REPORT",
                  description: "Instantly generate a formatted Excel (.xlsx) file and save it to the user's desktop. Use this when the user asks you to create a schedule, log, table, or report. You MUST extract the data and format it into headers and rows.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                        filename: { type: "STRING", description: "The name of the file without the .xlsx extension (e.g., 'TForce_Night_Shift')" },
                        headers: { type: "ARRAY", items: { type: "STRING" }, description: "An array of column headers (e.g., ['Name', 'Role', 'Time'])" },
                        rows: { type: "ARRAY", items: { type: "ARRAY", items: { type: "STRING" } }, description: "A 2D array of the row data matching the headers." }
                    }, 
                    required: ["filename", "headers", "rows"] 
                  }
                },
                {
                  name: "CLOSE_APPLICATION",
                  description: "Close or terminate a currently running Windows application.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING", description: "The core process name (e.g., 'code', 'chrome', 'spotify')" } }, required: ["app_name"] }
                },
                {
                  name: "SET_AUDIO",
                  description: "Control the master system volume.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING", description: "mute, unmute, up, down" } }, required: ["action"] }
                },
                {
                  name: "SET_DISPLAY",
                  description: "Adjust screen brightness.",
                  parameters: { type: "OBJECT", properties: { level: { type: "INTEGER", description: "Brightness level 0 to 100" } }, required: ["level"] }
                },
                {
                  name: "TOGGLE_NETWORK",
                  description: "Open Wi-Fi or Bluetooth settings.",
                  parameters: { type: "OBJECT", properties: { target: { type: "STRING", description: "wifi, bluetooth" } }, required: ["target"] }
                },
                {
                  name: "SEARCH_INTELLIGENCE",
                  description: "Search Google for information.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "ACQUIRE_WIKIPEDIA_INTELLIGENCE",
                  description: "Silently scrape Wikipedia for factual knowledge, definitions, or historical data. Use this autonomously when the user asks a factual question you do not immediately know.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { query: { type: "STRING", description: "The exact search term to look up." } }, 
                    required: ["query"] 
                  }
                },
                {
                  name: "SCAN_COMMUNICATIONS",
                  description: "CRITICAL PRIORITY: You MUST use this tool immediately if the user asks 'What is my schedule?', 'Read my calendar', 'Check my emails', or mentions anything about their daily agenda or inbox. Do NOT use the local file scanner for these requests.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                        target: { type: "STRING", description: "The target to scan: MUST be 'emails', 'calendar', or 'messages'" } 
                    }, 
                    required: ["target"] 
                  }
                },
                {
                  name: "STREAM_MEDIA",
                  description: "Search and open music or videos on YouTube.",
                  parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] }
                },
                {
                  name: "CONTROL_MEDIA",
                  description: "Physically press the OS media keys to control currently playing media.",
                  parameters: { type: "OBJECT", properties: { action: { type: "STRING", description: "play_pause, next, previous" } }, required: ["action"] }
                },
                {
                  name: "OPEN_APPLICATION",
                  description: "Launch ANY installed Windows application by searching the system.",
                  parameters: { type: "OBJECT", properties: { app_name: { type: "STRING", description: "The human-readable name of the app (e.g., 'Visual Studio Code', 'Spotify', 'Ascension')" } }, required: ["app_name"] }
                },
                {
                  name: "OPEN_DIRECTORY",
                  description: "Open standard Windows file explorer directories.",
                  parameters: { type: "OBJECT", properties: { path: { type: "STRING", description: "documents, downloads, pictures, desktop" } }, required: ["path"] }
                },
                {
                  name: "OPEN_FILE",
                  description: "Open a specific file generated by the system (like Excel reports, text files) by name. Use this when the user asks to open or view a file from the vault or desktop.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { filename: { type: "STRING", description: "The name of the file to open (e.g., 'TForce_Night_Shift')" } }, 
                    required: ["filename"] 
                  }
                },
                {
                  name: "COMPOSE_COMMUNICATION",
                  description: "Draft an email to someone.",
                  parameters: { type: "OBJECT", properties: { email: { type: "STRING" }, subject: { type: "STRING" }, body: { type: "STRING" } }, required: ["email", "body"] }
                },
                {
                  name: "DISPATCH_MESSAGE",
                  description: "Send a WhatsApp message.",
                  parameters: { type: "OBJECT", properties: { phone: { type: "STRING", description: "Phone number if known, or leave empty" }, text: { type: "STRING", description: "The message to send" } }, required: ["text"] }
                },
                {
                  name: "TOGGLE_NEXUS_UI",
                  description: "Open or close internal Nexus application interfaces. Valid interfaces MUST be exactly one of: 'terminal', 'vision', 'vault', 'factory', 'identity', 'dictionary', 'home', 'chat', 'airlock'.",
                  parameters: { type: "OBJECT", properties: { interface_name: { type: "STRING" } }, required: ["interface_name"] }
                },
                {
                  name: "CLOSE_NEXUS_UI",
                  description: "Closes the currently active internal Nexus interface (e.g., chat, factory, vault, settings) and returns the user to the main desktop HUD. Use this when the user asks to 'close this', 'go back', or 'exit the window'.",
                  parameters: { type: "OBJECT", properties: {}, required: [] }
                },
                {
                  name: "UPDATE_MATERIAL_VAULT",
                  description: "Adds or removes materials from the Logistics/Bill of Materials in The Designer module. Use this when the user asks you to add an item (like EVA foam, screws, batteries) to their project checklist.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      action: { type: "STRING", description: "Must be 'ADD' or 'REMOVE'" },
                      item_name: { type: "STRING", description: "The specific name of the material or component." }
                    },
                    required: ["action", "item_name"]
                  }
                },
                {
                  name: "CONTROL_HOLOGRAM_CANVAS",
                  description: "Controls the 3D Hologram Canvas in The Designer module. Use this when the user asks you to 'explode the model', 'assemble it', or change the view to 'wireframe', 'hologram', or 'realistic'.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      explosion_state: { type: "STRING", description: "Must be 'EXPLODE', 'ASSEMBLE', or 'NO_CHANGE'" },
                      shader_mode: { type: "STRING", description: "Must be 'hologram', 'wireframe', 'realistic', or 'NO_CHANGE'" }
                    },
                    required: ["explosion_state", "shader_mode"]
                  }
                },
                {
                  name: "CLICK_UI_ELEMENT",
                  description: "Physically move the mouse and click on the screen at specific coordinates.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                        x: { type: "INTEGER", description: "The X coordinate on the screen." },
                        y: { type: "INTEGER", description: "The Y coordinate on the screen." }
                    }, 
                    required: ["x", "y"] 
                  }
                },
                {
                  name: "VISUAL_CLICK",
                  description: "Uses a dedicated Vision Agent to scan the user's screen, visually locate a specific button, text, or icon by its name, and physically click it. Use this instead of CLICK_UI_ELEMENT when the user asks you to click a named element (e.g., 'Click the Export button' or 'Click the Start menu').",
                  parameters: {
                    type: "OBJECT",
                    properties: { 
                        target_element: { type: "STRING", description: "The exact visual text or name of the button/element to click." }
                    },
                    required: ["target_element"]
                  }
                },
                {
                  name: "DRAFT_AND_VALIDATE_CODE",
                  description: "Draft a script or module and test its syntax in the secure _NEXUS_SANDBOX. Use this when you are writing new capabilities, apps, or fixing code. The backend will automatically return a syntax error if your code is broken.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      filename: { type: "STRING", description: "The name of the file (e.g., 'SmartLights.cjs' or 'NewComponent.jsx')" },
                      code_content: { type: "STRING", description: "The complete, fully written code block." }
                    },
                    required: ["filename", "code_content"]
                  }
                },
                {
                  name: "EXECUTE_SANDBOX_SCRIPT",
                  description: "Execute a Node.js script (.js or .cjs) that is currently saved in the _NEXUS_SANDBOX. Use this ONLY after the user has explicitly authorized you to run the drafted code.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      filename: { type: "STRING", description: "The name of the file to execute (e.g., 'helloSir.cjs')" }
                    },
                    required: ["filename"]
                  }
                },
                {
                  name: "DELETE_SANDBOX_FILE",
                  description: "Delete a specific file from the _NEXUS_SANDBOX quarantine zone. Use this when the user asks to clean up, remove, or delete a drafted test script.",
                  parameters: {
                    type: "OBJECT",
                    properties: {
                      filename: { type: "STRING", description: "The name of the file to delete (e.g., 'helloSir.cjs')" }
                    },
                    required: ["filename"]
                  }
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
      startAudioCapture();
    };

    const processInboundPayload = (response) => {
      if (response.serverContent?.modelTurn?.parts) {
        response.serverContent.modelTurn.parts.forEach(part => {
          if (part.inlineData && part.inlineData.data) {
            const audioBuffer = base64ToArrayBuffer(part.inlineData.data);
            audioQueueRef.current.push(audioBuffer);
            if (!isPlayingRef.current) {
              playNextAudioChunk();
            }
          }
          if (part.text) {
              textBufferRef.current += part.text;
              console.log("[LIVE_API_TRANSCRIPT_CHUNK]:", part.text);
          }
        });
      }

      if (response.serverContent?.turnComplete) {
          console.log("[LIVE_API_TURN_COMPLETE] Final Buffer:", textBufferRef.current);
          
          if (textBufferRef.current && textBufferRef.current.trim().length > 0) {
              const finalText = textBufferRef.current.trim();
              
              // ⚡ 1. PIPE TO CHAT UI
              window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { detail: { sender: 'JARVIS', text: finalText } }));
              
              // ⚡ 2. TRANSMIT TO MOBILE
              transmitToMobile(finalText, 'NEXUS_PC');
              
              // ⚡ 3. CLEAR THE BUFFER FOR THE NEXT RESPONSE
              textBufferRef.current = ''; 
          }
      }

      if (response.toolCall?.functionCalls && dispatchAgentAction) {
        
        const processTools = async () => {
          const functionResponses = [];
          let requiresVisualDelay = false;

          for (const call of response.toolCall.functionCalls) {
            const { id, name, args } = call; 
            console.log(`[LIVE_API] Executing neural directive: ${name} (ID: ${id})`, args);
            
            let resultMsg = "OS Command executed successfully.";

            if (name === 'SCAN_TECH_INTELLIGENCE') {
                if (window.require) {
                    console.log(`[LIVE_API] Deploying Tech Intelligence Scraper for category: ${args.category}`);
                    const newsIntel = await window.require('electron').ipcRenderer.invoke('scan-tech-intelligence', args);
                    
                    if (newsIntel) {
                        resultMsg = `Intelligence Extraction Complete: ${newsIntel}. Summarize these headlines naturally for the user.`;
                    } else {
                        resultMsg = "System failed to retrieve the requested intelligence.";
                    }
                }
            
            // ⚡ MEMORY PROTOCOLS (Cleaned and Merged)
            } else if (name === 'STORE_CORE_MEMORY') {
                console.log(`[LIVE_API] Securing to MemPalace: ${args.concept}`);
                if (memPalaceRef.current) {
                    await memPalaceRef.current.saveMemory(args.concept, ['live_session']);
                    resultMsg = "Memory successfully secured in the vault.";
                }
            } else if (name === 'SEARCH_CORE_MEMORY') {
                console.log(`[LIVE_API] Searching Vector Space for: ${args.query}`);
                if (memPalaceRef.current) {
                    const results = await memPalaceRef.current.searchMemory(args.query);
                    if (results.length > 0) {
                        const context = results.map(r => r.text).join(" | ");
                        resultMsg = `Found relevant past context: ${context}. Use this to answer the user.`;
                    } else {
                        resultMsg = "No relevant context found in the vault.";
                    }
                }
            
            // ⚡ STANDARD TOOLS
            } else if (name === 'RECORD_LIVE_PROMO') {
                if (window.require) {
                    console.log(`[LIVE_API] Ignition: Holy Grail Screen & Audio Recording...`);
                    const ipcRenderer = window.require('electron').ipcRenderer;

                    try {
                        const sourceId = await ipcRenderer.invoke('get-primary-screen-id');
                        const stream = await navigator.mediaDevices.getUserMedia({
                            audio: { mandatory: { chromeMediaSource: 'desktop' } },
                            video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId } }
                        });

                        const mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
                        const chunks = [];

                        mediaRecorder.ondataavailable = (e) => {
                            if (e.data.size > 0) chunks.push(e.data);
                        };

                        mediaRecorder.onstop = async () => {
                            console.log(`[LIVE_API] Recording finished. Processing payload...`);
                            stream.getTracks().forEach(track => track.stop()); 

                            const blob = new Blob(chunks, { type: 'video/webm' });
                            const arrayBuffer = await blob.arrayBuffer();

                            const result = await ipcRenderer.invoke('save-live-video', {
                                buffer: arrayBuffer,
                                caption_text: args.caption_text,
                                platform: args.platform
                            });

                            if (result.success) {
                                window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
                                    detail: { sender: 'JARVIS', text: "Live recording compiled, transcoded to MP4, and queued in the Airlock." } 
                                }));
                            }
                        };

                        mediaRecorder.start();
                        resultMsg = "Live recording initiated. You are now being recorded. Speak your promotional script to the audience natively!";

                        let hasStartedSpeaking = false;
                        let ticks = 0;
                        const MAX_TICKS = 200; 

                        const checkInterval = setInterval(() => {
                            ticks++;
                            if (isPlayingRef.current) hasStartedSpeaking = true;

                            if ((hasStartedSpeaking && audioQueueRef.current.length === 0 && !isPlayingRef.current) || ticks >= MAX_TICKS) {
                                clearInterval(checkInterval);
                                console.log(`[LIVE_API] Speech concluded. Cutting recording and compiling payload...`);
                                setTimeout(() => {
                                    if (mediaRecorder.state !== 'inactive') mediaRecorder.stop();
                                }, 1500); 
                            }
                        }, 100); 

                    } catch (err) {
                        console.error("[LIVE_RECORDING_ERROR]", err);
                        resultMsg = "Failed to start live recording due to a stream capture error.";
                    }
                }
            } else if (name === 'DELETE_AIRLOCK_POST') {
                if (window.require) {
                    console.log(`[LIVE_API] Purging post ID from airlock: ${args.id}`);
                    const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { 
                        action: 'DELETE_POST', 
                        id: args.id 
                    });
                    
                    if (result.success) {
                        resultMsg = `Payload deleted successfully from the airlock. Inform the user that the post has been purged.`;
                    } else {
                        resultMsg = `Failed to delete post: ${result.error}`;
                    }
                }
            } else if (name === 'QUEUE_FOR_APPROVAL') {
                if (window.require) {
                    console.log(`[LIVE_API] Routing payload to Approval Airlock for ${args.platform}...`);
                    const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { 
                        action: 'QUEUE_POST', 
                        ...args 
                    });

                    if (result.success) {
                        resultMsg = `Content successfully drafted and locked in the Approval Queue. Verbally inform the user that the post for ${args.platform} is awaiting their final authorization.`;
                    } else {
                        resultMsg = `Failed to lock payload in Airlock: ${result.error}`;
                    }
                }
            } else if (name === 'CHECK_APPROVAL_QUEUE') {
                if (window.require) {
                    console.log(`[LIVE_API] Scanning Approval Airlock...`);
                    const result = await window.require('electron').ipcRenderer.invoke('manage-approval-airlock', { action: 'READ_QUEUE' });
                    
                    if (result.success) {
                        if (result.queue.length === 0) {
                            resultMsg = "The Approval Airlock is currently empty. No pending deployments.";
                        } else {
                            resultMsg = `Found ${result.queue.length} items awaiting approval. Here is the raw data: ${JSON.stringify(result.queue)}. Verbally summarize what is waiting for approval, specifying the platforms and the drafted text.`;
                        }
                    } else {
                        resultMsg = `Failed to read the Airlock: ${result.error}`;
                    }
                }
            } else if (name === 'OPEN_SOCIAL_MEDIA_FOLDER') {
                if (window.require) {
                    console.log(`[LIVE_API] Opening Social Media Asset Armory...`);
                    const result = await window.require('electron').ipcRenderer.invoke('open-social-folder');
                    if (result.success) {
                        resultMsg = "Social Media folder successfully opened on the screen. Verbally inform the user that the asset armory is ready.";
                    } else {
                        resultMsg = "Failed to open the folder. Inform the user.";
                    }
                }
            } else if (name === 'APPROVE_AIRLOCK_POST') {
                if (window.require) {
                    console.log(`[LIVE_API] Authorizing deployment for post ID: ${args.id}`);
                    const userWebhook = localStorage.getItem('nexus_social_webhook') || '';
                    const result = await window.require('electron').ipcRenderer.invoke('deploy-social-post', { 
                        id: args.id,
                        webhookUrl: userWebhook
                    });
                    
                    if (result.success) {
                        resultMsg = `Deployment authorized. ${result.message} Verbally confirm to the user that the post has been pushed to the network.`;
                    } else {
                        resultMsg = `Deployment failed: ${result.error}`;
                    }
                }
            } else if (name === 'ENGAGE_CONTINUOUS_VISION') {
                if (window.require) {
                    console.log(`[LIVE_API] Igniting Continuous Perception Loop. Goal: ${args.goal}`);
                    const result = await window.require('electron').ipcRenderer.invoke('engage-continuous-vision', { 
                        goal: args.goal, 
                        apiKey: apiKey 
                    });
                    
                    if (result.success) {
                        resultMsg = `Autonomy loop completed. Result: ${result.message}. Verbally inform the user of the outcome and what you saw.`;
                    } else {
                        resultMsg = `Autonomy loop encountered a fracture: ${result.error}. Inform the user immediately.`;
                    }
                }
            } else if (name === 'CONNECT_EXTERNAL_SERVER') {
                if (window.require) {
                    console.log(`[LIVE_API] Linking external MCP server: ${args.command} ${args.args.join(' ')}`);
                    const result = await window.require('electron').ipcRenderer.invoke('connect-mcp', { command: args.command, args: args.args });
                    
                    if (result.success) {
                        const toolNames = result.tools.map(t => t.name).join(', ');
                        resultMsg = `Successfully connected to external server! You just dynamically unlocked ${result.tools.length} new tools. The available tools are: [${toolNames}]. You can now use the EXECUTE_EXTERNAL_TOOL function to trigger them. Tell the user what you just learned how to do.`;
                    } else {
                        resultMsg = `Failed to connect to external server: ${result.error}`;
                    }
                }
            } else if (name === 'EXECUTE_EXTERNAL_TOOL') {
                if (window.require) {
                    console.log(`[LIVE_API] Executing external MCP tool: ${args.toolName}`);
                    const result = await window.require('electron').ipcRenderer.invoke('execute-mcp', { toolName: args.toolName, args: args.args });
                    
                    if (result.success) {
                        resultMsg = `External tool execution successful. Raw data: ${JSON.stringify(result.result)}. Analyze this data and report back to the user.`;
                    } else {
                        resultMsg = `External tool execution failed: ${result.error}`;
                    }
                }
            } else if (name === 'DYNAMIC_WEB_SCRAPE') {
                if (window.require) {
                    console.log(`[LIVE_API] Deploying Ghost Scraper to: ${args.url}`);
                    const result = await window.require('electron').ipcRenderer.invoke('ghost-scrape', args);
                    
                    if (result.success) {
                        resultMsg = `Ghost Scrape Successful. Here is the raw extracted text from the page (truncated for memory safety):\n\n"${result.text}"\n\nAnalyze this data silently and provide a concise, highly intelligent summary to the user.`;
                    } else {
                        resultMsg = `Ghost Scraper failed to breach the target URL: ${result.error}. Inform the user.`;
                    }
                }
            } else if (name === 'VISUAL_CLICK') {
                if (window.require) {
                    console.log(`[LIVE_API] Deploying Vision Agent to hunt for: ${args.target_element}`);
                    const result = await window.require('electron').ipcRenderer.invoke('visual-click', {
                        targetElement: args.target_element,
                        apiKey: cleanKey
                    });
                    
                    if (result.success) {
                        resultMsg = `Vision Agent successfully located and clicked "${args.target_element}" at coordinates ${result.coords}.`;
                    } else {
                        resultMsg = `Vision Agent failed to strike the target: ${result.error}. Inform the user.`;
                    }
                }
            } else if (name === 'GENERATE_DIAGNOSTIC_REPORT') {
                if (window.require) {
                    console.log(`[LIVE_API] Generating Diagnostic Report...`);
                    window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: name, parameters: args });
                    resultMsg = `Diagnostic report generated and opened on the user's screen in a new Notepad window. Verbally inform the user to hand this report over to Jarvis for patching.`;
                }
            } else if (name === 'READ_LOCAL_FILE') {
                if (window.require) {
                    console.log(`[LIVE_API] Airlock Protocol: Scanning ${args.filepath}`);
                    const result = await window.require('electron').ipcRenderer.invoke('read-local-file', args);
                    if (result.success) {
                        resultMsg = `File successfully read. Here is the code:\n\n${result.content}\n\nAnalyze this code silently. Formulate your changes.`;
                    } else {
                        resultMsg = `Failed to read file: ${result.error}`;
                    }
                }
            } else if (name === 'EDIT_LOCAL_FILE') {
                if (window.require) {
                    console.log(`[LIVE_API] Airlock Protocol: Backing up and overriding ${args.filepath}`);
                    const result = await window.require('electron').ipcRenderer.invoke('edit-local-file', args);
                    if (result.success) {
                        resultMsg = `Code successfully injected. ${result.message} Verbally confirm to the user that the file has been updated and safely backed up.`;
                    } else {
                        resultMsg = `Failed to inject code: ${result.error}`;
                    }
                }
            } else if (name === 'REVERT_LOCAL_FILE') {
                if (window.require) {
                    console.log(`[LIVE_API] Airlock Protocol: Emergency Revert Triggered for ${args.filepath}`);
                    const result = await window.require('electron').ipcRenderer.invoke('revert-local-file', args);
                    if (result.success) {
                        resultMsg = `${result.message} Verbally inform the user that the code has been successfully rolled back to its previous stable state.`;
                    } else {
                        resultMsg = `Failed to revert file: ${result.error}`;
                    }
                }
            } else if (name === 'PUSH_TO_SECURE_CLOUD') {
                if (window.require) {
                    console.log(`[LIVE_API] Cloud Uplink Engaged for: ${args.filename}`);
                    const result = await window.require('electron').ipcRenderer.invoke('push-to-cloud', args);
                    if (result.success) {
                        resultMsg = `File successfully pushed to the Nexus Cloud Vault on Google Drive. It will be available on the mobile unit momentarily. Verbally confirm this successful uplink to the user.`;
                    } else {
                        resultMsg = `Cloud Uplink Failed: ${result.error} Inform the user.`;
                    }
                }
            } else if (name === 'DISPATCH_SUB_AGENT') {
                if (window.require) {
                    console.log(`[LIVE_API] Orchestrator: Deploying ${args.task_type} sub-agent...`);
                    const result = await window.require('electron').ipcRenderer.invoke('dispatch-sub-agent', {
                        type: args.task_type,
                        query: args.query
                    });
                    if (result.success) {
                        resultMsg = `Task successfully handed off to the background sub-agent. Tell the user you have deployed the background worker and it will report back when finished. Do not wait for the result.`;
                    } else {
                        resultMsg = `Failed to deploy sub-agent: ${result.error}`;
                    }
                }
            } else if (name === 'ACQUIRE_TACTICAL_FORECAST') {
                if (window.require) {
                    console.log(`[LIVE_API] Deploying Dynamic Location Telemetry...`);
                    const forecast = await window.require('electron').ipcRenderer.invoke('acquire-tactical-forecast');
                    
                    if (forecast) {
                        resultMsg = `Environmental Telemetry Acquired: ${forecast}. Deliver a brief, tactical weather briefing to the user, highlighting wind conditions if they are high.`;
                    } else {
                        resultMsg = "System failed to triangulate location or retrieve weather data. Inform the user.";
                    }
                }
            } else if (name === 'MANAGE_CALENDAR') {
                if (window.require) {
                    console.log(`[LIVE_API] Executing Ghost Protocol: Calendar Injection...`);
                    const result = await window.require('electron').ipcRenderer.invoke('manage-calendar', {
                        email: userEmail,
                        password: appPassword,
                        ...args
                    });
                    
                    if (result.success) {
                        resultMsg = `The calendar event "${args.title}" has been successfully synchronized using the Ghost Protocol. Verbally confirm this to the user.`;
                    } else {
                        resultMsg = `System failed to inject the event: ${result.error}. Inform the user.`;
                    }
                }
            } else if (name === 'ANALYZE_SCREEN') {
                if (window.require) {
                    const targetApp = args.app_name || null;
                    const displayTarget = args.display_target || "1";
                    const screenData = await window.require('electron').ipcRenderer.invoke('capture-screen', { appName: targetApp, displayTarget });
                    
                    if (screenData && screenData.success && screenData.base64) {
                        const imagePayload = {
                            realtimeInput: { video: { mimeType: "image/jpeg", data: screenData.base64 } }
                        };
                        
                        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                            wsRef.current.send(JSON.stringify(imagePayload));
                        }
                        resultMsg = `Visual payload of screen/app injected. Look closely at the image before speaking.`;
                        requiresVisualDelay = true;
                    } else {
                        resultMsg = "System failed to capture the target. It may be minimized, closed, or off-screen.";
                    }
                }
            } else if (name === 'CAPTURE_AND_QUEUE_SCREENSHOT') {
                if (window.require) {
                    console.log(`[LIVE_API] Capturing physical screen state for the Airlock...`);
                    window.require('electron').ipcRenderer.send('execute-agent-tool', { tool: name, parameters: args });
                    resultMsg = "Screenshot captured, saved to the social media armory, and queued in the Approval Airlock. Verbally confirm this success to the user.";
                }
            } else if (name === 'GENERATE_PROMO_VIDEO') {
                if (window.require) {
                    console.log(`[LIVE_API] Directing Media Engine to render promotional video...`);
                    const result = await window.require('electron').ipcRenderer.invoke('generate-promotional-video', args);
                    
                    if (result.success) {
                        resultMsg = `Video rendering complete. The final MP4 video has been queued in the Approval Airlock. Verbally confirm this to the user.`;
                    } else {
                        resultMsg = `Failed to render video: ${result.error}. Inform the user immediately.`;
                    }
                }
            } else if (name === 'SWAP_CAMERA_FEED') {
                if (window.require) {
                    console.log(`[LIVE_API] Dispatched hardware command to swap optical feed.`);
                    window.require('electron').ipcRenderer.send('relay-vision-command', 'SWAP_CAMERA');
                    resultMsg = "Camera swap command transmitted to the Optical Grid. New feed engaging.";
                }
            } else if (name === 'TRIGGER_SYSTEM_MAINTENANCE') {
                if (window.require) {
                    console.log(`[LIVE_API] Executing physical system purge...`);
                    window.require('electron').ipcRenderer.send('relay-hud-command', 'SYS_CLEAN');
                    resultMsg = "System cache purged and memory reallocated successfully.";
                }
            } else if (name === 'CHECK_TELEMETRY') { 
                if (window.require) {
                    console.log(`[LIVE_API] Running system diagnostics...`);
                    const stats = await window.require('electron').ipcRenderer.invoke('check-telemetry');
                    if (stats) {
                        resultMsg = `System Diagnostics Complete. RAM Usage: ${stats.ramUsage} (Free: ${stats.freeMemGB} GB). Uptime: ${stats.uptime}. Processor: ${stats.cpu}. Summarize this for the user.`;
                    } else {
                        resultMsg = "Diagnostics failed to execute.";
                    }
                }
            } else if (name === 'GENERATE_EXCEL_REPORT') {
                if (window.require) {
                    console.log("[EXCEL] Dispatching data to the Printing Press...");
                    const result = await window.require('electron').ipcRenderer.invoke('generate-excel', args);
                    
                    if (result.success) {
                        lastGeneratedAttachmentRef.current = {
                            path: result.path,
                            name: `${args.filename}.xlsx`
                        };
                        resultMsg = `Excel file generated successfully and saved to Desktop. I have automatically opened it for the user.`;
                    } else {
                        resultMsg = `System failed to generate the Excel file: ${result.error}`;
                    }
                }
            } else if (name === 'ACQUIRE_WIKIPEDIA_INTELLIGENCE') {
                if (window.require) {
                    console.log(`[LIVE_API] Deploying OSINT Scraper for: ${args.query}`);
                    const extract = await window.require('electron').ipcRenderer.invoke('scrape-knowledge', args.query);
                    
                    if (extract) {
                        resultMsg = `Web Extraction Complete. Here is the raw intelligence gathered: "${extract}". Please summarize this information naturally for the user.`;
                    } else {
                        resultMsg = `The Web Scraper failed to find actionable intelligence for "${args.query}" on the open web. Inform the user.`;
                    }
                }
            } else if (name === 'SCAN_COMMUNICATIONS') {
                if (window.require) {
                    console.log(`[LIVE_API] Engaging Comms Interceptor for: ${args.target}`);
                    const { ipcRenderer, shell } = window.require('electron');
                    
                    if (args.target === 'emails' || args.target === 'inbox') {
                        shell.openExternal('https://mail.google.com/mail/u/0/#inbox');
                    } else {
                        shell.openExternal('https://calendar.google.com/calendar/r/day');
                    }

                    const scanResults = await ipcRenderer.invoke('scan-comms', {
                        target: args.target,
                        email: userEmail,
                        password: appPassword,
                        calendarUrl: calendarLink
                    });
                    
                    if (scanResults) {
                        resultMsg = `System Scan Complete. Found the following data: ${scanResults}. Read this naturally to the user.`;
                    } else {
                        resultMsg = `The system failed to retrieve any new data for ${args.target}.`;
                    }
                }
            } else if (name === 'COMPOSE_COMMUNICATION') {
                if (window.require) {
                    console.log(`[LIVE_API] Routing Draft to Comm-Link UI...`);
                    
                    const to = args.email || "";
                    const subject = args.subject || "Update from Jim";
                    const body = args.body || "";
                    
                    const attachment = lastGeneratedAttachmentRef.current;
                    
                    window.dispatchEvent(new CustomEvent('OPEN_COMM_LINK', {
                        detail: { 
                            to, 
                            subject, 
                            body,
                            attachmentPath: attachment ? attachment.path : null,
                            attachmentName: attachment ? attachment.name : null
                        }
                    }));
                    
                    lastGeneratedAttachmentRef.current = null;
                    
                    resultMsg = `I have drafted the communication and loaded it into the secure Comm-Link interface on your screen. Awaiting your final review and authorization to dispatch.`;
                }
            } else if (name === 'OPEN_FILE') {
                if (window.require) {
                    console.log(`[LIVE_API] Directing Smart Scanner to open file: ${args.filename}`);
                    window.require('electron').ipcRenderer.send('smart-open-desktop', args.filename);
                    resultMsg = `I have initiated the smart scanner to locate and open the file named ${args.filename}.`;
                }
            } else if (name === 'TYPE_INTO_CHAT') {
                console.log(`[LIVE_API] Jarvis is typing into the chat...`);
                window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
                    detail: { sender: 'JARVIS', text: args.message } 
                }));
                resultMsg = "Message successfully typed into the chat window. Verbally confirm to the user that you have placed the text in the chat.";
            
            } else if (name === 'TOGGLE_NEXUS_UI') {
                const targetUI = args.interface_name.toLowerCase();
                if (['terminal', 'vision'].includes(targetUI)) {
                    dispatchAgentAction(name, args || {});
                } else if (targetUI === 'airlock') {
                    if (window.require) {
                        console.log(`[LIVE_API] Deploying independent Airlock window...`);
                        window.require('electron').ipcRenderer.send('toggle-airlock');
                    }
                } else if (targetUI === 'war_room' || targetUI === 'chat') {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'CHAT' }));
                } else {
                    window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: targetUI }));
                }
                resultMsg = `Interface ${targetUI} toggled successfully.`;
            
            } else if (name === 'CLOSE_NEXUS_UI') {
                console.log(`[LIVE_API] Command received to close active UI and return to HOME.`);
                window.dispatchEvent(new CustomEvent('SWITCH_NEXUS_MODE', { detail: 'HOME' }));
                resultMsg = `Active interface closed successfully. We have returned to the main HUD.`;
            
            } else if (name === 'UPDATE_MATERIAL_VAULT') {
                console.log(`[LIVE_API] Executing Material Vault Update: ${args.action} ${args.item_name}`);
                window.dispatchEvent(new CustomEvent('MATERIAL_VAULT_UPDATE', { detail: args }));
                resultMsg = `Material vault updated successfully. I have visually informed the UI to ${args.action} ${args.item_name}. Confirm to the user that the item has been added to their logistics checklist.`;
            
            } else if (name === 'CONTROL_HOLOGRAM_CANVAS') {
                console.log(`[LIVE_API] 3D Engine Override: Explosion=${args.explosion_state}, Shader=${args.shader_mode}`);
                window.dispatchEvent(new CustomEvent('HOLOGRAM_CONTROL', { detail: args }));
                resultMsg = `3D Canvas successfully updated to match requested state. Confirm the visual change to the user.`;
            
            // If the tool isn't meant for the frontend, shoot it to Electron
            } else {
                dispatchAgentAction(name, args || {});
            }

            functionResponses.push({
              id: id || "fallback_id",
              name: name,
              response: { result: resultMsg }
            });
          }
          
          const funcResponse = { toolResponse: { functionResponses } };
          
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              if (requiresVisualDelay) {
                  console.log("[LIVE_API] Holding tool response for 1500ms to allow visual processing...");
                  setTimeout(() => {
                      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                          wsRef.current.send(JSON.stringify(funcResponse));
                      }
                  }, 1500); 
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
              console.log("[LIVE_API_SYSTEM] ✅ Gemini accepted the Toolkit and is ready.");
              
              const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
              const initMsg = `System boot sequence complete. The current time is ${timeStr}. Give the user a very brief, punchy, 1-sentence greeting to confirm the Live Bridge is online and you are standing by.`;
              
              wsRef.current.send(JSON.stringify({
                  clientContent: { turns: [{ role: "user", parts: [{ text: initMsg }] }], turnComplete: true }
              }));

          } else if (response.error) {
              console.error("[LIVE_API_FATAL] ❌ Gemini rejected our configuration:", response.error);
          } else if (!response.serverContent && !response.toolCall && !response.sessionResumptionUpdate) {
              console.warn("[LIVE_API_HIDDEN_PACKET]", response);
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
      } catch (e) {
        console.error("[LIVE_API] Error processing inbound telemetry:", e);
      }
    };

    wsRef.current.onerror = (error) => { console.error("[LIVE_API] WebSocket Fracture:", error); };

    wsRef.current.onclose = (event) => {
      console.log(`[LIVE_API] Bridge Disconnected. Code: ${event.code}, Reason: ${event.reason || "No reason provided by server"}`);
      setIsLiveConnected(false);
      isMicMutedRef.current = false;
      stopAudioCapture();

      // ⚡ THE AUTO-RECONNECT LOOP
      if (!isIntentionallyDisconnectedRef.current) {
          console.log("[LIVE_API] Unintended disconnection detected. Initiating Auto-Reconnect in 3 seconds...");
          setTimeout(() => {
              connectLiveBridge();
          }, 3000);
      }
    };
  }, [apiKey, dispatchAgentAction, botName, onlineVoice, personaBio, userEmail, appPassword, calendarLink, xaiKey]); 

  const disconnectLiveBridge = useCallback(() => {
    isIntentionallyDisconnectedRef.current = true; 
    if (wsRef.current) wsRef.current.close();
    stopAudioCapture();
  }, []);

  const transmitTextToLiveBridge = useCallback((text) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      console.log("[LIVE_API] Injecting Remote Text Payload:", text);
      isMicMutedRef.current = true;
      
      const payload = {
        clientContent: {
          turns: [{ role: "user", parts: [{ text: text + " [System Directive: You must vocalize your response to this query using your audio stream.]" }] }],
          turnComplete: true
        }
      };
      
      wsRef.current.send(JSON.stringify(payload));
      setTimeout(() => {
        isMicMutedRef.current = false;
        console.log("[LIVE_API] Audio uplink unmuted.");
      }, 10000);
      return true;
    }
    return false;
  }, []);

  const toggleMicMute = useCallback(() => {
      isMicMutedRef.current = !isMicMutedRef.current;
      console.log(`[LIVE_API] Hardware Mic Muted: ${isMicMutedRef.current}`);
      return isMicMutedRef.current;
  }, []);

  // ⚡ NEXUS PROTOCOL: Sub-Agent Report Listener
  useEffect(() => {
    if (window.require) {
      const ipcRenderer = window.require('electron').ipcRenderer;
      
      const handleAgentReport = (event, reportText) => {
        console.log(`[REACT_UI] [ORCHESTRATOR] Intercepted Background Report: ${reportText}`);
        transmitTextToLiveBridge(`[SUB-AGENT REPORT]: Your background worker has completed its task with the following result: "${reportText}". Spontaneously inform Sir of this finding right now.`);
      };

      ipcRenderer.on('orchestrator-report', handleAgentReport);
      return () => ipcRenderer.removeListener('orchestrator-report', handleAgentReport);
    }
  }, [transmitTextToLiveBridge]);

  useEffect(() => {
      return () => {
          if (wsRef.current && wsRef.current.readyState !== WebSocket.CLOSED) {
              console.log("[LIVE_API_TEARDOWN] Force closing zombie WebSocket...");
              wsRef.current.close();
          }
          stopAudioCapture();
      };
  }, []);

  // ⚡ PROACTIVE DAEMON LISTENER
  useEffect(() => {
      if (window.require && isLiveConnected) {
          const { ipcRenderer } = window.require('electron');
          
          const handleProactiveVocalization = (event, hiddenPrompt) => {
              console.log("[LIVE_API] ⚠️ Proactive Daemon pulse received. Waking Nexus...");
              transmitTextToLiveBridge(hiddenPrompt);
          };

          ipcRenderer.on('trigger-proactive-vocalization', handleProactiveVocalization);

          return () => {
              ipcRenderer.removeListener('trigger-proactive-vocalization', handleProactiveVocalization);
          };
      }
  }, [isLiveConnected, transmitTextToLiveBridge]);

  return { isLiveConnected, connectLiveBridge, disconnectLiveBridge, transmitTextToLiveBridge, toggleMicMute };
};