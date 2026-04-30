import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app


class TtsApiTests(unittest.TestCase):
    def test_tts_endpoint_accepts_provider_and_voice_override(self):
        with patch("backend.api.tts.generate_tts_with_overrides", return_value="ZmFrZS1hdWRpbw==") as generate_mock:
            client = TestClient(main_app.app)
            response = client.post(
                "/api/tts",
                json={
                    "text": "preview line",
                    "voice": "shimmer",
                    "provider": "openai_tts",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["audio"], "ZmFrZS1hdWRpbw==")
        generate_mock.assert_called_once_with(
            "preview line",
            voice="shimmer",
            provider="openai_tts",
            api_key=None,
        )

    def test_tts_endpoint_accepts_api_key_override(self):
        with patch("backend.api.tts.generate_tts_with_overrides", return_value="ZmFrZS1hdWRpbw==") as generate_mock:
            client = TestClient(main_app.app)
            response = client.post(
                "/api/tts",
                json={
                    "text": "preview line",
                    "voice": "shimmer",
                    "provider": "openai_tts",
                    "api_key": "draft-preview-key",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["audio"], "ZmFrZS1hdWRpbw==")
        generate_mock.assert_called_once_with(
            "preview line",
            voice="shimmer",
            provider="openai_tts",
            api_key="draft-preview-key",
        )


if __name__ == "__main__":
    unittest.main()
