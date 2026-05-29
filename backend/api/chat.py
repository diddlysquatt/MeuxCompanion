import json
import os
import re
import threading
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from queue import Queue, Empty

from backend.services.llm import chat_stream
from backend.services.tts import generate_tts_auto
from backend.services.character import load_character
from backend.services.companion_feel import polish_intimate_reply_text, resolve_response_mode
from backend.services.config import load_config
from backend.services.expressions import GLOBAL_EXPRESSIONS, find_direct_expression_hint, infer_expression, resolve_expression
from backend.services.memory_engine import remember_exchange
from backend.services.mempalace_bridge import sync_character_memory_to_mempalace
from backend.services.openclaw_gateway import build_nsfw_prompt_block, stream_chat_completion
from backend.services.prompt_builder import build_chat_prompt
from backend.services.session_store import (
    append_session_message,
    clear_session_history,
    delete_session_message_at_visible_index,
    drop_last_assistant_turn,
    edit_session_message_at_visible_index,
    ensure_initial_greeting,
    load_session_history,
    prune_failed_messages,
    rotate_remote_session,
    truncate_session_after_visible_index,
)
from backend.services.shadow_memory import append_daily_conversation_note
from backend.services.state_store import (
    load_character_state,
    update_character_reply_expression,
    update_character_state_from_exchange,
    update_character_visual_state_from_action,
)
from backend.services.supermemory_client import format_supermemory_error, store_conversation_memory
from backend.services.wardrobe_actions import resolve_wardrobe_request
from backend.utils.emotion import _validate_expression

router = APIRouter()

EXPR_TAG = re.compile(r'<<([^/>][^>]*)>>')
CLOSING_TAG = re.compile(r'<</[^>]*>>')
FACE_TOKEN = re.compile(r'\[(?:face|expr|expression)(?:\s*:\s*([a-z_][a-z0-9_]*))?(?:\s*\|\s*([a-z_]+))?\s*\]', re.IGNORECASE)
TTS_SENTENCE_TIMEOUT_SEC = float(os.getenv("LILLY_TTS_SENTENCE_TIMEOUT_SEC", "8"))


def _sync_mempalace_in_background(character_id: str, *, reason: str) -> None:
    def run_sync() -> None:
        try:
            sync_character_memory_to_mempalace(character_id, reason=reason)
        except Exception as exc:
            print(f"MemPalace sync failed: {exc}")

    threading.Thread(target=run_sync, daemon=True).start()


class ChatRequest(BaseModel):
    character_id: str
    message: str
    nsfw: bool | None = None
    wants_voice: bool = True
    # When True, the user's prompt is already persisted from a prior failed attempt,
    # so don't write it to the session log a second time.
    is_retry: bool = False


class ChatMessageIndexRequest(BaseModel):
    character_id: str
    index: int
    visible_limit: int = 24


class ChatMessageEditRequest(ChatMessageIndexRequest):
    content: str
    truncate_after: bool = True


def _extract_completed_sentences(text: str) -> tuple[list[str], str]:
    sentences: list[str] = []
    start = 0
    i = 0
    while i < len(text):
        if text[i] in ".!?":
            j = i
            while j + 1 < len(text) and text[j + 1] in ".!?":
                j += 1
            k = j + 1
            while k < len(text) and text[k] in "\"')]}*":
                k += 1
            sentence = text[start:k].strip()
            normalized = sentence.strip()
            last_token = normalized.split()[-1] if normalized.split() else normalized
            has_word = bool(re.search(r"[A-Za-z]", normalized))
            looks_like_short_abbreviation = bool(
                re.fullmatch(r"(?:[A-Za-z]\.){1,3}|[A-Za-z]{1,3}\.", last_token)
            )
            terminal_boundary = False
            if k < len(text) and text[k].isspace():
                terminal_boundary = not looks_like_short_abbreviation
            elif k == len(text):
                terminal_boundary = has_word and not looks_like_short_abbreviation
            if terminal_boundary:
                if sentence:
                    sentences.append(sentence)
                while k < len(text) and text[k].isspace():
                    k += 1
                start = k
                i = k
                continue
        i += 1
    return sentences, text[start:]


def _clean_streaming_fragment(text: str) -> str:
    clean = re.sub(r'<<[^>]+>>\s*', '', text)
    clean = FACE_TOKEN.sub('', clean)
    clean = CLOSING_TAG.sub('', clean)
    return clean.strip()


def _strip_stage_directions(text: str) -> str:
    stripped = re.sub(r"\*[^*]+\*", " ", text)
    stripped = re.sub(r"\([^)]*\)", " ", stripped)
    return re.sub(r"\s+", " ", stripped).strip()


def _extract_expression(text: str, available: list[str] | None) -> tuple[str, str]:
    match = re.match(r'<<([^>]+)>>\s*', text)
    if match:
        expr = match.group(1).strip()
        clean = text[match.end():]
        return _validate_expression(expr, available), clean
    match = re.match(r'\[expression:\s*([^\]]+)\]\s*', text)
    if match:
        expr = match.group(1).strip()
        clean = text[match.end():]
        return _validate_expression(expr, available), clean
    match = FACE_TOKEN.match(text)
    if match:
        expr = (match.group(1) or "neutral").strip()
        clean = text[match.end():]
        return _validate_expression(expr, available), clean
    default = available[0] if available else "neutral"
    return default, text


@router.get("/api/chat/history/{character_id}")
def get_history(character_id: str, limit: int = 50):
    character = load_character(character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    ensure_initial_greeting(character_id, character.get("name") or character_id)
    messages = [
        message
        for message in load_session_history(character_id, limit=limit)
        if str(message.get("content", "")).strip()
    ]
    return {"character_id": character_id, "messages": messages}


@router.post("/api/chat/stream")
def stream_message(req: ChatRequest):
    if not load_character(req.character_id):
        raise HTTPException(status_code=404, detail="Character not found")

    character = load_character(req.character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")

    config = load_config()
    nsfw_enabled = bool(config.get("experience", {}).get("nsfw_on", False)) if req.nsfw is None else bool(req.nsfw)
    prompt = None
    messages = None
    if req.character_id != "lilly":
        prompt = build_chat_prompt(req.character_id, req.message)
        character = prompt["character"]
        messages = prompt["messages"]
        if nsfw_enabled:
            messages.insert(1, {"role": "system", "content": build_nsfw_prompt_block(req.character_id)})
    model_id = character.get("live2d_model", "")
    is_internal_system_message = req.message.strip().startswith("[system:")
    relationship_state = load_character_state(req.character_id)
    wardrobe_action = None if is_internal_system_message else resolve_wardrobe_request(req.message, character_id=req.character_id)
    tone_mode = config.get("experience", {}).get("tone_mode", "adaptive")
    tts_enabled = bool(req.wants_voice) and not is_internal_system_message
    response_mode = resolve_response_mode(
        req.message,
        relationship_state=relationship_state,
        tone_preference=tone_mode if req.character_id == "lilly" else "adaptive",
        nsfw_enabled=nsfw_enabled,
    )
    if not is_internal_system_message and not req.is_retry:
        append_session_message(req.character_id, "user", req.message)
    if wardrobe_action and not is_internal_system_message:
        update_character_visual_state_from_action(req.character_id, wardrobe_action)

    available = GLOBAL_EXPRESSIONS

    def map_expr(expr: str) -> str:
        return resolve_expression(model_id, expr)

    def generate():
        # Event queue — both LLM stream and TTS threads push events here
        # This allows TTS audio to be sent as soon as it's ready
        event_queue: Queue[str | None] = Queue()
        all_clean_text: list[str] = []
        sentence_index_counter = [0]
        current_visual_expression = (
            (wardrobe_action or {}).get("expression_key")
            or (relationship_state.get("visual_state") or {}).get("expression")
        )
        current_expression = [infer_expression("", response_mode=response_mode, current_expression=current_visual_expression)]
        current_expression_explicit = [False]
        last_resolved_expression = [current_expression[0]]
        pending_text = [""]
        tts_thread_count = [0]
        tts_lock = threading.Lock()
        llm_done = threading.Event()
        stream_failed = [False]

        def emit(event_str: str):
            event_queue.put(event_str)

        def process_segment(
            text: str,
            expression: str,
            *,
            explicit: bool = False,
            streaming_tail: str = "",
        ):
            """Process a complete text segment — send sentence + start TTS."""
            clean = re.sub(r'<<[^>]+>>\s*', '', text).strip()
            clean = FACE_TOKEN.sub('', clean).strip()
            clean = CLOSING_TAG.sub('', clean).strip()
            if not clean or len(clean) < 2:
                return

            current_index = sentence_index_counter[0]
            clean = polish_intimate_reply_text(
                clean,
                style=str(response_mode.get("style") or "playful"),
                turn_kind=str(response_mode.get("turn_kind") or "casual"),
                sentence_index=current_index,
            )
            requested_visual_expression = (wardrobe_action or {}).get("expression_key") or current_visual_expression
            base_expression = expression or current_visual_expression
            spoken_clean = _strip_stage_directions(clean)
            preserve_requested_visual_expression = (
                not explicit
                and current_index == 0
                and bool((wardrobe_action or {}).get("expression_key"))
                and not find_direct_expression_hint(spoken_clean)
                and bool(requested_visual_expression)
            )

            resolved_expression = _validate_expression(
                expression
                if explicit
                else (
                    requested_visual_expression
                    if preserve_requested_visual_expression
                    else infer_expression(
                        clean,
                        response_mode=response_mode,
                        turn_kind=response_mode.get("turn_kind"),
                        current_expression=base_expression,
                    )
                ),
                available,
            )

            idx = current_index
            sentence_index_counter[0] += 1
            mapped = map_expr(resolved_expression)
            all_clean_text.append(clean)
            last_resolved_expression[0] = resolved_expression
            current_expression[0] = resolved_expression
            current_expression_explicit[0] = False
            clean_tail = _clean_streaming_fragment(streaming_tail)
            streaming_text = " ".join(part for part in [" ".join(all_clean_text), clean_tail] if part).strip()

            emit(
                f"data: {json.dumps({'type': 'sentence', 'index': idx, 'expression': resolved_expression, 'model_expression': mapped, 'text': clean, 'streaming_text': streaming_text})}\n\n"
            )

            if not tts_enabled:
                return

            # Generate TTS in background — emit audio event when done
            with tts_lock:
                tts_thread_count[0] += 1

            def tts_work():
                result: dict[str, str | None] = {"audio": None}

                def run_tts():
                    result["audio"] = generate_tts_auto(clean)

                generator_thread = threading.Thread(target=run_tts, daemon=True)
                generator_thread.start()
                generator_thread.join(TTS_SENTENCE_TIMEOUT_SEC)

                if generator_thread.is_alive():
                    emit(
                        f"data: {json.dumps({'type': 'audio_unavailable', 'index': idx, 'text': clean, 'expression': resolved_expression, 'model_expression': mapped, 'reason': 'timeout'})}\n\n"
                    )
                    with tts_lock:
                        tts_thread_count[0] -= 1
                        should_signal = llm_done.is_set() and tts_thread_count[0] <= 0
                    if should_signal:
                        emit(None)
                    return

                audio = result["audio"]
                if audio:
                    emit(f"data: {json.dumps({'type': 'audio', 'index': idx, 'audio': audio})}\n\n")
                else:
                    emit(
                        f"data: {json.dumps({'type': 'audio_unavailable', 'index': idx, 'text': clean, 'expression': resolved_expression, 'model_expression': mapped})}\n\n"
                    )
                with tts_lock:
                    tts_thread_count[0] -= 1
                    should_signal = llm_done.is_set() and tts_thread_count[0] <= 0
                if should_signal:
                    emit(None)

            t = threading.Thread(target=tts_work, daemon=True)
            t.start()

        def flush_pending_text(*, force: bool = False):
            pending = pending_text[0].strip()
            if not pending:
                pending_text[0] = ""
                return
            if force:
                completed, remainder = _extract_completed_sentences(pending_text[0])
                for sentence in completed:
                    process_segment(
                        sentence,
                        current_expression[0],
                        explicit=current_expression_explicit[0],
                        streaming_tail="",
                    )
                trailing = remainder.strip()
                if trailing:
                    process_segment(
                        trailing,
                        current_expression[0],
                        explicit=current_expression_explicit[0],
                        streaming_tail="",
                    )
                pending_text[0] = ""
                return
            completed, remainder = _extract_completed_sentences(pending_text[0])
            for index, sentence in enumerate(completed):
                process_segment(
                    sentence,
                    current_expression[0],
                    explicit=current_expression_explicit[0],
                    streaming_tail=remainder if index == len(completed) - 1 else "",
                )
            pending_text[0] = remainder

        def llm_worker():
            """Stream LLM tokens, extract sentences on expression boundaries."""
            buffer = ""
            try:
                emit(
                    f"data: {json.dumps({'type': 'meta', 'response_mode': response_mode, 'wardrobe_action': wardrobe_action})}\n\n"
                )
                chunk_source = stream_chat_completion(req.character_id, req.message, nsfw=nsfw_enabled)
                active_provider = str(config.get("llm", {}).get("provider") or "").strip().lower()
                if req.character_id != "lilly" and messages is not None and active_provider != "openclaw":
                    chunk_source = chat_stream(messages)

                for chunk in chunk_source:
                    buffer += chunk
                    buffer = CLOSING_TAG.sub('', buffer)

                    # Send raw text for live display
                    emit(f"data: {json.dumps({'type': 'text', 'text': chunk})}\n\n")

                    # Check for expression tags — each one starts a new segment
                    while True:
                        expr_match = EXPR_TAG.search(buffer)
                        face_match = FACE_TOKEN.search(buffer)
                        candidates = [candidate for candidate in (expr_match, face_match) if candidate]
                        match = min(candidates, key=lambda candidate: candidate.start()) if candidates else None
                        if not match:
                            break

                        before = buffer[:match.start()].strip()
                        if match.re is FACE_TOKEN:
                            new_expr = _validate_expression((match.group(1) or "neutral").strip(), available)
                        else:
                            new_expr = _validate_expression(match.group(1).strip(), available)
                        buffer = buffer[match.end():]

                        # Flush previous segment
                        combined = (pending_text[0] + " " + before).strip()
                        pending_text[0] = combined
                        flush_pending_text(force=True)
                        current_expression[0] = new_expr
                        current_expression_explicit[0] = True

                    pending_text[0] += buffer
                    buffer = ""
                    flush_pending_text(force=False)
            except Exception as exc:
                print(f"Chat stream interrupted: {exc}")
                stream_failed[0] = True
                partial = pending_text[0].strip()
                if partial:
                    process_segment(partial, current_expression[0], explicit=current_expression_explicit[0])
                    pending_text[0] = ""
                process_segment(
                    "Sorry, the connection dropped before I could finish that reply.",
                    current_expression[0],
                    explicit=current_expression_explicit[0],
                )
                # Emit an error marker so the UI can offer a retry
                emit(f"data: {json.dumps({'type': 'error', 'message': 'stream_interrupted'})}\n\n")
            finally:
                final = pending_text[0].strip()
                if final:
                    process_segment(final, current_expression[0], explicit=current_expression_explicit[0])

                llm_done.set()

                # If no TTS threads are running, signal done immediately
                if tts_thread_count[0] <= 0:
                    emit(None)

        # Start LLM streaming in a background thread
        llm_thread = threading.Thread(target=llm_worker, daemon=True)
        llm_thread.start()

        # Yield events as they arrive from any thread
        while True:
            try:
                event = event_queue.get(timeout=30)
                if event is None:
                    break
                yield event
            except Empty:
                with tts_lock:
                    pending_tts = tts_thread_count[0]
                if llm_thread.is_alive() or pending_tts > 0:
                    yield ": keepalive\n\n"
                    continue
                break

        assistant_text = " ".join(all_clean_text)
        if not assistant_text.strip():
            assistant_text = "Sorry, I couldn't get that response through cleanly. Try again."
            yield f"data: {json.dumps({'type': 'sentence', 'index': sentence_index_counter[0], 'expression': current_expression[0], 'model_expression': map_expr(current_expression[0]), 'text': assistant_text})}\n\n"
            stream_failed[0] = True
        # Only persist/learn from a reply if the stream actually completed successfully.
        # Failed replies (connection dropped / empty) are shown in-session but not saved,
        # so they don't accumulate as stale history after a backend hiccup.
        if not is_internal_system_message and not stream_failed[0]:
            if assistant_text.strip():
                append_session_message(req.character_id, "assistant", assistant_text)
            remember_exchange(req.character_id, req.message, assistant_text)
            append_daily_conversation_note(req.message, assistant_text, character_id=req.character_id)
            if not (wardrobe_action and wardrobe_action.get("expression_key")):
                update_character_reply_expression(
                    req.character_id,
                    last_resolved_expression[0],
                )
            update_character_state_from_exchange(req.character_id, req.message, assistant_text)
            _sync_mempalace_in_background(req.character_id, reason="chat_turn")

            def capture_remote_memory():
                try:
                    store_conversation_memory(
                        req.message,
                        assistant_text,
                        character_id=req.character_id,
                        tags=["desktop_chat", req.character_id],
                    )
                except Exception as exc:
                    print(
                        "Supermemory capture failed: "
                        f"{format_supermemory_error(exc, character_id=req.character_id)}"
                    )

            threading.Thread(target=capture_remote_memory, daemon=True).start()
        yield f"data: {json.dumps({'type': 'done', 'failed': stream_failed[0]})}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/api/chat/clear")
def clear_history(character_id: str = ""):
    clear_session_history(character_id=character_id)
    rotate_remote_session(character_id=character_id)
    if character_id:
        _sync_mempalace_in_background(character_id, reason="chat_clear")
    return {"status": "ok"}


@router.post("/api/chat/prune_failed")
def prune_failed(character_id: str):
    if not load_character(character_id):
        raise HTTPException(status_code=404, detail="Character not found")
    removed = prune_failed_messages(character_id)
    return {"status": "ok", "removed": removed}


@router.post("/api/chat/drop_last")
def drop_last(character_id: str):
    if not load_character(character_id):
        raise HTTPException(status_code=404, detail="Character not found")
    dropped = drop_last_assistant_turn(character_id)
    return {"status": "ok", "dropped": dropped}


@router.post("/api/chat/message/delete")
def delete_message(body: ChatMessageIndexRequest):
    if not load_character(body.character_id):
        raise HTTPException(status_code=404, detail="Character not found")
    try:
        messages = delete_session_message_at_visible_index(
            body.character_id,
            body.index,
            visible_limit=body.visible_limit,
        )
        rotate_remote_session(character_id=body.character_id)
        return {"status": "ok", "messages": messages}
    except IndexError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/chat/message/edit")
def edit_message(body: ChatMessageEditRequest):
    if not load_character(body.character_id):
        raise HTTPException(status_code=404, detail="Character not found")
    try:
        messages = edit_session_message_at_visible_index(
            body.character_id,
            body.index,
            body.content,
            truncate_after=body.truncate_after,
            visible_limit=body.visible_limit,
        )
        rotate_remote_session(character_id=body.character_id)
        return {"status": "ok", "messages": messages}
    except (IndexError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/chat/message/truncate")
def truncate_after_message(body: ChatMessageIndexRequest):
    if not load_character(body.character_id):
        raise HTTPException(status_code=404, detail="Character not found")
    try:
        messages = truncate_session_after_visible_index(
            body.character_id,
            body.index,
            visible_limit=body.visible_limit,
        )
        rotate_remote_session(character_id=body.character_id)
        return {"status": "ok", "messages": messages}
    except IndexError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
