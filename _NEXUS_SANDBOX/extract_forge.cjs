const { execSync } = require('child_process');
const runExtraction = require('C:/Projects/Nexus_AI/scripts/scaffold_supabase.cjs');

try {
  runExtraction('ActiveForgeApp', 'https://zujpspgjnalppklnlmua.supabase.co', 'sb_publishable_363SzmLKXKfLzMrvKHEf1w_w24ZPZUS', 'C:/Projects/Nexus_AI/_NEXUS_SANDBOX/ACTIVE_FORGE_UI.jsx');
  console.log('Successfully drafted active Forge app extraction.');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}