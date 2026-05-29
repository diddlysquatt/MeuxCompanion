import { useCallback, useEffect, useMemo, useState } from "react";
import type { AvatarAsset, LillySettings, PirateJobNotice, ResolvedGenerationRoute, RunPodEndpointHealth, RunPodJobNotice } from "../../types";
import { NSFW_VIBE_CHIPS } from "../../data/lookData";
import {
  EXPRESSION_PACKS,
  EXPRESSION_PACK_BY_ID,
  EXPRESSION_PALETTE,
  type ExpressionPackId,
} from "../../data/expressionPalette";
import {
  IMAGE_PROVIDER_PRESETS,
  isRunPodEndpoint,
  isPirateEndpoint,
  runPodEndpointForWorkflow,
  runPodWorkflowIdFromEndpoint,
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
type RunPodWorkflow = NonNullable<LillySettings["runpod"]>["workflows"][string];

const SPICY_CATEGORIES = new Set<string>(["bedroom", "lingerie", "beach"]);
const ASSET_CATEGORIES = ["canonical", "casual", "office", "teasing", "soft", "bedroom", "lingerie", "beach"] as const;

export type WorkshopMode = "new_base" | "edit_selected" | "expression_pack";

function workflowCheckpointName(workflow: RunPodWorkflow) {
  const storagePath = String(workflow.storage_path || "").trim();
  const storageFile = storagePath.split(/[\\/]/).pop() || "";
  if (/\.(safetensors|ckpt|pt)$/i.test(storageFile)) return storageFile;
  const family = String(workflow.model_family || "").toLowerCase();
  if (family === "sdxl") return "sd_xl_base_1.0.safetensors";
  if (family === "flux") return "flux1-dev-fp8.safetensors";
  return "";
}

function workflowInstalledOnEndpoint(workflow: RunPodWorkflow, installedCheckpoints: string[] | undefined) {
  const installed = new Set((installedCheckpoints ?? []).map((item) => String(item).trim()).filter(Boolean));
  if (installed.size === 0) return true;
  const checkpointName = workflowCheckpointName(workflow);
  return Boolean(checkpointName && installed.has(checkpointName));
}

function defaultGeneratePrompt(characterName: string) {
  const name = characterName.trim() || "This character";
  return `${name}'s canonical portrait: elegant, warm, confident, soft cinematic light, neutral expression, bust-length framing.`;
}

interface WorkshopColumnProps {
  characterName: string;
  nsfwOn: boolean;
  generating: boolean;
  editing: boolean;
  loraSelection: SelectedLora[];
  settings: LillySettings | null;
  resolvedRoute: ResolvedGenerationRoute | null;
  routeLoading: boolean;
  routeError: string | null;
  runPodJobs: RunPodJobNotice[];
  runPodHealth: RunPodEndpointHealth | null;
  pirateJobs: PirateJobNotice[];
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
  onRefreshRunPodJob: (jobId: string) => Promise<void>;
  onImportRunPodJob: (job: RunPodJobNotice) => Promise<void>;
  onPurgeRunPodQueue: () => Promise<void>;
  onRefreshPirateJob: (jobId: string) => Promise<void>;
  onSendPirateJob: (jobId: string) => Promise<void>;
  onImportPirateJob: (job: PirateJobNotice) => Promise<void>;
  onRetryFailedJob: (job: FailedExpressionJob) => void;
  onDismissFailedJobs: () => void;
}

export function WorkshopColumn({
  characterName,
  nsfwOn,
  generating,
  editing,
  loraSelection,
  settings,
  resolvedRoute,
  routeLoading,
  routeError,
  runPodJobs,
  runPodHealth,
  pirateJobs,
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
  onRefreshRunPodJob,
  onImportRunPodJob,
  onPurgeRunPodQueue,
  onRefreshPirateJob,
  onSendPirateJob,
  onImportPirateJob,
  onRetryFailedJob,
  onDismissFailedJobs,
}: WorkshopColumnProps) {
  // ---- Local form state per mode (kept here so mode switches don't lose drafts) ----
  const characterDefaultPrompt = useMemo(() => defaultGeneratePrompt(characterName), [characterName]);
  const [generatePrompt, setGeneratePrompt] = useState(characterDefaultPrompt);
  const [generateTags, setGenerateTags] = useState("default, portrait, canonical");
  const [generateSlot, setGenerateSlot] = useState<OutfitSlotId>("fullbody");
  const [showGenerateAdvanced, setShowGenerateAdvanced] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editSlot, setEditSlot] = useState<OutfitSlotId>("fullbody");
  const [showEditAdvanced, setShowEditAdvanced] = useState(false);
  const [includeTalking, setIncludeTalking] = useState(true);
  const [selectedVibeChips, setSelectedVibeChips] = useState<Set<string>>(new Set());

  useEffect(() => {
    setGeneratePrompt((prev) => {
      const previousDefaultPattern = /^[^:]+ canonical portrait: elegant, warm, confident, soft cinematic light, neutral expression, bust-length framing\.$/i;
      if (prev.includes("Lilly's canonical portrait") || previousDefaultPattern.test(prev.trim())) {
        return characterDefaultPrompt;
      }
      return prev;
    });
  }, [characterDefaultPrompt]);

  const runpodWorkflows = settings?.runpod?.workflows ?? {};
  const installedRunpodCheckpoints = settings?.runpod?.installed_checkpoints ?? [];
  const runpodWorkflowList = useMemo(
    () =>
      Object.entries(runpodWorkflows)
        .map(([workflowId, workflow]) => ({
          ...workflow,
          id: workflow.id || workflowId,
          engine: workflow.engine || "comfyui",
        }))
        .filter((workflow) => workflow && workflow.id && workflow.engine === "comfyui")
        .filter((workflow) => workflowInstalledOnEndpoint(workflow, installedRunpodCheckpoints)),
    [installedRunpodCheckpoints, runpodWorkflows]
  );

  const workflowRecommendedForKind = useCallback((workflow: RunPodWorkflow, kind: "base" | "edit") => {
    const recommended = new Set((workflow.recommended_for ?? []).map((item) => String(item).toLowerCase()));
    if (kind === "edit") {
      return (
        workflow.supports_image_reference ||
        ["edit", "repair", "cleanup", "expression_pack", "face_variants", "talking_pack", "mouth_frames"].some((tag) =>
          recommended.has(tag)
        )
      );
    }
    return (
      ["portrait", "new_base", "draft", "adult_private", "scene", "wardrobe", "lora_experiment", "anime"].some((tag) =>
        recommended.has(tag)
      ) || !recommended.has("edit")
    );
  }, []);

  const runpodPresetForEndpoint = useCallback(
    (endpoint: string | undefined, kind: "base" | "edit"): ImageProviderPreset | null => {
      const workflowId = runPodWorkflowIdFromEndpoint(endpoint);
      const workflow = workflowId ? runpodWorkflows[workflowId] : null;
      if (!workflow || !workflowRecommendedForKind(workflow, kind) || !workflowInstalledOnEndpoint(workflow, installedRunpodCheckpoints)) return null;
      return {
        id: `runpod_${workflowId}`,
        label: `RunPod · ${workflow.label}`,
        endpoint: runPodEndpointForWorkflow(workflowId),
        tone: workflow.adult_private_capable ? "nsfw" : "either",
        acceptsLoras: Boolean(workflow.supports_loras),
        blurb: workflow.purpose || workflow.identity_strategy || "RunPod ComfyUI workflow.",
        recommendedFor: [kind],
      };
    },
    [installedRunpodCheckpoints, runpodWorkflows, workflowRecommendedForKind]
  );

  const findPresetByEndpoint = useCallback(
    (endpoint: string | undefined, kind: "base" | "edit"): ImageProviderPreset => {
      const runpodPreset = runpodPresetForEndpoint(endpoint, kind);
      if (runpodPreset) return runpodPreset;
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
    [runpodPresetForEndpoint]
  );

  const activeBaseEndpoint = nsfwOn
    ? settings?.avatar?.nsfw_default_model || "fal-ai/flux-lora"
    : settings?.avatar?.default_model || "fal-ai/ideogram/character";
  const activeEditEndpoint = nsfwOn
    ? settings?.avatar?.nsfw_edit_model || "fal-ai/flux-pro/kontext"
    : settings?.avatar?.edit_model || "fal-ai/flux-pro/kontext";
  const activeBasePreset = findPresetByEndpoint(activeBaseEndpoint, "base");
  const activeEditPreset = findPresetByEndpoint(activeEditEndpoint, "edit");
  const baseAcceptsLoras =
    activeBasePreset.acceptsLoras || activeBaseEndpoint.toLowerCase().includes("lora") || isRunPodEndpoint(activeBaseEndpoint);
  const editAcceptsLoras =
    activeEditPreset.acceptsLoras || activeEditEndpoint.toLowerCase().includes("lora") || isRunPodEndpoint(activeEditEndpoint);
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
  const currentModelEndpoint = mode === "new_base" ? activeBaseEndpoint : activeEditEndpoint;
  const currentModelPreset = mode === "new_base" ? activeBasePreset : activeEditPreset;
  const currentAcceptsLoras = mode === "new_base" ? baseAcceptsLoras : editAcceptsLoras;
  const currentLoraCount = resolvedRoute?.loras_sent.length ?? (mode === "new_base" ? effectiveBaseLoras.length : effectiveEditLoras.length);
  const ignoredLoraCount = resolvedRoute?.loras_ignored.length ?? Math.max(0, loraSelection.length - currentLoraCount);
  const routeBlockingWarnings = resolvedRoute?.warnings.filter((warning) =>
    ["missing_provider_key", "unsupported_provider", "missing_reference_image", "reference_image_broken", "reference_image_hidden"].includes(warning)
  ) ?? [];
  const generateDisabledReason = generating
    ? "Generation is already running."
    : routeLoading
      ? "Waiting for route summary."
      : resolvedRoute && routeBlockingWarnings.length > 0
        ? "Resolve the route warning before generating."
    : generatePrompt.trim().length < 3
      ? "Write a prompt before generating."
      : "";
  const editDisabledReason = !selectedAsset
    ? "Pick a source look from the Library first."
    : editing
      ? "Edit is already running."
      : routeLoading
        ? "Waiting for route summary."
        : resolvedRoute && routeBlockingWarnings.length > 0
          ? "Resolve the route warning before editing."
      : "";
  const expressionDisabledReason = !expressionRootAsset
    ? "Pick a base portrait from the Library first."
    : busy
      ? "Expression generation is already running."
      : "";
  const activeProviderName = isRunPodEndpoint(currentModelEndpoint)
      ? "RunPod"
      : isPirateEndpoint(currentModelEndpoint)
        ? "Pirate"
      : currentModelEndpoint.startsWith("fal-ai/")
      ? "FAL"
      : currentModelEndpoint.startsWith("openai/")
        ? "FAL/OpenAI"
      : "Custom";
  const inputSourceLabel =
    mode === "new_base"
      ? "Prompt only"
      : mode === "edit_selected"
        ? selectedAsset
          ? "Selected source"
          : "Missing source"
        : expressionRootAsset
          ? "Hero portrait"
          : "Missing hero";
  const inputSourceDetail =
    mode === "new_base"
      ? "The next button starts from the prompt, not the selected image."
      : mode === "edit_selected"
        ? selectedAsset
          ? `${selectedAsset.category ?? "Selected look"} is the image reference; the original stays untouched.`
          : "Pick a Library look before remixing."
        : expressionRootAsset
          ? `${expressionRootAsset.category ?? "Active hero"} is the expression root for face and talking variants.`
          : "Pick a base portrait before building face and talking variants.";
  const inputSourceTone =
    inputSourceLabel.startsWith("Missing")
      ? "border-amber-300/30 bg-amber-400/10 text-amber-50/85"
      : mode === "new_base"
        ? "border-rose-300/25 bg-rose-500/[0.07] text-rose-50/85"
        : mode === "edit_selected"
          ? "border-fuchsia-300/25 bg-fuchsia-500/[0.07] text-fuchsia-50/85"
          : "border-amber-300/25 bg-amber-400/[0.08] text-amber-50/85";
  const activity =
    generating
      ? {
          title: "Generating new look from scratch",
          detail: `${activeBasePreset.label} · ${effectiveBaseLoras.length} LoRA${effectiveBaseLoras.length === 1 ? "" : "s"}`,
          tone: "rose" as const,
        }
      : editing
        ? {
            title: "Creating edited variant",
            detail: `${activeEditPreset.label} · source image preserved`,
            tone: "fuchsia" as const,
          }
        : busy
          ? {
              title: expressionProgress
                ? `${expressionProgress.label}: ${expressionProgress.current}`
                : "Building expression variants",
              detail: expressionProgress
                ? `${expressionProgress.completed}/${expressionProgress.total} complete${
                    expressionProgress.failed ? ` · ${expressionProgress.failed} failed` : ""
                  }`
                : `${activeEditPreset.label} · expression pack`,
              tone: "amber" as const,
            }
          : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
      {/* Mode tabs */}
      <div className="rounded-full border border-white/10 bg-white/[0.03] p-1">
        <div className="flex">
          {(
            [
              { id: "new_base", label: "1 · New Look" },
              { id: "edit_selected", label: "2 · Remix" },
              { id: "expression_pack", label: "3 · Face/Talk" },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeMode(tab.id)}
                title={`Switch Workshop to ${tab.label.replace(/^\d · /, "")}.`}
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

      {activity && (
        <GenerationActivityCard
          title={activity.title}
          detail={activity.detail}
          tone={activity.tone}
          completed={expressionProgress?.completed}
          total={expressionProgress?.total}
        />
      )}

      {nsfwOn && !isRunPodEndpoint(currentModelEndpoint) && (
        <section className="rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-[11px] leading-relaxed text-amber-50/78">
          {activeProviderName} is selected for this job. FAL and upstream models may still refuse NSFW prompts even when Adult Mode is on; switch this job to RunPod for the controlled private lane.
        </section>
      )}

      {isRunPodEndpoint(currentModelEndpoint) && (
        <section className="rounded-2xl border border-cyan-300/25 bg-cyan-400/10 p-3 text-[11px] leading-relaxed text-cyan-50/78">
          RunPod ComfyUI is selected for this job. Outputs are queued to RunPod Results first; the route summary below shows the workflow, endpoint, LoRA handling, and volume-backed setup state.
        </section>
      )}

      {/* Inline model + LoRA picker — scoped to the current operation so the user
          sees exactly what this button will use. Full provider config stays in Settings. */}
      <section className="rounded-2xl border border-white/8 bg-white/[0.015] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.22em] text-white/55">
          <span>Generation Setup</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-6 items-center rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[9px] font-semibold tracking-[0.22em] text-white/65 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            aria-label="Open Look Studio provider and LoRA settings"
            title="Open Settings to manage provider endpoints, API keys, and the LoRA stack."
          >
            Manage
          </button>
        </div>
        <div className={`rounded-xl border px-2.5 py-2 ${inputSourceTone}`}>
          <div className="text-[9px] font-semibold uppercase tracking-[0.22em] opacity-65">Input source</div>
          <div className="mt-0.5 text-[12px] font-semibold text-white">{inputSourceLabel}</div>
          <div className="mt-0.5 text-[10px] leading-relaxed opacity-75">{inputSourceDetail}</div>
        </div>
        <NextJobWillSendCard
          route={resolvedRoute}
          loading={routeLoading}
          error={routeError}
          runPodHealth={runPodHealth}
          fallbackProviderLabel={activeProviderName}
          fallbackEndpoint={currentModelEndpoint}
          fallbackInputSource={inputSourceLabel}
          fallbackAdult={nsfwOn}
        />
        <RunPodJobsCard
          jobs={runPodJobs}
          health={runPodHealth}
          onRefresh={onRefreshRunPodJob}
          onImport={onImportRunPodJob}
          onPurgeQueue={onPurgeRunPodQueue}
        />
        <PirateJobsCard
          jobs={pirateJobs}
          onRefresh={onRefreshPirateJob}
          onSend={onSendPirateJob}
          onImport={onImportPirateJob}
        />
        {mode === "new_base" ? (
          <InlineModelRow
            label="Model"
            highlight
            value={activeBaseEndpoint}
            kind="base"
            tones={nsfwOn ? ["nsfw", "either"] : ["sfw", "either"]}
            acceptsLoras={baseAcceptsLoras}
            runpodWorkflows={runpodWorkflowList}
            runpodConfigured={Boolean(settings?.runpod?.configured || (settings?.runpod?.has_api_key && settings?.runpod?.endpoint_id))}
            workflowRecommendedForKind={workflowRecommendedForKind}
            onChange={(endpoint) => onQuickSwitchModel("base", endpoint)}
          />
        ) : (
          <InlineModelRow
            label="Model"
            highlight
            value={activeEditEndpoint}
            kind="edit"
            tones={nsfwOn ? ["nsfw", "either"] : ["sfw", "either"]}
            acceptsLoras={editAcceptsLoras}
            runpodWorkflows={runpodWorkflowList}
            runpodConfigured={Boolean(settings?.runpod?.configured || (settings?.runpod?.has_api_key && settings?.runpod?.endpoint_id))}
            workflowRecommendedForKind={workflowRecommendedForKind}
            onChange={(endpoint) => onQuickSwitchModel("edit", endpoint)}
          />
        )}
        <div className="rounded-xl border border-white/8 bg-white/[0.015] px-2.5 py-2 text-[10px] leading-relaxed text-white/50">
          Current: <span className="text-white/75">{currentModelPreset.label}</span> ·{" "}
          <span className={currentAcceptsLoras ? "text-rose-100" : "text-white/45"}>
            {currentAcceptsLoras ? `${currentLoraCount} LoRA${currentLoraCount === 1 ? "" : "s"} sent` : "LoRA stack ignored"}
          </span>
          {ignoredLoraCount > 0 && <span className="text-amber-100"> · {ignoredLoraCount} ignored</span>}
          <div className="mt-0.5 text-white/40">{currentModelEndpoint}</div>
        </div>
        {nsfwOn && currentModelPreset.tone === "sfw" && (
          <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-2.5 py-2 text-[10px] leading-relaxed text-amber-50/80">
            This is an SFW model while Adult Mode is on. Switch to a LoRA-capable endpoint before trying adult prompts.
          </div>
        )}
        {currentAcceptsLoras && currentLoraCount === 0 && (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2.5 py-2 text-[10px] leading-relaxed text-white/50">
            This model can use LoRAs, but no LoRA is stacked. Add one if you need stronger style, identity, or outfit control.
          </div>
        )}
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
                className="min-h-6 rounded-full border border-dashed border-white/15 bg-white/[0.02] px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-white/55 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                aria-label="Add a LoRA from Settings"
                title="Add a LoRA from Settings before generating."
              >
                + Add LoRA
              </button>
            ) : (
              <>
                {loraSelection.map((lora) => (
                  <span
                    key={lora.id}
                    className="inline-flex min-h-6 max-w-full items-center gap-1 rounded-full border border-rose-300/35 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100"
                    title={`${lora.path} · scale ${lora.scale.toFixed(2)}`}
                  >
                    <span className="min-w-0 truncate">{lora.label}</span>
                    <span className="text-rose-100/70">·{lora.scale.toFixed(2)}</span>
                    <button
                      type="button"
                      onClick={() => onQuickRemoveLora(lora.id)}
                      className="ml-0.5 -mr-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-rose-400/30 text-[11px] leading-none text-rose-50 transition hover:bg-rose-400/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-200/70"
                      aria-label={`Remove LoRA ${lora.label}`}
                      title={`Remove ${lora.label} from the active LoRA stack.`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="grid min-h-6 min-w-6 place-items-center rounded-full border border-dashed border-white/15 bg-white/[0.02] px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-white/55 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                  aria-label="Add another LoRA"
                  title="Add another LoRA from the seed library or paste a custom URL."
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
            Generates a brand-new look from scratch. It does not use the currently selected portrait as an image reference.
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
            disabled={Boolean(generateDisabledReason)}
            onClick={handleGenerate}
            title={generateDisabledReason || "Generate a new look without using the selected image as a reference."}
            className="lilly-btn lilly-btn-primary w-full"
          >
            {generating ? "Generating from scratch..." : "Generate New Look From Scratch"}
          </button>
          {generateDisabledReason && (
            <p className="text-[10px] leading-relaxed text-white/45">{generateDisabledReason}</p>
          )}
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
                  title={selectedAsset.is_primary ? "This look is already the primary portrait." : "Set this look as the primary portrait."}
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
                  title={selectedAsset.hidden ? "Restore this look to the visible library." : "Hide this look from the visible library."}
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
                        title={spicy ? `Set category to ${category}. 18+ category.` : `Set category to ${category}.`}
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
                disabled={Boolean(editDisabledReason)}
                onClick={handleEdit}
                title={editDisabledReason || "Create a new variant from the selected source image."}
                className="lilly-btn lilly-btn-primary w-full"
              >
                {editing ? "Creating edited variant..." : "Create Edited Variant"}
              </button>
              {editDisabledReason && (
                <p className="text-[10px] leading-relaxed text-white/45">{editDisabledReason}</p>
              )}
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
          {expressionRootAsset && (
            <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.02] p-2.5">
              <img
                src={expressionRootAsset.local_url}
                alt={expressionRootAsset.prompt}
                className="h-14 w-12 shrink-0 rounded-xl object-cover object-top"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/40">Pack source</div>
                <div className="mt-0.5 truncate text-sm font-semibold text-white">{expressionRootAsset.category ?? "active portrait"}</div>
                <p className="mt-0.5 line-clamp-1 text-[10px] text-white/50">{expressionRootAsset.prompt}</p>
              </div>
            </div>
          )}

          <label className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.22em] text-white/45">
            <span>Pack</span>
            <select
              value={selectedExpressionPackId}
              onChange={(event) => onSelectExpressionPack(event.target.value as ExpressionPackId)}
              className="lilly-input !w-auto !flex-1 !rounded-xl !py-1.5 !text-xs"
              title="Choose which expression pack to build."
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
                  title="Dismiss the failed-job list after reviewing it."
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
                        title={busy ? "Wait for the current generation to finish before retrying." : `Retry ${readable} ${job.talkVariant ? "talking" : "face"} generation.`}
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
                disabled={Boolean(expressionDisabledReason)}
                onClick={() => onGenerateExpression({ talkVariant: false })}
                title={expressionDisabledReason || "Generate a face expression variant for the active source portrait."}
                className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
              >
                {generatingExpression === "single" ? "Generating..." : "Face"}
              </button>
              <button
                type="button"
                disabled={Boolean(expressionDisabledReason)}
                onClick={() => onGenerateExpression({ talkVariant: true })}
                title={expressionDisabledReason || "Generate a talking/mouth-frame variant for the active source portrait."}
                className="rounded-xl border border-fuchsia-400/35 bg-fuchsia-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300/60"
              >
                {generatingExpression === "single_talk" ? "Generating..." : "Talking"}
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(expressionDisabledReason)}
            onClick={() => onBuildPack(selectedExpressionPackId, { includeTalking })}
            className="w-full rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-50 transition hover:bg-amber-400/18 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            title={expressionDisabledReason || (includeTalking ? "Builds face + talking variants" : "Builds face variants only (talking disabled above)")}
          >
            {generatingExpression === "pack"
              ? "Building Pack..."
              : `Build ${activePack.label} Pack${includeTalking ? " + Talking" : ""}`}
          </button>

          <button
            type="button"
            disabled={Boolean(expressionDisabledReason)}
            onClick={() => onBuildFullSet({ includeTalking })}
            title={expressionDisabledReason || "Build every expression in the expression palette."}
            className="lilly-btn lilly-btn-primary w-full"
          >
            {generatingExpression === "pack"
              ? "BUILDING FULL SET..."
              : `BUILD FULL ${EXPRESSION_PALETTE.length}${includeTalking ? " + TALKING" : ""}`}
          </button>
          {expressionDisabledReason && (
            <p className="text-[10px] leading-relaxed text-white/45">{expressionDisabledReason}</p>
          )}
        </section>
      )}
    </div>
  );
}

interface NextJobWillSendCardProps {
  route: ResolvedGenerationRoute | null;
  loading: boolean;
  error: string | null;
  runPodHealth: RunPodEndpointHealth | null;
  fallbackProviderLabel: string;
  fallbackEndpoint: string;
  fallbackInputSource: string;
  fallbackAdult: boolean;
}

const ROUTE_WARNING_MESSAGES: Record<string, string> = {
  missing_provider_key: "Add this provider's API key in Settings before generating.",
  unsupported_provider: "This provider can't run the selected model — pick another in Settings.",
  missing_reference_image: "Pick a reference image first, or turn off reference mode.",
  reference_image_broken: "The reference image file is missing or corrupt — choose another.",
  reference_image_hidden: "The reference image is hidden — unhide it or choose another.",
  loras_ignored: "Some LoRAs were skipped because this provider doesn't support them.",
  adult_provider_refusal_risk: "This provider often refuses adult prompts — switch to one that allows them.",
};

function formatRouteWarning(warning: string) {
  return (
    ROUTE_WARNING_MESSAGES[warning] ??
    warning.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase())
  );
}

function NextJobWillSendCard({
  route,
  loading,
  error,
  runPodHealth,
  fallbackProviderLabel,
  fallbackEndpoint,
  fallbackInputSource,
  fallbackAdult,
}: NextJobWillSendCardProps) {
  const providerLabel = route?.provider?.toLowerCase() === "fal"
    ? "FAL"
    : route?.provider?.toLowerCase() === "graydient"
      ? "Pirate"
      : fallbackProviderLabel;
  const endpoint = route?.endpoint ?? fallbackEndpoint;
  const destination = route?.destination ?? "Drafts";
  const sentCount = route?.loras_sent.length ?? 0;
  const ignoredCount = route?.loras_ignored.length ?? 0;
  const warnings = route?.warnings ?? [];
  const isRunPodRoute = route?.provider?.toLowerCase() === "runpod" || fallbackEndpoint.startsWith("runpod:");
  const isPirateRoute = route?.provider?.toLowerCase() === "graydient" || isPirateEndpoint(fallbackEndpoint);
  const readyWorkers = runPodHealth?.workers?.ready ?? 0;
  const runningWorkers = runPodHealth?.workers?.running ?? 0;
  const initializingWorkers = runPodHealth?.workers?.initializing ?? 0;
  const queuedJobs = runPodHealth?.jobs?.inQueue ?? 0;
  const tone = error || warnings.some((warning) => ["missing_provider_key", "unsupported_provider", "missing_reference_image"].includes(warning))
    || (isRunPodRoute && (runPodHealth?.error || (readyWorkers === 0 && queuedJobs > 0)))
    ? "border-amber-300/35 bg-amber-400/10 text-amber-50"
    : "border-cyan-300/25 bg-cyan-400/8 text-cyan-50";

  return (
    <div className={`rounded-xl border px-2.5 py-2 ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[9px] font-semibold uppercase tracking-[0.22em] opacity-70">Next Job Will Send</div>
        <span className="rounded-full border border-current/20 bg-white/5 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.18em]">
          {loading ? "resolving" : route?.route_ready ? "ready" : "review"}
        </span>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-1.5 text-[10px] leading-relaxed sm:grid-cols-3">
        <RouteFact label="Provider" value={providerLabel} />
        <RouteFact label="Endpoint" value={endpoint} title={endpoint} />
        <RouteFact label="Input" value={route?.input_source ?? fallbackInputSource} />
        <RouteFact label="Reference" value={route?.reference_image?.asset_id ?? "none"} />
        <RouteFact label="Adult" value={(route?.requested_adult_state ?? fallbackAdult) ? "on" : "off"} />
        <RouteFact label="Destination" value={destination} />
        <RouteFact label="LoRA sent" value={`${sentCount}`} />
        <RouteFact label="LoRA ignored" value={`${ignoredCount}`} />
        <RouteFact label="Risk" value={route?.refusal_risk ?? "unknown"} />
        {isRunPodRoute && <RouteFact label="Workers" value={runPodHealth?.error ? "error" : `${readyWorkers} ready`} />}
        {isRunPodRoute && <RouteFact label="Queue" value={`${queuedJobs}`} />}
      </div>
      {isRunPodRoute && (
        <div className="mt-1.5 text-[10px] leading-relaxed opacity-80">
          {runPodHealth?.error
            ? `RunPod health: ${runPodHealth.error}`
            : `RunPod health: ${readyWorkers} ready, ${runningWorkers} running, ${initializingWorkers} initializing, ${queuedJobs} queued.`}
          {readyWorkers === 0 && queuedJobs > 0
            ? " Jobs are accepted but will not produce images until a worker becomes ready."
            : ""}
        </div>
      )}
      {isPirateRoute && (
        <div className="mt-1.5 text-[10px] leading-relaxed opacity-80">
          Pirate Diffusion route: sends a Graydient render job when the API token is set; otherwise the app stores a Telegram-ready command as a draft.
        </div>
      )}
      {route?.loras_ignored && route.loras_ignored.length > 0 && (
        <div className="mt-1.5 text-[10px] leading-relaxed opacity-80">
          Ignored LoRAs: {route.loras_ignored.map((lora) => `${lora.label} (${lora.reason ?? "not sent"})`).join(", ")}
        </div>
      )}
      {warnings.length > 0 && (
        <ul className="mt-1.5 space-y-1 text-[10px] leading-relaxed opacity-85">
          {warnings.slice(0, 3).map((warning) => (
            <li key={warning} className="flex gap-1.5">
              <span aria-hidden>⚠</span>
              <span>{formatRouteWarning(warning)}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <div className="mt-1.5 text-[10px] leading-relaxed opacity-80">{error}</div>}
    </div>
  );
}

function RouteFact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-current/10 bg-black/10 px-2 py-1" title={title ?? `${label}: ${value}`}>
      <div className="text-[8px] font-semibold uppercase tracking-[0.2em] opacity-55">{label}</div>
      <div className="mt-0.5 truncate text-[10px] font-semibold text-white">{value}</div>
    </div>
  );
}

function RunPodJobsCard({
  jobs,
  health,
  onRefresh,
  onImport,
  onPurgeQueue,
}: {
  jobs: RunPodJobNotice[];
  health: RunPodEndpointHealth | null;
  onRefresh: (jobId: string) => Promise<void>;
  onImport: (job: RunPodJobNotice) => Promise<void>;
  onPurgeQueue: () => Promise<void>;
}) {
  const visibleJobs = jobs.slice(0, 4);
  if (visibleJobs.length === 0) return null;
  const readyWorkers = health?.workers?.ready ?? 0;
  const runningWorkers = health?.workers?.running ?? 0;
  const initializingWorkers = health?.workers?.initializing ?? 0;
  const queuedJobs = health?.jobs?.inQueue ?? 0;
  const totalWorkers = readyWorkers + runningWorkers + initializingWorkers + (health?.workers?.idle ?? 0) + (health?.workers?.unhealthy ?? 0);
  const activeJobs = jobs.filter((job) =>
    ["IN_QUEUE", "IN_PROGRESS", "RUNNING", "PROCESSING", "SUBMITTED"].includes(String(job.status || "").toUpperCase())
  ).length;
  const expiredJobs = jobs.filter((job) => String(job.status || "").toUpperCase() === "EXPIRED_OR_PURGED").length;

  return (
    <div className={`rounded-xl border px-2.5 py-2 ${
      health?.error || (readyWorkers === 0 && queuedJobs > 0)
        ? "border-amber-300/35 bg-amber-400/10 text-amber-50"
        : "border-cyan-300/25 bg-cyan-400/8 text-cyan-50"
    }`}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[9px] font-semibold uppercase tracking-[0.22em] opacity-70">RunPod Jobs</div>
        <div className="flex shrink-0 items-center gap-1">
          {queuedJobs > 0 && (
            <button
              type="button"
              onClick={() => void onPurgeQueue()}
              className="rounded-full border border-amber-200/35 bg-amber-300/10 px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-amber-50 transition hover:bg-amber-300/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
              title="Clear queued RunPod jobs that are not allocating a worker."
            >
              Purge
            </button>
          )}
          <span className="rounded-full border border-current/20 bg-white/5 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.18em]">
            {activeJobs} active · {expiredJobs} stale · {jobs.length} tracked
          </span>
        </div>
      </div>
      <div className="mt-1 grid grid-cols-4 gap-1 text-[9px] text-white/70">
        <span className="rounded-lg border border-current/10 bg-black/10 px-1.5 py-1">Ready {readyWorkers}</span>
        <span className="rounded-lg border border-current/10 bg-black/10 px-1.5 py-1">Running {runningWorkers}</span>
        <span className="rounded-lg border border-current/10 bg-black/10 px-1.5 py-1">Starting {initializingWorkers}</span>
        <span className="rounded-lg border border-current/10 bg-black/10 px-1.5 py-1">Queued {queuedJobs}</span>
      </div>
      {health?.error && <div className="mt-1 text-[10px] leading-relaxed text-amber-100">{health.error}</div>}
      {!health?.error && totalWorkers === 0 && queuedJobs > 0 && (
        <div className="mt-1 text-[10px] leading-relaxed text-amber-100">
          RunPod accepted the job, but the endpoint has no ready, running, starting, or unhealthy worker. This is not generating yet; the endpoint is failing to allocate a serverless pod.
        </div>
      )}
      <div className="mt-1.5 space-y-1.5">
        {visibleJobs.map((job) => {
          const status = String(job.status || "SUBMITTED").toUpperCase();
          const completed = ["COMPLETED", "SUCCEEDED", "SUCCESS"].includes(status);
          const stale = status === "EXPIRED_OR_PURGED";
          const assets = job.local_record?.assets?.filter((asset) => asset.path && !asset.error) ?? [];
          const canImport = completed && assets.length > 0 && !job.imported_asset_id;
          return (
            <div key={job.id} className="rounded-lg border border-current/10 bg-black/10 p-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-semibold text-white">
                    {job.kind === "expression" ? "Expression" : job.kind === "edit" ? "Remix" : "New look"} · {status}
                  </div>
                  <div className="mt-0.5 truncate text-[9px] text-white/50" title={job.id}>Job {job.id}</div>
                  {stale && (
                    <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-200">Not on RunPod anymore</div>
                  )}
                  {job.imported_asset_id && (
                    <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-200">Imported</div>
                  )}
                  {job.error && <div className="mt-1 text-[10px] leading-relaxed text-amber-100">{job.error}</div>}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => void onRefresh(job.id)}
                    disabled={!job.id || job.id === "queued"}
                    className="rounded-full border border-current/20 bg-white/5 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-50 transition hover:bg-white/10 disabled:opacity-40"
                    title="Refresh this RunPod job status."
                  >
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => void onImport(job)}
                    disabled={!canImport || job.importing}
                    className="rounded-full border border-emerald-300/35 bg-emerald-400/10 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-emerald-50 transition hover:bg-emerald-400/18 disabled:opacity-40"
                    title={canImport ? "Import the completed RunPod output into the Look Library." : "Refresh after the job completes; completed assets can be imported here."}
                  >
                    {job.importing ? "Importing" : "Import"}
                  </button>
                </div>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-1 text-[9px] text-white/55">
                <span className="truncate">Workflow {job.workflow_id || "default"}</span>
                <span className="truncate">Assets {assets.length}</span>
                <span className="truncate">{job.import_payload?.expression_key || job.import_payload?.slot || "draft"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PirateJobsCard({
  jobs,
  onRefresh,
  onSend,
  onImport,
}: {
  jobs: PirateJobNotice[];
  onRefresh: (jobId: string) => Promise<void>;
  onSend: (jobId: string) => Promise<void>;
  onImport: (job: PirateJobNotice) => Promise<void>;
}) {
  const visibleJobs = jobs.slice(0, 4);
  const [previewAsset, setPreviewAsset] = useState<{
    url: string;
    jobId: string;
    index: number;
    width?: number;
    height?: number;
    qualityStatus?: string;
    qualityWarnings?: string[];
  } | null>(null);
  if (visibleJobs.length === 0) return null;
  const copyCommand = (command: string | undefined) => {
    if (!command) return;
    void navigator.clipboard?.writeText(command).catch(() => undefined);
  };

  return (
    <>
    <div className="rounded-xl border border-cyan-300/25 bg-cyan-400/8 px-2.5 py-2 text-cyan-50">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[9px] font-semibold uppercase tracking-[0.22em] opacity-70">Pirate Jobs</div>
        <span className="rounded-full border border-current/20 bg-white/5 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.18em]">
          {jobs.length} tracked
        </span>
      </div>
      <div className="mt-1.5 space-y-1.5">
        {visibleJobs.map((job) => {
          const status = String(job.status || "SUBMITTED").toUpperCase();
          const command = job.request?.telegram_command;
          const assets = job.local_record?.assets?.filter((asset) => asset.path && !asset.error) ?? [];
          const canImport = assets.length > 0 && !job.imported_asset_id;
          const canSend = Boolean(command) && ["COMMAND_READY", "DRAFTED", "TELEGRAM_NOT_READY", "TELEGRAM_READY"].includes(status);
          return (
            <div key={job.id} className="rounded-lg border border-current/10 bg-black/10 p-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-semibold text-white">
                    {job.kind === "edit" ? "Pirate remix" : "Pirate look"} · {status}
                  </div>
                  <div className="mt-0.5 truncate text-[9px] text-white/50" title={job.id}>Job {job.id}</div>
                  {job.warning && <div className="mt-1 line-clamp-2 text-[10px] text-amber-100">{job.warning}</div>}
                  {job.error && <div className="mt-1 line-clamp-2 text-[10px] text-rose-100">{job.error}</div>}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  {command && (
                    <button
                      type="button"
                      onClick={() => copyCommand(command)}
                      className="rounded-full border border-cyan-200/35 bg-cyan-300/10 px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-cyan-50 transition hover:bg-cyan-300/20"
                      title="Copy the Telegram-ready Pirate Diffusion command."
                    >
                      Copy
                    </button>
                  )}
                  {canSend && (
                    <button
                      type="button"
                      onClick={() => void onSend(job.id)}
                      className="rounded-full border border-cyan-200/35 bg-cyan-300/10 px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-cyan-50 transition hover:bg-cyan-300/20"
                      title="Send this prompt directly to the configured Telegram Hybrid/Pirate Diffusion bot."
                    >
                      Send
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onRefresh(job.id)}
                    className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-white/70 transition hover:text-white"
                    title="Refresh this Pirate Diffusion job."
                  >
                    Refresh
                  </button>
                  {canImport && (
                    <button
                      type="button"
                      disabled={job.importing}
                      onClick={() => void onImport(job)}
                      className="rounded-full border border-emerald-200/35 bg-emerald-300/10 px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-emerald-50 transition hover:bg-emerald-300/20 disabled:opacity-40"
                      title="Import this completed Pirate Diffusion output into the Look Library as a draft."
                    >
                      {job.importing ? "Importing" : "Import"}
                    </button>
                  )}
                </div>
              </div>
              {command && (
                <div className="mt-1.5 line-clamp-2 rounded-lg border border-current/10 bg-black/10 px-2 py-1 text-[9px] leading-relaxed text-white/55" title={command}>
                  {command}
                </div>
              )}
              {assets.length > 0 && (
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {assets.slice(0, 8).map((asset, assetIndex) => {
                    const url = asset.local_url || asset.url || "";
                    if (!url) return null;
                    const quality = String(asset.quality_status || "").toLowerCase();
                    return (
                      <button
                        key={`${job.id}-${url}-${assetIndex}`}
                        type="button"
                        onClick={() =>
                          setPreviewAsset({
                            url,
                            jobId: job.id,
                            index: assetIndex,
                            width: asset.width,
                            height: asset.height,
                            qualityStatus: asset.quality_status,
                            qualityWarnings: asset.quality_warnings,
                          })
                        }
                        className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-cyan-100/10 bg-black/30 transition hover:border-cyan-100/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/70"
                        title="Open this Pirate Diffusion result."
                      >
                        <img src={url} alt={`Pirate Diffusion result ${assetIndex + 1}`} className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]" />
                        <span className="pointer-events-none absolute inset-x-1 bottom-1 rounded-full bg-black/60 px-1 py-0.5 text-[7px] font-black uppercase tracking-[0.12em] text-white/80 opacity-0 transition group-hover:opacity-100">
                          Open
                        </span>
                        {quality === "preview" && (
                          <span className="pointer-events-none absolute left-1 top-1 rounded-full bg-amber-300/90 px-1 py-0.5 text-[7px] font-black uppercase tracking-[0.12em] text-black">
                            Preview
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="mt-1 grid grid-cols-3 gap-1 text-[9px] text-white/55">
                <span className="truncate">Assets {assets.length}</span>
                <span className="truncate">{job.imported_asset_id ? "imported" : "draft"}</span>
                <span className="truncate">{job.import_payload?.slot || "fullbody"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
    {previewAsset && (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md" onClick={() => setPreviewAsset(null)}>
        <div
          className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-cyan-200/25 bg-[#08121a] shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-100/75">Pirate result</div>
              <div className="truncate text-[11px] text-white/45">
                Job {previewAsset.jobId} · Image {previewAsset.index + 1}
                {previewAsset.width && previewAsset.height ? ` · ${previewAsset.width}x${previewAsset.height}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreviewAsset(null)}
              className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60 hover:text-white"
            >
              Close
            </button>
          </div>
          <div className="min-h-0 overflow-auto bg-black/25 p-3">
            {previewAsset.qualityStatus === "preview" && (
              <div className="mx-auto mb-3 max-w-2xl rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-[11px] leading-relaxed text-amber-50/90">
                Telegram preview quality. Use Download or an upscale before importing it as a look.
                {previewAsset.qualityWarnings?.[0] ? <span className="mt-1 block text-amber-100/70">{previewAsset.qualityWarnings[0]}</span> : null}
              </div>
            )}
            <img src={previewAsset.url} alt={`Pirate Diffusion result ${previewAsset.index + 1}`} className="mx-auto max-h-[74vh] max-w-full rounded-xl object-contain ring-1 ring-white/10" />
          </div>
        </div>
      </div>
    )}
    </>
  );
}

interface InlineModelRowProps {
  label: string;
  highlight: boolean;
  value: string;
  kind: "base" | "edit";
  tones: ImageProviderPreset["tone"][];
  acceptsLoras: boolean;
  runpodWorkflows: RunPodWorkflow[];
  runpodConfigured: boolean;
  workflowRecommendedForKind: (workflow: RunPodWorkflow, kind: "base" | "edit") => boolean;
  onChange: (endpoint: string) => void;
}

function InlineModelRow({
  label,
  highlight,
  value,
  kind,
  tones,
  acceptsLoras,
  runpodWorkflows,
  runpodConfigured,
  workflowRecommendedForKind,
  onChange,
}: InlineModelRowProps) {
  const options = IMAGE_PROVIDER_PRESETS.filter(
    (preset) => preset.recommendedFor.includes(kind) && tones.includes(preset.tone)
  );
  const active = IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === value);
  const runpodOptions = runpodWorkflows.filter((workflow) => workflowRecommendedForKind(workflow, kind));
  const activeRunpodWorkflowId = runPodWorkflowIdFromEndpoint(value);
  const activeRunpod = activeRunpodWorkflowId
    ? runpodOptions.find((workflow) => workflow.id === activeRunpodWorkflowId) ?? null
    : null;
  const customValue = value && !active && !activeRunpod ? value : "";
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
        aria-label={`${label} provider preset for this job`}
        title={active?.blurb ? `Choose provider preset: ${active.blurb}` : `Choose provider preset for ${value}.`}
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
        {runpodOptions.length > 0 && (
          <optgroup label={runpodConfigured ? "RunPod ComfyUI" : "RunPod ComfyUI (setup needed)"} className="bg-[var(--ink-800)]">
            {runpodOptions.map((workflow) => (
              <option key={workflow.id} value={runPodEndpointForWorkflow(workflow.id)} className="bg-[var(--ink-800)]">
                RunPod · {workflow.label}
              </option>
            ))}
          </optgroup>
        )}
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

interface GenerationActivityCardProps {
  title: string;
  detail: string;
  tone: "rose" | "fuchsia" | "amber";
  completed?: number;
  total?: number;
}

function GenerationActivityCard({ title, detail, tone, completed, total }: GenerationActivityCardProps) {
  const toneClass =
    tone === "amber"
      ? "border-amber-300/35 bg-amber-400/12 text-amber-50"
      : tone === "fuchsia"
        ? "border-fuchsia-300/35 bg-fuchsia-500/12 text-fuchsia-50"
        : "border-rose-300/35 bg-rose-500/12 text-rose-50";
  const progress = typeof completed === "number" && typeof total === "number" && total > 0
    ? Math.max(0, Math.min(100, Math.round((completed / total) * 100)))
    : null;
  return (
    <section className={`rounded-2xl border p-3 ${toneClass}`}>
      <div className="flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-current/25 bg-white/5">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/20 border-t-current" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em]">Image job running</div>
          <div className="mt-1 truncate text-sm font-semibold text-white">{title}</div>
          <div className="mt-0.5 truncate text-[11px] opacity-75">{detail}</div>
        </div>
      </div>
      {progress !== null && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-current transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
    </section>
  );
}

export { OUTFIT_SLOT_IDS };
export type { OutfitSlotId };
