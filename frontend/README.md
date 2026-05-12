# Lilly Companion Frontend

React 19 + Vite + TypeScript frontend for Lilly Companion.

## Scripts

```powershell
npm run dev
npm run build
npm run audit:build-output
npm run smoke:browser
```

- `npm run dev` starts the Vite dev server. The dev proxy sends `/api` and `/static` to `http://localhost:8000`.
- `npm run build` type-checks and builds `frontend/dist`.
- `npm run audit:build-output` inspects the built `dist` output for eager heavy renderer/runtime imports, duplicated vendor chunks, and oversize chunks.
- `npm run smoke:browser` runs the Playwright smoke harness against `http://127.0.0.1:8012` by default.

## Normal App URL

The integrated local app is served by the backend at:

```text
http://127.0.0.1:8012
```

From the repo root, use:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_lilly_companion.ps1
```

## Smoke Output

The smoke harness writes its screenshot to:

```text
output/browser-smoke/latest.png
```

It covers the first meaningful screen, chat streaming, duplicate-submit guard, Look Studio opening, generated TTS preview, LLM provider staging, portrait-only lazy-load checks, and Live2D-to-Portrait renderer cleanup.

## Related Docs

- `../README.md` for integrated app setup and provider ownership.
- `../docs/LILLY_RECOVERY_RUNBOOK.md` for stuck launch, broken image, provider, memory, and backend recovery.
