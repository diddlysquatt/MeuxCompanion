import json
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock

from backend.services.config import load_config

ROOT_DIR = Path(__file__).parent.parent.parent
DATA_DIR = ROOT_DIR / "data"
_SESSION_LOCK = RLock()


def _slugify(value: str) -> str:
    slug = value.lower().replace(" ", "-")
    slug = "".join(c for c in slug if c.isalnum() or c in {"-", "_"})
    return slug.strip("-_") or "default-user"


def get_default_user_id() -> str:
    config = load_config()
    user = config.get("user", {})
    if user.get("name"):
        return _slugify(str(user["name"]))
    return "default-user"


def get_session_path(character_id: str, user_id: str | None = None) -> Path:
    resolved_user_id = user_id or get_default_user_id()
    session_dir = DATA_DIR / "users" / resolved_user_id / "sessions"
    session_dir.mkdir(parents=True, exist_ok=True)
    return session_dir / f"{character_id}.jsonl"


def _get_remote_session_path(character_id: str, user_id: str | None = None) -> Path:
    resolved_user_id = user_id or get_default_user_id()
    remote_dir = DATA_DIR / "users" / resolved_user_id / "remote_sessions"
    remote_dir.mkdir(parents=True, exist_ok=True)
    return remote_dir / f"{character_id}.json"


def load_session_history(
    character_id: str,
    user_id: str | None = None,
    limit: int | None = None,
) -> list[dict]:
    path = get_session_path(character_id, user_id)
    if not path.exists():
        return []

    messages: list[dict] = []
    with _SESSION_LOCK:
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue
            role = record.get("role")
            content = record.get("content")
            if role and isinstance(content, str):
                messages.append({"role": role, "content": content})

    if limit is not None and limit > 0:
        return messages[-limit:]
    return messages


def append_session_message(
    character_id: str,
    role: str,
    content: str,
    user_id: str | None = None,
    metadata: dict | None = None,
) -> bool:
    path = get_session_path(character_id, user_id)
    normalized_content = str(content or "").strip()
    if not normalized_content:
        return False
    record = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "role": role,
        "content": normalized_content,
    }
    if metadata:
        record["metadata"] = metadata

    with _SESSION_LOCK:
        if path.exists():
            for line in reversed(path.read_text(encoding="utf-8").splitlines()):
                line = line.strip()
                if not line:
                    continue
                try:
                    previous = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if previous.get("role") == role and str(previous.get("content", "")).strip() == normalized_content:
                    return False
                break
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    return True


def ensure_initial_greeting(
    character_id: str,
    character_name: str | None = None,
    user_id: str | None = None,
) -> bool:
    """Seed exactly one assistant greeting for a fresh local session."""
    existing = load_session_history(character_id, user_id=user_id, limit=1)
    if existing:
        return False
    display_name = (character_name or character_id or "Lilly").strip() or "Lilly"
    append_session_message(
        character_id,
        "assistant",
        f"Hey, it's {display_name}. It's good to see you. What's on your mind?",
        user_id=user_id,
        metadata={"system_seeded": True, "kind": "initial_greeting"},
    )
    return True


def clear_session_history(character_id: str = "", user_id: str | None = None) -> None:
    resolved_user_id = user_id or get_default_user_id()
    session_dir = DATA_DIR / "users" / resolved_user_id / "sessions"
    if not session_dir.exists():
        return

    with _SESSION_LOCK:
        if character_id:
            path = session_dir / f"{character_id}.jsonl"
            if path.exists():
                path.unlink()
            return

        for session_file in session_dir.glob("*.jsonl"):
            session_file.unlink()


def delete_session_records(character_id: str, user_id: str | None = None) -> bool:
    resolved_user_id = user_id or get_default_user_id()
    session_path = DATA_DIR / "users" / resolved_user_id / "sessions" / f"{character_id}.jsonl"
    remote_path = DATA_DIR / "users" / resolved_user_id / "remote_sessions" / f"{character_id}.json"
    deleted = False
    with _SESSION_LOCK:
        for path in (session_path, remote_path):
            if path.exists():
                path.unlink()
                deleted = True
    return deleted


_DEFAULT_ERROR_MARKERS = (
    "Sorry, the connection dropped before I could finish",
    "Sorry, I couldn't get that response through cleanly",
)


def _rewrite_session_file(path: Path, keep_records: list[dict]) -> None:
    if not keep_records:
        if path.exists():
            path.unlink()
        return
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        for record in keep_records:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    tmp.replace(path)


def _load_session_records(character_id: str, user_id: str | None = None) -> list[dict]:
    path = get_session_path(character_id, user_id)
    if not path.exists():
        return []
    records: list[dict] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            record = json.loads(line)
        except json.JSONDecodeError:
            continue
        if record.get("role") and isinstance(record.get("content"), str):
            records.append(record)
    return records


def _resolve_visible_record_index(records: list[dict], visible_index: int, visible_limit: int = 24) -> int:
    if visible_index < 0:
        raise IndexError("Message index cannot be negative.")
    visible_records = records[-visible_limit:] if visible_limit > 0 else records
    if visible_index >= len(visible_records):
        raise IndexError("Message index is outside the visible history window.")
    return len(records) - len(visible_records) + visible_index


def delete_session_message_at_visible_index(
    character_id: str,
    visible_index: int,
    *,
    visible_limit: int = 24,
    user_id: str | None = None,
) -> list[dict]:
    path = get_session_path(character_id, user_id)
    with _SESSION_LOCK:
        records = _load_session_records(character_id, user_id)
        resolved = _resolve_visible_record_index(records, visible_index, visible_limit)
        del records[resolved]
        _rewrite_session_file(path, records)
        return [{"role": item.get("role"), "content": item.get("content", "")} for item in records[-visible_limit:]]


def edit_session_message_at_visible_index(
    character_id: str,
    visible_index: int,
    content: str,
    *,
    truncate_after: bool = True,
    visible_limit: int = 24,
    user_id: str | None = None,
) -> list[dict]:
    path = get_session_path(character_id, user_id)
    normalized_content = str(content or "").strip()
    if not normalized_content:
        raise ValueError("Edited message cannot be empty.")
    with _SESSION_LOCK:
        records = _load_session_records(character_id, user_id)
        resolved = _resolve_visible_record_index(records, visible_index, visible_limit)
        records[resolved] = {
            **records[resolved],
            "content": normalized_content,
            "edited_at": datetime.now(timezone.utc).isoformat(),
        }
        if truncate_after:
            records = records[: resolved + 1]
        _rewrite_session_file(path, records)
        return [{"role": item.get("role"), "content": item.get("content", "")} for item in records[-visible_limit:]]


def truncate_session_after_visible_index(
    character_id: str,
    visible_index: int,
    *,
    visible_limit: int = 24,
    user_id: str | None = None,
) -> list[dict]:
    path = get_session_path(character_id, user_id)
    with _SESSION_LOCK:
        records = _load_session_records(character_id, user_id)
        resolved = _resolve_visible_record_index(records, visible_index, visible_limit)
        records = records[: resolved + 1]
        _rewrite_session_file(path, records)
        return [{"role": item.get("role"), "content": item.get("content", "")} for item in records[-visible_limit:]]


def prune_failed_messages(
    character_id: str,
    user_id: str | None = None,
    markers: tuple[str, ...] = _DEFAULT_ERROR_MARKERS,
) -> int:
    """Remove known failed assistant replies from a session file.

    Also trims an immediately-preceding user message if the next assistant
    turn was an error, since that user prompt never produced a real reply.

    Returns the number of removed records.
    """
    path = get_session_path(character_id, user_id)
    if not path.exists():
        return 0

    with _SESSION_LOCK:
        records: list[dict] = []
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                continue

        kept: list[dict] = []
        removed = 0
        for record in records:
            role = record.get("role")
            content = str(record.get("content", ""))
            is_failed = role == "assistant" and any(m in content for m in markers)
            if is_failed:
                removed += 1
                # Also drop the user turn that immediately preceded this failed reply.
                if kept and kept[-1].get("role") == "user":
                    kept.pop()
                    removed += 1
                continue
            kept.append(record)

        _rewrite_session_file(path, kept)
        return removed


def drop_last_assistant_turn(
    character_id: str,
    user_id: str | None = None,
) -> bool:
    """Remove the last assistant message (used before retrying). Returns True if removed."""
    path = get_session_path(character_id, user_id)
    if not path.exists():
        return False

    with _SESSION_LOCK:
        records: list[dict] = []
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                continue

        for i in range(len(records) - 1, -1, -1):
            if records[i].get("role") == "assistant":
                del records[i]
                _rewrite_session_file(path, records)
                return True
    return False


def get_remote_session_version(character_id: str, user_id: str | None = None) -> int:
    path = _get_remote_session_path(character_id, user_id)
    if not path.exists():
        return 0

    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return 0

    version = payload.get("version", 0)
    return int(version) if isinstance(version, int) or str(version).isdigit() else 0


def rotate_remote_session(character_id: str = "", user_id: str | None = None) -> None:
    resolved_user_id = user_id or get_default_user_id()
    remote_dir = DATA_DIR / "users" / resolved_user_id / "remote_sessions"
    remote_dir.mkdir(parents=True, exist_ok=True)

    def _bump(path: Path) -> None:
        current = get_remote_session_version(path.stem, resolved_user_id)
        payload = {
            "version": current + 1,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    with _SESSION_LOCK:
        if character_id:
            _bump(_get_remote_session_path(character_id, resolved_user_id))
            return

        existing = list(remote_dir.glob("*.json"))
        if not existing:
            return
        for path in existing:
            _bump(path)


def build_remote_session_id(prefix: str, character_id: str, user_id: str | None = None) -> str:
    resolved_user_id = user_id or get_default_user_id()
    version = get_remote_session_version(character_id, resolved_user_id)
    return f"{_slugify(prefix)}-{_slugify(character_id)}-{resolved_user_id}-v{version}"
