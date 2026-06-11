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
    Image.new("RGB", (32, 32), (200, 150, 190)).save(path)
    return path


class RepairQueueTests(unittest.TestCase):
    def test_repair_queue_includes_asset_and_pack_problems_with_safe_actions(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            config_path = root / "config.json"
            asset_root = root / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)
            hidden_path = _write_test_image(lilly_root / "hidden.jpg")
            base_path = _write_test_image(lilly_root / "base.jpg")
            orphan_path = _write_test_image(lilly_root / "folder_only.jpg")
            broken_path = lilly_root / "missing.jpg"
            config_path.write_text(json.dumps({**config_service.DEFAULT_CONFIG, "outfits": []}), encoding="utf-8")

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
                    "source_url": "https://example.test/base.jpg",
                    "local_path": str(base_path),
                },
                {
                    "id": "hidden_001",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "hidden portrait",
                    "tags": ["soft", "portrait"],
                    "category": "soft",
                    "hidden": True,
                    "source_url": "https://example.test/hidden.jpg",
                    "local_path": str(hidden_path),
                },
                {
                    "id": "broken_001",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "graydient",
                    "model": "pirate_diffusion",
                    "prompt": "broken portrait",
                    "tags": ["casual", "portrait"],
                    "category": "casual",
                    "source_url": "https://example.test/broken.jpg",
                    "local_path": str(broken_path),
                },
            ]
            for record in records:
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                avatar_service, "_resolve_asset_base_dir", return_value=asset_root
            ):
                avatar_service.save_avatar_outfit(
                    character_id="lilly",
                    name="Partial Pack",
                    slots={"fullbody": "base_001"},
                    expression_base_asset_id="base_001",
                    expression_variants={"neutral": "base_001"},
                    talk_variants={},
                )
                queue = avatar_service.build_avatar_repair_queue("lilly")
                item_ids = [item["item_id"] for item in queue]
                asset_ids = [item["asset_id"] for item in queue if item.get("asset_id")]
                dismissed = avatar_service.dismiss_avatar_repair_items(
                    "lilly",
                    item_ids=item_ids,
                    asset_ids=asset_ids,
                )
                queue_after_dismiss = avatar_service.build_avatar_repair_queue("lilly")
                hidden_file_after_dismiss = hidden_path.exists()
                orphan_file_after_dismiss = orphan_path.exists()
                orphan_file_still_exists = orphan_path.exists()

        kinds = {item["kind"] for item in queue}
        self.assertIn("hidden_asset", kinds)
        self.assertIn("broken_asset", kinds)
        self.assertIn("orphan_asset", kinds)
        self.assertIn("missing_expression_slot", kinds)
        self.assertIn("missing_talk_frame", kinds)

        hidden = next(item for item in queue if item["kind"] == "hidden_asset")
        broken = next(item for item in queue if item["kind"] == "broken_asset")
        missing_talk = next(item for item in queue if item["kind"] == "missing_talk_frame")

        self.assertIn("restore", [action["id"] for action in hidden["actions"]])
        self.assertIn("relink", [action["id"] for action in broken["actions"]])
        self.assertIn("remove_reference", [action["id"] for action in broken["actions"]])
        self.assertIn("repair_slot", [action["id"] for action in missing_talk["actions"]])
        self.assertTrue(next(action for action in broken["actions"] if action["id"] == "delete")["requires_confirmation"])
        self.assertTrue(orphan_file_still_exists)
        self.assertGreaterEqual(dismissed["dismissed_count"], len(item_ids))
        self.assertEqual(queue_after_dismiss, [])
        self.assertTrue(hidden_file_after_dismiss)
        self.assertTrue(orphan_file_after_dismiss)


if __name__ == "__main__":
    unittest.main()

