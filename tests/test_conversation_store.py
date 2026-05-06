import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import conversation_store, session_store


class ConversationStoreTests(unittest.TestCase):
    def test_create_append_and_branch_conversation(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(session_store, "DATA_DIR", data_dir), patch.object(conversation_store, "DATA_DIR", data_dir):
                client = TestClient(main_app.app)

                created = client.post("/api/conversations", json={"character_id": "lilly", "title": "Evening"}).json()["conversation"]
                conversation_id = created["id"]
                branch_id = created["active_branch_id"]

                user_message = client.post(
                    f"/api/conversations/{conversation_id}/branches/{branch_id}/messages",
                    json={"role": "user", "content": "Original message"},
                ).json()["message"]
                client.post(
                    f"/api/conversations/{conversation_id}/branches/{branch_id}/messages",
                    json={"role": "assistant", "content": "Original reply"},
                )

                branched = client.post(
                    f"/api/conversations/{conversation_id}/branches",
                    json={
                        "source_branch_id": branch_id,
                        "fork_message_id": user_message["id"],
                        "name": "Edited opener",
                        "edited_message_content": "Edited message",
                    },
                )
                self.assertEqual(branched.status_code, 200)
                new_branch = branched.json()["branch"]

                branches = client.get(f"/api/conversations/{conversation_id}/branches").json()["branches"]
                new_messages = client.get(
                    f"/api/conversations/{conversation_id}/branches/{new_branch['id']}/messages"
                ).json()["messages"]

        self.assertEqual(len(branches), 2)
        self.assertTrue(any(branch["active"] and branch["id"] == new_branch["id"] for branch in branches))
        self.assertEqual(len(new_messages), 1)
        self.assertEqual(new_messages[0]["content"], "Edited message")
        self.assertEqual(new_messages[0]["edited_from_message_id"], user_message["id"])


if __name__ == "__main__":
    unittest.main()

