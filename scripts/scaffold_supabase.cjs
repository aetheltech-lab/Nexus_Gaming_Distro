const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ⚡ NEXUS ZERO-FRICTION SUPABASE SCAFFOLDER
async function scaffoldSupabaseApp(projectName, supabaseUrl, supabaseAnonKey, uiCode) {
    const safeName = path.basename(String(projectName || 'NexusApp')).replace(/[^A-Za-z0-9_-]/g, '');
    if (!safeName) throw new Error('Invalid project name.');
    const workspaceRoot = process.env.NEXUS_PROJECTS_ROOT || path.join(os.homedir(), 'Documents', 'Nexus_Workspace');
    const targetDir = path.resolve(workspaceRoot, safeName);

    console.log(`[NEXUS] Initiating Supabase Scaffolding for: ${safeName}`);

    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }
    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execFileSync(npxBin, ['--yes', 'create-vite@latest', '.', '--template', 'react'], { cwd: targetDir, stdio: 'inherit' });

    console.log(`[NEXUS] Installing core dependencies and @supabase/supabase-js...`);
    execFileSync(npmBin, ['install'], { cwd: targetDir, stdio: 'inherit' });
    execFileSync(npmBin, ['install', '@supabase/supabase-js', 'lucide-react'], { cwd: targetDir, stdio: 'inherit' });
    execFileSync(npmBin, ['install', '-D', 'tailwindcss', 'postcss', 'autoprefixer'], { cwd: targetDir, stdio: 'inherit' });

    // 3. Configure Tailwind and PostCSS manually (Bypassing npx)
    const postcssConfig = `
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}`;
    fs.writeFileSync(path.join(targetDir, 'postcss.config.js'), postcssConfig);

    const tailwindConfig = `
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: { extend: {} },
  plugins: [],
}`;
    fs.writeFileSync(path.join(targetDir, 'tailwind.config.js'), tailwindConfig);

    const indexCss = `
@tailwind base;
@tailwind components;
@tailwind utilities;
body { background-color: #000; color: #fff; }`;
    fs.writeFileSync(path.join(targetDir, 'src', 'index.css'), indexCss);

    // 4. Inject the Supabase Client Engine
    const supabaseClientCode = `import { createClient } from '@supabase/supabase-js';

const supabaseUrl = ${JSON.stringify(String(supabaseUrl || ''))};
const supabaseAnonKey = ${JSON.stringify(String(supabaseAnonKey || ''))};

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
`;
    fs.writeFileSync(path.join(targetDir, 'src', 'supabaseClient.js'), supabaseClientCode);

    // 5. Inject the UI Code from the Canvas
    fs.writeFileSync(path.join(targetDir, 'src', 'App.jsx'), uiCode);

    console.log(`[NEXUS] Scaffolding complete. App is fully weaponized and ready for deployment.`);
}

// ⚡ Allow CLI Execution by Jarvis
if (require.main === module) {
    const args = process.argv.slice(2);
    const [name, url, key, uiPath] = args;
    const uiCode = fs.readFileSync(uiPath, 'utf8');
    scaffoldSupabaseApp(name, url, key, uiCode);
}

module.exports = { scaffoldSupabaseApp };