import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from backend.services import avatar_assets as avatar_service


def _write_test_image(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (4, 4), (210, 120, 180)).save(path)
    return path


class AvatarExpressionVariantTests(unittest.TestCase):
    def test_list_assets_builds_expression_maps_on_base_asset(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            records = [
                {
                    "id": "base_001",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "canonical portrait",
                    "tags": ["canonical", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": True,
                    "source_url": "https://example.com/base.jpg",
                    "local_path": str(lilly_root / "base.jpg"),
                },
                {
                    "id": "smile_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "soft smile",
                    "tags": ["expression", "soft_smile"],
                    "slot": "fullbody",
                    "source_url": "https://example.com/smile.jpg",
                    "local_path": str(lilly_root / "smile.jpg"),
                    "expression_key": "soft_smile",
                    "expression_variant_of": "base_001",
                },
                {
                    "id": "smile_talk_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "soft smile talking",
                    "tags": ["expression", "soft_smile", "talk"],
                    "slot": "fullbody",
                    "source_url": "https://example.com/smile_talk.jpg",
                    "local_path": str(lilly_root / "smile_talk.jpg"),
                    "expression_key": "soft_smile",
                    "expression_variant_of": "base_001",
                    "talk_variant": True,
                },
            ]
            for record in records:
                _write_test_image(Path(record["local_path"]))
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                assets = avatar_service.list_avatar_assets("lilly")

        base_asset = next(asset for asset in assets if asset["id"] == "base_001")
        self.assertEqual(base_asset["expression_variants"]["soft_smile"], "smile_001")
        self.assertEqual(base_asset["talk_variants"]["soft_smile"], "smile_talk_001")

    def test_generate_expression_variant_adds_sensual_clause_for_after_dark_faces(self):
        with patch.object(
            avatar_service,
            "get_avatar_asset",
            return_value={
                "id": "base_001",
                "character_id": "lilly",
                "slot": "fullbody",
                "category": "canonical",
                "tags": ["canonical", "portrait"],
            },
        ), patch.object(avatar_service, "edit_avatar_asset") as edit_mock, patch.object(
            avatar_service,
            "_save_asset_record",
            side_effect=lambda record: record,
        ):
            edit_mock.return_value = {
                "id": "variant_001",
                "character_id": "lilly",
                "slot": "fullbody",
                "category": "canonical",
                "tags": ["expression", "sultry"],
            }

            asset = avatar_service.generate_expression_variant(
                base_asset_id="base_001",
                expression_key="sultry",
                character_id="lilly",
                nsfw=True,
            )

        prompt = edit_mock.call_args.kwargs["prompt"]
        self.assertIn("tastefully adult", prompt)
        self.assertIn("sultry half-lidded eyes", prompt)
        self.assertEqual(asset["expression_key"], "sultry")
        self.assertEqual(asset["expression_variant_of"], "base_001")

    def test_expression_edit_prompt_preserves_identity_gender_and_wider_framing(self):
        prompt = avatar_service._build_expression_edit_prompt(
            preset=avatar_service.PORTRAIT_EXPRESSION_PRESETS["blush"],
            normalized_expression="blush",
            talk_variant=True,
            nsfw=True,
            prompt_suffix=None,
        )

        self.assertIn("same gender presentation", prompt)
        self.assertIn("Do not crop tighter than the reference", prompt)
        self.assertIn("half-body or full-body framing", prompt)
        self.assertIn("subtle natural blush", prompt)
        self.assertIn("natural slightly parted lips", prompt)


if __name__ == "__main__":
    unittest.main()
