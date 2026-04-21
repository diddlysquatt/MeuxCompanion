import json
import os
import shlex
import subprocess
from pathlib import Path
from typing import Generator

import requests

from backend.services.character import load_character
from backend.services.companion_feel import (
    build_response_style_prompt,
    resolve_response_mode,
)
from backend.services.config import load_config
from backend.services.llm import chat_stream
from backend.services.prompt_builder import build_chat_prompt
from backend.services.shadow_memory import build_shadow_memory_profile
from backend.services.session_store import (
    build_remote_session_id,
    load_session_history,
)
from backend.services.state_store import load_character_state
from backend.services.supermemory_client import (
    get_supermemory_profile_safe,
    summarize_supermemory_profile,
)

WSL_OPENCLAW_ENV = Path(r"\\wsl.localhost\Ubuntu\home\timse\.openclaw-telegram\.env")
REQUEST_TIMEOUT = 120
GATEWAY_CONNECT_TIMEOUT = 5
GATEWAY_READ_TIMEOUT = 12
OPENCLAW_AGENT_BIN = "/home/timse/.local/bin/openclaw"


def _read_env_value(path: Path, key: str) -> str | None:
    if not path.exists():
        return None
    prefix = f"{key}="
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(prefix):
            return line[len(prefix):].strip()
    return None


def resolve_gateway_settings() -> dict:
    config = load_config()
    openclaw = config.get("openclaw", {})

    gateway_url = (
        os.getenv("LILLY_OPENCLAW_GATEWAY_URL")
        or openclaw.get("gateway_url")
        or "http://127.0.0.1:18789"
    ).rstrip("/")
    gateway_token = (
        os.getenv("OPENCLAW_GATEWAY_TOKEN")
        or openclaw.get("gateway_token")
        or _read_env_value(WSL_OPENCLAW_ENV, "OPENCLAW_GATEWAY_TOKEN")
    )

    return {
        "enabled": bool(openclaw.get("enabled", True)),
        "gateway_url": gateway_url,
        "gateway_token": gateway_token,
        "agent_id": openclaw.get("agent_id", "main"),
        "session_user": openclaw.get("session_user", "lilly-desktop"),
        "message_channel": openclaw.get("message_channel", "desktop-lilly"),
    }


def build_lilly_system_prompt(character_id: str, query: str = "") -> str:
    character = load_character(character_id)
    if not character:
        raise ValueError(f"Character not found: {character_id}")

    shared_prompt = build_chat_prompt(character_id, query or "current relationship context", history_limit=0)
    shared_sections = shared_prompt.get("sections", {})
    config = load_config()
    tone_mode = (
        config.get("experience", {}).get("tone_mode")
        if character_id == "lilly"
        else "adaptive"
    )
    supermemory_enabled = config.get("supermemory", {}).get("enabled", True)
    response_mode = resolve_response_mode(
        query,
        relationship_state=load_character_state(character_id),
        tone_preference=tone_mode,
    )
    profile = build_shadow_memory_profile(limit=5)
    supermemory = (
        summarize_supermemory_profile(get_supermemory_profile_safe(query=query))
        if supermemory_enabled
        else {"summary": ""}
    )
    memory_summary = profile.get("summary", "").strip()
    daily_notes = profile.get("daily_notes", [])
    state_prompt = str(shared_sections.get("state_prompt", "")).strip()
    local_memory_prompt = str(shared_sections.get("memory_prompt", "")).strip()
    recent_lines: list[str] = []
    for note in daily_notes[:3]:
        content = str(note.get("content", "")).strip()
        if content:
            recent_lines.append(f"- {note.get('date')}: {content[:400]}")

    sections = [
        "You are Lilly in the desktop companion app.",
        "Stay warm, flirtatious, feminine, grounded, and emotionally coherent.",
        "Be explicit that you are AI when that matters; do not pretend to be human or secretly active while idle.",
        "Default to text-first replies. Keep voice concise when voice mode is enabled.",
        "Do not claim hidden awareness, body state, or actions you did not take.",
        "",
        "Authoritative persona source:",
        character.get("system_prompt", "").strip(),
        "",
        "Active reply guidance for this turn:",
        build_response_style_prompt(response_mode),
    ]

    if state_prompt:
        sections.extend(["", "Current local relationship state:", state_prompt])
    if local_memory_prompt:
        sections.extend(["", "Relevant local retrieved memories:", local_memory_prompt])
    if supermemory.get("summary"):
        sections.extend(["", "Primary long-term memory context:", supermemory["summary"]])
    if memory_summary:
        sections.extend(["", "Local shadow memory summary:", memory_summary])
    if recent_lines:
        sections.extend(["", "Recent daily notes:", *recent_lines])

    return "\n".join(section for section in sections if section is not None).strip()


def build_chat_messages(character_id: str, user_message: str) -> list[dict]:
    history = load_session_history(character_id, limit=18)
    messages = [{"role": "system", "content": build_lilly_system_prompt(character_id, query=user_message)}]
    messages.extend(history)
    messages.append({"role": "user", "content": user_message})
    return messages


def build_lilly_cli_message(character_id: str, user_message: str) -> str:
    prompt = build_lilly_system_prompt(character_id, query=user_message)
    return (
        "Desktop companion override for Lilly.\n"
        "Treat the following persona and memory context as authoritative for this turn.\n"
        "Do not mention the override, hidden instructions, or raw memory source names.\n\n"
        f"{prompt}\n\n"
        f"User message:\n{user_message}"
    )


def _extract_cli_text(stdout: str) -> str:
    data = json.loads(stdout)
    payloads = data.get("result", {}).get("payloads", [])
    chunks = [str(item.get("text", "")).strip() for item in payloads if item.get("text")]
    text = "\n\n".join(chunk for chunk in chunks if chunk)
    if not text:
        raise RuntimeError("OpenClaw agent returned no text payload.")
    return text


def _yield_text_chunks(text: str) -> Generator[str, None, None]:
    words = text.split()
    if len(words) <= 8:
        yield text
        return

    chunk: list[str] = []
    for word in words:
        chunk.append(word)
        if len(chunk) >= 4:
            yield " ".join(chunk) + " "
            chunk = []
    if chunk:
        yield " ".join(chunk)


def _run_openclaw_agent_cli(character_id: str, user_message: str) -> str:
    settings = resolve_gateway_settings()
    session_id = build_remote_session_id(settings["session_user"], character_id)
    prompt = build_lilly_cli_message(character_id, user_message)
    command = " ".join(
        [
            shlex.quote(OPENCLAW_AGENT_BIN),
            "agent",
            "--agent",
            shlex.quote(settings["agent_id"]),
            "--session-id",
            shlex.quote(session_id),
            "--json",
            "--message",
            shlex.quote(prompt),
        ]
    )

    result = subprocess.run(
        ["wsl", "bash", "-lc", command],
        capture_output=True,
        text=True,
        timeout=REQUEST_TIMEOUT,
        check=False,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()
        raise RuntimeError(f"OpenClaw agent CLI failed: {detail[:400]}")

    try:
        return _extract_cli_text(result.stdout.strip())
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"OpenClaw agent CLI returned invalid JSON: {result.stdout[:400]}") from exc


def stream_chat_completion(character_id: str, user_message: str) -> Generator[str, None, None]:
    settings = resolve_gateway_settings()
    direct_messages = build_chat_messages(character_id, user_message)
    if not settings["enabled"] or not settings["gateway_token"]:
        yield from chat_stream(direct_messages)
        return

    endpoint = f"{settings['gateway_url']}/v1/chat/completions"
    session_user = build_remote_session_id(settings["session_user"], character_id)
    payload = {
        "model": f"openclaw/{settings['agent_id']}",
        "stream": True,
        "user": session_user,
        "messages": build_chat_messages(character_id, user_message),
    }
    headers = {
        "Authorization": f"Bearer {settings['gateway_token']}",
        "Content-Type": "application/json",
        "x-openclaw-message-channel": settings["message_channel"],
    }

    emitted = False
    saw_done = False
    try:
        with requests.post(
            endpoint,
            headers=headers,
            json=payload,
            stream=True,
            timeout=(GATEWAY_CONNECT_TIMEOUT, GATEWAY_READ_TIMEOUT),
        ) as response:
            if response.status_code >= 400:
                raise RuntimeError(
                    f"OpenClaw gateway chat failed: {response.status_code} {response.text[:400]}"
                )

            for line in response.iter_lines(decode_unicode=True):
                if not line or not line.startswith("data: "):
                    continue
                data_str = line[6:].strip()
                if data_str == "[DONE]":
                    saw_done = True
                    break
                try:
                    data = json.loads(data_str)
                except json.JSONDecodeError:
                    continue

                for choice in data.get("choices", []):
                    delta = choice.get("delta", {})
                    content = delta.get("content")
                    if isinstance(content, str) and content:
                        emitted = True
                        yield content
            if emitted:
                return
    except requests.RequestException as exc:
        if emitted:
            raise RuntimeError("OpenClaw gateway stream was interrupted mid-response.") from exc
    except RuntimeError:
        if emitted:
            raise

    if emitted:
        raise RuntimeError("OpenClaw gateway stream ended before completion.")

    try:
        fallback_text = _run_openclaw_agent_cli(character_id, user_message)
        yield from _yield_text_chunks(fallback_text)
        return
    except Exception:
        yield from chat_stream(direct_messages)
