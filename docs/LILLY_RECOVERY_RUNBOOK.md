# Lilly Companion Recovery Runbook

Last updated: 2026-05-12

Use this when Lilly Companion is reachable but a workflow is stuck, or when the launcher, providers, images, or memory integrations need a focused recovery pass. This is an operator runbook, not a new product surface.

Source-of-truth order:

1. `docs/LILLY_WORKBENCH_POLISH_PLAN.md` for the active queue and evidence.
2. `README.md` for current launch and verification commands.
3. This runbook for recovery steps.
4. `docs/LILLY_COMPANION_TRACKER.md` and `HANDOFF_GPT5*.md` only for historical context.

## Ground Rules

- Do not delete `config.json`, `data/`, `characters/`, generated avatar assets, or memory files unless the user explicitly asks.
- Do not paste provider keys into docs, screenshots, logs, or chat. Use the in-app masked settings and sanitized config copy.
- Prefer the in-app recovery controls first. Edit JSON or metadata by hand only after backing up the file and proving the UI path cannot recover it.
- Keep OpenClaw routing guarded: OpenClaw should intercept chat only when `llm.provider == "openclaw"`.
- Keep Supermemory and MemPalace separate. Supermemory is remote recall/profile; MemPalace is local export/archive.

## Fast Health Check

From the repo root:

```powershell
Invoke-RestMethod http://127.0.0.1:8012/api/health
```

Expected result: `status` is `ok`.

If the health check fails, use the Windows launcher instead of starting random duplicate servers:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_lilly_companion.ps1
```

The launcher rebuilds stale frontend assets, stops a stale backend when backend Python files are newer than the running process, starts `uvicorn` on port `8012`, writes logs under `runtime-logs/`, and opens `http://127.0.0.1:8012`.

Useful log check:

```powershell
Get-ChildItem .\runtime-logs -Filter "uvicorn-8012-*.err.log" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1 |
  Get-Content -Tail 120
```

Port owner check:

```powershell
$listener = Get-NetTCPConnection -LocalPort 8012 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
$listener
if ($listener) { Get-Process -Id $listener.OwningProcess }
```

## Stuck At Loading Lilly

First separate a real product load problem from a browser timing problem:

```powershell
cd frontend
npm run smoke:browser
cd ..
```

The smoke should report:

- `firstScreen.stageVisible: true`
- `firstScreen.conversationVisible: true`
- `firstScreen.loadingVisible: false`

If smoke passes but the in-app Browser briefly snapshots `Loading Lilly`, retry the Browser check after the first load. If smoke fails, inspect the newest `runtime-logs/uvicorn-8012-*.err.log`, then run:

```powershell
cd frontend
npm run build
npm run audit:build-output
cd ..
```

Likely causes:

- backend did not become healthy on `8012`
- stale `frontend/dist` after frontend changes
- a startup API such as characters, settings, avatar assets, outfits, memory profile, or state is failing
- a stale backend process is serving old code

Recovery order:

1. Run `scripts/start_lilly_companion.ps1`.
2. Re-run `npm run smoke:browser`.
3. If still stuck, inspect Browser console/network logs plus `runtime-logs`.
4. Patch only the failing init path so optional surfaces cannot block the whole shell.

## Broken Images And Look Packs

Use Look Studio first:

1. Open `Look Studio`.
2. Open `Settings`.
3. Use `Open Repair` or scroll to `Avatar Health`.
4. Use the existing Hide, Restore, Retry, and pack completion controls.

Known backend failure reasons from `backend/api/avatar.py`:

- `missing_provider_key`: open Look Studio Settings -> Pirate / Graydient token and paste the Graydient API token, or use the Telegram bridge path.
- `invalid_provider_endpoint`: check the image endpoint format. Current Look Studio presets should use `graydient:render` or `graydient:skill`.
- `unsupported_provider`: choose a supported Pirate / Graydient endpoint.
- `missing_source_image`: pick a repaired library image with a saved source URL, or generate a fresh base portrait before editing.
- `no_image_returned`: retry with a simpler prompt or switch provider endpoints.
- `image_validation_failed`: open Repair. The broken image should be hidden for review instead of becoming active.
- `provider_request_failed`: check provider status and retry; if repeated, switch to another configured endpoint.
- `image_download_failed`: retry once, then check provider availability.

Focused verification:

```powershell
python -m pytest tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py -q
cd frontend
npm run smoke:browser
cd ..
```

## Failed Provider Config

Provider ownership:

- LLM: Rail -> Companion -> Model & Provider.
- Generated TTS: Rail -> Voice -> Generated TTS Provider.
- Live voice: Rail -> Voice -> Live Voice.
- Image generation: Look Studio -> Settings -> Image Provider and Provider tokens.
- Pirate / Graydient and debug provider health: Look Studio Settings and Rail -> Advanced.

Use `Copy Config JSON` only from the Advanced rail. It is intended to copy a sanitized config with provider keys masked.

Backend masking owners:

- `backend/services/config.py::mask_config`
- `backend/api/config.py`
- `frontend/src/components/LillyControlRail.tsx::copyConfigJson`

Focused verification:

```powershell
python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q
cd frontend
npm run smoke:browser
cd ..
```

If DeepSeek or another provider appears configured but chat routes through OpenClaw, inspect `config.json` and any OpenClaw WSL config separately. The app-side guard belongs in chat/OpenClaw routing, not in a UI-only workaround.

## Missing Memory Sync

Start in the Memory rail:

1. Check the Profile, Relationship, Journal, and Recall views.
2. Check `Archive Sync`.
3. Use `Sync MemPalace Archive` when local export is enabled.
4. Check Advanced -> Provider Health -> Memory for a compact status signal.

API checks:

```powershell
Invoke-RestMethod "http://127.0.0.1:8012/api/memory/profile?character_id=lilly"
Invoke-RestMethod -Method Post "http://127.0.0.1:8012/api/memory/lilly/mempalace/export"
```

Expected local MemPalace export path pattern:

```text
data/users/default-user/memories/lilly/mempalace_export.md
```

Supermemory settings can come from environment variables, `config.json`, or the OpenClaw WSL environment file. Never print the key. Supermemory errors should be redacted by `backend/services/supermemory_client.py::format_supermemory_error`.

Focused verification:

```powershell
python -m pytest tests/test_supermemory_client.py tests/test_lilly_profile_reset.py -q
```

If remote Supermemory is temporarily unavailable, local chat/session/state and MemPalace export should still remain usable. Treat remote capture failures as diagnostics, not a reason to block chat.

## Stuck Backend Or Stale Built Assets

Use the launcher first:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_lilly_companion.ps1
```

If the launcher reports a failure, inspect the newest frontend or uvicorn logs under `runtime-logs/`.

Manual recovery:

```powershell
cd frontend
npm run build
cd ..
python -m uvicorn main_app:app --host 127.0.0.1 --port 8012
```

If port `8012` is occupied by a stale Lilly process, identify it before stopping it:

```powershell
$listener = Get-NetTCPConnection -LocalPort 8012 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) { Get-Process -Id $listener.OwningProcess }
```

Only stop the process after confirming it is the Lilly backend.

## Final Verification Stack

Use this stack after any recovery patch:

```powershell
cd frontend
npm run build
npm run audit:build-output
npm run smoke:browser
cd ..
```

Then add focused backend tests based on the surface touched:

```powershell
python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q
python -m pytest tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py -q
python -m pytest tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_supermemory_client.py tests/test_lilly_profile_reset.py -q
```

Record the evidence in `docs/LILLY_WORKBENCH_POLISH_PLAN.md` before checking off any polish item.
