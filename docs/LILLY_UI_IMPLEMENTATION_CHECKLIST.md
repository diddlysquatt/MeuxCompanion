# LillyCompanion UI/Product Implementation Checklist

This is the working implementation list distilled from the UI teardown. Keep it as the source checklist while the app moves from debug console to sane Windows companion product.

## P0 - Stop The Bleeding

- [x] Rename the normal right rail from `Console` to `Companion Panel`.
- [x] Hide advanced debug tools by default.
- [x] Move destructive actions out of the normal rail into a scoped danger zone.
- [x] Make conversation startup idempotent so duplicate greetings cannot appear.
- [x] Make the server/session store own the initial greeting instead of React mount effects.
- [x] Show active character, active look, active stage mode, active rig, active voice mode, and memory status on the main screen.
- [x] Add a clear `Change Rig` action directly on the Stage when Live2D is active.
- [x] Keep the character-card Live2D selector, but stop making it the only rig-change path.
- [x] Replace `Text / Voice / Both` with `Text Chat / Spoken Reply / Push-to-Talk / Live Voice`.
- [x] Add xAI realtime voice as a selectable but capability-gated `Live Voice` option.
- [x] Add backend xAI ephemeral-token route so the browser never receives the xAI API key.
- [x] Add RunPod provider config with API key, endpoint id, base URL, workflow profiles, and LoRA registry.
- [x] Add RunPod ComfyUI job submission/status/cancel API routes.
- [x] Add initial ComfyUI workflow templates for Flux and SDXL portrait generation.
- [x] Add clear RunPod status messaging when API key or endpoint id is missing.
- [x] Search local machine for RunPod credentials and configure from env/config only, without logging secrets.
- [x] Add first-run adult-only gate.
- [x] Replace tiny `18+` pill with clear Adult Mode status.
- [x] Add backend adult prompt guard before image generation.
- [x] Block minors, coercion, illegal content, non-consensual material, and real-person adult exploitation in adult mode too.
- [x] Replace confusing memory counters with `Profile / Relationship / Journal / Recall`.
- [x] Count Daily Notes under Journal.
- [x] Move semantic/episodic/reflections into Diagnostics.
- [x] Fix Look Pack coverage labels so extra variants do not display as impossible fractions like `28/10`.
- [x] Show disabled-button reasons for `Save Look Pack`.
- [x] Promote Avatar Health into a visible Repair Queue.
- [x] Show provider refusal/failure reasons in plain language, especially FAL adult-content refusals.

## P1 - Product Shape

- [ ] Add top-level app navigation: Home, Character, Appearance, Look Studio, Motion, Voice, Memory, Conversations, Settings.
- [ ] Convert the right rail into a contextual companion/status panel.
- [ ] Create dedicated screen components for Home, Character, Motion, Voice, Memory, Conversations, and Settings.
- [ ] Rebalance the desktop layout so Stage does not swallow chat and chat does not feel empty.
- [x] Add branch selector in the chat header.
- [x] Add message hover actions: edit, regenerate, branch, copy, delete.
- [ ] Implement edit-as-new-branch flow.
- [ ] Implement assistant-regenerate-as-alternative flow.
- [x] Add conversation/branch backend store.
- [ ] Tag memory writes with conversation id and branch id.
- [ ] Shadow or supersede branch-specific memories when a branch is abandoned.
- [ ] Split Look Studio into Library, Generate, Edit, Expressions, Packs, LoRAs, and Repair tabs.
- [ ] Add Look Studio generation queue cards with queued/cold-start/running/failed/complete states.
- [x] Add LoRA Manager with category, compatibility, trigger words, weight, source URL, hash, and installed status.
- [x] Add LoRA Manager categories, compatibility labels, source URL, and weight controls.
- [x] Add custom LoRA import by URL.
- [x] Add local `.safetensors` file import for LoRAs.
- [x] Add model profile picker for RunPod workflows.
- [x] Add pack coverage grid for required face and talking variants.
- [x] Add before/after comparison for edited looks.
- [ ] Add Repair Queue batch actions: retry, restore hidden, rebuild thumbnails, remove missing references.
- [ ] Build a Memory Center facade that hides internal memory implementation types.
- [ ] Add memory card edit, pin, delete, hide-from-prompt, and mark-incorrect actions.
- [x] Add MemPalace status as `Memory Archive / Sync`, not as a second memory system.
- [x] Separate TTS settings from realtime voice settings.
- [x] Add voice input device, mic level, VAD sensitivity, transcript, and session timer controls.

## P2 - Advanced Systems

- [x] Build a frontend `useRealtimeVoiceSession` hook.
- [x] Build xAI realtime WebSocket client with ephemeral-token auth.
- [x] Add live subtitles/transcript from realtime voice events.
- [x] Persist live voice transcript turns back into chat history, daily notes, local memory, and MemPalace.
- [ ] Add barge-in/interruption behavior for realtime voice.
- [ ] Feed realtime output audio into the existing Live2D mouth-sync path.
- [ ] Add OpenAI realtime adapter after xAI adapter is stable.
- [x] Add Voice Session Panel with start/stop/reconnect/error states.
- [ ] Add full Motion screen for Live2D/VRM management.
- [ ] Add rig cards with preview, status, expressions, motions, physics, mouth parameter, and assignment.
- [ ] Add Live2D expression/motion mapping UI.
- [ ] Add rig import and health diagnostics.
- [x] Add RunPod result downloader and local metadata persistence.
- [x] Add RunPod model/LoRA compatibility dry-run validation.
- [ ] Add RunPod model/LoRA compatibility test jobs.
- [x] Add prompt/control/LoRA substitution for ComfyUI workflow templates.
- [x] Add workflow versioning for ComfyUI templates.
- [ ] Add automated expression-pack generation and missing-pack repair.
- [ ] Add identity consistency scoring for generated looks.
- [ ] Add optional local GPU provider after RunPod is stable.

## Verification

- [x] `npm run build`
- [x] Backend settings tests
- [x] RunPod config/status tests
- [x] xAI realtime-token tests with requests mocked
- [x] Live voice transcript persistence tests
- [x] ComfyUI workflow payload substitution tests
- [x] Browser smoke test at desktop width
- [ ] Live2D rig switch smoke test
- [ ] Text-only lip-sync smoke test
- [ ] Memory summary/count smoke test
- [x] Look Studio pack coverage smoke test
- [ ] Windows launch smoke test
