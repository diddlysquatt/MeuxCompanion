import tempfile
import unittest
from datetime import datetime as real_datetime
from pathlib import Path
from unittest.mock import patch

from backend.services import shadow_memory


class ShadowMemoryTests(unittest.TestCase):
    def test_recent_daily_notes_only_read_lilly_scoped_recent_date_files(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            legacy_memory = workspace / "MEMORY.md"
            legacy_memory.parent.mkdir(parents=True, exist_ok=True)
            legacy_memory.write_text("legacy summary", encoding="utf-8")

            lilly_daily = workspace / "lilly_companion" / "memory"
            lilly_daily.mkdir(parents=True, exist_ok=True)
            (lilly_daily / "2026-04-19.md").write_text("recent lilly note", encoding="utf-8")
            (lilly_daily / "therapy-resources.md").write_text("should not surface", encoding="utf-8")
            (lilly_daily / "2026-03-01.md").write_text("too old", encoding="utf-8")

            with patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False):
                with patch("backend.services.shadow_memory.datetime") as fake_datetime:
                    fake_datetime.now.return_value = real_datetime(2026, 4, 19)
                    fake_datetime.strptime.side_effect = lambda *args, **kwargs: real_datetime.strptime(*args, **kwargs)
                    profile = shadow_memory.build_shadow_memory_profile()

        self.assertEqual(profile["summary"], "legacy summary")
        self.assertEqual(len(profile["daily_notes"]), 1)
        self.assertEqual(profile["daily_notes"][0]["content"], "recent lilly note")

    def test_append_daily_conversation_note_skips_system_and_empty_entries(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            with patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False):
                shadow_memory.append_daily_conversation_note("[system: greet]", "")
                note_path = shadow_memory.append_daily_conversation_note("hey", "hi there")
                self.assertTrue(note_path.exists())
                text = note_path.read_text(encoding="utf-8")
                self.assertIn("User: hey", text)
                self.assertNotIn("[system:", text)


if __name__ == "__main__":
    unittest.main()
