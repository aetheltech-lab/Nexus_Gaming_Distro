const { execSync } = require('child_process');
try {
  const opts = { stdio: 'pipe', shell: true };
  console.log(execSync('npx.cmd --yes create-vite@latest DesignTokenSync --template react', { cwd: 'C:/Projects', ...opts }).toString());
  const appDir = 'C:/Projects/DesignTokenSync';
  console.log(execSync('npm.cmd install', { cwd: appDir, ...opts }).toString());
  console.log(execSync('npm.cmd install -D tailwindcss @tailwindcss/postcss postcss autoprefixer lucide-react', { cwd: appDir, ...opts }).toString());
} catch (e) {
  console.error(e.message);
  process.exit(1);
}