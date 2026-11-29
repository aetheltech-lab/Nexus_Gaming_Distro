# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
import importlib.util

from PyInstaller.utils.hooks import collect_all

# MetaTrader5 is a native extension that imports numpy from C code, which PyInstaller
# cannot detect. Refuse to build an exe that would ship without either package.
_missing = [n for n in ("MetaTrader5", "numpy") if importlib.util.find_spec(n) is None]
if _missing:
    raise SystemExit(
        "\nBUILD ABORTED: not installed in the Python running PyInstaller: "
        + ", ".join(_missing)
        + "\nFix:  python -m pip install -r requirements.txt"
        + "\n(MetaTrader5 only installs on 64-bit Windows Python.)\n"
    )

# Resolve paths from the spec location so development/packaging does not depend
# on a specific Windows user or an absolute project path.
project_root = Path(SPECPATH).resolve().parents[1]
engine_source = project_root / "python_engines" / "argus_mt5_bridge.py"

datas = []
binaries = []
hiddenimports = ["numpy"]
tmp_ret = collect_all('MetaTrader5')
datas += tmp_ret[0]; binaries += tmp_ret[1]; hiddenimports += tmp_ret[2]


a = Analysis(
    [str(engine_source)],
    pathex=[str(project_root)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='argus_engine',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='argus_engine',
)