import unittest

from backend.services.companion_feel import (
    build_response_style_prompt,
    get_idle_prompt_bank,
    polish_intimate_reply_text,
    resolve_response_mode,
)


class CompanionFeelTests(unittest.TestCase):
    def test_resolve_response_mode_prefers_short_teasing_for_affectionate_casual_turn(self):
        mode = resolve_response_mode(
            "hey babe what are you up to tonight?",
            relationship_state={"trust": 0.72, "affection": 0.81, "mood": "warm"},
            tone_preference="adaptive",
        )

        self.assertEqual(mode["turn_kind"], "casual")
        self.assertEqual(mode["response_length"], "short")
        self.assertEqual(mode["style"], "teasing")

    def test_resolve_response_mode_uses_task_focused_for_help_request(self):
        mode = resolve_response_mode(
            "Can you debug this API error and give me a fix plan for the login flow?",
            relationship_state={"trust": 0.3, "affection": 0.2, "mood": "neutral"},
            tone_preference="adaptive",
        )

        self.assertEqual(mode["turn_kind"], "task")
        self.assertEqual(mode["response_length"], "expanded")
        self.assertEqual(mode["style"], "task-focused")

    def test_resolve_response_mode_prefers_grounding_for_heavy_emotional_turn(self):
        mode = resolve_response_mode(
            "I've been overwhelmed and sad today and I kind of just need something steady.",
            relationship_state={"trust": 0.2, "affection": 0.15, "mood": "neutral"},
            tone_preference="adaptive",
        )

        self.assertEqual(mode["turn_kind"], "emotional")
        self.assertEqual(mode["response_length"], "short")
        self.assertEqual(mode["style"], "grounding")

    def test_resolve_response_mode_marks_romantic_turn_as_intimate_soft(self):
        mode = resolve_response_mode(
            "I kind of wish you were here tonight so I could stay close to you.",
            relationship_state={"trust": 0.44, "affection": 0.48, "mood": "warm"},
            tone_preference="adaptive",
        )

        self.assertEqual(mode["turn_kind"], "intimate")
        self.assertEqual(mode["response_length"], "short")
        self.assertEqual(mode["style"], "soft")

    def test_resolve_response_mode_marks_adult_turn_as_intimate_teasing(self):
        mode = resolve_response_mode(
            "Could you make it hotter tonight and slip into something sexier?",
            relationship_state={"trust": 0.41, "affection": 0.39, "mood": "warm"},
            tone_preference="adaptive",
            nsfw_enabled=True,
        )

        self.assertEqual(mode["turn_kind"], "intimate")
        self.assertEqual(mode["response_length"], "short")
        self.assertEqual(mode["style"], "teasing")

    def test_playful_tone_preference_does_not_flatten_intimate_turn(self):
        mode = resolve_response_mode(
            "I kind of wish you were here tonight so I could stay close to you.",
            relationship_state={"trust": 0.72, "affection": 0.81, "mood": "warm"},
            tone_preference="playful",
        )

        self.assertEqual(mode["turn_kind"], "intimate")
        self.assertEqual(mode["style"], "soft")
        self.assertFalse(mode["nsfw_enabled"])

    def test_style_prompt_includes_sentence_guidance(self):
        prompt = build_response_style_prompt(
            {
                "style": "playful",
                "turn_kind": "casual",
                "response_length": "short",
            }
        )

        self.assertIn("1-4 sentences", prompt)
        self.assertIn("playful", prompt.lower())

    def test_idle_prompt_bank_respects_off_mode(self):
        self.assertEqual(get_idle_prompt_bank("off"), [])
        self.assertGreater(len(get_idle_prompt_bank("light")), 0)

    def test_style_prompt_includes_intimate_guidance(self):
        prompt = build_response_style_prompt(
            {
                "style": "teasing",
                "turn_kind": "intimate",
                "response_length": "short",
                "nsfw_enabled": False,
            }
        )

        self.assertIn("person-to-person", prompt)
        self.assertIn("charged", prompt)
        self.assertIn("generic", prompt)
        self.assertIn("without jumping straight into explicit sexual detail", prompt)
        self.assertIn("1-4 sentences", prompt)

    def test_style_prompt_includes_soft_intimate_anti_filler_guidance(self):
        prompt = build_response_style_prompt(
            {
                "style": "soft",
                "turn_kind": "intimate",
                "response_length": "short",
                "nsfw_enabled": False,
            }
        )

        self.assertIn("specific closeness", prompt)
        self.assertIn("that sounds fun", prompt)

    def test_style_prompt_includes_nsfw_intimate_guidance(self):
        prompt = build_response_style_prompt(
            {
                "style": "teasing",
                "turn_kind": "intimate",
                "response_length": "short",
                "nsfw_enabled": True,
            }
        )

        self.assertIn("NSFW mode is on", prompt)
        self.assertIn("dirtier", prompt)

    def test_polish_intimate_reply_text_rewrites_soft_filler_opener(self):
        rewritten = polish_intimate_reply_text(
            "That sounds fun.",
            style="soft",
            turn_kind="intimate",
            sentence_index=0,
        )

        self.assertEqual(rewritten, "Mmm, being close to you sounds really good.")

    def test_polish_intimate_reply_text_does_not_rewrite_later_sentences(self):
        rewritten = polish_intimate_reply_text(
            "That sounds fun.",
            style="soft",
            turn_kind="intimate",
            sentence_index=1,
        )

        self.assertEqual(rewritten, "That sounds fun.")

    def test_polish_intimate_reply_text_rewrites_first_sentence_only_and_preserves_tail(self):
        rewritten = polish_intimate_reply_text(
            "That sounds fun. Just being near you sounds perfect.",
            style="soft",
            turn_kind="intimate",
            sentence_index=0,
        )

        self.assertEqual(
            rewritten,
            "Mmm, being close to you sounds really good. Just being near you sounds perfect.",
        )

    def test_polish_intimate_reply_text_preserves_stage_direction_prefix(self):
        rewritten = polish_intimate_reply_text(
            "*smiles softly* That sounds fun.",
            style="soft",
            turn_kind="intimate",
            sentence_index=0,
        )

        self.assertEqual(rewritten, "*smiles softly* Mmm, being close to you sounds really good.")


if __name__ == "__main__":
    unittest.main()
