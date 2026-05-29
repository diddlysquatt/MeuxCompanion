import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.services import session_store


class SessionStoreMessageMutationTests(unittest.TestCase):
    def test_delete_visible_message_removes_matching_history_record(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(session_store, "DATA_DIR", Path(tmpdir)):
                session_store.append_session_message("jane", "user", "one")
                session_store.append_session_message("jane", "assistant", "two")
                session_store.append_session_message("jane", "user", "three")

                visible = session_store.delete_session_message_at_visible_index("jane", 1, visible_limit=24)

        self.assertEqual([item["content"] for item in visible], ["one", "three"])

    def test_edit_visible_message_truncates_following_turns(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(session_store, "DATA_DIR", Path(tmpdir)):
                session_store.append_session_message("jane", "user", "first")
                session_store.append_session_message("jane", "assistant", "reply")
                session_store.append_session_message("jane", "user", "later")

                visible = session_store.edit_session_message_at_visible_index("jane", 0, "edited first", visible_limit=24)

        self.assertEqual(visible, [{"role": "user", "content": "edited first"}])

    def test_truncate_visible_message_preserves_selected_message(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(session_store, "DATA_DIR", Path(tmpdir)):
                session_store.append_session_message("jane", "user", "first")
                session_store.append_session_message("jane", "assistant", "reply")
                session_store.append_session_message("jane", "user", "later")

                visible = session_store.truncate_session_after_visible_index("jane", 1, visible_limit=24)

        self.assertEqual([item["content"] for item in visible], ["first", "reply"])


if __name__ == "__main__":
    unittest.main()
