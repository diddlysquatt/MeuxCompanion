import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from backend.services import llm


class LlmRoutingTests(unittest.TestCase):
    def setUp(self):
        llm._cached_openai_clients.clear()
        llm._cached_anthropic_clients.clear()

    def test_chat_uses_anthropic_branch_when_provider_is_anthropic(self):
        fake_response = SimpleNamespace(content=[SimpleNamespace(text="hi from claude")])
        fake_client = Mock()
        fake_client.messages.create.return_value = fake_response

        with patch(
            "backend.services.llm.load_config",
            return_value={
                "llm": {
                    "provider": "anthropic",
                    "api_key": "anthropic-key",
                    "model": "claude-sonnet-4-5",
                    "base_url": "https://api.anthropic.com/v1",
                }
            },
        ), patch("backend.services.llm.Anthropic", return_value=fake_client):
            text = llm.chat(
                [
                    {"role": "system", "content": "Be warm."},
                    {"role": "user", "content": "Say hi."},
                ]
            )

        self.assertEqual(text, "hi from claude")
        fake_client.messages.create.assert_called_once()

    def test_chat_stream_uses_openai_compatible_branch_for_openrouter(self):
        fake_chunk = SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="hello"))])
        fake_client = Mock()
        fake_client.chat.completions.create.return_value = [fake_chunk]

        with patch(
            "backend.services.llm.load_config",
            return_value={
                "llm": {
                    "provider": "openrouter",
                    "api_key": "or-key",
                    "model": "openrouter/auto",
                    "base_url": "https://openrouter.ai/api/v1",
                }
            },
        ), patch("backend.services.llm.OpenAI", return_value=fake_client):
            chunks = list(
                llm.chat_stream(
                    [
                        {"role": "system", "content": "Be warm."},
                        {"role": "user", "content": "Say hi."},
                    ]
                )
            )

        self.assertEqual(chunks, ["hello"])
        fake_client.chat.completions.create.assert_called_once()

    def test_chat_stream_uses_max_completion_tokens_for_current_openai_models(self):
        fake_chunk = SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="hello"))])
        fake_client = Mock()
        fake_client.chat.completions.create.return_value = [fake_chunk]

        with patch(
            "backend.services.llm.load_config",
            return_value={
                "llm": {
                    "provider": "openai",
                    "api_key": "openai-key",
                    "model": "gpt-5-mini",
                    "base_url": "https://api.openai.com/v1",
                }
            },
        ), patch("backend.services.llm.OpenAI", return_value=fake_client):
            chunks = list(llm.chat_stream([{"role": "user", "content": "Say hi."}], max_tokens=24))

        self.assertEqual(chunks, ["hello"])
        _, kwargs = fake_client.chat.completions.create.call_args
        self.assertEqual(kwargs["max_completion_tokens"], 24)
        self.assertNotIn("max_tokens", kwargs)
        self.assertNotIn("temperature", kwargs)

    def test_deepseek_v4_flash_disables_thinking_for_companion_preset(self):
        fake_chunk = SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="hello"))])
        fake_client = Mock()
        fake_client.chat.completions.create.return_value = [fake_chunk]

        with patch(
            "backend.services.llm.load_config",
            return_value={
                "llm": {
                    "provider": "deepseek",
                    "api_key": "deepseek-key",
                    "model": "deepseek-v4-flash",
                    "base_url": "https://api.deepseek.com",
                    "preset_id": "deepseek_v4_flash_companion",
                    "reasoning_enabled": False,
                    "reasoning_effort": "high",
                }
            },
        ), patch("backend.services.llm.OpenAI", return_value=fake_client):
            chunks = list(llm.chat_stream([{"role": "user", "content": "Say hi."}], max_tokens=32))

        self.assertEqual(chunks, ["hello"])
        _, kwargs = fake_client.chat.completions.create.call_args
        self.assertEqual(kwargs["model"], "deepseek-v4-flash")
        self.assertEqual(kwargs["max_tokens"], 32)
        self.assertEqual(kwargs["extra_body"], {"thinking": {"type": "disabled"}})
        self.assertIn("temperature", kwargs)
        self.assertNotIn("reasoning_effort", kwargs)

    def test_deepseek_v4_pro_can_enable_high_reasoning(self):
        fake_response = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="hello"))])
        fake_client = Mock()
        fake_client.chat.completions.create.return_value = fake_response

        with patch(
            "backend.services.llm.load_config",
            return_value={
                "llm": {
                    "provider": "deepseek",
                    "api_key": "deepseek-key",
                    "model": "deepseek-v4-pro",
                    "base_url": "https://api.deepseek.com",
                    "preset_id": "deepseek_v4_pro_deep",
                    "reasoning_enabled": True,
                    "reasoning_effort": "high",
                }
            },
        ), patch("backend.services.llm.OpenAI", return_value=fake_client):
            text = llm.chat([{"role": "user", "content": "Say hi."}], max_tokens=48)

        self.assertEqual(text, "hello")
        _, kwargs = fake_client.chat.completions.create.call_args
        self.assertEqual(kwargs["model"], "deepseek-v4-pro")
        self.assertEqual(kwargs["max_tokens"], 48)
        self.assertEqual(kwargs["extra_body"], {"thinking": {"type": "enabled"}})
        self.assertEqual(kwargs["reasoning_effort"], "high")
        self.assertNotIn("temperature", kwargs)


if __name__ == "__main__":
    unittest.main()
