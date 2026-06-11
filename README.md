# Lilly Companion

Lilly Companion is a local-first desktop companion workbench with a FastAPI backend, a React/Vite frontend, text and voice chat, persistent local memory, Look Studio image workflows, Live2D/VRM stage support, and provider configuration for local or cloud models.

The current integrated app URL is:

```text
http://127.0.0.1:8012
```

## Quick Start On Windows

Use the repo launcher when you want the normal desktop app:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_lilly_companion.ps1
```

The launcher:

- rebuilds `frontend/dist` when frontend source files are newer than the build
- restarts a stale backend when backend Python files changed after the running process started
- starts `python -m uvicorn main_app:app --host 127.0.0.1 --port 8012`
- writes logs under `runtime-logs/`
- opens `http://127.0.0.1:8012`
- launches helper processes hidden to avoid extra console windows

## Manual Setup

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

cd frontend
npm install
npm run build
cd ..
```

Manual integrated run:

```powershell
python -m uvicorn main_app:app --host 127.0.0.1 --port 8012
```

Then open `http://127.0.0.1:8012`.

## Frontend Development

The Vite dev server is useful for frontend-only iteration:

```powershell
cd frontend
npm run dev
```

The dev server proxies `/api` and `/static` to `http://localhost:8000`, so use it only when a backend is also running on that port or adjust `frontend/vite.config.ts`. The normal integrated app path remains `http://127.0.0.1:8012`.

## Verification Commands

Run these from the repo root unless a command changes directory:

```powershell
cd frontend
npm run build
npm run audit:build-output
npm run smoke:browser
cd ..
```

Focused backend suites used during the current polish pass:

```powershell
python -m pytest tests/test_lilly_settings.py tests/test_provider_services.py tests/test_llm_routing.py tests/test_openclaw_gateway_prompt.py -q
python -m pytest tests/test_avatar_asset_validation.py tests/test_avatar_expression_variants.py tests/test_avatar_outfits.py tests/test_wardrobe_actions.py -q
python -m pytest tests/test_chat_expression_stream.py tests/test_tts_api.py tests/test_supermemory_client.py -q
```

`npm run smoke:browser` writes visual evidence to:

```text
output/browser-smoke/latest.png
```

The smoke currently verifies:

- first meaningful screen: Lilly title, Stage visible, Conversation visible, not stuck on `Loading Lilly`
- chat streaming with mocked SSE
- duplicate-submit guard
- Look Studio opening and saved look-pack controls
- generated TTS provider preview
- LLM provider staging through the current `Model & Provider` drawer
- portrait-only lazy-load guard for Live2D/VRM/Pixi/Cubism/Three chunks
- Live2D canvas creation and cleanup after returning to Portrait
- expected warning handling for known headless WebGL/GPU noise and aborted voice-list requests

`npm run audit:build-output` verifies the built frontend:

- initial `dist/index.html` script tags do not eagerly load renderer runtimes
- the main bundle stays under the current guardrail
- heavy renderer/vendor chunks are not statically imported by the main chunk
- Pixi, Cubism, Three, VRM, GLTF, and display vendor families are not duplicated
- chunks stay under the configured Vite warning threshold

## Provider Setup

Provider settings are owned by the in-app rail and Look Studio settings. Keys are stored locally in `config.json` and masked in UI/debug output.

LLM providers are configured in the rail under `Companion -> Model & Provider`. The current OpenClaw guard is intentional: OpenClaw should intercept chat only when `llm.provider == "openclaw"`.

Generated TTS providers are configured in the rail under `Voice -> Generated TTS Provider`.

Image generation is routed through Pirate Diffusion / Graydient. Look Studio settings manage the Graydient token, Telegram bridge, and Pirate concept/LoRA-style prompt helpers. Legacy FAL and RunPod image routes are not part of the active app path. Secrets should remain masked and should not be copied into docs, screenshots, or logs.

Memory integrations are exposed under the Memory rail. Supermemory and MemPalace are separate integrations and should not be collapsed into chat, voice, or provider setup.

## Recovery

Use the focused recovery runbook for stuck launch, broken image assets, failed provider config, memory sync, and backend recovery:

```text
docs/LILLY_RECOVERY_RUNBOOK.md
```

## Project Map

```text
backend/
  api/                  FastAPI routes for chat, config, avatar, memory, voice, characters
  services/             provider routing, memory, config, avatar assets, session state
frontend/
  src/App.tsx           app shell and cross-surface orchestration
  src/components/       Stage, Chat, Rail, Look Studio, Voice, Memory UI
  src/hooks/            chat, voice, audio queue, Live2D, VRM hooks
scripts/
  start_lilly_companion.ps1
  lilly_browser_smoke.mjs
  lilly_build_output_audit.mjs
docs/
  LILLY_WORKBENCH_POLISH_PLAN.md
  LILLY_COMPANION_TRACKER.md
  LILLY_RECOVERY_RUNBOOK.md
  LILLY_FINAL_QA_PACKET.md
```

## Assets And Models

Live2D model folders go under:

```text
models/live2d/
```

VRM model files go under:

```text
models/vrm/
```

Generated avatar assets and Look Studio metadata are served by the backend and scoped by character.

## Runtime Data

Local runtime data lives under `data/`, `config.json`, `characters/`, and generated asset folders. Treat these as user/workbench state. Do not delete or reset them during polish work unless the user explicitly asks.

## Active Polish Plan

The active execution checklist is:

```text
docs/LILLY_WORKBENCH_POLISH_PLAN.md
```

Use that file as the source of truth for polish queue order, verification evidence, and remaining risk.
