import os
import time
from pathlib import Path
from typing import Any

import requests

from backend.services.config import load_config
from backend.services.session_store import get_default_user_id

WSL_OPENCLAW_ENV = Path(r"\\wsl.localhost\Ubuntu\home\timse\.openclaw-telegram\.env")
SUPERMEMORY_TIMEOUT = 8
PROFILE_CACHE_TTL_SECONDS = 120
PROFILE_FAILURE_COOLDOWN_SECONDS = 90
_PROFILE_CACHE: dict[str, dict[str, Any]] = {}
_PROFILE_FAILURES: dict[str, float] = {}
REDACTED_SUPERMEMORY_KEY = "[redacted-supermemory-key]"


def _read_env_value(path: Path, key: str) -> str | None:
    if not path.exists():
        return None
    prefix = f"{key}="
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(prefix):
            return line[len(prefix):].strip()
    return None


def _normalize_character_id(character_id: str | None) -> str:
    normalized = str(character_id or "lilly").strip().lower().replace(" ", "_")
    normalized = "".join(ch for ch in normalized if ch.isalnum() or ch in {"_", "-"})
    return normalized or "lilly"


def resolve_supermemory_settings(character_id: str = "lilly") -> dict[str, Any]:
    config = load_config().get("supermemory", {})
    api_key = (
        os.getenv("SUPERMEMORY_API_KEY")
        or os.getenv("SUPERMEMORY_OPENCLAW_API_KEY")
        or config.get("api_key")
        or _read_env_value(WSL_OPENCLAW_ENV, "SUPERMEMORY_API_KEY")
        or _read_env_value(WSL_OPENCLAW_ENV, "SUPERMEMORY_OPENCLAW_API_KEY")
    )
    root_tag = str(config.get("container_tag") or "lilly_companion").strip() or "lilly_companion"
    user_id = get_default_user_id()
    normalized_character_id = _normalize_character_id(character_id)
    return {
        "enabled": bool(config.get("enabled", True)) and bool(api_key),
        "api_key": api_key,
        "root_tag": root_tag,
        "container_tag": f"{root_tag}__{user_id}__{normalized_character_id}",
        "user_id": user_id,
        "character_id": normalized_character_id,
        "shadow_sync": bool(config.get("shadow_sync", True)),
    }


def _headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "x-supermemory-api-key": api_key,
        "Content-Type": "application/json",
    }


def _post_json(url: str, payload: dict[str, Any], api_key: str) -> dict[str, Any]:
    response = requests.post(
        url,
        headers=_headers(api_key),
        json=payload,
        timeout=SUPERMEMORY_TIMEOUT,
    )
    response.raise_for_status()
    return response.json()


def _redact_secret(text: str, secret: str | None) -> str:
    candidate = str(secret or "").strip()
    if not candidate:
        return text
    return text.replace(candidate, REDACTED_SUPERMEMORY_KEY)


def format_supermemory_error(
    exc: Exception,
    *,
    character_id: str = "lilly",
    settings: dict[str, Any] | None = None,
) -> str:
    text = str(exc) or exc.__class__.__name__
    safe_settings = settings
    try:
        safe_settings = safe_settings or resolve_supermemory_settings(character_id)
    except Exception:
        safe_settings = safe_settings or {}

    text = _redact_secret(text, safe_settings.get("api_key"))
    text = _redact_secret(text, os.getenv("SUPERMEMORY_API_KEY"))
    text = _redact_secret(text, os.getenv("SUPERMEMORY_OPENCLAW_API_KEY"))

    label = exc.__class__.__name__
    return text if text.startswith(label) else f"{label}: {text}"


def supermemory_available() -> bool:
    return bool(resolve_supermemory_settings()["enabled"])


def get_supermemory_profile(query: str | None = None, *, character_id: str = "lilly") -> dict[str, Any] | None:
    settings = resolve_supermemory_settings(character_id)
    if not settings["enabled"]:
        return None

    payload: dict[str, Any] = {"containerTag": settings["container_tag"]}
    if query:
        payload["q"] = query

    result = _post_json("https://api.supermemory.ai/v4/profile", payload, settings["api_key"])
    result["_container_tag"] = settings["container_tag"]
    result["_root_tag"] = settings["root_tag"]
    return result


def get_supermemory_profile_safe(query: str | None = None, *, character_id: str = "lilly") -> dict[str, Any] | None:
    settings = resolve_supermemory_settings(character_id)
    if not settings["enabled"]:
        return None

    cache_key = f"{settings['container_tag']}::{query or ''}"
    now = time.time()
    cached = _PROFILE_CACHE.get(cache_key)
    if cached and now - cached["ts"] <= PROFILE_CACHE_TTL_SECONDS:
        return cached["payload"]

    failure_ts = _PROFILE_FAILURES.get(cache_key)
    if failure_ts and now - failure_ts <= PROFILE_FAILURE_COOLDOWN_SECONDS:
        if cached:
            return cached["payload"]
        return None

    try:
        payload = get_supermemory_profile(query=query, character_id=character_id)
        _PROFILE_CACHE[cache_key] = {"ts": now, "payload": payload}
        _PROFILE_FAILURES.pop(cache_key, None)
        return payload
    except requests.RequestException as exc:
        print(f"Supermemory profile lookup failed: {format_supermemory_error(exc, settings=settings)}")
        _PROFILE_FAILURES[cache_key] = now
        if cached:
            return cached["payload"]
        return None
    except Exception as exc:
        print(f"Supermemory profile lookup failed: {format_supermemory_error(exc, settings=settings)}")
        _PROFILE_FAILURES[cache_key] = now
        if cached:
            return cached["payload"]
        return None


def search_supermemory(query: str, limit: int = 8, *, character_id: str = "lilly") -> dict[str, Any] | None:
    settings = resolve_supermemory_settings(character_id)
    if not settings["enabled"]:
        return None

    payload = {
        "q": query,
        "containerTag": settings["container_tag"],
        "limit": limit,
        "searchMode": "hybrid",
    }
    result = _post_json("https://api.supermemory.ai/v4/search", payload, settings["api_key"])
    result["_container_tag"] = settings["container_tag"]
    return result


def store_conversation_memory(
    user_message: str,
    assistant_message: str,
    *,
    character_id: str = "lilly",
    tags: list[str] | None = None,
) -> dict[str, Any] | None:
    settings = resolve_supermemory_settings(character_id)
    if not settings["enabled"]:
        return None

    content = (
        f"user: {user_message.strip()}\n"
        f"assistant: {assistant_message.strip()}\n"
    )
    payload = {
        "content": content,
        "containerTags": [settings["container_tag"]],
        "metadata": {
            "app": "lilly_companion",
            "character_id": character_id,
            "source": "desktop_chat",
            "tags": tags or ["conversation"],
        },
    }
    return _post_json("https://api.supermemory.ai/v3/documents", payload, settings["api_key"])


def delete_supermemory_documents_bulk(
    *,
    ids: list[str] | None = None,
    container_tags: list[str] | None = None,
    character_id: str = "lilly",
) -> dict[str, Any] | None:
    settings = resolve_supermemory_settings(character_id)
    if not settings["enabled"]:
        return None

    payload: dict[str, Any] = {}
    if ids:
        payload["ids"] = ids
    if container_tags:
        payload["containerTags"] = container_tags
    if not payload:
        return {"success": True, "deletedCount": 0, "containerTags": []}

    response = requests.delete(
        "https://api.supermemory.ai/v3/documents/bulk",
        headers=_headers(settings["api_key"]),
        json=payload,
        timeout=SUPERMEMORY_TIMEOUT,
    )
    response.raise_for_status()
    return response.json()


def reset_supermemory_container(character_id: str = "lilly") -> dict[str, Any] | None:
    settings = resolve_supermemory_settings(character_id)
    if not settings["enabled"]:
        return None
    return delete_supermemory_documents_bulk(
        container_tags=[settings["container_tag"]],
        character_id=character_id,
    )


def _extract_profile_bucket(profile: dict[str, Any], key: str) -> list[str]:
    bucket = profile.get("profile", {})
    values = bucket.get(key, [])
    if not isinstance(values, list):
        return []
    return [str(item).strip() for item in values if str(item).strip()]


def _extract_search_results(payload: dict[str, Any]) -> list[dict[str, Any]]:
    results = payload.get("search_results", {}).get("results")
    if results is None:
        results = payload.get("searchResults", {}).get("results")
    if results is None:
        results = payload.get("results")
    if not isinstance(results, list):
        return []
    return [item for item in results if isinstance(item, dict)]


def summarize_supermemory_profile(profile: dict[str, Any] | None) -> dict[str, Any]:
    if not profile:
        return {
            "enabled": False,
            "container_tag": None,
            "static": [],
            "dynamic": [],
            "relevant_memories": [],
            "summary": "",
        }

    static = _extract_profile_bucket(profile, "static")
    dynamic = _extract_profile_bucket(profile, "dynamic")
    results = _extract_search_results(profile)
    relevant_memories = []
    for item in results[:6]:
        memory = item.get("memory") or item.get("content") or item.get("title") or ""
        score = item.get("score")
        relevant_memories.append(
            {
                "memory": str(memory).strip(),
                "score": score,
                "metadata": item.get("metadata", {}),
            }
        )

    summary_parts: list[str] = []
    if static:
        summary_parts.append("Static: " + "; ".join(static[:4]))
    if dynamic:
        summary_parts.append("Dynamic: " + "; ".join(dynamic[:4]))
    if relevant_memories:
        summary_parts.append(
            "Relevant: " + "; ".join(item["memory"] for item in relevant_memories[:3] if item["memory"])
        )

    return {
        "enabled": True,
        "container_tag": profile.get("_container_tag"),
        "static": static,
        "dynamic": dynamic,
        "relevant_memories": relevant_memories,
        "summary": "\n".join(summary_parts).strip(),
    }
