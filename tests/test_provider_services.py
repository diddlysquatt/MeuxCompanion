import unittest
from unittest.mock import Mock, patch

from backend.services import realtime_voice, runpod_image


class ProviderServiceTests(unittest.TestCase):
    def test_runpod_status_masks_key_and_reports_missing_endpoint(self):
        with patch.object(
            runpod_image,
            "load_config",
            return_value={
                "runpod": {
                    "enabled": True,
                    "api_key": "rpa_secret",
                    "endpoint_id": "",
                    "base_url": "https://api.runpod.ai/v2",
                    "default_workflow": "lilly_flux_lora_portrait",
                }
            },
        ):
            status = runpod_image.runpod_status()

        self.assertTrue(status["enabled"])
        self.assertTrue(status["has_api_key"])
        self.assertFalse(status["configured"])
        self.assertNotIn("rpa_secret", str(status))
        self.assertIn("lilly_flux_lora_portrait", status["workflows"])

    def test_runpod_submit_uses_endpoint_without_exposing_key(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"id": "job_123", "status": "IN_QUEUE"}
        with patch.object(
            runpod_image,
            "load_config",
            return_value={
                "runpod": {
                    "api_key": "rpa_secret",
                    "endpoint_id": "endpoint_123",
                    "base_url": "https://api.runpod.ai/v2",
                    "default_workflow": "lilly_flux_lora_portrait",
                }
            },
        ), patch.object(runpod_image.requests, "post", return_value=response) as post:
            result = runpod_image.submit_comfy_job(prompt="adult fictional companion portrait")

        self.assertEqual(result["id"], "job_123")
        self.assertEqual(post.call_args.args[0], "https://api.runpod.ai/v2/endpoint_123/run")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer rpa_secret")
        self.assertIn("workflow", post.call_args.kwargs["json"]["input"])

    def test_xai_realtime_token_request_uses_server_key_only(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"value": "ephemeral_secret"}
        with patch.object(
            realtime_voice,
            "load_config",
            return_value={
                "voice_realtime": {
                    "enabled": True,
                    "provider": "xai",
                    "api_key": "xai_secret",
                    "model": "grok-voice-think-fast-1.0",
                    "voice": "eve",
                    "websocket_url": "wss://api.x.ai/v1/realtime",
                    "ephemeral_token_ttl_seconds": 300,
                }
            },
        ), patch.object(realtime_voice.requests, "post", return_value=response) as post:
            token = realtime_voice.create_xai_ephemeral_token()

        self.assertEqual(post.call_args.args[0], realtime_voice.XAI_CLIENT_SECRETS_URL)
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer xai_secret")
        self.assertEqual(token["client_secret"]["value"], "ephemeral_secret")
        self.assertEqual(token["browser_protocol_prefix"], "xai-client-secret.")
        self.assertNotIn("xai_secret", str(token))


if __name__ == "__main__":
    unittest.main()
