from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.conversation_store import (
    activate_branch,
    append_branch_message,
    create_branch_from_message,
    create_conversation,
    get_branch_messages,
    get_conversation,
    list_branches,
    list_conversations,
)


router = APIRouter()


class CreateConversationRequest(BaseModel):
    character_id: str = "lilly"
    title: Optional[str] = None


class AppendMessageRequest(BaseModel):
    role: str = Field(pattern="^(user|assistant|system|tool)$")
    content: str = Field(min_length=1)
    metadata: dict[str, Any] = Field(default_factory=dict)


class CreateBranchRequest(BaseModel):
    source_branch_id: str
    fork_message_id: str
    name: Optional[str] = None
    edited_message_content: Optional[str] = None


@router.get("/api/conversations")
def read_conversations(character_id: str | None = None):
    return {"conversations": list_conversations(character_id=character_id)}


@router.post("/api/conversations")
def create_conversation_endpoint(body: CreateConversationRequest):
    return {"conversation": create_conversation(character_id=body.character_id, title=body.title)}


@router.get("/api/conversations/{conversation_id}")
def read_conversation(conversation_id: str):
    try:
        return {"conversation": get_conversation(conversation_id)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/conversations/{conversation_id}/branches")
def read_branches(conversation_id: str):
    try:
        return {"branches": list_branches(conversation_id)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/conversations/{conversation_id}/branches")
def create_branch(conversation_id: str, body: CreateBranchRequest):
    try:
        branch = create_branch_from_message(
            conversation_id,
            source_branch_id=body.source_branch_id,
            fork_message_id=body.fork_message_id,
            name=body.name,
            edited_message_content=body.edited_message_content,
        )
        return {"branch": branch}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/conversations/{conversation_id}/branches/{branch_id}/activate")
def activate_branch_endpoint(conversation_id: str, branch_id: str):
    try:
        return {"conversation": activate_branch(conversation_id, branch_id)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/conversations/{conversation_id}/branches/{branch_id}/messages")
def read_branch_messages(conversation_id: str, branch_id: str):
    try:
        return {"messages": get_branch_messages(conversation_id, branch_id)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/conversations/{conversation_id}/branches/{branch_id}/messages")
def append_message(conversation_id: str, branch_id: str, body: AppendMessageRequest):
    try:
        message = append_branch_message(
            conversation_id,
            branch_id,
            role=body.role,
            content=body.content,
            metadata=body.metadata,
        )
        return {"message": message}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

