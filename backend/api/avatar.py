from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.avatar_assets import (
    delete_avatar_outfit,
    edit_avatar_asset,
    generate_base_avatar,
    generate_expression_pack,
    generate_expression_variant,
    list_avatar_assets,
    list_portrait_expression_presets,
    list_avatar_outfits,
    resolve_missing_look_pack_jobs,
    save_avatar_outfit,
    update_avatar_asset_meta,
)

router = APIRouter()


class GenerateAvatarRequest(BaseModel):
    prompt: str = Field(min_length=3)
    reference_image_urls: list[str] | None = None
    tags: list[str] | None = None
    aspect_ratio: str = "3:4"
    character_id: str = "lilly"
    slot: str | None = None
    nsfw: bool = False


class EditAvatarRequest(BaseModel):
    prompt: str = Field(min_length=3)
    asset_id: str
    tags: list[str] | None = None
    model_id: str | None = None
    character_id: str | None = None
    slot: str | None = None
    nsfw: bool = False


class AvatarMetaUpdateRequest(BaseModel):
    asset_id: str
    character_id: str | None = None
    category: str | None = None
    is_primary: bool | None = None
    slot: str | None = None
    expression_key: str | None = None
    expression_variant_of: str | None = None
    talk_variant: bool | None = None
    hidden: bool | None = None


class SaveOutfitRequest(BaseModel):
    name: str = Field(min_length=1)
    character_id: str = "lilly"
    tags: list[str] | None = None
    slots: dict[str, str | None] | None = None
    outfit_id: str | None = None
    expression_base_asset_id: str | None = None
    expression_variants: dict[str, str] | None = None
    talk_variants: dict[str, str] | None = None


class DeleteOutfitRequest(BaseModel):
    character_id: str | None = None


class GenerateExpressionVariantRequest(BaseModel):
    base_asset_id: str
    character_id: str = "lilly"
    expression_key: str
    talk_variant: bool = False
    nsfw: bool = False
    prompt_suffix: str | None = None


class GenerateExpressionPackRequest(BaseModel):
    base_asset_id: str
    character_id: str = "lilly"
    expression_keys: list[str] | None = None
    include_talk_variants: bool = False
    nsfw: bool = False
    prompt_suffix: str | None = None


class MissingLookPackRequest(BaseModel):
    base_asset_id: str
    character_id: str = "lilly"
    expression_variants: dict[str, str] | None = None
    talk_variants: dict[str, str] | None = None
    required_expressions: list[str] | None = None


@router.get("/api/avatar/assets")
def get_avatar_assets(character_id: str = "lilly"):
    return {"assets": list_avatar_assets(character_id=character_id)}


@router.get("/api/avatar/outfits")
def get_avatar_outfits(character_id: str = "lilly"):
    return {"outfits": list_avatar_outfits(character_id=character_id)}


@router.get("/api/avatar/expressions/library")
def get_expression_library():
    return {"expressions": list_portrait_expression_presets()}


@router.post("/api/avatar/look-pack/missing")
def get_missing_look_pack_jobs(body: MissingLookPackRequest):
    try:
        plan = resolve_missing_look_pack_jobs(
            character_id=body.character_id,
            base_asset_id=body.base_asset_id,
            expression_variants=body.expression_variants,
            talk_variants=body.talk_variants,
            required_expressions=body.required_expressions,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"plan": plan}


@router.post("/api/avatar/generate-base")
def generate_avatar_base(body: GenerateAvatarRequest):
    try:
        asset = generate_base_avatar(
            prompt=body.prompt,
            reference_image_urls=body.reference_image_urls,
            tags=body.tags,
            aspect_ratio=body.aspect_ratio,
            character_id=body.character_id,
            slot=body.slot,
            nsfw=body.nsfw,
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
            character_id=body.character_id,
            slot=body.slot,
            nsfw=body.nsfw,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/meta")
def update_avatar_meta(body: AvatarMetaUpdateRequest):
    try:
        asset = update_avatar_asset_meta(
            body.asset_id,
            character_id=body.character_id,
            category=body.category,
            is_primary=body.is_primary,
            slot=body.slot,
            expression_key=body.expression_key,
            expression_variant_of=body.expression_variant_of,
            talk_variant=body.talk_variant,
            hidden=body.hidden,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/expression-variant")
def create_expression_variant(body: GenerateExpressionVariantRequest):
    try:
        asset = generate_expression_variant(
            base_asset_id=body.base_asset_id,
            character_id=body.character_id,
            expression_key=body.expression_key,
            talk_variant=body.talk_variant,
            nsfw=body.nsfw,
            prompt_suffix=body.prompt_suffix,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/expression-pack")
def create_expression_pack(body: GenerateExpressionPackRequest):
    try:
        assets = generate_expression_pack(
            base_asset_id=body.base_asset_id,
            character_id=body.character_id,
            expression_keys=body.expression_keys,
            include_talk_variants=body.include_talk_variants,
            nsfw=body.nsfw,
            prompt_suffix=body.prompt_suffix,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"assets": assets}


@router.post("/api/avatar/outfits")
def save_outfit(body: SaveOutfitRequest):
    try:
        outfit = save_avatar_outfit(
            name=body.name,
            character_id=body.character_id,
            tags=body.tags,
            slots=body.slots,
            outfit_id=body.outfit_id,
            expression_base_asset_id=body.expression_base_asset_id,
            expression_variants=body.expression_variants,
            talk_variants=body.talk_variants,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"outfit": outfit}


@router.delete("/api/avatar/outfits/{outfit_id}")
def remove_outfit(outfit_id: str, body: DeleteOutfitRequest | None = None):
    deleted = delete_avatar_outfit(outfit_id, character_id=body.character_id if body else None)
    if not deleted:
        raise HTTPException(status_code=404, detail="Outfit not found")
    return {"deleted": True}
