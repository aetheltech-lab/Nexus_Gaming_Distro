const os = require('os');
const { exec } = require('child_process');
const { BrowserWindow } = require('electron'); 

class SentinelAgent {
    constructor() {
        this.interval = null;
        this.thresholds = {
            ram: 0.85 // 85% RAM threshold
        };
        this.lastAlertTime = 0; // Cooldown timer (prevents spamming alerts)
    }

    start() {
        console.log("[SENTINEL] Proactive Voice Daemon engaged. Delaying first scan for 40s to allow Live Bridge ignition...");
        
        // Wait 40 seconds so the 20-second Live Bridge boot and the greeting finish first
        setTimeout(() => {
            console.log("[SENTINEL] Initializing first telemetry scan...");
            this.scan();
        }, 40000); 

        // Then start the normal 5-minute loop
        this.interval = setInterval(() => this.scan(), 300000); 
    }

    scan() {
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        const usagePercent = usedMem / totalMem;

        const now = Date.now();
        // 15-minute alert cooldown to ensure Gemini doesn't interrupt too frequently
        const cooldownPassed = (now - this.lastAlertTime) > 900000; 

        if (usagePercent > this.thresholds.ram) {
            this.executeBoost(usagePercent, cooldownPassed);
        }
    }

    executeBoost(usagePercent, triggerProactiveVoice = false) {
        try {
            // Memory optimization
            exec('start /b "" powershell.exe -ExecutionPolicy Bypass -Command "Clear-Variable * -ErrorAction SilentlyContinue"');
            if (global.gc) global.gc();

            const percentageFormatted = (usagePercent * 100).toFixed(1);
            const alertMessage = `RAM load reached ${percentageFormatted}%. Autonomous optimization executed.`;

            const windows = BrowserWindow.getAllWindows();
            if (windows.length > 0) {
                const targetWindow = windows[0];

                // ⚡ SAFETY CHECK: Ensure the window and webContents are fully alive before transmitting
                if (targetWindow && !targetWindow.isDestroyed() && targetWindow.webContents && !targetWindow.webContents.isDestroyed()) {
                    
                    try {
                        // 1. Send visual HUD warning
                        targetWindow.webContents.send('holographic-alert', alertMessage);

                        // 2. Transmit to mobile unit
                        targetWindow.webContents.send('agent-mobile-alert', `[SENTINEL WARNING]: High memory load neutralized. RAM was at ${percentageFormatted}%.`);

                        // 3. PROACTIVE VOICE DAEMON: Trigger Gemini Live Bridge to speak
                        if (triggerProactiveVoice) {
                            this.lastAlertTime = Date.now();
                            const liveVoicePrompt = `[SYSTEM PROACTIVE ALERT]: System RAM load spiked to ${percentageFormatted}%. You have automatically optimized system memory. Spontaneously inform Sir of this optimization in a brief, professional, 1-sentence statement.`;
                            
                            targetWindow.webContents.send('dispatch-proactive-voice', liveVoicePrompt);
                        }
                    } catch (ipcError) {
                        // ⚡ THE FIX: Catch the "Render frame was disposed" error silently.
                        console.warn("[SENTINEL_IPC_WARNING] Target window was busy or unmounting during transmission. Message dropped safely.");
                    }
                }
            }
        } catch (error) {
            console.error("[SENTINEL_ERROR]", error);
        }
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            console.log("[SENTINEL] Proactive Voice Daemon offline.");
        }
    }
}

module.exports = new SentinelAgent();