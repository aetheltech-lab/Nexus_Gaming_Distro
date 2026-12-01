#!/usr/bin/env python3
r"""
pack_nexus.py — Verbatim multi-part codebase snapshot packer for C:\Projects\Nexus_AI
Runs on standard-library Python 3.10+ (zero external dependencies).
Outputs 5 organized .txt snapshots into _NEXUS_BACKUPS/Code_Snapshots/.
"""

from __future__ import annotations

import fnmatch
from datetime import datetime
from pathlib import Path

# Project root: C:\Projects\Nexus_AI (parent of scripts\)
ROOT_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = ROOT_DIR / "_NEXUS_BACKUPS" / "Code_Snapshots"

# Allowed text/code extensions
ALLOWED_EXTENSIONS = {
    ".js", ".jsx", ".cjs", ".mjs", ".ts", ".tsx",
    ".py", ".json", ".css", ".html", ".md", ".txt",
}

# Hard-excluded directories (never walked)
EXCLUDED_DIRS = {
    "node_modules", ".git", ".vscode", "dist", "build", "release",
    "SOCIAL_MEDIA_ASSETS", "__pycache__",
    "_NEXUS_BACKUPS", "_NEXUS_HOVES", "_NEXUS_SANDBOX",
    "models", "sounds",  # Binary Face-API shards & WAV assets under public/
}

# Hard-excluded exact filenames
EXCLUDED_FILES = {
    "package-lock.json",
    "pack_nexus.py",
}

# Hard-excluded secret / credential file patterns (security & compliance guard)
SECRET_PATTERNS = (
    ".env",
    ".env.*",
    "*.pem",
    "*.key",
    "*.p12",
    "*.pfx",
    "*serviceAccount*",
    "*service_account*",
    "*credentials*.json",
    "*secrets*.json",
)

# Exact root-level files for Part 1 (keeps stray root files from slipping in)
ROOT_ALLOWLIST = {
    ".eslintrc.cjs",
    ".gitignore",
    "ArgusMain.cjs",
    "argusPreload.cjs",
    "capacitor.config.json",
    "electron.cjs",
    "index.html",
    "MemoryCore.cjs",
    "NEXUS_MODULE_SOP.txt",
    "package.json",
    "postcss.config.js",
    "README.md",
    "requirements.txt",
    "Sentinel.cjs",
    "SubAgentWorker.cjs",
    "tailwind.config.js",
    "vite.config.js",
}


def is_secret_file(filename: str) -> bool:
    lower_name = filename.lower()
    return any(fnmatch.fnmatch(lower_name, pat.lower()) for pat in SECRET_PATTERNS)


def collect_dir_files(rel_dir: str, exclude_rel_paths: set[str] | None = None) -> list[Path]:
    """Recursively collect allowed text/source files under a relative directory."""
    target = ROOT_DIR / rel_dir
    if not target.exists():
        return []

    exclude_set = {p.replace("\\", "/") for p in (exclude_rel_paths or set())}
    collected: list[Path] = []

    for path in sorted(target.rglob("*")):
        if not path.is_file():
            continue

        rel_parts = path.relative_to(ROOT_DIR).parts
        if any(part in EXCLUDED_DIRS for part in rel_parts[:-1]):
            continue

        rel_posix = path.relative_to(ROOT_DIR).as_posix()
        if rel_posix in exclude_set:
            continue

        if path.name in EXCLUDED_FILES or is_secret_file(path.name):
            continue

        if path.suffix.lower() not in ALLOWED_EXTENSIONS:
            continue

        collected.append(path)

    return collected


def collect_root_files() -> list[Path]:
    """Collect allowlisted root-level source and configuration files."""
    files: list[Path] = []
    for name in sorted(ROOT_ALLOWLIST):
        candidate = ROOT_DIR / name
        if candidate.is_file() and not is_secret_file(candidate.name):
            files.append(candidate)
    return files


def collect_src_root_files() -> list[Path]:
    """Collect direct files inside src/ (non-recursive)."""
    src_dir = ROOT_DIR / "src"
    if not src_dir.exists():
        return []

    files: list[Path] = []
    for path in sorted(src_dir.iterdir()):
        if not path.is_file():
            continue
        if path.name in EXCLUDED_FILES or is_secret_file(path.name):
            continue
        if path.suffix.lower() in ALLOWED_EXTENSIONS:
            files.append(path)
    return files


def build_parts() -> dict[str, list[Path]]:
    argus_ui_rel = {
        "src/components/ArgusCommand.jsx",
        "src/components/ArgusModule.jsx",
    }

    part1 = (
        collect_root_files()
        + collect_dir_files("electron")
        + collect_dir_files("scripts")
        + collect_dir_files("docs")
        + [p for p in [ROOT_DIR / "public" / "manifest.json"] if p.is_file()]
        + collect_dir_files("public/locales")
    )

    part2 = (
        collect_src_root_files()
        + collect_dir_files("src/context")
        + collect_dir_files("src/hooks")
        + collect_dir_files("src/services")
        + collect_dir_files("src/utils")
    )

    part3 = collect_dir_files("src/components", exclude_rel_paths=argus_ui_rel)

    part4 = (
        [ROOT_DIR / rel for rel in sorted(argus_ui_rel) if (ROOT_DIR / rel).is_file()]
        + collect_dir_files("tests")
    )

    part5 = collect_dir_files("python_engines")

    return {
        "Nexus_AI_Part1_Core_Electron_Config.txt": part1,
        "Nexus_AI_Part2_App_Hooks_Services_Utils.txt": part2,
        "Nexus_AI_Part3_Nexus_UI_Components.txt": part3,
        "Nexus_AI_Part4_Argus_UI_And_Tests.txt": part4,
        "Nexus_AI_Part5_Argus_Python_Engine.txt": part5,
    }


def write_snapshot(output_path: Path, part_name: str, files: list[Path], timestamp: str) -> tuple[int, int]:
    total_lines = 0
    with output_path.open("w", encoding="utf-8", newline="\n") as out:
        out.write("=" * 78 + "\n")
        out.write("PROJECT:   Nexus_AI (Public Distribution)\n")
        out.write(f"SNAPSHOT:  {part_name}\n")
        out.write(f"GENERATED: {timestamp}\n")
        out.write(f"FILES:     {len(files)}\n")
        out.write("=" * 78 + "\n\n")

        out.write("INCLUDED FILE INDEX:\n")
        for f in files:
            out.write(f"  - {f.relative_to(ROOT_DIR).as_posix()}\n")
        out.write("\n")

        for f in files:
            rel_posix = f.relative_to(ROOT_DIR).as_posix()
            content = f.read_text(encoding="utf-8", errors="replace")
            line_count = content.count("\n") + (0 if content.endswith("\n") or not content else 1)
            total_lines += line_count

            out.write("\n" + "#" * 78 + "\n")
            out.write(f"# FILE: {rel_posix}  ({line_count} lines)\n")
            out.write("#" * 78 + "\n")
            out.write(content)
            if content and not content.endswith("\n"):
                out.write("\n")

    size_kb = max(1, round(output_path.stat().st_size / 1024))
    return total_lines, size_kb


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    parts = build_parts()

    print(f"\nPacking Nexus_AI snapshots -> {OUTPUT_DIR}\n")
    grand_files = 0
    grand_lines = 0

    for filename, files in parts.items():
        out_file = OUTPUT_DIR / filename
        lines, size_kb = write_snapshot(out_file, filename, files, timestamp)
        grand_files += len(files)
        grand_lines += lines
        print(f"  [OK] {filename:<46} | {len(files):>2} files | {lines:>6} lines | {size_kb:>4} KB")

    print(f"\nDone: {grand_files} files ({grand_lines} total lines) packed into 5 snapshots.\n")


if __name__ == "__main__":
    main()