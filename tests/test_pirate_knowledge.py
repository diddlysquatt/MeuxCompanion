import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.services import graydient_image, pirate_knowledge
from backend.services.openclaw_gateway import build_lilly_system_prompt
from backend.services.pirate_knowledge import (
    MAX_CHAT_HINT_CHARS,
    MAX_KNOWLEDGE_CHARS,
    chat_image_hint,
    infer_concept_category,
    looks_image_related,
    relevant_knowledge,
)
from backend.services.prompt_builder import build_chat_prompt


class RelevantKnowledgeTests(unittest.TestCase):
    def test_photoreal_query_returns_photoreal_guidance(self):
        result = relevant_knowledge("a photorealistic beach photo of a woman at sunset")
        self.assertIn("dpm2m", result)
        self.assertIn("CFG 4-5", result)
        # The photoreal lane must not drag in pony score-tag conventions.
        self.assertNotIn("score_9", result)

    def test_anime_query_returns_booru_guidance(self):
        result = relevant_knowledge("an anime girl in a maid dress")
        self.assertIn("danbooru", result)
        self.assertIn("masterpiece, best quality", result)

    def test_pony_category_returns_score_tag_guidance(self):
        result = relevant_knowledge("a cute character on the couch", concept_category="pony")
        self.assertIn("score_9, score_8_up, score_7_up", result)

    def test_vpred_concept_gets_vpred_rules(self):
        result = relevant_knowledge("vibrant glowing girl <noobai135v3-xl> vpred")
        self.assertIn("k_euler", result)
        self.assertIn("NOT ancestral", result)
        self.assertIn("NO Karras", result)

    def test_upscale_query_returns_upscale_section(self):
        result = relevant_knowledge("can you upscale this to be sharper")
        self.assertIn("/highdef", result)
        self.assertIn("SUPIR", result)

    def test_result_is_capped_and_limited_to_three_sections(self):
        result = relevant_knowledge(
            "photo realistic anime pony lora upscale batch full body karras flux danbooru selfie"
        )
        self.assertTrue(result)
        self.assertLessEqual(len(result), MAX_KNOWLEDGE_CHARS)

    def test_unrelated_text_returns_empty(self):
        self.assertEqual(relevant_knowledge("how are you feeling today"), "")

    def test_category_alone_is_enough(self):
        result = relevant_knowledge("", concept_category="illustrious")
        self.assertIn("danbooru", result)


class ModelRecipeTests(unittest.TestCase):
    """MODEL RECIPES sections (recipe_*) added 2026-06-10 must be retrievable."""

    def test_western_cartoon_token_returns_cartoon_recipe(self):
        result = relevant_knowledge("a cute portrait <western-cartoon2-xl> cartoon style")
        self.assertIn("western-cartoon2-xl", result)
        self.assertIn("CFG 3-5", result)
        self.assertIn("cel shading", result)

    def test_lustify_recipe_includes_camera_tag_guidance(self):
        result = relevant_knowledge("an explicit photo with <lustify7-xl>")
        self.assertIn("Polaroid", result)
        self.assertIn("biglust-lora-xl", result)

    def test_rouwei_recipe_flags_vpred_lane(self):
        result = relevant_knowledge("render her with rouwei")
        self.assertIn("plain Euler", result)
        self.assertIn("rouwei-epsilon06-xl", result)

    def test_animagine_recipe_orders_quality_tags_last(self):
        result = relevant_knowledge("animagine picture of a girl", concept_category="animagine")
        self.assertIn("high score, great score", result)

    def test_recipes_stay_within_injection_cap(self):
        result = relevant_knowledge("juggernaut realvis lustify bigasp cyberreal photo")
        self.assertTrue(result)
        self.assertLessEqual(len(result), MAX_KNOWLEDGE_CHARS)


class InferConceptCategoryTests(unittest.TestCase):
    def test_token_families(self):
        self.assertEqual(infer_concept_category("<noobai135v3-xl>"), "noobai")
        self.assertEqual(infer_concept_category("<wai-nsfw12-ill-xl>"), "illustrious")
        self.assertEqual(infer_concept_category("<prefect5-xl>"), "pony")
        self.assertEqual(infer_concept_category("<realvis5-xl>"), "realistic")
        self.assertEqual(infer_concept_category("<nova3dcg9-xl>"), "semi_real")
        self.assertIsNone(infer_concept_category(""))
        self.assertIsNone(infer_concept_category("just a sunset"))

    def test_round_two_token_families(self):
        # 2026-06-10 catalog additions (Western Cartoon hunt + newest-model sweep).
        self.assertEqual(infer_concept_category("<western-cartoon2-xl>"), "illustrious")
        self.assertEqual(infer_concept_category("<nova-cartoon6-xl>"), "illustrious")
        self.assertEqual(infer_concept_category("<rouwei080-xl>"), "noobai")
        self.assertEqual(infer_concept_category("<miaomiao-harem195-xl>"), "illustrious")
        self.assertEqual(infer_concept_category("<phonyponypepperoni5-xl>"), "pony")
        self.assertEqual(infer_concept_category("<stoiqo-pro-xl>"), "realistic")
        self.assertEqual(infer_concept_category("<afrodite-flux>"), "flux")
        self.assertEqual(infer_concept_category("<partist-realwestern>"), "realistic")


class ChatImageHintTests(unittest.TestCase):
    def test_triggers_on_image_messages(self):
        for message in (
            "can you render a selfie of you at the beach",
            "show me what you look like tonight",
            "generate a pic of us together",
            "draw yourself as a catgirl",
            "send me a photo in that dress",
        ):
            hint = chat_image_hint(message)
            self.assertTrue(hint, message)
            self.assertLessEqual(len(hint), MAX_CHAT_HINT_CHARS, message)
            self.assertIn("Pirate Diffusion", hint)

    def test_silent_on_non_image_messages(self):
        for message in (
            "how was your day?",
            "let's plan dinner for tomorrow",
            "tell me a story about the sea",
            "",
            "[system: refresh state] make an image",
        ):
            self.assertEqual(chat_image_hint(message), "", message)
            self.assertFalse(looks_image_related(message), message)

    def test_hint_steers_lane_by_vibe(self):
        self.assertIn("anime", chat_image_hint("draw me an anime waifu").lower())
        self.assertIn("photoreal", chat_image_hint("send a realistic photo of you").lower())


class PromptBuilderInjectionTests(unittest.TestCase):
    def _build(self, message: str) -> dict:
        character = {"id": "jane", "name": "Jane"}
        with patch("backend.services.prompt_builder.load_character", return_value=character), patch(
            "backend.services.prompt_builder.ensure_memory_store"
        ), patch(
            "backend.services.prompt_builder.build_system_prompt", return_value="persona prompt"
        ), patch(
            "backend.services.prompt_builder.load_character_state", return_value={}
        ), patch(
            "backend.services.prompt_builder.format_state_prompt", return_value=""
        ), patch(
            "backend.services.prompt_builder.retrieve_relevant_memories", return_value=[]
        ), patch(
            "backend.services.prompt_builder.format_memory_prompt", return_value=""
        ), patch(
            "backend.services.prompt_builder.load_session_history", return_value=[]
        ):
            return build_chat_prompt("jane", message)

    def test_image_message_injects_per_turn_hint(self):
        prompt = self._build("send me a photo of you in the kitchen")
        system_texts = [m["content"] for m in prompt["messages"] if m["role"] == "system"]
        self.assertTrue(any("Pirate Diffusion" in text for text in system_texts))
        self.assertTrue(prompt["sections"]["pirate_image_hint"])

    def test_plain_message_does_not_inject(self):
        prompt = self._build("tell me about your morning")
        system_texts = [m["content"] for m in prompt["messages"] if m["role"] == "system"]
        self.assertFalse(any("Pirate Diffusion" in text for text in system_texts))
        self.assertEqual(prompt["sections"]["pirate_image_hint"], "")


class LillySystemPromptHintTests(unittest.TestCase):
    def test_hint_section_flows_into_lilly_prompt(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir) / "workspace"
            (workspace / "personas").mkdir(parents=True, exist_ok=True)
            (workspace / "personas" / "lilly.md").write_text("Warm, flirty companion.", encoding="utf-8")

            with patch.dict("os.environ", {"LILLY_OPENCLAW_WORKSPACE": str(workspace)}, clear=False), patch(
                "backend.services.openclaw_gateway.build_chat_prompt",
                return_value={
                    "sections": {
                        "state_prompt": "",
                        "memory_prompt": "",
                        "pirate_image_hint": "PIRATE-HINT-MARKER Pirate Diffusion is available.",
                    }
                },
            ), patch(
                "backend.services.openclaw_gateway.get_supermemory_profile_safe",
                return_value=None,
            ), patch(
                "backend.services.openclaw_gateway.load_character_state",
                return_value={"trust": 0.4, "affection": 0.5, "mood": "warm"},
            ), patch(
                "backend.services.openclaw_gateway.load_config",
                return_value={
                    "experience": {"tone_mode": "playful", "nsfw_on": False},
                    "supermemory": {"enabled": False},
                },
            ):
                prompt = build_lilly_system_prompt("lilly", query="send me a selfie", nsfw=False)

        self.assertIn("PIRATE-HINT-MARKER", prompt)


class DraftPromptKnowledgeTests(unittest.TestCase):
    def test_drafting_prompt_includes_family_knowledge(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette companion",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_character", return_value=character), patch.object(
            graydient_image, "llm_chat", return_value="1girl, solo, maid, smiling"
        ) as llm_chat:
            result = graydient_image.draft_pirate_image_prompt(
                character_id="jane",
                user_request="anime maid portrait",
                style_label="Illustrious",
                concept_tokens=["<wai-nsfw12-ill-xl>"],
            )

        self.assertEqual(result["source"], "llm")
        system_content = llm_chat.call_args.args[0][0]["content"]
        self.assertIn("Pirate Diffusion conventions", system_content)
        # Illustrious lane: booru tagging + masterpiece quality prefix guidance.
        self.assertIn("masterpiece, best quality", system_content)
        self.assertIn("danbooru", system_content)

    def test_photoreal_draft_gets_photoreal_knowledge(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette companion",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_character", return_value=character), patch.object(
            graydient_image, "llm_chat", return_value="a candid photo of Jane at the beach"
        ) as llm_chat:
            graydient_image.draft_pirate_image_prompt(
                character_id="jane",
                user_request="realistic photo of you at the beach",
                style_label="Photoreal SDXL",
                concept_tokens=["<realvis5-xl>"],
            )

        system_content = llm_chat.call_args.args[0][0]["content"]
        self.assertIn("CFG 4-5", system_content)
        self.assertNotIn("score_9, score_8_up, score_7_up (at least", system_content)


if __name__ == "__main__":
    unittest.main()
