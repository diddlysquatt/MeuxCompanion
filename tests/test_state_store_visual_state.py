import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.services import memory_store
from backend.services.state_store import (
    format_state_prompt,
    load_character_state,
    save_character_state,
    update_character_reply_expression,
    update_character_visual_state,
    update_character_visual_state_from_action,
)


class StateStoreVisualStateTests(unittest.TestCase):
    def test_save_and_load_visual_state(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                save_character_state(
                    "lilly",
                    {
                        "visual_state": {
                            "asset_id": "asset_soft",
                            "category": "soft",
                            "expression": "soft_smile",
                            "source": "manual_asset",
                        }
                    },
                )

                state = load_character_state("lilly")

        self.assertEqual(state["visual_state"]["asset_id"], "asset_soft")
        self.assertEqual(state["visual_state"]["category"], "soft")
        self.assertEqual(state["visual_state"]["expression"], "soft_smile")
        self.assertEqual(state["visual_state"]["source"], "manual_asset")

    def test_update_visual_state_from_action_merges_outfit_and_expression(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                update_character_visual_state(
                    "lilly",
                    {
                        "asset_id": "asset_office",
                        "category": "office",
                        "source": "manual_asset",
                    },
                )
                updated = update_character_visual_state_from_action(
                    "lilly",
                    {
                        "preview_asset_id": "asset_teasing",
                        "outfit_id": "outfit_after_dark",
                        "outfit_name": "After Dark",
                        "category": "teasing",
                        "expression_key": "sultry",
                        "source": "user_request",
                    },
                )

        self.assertEqual(updated["visual_state"]["asset_id"], "asset_teasing")
        self.assertEqual(updated["visual_state"]["outfit_id"], "outfit_after_dark")
        self.assertEqual(updated["visual_state"]["outfit_name"], "After Dark")
        self.assertEqual(updated["visual_state"]["category"], "teasing")
        self.assertEqual(updated["visual_state"]["expression"], "sultry")
        self.assertEqual(updated["visual_state"]["source"], "user_request")
        self.assertEqual(updated["previous_visual_state"]["asset_id"], "asset_office")
        self.assertEqual(updated["previous_visual_state"]["category"], "office")

    def test_previous_visual_state_is_not_overwritten_when_visual_signature_is_unchanged(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                update_character_visual_state(
                    "lilly",
                    {
                        "asset_id": "asset_teasing",
                        "category": "teasing",
                        "expression": "sultry",
                        "source": "manual_asset",
                    },
                )
                update_character_visual_state(
                    "lilly",
                    {
                        "asset_id": "asset_teasing",
                        "category": "teasing",
                        "expression": "sultry",
                        "source": "chat_request",
                    },
                )
                state = load_character_state("lilly")

        self.assertIsNone(state["previous_visual_state"]["asset_id"])

    def test_reply_expression_updates_current_face_without_overwriting_previous_look(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                update_character_visual_state(
                    "lilly",
                    {
                        "asset_id": "asset_soft",
                        "category": "soft",
                        "expression": "soft_smile",
                        "source": "manual_asset",
                    },
                )
                update_character_visual_state(
                    "lilly",
                    {
                        "asset_id": "asset_office",
                        "category": "office",
                        "expression": "flirty",
                        "source": "manual_asset",
                    },
                )
                state = update_character_reply_expression("lilly", "teasing")

        self.assertEqual(state["visual_state"]["asset_id"], "asset_office")
        self.assertEqual(state["visual_state"]["category"], "office")
        self.assertEqual(state["visual_state"]["expression"], "teasing")
        self.assertEqual(state["previous_visual_state"]["asset_id"], "asset_soft")
        self.assertEqual(state["previous_visual_state"]["expression"], "soft_smile")

    def test_format_state_prompt_includes_previous_visual_context(self):
        prompt = format_state_prompt(
            {
                "mood": "warm",
                "trust": 0.52,
                "affection": 0.68,
                "energy": 0.73,
                "relationship_summary": "Playful and close.",
                "visual_state": {
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "flirty",
                },
                "previous_visual_state": {
                    "outfit_name": "Soft Hours",
                    "category": "soft",
                    "expression": "soft_smile",
                },
            }
        )

        self.assertIn("Current visual presentation: Outfit: Office Heat; Face/expression: flirty", prompt)
        self.assertIn("Previous visual presentation: Outfit: Soft Hours; Face/expression: soft smile", prompt)
        self.assertIn("Use this only for follow-ups like going back, softening, or adjusting the last look.", prompt)


if __name__ == "__main__":
    unittest.main()
