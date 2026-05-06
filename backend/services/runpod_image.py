from __future__ import annotations

from typing import Any

import requests

from backend.services.comfy_workflows import build_runpod_comfy_payload, list_workflow_profiles
from backend.services.config import load_config


RUNPOD_TIMEOUT_SECONDS = 30


def resolve_runpod_settings() -> dict[str, Any]:
    config = load_config().get("runpod", {})
    api_key = str(config.get("api_key") or "").strip()
    endpoint_id = str(config.get("endpoint_id") or "").strip()
    base_url = str(config.get("base_url") or "https://api.runpod.ai/v2").rstrip("/")
    return {
        "enabled": bool(config.get("enabled", False)),
        "configured": bool(api_key and endpoint_id),
        "has_api_key": bool(api_key),
        "endpoint_id": endpoint_id,
        "base_url": base_url,
        "default_workflow": config.get("default_workflow") or "lilly_flux_lora_portrait",
        "workflows": list_workflow_profiles(),
        "_api_key": api_key,
    }


def runpod_status() -> dict[str, Any]:
    settings = resolve_runpod_settings()
    return {
        "enabled": settings["enabled"],
        "configured": settings["configured"],
        "has_api_key": settings["has_api_key"],
        "endpoint_id": settings["endpoint_id"],
        "base_url": settings["base_url"],
        "default_workflow": settings["default_workflow"],
        "workflows": settings["workflows"],
    }


def _headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _endpoint_url(settings: dict[str, Any], suffix: str) -> str:
    return f"{settings['base_url']}/{settings['endpoint_id']}/{suffix.lstrip('/')}"


def submit_comfy_job(
    *,
    prompt: str,
    negative_prompt: str = "",
    workflow_id: str | None = None,
    seed: int | None = None,
    width: int | None = None,
    height: int | None = None,
    steps: int | None = None,
    cfg: float | None = None,
    loras: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["configured"]:
        raise ValueError("RunPod is missing an API key or endpoint id.")
    payload = build_runpod_comfy_payload(
        prompt=prompt,
        negative_prompt=negative_prompt,
        workflow_id=workflow_id or settings["default_workflow"],
        seed=seed,
        width=width,
        height=height,
        steps=steps,
        cfg=cfg,
        loras=loras,
    )
    response = requests.post(
        _endpoint_url(settings, "run"),
        headers=_headers(settings["_api_key"]),
        json=payload,
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return response.json()


def get_job_status(job_id: str) -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["configured"]:
        raise ValueError("RunPod is missing an API key or endpoint id.")
    response = requests.get(
        _endpoint_url(settings, f"status/{job_id}"),
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return response.json()


def cancel_job(job_id: str) -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["configured"]:
        raise ValueError("RunPod is missing an API key or endpoint id.")
    response = requests.post(
        _endpoint_url(settings, f"cancel/{job_id}"),
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return response.json()


def list_endpoints() -> list[dict[str, Any]]:
    settings = resolve_runpod_settings()
    if not settings["has_api_key"]:
        raise ValueError("RunPod API key is missing.")
    response = requests.get(
        "https://rest.runpod.io/v1/endpoints",
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    endpoints = response.json()
    if not isinstance(endpoints, list):
        return []
    safe_endpoints: list[dict[str, Any]] = []
    for endpoint in endpoints:
        if not isinstance(endpoint, dict):
            continue
        safe_endpoints.append(
            {
                "id": endpoint.get("id"),
                "name": endpoint.get("name"),
                "gpuTypeIds": endpoint.get("gpuTypeIds") or [],
                "workersMax": endpoint.get("workersMax"),
                "workersMin": endpoint.get("workersMin"),
                "createdAt": endpoint.get("createdAt"),
            }
        )
    return safe_endpoints
