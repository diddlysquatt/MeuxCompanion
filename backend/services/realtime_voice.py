from __future__ import annotations

from typing import Any

import requests

from backend.services.character import load_character
from backend.services.config import load_config
from backend.services.memory_store import append_memory
from backend.services.mempalace_bridge import sync_character_memory_to_mempalace
from backend.services.session_store import append_session_message, load_session_history
from backend.services.shadow_memory import append_daily_conversation_note, build_shadow_memory_profile
from backend.services.state_store import load_character_state


XAI_CLIENT_SECRETS_URL = "https://api.x.ai/v1/realtime/client_secrets"
DEFAULT_XAI_VOICE_MODEL = "grok-voice-think-fast-1.0"


def _normalize_xai_voice_model(model: str) -> tuple[str, str | None]:
    candidate = (model or DEFAULT_XAI_VOICE_MODEL).strip()
    if candidate.startswith("grok-voice-"):
        return candidate, None
    return DEFAULT_XAI_VOICE_MODEL, (
        f"Live Voice requires an xAI voice model. Ignoring non-voice model '{candidate}'."
    )


def resolve_realtime_voice_settings() -> dict[str, Any]:
    config = load_config().get("voice_realtime", {})
    api_key = str(config.get("api_key") or "").strip()
    model, model_warning = _normalize_xai_voice_model(str(config.get("model") or DEFAULT_XAI_VOICE_MODEL))
    websocket_url = str(config.get("websocket_url") or "wss://api.x.ai/v1/realtime").strip()
    ttl = int(config.get("ephemeral_token_ttl_seconds") or 300)
    return {
        "enabled": bool(config.get("enabled", False)),
        "provider": str(config.get("provider") or "xai").strip().lower(),
        "configured": bool(api_key),
        "has_api_key": bool(api_key),
        "model": model,
        "model_warning": model_warning,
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
        "model_warning": settings["model_warning"],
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


def _trim_block(text: str, max_chars: int) -> str:
    cleaned = str(text or "").strip()
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max_chars - 3].rstrip() + "..."


def build_realtime_character_instructions(character_id: str = "lilly") -> dict[str, str]:
    resolved_character_id = str(character_id or "lilly").strip() or "lilly"
    character = load_character(resolved_character_id) or load_character("lilly") or {}
    display_name = str(character.get("name") or resolved_character_id).strip() or resolved_character_id
    system_prompt = _trim_block(str(character.get("system_prompt") or ""), 3500)
    state = load_character_state(resolved_character_id)
    memory = build_shadow_memory_profile(character_id=resolved_character_id)
    recent_messages = load_session_history(resolved_character_id, limit=8)
    recent_chat = "\n".join(
        f"{item.get('role', 'unknown')}: {_trim_block(str(item.get('content') or ''), 360)}"
        for item in recent_messages
        if str(item.get("content") or "").strip()
    )
    daily_notes = "\n\n".join(
        f"{note.get('date')}: {_trim_block(str(note.get('content') or ''), 800)}"
        for note in memory.get("daily_notes", [])[:3]
    )
    visual_state = state.get("visual_state") or {}
    relationship = (
        f"trust={round(float(state.get('trust', 0)) * 100)}%, "
        f"affection={round(float(state.get('affection', 0)) * 100)}%, "
        f"energy={round(float(state.get('energy', 0)) * 100)}%, "
        f"mood={state.get('mood', 'neutral')}"
    )
    instructions = "\n\n".join(
        part
        for part in [
            (
                f"You are {display_name}, the currently active companion in LillyCompanion. "
                "This is a live voice conversation, so speak naturally, stay concise, and do not describe hidden UI or backend details."
            ),
            system_prompt,
            f"Current relationship/state: {relationship}.",
            f"Current visual context: outfit={visual_state.get('outfit_name') or visual_state.get('category') or 'unknown'}, expression={visual_state.get('expression') or 'unknown'}.",
            f"Long-term memory summary:\n{_trim_block(str(memory.get('summary') or ''), 2200)}" if memory.get("summary") else "",
            f"Recent journal notes:\n{daily_notes}" if daily_notes else "",
            f"Recent chat context:\n{recent_chat}" if recent_chat else "",
            "When the user speaks, answer as this active character. Do not switch characters unless the user explicitly asks.",
        ]
        if part
    )
    return {
        "character_id": resolved_character_id,
        "character_name": display_name,
        "instructions": _trim_block(instructions, 9000),
    }


def create_xai_ephemeral_token(character_id: str = "lilly") -> dict[str, Any]:
    settings = resolve_realtime_voice_settings()
    if settings["provider"] != "xai":
        raise ValueError("Only xAI realtime voice is wired right now.")
    if not settings["has_api_key"]:
        raise ValueError("xAI API key is missing. Set XAI_API_KEY or save it in realtime voice settings.")
    character_context = build_realtime_character_instructions(character_id)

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
        "character_id": character_context["character_id"],
        "character_name": character_context["character_name"],
        "model": settings["model"],
        "voice": settings["voice"],
        "instructions": character_context["instructions"],
        "websocket_url": f"{settings['websocket_url']}?model={settings['model']}",
        "browser_protocol_prefix": "xai-client-secret.",
        "turn_detection": settings["turn_detection"],
        "client_secret": data,
    }


def persist_realtime_voice_transcript(
    *,
    character_id: str,
    messages: list[dict[str, Any]],
) -> dict[str, Any]:
    resolved_character_id = str(character_id or "lilly").strip() or "lilly"
    saved_messages: list[dict[str, str]] = []
    for item in messages:
        role = str(item.get("role") or "").strip().lower()
        text = str(item.get("text") or item.get("content") or "").strip()
        if role not in {"user", "assistant"} or not text:
            continue
        append_session_message(
            resolved_character_id,
            role,
            text,
            metadata={"source": "live_voice", "provider": "xai_realtime"},
        )
        saved_messages.append({"role": role, "text": text})

    paired_notes = 0
    pending_user: str | None = None
    for item in saved_messages:
        if item["role"] == "user":
            pending_user = item["text"]
            continue
        if item["role"] == "assistant" and pending_user:
            append_daily_conversation_note(pending_user, item["text"], character_id=resolved_character_id)
            paired_notes += 1
            pending_user = None

    memory = None
    if saved_messages:
        compact = " ".join(f"{item['role']}: {item['text']}" for item in saved_messages)
        memory = append_memory(
            resolved_character_id,
            "episodic",
            _trim_block(f"Live voice session captured: {compact}", 1400),
            importance=0.45,
            tags=["live_voice", "conversation"],
            metadata={"provider": "xai_realtime", "message_count": len(saved_messages)},
        )
    mempalace = sync_character_memory_to_mempalace(resolved_character_id, reason="live_voice_transcript")
    return {
        "ok": True,
        "character_id": resolved_character_id,
        "saved_messages": len(saved_messages),
        "paired_notes": paired_notes,
        "memory_id": memory.get("id") if memory else None,
        "mempalace": mempalace,
    }
