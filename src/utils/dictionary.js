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
      // ⚡ PURGED: Removed "Sir" from this response
      response: "Acoustic sensors disabled." 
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
      path: "OPEN_VISION", 
      response: "Severing optical uplink. Camera offline." 
    },
    // ⚡ CIVIC / SOLVER COMMANDS
    { 
      command: "open solver", 
      action: "Execute Command: SYSTEM >> PROBLEM SOLVER", 
      type: "system", 
      path: "OPEN_SOLVER", 
      response: "Initializing Global Problem Solver matrix." 
    },
    { 
      command: "open argus", 
      action: "Execute Command: CIVIC >> ARGUS TRADING PLATFORM", 
      type: "system", 
      path: "OPEN_ARGUS", 
      response: "Initializing Argus Trading Platform." 
    },
    { 
      command: "open argus command", 
      action: "Execute Command: CIVIC >> ARGUS TRADING PLATFORM", 
      type: "system", 
      path: "OPEN_ARGUS", 
      response: "Initializing Argus Trading Platform." 
    },
    { 
      command: "open trading", 
      action: "Execute Command: CIVIC >> ARGUS TRADING PLATFORM", 
      type: "system", 
      path: "OPEN_ARGUS", 
      response: "Initializing Argus Trading Platform." 
    },
    { 
      command: "check argus status", 
      action: "Execute Command: CIVIC >> ARGUS STATUS (READ-ONLY)", 
      type: "system", 
      path: "CHECK_ARGUS_STATUS", 
      response: "" 
    },
    { 
      command: "ftmo status", 
      action: "Execute Command: CIVIC >> ARGUS FTMO PROGRESS (READ-ONLY)", 
      type: "system", 
      path: "CHECK_ARGUS_STATUS", 
      response: "" 
    },
    { 
      command: "prop guard status", 
      action: "Execute Command: CIVIC >> PROP GUARD TELEMETRY (READ-ONLY)", 
      type: "system", 
      path: "CHECK_ARGUS_STATUS", 
      response: "" 
    },
    { 
      command: "open world nexus", 
      action: "Execute Command: SYSTEM >> WORLD NEXUS", 
      type: "system", 
      path: "OPEN_WORLD_NEXUS", 
      response: "Initializing Global Topography Grid. Welcome to World Nexus." 
    },
    { 
      command: "open app builder", 
      action: "Execute Command: SYSTEM >> APP BUILDER", 
      type: "system", 
      path: "OPEN_APP_BUILDER", 
      response: "Initializing App Builder." 
    },
    { 
      command: "open bounty hunter", 
      action: "Execute Command: SYSTEM >> BOUNTY HUNTER", 
      type: "system", 
      path: "OPEN_BOUNTY_HUNTER", 
      response: "Initializing autonomous Hunter Bounty Matrix." 
    },
    { 
      command: "open director hub", 
      action: "Execute Command: SYSTEM >> DIRECTOR HUB", 
      type: "system", 
      path: "OPEN_DIRECTOR_HUB", 
      response: "Accessing Aetheltech Master Control Room." 
    },
    { 
      command: "open nexus forge", 
      action: "Execute Command: SYSTEM >> NEXUS FORGE", 
      type: "system", 
      path: "OPEN_DIRECTOR_HUB", 
      response: "Accessing the Nexus Forge." 
    },
    { 
      command: "open app forge", 
      action: "Execute Command: ENGINE >> APP FORGE", 
      type: "system", 
      path: "OPEN_APP_BUILDER", 
      response: "Initializing App Forge." 
    },
    { 
      command: "check approvals", 
      action: "Execute Command: COMMS >> APPROVAL AIRLOCK", 
      type: "system", 
      path: "OPEN_APPROVAL_AIRLOCK", 
      response: "Opening the Approval Airlock." 
    }
  ]
};

// ⚡ NEXUS SYSTEM TESTING PROTOCOLS
// Add new module scripts here. The Live Bridge will auto-absorb them.
export const testingProtocols = {
    "Global Problem Solver Module": `
- Test 1 (The Synthesis Engine): "In the center panel, type a real-world scenario into the input box and click Analyze. Verify that the button shows the loading spinner. Wait for my API to respond, and check if the Left Panel populates with new Constraints and the Center Panel populates with an Action Tree."
- Test 2 (The Interactive Canvas): "Look at the Variables in the left panel. Click the empty circle next to one of them to verify it turns into a blue checkmark with crossed-out text. Next, look at the Action Tree and click the Phase 1 node to verify the circle fills with blue and the text softens."
- Test 3 (The Neural Comms Link): "Listen closely when the analysis finishes. Verify that I spoke the two-sentence vocal briefing out loud. Check the Collective Intel Link on the right panel to ensure the strategy matrix appeared in the chat log under my designated identity."
- Test 4 (The Live Bridge Handoff): "Turn the Live Bridge on. Open the Solve module again and run another analysis. Because I am actively connected to the Live Bridge, the offline voice should stay silent, and my neural voice will naturally stream the briefing directly to you."
    `,
    "Designer CAD Module": `
- Test 1 (Hologram Initialization): "Initialize the 3D canvas and verify the base model loads correctly."
    `
};