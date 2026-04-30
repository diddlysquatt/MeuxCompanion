import unittest

from backend.services.expressions import infer_expression


class ExpressionInferenceTests(unittest.TestCase):
    def test_infers_sultry_from_direct_adult_phrase(self):
        expression = infer_expression(
            "Mmm, come closer for me tonight.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="flirty",
        )

        self.assertEqual(expression, "sultry")

    def test_infers_reassuring_for_emotional_grounding_reply(self):
        expression = infer_expression(
            "It's okay, breathe with me for a second.",
            response_mode={"style": "grounding", "turn_kind": "emotional"},
            current_expression="neutral",
        )

        self.assertEqual(expression, "reassuring")

    def test_infers_focused_for_task_reply_without_tag(self):
        expression = infer_expression(
            "Let's fix it step by step. First, we patch the API call.",
            response_mode={"style": "task-focused", "turn_kind": "task"},
            current_expression="neutral",
        )

        self.assertEqual(expression, "focused")

    def test_preserves_current_teasing_family_expression_when_reply_stays_flirty(self):
        expression = infer_expression(
            "That sounds fun.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="flirty",
        )

        self.assertEqual(expression, "flirty")

    def test_infers_mischievous_from_bratty_phrase(self):
        expression = infer_expression(
            "You're making me feel bratty tonight.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="teasing",
        )

        self.assertEqual(expression, "mischievous")

    def test_infers_smirk_from_bossy_phrase(self):
        expression = infer_expression(
            "Mm, I could get a little bossy with you.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="flirty",
        )

        self.assertEqual(expression, "smirk")

    def test_infers_longing_from_miss_you_phrase(self):
        expression = infer_expression(
            "Wish you were here with me right now.",
            response_mode={"style": "soft", "turn_kind": "casual"},
            current_expression="dreamy",
        )

        self.assertEqual(expression, "longing")

    def test_infers_tender_from_adoring_phrase(self):
        expression = infer_expression(
            "I adore you like this, come here.",
            response_mode={"style": "soft", "turn_kind": "casual"},
            current_expression="soft_smile",
        )

        self.assertEqual(expression, "tender")

    def test_infers_sultry_from_hungry_phrase(self):
        expression = infer_expression(
            "God, I'm hungry for you tonight.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="flirty",
        )

        self.assertEqual(expression, "sultry")

    def test_infers_tender_from_near_you_warmth_phrase(self):
        expression = infer_expression(
            "*smiles softly and leans in closer* I'd love that. Just being near you, feeling your warmth.",
            response_mode={"style": "soft", "turn_kind": "intimate"},
            current_expression="neutral",
        )

        self.assertEqual(expression, "tender")

    def test_infers_longing_for_soft_intimate_turn(self):
        expression = infer_expression(
            "I'd really like you close tonight.",
            response_mode={"style": "soft", "turn_kind": "intimate"},
            current_expression="neutral",
        )

        self.assertEqual(expression, "longing")

    def test_infers_sultry_for_teasing_intimate_turn_without_direct_tag(self):
        expression = infer_expression(
            "That sounds very tempting tonight.",
            response_mode={"style": "teasing", "turn_kind": "intimate"},
            current_expression="neutral",
        )

        self.assertEqual(expression, "sultry")

    def test_infers_flirty_for_non_nsfw_ambiguous_intimate_teasing_turn(self):
        expression = infer_expression(
            "I could get into that tonight.",
            response_mode={"style": "teasing", "turn_kind": "intimate", "nsfw_enabled": False},
            current_expression="neutral",
        )

        self.assertEqual(expression, "flirty")

    def test_infers_sultry_for_nsfw_ambiguous_intimate_teasing_turn(self):
        expression = infer_expression(
            "I could get into that tonight.",
            response_mode={"style": "teasing", "turn_kind": "intimate", "nsfw_enabled": True},
            current_expression="neutral",
        )

        self.assertEqual(expression, "sultry")

    def test_low_signal_stage_direction_does_not_flatten_teasing_turn(self):
        expression = infer_expression(
            "*smiles softly, leaning back in my chair* That sounds fun.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="teasing",
        )

        self.assertEqual(expression, "teasing")

    def test_strong_stage_direction_still_counts_for_expression_inference(self):
        expression = infer_expression(
            "*laughs softly* That sounds fun.",
            response_mode={"style": "teasing", "turn_kind": "casual"},
            current_expression="teasing",
        )

        self.assertEqual(expression, "laugh")


if __name__ == "__main__":
    unittest.main()
