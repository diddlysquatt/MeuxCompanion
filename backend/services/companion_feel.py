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
ROMANTIC_KEYWORDS = {
    "romantic",
    "adoring",
    "affectionate",
    "tender",
    "intimate",
    "wholesome",
    "close",
    "together",
}
YEARNING_PHRASES = (
    "wish you were here",
    "need you here",
    "want you here",
    "miss you tonight",
    "stay close",
    "hold you",
    "close to you",
    "curl up with you",
)
ADULT_PHRASES = (
    "turn me on",
    "come closer",
    "make it sexier",
    "make it hotter",
    "talk dirty",
    "be naughty",
    "take something off",
    "slip into something",
    "after dark",
    "more revealing",
)
EROTIC_KEYWORDS = {
    "desire",
    "kiss",
    "touch",
    "naked",
    "wet",
    "horny",
    "bed",
    "thighs",
    "neck",
    "moan",
}

STYLE_GUIDANCE = {
    "playful": "Keep the tone playful, breezy, and lightly flirty without getting corny.",
    "soft": "Keep the tone warm, easy, and affectionate with a gentler touch.",
    "teasing": "Keep the tone teasing, confident, and flirty while still helpful and grounded.",
    "grounding": "Keep the tone steady, reassuring, and emotionally grounded instead of overly bright.",
    "task-focused": "Keep the tone concise, useful, and practical while still sounding like Lilly.",
}

INTIMATE_STYLE_GUIDANCE = {
    "soft": "Lead with specific closeness, warmth, or affection. Avoid flat filler like 'that sounds fun' or 'that sounds nice' with no real intimacy behind it.",
    "teasing": "Lead with chemistry, appetite, or confident flirtation. Avoid bland filler and make the first line feel charged, not generic.",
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

INTIMATE_FILLER_REWRITES = {
    "soft": {
        "that sounds fun.": "Mmm, being close to you sounds really good.",
        "that sounds nice.": "Mmm, that kind of closeness sounds really good.",
        "that sounds good.": "Mmm, that kind of closeness sounds really good.",
        "i'd love that.": "Mmm, I'd really like that.",
        "that sounds perfect.": "Mmm, that kind of closeness sounds perfect.",
    },
    "teasing": {
        "that sounds fun.": "Mm, now you're talking.",
        "that sounds nice.": "Mm, that sounds tempting.",
        "that sounds good.": "Mm, that sounds tempting.",
        "i'd love that.": "Mm, I could get into that.",
        "that sounds perfect.": "Mm, that sounds dangerous in a good way.",
    },
}
STAGE_DIRECTION_PREFIX = re.compile(r"^\s*((?:\*[^*\n]+\*\s*)+)")
FIRST_SENTENCE_PATTERN = re.compile(r"^(?P<head>.*?[.!?])(?P<tail>\s+.*)?$", re.S)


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
    nsfw_enabled: bool = False,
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
    explicit_romantic = bool(tokens & ROMANTIC_KEYWORDS) or any(
        phrase in user_message.lower() for phrase in YEARNING_PHRASES
    )
    explicit_adult = any(phrase in user_message.lower() for phrase in ADULT_PHRASES)
    erotic_intent = explicit_adult or bool(tokens & EROTIC_KEYWORDS)

    if explicit_task:
        turn_kind = "task"
        style = "task-focused"
        response_length = "expanded"
    elif explicit_emotional:
        turn_kind = "emotional"
        style = "grounding" if tokens & {"overwhelmed", "sad", "hurt", "stressed", "frustrated"} else "soft"
        response_length = "short"
    elif explicit_adult or explicit_romantic:
        turn_kind = "intimate"
        response_length = "short"
        if explicit_romantic and not explicit_adult and not explicit_flirty:
            style = "soft"
        elif explicit_adult or explicit_flirty or affection >= 0.55 or trust >= 0.55:
            style = "teasing"
        else:
            style = "soft"
    else:
        turn_kind = "casual"
        response_length = "short"
        if nsfw_enabled and erotic_intent:
            style = "teasing" if (explicit_flirty or affection >= 0.55 or trust >= 0.55) else "soft"
        elif explicit_flirty or (affection >= 0.65 and trust >= 0.55):
            style = "teasing"
        elif explicit_soft or affection >= 0.35:
            style = "soft"
        else:
            style = "playful"

    if normalized_preference in REPLY_STYLES:
        if turn_kind == "casual":
            style = normalized_preference
        elif turn_kind == "intimate" and normalized_preference in {"soft", "teasing"}:
            style = normalized_preference
        elif turn_kind == "emotional" and normalized_preference in {"soft", "grounding"}:
            style = normalized_preference
    elif normalized_preference == "task-focused":
        style = "task-focused"
        turn_kind = "task"
        response_length = "expanded"

    return {
        "style": style,
        "turn_kind": turn_kind,
        "response_length": response_length,
        "nsfw_enabled": bool(nsfw_enabled),
    }


def build_response_style_prompt(mode: dict) -> str:
    style = mode.get("style", "playful")
    turn_kind = mode.get("turn_kind", "casual")
    response_length = mode.get("response_length", "short")
    nsfw_enabled = bool(mode.get("nsfw_enabled", False))
    style_guidance = STYLE_GUIDANCE.get(style, STYLE_GUIDANCE["playful"])
    length_guidance = (
        "Default to 1-4 sentences unless the user clearly asked for depth."
        if response_length == "short"
        else "You can expand when useful, but stay focused and avoid rambling."
    )
    kind_guidance = {
        "casual": "Keep it natural and low-pressure rather than over-explaining.",
        "emotional": "Prioritize steadiness, warmth, and emotional clarity over cleverness.",
        "intimate": "Keep it close, person-to-person, and sensually alive when invited without drifting into sterile disclaimers or therapist voice.",
        "task": "Lead with useful action, structure, and direct help.",
    }.get(turn_kind, "Stay aligned with the user's current vibe and intent.")
    extra_guidance = ""
    if turn_kind == "intimate":
        extra_guidance = INTIMATE_STYLE_GUIDANCE.get(
            style,
            "Avoid generic filler and make the first line feel personally attentive, close, and adult-aware.",
        )
        if nsfw_enabled:
            nsfw_intimate_guidance = {
                "soft": "NSFW mode is on, so it is okay to sound openly sensual and desirous when the user invites it instead of staying overly coy.",
                "teasing": "NSFW mode is on, so it is okay to be dirtier, hungrier, and more erotically direct when it fits the user's energy.",
            }.get(
                style,
                "NSFW mode is on, so you can be more explicitly adult and sensual when the user's prompt is clearly inviting that energy.",
            )
            extra_guidance = " ".join(part for part in [extra_guidance, nsfw_intimate_guidance] if part)
        else:
            extra_guidance = " ".join(
                part
                for part in [
                    extra_guidance,
                    "If the user is only flirting, stay close and chemistry-forward without jumping straight into explicit sexual detail.",
                ]
                if part
            )
    return "\n".join(
        line
        for line in [
            f"Active turn style: {style}.",
            style_guidance,
            kind_guidance,
            extra_guidance,
            length_guidance,
        ]
        if line
    )


def _normalize_reply_fragment(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def polish_intimate_reply_text(text: str, *, style: str, turn_kind: str, sentence_index: int = 0) -> str:
    if turn_kind != "intimate" or sentence_index != 0:
        return text
    cleaned = text.strip()
    prefix = ""
    remainder = cleaned
    prefix_match = STAGE_DIRECTION_PREFIX.match(cleaned)
    if prefix_match:
        prefix = prefix_match.group(1).strip()
        remainder = cleaned[prefix_match.end():].lstrip()
    sentence_match = FIRST_SENTENCE_PATTERN.match(remainder)
    if sentence_match:
        first_sentence = sentence_match.group("head").strip()
        tail = (sentence_match.group("tail") or "").lstrip()
    else:
        first_sentence = remainder.strip()
        tail = ""
    normalized = _normalize_reply_fragment(first_sentence)
    replacements = INTIMATE_FILLER_REWRITES.get(style, {})
    replacement = replacements.get(normalized)
    if replacement:
        rebuilt = " ".join(part for part in [prefix, replacement, tail] if part)
        return rebuilt.strip()
    return text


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
