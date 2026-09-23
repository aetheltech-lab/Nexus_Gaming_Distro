<!DOCTYPE html>
<html lang="en" class="h-full">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Design Token Sync</title>
    <!-- Tailwind CSS CDN -->
    <script src="https://cdn.tailwindcss.com"></script>
    <!-- Lucide Icons -->
    <script src="https://unpkg.com/lucide@latest"></script>
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    colors: {
                        brand: {
                            50: '#fef2f2',
                            100: '#fee2e2',
                            500: '#ef4444',
                            600: '#dc2626',
                            700: '#b91c1c',
                            900: '#7f1d1d',
                        }
                    }
                }
            }
        }
    </script>
</head>
<body class="h-full bg-red-600 text-white font-sans antialiased selection:bg-white selection:text-red-600">
    <div id="app" class="min-h-full flex flex-col">
        <!-- Top Navigation -->
        <header class="border-b border-red-500/40 bg-red-700/50 backdrop-blur-md sticky top-0 z-50">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
                <div class="flex items-center space-x-3">
                    <div class="p-2 bg-white/10 rounded-xl border border-white/20 shadow-inner">
                        <i data-lucide="zap" class="w-6 h-6 text-white"></i>
                    </div>
                    <div>
                        <h1 class="font-bold text-lg tracking-tight text-white flex items-center gap-2">
                            Design Token Sync
                            <span class="text-xs font-semibold px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/30">v2.4</span>
                        </h1>
                        <p class="text-xs text-red-100">Enterprise Design System Pipeline</p>
                    </div>
                </div>

                <div class="flex items-center space-x-3">
                    <button onclick="syncTokens()" class="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-white text-red-600 font-medium text-sm shadow-sm hover:bg-red-50 transition-all transform active:scale-95">
                        <i data-lucide="refresh-cw" class="w-4 h-4" id="sync-icon"></i>
                        <span>Sync Tokens</span>
                    </button>
                    <div class="h-6 w-px bg-white/20"></div>
                    <button onclick="openSettings()" class="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-white">
                        <i data-lucide="settings" class="w-5 h-5"></i>
                    </button>
                </div>
            </div>
        </header>

        <!-- Main Workspace -->
        <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <!-- Grid Layout -->
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <!-- Left Panel: Token Sources -->
                <div class="space-y-6">
                    <div class="bg-red-700/60 rounded-2xl p-6 border border-red-500/40 shadow-xl backdrop-blur-sm">
                        <div class="flex items-center justify-between mb-4">
                            <h2 class="text-sm font-semibold uppercase tracking-wider text-red-200 flex items-center gap-2">
                                <i data-lucide="file-text" class="w-4 h-4"></i> Token Sources
                            </h2>
                            <span class="text-xs text-red-200 bg-white/10 px-2 py-1 rounded-md">3 Connected</span>
                        </div>
                        <div class="space-y-3">
                            <div class="p-4 rounded-xl bg-red-800/40 border border-red-500/30 flex items-center justify-between">
                                <div class="flex items-center space-x-3">
                                    <div class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></div>
                                    <div>
                                        <p class="text-sm font-medium text-white">Figma Variables API</p>
                                        <p class="text-xs text-red-200">Last synced 2m ago</p>
                                    </div>
                                </div>
                                <i data-lucide="chevron-right" class="w-4 h-4 text-red-300"></i>
                            </div>

                            <div class="p-4 rounded-xl bg-red-800/40 border border-red-500/30 flex items-center justify-between">
                                <div class="flex items-center space-x-3">
                                    <div class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></div>
                                    <div>
                                        <p class="text-sm font-medium text-white">GitHub Repository</p>
                                        <p class="text-xs text-red-200">tokens/global.json</p>
                                    </div>
                                </div>
                                <i data-lucide="chevron-right" class="w-4 h-4 text-red-300"></i>
                            </div>

                            <div class="p-4 rounded-xl bg-red-800/40 border border-red-500/30 flex items-center justify-between">
                                <div class="flex items-center space-x-3">
                                    <div class="w-2.5 h-2.5 rounded-full bg-amber-400"></div>
                                    <div>
                                        <p class="text-sm font-medium text-white">Style Dictionary</p>
                                        <p class="text-xs text-red-200">Pending review</p>
                                    </div>
                                </div>
                                <i data-lucide="chevron-right" class="w-4 h-4 text-red-300"></i>
                            </div>
                        </div>
                        <button onclick="addSource()" class="w-full mt-4 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-sm font-medium text-white flex items-center justify-center gap-2 transition-all">
                            <i data-lucide="plus" class="w-4 h-4"></i> Add Token Source
                        </button>
                    </div>

                    <!-- Quick Stats -->
                    <div class="bg-red-700/60 rounded-2xl p-6 border border-red-500/40 shadow-xl backdrop-blur-sm">
                        <h2 class="text-sm font-semibold uppercase tracking-wider text-red-200 mb-4">Pipeline Status</h2>
                        <div class="grid grid-cols-2 gap-4">
                            <div class="p-4 bg-red-800/40 rounded-xl border border-red-500/30">
                                <p class="text-xs text-red-200">Active Tokens</p>
                                <p class="text-2xl font-bold text-white mt-1">1,248</p>
                            </div>
                            <div class="p-4 bg-red-800/40 rounded-xl border border-red-500/30">
                                <p class="text-xs text-red-200">Targets</p>
                                <p class="text-2xl font-bold text-white mt-1">12</p>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Right/Main Panel: Live Token Editor & Console -->
                <div class="lg:col-span-2 space-y-6">
                    <div class="bg-red-700/60 rounded-2xl border border-red-500/40 shadow-xl backdrop-blur-sm overflow-hidden flex flex-col h-[520px]">
                        <div class="px-6 py-4 border-b border-red-500/40 flex items-center justify-between bg-red-800/30">
                            <div class="flex items-center space-x-2">
                                <div class="w-3 h-3 rounded-full bg-red-500"></div>
                                <div class="w-3 h-3 rounded-full bg-yellow-500"></div>
                                <div class="w-3 h-3 rounded-full bg-green-500"></div>
                                <span class="ml-2 text-xs font-mono text-red-200">tokens.config.json</span>
                            </div>
                            <div class="flex items-center space-x-2">
                                <button onclick="copyCode()" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white flex items-center gap-1.5 transition-colors">
                                    <i data-lucide="check" class="w-3.5 h-3.5"></i> Copy Output
                                </button>
                            </div>
                        </div>
                        <div class="flex-1 p-6 font-mono text-sm overflow-y-auto bg-red-950/45 text-red-100">
                            <pre id="code-output"><code>{
  "version": "2.4.0",
  "name": "Design Token Sync",
  "tokens": {
    "color": {
      "primary": { "value": "#ef4444", "type": "color" },
      "surface": { "value": "#7f1d1d", "type": "color" }
    },
    "spacing": {
      "base": { "value": "4px", "type": "dimension" },
      "lg": { "value": "16px", "type": "dimension" }
    },
    "typography": {
      "fontFamily": { "value": "Inter, sans-serif", "type": "fontFamily" }
    }
  },
  "transforms": ["name/cti/camel", "time/seconds", "color/css"]
}</code></pre>
                        </div>
                        <div class="px-6 py-3 bg-red-800/30 border-t border-red-500/40 flex items-center justify-between text-xs text-red-200">
                            <span class="flex items-center gap-2">
                                <span class="w-2 h-2 rounded-full bg-emerald-400"></span> Ready for export
                            </span>
                            <span>UTF-8 • JSON</span>
                        </div>
                    </div>
                </div>
            </div>
        </main>
    </div>

    <!-- Script Execution -->
    <script>
        // Initialize Lucide Icons
        lucide.createIcons();

        // Local Storage Persistence wrapper as required / referenced
        const getStoredCode = () => {
            try {
                return localStorage.getItem("nexus_forge_code") || "";
            } catch (e) {
                return "";
            }
        };

        function syncTokens() {
            const syncIcon = document.getElementById('sync-icon');
            syncIcon.classList.add('animate-spin');
            
            setTimeout(() => {
                syncIcon.classList.remove('animate-spin');
                // Optional UI feedback
                showToast("Design tokens successfully synchronized!");
            }, 1000);
        }

        function addSource() {
            alert("Configure a new token source (Figma, GitHub, or Style Dictionary webhook).");
        }

        function openSettings() {
            alert("Settings dashboard: Manage export pipelines, webhooks, and team access credentials.");
        }

        function copyCode() {
            const codeText = document.getElementById('code-output').innerText;
            navigator.clipboard.writeText(codeText).then(() => {
                showToast("Token configurations copied to clipboard!");
            });
        }

        function showToast(message) {
            const toast = document.createElement('div');
            toast.className = 'fixed bottom-6 right-6 bg-white text-red-600 px-4 py-3 rounded-xl shadow-2xl font-medium text-sm flex items-center gap-2 border border-red-100 z-50 transform translate-y-2 opacity-0 transition-all duration-300';
            toast.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check"><path d="M20 6 9 17l-5-5"/></svg><span>${message}</span>`;
            document.body.appendChild(toast);
            
            setTimeout(() => {
                toast.classList.remove('translate-y-2', 'opacity-0');
            }, 10);

            setTimeout(() => {
                toast.classList.add('translate-y-2', 'opacity-0');
                setTimeout(() => toast.remove(), 300);
            }, 3000);
        }
    </script>
</body>
</html>