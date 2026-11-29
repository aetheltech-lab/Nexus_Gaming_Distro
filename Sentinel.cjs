const os = require('os');
const { BrowserWindow } = require('electron');

class SentinelAgent {
  constructor() {
    this.interval = null;
    this.startupTimeout = null;
    this.mainWindowGetter = null;
    this.thresholds = {
      ram: 0.85 // 85% RAM threshold
    };
    this.lastAlertTime = 0; // Cooldown timer (prevents spamming alerts)
  }

  setMainWindowGetter(fn) {
    this.mainWindowGetter = typeof fn === 'function' ? fn : null;
  }

  start() {
    if (this.interval || this.startupTimeout) return;
    console.log('[SENTINEL] Proactive Voice Daemon engaged. Delaying first scan for 40s...');

    this.startupTimeout = setTimeout(() => {
      this.startupTimeout = null;
      this.scan();
    }, 40000);

    this.interval = setInterval(() => this.scan(), 300000);
  }

  scan() {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const usagePercent = usedMem / totalMem;

    const now = Date.now();
    const cooldownPassed = now - this.lastAlertTime > 900000;

    if (usagePercent > this.thresholds.ram) {
      this.executeBoost(usagePercent, cooldownPassed);
    }
  }

  executeBoost(usagePercent, triggerProactiveVoice = false) {
    try {
      if (global.gc) global.gc();

      const percentageFormatted = (usagePercent * 100).toFixed(1);
      const alertMessage = `RAM load reached ${percentageFormatted}%. Autonomous optimization executed.`;

      const targetWindow =
        (this.mainWindowGetter && this.mainWindowGetter()) ||
        BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());

      if (
        targetWindow &&
        !targetWindow.isDestroyed() &&
        targetWindow.webContents &&
        !targetWindow.webContents.isDestroyed()
      ) {
        try {
          targetWindow.webContents.send('holographic-alert', alertMessage);
          targetWindow.webContents.send(
            'agent-mobile-alert',
            `[SENTINEL WARNING]: High memory load neutralized. RAM was at ${percentageFormatted}%.`
          );

          if (triggerProactiveVoice) {
            this.lastAlertTime = Date.now();
            const liveVoicePrompt = `[SYSTEM PROACTIVE ALERT]: System RAM load spiked to ${percentageFormatted}%. You have automatically optimized system memory. Spontaneously inform the user of this optimization in a brief, professional, 1-sentence statement.`;
            targetWindow.webContents.send('dispatch-proactive-voice', liveVoicePrompt);
          }
        } catch {
          console.warn('[SENTINEL_IPC_WARNING] Target window unavailable during transmission.');
        }
      }
    } catch (error) {
      console.error('[SENTINEL_ERROR]', error);
    }
  }

  stop() {
    if (this.startupTimeout) {
      clearTimeout(this.startupTimeout);
      this.startupTimeout = null;
    }
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      console.log('[SENTINEL] Proactive Voice Daemon offline.');
    }
  }
}

module.exports = new SentinelAgent();
