const { app, BrowserWindow, ipcMain, screen, session, shell, clipboard, desktopCapturer } = require('electron');
const { spawn, exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { keyboard, Key, mouse, Point } = require('@nut-tree-fork/nut-js');
const ExcelJS = require('exceljs');
const memoryCore = require('./MemoryCore.cjs');
const sentinel = require('./Sentinel.cjs');
const nodemailer = require('nodemailer');
const WebSocket = require('ws');
const sudo = require('sudo-prompt');

// ⚡ CORE CHROMIUM FLAGS
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=4096 --expose-gc');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-features', 'AudioServiceOutOfProcess');

// ⚡ THE FIX: DATA ISOLATION PROTOCOL
if (!app.isPackaged) {
    app.setPath('userData', path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault'));
}

let mainWindow;
let visionWindow = null; 
let terminalWindow = null;
let airlockWindow = null; 
let telemetryWindow = null;

// ⚡ THE FIX: Replaced #00000000 with Civic Standard #09090b00 (zinc-950)
function createVisionWindow() {
    if (visionWindow) { visionWindow.focus(); return; }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width } = primaryDisplay.bounds;

    visionWindow = new BrowserWindow({
        x: width - 520, y: 80, width: 500, height: 300,
        transparent: true, frame: false, alwaysOnTop: true, hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: true }
    });

    if (app.isPackaged) visionWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'vision' });
    else visionWindow.loadURL('http://localhost:5173/#vision');

    visionWindow.on('closed', () => { visionWindow = null; });
}

function createTerminalWindow() {
    if (terminalWindow) { terminalWindow.focus(); return; }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    terminalWindow = new BrowserWindow({
        x: (width / 2) - 400, y: (height / 2) - 300, width: 800, height: 600,
        transparent: true, frame: false, alwaysOnTop: true, hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: true }
    });

    if (app.isPackaged) terminalWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'terminal' });
    else terminalWindow.loadURL('http://localhost:5173/#terminal');

    terminalWindow.on('closed', () => { terminalWindow = null; });
}

function createAirlockWindow() {
    if (airlockWindow) {
        if (airlockWindow.isMinimized()) airlockWindow.restore();
        airlockWindow.focus();
        return;
    }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    airlockWindow = new BrowserWindow({
        x: (width / 2) - 450,
        y: (height / 2) - 300,
        width: 900,
        height: 600,
        minWidth: 600,
        minHeight: 400,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            backgroundThrottling: false
        }
    });

    if (app.isPackaged) {
        airlockWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'airlock' });
    } else {
        airlockWindow.loadURL('http://localhost:5173/#airlock');
    }

    airlockWindow.on('closed', () => {
        airlockWindow = null;
    });
}

function createTelemetryWindow() {
    if (telemetryWindow) {
        if (telemetryWindow.isMinimized()) telemetryWindow.restore();
        telemetryWindow.focus();
        return;
    }
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    telemetryWindow = new BrowserWindow({
        x: (width / 2) - 225,
        y: (height / 2) - 325,
        width: 450,
        height: 650,
        minWidth: 300,
        minHeight: 400,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            backgroundThrottling: false
        }
    });

    if (app.isPackaged) {
        telemetryWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'telemetry' });
    } else {
        telemetryWindow.loadURL('http://localhost:5173/#telemetry');
    }

    telemetryWindow.on('closed', () => {
        telemetryWindow = null;
    });
}

function createWindow() {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    // ⚡ THE FIX: SILENCE ELECTRON SECURITY WARNINGS
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': ["default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: *;"]
        }
      });
    });

    mainWindow = new BrowserWindow({
        x: primaryDisplay.bounds.x, y: primaryDisplay.bounds.y,
        width: width, height: height,
        transparent: true, frame: false, alwaysOnTop: true, hasShadow: false,
        backgroundColor: '#09090b00',
        webPreferences: { 
            nodeIntegration: true, 
            contextIsolation: false, 
            backgroundThrottling: true, 
            webviewTag: true, 
            allowRunningInsecureContent: true, 
            webSecurity: false 
        }
    });

    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        console.log(`[SYSTEM] Auto-granting hardware permission: ${permission}`);
        callback(true);
    });

    if (session.defaultSession.setPermissionCheckHandler) {
        session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
            return true;
        });
    }

    if (app.isPackaged) mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
    else mainWindow.loadURL('http://localhost:5173');

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
            // Silencing specific React Router/Vite/Firebase noise so logs stay clean
            const mutedWarnings = [
                'Electron Security Warning',
                'WebChannelConnection RPC',
                'transport errored',
                'Third-party cookie will be blocked'
            ];
            
            const shouldMute = mutedWarnings.some(warning => message.includes(warning));
            
            if (!shouldMute) {
                console.log(`[REACT_UI] ${message}`);
            }
        });

        // ⚡ THE GHOST DETECTOR: Catches silent OS-level crashes
        mainWindow.webContents.on('render-process-gone', (event, details) => {
            console.error(`\n[CRITICAL_OS_CRASH] The UI renderer process was assassinated!`);
            console.error(`Reason: ${details.reason} | Exit Code: ${details.exitCode}\n`);
        });
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    // ⚡ UNTANGLED AND CLEANED IPC WINDOW CONTROLLERS
    ipcMain.on('toggle-vision', () => visionWindow ? visionWindow.close() : createVisionWindow());
    ipcMain.on('toggle-terminal', () => terminalWindow ? terminalWindow.close() : createTerminalWindow());
    
    ipcMain.on('toggle-airlock', () => {
        airlockWindow ? airlockWindow.close() : createAirlockWindow();
    });

    ipcMain.on('minimize-airlock', () => {
        if (airlockWindow) airlockWindow.minimize();
    });

    ipcMain.on('maximize-airlock', () => {
        if (airlockWindow) {
            airlockWindow.isMaximized() ? airlockWindow.unmaximize() : airlockWindow.maximize();
        }
    });

    ipcMain.on('close-airlock', () => {
        if (airlockWindow) airlockWindow.close();
    });

    ipcMain.on('toggle-telemetry', () => {
        telemetryWindow ? telemetryWindow.close() : createTelemetryWindow();
    });
    
    ipcMain.on('minimize-telemetry', () => {
        if (telemetryWindow) telemetryWindow.minimize();
    });

    ipcMain.on('maximize-telemetry', () => {
        if (telemetryWindow) {
            telemetryWindow.isMaximized() ? telemetryWindow.unmaximize() : telemetryWindow.maximize();
        }
    });

    ipcMain.on('close-telemetry', () => {
        if (telemetryWindow) telemetryWindow.close();
    });
    
    ipcMain.on('broadcast-to-terminal', (event, text) => {
        if (terminalWindow) terminalWindow.webContents.send('terminal-incoming-data', text);
    });

    ipcMain.on('relay-hud-command', (event, cmd) => {
        if (mainWindow) mainWindow.webContents.send('execute-hud-command', cmd);
    });

    ipcMain.on('toggle-auto-launch', (event, enable) => {
        console.log(`[SYSTEM] Auto-Launch set to: ${enable}`);
        app.setLoginItemSettings({ openAtLogin: enable, path: app.getPath('exe') });
    });

    ipcMain.on('vision-speak', (event, text) => {
        if (mainWindow) mainWindow.webContents.send('trigger-speak', text);
    });

    ipcMain.on('pc-control', (event, action) => {
        console.log(`[SYSTEM] Executing Hardware Action: ${action}`);
        switch(action) {
            case 'LOCK':
                try { exec('rundll32.exe user32.dll,LockWorkStation'); } catch (e) { console.error("[LOCK_ERROR]", e); }
                break;
            case 'REBOOT': exec('shutdown /r /t 0'); break;
            case 'OFF': exec('shutdown /s /t 0'); break;
            case 'SLEEP': exec('powershell.exe -ExecutionPolicy Bypass -Command "Add-Type -Assembly System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)"'); break;
            case 'MEDIA_TOGGLE': exec('powershell.exe -ExecutionPolicy Bypass -Command "$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys([char]179)"'); break;
            case 'BOOST':
                try {
                    process.setPriority(os.constants.priority.HIGH_PRIORITY);
                    if (global.gc) global.gc();
                    exec('start /b "" powershell.exe -ExecutionPolicy Bypass -Command "Clear-Variable * -ErrorAction SilentlyContinue"');
                } catch (e) {}
                break;
            case 'CLEAN':
                try {
                    exec('PowerShell.exe -NoProfile -ExecutionPolicy Bypass -Command Clear-RecycleBin -Confirm:$false');
                    const tempPath = os.tmpdir();
                    exec(`PowerShell.exe -NoProfile -ExecutionPolicy Bypass -Command "Remove-Item -Path '${tempPath}\\*' -Recurse -Force -ErrorAction SilentlyContinue"`);
                } catch (e) {}
                break;
        }
    });

    ipcMain.on('relay-vision-command', (event, cmd) => {
        if (visionWindow) visionWindow.webContents.send('vision-command', cmd);
    });

    ipcMain.on('execute-agent-tool', async (event, { tool, parameters }) => { 
        console.log(`[AGENT_PROTOCOL] Triggered Tool: ${tool}`, parameters);
        switch(tool) {
            case 'OPEN_APPLICATION':
                const appName = parameters.app_name.replace(/['"]/g, ''); 
                const openCmd = `$app = Get-StartApps | Where-Object { $_.Name -match '${appName}' } | Select-Object -First 1; if ($app) { explorer.exe "shell:AppsFolder\\$($app.AppID)" } else { Start-Process "${appName}" -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 800; $wshell = New-Object -ComObject WScript.Shell; $success = $wshell.AppActivate('${appName}'); if (-not $success) { $proc = Get-Process | Where-Object { $_.Name -match '${appName}' -or $_.MainWindowTitle -match '${appName}' } | Select-Object -First 1; if ($proc) { $wshell.AppActivate($proc.Id) } }`;
                exec(`powershell -ExecutionPolicy Bypass -Command "${openCmd}"`);
                break;
            case 'SEARCH_INTELLIGENCE':
                if (parameters.query) {
                    const cleanSearch = parameters.query.replace(/['"]/g, '');
                    console.log(`[OSINT_ENGINE] Initiating background scrape for: ${cleanSearch}`);
                    
                    // 1. Alert the user that scraping has commenced
                    if (mainWindow) {
                        mainWindow.webContents.send('holographic-alert', `OSINT SCRAMBLE INITIATED: ${cleanSearch.toUpperCase()}`);
                    }

                    // 2. Perform silent background fetch
                    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanSearch)}`;
                    
                    fetch(rssUrl)
                        .then(res => res.text())
                        .then(xml => {
                            const items = xml.split(/<item>/i).slice(1, 5); // Grab top 4 results
                            if (items.length === 0) throw new Error("No intel found.");
                            
                            let intelReport = items.map((item, index) => {
                                const titleMatch = item.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
                                const title = titleMatch ? titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').trim() : '';
                                return `INTEL DROP ${index + 1}: ${title}`;
                            }).join('\n\n');

                            console.log(`[OSINT_ENGINE] Intel acquired. Transmitting to Neural Bridge.`);
                            
                            // 3. Inject the scraped text silently back into the chat as a SYSTEM message 
                            // so Gemini can read it and summarize it without the user typing anything.
                            if (mainWindow) {
                                mainWindow.webContents.executeJavaScript(`
                                    window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
                                        detail: { 
                                            sender: 'SYSTEM', 
                                            text: \`[BACKGROUND OSINT REPORT COMPILED]\\n\\nTARGET QUERY: ${cleanSearch}\\n\\n${intelReport}\\n\\n[DIRECTIVE]: Synthesize this raw intelligence into a brief, vocal situation report for the Commander.\` 
                                        } 
                                    }));
                                `);
                            }
                        })
                        .catch(err => {
                            console.error("[OSINT_ENGINE_ERROR]", err);
                            if (mainWindow) {
                                mainWindow.webContents.executeJavaScript(`
                                    window.dispatchEvent(new CustomEvent('WAR_ROOM_FEED', { 
                                        detail: { 
                                            sender: 'SYSTEM', 
                                            text: \`[OSINT FAILURE]: Unable to acquire intelligence on '${cleanSearch}'. Instruct Commander to attempt manual verification.\` 
                                        } 
                                    }));
                                `);
                            }
                        });
                }
                break;
            case 'STREAM_MEDIA':
                if (parameters.query) {
                    const cleanMedia = parameters.query.replace(/['"]/g, '');
                    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanMedia)}`;
                    exec(`powershell -ExecutionPolicy Bypass -Command "Start-Process chrome '${ytUrl}'"`);
                }
                break;
            case 'FOCUS_APPLICATION':
                const targetToFocus = parameters.app_name.replace(/['"]/g, '');
                const focusCmd = `$wshell = New-Object -ComObject WScript.Shell; $success = $wshell.AppActivate('${targetToFocus}'); if (-not $success) { $proc = Get-Process | Where-Object { $_.Name -match '${targetToFocus}' -or $_.MainWindowTitle -match '${targetToFocus}' } | Select-Object -First 1; if ($proc) { $wshell.AppActivate($proc.Id) } }`;
                exec(`powershell -ExecutionPolicy Bypass -Command "${focusCmd}"`);
                break;
            case 'EMULATE_KEYSTROKES':
                try {
                    if (parameters.target_app) {
                        const targetApp = parameters.target_app.replace(/['"]/g, '');
                        const preFocusCmd = `
                            $wshell = New-Object -ComObject WScript.Shell;
                            $success = $wshell.AppActivate('${targetApp}');
                            if (-not $success) {
                                $proc = Get-Process | Where-Object { $_.Name -match '${targetApp}' -or $_.MainWindowTitle -match '${targetApp}' } | Select-Object -First 1;
                                if ($proc) { $wshell.AppActivate($proc.Id) }
                            }
                        `;
                        exec(`powershell -ExecutionPolicy Bypass -Command "${preFocusCmd}"`);
                        await new Promise(resolve => setTimeout(resolve, 800));
                    } else {
                        await new Promise(resolve => setTimeout(resolve, 1500));
                    }
                    
                    clipboard.writeText(parameters.text);
                    await keyboard.pressKey(Key.LeftControl); 
                    await keyboard.type(Key.V); 
                    await keyboard.releaseKey(Key.LeftControl);
                    await new Promise(resolve => setTimeout(resolve, 300));

                    if (parameters.press_enter) {
                        console.log("[ACTUATOR] Striking ENTER key...");
                        await keyboard.type(Key.Enter);
                    }
                } catch (error) { console.error("[ACTUATOR_ERROR]", error); }
                break;
            case 'GENERATE_DIAGNOSTIC_REPORT':
                try {
                    const desktopPath = app.getPath('desktop');
                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                    const reportPath = path.join(desktopPath, `Nexus_Diagnostic_${timestamp}.txt`);
                    const reportContent = `--- NEXUS SYSTEM DIAGNOSTIC REPORT ---\nDate: ${new Date().toLocaleString()}\n\n[DETECTED ANOMALY]:\n${parameters.issue}\n\n[PROPOSED TECHNICAL FIX]:\n${parameters.suggested_fix}\n--------------------------------------\n`;
                    fs.writeFileSync(reportPath, reportContent, 'utf8');
                    shell.openPath(reportPath);
                } catch (error) { console.error("[DIAGNOSTIC_ERROR]", error); }
                break;
            case 'CAPTURE_AND_QUEUE_SCREENSHOT':
                try {
                    console.log(`[LIVE_API] Capturing physical screen state...`);
                    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 1920, height: 1080 } });
                    let targetSource = null;

                    if (parameters.app_name) {
                        targetSource = sources.find(s => s.id.startsWith('window') && s.name.toLowerCase().includes(parameters.app_name.toLowerCase()));
                    }
                    if (!targetSource) {
                        const screenSources = sources.filter(s => s.id.startsWith('screen'));
                        targetSource = screenSources[0];
                    }

                    if (!targetSource) throw new Error("Failed to acquire screen source.");

                    const imageBuffer = targetSource.thumbnail.toPNG();
                    const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
                    if (!fs.existsSync(socialAssetsDir)) fs.mkdirSync(socialAssetsDir, { recursive: true });

                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                    const filename = `Capture_${timestamp}.png`;
                    const filepath = path.join(socialAssetsDir, filename);

                    fs.writeFileSync(filepath, imageBuffer);
                    console.log(`[MEDIA_ENGINE] High-res capture secured in Armory: ${filename}`);

                    const vaultDir = app.isPackaged ? app.getPath('userData') : path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault');
                    const queueFile = path.join(vaultDir, 'approval_queue.json');
                    let queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')) : [];

                    const newPost = {
                        id: `post_${Date.now()}`,
                        platform: parameters.platform || 'instagram',
                        drafted_text: parameters.drafted_text,
                        media_path: filepath,
                        status: 'AWAITING_DIRECTOR_APPROVAL',
                        timestamp: new Date().toISOString()
                    };
                    queue.push(newPost);
                    fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

                    if (mainWindow) mainWindow.webContents.send('trigger-speak', "Screenshot captured and secured in the Airlock for your review.");
                    console.log("[AIRLOCK] Screenshot queued successfully.");
                } catch (error) {
                    console.error("[CAPTURE_TOOL_ERROR]", error);
                }
                break;
            case 'OPEN_DIRECTORY':
                try {
                    const dirMap = { 'documents': app.getPath('documents'), 'downloads': app.getPath('downloads'), 'pictures': app.getPath('pictures'), 'desktop': app.getPath('desktop') };
                    const targetDir = dirMap[parameters.path?.toLowerCase()];
                    if (targetDir) shell.openPath(targetDir);
                } catch (e) {}
                break;
            case 'CLOSE_APPLICATION':
                const killName = parameters.app_name.replace(/['"]/g, '');
                exec(`powershell -ExecutionPolicy Bypass -Command "Get-Process -Name *${killName}* -ErrorAction SilentlyContinue | Stop-Process -Force"`);
                break;
            case 'COMPOSE_COMMUNICATION':
                const { email, subject, body } = parameters;
                if (mainWindow) {
                    mainWindow.webContents.executeJavaScript(`
                        window.dispatchEvent(new CustomEvent('OPEN_COMM_LINK', {
                            detail: { to: '${email || ''}', subject: '${subject ? subject.replace(/'/g, "\\'") : ''}', body: \`${body ? body.replace(/`/g, "\\`") : ''}\` }
                        }));
                    `);
                }
                break;
            case 'DISPATCH_MESSAGE':
                const { phone, text } = parameters;
                if (text) {
                    let waUrl = phone ? `whatsapp://send?phone=${phone}&text=${encodeURIComponent(text)}` : `whatsapp://send?text=${encodeURIComponent(text)}`;
                    shell.openExternal(waUrl);
                }
                break;
        }
    });

// =====================================================================
// ⚡ THE BOUNTY HUNTER DAEMON (HYBRID OSINT + GEMINI JSON GENERATOR)
// =====================================================================

ipcMain.handle('force-bounty-scan', async (event, { geminiKey, networkFilter }) => {
    try {
        console.log(`[SWARM_ENGINE] Deploying Omni-Net Drone. Target Matrix: ${networkFilter || 'ALL'}...`);
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Deploying Swarm. Target Matrix: ${networkFilter || 'ALL'}...`);
        
        let bounties = [];

        // ====================================================================
        // 1. GITHUB BOUNTIES (Code Generation Mode)
        // ====================================================================
        if (!networkFilter || networkFilter === 'ALL' || networkFilter === 'GITHUB') {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Scanning GitHub for open bounties...`);
            const query = encodeURIComponent("is:issue is:open label:bounty language:javascript language:typescript language:react");
            const ghResponse = await fetch(`https://api.github.com/search/issues?q=${query}&sort=created&order=desc&per_page=15`, {
                headers: { 'User-Agent': 'Nexus-AI-Swarm', 'Accept': 'application/vnd.github.v3+json' }
            });
            
            if (ghResponse.ok) {
                const ghData = await ghResponse.json();
                let ghTargetsFound = 0;
                
                for (const issue of ghData.items) {
                    if (ghTargetsFound >= 2) break; // Limit to 2 per network to maintain speed
                    if ((issue.user && issue.user.login.includes('bot')) || issue.title.toLowerCase().includes('[radar]')) continue;

                    ghTargetsFound++;
                    const cleanBody = issue.body ? issue.body.replace(/\r?\n|\r/g, " ").substring(0, 1500) + "..." : "No description provided.";
                    
                    if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Tasking Gemini (Code Mode) for GitHub: ${issue.title.substring(0, 20)}...`);
                    
                    const prompt = `You are an elite, senior JavaScript/TypeScript/React engineer solving a GitHub issue for a bounty.
Title: ${issue.title}
Description: ${cleanBody}
Your task is to write the EXACT, full, corrected code file. Do NOT include markdown formatting, backticks, comments explaining the fix, or testing blocks. Provide ONLY the final production code.
Identify the target file path based on the context. If none is given, default to "index.js".
Return EXACTLY ONE JSON object with these keys: "commit_title", "commit_description", "file_path", "code".`;

                    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`;
                    const geminiRes = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt }] }],
                            generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
                        })
                    });

                    let draftedCode = "// Gemini failed to generate code.";
                    let prTitle = `Fix: ${issue.title}`;
                    let prDescription = "Automated fix generated by Nexus Swarm.";
                    let extractedFilePath = "index.js";

                    if (geminiRes.ok) {
                        const geminiData = await geminiRes.json();
                        const parsed = JSON.parse(geminiData.candidates[0].content.parts[0].text);
                        draftedCode = parsed.code;
                        prTitle = parsed.commit_title || prTitle;
                        prDescription = parsed.commit_description || prDescription;
                        extractedFilePath = parsed.file_path || extractedFilePath;
                    }

                    bounties.push({
                        id: `bnt_${issue.id}`,
                        platform: 'GitHub',
                        title: issue.title,
                        reward: 'Bounty Attached',
                        status: 'DRAFTED',
                        draftedCode: draftedCode,
                        prTitle: prTitle,
                        prDescription: prDescription,
                        filePath: extractedFilePath,
                        url: issue.html_url
                    });
                }
            }
        }

        // ====================================================================
        // 2. FREELANCE CONTRACTS (Proposal Generation Mode)
        // ====================================================================
        if (!networkFilter || networkFilter === 'ALL' || networkFilter === 'UPWORK') {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Scanning Freelance Matrix for active React/JS contracts...`);
            
            // Using Freelancer open API to bypass Upwork auth walls
            const flResponse = await fetch(`https://www.freelancer.com/api/projects/0.1/projects/active/?query=react%20javascript&compact=true&limit=15`);
            
            if (flResponse.ok) {
                const flData = await flResponse.json();
                let freelanceTargetsFound = 0;

                for (const job of flData.result.projects) {
                    if (freelanceTargetsFound >= 2) break;
                    if (job.title.toLowerCase().includes('urgent')) continue; 

                    freelanceTargetsFound++;
                    const cleanDesc = job.preview_description ? job.preview_description.substring(0, 1000) : "No description provided.";
                    const budget = job.budget ? `$${job.budget.minimum} - $${job.budget.maximum}` : "Negotiable";
                    
                    if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Tasking Gemini (Sales Mode) for Freelance Target: ${job.title.substring(0, 20)}...`);
                    
                    // ⚡ THE AETHELTECH SALES PROMPT
                    const prompt = `You are representing Aetheltech, an elite software development and cybersecurity firm. 
You are bidding on a freelance project.
Job Title: ${job.title}
Job Description: ${cleanDesc}

Write a highly professional, concise, and technical cover letter to win this contract. 
Do NOT use generic greetings like 'Dear Hiring Manager'. Be direct, authoritative, and highlight Aetheltech's capabilities in React, Electron, and robust application architecture.
End the proposal by asking one highly technical question about their project to prove our expertise.
Return EXACTLY ONE JSON object with these keys: "proposal_title" (a strong subject line), "cover_letter" (the actual proposal text).`;

                    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`;
                    const geminiRes = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt }] }],
                            generationConfig: { temperature: 0.4, responseMimeType: "application/json" }
                        })
                    });

                    let draftedProposal = "// Gemini failed to draft proposal.";
                    let title = `Aetheltech Bid: ${job.title}`;

                    if (geminiRes.ok) {
                        const geminiData = await geminiRes.json();
                        const parsed = JSON.parse(geminiData.candidates[0].content.parts[0].text);
                        draftedProposal = parsed.cover_letter;
                        title = parsed.proposal_title || title;
                    }

                    bounties.push({
                        id: `fw_${job.id}`,
                        platform: 'Upwork / Freelancer',
                        title: job.title,
                        reward: budget,
                        status: 'DRAFTED',
                        draftedCode: draftedProposal, // Hijacking the code box to display the cover letter!
                        prTitle: title,
                        filePath: "cover_letter.md",
                        url: `https://www.freelancer.com/projects/${job.seo_url}` 
                    });
                }
            }
        }

        // ====================================================================
        // 3. WEB3 & CRYPTO BOUNTIES (Smart Contract & DeFi Mode)
        // ====================================================================
        if (!networkFilter || networkFilter === 'ALL' || networkFilter === 'WEB3') {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Scanning Decentralized Matrix for Crypto Bounties...`);
            
            // ⚡ Locked query targeting actual smart contract & DeFi repositories
            const query = encodeURIComponent('is:issue is:open label:bounty "web3" OR "solidity" OR "smart contract" OR "defi"');
            const w3Res = await fetch(`https://api.github.com/search/issues?q=${query}&sort=created&order=desc&per_page=15`, {
                headers: { 'User-Agent': 'Nexus-Swarm-Web3', 'Accept': 'application/vnd.github.v3+json' }
            });
            
            if (w3Res.ok) {
                const w3Data = await w3Res.json();
                let w3Count = 0;
                for (const issue of (w3Data.items || [])) {
                    if (w3Count >= 2) break;
                    if (issue.user && issue.user.login.includes('bot')) continue;

                    w3Count++;
                    const cleanBody = issue.body ? issue.body.replace(/\r?\n|\r/g, " ").substring(0, 1200) : "No description provided.";
                    if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Tasking Gemini for Web3 Target: ${issue.title.substring(0, 25)}...`);
                    
                    let draftedCode = "// Code generation pending audit.";
                    let prTitle = `Fix(Web3): ${issue.title}`;
                    let prDescription = "Automated DeFi audit and patch by Nexus Swarm.";
                    let filePath = "Contract.sol";

                    try {
                        const prompt = `You are an elite Web3 security auditor and smart contract engineer. Solve this blockchain issue.
Issue Title: ${issue.title}
Context: ${cleanBody}

Provide the full corrected contract or script code. Do NOT output markdown code fences (no \`\`\`), no conversational filler.
Respond ONLY with a valid JSON object matching these exact keys:
{"commit_title": "string", "commit_description": "string", "file_path": "string", "code": "string"}`;

                        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                contents: [{ parts: [{ text: prompt }] }],
                                generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
                            })
                        });

                        if (geminiRes.ok) {
                            const rawJson = (await geminiRes.json()).candidates[0].content.parts[0].text;
                            const parsed = JSON.parse(rawJson);
                            draftedCode = parsed.code || draftedCode;
                            prTitle = parsed.commit_title || prTitle;
                            prDescription = parsed.commit_description || prDescription;
                            filePath = parsed.file_path || filePath;
                        }
                    } catch (err) {
                        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[WARN] Raw payload sanitization engaged for target ${issue.id}`);
                        draftedCode = `// Automated draft fallback for Web3 bounty: ${issue.title}\n// Manual audit recommended before on-chain deployment.`;
                    }

                    bounties.push({
                        id: `w3_${issue.id}`,
                        platform: 'Web3 / DeFi',
                        title: issue.title,
                        reward: 'Crypto / DeFi Bounty',
                        status: 'DRAFTED',
                        draftedCode: draftedCode,
                        prTitle: prTitle,
                        prDescription: prDescription,
                        filePath: filePath,
                        url: issue.html_url
                    });
                }
            }
        }

        // ====================================================================
        // 4. MICRO-SAAS ASSET FORGERY (Passive Income Mode)
        // ====================================================================
        if (networkFilter === 'SAAS' || (networkFilter === 'ALL' && bounties.length < 5)) {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Forging standalone Micro-SaaS Digital Assets...`);
            
            const prompt = `You are an elite software architect for Aetheltech. Invent a highly marketable, standalone React/Tailwind Micro-SaaS component (e.g., an AI Pricing Table, a Crypto Dashboard UI, or a Cyber-Security Login Portal). 
Write the entire, production-ready React code in a single file. 
Return EXACTLY ONE JSON object: {"asset_name" (creative title), "sales_pitch" (a compelling 2-sentence pitch on why a developer would buy this on CodeCanyon or Gumroad), "file_path" (e.g., "AethelWidget.jsx"), "code" (the full React code)}.`;

            const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, responseMimeType: "application/json" } })
            });

            if (geminiRes.ok) {
                const parsed = JSON.parse((await geminiRes.json()).candidates[0].content.parts[0].text);
                bounties.push({
                    id: `saas_${Date.now()}`, platform: 'Micro-SaaS Asset', title: parsed.asset_name, reward: 'Passive Income (Sell Online)', status: 'FORGED',
                    draftedCode: parsed.code, prTitle: "N/A", prDescription: parsed.sales_pitch, filePath: parsed.file_path, url: "https://gumroad.com"
                });
            }
        }

        const cachePath = path.join(app.getPath('userData'), 'bounties_cache.json');
        fs.writeFileSync(cachePath, JSON.stringify(bounties, null, 2));

        console.log(`[SWARM_ENGINE] Secured ${bounties.length} targets. Written to thermal cache.`);
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `Swarm returned. Secured ${bounties.length} valid targets.`);
        return { success: true, count: bounties.length };
    } catch (error) {
        console.error("[BOUNTY_HUNTER_ERROR]", error);
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `CRITICAL FRACTURE: ${error.message}`);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('read-bounty-cache', async () => {
    try {
        const cachePath = path.join(app.getPath('userData'), 'bounties_cache.json');
        if (fs.existsSync(cachePath)) {
            const data = fs.readFileSync(cachePath, 'utf8');
            return { success: true, bounties: JSON.parse(data) };
        }
        return { success: true, bounties: [] };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle('deploy-bounty-pr', async (event, { bounty, githubToken }) => {
    try {
        const platform = bounty.platform?.toLowerCase() || '';

        // ====================================================================
        // ROUTE 1: MICRO-SAAS ASSETS (Save to local Vault)
        // ====================================================================
        if (platform.includes('saas') || platform.includes('asset')) {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SYSTEM] Packaging Micro-SaaS Asset...`);
            const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES', 'MicroSaaS_Forge');
            if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
            
            const filePath = path.join(vaultPath, bounty.filePath || `Asset_${Date.now()}.jsx`);
            fs.writeFileSync(filePath, bounty.draftedCode, 'utf8');
            
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] Asset forged and saved to Vault: ${filePath}`);
            return { success: true };
        }

        // ====================================================================
        // ROUTE 2: UPWORK / FREELANCE (Save Proposal to Vault)
        // ====================================================================
        if (platform.includes('upwork') || platform.includes('freelancer')) {
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SYSTEM] Securing Bid Proposal...`);
            const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES', 'Proposals');
            if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
            
            const filePath = path.join(vaultPath, `Bid_${bounty.id}.txt`);
            fs.writeFileSync(filePath, bounty.draftedCode, 'utf8');
            
            if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] Proposal saved to Vault: ${filePath}`);
            return { success: true };
        }

        // ====================================================================
        // ROUTE 3: GITHUB & WEB3 (Standard Git PR Deployment)
        // ====================================================================
        if (!githubToken || githubToken.trim() === "") {
            throw new Error("GitHub PAT not configured. Please add your token in the Identity Settings.");
        }

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[NETWORK] Authenticating GitHub API Token...`);
        
        // Extract repo owner and name from the URL
        const urlParts = bounty.url.split('/');
        const originalOwner = urlParts[3];
        const repoName = urlParts[4];
        
        const headers = {
            'Authorization': `token ${githubToken}`,
            'Accept': 'application/vnd.github.v3+json',
            'User-Agent': 'Nexus-Swarm-Deployer'
        };

        // 1. Verify Identity
        const userRes = await fetch('https://api.github.com/user', { headers });
        if (!userRes.ok) throw new Error(`Authentication failed. Check your PAT in Identity Settings.`);
        const userData = await userRes.json();
        const myUsername = userData.login;

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[GIT] Identity confirmed: ${myUsername}. Forking repository: ${originalOwner}/${repoName}...`);
        
        // 2. Fork the repository
        const forkRes = await fetch(`https://api.github.com/repos/${originalOwner}/${repoName}/forks`, { method: 'POST', headers });
        if (!forkRes.ok) throw new Error("Failed to fork repository.");
        
        // Wait for GitHub to build the fork on their servers
        await new Promise(res => setTimeout(res, 5000));
        
        // 3. Get Default Branch & SHA
        const repoRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}`, { headers });
        const repoData = await repoRes.json();
        const defaultBranch = repoData.default_branch || "main";

        const branchRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/git/ref/heads/${defaultBranch}`, { headers });
        const branchData = await branchRes.json();
        const baseSha = branchData.object.sha;

        const uniqueBranch = `nexus-fix-${bounty.id}`;
        
        await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/git/refs`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                ref: `refs/heads/${uniqueBranch}`,
                sha: baseSha
            })
        }); 

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[GIT] Branching to ${uniqueBranch} and injecting payload into ${bounty.filePath}...`);

        // 4. Get File SHA 
        const fileRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/contents/${bounty.filePath}?ref=${uniqueBranch}`, { headers });
        let fileSha = null;
        if (fileRes.ok) {
            const fileData = await fileRes.json();
            fileSha = fileData.sha;
        }

        // 5. Commit the Code 
        const contentBase64 = Buffer.from(bounty.draftedCode).toString('base64');
        const updatePayload = {
            message: bounty.prTitle || "Fix applied",
            content: contentBase64,
            branch: uniqueBranch 
        };
        if (fileSha) updatePayload.sha = fileSha;

        const updateRes = await fetch(`https://api.github.com/repos/${myUsername}/${repoName}/contents/${bounty.filePath}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify(updatePayload)
        });
        if (!updateRes.ok) throw new Error(`Failed to commit file to your fork.`);

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[NETWORK] Submitting Pull Request from branch ${uniqueBranch}...`);

        // 6. Create Pull Request 
        const prPayload = {
            title: bounty.prTitle || "Fix applied",
            body: `${bounty.prDescription}\n\n*Automated deployment via Nexus AI Swarm.*`,
            head: `${myUsername}:${uniqueBranch}`, 
            base: repoData.source ? repoData.source.default_branch : "main"
        };

        const prRes = await fetch(`https://api.github.com/repos/${originalOwner}/${repoName}/pulls`, {
            method: 'POST',
            headers,
            body: JSON.stringify(prPayload)
        });

        if (!prRes.ok) {
            const err = await prRes.json();
            if (err.errors && err.errors[0] && err.errors[0].message.includes("A pull request already exists")) {
                if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] PR already exists. Code was updated!`);
                return { success: true };
            }
            throw new Error(`PR failed: ${err.message}`);
        }

        const prData = await prRes.json();
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] PR #${prData.number} deployed!`);
        
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// =====================================================================
// ⚡ MAINTAINER COMMS PROTOCOL (GITHUB PR NEGOTIATION)
// =====================================================================

ipcMain.handle('draft-maintainer-reply', async (event, { bounty, maintainerMessage, geminiKey }) => {
    try {
        if (!geminiKey) throw new Error("Gemini API Key missing.");

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[COMMS] Architecting response for PR: ${bounty.id}...`);

        const prompt = `You are an elite, senior JavaScript/TypeScript/React engineer. You recently submitted a Pull Request to fix the following issue:
Title: ${bounty.title}

Here is the exact code you submitted in the PR:
${bounty.draftedCode}

The repository maintainer just reviewed your PR and left the following comment/question:
"${maintainerMessage}"

Draft a highly professional, concise, and technical response to the maintainer. 
If they asked for code changes, include the revised code block in your response. 
Format the response in standard Markdown so it can be pasted directly into a GitHub comment. Do not include greetings like "Dear Maintainer", just get straight to the technical point.`;

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`;
        const geminiRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2 } 
            })
        });

        if (!geminiRes.ok) throw new Error(`Gemini API returned status: ${geminiRes.status}`);

        const geminiData = await geminiRes.json();
        const responseText = geminiData.candidates[0].content.parts[0].text;

        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[SUCCESS] Maintainer response drafted and ready for review.`);
        
        return { success: true, reply: responseText };
    } catch (err) {
        if (mainWindow) mainWindow.webContents.send('bounty-hunter-log', `[ERROR] Comms Protocol Failed: ${err.message}`);
        return { success: false, error: err.message };
    }
});

    ipcMain.on('execute-shell', (event, targetPath) => {
        exec(`start "" "${targetPath}"`, (err) => {
            if (err) console.error(`[SHELL_ERROR]: Failed to open ${targetPath}`);
        });
    });

    const getSimilarity = (str1, str2) => {
        const s1 = str1.toLowerCase().replace(/[^a-z0-9]/g, '');
        const s2 = str2.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (s1.length === 0 || s2.length === 0) return 0;
        let track = Array(s2.length + 1).fill(null).map(() => Array(s1.length + 1).fill(null));
        for (let i = 0; i <= s1.length; i++) track[0][i] = i;
        for (let j = 0; j <= s2.length; j++) track[j][0] = j;
        for (let j = 1; j <= s2.length; j++) {
            for (let i = 1; i <= s1.length; i++) {
                const indicator = s1[i - 1] === s2[j - 1] ? 0 : 1;
                track[j][i] = Math.min(track[j][i - 1] + 1, track[j - 1][i] + 1, track[j - 1][i - 1] + indicator);
            }
        }
        const distance = track[s2.length][s1.length];
        const longest = Math.max(s1.length, s2.length);
        return (longest - distance) / longest; 
    };

    ipcMain.on('smart-open-desktop', async (event, searchName) => {
        try {
            const directories = [path.join(app.getPath('documents'), 'NEXUS AI SAVES'), app.getPath('desktop')];
            const normalizedQuery = searchName.toLowerCase().replace(/^(the |name |named )+/g, '').replace(/[^a-z0-9]/g, ''); 
            let foundPath = null; let highestScore = 0; let bestMatchPath = null;

            for (const dir of directories) {
                if (!fs.existsSync(dir)) continue;
                const files = fs.readdirSync(dir);
                for (const file of files) {
                    const normalizedFileName = path.parse(file).name.toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (normalizedFileName.includes(normalizedQuery) || normalizedQuery.includes(normalizedFileName)) { foundPath = path.join(dir, file); break; }
                    const score = getSimilarity(normalizedQuery, normalizedFileName);
                    if (score > highestScore) { highestScore = score; bestMatchPath = path.join(dir, file); }
                }
                if (foundPath) break;
            }
            if (!foundPath && highestScore > 0.55 && bestMatchPath) foundPath = bestMatchPath;

            if (foundPath) {
                shell.openPath(foundPath);
                event.reply('smart-open-reply', { success: true, file: path.basename(foundPath) });
            } else {
                event.reply('smart-open-reply', { success: false, message: `I could not find a matching acoustic signature.` });
            }
        } catch (error) { event.reply('smart-open-reply', { success: false, message: "System error." }); }
    });

    ipcMain.on('app-quit', () => { app.quit(); });

    // ⚡ GLOBAL KILL SWITCH
    ipcMain.on('kill-nexus', () => {
        console.log('[SYSTEM] Hard termination requested. Eradicating all Nexus processes...');
        app.exit(0); // Uses exit(0) to instantly slaughter all background tasks
    });

    ipcMain.on('set-ignore-mouse-events', (event, ignore, options) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) win.setIgnoreMouseEvents(ignore, options);
    });
}

// ⚡ NEXUS PROTOCOL: SOTA VISUAL COMPUTER USE (Vision Agent)
ipcMain.handle('visual-click', async (event, { targetElement, apiKey }) => {
    try {
        console.log(`[VISION_AGENT] Scanning screen for UI element: "${targetElement}"`);
        
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
        const primaryScreen = sources[0].thumbnail.toJPEG(100).toString('base64');
        const display = screen.getPrimaryDisplay().bounds;

        const fallbackModels = ['gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-3.0-flash'];
        let data = null;

        for (const model of fallbackModels) {
            console.log(`[VISION_AGENT] Requesting optical lock via ${model}...`);
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{
                        parts: [
                            { text: `You are a spatial UI parser. Locate the exact center of the button, link, or text labeled "${targetElement}" in this screenshot. Return its position as normalized decimal coordinates between 0.000 and 1.000. Respond ONLY with a raw JSON object in this exact format: {"x": 0.500, "y": 0.500}. Do not include markdown formatting or backticks.` },
                            { inlineData: { mimeType: "image/jpeg", data: primaryScreen } }
                        ]
                    }],
                    generationConfig: { temperature: 0.0 }
                })
            });

            const json = await response.json();
            
            if (json.error) {
                if (json.error.message.toLowerCase().includes("high demand") || json.error.code === 503) {
                    console.warn(`[VISION_AGENT] ${model} is overloaded. Engaging fallback...`);
                    continue; 
                }
                throw new Error(json.error.message);
            }
            
            data = json;
            break; 
        }

        if (!data) throw new Error("All optical models are currently experiencing high demand. Strike aborted.");

        const rawText = data.candidates[0].content.parts[0].text.trim().replace(/```json|```/g, '');
        const coords = JSON.parse(rawText);

        if (!coords.x || !coords.y) return { success: false, error: "Failed to map spatial coordinates." };

        const targetX = Math.round(coords.x * display.width);
        const targetY = Math.round(coords.y * display.height);

        console.log(`[VISION_AGENT] Target acquired at [X:${targetX}, Y:${targetY}]. Executing strike.`);
        
        await mouse.setPosition(new Point(targetX, targetY));
        await new Promise(resolve => setTimeout(resolve, 150));
        await mouse.leftClick();

        return { success: true, coords: `X:${targetX}, Y:${targetY}` };
    } catch (error) {
        console.error("[VISION_AGENT_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ⚡ THE APPROVAL AIRLOCK PROTOCOL
ipcMain.handle('manage-approval-airlock', async (event, args) => {
    const fs = require('fs');
    const path = require('path');
    
    const vaultDir = app.isPackaged 
        ? app.getPath('userData') 
        : path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault');
        
    const queueFile = path.join(vaultDir, 'approval_queue.json');

    if (!fs.existsSync(queueFile)) {
        fs.writeFileSync(queueFile, JSON.stringify([]));
    }

    try {
        let queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));

        if (args.action === 'QUEUE_POST') {
            const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
            
            if (!fs.existsSync(socialAssetsDir)) {
                fs.mkdirSync(socialAssetsDir, { recursive: true });
            }

            let fullMediaPath = "";
            let finalMediaFilename = args.media_filename;

            if (args.media_filename) {
                const parsedRequest = path.parse(args.media_filename);
                const requestedName = parsedRequest.name.toLowerCase().replace(/[^a-z0-9]/g, '');
                
                const files = fs.readdirSync(socialAssetsDir);
                let bestMatch = null;

                for (const file of files) {
                    const actualName = path.parse(file).name.toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (actualName === requestedName) {
                        bestMatch = file;
                        break;
                    }
                }

                if (bestMatch) {
                    fullMediaPath = path.join(socialAssetsDir, bestMatch);
                    finalMediaFilename = bestMatch;
                    console.log(`[AIRLOCK] Acoustic match successful: "${args.media_filename}" mapped to physical file "${bestMatch}"`);
                } else {
                    fullMediaPath = path.join(socialAssetsDir, args.media_filename);
                }
            }

            const newPost = {
                id: `post_${Date.now()}`,
                platform: args.platform,
                drafted_text: args.drafted_text,
                media_path: fullMediaPath,
                status: 'AWAITING_DIRECTOR_APPROVAL',
                timestamp: new Date().toISOString()
            };
            queue.push(newPost);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
            return { success: true, message: "Payload secured in the Approval Airlock." };
        }
        
        else if (args.action === 'READ_QUEUE') {
            const pending = queue.filter(q => q.status === 'AWAITING_DIRECTOR_APPROVAL');
            return { success: true, queue: pending };
        }
        
        else if (args.action === 'CLEAR_APPROVED') {
            queue = queue.filter(q => q.id !== args.id);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
            return { success: true, message: "Airlock cleared." };
        }

        else if (args.action === 'DELETE_POST') {
            queue = queue.filter(q => q.id !== args.id);
            fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
            return { success: true, message: "Payload successfully incinerated from the airlock." };
        }
    } catch (error) {
        return { success: false, error: error.message };
    }
});

// ⚡ NEXUS PROTOCOL: WEBHOOK DEPLOYMENT GRID (TACTICAL FILE DROP BYPASS)
ipcMain.handle('deploy-social-post', async (event, { id, webhookUrl }) => {
    const fs = require('fs');
    const path = require('path');
    
    if (!webhookUrl || webhookUrl.trim() === '') {
        return { success: false, error: "Make.com Webhook URL is missing. Please enter your Webhook URL in the Nexus Settings module." };
    }
    
    const vaultDir = app.isPackaged 
        ? app.getPath('userData') 
        : path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault');
        
    const queueFile = path.join(vaultDir, 'approval_queue.json');

    try {
        let queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
        const postIndex = queue.findIndex(q => q.id === id);

        if (postIndex === -1) {
            return { success: false, error: "Post ID not found in the Airlock. It may have already been deployed." };
        }

        const postToDeploy = queue[postIndex];
        console.log(`[WEBHOOK_GRID] Initiating API deployment for ${postToDeploy.platform}...`);
        
        if (!postToDeploy.media_path || !fs.existsSync(postToDeploy.media_path)) {
            return { success: false, error: `Critical Failure: Valid media file not found at path: ${postToDeploy.media_path}` };
        }

        const mediaFilename = path.basename(postToDeploy.media_path);
        const isVideo = postToDeploy.media_path.toLowerCase().endsWith('.mp4');

        const payload = {
            event: "social_deploy",
            post_id: postToDeploy.id,
            platform: postToDeploy.platform.toLowerCase(),
            drafted_text: postToDeploy.drafted_text,
            media_filename: mediaFilename
        };

        if (isVideo) {
            console.log("[WEBHOOK_GRID] Heavy video payload detected. Engaging Tactical File Drop Bypass...");
            
            const fileBuffer = fs.readFileSync(postToDeploy.media_path);
            const blob = new Blob([fileBuffer]);
            
            const formData = new FormData();
            formData.append('reqtype', 'fileupload');
            formData.append('fileToUpload', blob, mediaFilename);

            console.log("[WEBHOOK_GRID] Uploading to Catbox.moe...");
            const uploadResponse = await fetch('https://catbox.moe/user/api.php', {
                method: 'POST',
                body: formData
            });
            
            const directDownloadUrl = await uploadResponse.text();

            if (!directDownloadUrl.startsWith('http')) {
                throw new Error("Tactical File Drop failed. Response: " + directDownloadUrl);
            }
            
            console.log(`[WEBHOOK_GRID] Video secured. Direct Link generated: ${directDownloadUrl}`);
            payload.media_url = directDownloadUrl.trim(); 
            
        } else {
            console.log("[WEBHOOK_GRID] Lightweight image payload detected. Translating to Base64...");
            const mediaBuffer = fs.readFileSync(postToDeploy.media_path);
            payload.media_data = mediaBuffer.toString('base64');
        }

        console.log("[WEBHOOK_GRID] Transmitting final payload to Middleware...");

        const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`Webhook rejected the payload. Status: ${response.status}`);
        }

        console.log("[WEBHOOK_GRID] Deployment confirmed by middleware.");

        queue.splice(postIndex, 1);
        fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

        return { success: true, message: `The payload was successfully transmitted to the API Grid and cleared from the airlock.` };
        
    } catch (error) {
        console.error("[WEBHOOK_GRID_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ⚡ NEXUS PROTOCOL: GHOST SCRAPER (Dynamic Web Intelligence)
ipcMain.handle('ghost-scrape', async (event, { url }) => {
    try {
        console.log(`[GHOST_SCRAPER] Engaging native stealth extraction for: ${url}`);
        
        const response = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }
        });

        if (!response.ok) {
            return { success: false, error: `Target firewall rejected request. Status: ${response.status}` };
        }

        const html = await response.text();
        
        let text = html.replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, '')
                       .replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, '')
                       .replace(/<[^>]+>/g, ' ')
                       .replace(/\s+/g, ' ')
                       .trim();

        const safeText = text ? text.substring(0, 4000) : "No readable text found on this page.";
        console.log(`[GHOST_SCRAPER] Successfully extracted ${safeText.length} characters of pure intelligence.`);
        
        return { success: true, text: safeText };

    } catch (err) {
        console.error("[GHOST_SCRAPER_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: THE ACTION ENGINE (Puppeteer Browser Automation)
ipcMain.handle('run-browser-action', async (event, { actions, headless = true }) => {
    let browser; // ⚡ Declared outside so the 'finally' block can always close it
    try {
        const puppeteerModule = await import('puppeteer');
        const puppeteer = puppeteerModule.default || puppeteerModule;

        console.log(`[ACTION_ENGINE] Launching stealth browser... Headless: ${headless}`);
        
        browser = await puppeteer.launch({
            headless: headless ? 'new' : false,
            protocolTimeout: 120000, // 120 seconds to prevent captureScreenshot timeouts
            args: [
                '--disable-gpu',
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage'
            ]
        });
        const page = await browser.newPage();
        
        // Masquerade as a standard Windows Chrome browser to bypass bot-checks
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        await page.setViewport({ width: 1920, height: 1080 });

        let extractedData = {};

        // Loop through the commands sent by Jarvis
        for (let i = 0; i < actions.length; i++) {
            const action = actions[i];
            console.log(`[ACTION_ENGINE] Executing step ${i+1}: ${action.type}`);
            
            switch (action.type) {
                case 'goto': // ⚡ RESTORED MISSING CASE
                    await page.goto(action.url, { // ⚡ FIXED ACTION.URL
                        waitUntil: 'networkidle2', 
                        timeout: 60000
                    });
                    break;
                case 'type':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.type(action.selector, action.text, { delay: 50 });
                    break;
                case 'click':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.click(action.selector);
                    if (action.waitForNavigation) {
                        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(()=>console.log("Nav timeout ignored."));
                    }
                    break;
                case 'wait':
                    await new Promise(r => setTimeout(r, action.ms || 1000));
                    break;
                case 'extract':
                    try {
                        await page.waitForSelector(action.selector, { timeout: 5000 });
                        const text = await page.$eval(action.selector, el => el.innerText || el.textContent);
                        extractedData[action.key || `step_${i}`] = text.trim();
                    } catch (extError) {
                        console.warn(`[ACTION_ENGINE] Extraction failed for selector: ${action.selector}.`);
                        extractedData[action.key || `step_${i}`] = "EXTRACTION_FAILED";
                    }
                    break;
                case 'select':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.select(action.selector, action.value);
                    break;
                case 'hover':
                    await page.waitForSelector(action.selector, { timeout: 5000 });
                    await page.hover(action.selector);
                    break;
                case 'press':
                    await page.keyboard.press(action.key);
                    if (action.waitForNavigation) {
                        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(()=>console.log("Nav timeout ignored."));
                    }
                    break;
                case 'scroll':
                    try {
                        await page.evaluate((y) => window.scrollBy(0, y), action.distance || 500);
                        await new Promise(r => setTimeout(r, 500));
                    } catch (scrollErr) {
                         console.warn(`[ACTION_ENGINE] Scroll context destroyed, likely due to navigation.`);
                    }
                    break;
                case 'evaluate':
                    try {
                        const evalResult = await page.evaluate(action.script);
                        if (action.key) extractedData[action.key] = evalResult;
                    } catch (evalErr) {
                        console.warn(`[ACTION_ENGINE] Evaluate failed.`);
                    }
                    break;
                case 'screenshot':
                    try {
                        const path = require('path');
                        const fs = require('fs');
                        const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
                        if (!fs.existsSync(socialAssetsDir)) fs.mkdirSync(socialAssetsDir, { recursive: true });
                        const shotPath = path.join(socialAssetsDir, `StealthCapture_${Date.now()}.png`);
                        await page.screenshot({ path: shotPath, fullPage: false, timeout: 15000 });
                        extractedData[action.key || `screenshot_${i}`] = `Screenshot saved to Armory: ${shotPath}`;
                    } catch (shotErr) {
                         console.warn(`[ACTION_ENGINE] Screenshot timed out or failed.`);
                         extractedData[action.key || `screenshot_${i}`] = "SCREENSHOT_FAILED";
                    }
                    break;
            }
        }

        console.log(`[ACTION_ENGINE] Sequence complete. Stealth browser secured.`);
        return { success: true, data: extractedData };

    } catch (error) {
        console.error("[ACTION_ENGINE_ERROR]", error);
        // ⚡ THE FIX: Instructs the AI to stop looping!
        return { success: false, error: `Action failed: ${error.message}. Do not retry this identical sequence.` };
    } finally {
        // ⚡ THE FIX: Guaranteed Zombie Process Killer
        if (browser) {
            await browser.close();
            console.log('[ACTION_ENGINE] Browser closed and background resources freed.');
        }
    }
});

// ⚡ NEXUS PROTOCOL: CONTINUOUS PERCEPTION LOOP (Full GUI Autonomy)
ipcMain.handle('engage-continuous-vision', async (event, { goal, apiKey }) => {
    console.log(`[AUTONOMY_ENGINE] Engaging continuous perception loop. Goal: "${goal}"`);
    
    const maxSteps = 10;
    let currentStep = 0;
    let actionLog = [];

    try {
        const display = screen.getPrimaryDisplay().bounds;
        const fallbackModels = ['gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-3.0-flash'];

        for (currentStep = 0; currentStep < maxSteps; currentStep++) {
            console.log(`[AUTONOMY_ENGINE] Step ${currentStep + 1}/${maxSteps} - Assessing environment...`);
            
            const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
            const currentScreen = sources[0].thumbnail.toJPEG(100).toString('base64');

            let data = null;
            for (const model of fallbackModels) {
                console.log(`[AUTONOMY_ENGINE] Requesting visual reasoning via ${model}...`);
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{
                            parts: [
                                { text: `You are an autonomous GUI agent controlling a Windows machine. Your overarching goal is: "${goal}". Look at this current screenshot. What is the immediate next step required to progress toward this goal? Respond ONLY with a raw JSON object using one of these formats:
                                1. To click: {"action": "CLICK", "x": 0.500, "y": 0.500, "reason": "brief explanation"}
                                2. To type (assumes field is already focused): {"action": "TYPE", "text": "text to type", "press_enter": true, "reason": "brief explanation"}
                                3. To finish: {"action": "DONE", "reason": "Goal achieved"}
                                Coordinates must be normalized decimals between 0.000 and 1.000. Do not include markdown formatting or backticks.` },
                                { inlineData: { mimeType: "image/jpeg", data: currentScreen } }
                            ]
                        }],
                        generationConfig: { temperature: 0.0 }
                    })
                });

                const json = await response.json();
                
                if (json.error) {
                    if (json.error.message.toLowerCase().includes("high demand") || json.error.code === 503) {
                        console.warn(`[AUTONOMY_ENGINE] ${model} overloaded. Shifting neural routing...`);
                        continue; 
                    }
                    throw new Error(json.error.message);
                }
                
                data = json;
                break;
            }

            if (!data) throw new Error("All optical models are currently experiencing high demand. Autonomy loop severed.");

            const rawText = data.candidates[0].content.parts[0].text.trim().replace(/```json|```/g, '');
            const decision = JSON.parse(rawText);
            
            console.log(`[AUTONOMY_ENGINE] Decision: ${decision.action} - ${decision.reason}`);
            actionLog.push(`Step ${currentStep + 1}: ${decision.action} (${decision.reason})`);

            if (decision.action === 'DONE') {
                console.log(`[AUTONOMY_ENGINE] Goal achieved in ${currentStep + 1} steps.`);
                break;
            } 
            
            if (decision.action === 'CLICK') {
                const targetX = Math.round(decision.x * display.width);
                const targetY = Math.round(decision.y * display.height);
                await mouse.setPosition(new Point(targetX, targetY));
                await new Promise(resolve => setTimeout(resolve, 150));
                await mouse.leftClick();
            } 
            
            if (decision.action === 'TYPE') {
                clipboard.writeText(decision.text);
                await keyboard.pressKey(Key.LeftControl); 
                await keyboard.type(Key.V); 
                await keyboard.releaseKey(Key.LeftControl);
                await new Promise(resolve => setTimeout(resolve, 300));
                if (decision.press_enter) await keyboard.type(Key.Enter);
            }

            await new Promise(resolve => setTimeout(resolve, 2000));
        }

        if (currentStep >= maxSteps) {
            return { success: true, message: `Max steps reached. Sequence: ${actionLog.join(', ')}. Review the screen to verify completion.` };
        }

        return { success: true, message: `Goal successfully completed in ${currentStep + 1} steps. Sequence: ${actionLog.join(', ')}.` };

    } catch (error) {
        console.error("[AUTONOMY_ENGINE_ERROR]", error);
        return { success: false, error: error.message };
    }
});

// ⚡ NEXUS PROTOCOL: MODEL CONTEXT PROTOCOL (MCP) CONTROLLER
let mcpClient = null;
let mcpTransport = null;

ipcMain.handle('connect-mcp', async (event, { command, args }) => {
    try {
        console.log(`[MCP_CONTROLLER] Establishing Universal Uplink via: ${command} ${args.join(' ')}`);
        
        const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
        const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');

        mcpTransport = new StdioClientTransport({ command, args });
        
        mcpClient = new Client(
            { name: "Nexus-Core", version: "1.0.0" },
            { capabilities: { tools: {} } }
        );

        await mcpClient.connect(mcpTransport);
        
        const toolsResponse = await mcpClient.listTools();
        console.log(`[MCP_CONTROLLER] Uplink successful. Acquired ${toolsResponse.tools.length} external capabilities.`);
        
        return { success: true, tools: toolsResponse.tools };
    } catch (err) {
        console.error("[MCP_CONTROLLER_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('execute-mcp', async (event, { toolName, args }) => {
    if (!mcpClient) return { success: false, error: "No external MCP server is currently linked." };
    
    try {
        console.log(`[MCP_CONTROLLER] Firing external tool: ${toolName}`);
        const result = await mcpClient.callTool({ name: toolName, arguments: args });
        return { success: true, result };
    } catch (err) {
        console.error("[MCP_CONTROLLER_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('disconnect-mcp', async () => {
    if (mcpClient) {
        try { await mcpClient.close(); } catch(e) {}
        mcpClient = null;
        mcpTransport = null;
        console.log(`[MCP_CONTROLLER] External uplink severed.`);
    }
    return { success: true };
});

// --- SECURE BACKEND HANDLERS ---

// ⚡ NEXUS PROTOCOL: ISOLATED NEURAL FETCH (Prevents UI Audio Thread Crashes)
ipcMain.handle('isolated-neural-fetch', async (event, { prompt, apiKey }) => {
    try {
        console.log("[BACKEND_API] Offloading heavy neural request to Node.js...");
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2 }
            })
        });
        const data = await response.json();
        return { success: true, data };
    } catch (err) {
        console.error("[BACKEND_API_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: ZERO-COST REASONING (Ollama Swarm Interface)
ipcMain.handle('execute-swarm-worker', async (event, { prompt, model = 'phi3:mini' }) => {
    try {
        console.log(`[SWARM_ENGINE] Deploying local worker drone (${model})...`);
        
        // Default Ollama local port
        const url = 'http://127.0.0.1:11434/api/generate'; 
        
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: model,
                prompt: prompt,
                stream: false // We want the full answer at once for background tasks
            })
        });

        if (!response.ok) {
            throw new Error(`Local engine rejected the link. Status: ${response.status}`);
        }

        const data = await response.json();
        console.log(`[SWARM_ENGINE] Worker task complete. Payload secured.`);
        
        return { success: true, text: data.response };

    } catch (error) {
        console.error("[SWARM_ENGINE_ERROR]", error);
        return { 
            success: false, 
            error: "Failed to connect to the Sub-Agent Swarm. Ensure Ollama is running in the system tray." 
        };
    }
});

ipcMain.handle('generate-excel', async (event, { filename, headers, rows }) => {
    try {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Data');
        sheet.addRow(headers);
        const headerRow = sheet.getRow(1);
        headerRow.font = { bold: true };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
        rows.forEach(row => sheet.addRow(row));
        sheet.columns.forEach(column => { column.width = 25; });

        const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
        if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
        
        const finalPath = path.join(vaultPath, `${filename}.xlsx`);
        await workbook.xlsx.writeFile(finalPath);
        shell.openPath(finalPath);
        return { success: true, path: finalPath };
    } catch (error) { return { success: false, error: error.message }; }
});

// ⚡ NEXUS PROTOCOL: ANTI-VIRUS & FIREWALL ENGINE
ipcMain.handle("nexus-start-scan", async (event, scanType, customPath) => {
    console.log(`[AV_ENGINE] Initiating ${scanType} Scan...`);
    const defenderPath = `'C:\\Program Files\\Windows Defender\\MpCmdRun.exe'`;
    let scanArgs = `-Scan -ScanType `;

    switch(scanType) {
        case 'Quick': scanArgs += '1'; break;
        case 'Full': scanArgs += '2'; break;
        case 'Custom':
            if (!customPath) return { success: false, error: 'No path provided' };
            scanArgs += `3 -File "${customPath}"`;
            break;
        default: return { success: false, error: 'Invalid scan type' };
    }

    const fullCommand = `powershell -Command "Start-Process -FilePath ${defenderPath} -ArgumentList '${scanArgs}' -Wait -WindowStyle Hidden"`;
    const sudoOptions = { name: 'Nexus Security Scan' };

    return new Promise((resolve) => {
        sudo.exec(fullCommand, sudoOptions, (error, stdout) => {
            if (error) {
                console.error(`[AV_ENGINE_ERROR]`, error);
                resolve({ success: false, error: error.message });
                return;
            }
            const output = stdout ? stdout.toString() : '';
            let threatCount = 0;
            if (output.toLowerCase().includes("found some threats")) {
                threatCount = 1;
            }
            console.log(`[AV_ENGINE] Scan complete. Threats found: ${threatCount}`);
            resolve({ success: true, threatsFound: threatCount });
        });
    });
});

// ⚡ NEXUS PROTOCOL: ACTIVE CYBER-SURVEILLANCE (PROCESS & NETWORK)
ipcMain.handle("nexus-scan-processes", async () => {
    console.log(`[AV_ENGINE] Sweeping active memory processes...`);
    // Grabs the top 30 processes by CPU/Memory usage
    const command = `powershell -Command "Get-Process | Sort-Object CPU -Descending | Select-Object -First 30 Name, Id, CPU, WorkingSet | ConvertTo-Json"`;
    
    return new Promise((resolve) => {
        exec(command, (error, stdout) => {
            if (error) {
                resolve({ success: false, error: error.message });
                return;
            }
            try {
                const processes = JSON.parse(stdout);
                resolve({ success: true, data: processes });
            } catch(e) {
                resolve({ success: false, error: "Failed to parse process memory." });
            }
        });
    });
});

ipcMain.handle("nexus-scan-network", async () => {
    console.log(`[AV_ENGINE] Sweeping active network ports...`);
    // Grabs active outbound ESTABLISHED connections
    const command = `powershell -Command "Get-NetTCPConnection -State Established | Select-Object LocalAddress, LocalPort, RemoteAddress, RemotePort, OwningProcess | ConvertTo-Json"`;
    
    return new Promise((resolve) => {
        exec(command, (error, stdout) => {
            if (error) {
                // If it fails, fallback to standard netstat
                exec('netstat -ano | findstr ESTABLISHED', (err, out) => {
                    if (err) return resolve({ success: false, error: err.message });
                    resolve({ success: true, fallback: true, data: out.substring(0, 2000) }); // Send raw text fallback
                });
                return;
            }
            try {
                const network = JSON.parse(stdout);
                resolve({ success: true, data: network });
            } catch(e) {
                resolve({ success: false, error: "Failed to parse network matrix." });
            }
        });
    });
});

ipcMain.handle("nexus-get-real-quarantine", async () => {
    // Pulls actual Windows Defender threat history
    const command = `powershell -Command "Get-MpThreatDetection | Select-Object InitialDetectionTime, ThreatName, Resources | ConvertTo-Json"`;
    return new Promise((resolve) => {
        exec(command, (error, stdout) => {
            if (error || !stdout.trim()) {
                resolve({ success: true, data: [] }); // Empty means no threats
                return;
            }
            try {
                let threats = JSON.parse(stdout);
                if (!Array.isArray(threats)) threats = [threats];
                resolve({ success: true, data: threats });
            } catch(e) {
                resolve({ success: true, data: [] });
            }
        });
    });
});

ipcMain.handle("nexus-get-firewall", async () => {
    return new Promise(resolve => {
        sudo.exec('netsh advfirewall show allprofiles', { name: 'Nexus Firewall Check' }, (err, out) => {
            if (err) return resolve("UNKNOWN");
            resolve(out.toString().includes("State                                 ON") ? "ACTIVE" : "OFFLINE");
        });
    });
});

ipcMain.handle("nexus-toggle-firewall", async (event, currentState) => {
    const newState = currentState === "ACTIVE" ? 'off' : 'on';
    const command = `netsh advfirewall set allprofiles state ${newState}`;
    return new Promise(resolve => {
        sudo.exec(command, { name: 'Nexus Security Firewall' }, (error) => {
            if (error) return resolve("ERROR");
            resolve(newState === 'on' ? "ACTIVE" : "OFFLINE");
        });
    });
});

// ⚡ NEXUS PROTOCOL: ZERO-DAY WATCHDOG (Real-Time Background Shield)
let watchdogWatcher = null;

ipcMain.handle("nexus-toggle-watchdog", async (event, enable) => {
    const downloadsPath = app.getPath('downloads');

    if (!enable) {
        if (watchdogWatcher) {
            watchdogWatcher.close();
            watchdogWatcher = null;
            console.log("[WATCHDOG] Zero-Day Shield deactivated.");
        }
        return { success: true, status: 'OFFLINE' };
    }

    if (watchdogWatcher) return { success: true, status: 'ACTIVE' }; // Already running

    console.log(`[WATCHDOG] Zero-Day Shield activated. Monitoring: ${downloadsPath}`);
    
    try {
        // Native Node.js file system watcher
        watchdogWatcher = fs.watch(downloadsPath, (eventType, filename) => {
            if (eventType === 'rename' && filename) {
                // Ignore temp download files (like .crdownload for Chrome)
                if (filename.endsWith('.crdownload') || filename.endsWith('.tmp')) return;

                const filePath = path.join(downloadsPath, filename);
                
                // Ensure the file actually exists (rename fires on creation and deletion)
                if (fs.existsSync(filePath)) {
                    console.log(`[WATCHDOG] Intercepted new file drop: ${filename}. Initiating micro-scan...`);
                    
                    const defenderPath = `'C:\\Program Files\\Windows Defender\\MpCmdRun.exe'`;
                    const fullCommand = `powershell -Command "Start-Process -FilePath ${defenderPath} -ArgumentList '-Scan -ScanType 3 -File \\"${filePath}\\"' -Wait -WindowStyle Hidden"`;
                    
                    // Run standard exec (not sudo) so it's completely silent and fast
                    exec(fullCommand, (error, stdout) => {
                        const output = stdout ? stdout.toString() : '';
                        if (output.toLowerCase().includes("found some threats")) {
                            console.warn(`[WATCHDOG_ALERT] Malicious payload neutralized: ${filename}`);
                            // Send an immediate push alert to the React UI
                            if (mainWindow) {
                                mainWindow.webContents.send('trigger-speak', `Critical alert. The Watchdog shield just intercepted a malicious payload named ${filename} in your downloads folder. Defender has neutralized the threat.`);
                            }
                        } else {
                            console.log(`[WATCHDOG] File verified clean: ${filename}`);
                        }
                    });
                }
            }
        });
        return { success: true, status: 'ACTIVE' };
    } catch (err) {
        console.error("[WATCHDOG_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: VERSION CONTROL ORCHESTRATOR
ipcMain.handle('execute-git-command', async (event, { action, message, branch }) => {
    const util = require('util');
    const execPromise = util.promisify(exec);
    
    const targetDir = app.getAppPath(); 

    try {
        let cmd = '';
        if (action === 'status') {
            cmd = 'git status -s';
        } else if (action === 'commit') {
            const safeMessage = message ? message.replace(/"/g, '\\"') : 'Automated Nexus Neural Commit';
            cmd = `git add . && git commit -m "${safeMessage}"`;
        } else if (action === 'push') {
            const targetBranch = branch || 'main';
            cmd = `git push origin ${targetBranch}`;
        } else if (action === 'pull') {
            const targetBranch = branch || 'main';
            cmd = `git pull origin ${targetBranch}`;
        } else {
            return { success: false, error: "Invalid Git action requested." };
        }

        console.log(`[GIT_ORCHESTRATOR] Executing: ${cmd}`);
        const { stdout, stderr } = await execPromise(cmd, { cwd: targetDir });
        
        const output = stdout.trim() || stderr.trim() || "Command executed successfully with no output.";
        return { success: true, output: `[Git ${action} result]:\n${output}` };
        
    } catch (error) {
        if (error.stdout && error.stdout.includes('nothing to commit')) {
            console.log(`[GIT_ORCHESTRATOR] Working tree clean.`);
            return { success: true, output: "Working tree is clean. There are no changes to commit." };
        }
        
        console.error("[GIT_ORCHESTRATOR_ERROR]", error);
        return { success: false, error: error.message || error.stderr };
    }
});

// ⚡ NEXUS PROTOCOL: BUILD & DEPLOYMENT AUTOMATOR
ipcMain.handle('execute-build-pipeline', async (event, { action, version_type }) => {
    const util = require('util');
    const execPromise = util.promisify(exec);
    
    const targetDir = app.getAppPath(); 

    try {
        let cmd = '';
        let successMessage = '';

        if (action === 'bump_version') {
            const type = version_type || 'patch'; 
            cmd = `npm version ${type}`;
            successMessage = `Successfully bumped package version (${type}).`;
        } else if (action === 'build') {
            cmd = 'npm run build';
            successMessage = 'Successfully compiled React UI and Vite assets.';
        } else if (action === 'package') {
            cmd = 'npm run dist';
            successMessage = 'Successfully packaged Electron executable via electron-builder.';
        } else {
            return { success: false, error: "Invalid deployment action requested." };
        }

        console.log(`[DEPLOYMENT_AUTOMATOR] Executing: ${cmd}`);
        
        const { stdout, stderr } = await execPromise(cmd, { cwd: targetDir, maxBuffer: 1024 * 1024 * 10 });
        
        console.log(`[DEPLOYMENT_AUTOMATOR] ${successMessage}`);
        return { success: true, output: `[Deployment Pipeline: ${action}]\n${stdout}\n${successMessage}` };
        
    } catch (error) {
        console.error("[DEPLOYMENT_AUTOMATOR_ERROR]", error);
        return { success: false, error: error.message || error.stderr };
    }
});

// ⚡ NEXUS PROTOCOL: MASS TACTICAL PURGE
ipcMain.handle('empty-directory', async (event, { target_folder }) => {
    try {
        let targetPath = '';
        
        if (target_folder === 'social_assets') {
            targetPath = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
        } else if (target_folder === 'sandbox') {
            targetPath = path.join(app.getAppPath(), '_NEXUS_SANDBOX');
        } else if (target_folder === 'backups') {
            targetPath = path.join(app.getAppPath(), '_NEXUS_BACKUPS');
        } else {
            return { success: false, error: "Access Denied. Target folder alias is not recognized by the security matrix." };
        }

        if (!fs.existsSync(targetPath)) {
            return { success: false, error: "The requested directory does not exist or is already completely empty." };
        }

        const files = fs.readdirSync(targetPath);
        let deletedCount = 0;
        
        for (const file of files) {
            const filePath = path.join(targetPath, file);
            if (fs.lstatSync(filePath).isFile()) {
                fs.unlinkSync(filePath);
                deletedCount++;
            }
        }
        
        console.log(`[OS_SYS] Tactical Purge executed. Incinerated ${deletedCount} files from ${targetPath}`);
        return { success: true, message: `Successfully incinerated ${deletedCount} files from the ${target_folder} directory.` };
        
    } catch (err) {
        console.error("[PURGE_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: FAIL-SAFE AIRLOCK (FILE SYSTEM EDITOR)
ipcMain.handle('read-local-file', async (event, { filepath }) => {
    try {
        let targetPath = path.resolve(app.getAppPath(), filepath);
        
        if (!fs.existsSync(targetPath)) {
            const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES', filepath);
            if (fs.existsSync(vaultPath)) {
                targetPath = vaultPath;
            } else {
                return { success: false, error: "File not found in project root or Secure Vault." };
            }
        }
        
        const content = fs.readFileSync(targetPath, 'utf8');
        return { success: true, content };
    } catch (err) { return { success: false, error: err.message }; }
});

ipcMain.handle('edit-local-file', async (event, { filepath, new_content }) => {
    try {
        let targetPath = path.resolve(app.getAppPath(), filepath);
        
        if (!fs.existsSync(targetPath)) {
            const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES', filepath);
            if (fs.existsSync(vaultPath)) targetPath = vaultPath;
        }

        const backupDir = path.join(app.getAppPath(), '_NEXUS_BACKUPS');
        
        if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

        if (fs.existsSync(targetPath)) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const parsedPath = path.parse(targetPath);
            const backupFilename = `${parsedPath.name}_${timestamp}${parsedPath.ext}.bak`;
            const backupPath = path.join(backupDir, backupFilename);
            
            fs.copyFileSync(targetPath, backupPath);
            console.log(`[AIRLOCK] Safety backup created at: ${backupPath}`);
        }

        fs.writeFileSync(targetPath, new_content, 'utf8');
        console.log(`[AIRLOCK] Target file safely overwritten: ${targetPath}`);
        
        return { success: true, message: `File updated successfully. Safety backup securely stored in _NEXUS_BACKUPS.` };
    } catch (err) { return { success: false, error: err.message }; }
});

// ⚡ NEXUS PROTOCOL: INCREMENTAL FILE EDITOR (PATCH)
ipcMain.handle('patch-local-file', async (event, { filepath, search_block, replacement_block }) => {
    try {
        let targetPath = path.resolve(app.getAppPath(), filepath);
        
        if (!fs.existsSync(targetPath)) {
            const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES', filepath);
            if (fs.existsSync(vaultPath)) targetPath = vaultPath;
            else return { success: false, error: "File not found in project root or Secure Vault." };
        }

        const content = fs.readFileSync(targetPath, 'utf8');
        const occurrences = content.split(search_block).length - 1;

        if (occurrences === 0) return { success: false, error: "Search block not found. Cannot patch." };
        if (occurrences > 1) return { success: false, error: `Ambiguous search block. Found ${occurrences} instances. Please provide a more specific search_block.` };

        const backupDir = path.join(app.getAppPath(), '_NEXUS_BACKUPS');
        if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const parsedPath = path.parse(targetPath);
        const backupPath = path.join(backupDir, `${parsedPath.name}_patch_${timestamp}${parsedPath.ext}.bak`);
        fs.copyFileSync(targetPath, backupPath);

        const newContent = content.replace(search_block, replacement_block);
        fs.writeFileSync(targetPath, newContent, 'utf8');
        
        console.log(`[AIRLOCK] Incremental patch applied to: ${targetPath}`);
        return { success: true, message: `Patch applied successfully. Backup saved at ${backupPath}` };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// ⚡ NEXUS PROTOCOL: SECURE CLOUD STORAGE SYNC
ipcMain.handle('push-to-cloud', async (event, { filename, customPath }) => {
    try {
        const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
        const sourceFile = customPath || path.join(vaultPath, filename);

        if (!fs.existsSync(sourceFile)) {
            return { success: false, error: `The file ${filename} does not exist locally.` };
        }

        const userProfile = os.homedir();

        const possibleDrivePaths = [
            path.join(userProfile, 'OneDrive'),
            path.join(userProfile, 'OneDrive - Personal'),
            'G:\\My Drive',
            'H:\\My Drive',
            path.join(userProfile, 'My Drive'),
            path.join(userProfile, 'Google Drive')
        ];

        let drivePath = null;
        for (const p of possibleDrivePaths) {
            if (fs.existsSync(p)) { drivePath = p; break; }
        }

        if (!drivePath) {
            return { success: false, error: "No active Cloud Sync folder (OneDrive or Google Drive) could be located on this workstation." };
        }

        const cloudVaultPath = path.join(drivePath, 'Nexus_Cloud_Vault');
        if (!fs.existsSync(cloudVaultPath)) fs.mkdirSync(cloudVaultPath, { recursive: true });

        const destFile = path.join(cloudVaultPath, filename);
        fs.copyFileSync(sourceFile, destFile);

        console.log(`[CLOUD_SYNC] Payload securely injected to Cloud Vault: ${destFile}`);
        return { success: true, cloudPath: destFile };

    } catch (error) {
        console.error("[CLOUD_SYNC_ERROR]", error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('revert-local-file', async (event, { filepath }) => {
    try {
        const targetPath = path.resolve(app.getAppPath(), filepath);
        const backupDir = path.join(app.getAppPath(), '_NEXUS_BACKUPS');
        
        if (!fs.existsSync(backupDir)) return { success: false, error: "No backup directory found." };

        const parsedPath = path.parse(targetPath);
        const backups = fs.readdirSync(backupDir).filter(f => f.startsWith(parsedPath.name + '_') && f.endsWith('.bak'));
        
        if (backups.length === 0) return { success: false, error: "No backups found for this file." };
        
        backups.sort((a, b) => fs.statSync(path.join(backupDir, b)).mtime.getTime() - fs.statSync(path.join(backupDir, a)).mtime.getTime());

        const latestBackup = path.join(backupDir, backups[0]);
        
        fs.copyFileSync(latestBackup, targetPath);
        console.log(`[AIRLOCK] Emergency Revert successful using: ${latestBackup}`);
        
        return { success: true, message: "File successfully reverted to its previous stable state." };
    } catch (err) { return { success: false, error: err.message }; }
});

ipcMain.handle('list-vault-files', async () => {
    try {
        const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
        if (!fs.existsSync(vaultPath)) return [];
        return fs.readdirSync(vaultPath);
    } catch (error) { return []; }
});

ipcMain.on('update-core-identity', (event, bioText) => {
    memoryCore.updateIdentity(bioText);
});

// ⚡ NEXUS PROTOCOL: OPEN SOCIAL MEDIA ARMORY
ipcMain.handle('open-social-folder', async () => {
    try {
        const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
        if (!fs.existsSync(socialAssetsDir)) fs.mkdirSync(socialAssetsDir, { recursive: true });
        
        shell.openPath(socialAssetsDir);
        
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.on('open-vault-file', (event, filename) => {
    try {
        const filePath = path.join(app.getPath('documents'), 'NEXUS AI SAVES', filename);
        if (fs.existsSync(filePath)) shell.openPath(filePath);
    } catch (error) {}
});

ipcMain.handle('scrape-knowledge', async (event, query) => {
    try {
        const url = `https://en.wikipedia.org/w/api.php?format=json&action=query&prop=extracts&exintro&explaintext&redirects=1&titles=${encodeURIComponent(query)}`;
        const response = await fetch(url);
        const data = await response.json();
        const pages = data.query.pages;
        const pageId = Object.keys(pages)[0];

        if (pageId === "-1" || !pages[pageId].extract) return null;

        const extractedText = pages[pageId].extract.substring(0, 1500);
        if (terminalWindow) terminalWindow.webContents.send('terminal-incoming-data', `\n--- [OSINT UPLINK] ---\n${extractedText}\n----------------------\n`);
        return extractedText;
    } catch (error) { return null; }
});

ipcMain.handle('scan-comms', async (event, { target, email, password, calendarUrl }) => {
    try {
        if (target === 'emails') {
            if (!email || !password) return "Please configure your Gmail address and App Password in the Identity Settings.";
            try {
                const authHeader = 'Basic ' + Buffer.from(email + ':' + password).toString('base64');
                const response = await fetch('https://mail.google.com/mail/feed/atom', { headers: { 'Authorization': authHeader } });
                if (!response.ok) {
                    if (response.status === 401) return "Authentication failed. Please verify your 16-character App Password.";
                    return `Gmail error: ${response.status}`;
                }
                const xmlData = await response.text();
                const fullCountMatch = xmlData.match(/<fullcount>(\d+)<\/fullcount>/);
                const count = fullCountMatch ? parseInt(fullCountMatch[1]) : 0;
                if (count === 0) return "Your inbox is completely clear.";

                const entryRegex = /<entry>[\s\S]*?<title>(.*?)<\/title>[\s\S]*?<summary>(.*?)<\/summary>[\s\S]*?<name>(.*?)<\/name>[\s\S]*?<\/entry>/g;
                let match, emails = [], iterations = 0;
                while ((match = entryRegex.exec(xmlData)) !== null && iterations < 5) {
                    emails.push(`From ${match[3].replace(/<[^>]*>?/gm, '').trim()}, regarding: ${match[1].replace(/<[^>]*>?/gm, '').trim()}`);
                    iterations++;
                }
                return `You have ${count} unread emails. Here are the most recent: ${emails.join(" || ")}`;
            } catch (err) { return "Network fracture occurred reaching Gmail."; }
        }

        if (target === 'calendar') {
            if (!calendarUrl) return "Please configure your private Google Calendar iCal link in the Identity Settings.";
            try {
                const response = await fetch(calendarUrl);
                if (!response.ok) return "Failed to establish a connection with the Calendar server.";
                const icalData = await response.text();
                const todayStr = new Date().toISOString().replace(/-/g, '').substring(0, 8); 
                const events = [];
                const eventBlocks = icalData.split('BEGIN:VEVENT');
                
                for (let i = 1; i < eventBlocks.length; i++) {
                    const block = eventBlocks[i];
                    if (block.includes(`DTSTART;TZID=Europe/Athens:${todayStr}`) || block.includes(`DTSTART:${todayStr}`)) {
                        const summaryMatch = block.match(/SUMMARY:(.*)/);
                        events.push(summaryMatch ? summaryMatch[1].trim() : "Unnamed Event");
                    }
                }
                if (events.length === 0) return "Your schedule is completely clear for today.";
                return `You have ${events.length} events scheduled for today: ${events.join(', ')}.`;
            } catch (err) { return "Network fracture reaching Calendar."; }
        }
        return null;
    } catch (error) { return "A system error occurred."; }
});

ipcMain.handle('dispatch-email', async (event, { userEmail, appPassword, to, subject, body, attachmentPath }) => {
    try {
        const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: userEmail, pass: appPassword } });
        const mailOptions = { from: userEmail, to: to, subject: subject, text: body };

        if (attachmentPath) {
            const fs = require('fs');
            if (fs.existsSync(attachmentPath)) {
                const path = require('path');
                mailOptions.attachments = [{ filename: path.basename(attachmentPath), path: attachmentPath }];
            }
        }
        await transporter.sendMail(mailOptions);
        return { success: true };
    } catch (error) { return { success: false, error: error.message }; }
});

// ⚡ NEXUS PROTOCOL: TACTICAL WEB INTENT (CALENDAR)
ipcMain.handle('manage-calendar', async (event, args) => {
    const { title, startDate, endDate, isTentative } = args;

    try {
        const eventTitle = isTentative ? `[TBD] ${title}` : title;
        const calendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(eventTitle)}&dates=${startDate}/${endDate}&details=${encodeURIComponent("Drafted autonomously by Nexus AI Neural Bridge.")}`;

        shell.openExternal(calendarUrl);
        console.log(`[CALENDAR_INTENT] Opened browser for event: ${eventTitle}`);
        return { success: true };

    } catch (error) {
        console.error("[CALENDAR_INTENT] Failed to open URL:", error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('check-telemetry', async () => {
    try {
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        const usagePercent = ((usedMem / totalMem) * 100).toFixed(1);
        
        const uptime = os.uptime();
        const hours = Math.floor(uptime / 3600);
        const minutes = Math.floor((uptime % 3600) / 60);

        return {
            ramUsage: `${usagePercent}%`,
            freeMemGB: (freeMem / 1024 / 1024 / 1024).toFixed(2),
            uptime: `${hours}h ${minutes}m`,
            cpu: os.cpus()[0].model
        };
    } catch (error) {
        console.error("[TELEMETRY_ERROR]", error);
        return null;
    }
});

ipcMain.handle('log-missing-tool', async (event, { feature_name, description }) => {
    try {
        const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
        if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
        
        const wishlistPath = path.join(vaultPath, 'tool_wishlist.json');
        let wishlist = [];
        
        if (fs.existsSync(wishlistPath)) {
            const data = fs.readFileSync(wishlistPath, 'utf8');
            wishlist = JSON.parse(data);
        }
        
        wishlist.push({
            timestamp: new Date().toLocaleString(),
            feature_name: feature_name,
            description: description,
            status: "PENDING_DEVELOPMENT"
        });
        
        fs.writeFileSync(wishlistPath, JSON.stringify(wishlist, null, 4));
        console.log(`[TOOL_LOGGER] Successfully logged missing feature: ${feature_name}`);
        return true;
    } catch (error) {
        console.error("[TOOL_LOGGER_ERROR]", error);
        return false;
    }
});

ipcMain.handle('draft-and-validate-code', async (event, { filename, code_content }) => {
    try {
        const sandboxPath = path.join(app.getAppPath(), '_NEXUS_SANDBOX');
        if (!fs.existsSync(sandboxPath)) fs.mkdirSync(sandboxPath, { recursive: true });
        
        const filePath = path.join(sandboxPath, filename);
        fs.writeFileSync(filePath, code_content, 'utf8');
        console.log(`[SANDBOX] New code drafted and quarantined at: ${filePath}`);

        if (filename.endsWith('.js') || filename.endsWith('.cjs')) {
            return new Promise((resolve) => {
                exec(`node -c "${filePath}"`, (error, stdout, stderr) => {
                    if (error) {
                        console.error("[SANDBOX_SYNTAX_ERROR]", stderr);
                        resolve({ success: false, error: stderr || error.message });
                    } else {
                        resolve({ success: true, path: filePath });
                    }
                });
            });
        } else {
            return { success: true, path: filePath, note: "Saved safely. Syntax pre-check bypassed for non-Node architecture." };
        }
    } catch (err) {
        console.error("[SANDBOX_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('execute-sandbox-script', async (event, { filename }) => {
    try {
        const sandboxPath = path.join(app.getAppPath(), '_NEXUS_SANDBOX');
        const filePath = path.join(sandboxPath, filename);

        if (!fs.existsSync(filePath)) {
            return { success: false, error: `File ${filename} not found in the Sandbox quarantine zone.` };
        }

        return new Promise((resolve) => {
            exec(`node "${filePath}"`, (error, stdout, stderr) => {
                if (error) {
                    console.error("[SANDBOX_EXECUTION_ERROR]", stderr);
                    resolve({ success: false, error: stderr || error.message });
                } else {
                    console.log(`[SANDBOX_EXECUTION_SUCCESS] ${filename}`);
                    if (terminalWindow) {
                        terminalWindow.webContents.send('terminal-incoming-data', `\n--- [SANDBOX EXECUTION: ${filename}] ---\n${stdout}\n----------------------------------\n`);
                    }
                    resolve({ success: true, output: stdout });
                }
            });
        });
    } catch (err) {
        console.error("[SANDBOX_CRITICAL_ERROR]", err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('delete-sandbox-file', async (event, { filename }) => {
    try {
        const sandboxPath = path.join(app.getAppPath(), '_NEXUS_SANDBOX');
        const filePath = path.join(sandboxPath, filename);

        if (!fs.existsSync(filePath)) {
            return { success: false, error: `File ${filename} not found in the Sandbox.` };
        }

        fs.unlinkSync(filePath);
        console.log(`[SANDBOX_CLEANUP] Successfully incinerated: ${filePath}`);
        
        return { success: true, message: `File ${filename} successfully deleted from the sandbox.` };
    } catch (err) {
        console.error("[SANDBOX_CLEANUP_ERROR]", err);
        return { success: false, error: err.message };
    }
});

// ⚡ CORE SENSOR LOGIC (Shared by User Tool & Proactive Daemon)
async function getTacticalForecast() {
    try {
        const locResponse = await fetch('http://ip-api.com/json/');
        const locData = await locResponse.json();
        if (locData.status !== 'success') throw new Error("Triangulation failed.");
        
        const { lat, lon, city } = locData;

        const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m&hourly=temperature_2m,wind_speed_10m,precipitation_probability&timezone=auto&forecast_days=1`;
        const weatherResponse = await fetch(weatherUrl);
        const weatherData = await weatherResponse.json();
        
        const currentTemp = weatherData.current.temperature_2m;
        const currentWind = weatherData.current.wind_speed_10m;
        
        const currentHourIndex = new Date().getHours();
        let hourlyReport = [];
        
        for (let i = 1; i <= 6; i++) {
            const index = currentHourIndex + i;
            if (weatherData.hourly.time && index < weatherData.hourly.time.length) {
                hourlyReport.push(`+${i}h: Temp ${weatherData.hourly.temperature_2m[index]}°C, Wind ${weatherData.hourly.wind_speed_10m[index]}km/h, Rain ${weatherData.hourly.precipitation_probability[index]}%`);
            }
        }

        return `Target Location: ${city}. Current Conditions: ${currentTemp}°C, Wind ${currentWind} km/h. 6-Hour Forecast: ${hourlyReport.join(' | ')}`;
    } catch (error) {
        console.error("[TELEMETRY_ERROR]", error);
        return "System failed to triangulate weather data.";
    }
}

ipcMain.handle('acquire-tactical-forecast', async () => {
    return await getTacticalForecast();
}); 

// ⚡ NEXUS SENSOR: TECH & DEVELOPER INTELLIGENCE SCRAPER
ipcMain.handle('scan-tech-intelligence', async (event, { category }) => {
    try {
        console.log(`[OSINT] Deploying Intelligence Scraper for target: ${category}`);
        let url = '';
        let sourceName = '';

        switch(category?.toLowerCase()) {
            case 'google':
            case 'api':
                url = 'https://developers.googleblog.com/feeds/posts/default?alt=rss';
                sourceName = 'Google Developers';
                break;
            case 'security':
            case 'cybersecurity':
                url = 'https://feeds.feedburner.com/TheHackersNews';
                sourceName = 'The Hacker News';
                break;
            case 'react':
            case 'frontend':
                url = 'https://dev.to/feed/tag/react';
                sourceName = 'React Developer Community';
                break;
            default:
                url = 'https://feeds.feedburner.com/TheHackersNews';
                sourceName = 'Cybersecurity Intel';
        }

        const response = await fetch(url);
        if (!response.ok) throw new Error("Data stream unreachable.");
        
        const xml = await response.text();
        const items = xml.split(/<item>|<entry>/i);
        items.shift(); 

        let newsData = [];
        
        for (let i = 0; i < Math.min(3, items.length); i++) {
            const block = items[i];
            let titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            let title = titleMatch ? titleMatch[1] : 'Unknown Intel';
            title = title.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').trim();
            newsData.push(`Headline: ${title}`);
        }

        if (newsData.length === 0) return `No recent intelligence found on ${sourceName}.`;
        
        const finalReport = `Latest intelligence gathered from ${sourceName}: ${newsData.join(' | ')}.`;
        console.log(`[OSINT] Extraction Complete: Gathered ${newsData.length} headlines.`);
        
        return finalReport;

    } catch (error) {
        console.error("[OSINT_ERROR]", error);
        return "Failed to acquire developer intelligence due to a network fracture.";
    }
});

// ⚡ NEXUS PROTOCOL: WORLD NEXUS SWARM BROKER (V3 - Precision Geocoding)
const worldDataCache = new Map();

ipcMain.handle('nexus-fetch-world-data', async (event, { filter, targetLat, targetLng }) => {
    try {
        let centerLat = 0, centerLng = 0, centerCity = "Global Hub", country = "";
        const isCustomTarget = targetLat !== undefined && targetLat !== null;

        if (isCustomTarget) {
            centerLat = targetLat;
            centerLng = targetLng;
            // ⚡ THE FIX: Free Reverse Geocoding to get the exact City and Country of the clicked coordinates
            try {
                const geoUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${centerLat}&lon=${centerLng}&zoom=10&addressdetails=1`;
                const geoRes = await fetch(geoUrl, { headers: { 'User-Agent': 'Nexus_Civic_OS/1.0' } });
                const geoData = await geoRes.json();
                if (geoData && geoData.address) {
                    centerCity = geoData.address.city || geoData.address.town || geoData.address.municipality || geoData.address.county || "Targeted Sector";
                    country = geoData.address.country || "";
                } else {
                    centerCity = `Sector [${centerLat.toFixed(1)}, ${centerLng.toFixed(1)}]`;
                }
            } catch (e) {
                centerCity = `Sector [${centerLat.toFixed(1)}, ${centerLng.toFixed(1)}]`;
            }
        } else {
            // Default IP Triangulation
            try {
                const locResponse = await fetch('http://ip-api.com/json/');
                const locData = await locResponse.json();
                if (locData.status === 'success') {
                    centerLat = locData.lat; centerLng = locData.lon; 
                    centerCity = locData.city; country = locData.country;
                }
            } catch (e) { console.warn("[WORLD_NEXUS] IP Triangulation failed."); }
        }

        // ⚡ THE FIX: Lock the search to "City, Country" (e.g., "Athens, Greece")
        const locationQuery = country ? `${centerCity}, ${country}` : centerCity;
        const cacheKey = locationQuery;
        let allFeedItems = [];

        if (worldDataCache.has(cacheKey) && (Date.now() - worldDataCache.get(cacheKey).timestamp < 300000)) {
            console.log(`[WORLD_NEXUS] Loading fresh data from thermal cache for ${locationQuery}...`);
            allFeedItems = worldDataCache.get(cacheKey).items;
        } else {
            console.log(`[WORLD_NEXUS] Deploying Swarm OSINT for ${locationQuery}...`);
            try {
                // Ghost-Scrape with Country verification
                const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(locationQuery)}+local+news`;
                const response = await fetch(rssUrl);
                const xml = await response.text();
                
                const items = xml.split(/<item>/i).slice(1, 6);
                let headlines = items.map(item => {
                    const titleMatch = item.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
                    return titleMatch ? titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').replace(/<[^>]*>?/gm, '').trim() : '';
                }).join(' | ');

                if (!headlines) headlines = "General infrastructure updates and community events.";

                const prompt = `You are a tactical logistics coordinator for a Civic OS. I will give you local news headlines for ${locationQuery}. 
Do NOT repeat the headlines. You must CONVERT these headlines into 3 actionable tasks for citizens. 
If a headline is about "flooding", create an "AID" signal for "Sandbag Deployment". If a headline is about "new tech", create a "GIG" signal.
Headlines: "${headlines}". 

Respond ONLY with a valid JSON array of exactly 3 objects. No markdown, no backticks, no other text.
CRITICAL: If a phone number is not explicitly mentioned in the text, you MUST output "No contact phone found" for the phone field. Do not invent numbers.
Format required: [{"type": "AID|GIG|BOUNTY", "title": "Actionable Task Name", "reward": "Reward Type", "contactName": "Name", "phone": "Number or 'No contact phone found'", "address": "Short Location"}]`;

                const swarmResponse = await fetch('http://127.0.0.1:11434/api/generate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: 'gemma2:2b', prompt: prompt, stream: false })
                });

                const swarmData = await swarmResponse.json();
                let rawJson = swarmData.response.replace(/```json/g, '').replace(/```/g, '').trim();
                
                const startIdx = rawJson.indexOf('[');
                const endIdx = rawJson.lastIndexOf(']');
                
                if (startIdx !== -1 && endIdx !== -1) {
                    const parsed = JSON.parse(rawJson.substring(startIdx, endIdx + 1));
                    
                    allFeedItems = parsed.map((item, index) => {
                        const offsets = [ [0.02, 0.02], [-0.01, 0.015], [0.04, -0.03], [-0.03, -0.02] ];
                        const off = offsets[index % 4];
                        
                        let safePhone = item.phone || 'No contact phone found';
                        if (safePhone.includes('555') || safePhone === '') safePhone = 'No contact phone found';

                        return {
                            id: Date.now() + index,
                            type: item.type === 'AID' || item.type === 'BOUNTY' ? item.type : 'GIG',
                            title: item.title || 'Unknown Signal',
                            location: `${centerCity} Sector ${index + 1}`,
                            reward: item.reward || 'Volunteer',
                            icon: item.type === 'BOUNTY' ? 'Briefcase' : (item.type === 'AID' ? 'AlertTriangle' : 'Zap'),
                            color: item.type === 'BOUNTY' ? 'text-green-500' : (item.type === 'AID' ? 'text-amber-500' : 'text-blue-500'),
                            lat: centerLat + off[0],
                            lng: centerLng + off[1],
                            contactName: item.contactName || 'Civic Coordinator',
                            phone: safePhone,
                            address: item.address || 'Location pending broadcast',
                            url: `https://google.com/search?q=${encodeURIComponent(locationQuery + ' ' + item.title)}`
                        };
                    });
                    
                    worldDataCache.set(cacheKey, { timestamp: Date.now(), items: allFeedItems });
                    console.log(`[SWARM_ENGINE] Gemma drone successfully synthesized ${allFeedItems.length} actionable signals for ${locationQuery}.`);
                } else {
                    throw new Error("Swarm failed to output valid JSON framework.");
                }
            } catch (err) {
                console.warn("[SWARM_ENGINE] Drone hallucination or network error. Injecting fail-safe grid data.", err.message);
                allFeedItems = [
                    { id: 101, type: 'AID', title: 'Emergency Infrastructure Review', location: `${centerCity} Primary`, reward: 'Volunteer', icon: 'AlertTriangle', color: 'text-amber-500', lat: centerLat + 0.02, lng: centerLng + 0.02, contactName: 'Grid Control', phone: 'No contact phone found', address: 'Central Command', url: `https://google.com/search?q=${encodeURIComponent(locationQuery)}` }
                ];
            }
        }

        let filteredFeed = allFeedItems;
        if (filter !== 'ALL') {
            if (filter === 'BOUNTIES') filteredFeed = allFeedItems.filter(item => item.type === 'BOUNTY');
            if (filter === 'CIVIC AID') filteredFeed = allFeedItems.filter(item => item.type === 'AID');
            if (filter === 'GIGS') filteredFeed = allFeedItems.filter(item => item.type === 'GIG');
        }

        const nodesMap = new Map();
        filteredFeed.forEach(item => {
            const nodeId = `node_${item.lat}_${item.lng}`;
            if (!nodesMap.has(nodeId)) {
                nodesMap.set(nodeId, {
                    id: nodeId, lat: item.lat, lng: item.lng, title: `${item.location} Hub`, description: `Active Signals: 1`, signals: [item]
                });
            } else {
                const existing = nodesMap.get(nodeId);
                existing.signals.push(item);
                existing.description = `Active Signals: ${existing.signals.length}`;
            }
        });

        if (!nodesMap.has(`base_${centerCity}`)) {
            nodesMap.set(`base_${centerCity}`, { id: `base_${centerCity}`, lat: centerLat, lng: centerLng, title: `${centerCity} Command`, description: 'Primary Node Online' });
        }

        return { success: true, feed: filteredFeed, nodes: Array.from(nodesMap.values()), centerConfig: { lat: centerLat, lng: centerLng, city: centerCity } };

    } catch (error) {
        console.error("[WORLD_NEXUS_ERROR]", error);
        return { success: false, error: error.message };
    }
});

app.whenReady().then(async () => {
    // ⚡ AGGRESSIVE CACHE BUSTER
    // Forces the Chromium engine to drop old assets and load the fresh React build
    await session.defaultSession.clearCache();
    console.log('[SYSTEM] Chromium visual cache purged. Loading fresh UI payload.');

    const { globalShortcut } = require('electron');
    globalShortcut.register('F12', () => {
        if (mainWindow) mainWindow.webContents.toggleDevTools();
    });

    setInterval(() => {
        if (global.gc) global.gc();
    }, 300000); 

    // 2. Aggressive Keyboard Shortcuts (Ctrl+D or Ctrl+Shift+I)
    globalShortcut.register('CommandOrControl+D', () => {
        if (mainWindow) mainWindow.webContents.openDevTools({ mode: 'detach' });
    });
    globalShortcut.register('CommandOrControl+Shift+I', () => {
        if (mainWindow) mainWindow.webContents.openDevTools({ mode: 'detach' });
    });

    const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
    if (!fs.existsSync(vaultPath)) {
        fs.mkdirSync(vaultPath, { recursive: true });
        setTimeout(() => {
            if (mainWindow) mainWindow.webContents.send('trigger-speak', "Attention. I have established a secure local directory named Nexus AI Saves within your Documents folder.");
        }, 30000);
    }

    ipcMain.handle('init-semantic-memory', async (event, apiKey) => {
        memoryCore.init(apiKey);
        return true;
    });
    
    ipcMain.handle('store-semantic-memory', async (event, { concept, apiKey }) => await memoryCore.remember(concept, apiKey));
    ipcMain.handle('search-semantic-memory', async (event, { query, apiKey }) => await memoryCore.searchSemanticMemory(query, apiKey));

    ipcMain.handle('capture-screen', async (event, { appName, displayTarget, saveToArmory }) => {
        try {
            const sources = await desktopCapturer.getSources({ 
                types: ['window', 'screen'], 
                thumbnailSize: { width: 1920, height: 1080 } 
            });
            
            let targetSource = null;

            if (appName) {
                targetSource = sources.find(s => s.id.startsWith('window') && s.name.toLowerCase().includes(appName.toLowerCase()));
            }
            
            if (!targetSource) {
                const screenSources = sources.filter(s => s.id.startsWith('screen'));
                targetSource = screenSources[0]; 

                if (displayTarget) {
                    const targetStr = displayTarget.toLowerCase();
                    if (targetStr.includes('2') || targetStr.includes('right')) {
                        targetSource = screenSources.length > 1 ? screenSources[1] : screenSources[0];
                    } 
                    else if (targetStr.includes('3') || targetStr.includes('left')) {
                        targetSource = screenSources.length > 2 ? screenSources[2] : screenSources[0];
                    }
                }
            }
            
            if (!targetSource) return null;

            const imageBuffer = targetSource.thumbnail.toPNG();

            if (saveToArmory) {
                const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
                if (!fs.existsSync(socialAssetsDir)) {
                    fs.mkdirSync(socialAssetsDir, { recursive: true });
                }

                const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                const filename = `Capture_${timestamp}.png`;
                const filepath = path.join(socialAssetsDir, filename);
                
                fs.writeFileSync(filepath, imageBuffer);
                console.log(`[MEDIA_ENGINE] High-res capture secured in Armory: ${filename}`);
                
                return { success: true, filename: filename, base64: imageBuffer.toString('base64') };
            }
            
            return { success: true, base64: imageBuffer.toString('base64') };

        } catch (error) { 
            console.error("[CAPTURE_ERROR]", error);
            return { success: false, error: error.message }; 
        }
    });

ipcMain.handle('generate-promotional-video', async (event, { app_name, caption_text, platform }) => {
    const fs = require('fs');
    const path = require('path');
    const ffmpeg = require('fluent-ffmpeg');
    const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');

    ffmpeg.setFfmpegPath(ffmpegInstaller.path);

    try {
        console.log(`[MEDIA_ENGINE] Initiating Video Assembly Pipeline (Google TTS Fallback)...`);

        const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
        if (!fs.existsSync(socialAssetsDir)) {
            fs.mkdirSync(socialAssetsDir, { recursive: true });
        }

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        
        console.log(`[MEDIA_ENGINE] Capturing physical screen state...`);
        const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 1920, height: 1080 } });
        let targetSource = null;

        if (app_name) {
            targetSource = sources.find(s => s.id.startsWith('window') && s.name.toLowerCase().includes(app_name.toLowerCase()));
        }
        if (!targetSource) {
            const screenSources = sources.filter(s => s.id.startsWith('screen'));
            targetSource = screenSources[0];
        }

        if (!targetSource) throw new Error("Failed to acquire screen source.");

        const imageBuffer = targetSource.thumbnail.toPNG();
        const imageFilename = `Capture_${timestamp}.png`;
        const imagePath = path.join(socialAssetsDir, imageFilename);
        
        fs.writeFileSync(imagePath, imageBuffer);
        console.log(`[MEDIA_ENGINE] High-res capture secured: ${imageFilename}`);

        console.log(`[MEDIA_ENGINE] Synthesizing vocal track...`);
        
        let spokenText = caption_text
            .replace(/#\w+/g, '') 
            .replace(/(?:https?|ftp):\/\/[\n\S]+/g, '') 
            .replace(/[&<>"']/g, '') 
            .trim();
            
        if (!spokenText || spokenText.length < 2) {
            spokenText = "Here is the latest visual intelligence from the system.";
        }

        const audioPath = path.join(socialAssetsDir, `Voiceover_${timestamp}.mp3`);
        const videoFilename = `Promo_${timestamp}.mp4`;
        const videoPath = path.join(socialAssetsDir, videoFilename);

        const maxLength = 200;
        const textChunks = [];
        let currentChunk = '';
        const words = spokenText.split(' ');

        for (const word of words) {
            if ((currentChunk + word).length > maxLength) {
                textChunks.push(currentChunk.trim());
                currentChunk = '';
            }
            currentChunk += word + ' ';
        }
        if (currentChunk.trim().length > 0) textChunks.push(currentChunk.trim());

        const audioBuffers = [];
        for (const chunk of textChunks) {
            const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=en&total=1&idx=0&textlen=${chunk.length}&tl=en&client=tw-ob`;
            const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            
            if (!response.ok) throw new Error(`TTS fetch failed: ${response.status}`);
            const arrayBuffer = await response.arrayBuffer();
            audioBuffers.push(Buffer.from(arrayBuffer));
        }

        const finalAudioBuffer = Buffer.concat(audioBuffers);
        fs.writeFileSync(audioPath, finalAudioBuffer);

        console.log(`[MEDIA_ENGINE] Vocal track secured. Engaging FFmpeg Stitcher...`);

        await new Promise((resolve, reject) => {
            ffmpeg()
                .input(imagePath)
                .loop() 
                .input(audioPath)
                .outputOptions([
                    '-c:v libx264',      
                    '-preset fast',      
                    '-c:a aac',          
                    '-b:a 192k',         
                    '-ar 44100',         
                    '-vf scale=trunc(iw/2)*2:trunc(ih/2)*2',
                    '-filter:a atempo=1.15',
                    '-pix_fmt yuv420p',  
                    '-shortest'          
                ])
                .save(videoPath)
                .on('end', () => resolve())
                .on('error', (err) => {
                    console.error("[FFMPEG_CRASH_DUMP]", err);
                    reject(err);
                });
        });

        console.log(`[MEDIA_ENGINE] Video Assembly Complete: ${videoFilename}`);

        if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);

        const vaultDir = app.isPackaged ? app.getPath('userData') : path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault');
        const queueFile = path.join(vaultDir, 'approval_queue.json');
        let queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')) : [];

        const newPost = {
            id: `post_${Date.now()}`,
            platform: platform || 'youtube',
            drafted_text: caption_text,
            media_path: videoPath,
            status: 'AWAITING_DIRECTOR_APPROVAL',
            timestamp: new Date().toISOString()
        };
        queue.push(newPost);
        fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

        console.log(`[AIRLOCK] Rendered MP4 queued successfully.`);

        return { success: true, filename: videoFilename, message: "Video generated and queued." };

    } catch (error) {
        console.error("[MEDIA_ENGINE_ERROR]", error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('get-primary-screen-id', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    return sources[0].id;
});

ipcMain.handle('save-live-video', async (event, { buffer, caption_text, platform }) => {
    const fs = require('fs');
    const path = require('path');
    const ffmpeg = require('fluent-ffmpeg');
    const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
    ffmpeg.setFfmpegPath(ffmpegInstaller.path);

    try {
        console.log('[MEDIA_ENGINE] Intercepted Live WebM Buffer from React UI...');
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const socialAssetsDir = path.join(app.getAppPath(), 'SOCIAL_MEDIA_ASSETS');
        if (!fs.existsSync(socialAssetsDir)) fs.mkdirSync(socialAssetsDir, { recursive: true });

        const webmPath = path.join(socialAssetsDir, `LivePromo_${timestamp}.webm`);
        fs.writeFileSync(webmPath, Buffer.from(buffer));

        const mp4Filename = `LivePromo_${timestamp}.mp4`;
        const mp4Path = path.join(socialAssetsDir, mp4Filename);

        console.log('[MEDIA_ENGINE] Transcoding Live Video to Universal MP4...');
        await new Promise((resolve, reject) => {
            ffmpeg(webmPath)
                .outputOptions([
                    '-c:v libx264', 
                    '-preset fast', 
                    '-c:a aac', 
                    '-b:a 192k', 
                    '-pix_fmt yuv420p'
                ])
                .save(mp4Path)
                .on('end', () => resolve())
                .on('error', (err) => reject(err));
        });

        if (fs.existsSync(webmPath)) fs.unlinkSync(webmPath);

        const vaultDir = app.isPackaged ? app.getPath('userData') : path.join(app.getPath('appData'), 'Nexus_AI_Dev_Vault');
        const queueFile = path.join(vaultDir, 'approval_queue.json');
        let queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')) : [];

        const newPost = {
            id: `post_${Date.now()}`,
            platform: platform || 'youtube',
            drafted_text: caption_text,
            media_path: mp4Path,
            status: 'AWAITING_DIRECTOR_APPROVAL',
            timestamp: new Date().toISOString()
        };
        queue.push(newPost);
        fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));

        console.log('[AIRLOCK] Holy Grail Live Video queued successfully.');
        return { success: true };
    } catch (error) {
        console.error("[LIVE_VIDEO_ERROR]", error);
        return { success: false, error: error.message };
    }
});

    createWindow();

function startLocalNeuralTunnel(mainWindowReference) {
    let port = 8080;
    const maxPort = 8090;

    function attemptListen(currentPort) {
        if (currentPort > maxPort) {
            console.error(`[NEURAL_TUNNEL_ERROR] Could not find an open port between 8080 and ${maxPort}. Local Tunnel aborted.`);
            return;
        }

        const wss = new WebSocket.Server({ port: currentPort });

        wss.on('listening', () => {
            console.log(`[NEURAL_TUNNEL] Established secure uplink on Port ${currentPort}`);
        });

        wss.on('error', (err) => {
            if (err.code === 'EADDRINUSE') {
                console.warn(`[NEURAL_TUNNEL] Port ${currentPort} is blocked. Attempting failover to ${currentPort + 1}...`);
                attemptListen(currentPort + 1); 
            } else {
                console.error(`[NEURAL_TUNNEL_FATAL]`, err);
                wss.close();
            }
        });

        wss.on('connection', (ws) => {
            ws.on('message', (message) => {
                if (mainWindowReference) mainWindowReference.webContents.send('mobile-command', message.toString());
            });
            ws.on('close', () => { ws.terminate(); if (global.gc) global.gc(); });
            ws.on('error', (err) => ws.terminate());
            ws.send(JSON.stringify({ status: 'ACK', message: `PC Mainframe Linked on Port ${currentPort}.` }));
        });
    }

    attemptListen(port);
}

    startLocalNeuralTunnel(mainWindow); 

}); 

app.on('window-all-closed', () => {
    sentinel.stop(); 
    if (process.platform !== 'darwin') app.quit();
});