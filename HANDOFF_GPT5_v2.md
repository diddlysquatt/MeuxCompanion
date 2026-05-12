# Lilly Companion — Backend Handoff v2

> Historical note, 2026-05-11: this remains useful backend contract context, but it is not the active polish queue. For current launch instructions, verification commands, and completed evidence, start with `README.md` and `docs/LILLY_WORKBENCH_POLISH_PLAN.md`; verify this handoff against the live repo before implementing backend work.

This supersedes [`HANDOFF_GPT5.md`](HANDOFF_GPT5.md). The frontend has just received a full overhaul (3-zone shell, Look Studio overlay, character switcher, expression palette, NSFW LoRA pipeline, memory cleanup, advanced diagnostics). This document is the contract the backend must honor and the prioritized list of work that remains.

> Read this once top-to-bottom before touching any backend file. The "Do not break" list (§5) is non-negotiable — those names and shapes are wired into running UI.

---

## 1. What just shipped on the frontend

- **3-zone shell** in `frontend/src/App.tsx` — Stage | Chat | slim 3-tab Rail. Look Studio is no longer a tab; it's a **full-screen lazy-loaded overlay** at `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`. Esc / scrim closes.
- **Companion rail** trimmed to `Companion / Memory / Advanced`. New components:
  - `frontend/src/components/rail/CharacterSwitcher.tsx` (avatar tile row, create-new, right-click delete, calls `POST /api/characters`, `POST /api/characters/{id}/activate`, `DELETE /api/characters/{id}`).
  - Companion tab now houses tone / idle / reply mode / voice provider, plus a **Model & Provider drawer** (`<details>`) and an **OpenClaw Activity drawer**.
  - Memory tab: search input across Core / Living / Recall / Notes, three inner views, date-grouped daily notes (week/month/older).
  - Advanced tab: **System** card (LLM, voice, image provider, FAL key, character, last look, last expression), **Provider Health** chips, **Destructive Actions** drawer (typed-confirm RESET), and the existing `MemoryStatePanel` debug surface (still lazy).
- **LookStudioWorkspace** is split into `LibraryColumn`, `HeroPreviewColumn`, `GeneratorColumn`. The Generator column owns: prompt editor + vibe chips, Image Provider picker (4 dropdowns: SFW/NSFW × base/edit), LoRA stack, custom LoRA URL form, variant editor, avatar health.
- **NSFW image generation** is wired through new fields in the `/api/avatar/generate-base` and `/api/avatar/edit` request bodies (see §3).
- **Expression palette** is centralised in `frontend/src/data/expressionPalette.ts` and the chat regex now strips `[face: X]` / `[face: X|talk]` / `[expr: X]` / `[expression: X]` tokens. Mid-stream face tokens push the portrait swap through a new `setOnLiveExpression` hook (see §4).
- **Reduce-motion** support added (`@media (prefers-reduced-motion: reduce)` block in `frontend/src/index.css`).

The Live2D / VRM rigs were intentionally not touched.

---

## 2. Frontend → Backend contract (must keep working)

### 2.1 Existing endpoints the UI calls

These already work; they just receive new optional fields and new URLs in some bodies. **Do not rename** the response keys.

| Endpoint | New behaviour expected |
| --- | --- |
| `GET /api/characters` | Used by the new `CharacterSwitcher`. Each character must keep `id`, `name`, `live2d_model`, `voice`. |
| `POST /api/characters` | Body `{ name, tone_blurb, seed_identity_text, avatar_prompt, live2d_model, voice }`. Should return `{ id }`. |
| `POST /api/characters/{id}/activate` | Already used; now also fires from the tile row. |
| `DELETE /api/characters/{id}` | New consumer (right-click delete). Must accept `404` gracefully. |
| `GET /api/characters` / `GET /api/state/{id}` / `GET /api/memory/profile?character_id=…` | **Per-character scoping** is partially wired. Finish so memory + state are 100% routed by `character_id` for every character, not just `lilly`. |
| `GET /api/avatar/assets?character_id=…` | Same; ensure each asset row carries `character_id` so the switcher can derive thumbnails. |
| `POST /api/avatar/generate-base` | **NEW optional body fields**: `base_model: string`, `loras: [{path, scale}]`. Pipe them through to the FAL request. |
| `POST /api/avatar/edit` | Same new optional fields as above. |
| `POST /api/avatar/expression-variant` | Already used; ensure it honors the active character's NSFW provider when `nsfw: true`. |
| `POST /api/avatar/outfits` / `DELETE /api/avatar/outfits/{id}` | Same; backend must continue accepting `expression_base_asset_id`, `expression_variants`, `talk_variants`. |
| `POST /api/avatar/meta` | Now called from `GeneratorColumn` for hide / restore / set-primary / category. |
| `POST /api/config` | New consumer paths: `{ avatar: { provider, default_model, nsfw_default_model, edit_model, nsfw_edit_model, fal_api_key, api_key } }` and the existing `{ llm: { … } }` / `{ openclaw: { … } }`. |
| `POST /api/config/test-llm` | Still used by the Model & Provider drawer. |
| `POST /api/memory/profile/reset` | Still used; now gated behind a typed-confirm UI. |
| `POST /api/tts` | Still used by the voice preview button. |
| `GET /api/voices/{provider}` | Still used in the voice provider drawer. |

### 2.2 New endpoints the frontend would like

| Endpoint | Purpose |
| --- | --- |
| `GET /api/expressions/palette` | Returns the canonical palette so the system prompt and UI never drift. Suggested response: `{ "expressions": [{ "id", "label", "pack", "hints", "blurb" }], "packs": [{ "id", "label", "blurb", "promptSuffix" }] }`. The frontend already defines this shape in `frontend/src/data/expressionPalette.ts` — ship the same JSON and we'll make the file just a fallback cache. |
| `GET /api/avatar/loras` (optional) | Returns the user's curated LoRA library so it isn't only stored in `localStorage`. Until shipped, the frontend keeps everything in `lilly.nsfwLoraLibrary.v1` / `lilly.nsfwLoraSelection.v1`. |
| `POST /api/avatar/refusal-feedback` (optional) | When FAL responds with `has_nsfw_concepts: true` or refuses, surface a structured error so the UI can show a "switch to NSFW base" CTA without parsing strings. |

### 2.3 SSE event names — do not change

The chat stream still emits `type: "meta" | "text" | "sentence" | "audio" | "audio_unavailable" | "error" | "done"`. The frontend now also extracts `[face: X]` tokens from the streamed `text` events; the SSE shape itself is unchanged.

---

## 3. NSFW image generation — concrete backend changes

The frontend now sends two new optional fields with every base / edit request:

```jsonc
{
  "prompt": "...",
  "tags": ["..."],
  "slot": "fullbody",
  "character_id": "lilly",
  "nsfw": true,
  "base_model": "fal-ai/flux-lora",          // NEW — overrides character default for this request
  "loras": [                                 // NEW — array of LoRA URLs + scales
    { "path": "https://huggingface.co/.../lora.safetensors", "scale": 0.9 },
    { "path": "https://civitai.com/api/download/models/12345", "scale": 0.7 }
  ]
}
```

### Required wiring

1. **`backend/services/avatar_assets.py::_generate_avatar_via_fal`** must include `loras` in the FAL payload when present and the chosen endpoint accepts them. The whitelist of LoRA-accepting endpoints is currently `fal-ai/flux-lora` and `fal-ai/flux-2/lora`. Pass them as `loras: [{path, scale}, ...]`. If `base_model` is supplied, use it instead of the per-character default.
2. **NSFW default**: change the seeded `nsfw_default_model` from `fal-ai/ideogram/character` (which refuses adult content) to `fal-ai/flux-lora`. Keep `fal-ai/ideogram/character` as the SFW default.
3. **Refusal detection**: when FAL returns `has_nsfw_concepts: true` (or any HTTP 422 / refusal text), bubble it as a structured response field, e.g. `{ "asset": null, "refused": true, "reason": "model_refused" }`. The frontend will surface a one-tap "switch to NSFW base" CTA. Today it just logs.
4. **System-prompt NSFW slice**: when `experience.nsfw_on === true`, inject a brief paragraph into the system prompt that gives the LLM permission to be sexually explicit, while keeping safety lines (no minors, no non-consent, no real-person impersonation, etc.). Keep the slice short — the LLM does the rest.

The IDs used in the dropdowns live in `frontend/src/data/imageProviders.ts::IMAGE_PROVIDER_PRESETS`. The endpoint strings are passed through verbatim as `default_model` / `nsfw_default_model` / `edit_model` / `nsfw_edit_model`.

---

## 4. Expression trigger words — `[face: X]` system

### 4.1 What the frontend already does

- `frontend/src/data/expressionPalette.ts` is the single source of truth for the 30 expression IDs, their packs, and their hints.
- `frontend/src/hooks/useChat.ts::extractLatestFaceToken` sniffs each streamed `text` chunk for `[face: <id>]`, `[face:<id>|talk]`, `[expr: <id>]`, `[expression: <id>]`. The token is removed before display.
- A new `setOnLiveExpression` callback fires the moment the latest token changes; `App.tsx` wires it to `setCurrentExpression` + the Live2D mapping resolver. Result: portrait swaps mid-sentence, not at sentence boundaries.

### 4.2 What the backend has to do

1. **Update the system prompt** so the LLM emits these tokens. Suggested block (drop into the existing prompt builder near the personality slice):

   ```text
   Your face changes constantly. To swap the on-screen portrait, emit a token
   `[face: <id>]` (and `[face: <id>|talk]` while actively talking) right before
   the beat where the face should change. The user never sees the token — it
   is consumed by the renderer.

   Available expressions (id — feel):
   - neutral — calm baseline
   - soft_smile — warm, gentle reaction
   - happy — bright open joy
   - laugh — out-loud laugh
   - playful — light, mischievous spark
   - teasing — sly, taunting
   - smirk — knowing half-smile
   - blush — flushed, embarrassed warmth
   - flirty — inviting, charged
   - sultry — heavy-lidded, hungry
   - dreamy — soft-focus, lost in it
   - shy — eyes down, vulnerable
   - wink — quick mischief flash
   - surprised — caught off-guard
   - excited — eager, can't sit still
   - curious — head-tilt, listening in
   - thinking — considering
   - focused — locked in
   - serious — steady, no jokes
   - tender — protective, soft
   - reassuring — it's okay, breathe
   - proud — lit up by you
   - mischievous — up to something
   - sleepy — late-night drowsy
   - pouting — pretty pouting
   - concerned — worried for you
   - longing — aching for closeness
   - skeptical — brow up, not buying it
   - relieved — exhale of relief
   - talking — generic talking pose

   Use a face token at the start of every paragraph and any time the emotion
   shifts. Default to `neutral` if nothing else fits. Tokens are mandatory in
   the open / first sentence of every reply.
   ```

2. Continue emitting the `sentence` SSE event with `expression` derived by `backend/services/expressions.py::DIRECT_EXPRESSION_HINTS`. The new `[face: X]` tokens are an addition, not a replacement — the SSE event still wins for audio queue and logged history; the live token just makes the portrait swap snappier.

3. Build `GET /api/expressions/palette` so we can stop hard-coding the list in two places (frontend + system prompt). The frontend will fall back to the local `expressionPalette.ts` if the endpoint is unavailable.

---

## 5. Do not break

- SSE event types: `meta`, `text`, `sentence`, `audio`, `audio_unavailable`, `error`, `done`. Their fields (`expression`, `model_expression`, `streaming_text`, `index`, `wardrobe_action`) must keep working.
- `LillySettings` shape — see `frontend/src/types/index.ts`. New fields are fine; renames break the rail.
- `AvatarAsset.expression_variants` and `AvatarAsset.talk_variants` keys must stay strings keyed by the canonical expression ID.
- `AvatarOutfit.expression_base_asset_id`, `AvatarOutfit.expression_variants`, `AvatarOutfit.talk_variants` are now used for completion runs. Keep them.
- `WardrobeAction` shape (`outfit_id`, `outfit_name`, `category`, `preview_asset_id`, `expression_key`, `expression_base_asset_id`, `expression_variants`, `talk_variants`). The chat overlay relies on it.
- `AvatarAsset.image_usable` / `image_status` flags drive the avatar health card. Keep emitting them.
- Lazy module boundaries: `LookStudioWorkspace`, `Live2DCanvas`, `VRMCanvas`, `MemoryStatePanel`. Don't import them eagerly anywhere on the server-rendered shell.
- Active character routing: anywhere the backend currently treats `lilly` as a special case (memory, supermemory container tag, OpenClaw session) should be parameterised by `character_id`.

---

## 6. Suggested implementation order (45-min slices)

1. **Slice 1 — NSFW base default + LoRA pass-through** (`backend/services/avatar_assets.py`, ~30 min). Swap default, accept `base_model` + `loras[]`, forward to FAL. Manually verify with one Flux 1 dev + LoRA call.
2. **Slice 2 — Refusal detection + structured error** (~30 min). Surface `refused: true` from FAL responses; frontend already shows the CTA.
3. **Slice 3 — System prompt expression block + NSFW slice** (`backend/services/prompts.py` or wherever the system prompt is composed, ~45 min). Drop in the §4.2 block, gated NSFW slice on `experience.nsfw_on`.
4. **Slice 4 — `GET /api/expressions/palette`** (~30 min). Mirror the JSON in `frontend/src/data/expressionPalette.ts`. Optional but high leverage.
5. **Slice 5 — Per-character memory routing** (~60 min). Anywhere `lilly` is hard-coded for memory / supermemory / state, parameterise by `character_id`. Touch `backend/services/memory.py`, `backend/services/supermemory_*.py`, `backend/api/memory.py`. Verify by switching characters in the UI and confirming memory is segregated.
6. **Slice 6 — `DELETE /api/characters/{id}` hardening** (~20 min). Make sure the right-click delete flow doesn't leave orphaned assets / memory / state.
7. **Slice 7 — OpenClaw activity ingestion** (~45 min). Already toggled on/off via the rail; finish the actual ingestion path so the toggle does something visible.
8. **Slice 8 — Optional `GET /api/avatar/loras`** (~30 min). Persist the LoRA library server-side instead of `localStorage`.

Each slice is independently shippable. Slices 1–4 unblock the new UI immediately; 5–8 are quality-of-life.

---

## 7. Test recipe (manual)

1. Open the app — confirm the 3-zone layout, the slim right rail, and the new "Open Look Studio" CTA at the top of the rail.
2. Toggle 18+ on. Open Look Studio. Generator column → Image Provider drawer → switch NSFW base to "Flux 1 Dev + LoRA stack". Add the seed Flux Realism LoRA. Hit Save Provider. Generate a base portrait. **Expect** the request body to include `base_model: "fal-ai/flux-lora"` and `loras: [...]`.
3. Build a 5-expression Foundation pack from the Hero column. Verify each request includes the active character's `character_id`.
4. Switch to a second character via the avatar tile row (or create one). Check that memory + state actually swap (currently partially wired; finish in Slice 5).
5. In a chat reply, the LLM should now emit `[face: ...]` tokens. They must be invisible in the bubble and the portrait should swap mid-sentence.
6. Memory tab → type a substring you remember Lilly saying. Should hit Core / Living / Recall / Notes.
7. Advanced → Destructive Actions → type RESET → Reset Memory. Re-open and verify everything is wiped for that character only.
8. Resize to mobile. The rail becomes a slide-in panel. Esc closes Look Studio overlay even when the rail isn't open.

---

## 8. Quick reference — files touched in this overhaul

- New: `frontend/src/data/expressionPalette.ts`, `frontend/src/data/imageProviders.ts`, `frontend/src/components/rail/CharacterSwitcher.tsx`, `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`, `frontend/src/components/lookstudio/LibraryColumn.tsx`, `frontend/src/components/lookstudio/HeroPreviewColumn.tsx`, `frontend/src/components/lookstudio/GeneratorColumn.tsx`, `HANDOFF_GPT5_v2.md`.
- Rewritten: `frontend/src/components/LillyControlRail.tsx` (3608 → ~860 lines, look studio body extracted).
- Edited: `frontend/src/App.tsx`, `frontend/src/components/LillyStage.tsx`, `frontend/src/hooks/useChat.ts`, `frontend/src/index.css`.
- Removed: `frontend/src/components/rail/ProviderCharacterCard.tsx` (was a one-line re-export of the now-removed `ProviderCharacterCard`).

---

## 9. Out of scope for this handoff

- Live2D rig / shader work.
- VRM physics tuning.
- Voice / TTS provider rewrites (the rail just reorganised the existing controls).
- Any UI polish on Live2D scene (overlay layout left untouched aside from the surrounding chrome).

When you're done, append a short "v3 deltas" note at the bottom of this file and link it from `RUN_REGISTRY.md` if that pattern is in use. The frontend is already shipped against this contract; the moment you finish slices 1–4, the user gets working NSFW generation, live face swaps, and a real character switcher.

---

## v3 deltas

- Completed slices 1-4: FAL `base_model` override, LoRA pass-through for Flux LoRA endpoints, NSFW default switched to `fal-ai/flux-lora`, structured refusal responses, shared face-token prompt guidance, server-side expression palette endpoint, and backend stripping/parsing for `[face: ...]` tokens.
- Completed slices 5-8: tightened per-character memory/state routing, allowed OpenClaw gateway sessions for non-Lilly characters, hardened config-character deletion cleanup, surfaced OpenClaw recent activity in the rail, and added server-backed LoRA library persistence via `GET` / `POST /api/avatar/loras`.
- No `RUN_REGISTRY.md` was present in this repo, so there was no registry link to add.
