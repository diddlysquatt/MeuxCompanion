from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from backend.services.realtime_voice import (
    create_xai_ephemeral_token,
    persist_realtime_voice_transcript,
    realtime_voice_status,
)


router = APIRouter()


class RealtimeVoiceSessionRequest(BaseModel):
    character_id: str = "lilly"


class RealtimeTranscriptMessage(BaseModel):
    role: str
    text: str


class RealtimeTranscriptPersistRequest(BaseModel):
    character_id: str = "lilly"
    messages: list[RealtimeTranscriptMessage] = []


@router.get("/api/voice/realtime/status")
def get_realtime_voice_status():
    return realtime_voice_status()


@router.post("/api/voice/realtime/xai/session")
def create_xai_realtime_session(body: RealtimeVoiceSessionRequest | None = None):
    try:
        request_body = body or RealtimeVoiceSessionRequest()
        return create_xai_ephemeral_token(character_id=request_body.character_id or "lilly")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"xAI realtime session failed: {exc}") from exc


@router.post("/api/voice/realtime/transcript")
def persist_xai_realtime_transcript(body: RealtimeTranscriptPersistRequest):
    try:
        messages = [
            message.model_dump() if hasattr(message, "model_dump") else message.dict()
            for message in body.messages
        ]
        return persist_realtime_voice_transcript(character_id=body.character_id or "lilly", messages=messages)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Realtime transcript save failed: {exc}") from exc
