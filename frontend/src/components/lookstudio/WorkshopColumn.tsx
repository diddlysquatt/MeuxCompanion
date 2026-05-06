import { useCallback, useMemo, useState } from "react";
import type { AvatarAsset, LillySettings } from "../../types";
import { NSFW_VIBE_CHIPS } from "../../data/lookData";
import {
  EXPRESSION_PACKS,
  EXPRESSION_PACK_BY_ID,
  EXPRESSION_PALETTE,
  type ExpressionPackId,
} from "../../data/expressionPalette";
import {
  IMAGE_PROVIDER_PRESETS,
  type ImageProviderPreset,
  type SelectedLora,
} from "../../data/imageProviders";
import { VibeChipRail } from "./VibeChipRail";
import { ExpressionPackProgress } from "./ExpressionPackProgress";
import type {
  ExpressionGenerationProgress,
  FailedExpressionJob,
} from "./HeroPreviewColumn";

const SFW_VIBE_CHIPS = [
  "soft cinematic light",
  "warm smile",
  "cozy sweater",
  "office blouse",
  "sundress",
  "evening dress",
  "dreamy pastel tones",
  "gentle bokeh",
];

const OUTFIT_SLOT_IDS = ["top", "bottom", "shoes", "extras", "fullbody"] as const;
type OutfitSlotId = (typeof OUTFIT_SLOT_IDS)[number];

const SPICY_CATEGORIES = new Set<string>(["bedroom", "lingerie", "beach"]);
const ASSET_CATEGORIES = ["canonical", "casual", "office", "teasing", "soft", "bedroom", "lingerie", "beach"] as const;

export type WorkshopMode = "new_base" | "edit_selected" | "expression_pack";

interface WorkshopColumnProps {
  nsfwOn: boolean;
  generating: boolean;
  editing: boolean;
  loraSelection: SelectedLora[];
  settings: LillySettings | null;
  selectedAsset: AvatarAsset | null;
  expressionRootAsset: AvatarAsset | null;
  selectedExpressionKey: string;
  selectedExpressionPackId: ExpressionPackId;
  expressionPromptSuffix: string;
  generatingExpression: "idle" | "single" | "single_talk" | "pack";
  expressionProgress: ExpressionGenerationProgress | null;
  failedJobs: FailedExpressionJob[];
  savingAssetMetaId: string | null;
  mode: WorkshopMode;
  onChangeMode: (mode: WorkshopMode) => void;
  onOpenSettings: () => void;
  onQuickSwitchModel: (kind: "base" | "edit", endpoint: string) => void;
  onQuickRemoveLora: (loraId: string) => void;
  onGenerateBase: (
    prompt: string,
    tags: string[],
    slot: OutfitSlotId,
    options: { loras: SelectedLora[]; baseModel: string }
  ) => Promise<void> | void;
  onEditAsset: (
    assetId: string,
    prompt: string,
    tags: string[],
    slot: OutfitSlotId,
    options: { loras: SelectedLora[]; baseModel: string }
  ) => Promise<void> | void;
  onUpdateAssetMeta: (
    assetId: string,
    patch: { hidden?: boolean; is_primary?: boolean; category?: string; slot?: string }
  ) => Promise<void> | void;
  onSelectExpressionPack: (pack: ExpressionPackId) => void;
  onChangeExpressionPromptSuffix: (value: string) => void;
  onGenerateExpression: (options?: { talkVariant?: boolean }) => void;
  onBuildPack: (packId: ExpressionPackId, options?: { includeTalking?: boolean }) => void;
  onBuildFullSet: (options?: { includeTalking?: boolean }) => void;
  onRetryFailedJob: (job: FailedExpressionJob) => void;
  onDismissFailedJobs: () => void;
}

export function WorkshopColumn({
  nsfwOn,
  generating,
  editing,
  loraSelection,
  settings,
  selectedAsset,
  expressionRootAsset,
  selectedExpressionKey,
  selectedExpressionPackId,
  expressionPromptSuffix,
  generatingExpression,
  expressionProgress,
  failedJobs,
  savingAssetMetaId,
  mode,
  onChangeMode,
  onOpenSettings,
  onQuickSwitchModel,
  onQuickRemoveLora,
  onGenerateBase,
  onEditAsset,
  onUpdateAssetMeta,
  onSelectExpressionPack,
  onChangeExpressionPromptSuffix,
  onGenerateExpression,
  onBuildPack,
  onBuildFullSet,
  onRetryFailedJob,
  onDismissFailedJobs,
}: WorkshopColumnProps) {
  // ---- Local form state per mode (kept here so mode switches don't lose drafts) ----
  const [generatePrompt, setGeneratePrompt] = useState(
    "Lilly's canonical portrait: elegant, warm, confident, soft cinematic light, neutral expression, bust-length framing."
  );
  const [generateTags, setGenerateTags] = useState("default, portrait, canonical");
  const [generateSlot, setGenerateSlot] = useState<OutfitSlotId>("fullbody");
  const [showGenerateAdvanced, setShowGenerateAdvanced] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editSlot, setEditSlot] = useState<OutfitSlotId>("fullbody");
  const [showEditAdvanced, setShowEditAdvanced] = useState(false);
  const [includeTalking, setIncludeTalking] = useState(true);
  const [selectedVibeChips, setSelectedVibeChips] = useState<Set<string>>(new Set());

  const findPresetByEndpoint = useCallback(
    (endpoint: string | undefined, kind: "base" | "edit"): ImageProviderPreset => {
      const match = IMAGE_PROVIDER_PRESETS.find(
        (preset) => preset.endpoint === endpoint && preset.recommendedFor.includes(kind)
      );
      if (match) return match;
      return (
        IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === endpoint) ??
        IMAGE_PROVIDER_PRESETS.find((preset) => preset.recommendedFor.includes(kind)) ??
        IMAGE_PROVIDER_PRESETS[0]
      );
    },
    []
  );

  const activeBaseEndpoint = nsfwOn
    ? settings?.avatar?.nsfw_default_model || "fal-ai/flux-lora"
    : settings?.avatar?.default_model || "fal-ai/ideogram/character";
  const activeEditEndpoint = nsfwOn
    ? settings?.avatar?.nsfw_edit_model || "fal-ai/flux-pro/kontext"
    : settings?.avatar?.edit_model || "fal-ai/flux-pro/kontext";
  const activeBasePreset = findPresetByEndpoint(activeBaseEndpoint, "base");
  const activeEditPreset = findPresetByEndpoint(activeEditEndpoint, "edit");
  const baseAcceptsLoras = activeBasePreset.acceptsLoras || activeBaseEndpoint.toLowerCase().includes("lora");
  const editAcceptsLoras = activeEditPreset.acceptsLoras || activeEditEndpoint.toLowerCase().includes("lora");
  const effectiveBaseLoras = useMemo(
    () => (baseAcceptsLoras ? loraSelection : []),
    [baseAcceptsLoras, loraSelection]
  );
  const effectiveEditLoras = useMemo(
    () => (editAcceptsLoras ? loraSelection : []),
    [editAcceptsLoras, loraSelection]
  );

  const toggleVibeChip = useCallback((chip: string) => {
    setSelectedVibeChips((prev) => {
      const next = new Set(prev);
      if (next.has(chip)) next.delete(chip);
      else next.add(chip);
      return next;
    });
    setGeneratePrompt((prev) => (prev.trim().endsWith(",") ? `${prev} ${chip}` : `${prev.replace(/\s*$/, "")}, ${chip}`));
  }, []);

  const handleGenerate = useCallback(() => {
    void onGenerateBase(
      generatePrompt,
      generateTags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      generateSlot,
      { loras: effectiveBaseLoras, baseModel: activeBaseEndpoint }
    );
  }, [activeBaseEndpoint, effectiveBaseLoras, generatePrompt, generateSlot, generateTags, onGenerateBase]);

  const handleEdit = useCallback(() => {
    if (!selectedAsset) return;
    const promptText = editPrompt.trim() || selectedAsset.prompt;
    const tagsArr = editTags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    void onEditAsset(selectedAsset.id, promptText, tagsArr, editSlot, {
      loras: effectiveEditLoras,
      baseModel: activeEditEndpoint,
    });
  }, [activeEditEndpoint, editPrompt, editSlot, editTags, effectiveEditLoras, onEditAsset, selectedAsset]);

  const activePack = EXPRESSION_PACK_BY_ID.get(selectedExpressionPackId) ?? EXPRESSION_PACKS[0];
  const expressionLabel =
    EXPRESSION_PALETTE.find((expression) => expression.id === selectedExpressionKey)?.label ??
    selectedExpressionKey.replace(/_/g, " ");
  const busy = generatingExpression !== "idle";

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
      {/* Mode tabs */}
      <div className="rounded-full border border-white/10 bg-white/[0.03] p-1">
        <div className="flex">
          {(
            [
              { id: "new_base", label: "New Base" },
              { id: "edit_selected", label: "Edit Selected" },
              { id: "expression_pack", label: "Expressions" },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeMode(tab.id)}
                className={`flex-1 rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                  active
                    ? "bg-gradient-to-br from-rose-500/85 to-amber-400/85 text-white shadow-[0_4px_14px_-4px_rgba(255,94,143,0.6)]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline model + LoRA picker — always visible so the user knows exactly
          which endpoint and adapters are about to be used and can swap without
          opening Settings. */}
      <section className="rounded-2xl border border-white/8 bg-white/[0.015] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.22em] text-white/55">
          <span>Active Models</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[9px] font-semibold tracking-[0.22em] text-white/65 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            title="Open Settings to manage providers + LoRAs"
          >
            Manage
          </button>
        </div>
        <InlineModelRow
          label="Base"
          highlight={mode === "new_base"}
          value={activeBaseEndpoint}
          kind="base"
          tones={nsfwOn ? ["nsfw", "either"] : ["sfw", "either"]}
          acceptsLoras={baseAcceptsLoras}
          onChange={(endpoint) => onQuickSwitchModel("base", endpoint)}
        />
        <InlineModelRow
          label="Edit"
          highlight={mode === "edit_selected" || mode === "expression_pack"}
          value={activeEditEndpoint}
          kind="edit"
          tones={nsfwOn ? ["nsfw", "either"] : ["sfw", "either"]}
          acceptsLoras={editAcceptsLoras}
          onChange={(endpoint) => onQuickSwitchModel("edit", endpoint)}
        />
        <div>
          <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.22em] text-white/45">
            <span>LoRA Stack</span>
            <span>
              {loraSelection.length} stacked
              {!baseAcceptsLoras && !editAcceptsLoras && loraSelection.length > 0 && (
                <span className="ml-1 text-amber-200">· model ignores</span>
              )}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {loraSelection.length === 0 ? (
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-full border border-dashed border-white/15 bg-white/[0.02] px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-white/55 transition hover:text-white"
              >
                + Add LoRA
              </button>
            ) : (
              <>
                {loraSelection.map((lora) => (
                  <span
                    key={lora.id}
                    className="inline-flex items-center gap-1 rounded-full border border-rose-300/35 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100"
                    title={`${lora.path} · scale ${lora.scale.toFixed(2)}`}
                  >
                    {lora.label}
                    <span className="text-rose-100/70">·{lora.scale.toFixed(2)}</span>
                    <button
                      type="button"
                      onClick={() => onQuickRemoveLora(lora.id)}
                      className="ml-0.5 -mr-0.5 grid h-4 w-4 place-items-center rounded-full bg-rose-400/30 text-[10px] leading-none text-rose-50 hover:bg-rose-400/50"
                      aria-label={`Remove LoRA ${lora.label}`}
                      title="Remove from stack"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="rounded-full border border-dashed border-white/15 bg-white/[0.02] px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-white/55 transition hover:text-white"
                  title="Add another LoRA from the seed library or paste a custom URL"
                >
                  +
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ---- NEW BASE TAB ---- */}
      {mode === "new_base" && (
        <section className="lilly-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="section-label">New Base Portrait</div>
            {nsfwOn && (
              <span className="rounded-full border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-rose-100">
                NSFW
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-white/55">
            Generates a brand-new look from scratch. Use this when you want a completely different outfit, mood, or framing.
          </p>
          <textarea
            rows={4}
            value={generatePrompt}
            onChange={(event) => setGeneratePrompt(event.target.value)}
            className="lilly-input resize-none"
          />
          <VibeChipRail
            label="Mood"
            chips={SFW_VIBE_CHIPS}
            selected={selectedVibeChips}
            onToggle={toggleVibeChip}
          />
          {nsfwOn && (
            <VibeChipRail
              label="Dress + After Dark"
              chips={NSFW_VIBE_CHIPS}
              selected={selectedVibeChips}
              onToggle={toggleVibeChip}
              tone="nsfw"
            />
          )}
          <input
            value={generateTags}
            onChange={(event) => setGenerateTags(event.target.value)}
            className="lilly-input"
            placeholder="default, portrait, canonical"
          />
          <details
            open={showGenerateAdvanced}
            onToggle={(event) => setShowGenerateAdvanced((event.target as HTMLDetailsElement).open)}
            className="rounded-xl border border-white/8 bg-white/[0.015] [&_summary]:cursor-pointer"
          >
            <summary className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 hover:text-white">
              Show advanced
            </summary>
            <div className="space-y-1.5 px-3 pb-3">
              <label className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Slot label</label>
              <select
                value={generateSlot}
                onChange={(event) => setGenerateSlot(event.target.value as OutfitSlotId)}
                className="lilly-input !rounded-xl !py-2 !text-sm"
                title="Internal slot label used when this asset is part of a multi-piece outfit"
              >
                {OUTFIT_SLOT_IDS.map((slot) => (
                  <option key={slot} value={slot} className="bg-[var(--ink-800)]">
                    {slot}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-white/45">
                Most looks are <code className="rounded bg-white/5 px-1 py-0.5">fullbody</code>. Only change this when you're stitching a multi-piece outfit.
              </p>
            </div>
          </details>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="lilly-btn lilly-btn-primary w-full"
          >
            {generating ? "Generating..." : "Generate New Look"}
          </button>
        </section>
      )}

      {/* ---- EDIT SELECTED TAB ---- */}
      {mode === "edit_selected" && (
        <section className="lilly-card space-y-3">
          <div className="section-label">Edit Selected Look</div>
          {!selectedAsset ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-6 text-center text-[12px] text-white/55">
              Pick a look from the Library on the left to remix it.
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.02] p-2.5">
                <img src={selectedAsset.local_url} alt={selectedAsset.prompt} className="h-16 w-14 shrink-0 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">{selectedAsset.category ?? "look"}</div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-white/55">{selectedAsset.prompt}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
                  <div className="px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
                    Before
                  </div>
                  <img src={selectedAsset.local_url} alt="Source look before edit" className="aspect-[4/5] w-full object-cover object-top" />
                </div>
                <div className="overflow-hidden rounded-2xl border border-dashed border-rose-300/25 bg-rose-500/[0.04]">
                  <div className="px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-rose-100/70">
                    After
                  </div>
                  <div className="grid aspect-[4/5] place-items-center px-3 text-center text-[11px] leading-relaxed text-white/50">
                    {editing ? "Generating the edited variant..." : "The new variant appears in the library and hero preview after generation."}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={savingAssetMetaId === selectedAsset.id || selectedAsset.is_primary}
                  onClick={() => void onUpdateAssetMeta(selectedAsset.id, { is_primary: true })}
                  className={`rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition disabled:opacity-50 ${
                    selectedAsset.is_primary
                      ? "bg-rose-500/25 text-rose-100"
                      : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                  }`}
                >
                  {selectedAsset.is_primary ? "Primary" : "Set Primary"}
                </button>
                <button
                  type="button"
                  disabled={savingAssetMetaId === selectedAsset.id}
                  onClick={() => void onUpdateAssetMeta(selectedAsset.id, { hidden: !selectedAsset.hidden })}
                  className="rounded-full border border-white/10 bg-white/[0.02] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/70 transition hover:text-white disabled:opacity-50"
                >
                  {selectedAsset.hidden ? "Restore" : "Hide"}
                </button>
              </div>
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Wardrobe Category</div>
                <div className="flex flex-wrap gap-1.5">
                  {ASSET_CATEGORIES.map((category) => {
                    const spicy = SPICY_CATEGORIES.has(category);
                    const active = selectedAsset.category === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        disabled={savingAssetMetaId === selectedAsset.id}
                        onClick={() => void onUpdateAssetMeta(selectedAsset.id, { category })}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                          active
                            ? spicy
                              ? "bg-gradient-to-r from-rose-600 to-rose-400 text-white shadow-[0_4px_14px_-4px_rgba(255,10,100,0.7)]"
                              : "bg-gradient-to-r from-rose-500 to-amber-400 text-white shadow-[0_4px_14px_-4px_rgba(255,94,143,0.6)]"
                            : "border border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                        title={spicy ? "18+ category" : undefined}
                      >
                        {spicy && (
                          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white/85" : "bg-rose-400/85"}`} />
                        )}
                        {category}
                      </button>
                    );
                  })}
                </div>
              </div>
              <textarea
                rows={3}
                value={editPrompt}
                onChange={(event) => setEditPrompt(event.target.value)}
                className="lilly-input resize-none"
                placeholder={selectedAsset.prompt}
              />
              <input
                value={editTags}
                onChange={(event) => setEditTags(event.target.value)}
                className="lilly-input"
                placeholder="office, teasing"
              />
              <details
                open={showEditAdvanced}
                onToggle={(event) => setShowEditAdvanced((event.target as HTMLDetailsElement).open)}
                className="rounded-xl border border-white/8 bg-white/[0.015] [&_summary]:cursor-pointer"
              >
                <summary className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 hover:text-white">
                  Show advanced
                </summary>
                <div className="space-y-1.5 px-3 pb-3">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Slot label</label>
                  <select
                    value={editSlot}
                    onChange={(event) => setEditSlot(event.target.value as OutfitSlotId)}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                  >
                    {OUTFIT_SLOT_IDS.map((slot) => (
                      <option key={slot} value={slot} className="bg-[var(--ink-800)]">
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </details>
              <button
                type="button"
                disabled={editing}
                onClick={handleEdit}
                className="lilly-btn lilly-btn-primary w-full"
              >
                {editing ? "Creating Variant..." : "Create Variant"}
              </button>
            </>
          )}
        </section>
      )}

      {/* ---- EXPRESSION PACK TAB ---- */}
      {mode === "expression_pack" && (
        <section className="lilly-card space-y-3">
          <div className="section-label">Expression Pack</div>
          <p className="text-[11px] leading-relaxed text-white/55">
            Generate identity-preserving face + talking variants from the active hero portrait. Use this once a base look is dialed in.
          </p>

          {!expressionRootAsset && (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-4 text-center text-[12px] text-white/55">
              Select a base portrait in the Library to enable pack generation.
            </div>
          )}

          <label className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.22em] text-white/45">
            <span>Pack</span>
            <select
              value={selectedExpressionPackId}
              onChange={(event) => onSelectExpressionPack(event.target.value as ExpressionPackId)}
              className="lilly-input !w-auto !flex-1 !rounded-xl !py-1.5 !text-xs"
            >
              {EXPRESSION_PACKS.map((pack) => (
                <option key={pack.id} value={pack.id} className="bg-[var(--ink-800)]">
                  {pack.label}
                </option>
              ))}
            </select>
          </label>
          <p className="text-[11px] leading-relaxed text-white/55">{activePack.blurb}</p>

          <input
            value={expressionPromptSuffix}
            onChange={(event) => onChangeExpressionPromptSuffix(event.target.value)}
            className="lilly-input"
            placeholder={activePack.promptSuffix}
          />

          <label className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/70">
            <span>Include talking variants</span>
            <input
              type="checkbox"
              checked={includeTalking}
              onChange={(event) => setIncludeTalking(event.target.checked)}
              className="h-4 w-4 cursor-pointer accent-rose-400"
              aria-label="Include talking variants when building the pack"
            />
          </label>

          {expressionProgress && (
            <ExpressionPackProgress
              label={expressionProgress.label}
              completed={expressionProgress.completed}
              total={expressionProgress.total}
              current={expressionProgress.current}
              failed={expressionProgress.failed}
            />
          )}

          {failedJobs.length > 0 && (
            <div className="rounded-2xl border border-rose-400/40 bg-rose-500/10 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100">
                  Failed jobs · {failedJobs.length}
                </div>
                <button
                  type="button"
                  onClick={onDismissFailedJobs}
                  className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/70 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
              <ul className="mt-2 space-y-1.5">
                {failedJobs.map((job, index) => {
                  const readable =
                    EXPRESSION_PALETTE.find((expression) => expression.id === job.expressionKey)?.label ??
                    job.expressionKey.replace(/_/g, " ");
                  return (
                    <li
                      key={`${job.expressionKey}-${job.talkVariant ? "talk" : "face"}-${index}`}
                      className="flex items-start justify-between gap-2 rounded-xl border border-white/5 bg-[rgba(6,8,14,0.45)] px-2.5 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-white">
                          {job.talkVariant ? "Talking" : "Face"} · {readable}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-white/55" title={job.detail}>
                          {job.detail}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRetryFailedJob(job)}
                        className="shrink-0 rounded-full border border-amber-300/40 bg-amber-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100 transition hover:bg-amber-400/20 disabled:opacity-40"
                      >
                        Retry
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Single-expression action (uses the chip-strip selection from the hero column) */}
          <div className="rounded-2xl border border-white/8 bg-white/[0.015] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
              Just this expression
            </div>
            <div className="mt-1 text-[11px] text-white/65">
              Currently picked: <span className="font-semibold text-white">{expressionLabel}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!expressionRootAsset || busy}
                onClick={() => onGenerateExpression({ talkVariant: false })}
                className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
              >
                {generatingExpression === "single" ? "Generating..." : "Face"}
              </button>
              <button
                type="button"
                disabled={!expressionRootAsset || busy}
                onClick={() => onGenerateExpression({ talkVariant: true })}
                className="rounded-xl border border-fuchsia-400/35 bg-fuchsia-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300/60"
              >
                {generatingExpression === "single_talk" ? "Generating..." : "Talking"}
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={!expressionRootAsset || busy}
            onClick={() => onBuildPack(selectedExpressionPackId, { includeTalking })}
            className="w-full rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-50 transition hover:bg-amber-400/18 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            title={includeTalking ? "Builds face + talking variants" : "Builds face variants only (talking disabled above)"}
          >
            {generatingExpression === "pack"
              ? "Building Pack..."
              : `Build ${activePack.label} Pack${includeTalking ? " + Talking" : ""}`}
          </button>

          <button
            type="button"
            disabled={!expressionRootAsset || busy}
            onClick={() => onBuildFullSet({ includeTalking })}
            className="lilly-btn lilly-btn-primary w-full"
          >
            {generatingExpression === "pack"
              ? "Building Full Set..."
              : `Build Full ${EXPRESSION_PALETTE.length}${includeTalking ? " + Talking" : ""}`}
          </button>
        </section>
      )}
    </div>
  );
}

interface InlineModelRowProps {
  label: string;
  highlight: boolean;
  value: string;
  kind: "base" | "edit";
  tones: ImageProviderPreset["tone"][];
  acceptsLoras: boolean;
  onChange: (endpoint: string) => void;
}

function InlineModelRow({ label, highlight, value, kind, tones, acceptsLoras, onChange }: InlineModelRowProps) {
  const options = IMAGE_PROVIDER_PRESETS.filter(
    (preset) => preset.recommendedFor.includes(kind) && tones.includes(preset.tone)
  );
  const active = IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === value);
  const customValue = value && !active ? value : "";
  return (
    <div
      className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${
        highlight ? "border-rose-300/40 bg-rose-500/8" : "border-white/10 bg-white/[0.02]"
      }`}
    >
      <span
        className={`w-10 shrink-0 text-[9px] font-semibold uppercase tracking-[0.22em] ${
          highlight ? "text-rose-100/85" : "text-white/55"
        }`}
      >
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="lilly-input min-w-0 flex-1 !rounded-lg !py-1 !text-[11px]"
        title={active?.blurb ?? value}
      >
        {customValue && (
          <option value={customValue} className="bg-[var(--ink-800)]">
            Custom · {customValue}
          </option>
        )}
        {options.map((preset) => (
          <option key={preset.id} value={preset.endpoint} className="bg-[var(--ink-800)]">
            {preset.label}
          </option>
        ))}
      </select>
      <span
        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.18em] ${
          acceptsLoras ? "bg-rose-500/15 text-rose-100" : "bg-white/5 text-white/45"
        }`}
        title={acceptsLoras ? "This endpoint accepts the LoRA stack below." : "This endpoint ignores LoRAs."}
      >
        LoRA
      </span>
    </div>
  );
}

export { OUTFIT_SLOT_IDS };
export type { OutfitSlotId };
