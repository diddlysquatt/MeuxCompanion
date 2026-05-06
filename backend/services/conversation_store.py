from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
from typing import Any

from backend.services.session_store import DATA_DIR, get_default_user_id


_CONVERSATION_LOCK = RLock()


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _conversation_dir(user_id: str | None = None) -> Path:
    resolved_user_id = user_id or get_default_user_id()
    path = DATA_DIR / "users" / resolved_user_id / "conversations"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _conversation_path(conversation_id: str, user_id: str | None = None) -> Path:
    return _conversation_dir(user_id) / f"{conversation_id}.json"


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _write_conversation(conversation: dict[str, Any], user_id: str | None = None) -> dict[str, Any]:
    path = _conversation_path(conversation["id"], user_id)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(conversation, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)
    return conversation


def create_conversation(*, character_id: str, title: str | None = None, user_id: str | None = None) -> dict[str, Any]:
    now = _now()
    conversation_id = _new_id("conv")
    branch_id = _new_id("branch")
    conversation = {
        "id": conversation_id,
        "character_id": character_id,
        "title": title or "New conversation",
        "active_branch_id": branch_id,
        "created_at": now,
        "updated_at": now,
        "branches": {
            branch_id: {
                "id": branch_id,
                "conversation_id": conversation_id,
                "parent_branch_id": None,
                "fork_message_id": None,
                "name": "Main",
                "status": "active",
                "created_at": now,
                "updated_at": now,
                "messages": [],
            }
        },
    }
    with _CONVERSATION_LOCK:
        return _write_conversation(conversation, user_id)


def list_conversations(*, character_id: str | None = None, user_id: str | None = None) -> list[dict[str, Any]]:
    conversations: list[dict[str, Any]] = []
    with _CONVERSATION_LOCK:
        for path in _conversation_dir(user_id).glob("*.json"):
            try:
                conversation = json.loads(path.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                continue
            if character_id and conversation.get("character_id") != character_id:
                continue
            conversations.append(
                {
                    "id": conversation.get("id"),
                    "character_id": conversation.get("character_id"),
                    "title": conversation.get("title"),
                    "active_branch_id": conversation.get("active_branch_id"),
                    "created_at": conversation.get("created_at"),
                    "updated_at": conversation.get("updated_at"),
                    "branch_count": len(conversation.get("branches", {})),
                }
            )
    conversations.sort(key=lambda item: item.get("updated_at") or "", reverse=True)
    return conversations


def load_conversation(conversation_id: str, *, user_id: str | None = None) -> dict[str, Any] | None:
    path = _conversation_path(conversation_id, user_id)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


def get_conversation(conversation_id: str, *, user_id: str | None = None) -> dict[str, Any]:
    conversation = load_conversation(conversation_id, user_id=user_id)
    if not conversation:
        raise ValueError(f"Conversation not found: {conversation_id}")
    return conversation


def list_branches(conversation_id: str, *, user_id: str | None = None) -> list[dict[str, Any]]:
    conversation = get_conversation(conversation_id, user_id=user_id)
    branches = list(conversation.get("branches", {}).values())
    branches.sort(key=lambda item: item.get("created_at") or "")
    return [
        {
            "id": branch.get("id"),
            "conversation_id": conversation_id,
            "parent_branch_id": branch.get("parent_branch_id"),
            "fork_message_id": branch.get("fork_message_id"),
            "name": branch.get("name"),
            "status": branch.get("status"),
            "created_at": branch.get("created_at"),
            "updated_at": branch.get("updated_at"),
            "message_count": len(branch.get("messages", [])),
            "active": conversation.get("active_branch_id") == branch.get("id"),
        }
        for branch in branches
    ]


def get_branch_messages(conversation_id: str, branch_id: str, *, user_id: str | None = None) -> list[dict[str, Any]]:
    conversation = get_conversation(conversation_id, user_id=user_id)
    branch = conversation.get("branches", {}).get(branch_id)
    if not branch:
        raise ValueError(f"Branch not found: {branch_id}")
    return list(branch.get("messages", []))


def append_branch_message(
    conversation_id: str,
    branch_id: str,
    *,
    role: str,
    content: str,
    metadata: dict[str, Any] | None = None,
    user_id: str | None = None,
) -> dict[str, Any]:
    now = _now()
    with _CONVERSATION_LOCK:
        conversation = get_conversation(conversation_id, user_id=user_id)
        branch = conversation.get("branches", {}).get(branch_id)
        if not branch:
            raise ValueError(f"Branch not found: {branch_id}")
        message = {
            "id": _new_id("msg"),
            "conversation_id": conversation_id,
            "branch_id": branch_id,
            "role": role,
            "content": content,
            "status": "complete",
            "created_at": now,
            "updated_at": now,
            "metadata": metadata or {},
        }
        branch.setdefault("messages", []).append(message)
        branch["updated_at"] = now
        conversation["updated_at"] = now
        _write_conversation(conversation, user_id)
        return message


def create_branch_from_message(
    conversation_id: str,
    *,
    source_branch_id: str,
    fork_message_id: str,
    name: str | None = None,
    edited_message_content: str | None = None,
    user_id: str | None = None,
) -> dict[str, Any]:
    now = _now()
    with _CONVERSATION_LOCK:
        conversation = get_conversation(conversation_id, user_id=user_id)
        source_branch = conversation.get("branches", {}).get(source_branch_id)
        if not source_branch:
            raise ValueError(f"Branch not found: {source_branch_id}")

        source_messages = list(source_branch.get("messages", []))
        fork_index = next((idx for idx, message in enumerate(source_messages) if message.get("id") == fork_message_id), None)
        if fork_index is None:
            raise ValueError(f"Fork message not found: {fork_message_id}")

        branch_id = _new_id("branch")
        copied_messages = json.loads(json.dumps(source_messages[: fork_index + 1]))
        if edited_message_content is not None and copied_messages:
            original = copied_messages[-1]
            copied_messages[-1] = {
                **original,
                "id": _new_id("msg"),
                "content": edited_message_content,
                "edited_from_message_id": original.get("id"),
                "updated_at": now,
            }

        branch = {
            "id": branch_id,
            "conversation_id": conversation_id,
            "parent_branch_id": source_branch_id,
            "fork_message_id": fork_message_id,
            "name": name or "Edited branch",
            "status": "active",
            "created_at": now,
            "updated_at": now,
            "messages": copied_messages,
        }
        conversation.setdefault("branches", {})[branch_id] = branch
        conversation["active_branch_id"] = branch_id
        conversation["updated_at"] = now
        _write_conversation(conversation, user_id)
        return branch


def activate_branch(conversation_id: str, branch_id: str, *, user_id: str | None = None) -> dict[str, Any]:
    with _CONVERSATION_LOCK:
        conversation = get_conversation(conversation_id, user_id=user_id)
        if branch_id not in conversation.get("branches", {}):
            raise ValueError(f"Branch not found: {branch_id}")
        conversation["active_branch_id"] = branch_id
        conversation["updated_at"] = _now()
        return _write_conversation(conversation, user_id)

