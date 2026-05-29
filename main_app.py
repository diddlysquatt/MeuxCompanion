import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

from backend.api.chat import router as chat_router
from backend.api.tts import router as tts_router
from backend.api.characters import router as characters_router
from backend.api.expressions import router as expressions_router
from backend.api.config import router as config_router
from backend.api.memory import router as memory_router
from backend.api.avatar import router as avatar_router
from backend.api.conversations import router as conversations_router
from backend.api.image_jobs import router as image_jobs_router
from backend.api.voice import router as voice_router

app = FastAPI(title="Lilly Desktop Companion")

# CORS for dev mode (React on port 5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# API routes
app.include_router(chat_router)
app.include_router(tts_router)
app.include_router(characters_router)
app.include_router(expressions_router)
app.include_router(config_router)
app.include_router(memory_router)
app.include_router(avatar_router)
app.include_router(conversations_router)
app.include_router(image_jobs_router)
app.include_router(voice_router)


@app.get("/api/health")
async def health_check():
    return {"status": "ok", "app": "lilly-companion"}

# Serve Live2D models as static files
models_dir = Path(__file__).parent / "models" / "live2d"
if models_dir.exists():
    app.mount("/static/live2d", StaticFiles(directory=str(models_dir)), name="live2d")

# Serve VRM models as static files
vrm_dir = Path(__file__).parent / "models" / "vrm"
if vrm_dir.exists():
    app.mount("/static/vrm", StaticFiles(directory=str(vrm_dir)), name="vrm")

# Serve built frontend in production
frontend_dist = Path(__file__).parent / "frontend" / "dist"
generated_avatar_dir = Path(__file__).parent / "data" / "avatar_assets"
generated_avatar_dir.mkdir(parents=True, exist_ok=True)
app.mount("/generated/avatar", StaticFiles(directory=str(generated_avatar_dir)), name="generated-avatar")
pirate_result_dir = Path(__file__).parent / "data" / "pirate_results" / "assets"
pirate_result_dir.mkdir(parents=True, exist_ok=True)
app.mount("/generated/pirate", StaticFiles(directory=str(pirate_result_dir)), name="generated-pirate")

if frontend_dist.exists():
    def _frontend_file_response(path: Path, *, html: bool = False) -> FileResponse:
        headers = {
            # The app is usually run locally while rebuilding Vite assets. Revalidate
            # every shell/asset request so stale hashed chunks do not 404 after a rebuild.
            "Cache-Control": "no-cache, max-age=0, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0",
        }
        if html:
            headers["Cache-Control"] = "no-store, max-age=0"
        return FileResponse(path, headers=headers)

    @app.get("/assets/{asset_path:path}")
    async def serve_frontend_asset(asset_path: str):
        file_path = frontend_dist / "assets" / asset_path
        if not file_path.exists() or not file_path.is_file():
            raise HTTPException(status_code=404, detail="Asset not found")
        return _frontend_file_response(file_path)

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found")
        file_path = frontend_dist / full_path
        if file_path.exists() and file_path.is_file():
            return _frontend_file_response(file_path, html=file_path.name == "index.html")
        return _frontend_file_response(frontend_dist / "index.html", html=True)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
