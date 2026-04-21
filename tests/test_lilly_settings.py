import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import config as config_service


class LillySettingsTests(unittest.TestCase):
    def test_load_config_includes_lilly_desktop_defaults(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                config = config_service.load_config()

        self.assertIn("openclaw", config)
        self.assertIn("supermemory", config)
        self.assertIn("avatar", config)
        self.assertIn("experience", config)
        self.assertEqual(config["openclaw"]["agent_id"], "main")
        self.assertEqual(config["experience"]["reply_mode"], "text")
        self.assertEqual(config["experience"]["tone_mode"], "adaptive")
        self.assertEqual(config["experience"]["idle_mode"], "light")
        self.assertEqual(config["experience"]["stage_preset"], "default")
        self.assertTrue(config["experience"]["auto_scroll"])
        self.assertEqual(config["experience"]["stage_zoom"], 1.05)
        self.assertEqual(config["experience"]["stage_framing"], "half")
        self.assertEqual(config["experience"]["stage_background"], "transparent")

    def test_mask_config_masks_gateway_and_memory_secrets(self):
        masked = config_service.mask_config(
            {
                "openclaw": {"gateway_token": "supersecrettoken1234"},
                "supermemory": {"api_key": "sm_abcdefghijklmnopqrstuvwxyz"},
                "avatar": {"fal_api_key": "fal_abcdefghijklmnopqrstuvwxyz"},
            }
        )

        self.assertEqual(masked["openclaw"]["gateway_token"], "supe...1234")
        self.assertEqual(masked["supermemory"]["api_key"], "sm_a...wxyz")
        self.assertEqual(masked["avatar"]["fal_api_key"], "fal_...wxyz")

    def test_settings_endpoint_round_trips_lilly_sections(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                payload = {
                    "experience": {
                        "reply_mode": "speech_and_text",
                        "tone_mode": "playful",
                        "idle_mode": "active_companion",
                        "stage_preset": "soft_portrait",
                        "auto_scroll": False,
                        "stage_zoom": 1.18,
                        "stage_framing": "full",
                        "stage_background": "linear-gradient(#fff,#f8fafc)",
                    },
                    "openclaw": {"enabled": True, "agent_id": "main"},
                    "supermemory": {"enabled": True, "container_tag": "lilly_companion"},
                    "avatar": {"default_model": "fal-ai/ideogram/character"},
                }
                save_response = client.post("/api/settings", json=payload)
                self.assertEqual(save_response.status_code, 200)

                get_response = client.get("/api/settings")
                self.assertEqual(get_response.status_code, 200)
                body = get_response.json()

        self.assertEqual(body["experience"]["reply_mode"], "speech_and_text")
        self.assertEqual(body["experience"]["tone_mode"], "playful")
        self.assertEqual(body["experience"]["idle_mode"], "active_companion")
        self.assertEqual(body["experience"]["stage_preset"], "soft_portrait")
        self.assertFalse(body["experience"]["auto_scroll"])
        self.assertEqual(body["experience"]["stage_zoom"], 1.18)
        self.assertEqual(body["experience"]["stage_framing"], "full")
        self.assertEqual(body["experience"]["stage_background"], "linear-gradient(#fff,#f8fafc)")
        self.assertTrue(body["supermemory"]["enabled"])
        self.assertEqual(body["supermemory"]["container_tag"], "lilly_companion")
        self.assertEqual(body["avatar"]["default_model"], "fal-ai/ideogram/character")


if __name__ == "__main__":
    unittest.main()
