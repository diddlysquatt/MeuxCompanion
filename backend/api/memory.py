from fastapi import APIRouter, Body, HTTPException, Query
from pydantic import BaseModel

from backend.services.character import load_character
from backend.services.config import load_config
from backend.services.memory_engine import retrieve_relevant_memories
from backend.services.memory_store import clear_memories, ensure_memory_store, list_memories
from backend.services.mempalace_bridge import (
    export_character_memory_for_mempalace,
    mempalace_status,
    sync_character_memory_to_mempalace,
)
from backend.services.session_store import clear_session_history, rotate_remote_session
from backend.services.shadow_memory import build_shadow_memory_profile
from backend.services.shadow_memory import reset_shadow_daily_notes
from backend.services.state_store import (
    load_character_state,
    reset_character_state,
    save_character_state,
    update_character_visual_state,
)
from backend.services.supermemory_client import (
    get_supermemory_profile_safe,
    reset_supermemory_container,
    summarize_supermemory_profile,
)

router = APIRouter()


def _resolve_profile_character_id(explicit_character_id: str | None = None) -> str:
    if explicit_character_id:
        return explicit_character_id
    configured = str(load_config().get("active_character") or "").strip()
    return configured or "lilly"


def _local_memory_counts(character_id: str) -> dict:
    memories = list_memories(character_id, limit=0)
    counts = {"profile": 0, "journal": 0, "relationship": 0, "total": 0}
    for memory in memories:
        memory_type = memory.get("type")
        if memory_type == "semantic":
            counts["profile"] += 1
        elif memory_type == "episodic":
            counts["journal"] += 1
        elif memory_type == "reflections":
            counts["relationship"] += 1
        counts["total"] += 1
    return counts


@router.get("/api/memory/profile")
def get_lilly_memory_profile(character_id: str | None = Query(default=None)):
    resolved_character_id = _resolve_profile_character_id(character_id)
    _require_character(resolved_character_id)
    shadow = build_shadow_memory_profile(character_id=resolved_character_id)
    supermemory_enabled = load_config().get("supermemory", {}).get("enabled", True)
    supermemory = summarize_supermemory_profile(
        get_supermemory_profile_safe(character_id=resolved_character_id)
    ) if supermemory_enabled else {
        "enabled": False,
        "container_tag": None,
        "static": [],
        "dynamic": [],
        "relevant_memories": [],
        "summary": "",
    }
    return {
        "character_id": resolved_character_id,
        **shadow,
        "local_memory_counts": _local_memory_counts(resolved_character_id),
        "supermemory": supermemory,
        "mempalace": mempalace_status(resolved_character_id),
    }


def _require_character(character_id: str) -> None:
    if character_id == "lilly":
        return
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


@router.post("/api/memory/{character_id}/mempalace/export")
def export_mempalace_memory(character_id: str):
    _require_character(character_id)
    ensure_memory_store(character_id)
    return export_character_memory_for_mempalace(character_id)


@router.post("/api/memory/{character_id}/mempalace/sync")
def sync_mempalace_memory(character_id: str):
    _require_character(character_id)
    ensure_memory_store(character_id)
    return sync_character_memory_to_mempalace(character_id, reason="dossier_memory_sync")


class MemoryClearRequest(BaseModel):
    memory_type: str | None = None
    reset_state: bool = False


class LillyProfileResetRequest(BaseModel):
    character_id: str = "lilly"
    clear_supermemory: bool = True
    clear_daily_notes: bool = True
    clear_local_memories: bool = True
    reset_local_state: bool = True
    clear_conversation: bool = True


@router.post("/api/memory/profile/reset")
def reset_lilly_memory_profile(body: LillyProfileResetRequest | None = Body(default=None)):
    body = body or LillyProfileResetRequest()
    character_id = body.character_id or "lilly"
    _require_character(character_id)
    supermemory_result = None
    if body.clear_supermemory:
        supermemory_result = reset_supermemory_container(character_id=character_id)
    if body.clear_daily_notes:
        reset_shadow_daily_notes(character_id=character_id)
    if body.clear_local_memories:
        clear_memories(character_id)
    if body.reset_local_state:
        reset_character_state(character_id)
    if body.clear_conversation:
        clear_session_history(character_id=character_id)
        rotate_remote_session(character_id=character_id)

    shadow = build_shadow_memory_profile(character_id=character_id)
    supermemory_enabled = load_config().get("supermemory", {}).get("enabled", True)
    supermemory = summarize_supermemory_profile(
        get_supermemory_profile_safe(character_id=character_id)
    ) if supermemory_enabled else {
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
        "mempalace": sync_character_memory_to_mempalace(character_id, reason="profile_reset"),
        "state": load_character_state(character_id),
        "local_memories": list_memories(character_id, limit=20),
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
    mempalace = sync_character_memory_to_mempalace(character_id, reason="memory_clear")
    return {"status": "ok", "character_id": character_id, "state": state, "mempalace": mempalace}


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
    visual_state: dict | None = None
    previous_visual_state: dict | None = None


@router.post("/api/state/{character_id}")
def update_character_state(character_id: str, body: StateUpdateRequest):
    _require_character(character_id)
    ensure_memory_store(character_id)
    patch = body.model_dump(exclude_none=True) if hasattr(body, "model_dump") else body.dict(exclude_none=True)
    updated = load_character_state(character_id)
    visual_state = patch.pop("visual_state", None)
    if visual_state is not None:
        updated = update_character_visual_state(character_id, visual_state)
    if patch:
        updated = save_character_state(character_id, patch)
    mempalace = sync_character_memory_to_mempalace(character_id, reason="state_update")
    return {"character_id": character_id, "state": updated, "mempalace": mempalace}


@router.post("/api/state/{character_id}/reset")
def reset_state(character_id: str):
    _require_character(character_id)
    ensure_memory_store(character_id)
    state = reset_character_state(character_id)
    mempalace = sync_character_memory_to_mempalace(character_id, reason="state_reset")
    return {"character_id": character_id, "state": state, "mempalace": mempalace}
