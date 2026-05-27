from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.avatar_assets import import_runpod_result_asset
from backend.services.graydient_image import (
    build_pirate_prompt,
    graydient_status,
    import_pirate_result_asset,
    list_pirate_jobs,
    refresh_pirate_job,
    submit_pirate_render,
)
from backend.services.runpod_image import (
    cancel_job,
    get_endpoint_health,
    get_job_status,
    purge_queue,
    refresh_local_jobs,
    list_local_jobs,
    list_endpoints,
    list_network_volumes,
    runpod_status,
    runpod_setup_summary,
    submit_comfy_job,
    validate_comfy_job,
)


router = APIRouter()


class RunPodJobRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    negative_prompt: str = ""
    workflow_id: Optional[str] = None
    seed: Optional[int] = None
    width: Optional[int] = None
    height: Optional[int] = None
    steps: Optional[int] = None
    cfg: Optional[float] = None
    loras: list[dict[str, Any]] = Field(default_factory=list)
    reference_image_urls: list[str] = Field(default_factory=list)
    client_metadata: dict[str, Any] = Field(default_factory=dict)


class RunPodValidationRequest(BaseModel):
    workflow_id: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    steps: Optional[int] = None
    cfg: Optional[float] = None
    loras: list[dict[str, Any]] = Field(default_factory=list)
    reference_image_urls: list[str] = Field(default_factory=list)
    client_metadata: dict[str, Any] = Field(default_factory=dict)


class RunPodImportRequest(BaseModel):
    character_id: str = "lilly"
    prompt: str = ""
    tags: list[str] = Field(default_factory=list)
    slot: Optional[str] = None
    kind: str = "base"
    parent_asset_id: Optional[str] = None
    expression_key: Optional[str] = None
    talk_variant: bool = False
    asset_index: int = 0


class PiratePromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    character_id: str = "lilly"
    nsfw: bool = False
    reference_asset_id: Optional[str] = None
    route: Optional[str] = None
    size: Optional[str] = None
    steps: Optional[int] = None
    guidance: Optional[float] = None


class PirateJobRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    character_id: str = "lilly"
    nsfw: bool = False
    tags: list[str] = Field(default_factory=list)
    slot: Optional[str] = None
    kind: str = "base"
    reference_asset_id: Optional[str] = None
    route: Optional[str] = None


class PirateImportRequest(BaseModel):
    character_id: str = "lilly"
    prompt: str = ""
    tags: list[str] = Field(default_factory=list)
    slot: Optional[str] = None
    kind: str = "base"
    asset_index: int = 0


@router.get("/api/image/runpod/status")
def get_runpod_status():
    return runpod_status()


@router.get("/api/image/pirate/status")
def get_pirate_status():
    return graydient_status()


@router.post("/api/image/pirate/prompt")
def create_pirate_prompt(body: PiratePromptRequest):
    try:
        return {
            "prompt": build_pirate_prompt(
                character_id=body.character_id,
                request=body.prompt,
                nsfw=body.nsfw,
                route=body.route,
                size=body.size,
                steps=body.steps,
                guidance=body.guidance,
                reference_asset_id=body.reference_asset_id,
            )
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/api/image/pirate/jobs")
def list_pirate_render_jobs(limit: int = 12):
    return {"jobs": list_pirate_jobs(limit=limit)}


@router.post("/api/image/pirate/jobs")
def create_pirate_render_job(body: PirateJobRequest):
    try:
        return submit_pirate_render(
            prompt=body.prompt,
            character_id=body.character_id,
            nsfw=body.nsfw,
            tags=body.tags,
            slot=body.slot,
            kind=body.kind,
            reference_asset_id=body.reference_asset_id,
            route=body.route,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/api/image/pirate/jobs/{job_id}")
def read_pirate_render_job(job_id: str):
    try:
        return refresh_pirate_job(job_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Diffusion status failed: {exc}") from exc


@router.post("/api/image/pirate/jobs/{job_id}/import")
def import_pirate_render_job(job_id: str, body: PirateImportRequest):
    try:
        asset = import_pirate_result_asset(
            job_id=job_id,
            character_id=body.character_id,
            prompt=body.prompt,
            tags=body.tags,
            slot=body.slot,
            kind=body.kind,
            asset_index=body.asset_index,
        )
        return {"asset": asset, "job_id": job_id}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Diffusion import failed: {exc}") from exc


@router.get("/api/image/runpod/setup-summary")
def get_runpod_setup_summary():
    return runpod_setup_summary()


@router.get("/api/image/runpod/health")
def get_runpod_endpoint_health():
    try:
        return get_endpoint_health()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod health check failed: {exc}") from exc


@router.get("/api/image/runpod/jobs")
def list_runpod_jobs(limit: int = 12, refresh: bool = True):
    return {"jobs": refresh_local_jobs(limit=limit) if refresh else list_local_jobs(limit=limit)}


@router.post("/api/image/runpod/validate")
def validate_runpod_job(body: RunPodValidationRequest):
    try:
        return validate_comfy_job(
            workflow_id=body.workflow_id,
            width=body.width,
            height=body.height,
            steps=body.steps,
            cfg=body.cfg,
            loras=body.loras,
            reference_image_urls=body.reference_image_urls,
            client_metadata=body.client_metadata,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/api/image/runpod/endpoints")
def list_runpod_endpoints():
    try:
        return {"endpoints": list_endpoints()}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod endpoint list failed: {exc}") from exc


@router.get("/api/image/runpod/network-volumes")
def list_runpod_network_volumes():
    try:
        return {"volumes": list_network_volumes()}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod volume list failed: {exc}") from exc


@router.post("/api/image/runpod/jobs")
def create_runpod_job(body: RunPodJobRequest):
    try:
        return submit_comfy_job(
            prompt=body.prompt,
            negative_prompt=body.negative_prompt,
            workflow_id=body.workflow_id,
            seed=body.seed,
            width=body.width,
            height=body.height,
            steps=body.steps,
            cfg=body.cfg,
            loras=body.loras,
            reference_image_urls=body.reference_image_urls,
            client_metadata=body.client_metadata,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod job failed: {exc}") from exc


@router.get("/api/image/runpod/jobs/{job_id}")
def read_runpod_job(job_id: str):
    try:
        return get_job_status(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod status failed: {exc}") from exc


@router.post("/api/image/runpod/jobs/{job_id}/import")
def import_runpod_job_asset(job_id: str, body: RunPodImportRequest):
    try:
        status = get_job_status(job_id)
        local_record = status.get("local_record") if isinstance(status, dict) else {}
        assets = local_record.get("assets") if isinstance(local_record, dict) else []
        usable_assets = [asset for asset in assets if isinstance(asset, dict) and asset.get("path") and not asset.get("error")]
        if not usable_assets:
            raise HTTPException(status_code=409, detail="RunPod job has no completed local image output yet. Refresh again after it finishes.")
        selected = usable_assets[min(max(body.asset_index, 0), len(usable_assets) - 1)]
        request = status.get("request") if isinstance(status.get("request"), dict) else {}
        asset = import_runpod_result_asset(
            source_path=str(selected["path"]),
            job_id=job_id,
            workflow_id=str(request.get("workflow_id") or ""),
            prompt=body.prompt or str(request.get("prompt") or ""),
            tags=body.tags,
            character_id=body.character_id,
            slot=body.slot,
            kind=body.kind,
            parent_asset_id=body.parent_asset_id,
            expression_key=body.expression_key,
            talk_variant=body.talk_variant,
        )
        return {"asset": asset, "job_id": job_id}
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod import failed: {exc}") from exc


@router.post("/api/image/runpod/jobs/{job_id}/cancel")
def cancel_runpod_job(job_id: str):
    try:
        return cancel_job(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod cancel failed: {exc}") from exc


@router.post("/api/image/runpod/purge-queue")
def purge_runpod_queue():
    try:
        return purge_queue()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod queue purge failed: {exc}") from exc
