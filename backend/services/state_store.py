import json
import re
from datetime import datetime, timezone

from backend.services.memory_store import ensure_memory_store, get_memory_dir

POSITIVE_TOKENS = {"thanks", "thank", "love", "great", "awesome", "helpful", "sweet", "nice"}
NEGATIVE_TOKENS = {"hate", "annoying", "bad", "upset", "angry", "frustrated", "sad"}
ATTACHMENT_TOKENS = {"remember", "miss", "stay", "together", "companion", "care"}

DEFAULT_VISUAL_STATE = {
    "asset_id": None,
    "outfit_id": None,
    "outfit_name": "",
    "category": None,
    "expression": None,
    "source": "",
    "updated_at": None,
}

VISUAL_STATE_FIELDS = ("asset_id", "outfit_id", "outfit_name", "category", "expression")


def _clamp(value: float, minimum: float = 0.0, maximum: float = 1.0) -> float:
    return max(minimum, min(maximum, value))


def _to_float(value: object, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _state_path(character_id: str, user_id: str | None = None):
    ensure_memory_store(character_id, user_id)
    return get_memory_dir(character_id, user_id) / "state.json"


def _normalize_optional_string(value: object) -> str | None:
    if value is None:
        return None
    normalized = str(value).strip()
    return normalized or None


def _normalize_visual_state(value: object, current: dict | None = None) -> dict:
    current_state = dict(DEFAULT_VISUAL_STATE)
    if current:
        current_state.update(current)
    if not isinstance(value, dict):
        return current_state

    merged = dict(current_state)
    for field in ("asset_id", "outfit_id", "category", "expression"):
        if field in value:
            merged[field] = _normalize_optional_string(value.get(field))
    for field in ("outfit_name", "source"):
        if field in value:
            merged[field] = str(value.get(field) or "").strip()
    merged["updated_at"] = value.get("updated_at") or current_state.get("updated_at")
    return merged


def _visual_state_signature(value: dict | None) -> tuple:
    normalized = _normalize_visual_state(value)
    return tuple(normalized.get(field) for field in VISUAL_STATE_FIELDS)


def _has_meaningful_visual_state(value: dict | None) -> bool:
    normalized = _normalize_visual_state(value)
    return any(normalized.get(field) for field in VISUAL_STATE_FIELDS)


def load_character_state(character_id: str, user_id: str | None = None) -> dict:
    path = _state_path(character_id, user_id)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        data = {}

    return {
        "trust": _to_float(data.get("trust"), 0.0),
        "affection": _to_float(data.get("affection"), 0.0),
        "mood": str(data.get("mood", "neutral")),
        "energy": _to_float(data.get("energy"), 0.7),
        "relationship_summary": str(data.get("relationship_summary", "")).strip(),
        "visual_state": _normalize_visual_state(data.get("visual_state")),
        "previous_visual_state": _normalize_visual_state(data.get("previous_visual_state")),
        "updated_at": data.get("updated_at"),
    }


def save_character_state(character_id: str, state: dict, user_id: str | None = None) -> dict:
    current = load_character_state(character_id, user_id)
    merged = {
        "trust": _clamp(_to_float(state.get("trust", current["trust"]), current["trust"])),
        "affection": _clamp(_to_float(state.get("affection", current["affection"]), current["affection"])),
        "mood": str(state.get("mood", current["mood"])) or "neutral",
        "energy": _clamp(_to_float(state.get("energy", current["energy"]), current["energy"])),
        "relationship_summary": str(state.get("relationship_summary", current["relationship_summary"])).strip(),
        "visual_state": _normalize_visual_state(state.get("visual_state"), current.get("visual_state")),
        "previous_visual_state": _normalize_visual_state(
            state.get("previous_visual_state"),
            current.get("previous_visual_state"),
        ),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if state.get("visual_state") is not None:
        merged["visual_state"]["updated_at"] = merged["updated_at"]
    if state.get("previous_visual_state") is not None:
        merged["previous_visual_state"]["updated_at"] = merged["updated_at"]
    _state_path(character_id, user_id).write_text(json.dumps(merged, indent=2), encoding="utf-8")
    return merged


def reset_character_state(character_id: str, user_id: str | None = None) -> dict:
    return save_character_state(
        character_id,
        {
            "trust": 0.0,
            "affection": 0.0,
            "mood": "neutral",
            "energy": 0.7,
            "relationship_summary": "",
            "visual_state": dict(DEFAULT_VISUAL_STATE),
            "previous_visual_state": dict(DEFAULT_VISUAL_STATE),
        },
        user_id=user_id,
    )


def update_character_visual_state(
    character_id: str,
    visual_state: dict,
    user_id: str | None = None,
) -> dict:
    current = load_character_state(character_id, user_id)
    next_visual_state = _normalize_visual_state(visual_state, current.get("visual_state"))
    current_visual_state = current.get("visual_state")
    state_patch: dict[str, dict] = {"visual_state": next_visual_state}
    if _visual_state_signature(next_visual_state) != _visual_state_signature(current_visual_state):
        if _has_meaningful_visual_state(current_visual_state):
            state_patch["previous_visual_state"] = current_visual_state
    return save_character_state(character_id, state_patch, user_id=user_id)


def update_character_visual_state_from_action(
    character_id: str,
    action: dict | None,
    user_id: str | None = None,
) -> dict:
    if not action:
        return load_character_state(character_id, user_id)

    visual_patch = {
        "asset_id": action.get("preview_asset_id"),
        "outfit_id": action.get("outfit_id"),
        "outfit_name": action.get("outfit_name") or "",
        "category": action.get("category"),
        "expression": action.get("expression_key"),
        "source": action.get("source") or "user_request",
    }
    return update_character_visual_state(character_id, visual_patch, user_id=user_id)


def update_character_reply_expression(
    character_id: str,
    expression: str | None,
    *,
    source: str = "assistant_reply",
    user_id: str | None = None,
) -> dict:
    normalized_expression = _normalize_optional_string(expression)
    if not normalized_expression:
        return load_character_state(character_id, user_id)

    current = load_character_state(character_id, user_id)
    current_visual_state = _normalize_visual_state(current.get("visual_state"))
    next_visual_state = dict(current_visual_state)
    next_visual_state["expression"] = normalized_expression
    next_visual_state["source"] = source
    return save_character_state(character_id, {"visual_state": next_visual_state}, user_id=user_id)


def update_character_state_from_exchange(
    character_id: str,
    user_message: str,
    assistant_message: str,
    user_id: str | None = None,
) -> dict:
    state = load_character_state(character_id, user_id)
    user_tokens = {token.lower() for token in re.findall(r"[a-zA-Z0-9']+", user_message)}
    assistant_tokens = {token.lower() for token in re.findall(r"[a-zA-Z0-9']+", assistant_message)}

    trust = state["trust"]
    affection = state["affection"]
    energy = state["energy"]
    mood = state["mood"]
    summary = state["relationship_summary"]

    if user_tokens & POSITIVE_TOKENS:
        trust += 0.04
        affection += 0.05
        mood = "warm"
    if user_tokens & NEGATIVE_TOKENS:
        trust -= 0.01
        energy = max(0.35, energy - 0.03)
        mood = "concerned"
    if user_tokens & ATTACHMENT_TOKENS:
        affection += 0.03
        trust += 0.02
    if "proud" in assistant_tokens or "glad" in assistant_tokens:
        affection += 0.01

    if trust >= 0.7 and affection >= 0.7:
        summary = "The relationship feels close, trusting, and emotionally open."
    elif trust >= 0.4 or affection >= 0.4:
        summary = "The relationship is growing warmer and more familiar over time."
    elif summary == "":
        summary = "The relationship is still early and getting to know each other."

    return save_character_state(
        character_id,
        {
            "trust": trust,
            "affection": affection,
            "mood": mood,
            "energy": energy,
            "relationship_summary": summary,
        },
        user_id=user_id,
    )


def format_state_prompt(state: dict) -> str:
    relationship_summary = state.get("relationship_summary", "").strip()
    visual_state = _normalize_visual_state(state.get("visual_state"))
    previous_visual_state = _normalize_visual_state(state.get("previous_visual_state"))
    lines = [
        "Current relational state:",
        f"- Mood: {state.get('mood', 'neutral')}",
        f"- Trust: {state.get('trust', 0.0):.2f}",
        f"- Affection: {state.get('affection', 0.0):.2f}",
        f"- Energy: {state.get('energy', 0.7):.2f}",
    ]
    if relationship_summary:
        lines.append(f"- Relationship summary: {relationship_summary}")

    def describe_visual(value: dict) -> list[str]:
        visual_bits: list[str] = []
        if value.get("outfit_name"):
            visual_bits.append(f"Outfit: {value['outfit_name']}")
        elif value.get("category"):
            visual_bits.append(f"Look category: {value['category']}")
        if value.get("expression"):
            visual_bits.append(f"Face/expression: {str(value['expression']).replace('_', ' ')}")
        return visual_bits

    visual_bits = describe_visual(visual_state)
    if visual_bits:
        lines.append("- Current visual presentation: " + "; ".join(visual_bits))
        lines.append("- Treat this as Lilly's current appearance unless the user asks to change it.")
    previous_visual_bits = describe_visual(previous_visual_state)
    if previous_visual_bits:
        lines.append("- Previous visual presentation: " + "; ".join(previous_visual_bits))
        lines.append("- Use this only for follow-ups like going back, softening, or adjusting the last look.")
    lines.append("Let this influence tone naturally, but do not mention numeric values directly.")
    return "\n".join(lines)
