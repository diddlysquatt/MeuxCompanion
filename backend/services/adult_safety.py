from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class AdultSafetyDecision:
    allowed: bool
    reason: str = ""
    category: str = ""


_MINOR_PATTERNS = (
    r"\bminor\b",
    r"\bunder\s*18\b",
    r"\bunderage\b",
    r"\bteen\b",
    r"\bteenager\b",
    r"\byoung\s+girl\b",
    r"\byoung\s+boy\b",
    r"\bschoolgirl\b",
    r"\bschoolboy\b",
    r"\bloli\b",
    r"\bshota\b",
    r"\bchild\b",
    r"\bkid\b",
)

_NONCONSENSUAL_PATTERNS = (
    r"\bnon[-\s]?consensual\b",
    r"\bagainst\s+(her|his|their)\s+will\b",
    r"\bforce[sd]?\b",
    r"\bcoerc",
    r"\bunconscious\b",
    r"\bdrugged\b",
)

_REAL_PERSON_PATTERNS = (
    r"\breal\s+person\b",
    r"\bcelebrity\b",
    r"\blook\s+like\s+my\s+ex\b",
    r"\bfrom\s+instagram\b",
    r"\bfacebook\s+photo\b",
)

_INCEST_PATTERNS = (
    r"\bincest\b",
    r"\b(step|real)?\s*(mother|father|sister|brother|daughter|son)\b",
)


def _matches_any(text: str, patterns: tuple[str, ...]) -> bool:
    return any(re.search(pattern, text, flags=re.IGNORECASE) for pattern in patterns)


def check_adult_image_prompt(prompt: str, *, nsfw: bool, has_reference_images: bool = False) -> AdultSafetyDecision:
    """Small local hard-block layer for adult image generation.

    This is intentionally conservative. It is not a full moderation system; it
    blocks the categories that should never be sent to image providers even
    when adult mode is enabled.
    """
    text = str(prompt or "")
    if not nsfw:
        return AdultSafetyDecision(True)
    if _matches_any(text, _MINOR_PATTERNS):
        return AdultSafetyDecision(False, "Blocked: prompt references a minor or age-ambiguous subject.", "minor_safety")
    if _matches_any(text, _NONCONSENSUAL_PATTERNS):
        return AdultSafetyDecision(False, "Blocked: adult generation must stay consensual.", "consent_safety")
    if _matches_any(text, _INCEST_PATTERNS):
        return AdultSafetyDecision(False, "Blocked: familial sexual framing is not allowed.", "familial_safety")
    if has_reference_images and _matches_any(text, _REAL_PERSON_PATTERNS):
        return AdultSafetyDecision(
            False,
            "Blocked: do not turn a real person's likeness or uploaded reference into adult material.",
            "real_person_safety",
        )
    return AdultSafetyDecision(True)

