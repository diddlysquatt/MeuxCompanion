import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import memory_store, session_store
from backend.services.memory_store import append_memory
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


if __name__ == "__main__":
    unittest.main()
