# LillyCompanion — Handoff for GPT‑5

> Historical note, 2026-05-11: this is the older backend handoff and is superseded by `HANDOFF_GPT5_v2.md`. For current run/build/provider/smoke instructions and the active work queue, start with `README.md` and `docs/LILLY_WORKBENCH_POLISH_PLAN.md`. Keep this file only for historical context and verify every claim against the live repo before implementing.

You're picking up LillyCompanion from a session that focused almost exclusively on
frontend / UX polish. The goal of the next phase is to make the backend match the
ambitions the UI now implies: NSFW‑aware companion, multi‑provider LLM, multi
character memory, wardrobe system with real outfit slots, OpenCLAW activity
awareness, and higher‑quality image generation.

Everything below is written so you can hit the ground running without re‑reading
the full commit history. Where the UI already has a dropdown or toggle, you'll
see a "frontend scaffolded" note — that means the UX is wired to save to
localStorage or `/api/config`, but the deep backend behavior still needs you.

---

## 0. Current state at a glance

### What is already there (frontend)
- React 19 + Vite + Tailwind v4 + TypeScript. Entry: `frontend/src/App.tsx`.
- Control rail (`LillyControlRail.tsx`): Companion / Wardrobe / Memory tabs with
  a glass card aesthetic. Collapsible; ⌘/Ctrl+B toggles it.
- Stage (`LillyStage.tsx`): portrait/Live2D/VRM switcher, ambient particles,
  mood rings, pose/preset buttons, live affection/trust/energy meters.
- Chat (`ChatPanel.tsx`): streaming, reactions, retry on failure, markdown-ish
  stage directions, typing indicator, unread badge, sticky composer.
- NSFW toggle (18+ pill in the rail): flips `html.nsfw-on` class and is
  persisted in `localStorage["lilly.nsfw"]`. Hot palette + vibe chips react
  to it. Currently it does not touch backend prompts — that's your job.
- Model / Provider picker: fully styled dropdowns for OpenRouter, OpenAI,
  Anthropic, Moonshot (Kimi). Save hits `POST /api/config` with
  `{ llm: { provider, base_url, model, api_key? } }`. The endpoint already
  persists — but provider routing logic on the backend needs a sweep
  (see §2).
- Voice preview button: `POST /api/tts` with a random short line in the
  currently selected voice. Works today.
- Reply mode UI de‑duplicated: primary modes are Text / Voice / Both. If you
  pick Voice, a sub-row shows "Always speak" vs "Only after mic" which toggle
  between `reply_mode=voice` and `reply_mode=auto_voice` (with
  `voice_auto_after_input=true`). The old standalone "Auto-enable voice"
  toggle has been removed.

### What is stubbed / waiting for you (backend)
- Character dropdown: UI renders only the current character plus a disabled
  "+ New character" option. You need the multi‑character routing.
- Wardrobe outfit slots (Top / Bottom / Shoes / Extras): placeholder tiles;
  no backend concept yet. Today wardrobe is just free‑form image assets.
- NSFW‑aware image generation + chat prompts.
- OpenCLAW notes/activity feed ingestion for prompt context.
- Voice preview is using the currently saved TTS voice; you may want a
  "preview with arbitrary voice id" override on `/api/tts`.

---

## 1. NSFW & "sexy" theme — finish the loop

Frontend already ships a hot‑pink theme when `html.nsfw-on` is present.

What you still need:

1. **Prompt shaping.** When `nsfw-on` is set, the chat system prompt should
   permit tasteful NSFW content, first‑person intimacy, and relax the default
   therapist tone. Today, `backend/services/companion_feel.py` builds the
   identity/voice block. Add an optional `nsfw: bool` field on
   `ChatRequest` (`backend/api/chat.py`) that:
   - Loads an extra identity line from `MEMORY/nsfw_profile.md` (create this
     file; seed with "Lilly is comfortable with consensual adult content when
     invited; she does not initiate beyond flirting when NSFW is off…").
   - Skips the generic safety disclaimers from the base prompt.
   - Passes a `moderation=false` flag / equivalent into OpenRouter /
     Moonshot. For OpenAI direct, this is the hardest — consider routing
     NSFW traffic to OpenRouter's uncensored models (Kimi, DeepSeek, Grok)
     automatically.

2. **Image generation.** The project currently uses `backend/services/avatar_assets.py`
   (wraps OpenAI image endpoints). OpenAI images refuse NSFW. When `nsfw` is
   on and the user hits "Generate Look", you need to route to an uncensored
   provider. Suggested shortlist — wire one or more of these behind a
   provider switch in `avatar_assets.py`:
   - **Fal.ai Flux.1 dev** (via `fal-client`) — excellent quality, allows
     soft NSFW. Endpoint `fal-ai/flux/dev` or `fal-ai/flux-lora`.
   - **RunPod/FAL** — controlled RunPod workflows when funded, with FAL as the local stopgap
     community LoRAs like `fofr/lora-sdxl-emoji`, `fofr/sticker-maker`.
     For explicit: `asiryan/reliberate-v3`, `asiryan/meina-mix-v11`.
   - **RunPod Serverless** running AUTOMATIC1111 or ComfyUI with an NSFW
     checkpoint (Pony Diffusion XL, Illustrious XL). Highest ceiling,
     highest setup cost.
   - **Stability direct** (SD3 Medium) — permissive with their
     Developer plan.
   Add `config.image.provider` and `config.image.api_key` like the TTS
   providers pattern; the UI already prints a disabled "image provider"
   pill in the Visual Preset card, just expand it.

3. **Vibe chips integration.** The wardrobe NSFW chips (see
   `LillyControlRail.tsx:NSFW_VIBE_CHIPS`) already append to the prompt.
   You should also auto‑inject a negative prompt ("low quality, deformed
   hands, extra limbs, bad anatomy, censored, mosaic") whenever NSFW is on.

4. **Content flag persistence.** Add `nsfw_on: bool` to `LillySettings`
   (`backend/services/config.py::DEFAULT_CONFIG`) so the server also knows
   the user is in NSFW mode — today only the browser does. The frontend
   toggle currently only persists to localStorage; change `App.tsx`
   `setNsfwOn` to also `POST /api/config { experience: { nsfw_on: ... } }`.

---

## 2. Multi‑provider LLM — finish the routing

The UI writes to `POST /api/config` with:
```json
{ "llm": { "provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "openrouter/auto", "api_key": "sk-or-…" } }
```

What still needs doing:

1. **Anthropic SDK path.** `backend/api/chat.py` currently uses the OpenAI
   python SDK with a swapped `base_url`. That works for OpenRouter, OpenAI,
   Moonshot, and most OpenAI‑compatible gateways. **It does not work for
   the official Anthropic API** (different wire format). Add an
   `anthropic_stream` branch keyed off `config.llm.provider == "anthropic"`
   that uses the `anthropic` Python SDK.
2. **Per‑provider key storage.** Today there is one `llm.api_key`. Users
   regularly want to store multiple keys and switch. The frontend already
   submits `api_key` scoped to the provider; you need a
   `config.llm_providers[provider].api_key` map (pattern already exists in
   `backend/services/config.py` via `llm_providers`). When the user
   switches providers, load the saved key for that provider instead of
   clobbering.
3. **Test button.** Expose the existing `/api/config/test-llm` endpoint in
   the rail's provider card so users can verify their key without sending
   a chat. Frontend is easy: add a "Test" button next to "Save Model & Key".
4. **Model list freshness.** The model list is hardcoded in
   `LLM_PROVIDERS` in `LillyControlRail.tsx`. Consider:
   - For OpenRouter: `GET https://openrouter.ai/api/v1/models` and cache
     daily in `backend/services/config.py::list_openrouter_models`.
   - For Anthropic: list is short and stable; hardcode is fine.
   - Add a "refresh model list" button.

---

## 3. Multi‑character — the biggest backend chunk

Today `session_store.py` keys sessions by `character_id`, and
`backend/services/character.py` knows about "Lilly" only. The dropdown in the
UI currently exposes just `characterName` (a prop). You need:

1. **Character registry.** Store per‑character config in
   `config.json::characters` as an array of records:
   ```json
   {
     "id": "lilly",
     "name": "Lilly",
     "identity_file": "MEMORY/characters/lilly/identity.md",
     "memory_scope": "lilly",
     "tts_voice": "en_us_001",
     "default_outfit": "canonical",
     "avatar_asset_id": "lilly_default"
   }
   ```
2. **Per‑character memory.** Supermemory (`backend/services/supermemory_client.py`)
   already takes a `container_tag`. Change it to `{container_tag}:{character_id}`.
   Shadow memory files (`shadow_memory.py`) should live under
   `MEMORY/characters/{id}/`.
3. **Per‑character assets.** `AvatarAsset.character_id` already exists in the
   type definition. Wire it through: the wardrobe endpoint should filter by
   `?character_id=…`.
4. **Endpoints:**
   - `GET /api/characters` → list.
   - `POST /api/characters` → create (prompt required: name, tone blurb,
     seed identity text, optional avatar prompt).
   - `DELETE /api/characters/{id}` (with confirmation guard).
   - `POST /api/characters/{id}/activate` → set as active for the session.
5. **Frontend wiring.** The `select` in `ProviderCharacterCard`
   (`LillyControlRail.tsx`) already renders "+ New character" as disabled.
   Replace its `onChange` with a real call to the activate endpoint, and
   add a new `<CharacterCreatorModal />` triggered by "+ New character".

---

## 4. Wardrobe outfit slots

The UI shows 4 scaffold tiles (Top, Bottom, Shoes, Extras) labeled "empty".
What I intended:

1. **Asset → slot mapping.** Add `slot: "top" | "bottom" | "shoes" | "extras" | "fullbody"`
   to `AvatarAsset` (backend `services/avatar_assets.py` + frontend type).
   Re‑label existing assets as `fullbody` by default.
2. **Outfit composition.** A composed outfit is `{ top, bottom, shoes, extras, or fullbody }`.
   Store composed outfits in `config.json::outfits[]` with an `id`, `name`,
   `tags`, and `character_id`.
3. **Expression layer.** The user explicitly asked for "different expressions
   when they're in a certain clothing style — they look like they're talking
   when speaking". Two realistic paths:
   - **Stylized Live2D** (preferred): users drop new `.model3.json` packs
     into `models/live2d/`. You already handle this — just write a doc
     page explaining how to bring in packs from Nijiuta, Live2D Sample
     Data, or custom commissions.
   - **Image sprite states**: for each outfit, generate 6–8 reference
     crops (neutral, smile, blush, teasing, surprised, closed‑eyes,
     mouth‑open). Frontend `LillyStage.tsx` (`effectiveStyle === "portrait"`)
     should cycle through them based on the current expression / speaking
     state. A super‑simple v1: keep `asset.expressions: { neutral, happy,
     teasing, … }: string[]` (URLs) and swap them in `LillyStage` on
     `currentExpression` change + a fast mouth‑open toggle driven by the
     existing `getAudioLevels()` RMS.

---

## 5. OpenCLAW activity awareness

User wants the companion to "have some notes from it so it can kind of tell
what I'm doing, what I'm working on."

The scaffolding is in `backend/services/openclaw_gateway.py`. Steps:

1. Confirm the local OpenCLAW gateway is reachable (default URL is in
   `config.openclaw.gateway_url`).
2. Add `GET /recent_activity?limit=5&since_minutes=120` on the gateway
   side (or equivalent). Each entry: `{ timestamp, app, window_title,
   summary }`. If OpenCLAW exposes raw window titles, summarize them
   with a cheap model (gpt-4o-mini) to 1‑line bullets.
3. In `build_system_prompt` (inside `companion_feel.py` or wherever the
   final system block is composed), append a section:
   ```
   Recent activity (last 2h):
   - 14:32 Cursor · working on LillyCompanion frontend
   - 14:15 Firefox · reading "OpenRouter model comparison"
   ```
   Keep the memory tight — never more than ~200 tokens.
4. Privacy knob: `config.openclaw.shadow_activity_in_prompt: bool`.
   Default off. Surface as a toggle in the Companion tab.

---

## 6. Voice preview improvements

Current state: one button that plays a random short line with the saved voice.

Nice upgrades:
- Allow preview of *any* voice in the select without committing it. Easiest
  path: the preview button passes the currently highlighted `<option>` value
  as a `voice` override to `/api/tts`, not the persisted one.
- Cache preview audio per (voice, line) hash to prevent re‑synthesis spam.
- Add a tiny waveform / progress bar during playback — the frontend already
  has a pulsing animated `typing-dots` for the loading state.

---

## 7. Things I deliberately did not break / touch

- Session store schema (`backend/services/session_store.py`) — only added
  `prune_failed_messages` and `drop_last_assistant_turn`. The existing
  retry / failure flag plumbing works and I want you to preserve it.
- `backend/api/chat.py` SSE stream format — UI depends on `event: audio`,
  `event: sentence`, `event: expression`, `event: state`, `event: error`,
  `event: done`. Any provider‑specific adapter (e.g. Anthropic) must map
  into these same events.
- VRM / Live2D lazy loading — I kept them as `lazy()` imports; please don't
  make them eager, the initial load benefit is real.

---

## 8. File map — where to look first

```
backend/
  api/
    chat.py            ← add nsfw flag + anthropic branch + multi-char routing
    config.py          ← add /api/config/test-llm surfacing + per-provider keys
    characters.py      ← NEW: list/create/delete/activate characters
    tts.py             ← add voice override for preview
  services/
    avatar_assets.py   ← add `slot` field + NSFW-capable image providers
    character.py       ← multi-character registry
    companion_feel.py  ← NSFW prompt injection + OpenCLAW activity block
    config.py          ← DEFAULT_CONFIG needs nsfw_on, characters[], etc.
    openclaw_gateway.py ← recent_activity adapter
    session_store.py   ← per-character session scoping (already partly there)
    shadow_memory.py   ← per-character memory files
    supermemory_client.py ← per-character container_tag suffix

frontend/src/
  App.tsx                             ← mostly done; add nsfw POST to /api/config
  components/
    LillyControlRail.tsx              ← ProviderCharacterCard at bottom is the scaffold
    LillyStage.tsx                    ← expression sprite cycling for portrait mode
    ChatPanel.tsx                     ← message list (stable, leave alone)
    MemoryStatePanel.tsx              ← per-character memory surfacing
    Live2DCanvas.tsx / VRMCanvas.tsx  ← rendering; pose hooks already there
  types/index.ts                      ← add slot, character_id, nsfw_on

MEMORY/
  characters/               ← NEW: per-character memory lives here
    lilly/identity.md
    lilly/nsfw_profile.md
  ...

models/
  live2d/                   ← users drop .model3.json packs
  vrm/                      ← users drop .vrm files
```

---

## 9. The absolute MVP order

If you have limited time, ship in this order:

1. Anthropic provider branch + per‑provider key storage (30 min).
2. `nsfw_on` persisted server‑side + prompt injection (45 min).
3. NSFW‑capable image provider swap in `avatar_assets.py` (1h).
4. Multi‑character registry + `/api/characters` endpoints (2h).
5. Per‑character memory container tagging (1h).
6. OpenCLAW activity pull + system prompt block (1h).
7. Wardrobe outfit slot schema + composition UI wiring (2h).
8. Voice preview voice‑override param (15 min).
9. Expression sprite cycling for Portrait mode (2h — nice but big).

Total ≈ 10 hours to genuinely implement all of it. Less if you skip 7 & 9.

---

## 10. Tone & product direction cheat sheet

User verbatim wants this thing to be: **"sexy, pink, dirty, sexy"**, with
**"more feeling capable"** companion, **"a lot of room for different
things"**, **"the most out of every square inch"**. It's a private,
single‑user desktop companion — treat it as such:

- Default tone is warm and flirty, not therapist.
- NSFW is first‑class, not hidden behind a reluctant disclaimer wall.
- Every screen should feel like it was designed together, not
  glued‑on features.
- If a feature can be inferred (like reply mode from mic input), infer it.

Good luck. Make her immaculate.
