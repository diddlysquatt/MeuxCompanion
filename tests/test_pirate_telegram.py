from __future__ import annotations

import json
from unittest.mock import patch

from PIL import Image
import requests

from backend.services import graydient_image, pirate_telegram


def test_pirate_telegram_status_reports_missing_auth_without_secret_values(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "@piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
                "reference_upload_settle_seconds": 0,
            },
        }
    }
    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "TelegramClient", None
    ):
        status = pirate_telegram.pirate_telegram_status()

    assert status["enabled"] is True
    assert status["auto_send"] is True
    assert status["bot_username"] == "piratediffusion_bot"
    assert status["has_api_id"] is True
    assert status["has_api_hash"] is True
    assert status["has_phone"] is True
    assert status["authorized"] is False
    assert "secret_hash" not in str(status)
    assert "+15551234567" not in str(status)


def test_submit_pirate_render_attempts_auto_telegram_and_preserves_command(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "mode": "command",
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
            },
        }
    }
    character = {"id": "jane", "name": "Jane", "short_summary": "private portrait subject"}
    with patch.object(graydient_image, "load_config", return_value=config), patch.object(
        graydient_image, "load_character", return_value=character
    ), patch("backend.services.pirate_telegram.send_pirate_job_to_telegram", side_effect=RuntimeError("login needed")):
        result = graydient_image.submit_pirate_render(prompt="waist-up neon portrait", character_id="jane")

    assert result["status"] == "TELEGRAM_NOT_READY"
    assert "login needed" in result["warning"]
    assert result["request"]["telegram_command"].startswith("/render")
    assert result["request"]["character_id"] == "jane"


def test_send_pirate_job_queues_when_another_telegram_job_is_active(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
            },
        }
    }
    jobs = tmp_path / "jobs"
    jobs.mkdir()
    (tmp_path / "assets").mkdir()
    active = {
        "id": "pirate_active",
        "status": "TELEGRAM_SENT",
        "request": {"telegram_command": "/render active"},
    }
    queued = {
        "id": "pirate_next",
        "status": "TELEGRAM_READY",
        "request": {"telegram_command": "/render next"},
    }
    (jobs / "pirate_active.json").write_text(json.dumps(active), encoding="utf-8")
    (jobs / "pirate_next.json").write_text(json.dumps(queued), encoding="utf-8")

    with patch.object(pirate_telegram, "load_config", return_value=config):
        result = pirate_telegram.send_pirate_job_to_telegram("pirate_next")

    assert result["status"] == "TELEGRAM_QUEUED"
    assert result["telegram_queue"]["waiting_for_job_id"] == "pirate_active"
    assert "will wait" in result["warning"]


def test_refresh_queued_pirate_job_retries_send_instead_of_requiring_sent_message(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
            },
        }
    }
    queued = {
        "id": "pirate_next",
        "status": "TELEGRAM_QUEUED",
        "request": {"telegram_command": "/render next"},
        "telegram_queue": {"waiting_for_job_id": "pirate_active"},
    }
    still_queued = {**queued, "warning": "Queued behind Pirate job pirate_active."}

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=queued
    ), patch.object(
        pirate_telegram, "send_pirate_job_to_telegram", return_value=still_queued
    ) as send_job:
        result = pirate_telegram.refresh_pirate_telegram_job("pirate_next")

    assert result["status"] == "TELEGRAM_QUEUED"
    assert result["telegram_queue"]["waiting_for_job_id"] == "pirate_active"
    send_job.assert_called_once_with("pirate_next")


def test_stale_waiting_job_does_not_block_next_send(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "stale_after_minutes": 5,
            },
        }
    }
    jobs = tmp_path / "jobs"
    jobs.mkdir()
    (tmp_path / "assets").mkdir()
    active = {
        "id": "pirate_stale",
        "status": "TELEGRAM_WAITING",
        "telegram": {"sent_at": "2020-01-01T00:00:00+00:00", "sent_message_id": 10},
        "request": {"telegram_command": "/render stale"},
        "assets": [],
    }
    (jobs / "pirate_stale.json").write_text(json.dumps(active), encoding="utf-8")

    with patch.object(pirate_telegram, "load_config", return_value=config):
        assert pirate_telegram._active_telegram_job_id() == ""


def test_waiting_job_with_downloaded_assets_does_not_block_queue(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
            },
        }
    }
    jobs = tmp_path / "jobs"
    jobs.mkdir()
    (tmp_path / "assets").mkdir()
    active_with_assets = {
        "id": "pirate_has_assets",
        "status": "TELEGRAM_WAITING",
        "telegram": {"sent_at": "2026-05-28T00:00:00+00:00", "sent_message_id": 10},
        "request": {"telegram_command": "/render already returned"},
        "assets": [{"path": str(tmp_path / "returned.jpg"), "source": "telegram"}],
    }
    (jobs / "pirate_has_assets.json").write_text(json.dumps(active_with_assets), encoding="utf-8")

    with patch.object(pirate_telegram, "load_config", return_value=config):
        assert pirate_telegram._active_telegram_job_id() == ""


def test_refresh_marks_stale_waiting_job_and_releases_queue(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
                "stale_after_minutes": 5,
            },
        }
    }
    record = {
        "id": "pirate_stale",
        "status": "TELEGRAM_WAITING",
        "telegram": {"sent_message_id": 20, "sent_at": "2020-01-01T00:00:00+00:00"},
        "request": {"images": 1},
        "assets": [],
    }

    class EmptyClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            if False:
                yield None

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=EmptyClient()
    ), patch.object(pirate_telegram, "_send_next_queued_telegram_job", return_value={"id": "pirate_next"}) as send_next:
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_stale")

    assert refreshed["status"] == "TELEGRAM_STALE"
    assert refreshed["next_queued_job_sent"] == "pirate_next"
    assert "no longer blocking" in refreshed["warning"]
    send_next.assert_called_once()


def test_refresh_preserves_complete_status_when_assets_already_exist(tmp_path):
    asset = tmp_path / "existing.jpg"
    Image.new("RGB", (512, 384), color=(20, 30, 40)).save(asset, quality=50)
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    record = {
        "id": "pirate_existing",
        "status": "TELEGRAM_COMPLETE",
        "telegram": {"sent_message_id": 10},
        "assets": [{"path": str(asset), "local_url": "/generated/pirate/existing.jpg", "source": "telegram"}],
    }

    class EmptyClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            if False:
                yield None

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=EmptyClient()
    ):
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_existing")

    assert refreshed["status"] == "TELEGRAM_COMPLETE"


def test_reply_command_allows_current_upscale_workflows_before_asset_validation(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
            },
        }
    }
    empty_record = {"id": "pirate_empty", "assets": []}

    for command in ("/workflow /run:upscale-pid", "/workflow /run:upscale-remacri", "/workflow /run:upscale-srpo"):
        with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
            pirate_telegram, "_read_job_record", return_value=empty_record
        ):
            try:
                pirate_telegram.send_pirate_reply_command("pirate_empty", command=command)
            except RuntimeError as exc:
                assert "Unsupported Pirate reply command" not in str(exc)
                assert "no Telegram image" in str(exc)


def test_refresh_only_imports_media_replies_for_that_sent_job(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    record = {
        "id": "pirate_reply_owned",
        "status": "TELEGRAM_SENT",
        "telegram": {"sent_message_id": 20},
        "request": {"images": 1},
        "assets": [
            {
                "path": str(tmp_path / "wrong.jpg"),
                "local_url": "/generated/pirate/wrong.jpg",
                "source": "telegram",
                "telegram_message_id": 99,
            }
        ],
    }

    class Reply:
        def __init__(self, reply_to_msg_id):
            self.reply_to_msg_id = reply_to_msg_id

    class Message:
        def __init__(self, message_id, reply_to_msg_id, has_media=True, text=""):
            self.id = message_id
            self.reply_to = Reply(reply_to_msg_id) if reply_to_msg_id else None
            self.media = object() if has_media else None
            self.raw_text = text

    class MixedClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            for message in [
                Message(21, 20, True),
                Message(22, 999, True),
                Message(23, 20, False),
            ]:
                yield message

        async def download_media(self, message, file):
            path = tmp_path / f"{file.split('_')[-1]}.jpg"
            Image.new("RGB", (512, 384), color=(20, 30, 40)).save(path, quality=50)
            return str(path)

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=MixedClient()
    ):
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_reply_owned")

    assets = refreshed["assets"]
    assert refreshed["status"] == "TELEGRAM_COMPLETE"
    assert "preview-quality" in refreshed["warning"]
    assert len(assets) == 1
    assert assets[0]["telegram_message_id"] == 21
    assert assets[0]["width"] == 512
    assert assets[0]["height"] == 384
    assert assets[0]["quality_status"] == "preview"
    assert "wrong.jpg" not in str(assets)


def test_refresh_marks_full_resolution_telegram_media_usable(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    record = {
        "id": "pirate_full_quality",
        "status": "TELEGRAM_SENT",
        "telegram": {"sent_message_id": 40},
        "request": {"images": 1},
        "assets": [],
    }

    class Reply:
        reply_to_msg_id = 40

    class Message:
        id = 41
        reply_to = Reply()
        media = object()
        raw_text = ""

    class FullQualityClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            yield Message()

        async def download_media(self, message, file):
            path = tmp_path / "full.jpg"
            Image.effect_noise((1024, 1024), 80).convert("RGB").save(path, quality=95)
            return str(path)

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=FullQualityClient()
    ):
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_full_quality")

    assert refreshed["status"] == "TELEGRAM_COMPLETE"
    assert refreshed["warning"] == ""
    assert refreshed["assets"][0]["quality_status"] == "usable"
    assert refreshed["assets"][0]["width"] == 1024


def test_refresh_imports_graydient_webview_images_when_bot_returns_button(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    record = {
        "id": "pirate_webview",
        "status": "TELEGRAM_SENT",
        "telegram": {"sent_message_id": 70},
        "request": {"images": 1},
        "assets": [],
    }
    full_image = tmp_path / "full.jpg"
    Image.effect_noise((1024, 1024), 80).convert("RGB").save(full_image, quality=95)

    class Reply:
        reply_to_msg_id = 70

    class Button:
        url = "https://example.graydient.ai/login/2/token/render"

    class Row:
        buttons = [Button()]

    class Markup:
        rows = [Row()]

    class Message:
        id = 71
        reply_to = Reply()
        media = None
        raw_text = "done in 81s"
        reply_markup = Markup()

    class WebviewClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            yield Message()

        async def disconnect(self):
            return None

    class Response:
        def __init__(self, content, content_type):
            self.status_code = 200
            self.headers = {"content-type": content_type}
            self.content = content
            self.text = content.decode("utf-8", errors="ignore") if isinstance(content, bytes) else content

        def raise_for_status(self):
            return None

    def fake_get(url, timeout=20):
        if url.endswith("/render"):
            return Response(
                '<html><img src="https://piratediffusion1.s3.amazonaws.com/renders2/job/full.jpg"></html>',
                "text/html; charset=utf-8",
            )
        if url.endswith("/full.jpg"):
            return Response(full_image.read_bytes(), "image/jpeg")
        raise requests.RequestException(f"unexpected url {url}")

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=WebviewClient()
    ), patch.object(pirate_telegram.requests, "get", side_effect=fake_get):
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_webview")

    assert refreshed["status"] == "TELEGRAM_COMPLETE"
    assert refreshed["assets"][0]["source"] == "graydient_webview"
    assert refreshed["assets"][0]["telegram_message_id"] == 71
    assert refreshed["assets"][0]["quality_status"] == "usable"
    assert refreshed["assets"][0]["width"] == 1024


def test_refresh_imports_postprocess_media_replies_without_dropping_original(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    original = tmp_path / "original.jpg"
    Image.new("RGB", (512, 384), color=(20, 30, 40)).save(original, quality=50)
    record = {
        "id": "pirate_postprocess_refresh",
        "status": "TELEGRAM_COMPLETE",
        "telegram": {"sent_message_id": 50},
        "request": {"images": 1},
        "postprocess": [
            {
                "command": "/download",
                "asset_index": 0,
                "reply_to_telegram_message_id": 51,
                "sent_message_id": 60,
                "status": "TELEGRAM_SENT",
            }
        ],
        "assets": [
            {
                "path": str(original),
                "local_url": "/generated/pirate/original.jpg",
                "source": "telegram",
                "telegram_message_id": 51,
            }
        ],
    }

    class Reply:
        def __init__(self, reply_to_msg_id):
            self.reply_to_msg_id = reply_to_msg_id

    class Message:
        def __init__(self, message_id, reply_to_msg_id):
            self.id = message_id
            self.reply_to = Reply(reply_to_msg_id) if reply_to_msg_id else None
            self.media = object()
            self.raw_text = ""
            self.out = False

    class PostprocessClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            yield Message(61, None)

        async def download_media(self, message, file):
            path = tmp_path / "downloaded.jpg"
            Image.effect_noise((1024, 1024), 80).convert("RGB").save(path, quality=95)
            return str(path)

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=PostprocessClient()
    ):
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_postprocess_refresh")

    assert refreshed["status"] == "TELEGRAM_COMPLETE"
    assert len(refreshed["assets"]) == 2
    post_asset = refreshed["assets"][1]
    assert post_asset["source"] == "telegram_postprocess"
    assert post_asset["postprocess_command"] == "/download"
    assert post_asset["quality_status"] == "usable"
    assert refreshed["postprocess"][0]["status"] == "TELEGRAM_COMPLETE"
    assert refreshed["postprocess"][0]["result_telegram_message_id"] == 61


def test_refresh_surfaces_error_text_replies_without_waiting_forever(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    record = {
        "id": "pirate_text_error",
        "status": "TELEGRAM_SENT",
        "telegram": {"sent_message_id": 30},
        "request": {"images": 1},
        "assets": [],
    }

    class Reply:
        def __init__(self, reply_to_msg_id):
            self.reply_to_msg_id = reply_to_msg_id

    class TextMessage:
        id = 31
        reply_to = Reply(30)
        media = None
        raw_text = "small mistake in your prompt. unknown <realvis5-xl>"
        date = None

    class TextClient:
        async def get_entity(self, username):
            return username

        async def iter_messages(self, entity, limit=30, min_id=0):
            yield TextMessage()

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=TextClient()
    ):
        refreshed = pirate_telegram.refresh_pirate_telegram_job("pirate_text_error")

    assert refreshed["status"] == "TELEGRAM_FAILED"
    assert "unknown" in refreshed["warning"]
    assert refreshed["telegram"]["reply_texts"][0]["telegram_message_id"] == 31


def test_send_reply_command_targets_selected_telegram_image(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    record = {
        "id": "pirate_postprocess",
        "status": "TELEGRAM_COMPLETE",
        "telegram": {"sent_message_id": 40},
        "request": {"images": 1},
        "assets": [
            {
                "path": str(tmp_path / "result.jpg"),
                "local_url": "/generated/pirate/result.jpg",
                "source": "telegram",
                "telegram_message_id": 41,
            }
        ],
    }

    class SentMessage:
        id = 42

    class ReplyClient:
        async def get_entity(self, username):
            return username

        async def send_message(self, entity, command, reply_to=None):
            assert command == "/highdef"
            assert reply_to == 41
            return SentMessage()

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=ReplyClient()
    ):
        updated = pirate_telegram.send_pirate_reply_command("pirate_postprocess", command="/highdef", asset_index=0)

    assert updated["postprocess"][0]["command"] == "/highdef"
    assert updated["postprocess"][0]["reply_to_telegram_message_id"] == 41
    assert updated["postprocess"][0]["sent_message_id"] == 42


def test_send_reply_command_rejects_unknown_commands(tmp_path):
    with patch.object(pirate_telegram, "_read_job_record", return_value={"id": "pirate_postprocess"}):
        try:
            pirate_telegram.send_pirate_reply_command("pirate_postprocess", command="/unknown", asset_index=0)
        except RuntimeError as exc:
            assert "Unsupported Pirate reply command" in str(exc)
        else:
            raise AssertionError("unsupported reply command should fail")


def test_send_job_uploads_reference_before_initimage_command(tmp_path):
    config = {
        "graydient": {
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
                "api_id": "12345",
                "api_hash": "secret_hash",
                "phone": "+15551234567",
                "session_path": str(tmp_path / "telegram.session"),
            },
        }
    }
    reference_path = tmp_path / "reference.jpg"
    reference_path.write_bytes(b"fake image")
    record = {
        "id": "pirate_reference",
        "status": "TELEGRAM_READY",
        "request": {
            "character_id": "jane",
            "reference_asset_id": "base_001",
            "reference_upload_name": "lcjanebase001",
            "telegram_command": "/edit same face, new outfit /initimage:lcjanebase001",
        },
        "assets": [],
    }
    reference_asset = {
        "id": "base_001",
        "character_id": "jane",
        "local_path": str(reference_path),
        "image_usable": True,
    }

    class SentUpload:
        id = 50

    class SentCommand:
        id = 51

    class UploadClient:
        async def get_entity(self, username):
            return username

        async def send_file(self, entity, file, caption=None):
            assert file == str(reference_path)
            assert caption == "/upload /new:lcjanebase001"
            return SentUpload()

        async def send_message(self, entity, command):
            assert command == "/edit same face, new outfit /initimage:lcjanebase001"
            return SentCommand()

        async def disconnect(self):
            return None

    with patch.object(pirate_telegram, "load_config", return_value=config), patch.object(
        pirate_telegram, "_read_job_record", return_value=record
    ), patch.object(pirate_telegram, "_write_job_record", side_effect=lambda value, settings=None: value), patch.object(
        pirate_telegram, "_authorized_client", return_value=UploadClient()
    ), patch.object(pirate_telegram, "get_avatar_asset", return_value=reference_asset):
        updated = pirate_telegram.send_pirate_job_to_telegram("pirate_reference")

    assert updated["status"] == "TELEGRAM_SENT"
    assert updated["telegram"]["reference_upload_name"] == "lcjanebase001"
    assert updated["telegram"]["reference_upload_message_id"] == 50
    assert updated["telegram"]["sent_message_id"] == 51


def test_looks_like_error_reply_ignores_status_messages():
    # Real bot status/progress chatter must NOT be treated as a failure — this was
    # marking healthy jobs TELEGRAM_FAILED (e.g. "workflow changed to ...").
    assert not pirate_telegram._looks_like_error_reply("Updated:\nworkflow changed to kontext-flux (GU37Loa4)")
    assert not pirate_telegram._looks_like_error_reply("rendering your image, please wait")
    assert not pirate_telegram._looks_like_error_reply("queued, working on it")
    assert not pirate_telegram._looks_like_error_reply("")
    # Genuine Pirate command errors are still detected.
    assert pirate_telegram._looks_like_error_reply("small mistake in your prompt")
    assert pirate_telegram._looks_like_error_reply("unknown command")
    assert pirate_telegram._looks_like_error_reply("that concept doesn't exist")
