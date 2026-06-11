# Pirate-Only Overhaul — Master Checklist

Created 2026-05-30. Direction: **Pirate Diffusion is the only image system.** Rip out
FAL + RunPod + ComfyUI entirely. Image generation lives in chat. Redesign the UI to
feel intuitive and full of character. Keep iterating; verify generated images by eye.

## P0 — Provider purge (Pirate only)
- [x] Delete `backend/services/runpod_image.py`, `backend/services/comfy_workflows.py`.
- [x] Remove all `/api/image/runpod/*` routes from `backend/api/image_jobs.py`; keep `/api/image/pirate/*`.
- [x] Strip FAL generation from `backend/services/avatar_assets.py` + `backend/api/avatar.py` (keep asset library CRUD: store/list/import/outfits/expressions for Pirate results).
- [x] Remove `runpod` + `fal` sections from `backend/services/config.py` DEFAULT_CONFIG + env wiring.
- [x] Decide `lora_registry.py` / `adult_safety.py` fate (`lora_registry.py` removed; `adult_safety.py` kept for Pirate prompt guardrails).
- [x] Delete RunPod/FAL tests; keep/extend pirate tests.
- [x] Frontend: strip RunPod/FAL from `imageProviders.ts`, remove RunPod/FAL UI from Look Studio (Workshop/Settings/Library/Hero), remove RunPod job polling from `App.tsx`.
- [ ] Verify: build + audit + smoke + full pytest green.

## P0 — Chat image generation (the new home)
- [ ] **Raw `/render` passthrough**: if a chat message (or the image box) starts with `/render` (or `/`), send it VERBATIM to Telegram — sanitize secrets only, NO appended identity/composition/quality/negative.
- [ ] **No auto-append by default**: stop appending the character description + guardrails to every prompt. Make identity/guardrail injection an explicit opt-in toggle ("Add character identity").
- [ ] **Editable "exactly what will be sent"**: show the final Telegram command in an editable textarea before submit; send EXACTLY that text.
- [ ] Pirate API path: wire the Pirate Diffusion / Graydient API key; prefer API submit when key present, else Telegram bridge.
- [ ] Keep the in-chat job card (stepper) + import-to-library.
- [ ] Per-character "image info" surfaced in chat: how this character is set up to generate (concept, identity tokens, default size).

## P1 — Stage (left side) redesign
- [ ] Make the portrait/stage feel alive and intentional: better framing, gradient/ambient that matches mood, name/mood treatment, quick actions (regenerate look, change expression) inline.
- [ ] Cleaner empty state; better Live2D/VRM/portrait switch affordance.
- [ ] Mobile + desktop polish; no overflow.

## P1 — Character library + tags
- [ ] Tag system on characters; filter/search by tag in the library.
- [ ] Fast switcher (recent + searchable); one-click try a character.
- [ ] Full character editor (identity, visual, identity LoRA, voice, tags) — already partly built; expand.
- [ ] Seed a few diverse example characters with tags (not a giant batch).

## P1 — Messages
- [x] Delete message (exists — verify).
- [x] Edit message (exists — verify).
- [x] Branch from message (exists — verify).
- [ ] **Voice replay**: store generated TTS audio per assistant message; add a replay button to re-listen without regenerating.
- [ ] **Regenerate audio**: button to re-synthesize a message's voice on demand.

## P2 — Flow / polish (running list — add freely)
- [ ] Show exact prompt + seed + size on each generated image for reproducibility.
- [ ] "More like this" / variations from a result.
- [ ] Consistent design language across all surfaces (tokens already in place).
- [ ] Remove dead historical docs referencing FAL/RunPod.
- [ ] Verify every generated image by eye; tune prompts (solo weighting, framing) per model behavior.

## Verification loop (every increment)
`cd frontend; npm run build; npm run audit:build-output; npm run smoke:browser` +
`python -m pytest -q` + live Pirate generation, view the image, judge it.

## Progress log — 2026-05-30 (session 2)
- [x] **Exact-command preview + identity toggle** in chat image menu (Preview & edit →
      editable monospace box; Generate sends verbatim; "Add character identity" default OFF).
- [x] **Raw /render passthrough verified live** — exact command sent verbatim, no
      description appended; image returns. This is the user's core image ask. ✔
- [x] **Pirate API key wired** (gitignored .env, has_api_key=True, Telegram stays primary).
- [x] **RunPod frontend calls no-op'd** — browser smoke green, zero failed requests.
- [x] **Voice replay + regenerate** per assistant message (▶ Voice caches & replays
      instantly; ↻ Audio re-synthesizes). /api/tts/speak verified.
- [x] **Edit / Delete / Branch / Regenerate messages** — confirmed already wired.
- [ ] Stage (left) redesign — IN PROGRESS (user's #1 ask).
- [ ] Tagged character library + fast switching + seed characters.
- [x] Full dead-RunPod/FAL state + Look Studio UI removal.
