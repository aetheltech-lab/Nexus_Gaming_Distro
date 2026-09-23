// src/utils/SemanticParser.js

export const parseIntent = (input) => {
    const text = input.toLowerCase();

    const intentMap = [
        // Media Controls
        { pattern: /(play.*music|drop.*needle|resume.*playback)/, command: 'MEDIA_PLAY', reply: "Dropping the needle, Sir." },
        { pattern: /(pause|stop.*music|halt.*playback)/, command: 'MEDIA_PAUSE', reply: "Playback suspended." },
        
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
        { pattern: /(open|show|launch|check).*(nexus forge|app forge|forge|approvals|director hub)/, command: 'OPEN_DIRECTOR_HUB', reply: "Accessing Aetheltech Master Control Room." },

        // Universal UI Closer
        { pattern: /(close|hide|dismiss|clear).*(settings|vault|terminal|vision|dictionary|screen|ui)/, command: 'HOME', reply: "Interface dismissed." },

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