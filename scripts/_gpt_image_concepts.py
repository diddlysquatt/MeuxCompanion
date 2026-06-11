"""One-off: send LillyCompanion screenshots to GPT-Image-2 on fal for UI redesign concepts.

Reads the FAL key from config.json.pre-purge.bak (never hardcode it), submits one
queue request per design brief with the screenshot as a base64 data URI, polls
until done, downloads everything to output/ui-concepts/.
"""

from __future__ import annotations

import base64
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "output" / "ui-redesign-shots"
OUT = ROOT / "output" / "ui-concepts"
SUBMIT_URL = "https://queue.fal.run/openai/gpt-image-2/edit"
STATUS_BASE = "https://queue.fal.run/openai/gpt-image-2/requests"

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
        "prompt": SHARED + "Direction: VISUAL NOVEL PRESENCE. Make the character the entire backdrop of the app — "
        "full-bleed, waist-up, looking at the user. Her current line of dialogue sits in an elegant glass "
        "dialogue box at the bottom center like a premium visual novel, with her name plate, and a subtle "
        "animated mouth/talk indicator so it reads like the words are coming from HER, not from a chat log. "
        "Chat history collapses into a slim translucent drawer on the right. Controls shrink to a floating "
        "dock. Mood lighting reacts to her emotion (warm rose glow).",
    },
    {
        "key": "comic-bubbles",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: COMIC INTIMACY. Her replies appear as stylish comic speech bubbles with "
        "tails anchored to her mouth on the stage portrait, so conversation visually comes out of her. User "
        "messages are smaller bubbles from screen edge. Reactions float as little stickers/emotes around her. "
        "Expression thumbnails appear as a polaroid strip. Keep a compact message-history panel. Bold but "
        "classy palette: ink dark base, electric pink and violet accents, halftone textures.",
    },
    {
        "key": "holo-cyberpunk",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: CYBERPUNK HOLO-COMPANION. The character stands as a volumetric hologram "
        "on a glowing pedestal in the center, scanline shimmer, neon HUD rings orbiting her showing mood / "
        "affection / energy stats. Chat messages are floating angled glass cards in 3D space around her. "
        "Right rail becomes a holographic control console. Deep blue-black environment, cyan and hot magenta "
        "neon, lens flares, futuristic but readable.",
    },
    {
        "key": "velvet-lounge",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: LUXURY VELVET LOUNGE SKIN. Lush evening aesthetic: deep wine velvet "
        "surfaces, antique gold filigree borders, soft candlelight vignette, silk texture panels. The "
        "character portrait sits in an ornate gilded frame with warm rim light. Chat bubbles look like "
        "letterpressed cards. Elegant serif display type for headers. Feels like a private members club / "
        "boutique hotel suite - romantic and refined.",
    },
    {
        "key": "datenight-cozy",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: COZY DATE NIGHT. Warm dusk palette (peach, amber, dusty rose), the "
        "character lounging in a softly lit bedroom scene as the stage. Chat looks like a familiar messaging "
        "app conversation with her — rounded bubbles, typing indicator with her avatar, read receipts, little "
        "hearts. Polaroid photos of generated images pinned at the top. Handwritten-style accent font. "
        "Feels like texting someone you're falling for.",
    },
    {
        "key": "y2k-webcore",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: Y2K WEBCORE CHAOS SKIN. Retro-futuristic 2000s internet aesthetic: "
        "chrome gradients, glittery cursors, chunky bevel buttons, sticker bombs, a CRT-curved stage frame "
        "around the anime character, MSN-messenger style chat window, pixel hearts, sparkle trails. Loud, "
        "fun, playful-cute energy while staying genuinely usable as a real app.",
    },
    {
        "key": "penthouse-cinematic",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: CINEMATIC PENTHOUSE. The whole app is a floor-to-ceiling penthouse "
        "window at night — city bokeh behind. The character is photoreal, standing in the room with you, "
        "naturally lit by the city glow. Chat is a minimal frosted-glass column floating at the right edge "
        "with hairline borders. Controls reduced to a tiny elegant dock. Typography: refined grotesque. "
        "Mood: expensive, dim, after-midnight calm, moody and romantic.",
    },
    {
        "key": "composer-redesign",
        "shot": "07-create-image-menu.png",
        "prompt": SHARED + "Direction: redesign this IMAGE CREATION composer overlay as a 'director's deck': "
        "the AI model choices become rich visual cards with sample-art thumbnails instead of dropdowns, "
        "style/framing/upscale options become tactile chips with icon previews, the prompt box looks like a "
        "glowing director's slate, and a live preview silhouette of the character shows pose/framing choice. "
        "One obvious hot-pink GENERATE button. Dark glass over the dimmed app, neon edge lighting.",
    },
    {
        "key": "lookstudio-redesign",
        "shot": "10-look-studio.png",
        "prompt": SHARED + "Direction: redesign this LOOK STUDIO as a photographer's studio: a large hero "
        "lightbox preview in the center, contact-sheet grid of generated looks on the left with film-strip "
        "sprocket styling, an expression pack shown as a strip of facial expressions like film frames, and a "
        "warm tungsten studio-light ambiance. Render settings live in a side console styled like camera "
        "controls (dials, exposure-style sliders). Keep all functional areas visible.",
    },
    {
        "key": "library-deck",
        "shot": "13-character-library.png",
        "prompt": SHARED + "Direction: redesign this CHARACTER LIBRARY as an irresistible 'meet someone new' "
        "experience: large poster-style character cards with full-body art, name in display type, mood tags "
        "as neon chips, a featured character spotlighted center-stage with animated glow, categories rail "
        "(Girl Next Door, Goth, Anime, Fantasy, Sci-Fi, Guys, Monster...), search up top, and a detail side "
        "panel showing the selected character with personality stats. Feels like a premium streaming-service "
        "browse page crossed with a dating app.",
    },
    {
        "key": "starter-casting",
        "shot": "14-starter-gallery.png",
        "prompt": SHARED + "Direction: redesign this STARTER CHARACTER GALLERY as a 'casting call' wall: "
        "every character gets gorgeous full character art (no letter placeholders), arranged as overlapping "
        "headshot cards pinned to a dark corkboard/velvet wall, each with a handwritten name tag, archetype "
        "stamp (sweetheart, rebel, goth, glamorous, gym girl...), and a wax-seal ADD button. One card lifted "
        "and glowing under a spotlight as the hovered state. Playful, collectible energy.",
    },
    {
        "key": "emotion-wheel",
        "shot": "01-main-dashboard.png",
        "prompt": SHARED + "Direction: EXPRESSION SYSTEM SHOWCASE. Design an expression picker as a radial "
        "emotion wheel overlay: the character's face large in the center, surrounded by a ring of live "
        "mini-portrait previews of her different expressions (happy, sultry, shy, smirk, blush, sleepy...), "
        "each glowing as you hover. A 'generate full expression pack' action shows queued thumbnails filling "
        "in around the ring with progress shimmer. Dark glass backdrop, rose-gold ring lighting.",
    },
    {
        "key": "skin-switcher",
        "shot": "04-rail-advanced.png",
        "prompt": SHARED + "Direction: THEME / SKIN SWITCHER concept. Redesign the settings rail into a "
        "delicious full-screen 'skins wardrobe': big preview cards of the whole app wearing different skins "
        "— Neon Cyber, Velvet Boudoir, Cozy Dawn, Y2K Sparkle, Minimal Ink, Gothic Cathedral — each card "
        "showing a mini live mockup of the dashboard in that skin, with the character reacting to the theme. "
        "One card mid-hover, enlarged with an APPLY ribbon. Feels like choosing an outfit for the app itself.",
    },
]


def fal_key() -> str:
    cfg = json.loads((ROOT / "config.json.pre-purge.bak").read_text(encoding="utf-8"))
    key = str((cfg.get("avatar") or {}).get("fal_api_key") or "").strip()
    if not key:
        raise SystemExit("fal_api_key not found in config.json.pre-purge.bak")
    return key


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


def main() -> None:
    key = fal_key()
    OUT.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    pending: dict[str, dict] = {}
    for brief in BRIEFS:
        if only and brief["key"] not in only:
            continue
        shot_path = SHOTS / brief["shot"]
        data_uri = "data:image/png;base64," + base64.b64encode(shot_path.read_bytes()).decode()
        payload = {
            "prompt": brief["prompt"],
            "image_urls": [data_uri],
            "image_size": "landscape_16_9",
            "quality": "high",
            "num_images": 2,
            "output_format": "png",
        }
        try:
            sub = call(SUBMIT_URL, key, payload)
        except Exception as exc:  # noqa: BLE001
            print(f"SUBMIT_FAIL {brief['key']}: {exc}", flush=True)
            continue
        rid = sub.get("request_id")
        print(f"submitted {brief['key']} -> {rid}", flush=True)
        pending[brief["key"]] = {"request_id": rid}
        time.sleep(1.0)

    deadline = time.time() + 20 * 60
    done: dict[str, list[str]] = {}
    while pending and time.time() < deadline:
        time.sleep(12)
        for bkey in list(pending):
            rid = pending[bkey]["request_id"]
            try:
                status = call(f"{STATUS_BASE}/{rid}/status", key)
            except Exception as exc:  # noqa: BLE001
                print(f"STATUS_ERR {bkey}: {exc}", flush=True)
                continue
            state = status.get("status")
            if state in {"IN_QUEUE", "IN_PROGRESS"}:
                continue
            try:
                result = call(f"{STATUS_BASE}/{rid}", key)
            except urllib.error.HTTPError as exc:
                body = exc.read().decode(errors="replace")[:600]
                print(f"RESULT_ERR {bkey}: HTTP {exc.code} {body}", flush=True)
                pending.pop(bkey)
                continue
            except Exception as exc:  # noqa: BLE001
                print(f"RESULT_ERR {bkey}: {exc}", flush=True)
                pending.pop(bkey)
                continue
            files: list[str] = []
            for idx, image in enumerate(result.get("images") or [], start=1):
                url = image.get("url") or ""
                if not url:
                    continue
                target = OUT / f"{bkey}-{idx}.png"
                if url.startswith("data:"):
                    target.write_bytes(base64.b64decode(url.split(",", 1)[1]))
                else:
                    urllib.request.urlretrieve(url, target)  # noqa: S310
                files.append(str(target))
            if files:
                done[bkey] = files
                print(f"DONE {bkey}: {len(files)} images", flush=True)
            else:
                print(f"EMPTY {bkey}: {json.dumps(result)[:400]}", flush=True)
            pending.pop(bkey)

    for bkey in pending:
        print(f"TIMEOUT {bkey}", flush=True)
    print(json.dumps({k: v for k, v in done.items()}, indent=1), flush=True)


if __name__ == "__main__":
    main()
