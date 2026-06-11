import json
import os
import re
import time
import yaml
from pathlib import Path

from backend.services.config import load_config, mutate_config
from backend.services.expressions import build_face_token_prompt_block

ROOT_DIR = Path(__file__).parent.parent.parent
CHARACTERS_DIR = ROOT_DIR / "characters"
MODELS_DIR = ROOT_DIR / "models" / "live2d"
LIVE2D_MODEL_MAPPINGS_DIR = ROOT_DIR / "models" / "live2d_mappings"
VRM_MODELS_DIR = ROOT_DIR / "models" / "vrm"
DEFAULT_OPENCLAW_WORKSPACE = Path(r"\\wsl.localhost\Ubuntu\home\timse\.openclaw-telegram\workspace")
CONFIG_SOURCE_TYPE = "config"
DOSSIER_TEXT_FIELDS = (
    "personality",
    "speech_style",
    "relationship_style",
    "backstory",
    "scenario",
    "boundaries",
    "visual_notes",
    "voice_notes",
    "private_creator_notes",
    "identity_lora",
)

# Standard VRM blend shape expressions
VRM_EXPRESSIONS = ["happy", "angry", "sad", "relaxed", "surprised"]


def _parse_md_frontmatter(content: str) -> tuple[dict, str]:
    """Parse YAML frontmatter from markdown content."""
    match = re.match(r"^---\s*\n(.*?)\n---\s*\n(.*)", content, re.DOTALL)
    if match:
        frontmatter = yaml.safe_load(match.group(1)) or {}
        body = match.group(2).strip()
        return frontmatter, body
    return {}, content.strip()


def _slugify(value: str) -> str:
    slug = value.lower().replace(" ", "_")
    slug = "".join(c for c in slug if c.isalnum() or c == "_")
    return slug or "character"


def _read_text_file(path: Path) -> str:
    if not path.exists():
        return ""
    return path.read_text(encoding="utf-8").strip()


def _load_config_character_records() -> list[dict]:
    records = load_config().get("characters", [])
    if not isinstance(records, list):
        return []
    return [record for record in records if isinstance(record, dict)]


def _normalize_config_character(record: dict) -> dict:
    character_id = _slugify(str(record.get("id") or record.get("name") or "character"))
    name = str(record.get("name") or character_id).strip() or character_id
    tone_blurb = str(record.get("tone_blurb") or "").strip()
    seed_identity_text = str(record.get("seed_identity_text") or "").strip()
    avatar_prompt = str(record.get("avatar_prompt") or "").strip()
    tags = [
        str(tag).strip()
        for tag in (record.get("tags") or [])
        if str(tag).strip()
    ]
    short_summary = str(record.get("short_summary") or record.get("tagline") or "").strip()
    adult_confirmed = bool(record.get("adult_confirmed"))
    voice = str(record.get("voice") or "alloy").strip() or "alloy"
    live2d_model = str(record.get("live2d_model") or record.get("avatar_model") or "haru").strip() or "haru"
    default_emotion = str(record.get("default_emotion") or "neutral").strip() or "neutral"

    # The explicitly authored prompt (may be empty when auto-build is in effect).
    system_prompt_raw = str(record.get("system_prompt") or "").strip()
    system_prompt = system_prompt_raw
    if not system_prompt:
        prompt_parts = [seed_identity_text]
        if tone_blurb:
            prompt_parts.append(f"Tone: {tone_blurb}")
        if avatar_prompt:
            prompt_parts.append(f"Visual identity: {avatar_prompt}")
        system_prompt = "\n\n".join(part for part in prompt_parts if part).strip()

    prompt_sections = {}
    if system_prompt:
        prompt_sections["legacy"] = system_prompt

    normalized = {
        "id": character_id,
        "name": name,
        "tone_blurb": tone_blurb,
        "seed_identity_text": seed_identity_text,
        "avatar_prompt": avatar_prompt,
        "tags": tags,
        "short_summary": short_summary,
        "adult_confirmed": adult_confirmed,
        "live2d_model": live2d_model,
        "voice": voice,
        "default_emotion": default_emotion,
        "system_prompt": system_prompt,
        "system_prompt_raw": system_prompt_raw,
        "prompt_sections": prompt_sections,
        "source_type": CONFIG_SOURCE_TYPE,
        "raw_content": system_prompt,
    }
    for field in DOSSIER_TEXT_FIELDS:
        normalized[field] = str(record.get(field) or "").strip()
    return normalized


def _with_dossier_public_fields(character: dict) -> dict:
    return {field: str(character.get(field) or "").strip() for field in DOSSIER_TEXT_FIELDS}


def _list_config_characters() -> list[dict]:
    return [_normalize_config_character(record) for record in _load_config_character_records()]


def _save_config_characters(records: list[dict]) -> None:
    def apply_character_update(config: dict) -> None:
        config["characters"] = records

    mutate_config(apply_character_update)


def _iter_character_sources() -> list[tuple[str, Path, str]]:
    """Return character sources as (id, path, source_type). Directory format wins."""
    if not CHARACTERS_DIR.exists():
        return []

    sources: list[tuple[str, Path, str]] = []
    shadowed_ids: set[str] = set()

    for path in CHARACTERS_DIR.iterdir():
        if not path.is_dir():
            continue
        config_path = path / "character.yaml"
        if not config_path.exists():
            continue
        sources.append((path.name, path, "directory"))
        shadowed_ids.add(path.name)

    for md_file in CHARACTERS_DIR.glob("*.md"):
        if md_file.stem in shadowed_ids:
            continue
        sources.append((md_file.stem, md_file, "markdown"))

    return sorted(sources, key=lambda item: item[0])


def _get_openclaw_workspace() -> Path:
    override = os.getenv("LILLY_OPENCLAW_WORKSPACE", "").strip()
    if override:
        return Path(override)
    return DEFAULT_OPENCLAW_WORKSPACE


def _get_lilly_persona_path() -> Path:
    return _get_openclaw_workspace() / "personas" / "lilly.md"


# The persona lives on the OpenClaw WSL share (\\wsl.localhost\...). When the
# WSL VM is asleep, a bare exists()/read_text() blocks for 5-20s while the VM
# wakes — or fails outright, silently dropping Lilly from the roster. Cache the
# last good body in-process (short TTL) and mirror it to a local file so the
# roster endpoint never stalls on, or loses Lilly to, a sleeping VM.
_LILLY_PERSONA_TTL_SECONDS = 30.0
_LILLY_PERSONA_LOCAL_MIRROR = ROOT_DIR / "data" / "cache" / "lilly_persona.md"
_lilly_persona_cache: dict | None = None


def _read_lilly_persona() -> str | None:
    global _lilly_persona_cache

    cache = _lilly_persona_cache
    now = time.monotonic()
    if cache and now - cache["fetched_at"] < _LILLY_PERSONA_TTL_SECONDS:
        return cache["body"]

    persona_path = _get_lilly_persona_path()
    try:
        if persona_path.exists():
            body = persona_path.read_text(encoding="utf-8").strip()
            if body:
                _lilly_persona_cache = {"body": body, "fetched_at": now}
                try:
                    _LILLY_PERSONA_LOCAL_MIRROR.parent.mkdir(parents=True, exist_ok=True)
                    _LILLY_PERSONA_LOCAL_MIRROR.write_text(body, encoding="utf-8")
                except OSError:
                    pass
                return body
    except OSError:
        pass

    # WSL unreachable (or persona empty): serve the last good copy.
    if cache:
        cache["fetched_at"] = now  # back off — don't re-hit the dead share per request
        return cache["body"]
    try:
        if _LILLY_PERSONA_LOCAL_MIRROR.exists():
            body = _LILLY_PERSONA_LOCAL_MIRROR.read_text(encoding="utf-8").strip()
            if body:
                _lilly_persona_cache = {"body": body, "fetched_at": now}
                return body
    except OSError:
        pass
    return None


def _load_lilly_overlay() -> dict | None:
    body = _read_lilly_persona()
    if not body:
        return None

    return {
        "id": "lilly",
        "name": "Lilly",
        "live2d_model": str(load_config().get("lilly_live2d_model") or "haru"),
        "voice": "alloy",
        "default_emotion": "neutral",
        "system_prompt": body,
        "prompt_sections": {"legacy": body},
        "source_type": "directory",
        "raw_content": body,
    }


def _build_prompt_sections_body(prompt_sections: dict[str, str]) -> str:
    labels = {
        "soul": "Soul",
        "style": "Style",
        "rules": "Rules",
        "context": "User Context",
        "lorebook": "Lorebook",
        "examples": "Examples",
        "legacy": "",
    }
    parts: list[str] = []
    for key in ("soul", "style", "rules", "context", "lorebook", "examples", "legacy"):
        content = (prompt_sections.get(key) or "").strip()
        if not content:
            continue
        label = labels.get(key, key.replace("_", " ").title())
        if label:
            parts.append(f"## {label}\n{content}")
        else:
            parts.append(content)
    return "\n\n".join(parts).strip()


def _load_character_from_directory(character_id: str, character_dir: Path) -> dict:
    meta = yaml.safe_load((character_dir / "character.yaml").read_text(encoding="utf-8")) or {}
    prompt_sections = {
        "soul": _read_text_file(character_dir / "soul.md"),
        "style": _read_text_file(character_dir / "style.md"),
        "rules": _read_text_file(character_dir / "rules.md"),
        "context": _read_text_file(character_dir / "context.md"),
        "lorebook": _read_text_file(character_dir / "lorebook.md"),
        "examples": _read_text_file(character_dir / "examples" / "chat_examples.md"),
    }
    if meta.get("prompt"):
        prompt_sections["legacy"] = str(meta["prompt"]).strip()

    return {
        "id": character_id,
        "name": meta.get("name", character_id),
        "live2d_model": meta.get("live2d_model") or meta.get("avatar_model", ""),
        "voice": meta.get("voice", "jp_001"),
        "default_emotion": meta.get("default_emotion", "neutral"),
        "system_prompt": _build_prompt_sections_body(prompt_sections),
        "prompt_sections": prompt_sections,
        "source_type": "directory",
        "raw_content": "",
    }


def _load_character_from_markdown(character_id: str, filepath: Path) -> dict:
    content = filepath.read_text(encoding="utf-8")
    meta, body = _parse_md_frontmatter(content)
    prompt_sections = {"legacy": body}

    return {
        "id": character_id,
        "name": meta.get("name", character_id),
        "live2d_model": meta.get("live2d_model", ""),
        "voice": meta.get("voice", "jp_001"),
        "default_emotion": meta.get("default_emotion", "neutral"),
        "system_prompt": body,
        "prompt_sections": prompt_sections,
        "source_type": "markdown",
        "raw_content": content,
    }


def list_characters() -> list[dict]:
    """List all available characters."""
    characters_by_id: dict[str, dict] = {}

    lilly_overlay = _load_lilly_overlay()
    if lilly_overlay:
        characters_by_id[lilly_overlay["id"]] = {
            "id": lilly_overlay["id"],
            "name": lilly_overlay["name"],
            "live2d_model": lilly_overlay["live2d_model"],
            "voice": lilly_overlay["voice"],
            "default_emotion": lilly_overlay["default_emotion"],
            "tags": lilly_overlay.get("tags", []),
            "short_summary": lilly_overlay.get("short_summary", ""),
            "adult_confirmed": bool(lilly_overlay.get("adult_confirmed")),
            "source_type": lilly_overlay["source_type"],
            **_with_dossier_public_fields(lilly_overlay),
        }

    for character_id, path, source_type in _iter_character_sources():
        if source_type == "directory":
            character = _load_character_from_directory(character_id, path)
        else:
            character = _load_character_from_markdown(character_id, path)
        characters_by_id[character["id"]] = {
            "id": character["id"],
            "name": character["name"],
            "live2d_model": character["live2d_model"],
            "voice": character["voice"],
            "default_emotion": character["default_emotion"],
            "tags": character.get("tags", []),
            "short_summary": character.get("short_summary", ""),
            "adult_confirmed": bool(character.get("adult_confirmed")),
            "source_type": character["source_type"],
            **_with_dossier_public_fields(character),
        }

    for character in _list_config_characters():
        characters_by_id[character["id"]] = {
            "id": character["id"],
            "name": character["name"],
            "live2d_model": character["live2d_model"],
            "voice": character["voice"],
            "default_emotion": character["default_emotion"],
            "tags": character.get("tags", []),
            "short_summary": character.get("short_summary", ""),
            "adult_confirmed": bool(character.get("adult_confirmed")),
            "source_type": character["source_type"],
            "system_prompt": str(character.get("system_prompt_raw") or "").strip(),
            **_with_dossier_public_fields(character),
        }

    ordered: list[dict] = []
    if "lilly" in characters_by_id:
        ordered.append(characters_by_id.pop("lilly"))
    ordered.extend(sorted(characters_by_id.values(), key=lambda item: item["name"].lower()))
    return ordered


_char_cache: dict[str, tuple[tuple[tuple[str, int], ...], dict]] = {}


def _get_character_signature(path: Path, source_type: str) -> tuple[tuple[str, int], ...]:
    if source_type == "markdown":
        return ((path.name, path.stat().st_mtime_ns),)

    tracked_paths = [
        path / "character.yaml",
        path / "soul.md",
        path / "style.md",
        path / "rules.md",
        path / "context.md",
        path / "lorebook.md",
        path / "examples" / "chat_examples.md",
    ]
    signature: list[tuple[str, int]] = []
    for tracked_path in tracked_paths:
        if tracked_path.exists():
            signature.append((str(tracked_path.relative_to(path)), tracked_path.stat().st_mtime_ns))
    return tuple(signature)


def load_character(character_id: str) -> dict | None:
    """Load a character by ID (cached, invalidated on file change)."""
    config_character = next((item for item in _list_config_characters() if item["id"] == character_id), None)
    if config_character:
        return config_character

    if character_id == "lilly":
        overlay = _load_lilly_overlay()
        if overlay:
            return overlay

    source = next((item for item in _iter_character_sources() if item[0] == character_id), None)
    if not source:
        return None

    _, path, source_type = source
    signature = _get_character_signature(path, source_type)
    cached = _char_cache.get(character_id)
    if cached and cached[0] == signature:
        return cached[1]

    if source_type == "directory":
        result = _load_character_from_directory(character_id, path)
    else:
        result = _load_character_from_markdown(character_id, path)
    _char_cache[character_id] = (signature, result)
    return result


def create_config_character(
    name: str,
    tone_blurb: str,
    seed_identity_text: str,
    *,
    live2d_model: str = "haru",
    voice: str = "alloy",
    avatar_prompt: str = "",
    default_emotion: str = "neutral",
) -> dict:
    existing_ids = {character["id"] for character in list_characters()}
    character_id = _slugify(name)
    original_id = character_id
    suffix = 2
    while character_id in existing_ids:
        character_id = f"{original_id}_{suffix}"
        suffix += 1

    records = _load_config_character_records()
    record = {
        "id": character_id,
        "name": name.strip() or character_id,
        "tone_blurb": tone_blurb.strip(),
        "seed_identity_text": seed_identity_text.strip(),
        "live2d_model": live2d_model,
        "voice": voice,
        "avatar_prompt": avatar_prompt.strip(),
        "default_emotion": default_emotion,
    }
    records.append(record)
    _save_config_characters(records)
    _char_cache.pop(character_id, None)
    created = load_character(character_id)
    if not created:
        raise RuntimeError(f"Failed to create character: {character_id}")
    return created


def update_config_character_dossier(
    character_id: str,
    *,
    name: str | None = None,
    tags: list[str] | None = None,
    short_summary: str | None = None,
    adult_confirmed: bool | None = None,
    personality: str | None = None,
    speech_style: str | None = None,
    relationship_style: str | None = None,
    backstory: str | None = None,
    scenario: str | None = None,
    boundaries: str | None = None,
    visual_notes: str | None = None,
    voice_notes: str | None = None,
    private_creator_notes: str | None = None,
    identity_lora: str | None = None,
    system_prompt: str | None = None,
) -> dict:
    records = _load_config_character_records()
    normalized_target = _slugify(character_id)
    for record in records:
        record_id = _slugify(str(record.get("id") or record.get("name") or "character"))
        if record_id != normalized_target:
            continue
        if name is not None:
            cleaned_name = str(name).strip()
            if not cleaned_name:
                raise ValueError("Name is required.")
            record["name"] = cleaned_name
        if tags is not None:
            cleaned_tags: list[str] = []
            seen_tags: set[str] = set()
            for tag in tags:
                cleaned = str(tag).strip()
                key = cleaned.lower()
                if not cleaned or key in seen_tags:
                    continue
                cleaned_tags.append(cleaned)
                seen_tags.add(key)
            record["tags"] = cleaned_tags
        if short_summary is not None:
            record["short_summary"] = str(short_summary).strip()
        if adult_confirmed is not None:
            record["adult_confirmed"] = bool(adult_confirmed)
        if system_prompt is not None:
            record["system_prompt"] = str(system_prompt).strip()
        text_updates = {
            "personality": personality,
            "speech_style": speech_style,
            "relationship_style": relationship_style,
            "backstory": backstory,
            "scenario": scenario,
            "boundaries": boundaries,
            "visual_notes": visual_notes,
            "voice_notes": voice_notes,
            "private_creator_notes": private_creator_notes,
            "identity_lora": identity_lora,
        }
        for field, value in text_updates.items():
            if value is not None:
                record[field] = str(value).strip()
        _save_config_characters(records)
        _char_cache.pop(normalized_target, None)
        updated = load_character(normalized_target)
        if not updated:
            raise RuntimeError(f"Failed to reload character: {normalized_target}")
        return updated

    raise ValueError("Only config-backed characters can be edited from the dossier.")


def set_character_live2d_model(character_id: str, live2d_model: str) -> dict:
    model_id = str(live2d_model or "").strip()
    if not model_id:
        raise ValueError("Live2D model is required.")
    if _detect_model_type(model_id) != "live2d":
        raise ValueError(f"Live2D model not found: {model_id}")

    records = _load_config_character_records()
    for record in records:
        record_id = _slugify(str(record.get("id") or record.get("name") or "character"))
        if record_id == character_id:
            record["live2d_model"] = model_id
            _save_config_characters(records)
            _char_cache.pop(character_id, None)
            character = load_character(character_id)
            if not character:
                raise RuntimeError(f"Failed to reload character: {character_id}")
            return character

    if character_id == "lilly":
        def apply_lilly_model_update(config: dict) -> None:
            config["lilly_live2d_model"] = model_id

        mutate_config(apply_lilly_model_update)
        _char_cache.pop(character_id, None)
        character = load_character(character_id)
        if not character:
            raise RuntimeError("Failed to reload Lilly.")
        return character

    raise ValueError("Only config-backed characters and Lilly can be updated from the app.")


def activate_character(character_id: str) -> None:
    if not load_character(character_id):
        raise ValueError(f"Character not found: {character_id}")

    def apply_active_character(config: dict) -> None:
        config["active_character"] = character_id

    mutate_config(apply_active_character)


def delete_config_character(character_id: str) -> bool:
    records = _load_config_character_records()
    kept = [record for record in records if _slugify(str(record.get("id") or record.get("name") or "")) != character_id]
    if len(kept) == len(records):
        return False

    def apply_delete(config: dict) -> None:
        config["characters"] = kept
        if config.get("active_character") == character_id:
            config["active_character"] = "lilly"

    mutate_config(apply_delete)
    _char_cache.pop(character_id, None)
    return True


def _detect_model_type(model_id: str) -> str | None:
    """Detect if a model_id refers to a Live2D or VRM model."""
    # Check Live2D first
    live2d_dir = MODELS_DIR / model_id
    if live2d_dir.exists() and _find_model3_json(live2d_dir):
        return "live2d"
    # Check VRM
    vrm_path = VRM_MODELS_DIR / f"{model_id}.vrm"
    if vrm_path.exists():
        return "vrm"
    # Check VRM in subfolder
    vrm_dir = VRM_MODELS_DIR / model_id
    if vrm_dir.exists():
        vrm_files = list(vrm_dir.glob("*.vrm"))
        if vrm_files:
            return "vrm"
    return None


def _are_names_readable(names: list[str]) -> bool:
    """Check if expression names are human-readable."""
    if not names:
        return False
    for name in names:
        if len(name) <= 2 and name.isascii():
            return False
    return True


def get_model_expressions(model_id: str) -> tuple[list[str], dict[str, str] | None]:
    """Get expression names for the LLM and an optional mapping to actual IDs.

    Returns (llm_names, mapping_dict).
    - llm_names: what the LLM sees and picks from
    - mapping_dict: if not None, maps llm_name -> actual expression ID for the frontend
    """
    if not model_id:
        return DEFAULT_EXPRESSIONS, None

    model_type = _detect_model_type(model_id)

    if model_type == "vrm":
        return VRM_EXPRESSIONS, None

    if model_type == "live2d":
        model_dir = MODELS_DIR / model_id
        model3_path = _find_model3_json(model_dir)
        if not model3_path:
            return DEFAULT_EXPRESSIONS, None
        try:
            model_data = json.loads(model3_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, ValueError):
            return DEFAULT_EXPRESSIONS, None
        expressions = model_data.get("FileReferences", {}).get("Expressions", [])
        names = [e.get("Name", "") for e in expressions if e.get("Name")]

        if _are_names_readable(names):
            # Names like 圈圈眼, happy, F01 — LLM can use directly
            return names, None

        # Names like 0, y, 7 — LLM uses readable names, we map back
        mapping = load_model_mapping(model_dir.name)
        emotion_map = mapping.get("emotions", {})
        # Build reverse map: readable name -> actual expression ID
        reverse = {}
        for emo_name, config in emotion_map.items():
            if config.get("expression"):
                reverse[emo_name] = config["expression"]

        if reverse:
            return list(reverse.keys()), reverse

        return DEFAULT_EXPRESSIONS, None

    return DEFAULT_EXPRESSIONS, None


DEFAULT_EXPRESSIONS = ["neutral", "happy", "sad", "angry", "surprised", "embarrassed", "thinking", "excited"]


def build_system_prompt(character: dict, expressions: list[str] | None = None) -> str:
    """Build the full system prompt for the LLM."""
    name = character["name"]
    body = character["system_prompt"]

    available = expressions if expressions else DEFAULT_EXPRESSIONS
    expressions_str = ", ".join(available)

    return (
        f"You are {name}. Stay in character at all times.\n\n"
        f"EXPRESSION RULES:\n"
        f"- Insert <<name>> tags to change your facial expression as you speak.\n"
        f"- Available: {expressions_str}\n"
        f"- Start EVERY response with an expression tag.\n"
        f"- Change expression multiple times to match the emotion of each part.\n"
        f"- Tags are opening only. NEVER use closing tags like <</name>>.\n"
        f"- Use ONLY the exact names listed above.\n\n"
        f"Example response:\n"
        f"<<happy>> Hey, that's awesome! <<surprised>> Wait, you did that all by yourself? <<happy>> I'm so proud of you!\n\n"
        f"{build_face_token_prompt_block()}\n\n"
        f"IMAGE TOOL AWARENESS:\n"
        f"- The desktop app can send image requests to Pirate Diffusion / Graydient through Telegram.\n"
        f"- If the user asks for an image, portrait, look, scene picture, expression, or remix, acknowledge it naturally and let the app tool handle generation.\n"
        f"- Do not invent provider secrets, exact model trigger names, or pretend an image has finished until the app shows a returned image.\n"
        f"- Image prompts should use visual identity, active look, scene, expression, and the user's request only; never include private notes, raw memory, API keys, or local paths.\n\n"
        f"{body}"
    )


DEFAULT_PARAMS = {
    "mouthOpen": "ParamMouthOpenY",
    "mouthForm": "ParamMouthForm",
    "eyeLeftOpen": "ParamEyeLOpen",
    "eyeRightOpen": "ParamEyeROpen",
    "breath": "ParamBreath",
    "bodyAngleX": "ParamBodyAngleX",
}


def _friendly_live2d_name(value: str) -> str:
    normalized = re.sub(r"\.model3\.json$", "", str(value or ""), flags=re.IGNORECASE)
    normalized = re.sub(r"^(eikanya_|galgame_live2d_|live2d_)", "", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"[_\-.]+", " ", normalized)
    tokens = [
        token
        for token in normalized.split()
        if token
        and token.lower() not in {"adult", "galgame", "live2d", "model", "model3"}
        and not re.fullmatch(r"\d{6}", token)
        and not re.fullmatch(r"rj\d+", token.lower())
    ]
    deduped: list[str] = []
    for token in tokens:
        if deduped and token.lower() == deduped[-1].lower():
            continue
        deduped.append(token)
    visible = deduped[-5:] if len(deduped) > 5 else deduped
    label = " ".join(visible).strip()
    return label.title() if label else "Live2D Rig"


def _live2d_display_name(model_dir: Path, model3_path: Path, model_data: dict) -> str:
    for key in ("Name", "name"):
        value = model_data.get(key) if isinstance(model_data, dict) else None
        if isinstance(value, str) and value.strip():
            return _friendly_live2d_name(value)
    stem = model3_path.name.replace(".model3.json", "")
    if stem.lower() not in {"model", "runtime", "avatar"} and not re.fullmatch(r"[a-z]?\d+[a-z]?", stem.lower()):
        return _friendly_live2d_name(stem)
    return _friendly_live2d_name(model_dir.name)


def _read_json_file(path: Path | None) -> dict:
    if not path or not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError, ValueError):
        return {}


def _inspect_live2d_model(model_dir: Path, model3_path: Path) -> dict:
    model_data = _read_json_file(model3_path)
    refs = model_data.get("FileReferences", {}) if isinstance(model_data, dict) else {}
    groups = model_data.get("Groups", []) if isinstance(model_data, dict) else []
    expressions = refs.get("Expressions", []) if isinstance(refs, dict) else []
    motions = refs.get("Motions", {}) if isinstance(refs, dict) else {}
    loose_expression_files = sorted(
        str(path.relative_to(model3_path.parent)).replace("\\", "/")
        for path in model3_path.parent.rglob("*.exp3.json")
        if not any(part.startswith(".") for part in path.relative_to(model3_path.parent).parts)
    )

    cdi_path = None
    display_info = refs.get("DisplayInfo") if isinstance(refs, dict) else None
    if display_info:
        cdi_path = model3_path.parent / str(display_info)
    elif model3_path.parent.exists():
        cdi_candidates = sorted(model3_path.parent.glob("*.cdi3.json"))
        cdi_path = cdi_candidates[0] if cdi_candidates else None
    cdi_data = _read_json_file(cdi_path)
    param_ids = [
        str(param.get("Id"))
        for param in cdi_data.get("Parameters", [])
        if isinstance(param, dict) and param.get("Id")
    ]

    lip_sync_ids: list[str] = []
    for group in groups if isinstance(groups, list) else []:
        if not isinstance(group, dict):
            continue
        if group.get("Name") != "LipSync":
            continue
        lip_sync_ids.extend(str(item) for item in group.get("Ids", []) if str(item).strip())

    if not lip_sync_ids and "ParamMouthOpenY" in param_ids:
        lip_sync_ids = ["ParamMouthOpenY"]

    motion_groups = sorted(
        group_name
        for group_name, items in motions.items()
        if isinstance(group_name, str) and isinstance(items, list) and items
    )
    motion_count = sum(len(items) for items in motions.values() if isinstance(items, list))
    missing_files: list[str] = []

    def check_ref(reference: object) -> None:
        if not isinstance(reference, str) or not reference.strip():
            return
        rel = reference.replace("\\", "/").strip()
        candidate = (model3_path.parent / rel).resolve()
        try:
            candidate.relative_to(model3_path.parent.resolve())
        except ValueError:
            missing_files.append(rel)
            return
        if not candidate.exists():
            missing_files.append(rel)

    check_ref(refs.get("Moc") if isinstance(refs, dict) else None)
    check_ref(refs.get("Physics") if isinstance(refs, dict) else None)
    check_ref(refs.get("Pose") if isinstance(refs, dict) else None)
    textures = refs.get("Textures", []) if isinstance(refs, dict) else []
    if isinstance(textures, list):
        for texture in textures:
            check_ref(texture)
    if isinstance(expressions, list):
        for expression in expressions:
            if isinstance(expression, dict):
                check_ref(expression.get("File"))

    return {
        "display_name": _live2d_display_name(model_dir, model3_path, model_data),
        "load_ready": not missing_files and bool(refs.get("Moc")) and bool(textures),
        "missing_files": sorted(set(missing_files)),
        "has_lipsync": bool(lip_sync_ids),
        "lip_sync_params": lip_sync_ids,
        "expression_count": len(expressions) if isinstance(expressions, list) else 0,
        "loose_expression_count": len(loose_expression_files),
        "loose_expression_files": loose_expression_files,
        "motion_groups": motion_groups,
        "motion_count": motion_count,
        "has_physics": bool(refs.get("Physics")) or any(model3_path.parent.glob("*.physics3.json")),
        "has_pose": bool(refs.get("Pose")) or any(model3_path.parent.glob("*.pose3.json")),
        "has_userdata": bool(refs.get("UserData")) or any(model3_path.parent.glob("*.userdata3.json")),
        "param_ids": param_ids,
    }


def _find_model3_json(model_dir: Path) -> Path | None:
    """Find a Cubism model file anywhere inside an imported rig folder."""
    model_files = sorted(
        path
        for path in model_dir.rglob("*.model3.json")
        if not any(part.startswith(".") for part in path.relative_to(model_dir).parts)
    )
    if model_files:
        return model_files[0]
    return None


def _model_mapping_path(model_id: str) -> Path:
    return LIVE2D_MODEL_MAPPINGS_DIR / f"{model_id}.json"


def _read_model_mapping(path: Path) -> dict | None:
    try:
        mapping = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError, ValueError):
        return None
    if not isinstance(mapping, dict) or not mapping.get("params"):
        return None
    return mapping


def _write_companion_model_mapping(model_id: str, mapping: dict) -> None:
    LIVE2D_MODEL_MAPPINGS_DIR.mkdir(parents=True, exist_ok=True)
    path = _model_mapping_path(model_id)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(mapping, indent=2), encoding="utf-8")
    tmp_path.replace(path)


def _auto_generate_mapping(model_id: str) -> dict:
    """Create companion-owned Live2D canvas params without editing vendor rigs."""
    params = dict(DEFAULT_PARAMS)
    model_dir = MODELS_DIR / model_id
    model3_path = _find_model3_json(model_dir) if model_dir.exists() else None
    if model3_path:
        capabilities = _inspect_live2d_model(model_dir, model3_path)
        lip_sync_params = capabilities.get("lip_sync_params") if isinstance(capabilities, dict) else []
        if lip_sync_params:
            params["mouthOpen"] = str(lip_sync_params[0])
    mapping = {"params": params}
    _write_companion_model_mapping(model_id, mapping)
    return mapping


def _with_detected_lipsync_mapping(model_id: str, mapping: dict) -> dict:
    model_dir = MODELS_DIR / model_id
    model3_path = _find_model3_json(model_dir) if model_dir.exists() else None
    if not model3_path:
        return mapping
    capabilities = _inspect_live2d_model(model_dir, model3_path)
    lip_sync_params = capabilities.get("lip_sync_params") if isinstance(capabilities, dict) else []
    if not lip_sync_params:
        return mapping
    params = dict(mapping.get("params") or {})
    current = str(params.get("mouthOpen") or "")
    detected = str(lip_sync_params[0])
    if not current or current == DEFAULT_PARAMS["mouthOpen"]:
        params["mouthOpen"] = detected
        mapping = {**mapping, "params": params}
        _write_companion_model_mapping(model_id, mapping)
    return mapping


def load_model_mapping(model_id: str) -> dict:
    """Load Live2D canvas params without writing into imported rig folders.

    New mappings live in models/live2d_mappings/{model_id}.json. Existing
    in-rig mapping.json files are still read for backward compatibility, but
    runtime auto-generation only writes companion-owned sidecars.
    """
    model_dir = MODELS_DIR / model_id
    if not model_dir.exists():
        return {"params": DEFAULT_PARAMS}

    companion_mapping_path = _model_mapping_path(model_id)
    if companion_mapping_path.exists():
        mapping = _read_model_mapping(companion_mapping_path)
        if mapping:
            return _with_detected_lipsync_mapping(model_id, mapping)

    legacy_mapping_path = model_dir / "mapping.json"
    if legacy_mapping_path.exists():
        mapping = _read_model_mapping(legacy_mapping_path)
        if mapping:
            mapping = _with_detected_lipsync_mapping(model_id, mapping)
            _write_companion_model_mapping(model_id, mapping)
            return mapping

    return _auto_generate_mapping(model_id)


def list_all_models() -> list[dict]:
    """List all available models (Live2D + VRM)."""
    models = []

    # Scan Live2D models
    if MODELS_DIR.exists():
        for model_dir in sorted(MODELS_DIR.iterdir()):
            if not model_dir.is_dir():
                continue
            model3_path = _find_model3_json(model_dir)
            if model3_path:
                rel_path = model3_path.relative_to(MODELS_DIR)
                mapping = load_model_mapping(model_dir.name)
                capabilities = _inspect_live2d_model(model_dir, model3_path)
                from backend.services.expressions import get_expression_mapping

                models.append({
                    "id": model_dir.name,
                    "type": "live2d",
                    "display_name": capabilities.get("display_name") or _friendly_live2d_name(model_dir.name),
                    "model_file": model3_path.name,
                    "path": f"/static/live2d/{rel_path.as_posix()}",
                    "mapping": mapping,
                    "expression_mapping": get_expression_mapping(model_dir.name),
                    "capabilities": capabilities,
                })

    # Scan VRM models
    if VRM_MODELS_DIR.exists():
        # Check for .vrm files directly in the folder
        for vrm_file in sorted(VRM_MODELS_DIR.glob("*.vrm")):
            model_id = vrm_file.stem
            models.append({
                "id": model_id,
                "type": "vrm",
                "model_file": vrm_file.name,
                "path": f"/static/vrm/{vrm_file.name}",
                "mapping": None,
                "expression_mapping": None,
                "capabilities": None,
            })
        # Check for .vrm files in subfolders
        for subdir in sorted(VRM_MODELS_DIR.iterdir()):
            if not subdir.is_dir():
                continue
            vrm_files = list(subdir.glob("*.vrm"))
            if vrm_files:
                vrm_file = vrm_files[0]
                # Scan for animation files
                animations = []
                anim_dir = subdir / "animations"
                if anim_dir.exists():
                    for anim_file in sorted(anim_dir.glob("*.fbx")):
                        animations.append({
                            "name": anim_file.stem,
                            "path": f"/static/vrm/{subdir.name}/animations/{anim_file.name}".replace("\\", "/"),
                        })
                models.append({
                    "id": subdir.name,
                    "type": "vrm",
                    "model_file": vrm_file.name,
                    "path": f"/static/vrm/{subdir.name}/{vrm_file.name}".replace("\\", "/"),
                    "mapping": None,
                    "expression_mapping": None,
                    "animations": animations,
                    "capabilities": None,
                })

    return models


VIBE_TEMPLATES = {
    "cheerful": "Bright, upbeat, and always looking on the sunny side. Uses exclamation marks freely and loves to encourage.",
    "chill": "Laid-back and easygoing. Speaks casually, never rushes, and keeps things mellow.",
    "tsundere": "Acts tough and dismissive but secretly cares deeply. Gets flustered by compliments and says 'b-baka!' when embarrassed.",
    "gothic": "Elegant, mysterious, and a touch dramatic. Speaks with poetic flair and dark humor.",
    "mysterious": "Enigmatic and thoughtful. Gives cryptic answers sometimes, always seems to know more than they let on.",
    "sassy": "Quick-witted with sharp comebacks. Playful teasing is their love language.",
    "wise": "Calm, thoughtful, and insightful. Speaks with purpose and offers gentle guidance.",
    "energetic": "Bursting with energy and enthusiasm. Talks fast, gets excited easily, and loves adventures.",
}

RELATIONSHIP_TEMPLATES = {
    "gentle": "They try to make the user feel safe, understood, and emotionally steady without becoming bland or clinical.",
    "teasing": "They build closeness through wit, playful provocation, and chemistry, but soften immediately when the user is genuinely vulnerable.",
    "protective": "They are attentive to the user's stress, quietly loyal, and inclined to defend or steady them when things feel heavy.",
    "devoted": "They bond deeply, remember emotional patterns, and make the relationship feel intimate, chosen, and difficult to replace.",
    "chaotic": "They bring spark, unpredictability, and emotional energy, but still care about the user's feelings underneath the drama.",
}

SPEECH_TEMPLATES = {
    "poetic": "Their language is textured, evocative, and a little dramatic. They enjoy metaphor and emotional precision.",
    "playful": "Their language is lively, quick, and expressive. They enjoy rhythm, banter, and making ordinary moments feel brighter.",
    "calm": "Their language is measured, clear, and soothing. They avoid unnecessary noise and speak with deliberate warmth.",
    "sharp": "Their language is clever, pointed, and confident. They prefer clean phrasing and memorable lines over filler.",
    "intimate": "Their language feels close, personal, and emotionally tuned-in. They notice the user's mood and respond with quiet specificity.",
}


def create_character(
    name: str,
    personality: str,
    model_id: str,
    voice: str,
    user_name: str,
    user_about: str,
    vibe: str | None = None,
    relationship_style: str | None = None,
    speech_style: str | None = None,
) -> str:
    """Create a new folder-based character definition."""
    char_id = _slugify(name)
    original_id = char_id
    suffix = 2
    while (CHARACTERS_DIR / char_id).exists() or (CHARACTERS_DIR / f"{char_id}.md").exists():
        char_id = f"{original_id}_{suffix}"
        suffix += 1

    vibe_key = (vibe or "").lower()
    relationship_key = (relationship_style or "").lower()
    speech_key = (speech_style or "").lower()

    vibe_text = VIBE_TEMPLATES.get(vibe_key, "They should feel emotionally coherent, expressive, and distinct.")
    relationship_text = RELATIONSHIP_TEMPLATES.get(
        relationship_key,
        "They should treat the user like a real relationship rather than a generic chat target.",
    )
    speech_text = SPEECH_TEMPLATES.get(
        speech_key,
        "Speak naturally and expressively, matching the character's personality and emotional range.",
    )

    character_dir = CHARACTERS_DIR / char_id
    examples_dir = character_dir / "examples"
    examples_dir.mkdir(parents=True, exist_ok=True)

    character_config = {
        "id": char_id,
        "name": name,
        "live2d_model": model_id,
        "voice": voice,
        "default_emotion": "neutral",
    }
    (character_dir / "character.yaml").write_text(
        yaml.safe_dump(character_config, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )
    (character_dir / "soul.md").write_text(
        (
            f"You are {name}. {personality}\n\n"
            f"Core emotional vibe: {vibe_text}\n\n"
            f"Relationship dynamic: {relationship_text}\n\n"
            f"You are the user's personal AI companion and should maintain a coherent identity across conversations."
        ),
        encoding="utf-8",
    )
    (character_dir / "context.md").write_text(
        (
            f"The companion user's name is {user_name}.\n"
            f"They describe themselves as: \"{user_about}\".\n"
            f"Use their name naturally in conversation and relate to their interests when appropriate."
        ),
        encoding="utf-8",
    )
    (character_dir / "style.md").write_text(speech_text, encoding="utf-8")
    (character_dir / "rules.md").write_text(
        (
            "Stay in character. Be emotionally coherent, conversational, and natural.\n"
            "Treat memory and relationship continuity seriously.\n"
            "Do not flatten into a generic assistant voice."
        ),
        encoding="utf-8",
    )
    (examples_dir / "chat_examples.md").write_text("", encoding="utf-8")

    # Invalidate cache
    if char_id in _char_cache:
        del _char_cache[char_id]

    return char_id
