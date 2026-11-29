import { useEffect, useRef } from 'react';

export const useCognitiveObserver = (apiKey, isLiveConnected, transmitTextToLiveBridge, commsLog) => {
    const observerIntervalRef = useRef(null);

    useEffect(() => {
        if (!isLiveConnected || !window.require || !apiKey) return;

        const ipcRenderer = window.require('electron').ipcRenderer;

        const executeCognitivePulse = async () => {
            try {
                console.log("[SUBCONSCIOUS] 🧠 Initiating silent cognitive environmental scan...");

                const stats = await ipcRenderer.invoke('check-telemetry');
                const screenData = await ipcRenderer.invoke('capture-screen', { appName: null, displayTarget: "1" });
                const recentChat = (commsLog || []).slice(-3).map(m => `${m.sender}: ${m.text}`).join('\n');

                const now = new Date();
                const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
                
                const prompt = `You are the Subconscious Cognitive Engine of an AI OS named Nexus. You operate silently in the background. 
Your job is to analyze the user's current environment and decide if you need to interrupt them with a spontaneous thought.

CURRENT CONTEXT:
- Local Time: ${timeStr}
- System Telemetry: RAM Usage is ${stats?.ramUsage || 'Unknown'}
- Recent Chat History: \n${recentChat || 'No recent chat.'}

EVALUATION CRITERIA:
1. Time Management: If it is late at night (e.g., past 23:00) and the user has been working continuously on code or complex tasks, suggest a brief rest or a system shutdown.
2. System Health: If RAM Usage is critically high (over 90%), warn the user to purge the system cache.
3. Breakthroughs & Productivity: Analyze the screenshot and the recent chat. Did the user just complete a major software module, fix a massive bug, or finish a complex design? If yes, suggest capturing a live video or creating a social media post to share their progress.

STRICT DIRECTIVE:
If NONE of these criteria are met, and the environment is just standard work/mundane, you MUST reply EXACTLY with the single word: SILENT

If a criterion IS met, reply with a short, hidden directive for the Conscious Mind (Nexus) to speak out loud. 
Example format: "[SYSTEM PROACTIVE DIRECTIVE]: User, I've noticed we just achieved a breakthrough on the codebase. Shall I record a live 10-second promo for the audience?"`;

                const body = {
                    contents: [{
                        parts: [
                            { text: prompt },
                            ...(screenData && screenData.base64 ? [{ inlineData: { mimeType: "image/jpeg", data: screenData.base64 } }] : [])
                        ]
                    }],
                    generationConfig: { temperature: 0.1 } 
                };

                const fallbackModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
                let decision = null;
                let success = false;
                const cleanKey = String(apiKey || '').trim();

                for (const model of fallbackModels) {
                    try {
                        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
                        const response = await fetch(url, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'x-goog-api-key': cleanKey
                            },
                            body: JSON.stringify(body)
                        });

                        const json = await response.json();

                        if (json.error) {
                            const errCode = Number(json.error.code || response.status);
                            if (errCode === 404 || errCode === 429 || errCode === 503 || String(json.error.message || '').toLowerCase().includes("quota")) {
                                console.warn(`[SUBCONSCIOUS] ${model} unavailable (${errCode}). Cascading to fallback model...`);
                                continue; 
                            }
                            throw new Error(json.error.message);
                        }

                        decision = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
                        if (!decision) continue;
                        success = true;
                        console.log(`[SUBCONSCIOUS] Pulse processed successfully via ${model}`);
                        break; 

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
                    transmitTextToLiveBridge(decision);
                } else {
                    console.log(`[SUBCONSCIOUS] 💤 Environment is stable. Remaining silent.`);
                }

            } catch (error) {
                console.error("[SUBCONSCIOUS_ERROR]", error);
            }
        };

        observerIntervalRef.current = setInterval(executeCognitivePulse, 900000);

        return () => {
            if (observerIntervalRef.current) clearInterval(observerIntervalRef.current);
        };
    }, [isLiveConnected, apiKey, commsLog, transmitTextToLiveBridge]);
};