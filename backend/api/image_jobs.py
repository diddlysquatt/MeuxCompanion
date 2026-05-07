from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.runpod_image import cancel_job, get_job_status, list_endpoints, runpod_status, submit_comfy_job, validate_comfy_job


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


class RunPodValidationRequest(BaseModel):
    workflow_id: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    steps: Optional[int] = None
    cfg: Optional[float] = None
    loras: list[dict[str, Any]] = Field(default_factory=list)


@router.get("/api/image/runpod/status")
def get_runpod_status():
    return runpod_status()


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


@router.post("/api/image/runpod/jobs/{job_id}/cancel")
def cancel_runpod_job(job_id: str):
    try:
        return cancel_job(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"RunPod cancel failed: {exc}") from exc
