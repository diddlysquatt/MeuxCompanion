from __future__ import annotations

import base64
import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import requests

from backend.services.comfy_workflows import (
    build_runpod_comfy_payload,
    list_workflow_profile_summaries,
    validate_runpod_comfy_request,
)
from backend.services.config import ROOT_DIR, load_config
from backend.services.lora_registry import list_lora_registry
from backend.services.runpod_model_catalog import list_runpod_model_catalog
from backend.services.runpod_model_catalog import (
    build_runpod_storage_estimate,
    list_runpod_upscaler_catalog,
)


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
        "result_dir": config.get("result_dir") or "data/runpod_results",
        "installed_checkpoints": config.get("installed_checkpoints") if isinstance(config.get("installed_checkpoints"), list) else [],
        "workflows": list_workflow_profile_summaries(),
        "lora_registry": list_lora_registry(),
        "model_catalog": list_runpod_model_catalog(),
        "upscaler_catalog": list_runpod_upscaler_catalog(),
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
        "result_dir": settings["result_dir"],
        "installed_checkpoints": settings["installed_checkpoints"],
        "workflows": settings["workflows"],
        "lora_registry": settings["lora_registry"],
        "model_catalog": settings["model_catalog"],
        "upscaler_catalog": settings["upscaler_catalog"],
    }


def runpod_setup_summary() -> dict[str, Any]:
    status = runpod_status()
    endpoints: list[dict[str, Any]] = []
    volumes: list[dict[str, Any]] = []
    endpoint_error = ""
    volume_error = ""
    try:
        endpoints = list_endpoints()
    except Exception as exc:
        endpoint_error = str(exc)
    try:
        volumes = list_network_volumes()
    except Exception as exc:
        volume_error = str(exc)

    configured_endpoint = next(
        (endpoint for endpoint in endpoints if str(endpoint.get("id") or "") == str(status.get("endpoint_id") or "")),
        None,
    )
    storage_estimate = build_runpod_storage_estimate(volumes)
    configured_volume_ids = {str(volume.get("id") or "") for volume in volumes}
    endpoint_volume_id = str((configured_endpoint or {}).get("networkVolumeId") or "")
    endpoint_data_centers = str((configured_endpoint or {}).get("dataCenterIds") or "").strip()
    template_summary: dict[str, Any] = {}
    if configured_endpoint:
        try:
            template_summary = get_template_summary(str(configured_endpoint.get("templateId") or ""))
        except Exception as exc:
            template_summary = {"error": str(exc)}

    return {
        "status": status,
        "endpoints": endpoints,
        "volumes": volumes,
        "configured_endpoint": configured_endpoint,
        "configured_template": template_summary,
        "endpoint_has_network_volume": bool(endpoint_volume_id and endpoint_volume_id in configured_volume_ids),
        "volume_creation_ready": bool(endpoint_data_centers),
        "volume_creation_note": (
            f"Create the first network volume in one of these endpoint datacenters: {endpoint_data_centers}."
            if endpoint_data_centers
            else "The configured endpoint does not expose datacenter IDs through the REST response. Choose the volume datacenter in the RunPod console, then attach the volume to this endpoint before model downloads."
        ),
        "storage_estimate": storage_estimate,
        "errors": {
            "endpoints": endpoint_error,
            "volumes": volume_error,
        },
    }


def validate_comfy_job(
    *,
    workflow_id: str | None = None,
    width: int | None = None,
    height: int | None = None,
    steps: int | None = None,
    cfg: float | None = None,
    loras: list[dict[str, Any]] | None = None,
    reference_image_urls: list[str] | None = None,
    client_metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return validate_runpod_comfy_request(
        workflow_id=workflow_id,
        width=width,
        height=height,
        steps=steps,
        cfg=cfg,
        loras=loras,
        reference_image_urls=reference_image_urls,
        client_metadata=client_metadata,
    )


def _headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _endpoint_url(settings: dict[str, Any], suffix: str) -> str:
    return f"{settings['base_url']}/{settings['endpoint_id']}/{suffix.lstrip('/')}"


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_.-]+", "_", str(value or "").strip())
    return cleaned.strip("._") or "runpod_job"


def _result_root(settings: dict[str, Any] | None = None) -> Path:
    runpod = load_config().get("runpod", {}) if settings is None else settings
    result_dir = str(runpod.get("result_dir") or "data/runpod_results")
    root = Path(result_dir)
    if not root.is_absolute():
        root = ROOT_DIR / root
    root.mkdir(parents=True, exist_ok=True)
    (root / "jobs").mkdir(exist_ok=True)
    (root / "assets").mkdir(exist_ok=True)
    return root


def _record_path(job_id: str, settings: dict[str, Any] | None = None) -> Path:
    return _result_root(settings) / "jobs" / f"{_safe_filename(job_id)}.json"


def _read_job_record(job_id: str, settings: dict[str, Any] | None = None) -> dict[str, Any]:
    path = _record_path(job_id, settings)
    if not path.exists():
        return {"id": job_id}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {"id": job_id, "record_error": "local job metadata could not be read"}


def _write_job_record(record: dict[str, Any], settings: dict[str, Any] | None = None) -> dict[str, Any]:
    job_id = str(record.get("id") or record.get("job_id") or "").strip()
    if not job_id:
        return record
    record["updated_at"] = _now_iso()
    path = _record_path(job_id, settings)
    path.write_text(json.dumps(record, indent=2), encoding="utf-8")
    return {**record, "record_path": str(path)}


def list_local_jobs(limit: int = 12) -> list[dict[str, Any]]:
    settings = resolve_runpod_settings()
    root = _result_root(settings)
    records: list[dict[str, Any]] = []
    for path in sorted((root / "jobs").glob("*.json"), key=lambda item: item.stat().st_mtime, reverse=True):
        if len(records) >= limit:
            break
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        record["local_record"] = {
            "path": str(path),
            "assets": record.get("assets") if isinstance(record.get("assets"), list) else [],
        }
        records.append(record)
    return records


def refresh_local_jobs(limit: int = 12) -> list[dict[str, Any]]:
    """Refresh active local RunPod records against the remote endpoint."""
    refreshed: list[dict[str, Any]] = []
    for record in list_local_jobs(limit=limit):
        status = str(record.get("status") or "").upper()
        if status in {"IN_QUEUE", "IN_PROGRESS", "RUNNING", "PROCESSING", "SUBMITTED"} and record.get("id"):
            try:
                refreshed.append(get_job_status(str(record["id"])))
                continue
            except Exception as exc:
                record["status"] = "STATUS_CHECK_FAILED"
                record["error"] = str(exc)
        refreshed.append(record)
    return refreshed


def _persist_submitted_job(response: dict[str, Any], payload: dict[str, Any], settings: dict[str, Any]) -> dict[str, Any]:
    job_id = str(response.get("id") or response.get("job_id") or "").strip()
    if not job_id:
        return response
    input_payload = payload.get("input", {}) if isinstance(payload, dict) else {}
    record = {
        "id": job_id,
        "status": response.get("status", "SUBMITTED"),
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
        "provider": "runpod",
        "endpoint_id": settings.get("endpoint_id"),
        "request": {
            "prompt": input_payload.get("prompt"),
            "negative_prompt": input_payload.get("negative_prompt"),
            "workflow_id": input_payload.get("workflow_id"),
            "seed": input_payload.get("seed"),
            "width": input_payload.get("width"),
            "height": input_payload.get("height"),
            "steps": input_payload.get("steps"),
            "cfg": input_payload.get("cfg"),
            "lora_stack": input_payload.get("lora_stack", []),
            "reference_image_urls": input_payload.get("reference_image_urls", []),
            "metadata": input_payload.get("metadata", {}),
        },
        "runpod_response": response,
        "assets": [],
    }
    persisted = _write_job_record(record, settings)
    return {**response, "local_record": {"path": persisted.get("record_path"), "assets": []}}


def _looks_like_base64(value: str) -> bool:
    if len(value) < 128:
        return False
    sample = value.split(",", 1)[-1].strip()
    return bool(re.fullmatch(r"[A-Za-z0-9+/=\s]+", sample[:512]))


def _extract_outputs(value: Any) -> tuple[list[str], list[str]]:
    urls: list[str] = []
    base64_items: list[str] = []
    if isinstance(value, dict):
        for key, nested in value.items():
            key_lower = str(key).lower()
            if isinstance(nested, str):
                if nested.startswith(("http://", "https://")) and any(marker in key_lower for marker in ("url", "image", "file", "output")):
                    urls.append(nested)
                elif any(marker in key_lower for marker in ("base64", "image", "data")) and _looks_like_base64(nested):
                    base64_items.append(nested)
            else:
                child_urls, child_base64 = _extract_outputs(nested)
                urls.extend(child_urls)
                base64_items.extend(child_base64)
    elif isinstance(value, list):
        for nested in value:
            child_urls, child_base64 = _extract_outputs(nested)
            urls.extend(child_urls)
            base64_items.extend(child_base64)
    return list(dict.fromkeys(urls)), list(dict.fromkeys(base64_items))


def _sanitize_runpod_value(value: Any) -> Any:
    if isinstance(value, dict):
        sanitized: dict[str, Any] = {}
        for key, nested in value.items():
            key_lower = str(key).lower()
            if isinstance(nested, str) and any(marker in key_lower for marker in ("base64", "image", "data")) and _looks_like_base64(nested):
                sanitized[key] = "<base64 image omitted; saved to local result asset>"
            else:
                sanitized[key] = _sanitize_runpod_value(nested)
        return sanitized
    if isinstance(value, list):
        return [_sanitize_runpod_value(item) for item in value]
    if isinstance(value, str) and _looks_like_base64(value):
        return "<base64 image omitted; saved to local result asset>"
    return value


def _sanitize_runpod_status_response(status_response: dict[str, Any]) -> dict[str, Any]:
    return _sanitize_runpod_value(status_response) if isinstance(status_response, dict) else {}


def _checkpoint_name_from_payload(payload: dict[str, Any]) -> str:
    input_payload = payload.get("input", {}) if isinstance(payload, dict) else {}
    workflow = input_payload.get("workflow") if isinstance(input_payload, dict) else {}
    if not isinstance(workflow, dict):
        return ""
    for node in workflow.values():
        if not isinstance(node, dict) or node.get("class_type") != "CheckpointLoaderSimple":
            continue
        inputs = node.get("inputs")
        if isinstance(inputs, dict):
            return str(inputs.get("ckpt_name") or "").strip()
    return ""


def _validate_payload_against_installed_checkpoints(payload: dict[str, Any], settings: dict[str, Any]) -> None:
    installed = {
        str(item or "").strip()
        for item in settings.get("installed_checkpoints", [])
        if str(item or "").strip()
    }
    if not installed:
        return
    requested = _checkpoint_name_from_payload(payload)
    if requested and requested not in installed:
        input_payload = payload.get("input", {}) if isinstance(payload, dict) else {}
        workflow_id = str(input_payload.get("workflow_id") or settings.get("default_workflow") or "selected").strip()
        raise ValueError(
            f"RunPod workflow '{workflow_id}' needs checkpoint '{requested}', but the configured endpoint only has "
            f"{', '.join(sorted(installed))}. Switch to SDXL LoRA portrait on this bundled endpoint, or use a "
            "model-volume endpoint/image that actually contains that checkpoint."
        )


def _extension_from_response(response: requests.Response, fallback: str = ".png") -> str:
    content_type = str(response.headers.get("content-type") or "").lower()
    if "jpeg" in content_type or "jpg" in content_type:
        return ".jpg"
    if "webp" in content_type:
        return ".webp"
    if "png" in content_type:
        return ".png"
    return fallback


def _persist_completed_outputs(job_id: str, status_response: dict[str, Any], settings: dict[str, Any]) -> list[dict[str, Any]]:
    root = _result_root(settings)
    assets: list[dict[str, Any]] = []
    urls, base64_items = _extract_outputs(status_response.get("output", status_response))
    for index, url in enumerate(urls):
        try:
            response = requests.get(url, timeout=RUNPOD_TIMEOUT_SECONDS)
            response.raise_for_status()
            ext = _extension_from_response(response)
            target = root / "assets" / f"{_safe_filename(job_id)}_{index}{ext}"
            target.write_bytes(response.content)
            assets.append({"source": "url", "url": url, "path": str(target), "bytes": len(response.content)})
        except Exception as exc:
            assets.append({"source": "url", "url": url, "error": str(exc)})
    for index, encoded in enumerate(base64_items, start=len(assets)):
        try:
            payload = encoded.split(",", 1)[-1].strip()
            content = base64.b64decode(payload, validate=False)
            target = root / "assets" / f"{_safe_filename(job_id)}_{index}.png"
            target.write_bytes(content)
            assets.append({"source": "base64", "path": str(target), "bytes": len(content)})
        except Exception as exc:
            assets.append({"source": "base64", "error": str(exc)})
    return assets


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
    reference_image_urls: list[str] | None = None,
    client_metadata: dict[str, Any] | None = None,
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
        reference_image_urls=reference_image_urls,
        client_metadata=client_metadata,
    )
    _validate_payload_against_installed_checkpoints(payload, settings)
    response = requests.post(
        _endpoint_url(settings, "run"),
        headers=_headers(settings["_api_key"]),
        json=payload,
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return _persist_submitted_job(response.json(), payload, settings)


def get_job_status(job_id: str) -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["configured"]:
        raise ValueError("RunPod is missing an API key or endpoint id.")
    response = requests.get(
        _endpoint_url(settings, f"status/{job_id}"),
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    if response.status_code == 404:
        record = _read_job_record(job_id, settings)
        record["id"] = job_id
        record["status"] = "EXPIRED_OR_PURGED"
        record["error"] = "RunPod no longer has this job. It was likely purged, cancelled, or expired before completion."
        record["runpod_status_response"] = {"status": 404, "error": record["error"]}
        assets = record.get("assets") if isinstance(record.get("assets"), list) else []
        persisted = _write_job_record(record, settings)
        return {
            "id": job_id,
            "status": record["status"],
            "error": record["error"],
            "created_at": record.get("created_at"),
            "updated_at": record.get("updated_at"),
            "request": record.get("request", {}),
            "local_record": {"path": persisted.get("record_path"), "assets": assets},
        }
    response.raise_for_status()
    status_response = response.json()
    record = _read_job_record(job_id, settings)
    record["id"] = job_id
    record["status"] = status_response.get("status", record.get("status"))
    sanitized_status_response = _sanitize_runpod_status_response(status_response)
    record["runpod_status_response"] = sanitized_status_response
    completed_states = {"COMPLETED", "SUCCEEDED", "SUCCESS"}
    assets = record.get("assets") if isinstance(record.get("assets"), list) else []
    if str(record.get("status") or "").upper() in completed_states and not assets:
        assets = _persist_completed_outputs(job_id, status_response, settings)
        record["assets"] = assets
    persisted = _write_job_record(record, settings)
    return {
        **sanitized_status_response,
        "id": job_id,
        "status": record.get("status"),
        "created_at": record.get("created_at"),
        "updated_at": record.get("updated_at"),
        "request": record.get("request", {}),
        "local_record": {"path": persisted.get("record_path"), "assets": assets},
    }


def get_endpoint_health() -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["configured"]:
        raise ValueError("RunPod is missing an API key or endpoint id.")
    response = requests.get(
        _endpoint_url(settings, "health"),
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return response.json()


def purge_queue() -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["configured"]:
        raise ValueError("RunPod is missing an API key or endpoint id.")
    response = requests.post(
        _endpoint_url(settings, "purge-queue"),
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
                "dataCenterIds": endpoint.get("dataCenterIds") or "",
                "workersMax": endpoint.get("workersMax"),
                "workersMin": endpoint.get("workersMin"),
                "workersStandby": endpoint.get("workersStandby"),
                "idleTimeout": endpoint.get("idleTimeout"),
                "networkVolumeId": endpoint.get("networkVolumeId") or "",
                "templateId": endpoint.get("templateId") or "",
                "version": endpoint.get("version"),
                "scalerType": endpoint.get("scalerType"),
                "scalerValue": endpoint.get("scalerValue"),
                "createdAt": endpoint.get("createdAt"),
            }
        )
    return safe_endpoints


def list_network_volumes() -> list[dict[str, Any]]:
    settings = resolve_runpod_settings()
    if not settings["has_api_key"]:
        raise ValueError("RunPod API key is missing.")
    response = requests.get(
        "https://rest.runpod.io/v1/networkvolumes",
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    volumes = response.json()
    if not isinstance(volumes, list):
        return []
    safe_volumes: list[dict[str, Any]] = []
    for volume in volumes:
        if not isinstance(volume, dict):
            continue
        safe_volumes.append(
            {
                "id": volume.get("id"),
                "name": volume.get("name"),
                "size": volume.get("size"),
                "dataCenterId": volume.get("dataCenterId"),
            }
        )
    return safe_volumes


def get_template_summary(template_id: str) -> dict[str, Any]:
    settings = resolve_runpod_settings()
    if not settings["has_api_key"]:
        raise ValueError("RunPod API key is missing.")
    cleaned = str(template_id or "").strip()
    if not cleaned:
        return {}
    response = requests.get(
        f"https://rest.runpod.io/v1/templates/{cleaned}",
        headers=_headers(settings["_api_key"]),
        timeout=RUNPOD_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    template = response.json()
    if not isinstance(template, dict):
        return {}
    image_name = str(template.get("imageName") or "")
    return {
        "id": template.get("id"),
        "name": template.get("name"),
        "imageName": image_name,
        "isServerless": template.get("isServerless"),
        "containerDiskInGb": template.get("containerDiskInGb"),
        "volumeMountPath": template.get("volumeMountPath"),
        "temporary_image_warning": image_name.startswith("ttl.sh/") or ":24h" in image_name,
    }
