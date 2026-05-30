import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from backend.services import avatar_assets


def _write_test_image(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (32, 32), (210, 160, 190)).save(path)
    return path


class AssetOriginConsistencyTests(unittest.TestCase):
    def test_copied_base_preserves_origin_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            base_dir = Path(tmpdir)
            with patch.object(avatar_assets, "_resolve_asset_base_dir", return_value=base_dir):
                _write_test_image(base_dir / "lilly" / "origin_base.png")
                avatar_assets._save_asset_record(
                    {
                        "id": "origin_base",
                        "character_id": "lilly",
                        "slot": "fullbody",
                        "kind": "base",
                        "provider": "local-folder",
                        "model": "local-folder",
                        "prompt": "origin portrait",
                        "tags": ["portrait"],
                        "category": "canonical",
                        "local_path": str(base_dir / "lilly" / "origin_base.png"),
                    }
                )

                copied = avatar_assets.copy_avatar_asset_to_character(
                    "origin_base",
                    source_character_id="lilly",
                    target_character_id="lilly",
                    make_primary=True,
                )

        # A copied base keeps a pointer back to the original asset so any
        # future generation (now via chat /render) can preserve identity.
        self.assertEqual(copied["origin_asset_id"], "origin_base")
        self.assertEqual(copied["asset_role"], "character_base_copy")
        self.assertIsNone(copied["expression_key"])


if __name__ == "__main__":
    unittest.main()
