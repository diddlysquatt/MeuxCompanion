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
        self.assertFalse(config["experience"]["nsfw_on"])
        self.assertTrue(config["experience"]["auto_scroll"])
        self.assertEqual(config["experience"]["stage_zoom"], 1.05)
        self.assertEqual(config["experience"]["stage_framing"], "half")
        self.assertEqual(config["experience"]["stage_background"], "transparent")
        self.assertIn("characters", config)
        self.assertEqual(config["characters"], [])
        self.assertFalse(config["openclaw"]["shadow_activity_in_prompt"])
        self.assertEqual(config["llm"]["provider"], "deepseek")
        self.assertEqual(config["llm"]["base_url"], "https://api.deepseek.com")
        self.assertEqual(config["llm"]["model"], "deepseek-v4-flash")
        self.assertEqual(config["llm"]["preset_id"], "deepseek_v4_flash_companion")
        self.assertFalse(config["llm"]["reasoning_enabled"])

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
                        "nsfw_on": True,
                        "auto_scroll": False,
                        "stage_zoom": 1.18,
                        "stage_framing": "full",
                        "stage_background": "linear-gradient(#fff,#f8fafc)",
                    },
                    "openclaw": {"enabled": True, "agent_id": "main", "shadow_activity_in_prompt": True},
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
        self.assertTrue(body["experience"]["nsfw_on"])
        self.assertFalse(body["experience"]["auto_scroll"])
        self.assertEqual(body["experience"]["stage_zoom"], 1.18)
        self.assertEqual(body["experience"]["stage_framing"], "full")
        self.assertEqual(body["experience"]["stage_background"], "linear-gradient(#fff,#f8fafc)")
        self.assertTrue(body["openclaw"]["shadow_activity_in_prompt"])
        self.assertTrue(body["supermemory"]["enabled"])
        self.assertEqual(body["supermemory"]["container_tag"], "lilly_companion")
        self.assertEqual(body["avatar"]["default_model"], "fal-ai/ideogram/character")

    def test_switch_llm_restores_provider_scoped_keys(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                response = client.post(
                    "/api/config",
                    json={
                        "llm": {
                            "provider": "anthropic",
                            "base_url": "https://api.anthropic.com",
                            "api_key": "anthropic-secret-key",
                            "model": "claude-sonnet-4-5",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)

                response = client.post(
                    "/api/config",
                    json={
                        "llm": {
                            "provider": "openrouter",
                            "base_url": "https://openrouter.ai/api/v1",
                            "api_key": "openrouter-secret-key",
                            "model": "openrouter/auto",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)

                switch_response = client.post("/api/config/switch-llm", json={"provider": "anthropic"})
                self.assertEqual(switch_response.status_code, 200)

                body = client.get("/api/settings").json()

        self.assertEqual(body["llm"]["provider"], "anthropic")
        self.assertEqual(body["llm"]["base_url"], "https://api.anthropic.com")
        self.assertEqual(body["llm"]["model"], "claude-sonnet-4-5")
        self.assertEqual(body["llm"]["api_key"], "anth...-key")

    def test_updating_llm_provider_without_key_does_not_carry_previous_key(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {"OPENAI_API_KEY": "", "OPENROUTER_API_KEY": ""},
                clear=False,
            ):
                client = TestClient(main_app.app)
                response = client.post(
                    "/api/config",
                    json={
                        "llm": {
                            "provider": "openai",
                            "base_url": "https://api.openai.com/v1",
                            "api_key": "openai-secret-key",
                            "model": "gpt-5-mini",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)

                response = client.post(
                    "/api/config",
                    json={
                        "llm": {
                            "provider": "openrouter",
                            "base_url": "https://openrouter.ai/api/v1",
                            "api_key": "openrouter-secret-key",
                            "model": "openrouter/auto",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)

                response = client.post(
                    "/api/config",
                    json={
                        "llm": {
                            "provider": "openai",
                            "base_url": "https://api.openai.com/v1",
                            "model": "gpt-5-mini",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)
                raw = config_service.load_config()

        self.assertEqual(raw["llm"]["api_key"], "openai-secret-key")
        self.assertEqual(raw["llm_providers"]["openai"]["api_key"], "openai-secret-key")
        self.assertEqual(raw["llm_providers"]["openrouter"]["api_key"], "openrouter-secret-key")

    def test_env_keys_are_available_as_provider_fallbacks(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {
                    "OPENAI_API_KEY": "openai-env-secret",
                    "DEEPSEEK_API_KEY": "deepseek-env-secret",
                    "OPENROUTER_API_KEY": "openrouter-env-secret",
                    "FAL_KEY": "fal-env-secret",
                },
                clear=False,
            ):
                config = config_service.load_config()
                masked = config_service.mask_config(config)

        self.assertTrue(config["llm_providers"]["openai"]["api_key"])
        self.assertTrue(config["llm_providers"]["deepseek"]["api_key"])
        self.assertTrue(config["llm_providers"]["openrouter"]["api_key"])
        self.assertEqual(masked["llm_providers"]["openai"]["api_key"], "open...cret")
        self.assertEqual(masked["llm_providers"]["deepseek"]["api_key"], "deep...cret")
        self.assertEqual(masked["llm_providers"]["openrouter"]["api_key"], "open...cret")
        self.assertEqual(masked["avatar"]["fal_api_key"], "fal-...cret")
        self.assertEqual(config["llm_providers"]["deepseek"]["model"], "deepseek-v4-flash")

    def test_switch_llm_enables_openclaw_provider_route(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                response = client.post("/api/config/switch-llm", json={"provider": "openclaw"})
                self.assertEqual(response.status_code, 200)
                body = client.get("/api/settings").json()

        self.assertEqual(body["llm"]["provider"], "openclaw")
        self.assertEqual(body["llm"]["model"], "openclaw/main")
        self.assertTrue(body["openclaw"]["enabled"])

    def test_switch_llm_supports_deepseek_v4_defaults(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                response = client.post("/api/config/switch-llm", json={"provider": "deepseek"})
                self.assertEqual(response.status_code, 200)
                body = client.get("/api/settings").json()

        self.assertEqual(body["llm"]["provider"], "deepseek")
        self.assertEqual(body["llm"]["base_url"], "https://api.deepseek.com")
        self.assertEqual(body["llm"]["model"], "deepseek-v4-flash")
        self.assertEqual(body["llm"]["preset_id"], "deepseek_v4_flash_companion")
        self.assertFalse(body["llm"]["reasoning_enabled"])

    def test_switch_tts_restores_provider_scoped_voice_and_key(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                response = client.post(
                    "/api/config",
                    json={
                        "tts": {
                            "provider": "openai_tts",
                            "voice": "nova",
                            "api_key": "openai-voice-secret",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)

                response = client.post(
                    "/api/config",
                    json={
                        "tts": {
                            "provider": "elevenlabs",
                            "voice": "EXAVITQu4vr4xnSDxMaL",
                            "api_key": "elevenlabs-secret-key",
                        }
                    },
                )
                self.assertEqual(response.status_code, 200)

                switch_response = client.post("/api/config/switch-tts", json={"provider": "openai_tts"})
                self.assertEqual(switch_response.status_code, 200)
                openai_body = client.get("/api/settings").json()

                switch_response = client.post("/api/config/switch-tts", json={"provider": "tiktok"})
                self.assertEqual(switch_response.status_code, 200)
                tiktok_body = client.get("/api/settings").json()

        self.assertEqual(openai_body["tts"]["provider"], "openai_tts")
        self.assertEqual(openai_body["tts"]["voice"], "nova")
        self.assertEqual(openai_body["tts"]["api_key"], "open...cret")
        self.assertEqual(tiktok_body["tts"]["provider"], "tiktok")
        self.assertEqual(tiktok_body["tts"]["voice"], "en_us_001")
        self.assertIsNone(tiktok_body["tts"]["api_key"])


if __name__ == "__main__":
    unittest.main()
