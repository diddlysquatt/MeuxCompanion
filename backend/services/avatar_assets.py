import json
import os
import hashlib
import re
import shutil
import threading
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlparse

import requests
from PIL import Image, ImageStat

from backend.services.config import ROOT_DIR, load_config, mutate_config
from backend.services.comfy_workflows import workflow_profile_summary
from backend.services.runpod_image import runpod_status

VALID_SLOTS = {"top", "bottom", "shoes", "extras", "fullbody"}
KNOWN_CATEGORY_TAGS = {"canonical", "casual", "office", "teasing", "soft", "bedroom", "lingerie", "beach"}
IMAGE_FILE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
NSFW_NEGATIVE_PROMPTS = {
    "flux": "low quality, deformed hands, extra limbs, bad anatomy, censored, mosaic, childlike proportions, overexposed skin",
    "ideogram": "low quality, censored, mosaic, watermark, text overlay, bad anatomy, malformed fingers",
    "recraft": "low quality, malformed anatomy, censored, mosaic, over-smoothed skin, extra limbs",
    "default": "low quality, deformed hands, extra limbs, bad anatomy, censored, mosaic",
}
NSFW_PROMPT_SUFFIX = "mature 18+ content, tasteful adult artistic shot, anatomically coherent"
LORA_ACCEPTING_MODELS = {"fal-ai/flux-lora", "fal-ai/flux-2/lora", "fal-ai/lora"}
BROKEN_IMAGE_MAX_MEAN_LUMINANCE = 1.0
_AVATAR_METADATA_WRITE_LOCK = threading.Lock()
_OUTFIT_CONFIG_WRITE_LOCK = threading.Lock()
PORTRAIT_EXPRESSION_PRESETS = {
    "neutral": {"label": "Neutral", "group": "foundation", "sensual": False, "prompt": "neutral expression, relaxed face, direct gaze"},
    "soft_smile": {"label": "Soft Smile", "group": "foundation", "sensual": False, "prompt": "soft smile, warm eyes, gentle expression"},
    "happy": {"label": "Happy", "group": "spark", "sensual": False, "prompt": "bright happy smile, cheerful energy"},
    "laugh": {"label": "Laugh", "group": "spark", "sensual": False, "prompt": "light laugh, delighted expression, joyful face"},
    "playful": {"label": "Playful", "group": "spark", "sensual": True, "prompt": "playful grin, lively eyes, mischievous energy"},
    "teasing": {"label": "Teasing", "group": "after_dark", "sensual": True, "prompt": "teasing smile, knowing look, playful flirtiness"},
    "smirk": {"label": "Smirk", "group": "after_dark", "sensual": True, "prompt": "subtle smirk, confident mouth, amused expression"},
    "blush": {"label": "Blush", "group": "after_dark", "sensual": True, "prompt": "very subtle natural blush/cheek warmth, shy smile, warm adult expression, no heavy red blush"},
    "flirty": {"label": "Flirty", "group": "after_dark", "sensual": True, "prompt": "flirty gaze, inviting smile, magnetic adult charm"},
    "sultry": {"label": "Sultry", "group": "after_dark", "sensual": True, "prompt": "sultry half-lidded eyes, poised allure, composed after-dark confidence"},
    "dreamy": {"label": "Dreamy", "group": "after_dark", "sensual": True, "prompt": "dreamy gaze, soft focus eyes, romantic late-night expression"},
    "shy": {"label": "Shy", "group": "soft_heat", "sensual": True, "prompt": "shy expression, soft eyes, hesitant smile, warm chemistry"},
    "wink": {"label": "Wink", "group": "spark", "sensual": True, "prompt": "playful wink, mischievous smile, flirty ease"},
    "surprised": {"label": "Surprised", "group": "story", "sensual": False, "prompt": "surprised eyes, raised brows, startled expression"},
    "excited": {"label": "Excited", "group": "spark", "sensual": False, "prompt": "excited eyes, eager smile, animated energy"},
    "curious": {"label": "Curious", "group": "story", "sensual": False, "prompt": "curious expression, inquisitive eyes, slight head tilt"},
    "thinking": {"label": "Thinking", "group": "story", "sensual": False, "prompt": "thinking expression, reflective eyes, thoughtful face"},
    "focused": {"label": "Focused", "group": "story", "sensual": False, "prompt": "focused expression, attentive eyes, composed face"},
    "serious": {"label": "Serious", "group": "story", "sensual": False, "prompt": "serious expression, steady gaze, calm mouth"},
    "tender": {"label": "Tender", "group": "soft_heat", "sensual": True, "prompt": "tender eyes, affectionate expression, gentle intimate warmth"},
    "reassuring": {"label": "Reassuring", "group": "foundation", "sensual": False, "prompt": "reassuring smile, calm confidence, comforting eyes"},
    "proud": {"label": "Proud", "group": "story", "sensual": False, "prompt": "proud smile, self-assured posture, bright eyes"},
    "mischievous": {"label": "Mischievous", "group": "spark", "sensual": True, "prompt": "mischievous grin, troublemaker sparkle, sly expression"},
    "sleepy": {"label": "Sleepy", "group": "soft_heat", "sensual": True, "prompt": "sleepy eyes, lazy expression, soft relaxed face, just-before-bed closeness"},
    "pouting": {"label": "Pouting", "group": "spark", "sensual": False, "prompt": "cute pout, slightly puffed cheeks, playful annoyance"},
    "concerned": {"label": "Concerned", "group": "story", "sensual": False, "prompt": "concerned eyes, sympathetic expression, soft worry"},
    "longing": {"label": "Longing", "group": "after_dark", "sensual": True, "prompt": "longing gaze, emotional softness, intimate adult expression"},
    "skeptical": {"label": "Skeptical", "group": "story", "sensual": False, "prompt": "skeptical look, one brow slightly raised, doubtful expression"},
    "relieved": {"label": "Relieved", "group": "foundation", "sensual": False, "prompt": "relieved smile, softened features, exhale of comfort"},
    "talking": {"label": "Talking", "group": "foundation", "sensual": False, "prompt": "speaking expression, lips parted mid-sentence, conversational face"},
}
PORTRAIT_EXPRESSION_KEYS = list(PORTRAIT_EXPRESSION_PRESETS.keys())
LOOK_PACK_REQUIRED_EXPRESSIONS = (
    "neutral",
    "soft_smile",
    "happy",
    "playful",
    "teasing",
    "flirty",
    "sultry",
    "tender",
    "curious",
    "talking",
)
EXPRESSION_ALIAS_MAP = {
    "soft": "soft_smile",
    "innocent": "soft_smile",
    "sweet": "soft_smile",
    "warm": "tender",
    "affectionate": "tender",
    "romantic": "tender",
    "embarrassed": "blush",
    "smile": "soft_smile",
    "smiling": "soft_smile",
    "smirking": "smirk",
    "smug": "smirk",
    "bossy": "smirk",
    "dominant": "smirk",
    "commanding": "smirk",
    "seductive": "sultry",
    "sensual": "sultry",
    "hungry": "sultry",
    "bedroom_eyes": "sultry",
    "inviting": "flirty",
    "naughty": "teasing",
    "teasy": "teasing",
    "coy": "shy",
    "bashful": "shy",
    "doe_eyed": "dreamy",
    "doe-eyed": "dreamy",
    "yearning": "longing",
    "adoring": "longing",
    "needy": "longing",
    "pout": "pouting",
    "pouty": "pouting",
    "confident": "proud",
    "bratty": "mischievous",
    "cheeky": "mischievous",
    "devoted": "longing",
    "comforting": "reassuring",
    "mouth_open": "talking",
}
SENSUAL_EXPRESSION_KEYS = {
    key for key, value in PORTRAIT_EXPRESSION_PRESETS.items() if value.get("sensual")
}


class FalRefusalError(RuntimeError):
    def __init__(self, reason: str = "model_refused", detail: str | None = None):
        super().__init__(detail or reason)
        self.reason = reason
        self.detail = detail or reason


def _normalize_character_id(character_id: str | None) -> str:
    normalized = str(character_id or "lilly").strip().lower().replace(" ", "_")
    normalized = "".join(ch for ch in normalized if ch.isalnum() or ch in {"_", "-"})
    return normalized or "lilly"


def _normalize_slot(slot: str | None, tags: list[str] | None = None) -> str:
    if slot and slot in VALID_SLOTS:
        return slot

    normalized_tags = {str(tag).strip().lower() for tag in tags or [] if str(tag).strip()}
    if normalized_tags & {"top", "shirt", "blouse", "bra", "jacket", "sweater"}:
        return "top"
    if normalized_tags & {"bottom", "pants", "jeans", "skirt", "shorts"}:
        return "bottom"
    if normalized_tags & {"shoes", "heels", "boots", "sneakers"}:
        return "shoes"
    if normalized_tags & {"extras", "jewelry", "glasses", "gloves", "stockings"}:
        return "extras"
    return "fullbody"


def _normalize_expression_key(expression_key: str | None) -> str | None:
    if not expression_key:
        return None
    normalized = str(expression_key).strip().lower().replace("-", "_").replace(" ", "_")
    normalized = EXPRESSION_ALIAS_MAP.get(normalized, normalized)
    if normalized in PORTRAIT_EXPRESSION_PRESETS:
        return normalized
    return None


def _resolve_asset_base_dir() -> Path:
    config = load_config()
    asset_dir = config.get("avatar", {}).get("asset_dir", "data/avatar_assets/lilly")
    configured_root = Path(__file__).parent.parent.parent / asset_dir
    if configured_root.name.lower() == "lilly":
        configured_root = configured_root.parent
    configured_root.mkdir(parents=True, exist_ok=True)
    return configured_root


def _asset_root(character_id: str = "lilly") -> Path:
    root = _resolve_asset_base_dir() / _normalize_character_id(character_id)
    root.mkdir(parents=True, exist_ok=True)
    return root


def delete_avatar_assets_for_character(character_id: str) -> bool:
    normalized_character_id = _normalize_character_id(character_id)
    if normalized_character_id == "lilly":
        return False

    deleted = False
    root = _resolve_asset_base_dir() / normalized_character_id
    if root.exists():
        shutil.rmtree(root, ignore_errors=True)
        deleted = True

    with _OUTFIT_CONFIG_WRITE_LOCK:
        def remove_character_outfits(config: dict) -> bool:
            outfits = config.get("outfits", [])
            if not isinstance(outfits, list):
                return False
            kept = [
                record
                for record in outfits
                if not isinstance(record, dict)
                or _normalize_character_id(record.get("character_id")) != normalized_character_id
            ]
            if len(kept) == len(outfits):
                return False
            config["outfits"] = kept
            return True

        deleted = mutate_config(remove_character_outfits) or deleted
    return deleted


def _get_fal_key() -> str | None:
    config = load_config()
    avatar = config.get("avatar", {})
    return (
        os.getenv("FAL_KEY")
        or os.getenv("FAL_API_KEY")
        or avatar.get("api_key")
        or avatar.get("fal_api_key")
        or os.getenv("LILLY_FAL_API_KEY")
    )


def _download_image(url: str, asset_id: str, character_id: str) -> Path:
    response = requests.get(url, timeout=60)
    response.raise_for_status()
    suffix = Path(urlparse(url).path).suffix or ".jpg"
    file_path = _asset_root(character_id) / f"{asset_id}{suffix}"
    file_path.write_bytes(response.content)
    return file_path


def _metadata_path(asset_id: str, character_id: str) -> Path:
    return _asset_root(character_id) / f"{asset_id}.json"


def _atomic_write_json(path: Path, data: dict | list) -> None:
    payload = json.dumps(data, indent=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    last_error: PermissionError | None = None
    for attempt in range(5):
        tmp_path.write_text(payload, encoding="utf-8")
        try:
            tmp_path.replace(path)
            return
        except PermissionError as exc:
            last_error = exc
            time.sleep(0.05 * (attempt + 1))

    try:
        path.write_text(payload, encoding="utf-8")
    except PermissionError:
        if last_error:
            raise last_error
        raise
    finally:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass


def _write_metadata_record(record: dict) -> None:
    normalized = _normalize_record(record)
    with _AVATAR_METADATA_WRITE_LOCK:
        _atomic_write_json(_metadata_path(normalized["id"], normalized["character_id"]), normalized)


def _record_needs_validation_cache(record: dict) -> bool:
    local_path = str(record.get("local_path") or "").strip()
    if not local_path or not Path(local_path).exists():
        return False
    return not {"image_usable", "image_status", "image_mean_luminance"}.issubset(record.keys())


def _cache_normalized_metadata(metadata_file: Path, normalized: dict) -> None:
    with _AVATAR_METADATA_WRITE_LOCK:
        _atomic_write_json(metadata_file, normalized)


def _find_metadata_path(asset_id: str, character_id: str | None = None) -> Path | None:
    if character_id:
        path = _metadata_path(asset_id, character_id)
        return path if path.exists() else None

    for path in _resolve_asset_base_dir().glob(f"*/{asset_id}.json"):
        if path.exists():
            return path
    return None


def _find_orphan_image_path(asset_id: str, character_id: str | None = None) -> Path | None:
    roots = [_asset_root(character_id)] if character_id else [path for path in _resolve_asset_base_dir().glob("*") if path.is_dir()]
    for root in roots:
        for suffix in IMAGE_FILE_SUFFIXES:
            candidate = root / f"{asset_id}{suffix}"
            if candidate.exists():
                return candidate
    return None


def _is_within_path(path: Path, root: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except ValueError:
        return False


def _orphan_image_record(image_file: Path, character_id: str) -> dict:
    normalized_character_id = _normalize_character_id(character_id)
    try:
        timestamp = datetime.fromtimestamp(image_file.stat().st_mtime, UTC).isoformat()
    except OSError:
        timestamp = _utc_now_iso()
    label = image_file.stem.replace("_", " ").replace("-", " ").strip() or "folder image"
    return _normalize_record(
        {
            "id": image_file.stem,
            "character_id": normalized_character_id,
            "slot": "fullbody",
            "kind": "folder",
            "provider": "local-folder",
            "model": "local-folder",
            "prompt": label,
            "tags": ["folder", "portrait"],
            "category": "casual",
            "is_primary": False,
            "source_url": "",
            "local_url": f"/generated/avatar/{normalized_character_id}/{image_file.name}",
            "local_path": str(image_file),
            "width": None,
            "height": None,
            "seed": None,
            "parent_asset_id": None,
            "metadata_missing": True,
            "created_at": timestamp,
            "updated_at": timestamp,
        }
    )


def _infer_category(tags: list[str] | None) -> str:
    normalized = {str(tag).strip().lower() for tag in tags or [] if str(tag).strip()}
    for category in ("canonical", "casual", "office", "teasing", "soft", "bedroom", "lingerie", "beach"):
        if category in normalized:
            return category
    if "default" in normalized or "portrait" in normalized:
        return "canonical"
    return "casual"


def _validate_asset_image(local_path: str | None) -> dict:
    if not local_path:
        return {
            "image_usable": False,
            "image_status": "missing",
            "image_mean_luminance": None,
        }

    path = Path(local_path)
    if not path.exists():
        return {
            "image_usable": False,
            "image_status": "missing",
            "image_mean_luminance": None,
        }

    try:
        with Image.open(path) as opened:
            image = opened.convert("RGB")
            stat = ImageStat.Stat(image)
            mean_luminance = sum(stat.mean) / len(stat.mean)
            extrema = image.getextrema()
    except Exception:
        return {
            "image_usable": False,
            "image_status": "corrupt",
            "image_mean_luminance": None,
        }

    is_uniform_black = all(channel_min == 0 and channel_max == 0 for channel_min, channel_max in extrema)
    if is_uniform_black and mean_luminance <= BROKEN_IMAGE_MAX_MEAN_LUMINANCE:
        return {
            "image_usable": False,
            "image_status": "all_black",
            "image_mean_luminance": round(mean_luminance, 4),
        }

    return {
        "image_usable": True,
        "image_status": "ok",
        "image_mean_luminance": round(mean_luminance, 4),
    }


def _normalize_visual_tags(
    tags: list[str] | None,
    *,
    category: str,
    slot: str,
    expression_key: str | None,
    talk_variant: bool,
) -> list[str]:
    normalized_tags: list[str] = []
    category = str(category or "canonical").strip().lower() or "canonical"
    slot = str(slot or "fullbody").strip().lower() or "fullbody"

    def push(tag: str | None) -> None:
        cleaned = str(tag or "").strip().lower()
        if not cleaned or cleaned in normalized_tags:
            return
        normalized_tags.append(cleaned)

    push(category)
    if slot != "fullbody":
        push(slot)
    if expression_key:
        push(expression_key.replace("_", " "))
    if talk_variant:
        push("talking")

    for tag in tags or []:
        cleaned = str(tag).strip().lower()
        if not cleaned:
            continue
        if cleaned in KNOWN_CATEGORY_TAGS and cleaned != category:
            continue
        if category != "canonical" and cleaned in {"default", "canonical"}:
            continue
        if cleaned == slot and slot != "fullbody":
            continue
        if expression_key and cleaned in {expression_key, expression_key.replace("_", " ")}:
            continue
        if talk_variant and cleaned == "talk":
            continue
        push(cleaned)

    if "portrait" not in normalized_tags:
        push("portrait")

    return normalized_tags


def _normalize_record(record: dict) -> dict:
    tags = [str(tag).strip() for tag in record.get("tags", []) if str(tag).strip()]
    normalized = {**record}
    normalized["category"] = record.get("category") or _infer_category(tags)
    normalized["is_primary"] = bool(record.get("is_primary"))
    normalized["hidden"] = bool(record.get("hidden"))
    normalized["repair_dismissed"] = bool(record.get("repair_dismissed"))
    normalized["character_id"] = _normalize_character_id(record.get("character_id"))
    normalized["slot"] = _normalize_slot(record.get("slot"), tags)
    normalized["expression_key"] = _normalize_expression_key(record.get("expression_key"))
    normalized["expression_variant_of"] = (
        str(record.get("expression_variant_of")).strip() if record.get("expression_variant_of") else None
    )
    normalized["talk_variant"] = bool(record.get("talk_variant"))
    normalized["tags"] = _normalize_visual_tags(
        tags,
        category=normalized["category"],
        slot=normalized["slot"],
        expression_key=normalized["expression_key"],
        talk_variant=normalized["talk_variant"],
    )
    normalized["expression_variants"] = {
        str(key): str(value)
        for key, value in (record.get("expression_variants") or {}).items()
        if str(key).strip() and str(value).strip()
    }
    normalized["talk_variants"] = {
        str(key): str(value)
        for key, value in (record.get("talk_variants") or {}).items()
        if str(key).strip() and str(value).strip()
    }
    local_path = str(record.get("local_path") or "").strip()
    if local_path:
        filename = Path(local_path).name
        normalized["local_url"] = f"/generated/avatar/{normalized['character_id']}/{filename}"
    cached_validation_keys = {"image_usable", "image_status", "image_mean_luminance"}
    if local_path and cached_validation_keys.issubset(record.keys()) and Path(local_path).exists():
        normalized.update(
            {
                "image_usable": bool(record.get("image_usable")),
                "image_status": record.get("image_status"),
                "image_mean_luminance": record.get("image_mean_luminance"),
            }
        )
    else:
        normalized.update(_validate_asset_image(local_path))
    return normalized


def list_avatar_assets(character_id: str = "lilly") -> list[dict]:
    assets: list[dict] = []
    normalized_character_id = _normalize_character_id(character_id)
    root = _asset_root(normalized_character_id)
    for metadata_file in sorted(root.glob("*.json"), reverse=True):
        try:
            record = json.loads(metadata_file.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        normalized = _normalize_record(record)
        if _record_needs_validation_cache(record):
            _cache_normalized_metadata(metadata_file, normalized)
        assets.append(normalized)

    known_ids = {asset["id"] for asset in assets}
    known_local_paths = {
        str(Path(str(asset.get("local_path") or "")).resolve())
        for asset in assets
        if str(asset.get("local_path") or "").strip()
    }
    for image_file in sorted(root.iterdir(), key=lambda path: path.stat().st_mtime if path.exists() else 0, reverse=True):
        if not image_file.is_file() or image_file.suffix.lower() not in IMAGE_FILE_SUFFIXES:
            continue
        if image_file.stem in known_ids or str(image_file.resolve()) in known_local_paths:
            continue
        assets.append(_orphan_image_record(image_file, normalized_character_id))

    by_id = {asset["id"]: asset for asset in assets}
    for asset in assets:
        asset["expression_variants"] = {}
        asset["talk_variants"] = {}

    for asset in assets:
        parent_id = asset.get("expression_variant_of")
        expression_key = asset.get("expression_key")
        if not parent_id or not expression_key or not asset.get("image_usable", True):
            continue
        parent = by_id.get(parent_id)
        if not parent:
            continue
        target_map = parent["talk_variants"] if asset.get("talk_variant") else parent["expression_variants"]
        target_map[expression_key] = asset["id"]

    usable_assets = [asset for asset in assets if asset.get("image_usable", True) and not asset.get("hidden")]
    primary_candidates = usable_assets or assets

    if primary_candidates and not any(item.get("is_primary") for item in primary_candidates):
        for asset in primary_candidates:
            if asset.get("category") == "canonical":
                asset["is_primary"] = True
                break
        else:
            primary_candidates[0]["is_primary"] = True

    assets.sort(
        key=lambda item: (
            0 if item.get("image_usable", True) else 1,
            0 if not item.get("hidden") else 1,
            0 if item.get("is_primary") else 1,
            0 if item.get("category") == "canonical" else 1,
            item.get("id", ""),
        )
    )
    return assets


def _save_asset_record(record: dict) -> dict:
    normalized = _normalize_record(record)
    character_id = normalized["character_id"]
    if normalized.get("is_primary"):
        for other in list_avatar_assets(character_id):
            if other["id"] == normalized["id"]:
                continue
            other["is_primary"] = False
            _write_metadata_record(other)
    _write_metadata_record(normalized)
    return normalized


def _save_generated_asset_record(record: dict) -> dict:
    saved = _save_asset_record(record)
    if saved.get("image_usable", True):
        return saved
    saved["hidden"] = True
    _write_metadata_record(saved)
    status = saved.get("image_status") or "unusable"
    raise RuntimeError(f"Generated image failed validation: {status}. The broken asset was hidden for review.")


def get_avatar_asset(asset_id: str, character_id: str | None = None) -> dict | None:
    path = _find_metadata_path(asset_id, character_id)
    if not path:
        image_path = _find_orphan_image_path(asset_id, character_id)
        if not image_path:
            return None
        resolved_character_id = _normalize_character_id(character_id) if character_id else image_path.parent.name
        return _orphan_image_record(image_path, resolved_character_id)
    try:
        return _normalize_record(json.loads(path.read_text(encoding="utf-8")))
    except (json.JSONDecodeError, OSError):
        return None


def delete_avatar_asset(asset_id: str, character_id: str | None = None) -> bool:
    record = get_avatar_asset(asset_id, character_id=character_id)
    if not record:
        return False

    normalized_character_id = _normalize_character_id(record.get("character_id") or character_id)
    root = _asset_root(normalized_character_id)
    metadata_path = _find_metadata_path(asset_id, normalized_character_id)
    image_path = Path(str(record.get("local_path") or "")) if record.get("local_path") else None
    deleted = False

    with _AVATAR_METADATA_WRITE_LOCK:
        if metadata_path and _is_within_path(metadata_path, root) and metadata_path.exists():
            metadata_path.unlink()
            deleted = True
        if image_path and _is_within_path(image_path, root) and image_path.exists():
            image_path.unlink()
            deleted = True

    for child in list_avatar_assets(normalized_character_id):
        if child.get("expression_variant_of") != asset_id:
            continue
        child["expression_variant_of"] = None
        child["parent_asset_id"] = None
        _write_metadata_record(child)

    with _OUTFIT_CONFIG_WRITE_LOCK:
        def remove_asset_refs(config: dict) -> bool:
            changed = False
            next_outfits = []
            for current in config.get("outfits", []):
                normalized = _normalize_outfit_record(current)
                if normalized.get("character_id") != normalized_character_id:
                    next_outfits.append(normalized)
                    continue
                slots = dict(normalized.get("slots") or {})
                for slot, value in list(slots.items()):
                    if value == asset_id:
                        slots[slot] = None
                        changed = True
                expressions = {
                    key: value
                    for key, value in (normalized.get("expression_variants") or {}).items()
                    if value != asset_id
                }
                talks = {
                    key: value
                    for key, value in (normalized.get("talk_variants") or {}).items()
                    if value != asset_id
                }
                if len(expressions) != len(normalized.get("expression_variants") or {}):
                    changed = True
                if len(talks) != len(normalized.get("talk_variants") or {}):
                    changed = True
                if normalized.get("preview_asset_id") == asset_id:
                    normalized["preview_asset_id"] = None
                    changed = True
                if normalized.get("expression_base_asset_id") == asset_id:
                    normalized["expression_base_asset_id"] = None
                    changed = True
                normalized["slots"] = slots
                normalized["expression_variants"] = expressions
                normalized["talk_variants"] = talks
                normalized["updated_at"] = _utc_now_iso()
                next_outfits.append(normalized)
            if changed:
                config["outfits"] = next_outfits
            return changed

        deleted = mutate_config(remove_asset_refs) or deleted

    return deleted


def copy_avatar_asset_to_character(
    asset_id: str,
    *,
    source_character_id: str | None = None,
    target_character_id: str,
    make_primary: bool = True,
) -> dict:
    source = get_avatar_asset(asset_id, character_id=source_character_id)
    if not source:
        raise RuntimeError(f"Avatar asset not found: {asset_id}")
    if source.get("image_usable") is False:
        raise RuntimeError("Cannot use a broken image as a character base.")

    target_character = _normalize_character_id(target_character_id)
    source_path = Path(str(source.get("local_path") or ""))
    if not source_path.exists() or source_path.suffix.lower() not in IMAGE_FILE_SUFFIXES:
        raise RuntimeError("Selected base image is missing from the local library.")

    source_slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(source.get("id") or "photo")).strip("_")[:42] or "photo"
    copied_id = f"base_{source_slug}_{uuid.uuid4().hex[:8]}"
    copied_path = _asset_root(target_character) / f"{copied_id}{source_path.suffix.lower()}"
    shutil.copy2(source_path, copied_path)

    tags = [
        str(tag).strip()
        for tag in (source.get("tags") or [])
        if str(tag).strip().lower() not in {"expression", "talking", "folder"}
    ]
    if "portrait" not in {tag.lower() for tag in tags}:
        tags.append("portrait")
    category = str(source.get("category") or "canonical").strip() or "canonical"
    if category not in KNOWN_CATEGORY_TAGS:
        category = "canonical"
    if category not in {tag.lower() for tag in tags}:
        tags.insert(0, category)

    now = _utc_now_iso()
    return _save_asset_record(
        {
            "id": copied_id,
            "character_id": target_character,
            "kind": "base",
            "provider": "local-copy",
            "model": "local-copy",
            "prompt": source.get("prompt") or f"Base copied from {asset_id}",
            "tags": tags,
            "category": category,
            "slot": source.get("slot") or "fullbody",
            "is_primary": make_primary,
            "source_url": source.get("local_url") or source.get("source_url") or "",
            "local_path": str(copied_path),
            "width": source.get("width"),
            "height": source.get("height"),
            "seed": source.get("seed"),
            "parent_asset_id": None,
            "origin_character_id": _normalize_character_id(source.get("character_id") or source_character_id),
            "origin_asset_id": source.get("origin_asset_id") or source.get("id") or asset_id,
            "asset_role": "character_base_copy",
            "expression_key": None,
            "expression_variant_of": None,
            "talk_variant": False,
            "expression_variants": {},
            "talk_variants": {},
            "metadata_missing": False,
            "created_at": now,
            "updated_at": now,
        }
    )


def update_avatar_asset_meta(
    asset_id: str,
    *,
    character_id: str | None = None,
    category: str | None = None,
    is_primary: bool | None = None,
    slot: str | None = None,
    expression_key: str | None = None,
    expression_variant_of: str | None = None,
    talk_variant: bool | None = None,
    hidden: bool | None = None,
    repair_dismissed: bool | None = None,
) -> dict:
    record = get_avatar_asset(asset_id, character_id=character_id)
    if not record:
        raise RuntimeError(f"Avatar asset not found: {asset_id}")

    if category:
        record["category"] = category
    if slot:
        record["slot"] = _normalize_slot(slot, record.get("tags", []))
    if expression_key is not None:
        normalized_expression = _normalize_expression_key(expression_key)
        if expression_key and not normalized_expression:
            raise RuntimeError(f"Unsupported expression key: {expression_key}")
        record["expression_key"] = normalized_expression
    if expression_variant_of is not None:
        record["expression_variant_of"] = str(expression_variant_of).strip() if expression_variant_of else None
    if talk_variant is not None:
        record["talk_variant"] = bool(talk_variant)
    if hidden is not None:
        record["hidden"] = bool(hidden)
    if repair_dismissed is not None:
        record["repair_dismissed"] = bool(repair_dismissed)
    if is_primary is not None:
        record["is_primary"] = bool(is_primary)

    if is_primary:
        for other in list_avatar_assets(record["character_id"]):
            if other["id"] == asset_id:
                continue
            other["is_primary"] = False
            _write_metadata_record(other)

    return _save_generated_asset_record(record)


def assign_expression_slot(
    *,
    asset_id: str,
    character_id: str = "lilly",
    expression_base_asset_id: str,
    expression_key: str,
    talk_variant: bool = False,
) -> dict:
    normalized_character_id = _normalize_character_id(character_id)
    source = get_avatar_asset(asset_id, character_id=None)
    if not source:
        raise RuntimeError(f"Avatar asset not found: {asset_id}")
    source_character_id = _normalize_character_id(source.get("character_id"))
    if source_character_id != normalized_character_id:
        raise RuntimeError(f"Asset {asset_id} belongs to another character: {source_character_id}")
    if source.get("image_usable") is False:
        raise RuntimeError("Cannot assign a broken image to an expression slot.")
    if source.get("hidden"):
        raise RuntimeError("Cannot assign a hidden image to an expression slot. Restore it first.")

    base = get_avatar_asset(expression_base_asset_id, character_id=normalized_character_id)
    if not base:
        raise RuntimeError(f"Expression base asset not found: {expression_base_asset_id}")
    base_character_id = _normalize_character_id(base.get("character_id"))
    if base_character_id != normalized_character_id:
        raise RuntimeError(f"Expression base {expression_base_asset_id} belongs to another character: {base_character_id}")
    if base.get("image_usable") is False:
        raise RuntimeError("Cannot assign expressions to a broken base image.")
    if base.get("hidden"):
        raise RuntimeError("Cannot assign expressions to a hidden base image. Restore it first.")

    normalized_expression = _normalize_expression_key(expression_key)
    if not normalized_expression:
        raise RuntimeError(f"Unsupported expression key: {expression_key}")

    return update_avatar_asset_meta(
        asset_id,
        character_id=normalized_character_id,
        expression_key=normalized_expression,
        expression_variant_of=expression_base_asset_id,
        talk_variant=talk_variant,
    )


def list_portrait_expression_presets() -> list[dict]:
    return [
        {
            "id": key,
            "label": value["label"],
            "prompt": value["prompt"],
            "group": value.get("group", "foundation"),
            "sensual": bool(value.get("sensual")),
        }
        for key, value in PORTRAIT_EXPRESSION_PRESETS.items()
    ]


def _build_expression_edit_prompt(
    *,
    preset: dict,
    normalized_expression: str,
    talk_variant: bool,
    nsfw: bool,
    prompt_suffix: str | None,
) -> str:
    speaking_clause = (
        "natural slightly parted lips as if speaking quietly, no exaggerated mouth shape"
        if talk_variant
        else "mouth relaxed unless the expression itself implies a smile or pout"
    )
    sensual_clause = ""
    if preset.get("sensual"):
        sensual_clause = (
            " Keep the performance tastefully adult, mature, and polished with magnetic eye contact."
            if nsfw
            else " Keep the performance mature and polished with magnetic eye contact."
        )
    elif nsfw:
        sensual_clause = (
            " Keep the mood adult, intimate, and polished rather than juvenile or comedic."
        )
    extra_clause = f" {prompt_suffix.strip()}" if prompt_suffix and prompt_suffix.strip() else ""
    return (
        "Keep the exact same character, same hair, same face structure, same body proportions, same gender presentation, "
        "same outfit, same pose, same lighting, and same background as the reference image. "
        "Do not crop tighter than the reference; preserve the original half-body or full-body framing with torso, hands, outfit, and posture visible. "
        "Do not change age, body type, ethnicity, hairstyle, wardrobe, camera distance, gender presentation, or identity. "
        "Use natural expression intensity; avoid exaggerated blush, cartoon redness, makeup smears, or face-only closeups. "
        f"Only change the facial performance to {preset['prompt'] if normalized_expression != 'talking' else 'natural conversational expression'}, {speaking_clause}.{sensual_clause}{extra_clause}"
    )


def generate_expression_variant(
    *,
    base_asset_id: str,
    expression_key: str,
    character_id: str = "lilly",
    talk_variant: bool = False,
    nsfw: bool = False,
    prompt_suffix: str | None = None,
    base_model: str | None = None,
    loras: list[dict] | None = None,
) -> dict:
    normalized_expression = _normalize_expression_key(expression_key)
    if not normalized_expression:
        raise RuntimeError(f"Unsupported expression key: {expression_key}")

    source = get_avatar_asset(base_asset_id, character_id=character_id)
    if not source:
        raise RuntimeError(f"Avatar asset not found: {base_asset_id}")

    preset = PORTRAIT_EXPRESSION_PRESETS[normalized_expression]
    prompt = _build_expression_edit_prompt(
        preset=preset,
        normalized_expression=normalized_expression,
        talk_variant=talk_variant,
        nsfw=nsfw,
        prompt_suffix=prompt_suffix,
    )
    expression_tags = list(
        dict.fromkeys(
            [
                *(source.get("tags") or []),
                "expression",
                normalized_expression,
                *(["talk"] if talk_variant else []),
            ]
        )
    )
    generated = edit_avatar_asset(
        prompt=prompt,
        asset_id=base_asset_id,
        tags=expression_tags,
        character_id=character_id,
        slot=source.get("slot"),
        nsfw=nsfw,
        base_model=base_model,
        loras=loras,
    )
    generated["category"] = source.get("category")
    generated["slot"] = source.get("slot")
    generated["expression_key"] = normalized_expression
    generated["expression_variant_of"] = source["id"]
    generated["talk_variant"] = talk_variant
    generated["tags"] = expression_tags
    return _save_asset_record(generated)


def generate_expression_pack(
    *,
    base_asset_id: str,
    expression_keys: list[str] | None = None,
    character_id: str = "lilly",
    include_talk_variants: bool = False,
    nsfw: bool = False,
    prompt_suffix: str | None = None,
    base_model: str | None = None,
    loras: list[dict] | None = None,
) -> list[dict]:
    keys = expression_keys or PORTRAIT_EXPRESSION_KEYS
    generated_assets: list[dict] = []
    for raw_key in keys:
        normalized_key = _normalize_expression_key(raw_key)
        if not normalized_key:
            continue
        generated_assets.append(
            generate_expression_variant(
                base_asset_id=base_asset_id,
                expression_key=normalized_key,
                character_id=character_id,
                talk_variant=False,
                nsfw=nsfw,
                prompt_suffix=prompt_suffix,
                base_model=base_model,
                loras=loras,
            )
        )
        if include_talk_variants:
            generated_assets.append(
                generate_expression_variant(
                    base_asset_id=base_asset_id,
                    expression_key=normalized_key,
                    character_id=character_id,
                    talk_variant=True,
                    nsfw=nsfw,
                    prompt_suffix=prompt_suffix,
                    base_model=base_model,
                    loras=loras,
                )
            )
    return generated_assets


def _fal_text_looks_refused(text: str) -> bool:
    lowered = str(text or "").lower()
    return any(
        marker in lowered
        for marker in (
            "has_nsfw_concepts",
            "safety checker",
            "safety policy",
            "moderation",
            "policy",
            "refused",
            "not allowed",
            "content violation",
        )
    )


def _raise_if_fal_refused(result: dict, detail: str | None = None) -> None:
    if result.get("has_nsfw_concepts") is True:
        raise FalRefusalError(detail=detail or "fal response flagged has_nsfw_concepts")
    if isinstance(result.get("error"), str) and _fal_text_looks_refused(result["error"]):
        raise FalRefusalError(detail=result["error"])


def _summarize_fal_error_body(response: requests.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return response.text[:400]
    if isinstance(body, dict):
        detail = body.get("detail") or body.get("error") or body.get("message") or body
        return str(detail)[:400]
    return str(body)[:400]


def _normalize_loras(loras: list[dict] | None = None) -> list[dict]:
    normalized: list[dict] = []
    for item in loras or []:
        if not isinstance(item, dict):
            continue
        path = str(item.get("path") or "").strip()
        if not path:
            continue
        try:
            scale = float(item.get("scale", 1.0))
        except (TypeError, ValueError):
            scale = 1.0
        normalized.append({"path": path, "scale": scale})
    return normalized


def _normalize_lora_preset(item: dict) -> dict | None:
    if not isinstance(item, dict):
        return None
    path = str(item.get("path") or "").strip()
    preset_id = str(item.get("id") or path or uuid.uuid4().hex[:10]).strip()
    label = str(item.get("label") or Path(urlparse(path).path).name or "Custom LoRA").strip()
    try:
        default_scale = float(item.get("defaultScale", item.get("default_scale", item.get("scale", 1.0))))
    except (TypeError, ValueError):
        default_scale = 1.0
    trigger_words = item.get("triggerWords", item.get("trigger_words", []))
    if not isinstance(trigger_words, list):
        trigger_words = []
    normalized = {
        "id": preset_id,
        "label": label,
        "path": path,
        "defaultScale": default_scale,
        "source": str(item.get("source") or "user").strip() or "user",
        "blurb": str(item.get("blurb") or "").strip(),
    }
    category = str(item.get("category") or "").strip()
    model_family = str(item.get("modelFamily", item.get("model_family", "")) or "").strip()
    file_hash = str(item.get("hash") or "").strip()
    installed = item.get("installed")
    if category:
        normalized["category"] = category
    if model_family:
        normalized["modelFamily"] = model_family
    if trigger_words:
        normalized["triggerWords"] = [str(word).strip() for word in trigger_words if str(word).strip()]
    if file_hash:
        normalized["hash"] = file_hash
    if installed is not None:
        normalized["installed"] = bool(installed)
    return normalized


def _normalize_lora_selection_item(item: dict) -> dict | None:
    if not isinstance(item, dict):
        return None
    path = str(item.get("path") or "").strip()
    if not path:
        return None
    try:
        scale = float(item.get("scale", 1.0))
    except (TypeError, ValueError):
        scale = 1.0
    trigger_words = item.get("triggerWords", item.get("trigger_words", []))
    if not isinstance(trigger_words, list):
        trigger_words = []
    normalized = {
        "id": str(item.get("id") or path).strip(),
        "label": str(item.get("label") or Path(urlparse(path).path).name or "Custom LoRA").strip(),
        "path": path,
        "scale": scale,
    }
    category = str(item.get("category") or "").strip()
    model_family = str(item.get("modelFamily", item.get("model_family", "")) or "").strip()
    file_hash = str(item.get("hash") or "").strip()
    installed = item.get("installed")
    if category:
        normalized["category"] = category
    if model_family:
        normalized["modelFamily"] = model_family
    if trigger_words:
        normalized["triggerWords"] = [str(word).strip() for word in trigger_words if str(word).strip()]
    if file_hash:
        normalized["hash"] = file_hash
    if installed is not None:
        normalized["installed"] = bool(installed)
    return normalized


def get_lora_library() -> dict:
    avatar = load_config().get("avatar", {})
    library = [
        normalized
        for item in avatar.get("lora_library", [])
        if (normalized := _normalize_lora_preset(item))
    ]
    selection = [
        normalized
        for item in avatar.get("lora_selection", [])
        if (normalized := _normalize_lora_selection_item(item))
    ]
    return {"library": library, "selection": selection}


def save_lora_library(library: list[dict] | None = None, selection: list[dict] | None = None) -> dict:
    def apply_lora_update(config: dict) -> None:
        avatar = config.setdefault("avatar", {})
        if library is not None:
            avatar["lora_library"] = [
                normalized
                for item in library
                if (normalized := _normalize_lora_preset(item))
            ]
        if selection is not None:
            avatar["lora_selection"] = [
                normalized
                for item in selection
                if (normalized := _normalize_lora_selection_item(item))
            ]

    mutate_config(apply_lora_update)
    return get_lora_library()


def import_local_lora_file(
    *,
    source_path: str,
    label: str | None = None,
    scale: float = 0.85,
    category: str = "custom",
    model_family: str = "unknown",
    add_to_stack: bool = True,
) -> dict:
    source = Path(source_path).expanduser()
    if not source.exists() or not source.is_file():
        raise FileNotFoundError(f"LoRA file not found: {source_path}")
    if source.suffix.lower() != ".safetensors":
        raise ValueError("Local LoRA import only accepts .safetensors files.")

    lora_dir = ROOT_DIR / "data" / "loras"
    lora_dir.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    target_name = f"{digest[:12]}_{re.sub(r'[^a-zA-Z0-9_.-]+', '_', source.name)}"
    target = lora_dir / target_name
    if not target.exists():
        shutil.copy2(source, target)

    display_label = (label or source.stem).strip() or source.stem
    try:
        normalized_scale = float(scale)
    except (TypeError, ValueError):
        normalized_scale = 0.85
    preset = {
        "id": f"local_{digest[:16]}",
        "label": display_label,
        "path": str(target),
        "defaultScale": normalized_scale,
        "source": "local file",
        "blurb": f"Imported from {source.name}.",
        "category": category or "custom",
        "modelFamily": model_family or "unknown",
        "hash": digest,
        "installed": True,
    }
    selection_item = {
        "id": preset["id"],
        "label": display_label,
        "path": str(target),
        "scale": normalized_scale,
        "category": preset["category"],
        "modelFamily": preset["modelFamily"],
        "hash": digest,
        "installed": True,
    }

    current = get_lora_library()
    library = [item for item in current.get("library", []) if item.get("id") != preset["id"]]
    library.append(preset)
    selection = current.get("selection", [])
    if add_to_stack and not any(item.get("id") == selection_item["id"] for item in selection):
        selection.append(selection_item)
    saved = save_lora_library(library=library, selection=selection)
    return {"preset": preset, "selection_item": selection_item if add_to_stack else None, **saved}


def _model_accepts_loras(model_id: str) -> bool:
    cleaned_model_id = str(model_id or "").strip()
    return cleaned_model_id in LORA_ACCEPTING_MODELS or "lora" in cleaned_model_id.lower()


def _is_gpt_image_2_model(model_id: str) -> bool:
    return "gpt-image-2" in str(model_id or "").strip().lower()


def _normalize_gpt_image_2_payload(model_payload: dict, *, edit_mode: bool) -> dict:
    normalized = dict(model_payload)
    normalized.pop("negative_prompt", None)
    normalized.pop("safety_tolerance", None)
    normalized.pop("enable_safety_checker", None)
    normalized.pop("loras", None)
    normalized.setdefault("quality", "low")
    normalized.setdefault("num_images", 1)
    normalized.setdefault("output_format", "png")
    if edit_mode:
        image_urls = normalized.get("image_urls")
        image_url = normalized.pop("image_url", None)
        if not image_urls and image_url:
            normalized["image_urls"] = [image_url]
        normalized.setdefault("image_size", "auto")
    else:
        reference_urls = normalized.pop("reference_image_urls", None)
        if reference_urls:
            normalized["image_urls"] = reference_urls
            normalized.setdefault("image_size", "auto")
        else:
            normalized.setdefault("image_size", "portrait_4_3")
        normalized.pop("aspect_ratio", None)
        normalized.pop("style", None)
        normalized.pop("expand_prompt", None)
    return normalized


def _payload_for_model(model_id: str, payload: dict, loras: list[dict] | None = None) -> dict:
    model_payload = dict(payload)
    if _is_gpt_image_2_model(model_id):
        lowered_model_id = str(model_id or "").lower()
        return _normalize_gpt_image_2_payload(
            model_payload,
            edit_mode="/edit" in lowered_model_id or "/image-to-image" in lowered_model_id,
        )
    normalized_loras = _normalize_loras(loras)
    if model_id == "fal-ai/lora":
        model_payload.setdefault("model_name", "stabilityai/stable-diffusion-xl-base-1.0")
    if normalized_loras and _model_accepts_loras(model_id):
        model_payload["loras"] = normalized_loras
    else:
        model_payload.pop("loras", None)
    if "negative_prompt" in model_payload and _model_accepts_loras(model_id):
        avatar = load_config().get("avatar", {})
        model_payload["enable_safety_checker"] = bool(avatar.get("nsfw_enable_safety_checker", False))
    else:
        model_payload.pop("enable_safety_checker", None)
    return model_payload


def _is_runpod_model(model_id: str | None) -> bool:
    return str(model_id or "").strip().startswith("runpod:")


def _is_graydient_model(model_id: str | None) -> bool:
    cleaned = str(model_id or "").strip().lower()
    return cleaned.startswith("graydient:") or cleaned.startswith("pirate:")


def _runpod_workflow_id_from_model(model_id: str | None) -> str:
    cleaned = str(model_id or "").strip()
    return cleaned.replace("runpod:", "", 1).strip() if cleaned.startswith("runpod:") else ""


def _route_lora_entries(loras: list[dict] | None, *, model_id: str, supports_loras: bool | None = None) -> tuple[list[dict], list[dict]]:
    sent: list[dict] = []
    ignored: list[dict] = []
    lora_supported = _model_accepts_loras(model_id) if supports_loras is None else supports_loras
    for index, item in enumerate(loras or []):
        if not isinstance(item, dict):
            ignored.append({"id": f"lora_{index}", "label": "LoRA", "reason": "invalid_lora"})
            continue
        path = str(item.get("path") or "").strip()
        label = str(item.get("label") or item.get("id") or Path(urlparse(path).path).name or f"LoRA {index + 1}").strip()
        try:
            scale = float(item.get("scale", 1.0))
        except (TypeError, ValueError):
            scale = 1.0
        summary = {
            "id": str(item.get("id") or path or f"lora_{index}").strip(),
            "label": label or f"LoRA {index + 1}",
            "scale": scale,
            "path_present": bool(path),
            "source": "remote" if path.lower().startswith(("http://", "https://")) else "local" if path else "missing",
        }
        if not path:
            ignored.append({**summary, "reason": "missing_path"})
        elif not lora_supported:
            ignored.append({**summary, "reason": "endpoint_unsupported"})
        else:
            sent.append(summary)
    return sent, ignored


def _route_reference_summary(asset_id: str | None, character_id: str | None) -> tuple[dict | None, list[str]]:
    if not asset_id:
        return None, []
    asset = get_avatar_asset(asset_id, character_id=character_id)
    if not asset:
        return None, ["missing_reference_image"]
    warnings: list[str] = []
    if asset.get("image_usable") is False:
        warnings.append("reference_image_broken")
    if asset.get("hidden"):
        warnings.append("reference_image_hidden")
    return (
        {
            "asset_id": asset.get("id"),
            "character_id": asset.get("character_id"),
            "category": asset.get("category"),
            "slot": asset.get("slot"),
            "image_status": asset.get("image_status"),
            "image_usable": bool(asset.get("image_usable", True)),
            "hidden": bool(asset.get("hidden")),
            "asset_role": asset.get("asset_role"),
            "origin_character_id": asset.get("origin_character_id"),
            "origin_asset_id": asset.get("origin_asset_id"),
        },
        warnings,
    )


def resolve_generation_route(
    *,
    job_type: str,
    character_id: str = "lilly",
    nsfw: bool = False,
    base_model: str | None = None,
    input_asset_id: str | None = None,
    loras: list[dict] | None = None,
    destination: str | None = None,
) -> dict:
    """Return the sanitized route snapshot the UI should trust for a generation job."""

    normalized_job_type = str(job_type or "new_base").strip() or "new_base"
    normalized_character_id = _normalize_character_id(character_id)
    avatar = load_config().get("avatar", {})
    default_model, edit_model, fallback_models, _safety_tolerance = _resolve_avatar_models(nsfw=nsfw)
    is_base_job = normalized_job_type in {"new_base", "base", "generate_base"}
    configured_model = default_model if is_base_job else edit_model
    model_id = str(base_model or configured_model).strip() or configured_model
    runpod_workflow_id = _runpod_workflow_id_from_model(model_id)
    is_runpod_route = bool(runpod_workflow_id)
    is_graydient_route = _is_graydient_model(model_id)
    if is_runpod_route:
        provider = "runpod"
    elif is_graydient_route:
        provider = "graydient"
    elif model_id.startswith(("fal-ai/", "openai/")):
        provider = "fal"
    else:
        provider = str(avatar.get("provider", "fal") or "fal").strip() or "fal"
    runpod_profile: dict | None = None
    runpod_ready = False
    if is_runpod_route:
        try:
            runpod_profile = workflow_profile_summary(runpod_workflow_id)
        except Exception:
            runpod_profile = None
        try:
            runpod_ready = bool(runpod_status().get("configured"))
        except Exception:
            runpod_ready = False

    lora_supported = False if is_graydient_route else bool(runpod_profile.get("supports_loras")) if runpod_profile else _model_accepts_loras(model_id)
    sent_loras, ignored_loras = _route_lora_entries(loras, model_id=model_id, supports_loras=lora_supported)
    reference_image, reference_warnings = _route_reference_summary(input_asset_id, normalized_character_id)
    graydient = load_config().get("graydient", {})
    graydient_key = (
        os.getenv("GRAYDIENT_API_TOKEN")
        or os.getenv("GRAYDIENT_API_KEY")
        or os.getenv("PIRATE_DIFFUSION_API_TOKEN")
        or os.getenv("PIRATE_DIFFUSION_API_KEY")
        or graydient.get("api_key")
    )
    provider_key_configured = (
        (provider == "fal" and bool(_get_fal_key()))
        or (provider == "runpod" and runpod_ready)
        or (provider == "graydient" and bool(graydient_key))
    )

    warnings: list[str] = []
    if provider not in {"fal", "runpod", "graydient"}:
        warnings.append("unsupported_provider")
    if provider in {"fal", "runpod", "graydient"} and not provider_key_configured:
        warnings.append("missing_provider_key")
    warnings.extend(reference_warnings)
    if nsfw and provider == "fal":
        warnings.append("fal_adult_stopgap")
    if is_runpod_route and not runpod_profile:
        warnings.append("unknown_runpod_workflow")
    if ignored_loras:
        warnings.append("loras_not_sent")

    unique_fallbacks: list[str] = []
    for fallback in fallback_models:
        cleaned = str(fallback or "").strip()
        if cleaned and cleaned != model_id and cleaned not in unique_fallbacks:
            unique_fallbacks.append(cleaned)

    if is_base_job:
        input_source = "Prompt only" if not input_asset_id else "Prompt + reference"
    elif normalized_job_type == "edit_selected":
        input_source = "Selected source" if input_asset_id else "Missing source"
    else:
        input_source = "Hero portrait" if input_asset_id else "Missing hero"

    adult_support = "sfw-only"
    if provider == "runpod":
        adult_support = "adult-private" if bool((runpod_profile or {}).get("adult_private_capable")) else "sfw-or-custom"
    elif provider == "graydient":
        adult_support = "third-party-adult-route" if nsfw else "third-party-sfw-route"
    elif nsfw and provider == "fal":
        adult_support = "adult-capable-stopgap" if _model_accepts_loras(model_id) else "adult-risk-stopgap"
    elif _model_accepts_loras(model_id):
        adult_support = "sfw-lora"

    route_ready = provider in {"fal", "runpod", "graydient"} and provider_key_configured and "missing_reference_image" not in warnings and "unknown_runpod_workflow" not in warnings
    route_destination = "RunPod Results" if provider == "runpod" else "Pirate Drafts" if provider == "graydient" else destination or "Drafts"

    return {
        "job_type": normalized_job_type,
        "character_id": normalized_character_id,
        "provider": provider,
        "endpoint": model_id,
        "model": (runpod_profile or {}).get("label") or model_id,
        "input_source": input_source,
        "reference_image_support": bool((runpod_profile or {}).get("supports_image_reference")) if provider == "runpod" else (not is_base_job or bool(input_asset_id)),
        "reference_image": reference_image,
        "requested_adult_state": bool(nsfw),
        "adult_support": adult_support,
        "lora_support": lora_supported,
        "loras_sent": sent_loras,
        "loras_ignored": ignored_loras,
        "destination": route_destination,
        "fallback": unique_fallbacks,
        "refusal_risk": "high" if nsfw else "medium" if provider == "fal" else "unknown",
        "warnings": warnings,
        "route_ready": route_ready,
        "provider_key_configured": provider_key_configured,
    }


def _fal_request(model_id: str, payload: dict) -> dict:
    fal_key = _get_fal_key()
    if not fal_key:
        raise RuntimeError("FAL API key is not configured.")

    response = requests.post(
        f"https://fal.run/{model_id}",
        headers={
            "Authorization": f"Key {fal_key}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=180,
    )
    if response.status_code >= 400:
        detail = _summarize_fal_error_body(response)
        if _fal_text_looks_refused(detail):
            raise FalRefusalError(detail=f"fal request refused: {response.status_code} {detail}")
        raise RuntimeError(f"fal request failed: {response.status_code} {detail}")
    result = response.json()
    _raise_if_fal_refused(result)
    return result


def _fal_request_with_fallbacks(model_ids: list[str], payload: dict, *, loras: list[dict] | None = None) -> tuple[str, dict]:
    errors: list[str] = []
    refusals: list[str] = []
    seen: set[str] = set()
    for model_id in model_ids:
        cleaned_model_id = str(model_id or "").strip()
        if not cleaned_model_id or cleaned_model_id in seen:
            continue
        seen.add(cleaned_model_id)
        try:
            model_payload = _payload_for_model(cleaned_model_id, payload, loras=loras)
            return cleaned_model_id, _fal_request(cleaned_model_id, model_payload)
        except FalRefusalError as exc:
            refusals.append(f"{cleaned_model_id}: {exc.detail}")
        except RuntimeError as exc:
            errors.append(f"{cleaned_model_id}: {exc}")
    if refusals and not errors:
        raise FalRefusalError(detail=" | ".join(refusals))
    if refusals:
        errors.extend(refusals)
    raise RuntimeError("fal request failed for all configured models: " + " | ".join(errors))


def _extract_first_image(result: dict) -> dict:
    images = result.get("images")
    if isinstance(images, list) and images:
        first = images[0]
        if isinstance(first, dict):
            return first
    image = result.get("image")
    if isinstance(image, dict):
        return image
    if isinstance(result.get("url"), str):
        return {"url": result["url"]}
    return {}


def _resolve_model_family(model_id: str) -> str:
    lowered = str(model_id or "").lower()
    if "flux" in lowered:
        return "flux"
    if "ideogram" in lowered:
        return "ideogram"
    if "recraft" in lowered:
        return "recraft"
    return "default"


def _build_nsfw_negative_prompt(model_id: str) -> str:
    family = _resolve_model_family(model_id)
    return NSFW_NEGATIVE_PROMPTS.get(family, NSFW_NEGATIVE_PROMPTS["default"])


def _save_remote_avatar_asset(
    *,
    image_url: str,
    provider: str,
    model_id: str,
    prompt: str,
    tags: list[str] | None,
    character_id: str,
    slot: str | None,
    kind: str,
    width: int | None = None,
    height: int | None = None,
    seed: int | None = None,
    parent_asset_id: str | None = None,
) -> dict:
    normalized_character_id = _normalize_character_id(character_id)
    normalized_tags = tags or (["variant"] if parent_asset_id else ["default"])
    asset_id = f"{normalized_character_id}_{uuid.uuid4().hex[:12]}"
    file_path = _download_image(image_url, asset_id, normalized_character_id)
    record = {
        "id": asset_id,
        "character_id": normalized_character_id,
        "slot": _normalize_slot(slot, normalized_tags),
        "kind": kind,
        "provider": provider,
        "model": model_id,
        "prompt": prompt,
        "tags": normalized_tags,
        "category": _infer_category(normalized_tags),
        "is_primary": parent_asset_id is None and "canonical" in {tag.strip().lower() for tag in normalized_tags},
        "source_url": image_url,
        "local_url": f"/generated/avatar/{normalized_character_id}/{file_path.name}",
        "local_path": str(file_path),
        "width": width,
        "height": height,
        "seed": seed,
        "parent_asset_id": parent_asset_id,
    }
    return _save_generated_asset_record(record) if parent_asset_id is None else _save_asset_record(record)


def import_runpod_result_asset(
    *,
    source_path: str,
    job_id: str,
    workflow_id: str | None = None,
    prompt: str | None = None,
    tags: list[str] | None = None,
    character_id: str = "lilly",
    slot: str | None = None,
    kind: str = "base",
    parent_asset_id: str | None = None,
    expression_key: str | None = None,
    talk_variant: bool = False,
) -> dict:
    normalized_character_id = _normalize_character_id(character_id)
    source = Path(source_path)
    if not source.is_absolute():
        source = ROOT_DIR / source
    if not source.exists() or not source.is_file():
        raise RuntimeError(f"RunPod result file not found: {source}")
    suffix = source.suffix.lower()
    if suffix not in IMAGE_FILE_SUFFIXES:
        raise RuntimeError(f"RunPod result is not a supported image type: {source.name}")

    normalized_expression = _normalize_expression_key(expression_key)
    if expression_key and not normalized_expression:
        raise RuntimeError(f"Unsupported expression key: {expression_key}")
    if parent_asset_id:
        parent = get_avatar_asset(parent_asset_id, character_id=normalized_character_id)
        if not parent:
            raise RuntimeError(f"Parent avatar asset not found: {parent_asset_id}")
        if parent.get("character_id") != normalized_character_id:
            raise RuntimeError("Cannot import a RunPod result into another character's asset pack.")

    asset_id = f"{normalized_character_id}_{uuid.uuid4().hex[:12]}"
    target = _asset_root(normalized_character_id) / f"{asset_id}{suffix}"
    shutil.copy2(source, target)
    width = height = None
    try:
        with Image.open(target) as image:
            width, height = image.size
    except Exception:
        width = height = None

    normalized_tags = list(tags or [])
    if not normalized_tags:
        normalized_tags = ["runpod", "draft"]
    if "runpod" not in {tag.lower() for tag in normalized_tags}:
        normalized_tags.append("runpod")
    if normalized_expression and "expression" not in {tag.lower() for tag in normalized_tags}:
        normalized_tags.append("expression")
    if talk_variant and "talking" not in {tag.lower() for tag in normalized_tags}:
        normalized_tags.append("talking")

    record = {
        "id": asset_id,
        "character_id": normalized_character_id,
        "slot": _normalize_slot(slot, normalized_tags),
        "kind": kind or ("edit" if parent_asset_id else "base"),
        "provider": "runpod",
        "model": workflow_id or "runpod",
        "prompt": prompt or "",
        "tags": normalized_tags,
        "category": _infer_category(normalized_tags),
        "is_primary": False,
        "source_url": f"runpod://{job_id}/{source.name}",
        "local_url": f"/generated/avatar/{normalized_character_id}/{target.name}",
        "local_path": str(target),
        "width": width,
        "height": height,
        "seed": None,
        "parent_asset_id": parent_asset_id,
        "asset_role": "draft_generation",
        "expression_key": normalized_expression,
        "expression_variant_of": parent_asset_id if normalized_expression else None,
        "talk_variant": bool(talk_variant),
        "runpod_job_id": job_id,
    }
    return _save_generated_asset_record(record) if not parent_asset_id else _save_asset_record(record)


def _resolve_avatar_models(nsfw: bool = False) -> tuple[str, str, list[str], str]:
    avatar = load_config().get("avatar", {})
    default_model = avatar.get("default_model", "fal-ai/ideogram/character")
    edit_model = avatar.get("edit_model", "fal-ai/flux-pro/kontext")
    fallback_models = [str(model).strip() for model in avatar.get("fallback_models", []) if str(model).strip()]
    safety_tolerance = str(avatar.get("safety_tolerance", "2"))
    if nsfw:
        default_model = avatar.get("nsfw_default_model", "fal-ai/flux-lora")
        edit_model = avatar.get("nsfw_edit_model", edit_model)
        fallback_models = [
            str(model).strip()
            for model in avatar.get("nsfw_fallback_models", fallback_models)
            if str(model).strip()
        ]
        safety_tolerance = str(avatar.get("nsfw_safety_tolerance", safety_tolerance))
    return default_model, edit_model, fallback_models, safety_tolerance


def generate_base_avatar(
    prompt: str,
    reference_image_urls: list[str] | None = None,
    tags: list[str] | None = None,
    aspect_ratio: str = "3:4",
    *,
    character_id: str = "lilly",
    slot: str | None = None,
    nsfw: bool = False,
    base_model: str | None = None,
    loras: list[dict] | None = None,
) -> dict:
    avatar = load_config().get("avatar", {})
    configured_model, _, fallback_models, safety_tolerance = _resolve_avatar_models(nsfw=nsfw)
    model_id = str(base_model or configured_model).strip() or configured_model
    if _is_runpod_model(model_id):
        raise RuntimeError("RunPod generation uses /api/image/runpod/jobs so the job can stay queued and volume-backed.")
    if _is_graydient_model(model_id):
        raise RuntimeError("Pirate Diffusion generation uses /api/image/pirate/jobs so it can be tracked and imported as a draft.")
    provider = "fal"

    normalized_tags = tags or ["default"]
    effective_prompt = prompt
    if nsfw and NSFW_PROMPT_SUFFIX.lower() not in prompt.lower():
        effective_prompt = f"{prompt.strip()}, {NSFW_PROMPT_SUFFIX}"
    if reference_image_urls:
        payload = {
            "prompt": effective_prompt,
            "reference_image_urls": reference_image_urls,
            "num_images": 1,
            "image_size": "portrait_4_3",
            "style": "REALISTIC",
            "expand_prompt": True,
            "safety_tolerance": safety_tolerance,
        }
    else:
        payload = {
            "prompt": effective_prompt,
            "num_images": 1,
            "aspect_ratio": aspect_ratio,
            "output_format": "jpeg",
            "safety_tolerance": safety_tolerance,
        }
    if nsfw:
        payload["negative_prompt"] = _build_nsfw_negative_prompt(model_id)

    candidate_models = [model_id, *fallback_models]
    if loras:
        model_id, result = _fal_request_with_fallbacks(candidate_models, payload, loras=loras)
    else:
        model_id, result = _fal_request_with_fallbacks(candidate_models, payload)
    first_image = _extract_first_image(result)
    image_url = first_image.get("url")
    if not image_url:
        raise RuntimeError("fal response did not include an image URL.")

    normalized_character_id = _normalize_character_id(character_id)
    asset_id = f"{normalized_character_id}_{uuid.uuid4().hex[:12]}"
    file_path = _download_image(image_url, asset_id, normalized_character_id)
    record = {
        "id": asset_id,
        "character_id": normalized_character_id,
        "slot": _normalize_slot(slot, normalized_tags),
        "kind": "base",
        "provider": provider,
        "model": model_id,
        "prompt": effective_prompt,
        "tags": normalized_tags,
        "category": _infer_category(normalized_tags),
        "is_primary": False,
        "asset_role": "draft_generation",
        "source_url": image_url,
        "local_url": f"/generated/avatar/{normalized_character_id}/{file_path.name}",
        "local_path": str(file_path),
        "width": first_image.get("width"),
        "height": first_image.get("height"),
        "seed": result.get("seed"),
        "parent_asset_id": None,
    }
    return _save_generated_asset_record(record)


def edit_avatar_asset(
    prompt: str,
    asset_id: str,
    tags: list[str] | None = None,
    model_id: str | None = None,
    *,
    character_id: str | None = None,
    slot: str | None = None,
    nsfw: bool = False,
    base_model: str | None = None,
    loras: list[dict] | None = None,
) -> dict:
    source = get_avatar_asset(asset_id, character_id=character_id)
    if not source:
        raise RuntimeError(f"Avatar asset not found: {asset_id}")

    avatar = load_config().get("avatar", {})
    _, configured_edit_model, fallback_models, safety_tolerance = _resolve_avatar_models(nsfw=nsfw)
    selected_model = str(base_model or model_id or configured_edit_model).strip() or configured_edit_model
    if _is_runpod_model(selected_model):
        raise RuntimeError("RunPod edits use /api/image/runpod/jobs so the job can stay queued and volume-backed.")
    if _is_graydient_model(selected_model):
        raise RuntimeError("Pirate Diffusion edits use /api/image/pirate/jobs so they can be tracked and imported as drafts.")
    provider = "fal"
    image_url = source.get("source_url")
    if not image_url:
        raise RuntimeError("Selected asset does not have a source URL for editing.")

    effective_prompt = prompt
    if nsfw and NSFW_PROMPT_SUFFIX.lower() not in prompt.lower():
        effective_prompt = f"{prompt.strip()}, {NSFW_PROMPT_SUFFIX}"
    payload = {
        "prompt": effective_prompt,
        "image_url": image_url,
        "num_images": 1,
        "output_format": "jpeg",
        "safety_tolerance": safety_tolerance,
    }
    if nsfw:
        payload["negative_prompt"] = _build_nsfw_negative_prompt(selected_model)

    candidate_models = [selected_model, *fallback_models]
    if loras:
        selected_model, result = _fal_request_with_fallbacks(candidate_models, payload, loras=loras)
    else:
        selected_model, result = _fal_request_with_fallbacks(candidate_models, payload)
    first_image = _extract_first_image(result)
    edited_url = first_image.get("url")
    if not edited_url:
        raise RuntimeError("fal edit response did not include an image URL.")

    normalized_character_id = source["character_id"]
    new_asset_id = f"{normalized_character_id}_{uuid.uuid4().hex[:12]}"
    normalized_tags = tags or ["variant"]
    file_path = _download_image(edited_url, new_asset_id, normalized_character_id)
    record = {
        "id": new_asset_id,
        "character_id": normalized_character_id,
        "slot": _normalize_slot(slot, normalized_tags or source.get("tags", [])),
        "kind": "edit",
        "provider": provider,
        "model": selected_model,
        "prompt": effective_prompt,
        "tags": normalized_tags,
        "category": _infer_category(normalized_tags),
        "is_primary": False,
        "asset_role": "draft_generation",
        "source_url": edited_url,
        "local_url": f"/generated/avatar/{normalized_character_id}/{file_path.name}",
        "local_path": str(file_path),
        "width": first_image.get("width"),
        "height": first_image.get("height"),
        "seed": result.get("seed"),
        "parent_asset_id": asset_id,
    }
    return _save_asset_record(record)


def _utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _normalize_outfit_slots(slots: dict | None) -> dict[str, str | None]:
    raw = slots or {}
    normalized: dict[str, str | None] = {}
    for slot in ("top", "bottom", "shoes", "extras", "fullbody"):
        value = raw.get(slot)
        normalized[slot] = str(value).strip() if value else None
    return normalized


def _resolve_outfit_preview_asset(slots: dict[str, str | None]) -> str | None:
    if slots.get("fullbody"):
        return slots["fullbody"]
    for slot in ("top", "bottom", "extras", "shoes"):
        if slots.get(slot):
            return slots[slot]
    return None


def _normalize_asset_id_map(value: dict | None) -> dict[str, str]:
    return {
        str(key).strip(): str(asset_id).strip()
        for key, asset_id in (value or {}).items()
        if str(key).strip() and str(asset_id).strip()
    }


def resolve_look_pack_status(
    *,
    expression_base_asset_id: str | None,
    expression_variants: dict | None,
    talk_variants: dict | None,
) -> dict:
    expression_map = _normalize_asset_id_map(expression_variants)
    talk_map = _normalize_asset_id_map(talk_variants)
    if not expression_base_asset_id:
        return {"look_pack_status": "missing", "look_pack_missing": list(LOOK_PACK_REQUIRED_EXPRESSIONS)}

    missing = [
        key
        for key in LOOK_PACK_REQUIRED_EXPRESSIONS
        if not expression_map.get(key) or not talk_map.get(key)
    ]
    if not missing:
        status = "ready"
    elif expression_map or talk_map:
        status = "partial"
    else:
        status = "missing"
    return {"look_pack_status": status, "look_pack_missing": missing}


def resolve_missing_look_pack_jobs(
    *,
    character_id: str = "lilly",
    base_asset_id: str | None,
    expression_variants: dict | None = None,
    talk_variants: dict | None = None,
    required_expressions: list[str] | tuple[str, ...] | None = None,
) -> dict:
    expression_pack = _resolve_outfit_expression_pack(
        character_id=character_id,
        base_asset_id=base_asset_id,
        expression_variants=expression_variants,
        talk_variants=talk_variants,
    )
    required = [
        key
        for key in (required_expressions or LOOK_PACK_REQUIRED_EXPRESSIONS)
        if _normalize_expression_key(key)
    ]
    expression_map = _normalize_asset_id_map(expression_pack.get("expression_variants"))
    talk_map = _normalize_asset_id_map(expression_pack.get("talk_variants"))
    jobs: list[dict] = []
    for key in required:
        normalized_key = _normalize_expression_key(key)
        if not normalized_key:
            continue
        if not expression_map.get(normalized_key):
            jobs.append({"expression_key": normalized_key, "talk_variant": False})
        if not talk_map.get(normalized_key):
            jobs.append({"expression_key": normalized_key, "talk_variant": True})

    return {
        **expression_pack,
        **resolve_look_pack_status(
            expression_base_asset_id=expression_pack.get("expression_base_asset_id"),
            expression_variants=expression_map,
            talk_variants=talk_map,
        ),
        "required_expressions": required,
        "missing_jobs": jobs,
    }


def _resolve_outfit_expression_pack(
    *,
    character_id: str,
    base_asset_id: str | None,
    expression_variants: dict | None = None,
    talk_variants: dict | None = None,
    assets: list[dict] | None = None,
) -> dict:
    resolved_assets = assets if assets is not None else list_avatar_assets(character_id=character_id)
    by_id = {asset["id"]: asset for asset in resolved_assets}
    normalized_base_id = str(base_asset_id or "").strip() or None

    if normalized_base_id:
        base_asset = by_id.get(normalized_base_id)
        if base_asset and base_asset.get("expression_variant_of"):
            normalized_base_id = str(base_asset.get("expression_variant_of") or "").strip() or normalized_base_id
    else:
        base_asset = None

    base_asset = by_id.get(normalized_base_id) if normalized_base_id else None
    derived_expression_variants = _normalize_asset_id_map(expression_variants)
    derived_talk_variants = _normalize_asset_id_map(talk_variants)

    if base_asset:
        if not derived_expression_variants:
            derived_expression_variants = _normalize_asset_id_map(base_asset.get("expression_variants"))
        if not derived_talk_variants:
            derived_talk_variants = _normalize_asset_id_map(base_asset.get("talk_variants"))

    usable_asset_ids = {asset_id for asset_id, asset in by_id.items() if asset.get("image_usable", True)}
    if usable_asset_ids:
        derived_expression_variants = {
            key: value
            for key, value in derived_expression_variants.items()
            if value in usable_asset_ids
        }
        derived_talk_variants = {
            key: value
            for key, value in derived_talk_variants.items()
            if value in usable_asset_ids
        }

    return {
        "expression_base_asset_id": normalized_base_id,
        "expression_variants": derived_expression_variants if normalized_base_id else {},
        "talk_variants": derived_talk_variants if normalized_base_id else {},
    }


def _normalize_outfit_record(record: dict, *, assets: list[dict] | None = None) -> dict:
    normalized = {**record}
    normalized["id"] = str(record.get("id") or "").strip()
    normalized["character_id"] = _normalize_character_id(record.get("character_id"))
    normalized["name"] = str(record.get("name") or "Untitled Outfit").strip() or "Untitled Outfit"
    normalized["tags"] = [str(tag).strip() for tag in record.get("tags", []) if str(tag).strip()]
    normalized["slots"] = _normalize_outfit_slots(record.get("slots"))
    normalized["preview_asset_id"] = (
        str(record.get("preview_asset_id")).strip()
        if record.get("preview_asset_id")
        else _resolve_outfit_preview_asset(normalized["slots"])
    )
    normalized["expression_base_asset_id"] = (
        str(record.get("expression_base_asset_id")).strip()
        if record.get("expression_base_asset_id")
        else None
    )
    normalized["expression_variants"] = _normalize_asset_id_map(record.get("expression_variants"))
    normalized["talk_variants"] = _normalize_asset_id_map(record.get("talk_variants"))
    refreshed_pack = _resolve_outfit_expression_pack(
        character_id=normalized["character_id"],
        base_asset_id=normalized["expression_base_asset_id"] or normalized["preview_asset_id"],
        expression_variants=normalized["expression_variants"],
        talk_variants=normalized["talk_variants"],
        assets=assets,
    )
    normalized.update(refreshed_pack)
    normalized.update(
        resolve_look_pack_status(
            expression_base_asset_id=normalized["expression_base_asset_id"],
            expression_variants=normalized["expression_variants"],
            talk_variants=normalized["talk_variants"],
        )
    )
    normalized["created_at"] = record.get("created_at") or _utc_now_iso()
    normalized["updated_at"] = record.get("updated_at") or normalized["created_at"]
    return normalized


def list_avatar_outfits(character_id: str = "lilly") -> list[dict]:
    normalized_character_id = _normalize_character_id(character_id)
    config = load_config()
    asset_cache = list_avatar_assets(normalized_character_id)
    outfits = [
        _normalize_outfit_record(record, assets=asset_cache)
        for record in config.get("outfits", [])
        if _normalize_character_id(record.get("character_id")) == normalized_character_id
    ]
    outfits.sort(
        key=lambda item: (
            0 if item.get("preview_asset_id") else 1,
            item.get("name", "").lower(),
            item.get("updated_at", ""),
        )
    )
    return outfits


def _repair_action(action_id: str, label: str, *, requires_confirmation: bool = False) -> dict:
    return {"id": action_id, "label": label, "requires_confirmation": requires_confirmation}


def _repair_dismissed_item_ids(character_id: str) -> set[str]:
    normalized_character_id = _normalize_character_id(character_id)
    raw_store = load_config().get("avatar_repair_dismissed", {})
    if not isinstance(raw_store, dict):
        return set()
    raw_items = raw_store.get(normalized_character_id, [])
    if not isinstance(raw_items, list):
        return set()
    return {str(item).strip() for item in raw_items if str(item).strip()}


def _record_repair_dismissals(character_id: str, item_ids: list[str]) -> list[str]:
    normalized_character_id = _normalize_character_id(character_id)
    clean_item_ids = sorted({str(item_id).strip() for item_id in item_ids if str(item_id).strip()})
    if not clean_item_ids:
        return sorted(_repair_dismissed_item_ids(normalized_character_id))

    def apply_dismissal(config: dict) -> list[str]:
        store = config.setdefault("avatar_repair_dismissed", {})
        if not isinstance(store, dict):
            store = {}
            config["avatar_repair_dismissed"] = store
        existing = {
            str(item).strip()
            for item in store.get(normalized_character_id, [])
            if str(item).strip()
        }
        existing.update(clean_item_ids)
        store[normalized_character_id] = sorted(existing)
        return store[normalized_character_id]

    return mutate_config(apply_dismissal)


def dismiss_avatar_repair_items(
    character_id: str = "lilly",
    *,
    item_ids: list[str] | None = None,
    asset_ids: list[str] | None = None,
) -> dict:
    normalized_character_id = _normalize_character_id(character_id)
    clean_item_ids = [str(item_id).strip() for item_id in (item_ids or []) if str(item_id).strip()]
    clean_asset_ids = sorted({str(asset_id).strip() for asset_id in (asset_ids or []) if str(asset_id).strip()})
    dismissed_assets: list[str] = []
    for asset_id in clean_asset_ids:
        try:
            update_avatar_asset_meta(asset_id, character_id=normalized_character_id, repair_dismissed=True)
            dismissed_assets.append(asset_id)
        except RuntimeError:
            continue
    dismissed_item_ids = _record_repair_dismissals(normalized_character_id, clean_item_ids)
    return {
        "character_id": normalized_character_id,
        "asset_ids": dismissed_assets,
        "item_ids": sorted({*clean_item_ids}),
        "dismissed_item_ids": dismissed_item_ids,
        "dismissed_count": len(set(clean_item_ids)) + len(dismissed_assets),
    }


def build_avatar_repair_queue(character_id: str = "lilly") -> list[dict]:
    normalized_character_id = _normalize_character_id(character_id)
    dismissed_item_ids = _repair_dismissed_item_ids(normalized_character_id)
    assets = list_avatar_assets(normalized_character_id)
    outfits = list_avatar_outfits(normalized_character_id)
    queue: list[dict] = []

    def append_repair_item(item: dict) -> None:
        if str(item.get("item_id") or "").strip() in dismissed_item_ids:
            return
        queue.append(item)

    for asset in assets:
        asset_id = str(asset.get("id") or "").strip()
        if not asset_id:
            continue
        if asset.get("repair_dismissed"):
            continue
        affects = {
            "character_id": normalized_character_id,
            "asset_id": asset_id,
            "category": asset.get("category"),
            "slot": asset.get("slot"),
        }
        if asset.get("hidden"):
            append_repair_item(
                {
                    "item_id": f"hidden_asset:{asset_id}",
                    "kind": "hidden_asset",
                    "severity": "review",
                    "label": f"Hidden asset: {asset.get('category') or asset_id}",
                    "detail": "This image is hidden from normal Look Library and stage selection.",
                    "asset_id": asset_id,
                    "character_id": normalized_character_id,
                    "affects": affects,
                    "actions": [
                        _repair_action("restore", "Restore"),
                        _repair_action("delete", "Delete", requires_confirmation=True),
                    ],
                }
            )
        if asset.get("image_usable") is False:
            append_repair_item(
                {
                    "item_id": f"broken_asset:{asset_id}",
                    "kind": "broken_asset",
                    "severity": "blocked",
                    "label": f"Broken asset: {asset.get('category') or asset_id}",
                    "detail": f"Image validation status: {asset.get('image_status') or 'unusable'}.",
                    "asset_id": asset_id,
                    "character_id": normalized_character_id,
                    "affects": affects,
                    "actions": [
                        _repair_action("relink", "Relink"),
                        _repair_action("remove_reference", "Remove reference"),
                        _repair_action("hide", "Hide"),
                        _repair_action("delete", "Delete", requires_confirmation=True),
                    ],
                }
            )
        if asset.get("metadata_missing"):
            append_repair_item(
                {
                    "item_id": f"orphan_asset:{asset_id}",
                    "kind": "orphan_asset",
                    "severity": "review",
                    "label": f"Folder image without metadata: {asset_id}",
                    "detail": "This file exists locally but is not yet claimed by a saved asset record.",
                    "asset_id": asset_id,
                    "character_id": normalized_character_id,
                    "affects": affects,
                    "actions": [
                        _repair_action("relink", "Claim metadata"),
                        _repair_action("hide", "Hide"),
                        _repair_action("delete", "Delete", requires_confirmation=True),
                    ],
                }
            )

    for outfit in outfits:
        plan = resolve_missing_look_pack_jobs(
            character_id=normalized_character_id,
            base_asset_id=outfit.get("expression_base_asset_id") or outfit.get("preview_asset_id"),
            expression_variants=outfit.get("expression_variants"),
            talk_variants=outfit.get("talk_variants"),
        )
        for job in plan.get("missing_jobs", []):
            expression_key = job.get("expression_key")
            talk_variant = bool(job.get("talk_variant"))
            if not expression_key:
                continue
            kind = "missing_talk_frame" if talk_variant else "missing_expression_slot"
            label = "Missing talk frame" if talk_variant else "Missing expression slot"
            append_repair_item(
                {
                    "item_id": f"{kind}:{outfit.get('id')}:{expression_key}",
                    "kind": kind,
                    "severity": "missing",
                    "label": f"{label}: {expression_key}",
                    "detail": f"{outfit.get('name') or 'Look Pack'} is missing {'a talking frame' if talk_variant else 'a face image'} for {expression_key}.",
                    "character_id": normalized_character_id,
                    "affects": {
                        "character_id": normalized_character_id,
                        "look_pack_id": outfit.get("id"),
                        "look_pack_name": outfit.get("name"),
                        "expression_key": expression_key,
                        "talk_variant": talk_variant,
                        "base_asset_id": plan.get("expression_base_asset_id"),
                    },
                    "actions": [
                        _repair_action("repair_slot", "Repair slot"),
                        _repair_action("remove_reference", "Remove stale reference"),
                    ],
                }
            )

    severity_order = {"blocked": 0, "missing": 1, "review": 2}
    queue.sort(key=lambda item: (severity_order.get(str(item.get("severity")), 9), str(item.get("kind")), str(item.get("item_id"))))
    return queue


def save_avatar_outfit(
    *,
    name: str,
    character_id: str = "lilly",
    tags: list[str] | None = None,
    slots: dict | None = None,
    outfit_id: str | None = None,
    expression_base_asset_id: str | None = None,
    expression_variants: dict | None = None,
    talk_variants: dict | None = None,
) -> dict:
    normalized_character_id = _normalize_character_id(character_id)
    normalized_slots = _normalize_outfit_slots(slots)

    if not name.strip():
        raise RuntimeError("Outfit name is required.")

    for slot, asset_id in normalized_slots.items():
        if not asset_id:
            continue
        asset = get_avatar_asset(asset_id, character_id=normalized_character_id)
        if not asset:
            raise RuntimeError(f"Asset not found for slot '{slot}': {asset_id}")

    now = _utc_now_iso()
    preview_asset_id = _resolve_outfit_preview_asset(normalized_slots)
    pack_base_asset_id = expression_base_asset_id or preview_asset_id
    if pack_base_asset_id and not get_avatar_asset(pack_base_asset_id, character_id=normalized_character_id):
        raise RuntimeError(f"Expression base asset not found: {pack_base_asset_id}")
    expression_pack = _resolve_outfit_expression_pack(
        character_id=normalized_character_id,
        base_asset_id=pack_base_asset_id,
        expression_variants=expression_variants,
        talk_variants=talk_variants,
    )
    record = _normalize_outfit_record(
        {
            "id": outfit_id or f"{normalized_character_id}_outfit_{uuid.uuid4().hex[:10]}",
            "character_id": normalized_character_id,
            "name": name,
            "tags": tags or [],
            "slots": normalized_slots,
            "preview_asset_id": preview_asset_id,
            **expression_pack,
            "updated_at": now,
        }
    )

    with _OUTFIT_CONFIG_WRITE_LOCK:
        def apply_outfit_save(config: dict) -> None:
            outfits = []
            replaced = False
            for current in config.get("outfits", []):
                normalized_current = _normalize_outfit_record(current)
                if normalized_current["id"] == record["id"]:
                    record["created_at"] = normalized_current.get("created_at") or record["created_at"]
                    outfits.append(record)
                    replaced = True
                else:
                    outfits.append(normalized_current)
            if not replaced:
                outfits.append(record)
            config["outfits"] = outfits

        mutate_config(apply_outfit_save)
    return record


def delete_avatar_outfit(outfit_id: str, *, character_id: str | None = None) -> bool:
    normalized_character_id = _normalize_character_id(character_id) if character_id else None
    with _OUTFIT_CONFIG_WRITE_LOCK:
        def apply_outfit_delete(config: dict) -> bool:
            original_outfits = config.get("outfits", [])
            kept_outfits = []
            removed = False
            for current in original_outfits:
                normalized_current = _normalize_outfit_record(current)
                if normalized_current["id"] != outfit_id:
                    kept_outfits.append(normalized_current)
                    continue
                if normalized_character_id and normalized_current["character_id"] != normalized_character_id:
                    kept_outfits.append(normalized_current)
                    continue
                removed = True
            if removed:
                config["outfits"] = kept_outfits
            return removed

        removed = mutate_config(apply_outfit_delete)
    return removed
