// src/utils/SemanticParser.js

export const parseIntent = (input) => {
    const text = input.toLowerCase();

    const intentMap = [
        // Media Controls
        { pattern: /(play.*music|drop.*needle|resume.*playback)/, command: 'MEDIA_PLAY', reply: "Resuming media playback." },
        { pattern: /(pause|stop.*music|halt.*playback)/, command: 'MEDIA_PAUSE', reply: "Playback suspended." },
        { pattern: /(stop listening|silence system|go dark)/, command: 'SYS_SILENCE', reply: "Acoustic sensors muted." },
        
        // System Operations
        { pattern: /(boost|optimize|speed up).*(system|core|pc)/, command: 'SYS_BOOST', reply: "Initiating system optimization protocols." },
        { pattern: /(clean|purge|empty).*(system|cache|trash|bin)/, command: 'SYS_CLEAN', reply: "Sanitizing local directories and emptying the recycle bin." },
        { pattern: /(lock|secure).*(system|pc|workstation)/, command: 'SYS_LOCK', reply: "Securing workstation." },
        { pattern: /(sleep|hibernate).*(system|pc)/, command: 'SYS_SLEEP', reply: "Entering low power mode." },

        // UI Openers
        { pattern: /(open|show|launch|bring up).*(settings|config|preferences)/, command: 'OPEN_SETTINGS', reply: "Accessing system registry." },
        { pattern: /(open|show|launch).*(vault|files|saves)/, command: 'OPEN_VAULT', reply: "Unlocking secure vault." },
        { pattern: /(open|show|launch).*(terminal|console|code)/, command: 'OPEN_TERMINAL', reply: "Terminal active. Ready for input." },
        { pattern: /(open|show|launch).*(vision|camera|sentinel)/, command: 'OPEN_VISION', reply: "Optical uplink engaged." },
        { pattern: /(open|show|launch).*(dictionary|registry)/, command: 'OPEN_DICTIONARY', reply: "Opening Acoustic Registry." },
        { pattern: /(open|show|launch|check).*(airlock|approvals)/, command: 'OPEN_APPROVAL_AIRLOCK', reply: "Opening the Approval Airlock." },
        { pattern: /(open|show|launch).*(app forge|app builder)/, command: 'OPEN_APP_BUILDER', reply: "Initializing App Forge." },
        { pattern: /(check argus status|argus status|how is argus doing|how is my ftmo|ftmo challenge|ftmo status|ftmo progress|prop guard status|check trading progress)/, command: 'CHECK_ARGUS_STATUS', reply: "" },
        { pattern: /(open|show|launch).*(argus|argus command|trading)/, command: 'OPEN_ARGUS', reply: "Initializing Argus Trading Platform." },
        { pattern: /(open|show|launch).*(antivirus|anti-virus|nexus av)/, command: 'OPEN_AV', reply: "Opening Nexus Anti-Virus." },
        { pattern: /(open|show|launch).*(calendar)/, command: 'OPEN_CALENDAR', reply: "Opening Tactical Calendar." },
        { pattern: /(open|show|launch).*(problem solver|solver)/, command: 'OPEN_SOLVER', reply: "Initializing Problem Solver matrix." },
        { pattern: /(open|show|launch).*(world nexus|topography)/, command: 'OPEN_WORLD_NEXUS', reply: "Initializing Global Topography Grid." },
        { pattern: /(open|show|launch).*(bounty hunter|bounties)/, command: 'OPEN_BOUNTY_HUNTER', reply: "Initializing Hunter Bounty Matrix." },
        { pattern: /(open|show|launch).*(director hub|nexus forge)/, command: 'OPEN_DIRECTOR_HUB', reply: "Verifying Director clearance." },

        // Universal UI Closer
        { pattern: /(close|hide|dismiss|clear).*(settings|vault|terminal|vision|dictionary|screen|ui|windows)/, command: 'OPEN_HOME', reply: "Interfaces dismissed." },

        // ⚡ DYNAMIC TARGET EXTRATORS (Must go below the UI Closers to prevent conflicts)
        // These use (.*) to capture whatever you say at the end of the sentence.
        { pattern: /(?:open|launch) (?:the )?(?:file|document) (?:named )?(.*)/, command: 'OPEN_FILE', reply: "Scanning local drives for the requested file." },
        { pattern: /(?:close|kill|terminate) (?:the )?(?:app|application|program )?(.*)/, command: 'CLOSE_APP', reply: "Terminating the specified process." }
    ];

    for (let intent of intentMap) {
        const match = text.match(intent.pattern);
        if (match) {
            // If it's a dynamic command, the target (e.g., filename or app name) is captured in the last group
            const isDynamic = intent.command === 'OPEN_FILE' || intent.command === 'CLOSE_APP';
            const extractedPayload = isDynamic && match.length > 1 ? match[match.length - 1].trim() : null;

            return { 
                success: true, 
                command: intent.command, 
                reply: intent.reply,
                payload: extractedPayload // ⚡ We pass the captured name back to the system!
            };
        }
    }

    return { success: false };
};