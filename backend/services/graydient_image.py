from __future__ import annotations

import json
import os
import re
import shutil
import threading
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import requests
from PIL import Image

from backend.services.avatar_assets import (
    IMAGE_FILE_SUFFIXES,
    _asset_root,
    _infer_category,
    _normalize_character_id,
    _normalize_slot,
    _save_asset_record,
    get_avatar_asset,
)
from backend.services.character import load_character
from backend.services.config import ROOT_DIR, load_config

GRAYDIENT_TIMEOUT_SECONDS = 45
GRAYDIENT_DEFAULT_BASE_URL = "https://app.graydient.ai/api/v3"
GRAYDIENT_RESULT_DIR = "data/pirate_results"
GRAYDIENT_NEGATIVE_PROMPT = (
    "different person, wrong gender, face-only closeup, heavy blush, low quality, bad anatomy, "
    "deformed hands, extra limbs, text, watermark, blurry, censored, childlike proportions"
)
_JOB_WRITE_LOCK = threading.Lock()


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_.-]+", "_", str(value or "").strip())
    return cleaned.strip("._") or "pirate_job"


def _safe_project_name(character_id: str) -> str:
    return f"lilly-{_normalize_character_id(character_id)}"


def _first_env_value(names: tuple[str, ...]) -> str:
    for name in names:
        value = os.getenv(name)
        if value:
            return value.strip()
    return ""


def resolve_graydient_settings() -> dict[str, Any]:
    config = load_config()
    section = config.get("graydient", {}) if isinstance(config.get("graydient"), dict) else {}
    api_key = (
        _first_env_value(("GRAYDIENT_API_TOKEN", "GRAYDIENT_API_KEY", "PIRATE_DIFFUSION_API_TOKEN", "PIRATE_DIFFUSION_API_KEY"))
        or str(section.get("api_key") or "").strip()
    )
    base_url = str(section.get("base_url") or GRAYDIENT_DEFAULT_BASE_URL).rstrip("/")
    result_dir = str(section.get("result_dir") or GRAYDIENT_RESULT_DIR)
    mode = str(section.get("mode") or "api").strip().lower()
    if mode not in {"api", "command"}:
        mode = "api"
    return {
        "enabled": bool(section.get("enabled", False)),
        "configured": bool(api_key),
        "has_api_key": bool(api_key),
        "base_url": base_url,
        "mode": mode,
        "default_route": str(section.get("default_route") or "render").strip() or "render",
        "default_size": str(section.get("default_size") or "1024x1024").strip() or "1024x1024",
        "default_steps": int(section.get("default_steps") or 30),
        "default_guidance": float(section.get("default_guidance") or 6),
        "result_dir": result_dir,
        "_api_key": api_key,
    }


def graydient_status() -> dict[str, Any]:
    settings = resolve_graydient_settings()
    return {key: value for key, value in settings.items() if not key.startswith("_")}


def _result_root(settings: dict[str, Any] | None = None) -> Path:
    section = settings or resolve_graydient_settings()
    result_dir = str(section.get("result_dir") or GRAYDIENT_RESULT_DIR)
    root = Path(result_dir)
    if not root.is_absolute():
        root = ROOT_DIR / root
    root.mkdir(parents=True, exist_ok=True)
    (root / "jobs").mkdir(exist_ok=True)
    (root / "assets").mkdir(exist_ok=True)
    return root


def _record_path(job_id: str, settings: dict[str, Any] | None = None) -> Path:
    return _result_root(settings) / "jobs" / f"{_safe_filename(job_id)}.json"


def _write_job_record(record: dict[str, Any], settings: dict[str, Any] | None = None) -> dict[str, Any]:
    job_id = str(record.get("id") or record.get("job_id") or "").strip()
    if not job_id:
        return record
    record["updated_at"] = _now_iso()
    path = _record_path(job_id, settings)
    with _JOB_WRITE_LOCK:
        path.write_text(json.dumps(record, indent=2), encoding="utf-8")
    return {**record, "record_path": str(path)}


def _read_job_record(job_id: str, settings: dict[str, Any] | None = None) -> dict[str, Any]:
    path = _record_path(job_id, settings)
    if not path.exists():
        return {"id": job_id}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {"id": job_id, "record_error": "local Pirate Diffusion job metadata could not be read"}


def list_pirate_jobs(limit: int = 12) -> list[dict[str, Any]]:
    root = _result_root()
    records: list[dict[str, Any]] = []
    for path in sorted((root / "jobs").glob("*.json"), key=lambda item: item.stat().st_mtime, reverse=True):
        if len(records) >= limit:
            break
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        record["local_record"] = {
            "path": str(path),
            "assets": record.get("assets") if isinstance(record.get("assets"), list) else [],
        }
        records.append(_sanitize_response(record))
    return records


def _sanitize_response(value: Any) -> Any:
    if isinstance(value, dict):
        sanitized: dict[str, Any] = {}
        for key, nested in value.items():
            key_lower = str(key).lower()
            if any(marker in key_lower for marker in ("api_key", "token", "authorization", "secret")):
                sanitized[key] = "***"
            elif isinstance(nested, str) and len(nested) > 256 and re.fullmatch(r"[A-Za-z0-9+/=\s]+", nested[:512]):
                sanitized[key] = "<large encoded data omitted>"
            else:
                sanitized[key] = _sanitize_response(nested)
        return sanitized
    if isinstance(value, list):
        return [_sanitize_response(item) for item in value]
    return value


def _headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/vnd.api+json",
        "Accept": "application/vnd.api+json",
    }


def _collapse_spaces(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _strip_sensitive_prompt_bits(text: str) -> str:
    clean = str(text or "")
    clean = re.sub(r"[A-Za-z]:\\[^\s,;]+", "", clean)
    clean = re.sub(r"\\\\[^\s,;]+", "", clean)
    clean = re.sub(r"/(?:Users|home|runpod-volume|mnt|data)/[^\s,;]+", "", clean)
    clean = re.sub(r"(?:sk|rpa|hf|ghp)_[A-Za-z0-9_\-]{12,}", "[secret omitted]", clean)
    clean = re.sub(r"\b[A-Za-z0-9_\-]{24,}\.[A-Za-z0-9_\-]{12,}\.[A-Za-z0-9_\-]{12,}\b", "[secret omitted]", clean)
    return _collapse_spaces(clean)


def _character_visual_identity(character_id: str) -> dict[str, str]:
    character = load_character(character_id) or {}
    fields = [
        character.get("short_summary"),
        character.get("visual_notes"),
        character.get("avatar_prompt"),
    ]
    tags = character.get("tags") if isinstance(character.get("tags"), list) else []
    tag_text = ", ".join(str(tag).strip() for tag in tags[:6] if str(tag).strip())
    if tag_text:
        fields.append(f"tags: {tag_text}")
    identity = ". ".join(str(field).strip() for field in fields if str(field or "").strip())
    return {
        "name": str(character.get("name") or character_id).strip() or character_id,
        "identity": _strip_sensitive_prompt_bits(identity),
        "adult_confirmed": str(bool(character.get("adult_confirmed"))),
    }


def build_pirate_prompt(
    *,
    character_id: str,
    request: str,
    nsfw: bool = False,
    route: str | None = None,
    size: str | None = None,
    steps: int | None = None,
    guidance: float | None = None,
    reference_asset_id: str | None = None,
) -> dict[str, Any]:
    settings = resolve_graydient_settings()
    normalized_character_id = _normalize_character_id(character_id)
    character = _character_visual_identity(normalized_character_id)
    route_name = str(route or settings.get("default_route") or "render").strip().lower()
    size_value = str(size or settings.get("default_size") or "1024x1024").strip()
    steps_value = int(steps or settings.get("default_steps") or 30)
    guidance_value = float(guidance or settings.get("default_guidance") or 6)
    user_request = _strip_sensitive_prompt_bits(request)

    identity_bits = [
        f"one fictional adult character named {character['name']}",
        character["identity"],
        "same person across images, consistent face, consistent hair, consistent body type",
        "waist-up, cowboy-shot, three-quarter body, or full-body framing unless the user explicitly asks for a close-up",
        "natural skin texture, natural expression, realistic hands, coherent anatomy",
        user_request,
    ]
    if nsfw:
        identity_bits.insert(1, "confirmed adult-only private fictional image")
    positive = _collapse_spaces(", ".join(part for part in identity_bits if part))
    negative = GRAYDIENT_NEGATIVE_PROMPT
    api_prompt = (
        f"((high quality, photorealistic, consistent character likeness)) {positive} "
        f"[[{negative}]] /size:{size_value} /steps:{steps_value} /guidance:{guidance_value:g} "
        f"/sampler:dpm2m /karras /images:1 /project:{_safe_project_name(normalized_character_id)}"
    )
    if route_name in {"skill", "skills", "//"}:
        telegram_command = f"// {positive}, at size {size_value}"
    elif route_name.startswith("flux2"):
        telegram_command = f"/flux2 {positive}, at size {size_value}"
    else:
        telegram_command = f"/render {api_prompt}"

    reference_asset = None
    if reference_asset_id:
        reference_asset = get_avatar_asset(reference_asset_id, character_id=normalized_character_id)

    return {
        "character_id": normalized_character_id,
        "provider": "graydient",
        "route": route_name,
        "api_prompt": api_prompt,
        "telegram_command": telegram_command,
        "requested_adult_state": bool(nsfw),
        "reference_asset": {
            "asset_id": reference_asset.get("id"),
            "character_id": reference_asset.get("character_id"),
            "category": reference_asset.get("category"),
            "image_status": reference_asset.get("image_status"),
            "image_usable": bool(reference_asset.get("image_usable", True)),
        } if reference_asset else None,
        "warnings": [] if settings.get("has_api_key") else ["missing_provider_key"],
        "private_fields_excluded": ["private_creator_notes", "raw_memory", "local_paths", "api_keys"],
    }


def submit_pirate_render(
    *,
    prompt: str,
    character_id: str = "lilly",
    nsfw: bool = False,
    tags: list[str] | None = None,
    slot: str | None = None,
    kind: str = "base",
    reference_asset_id: str | None = None,
    route: str | None = None,
) -> dict[str, Any]:
    settings = resolve_graydient_settings()
    prompt_summary = build_pirate_prompt(
        character_id=character_id,
        request=prompt,
        nsfw=nsfw,
        route=route,
        reference_asset_id=reference_asset_id,
    )
    job_id = f"pirate_{uuid.uuid4().hex[:16]}"
    record = {
        "id": job_id,
        "status": "DRAFTED",
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
        "provider": "graydient",
        "request": {
            "prompt": prompt_summary["api_prompt"],
            "telegram_command": prompt_summary["telegram_command"],
            "character_id": prompt_summary["character_id"],
            "nsfw": bool(nsfw),
            "tags": tags or ["pirate", "draft"],
            "slot": slot or "fullbody",
            "kind": kind,
            "reference_asset_id": reference_asset_id,
            "metadata": {"client": {"character_id": prompt_summary["character_id"], "tags": tags or [], "slot": slot, "kind": kind}},
        },
        "assets": [],
    }

    if not settings.get("has_api_key") or settings.get("mode") == "command":
        record["status"] = "COMMAND_READY"
        record["warning"] = "Graydient API token is not configured; copy the Pirate command into Telegram or add a token in Settings."
        return _write_job_record(record, settings)

    payload: dict[str, Any] = {"prompt": prompt_summary["api_prompt"]}
    if reference_asset_id:
        reference_asset = get_avatar_asset(reference_asset_id, character_id=prompt_summary["character_id"])
        source_url = str((reference_asset or {}).get("source_url") or "").strip()
        if source_url.startswith(("http://", "https://")):
            payload["init_image"] = source_url

    response = requests.post(
        f"{settings['base_url']}/render",
        headers=_headers(settings["_api_key"]),
        json=payload,
        timeout=GRAYDIENT_TIMEOUT_SECONDS,
    )
    if response.status_code >= 400:
        detail = _summarize_http_error(response)
        record["status"] = "FAILED"
        record["error"] = f"Graydient render failed: {response.status_code} {detail}"
        _write_job_record(record, settings)
        raise RuntimeError(record["error"])
    body = response.json()
    remote_id = _extract_remote_job_id(body) or job_id
    record["id"] = str(remote_id)
    record["status"] = str(body.get("status") or body.get("state") or "SUBMITTED").upper()
    record["graydient_response"] = _sanitize_response(body)
    _attach_output_assets(record, body, settings)
    return _write_job_record(record, settings)


def _summarize_http_error(response: requests.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return response.text[:400]
    if isinstance(body, dict):
        return str(body.get("detail") or body.get("error") or body.get("message") or body)[:400]
    return str(body)[:400]


def _extract_remote_job_id(body: Any) -> str:
    if not isinstance(body, dict):
        return ""
    candidates = [
        body.get("id"),
        body.get("job_id"),
        body.get("render_id"),
        body.get("uuid"),
    ]
    data = body.get("data")
    if isinstance(data, dict):
        candidates.extend([data.get("id"), data.get("job_id"), data.get("render_id")])
        attributes = data.get("attributes")
        if isinstance(attributes, dict):
            candidates.extend([attributes.get("id"), attributes.get("job_id"), attributes.get("render_id")])
    for candidate in candidates:
        cleaned = str(candidate or "").strip()
        if cleaned:
            return cleaned
    return ""


def _extract_image_urls(value: Any) -> list[str]:
    urls: list[str] = []
    if isinstance(value, dict):
        for key, nested in value.items():
            key_lower = str(key).lower()
            if isinstance(nested, str) and nested.startswith(("http://", "https://")):
                path = urlparse(nested).path.lower()
                if any(path.endswith(suffix) for suffix in IMAGE_FILE_SUFFIXES) or any(marker in key_lower for marker in ("image", "url", "output", "file")):
                    urls.append(nested)
            else:
                urls.extend(_extract_image_urls(nested))
    elif isinstance(value, list):
        for nested in value:
            urls.extend(_extract_image_urls(nested))
    return list(dict.fromkeys(urls))


def _extension_from_response(response: requests.Response, fallback: str = ".png") -> str:
    content_type = str(response.headers.get("content-type") or "").lower()
    if "jpeg" in content_type or "jpg" in content_type:
        return ".jpg"
    if "webp" in content_type:
        return ".webp"
    if "png" in content_type:
        return ".png"
    return fallback


def _attach_output_assets(record: dict[str, Any], response_body: Any, settings: dict[str, Any]) -> None:
    urls = _extract_image_urls(response_body)
    if not urls:
        return
    root = _result_root(settings) / "assets"
    assets = record.setdefault("assets", [])
    for index, url in enumerate(urls):
        asset_id = f"{_safe_filename(str(record.get('id') or 'pirate'))}_{index}"
        try:
            response = requests.get(url, timeout=60)
            response.raise_for_status()
            suffix = Path(urlparse(url).path).suffix or _extension_from_response(response)
            output_path = root / f"{asset_id}{suffix}"
            output_path.write_bytes(response.content)
            assets.append({"path": str(output_path), "url": url, "bytes": output_path.stat().st_size, "source": "graydient"})
        except Exception as exc:
            assets.append({"url": url, "error": str(exc), "source": "graydient"})


def refresh_pirate_job(job_id: str) -> dict[str, Any]:
    settings = resolve_graydient_settings()
    record = _read_job_record(job_id, settings)
    if not settings.get("has_api_key"):
        return _sanitize_response(record)
    response = requests.get(
        f"{settings['base_url']}/render/{job_id}",
        headers=_headers(settings["_api_key"]),
        timeout=GRAYDIENT_TIMEOUT_SECONDS,
    )
    if response.status_code == 404:
        record["status"] = "UNKNOWN_REMOTE_STATUS"
        record["warning"] = "Graydient status endpoint did not recognize this job. Check the Pirate/Graydient dashboard."
        return _write_job_record(record, settings)
    if response.status_code >= 400:
        record["status"] = "STATUS_CHECK_FAILED"
        record["error"] = f"Graydient status failed: {response.status_code} {_summarize_http_error(response)}"
        return _write_job_record(record, settings)
    body = response.json()
    record["status"] = str(body.get("status") or body.get("state") or record.get("status") or "SUBMITTED").upper()
    record["graydient_status"] = _sanitize_response(body)
    _attach_output_assets(record, body, settings)
    return _write_job_record(record, settings)


def import_pirate_result_asset(
    *,
    job_id: str,
    character_id: str = "lilly",
    prompt: str | None = None,
    tags: list[str] | None = None,
    slot: str | None = None,
    kind: str = "base",
    asset_index: int = 0,
) -> dict[str, Any]:
    normalized_character_id = _normalize_character_id(character_id)
    record = _read_job_record(job_id)
    assets = record.get("assets") if isinstance(record.get("assets"), list) else []
    usable_assets = [asset for asset in assets if isinstance(asset, dict) and asset.get("path") and not asset.get("error")]
    if not usable_assets:
        raise RuntimeError("Pirate Diffusion job has no completed local image output yet. Refresh again after it finishes.")
    selected = usable_assets[min(max(asset_index, 0), len(usable_assets) - 1)]
    source = Path(str(selected["path"]))
    if not source.is_absolute():
        source = ROOT_DIR / source
    if not source.exists() or not source.is_file():
        raise RuntimeError(f"Pirate Diffusion result file not found: {source}")
    suffix = source.suffix.lower()
    if suffix not in IMAGE_FILE_SUFFIXES:
        raise RuntimeError(f"Pirate Diffusion result is not a supported image type: {source.name}")

    asset_id = f"{normalized_character_id}_{uuid.uuid4().hex[:12]}"
    target = _asset_root(normalized_character_id) / f"{asset_id}{suffix}"
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)
    width = height = None
    try:
        with Image.open(target) as image:
            width, height = image.size
    except Exception:
        width = height = None

    request = record.get("request") if isinstance(record.get("request"), dict) else {}
    normalized_tags = list(tags or request.get("tags") or ["pirate", "draft"])
    if "pirate" not in {str(tag).lower() for tag in normalized_tags}:
        normalized_tags.append("pirate")
    record_asset = {
        "id": asset_id,
        "character_id": normalized_character_id,
        "slot": _normalize_slot(slot or request.get("slot"), normalized_tags),
        "kind": kind or request.get("kind") or "base",
        "provider": "graydient",
        "model": "pirate_diffusion",
        "prompt": prompt or str(request.get("prompt") or ""),
        "tags": normalized_tags,
        "category": _infer_category(normalized_tags),
        "is_primary": False,
        "asset_role": "draft_generation",
        "source_url": f"graydient://{job_id}/{source.name}",
        "local_url": f"/generated/avatar/{normalized_character_id}/{target.name}",
        "local_path": str(target),
        "width": width,
        "height": height,
        "seed": None,
        "parent_asset_id": None,
        "graydient_job_id": job_id,
    }
    saved = _save_asset_record(record_asset)
    record["imported_asset_id"] = saved["id"]
    _write_job_record(record)
    return saved
