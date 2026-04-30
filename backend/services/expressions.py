import json
import re
from pathlib import Path

MAPPINGS_DIR = Path(__file__).parent.parent.parent / "models" / "expression_mappings"

GLOBAL_EXPRESSIONS = [
    "neutral",
    "soft_smile",
    "happy",
    "laugh",
    "playful",
    "teasing",
    "flirty",
    "sultry",
    "dreamy",
    "shy",
    "wink",
    "sad",
    "angry",
    "surprised",
    "excited",
    "curious",
    "thinking",
    "focused",
    "serious",
    "tender",
    "reassuring",
    "proud",
    "mischievous",
    "sleepy",
    "pouting",
    "concerned",
    "longing",
    "skeptical",
    "relieved",
    "talking",
    "embarrassed",
    "blush",
    "smirk",
    "soft",
    "warm",
]

# In-memory cache for expression mappings
_mapping_cache: dict[str, dict[str, str]] = {}

TEASING_FAMILY = {"teasing", "flirty", "sultry", "smirk", "blush", "wink", "dreamy", "longing"}
SOFT_FAMILY = {"soft_smile", "soft", "tender", "reassuring", "warm", "dreamy", "shy", "sleepy", "relieved", "longing"}
PLAYFUL_FAMILY = {"playful", "happy", "laugh", "mischievous", "excited", "wink", "smirk"}
GROUNDING_FAMILY = {"reassuring", "tender", "soft_smile", "concerned", "relieved", "warm"}
TASK_FAMILY = {"focused", "thinking", "serious", "curious"}

DIRECT_EXPRESSION_HINTS: list[tuple[str, tuple[str, ...]]] = [
    ("sultry", ("come closer", "sultry", "seductive", "smolder", "smoulder", "hungry for", "starved for", "desire", "tempt me")),
    ("smirk", ("smirk", "naughty little", "knowing look", "crooked smile", "bossy", "commanding", "dominant", "smug")),
    ("blush", ("blush", "blushing", "flush", "flushed")),
    ("wink", ("wink", "winky")),
    ("laugh", ("haha", "lol", "lmao", "laugh", "laughing")),
    ("reassuring", ("it's okay", "its okay", "breathe", "i'm here", "im here", "you've got this", "you got this")),
    ("tender", ("come here", "with you", "hold you", "stay close", "gentle with you", "romantic", "affectionate", "adore you", "kiss you", "close to you", "leans in", "lean in closer", "near you", "your warmth", "wrapped up together")),
    ("sleepy", ("sleepy", "drowsy", "bedtime", "ready for bed", "rest those eyes")),
    ("focused", ("step by step", "first,", "first ", "next,", "next ", "here's", "here is", "let's fix", "lets fix")),
    ("curious", ("tell me more", "what if", "hmm", "curious")),
    ("playful", ("playful", "cheeky", "trouble", "mischief", "little menace")),
    ("mischievous", ("bratty", "brat", "troublemaker", "tease you", "little trouble", "being bad")),
    ("teasing", ("tease", "teasing", "behave", "bad boy", "bad girl", "sexier", "naughty")),
    ("flirty", ("flirty", "pretty thing", "sweet thing", "cutie", "gorgeous", "hot", "sexy")),
    ("soft_smile", ("soft", "gentle", "cozy", "sweet", "easy", "easygoing", "innocent", "wholesome")),
    ("longing", ("miss you", "wish you were here", "need you here", "want you here", "aching for you", "thinking about you all night")),
]
LOW_SIGNAL_STAGE_DIRECTION_HINTS = {
    "soft",
    "gentle",
    "cozy",
    "sweet",
    "easy",
    "easygoing",
    "innocent",
    "wholesome",
    "warm",
}


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def _normalize_expression_name(expression: str | None) -> str | None:
    if not expression:
        return None
    normalized = str(expression).strip().lower().replace("-", "_").replace(" ", "_")
    if normalized in GLOBAL_EXPRESSIONS:
        return normalized
    return None


def _strip_stage_directions(text: str) -> str:
    stripped = re.sub(r"\*[^*]+\*", " ", text)
    stripped = re.sub(r"\([^)]*\)", " ", stripped)
    return re.sub(r"\s+", " ", stripped).strip()


def _find_direct_expression_hint_details(text: str) -> tuple[str | None, str | None, str | None]:
    normalized_text = _normalize_text(text)
    spoken_text = _normalize_text(_strip_stage_directions(text))
    for expression, hints in DIRECT_EXPRESSION_HINTS:
        for hint in hints:
            if hint in spoken_text:
                return expression, "spoken", hint
    for expression, hints in DIRECT_EXPRESSION_HINTS:
        for hint in hints:
            if hint in normalized_text:
                return expression, "stage", hint
    return None, None, None


def find_direct_expression_hint(text: str) -> str | None:
    expression, _, _ = _find_direct_expression_hint_details(text)
    return expression


def infer_expression(
    text: str,
    *,
    response_mode: dict | None = None,
    turn_kind: str | None = None,
    current_expression: str | None = None,
) -> str:
    normalized_text = _normalize_text(text)
    normalized_current = _normalize_expression_name(current_expression)
    resolved_turn_kind = turn_kind or (response_mode or {}).get("turn_kind") or "casual"
    style = str((response_mode or {}).get("style") or "playful")
    nsfw_enabled = bool((response_mode or {}).get("nsfw_enabled", False))

    direct_hint, direct_hint_source, direct_hint_phrase = _find_direct_expression_hint_details(text)
    if direct_hint:
        if direct_hint_source == "stage" and direct_hint_phrase in LOW_SIGNAL_STAGE_DIRECTION_HINTS:
            direct_hint = None
        else:
            return direct_hint

    if normalized_text.endswith("?") and resolved_turn_kind == "casual":
        return "curious"

    if normalized_text.count("!") >= 2:
        if style == "teasing":
            return "teasing"
        if style == "playful":
            return "excited"

    if resolved_turn_kind == "task":
        if normalized_current in TASK_FAMILY:
            return normalized_current
        return "focused"

    if resolved_turn_kind == "emotional":
        if normalized_current in GROUNDING_FAMILY:
            return normalized_current
        if style == "soft":
            return "tender"
        return "reassuring"

    if resolved_turn_kind == "intimate":
        if style == "soft":
            if normalized_current in SOFT_FAMILY:
                return normalized_current
            if any(phrase in normalized_text for phrase in ("miss", "close tonight", "wish you were here", "need you here", "hold you", "stay close")):
                return "longing"
            if nsfw_enabled and any(
                phrase in normalized_text
                for phrase in ("want you", "all over you", "can't wait", "need more", "touch you", "closer to me")
            ):
                return "dreamy"
            return "tender"
        if normalized_current in TEASING_FAMILY:
            return normalized_current
        if any(phrase in normalized_text for phrase in ("tempting", "very into that", "make it hotter", "more revealing", "come here tonight")):
            return "sultry"
        if nsfw_enabled and any(
            phrase in normalized_text
            for phrase in ("get into that", "good for me", "want that", "need that", "into that tonight")
        ):
            return "sultry"
        if nsfw_enabled:
            return "sultry"
        return "flirty"

    if style == "teasing":
        if normalized_current in TEASING_FAMILY or normalized_current in PLAYFUL_FAMILY:
            return normalized_current
        return "teasing"
    if style == "soft":
        if normalized_current in SOFT_FAMILY:
            return normalized_current
        return "soft_smile"
    if style == "grounding":
        if normalized_current in GROUNDING_FAMILY:
            return normalized_current
        return "reassuring"
    if style == "task-focused":
        if normalized_current in TASK_FAMILY:
            return normalized_current
        return "focused"
    if style == "playful":
        if normalized_current in PLAYFUL_FAMILY or normalized_current in TEASING_FAMILY:
            return normalized_current
        return "playful"

    generic_positive = any(
        phrase in normalized_text
        for phrase in ("love that", "sounds fun", "yes please", "absolutely", "perfect", "so good")
    )
    if generic_positive:
        if (
            normalized_current
            and normalized_current != "neutral"
            and (
                normalized_current in PLAYFUL_FAMILY
                or normalized_current in TEASING_FAMILY
                or normalized_current in SOFT_FAMILY
            )
        ):
            return normalized_current
        return "happy"

    if normalized_current and normalized_current != "neutral":
        return normalized_current
    return "soft_smile"


def ensure_mappings_dir():
    MAPPINGS_DIR.mkdir(parents=True, exist_ok=True)


def get_expression_mapping(model_id: str) -> dict[str, str]:
    """Load expression mapping for a model (cached)."""
    if model_id in _mapping_cache:
        return _mapping_cache[model_id]

    ensure_mappings_dir()
    path = MAPPINGS_DIR / f"{model_id}.json"
    if path.exists():
        try:
            mapping = json.loads(path.read_text(encoding="utf-8"))
            _mapping_cache[model_id] = mapping
            return mapping
        except (json.JSONDecodeError, ValueError):
            pass

    _mapping_cache[model_id] = {}
    return {}


def save_expression_mapping(model_id: str, mapping: dict[str, str]):
    """Save expression mapping for a model (updates cache)."""
    ensure_mappings_dir()
    path = MAPPINGS_DIR / f"{model_id}.json"
    path.write_text(json.dumps(mapping, indent=2, ensure_ascii=False), encoding="utf-8")
    _mapping_cache[model_id] = mapping


def resolve_expression(model_id: str, global_name: str) -> str:
    """Resolve a global expression name to the actual model expression ID (cached)."""
    mapping = get_expression_mapping(model_id)
    if global_name in mapping and mapping[global_name]:
        return mapping[global_name]
    return global_name


def get_model_raw_expressions(model_id: str) -> list[str]:
    """Get the raw expression names from a model's files (for the mapping UI)."""
    from backend.services.character import _find_model3_json, MODELS_DIR, VRM_MODELS_DIR, _detect_model_type

    model_type = _detect_model_type(model_id)

    if model_type == "live2d":
        model_dir = MODELS_DIR / model_id
        model3_path = _find_model3_json(model_dir)
        if not model3_path:
            return []
        try:
            data = json.loads(model3_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, ValueError):
            return []
        exprs = data.get("FileReferences", {}).get("Expressions", [])
        return [e.get("Name", "") for e in exprs if e.get("Name")]

    if model_type == "vrm":
        return ["happy", "angry", "sad", "relaxed", "surprised", "neutral",
                "aa", "ih", "ou", "ee", "oh", "blink"]

    return []
