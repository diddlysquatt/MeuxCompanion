import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { AvatarAsset, Character, ModelInfo, ShadowMemoryProfile } from "../../types";
import { BaseImagePicker } from "./BaseImagePicker";
import { CharacterCard } from "./CharacterCard";
import { CharacterDetailPreview } from "./CharacterDetailPreview";
import { CharacterDossierEditor } from "./CharacterDossierEditor";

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

  const filteredCharacters = characters;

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
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
              <div>
                <div className="section-label">Character Library</div>
                <h2 className="mt-1 text-2xl font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
                  Character Library
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate((value) => !value)}
                  className="lilly-btn lilly-btn-primary !text-[11px]"
                >
                  {showCreate ? "Close Create" : "Create"}
                </button>
                <button type="button" disabled className="lilly-btn lilly-btn-ghost !text-[10px] opacity-40">
                  Import
                </button>
                <button type="button" disabled className="lilly-btn lilly-btn-ghost !text-[10px] opacity-40">
                  Export All
                </button>
                <button type="button" onClick={onClose} className="lilly-btn lilly-btn-ghost !text-[10px]">
                  Return to Chat
                </button>
              </div>
            </header>

            <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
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
                  <div className="flex items-center justify-between gap-3">
                    <div className="section-label">All Characters</div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-white/40">
                      Assets {assetLoadState}
                    </div>
                  </div>
                  <div className="min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
                    <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                      {filteredCharacters.map((character) => (
                        <CharacterCard
                          key={character.id}
                          character={character}
                          active={character.id === characterId}
                          selected={character.id === selectedCharacter?.id}
                          assets={assetsByCharacter[character.id] ?? []}
                          onClick={() => setSelectedId(character.id)}
                        />
                      ))}
                    </div>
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
