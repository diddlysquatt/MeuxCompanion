from __future__ import annotations

from typing import Any


NETWORK_VOLUME_USD_PER_GB_MONTH = 0.07


RUNPOD_MODEL_CATALOG: list[dict[str, Any]] = [
    {
        "id": "flux2_dev_reference",
        "label": "FLUX.2 Dev reference realism",
        "track": "realistic",
        "model_family": "flux",
        "role": "best_general_identity",
        "source": "Black Forest Labs",
        "repo": "black-forest-labs/FLUX.2-dev",
        "access": "hf_gated",
        "requires_hf_token": True,
        "storage_path": "/runpod-volume/models/flux2",
        "estimated_size_gb": 24,
        "download_priority": "optional",
        "license_note": "FLUX dev-family weights have non-commercial/self-serve licensing constraints; keep this lane experimental until commercial terms are cleared.",
        "recommended_gpu": "RTX 5090 / A100 80GB",
        "adult_private_capable": True,
        "identity_strategy": "Use one or more base portraits as references, keep denoise/creativity low for expression-only edits, and preserve camera distance.",
        "framing_guidance": "Default to waist-up or three-quarter body. Do not close-crop face packs unless the user asks for face-only.",
        "notes": "Primary target for high-quality realistic companion renders once the RunPod worker has the FLUX.2 Comfy nodes and weights installed.",
    },
    {
        "id": "flux1_kontext_dev_edit",
        "label": "FLUX.1 Kontext Dev identity edit",
        "track": "identity_edit",
        "model_family": "flux",
        "role": "reference_locked_edits",
        "source": "Black Forest Labs",
        "repo": "black-forest-labs/FLUX.1-Kontext-dev",
        "access": "hf_gated",
        "requires_hf_token": True,
        "storage_path": "/runpod-volume/models/flux1-kontext",
        "estimated_size_gb": 22,
        "download_priority": "core",
        "license_note": "FLUX.1 Kontext dev is non-commercial without separate licensing; best for private prototyping and identity-edit evaluation.",
        "recommended_gpu": "RTX 4090+ / RTX 5090 / A100",
        "adult_private_capable": True,
        "identity_strategy": "Best for changing expression, clothing, lighting, or scene while keeping the source character recognizable.",
        "framing_guidance": "Match the input image dimensions and camera distance; expression packs should keep torso and outfit visible.",
        "notes": "The most important workflow for same-character continuity from an existing base portrait.",
    },
    {
        "id": "qwen_image_edit_identity",
        "label": "Qwen Image Edit identity pass",
        "track": "identity_edit",
        "model_family": "qwen-image",
        "role": "appearance_preserving_edit",
        "source": "Qwen",
        "repo": "Qwen/Qwen-Image-Edit",
        "access": "public",
        "requires_hf_token": False,
        "storage_path": "/runpod-volume/models/qwen-image-edit",
        "estimated_size_gb": 58,
        "download_priority": "core",
        "license_note": "Use as the safer commercialization candidate if the selected Qwen weights/license remain Apache/permissive for the chosen model files.",
        "recommended_gpu": "RTX 4090+ / RTX 5090 / A100",
        "adult_private_capable": False,
        "identity_strategy": "Use for appearance-preserving edits and cleanup when prompt following matters more than adult generation.",
        "framing_guidance": "Use explicit camera language: half-body, knees-up, or full-body; avoid portrait-only unless requested.",
        "notes": "Useful as a non-adult cleanup/edit lane and for visual instruction following.",
    },
    {
        "id": "realvisxl_v5_private",
        "label": "RealVisXL V5 private SDXL",
        "track": "realistic",
        "model_family": "sdxl",
        "role": "sdxl_realism_checkpoint",
        "source": "SG161222",
        "repo": "SG161222/RealVisXL_V5.0",
        "access": "public",
        "requires_hf_token": False,
        "storage_path": "/runpod-volume/models/checkpoints/realvisxl_v5_fp16.safetensors",
        "estimated_size_gb": 7,
        "download_priority": "core",
        "license_note": "Community SDXL checkpoint; verify model-card license before commercial hosting.",
        "recommended_gpu": "RTX 3090+ / RTX 4090",
        "adult_private_capable": True,
        "identity_strategy": "Pair with an SDXL identity LoRA, IP-Adapter/InstantID where available, and a low-denoise image-to-image expression workflow.",
        "framing_guidance": "Good for natural waist-up, three-quarter, and full-body realism with conservative negative prompts.",
        "notes": "Practical SDXL realism fallback with a broad LoRA ecosystem.",
    },
    {
        "id": "cyberrealisticxl_private",
        "label": "CyberRealistic XL private SDXL",
        "track": "realistic",
        "model_family": "sdxl",
        "role": "sdxl_alt_realism_checkpoint",
        "source": "cyberdelia",
        "repo": "cyberdelia/CyberRealisticXL",
        "access": "public",
        "requires_hf_token": False,
        "storage_path": "/runpod-volume/models/checkpoints/cyberrealisticXL.safetensors",
        "estimated_size_gb": 7,
        "download_priority": "optional",
        "license_note": "Community SDXL checkpoint; verify model-card license before commercial hosting.",
        "recommended_gpu": "RTX 3090+ / RTX 4090",
        "adult_private_capable": True,
        "identity_strategy": "Use as an alternate realism checkpoint when RealVisXL makes faces too glossy or samey.",
        "framing_guidance": "Add explicit natural camera and body-framing terms to avoid tight face crops.",
        "notes": "Second SDXL realism lane for A/B testing skin texture and face consistency.",
    },
    {
        "id": "illustrious_xl_anime",
        "label": "Illustrious XL anime",
        "track": "anime",
        "model_family": "sdxl",
        "role": "anime_foundation",
        "source": "OnomaAIResearch / Illustrious ecosystem",
        "repo": "OnomaAIResearch/Illustrious-XL-v1.1",
        "access": "public",
        "requires_hf_token": False,
        "storage_path": "/runpod-volume/models/checkpoints/illustrious_xl_v11.safetensors",
        "estimated_size_gb": 7,
        "download_priority": "core",
        "license_note": "Anime SDXL lane; verify model-card license before commercial hosting.",
        "recommended_gpu": "RTX 3090+ / RTX 4090",
        "adult_private_capable": True,
        "identity_strategy": "Use character tags plus an SDXL/anime identity LoRA; keep expression-only denoise low.",
        "framing_guidance": "Use tag-style framing such as upper body, cowboy shot, or full body.",
        "notes": "Primary anime track for expression packs and stylized companions.",
    },
    {
        "id": "animagine_xl_4",
        "label": "Animagine XL 4.0",
        "track": "anime",
        "model_family": "sdxl",
        "role": "anime_polished_alt",
        "source": "cagliostrolab",
        "repo": "cagliostrolab/animagine-xl-4.0",
        "access": "public",
        "requires_hf_token": False,
        "storage_path": "/runpod-volume/models/checkpoints/animagine-xl-4.0-opt.safetensors",
        "estimated_size_gb": 7,
        "download_priority": "optional",
        "license_note": "Anime SDXL lane; verify model-card license before commercial hosting.",
        "recommended_gpu": "RTX 3090+ / RTX 4090",
        "adult_private_capable": True,
        "identity_strategy": "Use with an anime identity/style LoRA for cleaner illustration-style packs.",
        "framing_guidance": "Use explicit booru-style camera tags and avoid face-only unless requested.",
        "notes": "Anime alternate for cleaner, less gritty illustration output.",
    },
    {
        "id": "pony_diffusion_v6_xl",
        "label": "Pony Diffusion V6 XL",
        "track": "semi_real_anime",
        "model_family": "sdxl",
        "role": "tag_prompted_character_art",
        "source": "Pony Diffusion",
        "repo": "6chan/Pony-Diffusion-V6-XL",
        "access": "public",
        "requires_hf_token": False,
        "storage_path": "/runpod-volume/models/checkpoints/ponyDiffusionV6XL.safetensors",
        "estimated_size_gb": 7,
        "download_priority": "optional",
        "license_note": "Tag-prompted anime/semi-real lane; verify model-card license and content policy before commercial hosting.",
        "recommended_gpu": "RTX 3090+ / RTX 4090",
        "adult_private_capable": True,
        "identity_strategy": "Use structured tags and an SDXL identity LoRA; best for stylized character-art experiments, not default realism.",
        "framing_guidance": "Prefer upper body, cowboy shot, or full body tags over close-up portrait tags.",
        "notes": "Optional semi-real/anime lane because prompting conventions differ from normal SDXL.",
    },
]


RUNPOD_UPSCALER_CATALOG: list[dict[str, Any]] = [
    {
        "id": "4x_ultrasharp",
        "label": "4x-UltraSharp",
        "track": "upscale",
        "model_family": "upscale",
        "role": "general_low_cost_upscale",
        "storage_path": "/runpod-volume/models/upscale_models/4x-UltraSharp.pth",
        "access": "public_url",
        "requires_hf_token": False,
        "estimated_size_gb": 1,
        "download_priority": "core",
        "recommended_scale": "2x output by resizing after model pass, not maximum settings",
        "notes": "Good default for realistic and semi-real images when SUPIR would be too slow or expensive.",
    },
    {
        "id": "realesrgan_x4plus_anime_6b",
        "label": "RealESRGAN x4plus anime 6B",
        "track": "upscale",
        "model_family": "upscale",
        "role": "anime_line_art_upscale",
        "storage_path": "/runpod-volume/models/upscale_models/RealESRGAN_x4plus_anime_6B.pth",
        "access": "public_url",
        "requires_hf_token": False,
        "estimated_size_gb": 1,
        "download_priority": "core",
        "recommended_scale": "2x or 4x depending on output target",
        "notes": "Keeps anime and illustration linework cleaner than a photoreal upscaler.",
    },
    {
        "id": "seedvr2_fast",
        "label": "SeedVR2 fast restore",
        "track": "upscale",
        "model_family": "seedvr2",
        "role": "modern_restore_upscale",
        "storage_path": "/runpod-volume/models/seedvr2",
        "access": "public",
        "requires_hf_token": False,
        "estimated_size_gb": 10,
        "download_priority": "core",
        "recommended_scale": "Use 3B FP8 first for cost/speed; keep 7B sharp as an optional premium pass.",
        "notes": "Current ComfyUI docs and recent community workflows point to SeedVR2 as the better modern local restore/upscale lane than making SUPIR the default.",
    },
]


RUNPOD_STORAGE_PLANS: list[dict[str, Any]] = [
    {
        "id": "starter_100gb",
        "label": "Starter 100 GB",
        "size_gb": 100,
        "recommended": False,
        "monthly_budget": "$7 storage + compute",
        "includes_priorities": ["core"],
        "description": "Enough for Qwen edit, one SDXL realism lane, one anime lane, core upscalers, and a small LoRA/control cache. Best when current balance is only around $20.",
    },
    {
        "id": "core_150gb",
        "label": "Core 150 GB",
        "size_gb": 150,
        "recommended": False,
        "monthly_budget": "$10.50 storage + compute",
        "includes_priorities": ["core", "selected_optional"],
        "description": "Works for the core set, but leaves limited room for ComfyUI custom nodes, LoRAs, caches, outputs, and optional models.",
    },
    {
        "id": "balanced_200gb",
        "label": "Balanced 200 GB",
        "size_gb": 200,
        "recommended": True,
        "monthly_budget": "$14 storage + compute",
        "includes_priorities": ["core", "selected_optional", "workspace_headroom"],
        "description": "Recommended first real setup under a $30-40/month personal budget. Fits the core model set plus practical room for optional lanes, LoRAs, custom nodes, caches, and draft outputs.",
    },
    {
        "id": "full_250gb",
        "label": "Full 250 GB",
        "size_gb": 250,
        "recommended": False,
        "monthly_budget": "$17.50 storage + compute",
        "includes_priorities": ["core", "optional"],
        "description": "Comfortable for more Flux/SDXL experiments, but too much fixed storage cost if the monthly budget is tight.",
    },
]


def list_runpod_model_catalog() -> list[dict[str, Any]]:
    return [dict(item) for item in RUNPOD_MODEL_CATALOG]


def runpod_model_catalog_by_id() -> dict[str, dict[str, Any]]:
    return {item["id"]: dict(item) for item in RUNPOD_MODEL_CATALOG}


def list_runpod_upscaler_catalog() -> list[dict[str, Any]]:
    return [dict(item) for item in RUNPOD_UPSCALER_CATALOG]


def estimate_network_volume_monthly_cost(size_gb: int | float) -> float:
    return round(max(0.0, float(size_gb)) * NETWORK_VOLUME_USD_PER_GB_MONTH, 2)


def list_runpod_storage_plans() -> list[dict[str, Any]]:
    plans: list[dict[str, Any]] = []
    for plan in RUNPOD_STORAGE_PLANS:
        size_gb = int(plan["size_gb"])
        plans.append(
            {
                **plan,
                "estimated_monthly_usd": estimate_network_volume_monthly_cost(size_gb),
                "can_grow_later": True,
                "can_shrink_later": False,
            }
        )
    return plans


def build_runpod_storage_estimate(existing_volumes: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    volumes = existing_volumes or []
    existing_size = sum(int(volume.get("size") or 0) for volume in volumes if isinstance(volume, dict))
    core_models = [item for item in RUNPOD_MODEL_CATALOG if item.get("download_priority") == "core"]
    core_upscalers = [item for item in RUNPOD_UPSCALER_CATALOG if item.get("download_priority") == "core"]
    optional_models = [item for item in RUNPOD_MODEL_CATALOG if item.get("download_priority") == "optional"]
    core_size = sum(float(item.get("estimated_size_gb") or 0) for item in [*core_models, *core_upscalers])
    optional_size = sum(float(item.get("estimated_size_gb") or 0) for item in optional_models)
    recommended_items = [*core_models, *core_upscalers]
    public_recommended = [item for item in recommended_items if not item.get("requires_hf_token")]
    gated_recommended = [item for item in recommended_items if item.get("requires_hf_token")]
    return {
        "volume_rate_usd_per_gb_month": NETWORK_VOLUME_USD_PER_GB_MONTH,
        "existing_volume_gb": existing_size,
        "existing_monthly_usd": estimate_network_volume_monthly_cost(existing_size),
        "recommended_plan_id": "balanced_200gb",
        "plans": list_runpod_storage_plans(),
        "core_download_estimated_gb": round(core_size, 1),
        "optional_download_estimated_gb": round(optional_size, 1),
        "recommended_first_download_ids": [item["id"] for item in recommended_items],
        "public_first_download_ids": [item["id"] for item in public_recommended],
        "token_required_first_download_ids": [item["id"] for item in gated_recommended],
        "defer_until_license_or_budget_clear": [item["id"] for item in optional_models if item["id"].startswith("flux2") or item["id"].startswith("cyber")],
    }
