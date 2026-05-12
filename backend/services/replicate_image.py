import os
import time
from typing import Any
from urllib.parse import urlparse

import requests

from backend.services.config import load_config

REPLICATE_API_BASE = "https://api.replicate.com/v1"
REPLICATE_ENV_KEYS = ("REPLICATE_API_TOKEN", "REPLICATE_API_KEY", "LILLY_REPLICATE_API_TOKEN")


class ReplicateError(RuntimeError):
    pass


def _first_env_value(names: tuple[str, ...]) -> str | None:
    for name in names:
        value = os.getenv(name)
        if value:
            return value.strip()
    return None


def get_replicate_token() -> str | None:
    config = load_config()
    avatar = config.get("avatar", {})
    replicate = config.get("replicate", {})
    return (
        _first_env_value(REPLICATE_ENV_KEYS)
        or str(replicate.get("api_token") or "").strip()
        or str(avatar.get("replicate_api_key") or "").strip()
        or None
    )


def _mask(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 10:
        return "***"
    return f"{value[:4]}...{value[-4:]}"


def replicate_status() -> dict[str, Any]:
    config = load_config()
    replicate = config.get("replicate", {})
    avatar = config.get("avatar", {})
    token = get_replicate_token()
    default_model = str(replicate.get("default_model") or avatar.get("nsfw_default_model") or "").strip()
    avatar_models = (
        avatar.get("default_model"),
        avatar.get("nsfw_default_model"),
        avatar.get("edit_model"),
        avatar.get("nsfw_edit_model"),
    )
    endpoint_selected = any(is_replicate_model(str(model or "")) for model in avatar_models)
    return {
        "enabled": bool(replicate.get("enabled") or avatar.get("provider") == "replicate" or endpoint_selected),
        "configured": bool(token),
        "has_api_token": bool(token),
        "api_token": _mask(token),
        "default_model": default_model,
        "base_url": replicate.get("base_url", REPLICATE_API_BASE),
        "poll_interval_seconds": float(replicate.get("poll_interval_seconds", 1.0)),
        "timeout_seconds": int(replicate.get("timeout_seconds", 180)),
    }


def normalize_replicate_model(model_id: str | None) -> str:
    cleaned = str(model_id or "").strip()
    if cleaned.startswith("replicate:"):
        cleaned = cleaned.split(":", 1)[1].strip()
    if not cleaned or "/" not in cleaned:
        raise ValueError("Replicate model must look like replicate:owner/model or replicate:owner/model:version.")
    return cleaned.strip("/")


def is_replicate_model(model_id: str | None) -> bool:
    cleaned = str(model_id or "").strip().lower()
    if cleaned.startswith("replicate:"):
        return True
    if cleaned.startswith("aisha-ai-official/"):
        return True
    return False


def _headers() -> dict[str, str]:
    token = get_replicate_token()
    if not token:
        raise ReplicateError("Replicate API token is not configured. Set REPLICATE_API_TOKEN or paste it in Look Studio settings.")
    return {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Prefer": "wait=0",
    }


def _base_url() -> str:
    config = load_config()
    return str(config.get("replicate", {}).get("base_url") or REPLICATE_API_BASE).rstrip("/")


def _split_model_version(model_id: str) -> tuple[str, str | None]:
    normalized = normalize_replicate_model(model_id)
    if ":" not in normalized:
        return normalized, None
    model_path, version_id = normalized.rsplit(":", 1)
    if "/" not in model_path or not version_id:
        raise ValueError("Replicate version must look like replicate:owner/model:version.")
    return model_path, version_id


def _error_detail(response: requests.Response) -> str:
    try:
        data = response.json()
    except ValueError:
        return response.text[:500]
    if isinstance(data, dict):
        detail = data.get("detail") or data.get("error") or data.get("message")
        if detail:
            return str(detail)
    return str(data)[:500]


def _get_model_data(model_id: str) -> dict[str, Any] | None:
    model_path, _ = _split_model_version(model_id)
    owner, name = model_path.split("/", 1)
    response = requests.get(f"{_base_url()}/models/{owner}/{name}", headers=_headers(), timeout=30)
    if response.status_code >= 400:
        return None
    return response.json()


def _latest_version_ref(model_id: str) -> str | None:
    model_path, explicit_version = _split_model_version(model_id)
    if explicit_version:
        return f"{model_path}:{explicit_version}"
    data = _get_model_data(model_id)
    latest = data.get("latest_version") if isinstance(data, dict) else None
    version_id = latest.get("id") if isinstance(latest, dict) else None
    version_text = str(version_id).strip() if version_id else ""
    if not version_text:
        return None
    if "/" in version_text and ":" in version_text:
        return version_text
    return f"{model_path}:{version_text}"


def _schema_input_keys(model_id: str) -> set[str] | None:
    data = _get_model_data(model_id)
    if not isinstance(data, dict):
        return None
    schema = (data.get("latest_version") or {}).get("openapi_schema") or {}
    input_schema = (((schema.get("components") or {}).get("schemas") or {}).get("Input") or {})
    props = input_schema.get("properties")
    if isinstance(props, dict):
        return set(props.keys())
    return None


def _build_replicate_input(
    *,
    model_id: str,
    prompt: str,
    negative_prompt: str | None = None,
    image_url: str | None = None,
    aspect_ratio: str = "3:4",
    loras: list[dict] | None = None,
) -> dict[str, Any]:
    config = load_config()
    defaults = dict(config.get("replicate", {}).get("input_defaults", {}) or {})
    payload: dict[str, Any] = {
        **defaults,
        "prompt": prompt,
    }
    if negative_prompt:
        payload["negative_prompt"] = negative_prompt
    if image_url:
        payload["image"] = image_url
        payload["image_url"] = image_url
    if aspect_ratio:
        payload.setdefault("aspect_ratio", aspect_ratio)
    if loras:
        payload["loras"] = [
            {"path": item.get("path"), "scale": item.get("scale", 1.0)}
            for item in loras
            if isinstance(item, dict) and item.get("path")
        ]

    schema_keys = _schema_input_keys(model_id)
    if schema_keys:
        return {key: value for key, value in payload.items() if key in schema_keys}

    # Fallback for models whose schema is temporarily unavailable.
    minimal = {"prompt": prompt}
    if negative_prompt:
        minimal["negative_prompt"] = negative_prompt
    return minimal


def create_prediction(
    *,
    model_id: str,
    prompt: str,
    negative_prompt: str | None = None,
    image_url: str | None = None,
    aspect_ratio: str = "3:4",
    loras: list[dict] | None = None,
) -> dict[str, Any]:
    normalized_model, _ = _split_model_version(model_id)
    version_ref = _latest_version_ref(model_id)
    if not version_ref:
        raise ReplicateError(f"Could not resolve latest Replicate version for {normalized_model}. Check the model slug and API token.")
    prediction_input = _build_replicate_input(
        model_id=normalized_model,
        prompt=prompt,
        negative_prompt=negative_prompt,
        image_url=image_url,
        aspect_ratio=aspect_ratio,
        loras=loras,
    )
    response = requests.post(
        f"{_base_url()}/predictions",
        headers=_headers(),
        json={"version": version_ref, "input": prediction_input},
        timeout=60,
    )
    if response.status_code >= 400:
        raise ReplicateError(f"Replicate request failed: {response.status_code} {_error_detail(response)}")
    data = response.json()
    data.setdefault("model", normalized_model)
    data.setdefault("version", version_ref)
    return data


def get_prediction(prediction_id: str, get_url: str | None = None) -> dict[str, Any]:
    url = get_url or f"{_base_url()}/predictions/{prediction_id}"
    response = requests.get(url, headers=_headers(), timeout=30)
    if response.status_code >= 400:
        raise ReplicateError(f"Replicate status failed: {response.status_code} {_error_detail(response)}")
    return response.json()


def cancel_prediction(prediction_id: str, cancel_url: str | None = None) -> dict[str, Any]:
    url = cancel_url or f"{_base_url()}/predictions/{prediction_id}/cancel"
    response = requests.post(url, headers=_headers(), timeout=30)
    if response.status_code >= 400:
        raise ReplicateError(f"Replicate cancel failed: {response.status_code} {_error_detail(response)}")
    return response.json()


def wait_for_prediction(prediction: dict[str, Any]) -> dict[str, Any]:
    config = load_config().get("replicate", {})
    timeout_seconds = int(config.get("timeout_seconds", 180))
    poll_interval = float(config.get("poll_interval_seconds", 1.0))
    deadline = time.time() + timeout_seconds
    current = prediction
    while str(current.get("status") or "").lower() not in {"succeeded", "failed", "canceled"}:
        if time.time() > deadline:
            raise ReplicateError(f"Replicate prediction timed out after {timeout_seconds}s: {current.get('id')}")
        urls = current.get("urls") if isinstance(current.get("urls"), dict) else {}
        current = get_prediction(str(current.get("id")), get_url=urls.get("get"))
        time.sleep(max(0.2, poll_interval))
    if str(current.get("status") or "").lower() != "succeeded":
        raise ReplicateError(f"Replicate prediction {current.get('status')}: {current.get('error') or current.get('logs') or current.get('id')}")
    return current


def extract_output_image_url(result: dict[str, Any]) -> str | None:
    output = result.get("output")
    if isinstance(output, str):
        return output
    if isinstance(output, list):
        for item in output:
            if isinstance(item, str) and item.startswith(("http://", "https://")):
                return item
            if isinstance(item, dict):
                candidate = item.get("url") or item.get("image")
                if isinstance(candidate, str):
                    return candidate
    if isinstance(output, dict):
        for key in ("url", "image", "output", "file"):
            candidate = output.get(key)
            if isinstance(candidate, str) and candidate.startswith(("http://", "https://")):
                return candidate
    return None


def infer_image_dimensions(result: dict[str, Any]) -> tuple[int | None, int | None]:
    output = result.get("output")
    if isinstance(output, dict):
        width = output.get("width")
        height = output.get("height")
        return (width if isinstance(width, int) else None, height if isinstance(height, int) else None)
    return None, None
