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

from PIL import Image, ImageStat

from backend.services.config import ROOT_DIR, load_config, mutate_config

VALID_SLOTS = {"top", "bottom", "shoes", "extras", "fullbody"}
KNOWN_CATEGORY_TAGS = {"canonical", "casual", "office", "teasing", "soft", "bedroom", "lingerie", "beach"}
IMAGE_FILE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
BROKEN_IMAGE_MAX_MEAN_LUMINANCE = 1.0

# Synchronous avatar/expression generation has moved to chat /render (Pirate
# Diffusion via the Telegram bridge). The generation entry points below now
# raise this so callers get a clear, actionable message.
IMAGE_GENERATION_MOVED_MESSAGE = "Image generation has moved to chat — use /render in chat."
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


def find_preview_asset(character_id: str = "lilly") -> dict | None:
    """Cheap preview lookup for roster listings.

    GET /api/characters only needs ONE thumbnail per character, but
    list_avatar_assets parses every record and resolves every path — with a
    946-asset character that is thousands of stat() calls per request, and
    under disk contention (builds, antivirus) the roster endpoint blows past
    the frontend's boot timeout. Walk the same newest-first metadata order the
    full listing uses and stop at the first usable, visible base asset.
    """
    root = _asset_root(_normalize_character_id(character_id))
    for metadata_file in sorted(root.glob("*.json"), reverse=True):
        try:
            record = json.loads(metadata_file.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        if not isinstance(record, dict):
            continue
        if record.get("expression_variant_of") or record.get("hidden"):
            continue
        if not record.get("image_usable", True):
            continue
        local_path = str(record.get("local_path") or "").strip()
        if not local_path or not Path(local_path).exists():
            continue
        normalized_character = _normalize_character_id(record.get("character_id") or character_id)
        return {
            "id": str(record.get("id") or metadata_file.stem),
            "local_url": f"/generated/avatar/{normalized_character}/{Path(local_path).name}",
            "image_status": record.get("image_status"),
        }
    return None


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


def generate_expression_variant(*args, **kwargs) -> dict:
    """Expression variant generation moved to chat /render (Pirate Diffusion)."""
    raise RuntimeError(IMAGE_GENERATION_MOVED_MESSAGE)


def generate_expression_pack(*args, **kwargs) -> list[dict]:
    """Expression pack generation moved to chat /render (Pirate Diffusion)."""
    raise RuntimeError(IMAGE_GENERATION_MOVED_MESSAGE)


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


def generate_base_avatar(*args, **kwargs) -> dict:
    """Synchronous base generation moved to chat /render (Pirate Diffusion)."""
    raise RuntimeError(IMAGE_GENERATION_MOVED_MESSAGE)


def edit_avatar_asset(*args, **kwargs) -> dict:
    """Synchronous edit moved to chat /render (Pirate Diffusion)."""
    raise RuntimeError(IMAGE_GENERATION_MOVED_MESSAGE)


def resolve_generation_route(*args, **kwargs) -> dict:
    """Generation routing removed; image generation now runs through chat /render."""
    raise RuntimeError(IMAGE_GENERATION_MOVED_MESSAGE)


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
