import shutil
import subprocess
from datetime import datetime, timezone
import os
from pathlib import Path

from backend.services.config import load_config
from backend.services.memory_store import get_memory_dir, list_memories
from backend.services.session_store import get_default_user_id
from backend.services.state_store import load_character_state


ROOT_DIR = Path(__file__).parent.parent.parent


def _display_path(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT_DIR))
    except ValueError:
        return str(path)


def _settings() -> dict:
    configured = load_config().get("mempalace", {})
    return {
        "enabled": bool(configured.get("enabled", True)),
        "auto_export": bool(configured.get("auto_export", True)),
        "auto_mine": bool(configured.get("auto_mine", False)),
        "export_filename": str(configured.get("export_filename") or "mempalace_export.md"),
    }


def get_mempalace_export_path(character_id: str, user_id: str | None = None) -> Path:
    return get_memory_dir(character_id, user_id=user_id) / _settings()["export_filename"]


def _cli_env() -> dict[str, str]:
    return {**os.environ, "PYTHONIOENCODING": "utf-8"}


def mempalace_status(character_id: str = "lilly", user_id: str | None = None) -> dict:
    settings = _settings()
    cli_path = shutil.which("mempalace")
    export_path = get_mempalace_export_path(character_id, user_id=user_id)
    return {
        "enabled": settings["enabled"],
        "auto_export": settings["auto_export"],
        "auto_mine": settings["auto_mine"],
        "local_export_enabled": settings["enabled"] and settings["auto_export"],
        "export_path": _display_path(export_path),
        "absolute_export_path": str(export_path),
        "export_exists": export_path.exists(),
        "cli_available": bool(cli_path),
        "cli_path": cli_path,
        "official_repo": "https://github.com/MemPalace/mempalace",
        "official_docs": "https://mempalaceofficial.com",
        "install_hint": "pip install mempalace",
    }


def _render_memory_export(character_id: str, user_id: str | None = None) -> str:
    memories = list_memories(character_id, user_id=user_id, limit=0)
    state = load_character_state(character_id, user_id=user_id)
    lines = [
        f"# Lilly Companion Memory Export: {character_id}",
        "",
        f"- exported_at: {datetime.now(timezone.utc).isoformat()}",
        f"- user_id: {user_id or get_default_user_id()}",
        f"- source: LillyCompanion local memory store",
        "",
        "## Character State",
        "",
    ]
    for key in ("trust", "affection", "energy", "mood", "relationship_summary"):
        value = state.get(key)
        if value is not None:
            lines.append(f"- {key}: {value}")

    visual_state = state.get("visual_state")
    if visual_state:
        lines.extend(["", "## Visual State", ""])
        for key, value in sorted(visual_state.items()):
            lines.append(f"- {key}: {value}")

    lines.extend(["", "## Memories", ""])
    if not memories:
        lines.append("No local memories recorded yet.")
    for memory in memories:
        summary = str(memory.get("summary") or "").strip()
        if not summary:
            continue
        tags = ", ".join(str(tag) for tag in memory.get("tags", []) if tag)
        lines.extend(
            [
                f"### {memory.get('type', 'memory')} · {memory.get('id', 'unknown')}",
                "",
                f"- timestamp: {memory.get('ts', '')}",
                f"- importance: {memory.get('importance', 0.5)}",
                f"- tags: {tags or 'none'}",
                "",
                summary,
                "",
            ]
        )
    return "\n".join(lines).strip() + "\n"


def export_character_memory_for_mempalace(character_id: str, user_id: str | None = None) -> dict:
    export_path = get_mempalace_export_path(character_id, user_id=user_id)
    memory_dir = get_memory_dir(character_id, user_id=user_id)
    export_path.write_text(_render_memory_export(character_id, user_id=user_id), encoding="utf-8")
    status = mempalace_status(character_id, user_id=user_id)
    wing = f"LillyCompanion-{character_id}"
    return {
        "ok": True,
        "character_id": character_id,
        "export_path": _display_path(export_path),
        "absolute_export_path": str(export_path),
        "mine_path": str(memory_dir),
        "wing": wing,
        "mempalace": status,
        "next_command": f"mempalace mine {memory_dir} --wing {wing}" if status["cli_available"] else None,
    }


def sync_character_memory_to_mempalace(
    character_id: str,
    user_id: str | None = None,
    *,
    reason: str = "memory_update",
) -> dict:
    settings = _settings()
    if not settings["enabled"] or not settings["auto_export"]:
        return {
            "ok": False,
            "enabled": settings["enabled"],
            "auto_export": settings["auto_export"],
            "skipped": True,
            "reason": "disabled",
        }

    result = export_character_memory_for_mempalace(character_id, user_id=user_id)
    result["reason"] = reason

    status = result["mempalace"]
    if settings["auto_mine"] and status.get("cli_available"):
        completed = subprocess.run(
            ["mempalace", "mine", result["mine_path"], "--wing", result["wing"]],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=_cli_env(),
            timeout=30,
            check=False,
        )
        result["mine"] = {
            "returncode": completed.returncode,
            "stdout": completed.stdout[-4000:],
            "stderr": completed.stderr[-1000:],
        }
    return result


def search_mempalace(query: str, limit: int = 8) -> dict:
    status = mempalace_status()
    if not status["cli_available"]:
        return {"enabled": False, "results": [], "detail": "MemPalace CLI is not installed."}
    completed = subprocess.run(
        ["mempalace", "search", query, "--results", str(limit)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=_cli_env(),
        timeout=20,
        check=False,
    )
    return {
        "enabled": True,
        "returncode": completed.returncode,
        "stdout": completed.stdout[-8000:],
        "stderr": completed.stderr[-2000:],
    }
