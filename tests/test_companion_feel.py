import unittest

from backend.services.companion_feel import (
    build_response_style_prompt,
    get_idle_prompt_bank,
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


if __name__ == "__main__":
    unittest.main()
