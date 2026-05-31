"""cancel_pirate_job frees a stuck job from the Telegram queue without touching
jobs that already produced a result."""
import os
from unittest.mock import patch

from backend.services import graydient_image as gi


def _cfg(tmp):
    return {"graydient": {"result_dir": tmp, "telegram": {"enabled": True, "auto_send": True}}}


def test_cancel_marks_in_flight_job_cancelled(tmp_path):
    tmp = str(tmp_path)
    os.makedirs(os.path.join(tmp, "jobs"), exist_ok=True)
    with patch.object(gi, "load_config", return_value=_cfg(tmp)):
        gi._write_job_record(
            {"id": "pirate_stuck", "status": "TELEGRAM_SENT", "request": {"telegram_command": "/render x"}}
        )
        out = gi.cancel_pirate_job("pirate_stuck")
    assert out["status"] == "CANCELLED"
    assert "next queued" in (out.get("warning") or "").lower()


def test_cancel_leaves_completed_job_untouched(tmp_path):
    tmp = str(tmp_path)
    os.makedirs(os.path.join(tmp, "jobs"), exist_ok=True)
    with patch.object(gi, "load_config", return_value=_cfg(tmp)):
        gi._write_job_record(
            {"id": "pirate_done", "status": "TELEGRAM_COMPLETE", "assets": [{"path": "x.jpg"}]}
        )
        out = gi.cancel_pirate_job("pirate_done")
    assert out["status"] == "TELEGRAM_COMPLETE"


def test_cancel_clears_queue_waiting_state(tmp_path):
    tmp = str(tmp_path)
    os.makedirs(os.path.join(tmp, "jobs"), exist_ok=True)
    with patch.object(gi, "load_config", return_value=_cfg(tmp)):
        gi._write_job_record(
            {
                "id": "pirate_q",
                "status": "TELEGRAM_QUEUED",
                "telegram_queue": {"waiting_for_job_id": "pirate_active"},
                "request": {"telegram_command": "/render y"},
            }
        )
        out = gi.cancel_pirate_job("pirate_q")
    assert out["status"] == "CANCELLED"
    assert "telegram_queue" not in out
