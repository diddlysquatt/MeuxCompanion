from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.avatar_assets import (
    edit_avatar_asset,
    generate_base_avatar,
    list_avatar_assets,
    update_avatar_asset_meta,
)

router = APIRouter()


class GenerateAvatarRequest(BaseModel):
    prompt: str = Field(min_length=3)
    reference_image_urls: list[str] | None = None
    tags: list[str] | None = None
    aspect_ratio: str = "3:4"


class EditAvatarRequest(BaseModel):
    prompt: str = Field(min_length=3)
    asset_id: str
    tags: list[str] | None = None
    model_id: str | None = None


class AvatarMetaUpdateRequest(BaseModel):
    asset_id: str
    category: str | None = None
    is_primary: bool | None = None


@router.get("/api/avatar/assets")
def get_avatar_assets():
    return {"assets": list_avatar_assets()}


@router.post("/api/avatar/generate-base")
def generate_avatar_base(body: GenerateAvatarRequest):
    try:
        asset = generate_base_avatar(
            prompt=body.prompt,
            reference_image_urls=body.reference_image_urls,
            tags=body.tags,
            aspect_ratio=body.aspect_ratio,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/edit")
def edit_avatar(body: EditAvatarRequest):
    try:
        asset = edit_avatar_asset(
            prompt=body.prompt,
            asset_id=body.asset_id,
            tags=body.tags,
            model_id=body.model_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/meta")
def update_avatar_meta(body: AvatarMetaUpdateRequest):
    try:
        asset = update_avatar_asset_meta(
            body.asset_id,
            category=body.category,
            is_primary=body.is_primary,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}
