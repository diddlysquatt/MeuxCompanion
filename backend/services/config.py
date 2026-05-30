import json
import os
import threading
import time
from pathlib import Path
from collections.abc import Callable
from typing import Any, Optional, TypeVar

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent.parent.parent
load_dotenv(dotenv_path=ROOT_DIR / ".env")

CONFIG_PATH = ROOT_DIR / "config.json"
_CONFIG_WRITE_LOCK = threading.RLock()
T = TypeVar("T")

LLM_PRESETS = {
    "openai": {
        "name": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "needs_key": True,
        "default_model": "gpt-5.4-mini",
    },
    "deepseek": {
        "name": "DeepSeek",
        "base_url": "https://api.deepseek.com",
        "needs_key": True,
        "default_model": "deepseek-v4-flash",
        "default_preset_id": "deepseek_v4_flash_companion",
        "default_reasoning_enabled": False,
        "default_reasoning_effort": "high",
    },
    "anthropic": {
        "name": "Anthropic",
        "base_url": "https://api.anthropic.com/v1",
        "needs_key": True,
        "default_model": "claude-sonnet-4-6",
    },
    "moonshot": {
        "name": "Moonshot",
        "base_url": "https://api.moonshot.ai/v1",
        "needs_key": True,
        "default_model": "kimi-k2.6",
    },
    "groq": {
        "name": "Groq",
        "base_url": "https://api.groq.com/openai/v1",
        "needs_key": True,
        "default_model": "openai/gpt-oss-20b",
    },
    "openrouter": {
        "name": "OpenRouter",
        "base_url": "https://openrouter.ai/api/v1",
        "needs_key": True,
        "default_model": "x-ai/grok-4.3",
        "default_preset_id": "openrouter_xai_grok_4_3",
        "models": [
            "openrouter/auto",
            "x-ai/grok-4.3",
            "x-ai/grok-4.3-fast",
            "openrouter/owl-alpha",
            "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
            "poolside/laguna-xs.2:free",
            "anthropic/claude-opus-4.8",
            "anthropic/claude-opus-4.8-fast",
            "anthropic/claude-opus-4.6",
            "anthropic/claude-opus-4.6-fast",
            "anthropic/claude-opus-4.5",
            "anthropic/claude-sonnet-4.6",
            "qwen/qwen3-next-80b-a3b-instruct:free",
            "qwen/qwen3-next-80b-a3b-thinking:free",
            "qwen/qwen3-coder:free",
            "qwen/qwen3-coder",
            "qwen/qwen3-max",
            "qwen/qwen3-plus",
            "qwen/qwen3-omni",
            "qwen/qwen3-vl-plus",
            "qwen/qwen3-vl-max",
            "qwen/qwq-32b",
            "moonshotai/kimi-k2.6",
            "deepseek/deepseek-v4-flash",
            "deepseek/deepseek-v4-pro",
            "google/gemini-3.1-pro",
            "openai/gpt-5.4-mini",
        ],
        "default_reasoning_enabled": False,
        "default_reasoning_effort": "high",
    },
    "openclaw": {
        "name": "OpenClaw / OpenFlow",
        "base_url": "http://127.0.0.1:18789/v1",
        "needs_key": False,
        "default_model": "openclaw/main",
    },
    "ollama": {
        "name": "Ollama",
        "base_url": "http://localhost:11434/v1",
        "needs_key": False,
        "default_model": "llama3.2",
    },
    "nectara": {
        "name": "Nectara",
        "base_url": "https://api-nectara.chipling.xyz/v1",
        "needs_key": True,
        "default_model": "openai/gpt-oss-20b",
    },
    "custom": {
        "name": "Custom",
        "base_url": "",
        "needs_key": True,
        "default_model": "",
    },
}

TTS_PRESETS = {
    "tiktok": {
        "name": "TikTok TTS",
        "needs_key": False,
        "default_voice": "en_us_001",
    },
    "elevenlabs": {
        "name": "ElevenLabs",
        "needs_key": True,
        "default_voice": "EXAVITQu4vr4xnSDxMaL",
    },
    "openai_tts": {
        "name": "OpenAI TTS",
        "needs_key": True,
        "default_voice": "shimmer",
    },
    "xai_tts": {
        "name": "xAI Grok TTS",
        "needs_key": True,
        "default_voice": "eve",
    },
}

LLM_ENV_KEYS = {
    "openai": ("OPENAI_API_KEY",),
    "deepseek": ("DEEPSEEK_API_KEY",),
    "openrouter": ("OPENROUTER_API_KEY",),
    "anthropic": ("ANTHROPIC_API_KEY",),
    "moonshot": ("MOONSHOT_API_KEY",),
    "groq": ("GROQ_API_KEY",),
    "nectara": ("NECTARA_API_KEY",),
}

TTS_ENV_KEYS = {
    "openai_tts": ("OPENAI_API_KEY",),
    "elevenlabs": ("ELEVENLABS_API_KEY",),
    "xai_tts": ("XAI_API_KEY",),
}

GRAYDIENT_ENV_KEYS = ("GRAYDIENT_API_TOKEN", "GRAYDIENT_API_KEY", "PIRATE_DIFFUSION_API_TOKEN", "PIRATE_DIFFUSION_API_KEY")
TELEGRAM_API_ID_ENV_KEYS = ("TELEGRAM_API_ID", "PIRATE_TELEGRAM_API_ID", "GRAYDIENT_TELEGRAM_API_ID")
TELEGRAM_API_HASH_ENV_KEYS = ("TELEGRAM_API_HASH", "PIRATE_TELEGRAM_API_HASH", "GRAYDIENT_TELEGRAM_API_HASH")
TELEGRAM_PHONE_ENV_KEYS = ("TELEGRAM_PHONE", "PIRATE_TELEGRAM_PHONE", "GRAYDIENT_TELEGRAM_PHONE")
PIRATE_TELEGRAM_BOT_ENV_KEYS = ("PIRATE_TELEGRAM_BOT_USERNAME", "GRAYDIENT_TELEGRAM_BOT_USERNAME")
XAI_ENV_KEYS = ("XAI_API_KEY", "LILLY_XAI_API_KEY")

DEFAULT_CONFIG = {
    "user": {"name": "", "about": ""},
    "llm": {
        "provider": "deepseek",
        "base_url": "https://api.deepseek.com",
        "api_key": None,
        "model": "deepseek-v4-flash",
        "preset_id": "deepseek_v4_flash_companion",
        "reasoning_enabled": False,
        "reasoning_effort": "high",
    },
    "tts": {"provider": "tiktok", "api_key": None, "voice": "en_us_001"},
    "llm_providers": {},
    "tts_providers": {},
    "characters": [],
    "outfits": [],
    "active_character": "",
    "onboarding_complete": False,
    "experience": {
        "mode": "lilly_desktop",
        "reply_mode": "text",
        "tone_mode": "adaptive",
        "idle_mode": "light",
        "stage_preset": "default",
        "nsfw_on": False,
        "auto_scroll": True,
        "voice_auto_after_input": True,
        "stage_style": "portrait",
        "stage_zoom": 1.05,
        "stage_framing": "half",
        "stage_background": "transparent",
        "ui_theme": "rose",
        "ui_backdrop": "ambient",
        "ui_density": "comfortable",
    },
    "openclaw": {
        "enabled": True,
        "gateway_url": "http://127.0.0.1:18789",
        "gateway_token": None,
        "agent_id": "main",
        "session_user": "lilly-desktop",
        "message_channel": "desktop-lilly",
        "shadow_activity_in_prompt": False,
    },
    "supermemory": {
        "enabled": True,
        "api_key": None,
        "container_tag": "lilly_companion",
        "shadow_sync": True,
    },
    "mempalace": {
        "enabled": True,
        "auto_export": True,
        "auto_mine": False,
        "export_filename": "mempalace_export.md",
    },
    "voice_realtime": {
        "enabled": False,
        "provider": "xai",
        "model": "grok-voice-think-fast-1.0",
        "voice": "eve",
        "api_key": None,
        "websocket_url": "wss://api.x.ai/v1/realtime",
        "ephemeral_token_ttl_seconds": 300,
        "turn_detection": "server_vad",
    },
    "graydient": {
        "enabled": False,
        "api_key": None,
        "base_url": "https://app.graydient.ai/api/v3",
        "mode": "api",
        "default_route": "render",
        "default_size": "1024x1024",
        "default_steps": 30,
        "default_guidance": 6,
        "result_dir": "data/pirate_results",
        "telegram": {
            "enabled": False,
            "auto_send": False,
            "bot_username": "piratediffusion_bot",
            "api_id": None,
            "api_hash": None,
            "phone": None,
            "session_path": "data/pirate_results/telegram/pirate_telegram.session",
            "poll_timeout_seconds": 180,
            "poll_interval_seconds": 5,
        },
    },
    "avatar": {
        "provider": "graydient",
        "asset_dir": "data/avatar_assets/lilly",
    },
}


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    merged = {**base}
    for key, value in override.items():
        current = merged.get(key)
        if isinstance(current, dict) and isinstance(value, dict):
            merged[key] = _deep_merge(current, value)
        else:
            merged[key] = value
    return merged


def _first_env_value(names: tuple[str, ...]) -> str | None:
    for name in names:
        value = os.getenv(name)
        if value:
            return value.strip()
    return None


def _apply_env_provider_fallbacks(config: dict[str, Any]) -> dict[str, Any]:
    llm_providers = config.setdefault("llm_providers", {})
    for provider, env_names in LLM_ENV_KEYS.items():
        api_key = _first_env_value(env_names)
        if not api_key:
            continue
        preset = LLM_PRESETS.get(provider, {})
        saved = llm_providers.setdefault(provider, {})
        saved.setdefault("base_url", preset.get("base_url", ""))
        saved.setdefault("model", preset.get("default_model", ""))
        saved.setdefault("preset_id", preset.get("default_preset_id", ""))
        saved.setdefault("reasoning_enabled", preset.get("default_reasoning_enabled", False))
        saved.setdefault("reasoning_effort", preset.get("default_reasoning_effort", "high"))
        if not saved.get("api_key"):
            saved["api_key"] = api_key

    active_llm = config.setdefault("llm", {})
    active_provider = str(active_llm.get("provider") or "").strip().lower()
    active_env_key = _first_env_value(LLM_ENV_KEYS.get(active_provider, ()))
    if active_env_key and not active_llm.get("api_key"):
        active_llm["api_key"] = active_env_key

    tts_providers = config.setdefault("tts_providers", {})
    for provider, env_names in TTS_ENV_KEYS.items():
        api_key = _first_env_value(env_names)
        if not api_key:
            continue
        preset = TTS_PRESETS.get(provider, {})
        saved = tts_providers.setdefault(provider, {})
        saved.setdefault("voice", preset.get("default_voice", ""))
        if not saved.get("api_key"):
            saved["api_key"] = api_key

    active_tts = config.setdefault("tts", {})
    active_tts_provider = str(active_tts.get("provider") or "").strip().lower()
    active_tts_env_key = _first_env_value(TTS_ENV_KEYS.get(active_tts_provider, ()))
    if active_tts_env_key and not active_tts.get("api_key"):
        active_tts["api_key"] = active_tts_env_key

    graydient_key = _first_env_value(GRAYDIENT_ENV_KEYS)
    graydient = config.setdefault("graydient", {})
    if graydient_key and not graydient.get("api_key"):
        graydient["api_key"] = graydient_key
    telegram = graydient.setdefault("telegram", {})
    telegram_api_id = _first_env_value(TELEGRAM_API_ID_ENV_KEYS)
    telegram_api_hash = _first_env_value(TELEGRAM_API_HASH_ENV_KEYS)
    telegram_phone = _first_env_value(TELEGRAM_PHONE_ENV_KEYS)
    telegram_bot = _first_env_value(PIRATE_TELEGRAM_BOT_ENV_KEYS)
    if telegram_api_id and not telegram.get("api_id"):
        telegram["api_id"] = telegram_api_id
    if telegram_api_hash and not telegram.get("api_hash"):
        telegram["api_hash"] = telegram_api_hash
    if telegram_phone and not telegram.get("phone"):
        telegram["phone"] = telegram_phone
    if telegram_bot and not telegram.get("bot_username"):
        telegram["bot_username"] = telegram_bot

    xai_key = _first_env_value(XAI_ENV_KEYS)
    voice_realtime = config.setdefault("voice_realtime", {})
    if xai_key and not voice_realtime.get("api_key"):
        voice_realtime["api_key"] = xai_key
    if not voice_realtime.get("api_key"):
        saved_xai_tts = config.get("tts_providers", {}).get("xai_tts", {})
        active_tts = config.get("tts", {})
        saved_tts_key = str(saved_xai_tts.get("api_key") or "").strip()
        active_tts_key = str(active_tts.get("api_key") or "").strip() if active_tts.get("provider") == "xai_tts" else ""
        inherited_xai_key = saved_tts_key or active_tts_key
        if inherited_xai_key:
            voice_realtime["api_key"] = inherited_xai_key

    return config


def load_config() -> dict:
    """Load config from disk. Returns default if file missing or invalid."""
    if not CONFIG_PATH.exists():
        return _apply_env_provider_fallbacks(json.loads(json.dumps(DEFAULT_CONFIG)))
    try:
        data = json.loads(CONFIG_PATH.read_text())
        merged = json.loads(json.dumps(DEFAULT_CONFIG))
        for key, value in data.items():
            if key in merged and isinstance(merged[key], dict) and isinstance(value, dict):
                merged[key] = _deep_merge(merged[key], value)
            else:
                merged[key] = value
        return _apply_env_provider_fallbacks(merged)
    except (json.JSONDecodeError, OSError):
        return _apply_env_provider_fallbacks(json.loads(json.dumps(DEFAULT_CONFIG)))


def save_config(config: dict) -> None:
    """Write config to disk. Also persists per-provider settings."""
    # Auto-save per-provider config when llm/tts section has a provider set
    llm = config.get("llm", {})
    if llm.get("provider"):
        providers = config.setdefault("llm_providers", {})
        providers[llm["provider"]] = {
            "base_url": llm.get("base_url", ""),
            "api_key": llm.get("api_key"),
            "model": llm.get("model", ""),
            "preset_id": llm.get("preset_id", ""),
            "reasoning_enabled": bool(llm.get("reasoning_enabled")),
            "reasoning_effort": llm.get("reasoning_effort", "high"),
        }

    tts = config.get("tts", {})
    if tts.get("provider"):
        providers = config.setdefault("tts_providers", {})
        providers[tts["provider"]] = {
            "api_key": tts.get("api_key"),
            "voice": tts.get("voice", ""),
        }

    payload = json.dumps(config, indent=2)
    with _CONFIG_WRITE_LOCK:
        tmp_path = CONFIG_PATH.with_name(
            f".{CONFIG_PATH.name}.{os.getpid()}.{threading.get_ident()}.tmp"
        )
        last_error: PermissionError | None = None
        for attempt in range(5):
            tmp_path.write_text(payload, encoding="utf-8")
            try:
                tmp_path.replace(CONFIG_PATH)
                return
            except PermissionError as exc:
                last_error = exc
                time.sleep(0.05 * (attempt + 1))

        try:
            CONFIG_PATH.write_text(payload, encoding="utf-8")
        except PermissionError:
            if last_error:
                raise last_error
            raise
        finally:
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass


def mutate_config(mutator: Callable[[dict], T]) -> T:
    """Serialize config read-modify-write operations so concurrent updates do not clobber each other."""
    with _CONFIG_WRITE_LOCK:
        config = load_config()
        result = mutator(config)
        save_config(config)
        return result


def mask_config(config: dict) -> dict:
    """Return config with API keys masked for frontend consumption."""
    masked = json.loads(json.dumps(config))
    for section in ("llm", "tts"):
        key = masked.get(section, {}).get("api_key")
        if key and isinstance(key, str) and len(key) > 8:
            masked[section]["api_key"] = key[:4] + "..." + key[-4:]
        elif key:
            masked[section]["api_key"] = "***"
    # Mask per-provider keys too
    for store in ("llm_providers", "tts_providers"):
        for pid, pdata in masked.get(store, {}).items():
            key = pdata.get("api_key")
            if key and isinstance(key, str) and len(key) > 8:
                pdata["api_key"] = key[:4] + "..." + key[-4:]
            elif key:
                pdata["api_key"] = "***"

    for section, key_name in (
        ("openclaw", "gateway_token"),
        ("supermemory", "api_key"),
        ("avatar", "api_key"),
        ("voice_realtime", "api_key"),
        ("graydient", "api_key"),
    ):
        value = masked.get(section, {}).get(key_name)
        if value and isinstance(value, str) and len(value) > 8:
            masked[section][key_name] = value[:4] + "..." + value[-4:]
        elif value:
            masked[section][key_name] = "***"
    telegram = masked.get("graydient", {}).get("telegram")
    if isinstance(telegram, dict):
        for key_name in ("api_hash", "phone"):
            value = telegram.get(key_name)
            if value and isinstance(value, str) and len(value) > 8:
                telegram[key_name] = value[:4] + "..." + value[-4:]
            elif value:
                telegram[key_name] = "***"
    return masked


def get_configured_providers() -> dict:
    """Return which LLM/TTS providers have been configured."""
    config = load_config()
    llm_configured = {}
    for pid, pdata in config.get("llm_providers", {}).items():
        has_key = bool(pdata.get("api_key"))
        preset = LLM_PRESETS.get(pid, {})
        needs_key = preset.get("needs_key", True)
        llm_configured[pid] = {
            "configured": (not needs_key) or has_key,
            "model": pdata.get("model", ""),
        }

    tts_configured = {}
    for pid, pdata in config.get("tts_providers", {}).items():
        has_key = bool(pdata.get("api_key"))
        preset = TTS_PRESETS.get(pid, {})
        needs_key = preset.get("needs_key", True)
        tts_configured[pid] = {
            "configured": (not needs_key) or has_key,
            "voice": pdata.get("voice", ""),
        }

    return {"llm": llm_configured, "tts": tts_configured}
