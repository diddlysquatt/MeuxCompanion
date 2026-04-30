import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import avatar_assets as avatar_service
from backend.services import config as config_service


class AvatarOutfitTests(unittest.TestCase):
    def test_nsfw_generation_uses_nsfw_models_and_negative_prompt(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            asset_root = Path(tmpdir) / "avatar_assets"
            (asset_root / "lilly").mkdir(parents=True, exist_ok=True)

            custom_config = {
                **config_service.DEFAULT_CONFIG,
                "avatar": {
                    **config_service.DEFAULT_CONFIG["avatar"],
                    "provider": "fal",
                    "nsfw_default_model": "fal-ai/flux/dev",
                    "nsfw_edit_model": "fal-ai/flux-pro/kontext",
                    "fallback_models": ["fal-ai/recraft-v3"],
                    "nsfw_fallback_models": ["fal-ai/flux-lora"],
                    "nsfw_safety_tolerance": "6",
                },
            }
            config_path.write_text(json.dumps(custom_config), encoding="utf-8")

            captured: dict = {}

            def fake_request_with_fallbacks(model_ids, payload):
                captured["models"] = model_ids
                captured["payload"] = payload
                return model_ids[0], {"images": [{"url": "https://example.com/image.jpg", "width": 768, "height": 1024}], "seed": 42}

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ), patch.object(avatar_service, "_fal_request_with_fallbacks", side_effect=fake_request_with_fallbacks), patch.object(
                avatar_service, "_download_image", return_value=(asset_root / "lilly" / "img.jpg")
            ):
                created = avatar_service.generate_base_avatar(
                    "lilly portrait",
                    tags=["lingerie"],
                    character_id="lilly",
                    nsfw=True,
                )

            self.assertEqual(created["model"], "fal-ai/flux/dev")
            self.assertEqual(captured["models"][0], "fal-ai/flux/dev")
            self.assertEqual(captured["models"][1], "fal-ai/flux-lora")
            self.assertEqual(captured["payload"]["safety_tolerance"], "6")
            self.assertIn("negative_prompt", captured["payload"])
            self.assertIn("mature 18+ content", captured["payload"]["prompt"])

    def test_can_save_list_and_delete_character_outfits(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            asset_record = {
                "id": "lilly_top_001",
                "character_id": "lilly",
                "kind": "edit",
                "provider": "fal",
                "model": "fal-ai/flux/dev",
                "prompt": "silk blouse",
                "tags": ["office", "top"],
                "category": "office",
                "slot": "top",
                "is_primary": False,
                "source_url": "https://example.com/top.jpg",
                "local_url": "/generated/avatar/lilly/top.jpg",
                "local_path": str(lilly_root / "top.jpg"),
            }
            (lilly_root / "lilly_top_001.json").write_text(json.dumps(asset_record), encoding="utf-8")

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ):
                client = TestClient(main_app.app)

                save_response = client.post(
                    "/api/avatar/outfits",
                    json={
                        "character_id": "lilly",
                        "name": "After Hours",
                        "tags": ["teasing", "night"],
                        "slots": {"top": "lilly_top_001"},
                    },
                )
                self.assertEqual(save_response.status_code, 200)
                outfit = save_response.json()["outfit"]
                self.assertEqual(outfit["preview_asset_id"], "lilly_top_001")

                listed = client.get("/api/avatar/outfits?character_id=lilly")
                self.assertEqual(listed.status_code, 200)
                outfits = listed.json()["outfits"]
                self.assertEqual(len(outfits), 1)
                self.assertEqual(outfits[0]["name"], "After Hours")

                delete_response = client.request(
                    "DELETE",
                    f"/api/avatar/outfits/{outfit['id']}",
                    json={"character_id": "lilly"},
                )
                self.assertEqual(delete_response.status_code, 200)

                after_delete = client.get("/api/avatar/outfits?character_id=lilly").json()["outfits"]

        self.assertEqual(after_delete, [])

    def test_saved_outfit_captures_expression_pack_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            records = [
                {
                    "id": "lilly_base_001",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "signature look",
                    "tags": ["canonical", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": True,
                    "source_url": "https://example.com/base.jpg",
                    "local_url": "/generated/avatar/lilly/base.jpg",
                    "local_path": str(lilly_root / "base.jpg"),
                },
                {
                    "id": "lilly_soft_smile_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "soft smile",
                    "tags": ["canonical", "soft smile", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": False,
                    "source_url": "https://example.com/soft.jpg",
                    "local_url": "/generated/avatar/lilly/soft.jpg",
                    "local_path": str(lilly_root / "soft.jpg"),
                    "expression_key": "soft_smile",
                    "expression_variant_of": "lilly_base_001",
                },
                {
                    "id": "lilly_soft_smile_talk_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "soft smile talking",
                    "tags": ["canonical", "soft smile", "talking", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": False,
                    "source_url": "https://example.com/soft-talk.jpg",
                    "local_url": "/generated/avatar/lilly/soft-talk.jpg",
                    "local_path": str(lilly_root / "soft-talk.jpg"),
                    "expression_key": "soft_smile",
                    "expression_variant_of": "lilly_base_001",
                    "talk_variant": True,
                },
            ]
            for record in records:
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ):
                client = TestClient(main_app.app)

                save_response = client.post(
                    "/api/avatar/outfits",
                    json={
                        "character_id": "lilly",
                        "name": "Signature Pack",
                        "tags": ["signature"],
                        "slots": {"fullbody": "lilly_base_001"},
                    },
                )

                self.assertEqual(save_response.status_code, 200)
                outfit = save_response.json()["outfit"]
                self.assertEqual(outfit["expression_base_asset_id"], "lilly_base_001")
                self.assertEqual(outfit["expression_variants"]["soft_smile"], "lilly_soft_smile_001")
                self.assertEqual(outfit["talk_variants"]["soft_smile"], "lilly_soft_smile_talk_001")
                self.assertEqual(outfit["look_pack_status"], "partial")
                self.assertIn("neutral", outfit["look_pack_missing"])

                listed = client.get("/api/avatar/outfits?character_id=lilly").json()["outfits"]
                self.assertEqual(listed[0]["look_pack_status"], "partial")
                self.assertEqual(listed[0]["expression_base_asset_id"], "lilly_base_001")
                self.assertEqual(listed[0]["expression_variants"]["soft_smile"], "lilly_soft_smile_001")
                self.assertEqual(listed[0]["talk_variants"]["soft_smile"], "lilly_soft_smile_talk_001")

    def test_saved_outfit_rehydrates_new_base_expression_variants(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            base = {
                "id": "lilly_base_001",
                "character_id": "lilly",
                "kind": "base",
                "provider": "fal",
                "model": "fal-ai/flux/dev",
                "prompt": "signature look",
                "tags": ["canonical", "portrait"],
                "category": "canonical",
                "slot": "fullbody",
                "is_primary": True,
                "source_url": "https://example.com/base.jpg",
                "local_url": "/generated/avatar/lilly/base.jpg",
                "local_path": str(lilly_root / "base.jpg"),
            }
            (lilly_root / "lilly_base_001.json").write_text(json.dumps(base), encoding="utf-8")

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ):
                client = TestClient(main_app.app)
                saved = client.post(
                    "/api/avatar/outfits",
                    json={
                        "character_id": "lilly",
                        "name": "Signature Pack",
                        "tags": ["signature"],
                        "slots": {"fullbody": "lilly_base_001"},
                    },
                ).json()["outfit"]
                self.assertEqual(saved["expression_base_asset_id"], "lilly_base_001")
                self.assertEqual(saved["look_pack_status"], "missing")

                for record in [
                    {
                        **base,
                        "id": "lilly_neutral_001",
                        "kind": "edit",
                        "prompt": "neutral",
                        "is_primary": False,
                        "source_url": "https://example.com/neutral.jpg",
                        "local_url": "/generated/avatar/lilly/neutral.jpg",
                        "local_path": str(lilly_root / "neutral.jpg"),
                        "expression_key": "neutral",
                        "expression_variant_of": "lilly_base_001",
                    },
                    {
                        **base,
                        "id": "lilly_neutral_talk_001",
                        "kind": "edit",
                        "prompt": "neutral talking",
                        "is_primary": False,
                        "source_url": "https://example.com/neutral-talk.jpg",
                        "local_url": "/generated/avatar/lilly/neutral-talk.jpg",
                        "local_path": str(lilly_root / "neutral-talk.jpg"),
                        "expression_key": "neutral",
                        "expression_variant_of": "lilly_base_001",
                        "talk_variant": True,
                    },
                ]:
                    (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

                listed = client.get("/api/avatar/outfits?character_id=lilly").json()["outfits"][0]
                plan = client.post(
                    "/api/avatar/look-pack/missing",
                    json={
                        "character_id": "lilly",
                        "base_asset_id": "lilly_base_001",
                        "required_expressions": ["neutral", "soft_smile"],
                    },
                ).json()["plan"]

        self.assertEqual(listed["expression_variants"]["neutral"], "lilly_neutral_001")
        self.assertEqual(listed["talk_variants"]["neutral"], "lilly_neutral_talk_001")
        self.assertEqual(listed["look_pack_status"], "partial")
        self.assertEqual(
            plan["missing_jobs"],
            [
                {"expression_key": "soft_smile", "talk_variant": False},
                {"expression_key": "soft_smile", "talk_variant": True},
            ],
        )


if __name__ == "__main__":
    unittest.main()
