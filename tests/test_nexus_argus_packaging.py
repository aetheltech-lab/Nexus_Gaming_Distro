import json
import re
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class NexusArgusPackagingTests(unittest.TestCase):
    def test_extra_resources_includes_argus_engine(self):
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        resources = package["build"]["extraResources"]
        self.assertTrue(
            any(
                isinstance(item, dict)
                and item.get("from") == "build/python/argus_engine"
                and item.get("to") == "argus_engine"
                for item in resources
            )
        )

    def test_build_files_includes_argus_main_and_preload(self):
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        files = package["build"]["files"]
        self.assertIn("electron/**/*", files)
        self.assertIn("argusPreload.cjs", files)

    def test_argus_vault_isolated_under_userdata_with_safe_decrypt_error(self):
        source = (ROOT / "electron" / "argusIpc.cjs").read_text(encoding="utf-8")
        match = re.search(r"function getArgusDataDir\(\)\s*\{.*?\n\}", source, re.DOTALL)
        self.assertIsNotNone(match, "getArgusDataDir helper missing")
        data_dir_fn = match.group(0)
        self.assertIn("app.getPath('userData'), 'argus-command'", data_dir_fn)
        self.assertNotIn("app.getPath('appData'), 'argus-command'", data_dir_fn)
        self.assertIn("encrypted under a different Windows profile", source)

    def test_dist_script_builds_argus_engine_before_frontend_and_electron_builder(self):
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        steps = [step.strip() for step in package["scripts"]["dist"].split("&&")]
        self.assertIn("npm run build:argus-engine", steps)
        self.assertIn("npm run build", steps)
        self.assertIn("electron-builder", steps)
        self.assertLess(
            steps.index("npm run build:argus-engine"),
            steps.index("npm run build"),
        )
        self.assertLess(
            steps.index("npm run build"),
            steps.index("electron-builder"),
        )

    def test_pyinstaller_spec_uses_project_relative_source(self):
        spec = ROOT / "build" / "pyinstaller-spec-next" / "argus_engine.spec"
        source = spec.read_text(encoding="utf-8")
        compile(source, str(spec), "exec")
        self.assertIn("Path(SPECPATH).resolve().parents[1]", source)
        self.assertIn('project_root / "python_engines" / "argus_mt5_bridge.py"', source)
        self.assertIn("COLLECT(", source)
        self.assertIn("exclude_binaries=True", source)
        legacy_standalone_dir = "C:\\Projects\\Argus" + "_Command"
        self.assertNotIn(legacy_standalone_dir, source)

    def test_spec_directory_resolution_points_to_project_root(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            project_root = Path(temp_dir).resolve()
            spec_dir = project_root / "build" / "pyinstaller-spec-next"
            spec_dir.mkdir(parents=True)
            resolved_root = Path(spec_dir).resolve().parents[1]
            self.assertEqual(resolved_root, project_root)

    def test_extra_resources_and_explicit_build_files_exist(self):
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        for item in package["build"].get("extraResources", []):
            if isinstance(item, str) and "*" not in item:
                self.assertTrue((ROOT / item).exists(), f"Missing extraResource: {item}")
        for entry in package["build"].get("files", []):
            if isinstance(entry, str) and "*" not in entry:
                self.assertTrue((ROOT / entry).exists(), f"Missing build file: {entry}")

    def test_installer_nsh_protects_saves_during_updates(self):
        nsh = (ROOT / "build" / "installer.nsh").read_text(encoding="utf-8")
        self.assertIn("${ifNot} ${isUpdated}", nsh)
        self.assertIn("/SD IDNO", nsh)
        self.assertNotIn("/SD IDYES", nsh)

    def test_hud_lists_argus_only_once_in_free_civic_sector(self):
        hud = (ROOT / "src" / "components" / "NexusHUD.jsx").read_text(encoding="utf-8")
        self.assertEqual(hud.count("OPEN_ARGUS"), 1)
        self.assertIn("onCommand('OPEN_ARGUS')", hud)
        self.assertNotIn("action: 'OPEN_ARGUS'", hud)


if __name__ == "__main__":
    unittest.main()
