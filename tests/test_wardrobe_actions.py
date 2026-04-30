import unittest
from unittest.mock import patch

from backend.services.wardrobe_actions import resolve_wardrobe_request


class WardrobeActionTests(unittest.TestCase):
    def test_resolves_saved_outfit_and_expression_from_user_request(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                    "expression_base_asset_id": "asset_office",
                    "expression_variants": {"sultry": "asset_sultry"},
                    "talk_variants": {"sultry": "asset_sultry_talk"},
                    "look_pack_status": "partial",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch into the office heat look and make it sultry.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["expression_key"], "sultry")
        self.assertEqual(action["expression_base_asset_id"], "asset_office")
        self.assertEqual(action["expression_variants"]["sultry"], "asset_sultry")
        self.assertEqual(action["talk_variants"]["sultry"], "asset_sultry_talk")
        self.assertEqual(action["look_pack_status"], "partial")

    def test_resolves_category_when_no_named_outfit_matches(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True},
                {"id": "asset_casual", "category": "casual", "is_primary": False},
            ],
        ):
            action = resolve_wardrobe_request(
                "Put her in something soft and cozy.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["expression_key"], "soft_smile")

    def test_prefers_specific_expression_phrase_over_generic_smile(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office_primary", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "switch to the office look and give me a flirty smile",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["expression_key"], "flirty")

    def test_ignores_unusable_category_primary_when_selecting_preview_asset(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_broken_office", "category": "office", "is_primary": True, "image_usable": False},
                {"id": "asset_healthy_office", "category": "office", "is_primary": False, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "switch to the office look",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_healthy_office")

    def test_allows_implied_visual_request_without_literal_look_verbs(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {},
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
                {"id": "asset_casual", "category": "casual", "is_primary": False, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Could you do something sexier tonight?",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "teasing")
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["expression_key"], "teasing")

    def test_falls_back_to_nearest_available_category_visual(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
                {"id": "asset_soft", "category": "soft", "is_primary": False, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Show me something more after dark.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "bedroom")
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["expression_key"], "sultry")

    def test_recognizes_adult_expression_aliases(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look and give me a naughty smirk.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["expression_key"], "smirk")

    def test_applies_default_expression_for_named_outfit_when_none_requested(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch into the office heat look.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["expression_key"], "focused")

    def test_revert_request_uses_previous_visual_state(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_current",
                    "category": "teasing",
                    "expression": "sultry",
                },
                "previous_visual_state": {
                    "asset_id": "asset_previous",
                    "outfit_id": "outfit_previous",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "flirty",
                },
            },
        ):
            action = resolve_wardrobe_request(
                "Go back to the last look.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_previous")
        self.assertEqual(action["outfit_id"], "outfit_previous")
        self.assertEqual(action["outfit_name"], "Office Heat")
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["expression_key"], "flirty")
        self.assertEqual(action["source"], "revert_request")

    def test_keep_current_outfit_but_make_it_sexier_preserves_current_look(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "outfit_id": "outfit_office_heat",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Keep this outfit but make it sexier.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["outfit_name"], "Office Heat")
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["expression_key"], "teasing")
        self.assertEqual(action["source"], "continuity_request")

    def test_same_look_with_expression_request_keeps_current_asset(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "soft_smile",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Same look, just give me a naughty smirk.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["expression_key"], "smirk")
        self.assertEqual(action["source"], "continuity_request")

    def test_make_it_softer_preserves_current_visual_and_changes_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "outfit_id": "outfit_office_heat",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Make it softer.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["outfit_name"], "Office Heat")
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["expression_key"], "soft_smile")
        self.assertEqual(action["source"], "continuity_request")

    def test_make_it_more_casual_switches_category_from_current_visual(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "outfit_id": "outfit_office_heat",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_casual", "category": "casual", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Make it more casual.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_casual")
        self.assertEqual(action["category"], "casual")
        self.assertEqual(action["expression_key"], "playful")
        self.assertEqual(action["source"], "continuity_request")

    def test_keep_office_vibe_but_make_it_more_daring_preserves_current_look(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "outfit_id": "outfit_office_heat",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Keep the office vibe but make it a little more daring.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["outfit_name"], "Office Heat")
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["expression_key"], "teasing")
        self.assertEqual(action["source"], "continuity_request")

    def test_keep_soft_vibe_but_more_innocent_preserves_current_look(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "soft_smile",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Same vibe, just make it more innocent.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["expression_key"], "soft_smile")
        self.assertEqual(action["source"], "continuity_request")

    def test_slip_into_something_lacy_resolves_lingerie_category(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
                {"id": "asset_soft", "category": "soft", "is_primary": False, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Slip into something lacy tonight.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "lingerie")
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["expression_key"], "sultry")

    def test_make_it_more_revealing_switches_to_lingerie_from_current_visual(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "outfit_id": "outfit_office_heat",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Make it more revealing.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "lingerie")
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["expression_key"], "sultry")
        self.assertEqual(action["source"], "continuity_request")

    def test_keep_the_vibe_but_make_it_more_after_dark_switches_category(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "soft_smile",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Keep the vibe but make it more after dark.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "bedroom")
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["expression_key"], "sultry")
        self.assertEqual(action["source"], "continuity_request")

    def test_make_it_classier_switches_to_office_category(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_casual",
                    "category": "casual",
                    "expression": "playful",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_casual", "category": "casual", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Make it classier.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "focused")
        self.assertEqual(action["source"], "continuity_request")

    def test_take_something_off_switches_to_lingerie_category(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Take something off.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "lingerie")
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["expression_key"], "sultry")
        self.assertEqual(action["source"], "continuity_request")

    def test_keep_it_wholesome_switches_to_soft_category(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_teasing",
                    "category": "teasing",
                    "expression": "teasing",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Keep it wholesome.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["expression_key"], "soft_smile")
        self.assertEqual(action["source"], "continuity_request")

    def test_same_look_make_it_bratty_maps_to_mischievous_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_teasing",
                    "category": "teasing",
                    "expression": "teasing",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Same look, just make it bratty.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_teasing")
        self.assertEqual(action["category"], "teasing")
        self.assertEqual(action["expression_key"], "mischievous")
        self.assertEqual(action["source"], "continuity_request")

    def test_switch_to_office_look_and_make_it_bossy_maps_to_smirk(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look and make it bossy.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "smirk")

    def test_give_me_an_innocent_look_maps_to_soft_smile(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Give me an innocent look.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["expression_key"], "soft_smile")

    def test_give_me_a_romantic_look_maps_to_tender_expression(self):
        with patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Give me a romantic look.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["expression_key"], "tender")

    def test_same_look_but_needier_maps_to_longing(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "tender",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Same look, but make it needier.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["expression_key"], "longing")
        self.assertEqual(action["source"], "continuity_request")

    def test_switch_to_new_look_but_keep_that_smile_preserves_current_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but keep that smile.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "flirty")
        self.assertEqual(action["source"], "user_request")

    def test_make_it_more_casual_but_keep_same_face_preserves_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "outfit_id": "outfit_office_heat",
                    "outfit_name": "Office Heat",
                    "category": "office",
                    "expression": "smirk",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_casual", "category": "casual", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Make it more casual but keep the same face.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "casual")
        self.assertEqual(action["preview_asset_id"], "asset_casual")
        self.assertEqual(action["expression_key"], "smirk")
        self.assertEqual(action["source"], "continuity_request")

    def test_switch_to_new_look_but_keep_same_vibe_preserves_current_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "teasing",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but keep the same vibe.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "teasing")
        self.assertEqual(action["source"], "user_request")

    def test_switch_to_office_look_but_keep_it_playful_maps_to_playful_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "soft_smile",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but keep it playful.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "playful")

    def test_make_it_more_casual_and_dreamy_maps_to_dreamy_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_office",
                    "category": "office",
                    "expression": "focused",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_casual", "category": "casual", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Make it more casual and dreamy.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "casual")
        self.assertEqual(action["preview_asset_id"], "asset_casual")
        self.assertEqual(action["expression_key"], "dreamy")
        self.assertEqual(action["source"], "continuity_request")

    def test_keep_this_outfit_but_make_the_face_dreamier_anchors_current_look(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Keep this outfit but make the face dreamier.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["expression_key"], "dreamy")
        self.assertEqual(action["source"], "continuity_request")

    def test_switch_to_office_look_keep_that_smile_but_make_it_dreamier_prefers_new_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look, keep that smile, but make it dreamier.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "dreamy")
        self.assertEqual(action["source"], "user_request")

    def test_switch_to_office_look_but_keep_it_wholesome_keeps_office_target(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but keep it wholesome.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "soft_smile")
        self.assertEqual(action["source"], "user_request")

    def test_switch_to_office_look_but_make_it_more_after_dark_keeps_office_target(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_teasing", "category": "teasing", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but make it more after dark.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "sultry")
        self.assertEqual(action["source"], "user_request")

    def test_switch_to_office_look_but_make_it_more_casual_keeps_office_target(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
                {"id": "asset_casual", "category": "casual", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but make it more casual.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["category"], "office")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "playful")
        self.assertEqual(action["source"], "user_request")

    def test_named_outfit_later_expression_refinement_wins(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to Office Heat but keep it playful and make it more dreamy.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "dreamy")

    def test_named_outfit_later_direct_expression_wins_over_earlier_relative(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to Office Heat and make it more dreamy but keep it playful.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "playful")

    def test_named_outfit_later_direct_expression_wins_over_earlier_direct_expression(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to Office Heat and keep it playful and romantic.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "tender")

    def test_named_outfit_reverse_direct_expression_order_still_tracks_latest_refinement(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to Office Heat and keep it romantic and playful.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "playful")

    def test_keep_current_outfit_with_multiple_direct_face_words_prefers_latest_direct_face(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Keep this outfit but make the face teasing and tender.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["preview_asset_id"], "asset_soft")
        self.assertEqual(action["category"], "soft")
        self.assertEqual(action["expression_key"], "tender")
        self.assertEqual(action["source"], "continuity_request")

    def test_named_outfit_later_innocent_refinement_wins_over_earlier_flirty(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but make it flirty and innocent.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "soft_smile")

    def test_named_outfit_earlier_innocent_refinement_yields_to_later_flirty(self):
        with patch(
            "backend.services.wardrobe_actions.load_character_state",
            return_value={
                "visual_state": {
                    "asset_id": "asset_soft",
                    "category": "soft",
                    "expression": "flirty",
                },
                "previous_visual_state": {},
            },
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_outfits",
            return_value=[
                {
                    "id": "outfit_office_heat",
                    "name": "Office Heat",
                    "tags": ["office", "sexy"],
                    "preview_asset_id": "asset_office",
                }
            ],
        ), patch(
            "backend.services.wardrobe_actions.list_avatar_assets",
            return_value=[
                {"id": "asset_soft", "category": "soft", "is_primary": True, "image_usable": True},
                {"id": "asset_office", "category": "office", "is_primary": True, "image_usable": True},
            ],
        ):
            action = resolve_wardrobe_request(
                "Switch to the office look but make it innocent and flirty.",
                character_id="lilly",
            )

        self.assertIsNotNone(action)
        self.assertEqual(action["outfit_id"], "outfit_office_heat")
        self.assertEqual(action["preview_asset_id"], "asset_office")
        self.assertEqual(action["expression_key"], "flirty")


if __name__ == "__main__":
    unittest.main()
