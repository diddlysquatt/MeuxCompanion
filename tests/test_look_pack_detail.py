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
    Image.new("RGB", (32, 32), (220, 160, 190)).save(path)
    return path


class LookPackDetailTests(unittest.TestCase):
    def test_listed_look_pack_exposes_detail_view_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)
            config_path.write_text(json.dumps({**config_service.DEFAULT_CONFIG, "outfits": []}), encoding="utf-8")

            records = [
                {
                    "id": "base_001",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "signature base",
                    "tags": ["canonical", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "source_url": "https://example.test/base.jpg",
                    "local_path": str(_write_test_image(lilly_root / "base.jpg")),
                },
                {
                    "id": "soft_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "soft smile",
                    "tags": ["expression", "soft smile"],
                    "category": "soft",
                    "slot": "fullbody",
                    "source_url": "https://example.test/soft.jpg",
                    "local_path": str(_write_test_image(lilly_root / "soft.jpg")),
                    "expression_key": "soft_smile",
                    "expression_variant_of": "base_001",
                },
                {
                    "id": "soft_talk_001",
                    "character_id": "lilly",
                    "kind": "edit",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "soft smile talk",
                    "tags": ["expression", "talking"],
                    "category": "soft",
                    "slot": "fullbody",
                    "source_url": "https://example.test/soft-talk.jpg",
                    "local_path": str(_write_test_image(lilly_root / "soft-talk.jpg")),
                    "expression_key": "soft_smile",
                    "expression_variant_of": "base_001",
                    "talk_variant": True,
                },
            ]
            for record in records:
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ):
                saved = avatar_service.save_avatar_outfit(
                    character_id="lilly",
                    name="Signature Detail Pack",
                    tags=["signature", "detail"],
                    slots={"fullbody": "base_001"},
                )
                listed = avatar_service.list_avatar_outfits("lilly")

        self.assertEqual(saved["preview_asset_id"], "base_001")
        self.assertEqual(listed[0]["id"], saved["id"])
        self.assertEqual(listed[0]["name"], "Signature Detail Pack")
        self.assertEqual(listed[0]["tags"], ["signature", "detail"])
        self.assertEqual(listed[0]["preview_asset_id"], "base_001")
        self.assertEqual(listed[0]["expression_base_asset_id"], "base_001")
        self.assertEqual(listed[0]["expression_variants"]["soft_smile"], "soft_001")
        self.assertEqual(listed[0]["talk_variants"]["soft_smile"], "soft_talk_001")
        self.assertEqual(listed[0]["look_pack_status"], "partial")
        self.assertIn("neutral", listed[0]["look_pack_missing"])
        self.assertIn("updated_at", listed[0])


if __name__ == "__main__":
    unittest.main()

