from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel
from typing import Optional

from backend.services.character import (
    activate_character,
    create_character,
    create_config_character,
    delete_config_character,
    list_all_models,
    list_characters,
    load_character,
)

router = APIRouter()


@router.get("/api/characters")
def get_characters():
    return list_characters()


@router.get("/api/characters/{character_id}")
def get_character(character_id: str):
    character = load_character(character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    return {
        "id": character["id"],
        "name": character["name"],
        "live2d_model": character["live2d_model"],
        "voice": character["voice"],
        "default_emotion": character["default_emotion"],
    }


@router.get("/api/models")
def get_models():
    return list_all_models()


class CreateCharacterRequest(BaseModel):
    name: str
    personality: str
    model_id: str = "haru"
    voice: str = "jp_001"
    user_name: str
    user_about: str
    vibe: Optional[str] = None
    relationship_style: Optional[str] = None
    speech_style: Optional[str] = None


class CreateConfigCharacterRequest(BaseModel):
    name: str
    tone_blurb: str
    seed_identity_text: str
    avatar_prompt: Optional[str] = None
    live2d_model: str = "haru"
    voice: str = "alloy"
    default_emotion: str = "neutral"


class DeleteCharacterRequest(BaseModel):
    confirm: bool = False


@router.post("/api/characters/create")
def create_new_character(body: CreateCharacterRequest):
    char_id = create_character(
        name=body.name,
        personality=body.personality,
        model_id=body.model_id,
        voice=body.voice,
        user_name=body.user_name,
        user_about=body.user_about,
        vibe=body.vibe,
        relationship_style=body.relationship_style,
        speech_style=body.speech_style,
    )
    return {"id": char_id}


@router.post("/api/characters")
def create_config_character_endpoint(body: CreateConfigCharacterRequest):
    character = create_config_character(
        name=body.name,
        tone_blurb=body.tone_blurb,
        seed_identity_text=body.seed_identity_text,
        avatar_prompt=body.avatar_prompt or "",
        live2d_model=body.live2d_model,
        voice=body.voice,
        default_emotion=body.default_emotion,
    )
    return {
        "id": character["id"],
        "name": character["name"],
        "live2d_model": character["live2d_model"],
        "voice": character["voice"],
        "default_emotion": character["default_emotion"],
        "source_type": character["source_type"],
    }


@router.post("/api/characters/{character_id}/activate")
def activate_character_endpoint(character_id: str):
    try:
        activate_character(character_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"ok": True, "active_character": character_id}


@router.delete("/api/characters/{character_id}")
def delete_character_endpoint(
    character_id: str,
    body: DeleteCharacterRequest = Body(default=DeleteCharacterRequest()),
):
    if not body.confirm:
        raise HTTPException(status_code=400, detail="Confirmation required")
    if character_id == "lilly":
        raise HTTPException(status_code=400, detail="Cannot delete built-in Lilly character")
    if not delete_config_character(character_id):
        raise HTTPException(status_code=404, detail="Character not found or not deletable")
    return {"ok": True, "deleted_character": character_id}
