import os
import tempfile
import unittest
from unittest.mock import patch

from backend.services import graydient_image


def _cfg(tmpdir):
    return {"graydient": {"api_key": "", "result_dir": tmpdir, "mode": "api"}}


class PirateRawPassthroughTests(unittest.TestCase):
    def setUp(self):
        # Hermetic: resolve_graydient_settings() reads the Graydient token from env
        # FIRST, so a dev .env key would otherwise make submit hit the live REST API
        # (401) instead of the no-key COMMAND_READY path these tests assert on.
        self._env_patch = patch.dict(
            os.environ,
            {key: "" for key in graydient_image.ENV_KEYS},
            clear=False,
        )
        self._env_patch.start()
        self.addCleanup(self._env_patch.stop)

    def test_raw_command_is_sent_verbatim_without_identity(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(graydient_image, "load_config", return_value=_cfg(tmpdir)), patch.object(
                graydient_image, "load_character", return_value={"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}
            ):
                result = graydient_image.submit_pirate_render(
                    prompt="ignored when raw",
                    character_id="jane",
                    raw_command="/render a lighthouse at dawn /size:1024x1024 /images:1",
                )
        cmd = result["request"]["telegram_command"]
        self.assertEqual(cmd, "/render a lighthouse at dawn /size:1024x1024 /images:1")
        # No character identity / dossier appended.
        self.assertNotIn("Jane", cmd)
        self.assertNotIn("confirmed adult brunette", cmd)
        self.assertNotIn("[[", cmd)

    def test_raw_command_without_slash_gets_render_prefix(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(graydient_image, "load_config", return_value=_cfg(tmpdir)), patch.object(
                graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}
            ):
                result = graydient_image.submit_pirate_render(
                    prompt="x", character_id="jane", raw_command="a quiet cabin in snow",
                )
        self.assertEqual(result["request"]["telegram_command"], "/render a quiet cabin in snow")

    def test_default_submit_does_not_append_character_identity(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(graydient_image, "load_config", return_value=_cfg(tmpdir)), patch.object(
                graydient_image, "load_character", return_value={"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}
            ):
                result = graydient_image.submit_pirate_render(prompt="a woman in a kitchen", character_id="jane")
        cmd = result["request"]["telegram_command"]
        self.assertNotIn("one fictional adult character named Jane", cmd)
        self.assertNotIn("confirmed adult brunette", cmd)

    def test_opt_in_appends_character_identity(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(graydient_image, "load_config", return_value=_cfg(tmpdir)), patch.object(
                graydient_image, "load_character", return_value={"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}
            ):
                result = graydient_image.submit_pirate_render(
                    prompt="a woman in a kitchen", character_id="jane", append_identity=True,
                )
        cmd = result["request"]["telegram_command"]
        self.assertIn("one fictional adult character named Jane", cmd)
        self.assertIn("confirmed adult brunette", cmd)


if __name__ == "__main__":
    unittest.main()
