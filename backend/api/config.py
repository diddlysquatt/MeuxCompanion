from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from openai import OpenAI

try:
    from anthropic import Anthropic
except ImportError:  # pragma: no cover
    Anthropic = None  # type: ignore[assignment]

from backend.services.config import (
    load_config, mutate_config, mask_config,
    get_configured_providers,
    LLM_PRESETS, TTS_PRESETS,
)
from backend.services.llm import _openai_compatible_chat_params
from backend.services.openclaw_gateway import get_recent_activity

router = APIRouter()


class ConfigUpdate(BaseModel):
    user: Optional[dict] = None
    llm: Optional[dict] = None
    tts: Optional[dict] = None
    active_character: Optional[str] = None
    onboarding_complete: Optional[bool] = None
    experience: Optional[dict] = None
    openclaw: Optional[dict] = None
    supermemory: Optional[dict] = None
    mempalace: Optional[dict] = None
    voice_realtime: Optional[dict] = None
    runpod: Optional[dict] = None
    graydient: Optional[dict] = None
    avatar: Optional[dict] = None


class TestLLMRequest(BaseModel):
    provider: Optional[str] = None
    base_url: str
    api_key: Optional[str] = None
    model: str
    reasoning_enabled: Optional[bool] = None
    reasoning_effort: Optional[str] = None


def _merge_scoped_provider_config(
    config: dict,
    section: str,
    update: dict,
    provider_store: str,
) -> dict:
    current = config.get(section, {}) if isinstance(config.get(section), dict) else {}
    merged = {**current, **update}
    provider = str(merged.get("provider") or "").strip().lower()
    previous_provider = str(current.get("provider") or "").strip().lower()

    if provider and "api_key" not in update:
        saved_key = config.get(provider_store, {}).get(provider, {}).get("api_key")
        if saved_key:
            merged["api_key"] = saved_key
        elif provider != previous_provider:
            merged["api_key"] = None

    return merged


@router.get("/api/config")
def get_config():
    config = load_config()
    return mask_config(config)


@router.post("/api/config")
def update_config(body: ConfigUpdate):
    update = body.model_dump(exclude_none=True) if hasattr(body, "model_dump") else body.dict(exclude_none=True)

    def apply_update(config: dict) -> None:
        for key, value in update.items():
            if key == "llm" and isinstance(value, dict):
                config[key] = _merge_scoped_provider_config(config, "llm", value, "llm_providers")
            elif key == "tts" and isinstance(value, dict):
                config[key] = _merge_scoped_provider_config(config, "tts", value, "tts_providers")
            elif isinstance(value, dict) and isinstance(config.get(key), dict):
                config[key] = {**config[key], **value}
            else:
                config[key] = value

    mutate_config(apply_update)
    return {"ok": True}


@router.get("/api/settings")
def get_settings():
    return mask_config(load_config())


@router.get("/api/openclaw/activity")
def get_openclaw_activity(limit: int = 5, since_minutes: int = 120):
    bounded_limit = max(1, min(limit, 20))
    bounded_since = max(1, min(since_minutes, 24 * 60))
    return {
        "enabled": bool(load_config().get("openclaw", {}).get("shadow_activity_in_prompt", False)),
        "items": get_recent_activity(limit=bounded_limit, since_minutes=bounded_since),
    }


@router.post("/api/settings")
def update_settings(body: ConfigUpdate):
    return update_config(body)


@router.get("/api/config/presets")
def get_presets():
    return {"llm": LLM_PRESETS, "tts": TTS_PRESETS}


@router.post("/api/config/test-llm")
def test_llm(body: TestLLMRequest):
    try:
        config = load_config()
        current_config = config.get("llm", {})
        provider = (body.provider or current_config.get("provider") or "").strip().lower()
        saved_provider = config.get("llm_providers", {}).get(provider, {})
        api_key = body.api_key
        if not api_key and current_config.get("provider") == provider:
            api_key = current_config.get("api_key")
        if not api_key:
            api_key = saved_provider.get("api_key")
        base_url = body.base_url or saved_provider.get("base_url") or current_config.get("base_url") or ""
        model = body.model or saved_provider.get("model") or current_config.get("model") or ""
        reasoning_enabled = (
            body.reasoning_enabled
            if body.reasoning_enabled is not None
            else saved_provider.get("reasoning_enabled", current_config.get("reasoning_enabled", False))
        )
        reasoning_effort = body.reasoning_effort or saved_provider.get("reasoning_effort") or current_config.get("reasoning_effort") or "high"
        if provider == "openclaw":
            from backend.services.openclaw_gateway import resolve_gateway_settings

            settings = resolve_gateway_settings()
            return {
                "success": True,
                "message": "enabled" if settings.get("enabled") else "available",
                "gateway_url": settings.get("gateway_url"),
                "agent_id": settings.get("agent_id"),
            }
        if provider == "anthropic":
            if Anthropic is None:
                return {"success": False, "error": "Anthropic SDK not installed"}
            client = Anthropic(
                base_url=base_url or None,
                api_key=api_key or "",
            )
            response = client.messages.create(
                model=model,
                messages=[{"role": "user", "content": "Say hi in one word."}],
                max_tokens=10,
            )
            content = getattr(response, "content", []) or []
            text = "".join(
                str(getattr(block, "text", "")).strip()
                for block in content
                if getattr(block, "text", None)
            )
            return {"success": True, "message": text.strip()}

        client = OpenAI(
            base_url=base_url,
            api_key=api_key or "not-needed",
        )
        response = client.chat.completions.create(
            **_openai_compatible_chat_params(
                provider=provider,
                model=model,
                messages=[{"role": "user", "content": "Say hi in one word."}],
                temperature=0.7,
                max_tokens=256,
                stream=False,
                reasoning_enabled=bool(reasoning_enabled),
                reasoning_effort=str(reasoning_effort),
            ),
            timeout=15,
        )
        text = response.choices[0].message.content or ""
        return {"success": True, "message": text.strip()}
    except Exception as e:
        return {"success": False, "error": str(e)}


@router.get("/api/config/configured")
def get_configured():
    """Return which providers have been configured."""
    return get_configured_providers()


class SwitchProviderRequest(BaseModel):
    provider: str


@router.post("/api/config/switch-llm")
def switch_llm(body: SwitchProviderRequest):
    """Switch active LLM provider, restoring saved per-provider config."""
    preset = LLM_PRESETS.get(body.provider)
    if not preset:
        raise HTTPException(status_code=400, detail="Unknown provider")

    def apply_switch(config: dict) -> None:
        saved = config.get("llm_providers", {}).get(body.provider)
        config["llm"] = {
            "provider": body.provider,
            "base_url": saved.get("base_url", preset["base_url"]) if saved else preset["base_url"],
            "api_key": saved.get("api_key") if saved else None,
            "model": saved.get("model", preset["default_model"]) if saved else preset["default_model"],
            "preset_id": saved.get("preset_id", preset.get("default_preset_id", "")) if saved else preset.get("default_preset_id", ""),
            "reasoning_enabled": saved.get("reasoning_enabled", preset.get("default_reasoning_enabled", False)) if saved else preset.get("default_reasoning_enabled", False),
            "reasoning_effort": saved.get("reasoning_effort", preset.get("default_reasoning_effort", "high")) if saved else preset.get("default_reasoning_effort", "high"),
        }
        if body.provider == "openclaw":
            config.setdefault("openclaw", {})["enabled"] = True

    mutate_config(apply_switch)
    return {"ok": True}


@router.post("/api/config/switch-tts")
def switch_tts(body: SwitchProviderRequest):
    """Switch active TTS provider, restoring saved per-provider config."""
    preset = TTS_PRESETS.get(body.provider)
    if not preset:
        raise HTTPException(status_code=400, detail="Unknown provider")
    default_voice = preset.get("default_voice", "jp_001")

    def apply_switch(config: dict) -> None:
        saved = config.get("tts_providers", {}).get(body.provider)
        config["tts"] = {
            "provider": body.provider,
            "api_key": saved.get("api_key") if saved else None,
            "voice": saved.get("voice", default_voice) if saved else default_voice,
        }

    mutate_config(apply_switch)
    return {"ok": True}
