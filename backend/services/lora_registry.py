from __future__ import annotations

from typing import Any

from backend.services.config import load_config


CURATED_LORA_REGISTRY: list[dict[str, Any]] = [
    {
        "id": "flux_realism_xlabs",
        "label": "Flux Realism (XLabs)",
        "category": "realism",
        "modelFamily": "flux",
        "path": "https://huggingface.co/XLabs-AI/flux-RealismLora/resolve/main/lora.safetensors",
        "defaultScale": 0.9,
        "source": "HuggingFace",
        "installed": False,
        "safety": "general",
        "blurb": "Photoreal skin, lighting, and natural camera texture for Flux portraits.",
    },
    {
        "id": "flux_anti_blur_shakker",
        "label": "Flux Anti-Blur",
        "category": "detail",
        "modelFamily": "flux",
        "path": "https://huggingface.co/Shakker-Labs/FLUX.1-dev-LoRA-AntiBlur/resolve/main/FLUX-dev-lora-AntiBlur.safetensors",
        "defaultScale": 0.55,
        "source": "HuggingFace",
        "installed": False,
        "safety": "general",
        "blurb": "Sharper facial detail and fewer soft/mushy outputs. Keep weight subtle.",
    },
    {
        "id": "flux_add_details_shakker",
        "label": "Flux Add Details",
        "category": "detail",
        "modelFamily": "flux",
        "path": "https://huggingface.co/Shakker-Labs/FLUX.1-dev-LoRA-add-details/resolve/main/FLUX-dev-lora-add_details.safetensors",
        "defaultScale": 0.65,
        "source": "HuggingFace",
        "installed": False,
        "safety": "general",
        "blurb": "Adds fabric, jewelry, hair, and skin micro-detail.",
    },
    {
        "id": "flux_amateur_photo",
        "label": "Flux Casual Photo",
        "category": "realism",
        "modelFamily": "flux",
        "path": "https://huggingface.co/strangerzonehf/Flux-Super-Realism-LoRA/resolve/main/super-realism.safetensors",
        "defaultScale": 0.8,
        "source": "HuggingFace",
        "installed": False,
        "safety": "general",
        "blurb": "Casual phone-camera realism for less studio-polished looks.",
    },
    {
        "id": "flux_anime_alvdansen",
        "label": "Flux Anime Style",
        "category": "style",
        "modelFamily": "flux",
        "path": "https://huggingface.co/alvdansen/sonny-anime-fixed/resolve/main/araminta_k_sonnyanime_fluxd_fixed.safetensors",
        "defaultScale": 0.95,
        "source": "HuggingFace",
        "installed": False,
        "safety": "general",
        "blurb": "Stylized anime/illustration direction for non-realistic companion variants.",
    },
    {
        "id": "sdxl_identity_slot",
        "label": "SDXL Identity LoRA Slot",
        "category": "identity",
        "modelFamily": "sdxl",
        "path": "",
        "defaultScale": 0.8,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Paste or import a trained Lilly identity LoRA here after training/export.",
    },
    {
        "id": "flux_identity_slot",
        "label": "Flux Identity LoRA Slot",
        "category": "identity",
        "modelFamily": "flux",
        "path": "",
        "defaultScale": 0.75,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Use for a trained Flux identity adapter once one exists.",
    },
    {
        "id": "civitai_flux_outfit_slot",
        "label": "CivitAI Flux Outfit Slot",
        "category": "outfit",
        "modelFamily": "flux",
        "path": "",
        "defaultScale": 0.7,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Paste a direct CivitAI download URL for wardrobe/outfit adapters.",
    },
    {
        "id": "civitai_flux_pose_slot",
        "label": "CivitAI Flux Pose Slot",
        "category": "pose",
        "modelFamily": "flux",
        "path": "",
        "defaultScale": 0.65,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Use for pose/framing LoRAs. Direct download URL required.",
    },
    {
        "id": "civitai_sdxl_expression_slot",
        "label": "CivitAI SDXL Expression Slot",
        "category": "expression",
        "modelFamily": "sdxl",
        "path": "",
        "defaultScale": 0.6,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Use for smile, blush, talking, and facial expression adapters.",
    },
    {
        "id": "civitai_flux_lighting_slot",
        "label": "CivitAI Flux Lighting Slot",
        "category": "lighting",
        "modelFamily": "flux",
        "path": "",
        "defaultScale": 0.45,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Use for bedroom, office, neon, cinematic, or soft-light adapters.",
    },
    {
        "id": "civitai_sdxl_environment_slot",
        "label": "CivitAI SDXL Environment Slot",
        "category": "environment",
        "modelFamily": "sdxl",
        "path": "",
        "defaultScale": 0.55,
        "source": "user-supplied",
        "installed": False,
        "safety": "user_supplied",
        "blurb": "Use for location/background adapters when building scene packs.",
    },
]


def list_lora_registry() -> list[dict[str, Any]]:
    configured = load_config().get("runpod", {}).get("lora_registry", [])
    by_id = {item["id"]: dict(item) for item in CURATED_LORA_REGISTRY}
    if isinstance(configured, list):
        for item in configured:
            if not isinstance(item, dict):
                continue
            item_id = str(item.get("id") or item.get("path") or "").strip()
            if not item_id:
                continue
            by_id[item_id] = {**by_id.get(item_id, {}), **item, "id": item_id}
    return list(by_id.values())
