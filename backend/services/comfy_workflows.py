from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from backend.services.config import ROOT_DIR, load_config


WORKFLOW_ROOT = ROOT_DIR / "workflows" / "comfyui"


def list_workflow_profiles() -> dict[str, dict[str, Any]]:
    """Return configured ComfyUI workflow profiles for RunPod jobs."""
    workflows = load_config().get("runpod", {}).get("workflows", {})
    return workflows if isinstance(workflows, dict) else {}


def load_workflow_template(workflow_id: str | None = None) -> dict[str, Any]:
    """Load a ComfyUI API workflow JSON template from the configured profile."""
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
    return json.loads(path.read_text(encoding="utf-8"))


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
) -> dict[str, Any]:
    """Build the worker-comfyui payload expected by RunPod Serverless."""
    workflow = load_workflow_template(workflow_id)
    input_payload: dict[str, Any] = {
        "workflow": workflow,
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "metadata": {
            "workflow_id": workflow_id,
            "seed": seed,
            "width": width,
            "height": height,
            "steps": steps,
            "cfg": cfg,
            "loras": loras or [],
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
    if loras:
        input_payload["loras"] = loras
    return {"input": input_payload}

