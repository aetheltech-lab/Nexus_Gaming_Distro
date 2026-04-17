const { app, BrowserWindow, ipcMain, screen, session, shell, clipboard, desktopCapturer } = require('electron');
const { spawn, exec } = require('child_process');
const path = require('path');
const os = require('os');
const { keyboard, Key, mouse, Point } = require('@nut-tree-fork/nut-js');
const ExcelJS = require('exceljs');

// Optional: Speed up the typing delay
keyboard.config.autoDelayMs = 10;

let mainWindow;
let visionWindow = null; // ⚡ THE NEW RAINMETER WINDOW
let terminalWindow = null; // ⚡ THE NEW TERMINAL WINDOW
let pythonEars = null;
let isSystemSpeaking = false; // ⚡ THE MUZZLE FLAG

/**
 * ⚡ NEURAL BRIDGE: IGNITE PYTHON EARS
 */
function igniteEars() {
    console.log("[SYSTEM] Igniting Python Ears...");
    if (pythonEars) pythonEars.kill();

    // ⚡ THE ASAR BYPASS: Check if packaged, route to resources folder
    const baseDir = app.isPackaged ? process.resourcesPath : __dirname;
    const scriptPath = path.join(baseDir, 'ears.py');

    // ⚡ PATH ARMOR: Wrapping scriptPath in quotes to survive directory spaces
    pythonEars = spawn('python', ['-u', `"${scriptPath}"`], {
        cwd: baseDir, 
        shell: true 
    });

    pythonEars.stdout.on('data', (data) => {
        // ⚡ INSTANT INTERCEPT: If the AI is talking, drop all incoming audio packets
        if (isSystemSpeaking) return;

        const raw = data.toString().trim();
        if (!raw) return;

        // Terminal Debugging
        if (raw.includes('VOICE:')) {
            const lines = raw.split('\n');
            lines.forEach(line => {
                if (line.startsWith('VOICE:')) {
                    const text = line.replace('VOICE:', '').trim();
                    
                    // Filter out the hardware ready signal from React processing
                    if (text === "system ready") return;

                    // Double-check flag before relaying to prevent "ghost" triggers
                    if (!isSystemSpeaking) {
                        console.log(`[EARS] Captured: "${text}"`);
                        if (mainWindow) {
                            mainWindow.webContents.send('voice-command', text);
                        }
                    }
                }
            });
        } else {
            console.log(`[PYTHON] ${raw}`);
        }
    });

    pythonEars.stderr.on('data', (data) => {
        const err = data.toString();
        if (!err.includes("Input Device")) {
            console.error(`[PYTHON_ERROR]: ${err}`);
        }
    });
}

/**
 * ⚡ VISION WINDOW (THE RAINMETER SKIN)
 */
function createVisionWindow() {
    if (visionWindow) {
        visionWindow.focus();
        return;
    }

    // ⚡ GRAB HARDWARE DISPLAY BOUNDS
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width } = primaryDisplay.bounds;

    visionWindow = new BrowserWindow({
        x: width - 520,  // ⚡ SPAWN IN TOP RIGHT CORNER (500px width + 20px margin)
        y: 80,           // ⚡ 80px from the top of the monitor
        width: 500, 
        height: 300,
        transparent: true, 
        frame: false, 
        alwaysOnTop: true, 
        hasShadow: false,
        webPreferences: { 
            nodeIntegration: true, 
            contextIsolation: false 
        }
    });

    // ⚡ THE SPLIT BRAIN
    if (app.isPackaged) {
        visionWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'vision' });
    } else {
        visionWindow.loadURL('http://localhost:5173/#vision');
    }

    visionWindow.on('closed', () => {
        visionWindow = null;
    });
}

/**
 * ⚡ TERMINAL WINDOW (THE CODING ENGINE)
 */
function createTerminalWindow() {
    if (terminalWindow) {
        terminalWindow.focus();
        return;
    }

    // ⚡ GRAB HARDWARE DISPLAY BOUNDS
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    terminalWindow = new BrowserWindow({
        x: (width / 2) - 400,  // Spawn roughly in the center (800px width / 2)
        y: (height / 2) - 300, // Spawn roughly in the center (600px height / 2)
        width: 800, 
        height: 600,
        transparent: true, 
        frame: false, 
        alwaysOnTop: true, 
        hasShadow: false,
        webPreferences: { 
            nodeIntegration: true, 
            contextIsolation: false 
        }
    });

    // ⚡ THE SPLIT BRAIN
    if (app.isPackaged) {
        terminalWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'terminal' });
    } else {
        terminalWindow.loadURL('http://localhost:5173/#terminal');
    }

    terminalWindow.on('closed', () => {
        terminalWindow = null;
    });
}

/**
 * ⚡ PRIMARY WINDOW INTERFACE
 */
function createWindow() {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    mainWindow = new BrowserWindow({
        x: primaryDisplay.bounds.x,
        y: primaryDisplay.bounds.y,
        width: width, 
        height: height,
        transparent: true, 
        frame: false, 
        alwaysOnTop: true, 
        hasShadow: false,
        webPreferences: { 
            nodeIntegration: true, 
            contextIsolation: false 
        }
    });

    // Camera/Microphone Permissions
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        if (permission === 'media' || permission === 'audioCapture') return callback(true);
        callback(false);
    });

    // ⚡ THE PRODUCTION LOAD BYPASS
    if (app.isPackaged) {
        mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
    } else {
        mainWindow.loadURL('http://localhost:5173');
    }

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        setTimeout(igniteEars, 2000);
    });

    // ⚡ INTER-PROCESS COMMUNICATION (IPC)
    ipcMain.on('jarvis-speak-status', (event, status) => {
        if (status === 'SPEAKING') {
            isSystemSpeaking = true;
            console.log(`[MUZZLE] Engaged: Dropping all input.`);
        } else if (status === 'LISTENING') {
            setTimeout(() => {
                isSystemSpeaking = false;
                console.log(`[MUZZLE] Disengaged: Listening active.`);
            }, 300);
        }
    });

    // ⚡ NEW: Toggle Vision Window
    ipcMain.on('toggle-vision', () => {
        if (visionWindow) {
            visionWindow.close();
        } else {
            createVisionWindow();
        }
    });

    // ⚡ NEW: Toggle Terminal Window
    ipcMain.on('toggle-terminal', () => {
        if (terminalWindow) {
            terminalWindow.close();
        } else {
            createTerminalWindow();
        }
    });

    // ⚡ OS-LEVEL AUTO-LAUNCH PROTOCOL
    ipcMain.on('toggle-auto-launch', (event, enable) => {
        console.log(`[SYSTEM] Auto-Launch set to: ${enable}`);
        // This tells Windows to add or remove Nexus from the Startup Apps registry
        app.setLoginItemSettings({
            openAtLogin: enable,
            path: app.getPath('exe') // Ensures it targets your final compiled .exe file
        });
    });

    // ⚡ NEW: Forward speech from Vision Window to Main Window Context
    ipcMain.on('vision-speak', (event, text) => {
        if (mainWindow) mainWindow.webContents.send('trigger-speak', text);
    });

    ipcMain.on('pc-control', (event, action) => {
        console.log(`[SYSTEM] Executing Hardware Action: ${action}`);
        switch(action) {
            case 'LOCK':
                try {
                    console.log("[SYSTEM] Initiating Panic Lock...");
                    exec('rundll32.exe user32.dll,LockWorkStation');
                } catch (e) {
                    console.error("[LOCK_ERROR]", e);
                }
                break;
            case 'REBOOT':
                exec('shutdown /r /t 0');
                break;
            case 'OFF':
                exec('shutdown /s /t 0');
                break;
            case 'SLEEP':
                exec('powershell.exe -ExecutionPolicy Bypass -Command "Add-Type -Assembly System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)"');
                break;
            case 'MEDIA_TOGGLE':
                exec('powershell.exe -ExecutionPolicy Bypass -Command "$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys([char]179)"');
                break;
            case 'BOOST':
                try {
                    process.setPriority(os.constants.priority.HIGH_PRIORITY);
                    if (global.gc) global.gc();
                    exec('start /b "" powershell.exe -ExecutionPolicy Bypass -Command "Clear-Variable * -ErrorAction SilentlyContinue"');
                    console.log("[BOOST] Optimization sequence complete.");
                } catch (e) {
                    console.error("[BOOST_ERROR]", e);
                }
                break;
            case 'CLEAN':
                try {
                    console.log("[SYSTEM] Executing System Sanitization...");
                    exec('PowerShell.exe -NoProfile -ExecutionPolicy Bypass -Command Clear-RecycleBin -Confirm:$false');
                    const tempPath = os.tmpdir();
                    exec(`PowerShell.exe -NoProfile -ExecutionPolicy Bypass -Command "Remove-Item -Path '${tempPath}\\*' -Recurse -Force -ErrorAction SilentlyContinue"`);
                    console.log("[SYSTEM] Clean Protocol Complete: Trash and Temp files purged.");
                } catch (e) {
                    console.error("[CLEAN_ERROR]", e);
                }
                break;
            default:
                break;
        }
    });

// ⚡ GEMINI LIVE BRIDGE: MASTER TOOL EXECUTION HANDLER
    ipcMain.on('execute-agent-tool', async (event, { tool, parameters }) => { // ⚡ ADDED 'async' HERE
        console.log(`[AGENT_PROTOCOL] Triggered Tool: ${tool}`, parameters);

        switch(tool) {
            // ⚡ NEW: The Ghost Cursor & Keyboard Actuators
case 'EMULATE_KEYSTROKES':
            try {
                console.log(`[ACTUATOR] Engaging Clipboard Bypass for text: ${parameters.text}`);
                
                // 1. The Delay: Give Windows 1.5 seconds to finish opening any apps and focus the cursor
                await new Promise(resolve => setTimeout(resolve, 1500));
                
                // 2. The Universal Language Bypass: Write directly to the OS Clipboard
                clipboard.writeText(parameters.text);
                
                // 3. The Ghost Actuator: Press Ctrl + V
                await keyboard.pressKey(Key.LeftControl);
                await keyboard.type(Key.V);
                await keyboard.releaseKey(Key.LeftControl);
                
            } catch (error) {
                console.error("[ACTUATOR_ERROR] Keystroke failure:", error);
            }
            break;

            case 'CLICK_UI_ELEMENT':
                try {
                    console.log(`[ACTUATOR] Moving to coordinates X:${parameters.x} Y:${parameters.y}`);
                    await mouse.setPosition(new Point(parameters.x, parameters.y));
                    await mouse.leftClick();
                } catch (error) {
                    console.error("[ACTUATOR_ERROR] Mouse override failure:", error);
                }
                break;
                
            case 'SET_AUDIO':
                let psAudioCommand = '';
                if (parameters.action === 'mute' || parameters.action === 'unmute') {
                    psAudioCommand = `$obj = new-object -com wscript.shell; $obj.SendKeys([char]173)`;
                } else if (parameters.action === 'up') {
                    psAudioCommand = `$obj = new-object -com wscript.shell; $obj.SendKeys([char]175); $obj.SendKeys([char]175)`;
                } else if (parameters.action === 'down') {
                    psAudioCommand = `$obj = new-object -com wscript.shell; $obj.SendKeys([char]174); $obj.SendKeys([char]174)`;
                }
                if (psAudioCommand) exec(`powershell -ExecutionPolicy Bypass -command "${psAudioCommand}"`);
                break;

            case 'SET_DISPLAY':
                if (parameters.level) {
                    const level = Math.min(100, Math.max(0, parseInt(parameters.level)));
                    exec(`powershell -ExecutionPolicy Bypass -command "(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1,${level})"`);
                }
                break;

            case 'TOGGLE_NETWORK':
                if (parameters.target === 'wifi') shell.openExternal('ms-settings:network-wifi');
                if (parameters.target === 'bluetooth') shell.openExternal('ms-settings:bluetooth');
                break;

                // ⚡ NEW: Internal UI Controller
            case 'TOGGLE_NEXUS_UI':
                console.log(`[SYSTEM] Toggling internal UI module: ${parameters.interface_name}`);
                if (parameters.interface_name === 'terminal') {
                    if (terminalWindow) {
                        terminalWindow.close();
                    } else {
                        createTerminalWindow();
                    }
                } else if (parameters.interface_name === 'vision') {
                    if (visionWindow) {
                        visionWindow.close();
                    } else {
                        createVisionWindow();
                    }
                }
                break;

            case 'SEARCH_INTELLIGENCE':
                if (parameters.query) {
                    shell.openExternal(`https://google.com/search?q=${encodeURIComponent(parameters.query)}`);
                }
                break;

            case 'STREAM_MEDIA':
                if (parameters.query) {
                    shell.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(parameters.query)}`);
                }
                break;

            // ⚡ NEW: Media Controller
            case 'CONTROL_MEDIA':
                let mediaKey = '';
                if (parameters.action === 'play_pause') mediaKey = '179';
                if (parameters.action === 'next') mediaKey = '176';
                if (parameters.action === 'previous') mediaKey = '177';
                if (mediaKey) {
                    exec(`powershell -ExecutionPolicy Bypass -Command "$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys([char]${mediaKey})"`);
                }
                break;

            // ⚡ UPGRADED: Global Application Launcher
            case 'OPEN_APPLICATION':
                // Sanitize the input so stray quotes don't break the PowerShell script
                const appName = parameters.app_name.replace(/['"]/g, ''); 
                console.log(`[SYSTEM] Global Search & Launch triggered for: ${appName}`);
                
                // ⚡ THE START MENU BYPASS: 
                // 1. Searches all installed apps. 2. Grabs the first match. 3. Launches via native Shell.
                const openCmd = `$app = Get-StartApps | Where-Object { $_.Name -match '${appName}' } | Select-Object -First 1; if ($app) { explorer.exe "shell:AppsFolder\\$($app.AppID)" } else { Start-Process "${appName}" -ErrorAction SilentlyContinue }`;
                
                exec(`powershell -ExecutionPolicy Bypass -Command "${openCmd}"`);
                break;

            // ⚡ NEW: File Explorer Directory Access
            case 'OPEN_DIRECTORY':
                try {
                    const dirMap = {
                        'documents': app.getPath('documents'),
                        'downloads': app.getPath('downloads'),
                        'pictures': app.getPath('pictures'),
                        'desktop': app.getPath('desktop')
                    };
                    const targetDir = dirMap[parameters.path?.toLowerCase()];
                    if (targetDir) shell.openPath(targetDir);
                } catch (e) {
                    console.error("[AGENT_PROTOCOL] Failed to resolve directory:", e);
                }
                break;

            // ⚡ UPGRADED: Global Terminator Protocol
            case 'CLOSE_APPLICATION':
                const killName = parameters.app_name.replace(/['"]/g, '');
                console.log(`[SYSTEM] Initiating termination sequence for: ${killName}`);
                
                // Wildcards (*) allow Gemini to just say "code" instead of "Visual Studio Code" and still kill it.
                const killCmd = `Get-Process -Name *${killName}* -ErrorAction SilentlyContinue | Stop-Process -Force`;
                exec(`powershell -ExecutionPolicy Bypass -Command "${killCmd}"`);
                break;

            case 'COMPOSE_COMMUNICATION':
                const { email, subject, body } = parameters;
                let mailto = `mailto:${email || ''}?`;
                if (subject) mailto += `subject=${encodeURIComponent(subject)}&`;
                if (body) mailto += `body=${encodeURIComponent(body)}`;
                shell.openExternal(mailto);
                break;

            case 'DISPATCH_MESSAGE':
                const { phone, text } = parameters;
                if (text) {
                    let waUrl = phone 
                        ? `whatsapp://send?phone=${phone}&text=${encodeURIComponent(text)}`
                        : `whatsapp://send?text=${encodeURIComponent(text)}`;
                    shell.openExternal(waUrl);
                }
                break;
                
            default:
                console.warn(`[AGENT_PROTOCOL] Unknown tool requested: ${tool}`);
                break;
        }
    });

    ipcMain.on('execute-shell', (event, targetPath) => {
        console.log(`[SHELL] Attempting to open: ${targetPath}`);
        exec(`start "" "${targetPath}"`, (err) => {
            if (err) console.error(`[SHELL_ERROR]: Failed to open ${targetPath}. Error: ${err.message}`);
        });
    });

    ipcMain.on('app-quit', () => { 
        if (pythonEars) pythonEars.kill(); 
        app.quit(); 
    });

    ipcMain.on('set-ignore-mouse-events', (event, ignore, options) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) win.setIgnoreMouseEvents(ignore, options);
    });
}

// ⚡ THE PRINTING PRESS: Automated Excel Generation
    ipcMain.handle('generate-excel', async (event, { filename, headers, rows }) => {
        try {
            console.log(`[PRINTING_PRESS] Forging Excel document: ${filename}.xlsx`);
            
            const workbook = new ExcelJS.Workbook();
            const sheet = workbook.addWorksheet('Data');

            // 1. Inject Headers
            sheet.addRow(headers);
            
            // 2. Style the Header Row (Bold, Light Gray Background)
            const headerRow = sheet.getRow(1);
            headerRow.font = { bold: true };
            headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };

            // 3. Inject the Data Rows
            rows.forEach(row => sheet.addRow(row));

            // 4. Auto-widen the columns so the text fits nicely
            sheet.columns.forEach(column => { column.width = 25; });

            // 5. Save directly to George's (or your) Desktop
            const desktopPath = app.getPath('desktop');
            const finalPath = path.join(desktopPath, `${filename}.xlsx`);
            
            await workbook.xlsx.writeFile(finalPath);
            console.log(`[PRINTING_PRESS] Document secured at: ${finalPath}`);
            
            // 6. Automatically open the file so the user can see it instantly
            shell.openPath(finalPath);

            return { success: true, path: finalPath };
        } catch (error) {
            console.error("[PRINTING_PRESS_ERROR]", error);
            return { success: false, error: error.message };
        }
    });

// ⚡ APP LIFECYCLE
app.whenReady().then(() => {
    // Auto-Grant Camera & Microphone Permissions to Nexus
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        const allowedPermissions = ['media', 'camera', 'microphone'];
        if (allowedPermissions.includes(permission)) {
            callback(true); // Approve instantly
        } else {
            callback(false); // Deny others
        }
    });

// THE OPTICAL UPLINK: Targeted Window Capture
    ipcMain.handle('capture-screen', async (event, appName) => {
        try {
            console.log(`[OPTICAL_UPLINK] Hunting target: ${appName ? appName : 'Primary Display'}`);
            
            const sources = await desktopCapturer.getSources({ 
                types: ['window', 'screen'], 
                thumbnailSize: { width: 1920, height: 1080 } 
            });
            
            let targetSource = null;

            if (appName) {
                const searchName = appName.toLowerCase();
                targetSource = sources.find(s => 
                    s.id.startsWith('window') && 
                    s.name.toLowerCase().includes(searchName)
                );
            }

            if (!targetSource) {
                targetSource = sources.find(s => s.id.startsWith('screen'));
            }
            
            if (targetSource) {
                console.log(`[OPTICAL_UPLINK] Target Locked: ${targetSource.name}`);
                // ⚡ CRITICAL UPGRADE: Force a JPEG conversion (80% quality) for the video stream
                return targetSource.thumbnail.toJPEG(80).toString('base64');
            } else {
                return null;
            }
        } catch (error) {
            console.error("[OPTICAL_UPLINK_ERROR] Failed to capture target:", error);
            return null;
        }
    });

    createWindow();
}); 

app.on('window-all-closed', () => {
    if (pythonEars) pythonEars.kill();
    if (process.platform !== 'darwin') app.quit();
});