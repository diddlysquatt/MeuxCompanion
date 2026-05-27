import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from PIL import Image

from backend.services import graydient_image


class GraydientImageTests(unittest.TestCase):
    def test_pirate_prompt_excludes_private_notes_and_builds_command(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "short_summary": "realistic brunette companion",
            "visual_notes": "half-body portrait, warm eyes",
            "private_creator_notes": "DO NOT LEAK",
            "adult_confirmed": True,
            "tags": ["realistic", "brunette"],
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="wearing a black evening dress, confident smile C:/Users/timse/secret.txt",
                nsfw=True,
            )

        self.assertEqual(prompt["provider"], "graydient")
        self.assertIn("/render", prompt["telegram_command"])
        self.assertIn("Jane", prompt["api_prompt"])
        self.assertIn("three-quarter body", prompt["api_prompt"])
        self.assertNotIn("DO NOT LEAK", str(prompt))
        self.assertNotIn("C:/Users", str(prompt))
        self.assertIn("missing_provider_key", prompt["warnings"])

    def test_submit_without_token_persists_command_ready_job(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "",
                        "result_dir": tmpdir,
                        "mode": "api",
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}):
                result = graydient_image.submit_pirate_render(
                    prompt="portrait in a rainy neon street",
                    character_id="jane",
                    tags=["pirate"],
                )

            self.assertEqual(result["status"], "COMMAND_READY")
            self.assertTrue(Path(result["record_path"]).exists())
            self.assertIn("telegram_command", result["request"])
            self.assertNotIn("api_key", str(result).lower())

    def test_submit_with_token_posts_to_render_without_exposing_token(self):
        response = Mock()
        response.status_code = 200
        response.json.return_value = {"id": "job_123", "status": "queued"}
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "gray_secret",
                        "base_url": "https://app.graydient.ai/api/v3",
                        "result_dir": tmpdir,
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}), patch.object(
                graydient_image.requests, "post", return_value=response
            ) as post:
                result = graydient_image.submit_pirate_render(prompt="studio portrait", character_id="jane")

        self.assertEqual(post.call_args.args[0], "https://app.graydient.ai/api/v3/render")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer gray_secret")
        self.assertEqual(result["id"], "job_123")
        self.assertNotIn("gray_secret", str(result))

    def test_import_pirate_result_asset_copies_to_character_draft(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            source = Path(tmpdir) / "output.png"
            Image.new("RGB", (256, 384), color=(210, 180, 200)).save(source)
            record = {
                "id": "job_123",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [{"path": str(source), "source": "graydient"}],
            }
            with patch.object(
                graydient_image,
                "_read_job_record",
                return_value=record,
            ), patch.object(graydient_image, "_write_job_record", side_effect=lambda value: value), patch.object(
                graydient_image,
                "_asset_root",
                return_value=Path(tmpdir) / "jane",
            ):
                asset = graydient_image.import_pirate_result_asset(job_id="job_123", character_id="jane")
                self.assertTrue(Path(asset["local_path"]).exists())

            self.assertEqual(asset["provider"], "graydient")
            self.assertEqual(asset["asset_role"], "draft_generation")
            self.assertFalse(asset["is_primary"])


if __name__ == "__main__":
    unittest.main()
