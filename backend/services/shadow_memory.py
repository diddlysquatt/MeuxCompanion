import os
import re
import shutil
from datetime import datetime, timedelta
from pathlib import Path


DEFAULT_OPENCLAW_WORKSPACE = Path(r"\\wsl.localhost\Ubuntu\home\timse\.openclaw-telegram\workspace")
LEGACY_MEMORY_FILE = "MEMORY.md"
LEGACY_LILLY_MEMORY_DIR = "lilly_companion"
CHARACTER_MEMORY_ROOT = Path("MEMORY") / "characters"
DATE_NOTE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FALLBACK_ASSISTANT_LINES = {
    "Sorry, I couldn't get that response through cleanly. Try again.",
    "Sorry, I couldn't respond right now...",
}


def _normalize_character_id(character_id: str | None) -> str:
    normalized = str(character_id or "lilly").strip().lower().replace(" ", "_")
    normalized = "".join(ch for ch in normalized if ch.isalnum() or ch in {"_", "-"})
    return normalized or "lilly"


def get_openclaw_workspace() -> Path:
    override = os.getenv("LILLY_OPENCLAW_WORKSPACE", "").strip()
    if override:
        return Path(override)
    return DEFAULT_OPENCLAW_WORKSPACE


def _get_legacy_lilly_root() -> Path:
    return get_openclaw_workspace() / LEGACY_LILLY_MEMORY_DIR


def _migrate_legacy_lilly_memory(character_root: Path) -> None:
    legacy_root = _get_legacy_lilly_root()
    if not legacy_root.exists():
        return

    legacy_summary = legacy_root / "MEMORY.md"
    target_summary = character_root / "MEMORY.md"
    if legacy_summary.exists() and not target_summary.exists():
        target_summary.write_text(legacy_summary.read_text(encoding="utf-8"), encoding="utf-8")

    legacy_daily_dir = legacy_root / "memory"
    target_daily_dir = character_root / "memory"
    target_daily_dir.mkdir(parents=True, exist_ok=True)
    if legacy_daily_dir.exists():
        for note_file in legacy_daily_dir.glob("*.md"):
            target_path = target_daily_dir / note_file.name
            if not target_path.exists():
                shutil.copyfile(note_file, target_path)


def get_character_memory_root(character_id: str = "lilly") -> Path:
    normalized = _normalize_character_id(character_id)
    root = get_openclaw_workspace() / CHARACTER_MEMORY_ROOT / normalized
    root.mkdir(parents=True, exist_ok=True)
    if normalized == "lilly":
        _migrate_legacy_lilly_memory(root)
    return root


def get_memory_file(character_id: str = "lilly") -> Path:
    character_root = get_character_memory_root(character_id)
    memory_file = character_root / "MEMORY.md"
    if memory_file.exists():
        return memory_file

    identity_file = character_root / "identity.md"
    if identity_file.exists():
        return identity_file

    legacy_file = get_openclaw_workspace() / LEGACY_MEMORY_FILE
    if legacy_file.exists() and _normalize_character_id(character_id) == "lilly":
        shutil.copyfile(legacy_file, memory_file)
    return memory_file


def get_daily_memory_dir(character_id: str = "lilly") -> Path:
    daily_dir = get_character_memory_root(character_id) / "memory"
    daily_dir.mkdir(parents=True, exist_ok=True)
    return daily_dir


def read_shadow_memory_summary(character_id: str = "lilly") -> str:
    memory_file = get_memory_file(character_id)
    if not memory_file.exists():
        return ""
    return memory_file.read_text(encoding="utf-8").strip()


def read_recent_daily_notes(character_id: str = "lilly", limit: int = 5, max_age_days: int = 7) -> list[dict]:
    memory_dir = get_daily_memory_dir(character_id)
    if not memory_dir.exists():
        return []

    notes: list[dict] = []
    cutoff = datetime.now().date() - timedelta(days=max_age_days)
    candidates: list[Path] = []
    for note_file in sorted(memory_dir.glob("*.md"), reverse=True):
        if not DATE_NOTE_PATTERN.match(note_file.stem):
            continue
        try:
            note_date = datetime.strptime(note_file.stem, "%Y-%m-%d").date()
        except ValueError:
            continue
        if note_date < cutoff:
            continue
        candidates.append(note_file)

    for note_file in candidates[:limit]:
        entries = _parse_daily_note_entries(note_file.read_text(encoding="utf-8"))
        if not entries:
            continue
        notes.append(
            {
                "date": note_file.stem,
                "path": str(note_file),
                "content": "\n\n".join(entries[-3:]),
            }
        )
    return notes


def build_shadow_memory_profile(character_id: str = "lilly", limit: int = 5) -> dict:
    summary = read_shadow_memory_summary(character_id)
    daily_notes = read_recent_daily_notes(character_id, limit=limit)
    return {
        "character_id": _normalize_character_id(character_id),
        "summary": summary,
        "daily_notes": daily_notes,
        "workspace": str(get_character_memory_root(character_id)),
    }


def append_daily_conversation_note(user_message: str, assistant_message: str, character_id: str = "lilly") -> Path:
    cleaned_user = user_message.strip()
    cleaned_assistant = assistant_message.strip()
    target_path = get_daily_memory_dir(character_id) / f"{datetime.now().strftime('%Y-%m-%d')}.md"
    if not cleaned_user or cleaned_user.startswith("[system:"):
        return target_path
    if not cleaned_assistant:
        return target_path
    if cleaned_assistant in FALLBACK_ASSISTANT_LINES:
        return target_path

    entry = (
        f"\n### Desktop Lilly session\n"
        f"- User: {cleaned_user[:1000]}\n"
        f"- Lilly: {cleaned_assistant[:1400]}\n"
    )
    with target_path.open("a", encoding="utf-8") as handle:
        handle.write(entry)
    return target_path


def reset_shadow_daily_notes(character_id: str = "lilly") -> None:
    memory_dir = get_daily_memory_dir(character_id)
    for note_file in memory_dir.glob("*.md"):
        try:
            note_file.unlink()
        except FileNotFoundError:
            continue
        except PermissionError:
            try:
                note_file.write_text("", encoding="utf-8")
            except OSError:
                continue


def delete_shadow_memory(character_id: str) -> bool:
    normalized = _normalize_character_id(character_id)
    if normalized == "lilly":
        return False
    root = get_openclaw_workspace() / CHARACTER_MEMORY_ROOT / normalized
    if not root.exists():
        return False
    shutil.rmtree(root, ignore_errors=True)
    return True


def _parse_daily_note_entries(text: str) -> list[str]:
    chunks = [chunk.strip() for chunk in text.split("### Desktop Lilly session") if chunk.strip()]
    entries: list[str] = []
    seen: set[str] = set()
    for chunk in chunks:
        user_match = re.search(r"- User:\s*(.+)", chunk)
        assistant_match = re.search(r"- Lilly:\s*(.+)", chunk)
        if not user_match or not assistant_match:
            continue
        assistant_text = assistant_match.group(1).strip()
        if assistant_text in FALLBACK_ASSISTANT_LINES:
            continue
        entry = f"User: {user_match.group(1).strip()}\nLilly: {assistant_text}"
        if entry in seen:
            continue
        seen.add(entry)
        entries.append(entry)
    if entries:
        return entries
    fallback = text.strip()
    if not fallback or fallback in FALLBACK_ASSISTANT_LINES:
        return []
    return [fallback]
