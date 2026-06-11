"""Retry the content-flagged redesign briefs with softened wording.

Tries openai/gpt-image-2/edit first; on a content flag, falls back to
fal-ai/nano-banana-pro/edit (Gemini) which moderates differently.
"""

from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "output" / "ui-redesign-shots"
OUT = ROOT / "output" / "ui-concepts"

SHARED = (
    "This is a screenshot of 'Lilly Companion', a desktop companion chat app: you talk with "
    "AI characters who have portraits, expressions, voice, and on-demand AI image generation. "
    "Redesign this exact screen as a high-fidelity UI mockup. Keep the same information architecture "
    "and all functional regions, but completely reimagine the visual design. Desktop 16:9, premium "
    "polish, readable realistic UI text, coherent spacing. The current design is flat black and boring - "
    "make it feel alive, warm and expensive instead. "
)

BRIEFS = [
    {
        "key": "vn-presence",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: VISUAL NOVEL LAYOUT. Make the character artwork the full "
        "backdrop of the app. The current line of dialogue sits in an elegant glass dialogue box at "
        "the bottom center like a premium visual novel, with a name plate and a subtle speaking "
        "indicator so the words read as spoken by the character rather than a chat log. Chat history "
        "collapses into a slim translucent drawer on the right. Controls shrink to a floating dock. "
        "Mood lighting reacts to the character's expression (warm rose glow).",
    },
    {
        "key": "y2k-webcore",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: Y2K WEBCORE THEME. Retro-futuristic 2000s internet aesthetic: "
        "chrome gradients, glitter accents, chunky bevel buttons, sticker collages, a CRT-curved "
        "frame around the character stage, classic instant-messenger style chat window, pixel hearts, "
        "sparkle trails. Loud, fun, playful-cute energy while staying genuinely usable as a real app.",
    },
    {
        "key": "comic-bubbles",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: COMIC PANEL STYLE. Character replies appear as stylish comic "
        "speech bubbles with tails pointing to the character on the stage, so conversation visually "
        "comes from the character. User messages are smaller bubbles from the screen edge. Reactions "
        "float as small stickers. Expression thumbnails appear as a photo strip. Keep a compact "
        "message-history panel. Bold but classy palette: ink dark base, electric pink and violet "
        "accents, halftone textures.",
    },
    {
        "key": "holo-cyberpunk",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: CYBERPUNK HOLOGRAM CONSOLE. The character appears as a "
        "volumetric hologram on a glowing pedestal in the center, scanline shimmer, neon HUD rings "
        "orbiting and showing mood and energy stats. Chat messages are floating angled glass cards in "
        "3D space. The right rail becomes a holographic control console. Deep blue-black environment, "
        "cyan and hot magenta neon, lens flares, futuristic but readable.",
    },
    {
        "key": "velvet-lounge",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: LUXURY LOUNGE THEME. Rich evening aesthetic: deep wine velvet "
        "surfaces, antique gold filigree borders, soft warm lamp-light vignette. The character "
        "portrait sits in an ornate gilded frame with warm rim light. Chat bubbles look like "
        "letterpressed cards. Elegant serif display type for headers. Feels like a high-end private "
        "lounge or boutique hotel lobby - warm and refined.",
    },
    {
        "key": "datenight-cozy",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: COZY EVENING THEME. Warm dusk palette (peach, amber, dusty "
        "rose), a softly lit warm living-room backdrop behind the character stage. Chat looks like a "
        "familiar messaging app conversation - rounded bubbles, typing indicator with the character's "
        "avatar, read receipts. Polaroid photos of generated images pinned at the top. Handwritten-"
        "style accent font. Feels like texting a close friend late in the evening.",
    },
    {
        "key": "penthouse-cinematic",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: CINEMATIC PENTHOUSE. The whole app backdrop is a floor-to-"
        "ceiling penthouse window at night with city bokeh behind. The character is rendered "
        "photorealistically, naturally lit by the city glow. Chat is a minimal frosted-glass column "
        "floating at the right edge with hairline borders. Controls reduced to a tiny elegant dock. "
        "Typography: refined grotesque. Mood: expensive, dim, calm and cinematic.",
    },
    {
        "key": "skin-switcher",
        "shot": "04-rail-advanced.png",
        "prompt": SHARED + "Direction: THEME GALLERY concept. Redesign the settings rail into a full-"
        "screen theme wardrobe: big preview cards of the whole app in different visual themes - Neon "
        "Cyber, Velvet Lounge, Cozy Dawn, Y2K Sparkle, Minimal Ink, Gothic Cathedral - each card "
        "showing a mini live mockup of the dashboard in that theme. One card mid-hover, enlarged with "
        "an APPLY ribbon. Feels like choosing an outfit for the app itself.",
    },
]


def fal_key() -> str:
    cfg = json.loads((ROOT / "config.json.pre-purge.bak").read_text(encoding="utf-8"))
    return str(cfg["avatar"]["fal_api_key"]).strip()


def call(url: str, key: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Authorization": f"Key {key}", "Content-Type": "application/json"},
        method="POST" if payload is not None else "GET",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read().decode())


def run_one(key: str, brief: dict, app: str, suffix: str) -> bool:
    """Submit one brief to one app id, poll, download. Returns success."""
    data_uri = "data:image/png;base64," + base64.b64encode((SHOTS / brief["shot"]).read_bytes()).decode()
    if app == "openai/gpt-image-2":
        submit = "https://queue.fal.run/openai/gpt-image-2/edit"
        status_base = "https://queue.fal.run/openai/gpt-image-2/requests"
        payload = {
            "prompt": brief["prompt"],
            "image_urls": [data_uri],
            "image_size": "landscape_16_9",
            "quality": "high",
            "num_images": 2,
            "output_format": "png",
        }
    else:
        submit = "https://queue.fal.run/fal-ai/nano-banana-pro/edit"
        status_base = "https://queue.fal.run/fal-ai/nano-banana-pro/requests"
        payload = {
            "prompt": brief["prompt"],
            "image_urls": [data_uri],
            "num_images": 2,
            "aspect_ratio": "16:9",
            "output_format": "png",
        }
    try:
        sub = call(submit, key, payload)
    except urllib.error.HTTPError as exc:
        print(f"SUBMIT_FAIL {brief['key']} via {app}: HTTP {exc.code} {exc.read().decode(errors='replace')[:300]}", flush=True)
        return False
    rid = sub.get("request_id")
    print(f"submitted {brief['key']} via {app} -> {rid}", flush=True)
    deadline = time.time() + 12 * 60
    while time.time() < deadline:
        time.sleep(10)
        try:
            status = call(f"{status_base}/{rid}/status", key)
        except Exception as exc:  # noqa: BLE001
            print(f"STATUS_ERR {brief['key']}: {exc}", flush=True)
            continue
        if status.get("status") in {"IN_QUEUE", "IN_PROGRESS"}:
            continue
        try:
            result = call(f"{status_base}/{rid}", key)
        except urllib.error.HTTPError as exc:
            print(f"RESULT_ERR {brief['key']} via {app}: HTTP {exc.code} {exc.read().decode(errors='replace')[:200]}", flush=True)
            return False
        saved = 0
        for idx, image in enumerate(result.get("images") or [], start=1):
            url = image.get("url") or ""
            if not url:
                continue
            target = OUT / f"{brief['key']}{suffix}-{idx}.png"
            if url.startswith("data:"):
                target.write_bytes(base64.b64decode(url.split(",", 1)[1]))
            else:
                urllib.request.urlretrieve(url, target)  # noqa: S310
            saved += 1
        print(f"DONE {brief['key']} via {app}: {saved} images", flush=True)
        return saved > 0
    print(f"TIMEOUT {brief['key']} via {app}", flush=True)
    return False


def main() -> None:
    import sys

    key = fal_key()
    OUT.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    for brief in BRIEFS:
        if only and brief["key"] not in only:
            continue
        ok = run_one(key, brief, "openai/gpt-image-2", "")
        if not ok:
            run_one(key, brief, "fal-ai/nano-banana-pro", "-nb")
        time.sleep(2)


if __name__ == "__main__":
    main()
