import unittest
from unittest.mock import patch

from backend.services import tts as tts_service


class TtsCacheTests(unittest.TestCase):
    def setUp(self):
        tts_service.clear_tts_cache()

    def tearDown(self):
        tts_service.clear_tts_cache()

    def test_generate_tts_caches_tiktok_audio_for_equivalent_whitespace(self):
        with patch.object(tts_service, "_endpoint_ok", return_value=True), patch.object(
            tts_service,
            "_generate_audio",
            return_value=b'{"data":"ZmFrZS1hdWRpbw=="}',
        ) as generate_mock:
            first = tts_service.generate_tts("preview line", voice="jp_001")
            second = tts_service.generate_tts("preview   line", voice="jp_001")

        self.assertEqual(first, "ZmFrZS1hdWRpbw==")
        self.assertEqual(second, "ZmFrZS1hdWRpbw==")
        generate_mock.assert_called_once()

    def test_generate_tts_with_overrides_caches_by_provider_and_voice(self):
        with patch.object(
            tts_service,
            "load_config",
            return_value={"tts": {"provider": "openai_tts", "voice": "shimmer", "api_key": "test"}, "tts_providers": {}},
        ), patch.object(
            tts_service,
            "_generate_openai_tts",
            side_effect=["audio-one", "audio-two"],
        ) as generate_mock:
            first = tts_service.generate_tts_with_overrides(
                "preview line",
                provider="openai_tts",
                voice="shimmer",
                api_key="test",
            )
            second = tts_service.generate_tts_with_overrides(
                "preview line",
                provider="openai_tts",
                voice="shimmer",
                api_key="test",
            )
            third = tts_service.generate_tts_with_overrides(
                "preview line",
                provider="openai_tts",
                voice="nova",
                api_key="test",
            )

        self.assertEqual(first, "audio-one")
        self.assertEqual(second, "audio-one")
        self.assertEqual(third, "audio-two")
        self.assertEqual(generate_mock.call_count, 2)

    def test_generate_tts_with_overrides_unsupported_provider_falls_back_to_tiktok(self):
        with patch.object(
            tts_service,
            "load_config",
            return_value={"tts": {"provider": "removed_provider", "voice": "eve", "api_key": "test"}, "tts_providers": {}},
        ), patch.object(
            tts_service,
            "generate_tts",
            return_value="fallback-audio",
        ) as fallback_mock:
            audio = tts_service.generate_tts_with_overrides(
                "preview line",
                provider="removed_provider",
                voice="ara",
                api_key="test",
            )

        self.assertEqual(audio, "fallback-audio")
        fallback_mock.assert_called_once_with("preview line", "ara")


if __name__ == "__main__":
    unittest.main()
