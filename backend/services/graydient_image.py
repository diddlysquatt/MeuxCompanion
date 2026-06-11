from __future__ import annotations

import json
import hashlib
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
from backend.services.llm import chat as llm_chat
from backend.services.pirate_knowledge import infer_concept_category, relevant_knowledge

GRAYDIENT_TIMEOUT_SECONDS = 45
GRAYDIENT_DEFAULT_BASE_URL = "https://app.graydient.ai/api/v3"
GRAYDIENT_RESULT_DIR = "data/pirate_results"
GRAYDIENT_BRIGHT_SDXL_VAE = "GraydientPlatformAPI__bright-vae-xl"
GRAYDIENT_NEGATIVE_PROMPT = (
    "different person, wrong gender, multiple people, duplicate person, twins, character sheet, turnaround sheet, "
    "split view, collage, repeated body, extra face, face-only closeup, heavy blush, low quality, bad anatomy, "
    "deformed hands, extra limbs, visible braces, metallic teeth, oversized teeth, exaggerated grin, scary smile, "
    "distorted mouth, text, watermark, blurry, censored, childlike proportions"
)
PIRATE_CONCEPT_TOKEN_RE = re.compile(r"<[A-Za-z0-9_.-]+(?::[-+]?\d+(?:\.\d+)?)?>")
ANIME_CONCEPT_MARKERS = (
    # Anime / illustration SDXL families (substring-matched against the concept
    # token in the prompt). Current as of 2026-05: NoobAI (eps + v-pred),
    # Illustrious + its merges, Pony v6/v7 and Pony merges, Animagine 4, plus the
    # popular community Illustrious/Pony merges (WAI, Hassaku, Prefect, etc.).
    "animagine",
    "illustrious",
    "noobai",
    "noob",
    "vpred",
    "v-pred",
    # WAI anime tokens only — bare "wai" would substring-match "waist-up" and
    # flip realistic prompts into the anime lane. <wai-real10-xl> is photoreal
    # and intentionally NOT matched here.
    "wai-nsfw",
    "wai-ani",
    "hassaku",
    "prefect",
    "plantmilk",
    "obsession",
    "beautiful-anime",
    "zuki-bestanime",
    "anything-xl",
    "av45",
    "av3",
    "<pony",
    "duelpony",
    "ponyrealism",
    "pony-realism",
    "urpm-pony",
    "ponymix",
    "ponydiffusion",
    "pony7",
    "pony-v7",
)
# Karras is only valid with exactly these samplers on Pirate Diffusion (per the
# official samplers guide); with k_euler_a (ancestral) the /karras flag is a
# silent no-op, so profiles must never pair k_euler_a with karras=True.
KARRAS_COMPATIBLE_SAMPLERS = ("dpm2m", "upms", "k_euler", "heun")
# score_9 prefills are a PONY-family convention only. Illustrious/NoobAI (incl.
# WAI, Hassaku, One Obsession) take masterpiece/booru quality tags instead —
# bare "pony"/"wai" substrings are intentionally avoided ("ponytail", "waist").
SCORE_TAG_CONCEPT_MARKERS = (
    "<pony",
    "duelpony",
    "ponyrealism",
    "pony-realism",
    "urpm-pony",
    "ponymix",
    "ponydiffusion",
    "cyberrealpony",
    "realcartoonpony",
    "prefect4",
    "prefect5",
)
VPRED_CONCEPT_MARKERS = (
    # V-prediction models (NoobAI v-pred line, e.g. <noobai135v3-xl>, and anything
    # explicitly tagged vpred). These MUST use plain Euler (not ancestral) and MUST
    # NOT use Karras — ancestral + Karras oversaturates v-pred into the uncanny
    # "haunted" look. Lower CFG (~4) also keeps them clean. Epsilon NoobAI (1.0/1.1)
    # is NOT v-pred and stays on the normal anime lane.
    "vpred",
    "v-pred",
    "noobai135",
    "noobai-135",
)
SEMI_REAL_CONCEPT_MARKERS = ("realcartoon", "nova3dcg", "nova-unreal", "photop0rn")
SDXL_CONCEPT_MARKERS = ("<sdxl>", "sdxl")
LIGHT_MODEL_MARKERS = (
    # Fast low-step models (Lightning / Turbo / Hyper / LCM / DMD): use dpm2m at
    # low steps + low guidance, refiner allowed (no forced /nofix).
    "realvis4light",
    "juggernaut11light",
    "boltning",
    "lightning",
    "turbo",
    "hyper",
    "dmd",
    "lcm",
)
_JOB_WRITE_LOCK = threading.Lock()


def _safe_pirate_vae(value: str | None) -> str:
    clean = _collapse_spaces(value or "")
    if not clean:
        return ""
    if re.match(r"^[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+$", clean):
        return clean
    return ""


def _extract_pirate_concept_tokens(text: str | None) -> list[str]:
    """Return ordered Pirate/Graydient angle-bracket concept tokens."""
    tokens = [match.group(0) for match in PIRATE_CONCEPT_TOKEN_RE.finditer(str(text or ""))]
    return list(dict.fromkeys(tokens))


def _pirate_route_summary(prompt_summary: dict[str, Any]) -> dict[str, Any]:
    profile = prompt_summary.get("render_profile") if isinstance(prompt_summary.get("render_profile"), dict) else {}
    return {
        "provider": "graydient",
        "route": prompt_summary.get("route"),
        "style": profile.get("style"),
        "model_tokens": prompt_summary.get("model_tokens") or _extract_pirate_concept_tokens(str(prompt_summary.get("positive_prompt") or "")),
        "sampler": profile.get("sampler"),
        "steps": profile.get("steps"),
        "guidance": profile.get("guidance"),
        "karras": profile.get("karras"),
        "nofix": profile.get("nofix"),
        "clipskip": profile.get("clipskip"),
        "vae": profile.get("vae"),
        "images": prompt_summary.get("images"),
        "size": prompt_summary.get("size"),
        "reference_mode": prompt_summary.get("reference_mode") or "text_only",
    }


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_.-]+", "_", str(value or "").strip())
    return cleaned.strip("._") or "pirate_job"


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


def _job_character_id(record: dict[str, Any]) -> str:
    request = record.get("request") if isinstance(record.get("request"), dict) else {}
    metadata = request.get("metadata") if isinstance(request.get("metadata"), dict) else {}
    client = metadata.get("client") if isinstance(metadata.get("client"), dict) else {}
    return _normalize_character_id(str(request.get("character_id") or client.get("character_id") or ""))


def _job_expected_images(record: dict[str, Any]) -> int:
    request = record.get("request") if isinstance(record.get("request"), dict) else {}
    candidates = [request.get("images")]
    for key in ("telegram_command", "prompt"):
        value = str(request.get(key) or "")
        match = re.search(r"/images:(\d+)", value)
        if match:
            candidates.append(match.group(1))
    for candidate in candidates:
        try:
            count = int(candidate)
        except (TypeError, ValueError):
            continue
        if count > 0:
            return max(1, min(8, count))
    return 1


def _capped_job_assets(record: dict[str, Any]) -> list[dict[str, Any]]:
    assets = record.get("assets") if isinstance(record.get("assets"), list) else []
    usable: list[dict[str, Any]] = []
    other: list[dict[str, Any]] = []
    for asset in assets:
        if not isinstance(asset, dict):
            continue
        asset = _pirate_asset_with_quality(asset)
        if asset.get("path") and not asset.get("error"):
            usable.append(asset)
        else:
            other.append(asset)
    return [*usable[:_job_expected_images(record)], *other]


def _pirate_reference_upload_name(character_id: str, asset_id: str) -> str:
    base = f"lc{_normalize_character_id(character_id)}{_safe_filename(asset_id)}"
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "", base).lower()
    if len(cleaned) > 40:
        digest = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:8]
        cleaned = f"{cleaned[:32]}{digest}"
    return cleaned or "lcreference"


def _with_reference_upload_command(command: str, *, upload_name: str, positive_prompt: str = "") -> str:
    clean = _collapse_spaces(command)
    if not upload_name:
        return clean
    prompt = _collapse_spaces(positive_prompt or re.sub(r"^/(?:render|edit)\s+", "", clean, flags=re.IGNORECASE))
    prompt = re.sub(r"\s*\[\[.*?\]\]\s*", " ", prompt)
    prompt = re.sub(
        r"\s+/(?:size|steps|guidance|sampler|images|seed|clipskip|vae):[^\s]+|\s+/(?:karras|nofix|parser:new)\b",
        " ",
        prompt,
        flags=re.IGNORECASE,
    )
    prompt = _collapse_spaces(prompt)[:1200]
    # Per docs/PIRATE_DIFFUSION_CHARACTER_TOOL.md the documented /edit contract is
    # `/edit <positive prompt> /initimage:name` — no negative block, no render
    # params. Keeping only /size matches the bot's accepted syntax; adding the
    # render params back caused "unknown"/"small mistake" failures.
    size_match = re.search(r"/size:(\d{3,4}x\d{3,4})", clean, flags=re.IGNORECASE)
    size_part = f"/size:{size_match.group(1)} " if size_match else ""
    return _collapse_spaces(f"/edit {size_part}{prompt} /initimage:{upload_name}")


PIRATE_ACTIVE_DISPLAY_STATUSES = {
    "SUBMITTED",
    "TELEGRAM_READY",
    "TELEGRAM_SENT",
    "TELEGRAM_WAITING",
    "TELEGRAM_QUEUED",
}


def _job_updated_timestamp(record: dict[str, Any], path: Path) -> float:
    for key in ("updated_at", "created_at"):
        text = str(record.get(key) or "").strip()
        if not text:
            continue
        if text.endswith("Z"):
            text = f"{text[:-1]}+00:00"
        try:
            return datetime.fromisoformat(text).timestamp()
        except ValueError:
            continue
    try:
        return path.stat().st_mtime
    except OSError:
        return 0.0


def list_pirate_jobs(limit: int = 12, character_id: str | None = None) -> list[dict[str, Any]]:
    root = _result_root()
    records: list[tuple[dict[str, Any], Path, float]] = []
    normalized_character_id = _normalize_character_id(character_id or "")
    for path in sorted((root / "jobs").glob("*.json"), key=lambda item: item.stat().st_mtime, reverse=True):
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        if normalized_character_id and _job_character_id(record) != normalized_character_id:
            continue
        records.append((record, path, _job_updated_timestamp(record, path)))

    ordered = sorted(
        records,
        key=lambda item: (
            str(item[0].get("status") or "").upper() not in PIRATE_ACTIVE_DISPLAY_STATUSES,
            -item[2],
        ),
    )

    visible: list[dict[str, Any]] = []
    for record, path, _timestamp in ordered[: max(1, int(limit or 12))]:
        record["local_record"] = {
            "path": str(path),
            "assets": _capped_job_assets(record),
        }
        visible.append(_sanitize_response(record))
    return visible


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


def _prompt_clause_key(text: str) -> str:
    return re.sub(r"[^a-z0-9<>:_-]+", " ", str(text or "").lower()).strip()


def _split_prompt_clauses(text: str) -> list[str]:
    raw = str(text or "").replace("\n", ", ")
    parts = [part.strip(" ,") for part in raw.split(",")]
    return [part for part in parts if part]


def _join_unique_prompt_clauses(parts: list[str]) -> str:
    clauses: list[str] = []
    seen: set[str] = set()
    for part in parts:
        for clause in _split_prompt_clauses(part):
            key = _prompt_clause_key(clause)
            if not key or key in seen:
                continue
            seen.add(key)
            clauses.append(clause)
    return _collapse_spaces(", ".join(clauses))


def _plain_unknown_slash_tokens(text: str) -> str:
    allowed_with_optional_value = {
        "render",
        "size",
        "steps",
        "guidance",
        "sampler",
        "karras",
        "images",
        "seed",
        "parser",
        "nofix",
        "clipskip",
        "workflow",
        "wf",
        "run",
        "initimage",
        "image1",
        "image2",
    }
    allowed_bare = {
        "render",
        "highdef",
        "nofix",
        "karras",
        "facelift",
        "photo",
        "anime",
        "download",
    }

    concept_aliases = {
        "pony": "<pony>",
        "sdxl": "<sdxl>",
        "realvis": "<realvis5-xl>",
        "realvisxl": "<realvis5-xl>",
        "honeycomb": "<honeycomb>",
        "honeycombmix": "<honeycombmix>",
        "psytrip3": "<psytrip3-xl>",
        "spo": "<spo-xl>",
        "diving10": "<diving10-xl>",
    }

    def replace(match: re.Match[str]) -> str:
        token = match.group(1)
        next_char = match.group(2) or ""
        token_lower = token.lower()
        if token_lower in allowed_bare:
            return match.group(0)
        if token_lower in allowed_with_optional_value and next_char == ":":
            return match.group(0)
        if token_lower in concept_aliases:
            return concept_aliases[token_lower]
        return token.replace("-", " ").replace("_", " ")

    converted = re.sub(r"/([A-Za-z][A-Za-z0-9_-]*)(:?)(?=\b)", replace, str(text or ""))
    return re.sub(r"(?<=[A-Za-z0-9])<", " <", converted)


def _strip_inline_negative_blocks(text: str) -> str:
    """Remove user-supplied Pirate negative blocks from the positive prompt lane."""
    clean = re.sub(r"\[\[.*?\]\]", " ", str(text or ""), flags=re.DOTALL)
    return _collapse_spaces(clean).strip(" ,")


def _strip_render_flags_from_positive(text: str) -> str:
    """Keep render parameters out of the positive text; the builder owns them."""
    clean = str(text or "")
    clean = re.sub(r"^\s*/(?:render|more|remix)\b", " ", clean, flags=re.IGNORECASE)
    clean = re.sub(r"\s*/lpw\b", " ", clean, flags=re.IGNORECASE)
    clean = re.sub(
        r"\s+/(?:size|steps|guidance|sampler|images|seed|clipskip|strength|scale|vae|recipe|style):[^\s,]+",
        " ",
        clean,
        flags=re.IGNORECASE,
    )
    clean = re.sub(r"\s+/(?:karras|nofix|parser:new|parser:old|parser)\b", " ", clean, flags=re.IGNORECASE)
    clean = re.sub(r"(?:\s*,\s*){2,}", ", ", clean)
    return _collapse_spaces(clean).strip(" ,")


def _strip_sensitive_prompt_bits(text: str) -> str:
    clean = str(text or "")
    clean = re.sub(r"[A-Za-z]:\\[^\s,;]+", "", clean)
    clean = re.sub(r"\\\\[^\s,;]+", "", clean)
    clean = re.sub(r"/(?:Users|home|mnt|data)/[^\s,;]+", "", clean)
    clean = re.sub(r"(?:sk|rpa|hf|ghp)_[A-Za-z0-9_\-]{12,}", "[secret omitted]", clean)
    clean = re.sub(r"\b[A-Za-z0-9_\-]{24,}\.[A-Za-z0-9_\-]{12,}\.[A-Za-z0-9_\-]{12,}\b", "[secret omitted]", clean)
    clean = re.sub(r"\b(?:18|19|20)\s*(?:year[-\s]?old|yo)\b", "confirmed adult", clean, flags=re.IGNORECASE)
    clean = _plain_unknown_slash_tokens(clean)
    return _collapse_spaces(clean)


def _stabilize_visual_identity_terms(text: str) -> str:
    clean = str(text or "")
    clean = re.sub(
        r"\bwith\s+braces\b",
        "with natural mouth shape",
        clean,
        flags=re.IGNORECASE,
    )
    clean = re.sub(
        r"\bbraces\b",
        "natural mouth shape",
        clean,
        flags=re.IGNORECASE,
    )
    return _collapse_spaces(clean)


def _image_size_from_asset(asset: dict[str, Any] | None) -> tuple[int | None, int | None]:
    if not isinstance(asset, dict):
        return None, None
    width = asset.get("width")
    height = asset.get("height")
    try:
        if width and height:
            return int(width), int(height)
    except (TypeError, ValueError):
        pass
    local_path = str(asset.get("local_path") or "").strip()
    if not local_path:
        return None, None
    path = Path(local_path)
    if not path.is_absolute():
        path = ROOT_DIR / path
    try:
        with Image.open(path) as image:
            return image.size
    except Exception:
        return None, None


def _pirate_size_from_dimensions(width: int | None, height: int | None, fallback: str) -> str:
    try:
        w = int(width or 0)
        h = int(height or 0)
    except (TypeError, ValueError):
        return fallback
    if w < 512 or h < 512:
        return fallback
    scale = min(1400 / max(w, h), 1.0)
    if scale < 1.0:
        w = int(round(w * scale / 64) * 64)
        h = int(round(h * scale / 64) * 64)
    w = max(512, min(1400, w))
    h = max(512, min(1400, h))
    return f"{w}x{h}"


def _pirate_asset_import_rank(asset: dict[str, Any]) -> tuple[int, int, int]:
    quality = str(asset.get("quality_status") or "").lower()
    source = str(asset.get("source") or "").lower()
    try:
        bytes_size = int(asset.get("bytes") or 0)
    except (TypeError, ValueError):
        bytes_size = 0
    return (
        0 if quality == "usable" else 1,
        0 if source == "telegram_postprocess" else 1,
        -bytes_size,
    )


def _pirate_asset_with_quality(asset: dict[str, Any]) -> dict[str, Any]:
    normalized = dict(asset)
    status = str(normalized.get("quality_status") or "").strip().lower()
    warnings = [
        str(item)
        for item in normalized.get("quality_warnings", [])
        if str(item or "").strip()
    ] if isinstance(normalized.get("quality_warnings"), list) else []
    source = str(normalized.get("source") or "").lower()
    path_value = str(normalized.get("path") or "").strip()
    path = Path(path_value) if path_value else None
    if path and not path.is_absolute():
        path = ROOT_DIR / path
    if path and path.exists() and path.is_file():
        try:
            if not normalized.get("bytes"):
                normalized["bytes"] = path.stat().st_size
        except OSError:
            pass
        if not normalized.get("width") or not normalized.get("height"):
            try:
                with Image.open(path) as image:
                    normalized["width"], normalized["height"] = image.size
            except Exception:
                if status in {"", "unknown"}:
                    warnings.append("Could not inspect Telegram image dimensions.")

    if status not in {"preview", "usable"}:
        try:
            width = int(normalized.get("width") or 0)
            height = int(normalized.get("height") or 0)
        except (TypeError, ValueError):
            width = height = 0
        try:
            bytes_size = int(normalized.get("bytes") or 0)
        except (TypeError, ValueError):
            bytes_size = 0
        is_telegram_asset = source.startswith("telegram")
        if source == "telegram" and not normalized.get("postprocess_command"):
            warnings.append("Telegram returned a compressed preview; use Download or HighDef before importing as a look.")
        if is_telegram_asset and width and height and min(width, height) < 768:
            warnings.append("Telegram returned a compressed preview; use Download or HighDef before importing as a look.")
        if is_telegram_asset and bytes_size and bytes_size < 50_000:
            warnings.append("Telegram file size is very small, so this is probably not the full-quality image.")
        normalized["quality_status"] = "preview" if warnings else "usable"
    normalized["quality_warnings"] = list(dict.fromkeys(warnings))
    return normalized


def _pirate_render_profile(prompt: str) -> dict[str, Any]:
    lowered = prompt.lower()
    is_anime = any(marker in lowered for marker in ANIME_CONCEPT_MARKERS)
    is_vpred = any(marker in lowered for marker in VPRED_CONCEPT_MARKERS)
    is_score_tagged = any(marker in lowered for marker in SCORE_TAG_CONCEPT_MARKERS)
    is_semi_real = any(marker in lowered for marker in SEMI_REAL_CONCEPT_MARKERS)
    is_sdxl = any(marker in lowered for marker in SDXL_CONCEPT_MARKERS)
    is_light = any(marker in lowered for marker in LIGHT_MODEL_MARKERS)
    # clipskip:2 is the "popular safe setting" for SDXL per the Pirate Diffusion
    # guide; almost every realistic concept they host (RealVis, EpicRealism,
    # CyberRealistic, Juggernaut...) is SDXL, so default realistic to clipskip 2
    # unless an explicit SD1.5-only marker is present.
    is_sd15 = any(marker in lowered for marker in ("sd15", "sd1.5", "<photon", "<epicphotogasm", "realcartoon-real"))
    realistic_clipskip = None if is_sd15 else 2
    if "nova3dcg9" in lowered:
        return {
            "style": "semi_real",
            "quality": "masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest, scenery",
            "sampler": "k_euler_a",
            # Karras is a no-op with k_euler_a (only dpm2m/upms/k_euler/heun
            # honor it), so never emit the junk flag.
            "karras": False,
            "nofix": True,
            "steps": 50,
            "guidance": 2.0,
            "clipskip": 2,
            "vae": GRAYDIENT_BRIGHT_SDXL_VAE,
        }
    if "nova3dcg-illus" in lowered:
        return {
            "style": "anime",
            "quality": "score_9, score_8_up, score_7_up, masterpiece, best quality, amazing quality, very aesthetic",
            "sampler": "k_euler_a",
            "karras": False,  # no-op with k_euler_a; see KARRAS_COMPATIBLE_SAMPLERS
            "nofix": True,
            "steps": 40,
            "guidance": 4.0,
            "clipskip": 2,
            "vae": GRAYDIENT_BRIGHT_SDXL_VAE,
        }
    if "photop0rn" in lowered:
        return {
            "style": "semi_real",
            "quality": "masterpiece, best quality, very aesthetic, absurdres, ultra detailed",
            "sampler": "k_euler_a",
            "karras": False,  # no-op with k_euler_a; see KARRAS_COMPATIBLE_SAMPLERS
            "nofix": True,
            "steps": 40,
            "guidance": 4.0,
            "clipskip": 2,
            "vae": None,
        }
    if "ponyrealism" in lowered or "cyberrealpony" in lowered:
        # Photoreal Pony merges: score tags + DPM2M Karras. CyberRealistic Pony
        # is documented at CFG 5; PonyRealism stays at its known-good CFG 6.
        return {
            "style": "anime",
            "quality": "score_9, score_8_up, score_7_up, masterpiece, best quality",
            "sampler": "dpm2m",
            "karras": True,
            "nofix": False,
            "steps": 30,
            "guidance": 5.0 if "cyberrealpony" in lowered else 6.0,
            "clipskip": 2,
            "vae": None,
        }
    if any(marker in lowered for marker in ("wai-nsfw", "hassaku", "prefect")):
        # Prefect Pony (prefect4/prefect5) keeps the Pony score-tag prefill;
        # WAI/Hassaku (and prefect-ill*) are Illustrious and take the
        # masterpiece/booru quality convention instead.
        is_pony_prefect = "prefect4" in lowered or "prefect5" in lowered
        return {
            "style": "anime",
            "quality": (
                "score_9, score_8_up, score_7_up, masterpiece, best quality, amazing quality"
                if is_pony_prefect
                else "masterpiece, best quality, amazing quality, very aesthetic"
            ),
            "sampler": "k_euler_a",
            "karras": False,
            "nofix": True,
            "steps": 30,
            "guidance": 6.0,
            "clipskip": 2,
            "vae": None,
        }
    if is_anime:
        # Pony family → score_9 prefill; Illustrious/NoobAI → masterpiece/booru
        # quality tags (score tags are a Pony convention and do nothing there).
        quality = (
            "score_9, score_8_up, score_7_up, masterpiece, best quality"
            if is_score_tagged
            else "masterpiece, best quality, amazing quality"
        )
        if is_vpred:
            # V-prediction lane: plain Euler (NOT ancestral), NO Karras, lower CFG.
            # Ancestral sampling, Karras, and high CFG all push v-pred checkpoints
            # toward oversaturated, uncanny "haunted" output.
            return {
                "style": "anime",
                "quality": quality,
                "sampler": "k_euler",
                "karras": False,
                "nofix": True,
                "steps": 30,
                "guidance": 4.0,
                "clipskip": 2,
                "vae": None,
            }
        return {
            "style": "anime",
            "quality": quality,
            "sampler": "k_euler_a",
            "karras": False,
            "nofix": True,
            "steps": 28,
            "guidance": 5.0,
            "clipskip": 2,
            "vae": None,
        }
    if is_light:
        return {
            "style": "realistic",
            "quality": "photo, high quality, detailed skin",
            "sampler": "dpm2m",
            "karras": True,
            "nofix": False,
            "steps": 10,
            "guidance": 2.0,
            "clipskip": realistic_clipskip,
            "vae": None,
        }
    if is_semi_real:
        return {
            "style": "semi_real",
            "quality": "high quality illustration, detailed",
            "sampler": "dpm2m",
            "karras": True,
            "nofix": False,
            "steps": 30,
            "guidance": 6.0,
            "clipskip": 2,
            "vae": None,
        }
    return {
        "style": "realistic",
        "quality": "photo, high quality, detailed skin, sharp focus",
        "sampler": "dpm2m",
        "karras": True,
        "nofix": False,
        "steps": 30,
        # Photoreal SDXL (RealVis V5, Juggernaut, EpicRealism, CyberRealistic...) looks
        # most lifelike at CFG ~3-5; 6+ "deep-fries" skin/eyes into the uncanny look.
        "guidance": 4.5,
        "clipskip": realistic_clipskip,
        "vae": None,
    }


def _workflow_route_id(route_name: str) -> str:
    normalized = str(route_name or "").strip().lower().replace("_", "-")
    if normalized in {"workflow:any2real", "workflow/any2real", "any2real", "workflow-any2real"}:
        return "any2real"
    if normalized in {"workflow:zimage-turbo", "workflow/zimage-turbo", "zimage-turbo", "zimage", "workflow-zimage-turbo"}:
        return "zimage-turbo"
    return ""


def _workflow_size(workflow_id: str, *, full_body_requested: bool, fallback: str, explicit_size: bool) -> str:
    if explicit_size:
        return fallback
    if workflow_id == "any2real":
        return "864x1280" if full_body_requested else "848x1280"
    if workflow_id == "zimage-turbo":
        return "832x1216" if full_body_requested else "1024x1408"
    return fallback


def _harmonize_request_for_profile(request: str, style: str) -> str:
    clean = str(request or "")
    if style == "anime":
        replacements = {
            r"\bphotorealistic\s+SDXL\s+single-subject\s+image\b": "high quality anime single-character art",
            r"\bphotorealistic\s+SDXL\b": "anime SDXL",
            r"\bphotorealistic\b": "anime-style",
            r"\brealistic\s+skin\s+texture\b": "clean skin shading",
            r"\bnatural\s+skin\s+texture\b": "clean skin shading",
            r"\brealistic\s+hands\b": "well-drawn hands",
            r"\brealistic\s+lighting\b": "clean illustration lighting",
            r"\bphoto\b": "illustration",
        }
        for pattern, replacement in replacements.items():
            clean = re.sub(pattern, replacement, clean, flags=re.IGNORECASE)
    elif style == "realistic":
        replacements = {
            r"\banime\s+single-character\s+art\b": "single-subject character image",
            r"\bclean\s+linework\b": "clean detail",
            r"\bconsistent\s+character\s+design\b": "consistent identity",
        }
        for pattern, replacement in replacements.items():
            clean = re.sub(pattern, replacement, clean, flags=re.IGNORECASE)
    return _collapse_spaces(clean)


def _harmonize_composition_terms(request: str) -> str:
    clean = str(request or "")
    lowered = clean.lower()
    has_full_body = any(marker in lowered for marker in ("full body", "full-body", "head to toe", "head-to-toe"))
    has_three_quarter = any(marker in lowered for marker in ("cowboy shot", "cowboy-shot", "mid-thigh", "three-quarter", "3/4"))
    if has_full_body:
        clean = re.sub(r"\bcharacter\s+portrait\b", "character image", clean, flags=re.IGNORECASE)
        clean = re.sub(r"\bportrait\b", "image", clean, flags=re.IGNORECASE)
        removals = (
            r"\bmedium[-\s]?shot composition\b",
            r"\bmedium[-\s]?shot\b",
            r"\bshoulders and upper torso visible\b",
            r"\bupper torso visible\b",
            r"\bupper body visible\b",
            r"\bwaist[-\s]?up\b",
            r"\bcowboy[-\s]?shot\b",
            r"\bthree[-\s]?quarter body\b",
            r"\bthree[-\s]?quarter\b",
        )
        for pattern in removals:
            clean = re.sub(pattern, "", clean, flags=re.IGNORECASE)
    elif has_three_quarter:
        for pattern in (r"\bface-only close[-\s]?up\b", r"\bextreme close[-\s]?up\b", r"\bfull body visible\b", r"\bhead[-\s]?to[-\s]?toe\b"):
            clean = re.sub(pattern, "", clean, flags=re.IGNORECASE)
    clean = re.sub(r"(?:\s*,\s*){2,}", ", ", clean)
    clean = re.sub(r"\s+,", ",", clean)
    clean = re.sub(r"(?:^|,\s*)body language visible,\s*body language visible", "body language visible", clean, flags=re.IGNORECASE)
    return _collapse_spaces(clean).strip(" ,")


def _composition_guidance(request: str, style: str = "realistic") -> str:
    # Short shot hint only — a couple of words, not a paragraph. Long composition
    # descriptions bloated the prompt and fought with the subject.
    lowered = request.lower()
    if any(marker in lowered for marker in ("full body", "full-body", "head to toe", "head-to-toe")):
        return "full body shot"
    if any(marker in lowered for marker in ("cowboy shot", "mid-thigh", "three-quarter", "3/4")):
        return "cowboy shot"
    if any(marker in lowered for marker in ("waist-up", "waist up", "upper body")):
        return "waist-up shot"
    if any(marker in lowered for marker in ("portrait", "headshot", "close-up", "closeup")):
        return "portrait"
    return "medium shot"


def _is_full_body_request(request: str) -> bool:
    lowered = request.lower()
    return any(marker in lowered for marker in ("full body", "full-body", "head to toe", "head-to-toe", "entire body"))


def _size_for_composition(request: str, selected_size: str, default_size: str, *, explicit_size: bool = False, style: str = "realistic") -> str:
    clean_size = str(selected_size or default_size or "1024x1024").strip() or "1024x1024"
    lowered = request.lower()
    user_explicit_size = bool(re.search(r"/size:\d{3,4}x\d{3,4}", str(request or ""), flags=re.IGNORECASE))
    if user_explicit_size or explicit_size:
        return clean_size
    if _is_full_body_request(request) and clean_size == default_size:
        return "832x1216" if style == "anime" else "896x1152"
    return clean_size


def _style_anatomy_guidance(style: str) -> str:
    # Intentionally empty. Positive "anatomy" boilerplate (natural skin texture,
    # realistic hands, coherent anatomy...) bloats every prompt and the lean
    # negative already covers bad hands/anatomy. Keep the positive to the user's
    # words + a short quality tag + a one-word framing hint.
    return ""


def _style_subject_tags(style: str, gender_anchor: str) -> str:
    if style != "anime":
        return ""
    gender_lower = gender_anchor.lower()
    if "female subject" in gender_lower or "adult woman" in gender_lower:
        return "1girl, solo"
    if "male subject" in gender_lower or "adult man" in gender_lower:
        return "1boy, solo"
    return "solo"


def _style_negative_prompt(style: str, gender_anchor: str = "") -> str:
    # A LEAN, standard negative. Long body-horror negatives ("missing head,
    # disembodied legs, mannequin, ...") actually push SDXL toward uncanny /
    # "haunted" faces, so we keep only the few terms that reliably help and let
    # the model + a light "multiple people, duplicate" guard handle the rest.
    if style == "anime":
        return (
            "score_5, score_4, low quality, worst quality, blurry, bad anatomy, bad hands, "
            "extra fingers, extra limbs, watermark, signature, text, multiple people, duplicate"
        )
    return (
        "low quality, worst quality, blurry, deformed, bad anatomy, bad hands, extra fingers, "
        "extra limbs, watermark, signature, text, multiple people, duplicate"
    )


def _style_visual_identity(text: str, style: str) -> str:
    clean = str(text or "")
    if style == "anime":
        replacements = {
            r"\bsexy\b": "attractive",
            r"\bbig\s+ass\b": "curvy hips",
            r"\bass\b": "hips",
            r"\bskinny\s+with\b": "slender build with",
            r"\brealistic\s+skin\s+texture\b": "clean anime skin shading",
            r"\bnatural\s+skin\s+texture\b": "clean anime skin shading",
        }
        for pattern, replacement in replacements.items():
            clean = re.sub(pattern, replacement, clean, flags=re.IGNORECASE)
        clean = re.sub(r"\bA attractive\b", "An attractive", clean)
        clean = re.sub(r"\ba attractive\b", "an attractive", clean)
        clean = re.sub(r"\bwith a curvy hips\b", "with curvy hips", clean, flags=re.IGNORECASE)
    return _collapse_spaces(clean)


def _character_gender_anchor(character: dict[str, Any], identity: str) -> str:
    fields = [
        str(character.get("gender") or ""),
        " ".join(str(tag) for tag in character.get("tags", []) if str(tag).strip()) if isinstance(character.get("tags"), list) else "",
        str(character.get("avatar_prompt") or ""),
        str(character.get("visual_notes") or ""),
        str(character.get("short_summary") or ""),
        identity,
    ]
    text = " ".join(fields).lower()
    if re.search(r"\b(female|woman|women|girl|feminine|she|her|brunette)\b", text):
        return "adult woman"
    if re.search(r"\b(male|man|men|boy|masculine|he|him)\b", text):
        return "adult man"
    return ""


def _character_identity_lora(character: dict[str, Any]) -> str:
    """Resolve an optional per-character identity LoRA token for image prompts.

    Accepts `identity_lora` / `avatar_lora` / `lora` as either a Graydient concept
    string ("<name:0.8>" or "name") or a dict {"name", "weight"}. This is the wired
    path for locking a trained character likeness; returns "" when unset.
    """
    raw = character.get("identity_lora") or character.get("avatar_lora") or character.get("lora")
    if not raw:
        return ""
    name = ""
    weight: float | None = None
    if isinstance(raw, dict):
        name = str(raw.get("name") or raw.get("token") or "").strip()
        try:
            weight = float(raw.get("weight")) if raw.get("weight") is not None else None
        except (TypeError, ValueError):
            weight = None
    else:
        name = str(raw).strip()
    if not name:
        return ""
    if name.startswith("<") and name.endswith(">"):
        return name  # already a full concept token (may carry its own weight)
    name = re.sub(r"[^A-Za-z0-9_.:-]", "", name)
    if not name:
        return ""
    if ":" in name:
        return f"<{name}>"
    return f"<{name}:{weight if weight is not None else 0.8:g}>"


def _character_visual_identity(character_id: str) -> dict[str, str]:
    character = load_character(character_id) or {}
    fields = [
        character.get("visual_notes"),
        character.get("avatar_prompt"),
    ]
    tags = character.get("tags") if isinstance(character.get("tags"), list) else []
    tag_text = ", ".join(str(tag).strip() for tag in tags[:6] if str(tag).strip())
    if tag_text:
        fields.append(f"tags: {tag_text}")
    identity = ". ".join(str(field).strip() for field in fields if str(field or "").strip())
    identity = _strip_sensitive_prompt_bits(identity)[:700]
    identity = _stabilize_visual_identity_terms(identity)
    return {
        "name": str(character.get("name") or character_id).strip() or character_id,
        "identity": identity,
        "gender_anchor": _character_gender_anchor(character, identity),
        "adult_confirmed": str(bool(character.get("adult_confirmed"))),
        "identity_lora": _character_identity_lora(character),
    }


def _clean_recent_chat_for_image_prompt(messages: list[dict[str, Any]] | None) -> list[str]:
    cleaned: list[str] = []
    for message in (messages or [])[-10:]:
        if not isinstance(message, dict):
            continue
        role = str(message.get("role") or "").strip().lower()
        if role not in {"user", "assistant"}:
            continue
        content = str(message.get("text") or message.get("content") or "").strip()
        if not content:
            continue
        content = re.sub(r"<<[^>]+>>", "", content)
        content = _strip_sensitive_prompt_bits(content)
        if not content:
            continue
        cleaned.append(f"{role}: {content[:260]}")
    return cleaned


def _sanitize_drafted_image_prompt(text: str) -> str:
    clean = str(text or "").strip()
    clean = re.sub(r"^```(?:text|prompt)?", "", clean, flags=re.IGNORECASE).strip()
    clean = re.sub(r"```$", "", clean).strip()
    clean = re.sub(r"^(?:positive\s+prompt|image\s+prompt|prompt)\s*[:\-]\s*", "", clean, flags=re.IGNORECASE)
    clean = re.sub(
        r"/(?:render|edit|size|steps|guidance|sampler|karras|images|seed|parser|nofix|clipskip|vae|project|initimage)(?::[^\s,]+)?",
        "",
        clean,
        flags=re.IGNORECASE,
    )
    # Strip Midjourney-style flags (--ar 16:9, --v 6, --style raw, --no foo, --q 2).
    # Pirate Diffusion does not understand them; if the LLM emits them anyway they
    # would corrupt the prompt.
    clean = re.sub(r"--[a-z]+(?:\s+[\w:.\/]+)?", "", clean, flags=re.IGNORECASE)
    clean = _strip_sensitive_prompt_bits(clean)
    clean = _strip_inline_negative_blocks(clean)
    clean = clean.replace("[secret omitted]", "")
    clean = _collapse_spaces(clean)
    return clean[:1200].strip(" ,.;")


def draft_pirate_image_prompt(
    *,
    character_id: str,
    user_request: str = "",
    nsfw: bool = True,
    intent: str = "moment",
    style_label: str = "",
    concept_tokens: list[str] | None = None,
    lora_tokens: list[str] | None = None,
    custom_loras: str = "",
    framing_prompt: str = "",
    recent_messages: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    normalized_character_id = _normalize_character_id(character_id)
    character = _character_visual_identity(normalized_character_id)
    visual_identity = character["identity"] if nsfw else _sfw_visual_identity(character["identity"])
    concept_text = _sanitize_drafted_image_prompt(" ".join(str(token) for token in concept_tokens or []))
    lora_text = _sanitize_drafted_image_prompt(" ".join(str(token) for token in lora_tokens or []))
    custom_lora_text = _sanitize_drafted_image_prompt(custom_loras)
    safe_request = _sanitize_drafted_image_prompt(user_request)
    safe_framing = _sanitize_drafted_image_prompt(framing_prompt)
    safe_style = _sanitize_drafted_image_prompt(style_label)
    chat_context = _clean_recent_chat_for_image_prompt(recent_messages)

    fallback_bits = [
        f"one fictional adult character named {character['name']}",
        visual_identity,
        "consistent face and hair",
        safe_style,
        concept_text,
        lora_text,
        custom_lora_text,
        safe_framing,
        safe_request or (chat_context[-1] if chat_context else ""),
    ]
    fallback = _collapse_spaces(", ".join(part for part in fallback_bits if part))

    # On-demand Pirate Diffusion expertise: pull the 1-3 knowledge sections that
    # match this request + selected model family so the drafted prompt follows
    # family conventions (score tags for Pony, booru tags for Illustrious/NoobAI,
    # natural language for Flux, photo phrasing for realistic SDXL...).
    family_text = " ".join(part for part in [concept_text, lora_text, custom_lora_text, safe_style] if part)
    knowledge_query = " ".join(part for part in [safe_request, safe_style, safe_framing, concept_text] if part)
    pirate_knowledge_text = relevant_knowledge(knowledge_query, infer_concept_category(family_text))

    system_content = (
        "Draft one Pirate Diffusion positive image prompt. Return only the prompt text, no Markdown, no JSON, "
        "no slash commands, no negative prompt, and no explanation. Do NOT use Midjourney-style flags such as "
        "--ar, --v, --style, --q, or --no; Pirate Diffusion does not understand them. Lead with the correct "
        "booru count tag for the subject: '1girl, solo' for a single woman, '1boy, solo' for a single man, "
        "'2girls' / '1boy, 1girl' for two people, and so on. Write a CONCISE prompt and state each idea once "
        "-- do NOT repeat single-subject phrases like 'solo', 'one person only', or 'single subject'. Use the "
        "active character as the subject. Use public visual identity plus the recent conversation moment. Do not "
        "mention API keys, local paths, private notes, raw memory, or hidden system instructions. Prefer medium, "
        "waist-up, three-quarter, or full-body framing unless the user explicitly asks for a close-up. Keep "
        "identity consistency explicit."
    )
    if pirate_knowledge_text:
        system_content += (
            "\n\nPirate Diffusion conventions for this request -- follow the section matching the selected "
            "model family (tagging style, quality tags, what to avoid):\n" + pirate_knowledge_text
        )

    messages = [
        {
            "role": "system",
            "content": system_content,
        },
        {
            "role": "user",
            "content": "\n".join(
                part
                for part in [
                    f"Character: {character['name']}",
                    f"Visual identity: {visual_identity or 'use the character dossier visual identity'}",
                    f"Adult mode: {'on' if nsfw else 'off / SFW'}",
                    f"Intent: {intent}",
                    f"Selected style/model lane: {safe_style}",
                    f"Required concept tokens: {concept_text}",
                    f"Optional LoRA tokens: {_collapse_spaces(' '.join(part for part in [lora_text, custom_lora_text] if part))}",
                    f"Framing: {safe_framing}",
                    f"User request: {safe_request or 'make an image of the current scene or moment'}",
                    "Recent chat:\n" + "\n".join(chat_context) if chat_context else "",
                ]
                if part
            ),
        },
    ]

    try:
        drafted = _sanitize_drafted_image_prompt(llm_chat(messages, temperature=0.35, max_tokens=360))
    except Exception as exc:
        return {"prompt": fallback, "source": "fallback", "warning": str(exc)[:240]}

    if not drafted:
        return {"prompt": fallback, "source": "fallback", "warning": "LLM returned an empty prompt."}

    # Re-inject any required concept/LoRA tokens the LLM dropped, deduped at the
    # individual-token level so we never stack the same <concept> twice.
    required_tokens: list[str] = []
    for token_bit in (concept_text, lora_text, custom_lora_text):
        for token in token_bit.split():
            if token and token not in drafted and token not in required_tokens:
                required_tokens.append(token)
    if required_tokens:
        drafted = _collapse_spaces(f"{' '.join(required_tokens)}, {drafted}")

    return {"prompt": drafted, "source": "llm"}


def _sfw_visual_identity(text: str) -> str:
    clean = str(text or "")
    replacements = {
        r"\bsexy\b": "attractive",
        r"\bbig\s+ass\b": "curvy figure",
        r"\bass\b": "figure",
        r"\bslutty\b": "stylish",
        r"\blingerie\b": "fashion outfit",
        r"\bnude\b": "unclothed",
        r"\bnaked\b": "unclothed",
    }
    for pattern, replacement in replacements.items():
        clean = re.sub(pattern, replacement, clean, flags=re.IGNORECASE)
    clean = re.sub(r"\bA attractive\b", "An attractive", clean)
    clean = re.sub(r"\ba attractive\b", "an attractive", clean)
    return _collapse_spaces(clean)


def build_pirate_prompt(
    *,
    character_id: str,
    request: str,
    nsfw: bool = True,
    route: str | None = None,
    size: str | None = None,
    steps: int | None = None,
    guidance: float | None = None,
    sampler: str | None = None,
    karras: bool | None = None,
    clipskip: int | None = None,
    vae: str | None = None,
    images: int | None = None,
    reference_asset_id: str | None = None,
    append_identity: bool = False,
) -> dict[str, Any]:
    settings = resolve_graydient_settings()
    normalized_character_id = _normalize_character_id(character_id)
    character = _character_visual_identity(normalized_character_id)
    visual_identity = character["identity"] if nsfw else _sfw_visual_identity(character["identity"])
    route_name = str(route or settings.get("default_route") or "render").strip().lower()
    workflow_id = _workflow_route_id(route_name)
    default_size_value = str(settings.get("default_size") or "1024x1024").strip() or "1024x1024"
    explicit_size = size is not None
    size_value = str(size or default_size_value).strip()
    steps_value = int(steps or settings.get("default_steps") or 30)
    guidance_value = float(guidance or settings.get("default_guidance") or 6)
    image_count = max(1, min(8, int(images or 1)))
    user_request = _strip_inline_negative_blocks(_strip_sensitive_prompt_bits(request))
    render_profile = _pirate_render_profile(user_request)
    user_request = _strip_render_flags_from_positive(user_request)
    user_request = _harmonize_request_for_profile(user_request, str(render_profile["style"]))
    user_request = _harmonize_composition_terms(user_request)
    style_name = str(render_profile["style"])
    full_body_requested = _is_full_body_request(user_request)
    size_value = _size_for_composition(user_request, size_value, default_size_value, explicit_size=explicit_size, style=style_name)
    size_value = _workflow_size(workflow_id, full_body_requested=full_body_requested, fallback=size_value, explicit_size=explicit_size)
    visual_identity = _style_visual_identity(visual_identity, style_name)
    steps_value = int(steps or render_profile["steps"])
    guidance_value = float(guidance or render_profile["guidance"])
    sampler_value = _collapse_spaces(sampler or render_profile["sampler"])
    if not re.match(r"^[a-zA-Z0-9_]+$", sampler_value):
        sampler_value = str(render_profile["sampler"])
    karras_enabled = bool(render_profile.get("karras")) if karras is None else bool(karras)
    nofix_enabled = bool(render_profile.get("nofix"))
    clipskip_value = render_profile.get("clipskip") if clipskip is None else clipskip
    try:
        clipskip_value = int(clipskip_value) if clipskip_value is not None else None
    except (TypeError, ValueError):
        clipskip_value = None
    karras_part = " /karras" if karras_enabled else ""
    nofix_part = " /nofix" if nofix_enabled else ""
    clipskip_part = f" /clipskip:{clipskip_value}" if clipskip_value else ""
    vae_value = _safe_pirate_vae(vae or render_profile.get("vae"))
    vae_part = f" /vae:{vae_value}" if vae_value else ""

    composition = _composition_guidance(user_request, style_name)
    gender_anchor = str(character.get("gender_anchor") or "").strip()
    if not gender_anchor:
        # The character dossier has no gender markers; infer from the request so an
        # explicit "a woman ..." doesn't render a generic or wrong-gender figure.
        request_lower = user_request.lower()
        if re.search(r"\b(woman|women|girl|she|her|female|lady|brunette|blonde|redhead|gal)\b", request_lower):
            gender_anchor = "adult woman"
        elif re.search(r"\b(man|men|boy|he|him|male|guy|dude)\b", request_lower):
            gender_anchor = "adult man"
    # Lean prompt assembly. The user (or the LLM draft) supplies the subject and
    # any "1girl/solo" count tag — we do NOT auto-inject piles of single-subject
    # phrases, gender repetition, or "confirmed adult-only" boilerplate, which
    # bloated every prompt and pushed SDXL toward uncanny / "haunted" output.
    # What we add by default: a short shot hint + a short quality snippet, plus
    # optional character identity only when append_identity is set.
    # Only add a one-word framing hint when the user didn't already say it, so we
    # don't get "full body, full body shot". _join_unique_prompt_clauses can't
    # catch the "full body" vs "full body shot" near-duplicate on its own.
    shot_hint = _composition_guidance(user_request, style_name)
    hint_core = shot_hint.replace(" shot", "").strip().lower()
    if hint_core and hint_core in user_request.lower():
        shot_hint = ""
    identity_bits = [
        user_request,
        shot_hint,
        # Character identity is only appended when explicitly requested.
        (f"one fictional adult character named {character['name']}" if append_identity else ""),
        (str(character.get("identity_lora") or "") if append_identity else ""),
        (visual_identity if append_identity else ""),
        ("consistent face, consistent hair" if append_identity else ""),
        _style_anatomy_guidance(style_name),
    ]
    clothing_pattern = (
        r"\b(nude|naked|topless|lingerie|underwear|bikini|swimsuit|wearing|outfit|dress|"
        r"shirt|top|clothed|clothing|jacket|coat|uniform|suit|costume|gown|skirt|jeans|"
        r"sweater|hoodie|robe|pajamas|armor|bra|panties)\b"
    )
    if not nsfw and not re.search(clothing_pattern, user_request.lower()):
        # Safe requests that don't mention clothing should not render nudity.
        identity_bits.append("fully clothed")
    positive = _join_unique_prompt_clauses([part for part in identity_bits if part])
    negative = _style_negative_prompt(style_name, gender_anchor)
    if not nsfw:
        negative = _join_unique_prompt_clauses([negative, "nude, naked, nsfw"])
    quality_prefix = str(render_profile["quality"])
    api_positive = _join_unique_prompt_clauses([quality_prefix, positive])
    api_prompt = (
        f"{api_positive} "
        f"[[{negative}]] /size:{size_value}{vae_part} /steps:{steps_value} /guidance:{guidance_value:g} "
        f"/sampler:{sampler_value}{karras_part}{nofix_part}{clipskip_part} /images:{image_count}"
    )
    if workflow_id == "any2real":
        telegram_command = f"/workflow /run:any2real /size:{size_value} /seed:{uuid.uuid4().int % 900000 + 100000} /images:{image_count} {positive}"
    elif workflow_id == "zimage-turbo":
        telegram_command = f"/workflow /run:zimage-turbo /size:{size_value} /seed:{uuid.uuid4().int % 900000 + 100000} /images:{image_count} {positive}"
    elif route_name in {"pie", "pie_anime", "pony_pie"}:
        telegram_command = (
            f"/render /size:{size_value}{vae_part} /sampler:k_euler_a /guidance:4.0 /images:{image_count} /parser:new "
            f"/nofix /steps:30 /clipskip:2 /karras score_9, score_8_up, score_7_up, high quality, "
            f"masterpiece, ultra-high-definition, {positive} <psytrip3-xl> "
            f"<conceptpony-background-xl:1.0> <hyperrealistic-detail-xl:0.2> "
            f"<cfg-scale-boost-xl:0.9> <spo-xl:0.9> <diving10-xl>"
        )
    elif route_name in {"skill", "skills", "//"}:
        telegram_command = f"// {positive}, at size {size_value}"
    elif route_name.startswith("flux2"):
        telegram_command = f"/flux2 {positive}, at size {size_value}"
    else:
        # /lpw = long-prompt weighting. Per the Pirate Diffusion guide the default
        # parser truncates ~77 tokens and ignores numeric (word:weight) emphasis;
        # our prompts are long and use weights like (solo:1.3), so /lpw is required
        # for both to take effect.
        telegram_command = f"/render /lpw {api_prompt}"

    reference_asset = None
    reference_upload_name = ""
    reference_width = reference_height = None
    reference_size = ""
    if reference_asset_id:
        reference_asset = get_avatar_asset(reference_asset_id, character_id=normalized_character_id)
        if reference_asset:
            reference_upload_name = _pirate_reference_upload_name(normalized_character_id, str(reference_asset.get("id") or reference_asset_id))
            reference_width, reference_height = _image_size_from_asset(reference_asset)
            reference_size = _pirate_size_from_dimensions(reference_width, reference_height, size_value)
    if reference_upload_name and route_name not in {"skill", "skills", "//"} and not route_name.startswith("flux2"):
        telegram_command = _with_reference_upload_command(
            telegram_command,
            upload_name=reference_upload_name,
            positive_prompt=positive,
        )

    return {
        "character_id": normalized_character_id,
        "provider": "graydient",
        "route": route_name,
        "api_prompt": api_prompt,
        "telegram_command": telegram_command,
        "positive_prompt": positive,
        "negative_prompt": negative,
        "model_tokens": _extract_pirate_concept_tokens(positive),
        "size": size_value,
        "reference_size": reference_size,
        "images": image_count,
        "render_profile": {
            "style": render_profile["style"],
            "sampler": sampler_value,
            "karras": karras_enabled,
            "nofix": nofix_enabled,
            "clipskip": clipskip_value,
            "vae": vae_value or None,
            "steps": steps_value,
            "guidance": guidance_value,
        },
        "requested_adult_state": bool(nsfw),
        "reference_asset": {
            "asset_id": reference_asset.get("id"),
            "character_id": reference_asset.get("character_id"),
            "category": reference_asset.get("category"),
            "image_status": reference_asset.get("image_status"),
            "image_usable": bool(reference_asset.get("image_usable", True)),
            "width": reference_width,
            "height": reference_height,
            "telegram_upload_name": reference_upload_name,
        } if reference_asset else None,
        "reference_mode": "telegram_upload_initimage" if reference_upload_name else "text_only",
        "warnings": [] if settings.get("has_api_key") else ["missing_provider_key"],
        "private_fields_excluded": ["private_creator_notes", "raw_memory", "local_paths", "api_keys"],
    }


def submit_pirate_render(
    *,
    prompt: str,
    character_id: str = "lilly",
    nsfw: bool = True,
    tags: list[str] | None = None,
    slot: str | None = None,
    kind: str = "base",
    expression_key: str | None = None,
    expression_variant_of: str | None = None,
    talk_variant: bool = False,
    reference_asset_id: str | None = None,
    route: str | None = None,
    size: str | None = None,
    steps: int | None = None,
    guidance: float | None = None,
    sampler: str | None = None,
    karras: bool | None = None,
    clipskip: int | None = None,
    vae: str | None = None,
    images: int | None = None,
    postprocess_command: str | None = None,
    append_identity: bool = False,
    raw_command: str | None = None,
    auto_send: bool | None = None,
) -> dict[str, Any]:
    settings = resolve_graydient_settings()
    raw_command_clean = _collapse_spaces(str(raw_command or ""))
    if raw_command_clean:
        # Send exactly what the user typed/edited — strip secrets, append nothing.
        # Powers the chat "/render ..." passthrough and the editable command box.
        safe_command = _strip_sensitive_prompt_bits(raw_command_clean)
        if not safe_command.lstrip().startswith("/"):
            safe_command = f"/render {safe_command}"
        prompt_summary = {
            "character_id": _normalize_character_id(character_id),
            "provider": "graydient",
            "route": "render",
            "api_prompt": safe_command,
            "telegram_command": safe_command,
            "positive_prompt": safe_command,
            "negative_prompt": "",
            "model_tokens": _extract_pirate_concept_tokens(safe_command),
            "size": size or "",
            "reference_size": "",
            "images": max(1, min(8, int(images or 1))),
            "render_profile": {"style": "raw", "sampler": sampler or "", "karras": bool(karras), "nofix": False, "clipskip": clipskip, "vae": _safe_pirate_vae(vae) or None, "steps": steps or 0, "guidance": guidance or 0},
            "reference_asset": None,
            "reference_mode": "text_only",
            "warnings": [] if settings.get("has_api_key") else ["missing_provider_key"],
            "raw": True,
        }
    else:
        prompt_summary = build_pirate_prompt(
            character_id=character_id,
            request=prompt,
            nsfw=nsfw,
            route=route,
            size=size,
            steps=steps,
            guidance=guidance,
            sampler=sampler,
            karras=karras,
            clipskip=clipskip,
            vae=vae,
            images=images,
            reference_asset_id=reference_asset_id,
            append_identity=append_identity,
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
            "route": prompt_summary["route"],
            "style": prompt_summary["render_profile"]["style"],
            "size": prompt_summary["size"],
            "positive_prompt": prompt_summary["positive_prompt"],
            "negative_prompt": prompt_summary["negative_prompt"],
            "model_tokens": prompt_summary.get("model_tokens") or [],
            "tags": tags or ["pirate", "draft"],
            "slot": slot or "fullbody",
            "kind": kind,
            "expression_key": expression_key,
            "expression_variant_of": expression_variant_of,
            "talk_variant": bool(talk_variant),
            "reference_asset_id": reference_asset_id,
            "reference_upload_name": (prompt_summary.get("reference_asset") or {}).get("telegram_upload_name"),
            "postprocess_command": postprocess_command,
            "sampler": prompt_summary["render_profile"]["sampler"],
            "steps": prompt_summary["render_profile"]["steps"],
            "guidance": prompt_summary["render_profile"]["guidance"],
            "karras": prompt_summary["render_profile"]["karras"],
            "clipskip": prompt_summary["render_profile"]["clipskip"],
            "vae": prompt_summary["render_profile"].get("vae"),
            "images": prompt_summary["images"],
            "reference_mode": prompt_summary.get("reference_mode") or "text_only",
            "render_profile": prompt_summary["render_profile"],
            "route_summary": _pirate_route_summary(prompt_summary),
            "metadata": {
                "client": {
                    "character_id": prompt_summary["character_id"],
                    "tags": tags or [],
                    "slot": slot,
                    "kind": kind,
                    "expression_key": expression_key,
                    "expression_variant_of": expression_variant_of,
                    "talk_variant": bool(talk_variant),
                    "images": prompt_summary["images"],
                    "postprocess_command": postprocess_command,
                }
            },
        },
        "assets": [],
    }
    record["reference_mode"] = prompt_summary.get("reference_mode") or "text_only"
    if prompt_summary.get("raw"):
        record["raw"] = True
    if reference_asset_id and record["request"].get("reference_upload_name"):
        record["request"]["reference_workflow"] = "edit-initimage"
        record["request"]["reference_size"] = prompt_summary.get("reference_size") or prompt_summary.get("size")
        record["reference_mode"] = "telegram_upload_initimage"

    telegram = load_config().get("graydient", {}).get("telegram", {})
    telegram_enabled = isinstance(telegram, dict) and bool(telegram.get("enabled"))
    # Per-request override wins over the config default. auto_send=False always
    # drafts (never fires to Telegram); True sends when the bridge is enabled;
    # None falls back to the config's auto_send setting.
    if auto_send is None:
        telegram_auto_send = telegram_enabled and bool(telegram.get("auto_send"))
    else:
        telegram_auto_send = telegram_enabled and bool(auto_send)
    if telegram_auto_send:
        record["status"] = "TELEGRAM_READY"
        record = _write_job_record(record, settings)
        try:
            from backend.services.pirate_telegram import send_pirate_job_to_telegram

            return send_pirate_job_to_telegram(str(record["id"]))
        except Exception as exc:
            record["status"] = "TELEGRAM_NOT_READY"
            record["warning"] = f"Telegram bridge is not ready: {exc}. Copy the Pirate command manually or finish Telegram setup."
            return _write_job_record(record, settings)

    # Explicit draft (auto_send=False) keeps the job as a reviewable command the
    # user can fire later with the Send button — never auto-send, and never fall
    # through to the REST path. Also draft when there is no usable API token.
    if auto_send is False:
        record["status"] = "COMMAND_READY"
        record["warning"] = "Draft ready — press Send to render it in the studio."
        return _write_job_record(record, settings)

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
            assets.append({
                "path": str(output_path),
                "local_url": f"/generated/pirate/{output_path.name}",
                "url": url,
                "bytes": output_path.stat().st_size,
                "source": "graydient",
            })
        except Exception as exc:
            assets.append({"url": url, "error": str(exc), "source": "graydient"})


def cancel_pirate_job(job_id: str) -> dict[str, Any]:
    """Mark a stuck/slow job CANCELLED so it stops blocking the Telegram queue.

    The active-job lock keys off TELEGRAM_SENT/READY/QUEUED/WAITING, so flipping
    a hung job to CANCELLED frees the next queued job to send. Jobs that already
    produced a usable result are left untouched.
    """
    settings = resolve_graydient_settings()
    record = _read_job_record(job_id, settings)
    status = str(record.get("status") or "").upper()
    assets = record.get("assets") if isinstance(record.get("assets"), list) else []
    has_assets = any(isinstance(a, dict) and a.get("path") and not a.get("error") for a in assets)
    if status in {"TELEGRAM_COMPLETE", "IMPORTED"} or has_assets:
        return record
    record["status"] = "CANCELLED"
    record["warning"] = "Cancelled — the next queued image can start now."
    record.pop("telegram_queue", None)
    return _write_job_record(record, settings)


def refresh_pirate_job(job_id: str) -> dict[str, Any]:
    settings = resolve_graydient_settings()
    record = _read_job_record(job_id, settings)
    if str(record.get("status") or "").startswith("TELEGRAM"):
        return _sanitize_response(record)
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
    expression_key: str | None = None,
    expression_variant_of: str | None = None,
    talk_variant: bool = False,
    asset_index: int = 0,
    prefer_best: bool = True,
    allow_preview: bool = False,
) -> dict[str, Any]:
    normalized_character_id = _normalize_character_id(character_id)
    record = _read_job_record(job_id)
    assets = record.get("assets") if isinstance(record.get("assets"), list) else []
    usable_assets = [
        _pirate_asset_with_quality(asset)
        for asset in assets
        if isinstance(asset, dict) and asset.get("path") and not asset.get("error")
    ]
    if not usable_assets:
        raise RuntimeError("Pirate Diffusion job has no completed local image output yet. Refresh again after it finishes.")
    selectable_assets = sorted(usable_assets, key=_pirate_asset_import_rank) if prefer_best else usable_assets
    selected = selectable_assets[min(max(asset_index, 0), len(selectable_assets) - 1)]
    if str(selected.get("quality_status") or "").lower() == "preview" and not allow_preview:
        raise RuntimeError("Pirate result is preview quality. Use Download, HighDef, or SUPIR before importing.")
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
        "expression_key": expression_key,
        "expression_variant_of": expression_variant_of,
        "talk_variant": bool(talk_variant),
    }
    saved = _save_asset_record(record_asset)
    record["imported_asset_id"] = saved["id"]
    _write_job_record(record)
    return saved
