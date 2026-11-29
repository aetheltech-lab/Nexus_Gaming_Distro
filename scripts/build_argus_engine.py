"""Build and self-check the standalone ARGUS Python engine executable for Nexus AI."""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQUIRED_MODULES = ("MetaTrader5", "numpy", "PyInstaller")


def ensure_build_dependencies() -> None:
    """Install requirements only if any required build/runtime module is missing."""
    missing = [name for name in REQUIRED_MODULES if importlib.util.find_spec(name) is None]
    if not missing:
        return
    print(f"[build_argus_engine] Installing missing modules: {', '.join(missing)}")
    subprocess.run(
        [sys.executable, "-m", "pip", "install", "-r", str(ROOT / "requirements.txt")],
        cwd=str(ROOT),
        check=True,
    )


def build_engine_executable() -> Path:
    """Invoke PyInstaller using the project-relative ARGUS engine spec."""
    spec_path = ROOT / "build" / "pyinstaller-spec-next" / "argus_engine.spec"
    subprocess.run(
        [
            sys.executable,
            "-m",
            "PyInstaller",
            "--noconfirm",
            "--clean",
            "--distpath",
            "./build/python",
            "--workpath",
            "./build/pyinstaller-work-next",
            str(spec_path),
        ],
        cwd=str(ROOT),
        check=True,
    )
    exe_path = ROOT / "build" / "python" / "argus_engine" / "argus_engine.exe"
    if not exe_path.exists():
        raise FileNotFoundError(f"Expected built executable not found at {exe_path}")
    return exe_path


def run_self_check(exe_path: Path) -> dict:
    """Run --self-check on the compiled binary and verify JSON success=True."""
    proc = subprocess.run(
        [str(exe_path), "--self-check"],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"argus_engine.exe --self-check failed (code {proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}"
        )
    stdout = proc.stdout.strip()
    parsed = json.loads(stdout)
    if parsed.get("success") is not True:
        raise RuntimeError(f"argus_engine.exe --self-check returned failure payload: {stdout}")
    return parsed


def main() -> int:
    """Build and verify the standalone ARGUS engine binary."""
    ensure_build_dependencies()
    exe_path = build_engine_executable()
    report = run_self_check(exe_path)
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
