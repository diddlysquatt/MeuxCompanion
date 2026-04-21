import os
import re
import shutil
from datetime import datetime, timedelta
from pathlib import Path


DEFAULT_OPENCLAW_WORKSPACE = Path(r"\\wsl.localhost\Ubuntu\home\timse\.openclaw-telegram\workspace")
LEGACY_MEMORY_FILE = "MEMORY.md"
LILLY_MEMORY_DIR = "lilly_companion"
DATE_NOTE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FALLBACK_ASSISTANT_LINES = {
    "Sorry, I couldn't get that response through cleanly. Try again.",
    "Sorry, I couldn't respond right now...",
}


def get_openclaw_workspace() -> Path:
    override = os.getenv("LILLY_OPENCLAW_WORKSPACE", "").strip()
    if override:
        return Path(override)
    return DEFAULT_OPENCLAW_WORKSPACE


def get_lilly_memory_root() -> Path:
    root = get_openclaw_workspace() / LILLY_MEMORY_DIR
    root.mkdir(parents=True, exist_ok=True)
    return root


def get_memory_file() -> Path:
    memory_file = get_lilly_memory_root() / "MEMORY.md"
    if not memory_file.exists():
        legacy_file = get_openclaw_workspace() / LEGACY_MEMORY_FILE
        if legacy_file.exists():
            shutil.copyfile(legacy_file, memory_file)
    return memory_file


def get_daily_memory_dir() -> Path:
    daily_dir = get_lilly_memory_root() / "memory"
    daily_dir.mkdir(parents=True, exist_ok=True)
    return daily_dir


def read_shadow_memory_summary() -> str:
    memory_file = get_memory_file()
    if not memory_file.exists():
        return ""
    return memory_file.read_text(encoding="utf-8").strip()


def read_recent_daily_notes(limit: int = 5, max_age_days: int = 7) -> list[dict]:
    memory_dir = get_daily_memory_dir()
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


def build_shadow_memory_profile(limit: int = 5) -> dict:
    summary = read_shadow_memory_summary()
    daily_notes = read_recent_daily_notes(limit=limit)
    return {
        "summary": summary,
        "daily_notes": daily_notes,
        "workspace": str(get_lilly_memory_root()),
    }


def append_daily_conversation_note(user_message: str, assistant_message: str) -> Path:
    cleaned_user = user_message.strip()
    cleaned_assistant = assistant_message.strip()
    if not cleaned_user or cleaned_user.startswith("[system:"):
        return get_daily_memory_dir() / f"{datetime.now().strftime('%Y-%m-%d')}.md"
    if not cleaned_assistant:
        return get_daily_memory_dir() / f"{datetime.now().strftime('%Y-%m-%d')}.md"
    if cleaned_assistant in FALLBACK_ASSISTANT_LINES:
        return get_daily_memory_dir() / f"{datetime.now().strftime('%Y-%m-%d')}.md"

    memory_dir = get_daily_memory_dir()
    memory_dir.mkdir(parents=True, exist_ok=True)
    today = datetime.now().strftime("%Y-%m-%d")
    note_path = memory_dir / f"{today}.md"
    entry = (
        f"\n### Desktop Lilly session\n"
        f"- User: {cleaned_user[:1000]}\n"
        f"- Lilly: {cleaned_assistant[:1400]}\n"
    )
    with note_path.open("a", encoding="utf-8") as handle:
        handle.write(entry)
    return note_path


def reset_shadow_daily_notes() -> None:
    memory_dir = get_daily_memory_dir()
    for note_file in memory_dir.glob("*.md"):
        note_file.unlink()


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
