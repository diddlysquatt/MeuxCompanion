import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import memory_store, session_store
from backend.services.memory_store import append_memory
from backend.services.mempalace_bridge import get_mempalace_export_path, sync_character_memory_to_mempalace
from backend.services.session_store import append_session_message, load_session_history
from backend.services.state_store import load_character_state, save_character_state


class LillyProfileResetTests(unittest.TestCase):
    def test_profile_reset_clears_local_memory_state_and_session(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            (workspace / "lilly_companion").mkdir(parents=True, exist_ok=True)

            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"), patch.object(
                session_store, "DATA_DIR", Path(tmpdir) / "data"
            ), patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False), patch(
                "backend.api.memory.reset_supermemory_container",
                return_value={"success": True, "deletedCount": 0},
            ), patch(
                "backend.api.memory.get_supermemory_profile_safe",
                return_value=None,
            ):
                append_memory("lilly", "episodic", "old memory")
                append_session_message("lilly", "user", "old session turn")
                save_character_state("lilly", {"trust": 0.8, "affection": 0.9, "mood": "warm"})

                client = TestClient(main_app.app)
                response = client.post("/api/memory/profile/reset", json={})

                self.assertEqual(response.status_code, 200)
                self.assertEqual(load_character_state("lilly")["trust"], 0.0)
                self.assertEqual(len(memory_store.list_memories("lilly", limit=50)), 0)
                self.assertEqual(len(load_session_history("lilly", limit=50)), 0)

    def test_chat_clear_preserves_long_term_memory_and_state(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"), patch.object(
                session_store, "DATA_DIR", Path(tmpdir) / "data"
            ), patch("backend.api.chat._sync_mempalace_in_background") as sync_mempalace:
                append_memory("lilly", "episodic", "remembered preference")
                append_session_message("lilly", "user", "temporary chat turn")
                save_character_state("lilly", {"trust": 0.8, "affection": 0.9, "mood": "warm"})

                client = TestClient(main_app.app)
                response = client.post("/api/chat/clear", params={"character_id": "lilly"})

                self.assertEqual(response.status_code, 200)
                self.assertEqual(load_character_state("lilly")["trust"], 0.8)
                self.assertEqual(len(memory_store.list_memories("lilly", limit=50)), 1)
                self.assertEqual(len(load_session_history("lilly", limit=50)), 0)
                sync_mempalace.assert_called_once_with("lilly", reason="chat_clear")

    def test_mempalace_sync_writes_default_local_export(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                append_memory("lilly", "semantic", "User prefers memory to stay on by default.")
                save_character_state("lilly", {"trust": 0.4, "affection": 0.5, "mood": "warm"})

                result = sync_character_memory_to_mempalace("lilly", reason="test")
                export_path = get_mempalace_export_path("lilly")

                self.assertTrue(result["ok"])
                self.assertTrue(result["mempalace"]["enabled"])
                self.assertTrue(result["mempalace"]["local_export_enabled"])
                self.assertTrue(export_path.exists())
                content = export_path.read_text(encoding="utf-8")
                self.assertIn("Lilly Companion Memory Export: lilly", content)
                self.assertIn("User prefers memory to stay on by default.", content)
                self.assertIn("- trust: 0.4", content)

    def test_state_update_refreshes_mempalace_export(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                append_memory("lilly", "episodic", "Remember this Mem Palace test.")
                client = TestClient(main_app.app)

                response = client.post("/api/state/lilly", json={"trust": 0.7, "mood": "warm"})
                export_path = get_mempalace_export_path("lilly")

                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertTrue(body["mempalace"]["ok"])
                self.assertTrue(export_path.exists())
                content = export_path.read_text(encoding="utf-8")
                self.assertIn("Remember this Mem Palace test.", content)
                self.assertIn("- trust: 0.7", content)


if __name__ == "__main__":
    unittest.main()
