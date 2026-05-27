import unittest
from unittest.mock import patch

from backend.services import avatar_assets as avatar_service


class GenerationRouteSummaryTests(unittest.TestCase):
    def test_sfw_base_route_reports_ignored_loras_and_draft_destination(self):
        config = {
            "avatar": {
                "provider": "fal",
                "default_model": "fal-ai/ideogram/character",
                "edit_model": "fal-ai/flux-pro/kontext",
                "fallback_models": ["fal-ai/recraft-v3"],
            }
        }

        with patch.object(avatar_service, "load_config", return_value=config), patch.object(
            avatar_service, "_get_fal_key", return_value="fal_secret"
        ):
            route = avatar_service.resolve_generation_route(
                job_type="new_base",
                character_id="cindy",
                nsfw=False,
                base_model="fal-ai/ideogram/character",
                loras=[{"path": "https://example.test/identity.safetensors", "scale": 0.8}],
            )

        self.assertEqual(route["job_type"], "new_base")
        self.assertEqual(route["character_id"], "cindy")
        self.assertEqual(route["provider"], "fal")
        self.assertEqual(route["endpoint"], "fal-ai/ideogram/character")
        self.assertEqual(route["model"], "fal-ai/ideogram/character")
        self.assertEqual(route["destination"], "Drafts")
        self.assertEqual(route["input_source"], "Prompt only")
        self.assertFalse(route["requested_adult_state"])
        self.assertFalse(route["lora_support"])
        self.assertEqual(route["loras_sent"], [])
        self.assertEqual(route["loras_ignored"][0]["reason"], "endpoint_unsupported")
        self.assertEqual(route["fallback"], ["fal-ai/recraft-v3"])
        self.assertTrue(route["provider_key_configured"])
        self.assertNotIn("fal_secret", str(route))

    def test_adult_lora_route_reports_sent_lora_and_sanitized_reference(self):
        config = {
            "avatar": {
                "provider": "fal",
                "default_model": "fal-ai/ideogram/character",
                "edit_model": "fal-ai/flux-pro/kontext",
                "nsfw_default_model": "fal-ai/flux-2/lora",
                "nsfw_edit_model": "fal-ai/flux-2/lora",
                "nsfw_fallback_models": ["fal-ai/flux-lora"],
            }
        }
        reference = {
            "id": "base_001",
            "character_id": "cindy",
            "category": "teasing",
            "image_status": "ok",
            "image_usable": True,
            "local_path": "C:/secret/path/base.jpg",
            "source_url": "https://signed.example.test/private.jpg",
        }

        with patch.object(avatar_service, "load_config", return_value=config), patch.object(
            avatar_service, "_get_fal_key", return_value="fal_secret"
        ), patch.object(avatar_service, "get_avatar_asset", return_value=reference):
            route = avatar_service.resolve_generation_route(
                job_type="expression_pack",
                character_id="cindy",
                nsfw=True,
                input_asset_id="base_001",
                loras=[{"path": "https://example.test/identity.safetensors", "scale": 0.8}],
            )

        self.assertTrue(route["requested_adult_state"])
        self.assertEqual(route["adult_support"], "adult-capable-stopgap")
        self.assertTrue(route["lora_support"])
        self.assertEqual(route["loras_sent"][0]["scale"], 0.8)
        self.assertEqual(route["loras_ignored"], [])
        self.assertEqual(route["reference_image"]["asset_id"], "base_001")
        self.assertEqual(route["reference_image"]["category"], "teasing")
        self.assertNotIn("local_path", route["reference_image"])
        self.assertNotIn("source_url", route["reference_image"])
        self.assertNotIn("fal_secret", str(route))

    def test_gpt_image_2_payload_uses_fal_low_quality_shape(self):
        base_payload = avatar_service._payload_for_model(
            "openai/gpt-image-2",
            {
                "prompt": "consistent character, waist-up, subtle smile",
                "negative_prompt": "bad anatomy",
                "reference_image_urls": ["https://example.test/base.png"],
                "safety_tolerance": "5",
                "loras": [{"path": "https://example.test/ignored.safetensors", "scale": 0.7}],
                "style": "REALISTIC",
                "aspect_ratio": "3:4",
            },
            loras=[{"path": "https://example.test/ignored.safetensors", "scale": 0.7}],
        )

        self.assertEqual(base_payload["quality"], "low")
        self.assertEqual(base_payload["image_size"], "auto")
        self.assertEqual(base_payload["image_urls"], ["https://example.test/base.png"])
        self.assertNotIn("negative_prompt", base_payload)
        self.assertNotIn("reference_image_urls", base_payload)
        self.assertNotIn("loras", base_payload)
        self.assertNotIn("safety_tolerance", base_payload)

    def test_runpod_route_uses_workflow_and_does_not_require_fal_key(self):
        profile = {
            "id": "lilly_sdxl_realvisxl_private",
            "label": "RealVisXL private realism",
            "supports_loras": True,
            "supports_image_reference": True,
            "adult_private_capable": True,
        }

        with patch.object(avatar_service, "load_config", return_value={"avatar": {"provider": "fal"}}), patch.object(
            avatar_service, "workflow_profile_summary", return_value=profile
        ), patch.object(avatar_service, "runpod_status", return_value={"configured": True}), patch.object(
            avatar_service, "_get_fal_key", return_value=""
        ):
            route = avatar_service.resolve_generation_route(
                job_type="new_base",
                character_id="jane",
                nsfw=True,
                base_model="runpod:lilly_sdxl_realvisxl_private",
                loras=[{"id": "identity", "label": "Identity LoRA", "path": "/runpod-volume/loras/jane.safetensors", "scale": 0.7}],
            )

        self.assertEqual(route["provider"], "runpod")
        self.assertEqual(route["endpoint"], "runpod:lilly_sdxl_realvisxl_private")
        self.assertEqual(route["model"], "RealVisXL private realism")
        self.assertEqual(route["destination"], "RunPod Results")
        self.assertEqual(route["adult_support"], "adult-private")
        self.assertTrue(route["lora_support"])
        self.assertEqual(route["loras_sent"][0]["label"], "Identity LoRA")
        self.assertTrue(route["provider_key_configured"])
        self.assertTrue(route["route_ready"])
        self.assertNotIn("fal_adult_stopgap", route["warnings"])

    def test_graydient_route_reports_pirate_destination_and_sanitized_lora_ignores(self):
        config = {
            "avatar": {"provider": "graydient"},
            "graydient": {"api_key": "gray_secret"},
        }

        with patch.object(avatar_service, "load_config", return_value=config), patch.object(
            avatar_service, "_get_fal_key", return_value=""
        ):
            route = avatar_service.resolve_generation_route(
                job_type="new_base",
                character_id="jane",
                nsfw=True,
                base_model="graydient:render",
                loras=[{"id": "identity", "label": "Identity", "path": "C:/secret/identity.safetensors", "scale": 0.7}],
            )

        self.assertEqual(route["provider"], "graydient")
        self.assertEqual(route["endpoint"], "graydient:render")
        self.assertEqual(route["destination"], "Pirate Drafts")
        self.assertFalse(route["lora_support"])
        self.assertEqual(route["loras_ignored"][0]["reason"], "endpoint_unsupported")
        self.assertEqual(route["adult_support"], "third-party-adult-route")
        self.assertTrue(route["provider_key_configured"])
        self.assertNotIn("gray_secret", str(route))

    def test_gpt_image_2_image_to_image_payload_keeps_source_urls(self):
        edit_payload = avatar_service._payload_for_model(
            "openai/gpt-image-2/edit",
            {
                "prompt": "same character, three-quarter body, laughing expression",
                "image_url": "https://example.test/source.png",
                "negative_prompt": "bad anatomy",
            },
        )

        self.assertEqual(edit_payload["quality"], "low")
        self.assertEqual(edit_payload["image_size"], "auto")
        self.assertEqual(edit_payload["image_urls"], ["https://example.test/source.png"])
        self.assertNotIn("image_url", edit_payload)
        self.assertNotIn("negative_prompt", edit_payload)


if __name__ == "__main__":
    unittest.main()
