"""Check the profile carries the discoverable Roblox diagnostics workflow."""
import json
from pathlib import Path
import tempfile
import unittest

from test_kit import CLI

ROOT = Path(__file__).resolve().parents[1]


class RobloxPlaytestTests(unittest.TestCase):
    def test_only_roblox_and_full_install_the_diagnostic_skill(self):
        skill = "game-roblox-playtest"
        kit = CLI.Kit(ROOT)
        profiles = json.loads((ROOT / "kit.json").read_text(encoding="utf-8"))["profiles"]
        self.assertEqual({name for name, entries in profiles.items() if skill in entries}, {"roblox", "full"})
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp).resolve() / ".agents" / "skills"
            kit.install(dest, "roblox")
            installed = (dest / skill / "SKILL.md").read_text(encoding="utf-8")
            self.assertIn(f"name: {skill}", installed)
            self.assertIn("Дождись явного ответа", installed)
            self.assertIn("universe.analytics:read", installed)
