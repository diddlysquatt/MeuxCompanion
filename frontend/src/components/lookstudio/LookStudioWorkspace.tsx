import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarAsset, AvatarOutfit, LillySettings, PirateJobNotice, ResolvedGenerationRoute, RunPodEndpointHealth, RunPodJobImportPayload, RunPodJobNotice } from "../../types";
import {
  EXPRESSION_PACKS,
  EXPRESSION_PACK_BY_ID,
  EXPRESSION_PALETTE,
  LOOK_PACK_REQUIRED_EXPRESSIONS,
  expressionsForPack,
  type ExpressionPackId,
} from "../../data/expressionPalette";
import {
  IMAGE_PROVIDER_PRESETS,
  isRunPodEndpoint,
  runPodWorkflowIdFromEndpoint,
  loadLoraSelection,
  saveLoraSelection,
  type SelectedLora,
} from "../../data/imageProviders";
import {
  HeroPreviewColumn,
  type ExpressionGenerationJob,
  type ExpressionGenerationProgress,
  type FailedExpressionJob,
} from "./HeroPreviewColumn";
import { LibraryColumn, type AssetFilter, type LookPackFilter } from "./LibraryColumn";
import { WorkshopColumn, type WorkshopMode } from "./WorkshopColumn";
import { SettingsModal } from "./SettingsModal";
import { LookStudioToast } from "./LookStudioToast";

interface LookStudioWorkspaceProps {
  open: boolean;
  characterId: string;
  characterName: string;
  nsfwOn: boolean;
  onToggleNsfw: () => void;
  settings: LillySettings | null;
  assets: AvatarAsset[];
  outfits: AvatarOutfit[];
  activeAssetId: string | null;
  generating: boolean;
  editing: boolean;
  runPodJobs: RunPodJobNotice[];
  runPodHealth: RunPodEndpointHealth | null;
  pirateJobs: PirateJobNotice[];
  previewExpression: string | null;
  previewTalkingVariant: boolean;
  onClose: () => void;
  onSelectAsset: (assetId: string) => void;
  onApplyOutfit: (outfit: AvatarOutfit) => Promise<void>;
  onDeleteOutfit: (outfitId: string) => Promise<void>;
  onSaveOutfit: (payload: {
    name: string;
    tags: string[];
    slots: Record<string, string | null>;
    expression_base_asset_id?: string | null;
    expression_variants?: Record<string, string>;
    talk_variants?: Record<string, string>;
  }) => Promise<AvatarOutfit | null>;
  onGenerateBase: (
    prompt: string,
    tags: string[],
    slot?: string | null,
    options?: { loras?: SelectedLora[]; baseModel?: string; runpodImport?: Partial<RunPodJobImportPayload> }
  ) => Promise<void>;
  onEditAsset: (
    assetId: string,
    prompt: string,
    tags: string[],
    slot?: string | null,
    options?: { loras?: SelectedLora[]; baseModel?: string; runpodImport?: Partial<RunPodJobImportPayload> }
  ) => Promise<void>;
  onRefreshRunPodJob: (jobId: string) => Promise<void>;
  onImportRunPodJob: (job: RunPodJobNotice) => Promise<void>;
  onPurgeRunPodQueue: () => Promise<void>;
  onRefreshPirateJob: (jobId: string) => Promise<void>;
  onSendPirateJob: (jobId: string) => Promise<void>;
  onImportPirateJob: (job: PirateJobNotice) => Promise<void>;
  onSaveAvatarSettings: (patch: Partial<LillySettings["avatar"]>) => Promise<void>;
  onPreviewStageExpression: (expression: string | null, options?: { talkVariant?: boolean }) => void;
  onRefreshData: () => Promise<void>;
}

type NarrowTab = "library" | "hero" | "workshop";

function lookStudioFailureText(data: Record<string, unknown>) {
  const detailObject = typeof data.detail === "object" && data.detail !== null ? data.detail as Record<string, unknown> : null;
  const detail = String(detailObject?.detail || data.detail || data.reason || "").trim();
  const recovery = String(data.recovery || detailObject?.recovery || "").trim();
  return { detail, recovery };
}

function describeLookStudioImageFailure(data: Record<string, unknown>, responseStatus: number): string {
  const { detail, recovery } = lookStudioFailureText(data);
  const lower = detail.toLowerCase();
  if (data.blocked) {
    return detail ? `Safety blocked this image request: ${detail}` : "Safety blocked this image request.";
  }
  if (data.refused) {
    if (lower.includes("fal") || lower.includes("nsfw") || lower.includes("adult") || lower.includes("refus")) {
      return `The selected image provider refused this generation. Simplify the prompt or wait for RunPod ComfyUI when available. ${detail}`;
    }
    return detail ? `The selected image model refused this request: ${detail}` : "The selected image model refused this request.";
  }
  if (data.failed) {
    const base = detail || (responseStatus ? `Image job failed with HTTP ${responseStatus}.` : "No image returned.");
    return recovery ? `${base} ${recovery}` : base;
  }
  return detail || (responseStatus ? `Image job failed with HTTP ${responseStatus}.` : "No image returned.");
}

export const LookStudioWorkspace = memo(function LookStudioWorkspace({
  open,
  characterId,
  characterName,
  nsfwOn,
  onToggleNsfw,
  settings,
  assets,
  outfits,
  activeAssetId,
  generating,
  editing,
  runPodJobs,
  runPodHealth,
  pirateJobs,
  previewExpression,
  previewTalkingVariant,
  onClose,
  onSelectAsset,
  onApplyOutfit,
  onDeleteOutfit,
  onSaveOutfit,
  onGenerateBase,
  onEditAsset,
  onRefreshRunPodJob,
  onImportRunPodJob,
  onPurgeRunPodQueue,
  onRefreshPirateJob,
  onSendPirateJob,
  onImportPirateJob,
  onSaveAvatarSettings,
  onPreviewStageExpression,
  onRefreshData,
}: LookStudioWorkspaceProps) {
  const [selectedExpressionKey, setSelectedExpressionKey] = useState("neutral");
  const [selectedExpressionPackId, setSelectedExpressionPackId] = useState<ExpressionPackId>(
    nsfwOn ? "after_dark" : "foundation"
  );
  const [expressionPromptSuffix, setExpressionPromptSuffix] = useState("");
  const [generatingExpression, setGeneratingExpression] = useState<"idle" | "single" | "single_talk" | "pack">("idle");
  const [expressionProgress, setExpressionProgress] = useState<ExpressionGenerationProgress | null>(null);
  const [outfitName, setOutfitName] = useState("");
  const [outfitTags, setOutfitTags] = useState("");
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [deletingOutfitId, setDeletingOutfitId] = useState<string | null>(null);
  const [activeOutfitId, setActiveOutfitId] = useState<string | null>(null);
  const [outfitNotice, setOutfitNotice] = useState<string | null>(null);
  const [assetFilter, setAssetFilter] = useState<AssetFilter>("all");
  const [lookPackFilter, setLookPackFilter] = useState<LookPackFilter>("all");
  const [savingAssetMetaId, setSavingAssetMetaId] = useState<string | null>(null);
  const [savingAvatarSettings, setSavingAvatarSettings] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [avatarNotice, setAvatarNotice] = useState<{ kind: "info" | "success" | "error"; message: string } | null>(null);
  const [expressionLoras, setExpressionLoras] = useState<SelectedLora[]>(() => loadLoraSelection());
  const [failedExpressionJobs, setFailedExpressionJobs] = useState<FailedExpressionJob[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<"provider" | "repair">("provider");
  const [workshopMode, setWorkshopMode] = useState<WorkshopMode>("new_base");
  const [narrowTab, setNarrowTab] = useState<NarrowTab>("library");
  const [resolvedRoute, setResolvedRoute] = useState<ResolvedGenerationRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // ---- Resolve helpers ----
  const renderableAssets = useMemo(
    () => assets.filter((asset) => asset.image_usable !== false && !asset.hidden),
    [assets]
  );
  const resolveAssetById = useCallback(
    (id: string | null | undefined) => assets.find((asset) => asset.id === id) ?? null,
    [assets]
  );
  const activeAsset = useMemo<AvatarAsset | null>(
    () => {
      // If the parent told us a specific id, ALWAYS honor it (even if the asset
      // is hidden / pending verification). The previous version of this memo
      // silently dropped to renderableAssets[0] when it couldn't find a usable
      // match, which caused the "image flashes then snaps back to old portrait"
      // bug right after a generation: the new asset arrives a tick before its
      // image_usable flag is set true, so the find() misses, and we'd render
      // the canonical primary instead.
      if (activeAssetId) {
        const exact = assets.find((asset) => asset.id === activeAssetId);
        if (exact) return exact;
      }
      return renderableAssets[0] ?? assets[0] ?? null;
    },
    [activeAssetId, assets, renderableAssets]
  );
  const activeOutfit = useMemo(
    () => outfits.find((outfit) => outfit.id === activeOutfitId) ?? null,
    [activeOutfitId, outfits]
  );
  const expressionRootAsset = useMemo<AvatarAsset | null>(() => {
    if (!activeAsset) return null;
    if (activeAsset.expression_variant_of) {
      return resolveAssetById(activeAsset.expression_variant_of) ?? activeAsset;
    }
    return activeAsset;
  }, [activeAsset, resolveAssetById]);

  const avatarHealthAssets = useMemo(
    () => assets.filter((asset) => !asset.repair_dismissed && (asset.hidden || asset.image_usable === false)),
    [assets]
  );
  const avatarHealthSummary = useMemo(() => {
    const activeRepairAssets = assets.filter((asset) => !asset.repair_dismissed);
    const hidden = activeRepairAssets.filter((asset) => asset.hidden).length;
    const broken = activeRepairAssets.filter((asset) => asset.image_usable === false && !asset.hidden).length;
    return { hidden, broken, total: hidden + broken };
  }, [assets]);
  const expressionEditModel = nsfwOn ? settings?.avatar?.nsfw_edit_model : settings?.avatar?.edit_model;
  const expressionModelAcceptsLoras = Boolean(expressionEditModel?.toLowerCase().includes("lora"));
  const expressionLorasForModel = useMemo(
    () => (expressionModelAcceptsLoras ? expressionLoras : []),
    [expressionLoras, expressionModelAcceptsLoras]
  );
  const activeProviderEndpoint = useMemo(() => {
    if (workshopMode === "new_base") {
      return nsfwOn
        ? settings?.avatar?.nsfw_default_model || "fal-ai/flux-lora"
        : settings?.avatar?.default_model || "fal-ai/ideogram/character";
    }
    return nsfwOn
      ? settings?.avatar?.nsfw_edit_model || "fal-ai/flux-pro/kontext"
      : settings?.avatar?.edit_model || "fal-ai/flux-pro/kontext";
  }, [
    nsfwOn,
    settings?.avatar?.default_model,
    settings?.avatar?.edit_model,
    settings?.avatar?.nsfw_default_model,
    settings?.avatar?.nsfw_edit_model,
    workshopMode,
  ]);
  const activeProviderPreset = useMemo(
    () => {
      const runpodWorkflowId = runPodWorkflowIdFromEndpoint(activeProviderEndpoint);
      const runpodWorkflow = runpodWorkflowId ? settings?.runpod?.workflows?.[runpodWorkflowId] : null;
      if (runpodWorkflow) {
        return {
          id: `runpod_${runpodWorkflowId}`,
          label: `RunPod · ${runpodWorkflow.label}`,
          endpoint: activeProviderEndpoint,
          tone: runpodWorkflow.adult_private_capable ? "nsfw" : "either",
          acceptsLoras: Boolean(runpodWorkflow.supports_loras),
          blurb: runpodWorkflow.purpose || runpodWorkflow.identity_strategy || "RunPod ComfyUI workflow.",
          recommendedFor: [workshopMode === "new_base" ? "base" : "edit"],
        };
      }
      return IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === activeProviderEndpoint) ?? null;
    },
    [activeProviderEndpoint, settings?.runpod?.workflows, workshopMode]
  );
  const activeProviderAcceptsLoras = Boolean(
    activeProviderPreset?.acceptsLoras || activeProviderEndpoint.toLowerCase().includes("lora") || isRunPodEndpoint(activeProviderEndpoint)
  );
  const routeInputAssetId = useMemo(() => {
    if (workshopMode === "new_base") return null;
    if (workshopMode === "edit_selected") return activeAsset?.id ?? null;
    return expressionRootAsset?.id ?? null;
  }, [activeAsset?.id, expressionRootAsset?.id, workshopMode]);
  const routeLoraPayload = useMemo(
    () =>
      expressionLoras
        .filter((entry) => entry.path)
        .map((entry) => ({
          id: entry.id,
          label: entry.label,
          path: entry.path,
          scale: entry.scale,
          category: entry.category,
          modelFamily: entry.modelFamily,
          triggerWords: entry.triggerWords,
        })),
    [expressionLoras]
  );
  const routeLoraKey = useMemo(
    () => routeLoraPayload.map((entry) => `${entry.id}:${entry.path}:${entry.scale}`).join("|"),
    [routeLoraPayload]
  );

  // ---- Focus + body scroll lock ----
  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (settingsOpen) return; // SettingsModal handles its own Esc.
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose, open, settingsOpen]);

  useEffect(() => {
    if (!outfitNotice) return undefined;
    const timer = window.setTimeout(() => setOutfitNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [outfitNotice]);

  useEffect(() => {
    if (!avatarNotice) return undefined;
    const timer = window.setTimeout(() => setAvatarNotice(null), 3600);
    return () => window.clearTimeout(timer);
  }, [avatarNotice]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/avatar/loras");
        if (!response.ok) return;
        const data = (await response.json()) as { selection?: SelectedLora[] };
        if (!cancelled && Array.isArray(data.selection)) {
          setExpressionLoras(data.selection.filter((entry) => entry?.path));
        }
      } catch {
        if (!cancelled) setExpressionLoras(loadLoraSelection());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setRouteLoading(true);
    setRouteError(null);
    (async () => {
      try {
        const response = await fetch("/api/avatar/route-summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            job_type: workshopMode,
            character_id: characterId,
            nsfw: nsfwOn,
            base_model: activeProviderEndpoint,
            input_asset_id: routeInputAssetId,
            loras: routeLoraPayload,
            destination: "Drafts",
          }),
        });
        const data = (await response.json().catch(() => ({}))) as { route?: ResolvedGenerationRoute; detail?: string };
        if (!response.ok || !data.route) throw new Error(data.detail || "Route resolver unavailable");
        setResolvedRoute(data.route);
      } catch (error) {
        if (controller.signal.aborted) return;
        setResolvedRoute(null);
        setRouteError(error instanceof Error ? error.message : "Route resolver unavailable");
      } finally {
        if (!controller.signal.aborted) setRouteLoading(false);
      }
    })();
    return () => controller.abort();
  }, [activeProviderEndpoint, characterId, nsfwOn, open, routeInputAssetId, routeLoraKey, routeLoraPayload, workshopMode]);

  useEffect(() => {
    setSelectedExpressionKey("neutral");
    setSelectedExpressionPackId(nsfwOn ? "after_dark" : "foundation");
    setExpressionPromptSuffix("");
    setExpressionProgress(null);
    setOutfitName("");
    setOutfitTags("");
    setActiveOutfitId(null);
    setOutfitNotice(null);
    setAssetFilter("all");
    setLookPackFilter("all");
    setAvatarNotice(null);
    setFailedExpressionJobs([]);
    setWorkshopMode("new_base");
    setNarrowTab("library");
  }, [characterId, nsfwOn]);

  // Keep selected expression valid for the chosen pack.
  useEffect(() => {
    const expressions = expressionsForPack(selectedExpressionPackId);
    if (!expressions.some((expression) => expression.id === selectedExpressionKey)) {
      setSelectedExpressionKey(expressions[0]?.id ?? "neutral");
    }
  }, [selectedExpressionKey, selectedExpressionPackId]);

  // ---- Asset metadata + retry ----
  const updateAssetMeta = useCallback(
    async (
      assetId: string,
      patch: {
        hidden?: boolean;
        is_primary?: boolean;
        category?: string;
        slot?: string;
        expression_key?: string;
        expression_variant_of?: string;
        talk_variant?: boolean;
        repair_dismissed?: boolean;
      }
    ) => {
      setSavingAssetMetaId(assetId);
      try {
        const response = await fetch("/api/avatar/meta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ asset_id: assetId, character_id: characterId, ...patch }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "Asset update failed");
        await onRefreshData();
      } catch (error) {
        setAvatarNotice({ kind: "error", message: error instanceof Error ? error.message : "Asset update failed." });
      } finally {
        setSavingAssetMetaId(null);
      }
    },
    [characterId, onRefreshData]
  );

  const retryAvatarAsset = useCallback(
    async (asset: AvatarAsset) => {
      if (!asset.source_url) {
        setAvatarNotice({ kind: "error", message: "That asset has no source URL to retry from." });
        return;
      }
      setSavingAssetMetaId(asset.id);
      try {
        await onEditAsset(
          asset.id,
          `Regenerate this ${asset.category ?? "portrait"} look from the saved source. Keep ${characterName}'s identity, outfit intent, framing, and mood consistent.`,
          [...(asset.tags ?? []), "retry", "health"],
          asset.slot ?? "fullbody"
        );
        setAvatarNotice({ kind: "success", message: "Retry started from the saved source look." });
        await onRefreshData();
      } catch (error) {
        console.warn("avatar retry failed", error);
        setAvatarNotice({ kind: "error", message: "Retry failed. Try a simpler source look." });
      } finally {
        setSavingAssetMetaId(null);
      }
    },
    [characterName, onEditAsset, onRefreshData]
  );

  const generateExpressionVariant = useCallback(
    async (
      options: {
        baseAssetId?: string;
        expressionKeys?: string[];
        jobs?: ExpressionGenerationJob[];
        talkVariant?: boolean;
        packLabel?: string;
        packPromptSuffix?: string;
        includeTalking?: boolean;
      } = {}
    ) => {
      const packKeys = options.expressionKeys?.filter(Boolean) ?? [];
      const explicitJobs = options.jobs?.filter((job) => Boolean(job.expressionKey)) ?? [];
      const pack = packKeys.length > 0 || explicitJobs.length > 0;
      const talkVariant = Boolean(options.talkVariant);
      const baseAssetId = options.baseAssetId ?? expressionRootAsset?.id ?? null;
      if (!baseAssetId) {
        setOutfitNotice("Pick a base portrait first.");
        return;
      }
      setGeneratingExpression(pack ? "pack" : talkVariant ? "single_talk" : "single");
      setExpressionProgress(null);
      try {
        const effectivePromptSuffix = expressionPromptSuffix.trim() || options.packPromptSuffix || "";
        const queueRunPodExpressionJob = async (expressionKey: string, jobTalkVariant: boolean) => {
          if (!expressionEditModel || !isRunPodEndpoint(expressionEditModel)) return false;
          const definition = EXPRESSION_PALETTE.find((expression) => expression.id === expressionKey);
          const readable = definition?.label ?? expressionKey.replace(/_/g, " ");
          const prompt = [
            `${characterName}'s ${jobTalkVariant ? "talking " : ""}${readable} expression variant.`,
            "Use the selected base portrait as the identity reference and preserve the exact same person, gender, face shape, hair, body type, outfit, lighting, and background.",
            "Frame as a half-body or three-quarter portrait unless the source is full-body; avoid face-only closeups.",
            "Only change facial performance and mouth shape. Keep expression natural, readable, and not exaggerated.",
            jobTalkVariant ? "Lips slightly parted mid-sentence, natural speaking shape, no distorted mouth." : "Mouth relaxed for the requested expression.",
            effectivePromptSuffix,
          ].filter(Boolean).join(" ");
          await onEditAsset(baseAssetId, prompt, ["expression", expressionKey, jobTalkVariant ? "talking" : "face", "runpod"], "fullbody", {
            baseModel: expressionEditModel,
            loras: expressionLorasForModel,
            runpodImport: {
              parent_asset_id: baseAssetId,
              expression_key: expressionKey,
              talk_variant: jobTalkVariant,
              kind: "edit",
            },
          });
          return true;
        };
        if (pack) {
          const includeTalking = options.includeTalking !== false;
          const jobs: ExpressionGenerationJob[] =
            explicitJobs.length > 0
              ? explicitJobs
              : packKeys.flatMap((expressionKey) =>
                  includeTalking
                    ? [
                        { expressionKey, talkVariant: false },
                        { expressionKey, talkVariant: true },
                      ]
                    : [{ expressionKey, talkVariant: false }]
                );
          if (jobs.length === 0) {
            setOutfitNotice("That pack already has every requested variant.");
            return;
          }
          let failed = 0;
          const runFailures: FailedExpressionJob[] = [];
          const progressLabel = options.packLabel ?? `${packKeys.length || jobs.length}-variant`;
          setExpressionProgress({ label: progressLabel, completed: 0, total: jobs.length, current: "starting", failed: 0 });
          for (let index = 0; index < jobs.length; index += 1) {
            const job = jobs[index];
            const readable =
              EXPRESSION_PALETTE.find((expression) => expression.id === job.expressionKey)?.label ??
              job.expressionKey.replace(/_/g, " ");
            const current = `${job.talkVariant ? "Talking" : "Expression"} · ${readable}`;
            setExpressionProgress({ label: progressLabel, completed: index, total: jobs.length, current, failed });
            if (await queueRunPodExpressionJob(job.expressionKey, job.talkVariant)) {
              setExpressionProgress({ label: progressLabel, completed: index + 1, total: jobs.length, current, failed });
              continue;
            }
            const response = await fetch("/api/avatar/expression-variant", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                base_asset_id: baseAssetId,
                character_id: characterId,
                expression_key: job.expressionKey,
                talk_variant: job.talkVariant,
                nsfw: nsfwOn,
                prompt_suffix: effectivePromptSuffix || undefined,
                base_model: expressionEditModel || undefined,
                loras: expressionLorasForModel.length > 0
                  ? expressionLorasForModel.map(({ path, scale }) => ({ path, scale }))
                  : undefined,
              }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || data.blocked || data.refused || data.failed || !data.asset) {
              failed += 1;
              const detail = describeLookStudioImageFailure(data, response.status);
              runFailures.push({ expressionKey: job.expressionKey, talkVariant: job.talkVariant, detail });
            }
            setExpressionProgress({ label: progressLabel, completed: index + 1, total: jobs.length, current, failed });
          }
          // Merge failures with any prior unresolved entries while clearing
          // successfully retried (job, talkVariant) pairs that were just attempted.
          setFailedExpressionJobs((prev) => {
            const attempted = new Set(jobs.map((job) => `${job.expressionKey}::${job.talkVariant}`));
            const survivors = prev.filter(
              (entry) => !attempted.has(`${entry.expressionKey}::${entry.talkVariant}`)
            );
            return [...survivors, ...runFailures];
          });
          if (failed > 0) {
            const firstDetail = runFailures[0]?.detail ?? "Try a simpler prompt or a different edit model.";
            setOutfitNotice(
              `${failed}/${jobs.length} expression job${failed === 1 ? "" : "s"} failed. ${firstDetail}`
            );
          }
          await onRefreshData();
          if (failed === 0) {
            setOutfitNotice(
              expressionEditModel && isRunPodEndpoint(expressionEditModel)
                ? `Queued ${jobs.length} RunPod expression job${jobs.length === 1 ? "" : "s"} from current look. Use the RunPod Jobs card to refresh and import results.`
                : `Built ${options.packLabel ?? "expression"} set from current look.`
            );
          }
          return;
        }
        if (await queueRunPodExpressionJob(selectedExpressionKey, talkVariant)) {
          setOutfitNotice(
            `Queued RunPod ${talkVariant ? "talking " : ""}${selectedExpressionKey.replace(/_/g, " ")} expression job. Refresh it in the RunPod Jobs card, then import it into the pack.`
          );
          return;
        }
        const response = await fetch("/api/avatar/expression-variant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base_asset_id: baseAssetId,
            character_id: characterId,
            expression_key: selectedExpressionKey,
            talk_variant: talkVariant,
            nsfw: nsfwOn,
            prompt_suffix: effectivePromptSuffix || undefined,
            base_model: expressionEditModel || undefined,
            loras: expressionLorasForModel.length > 0
              ? expressionLorasForModel.map(({ path, scale }) => ({ path, scale }))
              : undefined,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.blocked || data.refused || data.failed) {
          throw new Error(describeLookStudioImageFailure(data, response.status));
        }
        if (!data.asset) throw new Error("Expression generation did not return an image.");
        await onRefreshData();
        setOutfitNotice(
          `Generated ${talkVariant ? "talking " : ""}${selectedExpressionKey.replace(/_/g, " ")} variant.`
        );
      } catch (error) {
        console.warn("expression generation failed", error);
        setOutfitNotice(error instanceof Error ? error.message : "Expression generation failed. Try a simpler source look.");
      } finally {
        setGeneratingExpression("idle");
      }
    },
    [characterId, characterName, expressionEditModel, expressionLorasForModel, expressionPromptSuffix, expressionRootAsset?.id, nsfwOn, onEditAsset, onRefreshData, selectedExpressionKey]
  );

  const buildPack = useCallback(
    (packId: ExpressionPackId, options?: { includeTalking?: boolean }) => {
      const pack = EXPRESSION_PACK_BY_ID.get(packId) ?? EXPRESSION_PACKS[0];
      const expressions = expressionsForPack(packId).map((expression) => expression.id);
      void generateExpressionVariant({
        expressionKeys: expressions,
        packLabel: pack.label,
        packPromptSuffix: pack.promptSuffix,
        includeTalking: options?.includeTalking,
      });
    },
    [generateExpressionVariant]
  );

  const retryExpressionJob = useCallback(
    (job: FailedExpressionJob) => {
      const readable =
        EXPRESSION_PALETTE.find((expression) => expression.id === job.expressionKey)?.label ??
        job.expressionKey.replace(/_/g, " ");
      void generateExpressionVariant({
        jobs: [{ expressionKey: job.expressionKey, talkVariant: job.talkVariant }],
        packLabel: `Retry · ${readable}${job.talkVariant ? " talking" : ""}`,
      });
    },
    [generateExpressionVariant]
  );

  const dismissFailedJobs = useCallback(() => {
    setFailedExpressionJobs([]);
  }, []);

  const buildFullSet = useCallback(
    (options?: { includeTalking?: boolean }) => {
      void generateExpressionVariant({
        expressionKeys: EXPRESSION_PALETTE.map((expression) => expression.id),
        packLabel: "Full set",
        packPromptSuffix:
          "maintain exact character continuity across the full portrait library, consistent glamour lighting, clean face readability",
        includeTalking: options?.includeTalking,
      });
    },
    [generateExpressionVariant]
  );

  const completeLookPack = useCallback(
    async (outfit: AvatarOutfit) => {
      const baseAssetId =
        outfit.expression_base_asset_id ??
        outfit.preview_asset_id ??
        outfit.slots.fullbody ??
        outfit.slots.top ??
        outfit.slots.bottom ??
        outfit.slots.extras ??
        outfit.slots.shoes ??
        null;
      if (!baseAssetId) {
        setOutfitNotice("This look needs a base portrait before it can be completed.");
        return;
      }
      const baseAsset = resolveAssetById(baseAssetId);
      if (!baseAsset || baseAsset.image_usable === false) {
        setOutfitNotice("This look's base portrait is missing or needs repair first.");
        return;
      }
      const expressions = { ...(outfit.expression_variants ?? {}), ...(baseAsset.expression_variants ?? {}) };
      const talks = { ...(outfit.talk_variants ?? {}), ...(baseAsset.talk_variants ?? {}) };
      const jobs: ExpressionGenerationJob[] = LOOK_PACK_REQUIRED_EXPRESSIONS.flatMap((key) => {
        const list: ExpressionGenerationJob[] = [];
        if (!expressions[key]) list.push({ expressionKey: key, talkVariant: false });
        if (!talks[key]) list.push({ expressionKey: key, talkVariant: true });
        return list;
      });
      if (jobs.length === 0) {
        setOutfitNotice(`${outfit.name} already has every required variant.`);
        return;
      }
      await onApplyOutfit(outfit);
      setActiveOutfitId(outfit.id);
      setOutfitNotice(`Completing ${outfit.name}: ${jobs.length} missing variant${jobs.length === 1 ? "" : "s"}.`);
      await generateExpressionVariant({
        baseAssetId,
        jobs,
        packLabel: `${outfit.name} completion`,
        packPromptSuffix: "same exact person, same outfit, same camera crop, expression-only changes, clean portrait continuity",
      });
    },
    [generateExpressionVariant, onApplyOutfit, resolveAssetById]
  );

  const saveCurrentLook = useCallback(async () => {
    const trimmedName = outfitName.trim();
    if (!trimmedName) {
      setOutfitNotice("Give the outfit a name first.");
      return;
    }
    if (!expressionRootAsset) {
      setOutfitNotice("Pick a base portrait before saving.");
      return;
    }
    setSavingOutfit(true);
    try {
      const outfit = await onSaveOutfit({
        name: trimmedName,
        tags: outfitTags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        slots: {
          top: null,
          bottom: null,
          shoes: null,
          extras: null,
          fullbody: expressionRootAsset.id,
        },
        expression_base_asset_id: expressionRootAsset.id,
        expression_variants: expressionRootAsset.expression_variants ?? {},
        talk_variants: expressionRootAsset.talk_variants ?? {},
      });
      if (outfit) {
        setActiveOutfitId(outfit.id);
        await onApplyOutfit(outfit);
      }
      setOutfitName("");
      setOutfitNotice("Saved look pack.");
    } catch (error) {
      console.warn("save outfit failed", error);
      setOutfitNotice("Could not save this outfit.");
    } finally {
      setSavingOutfit(false);
    }
  }, [expressionRootAsset, onApplyOutfit, onSaveOutfit, outfitName, outfitTags]);

  const handleApplyOutfit = useCallback(
    (outfit: AvatarOutfit) => {
      setActiveOutfitId(outfit.id);
      void onApplyOutfit(outfit);
    },
    [onApplyOutfit]
  );

  const handleDeleteOutfit = useCallback(
    async (outfitId: string) => {
      setDeletingOutfitId(outfitId);
      try {
        await onDeleteOutfit(outfitId);
        if (activeOutfitId === outfitId) setActiveOutfitId(null);
      } finally {
        setDeletingOutfitId(null);
      }
    },
    [activeOutfitId, onDeleteOutfit]
  );

  const handleDuplicateOutfit = useCallback(
    async (outfit: AvatarOutfit) => {
      setSavingOutfit(true);
      try {
        const duplicate = await onSaveOutfit({
          name: `${outfit.name} Copy`,
          tags: [...(outfit.tags ?? []), "duplicate"],
          slots: { ...outfit.slots },
          expression_base_asset_id: outfit.expression_base_asset_id ?? null,
          expression_variants: { ...(outfit.expression_variants ?? {}) },
          talk_variants: { ...(outfit.talk_variants ?? {}) },
        });
        if (duplicate) {
          setActiveOutfitId(duplicate.id);
          setOutfitNotice(`Duplicated ${outfit.name}.`);
        }
      } catch (error) {
        console.warn("duplicate outfit failed", error);
        setOutfitNotice("Could not duplicate that Look Pack.");
      } finally {
        setSavingOutfit(false);
      }
    },
    [onSaveOutfit]
  );

  const handleSaveAvatarProvider = useCallback(
    async (patch: Partial<LillySettings["avatar"]>) => {
      setSavingAvatarSettings("saving");
      try {
        await onSaveAvatarSettings(patch);
        setSavingAvatarSettings("ok");
        setAvatarNotice({ kind: "success", message: "Image provider saved." });
        window.setTimeout(() => setSavingAvatarSettings("idle"), 1800);
      } catch (error) {
        console.warn("avatar settings save failed", error);
        setSavingAvatarSettings("err");
        setAvatarNotice({ kind: "error", message: "Image provider save failed." });
        window.setTimeout(() => setSavingAvatarSettings("idle"), 2200);
      }
    },
    [onSaveAvatarSettings]
  );

  // ---- Cross-column links ----
  const handleEditAssetInWorkshop = useCallback(
    (assetId: string) => {
      onSelectAsset(assetId);
      setWorkshopMode("edit_selected");
      setNarrowTab("workshop");
    },
    [onSelectAsset]
  );

  const handleSaveAssetAsPack = useCallback(
    (assetId: string) => {
      onSelectAsset(assetId);
      setNarrowTab("library");
      setOutfitNotice("Name this look in the Save card at the bottom of the Library to save it as a pack.");
    },
    [onSelectAsset]
  );

  const handleSetAssetPrimary = useCallback(
    (assetId: string) => {
      onSelectAsset(assetId);
      void updateAssetMeta(assetId, {
        is_primary: true,
        expression_variant_of: "",
        expression_key: "",
        talk_variant: false,
      });
    },
    [onSelectAsset, updateAssetMeta]
  );

  const handleToggleAssetHidden = useCallback(
    (asset: AvatarAsset) => {
      void updateAssetMeta(asset.id, { hidden: !asset.hidden });
    },
    [updateAssetMeta]
  );

  const handleAssignExpressionAsset = useCallback(
    (assetId: string, expressionKey: string, options?: { talkVariant?: boolean }) => {
      if (!expressionRootAsset) {
        setAvatarNotice({ kind: "error", message: "Pick a root portrait before assigning expression slots." });
        return;
      }
      const source = resolveAssetById(assetId);
      const label = source?.category || source?.id || assetId;
      const slotType = options?.talkVariant ? "talking" : "face";
      const confirmed = window.confirm(`Assign ${label} to ${expressionKey} as a ${slotType} slot for ${expressionRootAsset.id}?`);
      if (!confirmed) return;
      setSavingAssetMetaId(assetId);
      void (async () => {
        try {
          const response = await fetch("/api/avatar/expression-slot/assign", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              asset_id: assetId,
              character_id: characterId,
              expression_base_asset_id: expressionRootAsset.id,
              expression_key: expressionKey,
              talk_variant: Boolean(options?.talkVariant),
            }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.detail || "Expression assignment failed");
          await onRefreshData();
          setAvatarNotice({ kind: "success", message: `Assigned ${expressionKey.replace(/_/g, " ")} ${slotType} slot.` });
        } catch (error) {
          setAvatarNotice({
            kind: "error",
            message: error instanceof Error ? error.message : "Expression assignment failed.",
          });
        } finally {
          setSavingAssetMetaId(null);
        }
      })();
      setSelectedExpressionKey(expressionKey);
    },
    [characterId, expressionRootAsset, onRefreshData, resolveAssetById]
  );

  const handleDeleteAsset = useCallback(
    async (assetId: string) => {
      const asset = resolveAssetById(assetId);
      const label = asset?.category ?? asset?.prompt?.slice(0, 32) ?? "this photo";
      const confirmed = window.confirm(`Delete ${label} from the local Library? This removes the image file and metadata.`);
      if (!confirmed) return;
      setSavingAssetMetaId(assetId);
      try {
        const response = await fetch(`/api/avatar/assets/${encodeURIComponent(assetId)}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ character_id: characterId }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "Delete failed");
        setAvatarNotice({ kind: "success", message: "Deleted photo from the local Library." });
        await onRefreshData();
      } catch (error) {
        setAvatarNotice({ kind: "error", message: error instanceof Error ? error.message : "Delete failed." });
      } finally {
        setSavingAssetMetaId(null);
      }
    },
    [characterId, onRefreshData, resolveAssetById]
  );

  const handleDeleteAssets = useCallback(
    async (assetIds: string[]) => {
      const uniqueIds = Array.from(new Set(assetIds.filter(Boolean)));
      if (uniqueIds.length === 0) return;
      const confirmed = window.confirm(
        `Delete ${uniqueIds.length} image${uniqueIds.length === 1 ? "" : "s"} from the local Library? This removes the image files and metadata.`
      );
      if (!confirmed) return;
      setSavingAssetMetaId(uniqueIds[0] ?? null);
      try {
        const response = await fetch("/api/avatar/assets/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ character_id: characterId, asset_ids: uniqueIds }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "Bulk delete failed");
        const deleted = Number(data.deleted ?? uniqueIds.length);
        setAvatarNotice({
          kind: "success",
          message: `Deleted ${deleted} image${deleted === 1 ? "" : "s"} from the local Library.`,
        });
        await onRefreshData();
      } catch (error) {
        setAvatarNotice({ kind: "error", message: error instanceof Error ? error.message : "Bulk delete failed." });
      } finally {
        setSavingAssetMetaId(null);
      }
    },
    [characterId, onRefreshData]
  );

  const handleOpenWorkshopFor = useCallback(
    (mode: WorkshopMode, expressionKey?: string) => {
      setWorkshopMode(mode);
      if (expressionKey) setSelectedExpressionKey(expressionKey);
      setNarrowTab("workshop");
    },
    []
  );

  const handleQuickSwitchModel = useCallback(
    (kind: "base" | "edit", endpoint: string) => {
      const trimmed = endpoint.trim();
      if (!trimmed) return;
      const patch: Partial<LillySettings["avatar"]> = { provider: isRunPodEndpoint(trimmed) ? "runpod" : "fal" };
      if (kind === "base") {
        if (nsfwOn) patch.nsfw_default_model = trimmed;
        else patch.default_model = trimmed;
      } else {
        if (nsfwOn) patch.nsfw_edit_model = trimmed;
        else patch.edit_model = trimmed;
      }
      void handleSaveAvatarProvider(patch);
    },
    [handleSaveAvatarProvider, nsfwOn]
  );

  const handleQuickRemoveLora = useCallback(
    (loraId: string) => {
      setExpressionLoras((prev) => {
        const next = prev.filter((entry) => entry.id !== loraId);
        // Persist locally + best-effort to backend so the SettingsModal
        // stays in sync.
        saveLoraSelection(next);
        void fetch("/api/avatar/loras", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ selection: next }),
        }).catch(() => undefined);
        return next;
      });
    },
    []
  );

  const headerSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(`${renderableAssets.length} photo${renderableAssets.length === 1 ? "" : "s"}`);
    parts.push(`${outfits.length} pack${outfits.length === 1 ? "" : "s"}`);
    return parts.join(" · ");
  }, [outfits.length, renderableAssets.length]);
  const currentTaskLabel = useMemo(() => {
    if (workshopMode === "new_base") return "New Look";
    if (workshopMode === "edit_selected") return "Remix";
    return "Expression Pack";
  }, [workshopMode]);
  const activeLookLabel = activeOutfit?.name || activeAsset?.category || activeAsset?.id || "No active look";
  const visualHealthLabel = avatarHealthSummary.total > 0 ? `${avatarHealthSummary.total} need review` : "Visuals clean";
  const activeGenerationBanner = useMemo(() => {
    const activeRunPodJob = runPodJobs.find((job) =>
      ["IN_QUEUE", "IN_PROGRESS", "RUNNING", "PROCESSING", "SUBMITTED"].includes(String(job.status || "").toUpperCase())
    );
    if (activeRunPodJob) {
      const status = String(activeRunPodJob.status || "IN_QUEUE").toUpperCase();
      const ready = runPodHealth?.workers?.ready ?? 0;
      const initializing = runPodHealth?.workers?.initializing ?? 0;
      const running = runPodHealth?.workers?.running ?? 0;
      const queued = runPodHealth?.jobs?.inQueue ?? 0;
      const workerDetail = runPodHealth?.error
        ? `RunPod health check failed: ${runPodHealth.error}`
        : `Workers: ${ready} ready, ${running} running, ${initializing} initializing. Queue: ${queued}.`;
      return {
        title: `RunPod job ${status}`,
        detail: `Job ${activeRunPodJob.id} is tracked in RunPod Jobs. ${workerDetail} If it stays queued, the endpoint needs an available worker or attached volume.`,
        tone: "amber" as const,
      };
    }
    if (generating) {
      return {
        title: "Generating a new look from scratch",
        detail: "Image request is running. The new image lands in Drafts/Look Library; it will not replace the hero portrait until you use it as base.",
        tone: "rose" as const,
      };
    }
    if (editing) {
      return {
        title: "Creating an edited variant",
        detail: "The selected look is being used as the source. The original image stays active; the output lands as a draft variant.",
        tone: "fuchsia" as const,
      };
    }
    if (generatingExpression !== "idle") {
      return {
        title: expressionProgress
          ? `${expressionProgress.label}: ${expressionProgress.current}`
          : "Building expression/talking variants",
        detail: expressionProgress
          ? `${expressionProgress.completed}/${expressionProgress.total} complete${
              expressionProgress.failed ? ` · ${expressionProgress.failed} failed` : ""
            }`
          : "Variants attach to the active hero portrait.",
        tone: "amber" as const,
      };
    }
    return null;
  }, [editing, expressionProgress, generating, generatingExpression, runPodHealth, runPodJobs]);

  if (!open) return null;

  const libraryColumn = (
    <LibraryColumn
      assets={assets}
      outfits={outfits}
      activeAssetId={activeAssetId}
      activeOutfitId={activeOutfitId}
      characterId={characterId}
      characterName={characterName}
      nsfwOn={nsfwOn}
      outfitName={outfitName}
      outfitTags={outfitTags}
      savingOutfit={savingOutfit}
      deletingOutfitId={deletingOutfitId}
      generatingPack={generatingExpression !== "idle"}
      assetFilter={assetFilter}
      lookPackFilter={lookPackFilter}
      onAssetFilterChange={setAssetFilter}
      onLookPackFilterChange={setLookPackFilter}
      onSelectAsset={onSelectAsset}
      onApplyOutfit={handleApplyOutfit}
      onCompleteOutfit={completeLookPack}
      onDuplicateOutfit={handleDuplicateOutfit}
      onDeleteOutfit={handleDeleteOutfit}
      onSaveCurrentLook={saveCurrentLook}
      onOutfitNameChange={setOutfitName}
      onOutfitTagsChange={setOutfitTags}
      expressionRootAsset={expressionRootAsset}
      onEditAssetInWorkshop={handleEditAssetInWorkshop}
      onSaveAssetAsPack={handleSaveAssetAsPack}
      onSetAssetPrimary={handleSetAssetPrimary}
      onToggleAssetHidden={handleToggleAssetHidden}
      onDeleteAsset={handleDeleteAsset}
      onDeleteAssets={handleDeleteAssets}
    />
  );

  const heroColumn = (
    <HeroPreviewColumn
      characterName={characterName}
      activeAsset={activeAsset}
      expressionRootAsset={expressionRootAsset}
      selectedExpressionKey={selectedExpressionKey}
      selectedExpressionPackId={selectedExpressionPackId}
      previewExpression={previewExpression}
      previewTalkingVariant={previewTalkingVariant}
      onSelectExpression={setSelectedExpressionKey}
      onSelectPack={setSelectedExpressionPackId}
      onPreviewStage={onPreviewStageExpression}
      onOpenWorkshopFor={handleOpenWorkshopFor}
      onAssignExpressionAsset={handleAssignExpressionAsset}
      resolveAssetById={resolveAssetById}
    />
  );

  const workshopColumn = (
    <WorkshopColumn
      characterName={characterName}
      nsfwOn={nsfwOn}
      generating={generating}
      editing={editing}
      loraSelection={expressionLoras}
      settings={settings}
      resolvedRoute={resolvedRoute}
      routeLoading={routeLoading}
      routeError={routeError}
      runPodJobs={runPodJobs}
      runPodHealth={runPodHealth}
      pirateJobs={pirateJobs}
      selectedAsset={activeAsset}
      expressionRootAsset={expressionRootAsset}
      selectedExpressionKey={selectedExpressionKey}
      selectedExpressionPackId={selectedExpressionPackId}
      expressionPromptSuffix={expressionPromptSuffix}
      generatingExpression={generatingExpression}
      expressionProgress={expressionProgress}
      failedJobs={failedExpressionJobs}
      savingAssetMetaId={savingAssetMetaId}
      mode={workshopMode}
      onChangeMode={setWorkshopMode}
      onOpenSettings={() => {
        setSettingsInitialSection("provider");
        setSettingsOpen(true);
      }}
      onQuickSwitchModel={handleQuickSwitchModel}
      onQuickRemoveLora={handleQuickRemoveLora}
      onGenerateBase={(prompt, tags, slot, options) => onGenerateBase(prompt, tags, slot, options)}
      onEditAsset={(assetId, prompt, tags, slot, options) => onEditAsset(assetId, prompt, tags, slot, options)}
      onRefreshRunPodJob={onRefreshRunPodJob}
      onImportRunPodJob={onImportRunPodJob}
      onPurgeRunPodQueue={onPurgeRunPodQueue}
      onRefreshPirateJob={onRefreshPirateJob}
      onSendPirateJob={onSendPirateJob}
      onImportPirateJob={onImportPirateJob}
      onUpdateAssetMeta={updateAssetMeta}
      onSelectExpressionPack={setSelectedExpressionPackId}
      onChangeExpressionPromptSuffix={setExpressionPromptSuffix}
      onGenerateExpression={(options) => void generateExpressionVariant({ talkVariant: options?.talkVariant ?? false })}
      onBuildPack={buildPack}
      onBuildFullSet={buildFullSet}
      onRetryFailedJob={retryExpressionJob}
      onDismissFailedJobs={dismissFailedJobs}
    />
  );

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-[var(--ink-900)]">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-2 md:px-6">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.32em] text-rose-200/85">Look Studio</div>
          <h2 className="mt-1 text-lg font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
            {characterName} &gt; Look Studio &gt; {activeLookLabel}
          </h2>
          <p className="mt-0.5 text-[10px] text-white/50">{headerSummary}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <LookStudioHeaderChip label="Character" value={characterName} />
            <LookStudioHeaderChip label="Active look" value={activeLookLabel} />
            <LookStudioHeaderChip label="Task" value={currentTaskLabel} />
            <LookStudioHeaderChip label="Provider" value={activeProviderPreset?.label ?? "Custom image endpoint"} />
            <LookStudioHeaderChip label="Adult" value={nsfwOn ? "On" : "Off"} tone={nsfwOn ? "rose" : "neutral"} />
            <LookStudioHeaderChip
              label="Health"
              value={visualHealthLabel}
              tone={avatarHealthSummary.total > 0 ? "amber" : "green"}
              onClick={avatarHealthSummary.total > 0 ? () => {
                setSettingsInitialSection("repair");
                setSettingsOpen(true);
              } : undefined}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleNsfw}
            aria-pressed={nsfwOn}
            title={nsfwOn ? "Adult image mode is on" : "Adult image mode is off"}
            className={`inline-flex min-w-[132px] items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
              nsfwOn
                ? "border-rose-400/60 bg-gradient-to-br from-rose-500/30 to-rose-700/20 text-rose-100 shadow-[0_0_24px_-6px_rgba(255,10,100,0.6)]"
                : "border-white/15 bg-white/[0.02] text-white/65 hover:text-white"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${nsfwOn ? "bg-rose-300 animate-pulse" : "bg-white/30"}`} />
            Adult Mode {nsfwOn ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsInitialSection("provider");
              setSettingsOpen(true);
            }}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            aria-label="Open Look Studio settings"
            title="Settings"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
          </button>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            aria-label="Close Look Studio (Esc)"
            title="Close (Esc)"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>

      <LookStudioWorkflowMap
        mode={workshopMode}
        activeAsset={activeAsset}
        expressionRootAsset={expressionRootAsset}
        providerLabel={activeProviderPreset?.label ?? "Custom image endpoint"}
        providerEndpoint={activeProviderEndpoint}
        providerAcceptsLoras={activeProviderAcceptsLoras}
        loraCount={expressionLoras.length}
        nsfwOn={nsfwOn}
        readyLooks={renderableAssets.length}
        packCount={outfits.length}
        repairCount={avatarHealthSummary.total}
      />

      {activeGenerationBanner && (
        <div className="border-b border-white/8 px-4 py-1 md:px-6">
          <LookStudioActivityBanner
            title={activeGenerationBanner.title}
            detail={activeGenerationBanner.detail}
            tone={activeGenerationBanner.tone}
            completed={expressionProgress?.completed}
            total={expressionProgress?.total}
          />
        </div>
      )}

      {/* Narrow-screen tab strip */}
      <div className="border-b border-white/8 bg-white/[0.015] px-4 py-2 lg:hidden">
        <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-0.5">
          {(
            [
              { id: "library", label: "Library" },
              { id: "hero", label: "Hero" },
              { id: "workshop", label: "Workshop" },
            ] as const
          ).map((tab) => {
            const active = narrowTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setNarrowTab(tab.id)}
                title={`Show ${tab.label} column.`}
                className={`flex-1 rounded-full px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                  active
                    ? "bg-gradient-to-br from-rose-500/85 to-amber-400/85 text-white shadow-[0_4px_14px_-4px_rgba(255,94,143,0.6)]"
                    : "text-white/65 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body — three columns at lg+, single tabbed column below */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden px-4 py-3 md:px-6 lg:grid-cols-[minmax(520px,0.98fr)_minmax(390px,0.78fr)_minmax(340px,390px)] xl:grid-cols-[minmax(570px,0.98fr)_minmax(440px,0.78fr)_minmax(360px,410px)]">
        <div className={`min-h-0 overflow-hidden ${narrowTab === "library" ? "" : "hidden"} lg:block`}>
          <div className="h-full overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">{libraryColumn}</div>
        </div>
        <div className={`min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose ${narrowTab === "hero" ? "" : "hidden"} lg:block`}>
          {heroColumn}
        </div>
        <div className={`min-h-0 overflow-hidden ${narrowTab === "workshop" ? "" : "hidden"} lg:block`}>
          {workshopColumn}
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        initialSection={settingsInitialSection}
        characterId={characterId}
        nsfwOn={nsfwOn}
        settings={settings}
        editing={editing}
        avatarHealthAssets={avatarHealthAssets}
        avatarHealthSummary={avatarHealthSummary}
        savingAssetMetaId={savingAssetMetaId}
        savingAvatarSettings={savingAvatarSettings}
        avatarNotice={avatarNotice}
        onClose={() => setSettingsOpen(false)}
        onSaveAvatarSettings={handleSaveAvatarProvider}
        onUpdateAssetMeta={updateAssetMeta}
        onRetryAsset={retryAvatarAsset}
        onRepairQueueChanged={onRefreshData}
      />

      <LookStudioToast outfitNotice={outfitNotice} avatarNotice={avatarNotice} />
    </div>
  );
});

interface LookStudioWorkflowMapProps {
  mode: WorkshopMode;
  activeAsset: AvatarAsset | null;
  expressionRootAsset: AvatarAsset | null;
  providerLabel: string;
  providerEndpoint: string;
  providerAcceptsLoras: boolean;
  loraCount: number;
  nsfwOn: boolean;
  readyLooks: number;
  packCount: number;
  repairCount: number;
}

function LookStudioHeaderChip({
  label,
  value,
  tone = "neutral",
  onClick,
}: {
  label: string;
  value: string;
  tone?: "neutral" | "rose" | "amber" | "green";
  onClick?: () => void;
}) {
  const toneClass =
    tone === "rose"
      ? "border-rose-300/30 bg-rose-500/10 text-rose-50"
      : tone === "amber"
        ? "border-amber-300/30 bg-amber-400/10 text-amber-50"
        : tone === "green"
          ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-50"
          : "border-white/10 bg-white/[0.035] text-white/70";
  const className = `max-w-[220px] truncate rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] ${toneClass}`;
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${className} transition hover:bg-white/10`} title={`${label}: ${value}. Open details.`}>
        {label}: {value}
      </button>
    );
  }
  return (
    <span className={className} title={`${label}: ${value}`}>
      {label}: {value}
    </span>
  );
}

function LookStudioWorkflowMap({
  mode,
  activeAsset,
  expressionRootAsset,
  providerLabel,
  providerEndpoint,
  providerAcceptsLoras,
  loraCount,
  nsfwOn,
  readyLooks,
  packCount,
  repairCount,
}: LookStudioWorkflowMapProps) {
  const operation =
    mode === "new_base"
      ? "New look from prompt"
      : mode === "edit_selected"
        ? "Remix selected look"
        : "Build face/talk variants";
  const sourceValue =
    mode === "new_base"
      ? "Prompt only"
      : mode === "edit_selected"
        ? activeAsset
          ? "Selected source"
          : "Missing source"
        : expressionRootAsset
          ? "Hero portrait"
          : "Missing hero";
  const sourceDetail =
    mode === "new_base"
      ? `${readyLooks} ready looks · ${packCount} packs`
      : mode === "edit_selected"
        ? activeAsset
          ? `${activeAsset.category ?? "selected"} · original preserved`
          : "Pick a Library look before remixing"
        : expressionRootAsset
          ? `${expressionRootAsset.category ?? "active"} · variants attach here`
          : "Pick a base portrait before face/talk";
  const sourceTone =
    mode === "edit_selected" && !activeAsset
      ? "warning"
      : mode === "expression_pack" && !expressionRootAsset
        ? "warning"
        : mode === "new_base"
          ? "rose"
          : mode === "edit_selected"
            ? "fuchsia"
            : "amber";
  const output =
    mode === "new_base"
      ? "Adds new library look"
      : mode === "edit_selected"
        ? "Adds variant, keeps original"
        : "Attaches expressions";
  const providerTone = nsfwOn && providerLabel.toLowerCase().includes("ideogram")
    ? "warning"
    : providerAcceptsLoras
      ? "ready"
      : "limited";
  const providerDetail = `${providerAcceptsLoras ? `${loraCount} LoRA${loraCount === 1 ? "" : "s"} available` : "LoRA stack ignored"} · ${providerEndpoint}`;
  const healthDetail = nsfwOn
    ? isRunPodEndpoint(providerEndpoint)
      ? "Adult mode on · RunPod private lane"
      : "Adult mode on · FAL can still refuse"
    : "SFW mode";
  return (
    <div className="border-b border-white/8 bg-white/[0.01] px-4 py-1 md:px-6">
      <div className="flex flex-wrap gap-1.5">
        <WorkflowMapCard label="Input" value={sourceValue} detail={sourceDetail} tone={sourceTone} />
        <WorkflowMapCard label="Current job" value={operation} detail={output} tone={mode === "new_base" ? "rose" : mode === "edit_selected" ? "fuchsia" : "amber"} />
        <WorkflowMapCard
          label="Provider"
          value={providerLabel}
          detail={providerDetail}
          tone={providerTone}
        />
        <WorkflowMapCard
          label="Health"
          value={repairCount > 0 ? `${repairCount} need review` : "Visuals clean"}
          detail={healthDetail}
          tone={repairCount > 0 ? "warning" : "ready"}
        />
      </div>
    </div>
  );
}

interface WorkflowMapCardProps {
  label: string;
  value: string;
  detail: string;
  tone: "neutral" | "rose" | "fuchsia" | "amber" | "ready" | "limited" | "warning";
}

function WorkflowMapCard({ label, value, detail, tone }: WorkflowMapCardProps) {
  const toneClass =
    tone === "rose"
      ? "border-rose-300/25 bg-rose-500/[0.08]"
      : tone === "fuchsia"
        ? "border-fuchsia-300/25 bg-fuchsia-500/[0.08]"
        : tone === "amber" || tone === "warning"
          ? "border-amber-300/25 bg-amber-400/[0.08]"
          : tone === "ready"
            ? "border-emerald-300/20 bg-emerald-400/[0.06]"
            : tone === "limited"
              ? "border-white/10 bg-white/[0.025]"
              : "border-white/8 bg-white/[0.018]";
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.14em] text-white/72 ${toneClass}`}
      title={`${label}: ${value}. ${detail}`}
    >
      <span className="font-semibold text-white/40">{label}</span>
      <span className="max-w-[190px] truncate font-semibold text-white/85">{value}</span>
      <span className="hidden max-w-[260px] truncate text-white/45 xl:inline">{detail}</span>
    </span>
  );
}

interface LookStudioActivityBannerProps {
  title: string;
  detail: string;
  tone: "rose" | "fuchsia" | "amber";
  completed?: number;
  total?: number;
}

function LookStudioActivityBanner({ title, detail, tone, completed, total }: LookStudioActivityBannerProps) {
  const toneClass =
    tone === "amber"
      ? "border-amber-300/30 bg-amber-400/10 text-amber-50"
      : tone === "fuchsia"
        ? "border-fuchsia-300/30 bg-fuchsia-500/10 text-fuchsia-50"
        : "border-rose-300/30 bg-rose-500/10 text-rose-50";
  const progress = typeof completed === "number" && typeof total === "number" && total > 0
    ? Math.max(0, Math.min(100, Math.round((completed / total) * 100)))
    : null;
  return (
    <div className={`rounded-full border px-3 py-1 ${toneClass}`}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full border border-current bg-current/20" />
        <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.2em] opacity-75">Running</span>
        <span className="min-w-0 truncate text-[11px] font-semibold text-white">{title}</span>
        <span className="hidden min-w-0 truncate text-[10px] opacity-65 md:inline">{detail}</span>
        {progress !== null && (
          <span className="ml-auto h-1 w-40 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full rounded-full bg-current transition-all duration-300" style={{ width: `${progress}%` }} />
          </span>
        )}
      </div>
    </div>
  );
}
