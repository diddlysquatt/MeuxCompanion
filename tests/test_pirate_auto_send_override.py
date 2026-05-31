"""The per-request auto_send override must let the app draft instead of
auto-firing every job to Telegram, even when a Graydient API token is present
and the Telegram bridge has auto_send enabled in config."""
from unittest.mock import patch

from backend.services import graydient_image


def _config(tmp_path):
    return {
        "graydient": {
            # A token is present + mode api: without the override this would fall
            # through to the (dead) REST path. The override must draft instead.
            "api_key": "rpa_dummy_token",
            "mode": "api",
            "result_dir": str(tmp_path),
            "telegram": {
                "enabled": True,
                "auto_send": True,
                "bot_username": "piratediffusion_bot",
            },
        }
    }


def test_auto_send_false_drafts_instead_of_sending(tmp_path):
    sent = {"called": False}

    def fake_send(_job_id):
        sent["called"] = True
        return {"id": _job_id, "status": "TELEGRAM_SENT"}

    with patch.object(graydient_image, "load_config", return_value=_config(tmp_path)), patch(
        "backend.services.pirate_telegram.send_pirate_job_to_telegram", fake_send
    ), patch.object(graydient_image.requests, "post") as rest_post:
        result = graydient_image.submit_pirate_render(
            prompt="a portrait of Jane",
            character_id="jane",
            nsfw=True,
            route="render",
            auto_send=False,
        )

    assert result["status"] == "COMMAND_READY"
    assert sent["called"] is False, "auto_send=False must not fire to Telegram"
    rest_post.assert_not_called(), "auto_send=False must not hit the REST render path"


def test_auto_send_none_uses_config_default(tmp_path):
    sent = {"called": False}

    def fake_send(_job_id):
        sent["called"] = True
        return {"id": _job_id, "status": "TELEGRAM_SENT"}

    with patch.object(graydient_image, "load_config", return_value=_config(tmp_path)), patch(
        "backend.services.pirate_telegram.send_pirate_job_to_telegram", fake_send
    ):
        result = graydient_image.submit_pirate_render(
            prompt="a portrait of Jane",
            character_id="jane",
            nsfw=True,
            route="render",
            # auto_send omitted -> None -> config default (auto_send True) fires.
        )

    assert sent["called"] is True
    assert result["status"] == "TELEGRAM_SENT"
