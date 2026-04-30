import { useCallback, useEffect, useMemo, useState } from "react";
import type { CharacterState, MemoryRecord } from "../types";

interface Props {
  characterId?: string;
  characterName: string;
  liveState?: CharacterState | null;
  onConversationCleared?: () => void;
  onStateChanged?: () => void;
}

type MemoryResponse = {
  character_id: string;
  state: CharacterState;
  memories: MemoryRecord[];
};

function meterGradient(value: number) {
  if (value >= 0.7) return "from-emerald-400 to-cyan-400";
  if (value >= 0.35) return "from-amber-400 to-rose-400";
  return "from-white/20 to-white/30";
}

function resolveDisplayState(
  liveState?: CharacterState | null,
  fetchedState?: CharacterState | null,
): CharacterState | null {
  if (!liveState) return fetchedState ?? null;
  if (!fetchedState) return liveState;

  const liveTime = Date.parse(liveState.updated_at ?? "");
  const fetchedTime = Date.parse(fetchedState.updated_at ?? "");
  const hasLiveTime = Number.isFinite(liveTime);
  const hasFetchedTime = Number.isFinite(fetchedTime);

  if (hasLiveTime && hasFetchedTime) {
    return fetchedTime >= liveTime ? fetchedState : liveState;
  }
  if (hasFetchedTime) return fetchedState;
  if (hasLiveTime) return liveState;
  return fetchedState;
}

function formatVisualValue(value?: string | null) {
  const normalized = String(value || "").replace(/[_-]+/g, " ").trim();
  return normalized || "none";
}

function StateMeter({ label, value }: { label: string; value: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
        <span>{label}</span>
        <span className="text-white/80 tabular-nums">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
        <div className={`h-full rounded-full bg-gradient-to-r ${meterGradient(value)}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function MemoryStatePanel({
  characterId,
  characterName,
  liveState,
  onConversationCleared,
  onStateChanged,
}: Props) {
  const [fetchedState, setFetchedState] = useState<CharacterState | null>(null);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MemoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [busyAction, setBusyAction] = useState<null | "memories" | "state" | "conversation" | "profile">(null);

  const refresh = useCallback(async () => {
    if (!characterId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/memory/${characterId}?limit=24`);
      if (!res.ok) throw new Error("Failed to load companion memory");
      const data: MemoryResponse = await res.json();
      setFetchedState(data.state);
      setMemories(data.memories);
      setResults([]);
    } catch (err) {
      console.error("Memory panel refresh error:", err);
      setFetchedState(null);
      setMemories([]);
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [characterId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const displayState = resolveDisplayState(liveState, fetchedState);

  const handleSearch = useCallback(async () => {
    if (!characterId || !query.trim()) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/memory/${characterId}/search?q=${encodeURIComponent(query.trim())}&limit=8`);
      if (!res.ok) throw new Error("Search failed");
      const data = await res.json();
      setResults(data.results || []);
    } catch (err) {
      console.error("Memory search error:", err);
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, [characterId, query]);

  const clearMemories = useCallback(async () => {
    if (!characterId) return;
    setBusyAction("memories");
    try {
      await fetch(`/api/memory/${characterId}/clear`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memory_type: null, reset_state: false }),
      });
      await refresh();
    } finally {
      setBusyAction(null);
    }
  }, [characterId, refresh]);

  const resetState = useCallback(async () => {
    if (!characterId) return;
    setBusyAction("state");
    try {
      await fetch(`/api/state/${characterId}/reset`, { method: "POST" });
      await refresh();
      onStateChanged?.();
    } finally {
      setBusyAction(null);
    }
  }, [characterId, refresh, onStateChanged]);

  const clearConversation = useCallback(async () => {
    if (!characterId) return;
    setBusyAction("conversation");
    try {
      await onConversationCleared?.();
    } finally {
      setBusyAction(null);
    }
  }, [characterId, onConversationCleared]);

  const resetFullProfile = useCallback(async () => {
    if (characterId !== "lilly") return;
    setBusyAction("profile");
    try {
      await fetch("/api/memory/profile/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clear_supermemory: true,
          clear_daily_notes: true,
          clear_local_memories: true,
          reset_local_state: true,
          clear_conversation: true,
        }),
      });
      await refresh();
      onStateChanged?.();
      await onConversationCleared?.();
    } finally {
      setBusyAction(null);
    }
  }, [characterId, onConversationCleared, onStateChanged, refresh]);

  const groupedMemoryLabel = useMemo(() => {
    const counts = memories.reduce<Record<string, number>>((acc, item) => {
      acc[item.type] = (acc[item.type] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([type, count]) => `${type} ${count}`)
      .join(" · ");
  }, [memories]);

  if (!characterId) {
    return <div className="p-4 text-xs text-white/50">Select a character to inspect memory.</div>;
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center justify-between">
        <div>
          <div className="section-label">Memory Core · {characterName}</div>
          {groupedMemoryLabel && (
            <div className="mt-1 text-[11px] text-white/50">{groupedMemoryLabel}</div>
          )}
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="lilly-btn lilly-btn-ghost !px-3 !py-1.5 !text-[10px] !tracking-[0.18em]"
        >
          {loading ? "..." : "↻"}
        </button>
      </div>

      <div className="lilly-card space-y-3">
        <div className="section-label">Relational State</div>
        <StateMeter label="Trust" value={displayState?.trust ?? 0} />
        <StateMeter label="Affection" value={displayState?.affection ?? 0} />
        <StateMeter label="Energy" value={displayState?.energy ?? 0.5} />
        <div className="rounded-xl bg-white/[0.02] px-3 py-2.5 text-xs leading-relaxed text-white/70">
          {displayState?.relationship_summary || "The relationship is still forming."}
        </div>
        <button
          type="button"
          onClick={resetState}
          disabled={busyAction !== null}
          className="lilly-btn w-full !text-amber-200 !border-amber-400/30 hover:!bg-amber-500/10 !text-[10px] !tracking-[0.18em]"
        >
          {busyAction === "state" ? "Resetting..." : "Reset State"}
        </button>
      </div>

      <div className="lilly-card space-y-3">
        <div className="section-label">Visual State</div>
        <div className="grid gap-2 md:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/50">Current</div>
            <div className="mt-2 space-y-1 text-xs text-white/80">
              <div>Outfit: {formatVisualValue(displayState?.visual_state?.outfit_name || displayState?.visual_state?.category)}</div>
              <div>Expression: {formatVisualValue(displayState?.visual_state?.expression)}</div>
              <div>Source: {formatVisualValue(displayState?.visual_state?.source)}</div>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/50">Previous</div>
            <div className="mt-2 space-y-1 text-xs text-white/65">
              <div>Outfit: {formatVisualValue(displayState?.previous_visual_state?.outfit_name || displayState?.previous_visual_state?.category)}</div>
              <div>Expression: {formatVisualValue(displayState?.previous_visual_state?.expression)}</div>
              <div>Source: {formatVisualValue(displayState?.previous_visual_state?.source)}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="lilly-card space-y-3">
        <div className="flex items-center justify-between">
          <div className="section-label">Memory Search</div>
          <span className="lilly-pill">{memories.length} entries</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleSearch()}
            placeholder="Preferences, facts, beats..."
            className="lilly-input"
          />
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={searching}
            className="lilly-btn lilly-btn-primary !px-4 !py-2"
          >
            {searching ? "..." : "Find"}
          </button>
        </div>

        {results.length > 0 && (
          <div className="space-y-2">
            {results.map((memory) => (
              <div key={memory.id} className="rounded-xl border border-cyan-400/30 bg-cyan-400/[0.06] px-3 py-2.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-200">
                  <span>{memory.type}</span>
                  <span className="text-cyan-200/60">{Math.round(memory.importance * 100)}%</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-white/80">{memory.summary}</p>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          {memories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-white/45">
              No long-term memories yet
            </div>
          ) : (
            memories.slice(0, 6).reverse().map((memory) => (
              <div key={memory.id} className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                  <span>{memory.type}</span>
                  <span className="text-white/40">{new Date(memory.ts).toLocaleDateString()}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-white/80">{memory.summary}</p>
                {memory.tags?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {memory.tags.slice(0, 5).map((tag) => (
                      <span key={tag} className="rounded-full bg-white/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/55">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <button
          type="button"
          onClick={clearMemories}
          disabled={busyAction !== null}
          className="lilly-btn w-full !border-rose-400/30 !text-rose-200 hover:!bg-rose-500/10 !text-[10px] !tracking-[0.18em]"
        >
          {busyAction === "memories" ? "Clearing..." : "Clear Memories"}
        </button>
      </div>

      <div className="lilly-card space-y-3">
        <div className="section-label">Conversation Archive</div>
        <p className="text-xs leading-relaxed text-white/60">
          Clear the active session without touching long-term memory, or do a full Fresh Start.
        </p>
        <button
          type="button"
          onClick={clearConversation}
          disabled={busyAction !== null}
          className="lilly-btn w-full !text-[10px] !tracking-[0.18em]"
        >
          {busyAction === "conversation" ? "Clearing..." : "Clear Conversation"}
        </button>
        {characterId === "lilly" && (
          <button
            type="button"
            onClick={resetFullProfile}
            disabled={busyAction !== null}
            className="lilly-btn w-full !border-rose-400/40 !bg-rose-500/15 !text-rose-100 hover:!bg-rose-500/25 !text-[10px] !tracking-[0.18em]"
          >
            {busyAction === "profile" ? "Resetting Lilly..." : "Fresh Start Lilly"}
          </button>
        )}
      </div>
    </div>
  );
}
