"""One-shot migration: point the avatar image config at Pirate Diffusion /
Graydient and strip the dead RunPod/FAL data left in config.json after the
code purge. Idempotent. Prints a before/after summary."""
import json
import sys
from pathlib import Path

CONFIG = Path(__file__).resolve().parent.parent / "config.json"


def main() -> int:
    data = json.loads(CONFIG.read_text(encoding="utf-8"))

    before = {
        "avatar.provider": data.get("avatar", {}).get("provider"),
        "avatar.nsfw_default_model": data.get("avatar", {}).get("nsfw_default_model"),
        "has_runpod_section": "runpod" in data,
        "has_avatar_fal_key": "fal_api_key" in data.get("avatar", {}),
        "tts.provider": data.get("tts", {}).get("provider"),
        "has_xai_tts_provider": "xai_tts" in data.get("tts_providers", {}),
    }

    avatar = data.setdefault("avatar", {})
    avatar["provider"] = "graydient"
    avatar["default_model"] = "graydient:render"
    avatar["nsfw_default_model"] = "graydient:render"
    avatar["edit_model"] = "graydient:render"
    avatar["nsfw_edit_model"] = "graydient:render"
    avatar["fallback_models"] = []
    avatar["nsfw_fallback_models"] = []
    # Drop dead FAL/RunPod-era keys (the code that read them is gone).
    for dead_key in ("fal_api_key", "replicate_api_key", "api_key"):
        avatar.pop(dead_key, None)

    # Remove the dead top-level RunPod workflow catalog (held a live RunPod key)
    # and the never-wired Replicate block (0 backend references).
    data.pop("runpod", None)
    data.pop("replicate", None)

    # xAI realtime/live voice was removed, and the generated xAI TTS provider
    # is no longer offered in the UI. Keep ElevenLabs/OpenAI/TikTok only.
    data.get("tts_providers", {}).pop("xai_tts", None)
    if data.get("tts", {}).get("provider") == "xai_tts":
        data["tts"]["provider"] = "elevenlabs"

    after = {
        "avatar.provider": avatar.get("provider"),
        "avatar.nsfw_default_model": avatar.get("nsfw_default_model"),
        "has_runpod_section": "runpod" in data,
        "has_avatar_fal_key": "fal_api_key" in avatar,
        "tts.provider": data.get("tts", {}).get("provider"),
        "has_xai_tts_provider": "xai_tts" in data.get("tts_providers", {}),
    }

    CONFIG.write_text(json.dumps(data, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")

    print("BEFORE:", json.dumps(before, indent=2))
    print("AFTER :", json.dumps(after, indent=2))
    print("OK: config.json migrated to Pirate Diffusion only.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
