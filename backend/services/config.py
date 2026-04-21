import json
from pathlib import Path
from typing import Any, Optional

CONFIG_PATH = Path(__file__).parent.parent.parent / "config.json"

LLM_PRESETS = {
    "openai": {
        "name": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "needs_key": True,
        "default_model": "gpt-4o",
    },
    "groq": {
        "name": "Groq",
        "base_url": "https://api.groq.com/openai/v1",
        "needs_key": True,
        "default_model": "llama-3.3-70b-versatile",
    },
    "openrouter": {
        "name": "OpenRouter",
        "base_url": "https://openrouter.ai/api/v1",
        "needs_key": True,
        "default_model": "openai/gpt-4o",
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
    },
    "elevenlabs": {
        "name": "ElevenLabs",
        "needs_key": True,
    },
    "openai_tts": {
        "name": "OpenAI TTS",
        "needs_key": True,
    },
}

DEFAULT_CONFIG = {
    "user": {"name": "", "about": ""},
    "llm": {"provider": "", "base_url": "", "api_key": None, "model": ""},
    "tts": {"provider": "tiktok", "api_key": None, "voice": "jp_001"},
    "llm_providers": {},
    "tts_providers": {},
    "active_character": "",
    "onboarding_complete": False,
    "experience": {
        "mode": "lilly_desktop",
        "reply_mode": "text",
        "tone_mode": "adaptive",
        "idle_mode": "light",
        "stage_preset": "default",
        "auto_scroll": True,
        "voice_auto_after_input": True,
        "stage_style": "centered",
        "stage_zoom": 1.05,
        "stage_framing": "half",
        "stage_background": "transparent",
    },
    "openclaw": {
        "enabled": True,
        "gateway_url": "http://127.0.0.1:18789",
        "gateway_token": None,
        "agent_id": "main",
        "session_user": "lilly-desktop",
        "message_channel": "desktop-lilly",
    },
    "supermemory": {
        "enabled": True,
        "api_key": None,
        "container_tag": "lilly_companion",
        "shadow_sync": True,
    },
    "avatar": {
        "default_model": "fal-ai/ideogram/character",
        "edit_model": "fal-ai/flux-pro/kontext",
        "fallback_models": [
            "fal-ai/ideogram/character/edit",
            "fal-ai/recraft-v3",
        ],
        "fal_api_key": None,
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


def load_config() -> dict:
    """Load config from disk. Returns default if file missing or invalid."""
    if not CONFIG_PATH.exists():
        return json.loads(json.dumps(DEFAULT_CONFIG))
    try:
        data = json.loads(CONFIG_PATH.read_text())
        merged = json.loads(json.dumps(DEFAULT_CONFIG))
        for key, value in data.items():
            if key in merged and isinstance(merged[key], dict) and isinstance(value, dict):
                merged[key] = _deep_merge(merged[key], value)
            else:
                merged[key] = value
        return merged
    except (json.JSONDecodeError, OSError):
        return json.loads(json.dumps(DEFAULT_CONFIG))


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
        }

    tts = config.get("tts", {})
    if tts.get("provider"):
        providers = config.setdefault("tts_providers", {})
        providers[tts["provider"]] = {
            "api_key": tts.get("api_key"),
            "voice": tts.get("voice", ""),
        }

    CONFIG_PATH.write_text(json.dumps(config, indent=2))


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
        ("avatar", "fal_api_key"),
    ):
        value = masked.get(section, {}).get(key_name)
        if value and isinstance(value, str) and len(value) > 8:
            masked[section][key_name] = value[:4] + "..." + value[-4:]
        elif value:
            masked[section][key_name] = "***"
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
