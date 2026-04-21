import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app


class LillyCharacterOverlayTests(unittest.TestCase):
    def test_characters_endpoint_includes_lilly_from_openclaw_workspace(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            personas = workspace / "personas"
            personas.mkdir(parents=True, exist_ok=True)
            (personas / "lilly.md").write_text(
                "# Lilly\n\nWarm, flirty, grounded AI companion.",
                encoding="utf-8",
            )
            with patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False):
                client = TestClient(main_app.app)
                response = client.get("/api/characters")

        self.assertEqual(response.status_code, 200)
        ids = {item["id"] for item in response.json()}
        self.assertIn("lilly", ids)

    def test_character_detail_reads_lilly_overlay_even_without_local_character_folder(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            personas = workspace / "personas"
            personas.mkdir(parents=True, exist_ok=True)
            (personas / "lilly.md").write_text(
                "# Lilly\n\nWarm, flirty, grounded AI companion.",
                encoding="utf-8",
            )
            with patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False):
                client = TestClient(main_app.app)
                response = client.get("/api/characters/lilly")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["id"], "lilly")
        self.assertEqual(body["name"], "Lilly")


if __name__ == "__main__":
    unittest.main()
