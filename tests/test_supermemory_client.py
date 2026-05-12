import unittest
from unittest.mock import Mock, patch

import requests

from backend.services.supermemory_client import (
    _PROFILE_CACHE,
    _PROFILE_FAILURES,
    REDACTED_SUPERMEMORY_KEY,
    format_supermemory_error,
    get_supermemory_profile_safe,
    resolve_supermemory_settings,
    summarize_supermemory_profile,
)


class SupermemoryClientTests(unittest.TestCase):
    def setUp(self):
        _PROFILE_CACHE.clear()
        _PROFILE_FAILURES.clear()

    def test_summarize_supermemory_profile_handles_empty(self):
        summary = summarize_supermemory_profile(None)
        self.assertFalse(summary["enabled"])
        self.assertEqual(summary["relevant_memories"], [])

    def test_summarize_supermemory_profile_reads_static_dynamic_and_results(self):
        payload = {
            "_container_tag": "lilly_companion__default-user",
            "profile": {
                "static": ["User prefers direct replies", "User likes Lilly imagery"],
                "dynamic": ["Working on the Lilly desktop app"],
            },
            "searchResults": {
                "results": [
                    {"memory": "User wants wardrobe switching", "score": 0.91},
                    {"content": "User prefers OpenClaw as backend", "score": 0.83},
                ]
            },
        }
        summary = summarize_supermemory_profile(payload)
        self.assertTrue(summary["enabled"])
        self.assertEqual(summary["container_tag"], "lilly_companion__default-user")
        self.assertIn("User prefers direct replies", summary["summary"])
        self.assertEqual(len(summary["relevant_memories"]), 2)

    def test_get_supermemory_profile_safe_returns_none_on_request_failure(self):
        with patch(
            "backend.services.supermemory_client.get_supermemory_profile",
            side_effect=requests.RequestException("timeout sm_test_secret"),
        ), patch(
            "backend.services.supermemory_client.resolve_supermemory_settings",
            return_value={
                "enabled": True,
                "container_tag": "lilly_companion__default-user",
                "api_key": "sm_test_secret",
            },
        ), patch("builtins.print") as printed:
            self.assertIsNone(get_supermemory_profile_safe("wardrobe"))
            printed.assert_called()
            logged = str(printed.call_args[0][0])
            self.assertIn(REDACTED_SUPERMEMORY_KEY, logged)
            self.assertNotIn("sm_test_secret", logged)

    def test_get_supermemory_profile_safe_uses_cached_payload_during_cooldown(self):
        cached_payload = {"_container_tag": "lilly_companion__default-user", "profile": {}}
        with patch(
            "backend.services.supermemory_client.resolve_supermemory_settings",
            return_value={
                "enabled": True,
                "container_tag": "lilly_companion__default-user",
            },
        ), patch(
            "backend.services.supermemory_client.get_supermemory_profile",
            side_effect=[cached_payload, requests.RequestException("timeout")],
        ):
            self.assertEqual(get_supermemory_profile_safe("wardrobe"), cached_payload)
            self.assertEqual(get_supermemory_profile_safe("wardrobe"), cached_payload)

    def test_resolve_supermemory_settings_scopes_container_to_character(self):
        with patch(
            "backend.services.supermemory_client.load_config",
            return_value={
                "supermemory": {
                    "enabled": True,
                    "api_key": "sm_test_key",
                    "container_tag": "lilly_companion",
                    "shadow_sync": True,
                }
            },
        ), patch(
            "backend.services.supermemory_client.get_default_user_id",
            return_value="desktop-user",
        ):
            settings = resolve_supermemory_settings("raven")

        self.assertTrue(settings["enabled"])
        self.assertEqual(settings["root_tag"], "lilly_companion")
        self.assertEqual(settings["container_tag"], "lilly_companion__desktop-user__raven")

    def test_format_supermemory_error_redacts_configured_key(self):
        message = format_supermemory_error(
            requests.RequestException("headers include Bearer sm_live_secret"),
            settings={"api_key": "sm_live_secret"},
        )

        self.assertIn(REDACTED_SUPERMEMORY_KEY, message)
        self.assertNotIn("sm_live_secret", message)


if __name__ == "__main__":
    unittest.main()
