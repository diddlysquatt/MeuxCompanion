import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from backend.services import avatar_assets as avatar_service


def _write_test_image(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (32, 32), (220, 160, 190)).save(path)
    return path


class ExpressionSlotAssignmentTests(unittest.TestCase):
    def test_assign_expression_slot_preserves_source_file_and_persists_mapping(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            records = [
                {
                    "id": "base_001",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "base portrait",
                    "tags": ["canonical", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": True,
                    "source_url": "https://example.test/base.jpg",
                    "local_path": str(_write_test_image(lilly_root / "base.jpg")),
                },
                {
                    "id": "candidate_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "candidate smile",
                    "tags": ["soft", "portrait"],
                    "category": "soft",
                    "slot": "fullbody",
                    "is_primary": False,
                    "source_url": "https://example.test/candidate.jpg",
                    "local_path": str(_write_test_image(lilly_root / "candidate.jpg")),
                },
            ]
            for record in records:
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                assigned = avatar_service.assign_expression_slot(
                    asset_id="candidate_001",
                    character_id="lilly",
                    expression_base_asset_id="base_001",
                    expression_key="soft_smile",
                    talk_variant=True,
                )
                assets = avatar_service.list_avatar_assets("lilly")
                source_file_still_exists = Path(records[1]["local_path"]).exists()

        base = next(asset for asset in assets if asset["id"] == "base_001")
        self.assertEqual(assigned["id"], "candidate_001")
        self.assertEqual(assigned["expression_key"], "soft_smile")
        self.assertEqual(assigned["expression_variant_of"], "base_001")
        self.assertTrue(assigned["talk_variant"])
        self.assertTrue(source_file_still_exists)
        self.assertEqual(base["talk_variants"]["soft_smile"], "candidate_001")

    def test_assign_expression_slot_rejects_cross_character_assets(self):
        with patch.object(
            avatar_service,
            "get_avatar_asset",
            side_effect=[
                {"id": "candidate", "character_id": "other", "image_usable": True, "hidden": False},
                {"id": "base", "character_id": "lilly", "image_usable": True, "hidden": False},
            ],
        ):
            with self.assertRaisesRegex(RuntimeError, "belongs to another character"):
                avatar_service.assign_expression_slot(
                    asset_id="candidate",
                    character_id="lilly",
                    expression_base_asset_id="base",
                    expression_key="soft_smile",
                )


if __name__ == "__main__":
    unittest.main()

