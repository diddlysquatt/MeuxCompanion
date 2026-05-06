from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel
from typing import Optional

from backend.services.avatar_assets import delete_avatar_assets_for_character, list_avatar_assets
from backend.services.character import (
    activate_character,
    create_character,
    create_config_character,
    delete_config_character,
    list_all_models,
    list_characters,
    load_character,
    set_character_live2d_model,
)
from backend.services.memory_store import delete_memory_store
from backend.services.session_store import delete_session_records
from backend.services.shadow_memory import delete_shadow_memory
from backend.services.supermemory_client import reset_supermemory_container

router = APIRouter()


@router.get("/api/characters")
def get_characters():
    characters = list_characters()
    for character in characters:
        try:
            assets = list_avatar_assets(character_id=character["id"])
            preview = next(
                (
                    asset
                    for asset in assets
                    if not asset.get("expression_variant_of")
                    and asset.get("image_usable", True)
                    and not asset.get("hidden")
                ),
                None,
            )
            if preview:
                character["preview_asset_id"] = preview.get("id")
                character["preview_asset_url"] = preview.get("local_url")
                character["preview_asset_status"] = preview.get("image_status")
        except Exception:
            character["preview_asset_status"] = "unavailable"
    return characters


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


class UpdateLive2DModelRequest(BaseModel):
    live2d_model: str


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


@router.post("/api/characters/{character_id}/live2d-model")
def update_character_live2d_model_endpoint(character_id: str, body: UpdateLive2DModelRequest):
    try:
        character = set_character_live2d_model(character_id, body.live2d_model)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "id": character["id"],
        "name": character["name"],
        "live2d_model": character["live2d_model"],
        "voice": character["voice"],
        "default_emotion": character["default_emotion"],
        "source_type": character["source_type"],
    }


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
    cleanup = {
        "avatar_assets": delete_avatar_assets_for_character(character_id),
        "local_memory": delete_memory_store(character_id),
        "sessions": delete_session_records(character_id),
        "shadow_memory": delete_shadow_memory(character_id),
        "supermemory": None,
    }
    try:
        cleanup["supermemory"] = reset_supermemory_container(character_id=character_id)
    except Exception as exc:
        cleanup["supermemory"] = {"error": str(exc)}
    return {"ok": True, "deleted_character": character_id, "cleanup": cleanup}
