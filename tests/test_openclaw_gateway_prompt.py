import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.services import openclaw_gateway
from backend.services.openclaw_gateway import build_lilly_system_prompt


class OpenClawPromptTests(unittest.TestCase):
    def test_build_lilly_system_prompt_includes_nsfw_profile_when_enabled(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            persona_dir = workspace / "personas"
            character_memory_dir = workspace / "MEMORY" / "characters" / "lilly"
            persona_dir.mkdir(parents=True, exist_ok=True)
            character_memory_dir.mkdir(parents=True, exist_ok=True)
            (persona_dir / "lilly.md").write_text("Warm, flirty companion.", encoding="utf-8")
            (character_memory_dir / "nsfw_profile.md").write_text(
                "Lilly is comfortable with consensual adult content when invited.",
                encoding="utf-8",
            )

            with patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False), patch(
                "backend.services.openclaw_gateway.build_chat_prompt",
                return_value={
                    "sections": {
                        "state_prompt": (
                            "Current relational state:\n"
                            "- Current visual presentation: Outfit: Office Heat; Face/expression: sultry"
                        ),
                        "memory_prompt": "",
                    }
                },
            ), patch(
                "backend.services.openclaw_gateway.get_supermemory_profile_safe",
                return_value=None,
            ), patch(
                "backend.services.openclaw_gateway.load_character_state",
                return_value={
                    "trust": 0.4,
                    "affection": 0.5,
                    "mood": "warm",
                    "visual_state": {
                        "outfit_name": "Office Heat",
                        "expression": "sultry",
                    },
                },
            ), patch(
                "backend.services.openclaw_gateway.load_config",
                return_value={"experience": {"tone_mode": "playful", "nsfw_on": True}, "supermemory": {"enabled": False}},
            ):
                prompt = build_lilly_system_prompt("lilly", query="tell me something hot", nsfw=True)

        self.assertIn("consensual adult content", prompt)
        self.assertIn("first-person intimacy", prompt.lower())
        self.assertIn("Current visual presentation", prompt)
        self.assertIn("Office Heat", prompt)
        self.assertIn("sultry", prompt)

    def test_stream_bypasses_openclaw_gateway_when_deepseek_is_active(self):
        with patch(
            "backend.services.openclaw_gateway.load_config",
            return_value={"llm": {"provider": "deepseek"}, "openclaw": {"enabled": True}},
        ), patch(
            "backend.services.openclaw_gateway.build_chat_messages",
            return_value=[{"role": "user", "content": "hello"}],
        ), patch(
            "backend.services.openclaw_gateway.chat_stream",
            return_value=iter(["deepseek reply"]),
        ) as chat_stream, patch(
            "backend.services.openclaw_gateway.resolve_gateway_settings",
        ) as resolve_gateway_settings:
            chunks = list(openclaw_gateway.stream_chat_completion("lilly", "hello"))

        self.assertEqual(chunks, ["deepseek reply"])
        chat_stream.assert_called_once()
        resolve_gateway_settings.assert_not_called()


if __name__ == "__main__":
    unittest.main()
