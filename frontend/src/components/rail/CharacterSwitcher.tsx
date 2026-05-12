import { useCallback, useEffect, useMemo, useState } from "react";
import type { AvatarAsset, Character, ModelInfo } from "../../types";

interface CharacterSwitcherProps {
  characters: Character[];
  characterId: string;
  assets: AvatarAsset[];
  models: ModelInfo[];
  nsfwOn: boolean;
  stageStyle?: string;
  onCharacterSwitch: (characterId: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onToggleNsfw: () => void;
  onUseLive2D: () => Promise<void> | void;
}

interface NewCharacterDraft {
  name: string;
  tone_blurb: string;
  seed_identity_text: string;
  avatar_prompt: string;
  base_asset_id: string;
  live2d_model: string;
}

const DEFAULT_DRAFT: Omit<NewCharacterDraft, "live2d_model"> = {
  name: "",
  tone_blurb: "Late-night, flirty, adult, playful energy.",
  seed_identity_text: "A warm, sexy, emotionally coherent companion who stays playful and close without sounding clinical.",
  avatar_prompt: "",
  base_asset_id: "",
};

function pickPrimaryAsset(assets: AvatarAsset[], characterId: string, activeCharacterId: string): AvatarAsset | null {
  const candidates = assets.filter(
    (asset) =>
      (asset.character_id ? asset.character_id === characterId : characterId === activeCharacterId) &&
      !asset.expression_variant_of &&
      asset.image_usable !== false
  );
  return (
    candidates.find((asset) => asset.is_primary) ??
    candidates.find((asset) => asset.category === "canonical") ??
    candidates[0] ??
    null
  );
}

function isPreviewUsable(status: string | undefined): boolean {
  if (!status) return true;
  const normalized = status.toLowerCase();
  return normalized !== "unavailable" && normalized !== "broken" && normalized !== "missing";
}

function characterInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  // Use the first code point so emoji or accented names still render.
  const iter = trimmed[Symbol.iterator]();
  const first = iter.next().value as string | undefined;
  return (first ?? "?").toUpperCase();
}

function formatLive2DModelLabel(model: ModelInfo): string {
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

function formatAssetOptionLabel(asset: AvatarAsset): string {
  const kind = asset.expression_variant_of || asset.expression_key || asset.talk_variant ? "expression" : "base";
  const prompt = (asset.prompt || asset.id || "photo").trim().split(/\s+/).slice(0, 5).join(" ");
  return `${kind} · ${asset.category || "photo"} · ${prompt}`;
}

export function CharacterSwitcher({
  characters,
  characterId,
  assets,
  models,
  nsfwOn,
  stageStyle,
  onCharacterSwitch,
  onRefreshData,
  onToggleNsfw,
  onUseLive2D,
}: CharacterSwitcherProps) {
  const live2dModels = useMemo(() => models.filter((model) => model.type === "live2d"), [models]);
  const defaultLive2d = live2dModels[0]?.id ?? "haru";
  const basePhotoOptions = useMemo(
    () =>
      assets
        .filter((asset) => asset.image_usable !== false && !asset.hidden && asset.local_url)
        .slice()
        .sort((a, b) => {
          if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
          const aTs = a.created_at ? new Date(a.created_at).getTime() : 0;
          const bTs = b.created_at ? new Date(b.created_at).getTime() : 0;
          if (aTs !== bTs) return bTs - aTs;
          return (a.id || "").localeCompare(b.id || "");
        }),
    [assets]
  );
  const [showCreator, setShowCreator] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<NewCharacterDraft>({ ...DEFAULT_DRAFT, live2d_model: defaultLive2d });
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const activeCharacter = useMemo(
    () => characters.find((character) => character.id === characterId) ?? null,
    [characterId, characters]
  );
  const [activeLive2dModel, setActiveLive2dModel] = useState(activeCharacter?.live2d_model ?? defaultLive2d);
  const [savingLive2dModel, setSavingLive2dModel] = useState(false);
  const [live2dModelNotice, setLive2dModelNotice] = useState<string | null>(null);
  // Guard against rapid repeated clicks: while a switch is in flight, ignore
  // additional taps and visually disable every tile (including the create one).
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const live2dStageActive = stageStyle === "live2d";
  const selectedBasePhoto = useMemo(
    () => basePhotoOptions.find((asset) => asset.id === draft.base_asset_id) ?? null,
    [basePhotoOptions, draft.base_asset_id]
  );

  useEffect(() => {
    setActiveLive2dModel(activeCharacter?.live2d_model ?? defaultLive2d);
    setLive2dModelNotice(null);
  }, [activeCharacter?.live2d_model, defaultLive2d]);

  useEffect(() => {
    setDraft((prev) =>
      prev.base_asset_id && !basePhotoOptions.some((asset) => asset.id === prev.base_asset_id)
        ? { ...prev, base_asset_id: "" }
        : prev
    );
  }, [basePhotoOptions]);

  const handleSwitch = useCallback(
    async (id: string) => {
      if (id === characterId) return;
      if (switchingId) return;
      setSwitchingId(id);
      try {
        await onCharacterSwitch(id);
      } finally {
        setSwitchingId(null);
      }
    },
    [characterId, onCharacterSwitch, switchingId]
  );

  const handleCreate = useCallback(async () => {
    if (!draft.name.trim() || !draft.seed_identity_text.trim()) {
      setCreateError("Name and identity seed are required.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const response = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, voice: "alloy" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || `create failed: ${response.status}`);
      }
      if (data.id && draft.base_asset_id) {
        const copyResponse = await fetch(`/api/avatar/assets/${encodeURIComponent(draft.base_asset_id)}/copy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source_character_id: characterId,
            target_character_id: data.id,
            make_primary: true,
          }),
        });
        const copyData = await copyResponse.json().catch(() => ({}));
        if (!copyResponse.ok) {
          throw new Error(copyData.detail || `Character created, but base photo copy failed: ${copyResponse.status}`);
        }
      }
      setShowCreator(false);
      setDraft({ ...DEFAULT_DRAFT, live2d_model: defaultLive2d });
      if (data.id) await onCharacterSwitch(data.id);
      else await onRefreshData();
    } catch (error) {
      console.warn("character create failed", error);
      setCreateError(error instanceof Error ? error.message : "Create failed.");
    } finally {
      setCreating(false);
    }
  }, [characterId, defaultLive2d, draft, onCharacterSwitch, onRefreshData]);

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        const response = await fetch(`/api/characters/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirm: true }),
        });
        if (!response.ok && response.status !== 404) {
          throw new Error(`delete failed: ${response.status}`);
        }
        setConfirmingDeleteId(null);
        await onRefreshData();
      } catch (error) {
        console.warn("character delete failed", error);
        setConfirmingDeleteId(null);
      }
    },
    [onRefreshData]
  );

  const handleSaveActiveLive2dModel = useCallback(async () => {
    if (!activeCharacter || !activeLive2dModel) return;
    const modelChanged = activeLive2dModel !== activeCharacter.live2d_model;
    if (!modelChanged && live2dStageActive) return;
    setSavingLive2dModel(true);
    setLive2dModelNotice(null);
    try {
      if (modelChanged) {
        const response = await fetch(`/api/characters/${encodeURIComponent(activeCharacter.id)}/live2d-model`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ live2d_model: activeLive2dModel }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.detail || `Live2D update failed: ${response.status}`);
        }
        await onRefreshData();
      }
      await onUseLive2D();
      setLive2dModelNotice(modelChanged ? "Live2D rig loaded on the stage." : "Stage switched to Live2D.");
    } catch (error) {
      console.warn("live2d model update failed", error);
      setLive2dModelNotice(error instanceof Error ? error.message : "Live2D update failed.");
    } finally {
      setSavingLive2dModel(false);
    }
  }, [activeCharacter, activeLive2dModel, live2dStageActive, onRefreshData, onUseLive2D]);

  return (
    <section className="lilly-card space-y-3.5">
      <div className="flex items-center justify-between">
        <span className="section-label">Characters</span>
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

      <div className="-mx-1 grid grid-cols-2 gap-2 px-1 pb-1 min-[520px]:flex min-[520px]:overflow-x-auto min-[520px]:scrollbar-thin min-[520px]:scrollbar-rose">
        {characters.map((character) => {
          const active = character.id === characterId;
          const primary = pickPrimaryAsset(assets, character.id, characterId);
          // Resolve the preview image with the documented hierarchy:
          //   1. live primary asset (`local_url`)
          //   2. backend-provided `preview_asset_url`
          //   3. empty state (gradient + initial)
          // `preview_asset_status` of "unavailable" / "broken" / "missing" means
          // the URL exists but should not be trusted; fall through to the
          // empty state instead of rendering a broken <img>.
          const previewUsable = isPreviewUsable(character.preview_asset_status);
          const previewSrc = primary?.local_url ?? (previewUsable ? character.preview_asset_url ?? null : null);
          const isSwitching = switchingId === character.id;
          const otherSwitchInFlight = switchingId !== null && !isSwitching;
          return (
            <div
              key={character.id}
              className={`relative min-w-0 overflow-hidden rounded-2xl border transition min-[520px]:shrink-0 ${
                active
                  ? "border-rose-300/55 shadow-[0_8px_28px_-8px_rgba(255,94,143,0.55)]"
                  : "border-white/10"
              } ${otherSwitchInFlight ? "opacity-60" : ""}`}
              onContextMenu={(event) => {
                event.preventDefault();
                if (switchingId) return;
                setConfirmingDeleteId((prev) => (prev === character.id ? null : character.id));
              }}
            >
              <button
                type="button"
                onClick={() => void handleSwitch(character.id)}
                disabled={Boolean(switchingId)}
                className="flex w-full min-w-0 flex-col items-stretch gap-0 overflow-hidden bg-white/[0.02] text-left transition hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 disabled:cursor-default min-[520px]:w-[110px]"
                title={`Switch to ${character.name}`}
                aria-busy={isSwitching}
              >
                <div className="relative h-28 w-full bg-[rgba(6,8,14,0.55)]">
                  {previewSrc ? (
                    <img
                      src={previewSrc}
                      alt={character.name}
                      className="absolute inset-0 h-full w-full object-cover object-top"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center">
                      <div
                        className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-rose-500/40 to-amber-400/30 text-2xl font-semibold text-white/85"
                        style={{ fontFamily: "Fraunces, serif" }}
                      >
                        {characterInitial(character.name)}
                      </div>
                      <span className="text-[9px] uppercase tracking-[0.2em] text-white/40">no portrait</span>
                    </div>
                  )}
                  {active && !isSwitching && (
                    <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white shadow">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                      live
                    </span>
                  )}
                  {isSwitching && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[rgba(6,8,14,0.72)] backdrop-blur-sm">
                      <div className="typing-dots" aria-hidden>
                        <span />
                        <span />
                        <span />
                      </div>
                      <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-rose-100/85">
                        switching...
                      </span>
                    </div>
                  )}
                </div>
                <div className="min-w-0 overflow-hidden px-2 py-1.5">
                  <div className="truncate text-[12px] font-semibold text-white">{character.name}</div>
                  <div
                    className="min-w-0 truncate text-[9px] uppercase tracking-[0.16em] text-white/45"
                    title={`${character.live2d_model} · ${character.voice}`}
                  >
                    Live2D · {character.voice}
                  </div>
                </div>
              </button>
              {confirmingDeleteId === character.id && !switchingId && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-[rgba(6,8,14,0.92)] p-2 text-center text-[10px] uppercase tracking-[0.18em] text-white">
                  <span>Delete?</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setConfirmingDeleteId(null)}
                      className="rounded-full border border-white/20 bg-white/[0.05] px-2 py-1 text-[9px]"
                    >
                      keep
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(character.id)}
                      className="rounded-full border border-rose-400/45 bg-rose-500/20 px-2 py-1 text-[9px] text-rose-100"
                    >
                      delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => setShowCreator((value) => !value)}
          disabled={Boolean(switchingId)}
          className="grid h-[148px] w-full place-items-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-white/55 transition hover:border-rose-300/40 hover:bg-rose-500/10 hover:text-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 disabled:cursor-default disabled:opacity-50 min-[520px]:w-[110px] min-[520px]:shrink-0"
        >
          <div>
            <div className="text-2xl leading-none">＋</div>
            <div className="mt-1.5 text-[9px]">{showCreator ? "Close" : "New"}</div>
          </div>
        </button>
      </div>

      <p className="text-[10px] uppercase tracking-[0.18em] text-white/40">
        {switchingId ? "Switching characters..." : "Tap to switch. Right-click a card to delete."}
      </p>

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

      {showCreator && (
        <div className="space-y-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100">Create Character</div>
          <input
            value={draft.name}
            onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
            className="lilly-input"
            placeholder="Name"
          />
          <input
            value={draft.tone_blurb}
            onChange={(event) => setDraft((prev) => ({ ...prev, tone_blurb: event.target.value }))}
            className="lilly-input"
            placeholder="Tone blurb"
          />
          <textarea
            rows={3}
            value={draft.seed_identity_text}
            onChange={(event) => setDraft((prev) => ({ ...prev, seed_identity_text: event.target.value }))}
            className="lilly-input resize-none"
            placeholder="Identity / personality seed"
          />
          <input
            value={draft.avatar_prompt}
            onChange={(event) => setDraft((prev) => ({ ...prev, avatar_prompt: event.target.value }))}
            className="lilly-input"
            placeholder="Optional avatar prompt"
          />
          <label className="grid gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100/75">
              Base photo
            </span>
            <select
              value={draft.base_asset_id}
              onChange={(event) => setDraft((prev) => ({ ...prev, base_asset_id: event.target.value }))}
              className="lilly-input !rounded-xl !py-2 !text-sm"
              title="Copy one current photobook image as this new character's primary base portrait."
              aria-label="New character base photo"
            >
              <option value="" className="bg-[var(--ink-800)]">
                No base photo yet
              </option>
              {basePhotoOptions.map((asset) => (
                <option key={asset.id} value={asset.id} className="bg-[var(--ink-800)]">
                  {formatAssetOptionLabel(asset)}
                </option>
              ))}
            </select>
          </label>
          {selectedBasePhoto && (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] p-2">
              <img
                src={selectedBasePhoto.local_url}
                alt={selectedBasePhoto.prompt || "Selected base photo"}
                className="h-14 w-12 shrink-0 rounded-lg object-cover object-top"
                loading="lazy"
                decoding="async"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-white">
                  {selectedBasePhoto.category || "Selected photo"}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-white/52">
                  This will become the new character's primary base image.
                </div>
              </div>
            </div>
          )}
          <select
            value={draft.live2d_model}
            onChange={(event) => setDraft((prev) => ({ ...prev, live2d_model: event.target.value }))}
            className="lilly-input !rounded-xl !py-2 !text-sm"
            title={`New character Live2D model. Current: ${draft.live2d_model}`}
            aria-label="New character Live2D model"
          >
            {live2dModels.map((model) => (
              <option key={model.id} value={model.id} className="bg-[var(--ink-800)]" title={model.id}>
                {formatLive2DModelLabel(model)}
              </option>
            ))}
          </select>
          {createError && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-100">
              {createError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating}
              className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 disabled:opacity-50"
            >
              {creating ? "Creating..." : "Create"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
