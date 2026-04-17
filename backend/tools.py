import os
import winreg
import subprocess
import requests
from bs4 import BeautifulSoup
from serpapi import GoogleSearch # ⚡ NEW: The Official Google Wrapper

# --- 1. THE COMPASS (Registry Lookup) ---
def get_true_desktop_path():
    try:
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders")
        path, _ = winreg.QueryValueEx(key, "Desktop")
        return os.path.expandvars(path)
    except Exception:
        return os.path.join(os.path.expanduser("~"), "Desktop")

def resolve_path(filepath: str) -> str:
    true_desktop = get_true_desktop_path()
    if os.path.isabs(filepath): return os.path.normpath(filepath)
    clean_name = filepath.replace("Desktop", "").replace("/", "").replace("\\", "")
    return os.path.join(true_desktop, clean_name)

# --- 2. THE GUARDIAN PROTOCOL ---
FORBIDDEN_PATHS = ["C:\\Windows", "C:\\Program Files", "main.py", "tools.py", ".env"]
ALLOWED_COMMANDS = ["ping", "ipconfig", "whoami", "echo", "dir", "type", "systeminfo", "netstat", "hostname", "getmac", "tracert"]

def _is_safe_path(filepath: str) -> bool:
    abs_path = os.path.abspath(filepath)
    for bad in FORBIDDEN_PATHS:
        if bad.lower() in abs_path.lower(): return False
    return True

def _is_safe_command(command: str) -> bool:
    return command.split(" ")[0].lower() in ALLOWED_COMMANDS

# --- 3. THE ENGINEER TOOLS (Internal) ---
class EngineerTools:
    @staticmethod
    def write_file(filepath: str, content: str):
        target_path = resolve_path(filepath)
        print(f"📂 ACTION: Writing to {target_path}") 
        if not _is_safe_path(target_path): return f"❌ GUARDIAN: Access Denied."
        try:
            os.makedirs(os.path.dirname(target_path), exist_ok=True)
            with open(target_path, "w", encoding="utf-8") as f: f.write(content)
            return f"✅ File created: {target_path}"
        except Exception as e: return f"❌ Error: {e}"

    @staticmethod
    def read_file(filepath: str):
        target_path = resolve_path(filepath)
        if not _is_safe_path(target_path): return f"❌ GUARDIAN: Access Denied."
        if not os.path.exists(target_path): return "❌ Error: File not found."
        try:
            with open(target_path, "r", encoding="utf-8") as f: return f.read()
        except Exception as e: return f"❌ Error: {e}"

    @staticmethod
    def run_terminal_command(command: str):
        print(f"💻 SHELL: Attempting to run '{command}'")
        if not _is_safe_command(command): return f"❌ GUARDIAN BLOCKED: '{command}' not allowed."
        try:
            result = subprocess.run(command, shell=True, capture_output=True, text=True, timeout=15)
            if result.returncode == 0: return f"✅ OUTPUT:\n{result.stdout}"
            else: return f"⚠️ ERROR:\n{result.stderr}"
        except Exception as e: return f"❌ System Error: {str(e)}"

# --- 4. THE RESEARCHER TOOLS (Google Intelligence) --- ⚡ UPDATED
class ResearcherTools:
    
    @staticmethod
    def search_web(query: str):
        """
        Uses SerpApi (Google) to find information.
        """
        print(f"🌎 GOOGLE INTEL: Searching for '{query}'...")
        
        api_key = os.getenv("SERPAPI_KEY")
        if not api_key:
            return "❌ Error: SERPAPI_KEY not found in .env. Please configure the Google Uplink."

        try:
            # We configure the search for "News" if the query implies it, otherwise general
            params = {
                "engine": "google",
                "q": query,
                "api_key": api_key,
                "num": 5  # Top 5 results
            }
            
            search = GoogleSearch(params)
            results = search.get_dict()
            
            summary = f"Google Search Results for '{query}':\n"
            
            # Check for "organic_results" (Standard web pages)
            if "organic_results" in results:
                for res in results["organic_results"]:
                    title = res.get("title", "No Title")
                    link = res.get("link", "#")
                    snippet = res.get("snippet", "No description")
                    summary += f"- [{title}]({link}): {snippet}\n"
            
            # Check for "news_results" (If specifically news)
            elif "news_results" in results:
                for res in results["news_results"]:
                    title = res.get("title", "No Title")
                    link = res.get("link", "#")
                    snippet = res.get("snippet", "No description")
                    summary += f"- [NEWS] [{title}]({link}): {snippet}\n"
            
            else:
                return "⚠️ Google returned no direct text results."
                
            return summary

        except Exception as e:
            return f"❌ Google Uplink Failed: {str(e)}"

    @staticmethod
    def visit_page(url: str):
        """
        Visits a specific URL and extracts the text (Scraping).
        """
        print(f"🌐 VISITING: {url}")
        try:
            headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
            response = requests.get(url, headers=headers, timeout=10)
            response.raise_for_status()
            
            soup = BeautifulSoup(response.text, 'html.parser')
            for script in soup(["script", "style", "nav", "footer", "iframe"]):
                script.decompose()
            
            text = soup.get_text()
            lines = (line.strip() for line in text.splitlines())
            chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
            text = '\n'.join(chunk for chunk in chunks if chunk)
            
            return text[:4000] + "\n...(Content Truncated)" if len(text) > 4000 else text
            
        except Exception as e:
            return f"❌ Scraping Error: {str(e)}"

# --- 5. THE MANIFEST ---
available_functions = {
    "write_file": EngineerTools.write_file,
    "read_file": EngineerTools.read_file,
    "run_terminal_command": EngineerTools.run_terminal_command,
    "search_web": ResearcherTools.search_web,  # ⚡ Linked to Google
    "visit_page": ResearcherTools.visit_page
}

tools_schema = [
    # ... Engineer Tools ...
    {
        "name": "write_file",
        "description": "Create a file.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "filepath": {"type": "STRING", "description": "Filename or path."},
                "content": {"type": "STRING", "description": "Text content."}
            },
            "required": ["filepath", "content"]
        }
    },
    {
        "name": "read_file",
        "description": "Read a file.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "filepath": {"type": "STRING", "description": "Filename or path."}
            },
            "required": ["filepath"]
        }
    },
    {
        "name": "run_terminal_command",
        "description": "Run a system command (ping, ipconfig, etc).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "command": {"type": "STRING", "description": "Command to run."}
            },
            "required": ["command"]
        }
    },
    # ⚡ RESEARCHER TOOLS
    {
        "name": "search_web",
        "description": "Search Google for information, news, or data.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "query": {"type": "STRING", "description": "The search query."}
            },
            "required": ["query"]
        }
    },
    {
        "name": "visit_page",
        "description": "Visit a URL and read its content.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "url": {"type": "STRING", "description": "The full URL."}
            },
            "required": ["url"]
        }
    }
]