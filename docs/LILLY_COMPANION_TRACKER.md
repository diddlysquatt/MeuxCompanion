# Lilly Companion Work Tracker

Last updated: 2026-05-11

## Current Reader Guide

This tracker is now a historical ledger and backlog, not the active execution queue. Use these files in this order:

1. `docs/LILLY_WORKBENCH_POLISH_PLAN.md` - active polish queue, checkoff rules, ownership map, and execution evidence.
2. `README.md` - current run, build, provider setup, smoke, and audit commands.
3. `docs/LILLY_RECOVERY_RUNBOOK.md` - practical recovery steps for stuck launch, broken images, provider config, and memory sync.
4. `docs/LILLY_FINAL_QA_PACKET.md` - final polish proof packet, pass/fail matrix, residual risk, and next recommended item.
5. `frontend/README.md` - current frontend scripts and smoke coverage.
6. `HANDOFF_GPT5_v2.md` - historical backend contract context only; verify every claim against the live repo before implementing.
7. `HANDOFF_GPT5.md` - older superseded handoff kept for historical reference only.

Current integrated app URL:

```text
http://127.0.0.1:8012
```

Current verification commands:

```powershell
cd frontend
npm run build
npm run audit:build-output
npm run smoke:browser
cd ..
```

Focused backend suites are listed in `README.md` and the active polish plan. Do not treat the completed notes below as permission to skip current proof; every new checkoff still needs code/docs inspection, Browser or Playwright evidence, tests or audits, and an execution-log entry in the polish plan.

## Active Status As Of 2026-05-11

- Active source of truth: `docs/LILLY_WORKBENCH_POLISH_PLAN.md`.
- Active queue after the final QA packet pass: complete.
- Completed polish evidence already lives in the polish plan through README accuracy, including Look Studio, rail, chat, stage, memory, voice, accessibility, responsiveness, recovery, concurrency, performance, lazy-load, build-output, smoke harness, and README passes.
- `output/browser-smoke/latest.png` is the current smoke screenshot artifact; additional screenshots may exist as historical evidence.
- Known process rule: heartbeat runs may inspect and notify, but must not check off items unless they actually changed code or documentation, verified UI where relevant, ran the required checks, and logged evidence.

## Historical Direction From April 2026

- Make the primary app feel like a companion surface first: stage and chat should sit together, with the rail as secondary tooling.
- Keep portrait/image generation as the main outfit path. Live2D stays useful for presence, lip sync, and model experiments, but generated portrait expression packs are the practical v1 for clothing and mood changes.
- Treat adult mode as explicit 18+ user intent and route prompts/providers accordingly, while staying inside provider rules instead of trying to bypass provider safety systems.
- Keep memory local-first, character-scoped, and visible in the UI so state changes are easy to debug.

## Comprehensive Improvement Backlog

### Look Packs / Outfit System

- Make one canonical identity anchor per companion the source of truth for all generated looks.
- Add a guided approval step before a new base portrait becomes the canonical identity anchor.
- Keep whole generated looks as v1 clothing instead of paper-doll compositing.
- Add look-pack presets: Foundation, Flirty, After Dark, Story, Full Set, and Custom.
- Add outfit/look presets: casual, cozy, office, date night, lingerie, beach, formal, sleepwear, fantasy, and custom.
- Keep per-pack prompt locks for same face, same adult age presentation, same body type, same hair, same crop, same outfit, and same camera angle.
- Save all generation metadata with every asset: provider, model, prompt, prompt suffix, source base asset, expression key, talking flag, adult flag, and approval status.
- Add per-variant approval metadata: approved, needs review, rejected, broken, hidden, favorite.
- Add visual compare cards for base vs variant with approve, retry, hide, and replace actions.
- Add missing-only completion for look packs so bad or partial runs can be resumed without regenerating everything.
- Add per-expression regenerate and replace controls.
- Add partial failure recovery so one failed FAL image does not block the whole pack.
- Add batch controls for pause, resume, retry failures, and cancel.
- Add perceptual hash or metadata fingerprint dedupe to avoid duplicate/broken repeat generations.
- Add crop/aspect enforcement so expression variants stay aligned with the base portrait.
- Add talking-variant prompt templates that only change mouth shape and expression, not outfit or pose.
- Add pack import/export as JSON plus assets for backups and sharing between Lilly installs.
- Keep Live2D/VRM import as an advanced renderer path while portrait look packs remain the default workflow.

### Image Generation

- Keep FAL as the primary image backend.
- Use Ideogram Character for canonical identity/base image flows where it gives the best identity control.
- Use Flux Kontext for expression edits, talking variants, and look changes because it is built for character-preserving edits.
- Add provider/model scoring notes inside the UI so the best model choice is clear without exposing raw IDs by default.
- Add safe preview handling when adult mode is off while preserving existing adult assets in the private library.
- Add image repair flows for all-black, corrupt, missing, hidden, and low-quality assets.
- Add retry prompts that preserve identity while simplifying pose/background if generation fails.
- Add library pagination or virtualization once asset count grows.
- Add a thumbnail crop normalizer so grids do not jump around.
- Add a "use current image as new anchor" flow with confirmation and metadata.

### UI / UX

- Keep the rail as a small command center: Companion, Look Studio, Memory, Advanced.
- Keep daily-use controls up front: active model preset, voice, adult mode, reply mode, current look, and pack status.
- Hide raw provider keys, model IDs, Live2D metadata, avatar health, slot assignment, and debug panels behind drawers.
- Add a top Current Setup strip that summarizes model, voice, active look, and pack state.
- Collapse long button grids into segmented controls, small menus, and focused primary actions.
- Add clear empty states for no base portrait, no saved looks, partial pack, missing FAL key, and missing DeepSeek key.
- Keep progress compact: inline chips and progress bars instead of blocking overlays.
- Add a persistent mini-progress indicator for long expression-pack jobs.
- Make mobile rail a full-screen sheet with sticky primary actions and no horizontal overflow.
- Audit typography density, all-caps labels, pill count, card nesting, and glow effects.
- Use icon controls for familiar actions: save, delete, regenerate, hide, retry, apply, preview.
- Make active look, active expression, active renderer, and active model preset visually obvious.
- Add a command palette for advanced actions once the default flow is simplified.

### Chat / Expression / Stage

- Keep internal expression events structured and separate from display text.
- Do not show expression tags, response-mode tags, bracket tags, or stage directions in chat bubbles.
- Add a structured side channel for expression, look-pack action, voice style, and memory write hints.
- Add expression smoothing so rapid sentence changes do not flicker the stage.
- Prefer active look talking variant, then active look still variant, neutral talking, neutral still, and base image.
- Add user-is-typing portrait behavior from the active pack.
- Add sentence-level emotion timelines for first, middle, and final sentence beats.
- Add wardrobe intent examples so Lilly changes saved looks naturally only when asked or contextually appropriate.
- Add failed-stream recovery that retries without duplicate bubbles or stale visual state.
- Add adult/flirty response regression tests that keep personality while removing meta narration.

### Voice / Audio

- Keep sentence-level TTS as default because it already matches expression timing.
- Add voice provider, voice, key status, and preview to the main Companion panel.
- Keep xAI TTS as a polished option and TikTok as low-friction fallback.
- Add TTS queue cancellation on fresh start, retry, character switch, and provider switch.
- Add latency logging for first LLM token, first TTS audio, and full spoken reply.
- Add mocked speech/expression sync tests.
- Add voice-error recovery that falls back to text without blocking chat.
- Research realtime xAI voice only after chat, look, memory, and expression orchestration are stable.

### Models / Providers

- Keep official DeepSeek V4 Flash as the default fast companion model.
- Keep official DeepSeek V4 Pro as the deep/long-context preset.
- Keep OpenRouter DeepSeek Flash/Pro as provider fallback presets.
- Move old provider/model IDs into Advanced only.
- Add a "test active preset" button that masks keys and never prints secrets.
- Add provider-scoped saved config for LLM, TTS, and image backends.
- Add SillyTavern-style import/export for model presets.
- Add clear reasoning modes: Fast, Think, Deep.
- Add backend regression tests so keys cannot leak across providers.

### Memory / Character Coherence

- Split character identity memory from relationship memory.
- Store look-pack names, visual preferences, and user feedback as structured memory.
- Add memory filters for identity, relationship, visual preferences, boundaries, and recent.
- Add a memory write policy so temporary outfit experiments do not pollute durable identity.
- Add pin/forget controls for visual preferences.
- Add daily summary compaction with character-scoped storage.
- Make memory failures non-blocking for chat.
- Add "why she remembers this" metadata in Advanced memory view.

### Reliability / Testing

- Expand `npm run smoke:browser` coverage for mobile rail, pack completion, Advanced drawers, and chat bouncing regressions.
- Add frontend assertions for no horizontal overflow at 390, 768, 1440, and 1920 px.
- Add backend tests for missing-only pack planning and partial-pack retry.
- Add failure mocks for FAL, DeepSeek, TTS, and image downloads.
- Add asset validation tests for corrupt, black, missing, hidden, and rejected images.
- Add concurrent config/write tests for outfit save/delete and provider switching.
- Add secret scanning in smoke so keys never appear in logs, UI, or committed files.
- Document local setup, provider keys, Live2D import, look-pack workflow, and recovery steps.

### Performance / Architecture

- Split `LillyControlRail` into CompanionPanel, LookStudioPanel, MemoryPanel, and AdvancedPanel.
- Move look-pack/image helpers into typed modules instead of component-local logic.
- Memoize repeated asset lookup maps and selectors.
- Virtualize large libraries.
- Lazy-load Live2D/VRM and never import them during portrait-only use.
- Add feature-level splitting for heavy debug tools.
- Cache generated image metadata reads where safe.
- Avoid broad `App.tsx` state dependencies that rerender the entire surface.
- Add request cancellation for image-generation UI operations once backend support exists.
- Track build chunk sizes and smoke runtime in this tracker.

## Historical Completed Notes

- Created a one-minute heartbeat automation for continued work in this thread.
- Added optional xAI Grok TTS provider support with the five current xAI voices (`eve`, `ara`, `rex`, `sal`, `leo`).
- Tightened the app shell so the stage and chat can sit side by side on desktop instead of forcing the chat composer far down the page.
- Made the chat panel `relative`, capped textarea growth more aggressively, and moved the jump-to-latest control into the panel's own coordinate space.
- Made image generation/editing slot-aware from the wardrobe UI, so generated assets can be tagged as `top`, `bottom`, `shoes`, `extras`, or `fullbody`.
- Made saved outfits apply to persistent visual state, including `outfit_id`, `outfit_name`, preview asset, category, and source.
- Added an in-app FAL image provider settings section for key/model setup.
- Improved FAL response handling with configured model fallbacks and a shared response image extractor.
- Made Live2D model discovery recursive within each rig folder and added `scripts/import_live2d_drop.py` for `_incoming` drops.
- Fixed chat SSE keepalive behavior so slow LLM/TTS work no longer silently drops the stream after a quiet 30-second queue window.
- Added atomic config writes to reduce settings/key/model save clobbering.
- Fixed expression carry-forward so a resolved expression such as `mischievous` stays coherent across nearby generic sentences in the same reply.
- Constrained the desktop console rail to the available viewport and made its long wardrobe/provider content scroll internally.
- Stopped runtime mutation of imported Live2D rigs. Auto-generated canvas params now live in `models/live2d_mappings/{model_id}.json`; legacy in-rig `mapping.json` files are read and mirrored to that sidecar.
- Live2D capabilities now report loose `.exp3.json` files without patching them into `.model3.json`.
- Fixed chat streaming so live assistant text updates a single draft bubble and finalizes in place instead of swapping between a separate streaming bubble and final message.
- Fixed a startup/settings race where the selected-character refresh effect could clear the chat during or right after a user send.
- Moved the new-message/jump-to-latest pill above the voice/composer area and stopped it from covering the input controls.
- Made config writes more resilient on Windows by using per-process temp files plus retry/fallback handling for transient `config.json` replace locks.
- Fixed provider switching so saving OpenAI/OpenRouter model settings without a new key no longer carries the previous provider's key into the selected provider.
- Updated OpenAI-compatible LLM calls for current OpenAI models such as `gpt-5-mini`, using `max_completion_tokens` where required.
- Set working cloud defaults: active OpenRouter route is `openrouter/auto`; saved OpenAI route is `gpt-5-mini`; OpenClaw/OpenFlow remains enabled at `http://127.0.0.1:18789`.
- Verified FAL image generation end to end with a safe-for-work Lilly portrait smoke test: `data/avatar_assets/lilly/lilly_306e3e9f405d.webp`.
- Hardened shadow-memory daily-note reset so a locked WSL-side note file is cleared when possible and does not break the whole reset route.
- Hardened avatar metadata writes with per-record temp files, transient Windows replace retries, cleanup of stale temp files, and a shared writer for primary-asset demotion.
- Serialized outfit save/delete config mutations inside `avatar_assets` so concurrent outfit actions in the same app process do not race between load and save.
- Added visible expression-pack progress in the wardrobe rail. Pack generation now runs still/talking variants sequentially through the single-variant endpoint, showing completed/total count, current expression, and partial failures instead of freezing on one long request.
- Added an avatar health panel to the wardrobe rail with Ready/Broken/Hidden counts plus per-asset Hide/Restore and Retry actions for generated images that need cleanup.
- Added a persistent `hidden` flag to avatar asset metadata. Hidden assets stay listed for health/debugging but are excluded from the normal wardrobe picker and primary auto-promotion.
- Promoted saved outfits into lightweight look packs. Outfit records now persist the expression base asset plus still/talking variant maps, and the wardrobe cards show face/talking coverage so a saved look is visibly more than a slot snapshot.
- Updated outfit application to prefer a renderable expression base when present, keeping generated portrait reactions synchronized with the selected saved look.
- Split optional Live2D/VRM renderer loading into smaller async runtime chunks. The stage components now stay tiny, portrait mode no longer imports Pixi/Live2D or Three/VRM stacks, and production builds no longer emit the renderer chunk warning.
- Added stricter Live2D cleanup on unmount so switching from Live2D back to portrait removes the canvas and stops the old model/ticker instead of leaving WebGL work behind.
- Added a repeatable browser smoke harness at `scripts/lilly_browser_smoke.mjs`, exposed as `npm run smoke:browser` from `frontend/`. It mocks chat streaming, voice preview, and image generation, exercises wardrobe/outfit controls, stages provider controls without saving keys, and verifies the Live2D-to-portrait canvas lifecycle.
- Hardened Live2D async loading with a generation guard so a model that finishes loading after the stage has switched away is destroyed quietly instead of touching a disposed Pixi app.
- Added official DeepSeek as a first-class LLM provider with `deepseek-v4-flash` as the fast companion default and `deepseek-v4-pro` as the deep preset. OpenRouter fallback presets now include `deepseek/deepseek-v4-flash` and `deepseek/deepseek-v4-pro`.
- Added SillyTavern-style model presets in the Companion rail, including fast/deep DeepSeek variants, OpenRouter DeepSeek fallbacks, and a hidden advanced provider/model editor for raw routing.
- Refocused the rail into `Companion`, `Look Studio`, `Memory`, and `Advanced`. Raw provider keys, Live2D/VRM rig details, FAL model fields, and health/debug surfaces are now tucked behind drawers instead of crowding the default path.
- Promoted saved outfits further into look packs by adding backend completeness metadata (`ready`, `partial`, `missing`) and forwarding expression/talking maps through chat wardrobe actions.
- Updated app-side wardrobe application so chat-triggered outfit changes prefer the look-pack expression base and preserve the pack's still/talking variant maps.
- Updated the browser smoke harness for the Look Studio flow and DeepSeek provider staging.
- Added a backend missing-only look-pack planner plus a "Complete Pack" action in Look Studio that generates only missing required still/talking expression variants.
- Added saved look-pack status filters for ready, partial, missing, broken, and hidden packs.
- Moved slot/paper-doll organization controls behind "Advanced Library Tools" so the default Look Studio path stays focused on whole generated looks.
- Added a compact Current Setup strip to the rail header for model, voice, active look, and pack status.
- Removed response-mode and expression labels from visible chat bubbles, added chat-visible look-change confirmation, and scrubbed common assistant stage directions before display/TTS.
- Fixed DeepSeek/OpenClaw routing so the OpenClaw gateway only intercepts Lilly chat when the active LLM provider is explicitly `openclaw`; DeepSeek chat now bypasses stale OpenClaw/OpenRouter model config.
- Updated browser smoke request-failure handling so intentional aborted voice-list fetches from provider switching do not fail the whole smoke run.
- Added duplicate-send guards at both the App turn boundary and ChatPanel composer boundary so rapid Enter/click actions cannot start two visible user turns before React loading state catches up.
- Capped sentence-level voice waits with `LILLY_TTS_SENTENCE_TIMEOUT_SEC` and shortened xAI TTS HTTP timeout so slow voice generation falls back to text instead of holding the whole chat stream open.
- Moved remote Supermemory conversation capture off the critical chat-stream path; local session/state updates still run before `done`, while remote capture happens in a background thread.
- Refreshed primary model catalogs: OpenAI now surfaces GPT-5.5/5.4 family models, Anthropic surfaces Claude Opus 4.7/Sonnet 4.6/Haiku 4.5, Moonshot defaults to Kimi K2.6, Groq surfaces GPT-OSS/Compound/Llama 4 options, and OpenRouter keeps DeepSeek V4 plus current fallback routes in the primary list.
- Fixed the 18+ toggle startup race so a missing `localStorage` preference no longer overwrites the backend `experience.nsfw_on` value on first load.
- Extended the browser smoke harness with a rapid duplicate-submit check; it now verifies two total mocked replies after two intentional sends, not three.

## Verification Notes

- `npm run build` passes without Vite chunk-size warnings. Renderer split output: Live2D component is about 14.6 kB, VRM component is about 9.3 kB, with Pixi/Cubism/Three/VRM loaded only through async vendor chunks.
- `python -m pytest tests/test_tts_cache.py tests/test_tts_api.py tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_chat_expression_stream.py -q` passes: 22 tests.
- Follow-up targeted check `python -m pytest tests/test_chat_expression_stream.py tests/test_tts_cache.py -q` passes: 15 tests.
- Live2D safety check `python -m pytest tests/test_live2d_model_capabilities.py tests/test_character_registry.py tests/test_expressions.py -q` passes: 20 tests.
- Local rendered UI was checked at `http://127.0.0.1:8012` with bundled browser automation after the in-app browser bridge failed because its `node_repl` runtime selected Node `22.13.0` while requiring `>=22.22.0`.
- Desktop UI check: no horizontal overflow; rail height is constrained to 766 px on a 1440x920 viewport; rail inner scroll area handles long wardrobe content.
- Mobile UI check: no horizontal overflow; stage and chat stack cleanly, with the composer staying inside the chat panel rather than running down the whole screen.
- Browser stream test with a mocked `/api/chat/stream` confirms one visible user bubble and one visible assistant bubble after completion; no duplicate assistant bubble and no post-stream wipe.
- Current provider checks: official DeepSeek `deepseek-v4-flash` and `deepseek-v4-pro` both pass `/api/config/test-llm`; OpenClaw/OpenFlow remains enabled with agent `main`.
- FAL smoke generation succeeded through the configured fallback chain (`fal-ai/recraft-v3`) and downloaded a usable local WebP asset.
- Latest focused verification: `python -m pytest tests/test_lilly_settings.py tests/test_llm_routing.py tests/test_chat_expression_stream.py tests/test_shadow_memory.py -q` passes: 26 tests.
- Avatar write hardening verification: `python -m pytest tests/test_avatar_asset_validation.py tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py -q` passes: 7 tests.
- Expression-pack progress verification: `npm run build` passes, `python -m pytest tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_avatar_outfits.py -q` passes: 7 tests, and bundled browser automation loads the wardrobe rail without console or 400+ network errors.
- Avatar health panel verification: `python -m pytest tests/test_avatar_asset_validation.py tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py -q` passes: 9 tests, `npm run build` passes, and browser automation confirms the wardrobe rail renders Avatar Health with Ready/Broken/Hidden counts and no console or 400+ network errors.
- Look-pack outfit verification: `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py -q` passes: 10 tests, `npm run build` passes, and bundled browser automation confirms the wardrobe rail renders Saved Outfits, Expression Studio, and Avatar Health with no console or 400+ network errors.
- Renderer split verification: bundled browser automation loads `http://127.0.0.1:8012`, confirms Stage and Conversation render, toggles Live2D on, observes a canvas, toggles Portrait back on, confirms the canvas is removed, and sees no failed requests or non-WebGL console messages. Chromium still emits a few headless WebGL driver performance warnings while rendering Live2D.
- Browser smoke harness verification: `npm run smoke:browser` passes against `http://127.0.0.1:8012`; summary confirmed one mocked assistant reply, one mocked image generation call, six saved outfit Use buttons with one applied, one mocked voice preview call, OpenAI provider staging, Live2D canvas creation, and canvas removal after returning to Portrait. One headless WebGL driver warning was ignored as expected.
- DeepSeek/UI/look-pack verification: `python -m pytest tests/test_lilly_settings.py tests/test_llm_routing.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py -q` passes: 59 tests. `npm run build` passes. `npm run smoke:browser` passes against `http://127.0.0.1:8012`; summary confirmed one mocked assistant reply, one mocked image generation call, six saved look-pack Use buttons with one applied, one mocked voice preview call, DeepSeek provider staging, Live2D canvas creation, and canvas removal after returning to Portrait. Official DeepSeek V4 Flash and Pro live config tests both returned OK.
- Missing-only look-pack/UI cleanup verification: `python -m pytest tests/test_lilly_settings.py tests/test_llm_routing.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py tests/test_chat_expression_stream.py -q` passes: 72 tests. `npm run build` passes. `npm run smoke:browser` passes against `http://127.0.0.1:8012`; summary confirmed one mocked assistant reply, one mocked image generation call, four saved look-pack Use buttons with one applied, one mocked voice preview call, DeepSeek provider staging, Live2D canvas creation, and canvas removal after returning to Portrait. The in-app browser bridge is still blocked by the local Node `22.13.0` runtime requiring `>=22.22.0`, so bundled Playwright smoke was used for visual verification.
- DeepSeek/OpenClaw routing verification: `python -m pytest tests/test_openclaw_gateway_prompt.py tests/test_llm_routing.py tests/test_chat_expression_stream.py tests/test_lilly_settings.py -q` passes: 28 tests. `npm run build` passes. `npm run smoke:browser` passes after ignoring expected aborted `/api/voices/{provider}` fetches caused by provider-switch abort controllers.
- Latency/duplicate/model-refresh verification: `python -m pytest tests/test_chat_expression_stream.py tests/test_openclaw_gateway_prompt.py tests/test_llm_routing.py tests/test_lilly_settings.py -q` passes: 29 tests. `npm run build` passes. `npm run smoke:browser` passes against `http://127.0.0.1:8012`; summary confirmed `replyCount: 1`, duplicate-submit total `afterRapidSubmitReplyCount: 2`, one mocked image generation call, four saved look-pack Use buttons with one applied, one mocked voice preview call, DeepSeek provider staging, Live2D canvas creation, and canvas removal after returning to Portrait. Backend was restarted on port 8012 and `experience.nsfw_on` is true in local config.

## Current Research Notes

- xAI announced standalone Grok STT/TTS APIs on April 17, 2026. The TTS API supports REST and WebSocket streaming, five voices, and speech tags; this matches the current Lilly sentence-level TTS pipeline well. Source: https://x.ai/news/grok-stt-and-tts-apis
- xAI announced `grok-voice-think-fast-1.0` on April 23, 2026, not April 22. Source: https://x.ai/news/grok-voice-think-fast-1
- xAI Voice APIs include realtime voice agent, TTS, and STT. TTS is still the best first integration for this codebase because it keeps the current chat, memory, expression, and wardrobe orchestration intact. Source: https://docs.x.ai/docs/guides/voice
- xAI TTS docs list `POST /v1/tts`, `wss://api.x.ai/v1/tts`, voices `ara`, `eve`, `leo`, `rex`, and `sal`, and backend proxy guidance for WebSocket use. Source: https://docs.x.ai/developers/model-capabilities/audio/text-to-speech
- Treat `grok-voice-think-fast-1.0` / `wss://api.x.ai/v1/realtime` as a later architecture option because it overlaps with the existing LLM, memory, interruption, TTS, and expression orchestration.
- Useful repos to study without directly copying incompatible code: Open-LLM-VTuber for Live2D/expression architecture ideas, FACSvatar for expression-state modularity, pixi-live2d-display for renderer ideas, and FAL media pipeline examples.

## Next High-Value Fixes

1. Split `LillyControlRail` into smaller Companion, Look Studio, Memory, and Advanced components before adding more controls.
2. Add per-expression "approve / retry / hide" review cards and a real visual compare view for base vs variant.
3. Add a dedicated look-pack apply event in chat responses so Lilly can switch to named looks and exact expressions from one structured intent.
4. Add xAI STT later if browser speech recognition is not enough; only consider the realtime Voice Agent API if we want xAI to own turn detection.
5. Add a CI-friendly wrapper that starts the local backend, builds the frontend, runs `npm run smoke:browser`, and shuts down the owned backend process.

## Manual Operating Notes

- Put loose Live2D exports in `models/live2d/_incoming/`, then run `python scripts/import_live2d_drop.py`.
- Use FAL for generated portrait/outfit assets. Keep one strong base portrait per outfit and generate expression/talking variants from that base.
- Use saved outfits for named looks; use slots for organization and intent routing. The current renderer still displays one preview/hero image rather than paper-doll compositing separate clothing layers.
