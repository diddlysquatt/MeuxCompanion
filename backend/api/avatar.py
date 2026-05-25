from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.avatar_assets import (
    FalRefusalError,
    assign_expression_slot,
    build_avatar_repair_queue,
    copy_avatar_asset_to_character,
    delete_avatar_asset,
    delete_avatar_outfit,
    edit_avatar_asset,
    generate_base_avatar,
    generate_expression_pack,
    generate_expression_variant,
    get_lora_library,
    import_local_lora_file,
    list_avatar_assets,
    list_portrait_expression_presets,
    list_avatar_outfits,
    resolve_generation_route,
    resolve_missing_look_pack_jobs,
    save_lora_library,
    save_avatar_outfit,
    dismiss_avatar_repair_items,
    update_avatar_asset_meta,
)
from backend.services.adult_safety import check_adult_image_prompt

router = APIRouter()


def _image_failure_detail(exc: Exception) -> dict | None:
    detail = str(exc).strip() or exc.__class__.__name__
    lowered = detail.lower()
    if "api key is not configured" in lowered or "api token is not configured" in lowered:
        return {
            "reason": "missing_provider_key",
            "detail": detail,
            "recovery": "Open Look Studio Settings > Provider tokens and paste the missing provider key, or switch to a configured image endpoint.",
        }
    if "unsupported image provider" in lowered:
        return {
            "reason": "unsupported_provider",
            "detail": detail,
            "recovery": "Open Look Studio Settings and choose a supported FAL or RunPod endpoint before generating.",
        }
    if "does not have a source url" in lowered or "avatar asset not found" in lowered:
        return {
            "reason": "missing_source_image",
            "detail": detail,
            "recovery": "Pick a repaired library image with a saved source URL, or generate a fresh base portrait before editing.",
        }
    if "response did not include an image url" in lowered or "did not return an image" in lowered:
        return {
            "reason": "no_image_returned",
            "detail": detail,
            "recovery": "Retry with a simpler prompt or switch provider endpoints; the provider completed without returning an image URL.",
        }
    if "generated image failed validation" in lowered:
        return {
            "reason": "image_validation_failed",
            "detail": detail,
            "recovery": "Open Repair in Look Studio settings. The broken image was hidden for review so it will not become the active portrait.",
        }
    if lowered.startswith("fal request failed") or "prediction timed out" in lowered:
        return {
            "reason": "provider_request_failed",
            "detail": detail,
            "recovery": "Check the selected image provider status and retry. If the provider keeps failing, switch to another configured endpoint.",
        }
    if "client error" in lowered or "server error" in lowered or "connection" in lowered or "timed out" in lowered:
        return {
            "reason": "image_download_failed",
            "detail": detail,
            "recovery": "The provider returned an image URL, but the file could not be downloaded locally. Retry once, then check provider availability.",
        }
    return None


def _image_failure_response(exc: Exception, key: str) -> dict:
    failure = _image_failure_detail(exc)
    if not failure:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    payload = {key: [] if key == "assets" else None, "failed": True}
    payload.update(failure)
    return payload


class FalLoraRequest(BaseModel):
    path: str = Field(min_length=1)
    scale: float = 1.0


class LoraPresetRequest(BaseModel):
    id: str
    label: str
    path: str = ""
    defaultScale: float = 1.0
    source: str = "user"
    blurb: str = ""
    category: str | None = None
    modelFamily: str | None = None
    triggerWords: list[str] | None = None
    hash: str | None = None
    installed: bool | None = None


class SelectedLoraRequest(BaseModel):
    id: str
    label: str
    path: str = Field(min_length=1)
    scale: float = 1.0
    category: str | None = None
    modelFamily: str | None = None
    triggerWords: list[str] | None = None
    hash: str | None = None
    installed: bool | None = None


class SaveLoraLibraryRequest(BaseModel):
    library: list[LoraPresetRequest] | None = None
    selection: list[SelectedLoraRequest] | None = None


class ImportLocalLoraRequest(BaseModel):
    source_path: str = Field(min_length=1)
    label: str | None = None
    scale: float = 0.85
    category: str = "custom"
    modelFamily: str = "unknown"
    add_to_stack: bool = True


class GenerateAvatarRequest(BaseModel):
    prompt: str = Field(min_length=3)
    reference_image_urls: list[str] | None = None
    tags: list[str] | None = None
    aspect_ratio: str = "3:4"
    character_id: str = "lilly"
    slot: str | None = None
    nsfw: bool = False
    base_model: str | None = None
    loras: list[FalLoraRequest] | None = None


class EditAvatarRequest(BaseModel):
    prompt: str = Field(min_length=3)
    asset_id: str
    tags: list[str] | None = None
    model_id: str | None = None
    character_id: str | None = None
    slot: str | None = None
    nsfw: bool = False
    base_model: str | None = None
    loras: list[FalLoraRequest] | None = None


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
    repair_dismissed: bool | None = None


class RepairQueueDismissRequest(BaseModel):
    character_id: str = "lilly"
    item_ids: list[str] | None = None
    asset_ids: list[str] | None = None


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


class DeleteAssetRequest(BaseModel):
    character_id: str | None = None


class DeleteAssetsRequest(BaseModel):
    character_id: str | None = None
    asset_ids: list[str] = Field(default_factory=list)


class CopyAssetRequest(BaseModel):
    source_character_id: str | None = None
    target_character_id: str = Field(min_length=1)
    make_primary: bool = True


class GenerateExpressionVariantRequest(BaseModel):
    base_asset_id: str
    character_id: str = "lilly"
    expression_key: str
    talk_variant: bool = False
    nsfw: bool = False
    prompt_suffix: str | None = None
    base_model: str | None = None
    loras: list[FalLoraRequest] | None = None


class GenerateExpressionPackRequest(BaseModel):
    base_asset_id: str
    character_id: str = "lilly"
    expression_keys: list[str] | None = None
    include_talk_variants: bool = False
    nsfw: bool = False
    prompt_suffix: str | None = None
    base_model: str | None = None
    loras: list[FalLoraRequest] | None = None


class MissingLookPackRequest(BaseModel):
    base_asset_id: str
    character_id: str = "lilly"
    expression_variants: dict[str, str] | None = None
    talk_variants: dict[str, str] | None = None
    required_expressions: list[str] | None = None


class GenerationRouteSummaryRequest(BaseModel):
    job_type: str = "new_base"
    character_id: str = "lilly"
    nsfw: bool = False
    base_model: str | None = None
    input_asset_id: str | None = None
    loras: list[SelectedLoraRequest] | list[FalLoraRequest] | None = None
    destination: str | None = None


class AssignExpressionSlotRequest(BaseModel):
    asset_id: str
    character_id: str = "lilly"
    expression_base_asset_id: str
    expression_key: str
    talk_variant: bool = False


@router.get("/api/avatar/assets")
def get_avatar_assets(character_id: str = "lilly"):
    return {"assets": list_avatar_assets(character_id=character_id)}


@router.get("/api/avatar/outfits")
def get_avatar_outfits(character_id: str = "lilly"):
    return {"outfits": list_avatar_outfits(character_id=character_id)}


@router.get("/api/avatar/expressions/library")
def get_expression_library():
    return {"expressions": list_portrait_expression_presets()}


@router.get("/api/avatar/loras")
def get_avatar_loras():
    return get_lora_library()


@router.post("/api/avatar/loras")
def save_avatar_loras(body: SaveLoraLibraryRequest):
    library = [item.dict() for item in body.library] if body.library is not None else None
    selection = [item.dict() for item in body.selection] if body.selection is not None else None
    return save_lora_library(library=library, selection=selection)


@router.post("/api/avatar/loras/import-local")
def import_avatar_lora_local(body: ImportLocalLoraRequest):
    try:
        return import_local_lora_file(
            source_path=body.source_path,
            label=body.label,
            scale=body.scale,
            category=body.category,
            model_family=body.modelFamily,
            add_to_stack=body.add_to_stack,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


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


@router.get("/api/avatar/repair-queue")
def get_avatar_repair_queue(character_id: str = "lilly"):
    return {"queue": build_avatar_repair_queue(character_id=character_id)}


@router.post("/api/avatar/repair-queue/dismiss")
def dismiss_avatar_repair_queue_items(body: RepairQueueDismissRequest):
    try:
        result = dismiss_avatar_repair_items(
            body.character_id,
            item_ids=body.item_ids,
            asset_ids=body.asset_ids,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return result


@router.post("/api/avatar/route-summary")
def get_generation_route_summary(body: GenerationRouteSummaryRequest):
    try:
        route = resolve_generation_route(
            job_type=body.job_type,
            character_id=body.character_id,
            nsfw=body.nsfw,
            base_model=body.base_model,
            input_asset_id=body.input_asset_id,
            loras=[item.dict() for item in body.loras] if body.loras else None,
            destination=body.destination,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"route": route}


@router.post("/api/avatar/generate-base")
def generate_avatar_base(body: GenerateAvatarRequest):
    try:
        safety = check_adult_image_prompt(
            body.prompt,
            nsfw=body.nsfw,
            has_reference_images=bool(body.reference_image_urls),
        )
        if not safety.allowed:
            return {"asset": None, "blocked": True, "reason": safety.reason, "category": safety.category}
        asset = generate_base_avatar(
            prompt=body.prompt,
            reference_image_urls=body.reference_image_urls,
            tags=body.tags,
            aspect_ratio=body.aspect_ratio,
            character_id=body.character_id,
            slot=body.slot,
            nsfw=body.nsfw,
            base_model=body.base_model,
            loras=[item.dict() for item in body.loras] if body.loras else None,
        )
    except FalRefusalError as exc:
        return {"asset": None, "refused": True, "reason": exc.reason, "detail": exc.detail}
    except Exception as exc:
        return _image_failure_response(exc, "asset")
    return {"asset": asset}


@router.post("/api/avatar/edit")
def edit_avatar(body: EditAvatarRequest):
    try:
        safety = check_adult_image_prompt(body.prompt, nsfw=body.nsfw, has_reference_images=True)
        if not safety.allowed:
            return {"asset": None, "blocked": True, "reason": safety.reason, "category": safety.category}
        asset = edit_avatar_asset(
            prompt=body.prompt,
            asset_id=body.asset_id,
            tags=body.tags,
            model_id=body.model_id,
            character_id=body.character_id,
            slot=body.slot,
            nsfw=body.nsfw,
            base_model=body.base_model,
            loras=[item.dict() for item in body.loras] if body.loras else None,
        )
    except FalRefusalError as exc:
        return {"asset": None, "refused": True, "reason": exc.reason, "detail": exc.detail}
    except Exception as exc:
        return _image_failure_response(exc, "asset")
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
            repair_dismissed=body.repair_dismissed,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.delete("/api/avatar/assets/{asset_id}")
def remove_avatar_asset(asset_id: str, body: DeleteAssetRequest | None = None):
    deleted = delete_avatar_asset(asset_id, character_id=body.character_id if body else None)
    if not deleted:
        raise HTTPException(status_code=404, detail="Avatar asset not found")
    return {"deleted": True}


@router.post("/api/avatar/assets/delete")
def remove_avatar_assets(body: DeleteAssetsRequest):
    unique_ids = []
    seen = set()
    for asset_id in body.asset_ids:
        normalized = str(asset_id or "").strip()
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        unique_ids.append(normalized)
    if not unique_ids:
        raise HTTPException(status_code=400, detail="No avatar assets selected")
    deleted_ids = []
    missing_ids = []
    for asset_id in unique_ids:
        if delete_avatar_asset(asset_id, character_id=body.character_id):
            deleted_ids.append(asset_id)
        else:
            missing_ids.append(asset_id)
    return {"deleted": len(deleted_ids), "deleted_ids": deleted_ids, "missing_ids": missing_ids}


@router.post("/api/avatar/assets/{asset_id}/copy")
def copy_avatar_asset(asset_id: str, body: CopyAssetRequest):
    try:
        asset = copy_avatar_asset_to_character(
            asset_id,
            source_character_id=body.source_character_id,
            target_character_id=body.target_character_id,
            make_primary=body.make_primary,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/expression-slot/assign")
def assign_avatar_expression_slot(body: AssignExpressionSlotRequest):
    try:
        asset = assign_expression_slot(
            asset_id=body.asset_id,
            character_id=body.character_id,
            expression_base_asset_id=body.expression_base_asset_id,
            expression_key=body.expression_key,
            talk_variant=body.talk_variant,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset": asset}


@router.post("/api/avatar/expression-variant")
def create_expression_variant(body: GenerateExpressionVariantRequest):
    try:
        safety = check_adult_image_prompt(body.prompt_suffix or body.expression_key, nsfw=body.nsfw)
        if not safety.allowed:
            return {"asset": None, "blocked": True, "reason": safety.reason, "category": safety.category}
        asset = generate_expression_variant(
            base_asset_id=body.base_asset_id,
            character_id=body.character_id,
            expression_key=body.expression_key,
            talk_variant=body.talk_variant,
            nsfw=body.nsfw,
            prompt_suffix=body.prompt_suffix,
            base_model=body.base_model,
            loras=[item.dict() for item in body.loras] if body.loras else None,
        )
    except FalRefusalError as exc:
        return {"asset": None, "refused": True, "reason": exc.reason, "detail": exc.detail}
    except Exception as exc:
        return _image_failure_response(exc, "asset")
    return {"asset": asset}


@router.post("/api/avatar/expression-pack")
def create_expression_pack(body: GenerateExpressionPackRequest):
    try:
        safety_text = " ".join([*(body.expression_keys or []), body.prompt_suffix or ""])
        safety = check_adult_image_prompt(safety_text, nsfw=body.nsfw)
        if not safety.allowed:
            return {"assets": [], "blocked": True, "reason": safety.reason, "category": safety.category}
        assets = generate_expression_pack(
            base_asset_id=body.base_asset_id,
            character_id=body.character_id,
            expression_keys=body.expression_keys,
            include_talk_variants=body.include_talk_variants,
            nsfw=body.nsfw,
            prompt_suffix=body.prompt_suffix,
            base_model=body.base_model,
            loras=[item.dict() for item in body.loras] if body.loras else None,
        )
    except FalRefusalError as exc:
        return {"assets": [], "refused": True, "reason": exc.reason, "detail": exc.detail}
    except Exception as exc:
        return _image_failure_response(exc, "assets")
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
