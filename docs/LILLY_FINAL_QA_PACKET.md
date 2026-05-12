# Lilly Companion Final QA Packet

Date: 2026-05-12

Scope: Lilly Companion workbench polish pass in `C:\Users\timse\Desktop\LillyCompanion`.

This packet consolidates the final proof trail for the current polish pass. The active checklist and detailed execution log remain in `docs/LILLY_WORKBENCH_POLISH_PLAN.md`.

## Current State

- Integrated app URL: `http://127.0.0.1:8012`.
- Launcher: `scripts/start_lilly_companion.ps1`.
- Active checklist: `docs/LILLY_WORKBENCH_POLISH_PLAN.md`.
- Recovery runbook: `docs/LILLY_RECOVERY_RUNBOOK.md`.
- Historical tracker: `docs/LILLY_COMPANION_TRACKER.md`.
- Current smoke screenshot: `output/browser-smoke/latest.png`.

The worktree is intentionally dirty from the active polish pass. Do not use branch name alone as scope; route by this repo root and the active checklist.

## Completed Checklist

All P0, P1, P2, and P3 items are complete except this final QA item until this packet is logged and verified.

Major areas covered:

- Look Studio density, workflow clarity, provider clarity, buttons, settings, repair, library, and hero preview.
- Rail, Chat, Stage, Memory, Voice, and Advanced surfaces.
- Accessibility, responsive layout, console/network checks, and generated-artifact hygiene.
- Provider switching, image generation failure recovery, look-pack repair, chat stream recovery, voice recovery, memory recovery, Windows launch recovery, and concurrency.
- Component ownership map, render churn, library scale, lazy-load, build output, smoke harness, README accuracy, tracker cleanup, and recovery runbook.

## Evidence Artifacts

Use these as the current high-signal proof points:

| Artifact | Purpose |
| --- | --- |
| `output/browser-smoke/latest.png` | Latest smoke screenshot from `npm run smoke:browser`. |
| `output/browser-smoke/windows-launch-browser.png` | Windows launch recovery browser proof. |
| `output/browser-smoke/memory-recovery-browser-memory.png` | Browser proof for memory recovery surface. |
| `output/browser-smoke/memory-recovery-desktop.png` | Desktop memory recovery screenshot. |
| `output/browser-smoke/memory-recovery-mobile390.png` | Mobile memory recovery screenshot. |
| `output/browser-smoke/chat-stream-recovery-failure-desktop-focused.png` | Chat recovery proof for failed stream state. |
| `output/browser-smoke/voice-recovery-realtime-failure-desktop.png` | Voice recovery proof for realtime failure state. |
| `output/browser-smoke/look-pack-repair-menu-desktop.png` | Look-pack repair menu proof. |
| `output/browser-smoke/look-pack-repair-menu-mobile.png` | Mobile look-pack repair menu proof. |

The full screenshot trail is under `output/browser-smoke/`. Existing tracked smoke output may be updated by verification runs.

## Command Matrix

Latest required verification stack:

| Check | Command | Expected |
| --- | --- | --- |
| Health | `Invoke-RestMethod http://127.0.0.1:8012/api/health` | `{"status":"ok","app":"lilly-companion"}` |
| Frontend build | `cd frontend; npm run build` | Pass, no Vite chunk-size warning. |
| Build output audit | `cd frontend; npm run audit:build-output` | Pass; one initial script, no main static imports, one chunk per heavy renderer family. |
| Browser smoke | `cd frontend; npm run smoke:browser` | Pass; first screen visible, not stuck on `Loading Lilly`, provider staged to `deepseek`, no portrait-only heavy chunks. |
| Provider/avatar/memory backend focus | `python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py tests/test_supermemory_client.py tests/test_lilly_profile_reset.py -q` | Pass; last run reported 108 passed. |
| Docs whitespace | `git diff --check -- README.md frontend/README.md docs/LILLY_COMPANION_TRACKER.md docs/LILLY_RECOVERY_RUNBOOK.md docs/LILLY_FINAL_QA_PACKET.md docs/LILLY_WORKBENCH_POLISH_PLAN.md` | No whitespace errors; CRLF normalization warnings are expected on this Windows worktree. |

Smoke summary values to preserve:

- `firstScreen.stageVisible: true`
- `firstScreen.conversationVisible: true`
- `firstScreen.loadingVisible: false`
- `lazyLoad.portraitOnlyHeavyChunks: []`
- `providers.stagedLlmProvider: "deepseek"`
- `renderer.canvasAfterLive2D: 1`
- `renderer.canvasAfterPortrait: 0`

## Known Residual Risk

- In-app Browser sometimes snapshots `Loading Lilly` while the maintained Playwright smoke reaches the real app. Treat a future Browser-only stall as a verification-surface issue unless `npm run smoke:browser` also fails.
- The worktree contains many intentional WIP changes. Do not revert unrelated files. Review with `git diff --stat` and the polish plan before staging or committing.
- The historical tracker and handoffs contain older claims by design. Start from README, the polish plan, this QA packet, and the recovery runbook instead.
- External providers can still fail or refuse prompts. The current product path is to surface actionable recovery text and keep chat/local memory usable, not to guarantee provider availability.
- Supermemory is remote and may be temporarily unavailable. MemPalace local export and local memory should remain recoverable separately.

## Next Recommended Item

Do not add new product surfaces immediately. The next high-value move is a commit-readiness review:

1. Review `git diff --stat` and split the work into coherent commits if needed.
2. Re-run the command matrix above.
3. Stage only intentional product/docs/test changes.
4. Leave generated screenshots unstaged unless the current smoke evidence is intentionally part of the commit.

If more polish is requested after this packet, start with a targeted bug found by browser proof rather than a broad redesign.
