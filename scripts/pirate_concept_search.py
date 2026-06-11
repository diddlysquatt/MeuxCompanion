"""Live Pirate Diffusion concept-search harness.

Sends `/concept /search:<term>` to the Pirate Diffusion Telegram bot for each
CLI term and prints every text reply, so we can verify EXACT concept tokens
(`<...>` strings) before wiring them into pirateConceptCatalog.ts. Reuses the
project's existing Telethon session/settings from backend.services.pirate_telegram
(resolve_pirate_telegram_settings + _authorized_client) — no auth reimplementation.

Usage:
    python scripts/pirate_concept_search.py country western flux
    python scripts/pirate_concept_search.py --raw "/concept /recent"

Notes:
- One term at a time with a ~4s gap between sends (be polite to the bot).
- Waits ~8s after each send, then collects every newer text reply from the bot.
- Output is plain text; redirect/tee it to keep a record, e.g.:
    python scripts/pirate_concept_search.py country western >> output/research/concept-search-results.txt
"""
from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.services.pirate_telegram import (  # noqa: E402
    _authorized_client,
    resolve_pirate_telegram_settings,
)

SEND_GAP_SECONDS = 4.0
REPLY_WAIT_SECONDS = 8.0
REPLY_SCAN_LIMIT = 12


def _reply_urls(message) -> list[str]:
    """Pull hyperlink targets (e.g. the per-concept 'info' links) out of a bot reply."""
    urls: list[str] = []
    for entity in getattr(message, "entities", None) or []:
        url = getattr(entity, "url", None)
        if url:
            urls.append(str(url))
    return urls


async def _search(terms: list[str], *, raw: bool = False, show_urls: bool = False) -> None:
    settings = resolve_pirate_telegram_settings()
    client = await _authorized_client(settings)
    try:
        bot = await client.get_entity(settings["bot_username"])
        for index, term in enumerate(terms):
            if index:
                await asyncio.sleep(SEND_GAP_SECONDS)
            command = term if raw else f"/concept /search:{term}"
            sent = await client.send_message(bot, command)
            print(f"\n=== {command} ({datetime.now().isoformat(timespec='seconds')}) ===", flush=True)
            await asyncio.sleep(REPLY_WAIT_SECONDS)
            replies: list[tuple[str, list[str]]] = []
            async for message in client.iter_messages(bot, limit=REPLY_SCAN_LIMIT, min_id=sent.id):
                if bool(getattr(message, "out", False)):
                    continue  # our own outgoing message
                text = str(getattr(message, "message", "") or "").strip()
                if text:
                    replies.append((text, _reply_urls(message) if show_urls else []))
            if not replies:
                print("(no text reply within wait window)", flush=True)
            # iter_messages returns newest-first; print in chronological order.
            for text, urls in reversed(replies):
                print(text, flush=True)
                for url in urls:
                    print(f"  [link] {url}", flush=True)
                print("--- end reply ---", flush=True)
    finally:
        await client.disconnect()


def main() -> int:
    # Bot replies often contain emoji; keep Windows consoles from choking.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Send /concept /search:<term> queries to the Pirate Diffusion bot and print replies.")
    parser.add_argument("terms", nargs="+", help="Search terms, e.g. country western flux")
    parser.add_argument("--raw", action="store_true", help="Send each argument verbatim as a full bot command (e.g. \"/concept /recent\") instead of wrapping it in /concept /search:.")
    parser.add_argument("--urls", action="store_true", help="Also print hyperlink targets embedded in the bot replies (example/info/render links).")
    args = parser.parse_args()
    try:
        asyncio.run(_search([term.strip() for term in args.terms if term.strip()], raw=args.raw, show_urls=args.urls))
    except Exception as exc:  # record the exact error; callers fall back to static work
        print(f"ERROR: {type(exc).__name__}: {exc}", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
