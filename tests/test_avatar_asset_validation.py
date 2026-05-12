import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from backend.services import avatar_assets as avatar_service


class AvatarAssetValidationTests(unittest.TestCase):
    def test_list_assets_marks_all_black_images_unusable_and_prefers_valid_primary(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            black_path = lilly_root / "broken.png"
            Image.new("RGB", (256, 256), color=(0, 0, 0)).save(black_path)
            valid_path = lilly_root / "valid.jpg"
            Image.new("RGB", (256, 256), color=(240, 180, 190)).save(valid_path)

            records = [
                {
                    "id": "broken_primary",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "broken portrait",
                    "tags": ["portrait", "canonical"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": True,
                    "source_url": "https://example.com/broken.png",
                    "local_path": str(black_path),
                },
                {
                    "id": "healthy_backup",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "healthy portrait",
                    "tags": ["portrait", "canonical"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "is_primary": False,
                    "source_url": "https://example.com/valid.jpg",
                    "local_path": str(valid_path),
                },
            ]
            for record in records:
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                assets = avatar_service.list_avatar_assets("lilly")

        self.assertEqual(assets[0]["id"], "healthy_backup")
        broken_asset = next(asset for asset in assets if asset["id"] == "broken_primary")
        self.assertFalse(broken_asset["image_usable"])
        self.assertEqual(broken_asset["image_status"], "all_black")

    def test_normalize_record_rewrites_conflicting_visual_tags(self):
        normalized = avatar_service._normalize_record(
            {
                "id": "teasing_base",
                "character_id": "lilly",
                "kind": "base",
                "provider": "fal",
                "model": "fal-ai/flux/dev",
                "prompt": "teasing portrait",
                "tags": ["default", "portrait", "canonical", "teasing"],
                "category": "teasing",
                "slot": "fullbody",
                "is_primary": False,
                "source_url": "https://example.com/teasing.jpg",
                "local_path": "",
            }
        )

        self.assertEqual(normalized["tags"][:2], ["teasing", "portrait"])
        self.assertNotIn("canonical", normalized["tags"])
        self.assertNotIn("default", normalized["tags"])

    def test_list_assets_caches_legacy_image_validation(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            image_path = lilly_root / "legacy.jpg"
            Image.new("RGB", (256, 256), color=(240, 180, 190)).save(image_path)
            record = {
                "id": "legacy_uncached",
                "character_id": "lilly",
                "kind": "base",
                "provider": "fal",
                "model": "fal-ai/flux/dev",
                "prompt": "legacy portrait",
                "tags": ["canonical", "portrait"],
                "category": "canonical",
                "slot": "fullbody",
                "source_url": "https://example.com/legacy.jpg",
                "local_path": str(image_path),
            }
            metadata_path = lilly_root / "legacy_uncached.json"
            metadata_path.write_text(json.dumps(record), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                first = avatar_service.list_avatar_assets("lilly")
                saved = json.loads(metadata_path.read_text(encoding="utf-8"))
                with patch.object(avatar_service.Image, "open", side_effect=AssertionError("validation was not cached")):
                    second = avatar_service.list_avatar_assets("lilly")

        self.assertEqual(first[0]["id"], "legacy_uncached")
        self.assertTrue(saved["image_usable"])
        self.assertEqual(saved["image_status"], "ok")
        self.assertIsInstance(saved["image_mean_luminance"], float)
        self.assertEqual(second[0]["image_status"], "ok")

    def test_atomic_json_write_retries_transient_replace_lock(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            target = Path(tmpdir) / "record.json"
            original_replace = Path.replace
            calls = {"count": 0}

            def flaky_replace(self, target_path):
                calls["count"] += 1
                if calls["count"] == 1:
                    raise PermissionError("temporarily locked")
                return original_replace(self, target_path)

            with patch.object(Path, "replace", new=flaky_replace):
                avatar_service._atomic_write_json(target, {"id": "retry_ok"})

            self.assertEqual(calls["count"], 2)
            self.assertEqual(json.loads(target.read_text(encoding="utf-8"))["id"], "retry_ok")
            self.assertEqual(list(Path(tmpdir).glob("*.tmp")), [])

    def test_save_primary_asset_demotes_existing_primary_with_metadata_writer(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            old_primary = {
                "id": "old_primary",
                "character_id": "lilly",
                "kind": "base",
                "provider": "fal",
                "model": "fal-ai/flux/dev",
                "prompt": "old portrait",
                "tags": ["canonical", "portrait"],
                "category": "canonical",
                "slot": "fullbody",
                "is_primary": True,
                "source_url": "https://example.com/old.jpg",
                "local_path": str(lilly_root / "old.jpg"),
            }
            (lilly_root / "old_primary.json").write_text(json.dumps(old_primary), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                avatar_service._save_asset_record(
                    {
                        "id": "new_primary",
                        "character_id": "lilly",
                        "kind": "base",
                        "provider": "fal",
                        "model": "fal-ai/recraft-v3",
                        "prompt": "new portrait",
                        "tags": ["soft", "portrait"],
                        "category": "soft",
                        "slot": "fullbody",
                        "is_primary": True,
                        "source_url": "https://example.com/new.jpg",
                        "local_path": str(lilly_root / "new.jpg"),
                    }
                )

            old_saved = json.loads((lilly_root / "old_primary.json").read_text(encoding="utf-8"))
            new_saved = json.loads((lilly_root / "new_primary.json").read_text(encoding="utf-8"))

        self.assertFalse(old_saved["is_primary"])
        self.assertTrue(new_saved["is_primary"])

    def test_hidden_assets_are_listed_but_not_promoted_to_primary(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)

            hidden_path = lilly_root / "hidden.jpg"
            Image.new("RGB", (256, 256), color=(230, 180, 200)).save(hidden_path)
            visible_path = lilly_root / "visible.jpg"
            Image.new("RGB", (256, 256), color=(210, 190, 220)).save(visible_path)

            records = [
                {
                    "id": "hidden_canonical",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "hidden portrait",
                    "tags": ["canonical", "portrait"],
                    "category": "canonical",
                    "slot": "fullbody",
                    "hidden": True,
                    "source_url": "https://example.com/hidden.jpg",
                    "local_path": str(hidden_path),
                },
                {
                    "id": "visible_casual",
                    "character_id": "lilly",
                    "kind": "base",
                    "provider": "fal",
                    "model": "fal-ai/flux/dev",
                    "prompt": "visible portrait",
                    "tags": ["casual", "portrait"],
                    "category": "casual",
                    "slot": "fullbody",
                    "source_url": "https://example.com/visible.jpg",
                    "local_path": str(visible_path),
                },
            ]
            for record in records:
                (lilly_root / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                assets = avatar_service.list_avatar_assets("lilly")

        hidden = next(asset for asset in assets if asset["id"] == "hidden_canonical")
        visible = next(asset for asset in assets if asset["id"] == "visible_casual")
        self.assertTrue(hidden["hidden"])
        self.assertFalse(hidden["is_primary"])
        self.assertTrue(visible["is_primary"])

    def test_update_avatar_meta_can_hide_and_restore_asset(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            lilly_root = asset_root / "lilly"
            lilly_root.mkdir(parents=True, exist_ok=True)
            image_path = lilly_root / "asset.jpg"
            Image.new("RGB", (256, 256), color=(210, 190, 220)).save(image_path)
            record = {
                "id": "asset_001",
                "character_id": "lilly",
                "kind": "base",
                "provider": "fal",
                "model": "fal-ai/flux/dev",
                "prompt": "portrait",
                "tags": ["canonical", "portrait"],
                "category": "canonical",
                "slot": "fullbody",
                "source_url": "https://example.com/asset.jpg",
                "local_path": str(image_path),
            }
            (lilly_root / "asset_001.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(avatar_service, "_resolve_asset_base_dir", return_value=asset_root):
                hidden = avatar_service.update_avatar_asset_meta("asset_001", character_id="lilly", hidden=True)
                restored = avatar_service.update_avatar_asset_meta("asset_001", character_id="lilly", hidden=False)

        self.assertTrue(hidden["hidden"])
        self.assertFalse(restored["hidden"])


if __name__ == "__main__":
    unittest.main()
