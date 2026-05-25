import json
import threading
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
        self.assertIn("mempalace", config)
        self.assertIn("voice_realtime", config)
        self.assertIn("runpod", config)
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
        self.assertEqual(config["experience"]["ui_theme"], "rose")
        self.assertEqual(config["experience"]["ui_backdrop"], "ambient")
        self.assertEqual(config["experience"]["ui_density"], "comfortable")
        self.assertIn("characters", config)
        self.assertEqual(config["characters"], [])
        self.assertFalse(config["openclaw"]["shadow_activity_in_prompt"])
        self.assertTrue(config["mempalace"]["enabled"])
        self.assertTrue(config["mempalace"]["auto_export"])
        self.assertFalse(config["mempalace"]["auto_mine"])
        self.assertEqual(config["mempalace"]["export_filename"], "mempalace_export.md")
        self.assertFalse(config["voice_realtime"]["enabled"])
        self.assertEqual(config["voice_realtime"]["provider"], "xai")
        self.assertEqual(config["voice_realtime"]["model"], "grok-voice-think-fast-1.0")
        self.assertFalse(config["runpod"]["enabled"])
        self.assertEqual(config["runpod"]["base_url"], "https://api.runpod.ai/v2")
        self.assertIn("lilly_flux_lora_portrait", config["runpod"]["workflows"])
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
                "voice_realtime": {"api_key": "xai_abcdefghijklmnopqrstuvwxyz"},
                "runpod": {"api_key": "rpa_abcdefghijklmnopqrstuvwxyz"},
            }
        )

        self.assertEqual(masked["openclaw"]["gateway_token"], "supe...1234")
        self.assertEqual(masked["supermemory"]["api_key"], "sm_a...wxyz")
        self.assertEqual(masked["avatar"]["fal_api_key"], "fal_...wxyz")
        self.assertEqual(masked["voice_realtime"]["api_key"], "xai_...wxyz")
        self.assertEqual(masked["runpod"]["api_key"], "rpa_...wxyz")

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
                        "ui_theme": "cyan",
                        "ui_backdrop": "studio",
                        "ui_density": "compact",
                    },
                    "openclaw": {"enabled": True, "agent_id": "main", "shadow_activity_in_prompt": True},
                    "supermemory": {"enabled": True, "container_tag": "lilly_companion"},
                    "mempalace": {"enabled": True, "auto_export": True, "auto_mine": False},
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
        self.assertEqual(body["experience"]["ui_theme"], "cyan")
        self.assertEqual(body["experience"]["ui_backdrop"], "studio")
        self.assertEqual(body["experience"]["ui_density"], "compact")
        self.assertTrue(body["openclaw"]["shadow_activity_in_prompt"])
        self.assertTrue(body["supermemory"]["enabled"])
        self.assertEqual(body["supermemory"]["container_tag"], "lilly_companion")
        self.assertTrue(body["mempalace"]["enabled"])
        self.assertTrue(body["mempalace"]["auto_export"])
        self.assertFalse(body["mempalace"]["auto_mine"])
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
                    "XAI_API_KEY": "xai-env-secret",
                    "RUNPOD_API_KEY": "runpod-env-secret",
                    "RUNPOD_ENDPOINT_ID": "runpod-endpoint-id",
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
        self.assertEqual(masked["voice_realtime"]["api_key"], "xai-...cret")
        self.assertEqual(masked["runpod"]["api_key"], "runp...cret")
        self.assertEqual(config["runpod"]["endpoint_id"], "runpod-endpoint-id")
        self.assertEqual(config["llm_providers"]["deepseek"]["model"], "deepseek-v4-flash")

    def test_realtime_voice_status_and_missing_key_session(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {"XAI_API_KEY": "", "LILLY_XAI_API_KEY": ""},
                clear=False,
            ):
                client = TestClient(main_app.app)
                status = client.get("/api/voice/realtime/status").json()
                self.assertFalse(status["configured"])
                self.assertEqual(status["model"], "grok-voice-think-fast-1.0")

                response = client.post("/api/voice/realtime/xai/session")
                self.assertEqual(response.status_code, 400)

    def test_realtime_voice_status_inherits_saved_xai_tts_key(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            config_path.write_text(
                json.dumps(
                    {
                        "tts": {"provider": "xai_tts", "voice": "eve", "api_key": "xai-tts-secret"},
                        "voice_realtime": {"provider": "xai", "api_key": ""},
                    }
                ),
                encoding="utf-8",
            )
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {"XAI_API_KEY": "", "LILLY_XAI_API_KEY": ""},
                clear=False,
            ):
                client = TestClient(main_app.app)
                status = client.get("/api/voice/realtime/status").json()
                masked = config_service.mask_config(config_service.load_config())

        self.assertTrue(status["configured"])
        self.assertTrue(status["has_api_key"])
        self.assertEqual(masked["voice_realtime"]["api_key"], "xai-...cret")

    def test_realtime_voice_status_normalizes_non_voice_chat_model(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            config_path.write_text(
                json.dumps(
                    {
                        "voice_realtime": {
                            "provider": "xai",
                            "api_key": "xai-secret",
                            "model": "x-ai/grok-4.3",
                        },
                    }
                ),
                encoding="utf-8",
            )
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {"XAI_API_KEY": "", "LILLY_XAI_API_KEY": ""},
                clear=False,
            ):
                client = TestClient(main_app.app)
                status = client.get("/api/voice/realtime/status").json()

        self.assertEqual(status["model"], "grok-voice-think-fast-1.0")
        self.assertIn("requires an xAI voice model", status["model_warning"])

    def test_realtime_voice_session_uses_xai_ephemeral_token(self):
        class FakeResponse:
            def raise_for_status(self):
                return None

            def json(self):
                return {"value": "ephemeral-token"}

        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {"XAI_API_KEY": "xai-secret"},
                clear=False,
            ), patch("backend.services.realtime_voice.requests.post", return_value=FakeResponse()) as post_mock:
                client = TestClient(main_app.app)
                response = client.post("/api/voice/realtime/xai/session")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["provider"], "xai")
        self.assertEqual(body["browser_protocol_prefix"], "xai-client-secret.")
        self.assertIn("grok-voice-think-fast-1.0", body["websocket_url"])
        self.assertEqual(post_mock.call_args.kwargs["json"], {"expires_after": {"seconds": 300}})

    def test_runpod_status_and_missing_endpoint_job(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {
                    "RUNPOD_API_KEY": "runpod-secret",
                    "RUNPOD_KEY": "",
                    "RUNPOD_TOKEN": "",
                    "LILLY_RUNPOD_API_KEY": "",
                    "RUNPOD_ENDPOINT_ID": "",
                    "LILLY_RUNPOD_ENDPOINT_ID": "",
                },
                clear=False,
            ):
                client = TestClient(main_app.app)
                status = client.get("/api/image/runpod/status").json()
                self.assertTrue(status["has_api_key"])
                self.assertFalse(status["configured"])

                response = client.post("/api/image/runpod/jobs", json={"prompt": "adult fictional portrait"})
                self.assertEqual(response.status_code, 400)

    def test_runpod_endpoint_listing_redacts_api_key_surface(self):
        class FakeResponse:
            def raise_for_status(self):
                return None

            def json(self):
                return [
                    {
                        "id": "endpoint_123",
                        "name": "lilly-comfyui",
                        "gpuTypeIds": ["NVIDIA RTX 4090"],
                        "workersMax": 1,
                        "workersMin": 0,
                        "createdAt": "2026-05-06T00:00:00Z",
                        "secret": "must-not-leak",
                    }
                ]

        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.dict(
                "os.environ",
                {"RUNPOD_API_KEY": "runpod-secret"},
                clear=False,
            ), patch("backend.services.runpod_image.requests.get", return_value=FakeResponse()):
                client = TestClient(main_app.app)
                response = client.get("/api/image/runpod/endpoints")

        self.assertEqual(response.status_code, 200)
        endpoint = response.json()["endpoints"][0]
        self.assertEqual(endpoint["id"], "endpoint_123")
        self.assertNotIn("secret", endpoint)

    def test_adult_image_prompt_guard_blocks_minor_terms(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                response = client.post(
                    "/api/avatar/generate-base",
                    json={"prompt": "underage portrait", "nsfw": True, "character_id": "lilly"},
                )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["blocked"])
        self.assertEqual(body["category"], "minor_safety")

    def test_image_generation_missing_key_returns_actionable_failure(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path), patch(
                "backend.services.avatar_assets._get_fal_key",
                return_value=None,
            ):
                client = TestClient(main_app.app)
                response = client.post(
                    "/api/avatar/generate-base",
                    json={"prompt": "warm portrait", "nsfw": False, "character_id": "lilly"},
                )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["failed"])
        self.assertEqual(body["reason"], "missing_provider_key")
        self.assertIn("Provider tokens", body["recovery"])

    def test_image_generation_validation_failure_points_to_repair(self):
        with patch(
            "backend.api.avatar.generate_base_avatar",
            side_effect=RuntimeError("Generated image failed validation: all_black. The broken asset was hidden for review."),
        ):
            client = TestClient(main_app.app)
            response = client.post(
                "/api/avatar/generate-base",
                json={"prompt": "warm portrait", "nsfw": False, "character_id": "lilly"},
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["failed"])
        self.assertEqual(body["reason"], "image_validation_failed")
        self.assertIn("Open Repair", body["recovery"])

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

    def test_parallel_settings_updates_preserve_both_sections(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            with patch.object(config_service, "CONFIG_PATH", config_path):
                client = TestClient(main_app.app)
                barrier = threading.Barrier(2)
                errors: list[str] = []

                def post_update(payload: dict) -> None:
                    try:
                        barrier.wait(timeout=5)
                        response = client.post("/api/config", json=payload)
                        self.assertEqual(response.status_code, 200)
                    except Exception as exc:  # pragma: no cover - failure surfaced after threads join
                        errors.append(str(exc))

                threads = [
                    threading.Thread(
                        target=post_update,
                        args=({"experience": {"stage_zoom": 1.33, "stage_framing": "full"}},),
                    ),
                    threading.Thread(
                        target=post_update,
                        args=({"supermemory": {"container_tag": "parallel_lilly", "shadow_sync": False}},),
                    ),
                ]
                for thread in threads:
                    thread.start()
                for thread in threads:
                    thread.join(timeout=10)

                raw = config_service.load_config()

        self.assertEqual(errors, [])
        self.assertEqual(raw["experience"]["stage_zoom"], 1.33)
        self.assertEqual(raw["experience"]["stage_framing"], "full")
        self.assertEqual(raw["supermemory"]["container_tag"], "parallel_lilly")
        self.assertFalse(raw["supermemory"]["shadow_sync"])


if __name__ == "__main__":
    unittest.main()
