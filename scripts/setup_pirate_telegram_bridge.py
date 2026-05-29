from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.services.config import CONFIG_PATH, load_config, save_config
from backend.services.pirate_telegram import pirate_telegram_status, request_telegram_login_code


def main() -> int:
    parser = argparse.ArgumentParser(description="Configure LillyCompanion's Pirate/Hybrid Diffusion Telegram bridge.")
    parser.add_argument("--api-id", type=int, help="Telegram API ID from https://my.telegram.org/apps")
    parser.add_argument("--api-hash", help="Telegram API hash from https://my.telegram.org/apps")
    parser.add_argument("--phone", help="Telegram account phone number, including country code")
    parser.add_argument("--bot", default="piratediffusion_bot", help="Hybrid/Pirate Diffusion bot username")
    parser.add_argument("--no-auto-send", action="store_true", help="Save config but do not auto-send image requests")
    parser.add_argument("--send-code", action="store_true", help="Request the Telegram login code after saving config")
    args = parser.parse_args()

    config = load_config()
    graydient = config.setdefault("graydient", {})
    graydient["enabled"] = True
    telegram = graydient.setdefault("telegram", {})
    telegram["enabled"] = True
    telegram["auto_send"] = not args.no_auto_send
    telegram["bot_username"] = str(args.bot or "piratediffusion_bot").lstrip("@")
    if args.api_id:
        telegram["api_id"] = args.api_id
    if args.api_hash:
        telegram["api_hash"] = args.api_hash
    if args.phone:
        telegram["phone"] = args.phone
    save_config(config)

    result = {
        "saved_to": str(CONFIG_PATH),
        "status": pirate_telegram_status(),
    }
    if args.send_code:
        result["login_code"] = request_telegram_login_code(api_id=args.api_id, api_hash=args.api_hash, phone=args.phone)
        result["status"] = pirate_telegram_status()
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
