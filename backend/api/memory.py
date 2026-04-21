from fastapi import APIRouter, Body, HTTPException, Query
from pydantic import BaseModel

from backend.services.character import load_character
from backend.services.config import load_config
from backend.services.memory_engine import retrieve_relevant_memories
from backend.services.memory_store import clear_memories, ensure_memory_store, list_memories
from backend.services.session_store import clear_session_history, rotate_remote_session
from backend.services.shadow_memory import build_shadow_memory_profile
from backend.services.shadow_memory import reset_shadow_daily_notes
from backend.services.state_store import (
    load_character_state,
    reset_character_state,
    save_character_state,
)
from backend.services.supermemory_client import (
    get_supermemory_profile_safe,
    reset_supermemory_container,
    summarize_supermemory_profile,
)

router = APIRouter()


@router.get("/api/memory/profile")
def get_lilly_memory_profile():
    shadow = build_shadow_memory_profile()
    supermemory_enabled = load_config().get("supermemory", {}).get("enabled", True)
    supermemory = summarize_supermemory_profile(get_supermemory_profile_safe()) if supermemory_enabled else {
        "enabled": False,
        "container_tag": None,
        "static": [],
        "dynamic": [],
        "relevant_memories": [],
        "summary": "",
    }
    return {
        **shadow,
        "supermemory": supermemory,
    }


def _require_character(character_id: str) -> None:
    if not load_character(character_id):
        raise HTTPException(status_code=404, detail="Character not found")


@router.get("/api/memory/{character_id}")
def get_character_memory(
    character_id: str,
    memory_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
):
    _require_character(character_id)
    ensure_memory_store(character_id)
    try:
        memories = list_memories(character_id, memory_type=memory_type, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"character_id": character_id, "state": load_character_state(character_id), "memories": memories}


@router.get("/api/memory/{character_id}/search")
def search_character_memory(
    character_id: str,
    q: str = Query(..., min_length=1),
    limit: int = Query(default=8, ge=1, le=50),
):
    _require_character(character_id)
    ensure_memory_store(character_id)
    return {
        "character_id": character_id,
        "query": q,
        "results": retrieve_relevant_memories(character_id, q, limit=limit),
    }


class MemoryClearRequest(BaseModel):
    memory_type: str | None = None
    reset_state: bool = False


class LillyProfileResetRequest(BaseModel):
    clear_supermemory: bool = True
    clear_daily_notes: bool = True
    clear_local_memories: bool = True
    reset_local_state: bool = True
    clear_conversation: bool = True


@router.post("/api/memory/profile/reset")
def reset_lilly_memory_profile(body: LillyProfileResetRequest | None = Body(default=None)):
    body = body or LillyProfileResetRequest()
    supermemory_result = None
    if body.clear_supermemory:
        supermemory_result = reset_supermemory_container()
    if body.clear_daily_notes:
        reset_shadow_daily_notes()
    if body.clear_local_memories:
        clear_memories("lilly")
    if body.reset_local_state:
        reset_character_state("lilly")
    if body.clear_conversation:
        clear_session_history(character_id="lilly")
        rotate_remote_session(character_id="lilly")

    shadow = build_shadow_memory_profile()
    supermemory_enabled = load_config().get("supermemory", {}).get("enabled", True)
    supermemory = summarize_supermemory_profile(get_supermemory_profile_safe()) if supermemory_enabled else {
        "enabled": False,
        "container_tag": None,
        "static": [],
        "dynamic": [],
        "relevant_memories": [],
        "summary": "",
    }
    return {
        "status": "ok",
        "shadow": shadow,
        "supermemory": supermemory,
        "supermemory_result": supermemory_result,
        "state": load_character_state("lilly"),
        "local_memories": list_memories("lilly", limit=20),
    }


@router.post("/api/memory/{character_id}/clear")
def clear_character_memory(character_id: str, body: MemoryClearRequest):
    _require_character(character_id)
    try:
        clear_memories(character_id, memory_type=body.memory_type)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    state = None
    if body.reset_state:
        state = reset_character_state(character_id)
    return {"status": "ok", "character_id": character_id, "state": state}


@router.get("/api/state/{character_id}")
def get_character_state(character_id: str):
    _require_character(character_id)
    ensure_memory_store(character_id)
    return {"character_id": character_id, "state": load_character_state(character_id)}


class StateUpdateRequest(BaseModel):
    trust: float | None = None
    affection: float | None = None
    mood: str | None = None
    energy: float | None = None
    relationship_summary: str | None = None


@router.post("/api/state/{character_id}")
def update_character_state(character_id: str, body: StateUpdateRequest):
    _require_character(character_id)
    ensure_memory_store(character_id)
    updated = save_character_state(character_id, body.model_dump(exclude_none=True))
    return {"character_id": character_id, "state": updated}


@router.post("/api/state/{character_id}/reset")
def reset_state(character_id: str):
    _require_character(character_id)
    ensure_memory_store(character_id)
    return {"character_id": character_id, "state": reset_character_state(character_id)}
