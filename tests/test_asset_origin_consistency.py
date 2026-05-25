import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from backend.services import avatar_assets as avatar_service
from backend.services import config as config_service


def _write_test_image(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (32, 32), (210, 170, 195)).save(path)
    return path


class AssetOriginConsistencyTests(unittest.TestCase):
    def test_generated_base_outputs_are_drafts_not_primary_mutations(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            asset_root = Path(tmpdir) / "avatar_assets"
            (asset_root / "cindy").mkdir(parents=True, exist_ok=True)
            config_path.write_text(
                json.dumps(
                    {
                        **config_service.DEFAULT_CONFIG,
                        "avatar": {
                            **config_service.DEFAULT_CONFIG["avatar"],
                            "provider": "fal",
                            "default_model": "fal-ai/ideogram/character",
                        },
                    }
                ),
                encoding="utf-8",
            )

            def fake_request_with_fallbacks(model_ids, payload, *, loras=None):
                return model_ids[0], {"images": [{"url": "https://example.test/generated.jpg"}], "seed": 77}

            def fake_download_image(_url, asset_id, character_id):
                return _write_test_image(asset_root / character_id / f"{asset_id}.jpg")

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ), patch.object(avatar_service, "_fal_request_with_fallbacks", side_effect=fake_request_with_fallbacks), patch.object(
                avatar_service, "_download_image", side_effect=fake_download_image
            ):
                asset = avatar_service.generate_base_avatar(
                    "Cindy canonical portrait",
                    tags=["canonical", "portrait"],
                    character_id="cindy",
                )

        self.assertEqual(asset["character_id"], "cindy")
        self.assertEqual(asset["asset_role"], "draft_generation")
        self.assertFalse(asset["is_primary"])
        self.assertEqual(asset["model"], "fal-ai/ideogram/character")

    def test_copied_asset_preserves_origin_without_expression_leakage(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            source_root = asset_root / "lilly"
            source_root.mkdir(parents=True, exist_ok=True)
            source_path = _write_test_image(source_root / "source.jpg")
            (source_root / "source_asset.json").write_text(
                json.dumps(
                    {
                        "id": "source_asset",
                        "character_id": "lilly",
                        "kind": "edit",
                        "provider": "fal",
                        "model": "fal-ai/flux/dev",
                        "prompt": "source expression",
                        "tags": ["expression", "teasing"],
                        "category": "teasing",
                        "slot": "fullbody",
                        "source_url": "https://example.test/source.jpg",
                        "local_path": str(source_path),
                        "expression_key": "teasing",
                        "expression_variant_of": "base_001",
                        "talk_variant": True,
                    }
                ),
                encoding="utf-8",
            )

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                copied = avatar_service.copy_avatar_asset_to_character(
                    "source_asset",
                    source_character_id="lilly",
                    target_character_id="Cindy",
                )

        self.assertEqual(copied["character_id"], "cindy")
        self.assertEqual(copied["origin_character_id"], "lilly")
        self.assertEqual(copied["origin_asset_id"], "source_asset")
        self.assertEqual(copied["asset_role"], "character_base_copy")
        self.assertIsNone(copied["expression_key"])
        self.assertIsNone(copied["expression_variant_of"])
        self.assertFalse(copied["talk_variant"])


if __name__ == "__main__":
    unittest.main()
