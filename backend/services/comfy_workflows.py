from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from backend.services.config import ROOT_DIR, load_config
from backend.services.runpod_model_catalog import runpod_model_catalog_by_id


WORKFLOW_ROOT = ROOT_DIR / "workflows" / "comfyui"


def list_workflow_profiles() -> dict[str, dict[str, Any]]:
    """Return configured ComfyUI workflow profiles for RunPod jobs."""
    workflows = load_config().get("runpod", {}).get("workflows", {})
    return workflows if isinstance(workflows, dict) else {}


def _resolve_workflow_profile(workflow_id: str | None = None) -> tuple[str, dict[str, Any], Path]:
    config = load_config().get("runpod", {})
    resolved_id = workflow_id or config.get("default_workflow") or "lilly_flux_lora_portrait"
    workflows = list_workflow_profiles()
    profile = workflows.get(resolved_id)
    if not isinstance(profile, dict):
        raise ValueError(f"Unknown RunPod workflow profile: {resolved_id}")
    workflow_file = str(profile.get("workflow_file") or "").strip()
    if not workflow_file:
        raise ValueError(f"RunPod workflow profile has no workflow file: {resolved_id}")

    path = ROOT_DIR / workflow_file
    if not path.exists():
        raise FileNotFoundError(f"ComfyUI workflow template not found: {path}")
    return resolved_id, profile, path


def workflow_template_metadata(workflow_id: str | None = None) -> dict[str, Any]:
    """Return stable version metadata for a ComfyUI workflow template."""
    resolved_id, profile, path = _resolve_workflow_profile(workflow_id)
    content = path.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    return {
        "workflow_id": resolved_id,
        "workflow_file": str(path.relative_to(ROOT_DIR)),
        "workflow_version": str(profile.get("version") or digest[:12]),
        "workflow_sha256": digest,
    }


def workflow_profile_summary(workflow_id: str | None = None) -> dict[str, Any]:
    resolved_id, profile, _ = _resolve_workflow_profile(workflow_id)
    metadata = workflow_template_metadata(resolved_id)
    defaults = profile.get("generation_defaults", {})
    if not isinstance(defaults, dict):
        defaults = {}
    model_key = str(profile.get("model_key") or "").strip()
    catalog_item = runpod_model_catalog_by_id().get(model_key, {}) if model_key else {}
    return {
        "id": resolved_id,
        "label": profile.get("label") or resolved_id,
        "engine": profile.get("engine") or "comfyui",
        "model_family": str(profile.get("model_family") or "unknown").lower(),
        "model_key": model_key,
        "base_model": profile.get("base_model") or catalog_item.get("label") or "",
        "model_repo": profile.get("model_repo") or catalog_item.get("repo") or "",
        "storage_path": profile.get("storage_path") or catalog_item.get("storage_path") or "",
        "identity_strategy": profile.get("identity_strategy") or catalog_item.get("identity_strategy") or "",
        "framing_guidance": profile.get("framing_guidance") or catalog_item.get("framing_guidance") or "",
        "adult_private_capable": bool(profile.get("adult_private_capable", catalog_item.get("adult_private_capable", False))),
        "purpose": profile.get("purpose") or "",
        "recommended_for": profile.get("recommended_for") or [],
        "quality_tier": profile.get("quality_tier") or "custom",
        "supports_loras": bool(profile.get("supports_loras", False)),
        "supports_image_reference": bool(profile.get("supports_image_reference", False)),
        "preferred_lora_categories": profile.get("preferred_lora_categories") or [],
        "generation_defaults": defaults,
        **metadata,
    }


def list_workflow_profile_summaries() -> dict[str, dict[str, Any]]:
    return {workflow_id: workflow_profile_summary(workflow_id) for workflow_id in list_workflow_profiles()}


def load_workflow_template(workflow_id: str | None = None) -> dict[str, Any]:
    """Load a ComfyUI API workflow JSON template from the configured profile."""
    _, _, path = _resolve_workflow_profile(workflow_id)
    return json.loads(path.read_text(encoding="utf-8"))


def _set_node_input(workflow: dict[str, Any], class_type: str, key: str, value: Any, *, title_contains: str | None = None) -> None:
    for node in workflow.values():
        if not isinstance(node, dict) or node.get("class_type") != class_type:
            continue
        title = str((node.get("_meta") or {}).get("title") or "").lower()
        if title_contains and title_contains.lower() not in title:
            continue
        inputs = node.setdefault("inputs", {})
        if isinstance(inputs, dict) and key in inputs:
            inputs[key] = value


def _normalize_lora_stack(loras: list[dict[str, Any]] | None, model_family: str) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for item in loras or []:
        if not isinstance(item, dict):
            continue
        path = str(item.get("path") or item.get("url") or "").strip()
        if not path:
            continue
        try:
            scale = float(item.get("scale", item.get("weight", 0.85)))
        except (TypeError, ValueError):
            scale = 0.85
        normalized.append(
            {
                "id": str(item.get("id") or item.get("label") or path).strip(),
                "label": str(item.get("label") or item.get("name") or path.split("/")[-1]).strip(),
                "path": path,
                "scale": max(-2.0, min(2.0, scale)),
                "model_family": str(item.get("model_family") or item.get("modelFamily") or model_family or "unknown").lower(),
                "trigger_words": item.get("trigger_words") or item.get("triggerWords") or [],
                "category": str(item.get("category") or "style"),
            }
        )
    return normalized


def _resolved_generation_value(profile: dict[str, Any], key: str, explicit: Any) -> Any:
    if explicit is not None:
        return explicit
    defaults = profile.get("generation_defaults", {})
    if isinstance(defaults, dict):
        return defaults.get(key)
    return None


def validate_runpod_comfy_request(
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
    profile = workflow_profile_summary(workflow_id)
    model_family = str(profile.get("model_family") or "unknown").lower()
    normalized_loras = _normalize_lora_stack(loras, model_family)
    errors: list[str] = []
    warnings: list[str] = []

    if normalized_loras and not profile.get("supports_loras"):
        errors.append(f"{profile['label']} does not support LoRA stacks.")
    if reference_image_urls and not profile.get("supports_image_reference"):
        warnings.append(f"{profile['label']} does not have a reference-image node wired yet; references are passed as metadata only.")

    for lora in normalized_loras:
        family = str(lora.get("model_family") or "unknown").lower()
        if family not in {"unknown", model_family}:
            errors.append(f"{lora['label']} is tagged for {family}, but {profile['label']} uses {model_family}.")
        path = str(lora.get("path") or "").strip()
        if path.startswith(("http://", "https://")):
            lower = path.lower()
            if "civitai.com/models/" in lower or "civitai.red/models/" in lower:
                warnings.append(f"{lora['label']} looks like a CivitAI page URL; RunPod needs a direct download URL or local file.")
            elif not any(marker in lower for marker in (".safetensors", "/resolve/", "/api/download/")):
                warnings.append(f"{lora['label']} may not be a direct LoRA file URL.")
        elif path:
            local_path = Path(path).expanduser()
            if not local_path.exists():
                warnings.append(f"{lora['label']} local file is not present on this Windows machine: {path}")

    resolved_controls = {
        "width": _resolved_generation_value(profile, "width", width),
        "height": _resolved_generation_value(profile, "height", height),
        "steps": _resolved_generation_value(profile, "steps", steps),
        "cfg": _resolved_generation_value(profile, "cfg", cfg),
    }
    if resolved_controls["width"] and int(resolved_controls["width"]) % 8 != 0:
        warnings.append("Width should be divisible by 8 for ComfyUI latent workflows.")
    if resolved_controls["height"] and int(resolved_controls["height"]) % 8 != 0:
        warnings.append("Height should be divisible by 8 for ComfyUI latent workflows.")
    if resolved_controls["steps"] and int(resolved_controls["steps"]) > 45:
        warnings.append("High step counts increase RunPod time/cost; use only for final renders.")

    return {
        "ok": not errors,
        "errors": errors,
        "warnings": warnings,
        "workflow": profile,
        "resolved_controls": resolved_controls,
        "lora_stack": normalized_loras,
    }


def _apply_generation_values(
    workflow: dict[str, Any],
    *,
    checkpoint_name: str | None,
    prompt: str,
    negative_prompt: str,
    seed: int | None,
    width: int | None,
    height: int | None,
    steps: int | None,
    cfg: float | None,
) -> dict[str, Any]:
    if checkpoint_name:
        _set_node_input(workflow, "CheckpointLoaderSimple", "ckpt_name", checkpoint_name)
    _set_node_input(workflow, "CLIPTextEncode", "text", prompt, title_contains="positive")
    _set_node_input(workflow, "CLIPTextEncode", "text", negative_prompt, title_contains="negative")
    if seed is not None:
        _set_node_input(workflow, "KSampler", "seed", seed)
    if steps is not None:
        _set_node_input(workflow, "KSampler", "steps", steps)
    if cfg is not None:
        _set_node_input(workflow, "KSampler", "cfg", cfg)
    if width is not None:
        _set_node_input(workflow, "EmptyLatentImage", "width", width)
    if height is not None:
        _set_node_input(workflow, "EmptyLatentImage", "height", height)
    return workflow


def _checkpoint_name_from_profile(profile: dict[str, Any]) -> str | None:
    value = str(profile.get("checkpoint_name") or "").strip()
    if value:
        return value
    storage_path = str(profile.get("storage_path") or "").strip()
    if storage_path.lower().endswith((".safetensors", ".ckpt", ".pt")):
        return Path(storage_path).name
    return None


def build_runpod_comfy_payload(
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
    """Build the worker-comfyui payload expected by RunPod Serverless."""
    validation = validate_runpod_comfy_request(
        workflow_id=workflow_id,
        width=width,
        height=height,
        steps=steps,
        cfg=cfg,
        loras=loras,
        reference_image_urls=reference_image_urls,
    )
    if not validation["ok"]:
        raise ValueError("; ".join(validation["errors"]))
    workflow_meta = workflow_template_metadata(validation["workflow"]["id"])
    workflow = load_workflow_template(workflow_meta["workflow_id"])
    workflows = list_workflow_profiles()
    profile = workflows.get(workflow_meta["workflow_id"], {})
    model_family = str(profile.get("model_family") or "").lower()
    normalized_loras = _normalize_lora_stack(loras, model_family)
    controls = validation["resolved_controls"]
    width = controls["width"]
    height = controls["height"]
    steps = controls["steps"]
    cfg = controls["cfg"]
    workflow = _apply_generation_values(
        workflow,
        checkpoint_name=_checkpoint_name_from_profile(profile),
        prompt=prompt,
        negative_prompt=negative_prompt,
        seed=seed,
        width=width,
        height=height,
        steps=steps,
        cfg=cfg,
    )
    input_payload: dict[str, Any] = {
        "workflow": workflow,
        "comfy_workflow": workflow,
        "workflow_id": workflow_meta["workflow_id"],
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "metadata": {
            **workflow_meta,
            "model_family": model_family,
            "seed": seed,
            "width": width,
            "height": height,
            "steps": steps,
            "cfg": cfg,
            "loras": normalized_loras,
            "reference_image_urls": reference_image_urls or [],
            "client": client_metadata or {},
        },
        "lora_stack": normalized_loras,
        "template_values": {
            "prompt": prompt,
            "negative_prompt": negative_prompt,
            "seed": seed,
            "width": width,
            "height": height,
            "steps": steps,
            "cfg": cfg,
        },
    }
    # The default worker-comfyui path consumes an input object containing the
    # workflow. These extra fields are for our own worker/template shim when we
    # add node substitution for prompts, LoRAs, and generation controls.
    if seed is not None:
        input_payload["seed"] = seed
    if width is not None:
        input_payload["width"] = width
    if height is not None:
        input_payload["height"] = height
    if steps is not None:
        input_payload["steps"] = steps
    if cfg is not None:
        input_payload["cfg"] = cfg
    if normalized_loras:
        input_payload["loras"] = normalized_loras
    if reference_image_urls:
        input_payload["reference_image_urls"] = reference_image_urls
    return {"input": input_payload}
