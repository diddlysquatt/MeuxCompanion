import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import session_store


class SessionGreetingTests(unittest.TestCase):
    def test_adjacent_duplicate_session_rows_are_not_written(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(session_store, "DATA_DIR", data_dir):
                self.assertTrue(session_store.append_session_message("lilly", "user", "hello"))
                self.assertFalse(session_store.append_session_message("lilly", "user", "hello"))
                self.assertTrue(session_store.append_session_message("lilly", "assistant", "hello"))

                history = session_store.load_session_history("lilly")

        self.assertEqual(
            [(message["role"], message["content"]) for message in history],
            [("user", "hello"), ("assistant", "hello")],
        )

    def test_history_endpoint_seeds_one_server_owned_greeting(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(session_store, "DATA_DIR", data_dir):
                client = TestClient(main_app.app)

                first = client.get("/api/chat/history/lilly?limit=24")
                second = client.get("/api/chat/history/lilly?limit=24")

                self.assertEqual(first.status_code, 200)
                self.assertEqual(second.status_code, 200)
                first_messages = first.json()["messages"]
                second_messages = second.json()["messages"]

        self.assertEqual(len(first_messages), 1)
        self.assertEqual(len(second_messages), 1)
        self.assertEqual(first_messages[0]["role"], "assistant")
        self.assertIn("What's on your mind?", first_messages[0]["content"])


if __name__ == "__main__":
    unittest.main()
