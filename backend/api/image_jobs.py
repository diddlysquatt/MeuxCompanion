from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.graydient_image import (
    build_pirate_prompt,
    cancel_pirate_job,
    draft_pirate_image_prompt,
    graydient_status,
    import_pirate_result_asset,
    list_pirate_jobs,
    refresh_pirate_job,
    submit_pirate_render,
)
from backend.services.pirate_telegram import (
    complete_telegram_login,
    pirate_telegram_status,
    refresh_pirate_telegram_job,
    request_telegram_login_code,
    send_pirate_reply_command,
    send_pirate_job_to_telegram,
)


router = APIRouter()


class PiratePromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    character_id: str = "lilly"
    nsfw: bool = True
    reference_asset_id: Optional[str] = None
    route: Optional[str] = None
    size: Optional[str] = None
    steps: Optional[int] = None
    guidance: Optional[float] = None
    sampler: Optional[str] = None
    karras: Optional[bool] = None
    clipskip: Optional[int] = None
    vae: Optional[str] = None
    images: Optional[int] = None
    append_identity: bool = False


class PiratePromptDraftRequest(BaseModel):
    character_id: str = "lilly"
    user_request: str = ""
    nsfw: bool = True
    intent: str = "moment"
    style_label: str = ""
    concept_tokens: list[str] = Field(default_factory=list)
    lora_tokens: list[str] = Field(default_factory=list)
    custom_loras: str = ""
    framing_prompt: str = ""
    recent_messages: list[dict[str, Any]] = Field(default_factory=list)


class PirateJobRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    character_id: str = "lilly"
    nsfw: bool = True
    tags: list[str] = Field(default_factory=list)
    slot: Optional[str] = None
    kind: str = "base"
    expression_key: Optional[str] = None
    expression_variant_of: Optional[str] = None
    talk_variant: bool = False
    reference_asset_id: Optional[str] = None
    route: Optional[str] = None
    size: Optional[str] = None
    steps: Optional[int] = None
    guidance: Optional[float] = None
    sampler: Optional[str] = None
    karras: Optional[bool] = None
    clipskip: Optional[int] = None
    vae: Optional[str] = None
    images: Optional[int] = None
    postprocess_command: Optional[str] = None
    append_identity: bool = False
    raw_command: Optional[str] = None
    # Per-request override of the Telegram auto-send config. None = use config
    # (current behavior). False = build the job as a draft and do NOT fire it to
    # Telegram, so the caller can review/send it explicitly. True = send if the
    # bridge is enabled.
    auto_send: Optional[bool] = None


class PirateImportRequest(BaseModel):
    character_id: str = "lilly"
    prompt: str = ""
    tags: list[str] = Field(default_factory=list)
    slot: Optional[str] = None
    kind: str = "base"
    expression_key: Optional[str] = None
    expression_variant_of: Optional[str] = None
    talk_variant: bool = False
    asset_index: int = 0
    prefer_best: bool = True
    allow_preview: bool = False


class PirateTelegramReplyCommandRequest(BaseModel):
    command: str = Field(..., min_length=1)
    asset_index: int = 0


class PirateTelegramLoginCodeRequest(BaseModel):
    api_id: Optional[int] = None
    api_hash: Optional[str] = None
    phone: Optional[str] = None


class PirateTelegramLoginRequest(BaseModel):
    code: str = Field(..., min_length=1)
    password: Optional[str] = None
    phone: Optional[str] = None


@router.get("/api/image/pirate/status")
def get_pirate_status():
    return {**graydient_status(), "telegram": pirate_telegram_status()}


@router.get("/api/image/pirate/telegram/status")
def get_pirate_telegram_status():
    return pirate_telegram_status()


@router.post("/api/image/pirate/telegram/login-code")
def send_pirate_telegram_login_code(body: PirateTelegramLoginCodeRequest):
    try:
        return request_telegram_login_code(api_id=body.api_id, api_hash=body.api_hash, phone=body.phone)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/image/pirate/telegram/login")
def finish_pirate_telegram_login(body: PirateTelegramLoginRequest):
    try:
        return complete_telegram_login(code=body.code, password=body.password, phone=body.phone)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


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
                sampler=body.sampler,
                karras=body.karras,
                clipskip=body.clipskip,
                vae=body.vae,
                images=body.images,
                reference_asset_id=body.reference_asset_id,
                append_identity=body.append_identity,
            )
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/image/pirate/draft-prompt")
def draft_pirate_prompt(body: PiratePromptDraftRequest):
    try:
        return draft_pirate_image_prompt(
            character_id=body.character_id,
            user_request=body.user_request,
            nsfw=body.nsfw,
            intent=body.intent,
            style_label=body.style_label,
            concept_tokens=body.concept_tokens,
            lora_tokens=body.lora_tokens,
            custom_loras=body.custom_loras,
            framing_prompt=body.framing_prompt,
            recent_messages=body.recent_messages,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/api/image/pirate/jobs")
def list_pirate_render_jobs(limit: int = 12, character_id: Optional[str] = None):
    return {"jobs": list_pirate_jobs(limit=limit, character_id=character_id)}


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
            expression_key=body.expression_key,
            expression_variant_of=body.expression_variant_of,
            talk_variant=body.talk_variant,
            reference_asset_id=body.reference_asset_id,
            route=body.route,
            size=body.size,
            steps=body.steps,
            guidance=body.guidance,
            sampler=body.sampler,
            karras=body.karras,
            clipskip=body.clipskip,
            vae=body.vae,
            images=body.images,
            postprocess_command=body.postprocess_command,
            append_identity=body.append_identity,
            raw_command=body.raw_command,
            auto_send=body.auto_send,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/api/image/pirate/jobs/{job_id}")
def read_pirate_render_job(job_id: str):
    try:
        record = refresh_pirate_job(job_id)
        if str(record.get("status") or "").startswith("TELEGRAM"):
            try:
                return refresh_pirate_telegram_job(job_id)
            except Exception as exc:
                record["warning"] = f"Telegram refresh failed: {exc}"
                return record
        return record
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Diffusion status failed: {exc}") from exc


@router.post("/api/image/pirate/jobs/{job_id}/telegram-send")
def send_pirate_render_job_to_telegram(job_id: str):
    try:
        return send_pirate_job_to_telegram(job_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Telegram send failed: {exc}") from exc


@router.post("/api/image/pirate/jobs/{job_id}/cancel")
def cancel_pirate_render_job(job_id: str):
    """Cancel a stuck/slow in-flight job so the next queued image can start."""
    try:
        return cancel_pirate_job(job_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Cancel failed: {exc}") from exc


@router.post("/api/image/pirate/jobs/{job_id}/telegram-refresh")
def refresh_pirate_render_job_from_telegram(job_id: str):
    try:
        return refresh_pirate_telegram_job(job_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Telegram refresh failed: {exc}") from exc


@router.post("/api/image/pirate/jobs/{job_id}/telegram-reply-command")
def send_pirate_render_reply_command(job_id: str, body: PirateTelegramReplyCommandRequest):
    try:
        return send_pirate_reply_command(job_id, command=body.command, asset_index=body.asset_index)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Telegram reply command failed: {exc}") from exc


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
            expression_key=body.expression_key,
            expression_variant_of=body.expression_variant_of,
            talk_variant=body.talk_variant,
            asset_index=body.asset_index,
            prefer_best=body.prefer_best,
            allow_preview=body.allow_preview,
        )
        return {"asset": asset, "job_id": job_id}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Pirate Diffusion import failed: {exc}") from exc
