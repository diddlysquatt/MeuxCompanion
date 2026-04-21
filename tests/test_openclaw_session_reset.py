import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import session_store


class OpenClawSessionResetTests(unittest.TestCase):
    def test_clear_chat_rotates_remote_session_for_character(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(session_store, "DATA_DIR", data_dir):
                before = session_store.build_remote_session_id("lilly-desktop", "lilly")

                client = TestClient(main_app.app)
                response = client.post("/api/chat/clear", params={"character_id": "lilly"})

                after = session_store.build_remote_session_id("lilly-desktop", "lilly")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(before, "lilly-desktop-lilly-default-user-v0")
        self.assertEqual(after, "lilly-desktop-lilly-default-user-v1")


if __name__ == "__main__":
    unittest.main()
