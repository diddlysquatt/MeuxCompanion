import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import type { AvatarAsset, Character, ModelInfo, ShadowMemoryProfile } from "../../types";
import { CharacterCard } from "../characters/CharacterCard";

// The library modal (+ its dossier editor / base-image picker) is only shown on
// demand, so keep it out of the initial bundle.
const CharacterLibraryModal = lazy(() =>
  import("../characters/CharacterLibraryModal").then((m) => ({ default: m.CharacterLibraryModal }))
);

interface CharacterSwitcherProps {
  characters: Character[];
  characterId: string;
  assets: AvatarAsset[];
  models: ModelInfo[];
  memoryProfile: ShadowMemoryProfile | null;
  nsfwOn: boolean;
  stageStyle?: string;
  onCharacterSwitch: (characterId: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onToggleNsfw: () => void;
  onUseLive2D: () => Promise<void> | void;
  onLive2DModelChange: (modelId: string) => Promise<void> | void;
  onOpenLookStudio: () => void;
}

function formatLive2DModelLabel(model: ModelInfo): string {
  if (model.display_name?.trim()) return model.display_name.trim();
  const tokens = model.id
    .replace(/^eikanya_/i, "")
    .replace(/^galgame_live2d_/i, "")
    .replace(/^live2d_/i, "")
    .split(/[_\s-]+/)
    .filter((token) => token && !["adult", "galgame", "live2d"].includes(token.toLowerCase()));
  const compact = tokens.filter((token, index) => token.toLowerCase() !== tokens[index - 1]?.toLowerCase());
  const visible = compact.length > 5 ? compact.slice(-5) : compact;
  return (visible.length ? visible : [model.model_file.replace(/\.model3\.json$/i, "")])
    .join(" ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function CharacterSwitcher({
  characters,
  characterId,
  assets,
  models,
  memoryProfile,
  nsfwOn,
  stageStyle,
  onCharacterSwitch,
  onRefreshData,
  onToggleNsfw,
  onUseLive2D,
  onLive2DModelChange,
  onOpenLookStudio,
}: CharacterSwitcherProps) {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [activeLive2dModel, setActiveLive2dModel] = useState("");
  const [savingLive2dModel, setSavingLive2dModel] = useState(false);
  const [live2dModelNotice, setLive2dModelNotice] = useState<string | null>(null);

  const activeCharacter = useMemo(
    () => characters.find((character) => character.id === characterId) ?? null,
    [characterId, characters],
  );
  const recentCharacters = useMemo(() => {
    const activeFirst = activeCharacter ? [activeCharacter] : [];
    const rest = characters.filter((character) => character.id !== characterId).slice(0, 4);
    return [...activeFirst, ...rest].slice(0, 5);
  }, [activeCharacter, characterId, characters]);
  const live2dModels = useMemo(
    () => models.filter((model) => model.type === "live2d" && model.capabilities?.load_ready !== false),
    [models]
  );
  const defaultLive2d = live2dModels[0]?.id ?? "haru";
  const live2dStageActive = stageStyle === "live2d";

  useEffect(() => {
    setActiveLive2dModel(activeCharacter?.live2d_model ?? defaultLive2d);
    setLive2dModelNotice(null);
  }, [activeCharacter?.live2d_model, defaultLive2d]);

  const handleSwitch = useCallback(
    async (id: string) => {
      if (id === characterId || switchingId) return;
      setSwitchingId(id);
      try {
        await onCharacterSwitch(id);
      } finally {
        setSwitchingId(null);
      }
    },
    [characterId, onCharacterSwitch, switchingId],
  );

  const handleSaveActiveLive2dModel = useCallback(async () => {
    if (!activeCharacter || !activeLive2dModel) return;
    const modelChanged = activeLive2dModel !== activeCharacter.live2d_model;
    if (!modelChanged && live2dStageActive) return;
    setSavingLive2dModel(true);
    setLive2dModelNotice(null);
    try {
      if (modelChanged) {
        await onLive2DModelChange(activeLive2dModel);
      } else {
        await onUseLive2D();
      }
      setLive2dModelNotice(modelChanged ? "Live2D rig loaded on the stage." : "Stage switched to Live2D.");
    } catch (error) {
      setLive2dModelNotice(error instanceof Error ? error.message : "Live2D update failed.");
    } finally {
      setSavingLive2dModel(false);
    }
  }, [activeCharacter, activeLive2dModel, live2dStageActive, onLive2DModelChange, onUseLive2D]);

  return (
    <section className="lilly-card space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="section-label">Current Character</span>
        <button
          type="button"
          onClick={onToggleNsfw}
          aria-pressed={nsfwOn}
          title={nsfwOn ? "Adult image mode is on" : "Adult image mode is off"}
          className={`inline-flex min-w-[128px] items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.18em] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
            nsfwOn
              ? "border-rose-400/60 bg-gradient-to-br from-rose-500/30 to-rose-700/20 text-rose-100 shadow-[0_0_24px_-6px_rgba(255,10,100,0.6)]"
              : "border-white/15 bg-white/[0.02] text-white/65 hover:text-white"
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${nsfwOn ? "bg-rose-300 animate-pulse" : "bg-white/30"}`} />
          Adult Mode {nsfwOn ? "On" : "Off"}
        </button>
      </div>

      {activeCharacter && (
        <CharacterCard
          character={activeCharacter}
          active
          selected
          compact
          assets={assets}
          onClick={() => setLibraryOpen(true)}
        />
      )}

      <div className="grid grid-cols-[1fr_auto] items-center gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Recent</div>
          <div className="mt-1 text-[11px] text-white/45">Quick switch only. Full lifecycle lives in Library.</div>
        </div>
        <button type="button" onClick={() => setLibraryOpen(true)} className="lilly-btn lilly-btn-primary !px-3 !py-2 !text-[10px]">
          Open Library
        </button>
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 scrollbar-thin scrollbar-rose">
        {recentCharacters.map((character) => (
          <button
            key={character.id}
            type="button"
            onClick={() => void handleSwitch(character.id)}
            disabled={Boolean(switchingId)}
            className={`min-w-[104px] rounded-2xl border px-3 py-2 text-left transition ${
              character.id === characterId
                ? "border-emerald-300/40 bg-emerald-500/10"
                : "border-white/10 bg-white/[0.025] hover:border-white/18"
            } disabled:opacity-50`}
            aria-busy={switchingId === character.id}
            title={`Switch to ${character.name}`}
          >
            <div className="truncate text-xs font-semibold text-white">{character.name}</div>
            <div className="mt-1 truncate text-[9px] uppercase tracking-[0.16em] text-white/42">
              {switchingId === character.id ? "switching" : character.id === characterId ? "active" : character.voice || "voice"}
            </div>
          </button>
        ))}
      </div>

      {activeCharacter && live2dModels.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Live2D Model</div>
              <div className="mt-0.5 truncate text-[11px] text-white/55">
                {activeCharacter.name} · {live2dModels.length} available
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveActiveLive2dModel()}
              disabled={savingLive2dModel || (activeLive2dModel === activeCharacter.live2d_model && live2dStageActive)}
              className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-40"
            >
              {savingLive2dModel ? "Loading..." : activeLive2dModel === activeCharacter.live2d_model && !live2dStageActive ? "Load" : "Apply"}
            </button>
          </div>
          <select
            value={activeLive2dModel}
            onChange={(event) => setActiveLive2dModel(event.target.value)}
            className="lilly-input !rounded-xl !py-2 !text-sm"
            title={`Character Live2D model. Current: ${activeLive2dModel}`}
            aria-label="Character Live2D model"
          >
            {live2dModels.map((model) => (
              <option key={model.id} value={model.id} className="bg-[var(--ink-800)]" title={model.id}>
                {formatLive2DModelLabel(model)}
              </option>
            ))}
          </select>
          {live2dModelNotice && (
            <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-white/65">
              {live2dModelNotice}
            </div>
          )}
        </div>
      )}

      {libraryOpen && (
        <Suspense fallback={null}>
          <CharacterLibraryModal
            open={libraryOpen}
            characters={characters}
            characterId={characterId}
            activeAssets={assets}
            models={models}
            memoryProfile={memoryProfile}
            onClose={() => setLibraryOpen(false)}
            onCharacterSwitch={onCharacterSwitch}
            onRefreshData={onRefreshData}
            onOpenLookStudio={onOpenLookStudio}
          />
        </Suspense>
      )}
    </section>
  );
}
