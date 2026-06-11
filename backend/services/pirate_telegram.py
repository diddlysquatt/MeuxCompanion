from __future__ import annotations

import asyncio
import json
import os
import re
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

import requests
from PIL import Image

try:  # Telethon is optional until the user configures Telegram login.
    from telethon import TelegramClient
    from telethon.errors import SessionPasswordNeededError
except Exception:  # pragma: no cover - exercised by dependency-free installs
    TelegramClient = None  # type: ignore[assignment]
    SessionPasswordNeededError = Exception  # type: ignore[assignment]

from backend.services.avatar_assets import IMAGE_FILE_SUFFIXES, get_avatar_asset
from backend.services.config import ROOT_DIR, load_config
from backend.services.graydient_image import (
    _job_expected_images,
    _read_job_record,
    _result_root,
    _sanitize_response,
    _write_job_record,
    resolve_graydient_settings,
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _collapse_username(value: str | None) -> str:
    cleaned = str(value or "piratediffusion_bot").strip()
    cleaned = cleaned.lstrip("@")
    return cleaned or "piratediffusion_bot"


def _telegram_asset_quality(path: Path) -> dict[str, Any]:
    metadata: dict[str, Any] = {
        "quality_status": "unknown",
        "quality_warnings": [],
    }
    warnings: list[str] = []
    try:
        with Image.open(path) as image:
            width, height = image.size
    except Exception:
        metadata["quality_warnings"] = ["Could not inspect Telegram image dimensions."]
        return metadata

    size_bytes = path.stat().st_size if path.exists() else 0
    metadata.update({"width": width, "height": height, "bytes": size_bytes})
    if min(width, height) < 768:
        warnings.append("Telegram returned a compressed preview; use Download or HighDef before importing as a look.")
    if size_bytes and size_bytes < 50_000:
        warnings.append("Telegram file size is very small, so this is probably not the full-quality image.")
    metadata["quality_status"] = "preview" if warnings else "usable"
    metadata["quality_warnings"] = warnings
    return metadata


def _safe_job_id(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_.-]+", "_", str(value or "").strip())
    return cleaned.strip("._") or "pirate_job"


def _message_webview_urls(message: Any) -> list[str]:
    markup = getattr(message, "reply_markup", None)
    rows = getattr(markup, "rows", []) if markup else []
    urls: list[str] = []
    for row in rows or []:
        for button in getattr(row, "buttons", []) or []:
            url = str(getattr(button, "url", "") or "").strip()
            if not url.startswith(("http://", "https://")):
                continue
            host = urlparse(url).netloc.lower()
            if "graydient.ai" not in host and "piratediffusion" not in host:
                continue
            if url not in urls:
                urls.append(url)
    return urls


def _extract_webview_image_urls(html: str, page_url: str) -> list[str]:
    candidates: list[str] = []
    patterns = [
        r"<img[^>]+src=[\"']([^\"']+)",
        r"https?://[^\"'\s<>]+(?:png|jpe?g|webp)(?:\?[^\"'\s<>]*)?",
        r"url\([\"']?([^\)\"']+(?:png|jpe?g|webp)[^\)\"']*)",
    ]
    for pattern in patterns:
        candidates.extend(re.findall(pattern, html, flags=re.IGNORECASE))

    page_host = urlparse(page_url).netloc.lower()
    strict: list[str] = []
    fallback: list[str] = []
    for candidate in candidates:
        url = urljoin(page_url, str(candidate).replace("&amp;", "&"))
        lowered = url.lower()
        if not any(suffix in urlparse(url).path.lower() for suffix in IMAGE_FILE_SUFFIXES):
            continue
        if any(skip in lowered for skip in ("graydient-135", "youtube.svg", "reddit.svg")):
            continue
        host = urlparse(url).netloc.lower()
        # Fallback: any rendered image hosted on the page/graydient/CDN host. The
        # exact CDN path ("thumb/render", "/renders") changes over time, so we no
        # longer drop everything that doesn't match those literals — that was
        # leaving completed jobs silently stuck in TELEGRAM_WAITING.
        if host == page_host or "graydient" in host or "s3" in host or "cdn" in host:
            if url not in fallback:
                fallback.append(url)
        if "thumb/render" in lowered or "/renders" in lowered:
            if url not in strict:
                strict.append(url)

    urls = strict or fallback
    full_size = [url for url in urls if "/renders" in url.lower() and "thumb/render" not in url.lower()]
    return full_size or urls


def _download_webview_assets(
    *,
    page_url: str,
    root: Path,
    job_id: str,
    telegram_message_id: int,
    expected_images: int,
    debug: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    def _note(reason: str, **extra: Any) -> None:
        if debug is not None:
            debug.append({"page_url": page_url, "reason": reason, **extra})

    try:
        page = requests.get(page_url, timeout=20)
        page.raise_for_status()
    except requests.RequestException as exc:
        _note("page_fetch_failed", error=str(exc))
        return []

    image_urls = _extract_webview_image_urls(page.text, page_url)
    if not image_urls:
        _note("no_image_urls_found", html_length=len(page.text or ""))
    downloaded: list[dict[str, Any]] = []
    for index, image_url in enumerate(image_urls[: max(1, min(8, expected_images))], start=1):
        suffix = Path(urlparse(image_url).path).suffix.lower()
        if suffix not in IMAGE_FILE_SUFFIXES:
            suffix = ".jpg"
        output_path = root / f"{_safe_job_id(job_id)}_webview_{telegram_message_id}_{index}{suffix}"
        try:
            response = requests.get(image_url, timeout=45)
            response.raise_for_status()
            content_type = str(response.headers.get("content-type") or "").lower()
            if "image" not in content_type and suffix not in IMAGE_FILE_SUFFIXES:
                continue
            output_path.write_bytes(response.content)
        except requests.RequestException as exc:
            _note("image_download_failed", image_url=image_url, error=str(exc))
            continue
        quality = _telegram_asset_quality(output_path)
        downloaded.append(
            {
                "path": str(output_path),
                "local_url": f"/generated/pirate/{output_path.name}",
                "source": "graydient_webview",
                "telegram_message_id": telegram_message_id,
                "bot_username": "piratediffusion_bot",
                **quality,
            }
        )
    return downloaded


def _coerce_int(value: Any) -> int | None:
    try:
        if value is None or value == "":
            return None
        return int(value)
    except (TypeError, ValueError):
        return None


def resolve_pirate_telegram_settings() -> dict[str, Any]:
    config = load_config()
    graydient = config.get("graydient", {}) if isinstance(config.get("graydient"), dict) else {}
    telegram = graydient.get("telegram", {}) if isinstance(graydient.get("telegram"), dict) else {}

    api_id = (
        os.getenv("TELEGRAM_API_ID")
        or os.getenv("PIRATE_TELEGRAM_API_ID")
        or os.getenv("GRAYDIENT_TELEGRAM_API_ID")
        or telegram.get("api_id")
    )
    api_hash = (
        os.getenv("TELEGRAM_API_HASH")
        or os.getenv("PIRATE_TELEGRAM_API_HASH")
        or os.getenv("GRAYDIENT_TELEGRAM_API_HASH")
        or telegram.get("api_hash")
    )
    phone = (
        os.getenv("TELEGRAM_PHONE")
        or os.getenv("PIRATE_TELEGRAM_PHONE")
        or os.getenv("GRAYDIENT_TELEGRAM_PHONE")
        or telegram.get("phone")
    )
    bot_username = (
        os.getenv("PIRATE_TELEGRAM_BOT_USERNAME")
        or os.getenv("GRAYDIENT_TELEGRAM_BOT_USERNAME")
        or telegram.get("bot_username")
        or "piratediffusion_bot"
    )
    session_path = str(telegram.get("session_path") or "data/pirate_results/telegram/pirate_telegram.session")
    session = Path(session_path)
    if not session.is_absolute():
        session = ROOT_DIR / session
    session.parent.mkdir(parents=True, exist_ok=True)
    return {
        "enabled": bool(telegram.get("enabled", False)),
        "auto_send": bool(telegram.get("auto_send", False)),
        "bot_username": _collapse_username(str(bot_username)),
        "api_id": _coerce_int(api_id),
        "api_hash": str(api_hash or "").strip(),
        "phone": str(phone or "").strip(),
        "session_path": str(session),
        "poll_timeout_seconds": int(telegram.get("poll_timeout_seconds") or 180),
        "poll_interval_seconds": int(telegram.get("poll_interval_seconds") or 5),
        "stale_after_minutes": int(telegram.get("stale_after_minutes") or 8),
        # How many render jobs may be in flight to the bot at once. 0/unset =>
        # _max_concurrent_telegram_jobs() default. Graydient is a shared queue
        # farm, so a small fan-out is fine; raise/lower per plan tolerance.
        "max_concurrent": int(telegram.get("max_concurrent") or 0),
        "telethon_installed": TelegramClient is not None,
    }


def _public_settings(settings: dict[str, Any]) -> dict[str, Any]:
    return {
        "enabled": bool(settings.get("enabled")),
        "auto_send": bool(settings.get("auto_send")),
        "bot_username": settings.get("bot_username") or "piratediffusion_bot",
        "has_api_id": bool(settings.get("api_id")),
        "has_api_hash": bool(settings.get("api_hash")),
        "has_phone": bool(settings.get("phone")),
        "session_path": settings.get("session_path"),
        "telethon_installed": bool(settings.get("telethon_installed")),
    }


def _pending_auth_path(settings: dict[str, Any]) -> Path:
    return _result_root(resolve_graydient_settings()) / "telegram" / "pending_auth.json"


def _run(coro):
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    raise RuntimeError("Telegram bridge cannot run from an already-running event loop in this endpoint.")


def _require_client(settings: dict[str, Any]):
    if TelegramClient is None:
        raise RuntimeError("Telethon is not installed. Run `python -m pip install -r requirements.txt`.")
    if not settings.get("api_id") or not settings.get("api_hash"):
        raise RuntimeError("Telegram API ID and API hash are required. Create them at my.telegram.org/apps.")
    return TelegramClient(settings["session_path"], settings["api_id"], settings["api_hash"])


async def _authorized_client(settings: dict[str, Any]):
    client = _require_client(settings)
    await client.connect()
    if not await client.is_user_authorized():
        await client.disconnect()
        raise RuntimeError("Telegram user session is not authorized. Send and complete a login code first.")
    return client


def pirate_telegram_status() -> dict[str, Any]:
    settings = resolve_pirate_telegram_settings()
    status = _public_settings(settings)
    status["authorized"] = False
    if not settings.get("telethon_installed") or not settings.get("api_id") or not settings.get("api_hash"):
        return status

    async def check() -> bool:
        client = _require_client(settings)
        await client.connect()
        try:
            return bool(await client.is_user_authorized())
        finally:
            await client.disconnect()

    try:
        status["authorized"] = bool(_run(check()))
    except Exception as exc:
        status["error"] = str(exc)
    return status


ACTIVE_TELEGRAM_STATUSES = {"TELEGRAM_SENDING", "TELEGRAM_SENT", "TELEGRAM_WAITING"}
TERMINAL_TELEGRAM_STATUSES = {"TELEGRAM_COMPLETE", "TELEGRAM_FAILED", "TELEGRAM_STALE"}

# One process-wide lock per send lane. The free-slot check and the status flip
# must be atomic: without a lock two concurrent API calls can both see a free
# slot and both fire at Telegram (check-then-send TOCTOU), which breaks the
# second job on the one-render-at-a-time plan. The actual network send happens
# OUTSIDE the lock — the record is first written in a slot-claimed state
# (TELEGRAM_SENDING) so other callers count it as active.
_RENDER_LANE_LOCK = threading.Lock()
_POSTPROCESS_LANE_LOCK = threading.Lock()


def _parse_iso_datetime(value: Any) -> datetime | None:
    text = str(value or "").strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = f"{text[:-1]}+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _telegram_sent_at(record: dict[str, Any]) -> datetime | None:
    telegram = record.get("telegram") if isinstance(record.get("telegram"), dict) else {}
    for key in ("sent_at", "last_refreshed_at"):
        parsed = _parse_iso_datetime(telegram.get(key))
        if parsed:
            return parsed
    return _parse_iso_datetime(record.get("updated_at") or record.get("created_at"))


def _is_stale_active_record(record: dict[str, Any], *, stale_after_minutes: int | None = None) -> bool:
    status = str(record.get("status") or "").upper()
    if status not in ACTIVE_TELEGRAM_STATUSES:
        return False
    if record.get("assets"):
        return False
    threshold = max(5, int(stale_after_minutes or resolve_pirate_telegram_settings().get("stale_after_minutes") or 8))
    sent_at = _telegram_sent_at(record)
    if not sent_at:
        return False
    age_seconds = (datetime.now(UTC) - sent_at).total_seconds()
    return age_seconds >= threshold * 60


def _has_downloaded_assets(record: dict[str, Any]) -> bool:
    assets = record.get("assets") if isinstance(record.get("assets"), list) else []
    return any(isinstance(asset, dict) and asset.get("path") and not asset.get("error") for asset in assets)


def _telegram_graydient_settings() -> dict[str, Any]:
    config = load_config()
    section = config.get("graydient", {}) if isinstance(config.get("graydient"), dict) else {}
    return {"result_dir": str(section.get("result_dir") or "data/pirate_results")}


def _iter_local_pirate_job_records() -> list[dict[str, Any]]:
    root = _result_root(_telegram_graydient_settings()) / "jobs"
    records: list[dict[str, Any]] = []
    for path in sorted(root.glob("*.json"), key=lambda item: item.stat().st_mtime):
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        if isinstance(record, dict):
            records.append(record)
    return records


def _max_concurrent_telegram_jobs() -> int:
    """How many Telegram render jobs may be in flight at once.

    DEFAULT 1 (strict serial): the $16 Pirate plan only renders one job in
    parallel, and firing several at once interleaves the bot's replies so the
    app mismatches images and "fucks up" the batch. So a new request WAITS in the
    on-app queue and is only sent to Telegram once the prior job's images have
    come back (its record reaches a terminal/with-assets state). Prefer raising
    /images:N within ONE job (a batch is one render unit) over many jobs. Override
    via config graydient.telegram.max_concurrent (clamped 1-8) if the plan allows.
    """
    try:
        configured = int(resolve_pirate_telegram_settings().get("max_concurrent") or 0)
    except Exception:
        configured = 0
    if configured <= 0:
        configured = 1
    return max(1, min(8, configured))


def _active_telegram_job_ids(exclude_job_id: str = "") -> list[str]:
    """Job ids currently holding a render slot (sent/waiting, not stale, no assets)."""
    exclude = str(exclude_job_id or "")
    active: list[str] = []
    for record in _iter_local_pirate_job_records():
        job_id = str(record.get("id") or "")
        if job_id == exclude:
            continue
        if str(record.get("status") or "").upper() in ACTIVE_TELEGRAM_STATUSES:
            if _has_downloaded_assets(record):
                continue
            if _is_stale_active_record(record):
                continue
            active.append(job_id)
    return active


def _active_telegram_job_id(exclude_job_id: str = "") -> str:
    active = _active_telegram_job_ids(exclude_job_id)
    return active[0] if active else ""


def _next_queued_telegram_job_id() -> str:
    for record in _iter_local_pirate_job_records():
        if str(record.get("status") or "").upper() == "TELEGRAM_QUEUED":
            return str(record.get("id") or "")
    return ""


def _queue_pirate_job_record(record: dict[str, Any], active_job_id: str) -> dict[str, Any]:
    record["status"] = "TELEGRAM_QUEUED"
    record["telegram_queue"] = {
        "queued_at": _now_iso(),
        "waiting_for_job_id": active_job_id,
    }
    record["warning"] = (
        f"Queued behind Pirate job {active_job_id}. This command will wait instead of stacking another prompt into Telegram."
        if active_job_id
        else "Queued for Pirate Telegram send."
    )
    return _write_job_record(record, _telegram_graydient_settings())


def _send_next_queued_telegram_job() -> dict[str, Any] | None:
    """Release queued jobs until the concurrency limit is filled.

    Re-reads the active count each pass (a just-sent job immediately counts
    toward the limit) and is bounded so a stuck send can never loop forever.
    Slot claiming itself is serialized inside send_pirate_job_to_telegram via
    _RENDER_LANE_LOCK, so two refreshes draining at once cannot double-send.
    """
    first_result: dict[str, Any] | None = None
    limit = _max_concurrent_telegram_jobs()
    for _ in range(limit + 4):
        if len(_active_telegram_job_ids()) >= limit:
            break
        next_job_id = _next_queued_telegram_job_id()
        if not next_job_id:
            break
        try:
            result = send_pirate_job_to_telegram(next_job_id)
        except Exception:
            break
        # If it came back still queued (slot race) or claimed by another
        # thread mid-send (TELEGRAM_SENDING), stop rather than spin.
        if str(result.get("status") or "").upper() in {"TELEGRAM_QUEUED", "TELEGRAM_SENDING"}:
            break
        if first_result is None:
            first_result = result
    return first_result


def request_telegram_login_code(*, api_id: int | None = None, api_hash: str | None = None, phone: str | None = None) -> dict[str, Any]:
    settings = resolve_pirate_telegram_settings()
    if api_id is not None:
        settings["api_id"] = api_id
    if api_hash:
        settings["api_hash"] = api_hash.strip()
    if phone:
        settings["phone"] = phone.strip()
    if not settings.get("phone"):
        raise RuntimeError("Telegram phone number is required for login.")

    async def send_code() -> dict[str, Any]:
        client = _require_client(settings)
        await client.connect()
        try:
            sent = await client.send_code_request(settings["phone"])
            pending = {
                "phone": settings["phone"],
                "phone_code_hash": getattr(sent, "phone_code_hash", ""),
                "requested_at": _now_iso(),
            }
            path = _pending_auth_path(settings)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(pending, indent=2), encoding="utf-8")
            return {"ok": True, "phone": "***" if settings["phone"] else "", "pending_path": str(path)}
        finally:
            await client.disconnect()

    return _run(send_code())


def complete_telegram_login(*, code: str, password: str | None = None, phone: str | None = None) -> dict[str, Any]:
    settings = resolve_pirate_telegram_settings()
    pending_path = _pending_auth_path(settings)
    pending = {}
    if pending_path.exists():
        try:
            pending = json.loads(pending_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            pending = {}
    login_phone = str(phone or pending.get("phone") or settings.get("phone") or "").strip()
    if not login_phone:
        raise RuntimeError("Telegram phone number is required to complete login.")

    async def sign_in() -> dict[str, Any]:
        client = _require_client(settings)
        await client.connect()
        try:
            try:
                await client.sign_in(
                    phone=login_phone,
                    code=code.strip(),
                    phone_code_hash=str(pending.get("phone_code_hash") or "") or None,
                )
            except SessionPasswordNeededError:
                if not password:
                    raise RuntimeError("Telegram two-step password is required for this account.")
                await client.sign_in(password=password)
            authorized = bool(await client.is_user_authorized())
            if authorized and pending_path.exists():
                pending_path.unlink()
            return {"ok": authorized, "authorized": authorized, "bot_username": settings["bot_username"]}
        finally:
            await client.disconnect()

    return _run(sign_in())


def send_pirate_job_to_telegram(job_id: str) -> dict[str, Any]:
    settings = resolve_pirate_telegram_settings()
    with _RENDER_LANE_LOCK:
        record = _read_job_record(job_id, _telegram_graydient_settings())
        if str(record.get("status") or "").upper() == "TELEGRAM_SENDING" and not _is_stale_active_record(record):
            # Another thread already claimed the render slot for this exact job
            # and its network send is in flight — don't fire a duplicate.
            return _sanitize_response(record)
        active_ids = _active_telegram_job_ids(exclude_job_id=job_id)
        if len(active_ids) >= _max_concurrent_telegram_jobs():
            return _sanitize_response(_queue_pirate_job_record(record, active_ids[0]))
        request = record.get("request") if isinstance(record.get("request"), dict) else {}
        command = str(request.get("telegram_command") or "").strip()
        if not command:
            raise RuntimeError("Pirate job has no Telegram command to send.")
        # Claim the slot BEFORE the network send (which must not happen under
        # the lock): _active_telegram_job_ids counts TELEGRAM_SENDING, closing
        # the check-then-send window where two callers both saw a free slot.
        record["status"] = "TELEGRAM_SENDING"
        _write_job_record(record, _telegram_graydient_settings())
    reference_upload_name = str(request.get("reference_upload_name") or "").strip()
    reference_asset_id = str(request.get("reference_asset_id") or "").strip()
    character_id = str(request.get("character_id") or "").strip()

    async def send() -> dict[str, Any]:
        client = await _authorized_client(settings)
        try:
            entity = await client.get_entity(settings["bot_username"])
            upload_message = None
            if reference_upload_name and reference_asset_id and character_id:
                reference_file = _resolve_reference_upload_file(reference_asset_id, character_id=character_id)
                upload_message = await client.send_file(
                    entity,
                    file=str(reference_file),
                    caption=f"/upload /new:{reference_upload_name}",
                )
                settle_seconds = float(settings.get("reference_upload_settle_seconds") or 2.0)
                if settle_seconds > 0:
                    await asyncio.sleep(min(settle_seconds, 8.0))
            message = await client.send_message(entity, command)
            record["status"] = "TELEGRAM_SENT"
            record["telegram"] = {
                "bot_username": settings["bot_username"],
                "reference_upload_name": reference_upload_name or None,
                "reference_upload_message_id": getattr(upload_message, "id", None) if upload_message else None,
                "sent_message_id": getattr(message, "id", None),
                "sent_at": _now_iso(),
            }
            record.pop("telegram_queue", None)
            record["warning"] = (
                f"Uploaded reference image as {reference_upload_name}, then sent the Pirate command. Refresh this job to import returned images."
                if upload_message
                else "Sent to the Telegram Hybrid/Pirate Diffusion bot. Refresh this job to import returned images."
            )
            return _write_job_record(record, resolve_graydient_settings())
        finally:
            await client.disconnect()

    try:
        return _sanitize_response(_run(send()))
    except Exception:
        # Roll back the slot claim so a failed send (login, transport) cannot
        # wedge the render lane until staleness — the job re-enters the on-app
        # queue and the next refresh retries it.
        _queue_pirate_job_record(record, "")
        raise


def _resolve_reference_upload_file(reference_asset_id: str, *, character_id: str) -> Path:
    asset = get_avatar_asset(reference_asset_id, character_id=character_id)
    if not asset:
        raise RuntimeError("Reference asset was not found for this character.")
    if asset.get("image_usable") is False:
        raise RuntimeError("Reference asset is not usable as an image.")
    path = Path(str(asset.get("local_path") or ""))
    if not path.is_absolute():
        path = ROOT_DIR / path
    if not path.exists() or not path.is_file():
        raise RuntimeError("Reference asset file is missing locally.")
    if path.suffix.lower() not in IMAGE_FILE_SUFFIXES:
        raise RuntimeError("Reference asset is not a supported image type.")
    return path


ALLOWED_REPLY_COMMANDS = {
    "/highdef",
    "/facelift",
    "/facelift /photo",
    "/facelift /anime",
    # Generic upscale + restore-faces are the workflow slugs confirmed in
    # Graydient's API docs — keep them as reliable fallbacks alongside the
    # named SUPIR/PID/Remacri/SRPO routes (which may be account-specific slugs).
    "/workflow /run:upscale",
    "/workflow /run:restore-faces",
    "/workflow /run:upscale-supir",
    "/workflow /run:upscale-pid",
    "/workflow /run:upscale-remacri",
    "/workflow /run:upscale-srpo",
    "/download",
}


ACTIVE_POSTPROCESS_STATUSES = {"TELEGRAM_SENDING", "TELEGRAM_SENT"}


def _postprocess_entry_is_stale(entry: dict[str, Any], *, stale_after_minutes: int | None = None) -> bool:
    """Whether a sent postprocess entry has waited too long for its result.

    Mirrors _is_stale_active_record for the upscale lane: a HighDef/SUPIR reply
    that never produced media must stop holding the single postprocess slot.
    """
    if str(entry.get("status") or "").upper() not in ACTIVE_POSTPROCESS_STATUSES:
        return False
    if _coerce_int(entry.get("result_telegram_message_id")):
        return False
    threshold = max(5, int(stale_after_minutes or resolve_pirate_telegram_settings().get("stale_after_minutes") or 8))
    sent_at = _parse_iso_datetime(entry.get("sent_at"))
    if not sent_at:
        return False
    return (datetime.now(UTC) - sent_at).total_seconds() >= threshold * 60


def _postprocess_entry_is_active(entry: Any, *, stale_after_minutes: int | None = None) -> bool:
    """Whether this entry currently holds the single upscale/postprocess slot."""
    if not isinstance(entry, dict):
        return False
    if str(entry.get("status") or "").upper() not in ACTIVE_POSTPROCESS_STATUSES:
        return False
    if _coerce_int(entry.get("result_telegram_message_id")):
        return False
    return not _postprocess_entry_is_stale(entry, stale_after_minutes=stale_after_minutes)


def _active_postprocess_entry() -> dict[str, Any] | None:
    """The postprocess entry currently holding the upscale lane, if any.

    The plan runs exactly ONE upscale/postprocess at a time account-wide (a
    second concurrent one breaks both), so this scans EVERY job record — the
    lane is global, not per-job — and is independent of the render slot.
    """
    stale_after = int(resolve_pirate_telegram_settings().get("stale_after_minutes") or 8)
    for record in _iter_local_pirate_job_records():
        postprocess = record.get("postprocess") if isinstance(record.get("postprocess"), list) else []
        for entry in postprocess:
            if _postprocess_entry_is_active(entry, stale_after_minutes=stale_after):
                return {"job_id": str(record.get("id") or ""), "entry": entry}
    return None


def _next_queued_postprocess() -> tuple[dict[str, Any], dict[str, Any]] | None:
    """Oldest QUEUED postprocess entry across all job records, with its record."""
    oldest: tuple[str, dict[str, Any], dict[str, Any]] | None = None
    for record in _iter_local_pirate_job_records():
        postprocess = record.get("postprocess") if isinstance(record.get("postprocess"), list) else []
        for entry in postprocess:
            if not isinstance(entry, dict) or str(entry.get("status") or "").upper() != "QUEUED":
                continue
            queued_at = str(entry.get("queued_at") or "")
            if oldest is None or queued_at < oldest[0]:
                oldest = (queued_at, record, entry)
    if oldest is None:
        return None
    return oldest[1], oldest[2]


def _refreshed_record_for_entry(record: dict[str, Any], entry: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Re-read the job record and find this claimed entry inside it.

    Another reply command may have appended its own QUEUED entry to the same
    job file while this send was on the network; writing back the stale
    in-memory snapshot would silently drop that queued upscale.
    """
    job_id = str(record.get("id") or "")
    fresh = _read_job_record(job_id, resolve_graydient_settings()) if job_id else record
    postprocess = fresh.get("postprocess")
    if not isinstance(postprocess, list):
        return record, entry
    for candidate in postprocess:
        if candidate is entry:
            return fresh, candidate
        if (
            isinstance(candidate, dict)
            and str(candidate.get("status") or "").upper() == "TELEGRAM_SENDING"
            and candidate.get("command") == entry.get("command")
            and candidate.get("reply_to_telegram_message_id") == entry.get("reply_to_telegram_message_id")
            and candidate.get("sent_at") == entry.get("sent_at")
        ):
            return fresh, candidate
    return record, entry


def _send_claimed_postprocess_entry(record: dict[str, Any], entry: dict[str, Any]) -> dict[str, Any]:
    """Fire a lane-claimed postprocess entry as a Telegram reply and finalize it.

    The entry must already be written as TELEGRAM_SENDING (the slot claim) so
    the network send happens OUTSIDE _POSTPROCESS_LANE_LOCK; on failure it
    rolls back to QUEUED instead of holding the lane until staleness.
    """
    settings = resolve_pirate_telegram_settings()
    cleaned_command = str(entry.get("command") or "")
    asset_index = int(entry.get("asset_index") or 0)
    reply_to_message_id = _coerce_int(entry.get("reply_to_telegram_message_id"))

    async def send_reply() -> Any:
        client = await _authorized_client(settings)
        try:
            entity = await client.get_entity(settings["bot_username"])
            return await client.send_message(entity, cleaned_command, reply_to=reply_to_message_id)
        finally:
            await client.disconnect()

    try:
        message = _run(send_reply())
    except Exception:
        record, entry = _refreshed_record_for_entry(record, entry)
        entry["status"] = "QUEUED"
        entry.pop("sent_at", None)
        entry.setdefault("queued_at", _now_iso())
        _write_job_record(record, resolve_graydient_settings())
        raise
    record, entry = _refreshed_record_for_entry(record, entry)
    entry["sent_message_id"] = getattr(message, "id", None)
    entry["sent_at"] = _now_iso()
    entry["status"] = "TELEGRAM_SENT"
    record["warning"] = f"Sent {cleaned_command} as a reply to Pirate image {asset_index + 1}. Refresh the bot chat if it returns a new file."
    return _write_job_record(record, resolve_graydient_settings())


def _send_next_queued_postprocess() -> dict[str, Any] | None:
    """Release the oldest queued upscale/postprocess once the lane frees up.

    Counterpart of _send_next_queued_telegram_job for the reply-command lane.
    Safe to call opportunistically from refresh: it no-ops while a postprocess
    is still active, and it claims the lane under the lock before the network
    send so two concurrent refreshes cannot both fire a queued upscale. Send
    failures roll the entry back to QUEUED and are swallowed — a flaky upscale
    must never break the refresh that triggered the drain.
    """
    with _POSTPROCESS_LANE_LOCK:
        if _active_postprocess_entry():
            return None
        queued = _next_queued_postprocess()
        if not queued:
            return None
        record, entry = queued
        entry["status"] = "TELEGRAM_SENDING"
        entry["sent_at"] = _now_iso()
        _write_job_record(record, _telegram_graydient_settings())
    try:
        return _send_claimed_postprocess_entry(record, entry)
    except Exception:
        return None


def send_pirate_reply_command(job_id: str, *, command: str, asset_index: int = 0) -> dict[str, Any]:
    cleaned_command = re.sub(r"\s+", " ", str(command or "").strip())
    if cleaned_command not in ALLOWED_REPLY_COMMANDS:
        raise RuntimeError("Unsupported Pirate reply command.")

    # Everything from the record read to the queue/claim write happens under
    # the lane lock: the read must see any entry a concurrent caller just
    # appended to this job file, and the free-lane check + claim must be
    # atomic — an unlocked check-then-send here would be the same TOCTOU race
    # the render slot had.
    with _POSTPROCESS_LANE_LOCK:
        record = _read_job_record(job_id, resolve_graydient_settings())
        assets = record.get("assets") if isinstance(record.get("assets"), list) else []
        usable_assets = [asset for asset in assets if isinstance(asset, dict) and asset.get("path") and not asset.get("error")]
        if not usable_assets:
            raise RuntimeError("Pirate job has no Telegram image to reply to yet.")
        selected = usable_assets[min(max(int(asset_index or 0), 0), len(usable_assets) - 1)]
        reply_to_message_id = _coerce_int(selected.get("telegram_message_id"))
        if not reply_to_message_id:
            raise RuntimeError("Selected Pirate image does not have a Telegram message id.")

        postprocess = record.setdefault("postprocess", [])
        if not isinstance(postprocess, list):
            postprocess = []
            record["postprocess"] = postprocess
        entry: dict[str, Any] = {
            "command": cleaned_command,
            "asset_index": asset_index,
            "reply_to_telegram_message_id": reply_to_message_id,
        }
        active = _active_postprocess_entry()
        if active:
            entry["status"] = "QUEUED"
            entry["queued_at"] = _now_iso()
            postprocess.append(entry)
            record["warning"] = (
                f"Queued behind the active upscale on Pirate job {active['job_id']}. "
                f"{cleaned_command} will be sent automatically once it finishes."
            )
            return _sanitize_response(_write_job_record(record, resolve_graydient_settings()))
        entry["status"] = "TELEGRAM_SENDING"
        entry["sent_at"] = _now_iso()
        postprocess.append(entry)
        _write_job_record(record, resolve_graydient_settings())
    return _sanitize_response(_send_claimed_postprocess_entry(record, entry))


def refresh_pirate_telegram_job(job_id: str, *, limit: int = 30) -> dict[str, Any]:
    settings = resolve_pirate_telegram_settings()
    record = _read_job_record(job_id, resolve_graydient_settings())
    status = str(record.get("status") or "").upper()
    if status == "TELEGRAM_QUEUED" or (status == "TELEGRAM_SENDING" and _is_stale_active_record(record)):
        # Queued jobs self-advance. A stale TELEGRAM_SENDING claim means the
        # process died between claiming the slot and finishing the network
        # send, so retry the send instead of wedging the lane forever.
        queued = send_pirate_job_to_telegram(job_id)
        if str(queued.get("status") or "").upper() in {"TELEGRAM_QUEUED", "TELEGRAM_SENDING"}:
            return queued
        return refresh_pirate_telegram_job(job_id, limit=limit)
    telegram = record.get("telegram") if isinstance(record.get("telegram"), dict) else {}
    sent_message_id = _coerce_int(telegram.get("sent_message_id"))
    if not sent_message_id:
        raise RuntimeError("Pirate job has not been sent to Telegram yet.")

    async def refresh() -> dict[str, Any]:
        client = await _authorized_client(settings)
        try:
            entity = await client.get_entity(settings["bot_username"])
            root = _result_root(resolve_graydient_settings()) / "assets"
            root.mkdir(parents=True, exist_ok=True)
            assets = record.setdefault("assets", [])
            request = record.get("request") if isinstance(record.get("request"), dict) else {}
            expected_images = _job_expected_images(record)
            postprocess = record.get("postprocess") if isinstance(record.get("postprocess"), list) else []
            reply_sources: dict[int, dict[str, Any]] = {int(sent_message_id): {"source": "telegram", "command": None}}
            pending_postprocess_sources: dict[int, dict[str, Any]] = {}
            for entry in postprocess:
                if not isinstance(entry, dict):
                    continue
                postprocess_message_id = _coerce_int(entry.get("sent_message_id"))
                if postprocess_message_id:
                    source = {
                        "source": "telegram_postprocess",
                        "command": entry.get("command"),
                        "postprocess_message_id": postprocess_message_id,
                    }
                    reply_sources[postprocess_message_id] = source
                    if not _coerce_int(entry.get("result_telegram_message_id")):
                        pending_postprocess_sources[postprocess_message_id] = source
            reply_media_messages: list[tuple[Any, dict[str, Any]]] = []
            reply_webview_messages: list[tuple[Any, dict[str, Any], list[str]]] = []
            reply_texts: list[dict[str, Any]] = []
            async for message in client.iter_messages(entity, limit=limit, min_id=min(reply_sources)):
                reply_to = getattr(getattr(message, "reply_to", None), "reply_to_msg_id", None)
                message_id = _coerce_int(getattr(message, "id", None))
                reply_source = reply_sources.get(int(reply_to or 0))
                if (
                    not reply_source
                    and message_id
                    and getattr(message, "media", None)
                    and not bool(getattr(message, "out", False))
                    and not reply_to
                    and pending_postprocess_sources
                ):
                    candidates = [
                        (sent_id, source)
                        for sent_id, source in pending_postprocess_sources.items()
                        if sent_id < message_id and message_id - sent_id <= 20
                    ]
                    if candidates:
                        reply_source = sorted(candidates, key=lambda item: item[0])[-1][1]
                if not reply_source:
                    continue
                raw_text = str(getattr(message, "raw_text", None) or getattr(message, "text", None) or "").strip()
                if raw_text:
                    reply_texts.append(
                        {
                            "telegram_message_id": getattr(message, "id", None),
                            "reply_to_telegram_message_id": int(reply_to or 0),
                            "source": reply_source["source"],
                            "command": reply_source.get("command"),
                            "text": raw_text[:500],
                            "at": getattr(getattr(message, "date", None), "isoformat", lambda: None)(),
                        }
                    )
                if getattr(message, "media", None):
                    reply_media_messages.append((message, reply_source))
                webview_urls = _message_webview_urls(message)
                if message_id and webview_urls:
                    reply_webview_messages.append((message, reply_source, webview_urls))

            original_message_ids = {
                int(getattr(message, "id", 0))
                for message, source in reply_media_messages
                if source["source"] == "telegram"
                if getattr(message, "id", None)
            }
            if original_message_ids:
                assets[:] = [
                    asset
                    for asset in assets
                    if not (
                        isinstance(asset, dict)
                        and asset.get("source") == "telegram"
                        and str(asset.get("telegram_message_id") or "").isdigit()
                        and int(asset.get("telegram_message_id")) not in original_message_ids
                    )
                ]
            seen_message_ids = {
                int(asset.get("telegram_message_id"))
                for asset in assets
                if isinstance(asset, dict) and str(asset.get("telegram_message_id") or "").isdigit()
            }
            downloaded = 0
            for message, reply_source in sorted(reply_media_messages, key=lambda item: int(getattr(item[0], "id", 0))):
                message_id = getattr(message, "id", None)
                if not message_id or int(message_id) in seen_message_ids:
                    continue
                if (
                    reply_source["source"] == "telegram"
                    and len([
                        asset
                        for asset in assets
                        if isinstance(asset, dict)
                        and asset.get("source") == "telegram"
                        and asset.get("path")
                        and not asset.get("error")
                    ]) >= expected_images
                ):
                    continue
                output_base = root / f"{_safe_job_id(job_id)}_telegram_{message_id}"
                saved_path = await client.download_media(message, file=str(output_base))
                if not saved_path:
                    continue
                path = Path(saved_path)
                if path.suffix.lower() not in IMAGE_FILE_SUFFIXES:
                    continue
                quality = _telegram_asset_quality(path)
                assets.append(
                    {
                        "path": str(path),
                        "local_url": f"/generated/pirate/{path.name}",
                        "source": reply_source["source"],
                        "postprocess_command": reply_source.get("command"),
                        "telegram_message_id": message_id,
                        "bot_username": settings["bot_username"],
                        **quality,
                    }
                )
                downloaded += 1
                postprocess_message_id = int(
                    reply_source.get("postprocess_message_id")
                    or getattr(getattr(message, "reply_to", None), "reply_to_msg_id", 0)
                    or 0
                )
                for entry in postprocess:
                    if isinstance(entry, dict) and _coerce_int(entry.get("sent_message_id")) == postprocess_message_id:
                        entry["status"] = "TELEGRAM_COMPLETE"
                        entry["result_telegram_message_id"] = message_id
            webview_debug: list[dict[str, Any]] = []
            for message, reply_source, webview_urls in sorted(
                reply_webview_messages,
                key=lambda item: int(getattr(item[0], "id", 0)),
            ):
                message_id = _coerce_int(getattr(message, "id", None))
                if not message_id or message_id in seen_message_ids:
                    continue
                if (
                    reply_source["source"] == "telegram"
                    and len([
                        asset
                        for asset in assets
                        if isinstance(asset, dict)
                        and asset.get("source") in {"telegram", "graydient_webview"}
                        and asset.get("path")
                        and not asset.get("error")
                    ]) >= expected_images
                ):
                    continue
                for webview_url in webview_urls:
                    webview_assets = _download_webview_assets(
                        page_url=webview_url,
                        root=root,
                        job_id=job_id,
                        telegram_message_id=message_id,
                        expected_images=expected_images,
                        debug=webview_debug,
                    )
                    if not webview_assets:
                        continue
                    assets.extend(webview_assets)
                    seen_message_ids.add(message_id)
                    downloaded += len(webview_assets)
                    break
            # Surface why a Graydient webview button produced no image so a stuck
            # job is diagnosable instead of silently waiting forever.
            if webview_debug and not downloaded:
                record["webview_debug"] = webview_debug[-5:]
            elif record.get("webview_debug") and downloaded:
                record.pop("webview_debug", None)
            for asset in assets:
                if not isinstance(asset, dict) or asset.get("error") or asset.get("quality_status") or not asset.get("path"):
                    continue
                asset_path = Path(str(asset["path"]))
                if not asset_path.is_absolute():
                    asset_path = ROOT_DIR / asset_path
                if asset_path.exists() and asset_path.suffix.lower() in IMAGE_FILE_SUFFIXES:
                    asset.update(_telegram_asset_quality(asset_path))
            usable_assets = [asset for asset in assets if isinstance(asset, dict) and asset.get("path") and not asset.get("error")]
            original_usable_assets = [asset for asset in usable_assets if asset.get("source") == "telegram"]
            if len(original_usable_assets) > expected_images:
                keep_paths = {str(asset.get("path")) for asset in original_usable_assets[:expected_images]}
                assets[:] = [
                    asset
                    for asset in assets
                    if not (
                        isinstance(asset, dict)
                        and asset.get("source") == "telegram"
                        and asset.get("path")
                        and not asset.get("error")
                        and str(asset.get("path")) not in keep_paths
                    )
                ]
                usable_assets = [asset for asset in assets if isinstance(asset, dict) and asset.get("path") and not asset.get("error")]
            if downloaded or usable_assets:
                record["status"] = "TELEGRAM_COMPLETE"
                preview_assets = [
                    asset
                    for asset in usable_assets
                    if isinstance(asset, dict) and asset.get("quality_status") == "preview"
                ]
                record["warning"] = (
                    "Pirate returned Telegram preview-quality media. Use Download or HighDef/SUPIR before importing this as a Look Studio asset."
                    if preview_assets
                    else ""
                )
            elif reply_texts and any(_looks_like_error_reply(reply.get("text")) for reply in reply_texts):
                record["status"] = "TELEGRAM_FAILED"
                record["warning"] = _summarize_reply_texts(reply_texts)
            elif _is_stale_active_record(record, stale_after_minutes=int(settings.get("stale_after_minutes") or 8)):
                record["status"] = "TELEGRAM_STALE"
                record["warning"] = (
                    "Pirate Telegram job has been waiting too long without image media. "
                    "It is no longer blocking queued sends; retry with a simpler text-only prompt if needed."
                )
            else:
                record["status"] = "TELEGRAM_WAITING"
                record["warning"] = "No image media has appeared in the Telegram bot chat for this job yet."
            # A sent postprocess that never produced media must release the
            # single upscale lane after the staleness window, the same way
            # stale renders release the render slot — otherwise one lost
            # HighDef wedges every queued upscale behind it.
            for entry in postprocess:
                if isinstance(entry, dict) and _postprocess_entry_is_stale(
                    entry, stale_after_minutes=int(settings.get("stale_after_minutes") or 8)
                ):
                    entry["status"] = "TELEGRAM_STALE"
            record["telegram"] = {**telegram, "last_refreshed_at": _now_iso(), "reply_texts": reply_texts[-5:]}
            return _write_job_record(record, resolve_graydient_settings())
        finally:
            await client.disconnect()

    updated = _sanitize_response(_run(refresh()))
    # Queue drains happen OUT here at sync level on purpose: _run() refuses to
    # start a nested event loop, so a send fired from inside the refresh
    # coroutine always failed silently and queued jobs only advanced when the
    # frontend happened to poll them directly.
    if str(updated.get("status") or "").upper() in TERMINAL_TELEGRAM_STATUSES:
        next_job = _send_next_queued_telegram_job()
        if next_job:
            updated["next_queued_job_sent"] = next_job.get("id")
    # The upscale lane drains on every refresh: a postprocess completing or
    # going stale above frees the slot, and the helper no-ops while one is
    # still active, so the opportunistic call is always safe.
    next_postprocess = _send_next_queued_postprocess()
    if next_postprocess:
        updated["next_queued_postprocess_sent"] = next_postprocess.get("id")
    return updated


# Phrases the Pirate/Graydient bot uses for genuine command failures. Kept
# specific on purpose: bare words like "unknown"/"error"/"failed" also appear in
# normal status chatter (e.g. "workflow changed to kontext-flux") and were
# causing healthy jobs to be marked TELEGRAM_FAILED before the image arrived.
_PIRATE_ERROR_MARKERS = (
    "small mistake",
    "unknown command",
    "unknown concept",
    "unknown lora",
    "unknown model",
    "unknown /",
    "not a valid",
    "is not valid",
    "invalid command",
    "doesn't exist",
    "does not exist",
    "couldn't find",
    "could not find",
    "no such",
    "out of credits",
    "insufficient credits",
    "not enough credits",
    "was rejected",
    "request rejected",
    "was blocked",
    "rate limit",
)

# Interim/status replies the bot sends mid-render. These are never failures, even
# if a stray substring would otherwise match an error marker.
_PIRATE_INFO_MARKERS = (
    "workflow changed",
    "updated",
    "rendering",
    "processing",
    "in queue",
    "queued",
    "working on",
    "uploading",
    "downloading",
    "generating",
    "please wait",
    "warming up",
)


def _looks_like_error_reply(text: Any) -> bool:
    lowered = str(text or "").lower().strip()
    if not lowered:
        return False
    # Don't fail a job on a normal status/progress message while media may still
    # be on its way.
    if any(marker in lowered for marker in _PIRATE_INFO_MARKERS):
        return False
    return any(marker in lowered for marker in _PIRATE_ERROR_MARKERS)


def _summarize_reply_texts(replies: list[dict[str, Any]]) -> str:
    for reply in reversed(replies):
        text = str(reply.get("text") or "").strip()
        if text:
            return text[:300]
    return "Pirate Diffusion replied with a text message but no image media."
