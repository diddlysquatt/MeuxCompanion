from __future__ import annotations

from fastapi import APIRouter, HTTPException

from backend.services.realtime_voice import create_xai_ephemeral_token, realtime_voice_status


router = APIRouter()


@router.get("/api/voice/realtime/status")
def get_realtime_voice_status():
    return realtime_voice_status()


@router.post("/api/voice/realtime/xai/session")
def create_xai_realtime_session():
    try:
        return create_xai_ephemeral_token()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"xAI realtime session failed: {exc}") from exc

