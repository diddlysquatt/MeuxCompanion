from __future__ import annotations

from typing import Any

import requests

from backend.services.config import load_config


XAI_CLIENT_SECRETS_URL = "https://api.x.ai/v1/realtime/client_secrets"


def resolve_realtime_voice_settings() -> dict[str, Any]:
    config = load_config().get("voice_realtime", {})
    api_key = str(config.get("api_key") or "").strip()
    model = str(config.get("model") or "grok-voice-think-fast-1.0").strip()
    websocket_url = str(config.get("websocket_url") or "wss://api.x.ai/v1/realtime").strip()
    ttl = int(config.get("ephemeral_token_ttl_seconds") or 300)
    return {
        "enabled": bool(config.get("enabled", False)),
        "provider": str(config.get("provider") or "xai").strip().lower(),
        "configured": bool(api_key),
        "has_api_key": bool(api_key),
        "model": model,
        "voice": str(config.get("voice") or "eve").strip(),
        "websocket_url": websocket_url,
        "ephemeral_token_ttl_seconds": max(60, min(ttl, 3600)),
        "turn_detection": str(config.get("turn_detection") or "server_vad").strip(),
        "_api_key": api_key,
    }


def realtime_voice_status() -> dict[str, Any]:
    settings = resolve_realtime_voice_settings()
    return {
        "enabled": settings["enabled"],
        "provider": settings["provider"],
        "configured": settings["configured"],
        "has_api_key": settings["has_api_key"],
        "model": settings["model"],
        "voice": settings["voice"],
        "websocket_url": settings["websocket_url"],
        "ephemeral_token_ttl_seconds": settings["ephemeral_token_ttl_seconds"],
        "turn_detection": settings["turn_detection"],
        "capabilities": {
            "browser_ephemeral_tokens": True,
            "server_vad": settings["turn_detection"] == "server_vad",
            "realtime_audio": True,
            "text_events": True,
        },
    }


def create_xai_ephemeral_token() -> dict[str, Any]:
    settings = resolve_realtime_voice_settings()
    if settings["provider"] != "xai":
        raise ValueError("Only xAI realtime voice is wired right now.")
    if not settings["has_api_key"]:
        raise ValueError("xAI API key is missing. Set XAI_API_KEY or save it in realtime voice settings.")

    response = requests.post(
        XAI_CLIENT_SECRETS_URL,
        headers={
            "Authorization": f"Bearer {settings['_api_key']}",
            "Content-Type": "application/json",
        },
        json={"expires_after": {"seconds": settings["ephemeral_token_ttl_seconds"]}},
        timeout=20,
    )
    response.raise_for_status()
    data = response.json()
    return {
        "provider": "xai",
        "model": settings["model"],
        "voice": settings["voice"],
        "websocket_url": f"{settings['websocket_url']}?model={settings['model']}",
        "browser_protocol_prefix": "xai-client-secret.",
        "turn_detection": settings["turn_detection"],
        "client_secret": data,
    }

