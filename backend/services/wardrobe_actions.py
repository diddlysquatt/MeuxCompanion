from __future__ import annotations

import re

from backend.services.avatar_assets import (
    EXPRESSION_ALIAS_MAP,
    PORTRAIT_EXPRESSION_PRESETS,
    list_avatar_assets,
    list_avatar_outfits,
)
from backend.services.state_store import load_character_state

VISUAL_REQUEST_HINTS = {
    "wear",
    "wearing",
    "outfit",
    "look",
    "clothes",
    "change",
    "switch",
    "dress",
    "style",
    "put",
    "into",
    "try",
    "show",
    "be",
    "vibe",
    "mode",
}
REQUEST_INTENT_HINTS = {
    "can",
    "could",
    "would",
    "want",
    "need",
    "please",
    "show",
    "give",
    "make",
    "keep",
    "take",
    "lose",
    "remove",
    "try",
    "turn",
    "lean",
    "go",
    "do",
    "something",
    "more",
}
DIRECT_LOOK_PATTERNS = (
    "change into",
    "switch into",
    "switch to",
    "slip into",
    "put on",
    "put her in",
    "dress her in",
    "throw on",
    "try on",
    "wear the",
    "wear something",
    "give me",
    "make it",
    "how about",
    "go with",
    "something more",
    "a little more",
    "more of an",
    "more of a",
)
HARD_SWITCH_PATTERNS = (
    "change into",
    "switch into",
    "switch to",
    "put on",
    "wear the",
    "wear something",
)
CATEGORY_HINTS = {
    "canonical": {"default", "signature", "main", "usual", "classic"},
    "casual": {"casual", "everyday", "relaxed", "easy", "laid back", "chill", "comfortable", "weekend"},
    "office": {"office", "work", "business", "professional", "boss", "secretary", "glasses", "classy", "elegant", "polished", "sharp"},
    "teasing": {"teasing", "spicy", "spicier", "sexy", "sexier", "hot", "hotter", "naughty", "dirty", "tempting", "bombshell", "provocative", "sassy"},
    "soft": {"soft", "sweet", "gentle", "cozy", "cute", "comfortable", "softer", "cuter", "innocent", "wholesome", "romantic"},
    "bedroom": {"bedroom", "boudoir", "after dark", "after hours", "late night", "midnight", "bedtime", "night in", "intimate", "private"},
    "lingerie": {"lingerie", "lace", "lacy", "slip", "silk", "sheer", "garter", "bralette", "corset", "nightie", "underwear", "revealing", "barely there"},
    "beach": {"beach", "swim", "poolside", "bikini", "swimsuit", "vacation", "sunny", "resort"},
}
CATEGORY_FALLBACKS = {
    "bedroom": ("teasing", "soft", "canonical"),
    "lingerie": ("teasing", "soft", "canonical"),
    "beach": ("casual", "teasing", "canonical"),
    "soft": ("casual", "canonical"),
    "teasing": ("bedroom", "lingerie", "canonical"),
}
CATEGORY_EXPRESSION_DEFAULTS = {
    "canonical": "neutral",
    "casual": "playful",
    "office": "focused",
    "teasing": "teasing",
    "soft": "soft_smile",
    "bedroom": "sultry",
    "lingerie": "sultry",
    "beach": "playful",
}
EXPRESSION_HINTS = {
    "look",
    "face",
    "expression",
    "eyes",
    "smile",
    "mood",
    "grin",
    "smirk",
}
DIRECT_EXPRESSION_REQUEST_KEYS = {
    "flirty",
    "sultry",
    "teasing",
    "smirk",
    "longing",
    "tender",
    "soft_smile",
    "playful",
    "dreamy",
    "mischievous",
    "shy",
    "blush",
}
GENERIC_PRECEDENCE_VARIANTS = {
    "smile",
    "smiling",
    "warm",
}
REVERT_PATTERNS = (
    "go back",
    "switch back",
    "change back",
    "put it back",
    "undo that",
    "undo it",
    "previous look",
    "previous outfit",
    "last look",
    "last outfit",
    "before that",
    "what you had before",
)
KEEP_CURRENT_PATTERNS = (
    "keep the outfit",
    "keep this outfit",
    "keep the look",
    "keep this look",
    "keep the vibe",
    "keep this vibe",
    "keep the style",
    "keep this style",
    "same outfit",
    "same look",
    "same clothes",
    "same vibe",
    "same style",
    "just the face",
    "just the expression",
    "without changing the outfit",
    "without changing the look",
)
KEEP_EXPRESSION_PATTERNS = (
    "same face",
    "same expression",
    "same smile",
    "keep the face",
    "keep that face",
    "keep her face",
    "keep the expression",
    "keep that expression",
    "keep her expression",
    "keep the smile",
    "keep that smile",
    "keep her smile",
    "with the same face",
    "with the same expression",
    "with the same smile",
    "without changing the face",
    "without changing her face",
    "without changing the expression",
    "without changing her expression",
)
KEEP_SMILE_PATTERNS = (
    "same smile",
    "keep the smile",
    "keep that smile",
    "keep her smile",
    "with the same smile",
)
KEEP_VIBE_PATTERNS = (
    "same vibe",
    "keep the vibe",
    "keep this vibe",
    "same energy",
    "keep the energy",
    "same mood",
    "keep the mood",
)
RELATIVE_EXPRESSION_PATTERNS = {
    "teasing": (
        "sexier",
        "spicier",
        "naughtier",
        "dirtier",
        "more tempting",
        "more daring",
        "a little more daring",
        "a bit more daring",
        "bolder",
        "more provocative",
        "racier",
        "riskier",
    ),
    "sultry": (
        "hotter",
        "more seductive",
        "more sensual",
        "more sultry",
        "bedroom eyes",
        "more intense",
        "hungrier",
        "more hungry",
    ),
    "soft_smile": ("softer", "sweeter", "cuter", "more wholesome", "more gentle", "more innocent"),
    "dreamy": ("dreamier", "more dreamy", "dreamy eyes", "more hazy", "more dazed"),
    "tender": ("gentler", "more romantic", "more tender", "more affectionate"),
    "longing": ("more needy", "needier", "more adoring", "more yearning", "more wistful"),
    "playful": ("more playful", "more fun", "lighter"),
    "mischievous": ("more mischievous", "cheekier", "more bratty"),
    "shy": ("more shy", "shyer", "more demure", "more innocent looking"),
    "smirk": ("more dominant", "more commanding", "more smug", "more confident"),
    "focused": ("more focused",),
    "serious": ("more serious",),
}
RELATIVE_CATEGORY_PATTERNS = {
    "office": (
        "more professional",
        "more polished",
        "more put together",
        "dress it up",
        "make it classier",
        "make it more elegant",
        "clean it up",
    ),
    "casual": (
        "more casual",
        "more relaxed",
        "more chill",
        "more laid back",
        "dress it down",
        "make it more easygoing",
        "make it more everyday",
    ),
    "soft": (
        "tone it down",
        "dial it back",
        "less intense",
        "less sexy",
        "less spicy",
        "more subtle",
        "make it sweeter",
        "make it more innocent",
        "keep it wholesome",
    ),
    "bedroom": ("more after dark", "more late night", "more intimate", "something for later", "after hours"),
    "lingerie": (
        "more revealing",
        "more exposed",
        "show more skin",
        "skimpier",
        "less covered",
        "less clothing",
        "more barely there",
        "more lacy",
        "more sheer",
        "take something off",
        "lose a layer",
        "strip it back",
    ),
    "canonical": ("signature look", "default look"),
}


def _normalize_text(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def _tokenize(value: str) -> set[str]:
    return {token for token in re.findall(r"[a-z0-9']+", value.lower()) if token}


def _score_name_match(message_normalized: str, message_tokens: set[str], candidate: str) -> float:
    candidate_normalized = _normalize_text(candidate)
    if not candidate_normalized:
        return 0.0
    if candidate_normalized in message_normalized:
        return 4.0 + len(candidate_normalized.split()) * 0.25
    candidate_tokens = set(candidate_normalized.split())
    overlap = len(message_tokens & candidate_tokens)
    if not overlap:
        return 0.0
    return overlap + overlap / max(len(candidate_tokens), 1)


def _expression_phrase_boost(message_normalized: str, variant: str) -> float:
    normalized_variant = _normalize_text(variant)
    if not normalized_variant:
        return 0.0
    escaped_variant = re.escape(normalized_variant)
    escaped_hints = "|".join(sorted(re.escape(hint) for hint in EXPRESSION_HINTS))
    if re.search(rf"\b{escaped_variant}\s+(?:{escaped_hints})\b", message_normalized):
        return 3.5
    if re.search(rf"\b(?:{escaped_hints})\s+{escaped_variant}\b", message_normalized):
        return 2.5
    return 0.0


def _raw_expression_boost(message_normalized: str, raw_key: str) -> float:
    raw_phrase = _normalize_text(raw_key.replace("_", " "))
    if not raw_phrase:
        return 0.0
    if re.search(rf"\b{re.escape(raw_phrase)}\b", message_normalized):
        return 4.0
    return 0.0


def _expression_variants(raw_key: str) -> set[str]:
    variants = {
        raw_key,
        raw_key.replace("_", " "),
    }
    for alias, mapped in EXPRESSION_ALIAS_MAP.items():
        if mapped == raw_key:
            variants.add(alias)
            variants.add(alias.replace("_", " "))
    return variants


def _score_expression_candidate(message_normalized: str, message_tokens: set[str], raw_key: str) -> float:
    return max(
        _score_name_match(message_normalized, message_tokens, variant) +
        _expression_phrase_boost(message_normalized, variant)
        for variant in _expression_variants(raw_key)
    ) + _raw_expression_boost(message_normalized, raw_key)


def _expression_latest_position(message_normalized: str, raw_key: str) -> int:
    best_position = -1
    for variant in _expression_variants(raw_key):
        normalized_variant = _normalize_text(variant)
        if not normalized_variant:
            continue
        best_position = max(best_position, message_normalized.rfind(normalized_variant))
    return best_position


def _expression_precedence_position(message_normalized: str, raw_key: str) -> int:
    best_position = -1
    for variant in _expression_variants(raw_key):
        normalized_variant = _normalize_text(variant)
        if not normalized_variant or normalized_variant in GENERIC_PRECEDENCE_VARIANTS:
            continue
        best_position = max(best_position, message_normalized.rfind(normalized_variant))
    return best_position


def _resolve_expression(message_normalized: str, message_tokens: set[str]) -> str | None:
    best_key = None
    best_score = 0.0
    for raw_key in PORTRAIT_EXPRESSION_PRESETS:
        score = _score_expression_candidate(message_normalized, message_tokens, raw_key)
        if score > best_score:
            best_key = raw_key
            best_score = score
    if best_score <= 0:
        return None
    if not (message_tokens & EXPRESSION_HINTS or best_key in DIRECT_EXPRESSION_REQUEST_KEYS):
        return None
    return best_key


def _resolve_direct_expression_with_position(
    message_normalized: str,
    message_tokens: set[str],
) -> tuple[str | None, int]:
    best_key = None
    best_score = 0.0
    best_position = -1
    best_specific_key = None
    best_specific_score = 0.0
    best_specific_position = -1
    for raw_key in PORTRAIT_EXPRESSION_PRESETS:
        score = _score_expression_candidate(message_normalized, message_tokens, raw_key)
        if score <= 0:
            continue
        position = _expression_latest_position(message_normalized, raw_key)
        if score > best_score or (score == best_score and position > best_position):
            best_key = raw_key
            best_score = score
            best_position = position
        specific_position = _expression_precedence_position(message_normalized, raw_key)
        if raw_key in DIRECT_EXPRESSION_REQUEST_KEYS and specific_position >= 0 and (
            specific_position > best_specific_position or
            (specific_position == best_specific_position and score > best_specific_score)
        ):
            best_specific_key = raw_key
            best_specific_score = score
            best_specific_position = specific_position
    if best_score <= 0:
        return None, -1
    if best_specific_key:
        best_key = best_specific_key
        best_position = best_specific_position
    if not (message_tokens & EXPRESSION_HINTS or best_key in DIRECT_EXPRESSION_REQUEST_KEYS):
        return None, -1
    return best_key, best_position


def _has_visual_request_intent(
    message_normalized: str,
    message_tokens: set[str],
    *,
    best_outfit_score: float,
    best_category_score: float,
    expression_key: str | None,
) -> bool:
    if (message_tokens & VISUAL_REQUEST_HINTS) or any(pattern in message_normalized for pattern in DIRECT_LOOK_PATTERNS):
        return True
    if any(pattern in message_normalized for patterns in RELATIVE_CATEGORY_PATTERNS.values() for pattern in patterns):
        return True
    if any(pattern in message_normalized for patterns in RELATIVE_EXPRESSION_PATTERNS.values() for pattern in patterns):
        return True
    if any(pattern in message_normalized for pattern in KEEP_CURRENT_PATTERNS):
        return True
    if not ((message_tokens & REQUEST_INTENT_HINTS) or "look like" in message_normalized):
        return False
    return bool(expression_key) or best_outfit_score >= 1.5 or best_category_score >= 1.5


def _select_category_preview_asset(assets: list[dict], category: str) -> dict | None:
    category_candidates = (category, *CATEGORY_FALLBACKS.get(category, ()))
    for candidate_category in category_candidates:
        usable_assets = [
            asset
            for asset in assets
            if asset.get("category") == candidate_category
            and not asset.get("expression_variant_of")
            and asset.get("image_usable", True)
        ]
        fallback_assets = [
            asset
            for asset in assets
            if asset.get("category") == candidate_category and not asset.get("expression_variant_of")
        ]
        preview_asset = (
            next((asset for asset in usable_assets if asset.get("is_primary")), None)
            or (usable_assets[0] if usable_assets else None)
            or next((asset for asset in fallback_assets if asset.get("is_primary")), None)
            or (fallback_assets[0] if fallback_assets else None)
        )
        if preview_asset:
            return preview_asset
    return None


def _infer_category_expression(category: str | None) -> str | None:
    if not category:
        return None
    return CATEGORY_EXPRESSION_DEFAULTS.get(str(category).strip().lower())


def _has_meaningful_visual_state(visual_state: dict | None) -> bool:
    if not isinstance(visual_state, dict):
        return False
    return any(
        str(visual_state.get(field) or "").strip()
        for field in ("asset_id", "outfit_id", "outfit_name", "category", "expression")
    )


def _is_revert_request(message_normalized: str, message_tokens: set[str]) -> bool:
    if any(pattern in message_normalized for pattern in REVERT_PATTERNS):
        return True
    return "back" in message_tokens and bool(message_tokens & {"go", "switch", "change", "put"})


def _has_hard_switch_request(message_normalized: str) -> bool:
    return any(pattern in message_normalized for pattern in HARD_SWITCH_PATTERNS)


def _should_anchor_to_current_visual(
    message_normalized: str,
    message_tokens: set[str],
    *,
    best_outfit_score: float,
    best_category_score: float,
    expression_key: str | None,
) -> bool:
    if _has_hard_switch_request(message_normalized):
        return False
    if any(pattern in message_normalized for pattern in KEEP_CURRENT_PATTERNS):
        return True
    if not expression_key:
        return False
    if best_outfit_score > 0:
        return False
    return bool(message_tokens & {"keep", "same", "just", "only"})


def _action_from_visual_state(visual_state: dict | None, *, source: str) -> dict | None:
    if not _has_meaningful_visual_state(visual_state):
        return None

    action: dict[str, object] = {"source": source}
    asset_id = str(visual_state.get("asset_id") or "").strip()
    outfit_id = str(visual_state.get("outfit_id") or "").strip()
    outfit_name = str(visual_state.get("outfit_name") or "").strip()
    category = str(visual_state.get("category") or "").strip()
    expression = str(visual_state.get("expression") or "").strip()

    if asset_id:
        action["preview_asset_id"] = asset_id
    if outfit_id:
        action["outfit_id"] = outfit_id
    if outfit_name:
        action["outfit_name"] = outfit_name
    if category:
        action["category"] = category
    if expression:
        action["expression_key"] = expression
    return action if len(action) > 1 else None


def _decorate_action_with_outfit_pack(action: dict | None, outfits: list[dict]) -> dict | None:
    if not action:
        return None
    outfit_id = str(action.get("outfit_id") or "").strip()
    if not outfit_id:
        return action
    outfit = next((item for item in outfits if str(item.get("id") or "").strip() == outfit_id), None)
    if not outfit:
        return action
    for field in ("expression_base_asset_id", "expression_variants", "talk_variants", "look_pack_status"):
        if outfit.get(field) and not action.get(field):
            action[field] = outfit[field]
    return action


def _resolve_relative_expression_request(message_normalized: str) -> str | None:
    for expression_key, patterns in RELATIVE_EXPRESSION_PATTERNS.items():
        if any(pattern in message_normalized for pattern in patterns):
            return expression_key
    return None


def _resolve_relative_expression_with_position(message_normalized: str) -> tuple[str | None, int]:
    best_key = None
    best_position = -1
    for expression_key, patterns in RELATIVE_EXPRESSION_PATTERNS.items():
        for pattern in patterns:
            position = message_normalized.rfind(pattern)
            if position > best_position:
                best_key = expression_key
                best_position = position
    return best_key, best_position


def _resolve_relative_category_request(message_normalized: str) -> str | None:
    for category, patterns in RELATIVE_CATEGORY_PATTERNS.items():
        if any(pattern in message_normalized for pattern in patterns):
            return category
    return None


def _extract_direct_switch_segment(message_normalized: str) -> str:
    for pattern in HARD_SWITCH_PATTERNS:
        marker = f"{pattern} "
        idx = message_normalized.find(marker)
        if idx < 0:
            continue
        tail = message_normalized[idx + len(marker):]
        for delimiter in (" but ", ", but ", ". but ", " and ", ", and ", ". and "):
            delimiter_idx = tail.find(delimiter)
            if delimiter_idx >= 0:
                tail = tail[:delimiter_idx]
                break
        return tail.strip()
    return ""


def _resolve_direct_switch_category(message_normalized: str) -> str | None:
    direct_segment = _extract_direct_switch_segment(message_normalized)
    if not direct_segment:
        return None
    direct_tokens = _tokenize(direct_segment)
    best_category = None
    best_score = 0.0
    for category, hints in CATEGORY_HINTS.items():
        variants = {category, *hints}
        score = max(_score_name_match(direct_segment, direct_tokens, variant) for variant in variants)
        if score > best_score:
            best_category = category
            best_score = score
    return best_category if best_score > 0 else None


def _should_preserve_current_expression(
    message_normalized: str,
    *,
    expression_key: str | None,
    current_visual_state: dict | None,
) -> bool:
    has_keep_expression_pattern = any(pattern in message_normalized for pattern in KEEP_EXPRESSION_PATTERNS)
    has_keep_vibe_pattern = any(pattern in message_normalized for pattern in KEEP_VIBE_PATTERNS)
    has_hard_switch = _has_hard_switch_request(message_normalized)
    if not (has_keep_expression_pattern or (has_hard_switch and has_keep_vibe_pattern)):
        return False
    if expression_key and not any(pattern in message_normalized for pattern in KEEP_SMILE_PATTERNS):
        return False
    if expression_key and expression_key != "soft_smile":
        return False
    return bool(str((current_visual_state or {}).get("expression") or "").strip())


def _resolve_relative_continuity_request(
    message_normalized: str,
    *,
    current_visual_state: dict | None,
    assets: list[dict],
    preserve_expression: bool = False,
    prefer_category_expression: bool = False,
) -> dict | None:
    anchored_action = _action_from_visual_state(current_visual_state, source="continuity_request")
    if not anchored_action:
        return None

    relative_category = _resolve_relative_category_request(message_normalized)
    relative_expression = _resolve_relative_expression_request(message_normalized)

    if relative_category:
        current_category = str(current_visual_state.get("category") or "").strip()
        if current_category == relative_category:
            if relative_expression:
                anchored_action["expression_key"] = relative_expression
            elif prefer_category_expression:
                implied_expression = _infer_category_expression(relative_category)
                if implied_expression:
                    anchored_action["expression_key"] = implied_expression
            elif "expression_key" not in anchored_action:
                implied_expression = _infer_category_expression(relative_category)
                if implied_expression:
                    anchored_action["expression_key"] = implied_expression
            return anchored_action

        preview_asset = _select_category_preview_asset(assets, relative_category)
        action: dict[str, object] = {
            "source": "continuity_request",
            "category": relative_category,
            "preview_asset_id": preview_asset.get("id") if preview_asset else None,
        }
        if relative_expression:
            action["expression_key"] = relative_expression
        elif prefer_category_expression:
            implied_expression = _infer_category_expression(relative_category)
            if implied_expression:
                action["expression_key"] = implied_expression
        elif preserve_expression and str(current_visual_state.get("expression") or "").strip():
            action["expression_key"] = str(current_visual_state.get("expression")).strip()
        else:
            implied_expression = _infer_category_expression(relative_category)
            if implied_expression:
                action["expression_key"] = implied_expression
        return action

    if relative_expression:
        anchored_action["expression_key"] = relative_expression
        return anchored_action

    return None


def _current_visual_matches_requested_style(
    current_visual_state: dict | None,
    *,
    best_outfit: dict | None,
    best_category: str | None,
) -> bool:
    if not _has_meaningful_visual_state(current_visual_state):
        return False

    current_outfit_id = str((current_visual_state or {}).get("outfit_id") or "").strip()
    current_outfit_name = _normalize_text(str((current_visual_state or {}).get("outfit_name") or ""))
    current_category = str((current_visual_state or {}).get("category") or "").strip().lower()

    if best_outfit:
        if current_outfit_id and current_outfit_id == str(best_outfit.get("id") or "").strip():
            return True
        best_outfit_name = _normalize_text(str(best_outfit.get("name") or ""))
        if current_outfit_name and best_outfit_name and current_outfit_name == best_outfit_name:
            return True

    return bool(best_category and current_category and current_category == str(best_category).strip().lower())


def resolve_wardrobe_request(message: str, character_id: str = "lilly") -> dict | None:
    message_normalized = _normalize_text(message)
    if not message_normalized:
        return None
    message_tokens = _tokenize(message)
    hard_switch_request = _has_hard_switch_request(message_normalized)

    if _is_revert_request(message_normalized, message_tokens):
        state = load_character_state(character_id)
        previous_visual_state = state.get("previous_visual_state")
        reverted_action = _action_from_visual_state(previous_visual_state, source="revert_request")
        if reverted_action:
            return _decorate_action_with_outfit_pack(reverted_action, list_avatar_outfits(character_id=character_id))

    state = load_character_state(character_id)
    current_visual_state = state.get("visual_state")
    outfits = list_avatar_outfits(character_id=character_id)
    assets = list_avatar_assets(character_id=character_id)

    best_outfit = None
    best_outfit_score = 0.0
    for outfit in outfits:
        score = _score_name_match(message_normalized, message_tokens, outfit.get("name", ""))
        for tag in outfit.get("tags", []):
            score = max(score, _score_name_match(message_normalized, message_tokens, str(tag)))
        if score > best_outfit_score:
            best_outfit = outfit
            best_outfit_score = score

    best_category = None
    best_category_score = 0.0
    for category, hints in CATEGORY_HINTS.items():
        variants = {category, *hints}
        score = max(_score_name_match(message_normalized, message_tokens, variant) for variant in variants)
        if score > best_category_score:
            best_category = category
            best_category_score = score
    direct_switch_category = _resolve_direct_switch_category(message_normalized)
    if hard_switch_request and direct_switch_category and best_outfit_score <= 0:
        best_category = direct_switch_category
        best_category_score = max(best_category_score, 10.0)

    direct_expression_key, direct_expression_position = _resolve_direct_expression_with_position(
        message_normalized,
        message_tokens,
    )
    relative_expression_key, relative_expression_position = _resolve_relative_expression_with_position(message_normalized)
    expression_key = direct_expression_key
    if relative_expression_key and (
        not direct_expression_key or relative_expression_position >= direct_expression_position
    ):
        expression_key = relative_expression_key
    preserve_expression = _should_preserve_current_expression(
        message_normalized,
        expression_key=expression_key,
        current_visual_state=current_visual_state,
    )
    if preserve_expression and expression_key == "soft_smile":
        expression_key = relative_expression_key
    relative_continuity_action = _resolve_relative_continuity_request(
        message_normalized,
        current_visual_state=current_visual_state,
        assets=assets,
        preserve_expression=preserve_expression,
        prefer_category_expression=hard_switch_request,
    )
    if relative_continuity_action and expression_key:
        relative_continuity_action["expression_key"] = expression_key

    if not _has_visual_request_intent(
        message_normalized,
        message_tokens,
        best_outfit_score=best_outfit_score,
        best_category_score=best_category_score,
        expression_key=expression_key,
    ):
        return None

    if best_outfit_score <= 0 and best_category_score <= 0 and not expression_key:
        relative_continuity_action = _resolve_relative_continuity_request(
            message_normalized,
            current_visual_state=current_visual_state,
            assets=assets,
            preserve_expression=preserve_expression,
            prefer_category_expression=hard_switch_request,
        )
        if relative_continuity_action:
            return _decorate_action_with_outfit_pack(relative_continuity_action, outfits)
        return None

    if (
        relative_continuity_action
        and best_outfit_score <= 0
        and not hard_switch_request
    ):
        return _decorate_action_with_outfit_pack(relative_continuity_action, outfits)

    if (
        expression_key
        and not any(pattern in message_normalized for pattern in HARD_SWITCH_PATTERNS)
        and _current_visual_matches_requested_style(
            current_visual_state,
            best_outfit=best_outfit,
            best_category=best_category,
        )
    ):
        anchored_action = _action_from_visual_state(current_visual_state, source="continuity_request")
        if anchored_action:
            anchored_action["expression_key"] = expression_key
            return _decorate_action_with_outfit_pack(anchored_action, outfits)

    if _should_anchor_to_current_visual(
        message_normalized,
        message_tokens,
        best_outfit_score=best_outfit_score,
        best_category_score=best_category_score,
        expression_key=expression_key,
    ):
        state = load_character_state(character_id)
        anchored_action = _action_from_visual_state(state.get("visual_state"), source="continuity_request")
        if anchored_action:
            if expression_key:
                anchored_action["expression_key"] = expression_key
            elif preserve_expression and str((state.get("visual_state") or {}).get("expression") or "").strip():
                anchored_action["expression_key"] = str((state.get("visual_state") or {}).get("expression")).strip()
            elif best_category and best_category_score > 0:
                implied_expression = _infer_category_expression(best_category)
                if implied_expression:
                    anchored_action["expression_key"] = implied_expression
            return _decorate_action_with_outfit_pack(anchored_action, outfits)

    action: dict[str, object] = {"source": "user_request"}
    chosen_category = None
    if best_outfit and best_outfit_score >= best_category_score and best_outfit_score > 0:
        preview_asset = None
        if best_outfit.get("preview_asset_id"):
            preview_asset = next((asset for asset in assets if asset.get("id") == best_outfit.get("preview_asset_id")), None)
        chosen_category = (
            (preview_asset or {}).get("category")
            or best_category
        )
        action.update(
            {
                "outfit_id": best_outfit["id"],
                "outfit_name": best_outfit["name"],
                "preview_asset_id": best_outfit.get("preview_asset_id"),
                "expression_base_asset_id": best_outfit.get("expression_base_asset_id"),
                "expression_variants": best_outfit.get("expression_variants") or {},
                "talk_variants": best_outfit.get("talk_variants") or {},
                "look_pack_status": best_outfit.get("look_pack_status"),
            }
        )
    elif best_category and best_category_score > 0:
        preview_asset = _select_category_preview_asset(assets, best_category)
        chosen_category = best_category
        action.update(
            {
                "category": best_category,
                "preview_asset_id": preview_asset.get("id") if preview_asset else None,
            }
        )

    continuity_expression_key = (
        str(relative_continuity_action.get("expression_key") or "").strip()
        if hard_switch_request and relative_continuity_action
        else ""
    )

    if expression_key:
        action["expression_key"] = expression_key
    elif continuity_expression_key:
        action["expression_key"] = continuity_expression_key
    elif preserve_expression and str((current_visual_state or {}).get("expression") or "").strip():
        action["expression_key"] = str((current_visual_state or {}).get("expression")).strip()
    else:
        implied_expression = _infer_category_expression(chosen_category)
        if implied_expression:
            action["expression_key"] = implied_expression

    if len(action) <= 1:
        return None
    return _decorate_action_with_outfit_pack(action, outfits)


def build_wardrobe_prompt_block(character_id: str, request: dict | None = None) -> str:
    outfits = list_avatar_outfits(character_id=character_id)
    assets = list_avatar_assets(character_id=character_id)
    categories = sorted(
        {
            str(asset.get("category")).strip()
            for asset in assets
            if asset.get("category") and not asset.get("expression_variant_of")
        }
    )
    sections = [
        "Visual system note:",
        "The desktop app can switch Lilly's outfit/look separately from the text reply.",
        "If the user asks for a look, outfit, vibe, or facial expression change, assume the app can apply the resolved change automatically.",
    ]
    if outfits:
        names = ", ".join(outfit["name"] for outfit in outfits[:8])
        sections.append(f"Available saved outfits: {names}.")
    if categories:
        sections.append(f"Available look categories: {', '.join(categories[:8])}.")
    sections.append(
        "When a look change was already resolved for this turn, acknowledge it naturally in-character instead of explaining control mechanics."
    )
    if request:
        resolved_bits = []
        if request.get("outfit_name"):
            resolved_bits.append(f"outfit '{request['outfit_name']}'")
        if request.get("category"):
            resolved_bits.append(f"{request['category']} look")
        if request.get("expression_key"):
            resolved_bits.append(f"{request['expression_key'].replace('_', ' ')} expression")
        if resolved_bits:
            sections.append(f"Resolved visual change for this turn: {', '.join(resolved_bits)}.")
    return "\n".join(sections).strip()
