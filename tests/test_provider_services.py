import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from backend.services import avatar_assets, memory_store, realtime_voice, session_store
from backend.services.session_store import load_session_history


class ProviderServiceTests(unittest.TestCase):
    def test_local_lora_import_copies_file_and_preserves_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            source = root / "sample.safetensors"
            source.write_bytes(b"fake safetensors payload")
            config = {"avatar": {"lora_library": [], "lora_selection": []}}

            def apply_mutator(mutator):
                return mutator(config)

            with patch.object(avatar_assets, "ROOT_DIR", root), patch.object(
                avatar_assets, "load_config", return_value=config
            ), patch.object(avatar_assets, "mutate_config", side_effect=apply_mutator):
                result = avatar_assets.import_local_lora_file(
                    source_path=str(source),
                    label="Sample Local",
                    scale=0.7,
                    category="identity",
                    model_family="sdxl",
                )

            imported_path = Path(result["preset"]["path"])
            self.assertTrue(imported_path.exists())
            self.assertTrue(imported_path.name.endswith("_sample.safetensors"))
            self.assertEqual(result["preset"]["category"], "identity")
            self.assertEqual(result["preset"]["modelFamily"], "sdxl")
            self.assertTrue(result["preset"]["installed"])
            self.assertEqual(result["selection"][0]["hash"], result["preset"]["hash"])

    def test_xai_realtime_token_request_uses_server_key_only(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"value": "ephemeral_secret"}
        with patch.object(
            realtime_voice,
            "load_config",
            return_value={
                "voice_realtime": {
                    "enabled": True,
                    "provider": "xai",
                    "api_key": "xai_secret",
                    "model": "grok-voice-think-fast-1.0",
                    "voice": "eve",
                    "websocket_url": "wss://api.x.ai/v1/realtime",
                    "ephemeral_token_ttl_seconds": 300,
                }
            },
        ), patch.object(realtime_voice.requests, "post", return_value=response) as post:
            token = realtime_voice.create_xai_ephemeral_token()

        self.assertEqual(post.call_args.args[0], realtime_voice.XAI_CLIENT_SECRETS_URL)
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer xai_secret")
        self.assertEqual(token["client_secret"]["value"], "ephemeral_secret")
        self.assertEqual(token["browser_protocol_prefix"], "xai-client-secret.")
        self.assertNotIn("xai_secret", str(token))

    def test_xai_realtime_token_includes_requested_character_context(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"value": "ephemeral_secret"}
        with patch.object(
            realtime_voice,
            "load_config",
            return_value={
                "voice_realtime": {
                    "enabled": True,
                    "provider": "xai",
                    "api_key": "xai_secret",
                    "model": "grok-voice-think-fast-1.0",
                    "voice": "eve",
                    "websocket_url": "wss://api.x.ai/v1/realtime",
                    "ephemeral_token_ttl_seconds": 300,
                }
            },
        ), patch.object(
            realtime_voice,
            "load_character",
            return_value={"id": "jane", "name": "Jane", "system_prompt": "Jane is the active test companion."},
        ), patch.object(
            realtime_voice,
            "load_character_state",
            return_value={"trust": 0.2, "affection": 0.3, "energy": 0.7, "mood": "curious", "visual_state": {}},
        ), patch.object(
            realtime_voice,
            "build_shadow_memory_profile",
            return_value={"summary": "Jane remembers test-specific details.", "daily_notes": []},
        ), patch.object(
            realtime_voice,
            "load_session_history",
            return_value=[{"role": "user", "content": "this belongs to Jane"}],
        ), patch.object(realtime_voice.requests, "post", return_value=response):
            token = realtime_voice.create_xai_ephemeral_token(character_id="jane")

        self.assertEqual(token["character_id"], "jane")
        self.assertEqual(token["character_name"], "Jane")
        self.assertIn("Jane is the active test companion.", token["instructions"])
        self.assertIn("Jane remembers test-specific details.", token["instructions"])
        self.assertIn("this belongs to Jane", token["instructions"])

    def test_realtime_transcript_persists_to_chat_memory_and_mempalace(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(memory_store, "DATA_DIR", data_dir), patch.object(session_store, "DATA_DIR", data_dir):
                result = realtime_voice.persist_realtime_voice_transcript(
                    character_id="jane",
                    messages=[
                        {"role": "user", "text": "hey Jane, remember this live turn"},
                        {"role": "assistant", "text": "I remember this live voice turn."},
                    ],
                )
                history = load_session_history("jane")
                memories = memory_store.list_memories("jane", limit=10)

        self.assertTrue(result["ok"])
        self.assertEqual(result["saved_messages"], 2)
        self.assertEqual([item["role"] for item in history[-2:]], ["user", "assistant"])
        self.assertTrue(any("Live voice session captured" in item["summary"] for item in memories))
        self.assertTrue(result["mempalace"]["mempalace"]["export_exists"])


if __name__ == "__main__":
    unittest.main()
