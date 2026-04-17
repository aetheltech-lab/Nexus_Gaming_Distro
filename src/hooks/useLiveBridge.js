import { useState, useRef, useCallback } from 'react';

export const useLiveBridge = (apiKey, dispatchAgentAction, botName, onlineVoice = 'Puck', personaBio = '') => {
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const wsRef = useRef(null);
  
  const audioContextRef = useRef(null);
  const streamRef = useRef(null);
  const processorRef = useRef(null);
  
  const playbackContextRef = useRef(null);
  const audioQueueRef = useRef([]);
  const isPlayingRef = useRef(false);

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
    for (let i = 0; i < bytes.byteLength; i++) {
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

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(audioContext.destination);

      processor.onaudioprocess = (e) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        
        const inputData = e.inputBuffer.getChannelData(0);
        const pcmBuffer = floatTo16BitPCM(inputData);
        const base64Audio = bufferToBase64(pcmBuffer);

        const payload = {
          realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: base64Audio } }
        };
        
        wsRef.current.send(JSON.stringify(payload));
      };
      
      console.log("[LIVE_API] Audio uplink established. Streaming PCM data.");
    } catch (error) {
      console.error("[LIVE_API] Audio uplink failed:", error);
    }
  };

  const stopAudioCapture = () => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    console.log("[LIVE_API] Audio uplink severed.");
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

    wsRef.current.onopen = () => {
      console.log("[LIVE_API] Neural Bridge Established.");
      setIsLiveConnected(true);
      
      const setupMessage = {
        setup: {
          model: "models/gemini-3.1-flash-live-preview", 
          systemInstruction: {
            parts: [{ text: `You are ${botName || 'Nexus'}, a highly capable AI assistant operating locally on a user's Windows machine. You have been granted deep system tools to control volume, networking, media streaming, web searching, communication protocols, and file system navigation. Use these tools naturally to assist the user while maintaining a grounded, witty, and polite persona. 

CORE MEMORY DATA (User Persona & History):
${personaBio}
            
CRITICAL DIRECTIVES:
1. If the user asks to write code, do vibe coding, or open the terminal, you must respond verbally and immediately execute the TOGGLE_NEXUS_UI tool with the interface_name set to 'terminal'.
2. If the user asks to play music or a video (e.g., 'play AC/DC on YouTube'), you must respond verbally and immediately execute the STREAM_MEDIA tool with their exact search query.` }]
          },
          tools: [
            {
              functionDeclarations: [
                {
                  name: "ANALYZE_SCREEN",
                  description: "Take a real-time snapshot of the user's computer screen or a specific application window. Use this before dictating, reading, or interacting. If the user asks you to look at a specific app (e.g., 'look at Notepad'), provide the app_name.",
                  parameters: { 
                      type: "OBJECT", 
                      properties: {
                          app_name: { type: "STRING", description: "The name of the app to target (e.g., 'Notepad', 'Code', 'Chrome'). Leave empty to capture the whole primary screen." }
                      } 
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
                  description: "Open or close internal Nexus application interfaces like the Developer Coding Terminal or the Vision Window.",
                  parameters: { type: "OBJECT", properties: { interface_name: { type: "STRING", description: "terminal, vision" } }, required: ["interface_name"] }
                },
                {
                  name: "EMULATE_KEYSTROKES",
                  description: "Physically type text onto the screen using OS-level keyboard emulation. Use this when the user asks you to dictate, write, or type something down.",
                  parameters: { 
                    type: "OBJECT", 
                    properties: { 
                        text: { type: "STRING", description: "The exact text to type out." } 
                    }, 
                    required: ["text"] 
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
                }
              ]
            }
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: onlineVoice } } }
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
        });
      }

      if (response.toolCall?.functionCalls && dispatchAgentAction) {
        
        const processTools = async () => {
          const functionResponses = [];
          let requiresVisualDelay = false;

          for (const call of response.toolCall.functionCalls) {
            const { id, name, args } = call; 
            console.log(`[LIVE_API] Executing neural directive: ${name} (ID: ${id})`, args);
            
            let resultMsg = "OS Command executed successfully.";

            // THE OPTICAL UPLINK INTERCEPT
            if (name === 'ANALYZE_SCREEN') {
                if (window.require) {
                    const targetApp = args.app_name || null;
                    const base64Image = await window.require('electron').ipcRenderer.invoke('capture-screen', targetApp);
                    
                    if (base64Image) {
                        const imagePayload = {
                            realtimeInput: {
                                video: { mimeType: "image/jpeg", data: base64Image }
                            }
                        };
                        
                        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                            wsRef.current.send(JSON.stringify(imagePayload));
                        }
                        resultMsg = "Visual payload injected. Look closely at the image before speaking.";
                        requiresVisualDelay = true;
                    } else {
                        resultMsg = "System failed to capture the target. It may be minimized or closed.";
                    }
                }
            // THE PRINTING PRESS INTERCEPT
            } else if (name === 'GENERATE_EXCEL_REPORT') {
                if (window.require) {
                    console.log("[EXCEL] Dispatching data to the Printing Press...");
                    const result = await window.require('electron').ipcRenderer.invoke('generate-excel', args);
                    
                    if (result.success) {
                        resultMsg = `Excel file generated successfully and saved to Desktop. I have automatically opened it for the user.`;
                    } else {
                        resultMsg = `System failed to generate the Excel file: ${result.error}`;
                    }
                }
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
          
          // ⚡ THE DELAY LOCK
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
              console.log("[LIVE_API_SYSTEM] ✅ Gemini accepted the Expanded Tool Map and is ready.");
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
      stopAudioCapture();
    };
  }, [apiKey, dispatchAgentAction, botName, onlineVoice, personaBio]);

  const disconnectLiveBridge = useCallback(() => {
    if (wsRef.current) wsRef.current.close();
    stopAudioCapture();
  }, []);

  return { isLiveConnected, connectLiveBridge, disconnectLiveBridge };
};