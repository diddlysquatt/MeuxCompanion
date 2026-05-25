from __future__ import annotations

import json
import os
import shutil
import urllib.request
from pathlib import Path

from huggingface_hub import hf_hub_download, snapshot_download


VOLUME_ROOT = Path(os.getenv("LILLY_RUNPOD_VOLUME", "/runpod-volume"))
MODEL_ROOT = VOLUME_ROOT / "models"
MANIFEST_PATH = VOLUME_ROOT / "lilly_bootstrap_manifest.json"


def hf_token() -> str | None:
    for name in ("HF_TOKEN", "HUGGINGFACE_HUB_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HF_API_TOKEN"):
        value = os.getenv(name)
        if value:
            return value
    return None


DOWNLOADS = [
    {
        "id": "realvisxl_v5_fp16",
        "repo": "SG161222/RealVisXL_V5.0",
        "filename": "RealVisXL_V5.0_fp16.safetensors",
        "target": MODEL_ROOT / "checkpoints" / "realvisxl_v5_fp16.safetensors",
        "kind": "hf_file",
        "reason": "SDXL realism fallback with broad LoRA compatibility.",
    },
    {
        "id": "illustrious_xl_v11",
        "repo": "OnomaAIResearch/Illustrious-XL-v1.1",
        "filename": "Illustrious-XL-v1.1.safetensors",
        "target": MODEL_ROOT / "checkpoints" / "illustrious_xl_v11.safetensors",
        "kind": "hf_file",
        "reason": "Primary anime/stylized SDXL lane.",
    },
    {
        "id": "qwen_image_edit",
        "repo": "Qwen/Qwen-Image-Edit",
        "target": MODEL_ROOT / "qwen-image-edit",
        "kind": "hf_snapshot",
        "allow_patterns": [
            "model_index.json",
            "README.md",
            "scheduler/*",
            "processor/*",
            "tokenizer/*",
            "text_encoder/*",
            "transformer/*",
            "vae/*",
        ],
        "reason": "Apache-2.0 identity/edit lane for source-preserving image edits.",
    },
    {
        "id": "seedvr2_3b_fp8",
        "repo": "numz/SeedVR2_comfyUI",
        "filename": "seedvr2_ema_3b_fp8_e4m3fn.safetensors",
        "target": MODEL_ROOT / "seedvr2" / "seedvr2_ema_3b_fp8_e4m3fn.safetensors",
        "kind": "hf_file",
        "reason": "Modern fast conservative image/video restoration upscaler.",
    },
    {
        "id": "seedvr2_vae_fp16",
        "repo": "numz/SeedVR2_comfyUI",
        "filename": "ema_vae_fp16.safetensors",
        "target": MODEL_ROOT / "seedvr2" / "ema_vae_fp16.safetensors",
        "kind": "hf_file",
        "reason": "VAE companion file for SeedVR2 workflows.",
    },
    {
        "id": "ultrasharp_4x",
        "url": "https://huggingface.co/Afizi/4x-UltraSharp.pth/resolve/main/4x-UltraSharp.pth",
        "target": MODEL_ROOT / "upscale_models" / "4x-UltraSharp.pth",
        "kind": "url_file",
        "reason": "Fast general upscale fallback for realistic and semi-real output.",
    },
    {
        "id": "realesrgan_anime_6b",
        "url": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth",
        "target": MODEL_ROOT / "upscale_models" / "RealESRGAN_x4plus_anime_6B.pth",
        "kind": "url_file",
        "reason": "Fast conservative anime/line-art upscale fallback.",
    },
]

GATED_DOWNLOADS = [
    {
        "id": "flux1_kontext_dev",
        "repo": "black-forest-labs/FLUX.1-Kontext-dev",
        "target": MODEL_ROOT / "flux1-kontext",
        "kind": "hf_snapshot",
        "allow_patterns": [
            "README.md",
            "LICENSE.md",
            "model_index.json",
            "ae.safetensors",
            "flux1-kontext-dev.safetensors",
            "scheduler/*",
        ],
        "reason": "Best planned source-image-preserving identity edit lane after Hugging Face terms are accepted.",
    },
]

SKIPPED = [
    {
        "id": "flux1_kontext_dev",
        "repo": "black-forest-labs/FLUX.1-Kontext-dev",
        "reason": "Gated on Hugging Face. Add HF_TOKEN after accepting model terms, then run a gated bootstrap.",
    },
    {
        "id": "civitai_loras",
        "repo": "CivitAI",
        "reason": "Requires a CivitAI API token and explicit model/version download URLs.",
    },
]


def ensure_dirs() -> None:
    for folder in [
        MODEL_ROOT / "checkpoints",
        MODEL_ROOT / "qwen-image-edit",
        MODEL_ROOT / "seedvr2",
        MODEL_ROOT / "upscale_models",
        VOLUME_ROOT / "outputs",
        VOLUME_ROOT / "cache" / "huggingface",
    ]:
        folder.mkdir(parents=True, exist_ok=True)


def copy_file(src: str, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.stat().st_size > 0:
        return
    shutil.copy2(src, target)


def download_url(url: str, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.stat().st_size > 0:
        return
    tmp = target.with_suffix(target.suffix + ".part")
    urllib.request.urlretrieve(url, tmp)
    tmp.replace(target)


def download_item(item: dict) -> dict:
    result = {**item, "status": "pending"}
    try:
        if item["kind"] == "hf_file":
            src = hf_hub_download(
                repo_id=item["repo"],
                filename=item["filename"],
                cache_dir=str(VOLUME_ROOT / "cache" / "huggingface"),
                token=hf_token(),
            )
            copy_file(src, Path(item["target"]))
        elif item["kind"] == "hf_snapshot":
            snapshot_download(
                repo_id=item["repo"],
                local_dir=str(item["target"]),
                local_dir_use_symlinks=False,
                allow_patterns=item.get("allow_patterns"),
                cache_dir=str(VOLUME_ROOT / "cache" / "huggingface"),
                token=hf_token(),
            )
        elif item["kind"] == "url_file":
            download_url(item["url"], Path(item["target"]))
        else:
            raise ValueError(f"unknown download kind: {item['kind']}")
        target = Path(item["target"])
        result.update(
            {
                "status": "ready",
                "target": str(target),
                "bytes": sum(path.stat().st_size for path in target.rglob("*") if path.is_file())
                if target.is_dir()
                else target.stat().st_size,
            }
        )
    except Exception as exc:
        result.update({"status": "failed", "error": str(exc)[:500]})
    return result


def main() -> int:
    ensure_dirs()
    results = [download_item(item) for item in DOWNLOADS]
    gated_results: list[dict] = []
    gated_enabled = os.getenv("LILLY_INCLUDE_GATED", "").strip().lower() in {"1", "true", "yes"}
    if gated_enabled and hf_token():
        gated_results = [download_item(item) for item in GATED_DOWNLOADS]
    skipped = list(SKIPPED)
    if gated_results:
        skipped = [item for item in skipped if item.get("id") != "flux1_kontext_dev"]
    manifest = {
        "volume_root": str(VOLUME_ROOT),
        "model_root": str(MODEL_ROOT),
        "downloads": results,
        "gated_downloads": gated_results,
        "skipped": skipped,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))
    all_results = [*results, *gated_results]
    return 1 if any(item["status"] == "failed" and not item.get("optional") for item in all_results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
