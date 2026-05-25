import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import memory_store


class LillyMemoryProfileTests(unittest.TestCase):
    def test_memory_profile_endpoint_reads_shadow_memory_files(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            memory_root = workspace / "MEMORY" / "characters" / "lilly"
            memory_dir = memory_root / "memory"
            memory_dir.mkdir(parents=True, exist_ok=True)
            (memory_root / "MEMORY.md").write_text(
                "# MEMORY.md\n\n## Identity / Preferred Name\n- Lilly\n\n## Preferences and Dislikes\n- Likes espresso.\n",
                encoding="utf-8",
            )
            recent_date = datetime.now().date().strftime("%Y-%m-%d")
            (memory_dir / f"{recent_date}.md").write_text(
                "- Tim asked Lilly to keep a softer voice tone.\n",
                encoding="utf-8",
            )

            with patch.dict(
                "os.environ",
                {
                    "LILLY_OPENCLAW_WORKSPACE": str(workspace),
                    "LILLY_SUPERMEMORY_ENABLED": "0",
                },
                clear=False,
            ), patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                memory_store.append_memory("lilly", "semantic", "Tim likes quiet morning planning.")
                memory_store.append_memory("lilly", "episodic", "They reviewed the memory panel.")
                memory_store.append_memory("lilly", "reflections", "Relationship trust is warm.")
                client = TestClient(main_app.app)
                response = client.get("/api/memory/profile?character_id=lilly")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn("Lilly", body["summary"])
        self.assertIn("espresso", body["summary"])
        self.assertGreaterEqual(len(body["daily_notes"]), 1)
        self.assertEqual(body["local_memory_counts"]["profile"], 1)
        self.assertEqual(body["local_memory_counts"]["journal"], 1)
        self.assertEqual(body["local_memory_counts"]["relationship"], 1)
        self.assertEqual(body["local_memory_counts"]["total"], 3)


if __name__ == "__main__":
    unittest.main()
