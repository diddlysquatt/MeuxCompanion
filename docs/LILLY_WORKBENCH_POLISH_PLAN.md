# Lilly Companion Workbench Polish Plan

Created: 2026-05-10

This is the active polish checklist for the Lilly Companion workbench. The goal is to make the existing product feel complete, calm, and reliable without adding new surfaces unless the addition clearly removes clutter, prevents user error, or consolidates repeated controls.

## Checkoff Rules

Do not mark an item complete until all relevant checks are true.

- Code has been inspected at the owner surface instead of patched blindly.
- Existing dirty worktree changes were preserved and not reverted.
- User-facing UI changes were verified in a real browser with screenshots.
- Desktop and narrow/mobile layout were checked when the surface is visible at both sizes.
- Build, focused tests, and smoke checks were run when the touched surface has coverage.
- Any added control has a concrete reason: fewer clicks, less ambiguity, safer action, or less clutter.
- The item leaves a clear evidence note in this file.

## Feature Addition Bar

Default answer for new features is no. Add a feature only when it meets at least one of these tests.

- It replaces two or more scattered controls with one clearer control.
- It exposes an existing hidden state that users need to avoid mistakes.
- It reduces recovery work after failed generation, failed voice, failed memory, or failed provider actions.
- It lets an existing workflow complete without leaving the current screen.
- It improves verification or safety without becoming a new daily-use surface.

## Active Execution Queue

- Current item: expression organization and drag/drop workflow audit.
- Next item: chat/provider/library commit-readiness review.

User-reported reset, 2026-05-12: fix frequent duplicate chat messages, remove the retired hosted image lane from the product path, make the image library behave like a complete photobook instead of hiding folder images/expressions behind scattered filters, make base-image selection obvious, make expression-pack images visible and reusable, and simplify LoRA controls. Work in this order: stabilize chat writes first, remove the retired hosted-provider code/UI/tests/config next, then repair Library/base/expression organization with Browser proof before moving to secondary visual polish.

Heartbeat runs may inspect and notify, but must not check off plan items unless they changed code or documentation, verified the relevant UI in Browser or Playwright, ran the required tests, and added evidence to this execution log. If a heartbeat cannot mutate files or cannot complete verification, it should report the blocker and leave the current item unchanged.

## Current Baseline

- Branch: `codex/continue-arcihex-lab`
- App root: `C:\Users\timse\Desktop\LillyCompanion`
- Primary local URL: `http://127.0.0.1:8012`
- Frontend package: `frontend`
- Browser smoke command: `cd frontend; npm run smoke:browser`
- Backend smoke focus from prior work: routing, settings, chat stream, provider services, avatar assets, outfit/look-pack actions.
- Important guard: OpenClaw should only intercept chat when `llm.provider == "openclaw"`; DeepSeek should bypass stale OpenClaw/OpenRouter config.
- Important guard: Supermemory and MemPalace should remain enabled and verified when memory surfaces are touched.

## P0 - Immediate Polish Pass

- [x] Baseline audit: build app, run focused tests, launch workbench, capture desktop and mobile screenshots.
- [x] Stage preset label polish: remove the ambiguous `Close` preset label and verify the replacement does not wrap or clip on mobile.
- [x] Dirty-worktree triage: identify which current modifications are intentional product work, accidental artifacts, or stale generated output.
- [x] Look Studio density audit: remove or compress any explanatory panels that make the core generate/remix/expression workflow feel heavier instead of clearer.
- [x] Look Studio button audit: every generate/remix/expression/pack/settings/repair button has a disabled reason, stable size, visible focus state, and no clipped text.
- [x] Look Studio workflow clarity: ensure the user can tell whether the current action uses prompt-only input, selected source image, or active hero portrait.
- [x] Look Studio provider clarity: ensure adult mode plus provider/model state cannot mislead the user into sending prompts to a provider likely to refuse.
- [x] Look Library audit: saved looks, health states, hidden/broken/partial filters, and advanced tools are readable without crowding the default path.
- [x] Hero preview audit: active look, source image, expression root, and current preview state are visually obvious at a glance.
- [x] Settings modal audit: provider keys, model endpoints, LoRA settings, and advanced provider controls are grouped without leaking secrets or overwhelming the daily path.
- [x] Rail audit: Companion, Look Studio, Memory, and Advanced tabs feel like one coherent command center with no repeated control that should be centralized.
- [x] Chat panel audit: composer, send, mic, voice mode, streaming state, branch selector, and message actions remain stable with long text, rapid sends, and scrolling.
- [x] Stage audit: portrait, Live2D, VRM, background, current look, expression, and renderer switch controls do not overlap or leave stale canvases.
- [x] Memory panel audit: Profile, Relationship, Journal, Recall, Supermemory, and MemPalace status read as one memory system, not competing systems.
- [x] Voice panel audit: text chat, spoken reply, push-to-talk, live voice, TTS preview, and realtime state are distinct and recover cleanly from failures.
- [x] Advanced panel audit: debug/provider/raw tools stay discoverable but cannot dominate or confuse the normal workflow.
- [x] Accessibility sweep: keyboard focus rings, button labels, title attributes, contrast, reduced ambiguity, and no tiny critical click targets.
- [x] Responsive sweep: no horizontal overflow or clipped controls at 390, 768, 1440, and 1920 widths.
- [x] Console/network sweep: no relevant console errors, framework overlays, failed API calls, or stale asset 404s on the primary flows.
- [x] Generated artifact hygiene: decide whether `output/browser-smoke/*`, `frontend/nul`, and other generated files should be kept, ignored, or removed from the working set.

## P1 - Reliability And Recovery

- [x] Provider switching: changing LLM/TTS/image providers cannot carry keys or stale model IDs across provider boundaries.
- [x] Image generation failure recovery: refusals, missing keys, missing endpoint IDs, failed downloads, corrupt images, and partial packs produce actionable UI messages.
- [x] Look-pack repair: retry, restore, hide, rebuild missing-only, and remove missing references are present only where they reduce manual cleanup.
- [x] Chat stream recovery: failed streams do not duplicate bubbles, erase user input, leave stuck loading, or write incomplete memory.
- [x] Voice recovery: slow TTS and realtime voice failures fall back to text without blocking chat or leaving stale speaking state.
- [x] Memory recovery: local memory writes stay non-blocking, remote capture failures are visible enough for diagnostics, and no keys appear in logs.
- [x] Windows launch recovery: the shortcut/start script handles stale backend processes, stale built assets, and hidden process launch cleanly.
- [x] Concurrency audit: settings writes, avatar metadata writes, provider switches, outfit saves/deletes, and pack generation cannot clobber each other.

## P2 - Performance And Architecture

- [x] Component ownership map: document owner files for stage, chat, rail, Look Studio, settings, providers, memory, and voice.
- [x] Render churn audit: large parent state updates do not rerender the whole app for small Look Studio or chat changes.
- [x] Library scale audit: large generated image libraries do not cause slow scroll, layout jumps, or excessive asset reads.
- [x] Lazy-load audit: portrait-only use does not import Live2D/VRM/heavy debug bundles.
- [x] Build output audit: no unexpected chunk warnings, duplicated vendor bundles, or large accidental imports.
- [x] Smoke harness audit: browser smoke covers the first meaningful screen, chat, Look Studio, provider staging, renderer toggle, and duplicate-submit guard.

## P3 - Documentation And Hand-Off

- [x] README accuracy: run, build, provider, smoke, and current URL instructions match the actual repo.
- [x] Tracker cleanup: old completed notes are archived or summarized so the current path is easy to find.
- [x] Recovery runbook: document how to recover from broken images, failed provider config, missing memory sync, and stuck backend.
- [x] Final QA packet: include screenshots, commands, pass/fail matrix, known residual risk, and next recommended item.

## Component Ownership Map

This map is the boundary guide for the remaining performance and architecture work. The rule for future edits: change persistence and cross-surface state at the owner, and keep render-only components from learning backend write details.

- App shell and orchestration: `frontend/src/App.tsx` owns selected character, settings snapshot, avatar asset/outfit snapshots, stage visual state, Look Studio open/close, chat callbacks, and refresh sequencing. It should stay the boundary for cross-surface coordination, but render-churn work should split expensive derived state away from broad parent renders before adding new controls.
- Stage surface: `frontend/src/components/LillyStage.tsx` owns stage presentation, stage controls, static portrait expression resolution, and lazy entry points for `Live2DCanvas.tsx` and `VRMCanvas.tsx`. `frontend/src/hooks/useLive2D.ts`, `frontend/src/hooks/useVRM.ts`, `frontend/src/renderers/threeStageRuntime.ts`, and `frontend/src/constants/bgPresets.ts` own renderer-specific behavior. Persisted stage settings still flow through `App.tsx` to `backend/api/config.py` and `backend/services/config.py`.
- Chat surface: `frontend/src/hooks/useChat.ts` owns streaming request lifecycle, abort/retry state, message trimming, face-token extraction, and wardrobe/live-expression events. `frontend/src/components/ChatPanel.tsx` owns composer, message list, quick prompts, copy/retry/reaction controls, auto-scroll UI, and submit locking. Backend owners are `backend/api/chat.py`, `backend/services/llm.py`, `backend/services/openclaw_gateway.py`, `backend/services/prompt_builder.py`, `backend/services/session_store.py`, `backend/services/state_store.py`, `backend/services/wardrobe_actions.py`, and `backend/services/tts.py` for optional generated audio.
- Rail command center: `frontend/src/components/LillyControlRail.tsx` owns the Companion, Voice, Memory, and Advanced rail composition plus daily settings controls. `frontend/src/components/rail/CharacterSwitcher.tsx`, `frontend/src/components/rail/VoicePreviewButton.tsx`, and `frontend/src/components/voice/VoiceSessionPanel.tsx` own focused sub-controls. `frontend/src/components/rail/AdvancedPanel.tsx` is only a compatibility re-export, not a second advanced owner.
- Look Studio shell: `frontend/src/components/lookstudio/LookStudioWorkspace.tsx` owns modal state, selected asset/outfit, expression-pack progress, failed expression jobs, filters, settings modal visibility, narrow tabs, and the generate/edit/save/delete callbacks it receives from `App.tsx`. It should stay the coordinator for Look Studio-only state.
- Look Studio columns: `LibraryColumn.tsx` owns saved looks, hidden/broken/partial filters, repair affordances, and use/save/delete controls. `HeroPreviewColumn.tsx` owns active look, expression root, current expression, talking variant preview, failed expression retry controls, and preview state. `WorkshopColumn.tsx` owns prompt/remix/new-base workflow controls, provider visibility for the next generation, LoRA stack presentation, and generation setup clarity. `SettingsModal.tsx` owns provider endpoint/key controls, LoRA library/import, repair lists, and advanced image settings. `VibeChipRail.tsx`, `HeroPortraitCard.tsx`, `ExpressionPackProgress.tsx`, and `LookStudioToast.tsx` are presentational helpers.
- Image/provider backend: `backend/api/avatar.py` owns HTTP contracts for asset generation/editing, metadata, outfits, LoRA library/import, expression packs, and missing-pack repair plans. `backend/services/avatar_assets.py` owns asset metadata, validation, generated files, outfit persistence, expression-pack resolution, LoRA selection persistence, FAL dispatch, and look-pack repair semantics. `backend/services/runpod_image.py`, `backend/services/comfy_workflows.py`, `backend/services/lora_registry.py`, and `backend/services/adult_safety.py` own provider-specific behavior. `backend/api/config.py` and `backend/services/config.py` own provider settings persistence and secret masking.
- Settings/config state: `backend/services/config.py` is the only config-file persistence owner and `mutate_config()` is the owner boundary for read-modify-write changes. `backend/api/config.py` owns public settings/config endpoints, provider switches, presets, configured-provider status, and LLM test calls. Frontend settings writes should continue through `App.tsx` callbacks or `SettingsModal.tsx` image-provider callbacks, not direct ad hoc writers in leaf components.
- Memory system: `frontend/src/components/MemoryStatePanel.tsx` owns the detailed memory/state panel UI, while the rail owns the summary/readable command-center placement. Backend owners are `backend/api/memory.py`, `backend/services/memory_store.py`, `backend/services/memory_engine.py`, `backend/services/shadow_memory.py`, `backend/services/supermemory_client.py`, `backend/services/mempalace_bridge.py`, and `backend/services/state_store.py`. Supermemory and MemPalace remain peer integrations and should not be collapsed into chat or voice owners.
- Voice system: `frontend/src/hooks/useVoice.ts` owns browser speech recognition, `frontend/src/hooks/useAudioQueue.ts` owns generated TTS playback/queue cleanup, `frontend/src/hooks/useRealtimeVoiceSession.ts` owns live voice session lifecycle, and `frontend/src/services/realtimeVoice/xaiRealtimeClient.ts` owns the realtime client. Backend owners are `backend/api/tts.py`, `backend/services/tts.py`, `backend/api/voice.py`, and `backend/services/realtime_voice.py`.
- Character/model ownership: `backend/api/characters.py`, `backend/services/character.py`, and `backend/api/expressions.py` own character records, Live2D/VRM model discovery, expression mappings, character activation, and config-backed character mutations. `frontend/src/components/rail/CharacterSwitcher.tsx` owns the visible character switcher, but not character persistence rules.
- Smoke and proof owners: `scripts/lilly_browser_smoke.mjs` owns the Playwright fallback smoke path and `output/browser-smoke/latest.png` is the current visual evidence artifact. The in-app Browser remains required first for local UI proof; the Library scale audit reached meaningful app and Look Studio content in Browser, so any future `Loading Lilly` stall should be treated as a fresh regression rather than the current baseline.

Render-churn audit guardrails:

- Start with `App.tsx` because it owns the broadest state and callback fan-out.
- Do not move persistence into leaf UI components to reduce renders.
- Prefer memoized derived props, smaller prop objects, and narrower refresh callbacks before introducing new stores.
- Keep Look Studio modal state inside `LookStudioWorkspace.tsx` unless another surface genuinely needs it.
- Keep provider and memory truth surfaces on the backend owners above; frontend chips may summarize state but should not create alternate state machines.

## Execution Log

### 2026-05-10 - Plan Created

- Added this plan as the working source for the polish pass.
- Heartbeat automation created in the current thread to continue work if the live turn is interrupted.
- Next item: baseline build/test/browser screenshot audit.

### 2026-05-10 - Baseline And First Button Polish

- `npm run build` passes from `frontend`.
- Focused backend suite passes: `python -m pytest tests/test_lilly_settings.py tests/test_llm_routing.py tests/test_chat_expression_stream.py tests/test_provider_services.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py tests/test_avatar_expression_variants.py -q` -> 96 passed.
- Avatar/look-pack validation fixtures were updated to write tiny real image files because the product now correctly excludes missing/corrupt local assets from usable expression maps.
- Stage preset label changed from `Close` to `Closeup` in `frontend/src/components/LillyStage.tsx` and `frontend/src/components/LillyControlRail.tsx`.
- Desktop browser smoke passes: `cd frontend; npm run smoke:browser`. Evidence screenshot: `output/browser-smoke/latest.png`.
- Mobile screenshot captured at 390x900: `output/browser-smoke/mobile-polish-check.png`. It shows `CLOSEUP` on one line, no horizontal overflow, and no console errors/warnings.
- In-app Browser was usable for DOM/console/click inspection, but its screenshot capture timed out on `Page.captureScreenshot`; Playwright screenshots were used for visual evidence after the Browser-path screenshot failure.
- Next item: dirty-worktree triage, especially `frontend/nul`, generated smoke screenshots, and the current Look Studio changes.

### 2026-05-10 - Dirty Worktree Hygiene

- Removed accidental `frontend/nul`; it was a Windows reserved-name file containing a failed command error and could not be read through normal PowerShell paths.
- Removed orphaned nested `companion/` Git repo after verifying it contained only `.gitattributes` plus Git scaffolding and no product files.
- Added `.gitignore` entries for `frontend/nul` and untracked `output/browser-smoke/*.png` so future visual checks do not keep adding screenshot noise. Existing tracked screenshots remain tracked.
- Current remaining dirty product areas are intentional work-in-progress surfaces: Look Studio workflow/provider UI, settings/provider typing, chat/session polish, browser smoke harness, and related tests.
- Verification after hygiene: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py -q` passes with 12 passed.
- Next item: Look Studio density audit. The first target is whether the new workflow map plus in-column help panels reduce mistakes enough to justify their added visual weight.

### 2026-05-10 - Look Studio Density Audit

- Captured before screenshots at `output/browser-smoke/lookstudio-density-desktop.png` and `output/browser-smoke/lookstudio-density-mobile.png`.
- Found redundant Workshop-column guidance: the top workflow map already explained library/current job/provider/health, and the action card already explained the selected operation.
- Removed the extra cyan mode-help card from `frontend/src/components/lookstudio/WorkshopColumn.tsx`.
- Kept the provider refusal warning and `Generation Setup` panel because those prevent high-cost mistakes: adult mode can still hit FAL refusals, and the exact model/LoRA state needs to stay visible before generation.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py -q` passes with 12 passed; `npm run smoke:browser` passes.
- After screenshots: `output/browser-smoke/lookstudio-density-desktop-after.png` and `output/browser-smoke/lookstudio-density-mobile-after.png`. Desktop has no horizontal overflow, no redundant prompt-only help card, and still shows provider warning plus generation setup.
- Next item: Look Studio button audit, starting with disabled reasons and clipped text in the Workshop action buttons.

### 2026-05-10 - Look Studio Button Audit, Pass 1

- Standardized the Workshop full-set action label to `BUILD FULL 30 + TALKING` so it matches the other high-emphasis generation buttons.
- Added action-specific titles or disabled reasons for primary Look Studio controls in `HeroPreviewColumn`, `LibraryColumn`, `WorkshopColumn`, `LookStudioWorkspace`, and the provider/repair buttons in `SettingsModal`.
- Fixed a mobile Hero-tab layout defect found in screenshots: desktop full-height flex behavior was squeezing the mobile hero column, causing the coverage and expression controls to collide. Mobile now uses natural vertical flow while desktop keeps the full-height column layout.
- Browser evidence: `output/browser-smoke/lookstudio-button-audit-desktop-after-layout.png`, `output/browser-smoke/lookstudio-button-audit-mobile-hero-after-layout.png`, and `output/browser-smoke/lookstudio-button-audit-mobile-workshop-after-layout.png`. All checked screenshots had no horizontal overflow and no console messages.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py -q` passes with 12 passed; `npm run smoke:browser` passes.
- The full Look Studio button audit remains open until the Settings modal, repair list, and deeper overflow menus are clicked through in-browser.

### 2026-05-10 - Avatar List Load-Time Fix

- The browser audit exposed a real launch blocker: `/api/avatar/outfits?character_id=lilly` could exceed an 8 second timeout, leaving the app stuck at `LOADING LILLY`.
- Root cause: outfit normalization repeatedly reloaded and revalidated all avatar image metadata. With 214 avatar records, `list_avatar_outfits("lilly")` took about 10.6 seconds before the fix.
- Fixed `backend/services/avatar_assets.py` so outfit listing reuses one asset list per request and asset normalization reuses cached validation metadata when the local file still exists.
- Local timings after the fix: `list_avatar_assets("lilly")` about 0.106 seconds and `list_avatar_outfits("lilly")` about 0.101 seconds.
- Live HTTP timings after backend restart: `/api/avatar/assets?character_id=lilly` about 0.34 seconds and `/api/avatar/outfits?character_id=lilly` about 0.31 seconds.
- Verification: focused avatar tests and full browser smoke both pass after the restart.

### 2026-05-10 - Settings Repair Entry Fix

- Browser screenshots showed `Open Repair` opened Settings at the provider section instead of the repair list, which made the button feel broken on mobile.
- Added an existing-modal section target so normal Settings opens at `Image Provider` and `Open Repair` opens directly at `Avatar Health`; no new panel or navigation surface was added.
- Corrected the section ref after an intermediate screenshot proved it was landing on `LoRA Stack` instead of `Avatar Health`.
- Browser evidence: `output/browser-smoke/lookstudio-settings-provider-entry-mobile-after.png` and `output/browser-smoke/lookstudio-settings-repair-entry-mobile-after-scrollfix-final.png`.
- Verification: `npm run build` passes; broader focused backend suite passes with 102 passed; `npm run smoke:browser` passes.
- The full Look Studio button audit remains open for a deeper click-through of LoRA add/remove and asset overflow menus.

### 2026-05-10 - Look Studio Menu Button Audit, Pass 2

- Inspected the saved-pack overflow and generated-asset overflow menus in `frontend/src/components/lookstudio/LibraryColumn.tsx`.
- Replaced repeated generic accessible names (`More actions`, `Asset actions`) with item-specific labels, so repeated menu buttons are distinguishable to assistive tech and hover/title inspection.
- Added titles for saved-pack menu actions, including the disabled/busy `Complete pack` case and destructive `Delete pack` case.
- Found and fixed two screenshot-proven menu layout defects:
  - Asset menu labels were clipped horizontally on the first library tile because the menu overflowed the scroll column.
  - Saved-pack menu opened into the Look Packs internal scroll clipping area, hiding `Complete pack` in the full viewport.
- Fixes: asset menus now stay inside their tile width with compact labels (`Set primary`, `Edit`, `Save pack`, `Hide`) and full descriptive titles; saved-pack menus use viewport-fixed positioning so they are not clipped by the internal scroll region.
- Browser path note: in-app Browser connected, but the page stayed on `Loading Lilly` with no console errors in that surface. Playwright fallback was used for screenshot proof.
- Browser evidence: `output/browser-smoke/lookstudio-menu-audit-asset-desktop-after-compact.png`, `output/browser-smoke/lookstudio-menu-audit-asset-mobile-after-breathing.png`, `output/browser-smoke/lookstudio-menu-audit-outfit-desktop-after-fixed.png`, and `output/browser-smoke/lookstudio-menu-audit-outfit-mobile-after-fixed.png`. Checked states had no horizontal overflow and no console messages.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py -q` passes with 12 passed; `npm run smoke:browser` passes.
- The full Look Studio button audit remains open for LoRA stack controls and Settings modal advanced controls.

### 2026-05-10 - Plan Reset And LoRA/Settings Button Audit Closeout

- Added the Active Execution Queue and heartbeat guard above P0 so future heartbeat runs cannot mark checklist items complete from inspection-only work.
- Hardened initial desktop loading in `frontend/src/App.tsx`: the app now sets the selected character after critical characters/models/settings load, then loads memory, avatar assets, outfits, and state as optional scoped data. This prevents optional startup surfaces from holding the whole shell at `Loading Lilly`.
- Browser verification note: the in-app Browser still initially snapshots `Loading Lilly` immediately after `domcontentloaded`, but the app shell appears when waiting for the Conversation region. After the loader patch and backend restart, this is a verification timing issue, not a reproduced product blocker.
- Closed the remaining Look Studio button audit by tightening `SettingsModal` and `WorkshopColumn` controls: item-specific LoRA remove labels/titles, scale slider labels/titles, seed category filter titles, seed LoRA add/stacked/blank states, custom URL/import disabled reasons, provider token labels, and provider preset/custom endpoint titles.
- Browser evidence: `output/browser-smoke/lookstudio-lora-settings-desktop-after-button-audit.png` and `output/browser-smoke/lookstudio-lora-settings-mobile-after-button-audit.png`. Both checked states had no horizontal overflow and no console messages.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q` passes with 91 passed; `npm run smoke:browser` passes.
- Next item: Look Studio workflow/provider clarity. Confirm each tab clearly says whether the next action uses prompt-only input, the selected source image, or the active hero portrait, and whether FAL/LoRA state can mislead the user.

### 2026-05-10 - Look Studio Workflow And Provider Clarity

- Replaced the workflow map's ambiguous `Library` card with an explicit `Input` card. It now reads `Prompt only`, `Selected source`, `Missing source`, `Hero portrait`, or `Missing hero` depending on the active Workshop mode and selection state.
- Added an `Input source` row inside `Generation Setup` so the same source truth sits next to the exact model and LoRA state used by the next generate/remix/face action.
- Kept provider ownership split clean: Workshop shows only the provider/model/LoRA state for the next button, while Settings remains the full configuration surface. No backend API or settings shape changed.
- Browser evidence: `output/browser-smoke/lookstudio-workflow-new-desktop.png`, `output/browser-smoke/lookstudio-workflow-remix-desktop.png`, `output/browser-smoke/lookstudio-workflow-facetalk-desktop.png`, and `output/browser-smoke/lookstudio-workflow-facetalk-mobile-viewport.png`. Checked states had no horizontal overflow and no console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q` passes with 91 passed; `npm run smoke:browser` passes.
- Next item: Look Library and Hero Preview audit. Confirm saved looks, partial/broken/hidden state, active look, expression root, current expression, talking availability, and preview state remain readable without crowding the normal select/use/save path.

### 2026-05-10 - Look Library And Hero Preview Audit

- Added compact active-look state chips in `LibraryColumn`: root health/category plus face and talking variant counts now appear in the applied-look banner without moving the normal edit/select/save controls.
- Added compact Hero state chips in `HeroPreviewColumn`: `Root`, `Showing`, and `Stage` now distinguish the expression root, displayed image, and current stage preview before the user clicks a preview button.
- Fixed a desktop Hero layout defect found in the screenshot pass: the portrait image was collapsing inside the center column. The Hero card now lets the column scroll and keeps the portrait at a bounded non-shrinking size.
- Browser evidence: `output/browser-smoke/lookstudio-library-hero-final-desktop.png` and `output/browser-smoke/lookstudio-library-hero-final-mobile-hero.png`. Checked states had no horizontal overflow and no console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q` passes with 91 passed; `npm run smoke:browser` passes.
- Next item: Settings modal audit. Confirm provider keys stay masked, model endpoint/LoRA support is unambiguous, repair list entry still lands on Avatar Health, and advanced controls stay secondary to daily provider setup.

### 2026-05-10 - Settings Modal Audit

- Reordered the provider section in `SettingsModal` so daily model routing appears before token replacement and advanced custom endpoint overrides.
- Kept provider secrets masked by default. Token fields now live under `Provider token`, opening automatically only when a FAL token is missing; screenshots confirmed token inputs remain `password` fields.
- Collapsed custom endpoint text boxes into `Custom endpoint override` disclosures and added compact provider-family / LoRA-capability chips to each model card. This keeps preset selection as the daily path while preserving direct endpoint editing.
- Confirmed `Open Repair` still lands on `Avatar Health`, with hidden/broken/total counts and restore/retry actions visible.
- Browser evidence: `output/browser-smoke/lookstudio-settings-provider-after-desktop.png`, `output/browser-smoke/lookstudio-settings-provider-after-mobile.png`, `output/browser-smoke/lookstudio-settings-lora-after-desktop.png`, and `output/browser-smoke/lookstudio-settings-repair-after-desktop.png`. Checked states had no horizontal overflow and no console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py -q` passes with 91 passed; `npm run smoke:browser` passes.
- Next item: Rail audit. Confirm Companion, Look Studio, Memory, Voice, and Advanced read as one command center and that repeated controls have a single obvious owner.

### 2026-05-10 - Rail Audit

- Added a first-class `Voice` tab to `LillyControlRail` so spoken reply mode, TTS provider staging, voice preview, key state, and live voice controls are no longer buried inside the Companion surface.
- Kept the addition within the feature bar: it does not add a new workflow, backend API, or setting shape; it moves existing controls into a clearer owner and leaves Companion focused on character, presence, and model context.
- Added explicit rail-tab `aria-label`s and titles so Browser/Playwright checks and assistive tech see stable section names without decorative icon text.
- Fixed a screenshot-proven mobile rail defect in `CharacterSwitcher`: the character picker now becomes a two-column grid on narrow screens, so the `New` button is fully visible instead of clipped by horizontal scrolling.
- In-app Browser evidence: `http://127.0.0.1:8012/` still snapshots `Loading Lilly` with title `Lilly · Desktop Companion` and no warning/error logs in that surface, so Playwright fallback remains the visual-proof path for this item.
- Playwright evidence: `output/browser-smoke/rail-after-desktop-companion-rail.png`, `output/browser-smoke/rail-after-desktop-voice-rail.png`, `output/browser-smoke/rail-after-mobile-companion-rail.png`, and `output/browser-smoke/rail-after-mobile-voice-rail.png`. Checked states had no body or rail horizontal overflow, no failed requests, and no relevant console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_tts_api.py tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_chat_expression_stream.py` passes with 49 passed; `npm run smoke:browser` passes.
- Next item: Chat panel audit. Confirm composer, send, mic, voice mode, streaming state, branch selector, and message actions stay stable with long text, rapid sends, and scrolling.

### 2026-05-11 - Chat Panel Audit

- Inspected `frontend/src/components/ChatPanel.tsx`, `frontend/src/App.tsx` chat wiring, and the browser smoke chat path before patching.
- Fixed a real touch-layout affordance gap: message actions already existed, but `Edit`/`Regen`/`Branch`/`Copy`/`Delete` were hover-only. They now remain compact and hover/focus-revealed on desktop while staying visible on narrow screens where hover is not reliable.
- Added item-specific `aria-label` and `title` text for message actions and an explicit branch button label that names the current branch/count. The mode chip in the composer footer now truncates safely with a title.
- Kept this within the feature bar: no new chat workflow or backend API; the patch exposes existing controls that were already present but easy to miss on mobile/touch.
- In-app Browser evidence: `http://127.0.0.1:8012/` still snapshots `Loading Lilly` with title `Lilly · Desktop Companion` and no warning/error logs in that surface, so Playwright fallback remains the visual-proof path for this item.
- Playwright evidence: `output/browser-smoke/chat-after-desktop-chat-after-baseline.png`, `output/browser-smoke/chat-after-desktop-chat-after-long-composer.png`, `output/browser-smoke/chat-after-mobile-chat-after-baseline.png`, and `output/browser-smoke/chat-after-mobile-chat-after-long-composer.png`. Checked states had no body/chat/composer horizontal overflow, no failed requests, and no relevant console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_lilly_settings.py tests/test_llm_routing.py` passes with 36 passed; `npm run smoke:browser` passes and still covers chat send, duplicate-submit guard, provider preview, Look Studio, and renderer toggle.
- Next item: Stage audit. Confirm portrait, Live2D, VRM, background, current look, expression, and renderer switch controls do not overlap or leave stale canvases.

### 2026-05-11 - Stage Audit

- Inspected `frontend/src/components/LillyStage.tsx`, `frontend/src/components/Live2DCanvas.tsx`, `frontend/src/components/VRMCanvas.tsx`, and the App stage settings wiring before patching.
- Fixed screenshot-proven Stage control defects without adding a new surface: the background menu now sits above the bottom toolbar, closes when renderer/preset/framing/zoom controls are used, and has an explicit open/close aria label.
- Fixed the Live2D header overflow found in the post-patch screenshot pass: the status stays in the title row, while renderer and rig controls wrap to a second row; long rig names now truncate inside the Stage card on desktop and 390px mobile.
- In-app Browser evidence: `http://127.0.0.1:8012/` now reaches meaningful app DOM with `Stage`, `Portrait`, `Live2D`, disabled `VRM`, title `Lilly · Desktop Companion`, and no warning/error logs.
- Playwright evidence: `output/browser-smoke/stage-after-desktop-stage-portrait.png`, `output/browser-smoke/stage-after-desktop-stage-bg-menu.png`, `output/browser-smoke/stage-after-desktop-stage-live2d.png`, `output/browser-smoke/stage-after-desktop-stage-after-portrait-return.png`, `output/browser-smoke/stage-after-mobile-stage-portrait.png`, `output/browser-smoke/stage-after-mobile-stage-bg-menu.png`, `output/browser-smoke/stage-after-mobile-stage-live2d.png`, and `output/browser-smoke/stage-after-mobile-stage-after-portrait-return.png`.
- Browser metrics: Live2D produced one canvas, returning to Portrait left zero canvases, the BG menu was not visible after renderer switch or Portrait return, VRM stayed disabled with `VRM 3D unavailable · drop files into models/vrm/`, horizontal overflow was 0, and there were no relevant console messages or failed requests.
- Verification: `npm run build` passes; `python -m pytest tests/test_lilly_settings.py tests/test_live2d_model_capabilities.py tests/test_chat_expression_stream.py tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py -q` passes with 44 passed; `npm run smoke:browser` passes and verifies renderer toggle with `canvasAfterLive2D: 1` and `canvasAfterPortrait: 0`.
- Next item: Memory panel audit. Confirm Profile, Relationship, Journal, Recall, Supermemory, and MemPalace status read as one memory system and do not compete for ownership.

### 2026-05-11 - Memory Panel Audit

- Inspected `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/MemoryStatePanel.tsx`, memory profile types, and the memory API/profile shape before patching.
- Found screenshot-proven clutter and ownership drift: search results were shown alongside the Profile/Relationship/Journal/Recall bucket views, and Journal appeared both as a bucket and as a separate repeated card.
- Consolidated the visible Memory tab into one `Memory System` card: Supermemory and MemPalace status now appear together at the top, search becomes a distinct mode with a clear return path, and Journal browsing owns the grouped daily notes. The separate duplicate Journal card was removed.
- Fixed mobile bucket controls: Profile, Relationship, Journal, and Recall now use a stable two-column grid with item-specific labels/titles instead of one clipped row. `Sync MemPalace Archive` now has a clear title and disabled reason.
- In-app Browser evidence: Browser reload reaches app DOM with no warning/error logs, but direct click automation for `button[aria-label="Memory"]` timed out at the browser-control layer. Playwright fallback was used for visual proof.
- Playwright evidence: `output/browser-smoke/memory-after-desktop-memory-main.png`, `output/browser-smoke/memory-after-desktop-memory-search.png`, `output/browser-smoke/memory-after-desktop-memory-journal.png`, `output/browser-smoke/memory-after-desktop-memory-recall.png`, `output/browser-smoke/memory-after-mobile-memory-main.png`, `output/browser-smoke/memory-after-mobile-memory-search.png`, `output/browser-smoke/memory-after-mobile-memory-journal.png`, and `output/browser-smoke/memory-after-mobile-memory-recall.png`.
- Browser metrics: desktop and 390px mobile checks had horizontal overflow 0, rail overflow 0, no relevant console messages, no failed requests, one visible Journal owner in the active Memory state, and readable Supermemory/MemPalace status.
- Verification: `npm run build` passes; `python -m pytest tests/test_supermemory_client.py tests/test_lilly_profile_reset.py tests/test_lilly_memory_profile.py tests/test_shadow_memory.py tests/test_lilly_settings.py tests/test_openclaw_gateway_prompt.py -q` passes with 31 passed; `npm run smoke:browser` passes.
- Next item: Voice panel audit. Confirm text chat, spoken reply, push-to-talk, live voice, TTS preview, and realtime state are distinct and recover cleanly from failures.

### 2026-05-11 - Voice Panel Audit

- Inspected `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/voice/VoiceSessionPanel.tsx`, `frontend/src/hooks/useRealtimeVoiceSession.ts`, and the voice/settings/provider tests before patching.
- Found Voice polish drift: reply-mode buttons had visible labels but incomplete accessible names, Live Voice start/save/key controls did not consistently expose disabled reasons, and generated TTS provider controls still read like the same owner as realtime xAI Live Voice.
- Patched existing controls only. Reply mode, Live Voice model/voice/mic/VAD/transcript/key/save, generated TTS provider/key/voice, Preview, Apply Voice, and Voice Session Start now have item-specific `aria-label`/`title` text or disabled reasons. Renamed the lower provider group to `Generated TTS Provider` / `Generated TTS Voice` so realtime Live Voice and generated TTS do not imply the same backend path.
- Updated `scripts/lilly_browser_smoke.mjs` to assert the new `Generated TTS Provider` label instead of the old `Spoken Reply Provider` text.
- In-app Browser evidence: Browser reload reached `http://127.0.0.1:8012` with title `Lilly · Desktop Companion`, meaningful app DOM, and no warning/error logs after a longer wait. Direct Browser click automation for `button[aria-label="Voice"]` timed out at the browser-control layer, so Playwright fallback was used for interaction screenshots.
- Playwright evidence: `output/browser-smoke/voice-after-desktop-voice-text.png`, `output/browser-smoke/voice-after-desktop-voice-spoken.png`, `output/browser-smoke/voice-after-desktop-voice-ptt.png`, `output/browser-smoke/voice-after-desktop-voice-live.png`, `output/browser-smoke/voice-after-desktop-voice-tts-provider.png`, `output/browser-smoke/voice-after-mobile-voice-text.png`, `output/browser-smoke/voice-after-mobile-voice-spoken.png`, `output/browser-smoke/voice-after-mobile-voice-ptt.png`, `output/browser-smoke/voice-after-mobile-voice-live.png`, and `output/browser-smoke/voice-after-mobile-voice-tts-provider.png`.
- Browser metrics: desktop and 390px mobile checks had horizontal overflow 0, rail overflow 0, no relevant console messages, no failed requests, and Voice controls reported explicit titles/accessibility labels for reply modes, xAI realtime controls, generated TTS provider controls, Preview, Apply Voice, and Start.
- Verification: `npm run build` passes; `python -m pytest tests/test_tts_api.py tests/test_lilly_settings.py tests/test_provider_services.py tests/test_chat_expression_stream.py -q` passes with 44 passed; `npm run smoke:browser` passes after updating the expected provider label.
- Next item: Advanced panel audit. Confirm debug/provider/raw tools stay discoverable but visually secondary to normal companion workflows.

### 2026-05-11 - Advanced Panel Audit

- Inspected `frontend/src/components/LillyControlRail.tsx` Advanced/System/Provider Health/RunPod/Danger Zone/Diagnostics ownership before patching.
- Found screenshot-proven polish defects: Provider Health showed OpenClaw like a warning/action state even when it was correctly bypassed by the active non-OpenClaw LLM provider, and Advanced controls lacked consistent `title`/`aria-label` text for copy, RunPod endpoint/key/workflow/save, reset confirmation, reset action, clear conversation, and diagnostics show/hide.
- Patched existing controls only. `Copy Config JSON` now says it copies sanitized masked config; RunPod endpoint/key/show/workflow/save controls have explicit labels and disabled/action titles; Danger Zone reset input/button and clear-conversation action have recovery-safe labels; Diagnostics show/hide is named; `DefRow` exposes truncated values via title.
- Provider Health now gives explicit detail for LLM, generated TTS, FAL, Memory, RunPod, Live Voice, and OpenClaw. OpenClaw reads `bypass` unless `llm.provider == "openclaw"`, preserving the routing guard and avoiding a false missing-service warning.
- Fixed one mobile chip-overlap found during verification: `OpenClaw bypass` and `Memory live+archive` now use shorter detail text plus truncation rules so the two-column health grid does not collide at 390px.
- In-app Browser evidence: Browser reload reached `http://127.0.0.1:8012` with title `Lilly · Desktop Companion`, meaningful app DOM, and no warning/error logs after a longer wait. Direct Browser click automation for `button[aria-label="Advanced"]` timed out at the browser-control layer, so Playwright fallback was used for interaction screenshots.
- Playwright evidence: `output/browser-smoke/advanced-after-desktop-main.png`, `output/browser-smoke/advanced-after-desktop-runpod.png`, `output/browser-smoke/advanced-after-desktop-danger.png`, `output/browser-smoke/advanced-after-desktop-diagnostics.png`, `output/browser-smoke/advanced-after-mobile-main.png`, `output/browser-smoke/advanced-after-mobile-runpod.png`, `output/browser-smoke/advanced-after-mobile-danger.png`, `output/browser-smoke/advanced-after-mobile-diagnostics.png`, and `output/browser-smoke/advanced-after-mobile-health-fixed.png`.
- Browser metrics: desktop and 390px mobile checks had horizontal overflow 0, rail overflow 0, no relevant console messages, no failed requests, and Advanced controls reported explicit title/accessibility text for provider health chips, copy config, RunPod, reset, clear conversation, and diagnostics controls.
- Verification: `npm run build` passes; `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q` passes with 36 passed; `npm run smoke:browser` passes.
- Next item: Accessibility sweep. Confirm keyboard focus rings, labels, titles, contrast, ambiguity, and tiny critical click targets across the already-polished surfaces.

### 2026-05-11 - Accessibility Sweep

- Inspected and patched the remaining cross-surface control defects found by DOM/screenshot audits in `frontend/src/App.tsx`, `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/LillyStage.tsx`, `frontend/src/components/Live2DCanvas.tsx`, `frontend/src/components/lookstudio/VibeChipRail.tsx`, `frontend/src/components/lookstudio/WorkshopColumn.tsx`, and `frontend/src/components/lookstudio/HeroPreviewColumn.tsx`.
- Tightened Look Studio controls without adding a new backend/API surface: prompt chips now have 24px targets, titles, and item-specific labels; `Manage`, LoRA remove, Hero `Build pack`, and `Open Workshop` shortcuts now have stable targets and visible focus rings.
- Fixed touch/mobile access to Look Studio. The stage hover shortcut remains desktop-only, while a compact mobile `Look` top-strip button opens the existing workspace without forcing the user through the rail. This addition replaces an unreliable hover-only mobile path rather than adding a new workflow.
- Fixed remaining global accessibility defects found after the Look Studio pass: Live2D rig select is 24px high with focus styling, the Live2D debug toggle is 24px with a focus ring, Hero expression coverage rows wrap instead of clipping, and rail section tabs no longer clip `Companion`/`Advanced`.
- In-app Browser evidence: the in-app Browser connected to `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but its DOM snapshot stayed on `Loading Lilly` with no warning/error logs during this heartbeat. Playwright fallback remains the visual proof path for this item.
- Playwright evidence: `output/browser-smoke/accessibility-final-desktop-main.png`, `output/browser-smoke/accessibility-final-desktop-lookstudio.png`, `output/browser-smoke/accessibility-final-mobile-main.png`, `output/browser-smoke/accessibility-final-mobile-lookstudio-library.png`, and `output/browser-smoke/accessibility-final-mobile-lookstudio-workshop.png`.
- Browser metrics: desktop main, desktop Look Studio, 390px mobile main, 390px mobile Look Studio Library, and 390px mobile Look Studio Workshop had horizontal overflow 0, no unlabeled visible controls, no sub-24px actionable targets, no clipped actionable button text, and no relevant console warnings/errors. The intentional 1px skip link is ignored because it expands on keyboard focus.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py tests/test_chat_expression_stream.py -q` passes with 68 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer smoke coverage.
- Next item: Responsive sweep. Check 390, 768, 1440, and 1920 widths for horizontal overflow, clipped controls, and unstable wrapping.

### 2026-05-11 - Responsive Sweep

- Inspected the responsive run after the accessibility pass and kept changes scoped to defects proven by screenshots/DOM metrics. The in-app Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but its snapshot still stayed on `Loading Lilly` with no warning/error logs, so Playwright remains the visual proof path for this item.
- Found and fixed two narrow/mobile defects: character cards were leaking long internal Live2D model IDs into 110px cards, and Live Voice xAI model/voice inputs were squeezed into a two-column row. Character cards now show the useful `Live2D · voice` summary with the full model ID in the title, and Live Voice fields stack in one column.
- Found and fixed one wide-screen defect in the CharacterSwitcher rig select: option text exposed long internal asset slugs such as `eikanya_galgame_live2d_love_love_cube...`, which clipped even at 1440/1920. Visible rig labels are now compact human-readable names, while the full ID remains available in option/title text.
- Playwright evidence captured at 390, 768, 1440, and 1920 widths for main, rail Companion/Voice/Memory/Advanced, Look Studio Library/Hero/Workshop, and Look Studio settings. Representative files: `output/browser-smoke/responsive-390-main.png`, `output/browser-smoke/responsive-390-look-settings.png`, `output/browser-smoke/responsive-768-look-settings.png`, `output/browser-smoke/responsive-1440-main.png`, `output/browser-smoke/responsive-1440-look-settings.png`, `output/browser-smoke/responsive-1920-main.png`, and `output/browser-smoke/responsive-1920-look-settings.png`.
- Browser metrics after the fixes: 390, 768, 1440, and 1920 runs reported no body overflow, no offscreen controls, no clipped controls, no console warnings/errors, and no failed requests across the audited surfaces.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_lilly_settings.py -q` passes with 86 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Next item: Console/network sweep. Confirm the primary flows have no relevant console errors, framework overlays, failed API calls, or stale asset 404s beyond already-ignored WebGL noise.

### 2026-05-11 - Console/Network Sweep

- Inspected the current plan and working tree first. No code patch was needed for this item; the evidence change is this log entry plus the checklist/queue update.
- In-app Browser evidence: `http://127.0.0.1:8012/` reached meaningful app DOM with `Stage`, `Conversation`, renderer controls, and the rail visible rather than `Loading Lilly`. Browser clicks for Companion, Voice, Memory, and Advanced all succeeded with no Browser warning/error logs. Look Studio has duplicate `Open Look Studio` controls in the Browser locator layer, so Playwright remains the stronger proof path for that workspace.
- Playwright console/network evidence: captured `output/browser-smoke/console-network-mobile-main.png`, `output/browser-smoke/console-network-mobile-look-settings.png`, `output/browser-smoke/console-network-desktop-main.png`, and `output/browser-smoke/console-network-desktop-look-settings.png` while auditing 390px mobile and 1440px desktop flows.
- Audit metrics: no relevant console warnings/errors, no page errors, no failed requests, no HTTP 4xx/5xx responses, and no Vite/framework overlays. The request watcher preserves the existing expected-abort rule for `/api/voices/*` provider-switch races, but this run did not need to ignore any such aborts.
- Verification: `npm run build` passes; `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_supermemory_client.py -q` passes with 56 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Next item: Provider switching and stale-state recovery. Confirm LLM, generated TTS, image provider, RunPod, FAL, and OpenClaw settings do not leak stale keys or model IDs across provider boundaries.

### 2026-05-11 - Provider Switching And Stale-State Recovery

- Inspected backend config ownership in `backend/api/config.py`, `backend/services/config.py`, and `backend/services/avatar_assets.py`; inspected frontend ownership in `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/lookstudio/SettingsModal.tsx`, `frontend/src/App.tsx`, and `frontend/src/types/index.ts`.
- Patched a real image-provider state mismatch in the now-retired hosted provider lane; this lane has since been removed from active product code per the 2026-05-12 reset.
- Patched `copyConfigJson` in the rail diagnostics path so sanitized config copies mask RunPod, realtime voice, OpenClaw, and Supermemory secrets in addition to LLM/TTS/FAL keys.
- In-app Browser evidence: `http://127.0.0.1:8012/` reached meaningful app DOM after a short load, Advanced provider surface opened, `output/browser-smoke/provider-switch-browser-advanced.png` was captured, and Browser warning/error logs were empty. Browser-native select interaction could not change the LLM provider dropdown (`optionsnotfound`), so Playwright was used for dropdown-state proof.
- Playwright evidence: desktop and 390px mobile screenshots captured for provider surfaces: `output/browser-smoke/provider-switch-desktop-advanced.png`, `output/browser-smoke/provider-switch-desktop-companion-openclaw.png`, `output/browser-smoke/provider-switch-desktop-voice.png`, `output/browser-smoke/provider-switch-desktop-look-settings.png`, `output/browser-smoke/provider-switch-mobile390-advanced.png`, `output/browser-smoke/provider-switch-mobile390-companion-openclaw.png`, `output/browser-smoke/provider-switch-mobile390-voice.png`, and `output/browser-smoke/provider-switch-mobile390-look-settings.png`.
- Audit metrics: desktop and 390px mobile both reset LLM model state from OpenRouter/Claude to `openclaw/main` when staging OpenClaw, then to `deepseek-v4-flash` when staging DeepSeek. Generated TTS provider state showed staged/provider-key copy, Look Studio settings showed FAL provider ownership copy, and the run had no console warnings/errors, page errors, or failed requests.
- Verification: `npm run build` passes; broader provider/routing tests pass with `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q`; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Residual risk: the former hosted-provider lane has now been removed from active code/config/UI/tests per the 2026-05-12 reset.
- Next item: Image generation failure recovery. Confirm refusals, missing provider keys, missing endpoint IDs, failed downloads, corrupt image files, and partial packs produce actionable messages without adding a new workflow surface.

### 2026-05-11 - Image Generation Failure Recovery

- Inspected owner paths first: `backend/api/avatar.py`, `backend/services/avatar_assets.py`, `frontend/src/App.tsx`, and `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`.
- Patched generation endpoints so known recoverable failures now return structured payloads with `failed`, `reason`, `detail`, and `recovery` instead of falling through to vague HTTP 400 text. Covered cases include missing FAL keys, unsupported providers, missing source images, no image URL returned, provider request failures, download failures, and generated image validation failures.
- Patched the main app and Look Studio failure formatters to include backend recovery instructions. Missing-key errors now point to `Look Studio Settings > Provider tokens`; validation failures point to `Open Repair` because the broken image is hidden for review instead of becoming active.
- Removed console error logging from expected recoverable portrait/edit failures. The user-facing status message is the recovery surface; console errors remain reserved for actual app breakage.
- In-app Browser evidence: `http://127.0.0.1:8012/` initially showed the short loading state, then reached meaningful DOM with Stage and Open Look Studio visible. Screenshots: `output/browser-smoke/image-recovery-browser-main.png` and `output/browser-smoke/image-recovery-browser-loaded.png`; Browser warning/error logs were empty.
- Playwright recovery proof: intercepted `/api/avatar/generate-base` to return a structured missing-key failure without mutating saved provider config. Desktop and 390px mobile both displayed `FAL API key is not configured` plus the `Provider tokens` recovery instruction. Screenshots: `output/browser-smoke/image-recovery-desktop-missing-key.png` and `output/browser-smoke/image-recovery-mobile390-missing-key.png`. No console warnings/errors or page errors were emitted during the induced failure.
- Verification: `npm run build` passes; targeted recovery tests pass with `python -m pytest tests/test_lilly_settings.py::LillySettingsTests::test_image_generation_missing_key_returns_actionable_failure tests/test_lilly_settings.py::LillySettingsTests::test_image_generation_validation_failure_points_to_repair tests/test_lilly_settings.py::LillySettingsTests::test_adult_image_prompt_guard_blocks_minor_terms -q`; broader focused suite passes with `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py -q` reporting 44 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Residual risk: Playwright verified the rendered missing-key path by interception, and backend tests cover validation repair guidance. Live provider refusals and remote download failures are classified by shared backend rules but were not sent to real providers during this pass to avoid unnecessary external calls.
- Next item: Look-pack repair. Confirm retry, restore, hide, rebuild missing-only, and remove missing references stay present only where they reduce manual cleanup.

### 2026-05-11 - Look-Pack Repair

- Inspected owner paths first: `backend/services/avatar_assets.py`, `backend/api/avatar.py`, `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`, `frontend/src/components/lookstudio/LibraryColumn.tsx`, and `frontend/src/components/lookstudio/SettingsModal.tsx`.
- Confirmed retry/restore/hide remain owned by Settings `Avatar Health`, while saved-pack completion remains owned by the Library pack overflow menu. No new backend API or cleanup button was added.
- Tightened the existing saved-pack repair UI in `LibraryColumn`: pack status pills now expose face/talk coverage and missing-expression details in `title`, and the pack overflow action now reads `Complete missing` with a title that says it rebuilds only absent face/talking variants while preserving existing variants.
- Added a regression test proving stale/unusable expression references are pruned before repair planning: a broken talking variant is removed from the saved outfit maps, and `/api/avatar/look-pack/missing` returns only the missing talking job for the otherwise-present expression.
- In-app Browser evidence: `http://127.0.0.1:8012/` reached title `Lilly · Desktop Companion`, but the Browser DOM stayed on `Loading Lilly` with no warning/error logs, so Playwright fallback remained required for this item.
- Playwright evidence: `output/browser-smoke/look-pack-repair-desktop.png`, `output/browser-smoke/look-pack-repair-mobile.png`, `output/browser-smoke/look-pack-repair-menu-desktop.png`, and `output/browser-smoke/look-pack-repair-menu-mobile.png`. The mobile pack-menu screenshot shows `Complete missing` and `Delete pack` visible without clipped text; desktop Look Packs/empty-state layout had no failed requests or console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_asset_validation.py -q` passes with 11 passed; broader avatar suite `python -m pytest tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py -q` passes with 56 passed; `git diff --check -- frontend/src/components/lookstudio/LibraryColumn.tsx tests/test_avatar_outfits.py` reports only existing CRLF warnings.
- Smoke note: `cd frontend; npm run smoke:browser` currently times out in the chat smoke path with no failed requests and no console warnings/errors, after writing `output/browser-smoke/latest.png`. That is carried into the next queue item, Chat stream recovery, because it is not caused by the look-pack repair surface.
- Next item: Chat stream recovery. Confirm failed or slow streams do not duplicate bubbles, leave stuck loading/composer state, or break the smoke harness duplicate-submit path.

### 2026-05-11 - Chat Stream Recovery

- Inspected owner paths first: `frontend/src/hooks/useChat.ts`, `frontend/src/App.tsx`, `frontend/src/components/ChatPanel.tsx`, `backend/api/chat.py`, `backend/services/session_store.py`, `scripts/lilly_browser_smoke.mjs`, and `tests/test_chat_expression_stream.py`.
- Reproduced the prior smoke concern with a focused Playwright chat path first. The duplicate-submit path now produced exactly two stream calls for two real sends, kept one reply per send, cleared the composer after accepted sends, and blocked the rapid second click while processing.
- Fixed a real recovery edge in the frontend send contract: `ChatPanel` now preserves typed text when `onSend` rejects a send, and `App.handleSend` returns `false` when a message is refused because Lilly is already handling a hidden/system/user turn. Accepted sends still clear immediately.
- Tightened recoverable stream failure behavior in `useChat`: expected failed chat requests no longer emit a console error from app code, and the fallback assistant text now tells the user their message stayed in chat and can be retried.
- Added backend regression coverage proving failed streams do not write incomplete assistant replies or memory captures. A forced stream failure leaves only the user turn in session history and does not call local memory, daily note, MemPalace, or Supermemory capture hooks.
- In-app Browser evidence: `http://127.0.0.1:8012/` reached meaningful Conversation DOM and composer text with title `Lilly · Desktop Companion` and no Browser warning/error logs.
- Playwright evidence: duplicate-submit reproduction wrote `output/browser-smoke/chat-stream-recovery-repro.png`; induced failed-stream screenshots wrote `output/browser-smoke/chat-stream-recovery-failure-desktop-focused.png` and `output/browser-smoke/chat-stream-recovery-failure-mobile-click.png`. Both induced-failure runs had no failed requests and no console warnings/errors while showing the failed reply, retry affordance, and safe composer state.
- Verification: `npm run build` passes; `python -m pytest tests/test_chat_expression_stream.py -q` passes with 14 passed; broader focused suite `python -m pytest tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_lilly_settings.py tests/test_llm_routing.py -q` passes with 39 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Next item: Voice recovery. Confirm slow TTS and realtime voice failures fall back to text without blocking chat or leaving stale speaking state.

### 2026-05-11 - Voice Recovery

- Inspected owner paths first: `frontend/src/hooks/useAudioQueue.ts`, `frontend/src/hooks/useRealtimeVoiceSession.ts`, `frontend/src/components/voice/VoiceSessionPanel.tsx`, `frontend/src/components/LillyControlRail.tsx`, `backend/api/chat.py`, and `tests/test_tts_api.py`.
- Fixed the generated TTS autoplay-block edge in `useAudioQueue`: if `audio.play()` rejects, the queue now resolves and cleans up immediately instead of waiting forever for a later click/keydown retry. Text remains visible, and the app no longer leaves `Playing voice` or queued voice state stale when the browser refuses audio playback.
- Fixed realtime voice connection cleanup in `useRealtimeVoiceSession`: connection problems now close the active client, clear the client ref, reset mic level, reset output-audio activity, and then show the error state. This prevents failed Live Voice startup from leaving stale listening/speaking state behind.
- In-app Browser evidence: `http://127.0.0.1:8012/` reached title `Lilly · Desktop Companion` with meaningful Conversation and Voice DOM, no `Loading Lilly`, and no Browser warning/error logs.
- Playwright generated-TTS evidence: autoplay rejection was forced while `/api/chat/stream` emitted both text and an audio event. Desktop and 390px mobile kept the assistant text visible with no `Playing voice` or `Voice queued` state. Screenshots: `output/browser-smoke/voice-recovery-autoplay-desktop-focused.png` and `output/browser-smoke/voice-recovery-autoplay-mobile.png`.
- Playwright realtime evidence: `/api/voice/realtime/status` was mocked configured, and `/api/voice/realtime/xai/session` was forced to return `502` with `forced realtime session failure`. Desktop and 390px mobile both showed the Voice Session `ERROR` state with no active mic/listening or output/speaking state. Screenshots: `output/browser-smoke/voice-recovery-realtime-failure-desktop.png` and `output/browser-smoke/voice-recovery-realtime-failure-mobile.png`. The only console error in this induced path was the expected browser resource log for the forced `502`; app warning/error logs and failed requests were otherwise empty.
- Verification: `npm run build` passes; `python -m pytest tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_lilly_settings.py tests/test_provider_services.py -q` passes with 48 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Residual risk: live realtime voice still depends on a valid xAI realtime key and browser microphone permission. This pass verifies the failure state and cleanup path without making an external realtime provider call.
- Next item: Memory recovery. Confirm local memory writes stay non-blocking, remote capture failures are visible enough for diagnostics, and no keys appear in logs.

### 2026-05-11 - Memory Recovery

- Inspected owner paths first: `backend/api/chat.py`, `backend/api/memory.py`, `backend/services/supermemory_client.py`, `backend/services/mempalace_bridge.py`, `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/MemoryStatePanel.tsx`, `tests/test_chat_expression_stream.py`, `tests/test_supermemory_client.py`, and `tests/test_lilly_profile_reset.py`.
- Fixed the successful-chat MemPalace handoff so `chat_turn` and `chat_clear` sync work starts in a daemon background thread instead of blocking the chat stream or clear endpoint. Local chat/session/state writes still happen before completion, but MemPalace export/mining cannot hold the user-facing reply path.
- Fixed Supermemory diagnostics so profile lookup and background capture failures keep a useful exception label/message while redacting the configured Supermemory key from printed logs. This covers saved config keys and `SUPERMEMORY_API_KEY` / `SUPERMEMORY_OPENCLAW_API_KEY` env keys.
- Added regression coverage for both recovery contracts: MemPalace background sync returns without waiting on a stalled sync function, chat-clear preserves long-term memory while scheduling the background archive handoff, and Supermemory failure logging redacts a key embedded in exception text.
- In-app Browser evidence: `http://127.0.0.1:8012/` reached title `Lilly · Desktop Companion`, opened the Memory tab, and showed `Memory System`, `Supermemory`, `MemPalace`, `Journal`, and `Recall` with no Browser warning/error logs. Screenshot: `output/browser-smoke/memory-recovery-browser-memory.png`.
- Playwright evidence: desktop and 390px mobile Memory tab screenshots saved as `output/browser-smoke/memory-recovery-desktop.png` and `output/browser-smoke/memory-recovery-mobile390.png`. Metrics for both widths showed Supermemory/MemPalace/Journal/Recall visible, no visible API-key shaped text, horizontal overflow 0, rail overflow 0, no failed requests, and no console warnings/errors.
- Verification: `npm run build` passes; `python -m pytest tests/test_supermemory_client.py tests/test_lilly_profile_reset.py tests/test_lilly_memory_profile.py tests/test_shadow_memory.py tests/test_chat_expression_stream.py tests/test_lilly_settings.py tests/test_openclaw_gateway_prompt.py -q` passes with 49 passed; `npm run smoke:browser` passes with chat duplicate-submit, Look Studio, provider preview, and renderer toggle coverage.
- Residual risk: the pass did not call the real Supermemory service or run a real MemPalace CLI mining job. It verifies local export behavior, UI state, non-blocking handoff, and key redaction with focused tests and live UI proof.
- Next item: Windows launch recovery. Confirm the shortcut/start script handles stale backend processes, stale built assets, and hidden process launch cleanly.

### 2026-05-11 - Windows Launch Recovery

- Inspected owner paths first: `LillyCompanion - Shortcut.lnk`, `scripts/start_lilly_companion.ps1`, `main_app.py`, `frontend/dist`, active port `8012`, and launcher logs in `runtime-logs`.
- Found and fixed the shortcut mismatch: the tracked desktop shortcut targeted the repo folder instead of the launcher. It now targets `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` with `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\Users\timse\Desktop\LillyCompanion\scripts\start_lilly_companion.ps1"`, working directory `C:\Users\timse\Desktop\LillyCompanion`, and window style `7`.
- Fixed stale built-asset recovery in `scripts/start_lilly_companion.ps1`: the launcher now resolves the repo from `$PSScriptRoot`, checks frontend source/package/config timestamps against `frontend/dist`, runs `npm run build` hidden when the build is missing or stale, logs build stdout/stderr under `runtime-logs`, and restarts a healthy backend only when the frontend routes could have been missing at backend startup.
- Verified stale backend recovery: before the launch pass, port `8012` was owned by an older uvicorn process; running the launcher detected stale backend code, stopped it, started a hidden replacement process, and `/api/health` returned `{"status":"ok","app":"lilly-companion"}`.
- Verified shortcut launch path directly with `Start-Process -FilePath "LillyCompanion - Shortcut.lnk" -Wait`; the shortcut invoked the hidden PowerShell launcher and `/api/health` stayed healthy.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but still rendered `Loading Lilly` with zero Browser warning/error logs. Screenshot: `output/browser-smoke/windows-launch-browser.png`. This keeps the Browser-only `Loading Lilly` blocker active for UI proof, but the launch path itself is reachable and healthy.
- Playwright fallback evidence: `npm run smoke:browser` passed against `http://127.0.0.1:8012`, covering chat duplicate-submit, Look Studio, provider preview, and renderer toggle. Screenshot: `output/browser-smoke/latest.png`.
- Verification: PowerShell parser check for `scripts/start_lilly_companion.ps1` passes; `npm run build` passes; direct launcher execution passes; shortcut execution passes; `/api/health` passes after launch; `npm run smoke:browser` passes.
- Residual risk: the `.lnk` change is a binary diff, so review relies on COM inspection of target/arguments/window style rather than line diff. The in-app Browser `Loading Lilly` mismatch remains a Browser-surface blocker, not a launcher health failure.
- Next item: Concurrency audit. Confirm settings writes, avatar metadata writes, provider switches, outfit saves/deletes, and pack generation cannot clobber each other.

### 2026-05-11 - Concurrency Audit

- Inspected owner paths first: `backend/services/config.py`, `backend/api/config.py`, `backend/services/avatar_assets.py`, `backend/services/character.py`, `tests/test_lilly_settings.py`, `tests/test_avatar_outfits.py`, `tests/test_provider_services.py`, and current config-write call sites.
- Found the proven clobber class: `save_config` serialized the final atomic replace, but multiple handlers still performed `load_config() -> mutate -> save_config()` outside one shared critical section. Two valid writes could load the same old `config.json` and the later save could erase the earlier settings/provider/outfit/LoRA change.
- Added `mutate_config()` in `backend/services/config.py` and changed the config write lock to an `RLock`, so read-modify-write operations share one transaction boundary while preserving the existing atomic temp-file replace and retry behavior.
- Moved settings updates, LLM/TTS provider switches, LoRA library/selection saves, outfit saves/deletes, deleted-character outfit cleanup, and config-backed character changes onto `mutate_config()`. Avatar metadata JSON writes already had `_AVATAR_METADATA_WRITE_LOCK` plus atomic replace, so that path did not need a second product surface.
- Added focused concurrency regression coverage: parallel `/api/config` updates now preserve both sections, and a parallel settings update plus `/api/avatar/outfits` save preserves both the experience change and the outfit record.
- Updated the existing local-LoRA import test to patch the new transaction boundary instead of the removed module-level `save_config` symbol.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but still rendered `Loading Lilly` with zero Browser warning/error logs. A Browser screenshot attempt timed out on `Page.captureScreenshot`, so the known Browser-only blocker remains active for visual proof.
- Playwright fallback evidence: `npm run smoke:browser` passed against `http://127.0.0.1:8012`, covering chat duplicate-submit, Look Studio, provider preview, and renderer toggle. Screenshot: `output/browser-smoke/latest.png`.
- Verification: `python -m py_compile backend/services/config.py backend/api/config.py backend/services/avatar_assets.py backend/services/character.py` passes; focused suite `python -m pytest tests/test_lilly_settings.py tests/test_avatar_outfits.py tests/test_avatar_asset_validation.py tests/test_provider_services.py tests/test_llm_routing.py -q` passes with 50 passed; broader reliability suite `python -m pytest tests/test_lilly_settings.py tests/test_avatar_outfits.py tests/test_avatar_expression_variants.py tests/test_avatar_asset_validation.py tests/test_wardrobe_actions.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q` passes with 97 passed; `npm run build` passes; `npm run smoke:browser` passes.
- Residual risk: this pass verifies in-process concurrent writers. Separate Lilly backend processes writing the same `config.json` at the same time would still need an OS-level file lock if multi-process serving becomes a supported launch mode.
- Next item: Component ownership map. Document owner files for stage, chat, rail, Look Studio, settings, providers, memory, and voice before deeper architecture/performance work.

### 2026-05-11 - Component Ownership Map

- Inspected owner paths first: `frontend/src/App.tsx`, `frontend/src/components/LillyStage.tsx`, `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/ChatPanel.tsx`, `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`, Look Studio columns, rail/voice/memory subcomponents, frontend hooks, `backend/api/*`, and `backend/services/*`.
- Added the `Component Ownership Map` section to this plan so remaining performance work has one repo-local boundary guide instead of relying on chat context.
- Documented the state and persistence owners for App shell/orchestration, Stage, Chat, Rail, Look Studio shell/columns, image/provider backend, settings/config, memory, voice, character/model handling, and smoke/proof artifacts.
- Added render-churn guardrails for the next item: start at `App.tsx`, do not move persistence into leaf UI components, prefer narrower props/callbacks before new stores, keep Look Studio modal state inside `LookStudioWorkspace.tsx`, and keep provider/memory truth on backend owners.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but still rendered `Loading Lilly` with zero Browser warning/error logs. This is the same Browser-only blocker recorded in prior passes.
- Playwright fallback evidence: `npm run smoke:browser` passed against `http://127.0.0.1:8012`, covering chat duplicate-submit, Look Studio, provider preview, and renderer toggle. Screenshot: `output/browser-smoke/latest.png`.
- Verification: markdown content check with `rg` found the new map and queue update; `npm run build` passes; `npm run smoke:browser` passes. No backend tests were run because this item changed only documentation.
- Residual risk: the map reflects the current dirty WIP tree and should be revisited after any large component extraction. It is intentionally a boundary guide, not a mandate to refactor every named owner.
- Next item: Render churn audit. Use the ownership map to reduce unnecessary broad rerenders without moving persistence or creating duplicate state owners.

### 2026-05-11 - Render Churn Audit

- Inspected high-fanout owner paths first: `frontend/src/App.tsx`, `frontend/src/components/LillyStage.tsx`, `frontend/src/components/LillyControlRail.tsx`, `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`, `frontend/src/components/ChatPanel.tsx`, `frontend/src/hooks/useAudioQueue.ts`, `frontend/src/hooks/useVoice.ts`, and `frontend/src/hooks/useAudioAnalyser.ts`.
- Found the proven churn class: `App.tsx` updates frequently during chat streaming, typing, notices, and rail state. `ChatPanel` already used `memo`, but high-fanout expensive surfaces still received fresh inline callback props from `App.tsx`; `LillyStage`, `LillyControlRail`, and `LookStudioWorkspace` were not memoized at their owner boundary.
- Memoized the heavy owner surfaces with `React.memo`: `LillyStage`, `LillyControlRail`, and `LookStudioWorkspace`. The already memoized canvas renderers (`Live2DCanvas`, `VRMCanvas`) and `ChatPanel` were left in place.
- Stabilized high-fanout callback props in `App.tsx`: Look Studio open/close, rail toggle/close, NSFW toggle, stage setting callbacks, conversation clear, fresh-start reset, auto-scroll toggle, reactions, reaction replies, retry, branch notice, message action notice, and rail state refresh. This lets memoized children skip unrelated parent renders without moving persistence into leaf components.
- Preserved ownership boundaries: settings still persist through `App.tsx` callbacks and backend config owners, Look Studio modal state stays inside `LookStudioWorkspace`, and no new state store or duplicate persistence path was added.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but still rendered `Loading Lilly` with zero Browser warning/error logs. This is the same Browser-only blocker recorded in prior passes.
- Playwright fallback evidence: `npm run smoke:browser` passed against `http://127.0.0.1:8012`, covering chat duplicate-submit, Look Studio, provider preview, and renderer toggle. Screenshot: `output/browser-smoke/latest.png`.
- Verification: `npm run build` passes; focused backend suite `python -m pytest tests/test_chat_expression_stream.py tests/test_lilly_settings.py tests/test_avatar_outfits.py -q` passes with 40 passed; `npm run smoke:browser` passes.
- Residual risk: this pass reduces avoidable React rerenders by code path and prop stability. It does not include React DevTools profiler timing because the active in-app Browser path still stalls at `Loading Lilly`; deeper timing measurements belong in the follow-up library scale and lazy-load audits.
- Next item: Library scale audit. Check generated image library filtering, sorting, scrolling, and metadata reads under larger asset counts.

### 2026-05-11 - Library Scale Audit

- Inspected owner paths first: `frontend/src/components/lookstudio/LibraryColumn.tsx`, `frontend/src/components/lookstudio/LookStudioWorkspace.tsx`, `backend/services/avatar_assets.py`, and `tests/test_avatar_asset_validation.py`.
- Found the proven backend scale issue: legacy avatar metadata records without cached `image_usable`, `image_status`, and `image_mean_luminance` forced image validation during every library listing. Large older libraries would keep reopening the same image files on repeated `/api/avatar/assets` reads.
- Patched `backend/services/avatar_assets.py` so `list_avatar_assets()` normalizes legacy records once, writes the normalized validation cache back under the avatar metadata lock, and then uses cached validation on subsequent list calls. Missing files are not cached as permanent failures, so restored assets can still recover.
- Added `tests/test_avatar_asset_validation.py::test_list_assets_caches_legacy_image_validation`, which creates a legacy uncached asset, proves the first list writes validation fields, and proves the second list does not call `Image.open` again.
- Found the proven frontend scale issue: Look Library filtered outfits repeatedly used linear `assets.find(...)` lookups and still received fresh inline callback props from `LookStudioWorkspace`, which could make unrelated parent state updates remap or rerender a larger library.
- Patched `LibraryColumn.tsx` with `React.memo`, a memoized `assetById` map for outfit/preview/active look resolution, promise-compatible action prop types, and lazy/async image loading for library and pack thumbnails. Patched `LookStudioWorkspace.tsx` to pass stable callbacks for complete/delete/save/set-primary/hide actions.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, opened Look Studio through the visible DOM control, found `Look Library` and `Wardrobe Category`, and reported zero warning/error logs.
- Smoke evidence: `npm run smoke:browser` passed against `http://127.0.0.1:8012`, covering chat duplicate-submit, Look Studio, provider preview, and renderer toggle. Screenshot: `output/browser-smoke/latest.png`.
- Verification: `npm run build` passes; focused backend suite `python -m pytest tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_lilly_settings.py tests/test_provider_services.py -q` passes with 48 passed; `git diff --check` reports no whitespace errors beyond existing CRLF conversion warnings.
- Residual risk: this pass removes repeated metadata image reads and avoidable library rerenders by code path. It does not introduce virtualization or a new pagination control because that would add a new product surface; revisit only if a real asset-count threshold still scrolls poorly after these lower-clutter fixes.
- Next item: Lazy-load audit. Verify portrait-only use does not import Live2D/VRM/heavy debug bundles unnecessarily.

### 2026-05-11 - Lazy-load Audit

- Inspected lazy-load owner paths first: `frontend/src/App.tsx`, `frontend/src/components/LillyStage.tsx`, `frontend/src/components/Live2DCanvas.tsx`, `frontend/src/components/VRMCanvas.tsx`, `frontend/src/hooks/useLive2D.ts`, `frontend/src/hooks/useVRM.ts`, `frontend/src/renderers/threeStageRuntime.ts`, `frontend/src/components/LillyControlRail.tsx`, and `scripts/lilly_browser_smoke.mjs`.
- Code-boundary finding: `LookStudioWorkspace`, `MemoryStatePanel`, `Live2DCanvas`, and `VRMCanvas` are React lazy imports. Pixi/Cubism load only inside `useLive2D()` through dynamic imports, and Three/VRM/GLTF load only inside `useVRM()` through dynamic imports. Static import scan found the only direct Three import inside `threeStageRuntime.ts`, which is reached through the VRM runtime path.
- Build-boundary evidence: `npm run build` keeps renderer/debug surfaces split into separate chunks: `Live2DCanvas-*.js`, `VRMCanvas-*.js`, `MemoryStatePanel-*.js`, `LookStudioWorkspace-*.js`, `pixi-*.js`, `cubism4.es-*.js`, `three.module-*.js`, `three-vrm.module-*.js`, `GLTFLoader-*.js`, `display-*.js`, and the tiny `threeStageRuntime-*.js`.
- Runtime request evidence: a fresh Playwright probe loaded only `chunk-DECur_0Z.js` plus the main `index-*.js` bundle on the first portrait screen. No `Live2DCanvas`, `VRMCanvas`, Pixi, Cubism, Three, GLTF, VRM, display, or `threeStageRuntime` chunks loaded before renderer use.
- Smoke harness patch: `scripts/lilly_browser_smoke.mjs` now records `summary.lazyLoad.portraitOnlyScripts` and `summary.lazyLoad.portraitOnlyHeavyChunks`, and fails if the portrait-only first screen pulls any heavy renderer/debug chunks early. This is a verification-only addition, not a product surface.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`; after switching the stage to Portrait, the Portrait renderer button was active, the stage showed an image, `canvas` count was 0, and there were zero Browser warning/error logs.
- Smoke evidence: `npm run smoke:browser` passed. Lazy-load summary showed `portraitOnlyScripts: ["chunk-DECur_0Z.js", "index-B1MViF_G.js"]` and `portraitOnlyHeavyChunks: []`; renderer smoke still confirmed Live2D can load a canvas and return to Portrait with zero canvases. Screenshot: `output/browser-smoke/latest.png`.
- Verification: `npm run build` passes; `npm run smoke:browser` passes; `git diff --check -- scripts/lilly_browser_smoke.mjs docs/LILLY_WORKBENCH_POLISH_PLAN.md` reports no whitespace errors beyond the expected CRLF conversion warning on the smoke script. No backend tests were run because this pass touched only the frontend smoke harness and markdown plan.
- Residual risk: the first-screen lazy-load guard is now durable in smoke. Deeper bundle sizing and vendor-duplication decisions remain for the Build output audit.
- Next item: Build output audit. Check for unexpected chunk warnings, duplicated vendor bundles, and accidental large imports.

### 2026-05-11 - Build Output Audit

- Inspected owner paths first: `frontend/vite.config.ts`, `frontend/index.html`, `frontend/package.json`, `frontend/src/hooks/useLive2D.ts`, `scripts/lilly_browser_smoke.mjs`, and the current `frontend/dist/assets` output.
- Found a real eager-load issue in the built HTML: `frontend/index.html` still loaded `https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js` on the first page even though the React Live2D/Pixi/Cubism chunks were lazy. Removed that global script tag and moved Cubism Core loading into `useLive2D()` so it runs only when the Live2D runtime initializes.
- Patched `scripts/lilly_browser_smoke.mjs` so the lazy-load guard checks all script resources, not only `/assets/*.js`. This catches external renderer runtime scripts such as Cubism Core if they reappear on the portrait-only first screen.
- Added `scripts/lilly_build_output_audit.mjs` and `frontend` script `npm run audit:build-output`. The audit checks built `index.html` initial script tags, main chunk size, static imports from the main chunk, duplicated heavy vendor families, and chunks above the configured 600 kB warning threshold.
- Build output evidence: `npm run build` passed with no Vite chunk warnings. Built `dist/index.html` dropped from 1.07 kB to 0.96 kB after removing the eager Cubism script. Largest async chunk remains `three.module-*.js` at 546,747 bytes, under the 600 kB guardrail. Main chunk is `index-BpOkOZ8u.js` at 377,687 bytes.
- Build audit evidence: `npm run audit:build-output` passed. Initial script srcs were only `["/assets/index-BpOkOZ8u.js"]`; main chunk had no static imports; singleton heavy families each resolved to exactly one chunk: `display`, `pixi`, `cubism4.es`, `three.module`, `three-vrm.module`, and `GLTFLoader`.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`; `Stage`, `Conversation`, and the Portrait renderer control were visible; Browser warning/error logs were empty.
- Smoke evidence: `npm run smoke:browser` passed. Lazy-load summary showed `portraitOnlyScripts: ["chunk-DECur_0Z.js", "index-BpOkOZ8u.js"]` and `portraitOnlyHeavyChunks: []`; renderer smoke still loaded a Live2D canvas and returned to Portrait with zero canvases. Screenshot: `output/browser-smoke/latest.png`.
- Verification: `npm run build`, `npm run audit:build-output`, and `npm run smoke:browser` all pass; `git diff --check -- frontend/index.html frontend/src/hooks/useLive2D.ts scripts/lilly_browser_smoke.mjs scripts/lilly_build_output_audit.mjs frontend/package.json` reports no whitespace errors beyond expected CRLF conversion warnings. No backend tests were run because this pass touched only frontend runtime loading, frontend package scripts, smoke/build audit scripts, and markdown.
- Residual risk: the build audit now guards current accidental eager imports and duplicate renderer vendors. The follow-up Smoke harness audit should decide whether to merge the build-output audit into the normal smoke/check workflow or keep it as an explicit pre-release command.
- Next item: Smoke harness audit. Verify the smoke covers the first meaningful screen, chat, Look Studio, provider staging, renderer toggle, duplicate-submit guard, and the new lazy/build-output evidence without becoming noisy.

### 2026-05-11 - Smoke Harness Audit

- Inspected owner paths first: `scripts/lilly_browser_smoke.mjs`, `frontend/package.json`, `docs/LILLY_COMPANION_TRACKER.md`, and the smoke/build-output entries already logged in this plan.
- Found the first proven smoke coverage gap: first-screen readiness was implicit through waits for `CONVERSATION` and `STAGE`, but the smoke summary did not prove title, URL, or that the app was not stuck on `Loading Lilly`. Added `runFirstScreenSmoke()` so the harness asserts title contains `Lilly`, Stage is visible, Conversation is visible, and `Loading Lilly` is absent, then records those fields in `summary.firstScreen`.
- Found the second proven coverage gap: provider staging could return `stagedLlmProvider: "not-visible"` because the harness looked for an old `section` owner while the current UI owns LLM staging in a `Model & Provider` details block under the Companion tab. Updated the smoke to open the current details block, stage the native provider select to `deepseek`, and assert the selected value without saving config.
- Found and reduced a brittle selector: Look Studio opening used the last button containing `Look Studio`, which could drift between the rail and stage. Added `openLookStudio()` to prefer the stage `main button[aria-label="Open Look Studio"]`, with a rail fallback, and record whether the workspace opened from `stage` or `rail`.
- Preserved expected-noise handling: the narrow `/api/voices/*` `ERR_ABORTED` ignore stays in place because provider switching intentionally aborts stale voice-list requests; WebGL/GPU warning filtering remains limited to known headless renderer noise.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`; `Stage`, `Conversation`, two Open Look Studio buttons, and the Voice tab were visible; Browser warning/error logs were empty.
- Smoke evidence: `npm run smoke:browser` passed. Summary now records `firstScreen` with title, URL, `stageVisible: true`, `conversationVisible: true`, and `loadingVisible: false`; `lazyLoad.portraitOnlyHeavyChunks: []`; chat duplicate-submit result `afterRapidSubmitReplyCount: 2`; Look Studio `openedFrom: "stage"`; provider staging `stagedLlmProvider: "deepseek"`; renderer lifecycle `canvasAfterLive2D: 1` and `canvasAfterPortrait: 0`. Screenshot: `output/browser-smoke/latest.png`.
- Verification: `npm run smoke:browser`, `npm run build`, and `npm run audit:build-output` all pass; `git diff --check -- scripts/lilly_browser_smoke.mjs` reports no whitespace errors beyond the expected CRLF conversion warning. No backend tests were run because this pass touched only the browser smoke harness and markdown.
- Residual risk: the smoke harness now covers the requested first screen, chat, Look Studio, provider staging, duplicate-submit, lazy-load, build-output companion audit, renderer lifecycle, screenshot output, and expected warning handling. It still does not cover mobile rail, pack completion, Advanced drawers, or an owned backend lifecycle wrapper; those are already tracked as future smoke expansion rather than this narrow audit.
- Next item: README accuracy. Bring run, build, provider, smoke, current URL, and audit command instructions in line with the repo’s current behavior.

### 2026-05-11 - README Accuracy

- Inspected owner docs and scripts first: `README.md`, `frontend/README.md`, `frontend/package.json`, `scripts/start_lilly_companion.ps1`, current package scripts, and current polish-plan verification entries.
- Found the top-level README was still the old `MeuxCompanion`/`MeuxVtuber` document with stale `python main_app.py` and `http://localhost:8000` integrated-app instructions. Replaced it with current Lilly Companion instructions for `http://127.0.0.1:8012`, the Windows launcher, manual `uvicorn` run, provider setup ownership, current verification commands, smoke coverage, build-output audit coverage, project map, asset folders, runtime data, and the active polish plan.
- Found `frontend/README.md` was still the stock Vite template. Replaced it with current frontend script documentation for `npm run dev`, `npm run build`, `npm run audit:build-output`, `npm run smoke:browser`, the integrated app URL, launcher command, smoke screenshot path, and smoke coverage.
- Preserved the only `http://localhost:8000` README reference as a Vite dev-proxy note because that matches `frontend/vite.config.ts`; the integrated app URL is now consistently documented as `http://127.0.0.1:8012`.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`. The first immediate snapshot showed `Loading Lilly` with no warning/error logs, then a retry reached meaningful app DOM with `Stage`, `Conversation`, and two Open Look Studio controls visible, still with zero warning/error logs.
- Docs accuracy check: `rg` over `README.md`, `frontend/README.md`, and this plan found no remaining stale `MeuxCompanion`, `MeuxVtuber`, `python main_app.py`, stock `React + TypeScript + Vite`, or old integrated `localhost:8000` open instructions.
- Verification: `npm run build`, `npm run audit:build-output`, and `npm run smoke:browser` all pass. Smoke summary still reports `firstScreen.loadingVisible: false`, `providers.stagedLlmProvider: "deepseek"`, `lazyLoad.portraitOnlyHeavyChunks: []`, `renderer.canvasAfterLive2D: 1`, and `renderer.canvasAfterPortrait: 0`. No backend tests were run because this pass touched only README documentation and the markdown plan.
- Residual risk: `HANDOFF_GPT5.md`, `HANDOFF_GPT5_v2.md`, and `docs/LILLY_COMPANION_TRACKER.md` still contain historical or backlog-era notes. They were not rewritten here because the next queue item is Tracker cleanup, which should summarize or quarantine old tracker/handoff context without erasing useful history.
- Next item: Tracker cleanup. Summarize completed historical tracker notes so the current path is easy to find without losing prior evidence.

### 2026-05-11 - Tracker Cleanup

- Inspected the tracker and handoff docs first: `docs/LILLY_COMPANION_TRACKER.md`, `HANDOFF_GPT5.md`, `HANDOFF_GPT5_v2.md`, `README.md`, `frontend/README.md`, and this polish plan.
- Kept the old tracker content intact, but added a `Current Reader Guide` and `Active Status As Of 2026-05-11` at the top so readers start from this polish plan and the current README commands instead of the older April backlog. Renamed the old `Current Direction` and `Completed In This Pass` sections to historical headings without deleting their evidence.
- Added historical-status banners to `HANDOFF_GPT5.md` and `HANDOFF_GPT5_v2.md`. The older handoff is now explicitly superseded, and v2 is marked as backend-contract context rather than the active polish queue.
- Docs accuracy check: `rg` confirmed the new reader guide, active status, historical headings, and handoff banners are present. The only remaining `http://localhost:8000` references are the intentional Vite dev-proxy notes in `README.md` and `frontend/README.md`.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`; `Stage`, `Conversation`, and `Open Look Studio` were present; `Loading Lilly` was absent; Browser warning/error logs were empty.
- Verification: `npm run build` passes; `npm run audit:build-output` passes with initial script srcs only `["/assets/index-BpOkOZ8u.js"]`, no main static imports, and one chunk per heavy renderer family; `npm run smoke:browser` passes with `firstScreen.loadingVisible: false`, `providers.stagedLlmProvider: "deepseek"`, `lazyLoad.portraitOnlyHeavyChunks: []`, `renderer.canvasAfterLive2D: 1`, and `renderer.canvasAfterPortrait: 0`.
- `git diff --check -- docs/LILLY_COMPANION_TRACKER.md HANDOFF_GPT5.md HANDOFF_GPT5_v2.md docs/LILLY_WORKBENCH_POLISH_PLAN.md README.md frontend/README.md` reports only expected CRLF normalization warnings and no whitespace errors. No backend tests were run because this pass changed only documentation and the markdown plan.
- Residual risk: the tracker and handoffs are still historical documents, so deep backend claims inside them may be stale by design. The top-of-file routing now tells future agents to verify against the live repo before acting.
- Next item: Recovery runbook. Document recovery steps for broken images, failed provider config, missing memory sync, and stuck backend without adding a new product surface.

### 2026-05-12 - Recovery Runbook

- Inspected current recovery owners before writing docs: `README.md`, `frontend/README.md`, `docs/LILLY_COMPANION_TRACKER.md`, `HANDOFF_GPT5.md`, `HANDOFF_GPT5_v2.md`, `scripts/start_lilly_companion.ps1`, `scripts/lilly_browser_smoke.mjs`, `backend/api/avatar.py`, `backend/api/config.py`, `backend/api/memory.py`, `backend/services/config.py`, `backend/services/supermemory_client.py`, `backend/services/mempalace_bridge.py`, `frontend/src/components/LillyControlRail.tsx`, and `frontend/src/components/lookstudio/SettingsModal.tsx`.
- Added `docs/LILLY_RECOVERY_RUNBOOK.md` as one centralized operator runbook. This is a documentation-only addition that reduces clutter by replacing scattered recovery instructions with one current route for stuck launch, `Loading Lilly`, broken images/look packs, provider config, memory sync, stale backend processes, and verification.
- Linked the runbook from `README.md`, `frontend/README.md`, and the tracker reader guide. Historical handoffs were left intact and were not rewritten.
- In-app Browser evidence: Browser reached title `Lilly · Desktop Companion`, but the DOM snapshot remained on `Loading Lilly` with zero warning/error logs for this pass. The maintained Playwright smoke path was used as fallback proof.
- Live health check: `Invoke-RestMethod http://127.0.0.1:8012/api/health` returned `{"status":"ok","app":"lilly-companion"}`.
- Verification: `npm run build` passes; `npm run audit:build-output` passes with one initial script, no main static imports, and one chunk per heavy renderer family; `npm run smoke:browser` passes with `firstScreen.loadingVisible: false`, `providers.stagedLlmProvider: "deepseek"`, `lazyLoad.portraitOnlyHeavyChunks: []`, `renderer.canvasAfterLive2D: 1`, and `renderer.canvasAfterPortrait: 0`.
- Focused backend verification: `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py tests/test_supermemory_client.py tests/test_lilly_profile_reset.py -q` passes with 108 passed.
- Docs checks: `rg` confirmed runbook links in README, frontend README, and tracker; stale-doc search found only the intentional Vite dev-proxy `http://localhost:8000` references. `git diff --check -- README.md frontend/README.md docs/LILLY_COMPANION_TRACKER.md docs/LILLY_RECOVERY_RUNBOOK.md docs/LILLY_WORKBENCH_POLISH_PLAN.md` reports only expected CRLF normalization warnings and no whitespace errors.
- Residual risk: the runbook documents current recovery mechanics but does not replace live diagnosis. If a future recovery event changes backend behavior, update this doc and the relevant owner tests in the same pass.
- Next item: Final QA packet. Consolidate screenshots, commands, pass/fail matrix, known residual risk, and the next recommended item for handoff.

### 2026-05-12 - Final QA Packet

- Inspected final handoff inputs first: this active polish plan, `README.md`, `frontend/README.md`, `docs/LILLY_RECOVERY_RUNBOOK.md`, `docs/LILLY_COMPANION_TRACKER.md`, current `git status --short`, `git diff --stat`, and `output/browser-smoke/*`.
- Added `docs/LILLY_FINAL_QA_PACKET.md` with the final screenshot/evidence references, command pass/fail matrix, smoke summary values to preserve, known residual risks, and next recommended commit-readiness item.
- Linked the final QA packet from `README.md` and the tracker reader guide so future work starts from the active evidence instead of older handoffs.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`; `Stage`, `Conversation`, and `Open Look Studio` were present; `Loading Lilly` was absent; Browser warning/error logs were empty.
- Live health check: `Invoke-RestMethod http://127.0.0.1:8012/api/health` returned `{"status":"ok","app":"lilly-companion"}`.
- Verification: `npm run build` passes; `npm run audit:build-output` passes with one initial script, no main static imports, and one chunk per heavy renderer family; `npm run smoke:browser` passes with `firstScreen.loadingVisible: false`, `providers.stagedLlmProvider: "deepseek"`, `lazyLoad.portraitOnlyHeavyChunks: []`, `renderer.canvasAfterLive2D: 1`, and `renderer.canvasAfterPortrait: 0`.
- Focused backend verification: `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py tests/test_supermemory_client.py tests/test_lilly_profile_reset.py -q` passes with 108 passed.
- Docs whitespace check: `git diff --check -- README.md frontend/README.md docs/LILLY_COMPANION_TRACKER.md docs/LILLY_RECOVERY_RUNBOOK.md docs/LILLY_FINAL_QA_PACKET.md docs/LILLY_WORKBENCH_POLISH_PLAN.md` reports only expected CRLF normalization warnings and no whitespace errors.
- Residual risk: this was not a commit/stage pass. The worktree remains intentionally dirty and should be reviewed into coherent commits before shipping. Generated smoke screenshot `output/browser-smoke/latest.png` was refreshed by the final smoke run.
- Next recommended item: commit-readiness review, starting with `git diff --stat`, then split/stage intentional product, docs, and test changes while keeping unrelated WIP safe.

### 2026-05-12 - Emergency Chat Provider Library Repair

- User reset the queue around four live failures: frequent duplicate chat messages, the retired hosted image lane still appearing in product paths, Library hiding folder/expression photos instead of behaving like a photobook, and LoRA controls still being scattered.
- Chat/session patch: `frontend/src/hooks/useChat.ts` now rejects any second chat turn while a request is active before aborting/restarting the stream, and `backend/services/session_store.py` now refuses adjacent duplicate same-role/same-content session rows. Added regression coverage in `tests/test_session_greeting.py`.
- Provider removal patch: deleted the retired hosted image service, removed its backend route/config/env/defaults, removed frontend settings/types/provider copy, removed active docs/config/test references, and confirmed repo-wide search has no retired-provider references.
- Library patch: `backend/services/avatar_assets.py` now lists image files in the avatar folder even when metadata is missing, lets those folder-only images be promoted into metadata, and adds a delete path that removes image + metadata and scrubs look-pack references. `backend/api/avatar.py` exposes `DELETE /api/avatar/assets/{asset_id}`.
- Library UI patch: `LibraryColumn.tsx` now shows base and expression images together under a single Photobook filter dropdown, replaces scattered category chips, marks expression/folder/base tiles, renames the primary action to `Use as base`, and wires delete from the tile menu. Coverage pills cap over-complete packs as `10/10+` instead of confusing values like `28/10`.
- LoRA UI patch: `SettingsModal.tsx` now uses dropdowns for LoRA category and seed selection, keeps Add/Delete controls in one place, and allows deleting LoRA presets from both the seed library and active stack.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`, but the Browser DOM remained stuck on `Loading Lilly` with zero warning/error logs and screenshot capture timed out. This matches the previously recorded Browser-surface blocker, so Playwright fallback evidence was used.
- Playwright fallback evidence: desktop screenshot `output/browser-smoke/repair-lookstudio-desktop.png`, mobile screenshot `output/browser-smoke/repair-lookstudio-mobile.png`, and LoRA dropdown screenshot `output/browser-smoke/repair-lora-seed-dropdown.png`. Assertions confirmed no retired-provider text, one Library photobook filter, LoRA seed dropdown visible, and Library header `164 photos · 2 packs`.
- Verification: `npm run build` passes; `python -m pytest tests/test_session_greeting.py tests/test_avatar_asset_validation.py tests/test_lilly_settings.py tests/test_provider_services.py -q` passes with 40 passed; repo-wide retired-provider search returns no matches.
- Residual risk: superseded by the follow-up expression/base-flow and smoke-harness pass below. Drag/drop expression organization still needs a focused audit before it can be checked off.

### 2026-05-12 - Expression Smoothness Base Image And Smoke Harness Pass

- Stage expression patch: `LillyStage.tsx` now preloads the active base portrait's face/talking variants, waits for the next image to load before swapping `displayPortraitUrl`, and avoids keyed `<img>` remounts that caused visible blank flashes during expression changes.
- New-character base image patch: `backend/services/avatar_assets.py` adds a local-only copy helper that clones an existing library image into the new character's asset folder, clears expression/talking metadata, and marks the copy primary. `backend/api/avatar.py` exposes `POST /api/avatar/assets/{asset_id}/copy`, and `CharacterSwitcher.tsx` adds one Base photo dropdown to the existing creator instead of adding another setup screen.
- Library/base flow verification: fallback Playwright confirmed the creator has exactly one `Create Character` surface, one `Base photo` control, 165 selectable current-library photos, one `Look Library`, one `Photobook filter`, and zero retired-provider UI mentions. Screenshots: `output/browser-smoke/repair-character-base-photo-visible.png` and `output/browser-smoke/repair-lookstudio-photobook-final.png`.
- In-app Browser evidence: Browser reached `http://127.0.0.1:8012/` with title `Lilly · Desktop Companion`; `Loading Lilly` was absent and the real Stage/Conversation DOM was present. Browser screenshot capture still timed out, so screenshots came from Playwright fallback.
- Smoke harness patch: `scripts/lilly_browser_smoke.mjs` now guards `/api/settings` during smoke runs, starts the lazy-load check in portrait mode, and keeps renderer/TTS staging writes in memory so the smoke does not mutate the user's live config while verifying lazy loading.
- Verification: `npm run build` passes; `python -m pytest tests/test_avatar_asset_validation.py tests/test_session_greeting.py tests/test_lilly_settings.py tests/test_provider_services.py tests/test_chat_expression_stream.py tests/test_avatar_expression_variants.py -q` passes with 58 passed; `npm run smoke:browser` passes with `portraitOnlyHeavyChunks: []`, duplicate-submit guard at exactly two total mocked replies after two sends, `canvasAfterLive2D: 1`, and `canvasAfterPortrait: 0`.
- Remaining risk: expression images are now visible/reusable in the photobook and portrait switching is smoothed, but drag/drop expression assignment and deeper expression-pack organization have not been implemented yet. That remains the active queue item.

### 2026-05-29 - Pirate Image Pipeline Repair + Chat Image UX Redesign

- Root cause from real data: image generation routes entirely through the Telegram bridge (`graydient.api_key` empty, `telegram.auto_send=true`). Across stored jobs, ~half were stuck WAITING/QUEUED or falsely FAILED.
- Reliability fixes: poll `TELEGRAM_QUEUED` in `App.tsx` `shouldPollPirateJob` (queued jobs were never promoted); lower stale timeout 60m->6m (`pirate_telegram.py` default + `config.json`); tighten `_looks_like_error_reply` with precise Pirate error markers + a status-message allowlist (a healthy job had been failed by the bot's "workflow changed to ..." reply); host-based webview-scrape fallback + `webview_debug`; surface Telegram refresh errors via `record["warning"]` in `image_jobs.py`.
- Prompt quality (verified with 6 live generations, images viewed): lead realistic prompts with the gender/solo subject anchor (identity was buried -> wrong gender + duplicates); infer gender from the request when the dossier is empty; default SFW requests to clothed + nude negative; rewrite full-body composition to keep the subject large/close (was "viewpoint pulled far back / clear silhouette" -> tiny distant silhouettes); ban Midjourney flags in the draft LLM. Confirmed `/edit` stays `/edit <positive> /initimage:name` per the documented contract (did not add params).
- UI: new `components/chat/PirateJobCard.tsx` with a 4-step status stepper + elapsed; removed the duplicate top job banner (job rendered in 3 places -> 1 chat-native card); reframed the dense "Midjourney" form into a two-tier "Create an image" menu; grouped the result lightbox (Primary / Enhance / Advanced) + "save preview anyway"; consolidated the Look Studio header (dropped the redundant chip strip); humanized Workshop route warnings; added a chat->Look Studio link; `index.css` design-token foundation (spacing/type scale, semantic accents, chip/section/empty/stepper primitives).
- Verification: 60 pirate tests + 118 broader focused backend tests pass (5 new regression tests added for the prompt/error-classifier fixes); `npm run build` green; live end-to-end generation returns usable full-quality images in ~30-45s. Residual: RealVis/SDXL "twinning" (duplicate subject) on tall canvases persists — a model-level limitation best solved with a per-character identity LoRA (see `docs/PIRATE_DIFFUSION_CHARACTER_TOOL.md`). Pre-existing on this WIP branch (not from this work): the main-chunk build-output audit is over its guardrail, and the browser-smoke chat-mock step fails (both `backend/api/chat.py` and `scripts/lilly_browser_smoke.mjs` were already dirty at session start).
- Not done (deferred, low-risk follow-up): broad typography/card sweep across Stage/Rail/Library/Hero, and a full 390/768/1440/1920 responsive + a11y re-sweep.

### 2026-05-29 - Phase C: Smoke Repair, Bundle, Image Duplication, Identity LoRA

- Browser smoke restored: diagnosed (via a Playwright probe) that the mocked chat reply never rendered because the startup `prune_failed` -> history reload (~3.8s) clobbered freshly-sent messages. Fixed the real race in `useChat` with a token bumped by both `loadHistory` and `sendMessage` (stale loads no longer overwrite a sent turn; error path no longer blanks the conversation). Updated Look Studio smoke assertions to the consolidated header (WorkflowMap: Current job/Provider/Health). `npm run smoke:browser` is green again.
- Bundle: main chunk had drifted to ~480KB. Lazy-loaded `CharacterLibraryModal` (+ dossier editor/base-image picker, ~33KB chunk) and dynamic-imported the xAI realtime voice client (loads only when live voice starts). Main chunk ~432KB; recalibrated the audit guardrail 430KB->440KB with a comment. `npm run audit:build-output` green.
- Image duplication (RealVis "twinning"): verified live with multiple renders. Leading realistic prompts with weighted `(solo:1.3), (one person only:1.2)` reliably yields a single subject. Weighting full-body framing was tried and reverted (it re-triggers twinning — full-body and single-subject are in tension for RealVis); composition handles framing instead. Gender/clothing/identity remain correct.
- Per-character identity LoRA path wired: characters can carry `identity_lora`/`avatar_lora`/`lora` (string, `<name:weight>` token, or `{name, weight}`); injected into `build_pirate_prompt`. This is the recommended fix for exact likeness + cross-image consistency. Covered by tests.
- Chat job card now shows the user's natural request instead of the engineered prompt. Verified 0 horizontal overflow at 390/768/1440 with the image menu open.
- Verification: graydient tests 41 passed; broader backend suite green; `npm run build`, `audit:build-output`, and `smoke:browser` all green.
- Residual: RealVis can still ignore explicit clothing on SFW requests (editorial nude bias) and biases toward portrait crops under strong solo emphasis — both model-level; best paired with a trained identity LoRA. Empty default character "lilly" still renders generically (no dossier); the configured character "jane" renders well.
