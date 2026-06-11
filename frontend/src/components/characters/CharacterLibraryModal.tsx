import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { AvatarAsset, Character, ModelInfo, ShadowMemoryProfile } from "../../types";
import { STARTER_CHARACTERS, type StarterAccent, type StarterCharacter } from "../../data/starterCharacters";
import { BaseImagePicker } from "./BaseImagePicker";
import { CharacterCard } from "./CharacterCard";
import { CharacterDetailPreview } from "./CharacterDetailPreview";
import { CharacterDossierEditor } from "./CharacterDossierEditor";
import {
  buildArchetypeChips,
  castingDrift,
  castingPinKind,
  castingTilt,
  matchesArchetype,
  primaryArchetypeLabel,
} from "./characterLibraryUtils";

type LibraryTab = "library" | "starters";

type StarterAddState = "idle" | "adding" | "added" | "error";

// Static class strings per accent — Tailwind can only see full class names, so these
// cannot be built via string interpolation.
const STARTER_ACCENTS: Record<StarterAccent, { border: string; glow: string; chip: string; text: string; dot: string; hero: string }> = {
  rose: { border: "border-rose-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(255,94,143,0.85)]", chip: "border-rose-300/35 bg-rose-500/10 text-rose-100/85", text: "text-rose-200", dot: "bg-rose-300", hero: "from-rose-500/45 via-rose-500/15 to-amber-400/20" },
  violet: { border: "border-violet-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(167,139,250,0.85)]", chip: "border-violet-300/35 bg-violet-500/10 text-violet-100/85", text: "text-violet-200", dot: "bg-violet-300", hero: "from-violet-500/45 via-violet-500/15 to-fuchsia-400/20" },
  cyan: { border: "border-cyan-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(103,232,249,0.85)]", chip: "border-cyan-300/35 bg-cyan-500/10 text-cyan-100/85", text: "text-cyan-200", dot: "bg-cyan-300", hero: "from-cyan-500/45 via-cyan-500/15 to-sky-400/20" },
  amber: { border: "border-amber-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(252,211,77,0.85)]", chip: "border-amber-300/35 bg-amber-500/10 text-amber-100/85", text: "text-amber-200", dot: "bg-amber-300", hero: "from-amber-500/45 via-amber-500/15 to-orange-400/20" },
  emerald: { border: "border-emerald-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(110,231,183,0.85)]", chip: "border-emerald-300/35 bg-emerald-500/10 text-emerald-100/85", text: "text-emerald-200", dot: "bg-emerald-300", hero: "from-emerald-500/45 via-emerald-500/15 to-teal-400/20" },
  fuchsia: { border: "border-fuchsia-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(240,171,252,0.85)]", chip: "border-fuchsia-300/35 bg-fuchsia-500/10 text-fuchsia-100/85", text: "text-fuchsia-200", dot: "bg-fuchsia-300", hero: "from-fuchsia-500/45 via-fuchsia-500/15 to-rose-400/20" },
  sky: { border: "border-sky-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(125,211,252,0.85)]", chip: "border-sky-300/35 bg-sky-500/10 text-sky-100/85", text: "text-sky-200", dot: "bg-sky-300", hero: "from-sky-500/45 via-sky-500/15 to-cyan-400/20" },
  indigo: { border: "border-indigo-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(165,180,252,0.85)]", chip: "border-indigo-300/35 bg-indigo-500/10 text-indigo-100/85", text: "text-indigo-200", dot: "bg-indigo-300", hero: "from-indigo-500/45 via-indigo-500/15 to-violet-400/20" },
  teal: { border: "border-teal-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(94,234,212,0.85)]", chip: "border-teal-300/35 bg-teal-500/10 text-teal-100/85", text: "text-teal-200", dot: "bg-teal-300", hero: "from-teal-500/45 via-teal-500/15 to-emerald-400/20" },
  orange: { border: "border-orange-300/40", glow: "shadow-[0_18px_46px_-26px_rgba(253,186,116,0.85)]", chip: "border-orange-300/35 bg-orange-500/10 text-orange-100/85", text: "text-orange-200", dot: "bg-orange-300", hero: "from-orange-500/45 via-orange-500/15 to-amber-400/20" },
};

/** First-letter monogram for the starter card hero. */
function starterInitial(name: string): string {
  return (name.trim()[0] ?? "?").toUpperCase();
}

function starterAccent(accent?: StarterAccent) {
  return STARTER_ACCENTS[accent ?? "rose"] ?? STARTER_ACCENTS.rose;
}

interface CharacterLibraryModalProps {
  open: boolean;
  characters: Character[];
  characterId: string;
  activeAssets: AvatarAsset[];
  models: ModelInfo[];
  memoryProfile: ShadowMemoryProfile | null;
  onClose: () => void;
  onCharacterSwitch: (characterId: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onOpenLookStudio: () => void;
}

interface NewCharacterDraft {
  name: string;
  tone_blurb: string;
  seed_identity_text: string;
  avatar_prompt: string;
  voice: string;
  live2d_model: string;
  tags: string;
  short_summary: string;
  adult_confirmed: boolean;
  base_asset_id: string;
  base_source_character_id: string;
}

const DEFAULT_DRAFT: NewCharacterDraft = {
  name: "",
  tone_blurb: "Warm, playful, emotionally coherent companion energy.",
  seed_identity_text: "A warm, emotionally coherent companion with a distinct voice and stable identity.",
  avatar_prompt: "",
  voice: "alloy",
  live2d_model: "haru",
  tags: "",
  short_summary: "",
  adult_confirmed: false,
  base_asset_id: "",
  base_source_character_id: "",
};

export function CharacterLibraryModal({
  open,
  characters,
  characterId,
  activeAssets,
  models,
  memoryProfile,
  onClose,
  onCharacterSwitch,
  onRefreshData,
  onOpenLookStudio,
}: CharacterLibraryModalProps) {
  const [selectedId, setSelectedId] = useState(characterId);
  const [assetsByCharacter, setAssetsByCharacter] = useState<Record<string, AvatarAsset[]>>({});
  const [assetLoadState, setAssetLoadState] = useState<"idle" | "loading" | "ok" | "err">("idle");
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [draft, setDraft] = useState<NewCharacterDraft>(DEFAULT_DRAFT);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [dossierCharacter, setDossierCharacter] = useState<Character | null>(null);
  const [basePickerOpen, setBasePickerOpen] = useState(false);
  const [basePickerError, setBasePickerError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<LibraryTab>("library");
  const [starterSearch, setStarterSearch] = useState("");
  const [starterStatus, setStarterStatus] = useState<Record<string, StarterAddState>>({});
  const [starterErrors, setStarterErrors] = useState<Record<string, string>>({});
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryArchetype, setLibraryArchetype] = useState("all");
  const [starterArchetype, setStarterArchetype] = useState("all");

  const live2dModels = useMemo(() => models.filter((model) => model.type === "live2d"), [models]);
  const defaultLive2d = live2dModels[0]?.id ?? "haru";

  useEffect(() => {
    if (!open) return;
    setSelectedId(characterId);
    setDraft((prev) => ({ ...prev, live2d_model: prev.live2d_model || defaultLive2d }));
  }, [characterId, defaultLive2d, open]);

  useEffect(() => {
    if (!open || !characterId) return;
    setAssetsByCharacter((prev) => ({ ...prev, [characterId]: activeAssets }));
  }, [activeAssets, characterId, open]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setAssetLoadState("loading");
    void Promise.all(
      characters.map(async (character) => {
        if (character.id === characterId && activeAssets.length) return [character.id, activeAssets] as const;
        const response = await fetch(`/api/avatar/assets?character_id=${encodeURIComponent(character.id)}`);
        if (!response.ok) return [character.id, []] as const;
        const data = (await response.json()) as { assets?: AvatarAsset[] };
        return [character.id, Array.isArray(data.assets) ? data.assets : []] as const;
      }),
    )
      .then((rows) => {
        if (cancelled) return;
        setAssetsByCharacter(Object.fromEntries(rows));
        setAssetLoadState("ok");
      })
      .catch(() => {
        if (!cancelled) setAssetLoadState("err");
      });
    return () => {
      cancelled = true;
    };
  }, [activeAssets, characterId, characters, open]);

  const selectedCharacter = useMemo(
    () => characters.find((character) => character.id === selectedId) ?? characters.find((character) => character.id === characterId) ?? null,
    [characterId, characters, selectedId],
  );

  const rosterChips = useMemo(() => buildArchetypeChips(characters.map((character) => character.tags)), [characters]);

  // Active character leads the deck so the featured 2x2 spotlight is always them.
  const filteredCharacters = useMemo(() => {
    const query = librarySearch.trim().toLowerCase();
    const matches = characters.filter((character) => {
      if (!matchesArchetype(character.tags, libraryArchetype)) return false;
      if (!query) return true;
      const haystack = [character.name, character.short_summary ?? "", ...(character.tags ?? [])].join(" ").toLowerCase();
      return haystack.includes(query);
    });
    return [...matches.filter((c) => c.id === characterId), ...matches.filter((c) => c.id !== characterId)];
  }, [characters, characterId, libraryArchetype, librarySearch]);

  const switchCharacter = useCallback(
    async (id: string) => {
      if (!id || id === characterId || switchingId) return;
      setSwitchingId(id);
      try {
        await onCharacterSwitch(id);
        setSelectedId(id);
      } finally {
        setSwitchingId(null);
      }
    },
    [characterId, onCharacterSwitch, switchingId],
  );

  const resetDraft = useCallback(() => {
    setDraft({ ...DEFAULT_DRAFT, live2d_model: defaultLive2d });
    setCreateError(null);
  }, [defaultLive2d]);

  const createCharacter = useCallback(async () => {
    if (!draft.name.trim() || !draft.seed_identity_text.trim()) {
      setCreateError("Name and identity seed are required.");
      return;
    }
    if (!draft.adult_confirmed) {
      setCreateError("Adult 18+ confirmation is required before creating a character.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const response = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          tone_blurb: draft.tone_blurb,
          seed_identity_text: draft.seed_identity_text,
          avatar_prompt: draft.avatar_prompt,
          voice: draft.voice,
          live2d_model: draft.live2d_model || defaultLive2d,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `create failed: ${response.status}`);

      const createdId = String(data.id || "");
      if (!createdId) throw new Error("Character created without an id.");

      await fetch(`/api/characters/${encodeURIComponent(createdId)}/dossier`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tags: draft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
          short_summary: draft.short_summary,
          adult_confirmed: draft.adult_confirmed,
        }),
      }).then(async (patchResponse) => {
        if (!patchResponse.ok) {
          const patchData = await patchResponse.json().catch(() => ({}));
          throw new Error(patchData.detail || `dossier save failed: ${patchResponse.status}`);
        }
      });

      if (draft.base_asset_id) {
        const copyResponse = await fetch(`/api/avatar/assets/${encodeURIComponent(draft.base_asset_id)}/copy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source_character_id: draft.base_source_character_id || undefined,
            target_character_id: createdId,
            make_primary: true,
          }),
        });
        const copyData = await copyResponse.json().catch(() => ({}));
        if (!copyResponse.ok) {
          throw new Error(copyData.detail || `base image copy failed: ${copyResponse.status}`);
        }
      }

      resetDraft();
      setShowCreate(false);
      await onRefreshData();
      await switchCharacter(createdId);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Create failed.");
    } finally {
      setCreating(false);
    }
  }, [defaultLive2d, draft, onRefreshData, resetDraft, switchCharacter]);

  const starterChips = useMemo(() => buildArchetypeChips(STARTER_CHARACTERS.map((starter) => starter.tags)), []);

  const filteredStarters = useMemo(() => {
    const query = starterSearch.trim().toLowerCase();
    return STARTER_CHARACTERS.filter((starter) => {
      if (!matchesArchetype(starter.tags, starterArchetype)) return false;
      if (!query) return true;
      const haystack = [starter.name, starter.tagline, starter.shortSummary, ...starter.tags].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }, [starterArchetype, starterSearch]);

  const addStarterCharacter = useCallback(
    async (starter: StarterCharacter) => {
      if (starterStatus[starter.id] === "adding") return;
      setStarterStatus((prev) => ({ ...prev, [starter.id]: "adding" }));
      setStarterErrors((prev) => {
        const next = { ...prev };
        delete next[starter.id];
        return next;
      });
      try {
        const response = await fetch("/api/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: starter.name,
            tone_blurb: starter.tagline,
            seed_identity_text: starter.shortSummary,
            avatar_prompt: starter.avatarPrompt,
            voice: "alloy",
            live2d_model: defaultLive2d,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `create failed: ${response.status}`);

        const createdId = String(data.id || "");
        if (!createdId) throw new Error("Character created without an id.");

        const patchResponse = await fetch(`/api/characters/${encodeURIComponent(createdId)}/dossier`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tags: starter.tags,
            short_summary: starter.shortSummary,
            system_prompt: starter.systemPrompt,
            adult_confirmed: true,
          }),
        });
        if (!patchResponse.ok) {
          const patchData = await patchResponse.json().catch(() => ({}));
          throw new Error(patchData.detail || `dossier save failed: ${patchResponse.status}`);
        }

        await onRefreshData();
        setStarterStatus((prev) => ({ ...prev, [starter.id]: "added" }));
      } catch (error) {
        setStarterStatus((prev) => ({ ...prev, [starter.id]: "error" }));
        setStarterErrors((prev) => ({ ...prev, [starter.id]: error instanceof Error ? error.message : "Add failed." }));
      }
    },
    [defaultLive2d, onRefreshData, starterStatus],
  );

  const handleBaseImageConfirm = useCallback(
    async (asset: AvatarAsset, sourceCharacterId: string) => {
      setBasePickerError(null);
      if (!dossierCharacter) {
        setDraft((prev) => ({
          ...prev,
          base_asset_id: asset.id,
          base_source_character_id: sourceCharacterId,
        }));
        setBasePickerOpen(false);
        return;
      }
      try {
        const response = await fetch(`/api/avatar/assets/${encodeURIComponent(asset.id)}/copy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source_character_id: sourceCharacterId || undefined,
            target_character_id: dossierCharacter.id,
            make_primary: true,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `base image copy failed: ${response.status}`);
        setBasePickerOpen(false);
        await onRefreshData();
      } catch (error) {
        setBasePickerError(error instanceof Error ? error.message : "Base image copy failed.");
      }
    },
    [dossierCharacter, onRefreshData],
  );

  if (!open) return null;

  return createPortal(
    <>
      <div className="fixed inset-0 z-[100] bg-[rgba(5,6,10,0.78)] backdrop-blur-xl">
        <div className="flex h-full flex-col p-3 sm:p-5">
          <div className="surface-glass-strong flex min-h-0 flex-1 flex-col overflow-hidden rounded-[30px]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
              <div className="flex items-center gap-3">
                <span className="hidden section-label text-cyan-200/45 sm:inline">Characters</span>
                <div className="inline-flex rounded-2xl border border-white/12 bg-white/[0.03] p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("library")}
                    className={`flex items-center gap-2 rounded-xl px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.14em] transition ${
                      activeTab === "library" ? "bg-gradient-to-br from-rose-500/35 to-rose-700/20 text-white shadow-[0_8px_22px_-14px_rgba(255,46,150,0.9)]" : "text-white/55 hover:text-white/85"
                    }`}
                  >
                    My Roster
                    <span className="rounded-full bg-white/12 px-1.5 py-0.5 text-[9px] tabular-nums text-white/75">{characters.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("starters")}
                    className={`flex items-center gap-2 rounded-xl px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.14em] transition ${
                      activeTab === "starters" ? "bg-gradient-to-br from-cyan-500/35 to-violet-600/25 text-white shadow-[0_8px_24px_-12px_rgba(24,220,255,0.9)]" : "text-cyan-100/70 hover:text-white"
                    }`}
                  >
                    ✨ Starter Gallery
                    <span className="rounded-full bg-cyan-400/20 px-1.5 py-0.5 text-[9px] tabular-nums text-cyan-50">{STARTER_CHARACTERS.length}</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {activeTab === "library" && (
                  <button
                    type="button"
                    onClick={() => setShowCreate((value) => !value)}
                    className="lilly-btn lilly-btn-primary !text-[11px]"
                  >
                    {showCreate ? "Close Create" : "✚ Create"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.05] text-white/70 transition hover:border-rose-300/50 hover:bg-rose-500/15 hover:text-white"
                  aria-label="Return to chat"
                  title="Return to chat"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                </button>
              </div>
            </header>

            <div
              className={`grid min-h-0 flex-1 gap-4 p-4 ${
                activeTab === "library" ? "lg:grid-cols-[minmax(0,1fr)_340px]" : "grid-cols-1"
              }`}
            >
              {activeTab === "starters" && (
                <section className="flex min-h-0 flex-col gap-3">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="max-w-xl">
                      <div className="text-[19px] italic text-white/90" style={{ fontFamily: "var(--font-display)" }}>
                        Casting Call
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-white/55">
                        Hand-crafted companions pinned and waiting for their break. Tap a seal to add one to your roster — full persona, tags, and an image identity you can refine later. All characters are fictional adults (18+).
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        value={starterSearch}
                        onChange={(event) => setStarterSearch(event.target.value)}
                        className="lilly-input !w-56"
                        placeholder="Search name or vibe…"
                        aria-label="Search starter characters"
                      />
                      <span className="text-[10px] uppercase tracking-[0.18em] text-white/40">{filteredStarters.length}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter starters by archetype">
                    {starterChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setStarterArchetype(chip.id)}
                        aria-pressed={starterArchetype === chip.id}
                        className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] transition ${
                          starterArchetype === chip.id
                            ? "border-amber-300/55 bg-amber-400/15 text-amber-50 shadow-[0_6px_18px_-10px_rgba(252,200,120,0.8)]"
                            : "border-white/12 bg-white/[0.03] text-white/55 hover:border-white/25 hover:text-white/85"
                        }`}
                      >
                        {chip.label}
                        <span className="ml-1 opacity-60 tabular-nums">{chip.count}</span>
                      </button>
                    ))}
                  </div>
                  <div
                    className="relative min-h-0 overflow-y-auto rounded-3xl border border-white/10 pr-1 scrollbar-thin scrollbar-rose"
                    style={{
                      background:
                        "radial-gradient(120% 65% at 50% -12%, rgba(255,196,130,0.13), transparent 55%), radial-gradient(140% 95% at 50% 0%, rgba(96,30,48,0.5), transparent 70%), linear-gradient(180deg, rgba(30,15,24,0.92), rgba(11,7,13,0.96))",
                    }}
                  >
                    {/* Cork grain — a faint dot lattice so the wall reads pinboard, not flat panel. */}
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 opacity-60"
                      style={{ backgroundImage: "radial-gradient(rgba(255,235,205,0.05) 1px, transparent 1.4px)", backgroundSize: "20px 20px" }}
                    />
                    <div className="relative grid gap-x-4 gap-y-7 p-5 pt-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {filteredStarters.map((starter) => {
                        const accent = starterAccent(starter.accent);
                        const status = starterStatus[starter.id] ?? "idle";
                        const added = status === "added";
                        const tilt = castingTilt(starter.id);
                        const drift = castingDrift(starter.id);
                        const pin = castingPinKind(starter.id);
                        const stamp = primaryArchetypeLabel(starter.tags);
                        return (
                          <article
                            key={starter.id}
                            style={{ "--tilt": `${tilt}deg`, "--drift": `${drift}px` } as CSSProperties}
                            className={`group relative flex min-w-0 flex-col overflow-visible rounded-2xl border bg-[linear-gradient(180deg,rgba(20,16,26,0.96),rgba(13,10,18,0.98))] transition-all duration-300 [transform:rotate(var(--tilt))_translateY(var(--drift))] hover:z-20 hover:[transform:rotate(0deg)_translateY(calc(var(--drift)-10px))_scale(1.035)] ${accent.border} ${
                              added
                                ? accent.glow
                                : "shadow-[0_22px_44px_-20px_rgba(0,0,0,0.85)] hover:shadow-[0_36px_80px_-24px_rgba(255,196,130,0.4),0_24px_50px_-22px_rgba(0,0,0,0.9)]"
                            }`}
                          >
                            {/* Pin / tape holding the card to the wall */}
                            {pin === "pin" ? (
                              <span
                                aria-hidden
                                className="absolute -top-2 left-1/2 z-10 h-3.5 w-3.5 -translate-x-1/2 rounded-full shadow-[0_3px_5px_rgba(0,0,0,0.6)]"
                                style={{ background: "radial-gradient(circle at 32% 28%, #ff9d9d, #c22f3f 58%, #7a1424)" }}
                              />
                            ) : (
                              <span
                                aria-hidden
                                className="absolute -top-2.5 left-1/2 z-10 h-5 w-16 -translate-x-1/2 rotate-[-5deg] rounded-[2px] border border-white/25 bg-[rgba(244,236,222,0.22)] backdrop-blur-[1px]"
                              />
                            )}
                            {/* Headshot hero — photo-paper frame on the dark wall. */}
                            <div className="relative m-2.5 mb-0 overflow-hidden rounded-lg border-[5px] border-[rgba(243,235,221,0.93)] shadow-[inset_0_0_14px_rgba(0,0,0,0.35)]">
                              <div className={`relative h-28 overflow-hidden bg-gradient-to-br ${accent.hero}`}>
                                <div className="pointer-events-none absolute inset-0 opacity-60" style={{ background: "radial-gradient(120% 80% at 80% 0%, rgba(255,255,255,0.18), transparent 60%)" }} />
                                <span
                                  className="absolute left-4 top-1/2 -translate-y-1/2 text-5xl font-semibold text-white/90 drop-shadow-lg transition duration-500 group-hover:scale-110"
                                  style={{ fontFamily: "var(--font-display)" }}
                                  aria-hidden
                                >
                                  {starterInitial(starter.name)}
                                </span>
                                {/* Archetype rubber stamp */}
                                <span className="absolute right-1.5 top-1.5 rotate-[7deg] rounded-[3px] border-2 border-red-400/75 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.2em] text-red-200/95 mix-blend-screen [text-shadow:0_0_10px_rgba(255,80,80,0.45)]">
                                  {stamp}
                                </span>
                                {added && (
                                  <span className="absolute bottom-1.5 right-1.5 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.18em] text-white shadow">In roster ✓</span>
                                )}
                              </div>
                              {/* Handwritten name tag taped to the photo */}
                              <div className="flex items-center justify-between gap-2 bg-[rgba(243,235,221,0.93)] px-2.5 py-1">
                                <span className="truncate text-[14px] italic leading-tight text-[#43282a]" style={{ fontFamily: "var(--font-display)" }}>
                                  {starter.name}
                                </span>
                                <span className={`h-2 w-2 shrink-0 rounded-full ${accent.dot}`} aria-hidden />
                              </div>
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col gap-2 p-3.5 pt-2.5">
                              <p className={`text-[12px] font-medium leading-snug ${accent.text}`}>{starter.tagline}</p>
                              <p className="line-clamp-2 text-[11px] leading-relaxed text-white/58">{starter.shortSummary}</p>
                              <div className="flex flex-wrap gap-1">
                                {starter.tags.slice(0, 4).map((tag) => (
                                  <span key={tag} className={`rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] ${accent.chip}`}>
                                    {tag}
                                  </span>
                                ))}
                              </div>
                              {starterErrors[starter.id] && (
                                <div className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-[10px] text-rose-100">
                                  {starterErrors[starter.id]}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => void addStarterCharacter(starter)}
                                disabled={status === "adding" || added}
                                className={`mt-auto inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] transition ${
                                  added
                                    ? "border border-emerald-300/40 bg-emerald-500/12 text-emerald-200"
                                    : "border border-red-300/30 bg-[linear-gradient(145deg,#c92744,#8e1430)] text-rose-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_20px_-10px_rgba(201,39,68,0.8)] hover:brightness-110 active:scale-[0.98]"
                                } disabled:opacity-80`}
                              >
                                <span aria-hidden className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${added ? "" : "bg-white/15 shadow-[inset_0_0_5px_rgba(0,0,0,0.4)]"}`}>
                                  {added ? "✓" : "✚"}
                                </span>
                                {status === "adding" ? "Signing…" : added ? "Cast & added" : status === "error" ? "Retry add" : "Add to roster"}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    {filteredStarters.length === 0 && (
                      <div className="grid place-items-center py-16 text-sm text-white/45">No starters match — clear the search or archetype filter.</div>
                    )}
                  </div>
                </section>
              )}

              {activeTab === "library" && (
                <>
              <main className="flex min-h-0 flex-col gap-4">
                {showCreate && (
                  <section className="rounded-2xl border border-rose-300/25 bg-rose-500/10 p-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="section-label">Create Character</div>
                        <p className="mt-1 text-xs text-white/55">P0 creation keeps the flow explicit and copies base images instead of sharing by surprise.</p>
                      </div>
                      <button type="button" onClick={() => setBasePickerOpen(true)} className="lilly-btn lilly-btn-ghost !text-[10px]">
                        Base Picker
                      </button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <input value={draft.name} onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))} className="lilly-input" placeholder="Display name" />
                      <input value={draft.tags} onChange={(event) => setDraft((prev) => ({ ...prev, tags: event.target.value }))} className="lilly-input" placeholder="Tags, comma separated" />
                      <input value={draft.voice} onChange={(event) => setDraft((prev) => ({ ...prev, voice: event.target.value }))} className="lilly-input" placeholder="Voice key" />
                      <select
                        value={draft.live2d_model}
                        onChange={(event) => setDraft((prev) => ({ ...prev, live2d_model: event.target.value }))}
                        className="lilly-input"
                      >
                        {live2dModels.map((model) => (
                          <option key={model.id} value={model.id} className="bg-[var(--ink-800)]">
                            {model.id}
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={3}
                        value={draft.seed_identity_text}
                        onChange={(event) => setDraft((prev) => ({ ...prev, seed_identity_text: event.target.value }))}
                        className="lilly-input resize-none md:col-span-2"
                        placeholder="Identity / personality seed"
                      />
                      <textarea
                        rows={2}
                        value={draft.short_summary}
                        onChange={(event) => setDraft((prev) => ({ ...prev, short_summary: event.target.value }))}
                        className="lilly-input resize-none md:col-span-2"
                        placeholder="Short card summary"
                      />
                    </div>
                    {draft.base_asset_id && (
                      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2 text-xs text-white/60">
                        Base image selected: {draft.base_asset_id}. It will be copied into the new character.
                      </div>
                    )}
                    <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-3">
                      <span>
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">Adult 18+ confirmation</span>
                        <span className="mt-1 block text-xs text-white/45">Required and explicit for every new character.</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={draft.adult_confirmed}
                        onChange={(event) => setDraft((prev) => ({ ...prev, adult_confirmed: event.target.checked }))}
                        className="lilly-check"
                      />
                    </label>
                    {createError && (
                      <div className="mt-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
                        {createError}
                      </div>
                    )}
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button type="button" onClick={resetDraft} className="lilly-btn lilly-btn-ghost !text-[10px]">
                        Reset Form
                      </button>
                      <button
                        type="button"
                        onClick={() => void createCharacter()}
                        disabled={creating}
                        className="lilly-btn lilly-btn-primary !text-[11px]"
                      >
                        {creating ? "Creating..." : "Create Character"}
                      </button>
                    </div>
                  </section>
                )}

                <section className="flex min-h-0 flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="section-label">All Characters</div>
                    <div className="flex items-center gap-2">
                      <input
                        value={librarySearch}
                        onChange={(event) => setLibrarySearch(event.target.value)}
                        className="lilly-input !w-52"
                        placeholder="Search your roster…"
                        aria-label="Search roster characters"
                      />
                      <span className="text-[10px] uppercase tracking-[0.18em] text-white/40">
                        Assets {assetLoadState}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter roster by archetype">
                    {rosterChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setLibraryArchetype(chip.id)}
                        aria-pressed={libraryArchetype === chip.id}
                        className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] transition ${
                          libraryArchetype === chip.id
                            ? "border-[rgba(var(--accent-rgb),0.55)] bg-[rgba(var(--accent-rgb),0.22)] text-white shadow-[0_6px_18px_-10px_rgba(var(--accent-rgb),0.8)]"
                            : "border-white/12 bg-white/[0.03] text-white/55 hover:border-white/25 hover:text-white/85"
                        }`}
                      >
                        {chip.label}
                        <span className="ml-1 opacity-60 tabular-nums">{chip.count}</span>
                      </button>
                    ))}
                  </div>
                  <div className="min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
                    <div className="grid grid-flow-dense grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
                      {filteredCharacters.map((character) => {
                        const isActive = character.id === characterId;
                        const featured = isActive && filteredCharacters.length > 1;
                        return (
                          <div key={character.id} className={featured ? "col-span-2 row-span-2" : undefined}>
                            <CharacterCard
                              character={character}
                              active={isActive}
                              featured={featured}
                              selected={character.id === selectedCharacter?.id}
                              assets={assetsByCharacter[character.id] ?? []}
                              onClick={() => setSelectedId(character.id)}
                            />
                          </div>
                        );
                      })}
                    </div>
                    {filteredCharacters.length === 0 && (
                      <div className="grid place-items-center py-16 text-sm text-white/45">No roster match — clear the search or archetype filter.</div>
                    )}
                  </div>
                </section>
              </main>

              <CharacterDetailPreview
                character={selectedCharacter}
                activeCharacterId={characterId}
                assets={selectedCharacter ? assetsByCharacter[selectedCharacter.id] ?? [] : []}
                memoryProfile={selectedCharacter?.id === characterId ? memoryProfile : null}
                switching={Boolean(switchingId)}
                onSwitch={(id) => void switchCharacter(id)}
                onOpenDossier={setDossierCharacter}
                onOpenLookStudio={() => {
                  onClose();
                  onOpenLookStudio();
                }}
              />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <CharacterDossierEditor
        character={dossierCharacter}
        assets={dossierCharacter ? assetsByCharacter[dossierCharacter.id] ?? [] : []}
        memoryProfile={dossierCharacter?.id === characterId ? memoryProfile : null}
        onClose={() => setDossierCharacter(null)}
        onSaved={(saved) => {
          setDossierCharacter(saved);
          void onRefreshData();
        }}
        onOpenBasePicker={() => setBasePickerOpen(true)}
      />

      <BaseImagePicker
        open={basePickerOpen}
        characters={characters}
        targetCharacterId={dossierCharacter?.id ?? characterId}
        assetsByCharacter={assetsByCharacter}
        onClose={() => setBasePickerOpen(false)}
        onConfirm={(asset, sourceCharacterId) => void handleBaseImageConfirm(asset, sourceCharacterId)}
      />
      {basePickerError && (
        <div className="fixed bottom-5 left-1/2 z-[130] -translate-x-1/2 rounded-full border border-rose-300/35 bg-rose-500/20 px-4 py-2 text-sm text-rose-100 shadow-2xl">
          {basePickerError}
        </div>
      )}
    </>,
    document.body
  );
}
