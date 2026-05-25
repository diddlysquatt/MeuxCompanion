import base64
import hashlib
import json as _json
import requests
import threading
import time
from collections import OrderedDict
from typing import Optional

from backend.services.config import load_config

VOICES = {
    "en_au_001": "English AU - Female",
    "en_au_002": "English AU - Male",
    "en_uk_001": "English UK - Male 1",
    "en_uk_003": "English UK - Male 2",
    "en_us_001": "English US - Female 1",
    "en_us_002": "English US - Female 2",
    "en_us_006": "English US - Male 1",
    "en_us_007": "English US - Male 2",
    "en_us_009": "English US - Male 3",
    "en_us_010": "English US - Male 4",
    "fr_001": "French - Male 1",
    "fr_002": "French - Male 2",
    "de_001": "German - Female",
    "de_002": "German - Male",
    "es_002": "Spanish - Male",
    "es_mx_002": "Spanish MX - Male",
    "br_001": "Portuguese BR - Female 1",
    "br_003": "Portuguese BR - Female 2",
    "br_004": "Portuguese BR - Female 3",
    "br_005": "Portuguese BR - Male",
    "id_001": "Indonesian - Female",
    "jp_001": "Japanese - Female 1",
    "jp_003": "Japanese - Female 2",
    "jp_005": "Japanese - Female 3",
    "jp_006": "Japanese - Male",
    "kr_002": "Korean - Male 1",
    "kr_003": "Korean - Female",
    "kr_004": "Korean - Male 2",
    "en_male_narration": "Narrator",
    "en_male_funny": "Wacky",
    "en_female_emotional": "Peaceful",
}

ENDPOINTS = [
    "https://tiktok-tts.weilnet.workers.dev/api/generation",
    "https://tiktoktts.com/api/tiktok-tts",
]

TEXT_BYTE_LIMIT = 300

# Reusable HTTP session — connection pooling across all TTS calls
_session = requests.Session()
_session.headers.update({"Content-Type": "application/json"})

# Endpoint health cache — avoid checking every call
_endpoint_status: dict[str, tuple[bool, float]] = {}
_ENDPOINT_TTL = 60.0
_endpoint_lock = threading.Lock()
_tts_cache: OrderedDict[str, tuple[str, float]] = OrderedDict()
_tts_cache_lock = threading.Lock()
_TTS_CACHE_TTL = 60.0 * 60.0
_TTS_CACHE_MAX_ENTRIES = 128


def _endpoint_ok(endpoint_index: int) -> bool:
    """Check if endpoint is available, with 60s TTL cache."""
    base_url = ENDPOINTS[endpoint_index].split("/a")[0]
    with _endpoint_lock:
        cached = _endpoint_status.get(base_url)
        if cached and (time.monotonic() - cached[1]) < _ENDPOINT_TTL:
            return cached[0]
    try:
        r = _session.get(base_url, timeout=3)
        ok = r.status_code == 200
    except requests.RequestException:
        ok = False
    with _endpoint_lock:
        _endpoint_status[base_url] = (ok, time.monotonic())
    return ok


def _normalize_cache_text(text: str) -> str:
    return " ".join((text or "").split()).strip()


def _make_tts_cache_key(provider: str, voice: str, text: str) -> str:
    normalized_text = _normalize_cache_text(text)
    digest = hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()
    return f"{provider}:{voice}:{digest}"


def _get_cached_tts_audio(provider: str, voice: str, text: str) -> Optional[str]:
    cache_key = _make_tts_cache_key(provider, voice, text)
    with _tts_cache_lock:
        cached = _tts_cache.get(cache_key)
        if not cached:
            return None
        audio_b64, cached_at = cached
        if (time.monotonic() - cached_at) > _TTS_CACHE_TTL:
            _tts_cache.pop(cache_key, None)
            return None
        _tts_cache.move_to_end(cache_key)
        return audio_b64


def _store_cached_tts_audio(provider: str, voice: str, text: str, audio_b64: str) -> None:
    cache_key = _make_tts_cache_key(provider, voice, text)
    with _tts_cache_lock:
        _tts_cache[cache_key] = (audio_b64, time.monotonic())
        _tts_cache.move_to_end(cache_key)
        while len(_tts_cache) > _TTS_CACHE_MAX_ENTRIES:
            _tts_cache.popitem(last=False)


def clear_tts_cache() -> None:
    with _tts_cache_lock:
        _tts_cache.clear()


def _split_string(string: str, chunk_size: int) -> list[str]:
    words = string.split()
    result = []
    current_chunk = ""
    for word in words:
        if len(current_chunk) + len(word) + 1 <= chunk_size:
            current_chunk += f" {word}"
        else:
            if current_chunk:
                result.append(current_chunk.strip())
            current_chunk = word
    if current_chunk:
        result.append(current_chunk.strip())
    return result


def _generate_audio(text: str, voice: str, endpoint: str) -> bytes:
    response = _session.post(endpoint, json={"text": text, "voice": voice}, timeout=15)
    return response.content


def _extract_base64(audio_response: bytes, endpoint_index: int) -> Optional[str]:
    """Parse base64 audio data from TTS API response."""
    try:
        data = _json.loads(audio_response)
        if endpoint_index == 0:
            return data.get("data")
        else:
            data_uri = data.get("audio", "") or data.get("data", "")
            if "," in data_uri:
                return data_uri.split(",", 1)[1]
            return data_uri or None
    except (_json.JSONDecodeError, AttributeError):
        return None


def generate_tts(text: str, voice: str = "jp_001") -> Optional[str]:
    """Generate TTS audio and return base64-encoded MP3 data."""
    if not text or voice not in VOICES:
        return None

    normalized_text = _normalize_cache_text(text)
    cached_audio = _get_cached_tts_audio("tiktok", voice, normalized_text)
    if cached_audio:
        return cached_audio

    for endpoint_index, endpoint in enumerate(ENDPOINTS):
        try:
            if not _endpoint_ok(endpoint_index):
                continue

            if len(normalized_text) < TEXT_BYTE_LIMIT:
                audio = _generate_audio(normalized_text, voice, endpoint)
                audio_b64 = _extract_base64(audio, endpoint_index)
                if audio_b64 and audio_b64 != "error":
                    _store_cached_tts_audio("tiktok", voice, normalized_text, audio_b64)
                    return audio_b64
            else:
                text_parts = _split_string(normalized_text, 299)
                audio_parts: list[Optional[str]] = [None] * len(text_parts)

                def gen_thread(part: str, idx: int):
                    audio = _generate_audio(part, voice, endpoint)
                    b64 = _extract_base64(audio, endpoint_index)
                    if b64 and b64 != "error":
                        audio_parts[idx] = b64

                threads = []
                for i, part in enumerate(text_parts):
                    t = threading.Thread(target=gen_thread, args=(part, i))
                    t.start()
                    threads.append(t)

                for t in threads:
                    t.join()

                if all(p is not None for p in audio_parts):
                    # Decode each part, concatenate raw bytes, re-encode
                    raw = b"".join(base64.b64decode(p) for p in audio_parts)
                    audio_b64 = base64.b64encode(raw).decode("utf-8")
                    _store_cached_tts_audio("tiktok", voice, normalized_text, audio_b64)
                    return audio_b64

        except requests.RequestException:
            continue

    return None


def list_voices() -> list[dict]:
    return [{"id": k, "name": v} for k, v in VOICES.items()]


# ========================================
# PROVIDER ABSTRACTION
# ========================================

ELEVENLABS_VOICES = {
    "21m00Tcm4TlvDq8ikWAM": "Rachel",
    "AZnzlk1XvdvUeBnXmlld": "Domi",
    "EXAVITQu4vr4xnSDxMaL": "Bella",
    "ErXwobaYiN019PkySvjV": "Antoni",
    "MF3mGyEYCl7XYWbV9V6O": "Elli",
    "TxGEqnHWrfWFTfGW9XjX": "Josh",
    "VR6AewLTigWG4xSOukaG": "Arnold",
    "pNInz6obpgDQGcFmaJgB": "Adam",
}


def _configured_elevenlabs_voices() -> list[dict]:
    """Merge built-in voices with locally curated ElevenLabs shared-library voices."""
    voices: "OrderedDict[str, str]" = OrderedDict(
        (voice_id, name) for voice_id, name in ELEVENLABS_VOICES.items()
    )
    try:
        config = load_config()
    except Exception:
        config = {}

    configured = config.get("elevenlabs_voices", [])
    if isinstance(configured, dict):
        configured = [
            {"id": voice_id, "name": name}
            for voice_id, name in configured.items()
        ]

    if isinstance(configured, list):
        for item in configured:
            if not isinstance(item, dict):
                continue
            voice_id = str(item.get("id") or item.get("voice_id") or "").strip()
            name = str(item.get("name") or item.get("label") or voice_id).strip()
            if voice_id:
                voices[voice_id] = name or voice_id

    return [{"id": voice_id, "name": name} for voice_id, name in voices.items()]

OPENAI_TTS_VOICES = {
    "alloy": "Alloy - balanced",
    "echo": "Echo - crisp",
    "fable": "Fable - expressive",
    "onyx": "Onyx - deeper",
    "nova": "Nova - warm",
    "shimmer": "Shimmer - airy",
}

XAI_TTS_VOICES = {
    "eve": "Eve - energetic",
    "ara": "Ara - warm",
    "rex": "Rex - clear",
    "sal": "Sal - smooth",
    "leo": "Leo - authoritative",
}


def _generate_elevenlabs(text: str, voice: str, api_key: str) -> Optional[str]:
    """Generate TTS via ElevenLabs API."""
    try:
        resp = _session.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{voice}",
            headers={"xi-api-key": api_key, "Content-Type": "application/json"},
            json={"text": text, "model_id": "eleven_multilingual_v2"},
            timeout=15,
        )
        if resp.status_code == 200:
            return base64.b64encode(resp.content).decode("utf-8")
    except requests.RequestException:
        pass
    return None


def _generate_openai_tts(text: str, voice: str, api_key: str) -> Optional[str]:
    """Generate TTS via OpenAI TTS API."""
    try:
        from openai import OpenAI
        client = OpenAI(api_key=api_key)
        response = client.audio.speech.create(
            model="tts-1",
            voice=voice,
            input=text,
        )
        return base64.b64encode(response.content).decode("utf-8")
    except Exception:
        return None


def _generate_xai_tts(text: str, voice: str, api_key: str) -> Optional[str]:
    """Generate TTS via xAI's /v1/tts endpoint."""
    try:
        response = _session.post(
            "https://api.x.ai/v1/tts",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={"text": text, "voice_id": voice, "language": "en", "optimize_streaming_latency": 1},
            timeout=12,
        )
        if response.status_code == 200 and response.content:
            return base64.b64encode(response.content).decode("utf-8")
    except requests.RequestException:
        pass
    return None


def generate_tts_auto(text: str) -> Optional[str]:
    """Generate TTS using the provider configured in config.json."""
    config = load_config()
    tts_config = config.get("tts", {})
    provider = tts_config.get("provider", "tiktok")
    voice = tts_config.get("voice", "jp_001")
    api_key = tts_config.get("api_key")
    normalized_text = _normalize_cache_text(text)
    if not normalized_text:
        return None

    cached_audio = _get_cached_tts_audio(provider, voice, normalized_text)
    if cached_audio:
        return cached_audio

    if provider == "elevenlabs" and api_key:
        audio_b64 = _generate_elevenlabs(normalized_text, voice, api_key)
    elif provider == "openai_tts" and api_key:
        audio_b64 = _generate_openai_tts(normalized_text, voice, api_key)
    elif provider == "xai_tts" and api_key:
        audio_b64 = _generate_xai_tts(normalized_text, voice, api_key)
    else:
        return generate_tts(normalized_text, voice)

    if audio_b64:
        _store_cached_tts_audio(provider, voice, normalized_text, audio_b64)
    return audio_b64


def generate_tts_with_overrides(
    text: str,
    *,
    voice: str | None = None,
    provider: str | None = None,
    api_key: str | None = None,
) -> Optional[str]:
    """Generate TTS using the configured provider, with optional preview overrides."""
    config = load_config()
    current_tts = config.get("tts", {})
    target_provider = provider or current_tts.get("provider", "tiktok")
    saved_provider = config.get("tts_providers", {}).get(target_provider, {})
    target_voice = voice or saved_provider.get("voice") or current_tts.get("voice", "jp_001")
    target_api_key = api_key if api_key is not None else (
        saved_provider.get("api_key") or current_tts.get("api_key")
    )
    normalized_text = _normalize_cache_text(text)
    if not normalized_text:
        return None

    cached_audio = _get_cached_tts_audio(target_provider, target_voice, normalized_text)
    if cached_audio:
        return cached_audio

    if target_provider == "elevenlabs" and target_api_key:
        audio_b64 = _generate_elevenlabs(normalized_text, target_voice, target_api_key)
        if audio_b64:
            _store_cached_tts_audio(target_provider, target_voice, normalized_text, audio_b64)
        return audio_b64
    if target_provider == "openai_tts" and target_api_key:
        audio_b64 = _generate_openai_tts(normalized_text, target_voice, target_api_key)
        if audio_b64:
            _store_cached_tts_audio(target_provider, target_voice, normalized_text, audio_b64)
        return audio_b64
    if target_provider == "xai_tts" and target_api_key:
        audio_b64 = _generate_xai_tts(normalized_text, target_voice, target_api_key)
        if audio_b64:
            _store_cached_tts_audio(target_provider, target_voice, normalized_text, audio_b64)
        return audio_b64
    return generate_tts(normalized_text, target_voice)


def list_voices_for_provider(provider: str) -> list[dict]:
    """Return voice list for a given TTS provider."""
    if provider == "elevenlabs":
        return _configured_elevenlabs_voices()
    elif provider == "openai_tts":
        return [{"id": k, "name": v} for k, v in OPENAI_TTS_VOICES.items()]
    elif provider == "xai_tts":
        return [{"id": k, "name": v} for k, v in XAI_TTS_VOICES.items()]
    else:
        return list_voices()
