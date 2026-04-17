// src/utils/dictionary.js
export const systemDictionary = {
  shell: [
    { 
      command: "start live bridge", 
      action: "Execute Command: SYSTEM >> LIVE BRIDGE", 
      type: "system", 
      path: "SYS_LIVE_TOGGLE", 
      response: "" 
    },
    { 
      command: "stop live bridge", 
      action: "Execute Command: SYSTEM >> SEVER BRIDGE", 
      type: "system", 
      path: "SYS_LIVE_TOGGLE", 
      response: "" 
    },
    { 
      command: "Stop Listening", 
      action: "Execute Command: SYSTEM >> GO DARK", 
      type: "system", 
      path: "SYS_SILENCE", 
      response: "System silenced. Acoustic sensors going dark." 
    },
    { 
      command: "silence system", 
      action: "Execute Command: SYSTEM >> SILENCE", 
      type: "system", 
      path: "SYS_SILENCE", 
      response: "Acoustic sensors disabled, Sir." 
    },
    { 
      command: "lock system", 
      action: "Execute Command: SECURITY >> LOCK", 
      type: "system", 
      path: "SYS_LOCK", 
      response: "Initiating Panic Lock. Securing workstation." 
    },
    { 
      command: "secure workstation", 
      action: "Execute Command: SECURITY >> LOCK", 
      type: "system", 
      path: "SYS_LOCK", 
      response: "Securing workstation." 
    },
    // ⚡ MAINTENANCE COMMANDS
    { 
      command: "boost system", 
      action: "Execute Command: POWER >> BOOST", 
      type: "system", 
      path: "SYS_BOOST", 
      response: "Initiating system optimization protocols. Elevating core priority." 
    },
    { 
      command: "clean system", 
      action: "Execute Command: DATABASE >> CLEAN", 
      type: "system", 
      path: "SYS_CLEAN", 
      response: "Purging temporary cache and system recycle bin." 
    },
    // ⚡ VISION COMMANDS
    { 
      command: "open vision", 
      action: "Execute Command: SECURITY >> SENTINEL CAM", 
      type: "system", 
      path: "OPEN_VISION", 
      response: "Initializing optical uplink. Activating Sentinel grid." 
    },
    { 
      command: "close vision", 
      action: "Execute Command: HUD >> HOME", 
      type: "system", 
      path: "OPEN_VISION", // Toggles it off
      response: "Severing optical uplink. Camera offline." 
    }
  ]
};