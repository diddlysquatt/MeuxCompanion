from typing import Generator

from openai import OpenAI

try:
    from anthropic import Anthropic
except ImportError:  # pragma: no cover - handled by runtime error when selected
    Anthropic = None  # type: ignore[assignment]

from backend.services.config import load_config

_cached_openai_clients: dict[str, OpenAI] = {}
_cached_anthropic_clients: dict[str, Anthropic] = {}
_OPENAI_MAX_COMPLETION_PREFIXES = ("gpt-5", "o1", "o3", "o4")
_DEEPSEEK_V4_PREFIXES = ("deepseek-v4-", "deepseek/deepseek-v4-")


def _resolve_llm_settings() -> tuple[str, str, str, str, dict]:
    config = load_config()
    llm = config.get("llm", {})
    provider = str(llm.get("provider") or "openrouter").strip().lower()
    base_url = str(llm.get("base_url") or "").strip()
    api_key = str(llm.get("api_key") or "not-needed").strip() or "not-needed"
    model = str(llm.get("model") or "").strip()
    return provider, base_url, api_key, model, llm


def _get_openai_client(base_url: str, api_key: str) -> OpenAI:
    cache_key = f"{base_url}|{api_key}"
    client = _cached_openai_clients.get(cache_key)
    if client is None:
        client = OpenAI(base_url=base_url, api_key=api_key)
        _cached_openai_clients[cache_key] = client
    return client


def _get_anthropic_client(base_url: str, api_key: str) -> Anthropic:
    if Anthropic is None:
        raise RuntimeError("Anthropic SDK is not installed")
    cache_key = f"{base_url}|{api_key}"
    client = _cached_anthropic_clients.get(cache_key)
    if client is None:
        client = Anthropic(api_key=api_key, base_url=base_url or None)
        _cached_anthropic_clients[cache_key] = client
    return client


def _openai_compatible_chat_params(
    *,
    provider: str,
    model: str,
    messages: list[dict],
    temperature: float,
    max_tokens: int,
    stream: bool,
    reasoning_enabled: bool | None = None,
    reasoning_effort: str | None = None,
) -> dict:
    params = {
        "model": model,
        "messages": messages,
        "stream": stream,
    }
    if provider == "deepseek" and model.startswith(_DEEPSEEK_V4_PREFIXES):
        params["max_tokens"] = max_tokens
        if reasoning_enabled:
            params["reasoning_effort"] = reasoning_effort or "high"
            params["extra_body"] = {"thinking": {"type": "enabled"}}
        else:
            params["temperature"] = temperature
            params["extra_body"] = {"thinking": {"type": "disabled"}}
        return params
    if provider == "openai" and model.startswith(_OPENAI_MAX_COMPLETION_PREFIXES):
        params["max_completion_tokens"] = max_tokens
    else:
        params["temperature"] = temperature
        params["max_tokens"] = max_tokens
    return params


def _messages_to_anthropic_payload(messages: list[dict]) -> tuple[str | None, list[dict]]:
    system_parts: list[str] = []
    converted: list[dict] = []
    for message in messages:
        role = str(message.get("role") or "").strip().lower()
        content = str(message.get("content") or "")
        if not content:
            continue
        if role == "system":
            system_parts.append(content)
        elif role in {"user", "assistant"}:
            converted.append({"role": role, "content": content})

    system_prompt = "\n\n".join(part for part in system_parts if part).strip() or None
    if not converted:
        converted = [{"role": "user", "content": "Continue."}]
    return system_prompt, converted


def _extract_anthropic_text(response: object) -> str:
    content_blocks = getattr(response, "content", None)
    if not isinstance(content_blocks, list):
        return ""

    chunks: list[str] = []
    for block in content_blocks:
        text = getattr(block, "text", None)
        if isinstance(text, str) and text:
            chunks.append(text)
    return "".join(chunks).strip()


def chat(
    messages: list[dict],
    model: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1024,
) -> str:
    """Send a non-streaming chat completion request."""
    provider, base_url, api_key, default_model, llm_settings = _resolve_llm_settings()
    selected_model = model or default_model

    if provider == "anthropic":
        client = _get_anthropic_client(base_url, api_key)
        system_prompt, anthropic_messages = _messages_to_anthropic_payload(messages)
        response = client.messages.create(
            model=selected_model,
            messages=anthropic_messages,
            system=system_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        return _extract_anthropic_text(response)

    client = _get_openai_client(base_url, api_key)
    response = client.chat.completions.create(
        **_openai_compatible_chat_params(
            provider=provider,
            model=selected_model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=False,
            reasoning_enabled=bool(llm_settings.get("reasoning_enabled")),
            reasoning_effort=str(llm_settings.get("reasoning_effort") or "high"),
        )
    )
    return response.choices[0].message.content or ""


def chat_stream(
    messages: list[dict],
    model: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1024,
) -> Generator[str, None, None]:
    """Send a streaming chat completion request, yielding text chunks."""
    provider, base_url, api_key, default_model, llm_settings = _resolve_llm_settings()
    selected_model = model or default_model

    if provider == "anthropic":
        client = _get_anthropic_client(base_url, api_key)
        system_prompt, anthropic_messages = _messages_to_anthropic_payload(messages)
        stream = client.messages.create(
            model=selected_model,
            messages=anthropic_messages,
            system=system_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
        )
        for event in stream:
            if getattr(event, "type", "") != "content_block_delta":
                continue
            delta = getattr(event, "delta", None)
            text = getattr(delta, "text", None)
            if isinstance(text, str) and text:
                yield text
        return

    client = _get_openai_client(base_url, api_key)
    stream = client.chat.completions.create(
        **_openai_compatible_chat_params(
            provider=provider,
            model=selected_model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
            reasoning_enabled=bool(llm_settings.get("reasoning_enabled")),
            reasoning_effort=str(llm_settings.get("reasoning_effort") or "high"),
        )
    )

    for chunk in stream:
        if chunk.choices and chunk.choices[0].delta.content:
            yield chunk.choices[0].delta.content
