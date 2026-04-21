import json
import os
import uuid
from pathlib import Path
from urllib.parse import urlparse

import requests

from backend.services.config import load_config


def _asset_root() -> Path:
    config = load_config()
    asset_dir = config.get("avatar", {}).get("asset_dir", "data/avatar_assets/lilly")
    root = Path(__file__).parent.parent.parent / asset_dir
    root.mkdir(parents=True, exist_ok=True)
    return root


def _get_fal_key() -> str | None:
    config = load_config()
    avatar = config.get("avatar", {})
    return (
        os.getenv("FAL_KEY")
        or os.getenv("FAL_API_KEY")
        or avatar.get("fal_api_key")
        or os.getenv("LILLY_FAL_API_KEY")
    )


def _download_image(url: str, asset_id: str) -> Path:
    response = requests.get(url, timeout=60)
    response.raise_for_status()
    suffix = Path(urlparse(url).path).suffix or ".jpg"
    file_path = _asset_root() / f"{asset_id}{suffix}"
    file_path.write_bytes(response.content)
    return file_path


def _metadata_path(asset_id: str) -> Path:
    return _asset_root() / f"{asset_id}.json"


def _infer_category(tags: list[str] | None) -> str:
    normalized = {str(tag).strip().lower() for tag in tags or [] if str(tag).strip()}
    for category in ("canonical", "casual", "office", "teasing", "soft"):
        if category in normalized:
            return category
    if "default" in normalized or "portrait" in normalized:
        return "canonical"
    return "casual"


def _normalize_record(record: dict) -> dict:
    tags = [str(tag).strip() for tag in record.get("tags", []) if str(tag).strip()]
    normalized = {**record}
    normalized["tags"] = tags
    normalized["category"] = record.get("category") or _infer_category(tags)
    normalized["is_primary"] = bool(record.get("is_primary"))
    return normalized


def list_avatar_assets() -> list[dict]:
    assets: list[dict] = []
    for metadata_file in sorted(_asset_root().glob("*.json"), reverse=True):
        try:
            record = json.loads(metadata_file.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        assets.append(_normalize_record(record))
    if assets and not any(item.get("is_primary") for item in assets):
        for asset in assets:
            if asset.get("category") == "canonical":
                asset["is_primary"] = True
                break
        else:
            assets[0]["is_primary"] = True

    assets.sort(
        key=lambda item: (
            0 if item.get("is_primary") else 1,
            0 if item.get("category") == "canonical" else 1,
            item.get("id", ""),
        )
    )
    return assets


def _save_asset_record(record: dict) -> dict:
    normalized = _normalize_record(record)
    if normalized.get("is_primary"):
        for other in list_avatar_assets():
            if other["id"] == normalized["id"]:
                continue
            other["is_primary"] = False
            _metadata_path(other["id"]).write_text(json.dumps(_normalize_record(other), indent=2), encoding="utf-8")
    _metadata_path(normalized["id"]).write_text(json.dumps(normalized, indent=2), encoding="utf-8")
    return normalized


def get_avatar_asset(asset_id: str) -> dict | None:
    path = _metadata_path(asset_id)
    if not path.exists():
        return None
    try:
        return _normalize_record(json.loads(path.read_text(encoding="utf-8")))
    except json.JSONDecodeError:
        return None


def update_avatar_asset_meta(
    asset_id: str,
    *,
    category: str | None = None,
    is_primary: bool | None = None,
) -> dict:
    record = get_avatar_asset(asset_id)
    if not record:
        raise RuntimeError(f"Avatar asset not found: {asset_id}")

    if category:
        record["category"] = category
    if is_primary is not None:
        record["is_primary"] = bool(is_primary)

    if is_primary:
        for other in list_avatar_assets():
            if other["id"] == asset_id:
                continue
            other["is_primary"] = False
            _metadata_path(other["id"]).write_text(json.dumps(_normalize_record(other), indent=2), encoding="utf-8")

    return _save_asset_record(record)


def _fal_request(model_id: str, payload: dict) -> dict:
    fal_key = _get_fal_key()
    if not fal_key:
        raise RuntimeError("FAL API key is not configured.")

    response = requests.post(
        f"https://fal.run/{model_id}",
        headers={
            "Authorization": f"Key {fal_key}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=180,
    )
    if response.status_code >= 400:
        raise RuntimeError(f"fal request failed: {response.status_code} {response.text[:400]}")
    return response.json()


def generate_base_avatar(
    prompt: str,
    reference_image_urls: list[str] | None = None,
    tags: list[str] | None = None,
    aspect_ratio: str = "3:4",
) -> dict:
    config = load_config()
    avatar = config.get("avatar", {})
    configured_model = avatar.get("default_model", "fal-ai/ideogram/character")
    model_id = configured_model

    if reference_image_urls:
        payload = {
            "prompt": prompt,
            "reference_image_urls": reference_image_urls,
            "num_images": 1,
            "image_size": "portrait_4_3",
            "style": "REALISTIC",
            "expand_prompt": True,
        }
    else:
        model_id = "fal-ai/flux-pro/kontext/text-to-image"
        payload = {
            "prompt": prompt,
            "num_images": 1,
            "aspect_ratio": aspect_ratio,
            "output_format": "jpeg",
            "safety_tolerance": "2",
        }

    result = _fal_request(model_id, payload)
    first_image = (result.get("images") or [{}])[0]
    image_url = first_image.get("url")
    if not image_url:
        raise RuntimeError("fal response did not include an image URL.")

    asset_id = f"lilly_{uuid.uuid4().hex[:12]}"
    file_path = _download_image(image_url, asset_id)
    record = {
        "id": asset_id,
        "kind": "base",
        "model": model_id,
        "prompt": prompt,
        "tags": tags or ["default"],
        "category": _infer_category(tags or ["default"]),
        "is_primary": "canonical" in {tag.strip().lower() for tag in tags or []},
        "source_url": image_url,
        "local_url": f"/generated/avatar/{file_path.name}",
        "local_path": str(file_path),
        "width": first_image.get("width"),
        "height": first_image.get("height"),
        "seed": result.get("seed"),
        "parent_asset_id": None,
    }
    return _save_asset_record(record)


def edit_avatar_asset(
    prompt: str,
    asset_id: str,
    tags: list[str] | None = None,
    model_id: str | None = None,
) -> dict:
    source = get_avatar_asset(asset_id)
    if not source:
        raise RuntimeError(f"Avatar asset not found: {asset_id}")

    config = load_config()
    avatar = config.get("avatar", {})
    selected_model = model_id or avatar.get("edit_model", "fal-ai/flux-pro/kontext")
    image_url = source.get("source_url")
    if not image_url:
        raise RuntimeError("Selected asset does not have a source URL for editing.")

    result = _fal_request(
        selected_model,
        {
            "prompt": prompt,
            "image_url": image_url,
            "num_images": 1,
            "output_format": "jpeg",
            "safety_tolerance": "2",
        },
    )
    first_image = (result.get("images") or [{}])[0]
    edited_url = first_image.get("url")
    if not edited_url:
        raise RuntimeError("fal edit response did not include an image URL.")

    new_asset_id = f"lilly_{uuid.uuid4().hex[:12]}"
    file_path = _download_image(edited_url, new_asset_id)
    record = {
        "id": new_asset_id,
        "kind": "edit",
        "model": selected_model,
        "prompt": prompt,
        "tags": tags or ["variant"],
        "category": _infer_category(tags or ["variant"]),
        "is_primary": False,
        "source_url": edited_url,
        "local_url": f"/generated/avatar/{file_path.name}",
        "local_path": str(file_path),
        "width": first_image.get("width"),
        "height": first_image.get("height"),
        "seed": result.get("seed"),
        "parent_asset_id": asset_id,
    }
    return _save_asset_record(record)
