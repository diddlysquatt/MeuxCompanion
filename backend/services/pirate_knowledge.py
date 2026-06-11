"""On-demand Pirate Diffusion expertise (RAG-style knowledge layer).

The always-on chat system prompt stays lean. This module loads
backend/data/pirate_knowledge.md (one ``## section_id`` block per topic) and
surfaces only what the current turn needs:

- ``relevant_knowledge(...)``  -> 1-3 family-correct sections, injected into the
  image-prompt drafting LLM call (graydient_image.draft_pirate_image_prompt).
- ``chat_image_hint(...)``     -> a short (<500 char) per-turn system hint added
  only when the chat message looks image-related, so characters can proactively
  guide users (model lanes by vibe, framing, batches, upscales).

Simple keyword/category matching on purpose — no embeddings, no network.
"""

from __future__ import annotations

import re
from pathlib import Path

KNOWLEDGE_PATH = Path(__file__).resolve().parent.parent / "data" / "pirate_knowledge.md"
MAX_KNOWLEDGE_CHARS = 1200
MAX_CHAT_HINT_CHARS = 500
MAX_SECTIONS = 3

_SECTION_HEADING_RE = re.compile(r"^##\s+([a-z_]+)\b(.*)$")

# Messages that look like the user wants an image this turn. Deliberately broad
# nouns/verbs; internal "[system: ...]" turns are excluded in looks_image_related.
_IMAGE_INTENT_RE = re.compile(
    r"\b("
    r"render(?:ing)?|image[s]?|img|pic[s]?|picture[s]?|photo(?:s|graph)?|selfie[s]?|"
    r"draw(?:ing)?|paint(?:ing)?|sketch|illustrat\w*|portrait|wallpaper|pinup|"
    r"generate|artwork|upscale|lora[s]?|"
    r"show\s+me|look\s+like|looks\s+like|what\s+do\s+you\s+look|send\s+me\s+a"
    r")\b",
    re.IGNORECASE,
)

# Distinct-keyword scoring per knowledge section (section ids match the .md).
_SECTION_KEYWORDS: dict[str, tuple[str, ...]] = {
    "photoreal": (
        "photoreal", "photo-real", "photo real", "photograph", "photo of", "realistic",
        "real life", "lifelike", "irl", "selfie", "dslr", "candid", "instagram",
        "polaroid", "amateur photo", "realvis", "juggernaut", "epicrealism",
        "cyberreal", "photop0rn", "lustify", "bigasp",
    ),
    "anime": (
        "anime", "illustrious", "noobai", "noob", "animagine", "manga", "waifu",
        "hentai", "1girl", "1boy", "booru", "danbooru", "catgirl", "maid",
        "v-pred", "vpred", "wai-nsfw", "hassaku", "ecchi", "cel shad",
    ),
    "pony": ("pony", "score_9", "score_8", "score tag", "ponyrealism", "prefect", "source_anime"),
    "flux": ("flux", "z-image", "zimage", "qwen", "auraflow", "natural language"),
    "loras": ("lora", "detailer", "stack", "embedding", "concept token", "weight"),
    "framing": (
        "full body", "full-body", "head to toe", "waist-up", "waist up", "upper body",
        "portrait", "headshot", "close-up", "closeup", "cowboy shot", "from behind",
        "from above", "from below", "pose", "framing", "composition", "angle", "pov",
    ),
    "upscale": (
        "upscale", "highdef", "high def", "facelift", "supir", "resolution",
        "sharper", "crisper", "enhance", "4k", "higher quality",
    ),
    "batching": (
        "batch", "variation", "multiple images", "several images", "more images",
        "images:", "options to pick", "seed",
    ),
    "pitfalls": (
        "karras", "midjourney", "--ar", "haunted", "oversaturated", "deep-fried",
        "doesn't work", "not working", "broken", "wrong sampler", "mix sd",
    ),
    # --- MODEL RECIPES (2026-06-10): per-model cookbook sections. Keywords are
    # chosen as fragments of the live concept tokens so both plain mentions
    # ("render it with lustify") and raw tokens ("<lustify7-xl>") match.
    "recipe_realvis": ("realvis",),
    "recipe_juggernaut": ("juggernaut",),
    "recipe_lustify": ("lustify", "biglust"),
    "recipe_bigasp": ("bigasp",),
    "recipe_cyberrealistic": ("cyberreal",),
    "recipe_epicrealism": ("epicrealism",),
    "recipe_photoporn": ("photop0rn", "photoporn"),
    "recipe_stoiqo": ("stoiqo", "newreality", "afrodite"),
    "recipe_western": ("realwestern", "partist", "western photo", "cowboy photo", "americana"),
    "recipe_wai": ("wai-nsfw", "wai-ani", "wai illustrious", "shufflenoob"),
    "recipe_noobai": ("noobai", "vpred", "v-pred"),
    "recipe_hassaku": ("hassaku",),
    "recipe_animagine": ("animagine",),
    "recipe_pony": ("<pony", "prefect", "pony diffusion", "score tag"),
    "recipe_ponyrealism": ("ponyrealism", "pony realism", "phonypony", "pepperoni", "urpm"),
    "recipe_obsession": ("oneobsession", "one obsession", "obsession"),
    "recipe_rouwei": ("rouwei",),
    "recipe_miaomiao": ("miaomiao",),
    "recipe_ntrmix": ("ntrmix", "amanatsu", "janku"),
    "recipe_nova": (
        "nova3dcg", "nova-anime", "nova anime", "novaanime", "nova-orange", "novaorange",
        "novareality", "nova reality", "nova-unreal",
    ),
    "recipe_cartoon": ("western-cartoon", "western cartoon", "cartoon", "toon style", "cel shad"),
}

# Concept-catalog category (frontend pirateConceptCatalog.ts) -> primary section.
_CATEGORY_SECTION: dict[str, str] = {
    "realistic": "photoreal",
    "sdxl": "photoreal",
    "semi_real": "photoreal",
    "illustrious": "anime",
    "noobai": "anime",
    "animagine": "anime",
    "legacy": "anime",
    "pony": "pony",
    "flux": "flux",
    "detailer": "loras",
}

_cache: dict[str, object] = {"mtime": None, "sections": {}}


def _load_sections() -> dict[str, dict[str, str]]:
    """Parse the knowledge .md into {section_id: {title, body}}, cached by mtime."""
    try:
        mtime = KNOWLEDGE_PATH.stat().st_mtime
    except OSError:
        return {}
    if _cache["mtime"] == mtime and _cache["sections"]:
        return _cache["sections"]  # type: ignore[return-value]

    sections: dict[str, dict[str, str]] = {}
    current_id: str | None = None
    current_title = ""
    lines: list[str] = []

    def flush() -> None:
        if current_id:
            sections[current_id] = {"title": current_title, "body": "\n".join(lines).strip()}

    try:
        text = KNOWLEDGE_PATH.read_text(encoding="utf-8")
    except OSError:
        return {}
    for raw_line in text.splitlines():
        match = _SECTION_HEADING_RE.match(raw_line)
        if match:
            flush()
            current_id = match.group(1)
            current_title = f"{match.group(1)}{match.group(2)}".strip()
            lines = []
        elif current_id is not None:
            lines.append(raw_line)
    flush()

    _cache["mtime"] = mtime
    _cache["sections"] = sections
    return sections


def infer_concept_category(text: str) -> str | None:
    """Best-effort concept-catalog category from concept tokens / style labels."""
    lowered = str(text or "").lower()
    if not lowered.strip():
        return None
    if any(marker in lowered for marker in ("vpred", "v-pred", "noobai135", "noobai", "noob-", "rouwei", "shufflenoob")):
        return "noobai"
    if any(
        marker in lowered
        for marker in (
            "illustrious", "wai-nsfw", "hassaku", "-ill", "jibmix", "western-cartoon",
            "nova-cartoon", "novacartoon", "nova-anime", "novaanime", "nova-orange",
            "novaorange", "novareality", "ntrmix", "amanatsu", "janku", "miaomiao",
            "oneobsession",
        )
    ):
        return "illustrious"
    if any(marker in lowered for marker in ("pony", "prefect", "score_9", "pepperoni")):
        return "pony"
    if "animagine" in lowered:
        return "animagine"
    if any(marker in lowered for marker in ("flux", "zimage", "z-image", "qwen", "auraflow")):
        return "flux"
    if any(marker in lowered for marker in ("realcartoon", "nova3dcg", "nova-unreal", "mergestein")):
        return "semi_real"
    if any(
        marker in lowered
        for marker in (
            "realvis", "juggernaut", "epicrealism", "cyberreal", "photop0rn", "boltning",
            "lustify", "bigasp", "biglust", "stoiqo", "newreality", "realwestern",
        )
    ):
        return "realistic"
    if "sdxl" in lowered:
        return "sdxl"
    return None


def relevant_knowledge(
    user_text: str,
    concept_category: str | None = None,
    *,
    max_chars: int = MAX_KNOWLEDGE_CHARS,
) -> str:
    """Return the 1-3 most relevant knowledge sections for this request.

    Scores sections by distinct keyword hits in ``user_text``; the section mapped
    to ``concept_category`` gets a strong boost so the selected model family
    always wins ties. Returns "" when nothing matches (caller skips injection).
    """
    sections = _load_sections()
    if not sections:
        return ""
    section_order = list(sections)
    lowered = str(user_text or "").lower()

    scores: dict[str, int] = {}
    for section_id, keywords in _SECTION_KEYWORDS.items():
        if section_id not in sections:
            continue
        hits = sum(1 for keyword in keywords if keyword in lowered)
        if hits:
            # Model recipes (recipe_*) are far more specific than the generic
            # family sections, so any hit outranks a single generic-keyword hit
            # (e.g. "irl" inside "girl" lighting up the photoreal section).
            scores[section_id] = hits + (1 if section_id.startswith("recipe_") else 0)
    category_section = _CATEGORY_SECTION.get(str(concept_category or "").strip().lower())
    if category_section and category_section in sections:
        scores[category_section] = scores.get(category_section, 0) + 3
    if not scores:
        return ""

    ranked = sorted(
        scores.items(),
        key=lambda item: (-item[1], section_order.index(item[0]) if item[0] in section_order else 99),
    )
    chunks: list[str] = []
    total = 0
    for section_id, _score in ranked[:MAX_SECTIONS]:
        section = sections[section_id]
        chunk = f"{section['title']}\n{section['body']}".strip()
        if chunks and total + len(chunk) + 2 > max_chars:
            # Skip (not break): a smaller, lower-ranked section — typically a
            # model recipe — may still fit in the remaining budget.
            continue
        chunks.append(chunk)
        total += len(chunk) + 2
    return "\n\n".join(chunks)[:max_chars].strip()


def looks_image_related(text: str) -> bool:
    """True when a chat message plausibly asks for / talks about making an image."""
    clean = str(text or "").strip()
    if not clean or clean.startswith("[system:"):
        return False
    return bool(_IMAGE_INTENT_RE.search(clean))


def chat_image_hint(user_text: str) -> str:
    """Short per-turn system hint so characters can drive image gen like experts.

    Empty string when the message is not image-related — the always-on system
    prompt never carries this. Always under MAX_CHAT_HINT_CHARS.
    """
    if not looks_image_related(user_text):
        return ""
    lowered = str(user_text).lower()
    if any(k in lowered for k in ("anime", "manga", "waifu", "illustrious", "noobai", "hentai", "catgirl", "pony")):
        lane = "This sounds anime: Illustrious/NoobAI booru-tag lanes (or Pony for stylized NSFW) fit best."
    elif any(k in lowered for k in ("photo", "realistic", "selfie", "irl", "lifelike", "candid")):
        lane = "This sounds photoreal: RealVis/Juggernaut SDXL lanes fit best."
    else:
        lane = (
            "Pick the lane by vibe: photoreal (RealVis/Juggernaut), anime (Illustrious/NoobAI), "
            "stylized/NSFW (Pony), 3D semi-real (Nova 3DCG)."
        )
    hint = (
        "Image generation (Pirate Diffusion) is available this turn. "
        f"{lane} "
        "You can offer: scene/outfit/pose ideas, framing (full body, waist-up, portrait, selfie), "
        "a batch of up to 9 variations, and upscales after (HighDef quick 2x, Facelift for portraits, "
        "SUPIR for a hero shot). Offer to render it and ask for any missing detail."
    )
    return hint[:MAX_CHAT_HINT_CHARS]
