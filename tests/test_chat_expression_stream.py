import re
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.api.chat import _sync_mempalace_in_background
from backend.services import memory_store, session_store
from backend.services.state_store import load_character_state, save_character_state


class ChatExpressionStreamTests(unittest.TestCase):
    def setUp(self):
        self._mempalace_background_patcher = patch("backend.api.chat._sync_mempalace_in_background")
        self._mempalace_background_patcher.start()

    def tearDown(self):
        self._mempalace_background_patcher.stop()

    def test_failed_stream_keeps_user_turn_but_does_not_persist_assistant_or_memory(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(memory_store, "DATA_DIR", data_dir), patch.object(session_store, "DATA_DIR", data_dir):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    side_effect=RuntimeError("forced stream failure"),
                ), patch(
                    "backend.api.chat.remember_exchange",
                ) as remember_exchange, patch(
                    "backend.api.chat.append_daily_conversation_note",
                ) as append_daily_note, patch(
                    "backend.api.chat.store_conversation_memory",
                ) as store_memory, patch(
                    "backend.api.chat.sync_character_memory_to_mempalace",
                ) as sync_mempalace:
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hold this thought"},
                    )
                history = session_store.load_session_history("lilly")

        self.assertEqual(response.status_code, 200)
        self.assertIn('"type": "error"', response.text)
        self.assertIn('"failed": true', response.text)
        self.assertEqual(history, [{"role": "user", "content": "hold this thought"}])
        remember_exchange.assert_not_called()
        append_daily_note.assert_not_called()
        store_memory.assert_not_called()
        sync_mempalace.assert_not_called()

    def test_stream_infers_and_persists_expression_for_untagged_reply(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                save_character_state(
                    "lilly",
                    {
                        "visual_state": {
                            "asset_id": "asset_office",
                            "category": "office",
                            "expression": "flirty",
                            "source": "manual_asset",
                        }
                    },
                )
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["That sounds fun."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

                state = load_character_state("lilly")

        self.assertEqual(response.status_code, 200)
        self.assertRegex(response.text, r'"type":\s*"sentence"')
        self.assertRegex(response.text, r'"expression":\s*"flirty"')
        self.assertEqual(state["visual_state"]["expression"], "flirty")
        self.assertEqual(state["visual_state"]["asset_id"], "asset_office")

    def test_mempalace_background_sync_returns_without_waiting(self):
        started = threading.Event()
        release = threading.Event()

        def slow_mempalace_sync(*_args, **_kwargs):
            started.set()
            release.wait(timeout=1.0)
            return {"ok": True}

        with patch(
            "backend.api.chat.sync_character_memory_to_mempalace",
            side_effect=slow_mempalace_sync,
        ):
            start = time.perf_counter()
            _sync_mempalace_in_background("lilly", reason="chat_turn")
            elapsed = time.perf_counter() - start

        self.assertTrue(started.wait(timeout=0.5))
        release.set()
        self.assertLess(elapsed, 0.5)

    def test_stream_flushes_completed_sentences_before_reply_end(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["First sentence. Second sentence."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        sentences = re.findall(r'"type":\s*"sentence"', response.text)
        self.assertEqual(len(sentences), 2)
        self.assertIn('"text": "First sentence."', response.text)
        self.assertIn('"text": "Second sentence."', response.text)
        self.assertIn('"streaming_text": "First sentence. Second sentence."', response.text)

    def test_stream_carries_resolved_expression_forward_within_same_reply(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["You're making me bratty tonight. That sounds fun."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        sentence_events = re.findall(
            r'"type":\s*"sentence"[^\n]*"expression":\s*"mischievous"',
            response.text,
        )
        self.assertEqual(len(sentence_events), 2)
        self.assertIn('"text": "You\'re making me bratty tonight."', response.text)
        self.assertIn('"text": "That sounds fun."', response.text)

    def test_stream_preserves_sentence_boundaries_before_expression_tag(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["First sentence. Second sentence. <<wink>> Third sentence."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.text.count('"type": "sentence"'), 3)
        self.assertIn('"text": "First sentence."', response.text)
        self.assertIn('"text": "Second sentence."', response.text)
        self.assertIn('"expression": "wink"', response.text)
        self.assertIn('"text": "Third sentence."', response.text)

    def test_stream_allows_inference_after_explicit_expression_sentence(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["<<wink>> First sentence. You're making me bratty tonight."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertIn('"expression": "wink"', response.text)
        self.assertIn('"expression": "mischievous"', response.text)
        self.assertIn('"text": "You\'re making me bratty tonight."', response.text)

    def test_stream_flushes_terminal_sentence_when_chunk_ends_on_period(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["First sentence.", " Second sentence."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.text.count('"type": "sentence"'), 2)
        self.assertIn('"text": "First sentence."', response.text)
        self.assertIn('"text": "Second sentence."', response.text)

    def test_stream_does_not_flush_short_abbreviation_at_chunk_end(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["Meet Dr.", " Hart tonight."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.text.count('"type": "sentence"'), 1)
        self.assertIn('"text": "Meet Dr. Hart tonight."', response.text)

    def test_stream_emits_audio_unavailable_when_tts_fails(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["First sentence."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe"},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertIn('"type": "audio_unavailable"', response.text)
        self.assertIn('"index": 0', response.text)
        self.assertIn('"text": "First sentence."', response.text)

    def test_stream_marks_audio_unavailable_when_tts_times_out(self):
        def slow_tts(_text: str):
            time.sleep(0.05)
            return "late-audio"

        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["First sentence."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    side_effect=slow_tts,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ), patch(
                    "backend.api.chat.TTS_SENTENCE_TIMEOUT_SEC",
                    0.01,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe", "wants_voice": True},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertIn('"type": "audio_unavailable"', response.text)
        self.assertIn('"reason": "timeout"', response.text)
        self.assertNotIn('"type": "audio"', response.text)

    def test_stream_skips_tts_generation_when_voice_not_requested(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["First sentence."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ) as mock_tts, patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "hey babe", "wants_voice": False},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertIn('"type": "sentence"', response.text)
        self.assertNotIn('"type": "audio"', response.text)
        self.assertNotIn('"type": "audio_unavailable"', response.text)
        mock_tts.assert_not_called()

    def test_stream_preserves_requested_visual_expression_for_first_sentence_without_direct_hint(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.resolve_wardrobe_request",
                    return_value={
                        "source": "user_request",
                        "category": "office",
                        "preview_asset_id": "asset_office",
                        "expression_key": "tender",
                    },
                ), patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["That sounds fun."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "switch looks", "wants_voice": False},
                    )

                state = load_character_state("lilly")

        self.assertEqual(response.status_code, 200)
        self.assertRegex(response.text, r'"type":\s*"sentence"')
        self.assertRegex(response.text, r'"expression":\s*"tender"')
        self.assertRegex(response.text, r'"model_expression":\s*"tender"')
        self.assertEqual(state["visual_state"]["expression"], "tender")
        self.assertEqual(state["visual_state"]["asset_id"], "asset_office")

    def test_stream_allows_direct_reply_hint_to_override_requested_visual_expression(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.resolve_wardrobe_request",
                    return_value={
                        "source": "user_request",
                        "category": "office",
                        "preview_asset_id": "asset_office",
                        "expression_key": "tender",
                    },
                ), patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["Haha, you're cute."]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "switch looks", "wants_voice": False},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertRegex(response.text, r'"type":\s*"sentence"')
        self.assertRegex(response.text, r'"expression":\s*"laugh"')
        self.assertRegex(response.text, r'"model_expression":\s*"laugh"')

    def test_stream_ignores_stage_direction_hint_when_preserving_requested_visual_expression(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                with patch(
                    "backend.api.chat.resolve_wardrobe_request",
                    return_value={
                        "source": "user_request",
                        "category": "office",
                        "preview_asset_id": "asset_office",
                        "expression_key": "tender",
                    },
                ), patch(
                    "backend.api.chat.stream_chat_completion",
                    return_value=iter(["*smiles softly, leaning back in my chair* How's this?"]),
                ), patch(
                    "backend.api.chat.generate_tts_auto",
                    return_value=None,
                ), patch(
                    "backend.api.chat.store_conversation_memory",
                    return_value=None,
                ):
                    client = TestClient(main_app.app)
                    response = client.post(
                        "/api/chat/stream",
                        json={"character_id": "lilly", "message": "switch looks", "wants_voice": False},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertRegex(response.text, r'"type":\s*"sentence"')
        self.assertRegex(response.text, r'"expression":\s*"tender"')
        self.assertRegex(response.text, r'"model_expression":\s*"tender"')


if __name__ == "__main__":
    unittest.main()
