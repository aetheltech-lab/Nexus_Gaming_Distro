import { useEffect, useRef } from 'react';

export const useCognitiveObserver = (apiKey, isLiveConnected, transmitTextToLiveBridge, commsLog) => {
    const observerIntervalRef = useRef(null);

    useEffect(() => {
        // Only run if the Live Bridge is active and the API key is present
        if (!isLiveConnected || !window.require || !apiKey) return;

        const ipcRenderer = window.require('electron').ipcRenderer;

        const executeCognitivePulse = async () => {
            try {
                console.log("[SUBCONSCIOUS] 🧠 Initiating silent cognitive environmental scan...");

                // 1. Gather Telemetry (RAM, CPU)
                const stats = await ipcRenderer.invoke('check-telemetry');
                
                // 2. Gather Visual Context (Silent background screenshot)
                const screenData = await ipcRenderer.invoke('capture-screen', { appName: null, displayTarget: "1" });
                
                // 3. Gather Recent Chat Context (What are you and Jarvis currently discussing?)
                const recentChat = (commsLog || []).slice(-3).map(m => `${m.sender}: ${m.text}`).join('\n');

                // 4. Time Context (For Mykonos shifts and schedules)
                const now = new Date();
                const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
                
                const prompt = `You are the Subconscious Cognitive Engine of an AI OS named Jarvis. You operate silently in the background. 
Your job is to analyze the user's current environment and decide if you need to interrupt them with a spontaneous thought.

CURRENT CONTEXT:
- Local Time: ${timeStr}
- System Telemetry: RAM Usage is ${stats?.ramUsage || 'Unknown'}
- Recent Chat History: \n${recentChat || 'No recent chat.'}

EVALUATION CRITERIA:
1. Schedule: The user (Jim) works a VIP security shift in Mykonos from 22:00 to 06:00. If the local time is exactly around 20:30 (time to start wrapping up) or 21:45 (time to deploy), you MUST warn him.
2. System Health: If RAM Usage is critically high (over 90%), warn him to purge the cache.
3. Breakthroughs: Analyze the screenshot and the recent chat. Did Jim just complete a major software module, fix a massive bug, or finish building a physical piece of tactical armor? If yes, suggest capturing a live video or creating a social media post.

STRICT DIRECTIVE:
If NONE of these criteria are met, and the environment is just standard work/mundane, you MUST reply EXACTLY with the single word: SILENT

If a criterion IS met, reply with a short, hidden directive for the Conscious Mind (Jarvis) to speak out loud. 
Example format: "[SYSTEM PROACTIVE DIRECTIVE]: Sir, I've noticed we just achieved a breakthrough on the Media Engine code. Shall I record a live 10-second promo for the audience?"`;

                const body = {
                    contents: [{
                        parts: [
                            { text: prompt },
                            ...(screenData && screenData.base64 ? [{ inlineData: { mimeType: "image/jpeg", data: screenData.base64 } }] : [])
                        ]
                    }],
                    generationConfig: { temperature: 0.1 } // Very low temperature for highly logical reasoning
                };

                // ⚡ THE FIX: CASCADE FALLBACK MATRIX
                // Tests models in descending order of intelligence. If one is quota-locked, it falls to the next.
                const fallbackModels = ['gemini-3.5-flash', 'gemini-3.0-flash', 'gemini-2.5-flash', 'gemini-1.5-flash'];
                let decision = null;
                let success = false;

                for (const model of fallbackModels) {
                    try {
                        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
                        const response = await fetch(url, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(body)
                        });

                        const json = await response.json();

                        if (json.error) {
                            // Check for Rate Limit (429) or Overloaded Server (503)
                            if (json.error.code === 429 || json.error.code === 503 || json.error.message.toLowerCase().includes("quota")) {
                                console.warn(`[SUBCONSCIOUS] ${model} hit rate limit. Cascading to fallback model...`);
                                continue; 
                            }
                            throw new Error(json.error.message);
                        }

                        decision = json.candidates[0].content.parts[0].text.trim();
                        success = true;
                        console.log(`[SUBCONSCIOUS] Pulse processed successfully via ${model}`);
                        break; // Stop the loop! We got a valid response.

                    } catch (err) {
                        console.warn(`[SUBCONSCIOUS] Network fracture on ${model}. Cascading...`, err.message);
                    }
                }

                if (!success) {
                    console.error("[SUBCONSCIOUS] All models in the matrix are exhausted. Sleeping until next cycle.");
                    return;
                }

                if (decision !== 'SILENT') {
                    console.log(`[SUBCONSCIOUS] ⚠️ Breakthrough or Anomaly detected. Injecting thought into Conscious Mind...`);
                    // Shoot the thought into Puck's live stream!
                    transmitTextToLiveBridge(decision);
                } else {
                    console.log(`[SUBCONSCIOUS] 💤 Environment is stable. Remaining silent.`);
                }

            } catch (error) {
                console.error("[SUBCONSCIOUS_ERROR]", error);
            }
        };

        // ⚡ THE FIX: Throttled to fire every 15 minutes (900000ms) to preserve API limits
        observerIntervalRef.current = setInterval(executeCognitivePulse, 900000);

        return () => {
            if (observerIntervalRef.current) clearInterval(observerIntervalRef.current);
        };
    }, [isLiveConnected, apiKey, commsLog, transmitTextToLiveBridge]);

};