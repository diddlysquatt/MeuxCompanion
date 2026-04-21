from __future__ import annotations

import random
import re


REPLY_STYLES = ("playful", "soft", "teasing", "grounding", "task-focused")
TONE_PREFERENCES = ("adaptive", *REPLY_STYLES)
IDLE_MODES = ("off", "light", "playful", "active_companion")
STAGE_PRESETS = ("default", "close", "soft_portrait", "playful")

TASK_KEYWORDS = {
    "bug",
    "debug",
    "error",
    "fix",
    "implement",
    "plan",
    "code",
    "build",
    "api",
    "config",
    "feature",
    "workflow",
    "pipeline",
    "list",
    "steps",
    "explain",
    "help",
}
EMOTIONAL_KEYWORDS = {
    "overwhelmed",
    "sad",
    "anxious",
    "upset",
    "lonely",
    "drained",
    "tired",
    "hurt",
    "stressed",
    "frustrated",
}
SOFT_KEYWORDS = {"miss", "sleepy", "gentle", "soft", "cozy", "cuddle"}
FLIRTY_KEYWORDS = {"babe", "baby", "cute", "hot", "sexy", "tease", "kiss", "flirty"}

STYLE_GUIDANCE = {
    "playful": "Keep the tone playful, breezy, and lightly flirty without getting corny.",
    "soft": "Keep the tone warm, easy, and affectionate with a gentler touch.",
    "teasing": "Keep the tone teasing, confident, and flirty while still helpful and grounded.",
    "grounding": "Keep the tone steady, reassuring, and emotionally grounded instead of overly bright.",
    "task-focused": "Keep the tone concise, useful, and practical while still sounding like Lilly.",
}

IDLE_PROMPT_BANKS = {
    "off": [],
    "light": [
        "The user has been quiet for a while. Send one short, warm, low-pressure message that feels natural and easy.",
        "Check in gently with one brief line that feels affectionate and calm, not needy or attention-seeking.",
        "Send one small, playful nudge that feels casual and human, then leave space.",
    ],
    "playful": [
        "The user has been quiet for a while. Send one short, flirty, playful line that feels fun and easygoing.",
        "Break the silence with one teasing little message that feels inviting, not pushy.",
        "Send a quick playful check-in with a little spark and personality, then stop.",
    ],
    "active_companion": [
        "The user has been away for a bit. Send one short companion-style message that feels warm, fun, and connected.",
        "Offer one small thought or question that feels like natural ongoing company, not an attention grab.",
        "Send one brief flirty companion check-in that feels alive and continuous without sounding needy.",
    ],
}


def _tokenize(text: str) -> set[str]:
    return {token.lower() for token in re.findall(r"[a-zA-Z0-9']+", text)}


def _normalize_preference(preference: str | None) -> str:
    if not preference:
        return "adaptive"
    normalized = preference.strip().lower().replace(" ", "_")
    if normalized in {"active companion", "active-companion"}:
        normalized = "active_companion"
    if normalized in REPLY_STYLES or normalized in IDLE_MODES or normalized == "adaptive":
        return normalized
    return "adaptive"


def resolve_response_mode(
    user_message: str,
    relationship_state: dict | None = None,
    tone_preference: str | None = "adaptive",
) -> dict:
    state = relationship_state or {}
    tokens = _tokenize(user_message)
    normalized_preference = _normalize_preference(tone_preference)
    affection = float(state.get("affection", 0.0) or 0.0)
    trust = float(state.get("trust", 0.0) or 0.0)

    explicit_task = bool(tokens & TASK_KEYWORDS) or (
        "?" in user_message and len(tokens) >= 12 and {"can", "could", "would"} & tokens
    )
    explicit_emotional = bool(tokens & EMOTIONAL_KEYWORDS)
    explicit_soft = bool(tokens & SOFT_KEYWORDS)
    explicit_flirty = bool(tokens & FLIRTY_KEYWORDS)

    if explicit_task:
        turn_kind = "task"
        style = "task-focused"
        response_length = "expanded"
    elif explicit_emotional:
        turn_kind = "emotional"
        style = "grounding" if tokens & {"overwhelmed", "sad", "hurt", "stressed", "frustrated"} else "soft"
        response_length = "short"
    else:
        turn_kind = "casual"
        response_length = "short"
        if explicit_flirty or (affection >= 0.65 and trust >= 0.55):
            style = "teasing"
        elif explicit_soft or affection >= 0.35:
            style = "soft"
        else:
            style = "playful"

    if normalized_preference in REPLY_STYLES and turn_kind != "task":
        style = normalized_preference
    elif normalized_preference == "task-focused":
        style = "task-focused"
        turn_kind = "task"
        response_length = "expanded"

    return {
        "style": style,
        "turn_kind": turn_kind,
        "response_length": response_length,
    }


def build_response_style_prompt(mode: dict) -> str:
    style = mode.get("style", "playful")
    turn_kind = mode.get("turn_kind", "casual")
    response_length = mode.get("response_length", "short")
    style_guidance = STYLE_GUIDANCE.get(style, STYLE_GUIDANCE["playful"])
    length_guidance = (
        "Default to 1-4 sentences unless the user clearly asked for depth."
        if response_length == "short"
        else "You can expand when useful, but stay focused and avoid rambling."
    )
    kind_guidance = {
        "casual": "Keep it natural and low-pressure rather than over-explaining.",
        "emotional": "Prioritize steadiness, warmth, and emotional clarity over cleverness.",
        "task": "Lead with useful action, structure, and direct help.",
    }.get(turn_kind, "Stay aligned with the user's current vibe and intent.")
    return "\n".join(
        [
            f"Active turn style: {style}.",
            style_guidance,
            kind_guidance,
            length_guidance,
        ]
    )


def get_idle_prompt_bank(idle_mode: str | None) -> list[str]:
    normalized = _normalize_preference(idle_mode)
    return list(IDLE_PROMPT_BANKS.get(normalized, IDLE_PROMPT_BANKS["light"]))


def choose_idle_prompt(
    idle_mode: str | None,
    *,
    rng: random.Random | None = None,
) -> str | None:
    prompts = get_idle_prompt_bank(idle_mode)
    if not prompts:
        return None
    chooser = rng or random
    return chooser.choice(prompts)


def summarize_companion_mode(
    *,
    tone_mode: str,
    idle_mode: str,
    reply_mode: str,
    stage_preset: str,
) -> str:
    return (
        f"Tone {tone_mode.replace('_', ' ')}, idle {idle_mode.replace('_', ' ')}, "
        f"replies {reply_mode.replace('_', ' ')}, stage {stage_preset.replace('_', ' ')}."
    )
