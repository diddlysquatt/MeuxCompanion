from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path

from telethon import TelegramClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.services.config import ROOT_DIR, load_config


DEFAULT_QUERIES = [
    "noobai",
    "wai",
    "illustrious",
    "animagine",
    "pony realism",
    "ponyrealism",
    "realvis",
    "epicrealism",
    "juggernaut",
    "cyberrealistic",
    "zimage",
    "realcartoon",
    "anime realism",
    "hyperrealistic detail",
    "lightning xl",
]


def _telegram_settings() -> dict[str, str]:
    section = load_config().get("graydient", {})
    telegram = section.get("telegram", {}) if isinstance(section.get("telegram"), dict) else {}
    session_path = Path(str(telegram.get("session_path") or ROOT_DIR / "data" / "pirate_results" / "telegram" / "pirate_telegram.session"))
    if not session_path.is_absolute():
        session_path = ROOT_DIR / session_path
    return {
        "api_id": str(telegram.get("api_id") or ""),
        "api_hash": str(telegram.get("api_hash") or ""),
        "bot_username": str(telegram.get("bot_username") or "piratediffusion_bot").lstrip("@"),
        "session_path": str(session_path),
    }


async def _refresh(queries: list[str], limit: int) -> dict[str, object]:
    settings = _telegram_settings()
    client = TelegramClient(settings["session_path"], int(settings["api_id"]), settings["api_hash"])
    await client.connect()
    if not await client.is_user_authorized():
        await client.disconnect()
        raise RuntimeError("Telegram session is not authorized. Run scripts/setup_pirate_telegram_bridge.py first.")
    bot = await client.get_entity(settings["bot_username"])
    output: dict[str, object] = {"created_at": datetime.now().isoformat(timespec="seconds"), "queries": {}}
    try:
        for query in queries:
            sent = await client.send_message(bot, f"/concept /search:{query}")
            await asyncio.sleep(3)
            replies = []
            async for message in client.iter_messages(bot, limit=limit, min_id=sent.id):
                text = str(getattr(message, "message", "") or "").strip()
                if text:
                    replies.append({"message_id": message.id, "text": text})
            output["queries"][query] = replies
    finally:
        await client.disconnect()
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description="Refresh Pirate Diffusion concept search results through Telegram.")
    parser.add_argument("queries", nargs="*", help="Optional /concept /search queries. Defaults to the curated LillyCompanion set.")
    parser.add_argument("--limit", type=int, default=4, help="Telegram reply messages to inspect per query.")
    args = parser.parse_args()
    queries = args.queries or DEFAULT_QUERIES
    result = asyncio.run(_refresh(queries, max(1, args.limit)))
    out_dir = ROOT_DIR / "data" / "pirate_results"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"concept_search_{datetime.now().strftime('%Y-%m-%d_%H%M%S')}.json"
    out_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(out_path)


if __name__ == "__main__":
    main()
