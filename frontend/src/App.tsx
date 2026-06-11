import { Suspense, lazy, useState, useEffect, useCallback, useRef, useMemo } from "react";
import { ChatPanel } from "./components/ChatPanel";
import { LillyControlRail } from "./components/LillyControlRail";
import { LillyStage } from "./components/LillyStage";
import { PresenceDialogue } from "./components/presence/PresenceDialogue";
import { PresenceDock } from "./components/presence/PresenceDock";
import { PresenceHistoryDrawer } from "./components/presence/PresenceHistoryDrawer";
import { useChat } from "./hooks/useChat";
import { useAudioQueue } from "./hooks/useAudioQueue";
import { useVoice } from "./hooks/useVoice";
import type {
  AvatarAsset,
  AvatarOutfit,
  Character,
  CharacterState,
  ChatMessage,
  LillySettings,
  ModelInfo,
  PirateJobImportPayload,
  PirateJobNotice,
  ShadowMemoryProfile,
  WardrobeAction,
} from "./types";
import { LOOK_PACK_REQUIRED_EXPRESSIONS } from "./data/expressionPalette";
import { extractPirateConceptTokens, isPirateEndpoint, pirateConceptTokenTextFromLoras, type SelectedLora } from "./data/imageProviders";
import { PIRATE_FRAMING_PROMPTS, styleById, type PirateImageRequestPayload, type PiratePromptDraftPayload } from "./data/pirateDiffusionPresets";
import { conceptPresetById, renderDefaultsForConcept } from "./data/pirateConceptCatalog";

const LookStudioWorkspace = lazy(() =>
  import("./components/lookstudio/LookStudioWorkspace").then((m) => ({ default: m.LookStudioWorkspace }))
);

type InputSource = "text" | "voice" | "system";
type StageStyle = "portrait" | "live2d" | "vrm";
type PirateLookGenerationOptions = {
  loras?: SelectedLora[];
  baseModel?: string;
  conceptTokens?: string[];
  sampler?: string;
  steps?: number;
  guidance?: number;
  karras?: boolean;
  clipskip?: number;
  vae?: string;
  images?: number;
  throwOnError?: boolean;
  kind?: string;
  expressionKey?: string;
  expressionBaseAssetId?: string;
  talkVariant?: boolean;
};

const IDLE_DELAY_BY_MODE: Record<string, number> = {
  off: 0,
  light: 180_000,
  playful: 120_000,
  active_companion: 75_000,
};

const IDLE_PROMPT_BANK: Record<string, string[]> = {
  off: [],
  light: [
    "The user has been quiet for a while. Send one short, warm, low-pressure message that feels natural and easy.",
    "Check in gently with one brief line that feels affectionate and calm, not needy or attention-seeking.",
    "Send one small, playful nudge that feels casual and human, then leave space.",
  ],
  playful: [
    "The user has been quiet for a while. Send one short, flirty, playful line that feels fun and easygoing.",
    "Break the silence with one teasing little message that feels inviting, not pushy.",
    "Send a quick playful check-in with a little spark and personality, then stop.",
  ],
  active_companion: [
    "The user has been away for a bit. Send one short companion-style message that feels warm, fun, and connected.",
    "Offer one small thought or question that feels like natural ongoing company, not an attention grab.",
    "Send one brief flirty companion check-in that feels alive and continuous without sounding needy.",
  ],
};

const STAGE_PRESET_VALUES: Record<
  string,
  { stage_zoom: number; stage_framing: "full" | "half"; stage_background: string }
> = {
  default: { stage_zoom: 1.05, stage_framing: "half", stage_background: "transparent" },
  close: {
    stage_zoom: 1.18,
    stage_framing: "half",
    stage_background: "linear-gradient(180deg,#1a1016,#2e1a23 45%,#4a2234)",
  },
  soft_portrait: {
    stage_zoom: 1.12,
    stage_framing: "half",
    stage_background: "linear-gradient(180deg,#140c24,#1f1234 55%,#2a1942)",
  },
  playful: {
    stage_zoom: 1.08,
    stage_framing: "full",
    stage_background: "linear-gradient(180deg,#0c1b28,#132034 50%,#182a40)",
  },
};

function isUsableAsset(asset: AvatarAsset | null | undefined): asset is AvatarAsset {
  return asset != null && asset.image_usable !== false;
}

function chooseDisplayAssetId(assets: AvatarAsset[], preferredId?: string | null): string | null {
  if (preferredId) {
    const preferredAsset = assets.find((asset) => asset.id === preferredId);
    if (isUsableAsset(preferredAsset)) {
      return preferredAsset.id;
    }
  }

  const usableAssets = assets.filter(isUsableAsset);
  const candidates = usableAssets.length ? usableAssets : assets;
  if (!candidates.length) return null;

  return (
    candidates.find((asset) => asset.is_primary)?.id ??
    candidates.find((asset) => asset.category === "canonical")?.id ??
    candidates[0]?.id ??
    null
  );
}

function formatVisualLabel(value?: string | null): string {
  return String(value || "")
    .replace(/[_-]+/g, " ")
    .trim();
}

function computeTextReplyPulseMs(text: string): number {
  const normalized = String(text || "").trim();
  if (!normalized) return 900;

  const words = normalized.split(/\s+/).filter(Boolean).length;
  const sentenceCount = Math.max(1, normalized.split(/[.!?]+/).filter((part) => part.trim()).length);
  const emphasisBoost =
    (normalized.includes("...") ? 120 : 0) +
    ((normalized.match(/[!?]/g) || []).length * 45);

  return Math.max(
    650,
    Math.min(
      2200,
      420 + words * 55 + sentenceCount * 140 + emphasisBoost,
    ),
  );
}

function extractPirateImageRequest(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const imageNoun = "(?:image|picture|pic|photo|portrait|look|selfie|shot)";
  const imageVerb = "(?:generate|make|create|draw|render|take|show|send)";
  const patterns = [
    new RegExp(`^\\/(?:image|img|pic|picture|pirate|render)\\s+(.+)`, "i"),
    new RegExp(`^(?:please\\s+)?${imageVerb}\\s+(?:me\\s+|us\\s+)?(?:an?\\s+)?${imageNoun}\\s*(?:of\\s+|for\\s+|with\\s+)?(.+)`, "i"),
    new RegExp(`^(?:can|could|would|will)\\s+you\\s+(?:please\\s+)?${imageVerb}\\s+(?:me\\s+|us\\s+)?(?:an?\\s+)?${imageNoun}\\s*(?:of\\s+|for\\s+|with\\s+)?(.+)`, "i"),
    new RegExp(`^(?:can|could)\\s+i\\s+(?:get|have|see)\\s+(?:an?\\s+)?${imageNoun}\\s*(?:of\\s+|with\\s+)?(.+)`, "i"),
    new RegExp(`^i\\s+(?:want|need|would\\s+like)\\s+(?:you\\s+to\\s+)?${imageVerb}\\s+(?:me\\s+|us\\s+)?(?:an?\\s+)?${imageNoun}\\s*(?:of\\s+|for\\s+|with\\s+)?(.+)`, "i"),
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    const request = match?.[1]
      ?.replace(/\bplease[.!?]*$/i, "")
      .replace(/[.!?]+$/g, "")
      .trim();
    if (request) return request;
  }
  return null;
}

function computeExtendedTextReplyPulseDeadline(
  currentDeadlineMs: number,
  text: string,
  nowMs: number = Date.now(),
): number {
  const duration = computeTextReplyPulseMs(text);
  if (currentDeadlineMs <= nowMs) {
    return nowMs + duration;
  }
  return Math.max(currentDeadlineMs, nowMs + 160) + Math.round(duration * 0.72);
}

function readStoredNsfwPreference(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("lilly.nsfw");
}

function readAdultGateAccepted(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("lilly.adult_gate_accepted") === "1";
}

function readStoredLayoutPreference(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("lilly.ui_layout");
}

function resolveLive2DExpression(model: ModelInfo | null, expression: string | null | undefined): string {
  const normalized = String(expression || "").trim();
  if (!normalized) return "neutral";
  if (model?.type !== "live2d") return normalized;
  return model.expression_mapping?.[normalized] || normalized;
}

function buildFallbackCharacterState(
  prev: CharacterState | null,
  visualPatch: Partial<NonNullable<CharacterState["visual_state"]>>,
): CharacterState {
  return {
    trust: prev?.trust ?? 0,
    affection: prev?.affection ?? 0,
    mood: prev?.mood ?? "neutral",
    energy: prev?.energy ?? 0.7,
    relationship_summary: prev?.relationship_summary ?? "",
    updated_at: prev?.updated_at ?? null,
    visual_state: {
      asset_id: prev?.visual_state?.asset_id ?? null,
      outfit_id: prev?.visual_state?.outfit_id ?? null,
      outfit_name: prev?.visual_state?.outfit_name ?? "",
      category: prev?.visual_state?.category ?? null,
      expression: prev?.visual_state?.expression ?? null,
      source: prev?.visual_state?.source ?? "",
      updated_at: new Date().toISOString(),
      ...visualPatch,
    },
  };
}

function normalizePirateJob(
  data: Record<string, unknown>,
  fallback: {
    kind: PirateJobNotice["kind"];
    prompt?: string;
    importPayload?: PirateJobImportPayload;
  },
): PirateJobNotice {
  const request = typeof data.request === "object" && data.request !== null
    ? data.request as PirateJobNotice["request"]
    : undefined;
  const localRecord = typeof data.local_record === "object" && data.local_record !== null
    ? data.local_record as PirateJobNotice["local_record"]
    : Array.isArray(data.assets)
      ? { assets: data.assets as NonNullable<PirateJobNotice["local_record"]>["assets"] }
    : undefined;
  const telegram = typeof data.telegram === "object" && data.telegram !== null
    ? data.telegram as PirateJobNotice["telegram"]
    : undefined;
  const postprocess = Array.isArray(data.postprocess)
    ? data.postprocess as PirateJobNotice["postprocess"]
    : undefined;
  const id = String(data.id || data.job_id || "").trim();
  return {
    id: id || "pirate-draft",
    status: String(data.status || "SUBMITTED"),
    kind: fallback.kind,
    prompt: String(data.prompt || request?.prompt || fallback.prompt || "").trim(),
    created_at: typeof data.created_at === "string" ? data.created_at : new Date().toISOString(),
    updated_at: typeof data.updated_at === "string" ? data.updated_at : new Date().toISOString(),
    error: typeof data.error === "string" ? data.error : null,
    warning: typeof data.warning === "string" ? data.warning : null,
    imported_asset_id: typeof data.imported_asset_id === "string" ? data.imported_asset_id : null,
    import_payload: fallback.importPayload,
    request,
    local_record: localRecord,
    telegram,
    postprocess,
    graydient_response: typeof data.graydient_response === "object" && data.graydient_response !== null
      ? data.graydient_response as Record<string, unknown>
      : undefined,
    graydient_status: typeof data.graydient_status === "object" && data.graydient_status !== null
      ? data.graydient_status as Record<string, unknown>
      : undefined,
  };
}

function shouldPollPirateJob(job: PirateJobNotice): boolean {
  const status = String(job.status || "").toUpperCase();
  if (
    status === "SUBMITTED" ||
    status === "TELEGRAM_SENT" ||
    status === "TELEGRAM_READY" ||
    status === "TELEGRAM_QUEUED" ||
    status === "TELEGRAM_WAITING"
  ) {
    return true;
  }
  return Boolean(job.postprocess?.some((entry) => String(entry.status || "").toUpperCase() === "TELEGRAM_SENT"));
}

function resolvePirateEndpoint(endpoint?: string | null): string {
  const normalized = String(endpoint || "").trim();
  return isPirateEndpoint(normalized) ? normalized : "graydient:render";
}

function pirateRouteFromEndpoint(endpoint?: string | null): string {
  return resolvePirateEndpoint(endpoint).replace(/^graydient:/, "").replace(/^pirate:/, "") || "render";
}

function buildPirateLookPrompt(prompt: string, options?: PirateLookGenerationOptions): string {
  const basePrompt = prompt.trim();
  const modelAndHelperText = [
    ...(options?.conceptTokens ?? []),
    pirateConceptTokenTextFromLoras(options?.loras),
  ]
    .filter(Boolean)
    .join(" ");
  const tokens = extractPirateConceptTokens(modelAndHelperText);
  const seen = new Set<string>();
  const uniqueTokens = tokens.filter((token) => {
    if (basePrompt.includes(token) || seen.has(token)) return false;
    seen.add(token);
    return true;
  });
  return [uniqueTokens.join(" "), basePrompt].filter(Boolean).join(", ");
}

function App() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedCharId, setSelectedCharId] = useState("");
  const [currentExpression, setCurrentExpression] = useState("neutral");
  const [currentModelExpression, setCurrentModelExpression] = useState("neutral");
  const [resolvedPortraitExpression, setResolvedPortraitExpression] = useState<string | null>(null);
  const [stageExpressionPreview, setStageExpressionPreview] = useState<string | null>(null);
  const [stageTalkingPreview, setStageTalkingPreview] = useState(false);
  const [textReplyTalking, setTextReplyTalking] = useState(false);
  const [userTyping, setUserTyping] = useState(false);
  const [characterState, setCharacterState] = useState<CharacterState | null>(null);
  const [settings, setSettings] = useState<LillySettings | null>(null);
  const [memoryProfile, setMemoryProfile] = useState<ShadowMemoryProfile | null>(null);
  const [avatarAssets, setAvatarAssets] = useState<AvatarAsset[]>([]);
  const [avatarOutfits, setAvatarOutfits] = useState<AvatarOutfit[]>([]);
  const [activeAssetId, setActiveAssetId] = useState<string | null>(null);
  const [generatingAsset, setGeneratingAsset] = useState(false);
  const [editingAsset, setEditingAsset] = useState(false);
  const [pirateJobs, setPirateJobs] = useState<PirateJobNotice[]>([]);
  // Only image jobs created during this app session belong inline in the chat.
  // History jobs still load (for Look Studio) but must not surface as "new"
  // images when the user scrolls — gate inline cards by this timestamp plus any
  // job IDs the user actually generated this session. Declared here (before the
  // chatPirateJobs useMemo that reads them) so the memo never hits the TDZ.
  const pirateSessionStartRef = useRef<number>(Date.now());
  const pirateSessionJobIdsRef = useRef(new Set<string>());
  const [pirateSeedRequest, setPirateSeedRequest] = useState<{ id: number; text: string } | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ kind: "success" | "error" | "info"; message: string } | null>(null);
  const [visualNotice, setVisualNotice] = useState<string | null>(null);
  const [rightColumnOpen, setRightColumnOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.innerWidth >= 1280;
  });
  const [reactionByMessage, setReactionByMessage] = useState<Record<number, string>>({});
  const [lookStudioOpen, setLookStudioOpen] = useState(false);
  // Presence mode — full-bleed visual-novel layout. localStorage gives an
  // instant boot value (no classic-layout flash); the backend
  // experience.ui_layout (same UI-pref channel as ui_theme) is adopted once
  // when no local preference exists, and both are written on toggle.
  const [presenceOn, setPresenceOn] = useState<boolean>(() => readStoredLayoutPreference() === "presence");
  const [layoutPrefReady, setLayoutPrefReady] = useState<boolean>(() => readStoredLayoutPreference() !== null);
  const [adultGateAccepted, setAdultGateAccepted] = useState(readAdultGateAccepted);
  // NSFW toggle is shared with backend prompt and image-generation config.
  // Do not overwrite backend settings until local state is initialized.
  // This is an adult companion app, so NSFW is ON by default — only an explicit
  // stored "0" turns it off. (A fresh/cleared state should NOT silently send
  // SFW-built prompts with forced clothing + nudity-blocking negatives.)
  const [nsfwOn, setNsfwOn] = useState<boolean>(() => readStoredNsfwPreference() !== "0");
  const [nsfwConfigReady, setNsfwConfigReady] = useState<boolean>(() => readStoredNsfwPreference() !== null);
  // Inline chat cards: only jobs the user generated this session, or jobs
  // created after the app mounted. Prevents days-old history renders (loaded for
  // Look Studio) from appearing as "new" images when scrolling the chat.
  const chatPirateJobs = useMemo(() => {
    const sessionStart = pirateSessionStartRef.current;
    return pirateJobs.filter((job) => {
      if (pirateSessionJobIdsRef.current.has(job.id)) return true;
      const created = Date.parse(String(job.created_at || ""));
      return Number.isFinite(created) && created >= sessionStart;
    });
  }, [pirateJobs]);
  // In-flight image jobs — shown as a badge on the presence history drawer's
  // collapsed tab so generation progress stays visible in full-bleed mode.
  const activePirateJobCount = useMemo(
    () => chatPirateJobs.filter(shouldPollPirateJob).length,
    [chatPirateJobs]
  );

  const refreshPirateJobs = useCallback(async () => {
    if (!selectedCharId) return;
    try {
      const response = await fetch(`/api/image/pirate/jobs?limit=12&character_id=${encodeURIComponent(selectedCharId)}`);
      const data = await response.json().catch(() => ({}));
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      setPirateJobs((prev) => {
        const previousById = new Map(prev.map((job) => [job.id, job]));
        return jobs.map((job: Record<string, unknown>) => {
          const id = String(job.id || job.job_id || "").trim();
          const previous = previousById.get(id);
          const request = job.request as Record<string, unknown> | undefined;
          const client = (request?.metadata as Record<string, unknown> | undefined)?.client as Record<string, unknown> | undefined;
          const prompt = previous?.prompt ?? String(request?.prompt || "");
          const tags = Array.isArray(request?.tags)
            ? request.tags.map((tag) => String(tag)).filter(Boolean)
            : Array.isArray(client?.tags)
              ? client.tags.map((tag) => String(tag)).filter(Boolean)
              : ["pirate", "draft"];
          const importPayload = previous?.import_payload ?? {
            character_id: String(request?.character_id || client?.character_id || selectedCharId || "lilly"),
            prompt,
            tags,
            slot: typeof request?.slot === "string" ? request.slot : typeof client?.slot === "string" ? client.slot : "fullbody",
            kind: typeof request?.kind === "string" ? request.kind : typeof client?.kind === "string" ? client.kind : "base",
            expression_key: typeof request?.expression_key === "string" ? request.expression_key : typeof client?.expression_key === "string" ? client.expression_key : undefined,
            expression_variant_of: typeof request?.expression_variant_of === "string" ? request.expression_variant_of : typeof client?.expression_variant_of === "string" ? client.expression_variant_of : undefined,
            talk_variant: typeof request?.talk_variant === "boolean" ? request.talk_variant : typeof client?.talk_variant === "boolean" ? client.talk_variant : undefined,
          };
          const normalized = normalizePirateJob(job, {
            kind: previous?.kind ?? String(importPayload.kind || "base"),
            prompt,
            importPayload,
          });
          return {
            ...normalized,
            import_payload: previous?.import_payload ?? normalized.import_payload ?? importPayload,
            imported_asset_id: previous?.imported_asset_id ?? normalized.imported_asset_id ?? null,
          };
        });
      });
    } catch {
      // Pirate history is optional; the app can still chat and use other providers.
    }
  }, [selectedCharId]);

  useEffect(() => {
    if (!selectedCharId) return;
    void refreshPirateJobs();
  }, [refreshPirateJobs, selectedCharId]);

  useEffect(() => {
    if (!lookStudioOpen) return;
    void refreshPirateJobs();
  }, [lookStudioOpen, refreshPirateJobs]);

  useEffect(() => {
    document.documentElement.classList.toggle("nsfw-on", nsfwOn);
    if (!nsfwConfigReady) return;
    try {
      window.localStorage.setItem("lilly.nsfw", nsfwOn ? "1" : "0");
    } catch { /* ignore quota / private mode */ }
    // Best-effort sync to backend so system prompts can react. If the server
    // doesn't know about this field yet it just ignores it harmlessly.
    void fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ experience: { nsfw_on: nsfwOn } }),
    }).catch(() => { /* offline / not yet implemented is fine */ });
  }, [nsfwConfigReady, nsfwOn]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.uiTheme = settings?.experience?.ui_theme || "rose";
    root.dataset.uiBackdrop = settings?.experience?.ui_backdrop || "ambient";
    root.dataset.uiDensity = settings?.experience?.ui_density || "comfortable";
  }, [settings?.experience?.ui_backdrop, settings?.experience?.ui_density, settings?.experience?.ui_theme]);

  const acceptAdultGate = useCallback(() => {
    try {
      window.localStorage.setItem("lilly.adult_gate_accepted", "1");
    } catch { /* ignore quota / private mode */ }
    setAdultGateAccepted(true);
  }, []);

  useEffect(() => {
    if (!settings || nsfwConfigReady) return;
    setNsfwOn(Boolean(settings.experience?.nsfw_on));
    setNsfwConfigReady(true);
  }, [nsfwConfigReady, settings]);

  // Adopt the backend layout preference once if this browser has no local one.
  useEffect(() => {
    if (!settings || layoutPrefReady) return;
    setPresenceOn((settings.experience?.ui_layout ?? "classic") === "presence");
    setLayoutPrefReady(true);
  }, [layoutPrefReady, settings]);

  useEffect(() => {
    if (!visualNotice) return;
    const timeout = window.setTimeout(() => setVisualNotice(null), 3600);
    return () => window.clearTimeout(timeout);
  }, [visualNotice]);

  const { messages, totalMessageCount, loading, streamingText, sendMessage, retryLast, loadHistory, clearMessages, setOnSentence, setOnAudio, setOnAudioUnavailable, setOnWardrobeAction, setOnLiveExpression, abortActiveResponse } =
    useChat();
  const { listening, supported: voiceSupported, startListening, stopListening } = useVoice();
  const { speaking, pendingSpeech, addSentence, addAudio, markAudioUnavailable, clearQueue, getAudioLevels, getPendingSpeechLevel, setOnExpressionChange, setNeutralExpression } = useAudioQueue();

  const idleTimerRef = useRef<number | null>(null);
  const loadedCharacterScopeRef = useRef<string | null>(null);
  const selectedCharIdRef = useRef("");
  const desktopRefreshRequestRef = useRef(0);
  const characterScopeRequestRef = useRef(0);
  const didInitialDesktopRefreshRef = useRef(false);
  const currentTurnVoiceEnabledRef = useRef(false);
  const hiddenTurnInFlightRef = useRef(false);
  const userTurnInFlightRef = useRef(false);
  const wasUserTypingRef = useRef(false);
  const stageExpressionPreviewRef = useRef<string | null>(null);
  const autoPiratePostprocessRef = useRef(new Set<string>());
  // Tracks jobs already auto-imported so the poll effect imports each completed
  // job's result exactly once — no Look Studio round-trip.
  const autoPirateImportRef = useRef(new Set<string>());
  const textReplyTalkingTimeoutRef = useRef<number | null>(null);
  const textReplyTalkingDeadlineRef = useRef<number>(0);
  const applyStagePreviewState = useCallback((expression: string | null, options?: { talkVariant?: boolean }) => {
    stageExpressionPreviewRef.current = expression;
    setStageExpressionPreview(expression);
    setStageTalkingPreview(Boolean(expression && options?.talkVariant));
  }, []);

  const clearTextReplyTalking = useCallback(() => {
    if (textReplyTalkingTimeoutRef.current) {
      clearTimeout(textReplyTalkingTimeoutRef.current);
      textReplyTalkingTimeoutRef.current = null;
    }
    textReplyTalkingDeadlineRef.current = 0;
    setTextReplyTalking(false);
  }, []);

  const scheduleTextReplyTalking = useCallback((text: string) => {
    const now = Date.now();
    const nextDeadline = computeExtendedTextReplyPulseDeadline(
      textReplyTalkingDeadlineRef.current,
      text,
      now,
    );
    textReplyTalkingDeadlineRef.current = nextDeadline;
    setTextReplyTalking(true);
    if (textReplyTalkingTimeoutRef.current) {
      clearTimeout(textReplyTalkingTimeoutRef.current);
    }
    textReplyTalkingTimeoutRef.current = window.setTimeout(() => {
      const remaining = textReplyTalkingDeadlineRef.current - Date.now();
      if (remaining > 40) {
        textReplyTalkingTimeoutRef.current = window.setTimeout(() => {
          textReplyTalkingTimeoutRef.current = null;
          textReplyTalkingDeadlineRef.current = 0;
          setTextReplyTalking(false);
        }, remaining);
        return;
      }
      textReplyTalkingTimeoutRef.current = null;
      textReplyTalkingDeadlineRef.current = 0;
      setTextReplyTalking(false);
    }, Math.max(80, nextDeadline - now));
  }, []);

  useEffect(() => {
    selectedCharIdRef.current = selectedCharId;
  }, [selectedCharId]);

  const selectedChar = useMemo(
    () => characters.find((c) => c.id === selectedCharId),
    [characters, selectedCharId]
  );
  const charName = selectedChar?.name || "Companion";

  const selectedModel = useMemo(() => {
    if (!selectedChar?.live2d_model) return null;
    return models.find((m) => m.id === selectedChar.live2d_model && m.capabilities?.load_ready !== false) ?? null;
  }, [selectedChar, models]);

  const live2dModels = useMemo(() => {
    const scoreModel = (model: ModelInfo) => {
      const capabilities = model.capabilities;
      return (
        (capabilities?.has_lipsync ? 100 : 0) +
        (capabilities?.has_physics ? 40 : 0) +
        (capabilities?.has_pose ? 20 : 0) +
        Math.min(capabilities?.expression_count ?? 0, 20) +
        Math.min(capabilities?.motion_count ?? 0, 20)
      );
    };
    return models
      .filter((model) => model.type === "live2d")
      .filter((model) => model.capabilities?.load_ready !== false)
      .sort((a, b) => {
        if (a.id === selectedChar?.live2d_model) return -1;
        if (b.id === selectedChar?.live2d_model) return 1;
        return scoreModel(b) - scoreModel(a) || a.id.localeCompare(b.id);
      });
  }, [models, selectedChar?.live2d_model]);
  const vrmModel = useMemo(() => models.find((m) => m.type === "vrm") ?? null, [models]);
  const resolveSelectedLive2DExpression = useCallback(
    (expression: string | null | undefined) => resolveLive2DExpression(selectedModel, expression),
    [selectedModel]
  );

  const showStatus = useCallback((kind: "success" | "error" | "info", message: string) => {
    setStatusNotice({ kind, message });
  }, []);

  // Voice replay/regenerate per message. First play synthesizes via /api/tts and
  // caches the audio by message text; later plays replay from cache instantly.
  // "regenerate" forces a fresh synthesis. Plays through a standalone <audio>
  // element so it never disturbs the live sentence queue.
  const messageVoiceCacheRef = useRef<Map<string, string>>(new Map());
  const replayAudioRef = useRef<HTMLAudioElement | null>(null);
  const [voiceBusyKey, setVoiceBusyKey] = useState<string | null>(null);
  const playBase64Audio = useCallback((base64: string) => {
    try {
      replayAudioRef.current?.pause();
      const binary = atob(base64);
      const buffer = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) buffer[i] = binary.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([buffer], { type: "audio/mp3" }));
      const audio = new Audio(url);
      replayAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(url);
      void audio.play().catch(() => URL.revokeObjectURL(url));
    } catch {
      /* ignore decode/playback errors */
    }
  }, []);
  const handlePlayMessageVoice = useCallback(
    async (_index: number, text: string, regenerate = false) => {
      const key = text.trim();
      if (!key) return;
      const cached = messageVoiceCacheRef.current.get(key);
      if (cached && !regenerate) {
        playBase64Audio(cached);
        return;
      }
      setVoiceBusyKey(key);
      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: key }),
        });
        const data = (await response.json().catch(() => ({}))) as { audio?: string | null };
        if (!response.ok || !data.audio) {
          showStatus("error", "Voice is unavailable — set a TTS provider in the Voice panel.");
          return;
        }
        messageVoiceCacheRef.current.set(key, data.audio);
        playBase64Audio(data.audio);
      } catch (error) {
        showStatus("error", error instanceof Error ? error.message : "Voice playback failed.");
      } finally {
        setVoiceBusyKey(null);
      }
    },
    [playBase64Audio, showStatus]
  );

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [statusNotice]);

  useEffect(() => {
    return () => {
      if (textReplyTalkingTimeoutRef.current) {
        clearTimeout(textReplyTalkingTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onResize = () => {
      const wide = window.innerWidth >= 1280;
      setRightColumnOpen((prev) => (wide ? prev : false));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Global keyboard shortcuts:
  //  "/"          focus the composer input
  //  "Esc"        close the rail if open / dismiss overlays
  //  "Ctrl/Cmd+B" toggle the rail
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        setRightColumnOpen((v) => !v);
        return;
      }

      if (e.key === "/" && !inEditable) {
        const composer = document.querySelector<HTMLTextAreaElement>(
          'textarea[placeholder^="Say something"]'
        );
        if (composer) {
          e.preventDefault();
          composer.focus();
        }
      }

      if (e.key === "Escape") {
        if (lookStudioOpen) {
          setLookStudioOpen(false);
          return;
        }
        // In presence mode the rail is always a floating overlay; close it on
        // Esc at any width. Classic layout keeps the mobile-only behavior.
        if (presenceOn || window.innerWidth < 1280) setRightColumnOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lookStudioOpen, presenceOn]);

  const refreshCharacterState = useCallback(async (characterId: string) => {
    try {
      const res = await fetch(`/api/state/${characterId}`);
      if (!res.ok) throw new Error("Failed to load state");
      const data = await res.json();
      setCharacterState(data.state ?? null);
    } catch (err) {
      console.error("State load error:", err);
      setCharacterState(null);
    }
  }, []);

  const persistVisualState = useCallback(
    async (visualPatch: Partial<NonNullable<CharacterState["visual_state"]>>) => {
      if (!selectedCharId) return;
      const payload = { visual_state: visualPatch };
      try {
        const response = await fetch(`/api/state/${encodeURIComponent(selectedCharId)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          throw new Error("Visual state save failed");
        }
        const data = await response.json();
        if (data?.state) {
          setCharacterState(data.state);
          return;
        }
      } catch (error) {
        console.error("Visual state save error:", error);
      }
      setCharacterState((prev) => buildFallbackCharacterState(prev, visualPatch));
    },
    [selectedCharId]
  );

  const baseVisualExpression = characterState?.visual_state?.expression ?? stageExpressionPreviewRef.current ?? "neutral";
  const baseModelExpression = resolveSelectedLive2DExpression(baseVisualExpression);

  useEffect(() => {
    setNeutralExpression(baseVisualExpression, baseModelExpression);
  }, [baseModelExpression, baseVisualExpression, setNeutralExpression]);

  useEffect(() => {
    const persistedExpression = characterState?.visual_state?.expression ?? "neutral";
    if (stageExpressionPreviewRef.current || speaking) return;
    setCurrentExpression((prev) => (prev === persistedExpression ? prev : persistedExpression));
    setCurrentModelExpression((prev) => {
      const nextModelExpression = resolveSelectedLive2DExpression(persistedExpression);
      return prev === nextModelExpression ? prev : nextModelExpression;
    });
  }, [characterState?.visual_state?.expression, resolveSelectedLive2DExpression, speaking]);

  useEffect(() => {
    setOnExpressionChange((expr: string, modelExpr?: string) => {
      setCurrentExpression(expr);
      setCurrentModelExpression(modelExpr || resolveSelectedLive2DExpression(expr));
      const activePreview = stageExpressionPreviewRef.current;
      const shouldKeepPreview =
        Boolean(activePreview) &&
        (!expr || expr === "neutral" || expr === activePreview);
      if (!shouldKeepPreview) {
        applyStagePreviewState(null);
      }
    });
  }, [applyStagePreviewState, resolveSelectedLive2DExpression, setOnExpressionChange]);

  useEffect(() => {
    setOnSentence((task) => {
      setCurrentExpression(task.expression || baseVisualExpression);
      setCurrentModelExpression(
        task.modelExpression ||
          resolveSelectedLive2DExpression(task.expression || baseVisualExpression || baseModelExpression)
      );
      const activePreview = stageExpressionPreviewRef.current;
      if (activePreview && task.expression && task.expression !== activePreview) {
        applyStagePreviewState(null);
      }
      if (!currentTurnVoiceEnabledRef.current) {
        scheduleTextReplyTalking(task.text);
        return;
      }
      addSentence(task);
    });
    setOnAudio((index, audio) => {
      if (!currentTurnVoiceEnabledRef.current) return;
      addAudio(index, audio);
    });
    setOnAudioUnavailable((task) => {
      if (!currentTurnVoiceEnabledRef.current) return;
      markAudioUnavailable(task.index);
      if (task.text) {
        scheduleTextReplyTalking(task.text);
      }
    });
  }, [addAudio, addSentence, applyStagePreviewState, baseModelExpression, baseVisualExpression, markAudioUnavailable, resolveSelectedLive2DExpression, scheduleTextReplyTalking, setOnAudio, setOnAudioUnavailable, setOnSentence]);

  const refreshDesktopData = useCallback(async (characterIdOverride?: string) => {
    const requestId = ++desktopRefreshRequestRef.current;
    try {
      const [charactersRes, modelsRes, settingsRes] = await Promise.all([
        fetch("/api/characters"),
        fetch("/api/models"),
        fetch("/api/settings"),
      ]);
      const nextCharacters = await charactersRes.json();
      const nextModels = await modelsRes.json();
      const nextSettings = await settingsRes.json();
      if (requestId !== desktopRefreshRequestRef.current) return;
      const lillyCharacter = nextCharacters.find((character: Character) => character.id === "lilly");
      const storedSelectedCharId = selectedCharIdRef.current;
      const configuredActiveCharId = nextSettings.active_character || "";
      const hasCharacter = (characterId: string) =>
        Boolean(characterId && nextCharacters.some((character: Character) => character.id === characterId));
      const nextSelectedCharId =
        (hasCharacter(characterIdOverride || "") ? characterIdOverride || "" : "") ||
        (hasCharacter(storedSelectedCharId) ? storedSelectedCharId : "") ||
        (hasCharacter(configuredActiveCharId) ? configuredActiveCharId : "") ||
        lillyCharacter?.id ||
        nextCharacters[0]?.id ||
        "";
      const scopedQuery = nextSelectedCharId
        ? `?character_id=${encodeURIComponent(nextSelectedCharId)}`
        : "";
      if (requestId !== desktopRefreshRequestRef.current) return;

      setCharacters(nextCharacters);
      setModels(nextModels);
      setSettings(nextSettings);
      loadedCharacterScopeRef.current = nextSelectedCharId || null;
      selectedCharIdRef.current = nextSelectedCharId;
      setSelectedCharId(nextSelectedCharId);

      const [memoryResult, avatarResult, outfitResult, stateResult] = await Promise.allSettled([
        fetch(`/api/memory/profile${scopedQuery}`),
        fetch(`/api/avatar/assets${scopedQuery}`),
        fetch(`/api/avatar/outfits${scopedQuery}`),
        nextSelectedCharId
          ? fetch(`/api/state/${encodeURIComponent(nextSelectedCharId)}`)
          : Promise.resolve(null),
      ]);
      if (requestId !== desktopRefreshRequestRef.current) return;

      const memoryRes = memoryResult.status === "fulfilled" ? memoryResult.value : null;
      const avatarRes = avatarResult.status === "fulfilled" ? avatarResult.value : null;
      const outfitRes = outfitResult.status === "fulfilled" ? outfitResult.value : null;
      const stateRes = stateResult.status === "fulfilled" ? stateResult.value : null;

      const nextMemory = memoryRes?.ok ? await memoryRes.json() : null;
      if (requestId !== desktopRefreshRequestRef.current) return;
      const nextAvatar = avatarRes?.ok ? await avatarRes.json() : { assets: [] };
      if (requestId !== desktopRefreshRequestRef.current) return;
      const nextOutfits = outfitRes?.ok ? await outfitRes.json() : { outfits: [] };
      if (requestId !== desktopRefreshRequestRef.current) return;
      const nextState = stateRes && "ok" in stateRes && stateRes.ok ? await stateRes.json() : null;
      const visualState = nextState?.state?.visual_state;

      setMemoryProfile(nextMemory);
      setCharacterState(nextState?.state ?? null);
      const nextAssets = nextAvatar.assets || [];
      setAvatarAssets(nextAssets);
      setAvatarOutfits(nextOutfits.outfits || []);

      setActiveAssetId((prev) => {
        return chooseDisplayAssetId(nextAssets, visualState?.asset_id ?? prev);
      });
      setCurrentExpression(visualState?.expression ?? "neutral");
      setCurrentModelExpression(resolveSelectedLive2DExpression(visualState?.expression ?? "neutral"));
    } catch (error) {
      console.error("Desktop refresh error:", error);
      showStatus("error", "Lilly desktop data could not refresh cleanly.");
    }
  }, [resolveSelectedLive2DExpression, showStatus]);

  useEffect(() => {
    if (didInitialDesktopRefreshRef.current) return;
    didInitialDesktopRefreshRef.current = true;
    void refreshDesktopData();
  }, [refreshDesktopData]);

  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const sendIdleMessageRef = useRef<() => void>(() => {});

  const startIdleTimer = useCallback(() => {
    resetIdleTimer();
    const idleMode = settings?.experience.idle_mode ?? "light";
    const idleDelay = IDLE_DELAY_BY_MODE[idleMode] ?? IDLE_DELAY_BY_MODE.light;
    if (!idleDelay) return;
    idleTimerRef.current = window.setTimeout(() => {
      sendIdleMessageRef.current();
    }, idleDelay);
  }, [resetIdleTimer, settings]);

  const runHiddenSystemMessage = useCallback(
    async (text: string) => {
      if (!selectedCharId || hiddenTurnInFlightRef.current) return;
      hiddenTurnInFlightRef.current = true;
      currentTurnVoiceEnabledRef.current = false;
      resetIdleTimer();
      clearQueue();
      try {
        await sendMessage(selectedCharId, text, { visibleUserMessage: false, wantsVoice: false });
        await refreshCharacterState(selectedCharId);
      } finally {
        hiddenTurnInFlightRef.current = false;
        startIdleTimer();
      }
    },
    [selectedCharId, resetIdleTimer, clearQueue, sendMessage, refreshCharacterState, startIdleTimer]
  );

  const sendIdleMessage = useCallback(async () => {
    const idleMode = settings?.experience.idle_mode ?? "light";
    if (
      !selectedCharId ||
      idleMode === "off" ||
      loading ||
      listening ||
      userTyping ||
      Boolean(streamingText) ||
      hiddenTurnInFlightRef.current
    ) {
      return;
    }

    const idlePrompts = IDLE_PROMPT_BANK[idleMode] ?? IDLE_PROMPT_BANK.light;
    const prompt = idlePrompts[Math.floor(Math.random() * idlePrompts.length)];
    if (!prompt) return;

    await runHiddenSystemMessage(`[system: ${prompt}]`);
  }, [selectedCharId, settings, loading, listening, userTyping, streamingText, runHiddenSystemMessage]);

  useEffect(() => {
    sendIdleMessageRef.current = sendIdleMessage;
  }, [sendIdleMessage]);

  const shouldEnableVoiceForInput = useCallback(
    (inputSource: InputSource) => {
      const replyMode = settings?.experience.reply_mode ?? "text";
      const autoAfterVoiceInput = settings?.experience.voice_auto_after_input ?? true;
      if (inputSource === "system") return false;
      if (replyMode === "voice" || replyMode === "text_and_voice") return true;
      if (replyMode === "auto_voice") return inputSource === "voice" && autoAfterVoiceInput;
      return false;
    },
    [settings]
  );

  const parseImageRequest = useCallback((text: string): string | null => {
    return extractPirateImageRequest(text);
  }, []);


  const requestPirateImageRef = useRef<((text: string, opts?: Partial<PirateImageRequestPayload>) => Promise<boolean | void>) | null>(null);

  const requestPirateImageFromChat = useCallback(
    async (requestText: string, menuOptions?: Partial<PirateImageRequestPayload>) => {
      if (!selectedCharId) return false;
      const rawPrompt = requestText.trim();
      if (!rawPrompt) return false;
      const subjectPrompt = rawPrompt.replace(/\b(?:you|yourself)\b/gi, charName);
      const fallbackStyle = styleById("semi_real");
      const fallbackConcept = conceptPresetById("nova3dcg9");
      const fallbackDefaults = renderDefaultsForConcept(fallbackConcept);
      const resolvedReferenceAssetId = chooseDisplayAssetId(avatarAssets, activeAssetId);
      const shouldUseReference = Boolean(menuOptions?.useReferenceImage);
      const referenceAssetId = shouldUseReference && menuOptions?.intent !== "upscale"
        ? resolvedReferenceAssetId || undefined
        : undefined;
      // Plain chat "/image …" fallback: use the current confirmed good Pirate
      // route (Nova 3DCG 9 + Bright SDXL VAE) instead of the weak generic <sdxl>
      // base. Don't force a framing — let the user's wording and the server's
      // composition guidance decide.
      // Raw mode: the user typed "/render …" or edited the exact command — send it
      // verbatim, append nothing.
      const rawCommand = (menuOptions?.rawCommand ?? "").trim();
      const prompt = rawCommand
        ? rawCommand
        : menuOptions
          ? rawPrompt
          : [
              fallbackStyle.promptPrefix,
              fallbackConcept.tokens.join(" "),
              subjectPrompt,
            ].join(", ");
      setGeneratingAsset(true);
      resetIdleTimer();
      try {
        const response = await fetch("/api/image/pirate/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            character_id: selectedCharId,
            nsfw: nsfwOn,
            // Auto-send by default: generating an image sends it to the studio
            // immediately and the result is auto-imported when it lands (see the
            // poll effect), so there is no Look Studio round-trip. Callers can
            // still opt out with autoSend:false to build a draft.
            auto_send: (menuOptions as { autoSend?: boolean } | undefined)?.autoSend ?? true,
            tags: ["chat-request", "pirate"],
            slot: "fullbody",
            kind: "base",
            reference_asset_id: referenceAssetId,
            route: menuOptions?.route || fallbackStyle.route,
            images: menuOptions?.imageCount,
            raw_command: rawCommand || undefined,
            append_identity: menuOptions?.appendIdentity ?? false,
            postprocess_command: menuOptions?.postprocessCommand ?? "/download",
            sampler: menuOptions?.sampler ?? fallbackDefaults.sampler,
            steps: menuOptions?.steps ?? fallbackDefaults.steps,
            guidance: menuOptions?.guidance ?? fallbackDefaults.guidance,
            karras: menuOptions?.karras ?? fallbackDefaults.karras,
            clipskip: menuOptions?.clipskip ?? fallbackDefaults.clipskip,
            vae: menuOptions?.vae ?? fallbackDefaults.vae,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate Diffusion job failed: ${response.status}`);
        const jobId = data.id || data.job_id || "pirate-draft";
        // Mark this as a job the user generated this session so it shows inline
        // in chat (history jobs are filtered out of the conversation).
        if (jobId && jobId !== "pirate-draft") pirateSessionJobIdsRef.current.add(String(jobId));
        setPirateJobs((prev) => [
          normalizePirateJob(data as Record<string, unknown>, {
            kind: "base",
            // Show the raw command (if any) or the user's natural request — never the
            // engineered prompt full of weights/anchors/concept tokens.
            prompt: rawCommand || subjectPrompt,
            importPayload: {
              character_id: selectedCharId,
              prompt: rawCommand || subjectPrompt,
              tags: ["chat-request", "pirate", "draft"],
              slot: "fullbody",
              kind: "base",
            },
          }),
          ...prev.filter((job) => job.id !== jobId),
        ]);
        setVisualNotice(
          String(data.status || "").toUpperCase().startsWith("TELEGRAM")
            ? `Generating your image — it'll appear here and import to the Look Library automatically.`
            : String((data.request as Record<string, unknown> | undefined)?.telegram_command || "").trim()
              ? "Pirate image command drafted. Open Look Studio to copy/send it or finish Telegram bridge setup."
              : `Pirate Diffusion image job queued (${jobId}). Open Look Studio to refresh/import the draft.`
        );
        showStatus("success", "Pirate Diffusion image request captured.");
        return true;
      } catch (error) {
        showStatus("error", error instanceof Error ? error.message : "Pirate Diffusion image request failed.");
        return false;
      } finally {
        setGeneratingAsset(false);
        startIdleTimer();
      }
    },
    [activeAssetId, avatarAssets, charName, nsfwOn, resetIdleTimer, selectedCharId, showStatus, startIdleTimer]
  );
  // Keep a live ref so handleSend (declared earlier) can trigger a raw "/render"
  // submit without a declaration-order dependency.
  requestPirateImageRef.current = requestPirateImageFromChat;

  const handlePirateMenuRequest = useCallback(
    async (payload: PirateImageRequestPayload) => requestPirateImageFromChat(payload.prompt, payload),
    [requestPirateImageFromChat]
  );

  // Resolve the exact studio command for the chat image menu so the user can see
  // and edit precisely what will be sent (honours the Add-identity toggle + NSFW).
  const handleBuildExactCommand = useCallback(
    async (payload: PirateImageRequestPayload): Promise<string | null> => {
      if (!selectedCharId) return null;
      try {
        const response = await fetch("/api/image/pirate/prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: payload.prompt,
            character_id: selectedCharId,
            nsfw: nsfwOn,
            route: payload.route,
            images: payload.imageCount,
            sampler: payload.sampler,
            steps: payload.steps,
            guidance: payload.guidance,
            karras: payload.karras,
            clipskip: payload.clipskip,
            vae: payload.vae,
            append_identity: payload.appendIdentity ?? false,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Build command failed: ${response.status}`);
        const built = data?.prompt as { telegram_command?: string } | undefined;
        return built?.telegram_command ?? null;
      } catch (error) {
        showStatus("error", error instanceof Error ? error.message : "Could not build the command.");
        return null;
      }
    },
    [nsfwOn, selectedCharId, showStatus]
  );

  const handlePiratePromptDraft = useCallback(
    async (payload: PiratePromptDraftPayload) => {
      if (!selectedCharId) return null;
      try {
        const response = await fetch("/api/image/pirate/draft-prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            character_id: selectedCharId,
            user_request: payload.userRequest,
            nsfw: nsfwOn,
            intent: payload.intent,
            style_label: payload.styleLabel,
            concept_tokens: payload.conceptTokens,
            lora_tokens: payload.loraTokens,
            custom_loras: payload.customLoras,
            framing_prompt: payload.framingPrompt || PIRATE_FRAMING_PROMPTS[payload.framing],
            recent_messages: messages
              .filter((message) => !message.failed && !message.streaming)
              .slice(-6)
              .map((message) => ({
                role: message.role,
                text: message.text.slice(0, 500),
              })),
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate prompt draft failed: ${response.status}`);
        const prompt = typeof data.prompt === "string" ? data.prompt.trim() : "";
        if (!prompt) throw new Error("Pirate prompt draft came back empty.");
        showStatus(data.source === "fallback" ? "info" : "success", data.source === "fallback" ? "Used local fallback prompt draft." : "Companion prompt draft ready to edit.");
        return prompt;
      } catch (error) {
        showStatus("error", error instanceof Error ? error.message : "Pirate prompt draft failed.");
        return null;
      }
    },
    [messages, nsfwOn, selectedCharId, showStatus]
  );

  const handlePirateReplyCommand = useCallback(
    async (jobId: string, command: string, assetIndex: number) => {
      if (!jobId || jobId === "pirate-draft") return false;
      try {
        const response = await fetch(`/api/image/pirate/jobs/${encodeURIComponent(jobId)}/telegram-reply-command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command, asset_index: assetIndex }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate reply command failed: ${response.status}`);
        setPirateJobs((prev) =>
          prev.map((job) =>
            job.id === jobId
              ? {
                  ...job,
                  ...normalizePirateJob(data as Record<string, unknown>, {
                    kind: job.kind,
                    prompt: job.prompt,
                    importPayload: job.import_payload,
                  }),
                  import_payload: job.import_payload,
                  imported_asset_id: job.imported_asset_id ?? null,
                }
              : job
          )
        );
        showStatus("success", `Sent ${command} to Pirate Diffusion.`);
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Pirate reply command failed.";
        setPirateJobs((prev) => prev.map((job) => (job.id === jobId ? { ...job, error: message } : job)));
        showStatus("error", message);
        return false;
      }
    },
    [showStatus]
  );

  const handleSend = useCallback(
    (text: string, options: { inputSource?: InputSource; visibleUserMessage?: boolean } = {}) => {
      if (!selectedCharId || loading || hiddenTurnInFlightRef.current || userTurnInFlightRef.current) return false;
      const trimmed = text.trim();
      // A typed slash command (/render, /edit, /workflow, //) goes straight to the
      // studio verbatim — never a chat message, never an auto-appended description.
      if (/^\/{1,2}\w/.test(trimmed)) {
        void requestPirateImageRef.current?.(trimmed, { rawCommand: trimmed });
        setVisualNotice(`Sent your command to the studio: ${trimmed.slice(0, 60)}${trimmed.length > 60 ? "\u2026" : ""}`);
        return true;
      }
      const imageRequest = parseImageRequest(text);
      if (imageRequest) {
        setPirateSeedRequest({ id: Date.now(), text: imageRequest });
        setVisualNotice("Pirate image request opened for review. Draft or edit the prompt, then generate.");
        showStatus("info", "Pirate image menu opened. Review the prompt before sending.");
        return true;
      }
      userTurnInFlightRef.current = true;
      const characterId = selectedCharId;
      currentTurnVoiceEnabledRef.current = shouldEnableVoiceForInput(options.inputSource ?? "text");
      resetIdleTimer();
      clearTextReplyTalking();
      clearQueue();
      applyStagePreviewState(null);

      void (async () => {
        try {
          await sendMessage(characterId, text, {
            visibleUserMessage: options.visibleUserMessage,
            wantsVoice: currentTurnVoiceEnabledRef.current,
          });
          await refreshCharacterState(characterId);
        } catch (err) {
          console.error("Send error:", err);
          showStatus("error", "The message could not finish cleanly. Try again when Lilly is idle.");
        } finally {
          userTurnInFlightRef.current = false;
          startIdleTimer();
        }
      })();
      return true;
    },
    [applyStagePreviewState, clearQueue, clearTextReplyTalking, loading, parseImageRequest, refreshCharacterState, resetIdleTimer, selectedCharId, sendMessage, shouldEnableVoiceForInput, showStatus, startIdleTimer]
  );

  const handleRetry = useCallback(async () => {
    if (!selectedCharId || loading || userTurnInFlightRef.current) return;
    userTurnInFlightRef.current = true;
    try {
      const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
      currentTurnVoiceEnabledRef.current = Boolean(lastAssistant?.wantsVoice);
      resetIdleTimer();
      clearTextReplyTalking();
      clearQueue();
      applyStagePreviewState(null);
      await retryLast(selectedCharId);
      await refreshCharacterState(selectedCharId);
    } finally {
      userTurnInFlightRef.current = false;
      startIdleTimer();
    }
  }, [
    applyStagePreviewState,
    clearQueue,
    clearTextReplyTalking,
    loading,
    messages,
    refreshCharacterState,
    resetIdleTimer,
    retryLast,
    selectedCharId,
    startIdleTimer,
  ]);

  useEffect(() => {
    if (!selectedCharId) {
      loadedCharacterScopeRef.current = null;
      return;
    }
    const scopeRequestId = ++characterScopeRequestRef.current;
    clearMessages();

    void loadHistory(selectedCharId);

    if (loadedCharacterScopeRef.current === selectedCharId) {
      // refreshDesktopData() already populated this scope's avatar/outfit
      // state. DO NOT blank it here — the previous version of this effect
      // cleared avatarAssets/[] and then returned early, leaving the workspace
      // permanently empty even though the API had assets. This was the root
      // cause of "0 looks · 0 packs" and the empty stage.
      startIdleTimer();
      return;
    }
    // Different character (or first scope load) — clear the stale scope and
    // let the async block below repopulate it.
    setAvatarAssets([]);
    setAvatarOutfits([]);
    setActiveAssetId(null);
    loadedCharacterScopeRef.current = selectedCharId;

    void (async () => {
      try {
        const [memoryRes, avatarRes, outfitRes, stateRes] = await Promise.all([
          fetch(`/api/memory/profile?character_id=${encodeURIComponent(selectedCharId)}`),
          fetch(`/api/avatar/assets?character_id=${encodeURIComponent(selectedCharId)}`),
          fetch(`/api/avatar/outfits?character_id=${encodeURIComponent(selectedCharId)}`),
          fetch(`/api/state/${encodeURIComponent(selectedCharId)}`),
        ]);
        if (scopeRequestId !== characterScopeRequestRef.current || selectedCharIdRef.current !== selectedCharId) return;
        if (memoryRes.ok) {
          const nextMemory = await memoryRes.json();
          if (scopeRequestId !== characterScopeRequestRef.current || selectedCharIdRef.current !== selectedCharId) return;
          setMemoryProfile(nextMemory);
        }
        const nextState = stateRes.ok ? await stateRes.json() : null;
        if (scopeRequestId !== characterScopeRequestRef.current || selectedCharIdRef.current !== selectedCharId) return;
        if (nextState?.state) {
          setCharacterState(nextState.state);
        }
        if (avatarRes.ok) {
          const nextAvatar = await avatarRes.json();
          if (scopeRequestId !== characterScopeRequestRef.current || selectedCharIdRef.current !== selectedCharId) return;
          const assets = nextAvatar.assets || [];
          setAvatarAssets(assets);
          setActiveAssetId((prev) => {
            return chooseDisplayAssetId(assets, nextState?.state?.visual_state?.asset_id ?? prev);
          });
          setCurrentExpression(nextState?.state?.visual_state?.expression ?? "neutral");
          setCurrentModelExpression(
            resolveSelectedLive2DExpression(nextState?.state?.visual_state?.expression ?? "neutral")
          );
        } else {
          setAvatarAssets([]);
          setActiveAssetId(null);
        }
        if (outfitRes.ok) {
          const nextOutfits = await outfitRes.json();
          if (scopeRequestId !== characterScopeRequestRef.current || selectedCharIdRef.current !== selectedCharId) return;
          setAvatarOutfits(nextOutfits.outfits || []);
        } else {
          setAvatarOutfits([]);
        }
      } catch (error) {
        console.error("Scoped desktop refresh error:", error);
      }
    })();
    startIdleTimer();
  }, [clearMessages, loadHistory, resolveSelectedLive2DExpression, selectedCharId, startIdleTimer]);

  const handleTypingChange = useCallback(
    (isTyping: boolean) => {
      wasUserTypingRef.current = isTyping;
      setUserTyping(isTyping);
      if (isTyping) resetIdleTimer();
      else startIdleTimer();
    },
    [resetIdleTimer, startIdleTimer]
  );

  const handleMicToggle = useCallback(() => {
    if (listening) {
      stopListening();
    } else {
      if (!voiceSupported) {
        showStatus("error", "Voice input needs a browser with Speech Recognition support.");
        return;
      }
      const started = startListening((transcript) => {
        handleSend(transcript, { inputSource: "voice" });
      });
      if (!started) showStatus("error", "Voice input could not start.");
    }
  }, [listening, voiceSupported, startListening, stopListening, handleSend, showStatus]);

  const handleFreshStart = useCallback(async () => {
    if (!selectedCharId) return;
    resetIdleTimer();
    clearTextReplyTalking();
    clearQueue();
    hiddenTurnInFlightRef.current = false;
    userTurnInFlightRef.current = false;
    await clearMessages(selectedCharId);
    await refreshCharacterState(selectedCharId);
    setCurrentExpression("neutral");
    setCurrentModelExpression(resolveSelectedLive2DExpression("neutral"));
    applyStagePreviewState(null);
    startIdleTimer();
    showStatus("success", "Started a fresh chat. Long-term memory was preserved.");
  }, [applyStagePreviewState, clearMessages, clearQueue, clearTextReplyTalking, refreshCharacterState, resetIdleTimer, resolveSelectedLive2DExpression, selectedCharId, showStatus, startIdleTimer]);

  const handleClearConversation = useCallback(async () => {
    if (!selectedCharId) return;
    resetIdleTimer();
    clearTextReplyTalking();
    clearQueue();
    hiddenTurnInFlightRef.current = false;
    userTurnInFlightRef.current = false;
    await clearMessages(selectedCharId);
    await refreshCharacterState(selectedCharId);
    setReactionByMessage({});
    startIdleTimer();
  }, [
    selectedCharId,
    resetIdleTimer,
    clearQueue,
    clearTextReplyTalking,
    clearMessages,
    refreshCharacterState,
    startIdleTimer,
  ]);

  const stateMoodLabel = characterState?.mood ? characterState.mood : "neutral";

  const activeAsset = useMemo(
    () => {
      const preferred = avatarAssets.find((asset) => asset.id === activeAssetId) ?? null;
      if (isUsableAsset(preferred)) return preferred;
      const fallbackId = chooseDisplayAssetId(avatarAssets, null);
      return avatarAssets.find((asset) => asset.id === fallbackId) ?? preferred ?? avatarAssets[0] ?? null;
    },
    [avatarAssets, activeAssetId]
  );
  const currentVisualSummary = useMemo(() => {
    const persistedVisual = characterState?.visual_state;
    const activeOutfit =
      avatarOutfits.find((outfit) => {
        const previewAssetId =
          outfit.preview_asset_id ??
          outfit.slots.fullbody ??
          outfit.slots.top ??
          outfit.slots.bottom ??
          outfit.slots.extras ??
          outfit.slots.shoes;
        return previewAssetId === activeAssetId;
      }) ?? null;
    const lookBits: string[] = [];
    if (persistedVisual?.outfit_name?.trim()) {
      lookBits.push(persistedVisual.outfit_name.trim());
    } else if (activeOutfit?.name) {
      lookBits.push(activeOutfit.name);
    } else if (persistedVisual?.category) {
      lookBits.push(formatVisualLabel(persistedVisual.category));
    } else if (activeAsset?.category) {
      lookBits.push(activeAsset.category);
    }
    if (stageExpressionPreview) {
      lookBits.push(formatVisualLabel(stageExpressionPreview));
    } else if (resolvedPortraitExpression && resolvedPortraitExpression !== "neutral") {
      lookBits.push(formatVisualLabel(resolvedPortraitExpression));
    } else if (currentExpression && currentExpression !== "neutral") {
      lookBits.push(formatVisualLabel(currentExpression));
    } else if (persistedVisual?.expression && persistedVisual.expression !== "neutral") {
      lookBits.push(formatVisualLabel(persistedVisual.expression));
    }
    const dedupedLookBits = lookBits.filter((bit, index) => {
      const normalized = bit.trim().toLowerCase();
      if (!normalized) return false;
      return lookBits.findIndex((candidate) => candidate.trim().toLowerCase() === normalized) === index;
    });
    if (dedupedLookBits.length === 0) {
      return "signature look";
    }
    return dedupedLookBits.join(" · ");
  }, [
    activeAsset?.category,
    activeAssetId,
    avatarOutfits,
    characterState?.visual_state,
    currentExpression,
    resolvedPortraitExpression,
    stageExpressionPreview,
  ]);

  const applyWardrobeAction = useCallback(
    (action: WardrobeAction) => {
      if (!action) return;
      let lookApplied = false;
      let nextAssetId: string | null = null;
      if (
        action.expression_base_asset_id &&
        avatarAssets.some((asset) => asset.id === action.expression_base_asset_id && asset.image_usable !== false)
      ) {
        setActiveAssetId(action.expression_base_asset_id);
        nextAssetId = action.expression_base_asset_id;
        lookApplied = true;
      }
      if (
        !lookApplied &&
        action.preview_asset_id &&
        avatarAssets.some((asset) => asset.id === action.preview_asset_id && asset.image_usable !== false)
      ) {
        setActiveAssetId(action.preview_asset_id);
        nextAssetId = action.preview_asset_id;
        lookApplied = true;
      } else if (action.outfit_id) {
        const outfit = avatarOutfits.find((item) => item.id === action.outfit_id);
        const previewAssetCandidates = [
          outfit?.expression_base_asset_id,
          outfit?.preview_asset_id,
          outfit?.slots.fullbody,
          outfit?.slots.top,
          outfit?.slots.bottom,
          outfit?.slots.extras,
          outfit?.slots.shoes,
        ].filter(Boolean) as string[];
        const previewAssetId =
          previewAssetCandidates.find((assetId) =>
            avatarAssets.some((asset) => asset.id === assetId && asset.image_usable !== false)
          ) ?? null;
        if (previewAssetId) {
          setActiveAssetId(previewAssetId);
          nextAssetId = previewAssetId;
          lookApplied = true;
        }
      } else if (action.category) {
        const matchingAssets = avatarAssets.filter(
          (asset) =>
            asset.category === action.category &&
            !asset.expression_variant_of &&
            asset.image_usable !== false
        );
        const previewAsset =
          matchingAssets.find((asset) => asset.is_primary) ??
          matchingAssets[0];
        if (previewAsset) {
          setActiveAssetId(previewAsset.id);
          nextAssetId = previewAsset.id;
          lookApplied = true;
        }
      }

      if (lookApplied || action.expression_key) {
        applyStagePreviewState(null);
      }

      if (action.expression_key) {
        setCurrentExpression(action.expression_key);
        setCurrentModelExpression(resolveSelectedLive2DExpression(action.expression_key));
      }

      if (lookApplied || action.expression_key) {
        void persistVisualState({
          asset_id: nextAssetId ?? characterState?.visual_state?.asset_id ?? null,
          outfit_id: action.outfit_id ?? null,
          outfit_name: action.outfit_name ?? "",
          category:
            action.category ??
            avatarAssets.find((asset) => asset.id === nextAssetId)?.category ??
            characterState?.visual_state?.category ??
            null,
          expression: action.expression_key ?? characterState?.visual_state?.expression ?? null,
          source: action.source ?? "chat_request",
        });
      }

      if (lookApplied || action.expression_key) {
        const summaryBits = [];
        if (action.outfit_name) summaryBits.push(action.outfit_name);
        else if (action.category) summaryBits.push(`${action.category} look`);
        if (action.expression_key) summaryBits.push(`${action.expression_key.replace(/_/g, " ")} expression`);
        if (summaryBits.length > 0) {
          showStatus("info", `Applied ${summaryBits.join(" · ")}.`);
          setVisualNotice(`Look applied: ${summaryBits.join(" · ")}.`);
        }
      }
    },
    [applyStagePreviewState, avatarAssets, avatarOutfits, characterState?.visual_state?.asset_id, characterState?.visual_state?.category, characterState?.visual_state?.expression, persistVisualState, resolveSelectedLive2DExpression, showStatus]
  );

  const saveExperience = useCallback(async (patch: Partial<LillySettings["experience"]>) => {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ experience: patch }),
    });
    setSettings((prev) =>
      prev ? { ...prev, experience: { ...prev.experience, ...patch } } : prev
    );
  }, []);

  const saveTtsSettings = useCallback(async (patch: Partial<LillySettings["tts"]>) => {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tts: patch }),
    });
    const refreshed = await fetch("/api/settings");
    if (refreshed.ok) {
      setSettings((await refreshed.json()) as LillySettings);
    }
  }, []);

  const saveAvatarSettings = useCallback(async (patch: Partial<LillySettings["avatar"]>) => {
    const response = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ avatar: patch }),
    });
    if (!response.ok) {
      throw new Error("Avatar settings save failed");
    }
    const refreshed = await fetch("/api/settings");
    if (refreshed.ok) {
      setSettings((await refreshed.json()) as LillySettings);
    }
  }, []);

  const switchTtsProvider = useCallback(async (provider: string) => {
    await fetch("/api/config/switch-tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider }),
    });
    const refreshed = await fetch("/api/settings");
    if (refreshed.ok) {
      setSettings((await refreshed.json()) as LillySettings);
    }
  }, []);

  const saveOpenClawSettings = useCallback(async (patch: Partial<LillySettings["openclaw"]>) => {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openclaw: patch }),
    });
    setSettings((prev) => (prev ? { ...prev, openclaw: { ...prev.openclaw, ...patch } } : prev));
  }, []);

  const handleCharacterSwitch = useCallback(
    async (characterId: string) => {
      if (!characterId || characterId === selectedCharId) return;
      abortActiveResponse({ keepResolvedText: false });
      currentTurnVoiceEnabledRef.current = false;
      clearQueue();
      const response = await fetch(`/api/characters/${encodeURIComponent(characterId)}/activate`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || `Could not switch character: ${response.status}`);
      }
      setSettings((prev) => (prev ? { ...prev, active_character: characterId } : prev));
      selectedCharIdRef.current = characterId;
      setCurrentExpression("neutral");
      setCurrentModelExpression(resolveSelectedLive2DExpression("neutral"));
      clearTextReplyTalking();
      applyStagePreviewState(null);
      await refreshDesktopData(characterId);
    },
    [abortActiveResponse, applyStagePreviewState, clearQueue, clearTextReplyTalking, refreshDesktopData, resolveSelectedLive2DExpression, selectedCharId]
  );

  const handleCharacterSwitchWithNotice = useCallback(
    async (characterId: string) => {
      try {
        await handleCharacterSwitch(characterId);
      } catch (error) {
        console.error("Character switch error:", error);
        showStatus("error", error instanceof Error ? error.message : "Could not switch character.");
      }
    },
    [handleCharacterSwitch, showStatus]
  );

  const handleGenerateBase = useCallback(
    async (
      prompt: string,
      tags: string[],
      slot?: string | null,
      options?: PirateLookGenerationOptions
    ) => {
      setGeneratingAsset(true);
      try {
        const pirateRoute = pirateRouteFromEndpoint(options?.baseModel);
        const piratePrompt = buildPirateLookPrompt(prompt, options);
        const jobTags = [...tags, "pirate", "draft"];
        const response = await fetch("/api/image/pirate/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: piratePrompt,
            character_id: selectedCharId,
            nsfw: nsfwOn,
            tags: jobTags,
            slot: slot ?? "fullbody",
            kind: "base",
            route: pirateRoute,
            sampler: options?.sampler,
            steps: options?.steps,
            guidance: options?.guidance,
            karras: options?.karras,
            clipskip: options?.clipskip,
            vae: options?.vae,
            images: options?.images,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate Diffusion job failed: ${response.status}`);
        const jobId = data.id || data.job_id || "pirate-draft";
        setPirateJobs((prev) => [
          normalizePirateJob(data as Record<string, unknown>, {
            kind: "base",
            prompt: piratePrompt,
            importPayload: {
              character_id: selectedCharId,
              prompt: piratePrompt,
              tags: jobTags,
              slot: slot ?? "fullbody",
              kind: "base",
            },
          }),
          ...prev.filter((job) => job.id !== jobId),
        ]);
        const command = String((data.request as Record<string, unknown> | undefined)?.telegram_command || "").trim();
        showStatus(
          "success",
          command
            ? "Pirate Diffusion command drafted. Copy it from the Pirate jobs panel or add a Graydient API token to submit directly."
            : `Pirate Diffusion job queued (${jobId}). Outputs import into the Look Library as drafts.`
        );
      } catch (error) {
        showStatus("error", error instanceof Error ? error.message : "Portrait generation failed. Check the Pirate Diffusion / Graydient setup or try again.");
      } finally {
        setGeneratingAsset(false);
      }
    },
    [selectedCharId, nsfwOn, showStatus]
  );

  const handleEditAsset = useCallback(
    async (
      assetId: string,
      prompt: string,
      tags: string[],
      slot?: string | null,
      options?: PirateLookGenerationOptions
    ) => {
      setEditingAsset(true);
      try {
        const sourceAsset = avatarAssets.find((asset) => asset.id === assetId);
        const pirateRoute = pirateRouteFromEndpoint(options?.baseModel);
        const piratePrompt = buildPirateLookPrompt(prompt, options);
        const jobKind = options?.kind || "edit";
        const jobTags = [...tags, "pirate", "draft"];
        const response = await fetch("/api/image/pirate/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: piratePrompt,
            character_id: selectedCharId,
            nsfw: nsfwOn,
            tags: jobTags,
            slot: slot ?? sourceAsset?.slot ?? "fullbody",
            kind: jobKind,
            expression_key: options?.expressionKey,
            expression_variant_of: options?.expressionBaseAssetId,
            talk_variant: options?.talkVariant,
            reference_asset_id: assetId,
            route: pirateRoute,
            sampler: options?.sampler,
            steps: options?.steps,
            guidance: options?.guidance,
            karras: options?.karras,
            clipskip: options?.clipskip,
            vae: options?.vae,
            images: options?.images,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate Diffusion job failed: ${response.status}`);
        const jobId = data.id || data.job_id || "pirate-draft";
        setPirateJobs((prev) => [
          normalizePirateJob(data as Record<string, unknown>, {
            kind: jobKind,
            prompt: piratePrompt,
            importPayload: {
              character_id: selectedCharId,
              prompt: piratePrompt,
              tags: jobTags,
              slot: slot ?? sourceAsset?.slot ?? "fullbody",
              kind: jobKind,
              expression_key: options?.expressionKey,
              expression_variant_of: options?.expressionBaseAssetId,
              talk_variant: options?.talkVariant,
            },
          }),
          ...prev.filter((job) => job.id !== jobId),
        ]);
        const command = String((data.request as Record<string, unknown> | undefined)?.telegram_command || "").trim();
        const jobLabel = jobKind === "expression" ? "expression" : "edit";
        showStatus(
          "success",
          command
            ? `Pirate Diffusion ${jobLabel} command drafted. Copy it from the Pirate jobs panel or add a Graydient API token to submit directly.`
            : `Pirate Diffusion ${jobLabel} queued (${jobId}). Outputs import into the Look Library as drafts.`
        );
      } catch (error) {
        showStatus("error", error instanceof Error ? error.message : "Variant generation failed. Try a simpler prompt.");
        if (options?.throwOnError) throw error;
      } finally {
        setEditingAsset(false);
      }
    },
    [avatarAssets, selectedCharId, nsfwOn, showStatus]
  );



  const handleRefreshPirateJob = useCallback(
    async (jobId: string) => {
      if (!jobId || jobId === "pirate-draft") return;
      try {
        const response = await fetch(`/api/image/pirate/jobs/${encodeURIComponent(jobId)}`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate status failed: ${response.status}`);
        setPirateJobs((prev) =>
          prev.map((job) =>
            job.id === jobId
              ? {
                  ...job,
                  ...normalizePirateJob(data as Record<string, unknown>, {
                    kind: job.kind,
                    prompt: job.prompt,
                    importPayload: job.import_payload,
                  }),
                  import_payload: job.import_payload,
                  imported_asset_id: job.imported_asset_id ?? null,
                }
              : job
          )
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Pirate Diffusion status refresh failed.";
        setPirateJobs((prev) => prev.map((job) => (job.id === jobId ? { ...job, error: message } : job)));
        showStatus("error", message);
      }
    },
    [showStatus]
  );

  useEffect(() => {
    // Poll a deep backlog (e.g. a queued 20-expression batch) so jobs drain and
    // import even when many are in flight/queued at once.
    const jobsToPoll = pirateJobs.filter(shouldPollPirateJob).slice(0, 24);
    if (!jobsToPoll.length) return undefined;
    const timer = window.setInterval(() => {
      jobsToPoll.forEach((job) => {
        void handleRefreshPirateJob(job.id);
      });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [handleRefreshPirateJob, pirateJobs]);

  useEffect(() => {
    pirateJobs.slice(0, 24).forEach((job) => {
      const command = String(job.request?.postprocess_command || "").trim();
      if (!command) return;
      const status = String(job.status || "").toUpperCase();
      if (status !== "TELEGRAM_COMPLETE") return;
      const assets = job.local_record?.assets?.filter((asset) => asset.local_url && !asset.error) ?? [];
      if (!assets.length) return;
      const hasPreviewAsset = assets.some((asset) => String(asset.quality_status || "").toLowerCase() === "preview");
      const hasUsableAsset = assets.some((asset) => String(asset.quality_status || "").toLowerCase() === "usable");
      if (!hasPreviewAsset || hasUsableAsset) return;
      const alreadySent = job.postprocess?.some((entry) => String(entry.command || "").trim() === command);
      const key = `${job.id}:${command}`;
      if (alreadySent || autoPiratePostprocessRef.current.has(key)) return;
      autoPiratePostprocessRef.current.add(key);
      void handlePirateReplyCommand(job.id, command, 0);
    });
  }, [handlePirateReplyCommand, pirateJobs]);

  const handleSendPirateJob = useCallback(
    async (jobId: string) => {
      if (!jobId || jobId === "pirate-draft") return;
      try {
        const response = await fetch(`/api/image/pirate/jobs/${encodeURIComponent(jobId)}/telegram-send`, {
          method: "POST",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Pirate Telegram send failed: ${response.status}`);
        setPirateJobs((prev) =>
          prev.map((job) =>
            job.id === jobId
              ? {
                  ...job,
                  ...normalizePirateJob(data as Record<string, unknown>, {
                    kind: job.kind,
                    prompt: job.prompt,
                    importPayload: job.import_payload,
                  }),
                  import_payload: job.import_payload,
                  imported_asset_id: job.imported_asset_id ?? null,
                }
              : job
          )
        );
        showStatus("success", "Sent to the Telegram Hybrid/Pirate Diffusion bot.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Pirate Telegram send failed.";
        setPirateJobs((prev) => prev.map((job) => (job.id === jobId ? { ...job, error: message } : job)));
        showStatus("error", message);
      }
    },
    [showStatus]
  );

  // Cancel a stuck/slow in-flight render so the next queued one can start.
  const handleCancelPirateJob = useCallback(
    async (jobId: string) => {
      if (!jobId || jobId === "pirate-draft") return;
      setPirateJobs((prev) =>
        prev.map((job) => (job.id === jobId ? { ...job, status: "CANCELLED", warning: "Cancelling…", error: null } : job))
      );
      try {
        const response = await fetch(`/api/image/pirate/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || `Cancel failed: ${response.status}`);
        setPirateJobs((prev) =>
          prev.map((job) =>
            job.id === jobId
              ? { ...job, status: String(data.status || "CANCELLED"), warning: typeof data.warning === "string" ? data.warning : null }
              : job
          )
        );
        showStatus("info", "Image cancelled. The next queued image can start now.");
        void refreshPirateJobs();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Cancel failed.";
        setPirateJobs((prev) => prev.map((job) => (job.id === jobId ? { ...job, error: message } : job)));
        showStatus("error", message);
      }
    },
    [refreshPirateJobs, showStatus]
  );

  const handleImportPirateJob = useCallback(
    async (job: PirateJobNotice) => {
      if (!job.id || !job.import_payload) return;
      setPirateJobs((prev) => prev.map((entry) => (entry.id === job.id ? { ...entry, importing: true, error: null } : entry)));
      try {
        const response = await fetch(`/api/image/pirate/jobs/${encodeURIComponent(job.id)}/import`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(job.import_payload),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.asset) throw new Error(data.detail || `Pirate import failed: ${response.status}`);
        const asset = data.asset as AvatarAsset;
        setPirateJobs((prev) =>
          prev.map((entry) =>
            entry.id === job.id
              ? { ...entry, importing: false, imported_asset_id: asset.id, status: entry.status || "IMPORTED" }
              : entry
          )
        );
        await refreshDesktopData(selectedCharId);
        showStatus("success", "Pirate Diffusion result imported into the Look Library.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Pirate Diffusion result import failed.";
        setPirateJobs((prev) => prev.map((entry) => (entry.id === job.id ? { ...entry, importing: false, error: message } : entry)));
        showStatus("error", message);
      }
    },
    [refreshDesktopData, selectedCharId, showStatus]
  );

  const handleImportPirateImageFromChat = useCallback(
    async (jobId: string, assetIndex: number, allowPreview = false) => {
      const job = pirateJobs.find((entry) => entry.id === jobId);
      if (!job?.id || !job.import_payload) return false;
      const payload = { ...job.import_payload, asset_index: assetIndex, prefer_best: false, allow_preview: allowPreview };
      setPirateJobs((prev) => prev.map((entry) => (entry.id === job.id ? { ...entry, importing: true, error: null } : entry)));
      try {
        const response = await fetch(`/api/image/pirate/jobs/${encodeURIComponent(job.id)}/import`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.asset) throw new Error(data.detail || `Pirate import failed: ${response.status}`);
        const asset = data.asset as AvatarAsset;
        setPirateJobs((prev) =>
          prev.map((entry) =>
            entry.id === job.id
              ? { ...entry, importing: false, imported_asset_id: asset.id, status: entry.status || "IMPORTED" }
              : entry
          )
        );
        await refreshDesktopData(selectedCharId);
        showStatus("success", "Pirate result imported into the Look Library as a draft.");
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Pirate Diffusion result import failed.";
        setPirateJobs((prev) => prev.map((entry) => (entry.id === job.id ? { ...entry, importing: false, error: message } : entry)));
        showStatus("error", message);
        return false;
      }
    },
    [pirateJobs, refreshDesktopData, selectedCharId, showStatus]
  );


  // Auto-import: once a job completes, pull a result into the Look Library
  // automatically (once per job) so generating is fully hands-off — no Look
  // Studio -> Pirate Jobs -> Send -> Import dance. Prefer a full-quality
  // "usable" asset; if only a compressed Telegram preview exists AND the
  // /download upgrade has already settled, import the preview as a guaranteed
  // fallback so an image ALWAYS lands.
  useEffect(() => {
    pirateJobs.slice(0, 24).forEach((job) => {
      if (!job?.id || job.imported_asset_id || job.importing) return;
      if (autoPirateImportRef.current.has(job.id)) return;
      if (String(job.status || "").toUpperCase() !== "TELEGRAM_COMPLETE") return;
      const assets = job.local_record?.assets?.filter((asset) => asset.local_url && !asset.error) ?? [];
      if (!assets.length) return;
      const usableIndex = assets.findIndex((asset) => String(asset.quality_status || "").toLowerCase() === "usable");
      if (usableIndex >= 0) {
        // Best case: a full-quality asset is ready — import it.
        autoPirateImportRef.current.add(job.id);
        void handleImportPirateImageFromChat(job.id, usableIndex, false);
        return;
      }
      // Only a compressed Telegram preview so far. The auto /download upgrade
      // (see the auto-postprocess effect) fetches the full-quality file; wait
      // for it to settle, then import the preview as a guaranteed fallback.
      const upgradeCommand = String(job.request?.postprocess_command || "").trim();
      const upgradePending = (job.postprocess ?? []).some((entry) =>
        ["TELEGRAM_SENT", "TELEGRAM_WAITING", "TELEGRAM_QUEUED"].includes(String(entry.status || "").toUpperCase()),
      );
      const upgradeAttempted = (job.postprocess?.length ?? 0) > 0;
      const noUpgradeComing = !upgradeCommand || (upgradeAttempted && !upgradePending);
      if (noUpgradeComing) {
        autoPirateImportRef.current.add(job.id);
        void handleImportPirateImageFromChat(job.id, 0, true);
      }
    });
  }, [handleImportPirateImageFromChat, pirateJobs]);

  const handleApplyOutfit = useCallback(
    async (outfit: AvatarOutfit) => {
      const previewAssetCandidates = [
        outfit.expression_base_asset_id,
        outfit.preview_asset_id,
        outfit.slots.fullbody,
        outfit.slots.top,
        outfit.slots.bottom,
        outfit.slots.extras,
        outfit.slots.shoes,
      ].filter(Boolean) as string[];
      const previewAssetId =
        previewAssetCandidates.find((assetId) =>
          avatarAssets.some((asset) => asset.id === assetId && asset.image_usable !== false)
        ) ??
        previewAssetCandidates[0] ??
        null;
      const previewAsset = avatarAssets.find((asset) => asset.id === previewAssetId) ?? null;
      if (previewAssetId) {
        setActiveAssetId(previewAssetId);
      }
      await persistVisualState({
        asset_id: previewAssetId,
        outfit_id: outfit.id,
        outfit_name: outfit.name,
        category: previewAsset?.category ?? null,
        source: "manual_outfit",
      });
      showStatus("success", `Applied ${outfit.name}.`);
    },
    [avatarAssets, persistVisualState, showStatus]
  );

  const handleSaveOutfit = useCallback(
    async (payload: {
      name: string;
      tags: string[];
      slots: Record<string, string | null>;
      expression_base_asset_id?: string | null;
      expression_variants?: Record<string, string>;
      talk_variants?: Record<string, string>;
    }) => {
      if (!selectedCharId) return null;
      const response = await fetch("/api/avatar/outfits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          character_id: selectedCharId,
          name: payload.name,
          tags: payload.tags,
          slots: payload.slots,
          expression_base_asset_id: payload.expression_base_asset_id,
          expression_variants: payload.expression_variants,
          talk_variants: payload.talk_variants,
        }),
      });
      if (!response.ok) {
        throw new Error("Outfit save failed");
      }
      const data = await response.json();
      await refreshDesktopData(selectedCharId);
      showStatus("success", "Saved this look as an outfit preset.");
      return (data.outfit as AvatarOutfit) ?? null;
    },
    [refreshDesktopData, selectedCharId, showStatus]
  );

  const handleDeleteOutfit = useCallback(
    async (outfitId: string) => {
      if (!selectedCharId) return;
      const response = await fetch(`/api/avatar/outfits/${encodeURIComponent(outfitId)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ character_id: selectedCharId }),
      });
      if (!response.ok) {
        throw new Error("Outfit delete failed");
      }
      await refreshDesktopData(selectedCharId);
      showStatus("info", "Removed the saved outfit preset.");
    },
    [refreshDesktopData, selectedCharId, showStatus]
  );

  const handleStageExpressionPreview = useCallback((expression: string | null, options?: { talkVariant?: boolean }) => {
    applyStagePreviewState(expression, options);
    void persistVisualState({
      expression,
      source: "manual_expression",
    });
  }, [applyStagePreviewState, persistVisualState]);

  const handleSelectAsset = useCallback((assetId: string | null) => {
    setActiveAssetId(assetId);
    const asset = avatarAssets.find((item) => item.id === assetId) ?? null;
    void persistVisualState({
      asset_id: assetId,
      outfit_id: null,
      outfit_name: "",
      category: asset?.category ?? null,
      source: "manual_asset",
    });
  }, [avatarAssets, persistVisualState]);

  useEffect(() => {
    setOnWardrobeAction((action) => applyWardrobeAction(action));
  }, [applyWardrobeAction, setOnWardrobeAction]);

  useEffect(() => {
    setOnLiveExpression((expression) => {
      if (!expression) return;
      setCurrentExpression(expression);
      setCurrentModelExpression(resolveSelectedLive2DExpression(expression));
      const activePreview = stageExpressionPreviewRef.current;
      if (activePreview && expression !== activePreview) {
        applyStagePreviewState(null);
      }
    });
  }, [applyStagePreviewState, resolveSelectedLive2DExpression, setOnLiveExpression]);

  const stageZoom = settings?.experience.stage_zoom ?? 1.05;
  const stageFraming = settings?.experience.stage_framing ?? "half";
  const stageBackground = settings?.experience.stage_background ?? "transparent";
  const stagePreset = settings?.experience.stage_preset ?? "default";
  const stageStyle = (settings?.experience.stage_style as StageStyle) ?? "portrait";
  const stageRenderExpression =
    stageStyle === "live2d"
      ? resolveSelectedLive2DExpression(stageExpressionPreview ?? currentModelExpression ?? currentExpression)
      : (stageExpressionPreview ?? currentExpression);

  const saveStageExperience = useCallback(
    async (patch: Partial<LillySettings["experience"]>) => {
      await saveExperience(patch);
    },
    [saveExperience]
  );

  const applyStagePreset = useCallback(
    async (preset: string) => {
      const values = STAGE_PRESET_VALUES[preset] ?? STAGE_PRESET_VALUES.default;
      await saveStageExperience({ stage_preset: preset, ...values });
    },
    [saveStageExperience]
  );

  const handleStageStyleChange = useCallback(
    (style: StageStyle) => {
      void saveStageExperience({ stage_style: style });
    },
    [saveStageExperience]
  );

  const handleLive2DModelChange = useCallback(
    async (modelId: string) => {
      if (!selectedCharId || !modelId) return;
      const response = await fetch(`/api/characters/${encodeURIComponent(selectedCharId)}/live2d-model`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ live2d_model: modelId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || `Live2D update failed: ${response.status}`);
      }
      setCharacters((prev) =>
        prev.map((character) =>
          character.id === selectedCharId ? { ...character, live2d_model: modelId } : character
        )
      );
      await saveStageExperience({ stage_style: "live2d", stage_framing: "full", stage_zoom: 1 });
      showStatus("success", `Live2D rig loaded: ${modelId}`);
    },
    [saveStageExperience, selectedCharId, showStatus]
  );

  const openLookStudio = useCallback(() => setLookStudioOpen(true), []);
  const closeLookStudio = useCallback(() => setLookStudioOpen(false), []);
  const toggleRail = useCallback(() => setRightColumnOpen((v) => !v), []);
  const closeRail = useCallback(() => setRightColumnOpen(false), []);
  // Presence layout toggle — instant local persistence plus a best-effort
  // write through the same settings channel that carries ui_theme.
  const setPresenceLayout = useCallback(
    (on: boolean) => {
      setLayoutPrefReady(true);
      setPresenceOn(on);
      try {
        window.localStorage.setItem("lilly.ui_layout", on ? "presence" : "classic");
      } catch { /* ignore quota / private mode */ }
      void saveExperience({ ui_layout: on ? "presence" : "classic" }).catch(() => {
        /* offline is fine — localStorage already has it */
      });
    },
    [saveExperience]
  );
  const enterPresence = useCallback(() => setPresenceLayout(true), [setPresenceLayout]);
  const exitPresence = useCallback(() => setPresenceLayout(false), [setPresenceLayout]);
  const toggleNsfw = useCallback(() => {
    setNsfwConfigReady(true);
    setNsfwOn((v) => !v);
  }, []);
  const handleStageZoomChange = useCallback(
    (zoom: number) => void saveStageExperience({ stage_zoom: zoom }),
    [saveStageExperience]
  );
  const handleStageFramingChange = useCallback(
    (framing: "full" | "half") => void saveStageExperience({ stage_framing: framing }),
    [saveStageExperience]
  );
  const handleStageBackgroundChange = useCallback(
    (background: string) => void saveStageExperience({ stage_background: background }),
    [saveStageExperience]
  );
  const handleStagePresetChange = useCallback(
    (preset: string) => void applyStagePreset(preset),
    [applyStagePreset]
  );
  const handleConversationCleared = useCallback(async () => {
    await handleClearConversation();
  }, [handleClearConversation]);
  const handleFreshStartWithReset = useCallback(async () => {
    await handleFreshStart();
    setReactionByMessage({});
    setCurrentExpression("neutral");
    setCurrentModelExpression(resolveSelectedLive2DExpression("neutral"));
    applyStagePreviewState(null);
  }, [applyStagePreviewState, handleFreshStart, resolveSelectedLive2DExpression]);
  const handleAutoScrollToggle = useCallback(
    (enabled: boolean) => void saveExperience({ auto_scroll: enabled }),
    [saveExperience]
  );
  const handleReact = useCallback((idx: number, emoji: string) => {
    setReactionByMessage((prev) => ({ ...prev, [idx]: emoji }));
  }, []);
  const handleReactionReply = useCallback(
    (emoji: string, assistantText: string) => {
      const snippet = assistantText.length > 80 ? `${assistantText.slice(0, 77)}...` : assistantText;
      const prompt = `[system: Tim just reacted to your last message with ${emoji}. The message was: "${snippet}". Reply briefly and warmly - 1 short sentence - acknowledging the reaction in-character without naming the emoji literally.]`;
      void runHiddenSystemMessage(prompt);
    },
    [runHiddenSystemMessage]
  );
  const handleRetryClick = useCallback(() => void handleRetry(), [handleRetry]);
  const handleOpenBranches = useCallback(() => {
    showStatus("info", "Conversation branches are wired on the backend. The branch picker screen is next.");
  }, [showStatus]);
  const handleMessageAction = useCallback(
    (action: "edit" | "regenerate" | "branch" | "delete", index: number, message: ChatMessage) => {
      if (!selectedCharId) return;
      if (action === "regenerate" && index === messages.length - 1 && message.role === "assistant") {
        void handleRetry();
        return;
      }
      void (async () => {
        try {
          if (action === "delete") {
            const response = await fetch("/api/chat/message/delete", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ character_id: selectedCharId, index, visible_limit: 24 }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.detail || "Delete failed");
            await loadHistory(selectedCharId);
            showStatus("success", "Deleted that chat message.");
            return;
          }

          if (action === "branch") {
            const response = await fetch("/api/chat/message/truncate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ character_id: selectedCharId, index, visible_limit: 24 }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.detail || "Branch point failed");
            await loadHistory(selectedCharId);
            showStatus("success", "Branched from that point by trimming later turns.");
            return;
          }

          if (action === "edit" && message.role === "user") {
            const edited = window.prompt("Edit your message and branch from here:", message.text);
            if (edited === null) return;
            const nextText = edited.trim();
            if (!nextText) {
              showStatus("error", "Edited message cannot be empty.");
              return;
            }
            const response = await fetch("/api/chat/message/edit", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ character_id: selectedCharId, index, content: nextText, truncate_after: true, visible_limit: 24 }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.detail || "Edit failed");
            await loadHistory(selectedCharId);
            await sendMessage(selectedCharId, nextText, {
              visibleUserMessage: false,
              isRetry: true,
              wantsVoice: shouldEnableVoiceForInput("text"),
            });
            await refreshCharacterState(selectedCharId);
            showStatus("success", "Edited that message and regenerated from there.");
            return;
          }

          if (action === "regenerate") {
            const trimIndex = message.role === "assistant" ? Math.max(0, index - 1) : index;
            const response = await fetch("/api/chat/message/truncate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ character_id: selectedCharId, index: trimIndex, visible_limit: 24 }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.detail || "Regenerate branch failed");
            const restored = (await loadHistory(selectedCharId)) ?? [];
            const lastUser = [...restored].reverse().find((entry) => entry.role === "user");
            if (lastUser?.text) {
              await sendMessage(selectedCharId, lastUser.text, {
                visibleUserMessage: false,
                isRetry: true,
                wantsVoice: shouldEnableVoiceForInput("text"),
              });
              await refreshCharacterState(selectedCharId);
            }
            showStatus("success", "Regenerated from that earlier point.");
          }
        } catch (error) {
          showStatus("error", error instanceof Error ? error.message : "Chat message action failed.");
        }
      })();
    },
    [handleRetry, loadHistory, messages.length, refreshCharacterState, selectedCharId, sendMessage, shouldEnableVoiceForInput, showStatus]
  );
  const handleRailStateChanged = useCallback(() => {
    if (selectedCharId) void refreshCharacterState(selectedCharId);
  }, [refreshCharacterState, selectedCharId]);

  const lookStudioSummary = useMemo(() => {
    const ready = avatarAssets.filter((asset) => asset.image_usable !== false && !asset.hidden && !asset.expression_variant_of).length;
    const expressionRoot = avatarAssets.find((asset) => asset.id === activeAssetId && !asset.expression_variant_of);
    const expressions = expressionRoot?.expression_variants ?? {};
    const totalRequired = LOOK_PACK_REQUIRED_EXPRESSIONS.length;
    const faces = LOOK_PACK_REQUIRED_EXPRESSIONS.filter((key) => Boolean(expressions[key])).length;
    return {
      ready,
      outfits: avatarOutfits.length,
      faces,
      total: totalRequired,
    };
  }, [avatarAssets, avatarOutfits.length, activeAssetId]);

  const composerModeHint = useMemo(() => {
    const replyMode = settings?.experience.reply_mode ?? "text";
    switch (replyMode) {
      case "voice":
        return "Spoken Reply";
      case "auto_voice":
        return "Push-to-Talk";
      case "text_and_voice":
        return "Text + Voice";
      default:
        return "Text Chat";
    }
  }, [settings]);

  if (!selectedCharId) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <div className="flex flex-col items-center gap-5 animate-fade-in">
          <div className="typing-dots" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          <div className="text-sm font-semibold uppercase tracking-[0.32em] text-white/55">Loading Lilly</div>
        </div>
      </div>
    );
  }

  // ── Shared layout pieces ──────────────────────────────────────────────
  // The classic 3-zone layout and presence mode render the SAME stage, chat
  // panel and companion rail (identical props/handlers) — only the framing
  // around them changes. Plain JSX builders, no hooks, so mode switches can
  // never reorder hook calls.
  const renderStage = (variant: "panel" | "presence") => (
    <LillyStage
      variant={variant}
      presenceActive={presenceOn}
      onEnterPresence={enterPresence}
      asset={activeAsset}
      assets={avatarAssets}
      characterName={charName}
      currentExpression={stageRenderExpression}
      forceTalkingVariant={stageTalkingPreview || textReplyTalking || pendingSpeech}
      selectedModel={selectedModel}
      live2dModels={live2dModels}
      vrmModel={vrmModel}
      speaking={speaking}
      pendingSpeech={pendingSpeech}
      userTyping={userTyping}
      listening={listening}
      state={characterState}
      getAudioLevels={getAudioLevels}
      getPendingSpeechLevel={getPendingSpeechLevel}
      stageZoom={stageZoom}
      stageFraming={stageFraming}
      stageBackground={stageBackground}
      stagePreset={stagePreset}
      stageStyle={stageStyle}
      onResolvedPortraitExpressionChange={setResolvedPortraitExpression}
      onStageZoomChange={handleStageZoomChange}
      onStageFramingChange={handleStageFramingChange}
      onStageBackgroundChange={handleStageBackgroundChange}
      onStagePresetChange={handleStagePresetChange}
      onStageStyleChange={handleStageStyleChange}
      onLive2DModelChange={handleLive2DModelChange}
      onOpenLookStudio={openLookStudio}
      onCreateLook={() => setPirateSeedRequest({ id: Date.now(), text: `${charName}, ` })}
    />
  );

  const renderChatPanel = (heightVariant: "desktop" | "fill") => (
    <ChatPanel
      messages={messages}
      totalMessageCount={totalMessageCount}
      loading={loading}
      streamingText={streamingText}
      characterId={selectedCharId}
      characterName={charName}
      characterPortraitUrl={activeAsset?.local_url}
      onSend={handleSend}
      onClearConversation={handleConversationCleared}
      onFreshStart={handleFreshStartWithReset}
      onTypingChange={handleTypingChange}
      listening={listening}
      onMicToggle={handleMicToggle}
      autoScrollEnabled={settings?.experience.auto_scroll ?? true}
      onAutoScrollToggle={handleAutoScrollToggle}
      composerModeHint={composerModeHint}
      speaking={speaking}
      pendingSpeech={pendingSpeech}
      userTyping={userTyping}
      visualNotice={visualNotice}
      pirateJobs={chatPirateJobs}
      pirateReferenceLabel={activeAssetId ? `active stage image (${activeAssetId})` : "no active stage image"}
      pirateSeedRequest={pirateSeedRequest}
      onRequestPirateImage={handlePirateMenuRequest}
      onDraftPiratePrompt={handlePiratePromptDraft}
      onPirateReplyCommand={handlePirateReplyCommand}
      onPirateImportImage={handleImportPirateImageFromChat}
      onOpenLookStudio={openLookStudio}
      onPlayMessageVoice={handlePlayMessageVoice}
      voiceBusyText={voiceBusyKey}
      onBuildExactCommand={handleBuildExactCommand}
      toneMode={settings?.experience.tone_mode ?? "adaptive"}
      replyMode={settings?.experience.reply_mode ?? "text"}
      mood={stateMoodLabel}
      reactions={reactionByMessage}
      onReact={handleReact}
      onReactionReply={handleReactionReply}
      onRetry={handleRetryClick}
      branchName="Main"
      branchCount={1}
      onOpenBranches={handleOpenBranches}
      onMessageAction={handleMessageAction}
      onCancelPirateJob={handleCancelPirateJob}
      heightVariant={heightVariant}
    />
  );

  const controlRailNode = (
    <LillyControlRail
      nsfwOn={nsfwOn}
      onToggleNsfw={toggleNsfw}
      characters={characters}
      characterId={selectedCharId}
      characterName={charName}
      settings={settings}
      memoryProfile={memoryProfile}
      state={characterState}
      assets={avatarAssets}
      models={models}
      onClose={closeRail}
      onConversationCleared={handleConversationCleared}
      onStateChanged={handleRailStateChanged}
      onRefreshData={refreshDesktopData}
      onSaveExperience={saveExperience}
      onSaveTtsSettings={saveTtsSettings}
      onSwitchTtsProvider={switchTtsProvider}
      onSaveOpenClawSettings={saveOpenClawSettings}
      onCharacterSwitch={handleCharacterSwitchWithNotice}
      onFreshStart={handleFreshStart}
      onApplyStagePreset={applyStagePreset}
      onLive2DModelChange={handleLive2DModelChange}
      onOpenLookStudio={openLookStudio}
      lookStudioSummary={lookStudioSummary}
    />
  );

  return (
    <div className="lilly-shell">
      {/* Futuristic ambient backdrop — slow aurora bloom + faint tech grid behind the floating islands. */}
      <div className="lilly-ambient-field" aria-hidden />
      {/* Skip link — revealed on keyboard focus so screen-reader users can jump past the stage */}
      <a
        href={presenceOn ? "#lilly-presence-composer" : "#lilly-composer"}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-rose-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-xl"
      >
        Skip to message composer
      </a>
      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`surface-glass-strong fixed left-1/2 top-5 z-50 -translate-x-1/2 rounded-full border px-5 py-2.5 text-sm font-medium shadow-2xl animate-slide-up ${
            statusNotice.kind === "error"
              ? "border-rose-400/40 text-rose-100"
              : statusNotice.kind === "success"
                ? "border-emerald-400/40 text-emerald-100"
                : "border-cyan-400/40 text-cyan-100"
          }`}
        >
          {statusNotice.message}
        </div>
      )}

      {!adultGateAccepted && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-[rgba(5,6,10,0.86)] px-5 backdrop-blur-xl">
          <div className="w-full max-w-lg rounded-[28px] border border-rose-300/25 bg-[rgba(20,14,22,0.96)] p-6 shadow-[0_30px_100px_-40px_rgba(255,80,130,0.75)]">
            <div className="text-[10px] font-semibold uppercase tracking-[0.34em] text-rose-200/85">
              Adult Boundary
            </div>
            <h1 className="mt-2 text-2xl font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
              LillyCompanion is for adults only
            </h1>
            <div className="mt-4 space-y-2 text-sm leading-relaxed text-white/70">
              <p>You must be 18 or older to use this companion app.</p>
              <p>
                Adult mode is limited to consenting adult fictional companion content. Prompts involving minors,
                coercion, illegal content, non-consensual material, or real-person exploitation are blocked.
              </p>
              <p>
                Generated images, memories, and provider calls may be stored locally on this Windows machine depending
                on your settings.
              </p>
            </div>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={acceptAdultGate}
                className="rounded-2xl border border-rose-300/45 bg-rose-500/20 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-rose-50 transition hover:bg-rose-500/30"
              >
                I am 18+
              </button>
              <button
                type="button"
                onClick={() => window.close()}
                className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/60 transition hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {presenceOn ? (
        <>
          {/* ── Presence mode — full-bleed visual-novel layout ── */}
          {/* Stage backdrop: the character fills the viewport behind everything */}
          <div className="fixed inset-0 z-0">{renderStage("presence")}</div>

          {/* Floating dock — companion panel (rail + character library), Look Studio, exit */}
          <PresenceDock
            railOpen={rightColumnOpen}
            onToggleRail={toggleRail}
            onOpenLookStudio={openLookStudio}
            onExitPresence={exitPresence}
          />

          {/* Right-edge collapsed tab → slides out the FULL ChatPanel (history,
              image creator, job cards, lightbox, branch/regen — all shared) */}
          <PresenceHistoryDrawer
            characterName={charName}
            seedRequestId={pirateSeedRequest?.id ?? null}
            activeJobCount={activePirateJobCount}
          >
            {renderChatPanel("fill")}
          </PresenceHistoryDrawer>

          {/* Her words appear FROM her — glass dialogue box + slim composer */}
          <PresenceDialogue
            characterName={charName}
            messages={messages}
            streamingText={streamingText}
            loading={loading}
            speaking={speaking}
            pendingSpeech={pendingSpeech}
            listening={listening}
            expression={resolvedPortraitExpression ?? stageExpressionPreview ?? currentExpression}
            mood={stateMoodLabel}
            onSend={handleSend}
            onTypingChange={handleTypingChange}
            onMicToggle={handleMicToggle}
            onPlayMessageVoice={handlePlayMessageVoice}
            voiceBusyText={voiceBusyKey}
            onRetry={handleRetryClick}
          />

          {/* Companion rail — always a floating overlay in presence mode */}
          {rightColumnOpen && (
            <>
              <button
                type="button"
                aria-label="Close Lilly console"
                onClick={closeRail}
                className="fixed inset-0 z-[45] cursor-default bg-black/60 backdrop-blur-[6px] animate-scrim-in"
              />
              <div
                className="fixed right-0 top-0 z-[46] h-full w-full max-w-md overflow-hidden p-3 sm:p-4 animate-slide-in-right"
                role="dialog"
                aria-label="Companion settings"
                aria-modal="true"
              >
                {controlRailNode}
              </div>
            </>
          )}
        </>
      ) : (
        <>
      {/* Top strip */}
      <TopStrip
        characterName={charName}
        modelName={settings?.llm.model ?? "not configured"}
        mood={stateMoodLabel}
        visualSummary={currentVisualSummary}
        voiceSupported={voiceSupported}
        speaking={speaking}
        pendingSpeech={pendingSpeech}
        loading={loading}
        listening={listening}
        userTyping={userTyping}
        openLookStudio={openLookStudio}
        toggleRail={toggleRail}
        railOpen={rightColumnOpen}
      />

      <div
        className={`grid flex-1 gap-5 md:gap-6 ${
          rightColumnOpen
            ? "xl:grid-cols-[minmax(0,1fr)_minmax(340px,360px)_56px]"
            : "xl:grid-cols-[minmax(0,1fr)_56px]"
        }`}
      >
        <main
          className={`grid min-w-0 gap-5 md:gap-6 ${
            rightColumnOpen
              ? "xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.9fr)] xl:items-start"
              : "xl:grid-cols-[minmax(0,640px)_minmax(0,1fr)] xl:items-start"
          }`}
        >
          {renderStage("panel")}

          {renderChatPanel("desktop")}
        </main>

        {rightColumnOpen && (
          <>
            {/* Mobile scrim — closes rail when tapped */}
            <button
              type="button"
              aria-label="Close Lilly console"
              onClick={closeRail}
              className="fixed inset-0 z-30 cursor-default bg-black/60 backdrop-blur-[6px] animate-scrim-in xl:hidden"
            />
            <div
              className="fixed right-0 top-0 z-40 h-full w-full max-w-md overflow-hidden p-3 sm:p-4 animate-slide-in-right xl:static xl:z-auto xl:h-[calc(100dvh-154px)] xl:min-h-0 xl:w-[400px] xl:max-w-none xl:animate-none xl:p-0"
              role="dialog"
              aria-label="Companion settings"
              aria-modal="true"
            >
              {controlRailNode}
            </div>
          </>
        )}
        <aside className="hidden xl:flex xl:items-start xl:justify-center">
          <button
            type="button"
            onClick={toggleRail}
            className="lilly-island sticky top-4 mt-1 inline-flex h-12 w-12 items-center justify-center rounded-2xl text-white/75 transition hover:-translate-y-0.5 hover:text-white"
            title={rightColumnOpen ? "Collapse companion rail" : "Expand companion rail"}
            aria-label={rightColumnOpen ? "Collapse companion rail" : "Expand companion rail"}
          >
            {rightColumnOpen ? "×" : "≡"}
          </button>
        </aside>
      </div>
        </>
      )}

      {lookStudioOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[90] grid place-items-center bg-[var(--ink-900)] text-sm text-white/65">
              Opening Look Studio...
            </div>
          }
        >
          <LookStudioWorkspace
            open={lookStudioOpen}
            characterId={selectedCharId}
            characterName={charName}
            nsfwOn={nsfwOn}
            onToggleNsfw={toggleNsfw}
            settings={settings}
            assets={avatarAssets}
            outfits={avatarOutfits}
            activeAssetId={activeAssetId}
            generating={generatingAsset}
            editing={editingAsset}
            pirateJobs={pirateJobs}
            previewExpression={stageExpressionPreview}
            previewTalkingVariant={stageTalkingPreview}
            onClose={closeLookStudio}
            onSelectAsset={handleSelectAsset}
            onApplyOutfit={handleApplyOutfit}
            onDeleteOutfit={handleDeleteOutfit}
            onSaveOutfit={handleSaveOutfit}
            onGenerateBase={handleGenerateBase}
            onEditAsset={handleEditAsset}
            onRefreshPirateJob={handleRefreshPirateJob}
            onSendPirateJob={handleSendPirateJob}
            onImportPirateJob={handleImportPirateJob}
            onSaveAvatarSettings={saveAvatarSettings}
            onPreviewStageExpression={handleStageExpressionPreview}
            onRefreshData={refreshDesktopData}
          />
        </Suspense>
      )}
    </div>
  );
}

interface TopStripProps {
  characterName: string;
  modelName: string;
  mood: string;
  visualSummary: string;
  voiceSupported: boolean;
  speaking: boolean;
  pendingSpeech: boolean;
  loading: boolean;
  listening: boolean;
  userTyping: boolean;
  openLookStudio: () => void;
  toggleRail: () => void;
  railOpen: boolean;
}

function TopStrip({ characterName, mood, speaking, pendingSpeech, loading, listening, userTyping, toggleRail, railOpen }: TopStripProps) {
  const presence = speaking
    ? { label: "speaking", color: "bg-rose-400", text: "text-rose-200" }
    : pendingSpeech
      ? { label: "voice queued", color: "bg-amber-300", text: "text-amber-200" }
    : listening
      ? { label: "listening", color: "bg-amber-300", text: "text-amber-200" }
      : userTyping
        ? { label: "reading you", color: "bg-amber-300", text: "text-amber-200" }
      : loading
        ? { label: "composing", color: "bg-cyan-400", text: "text-cyan-200" }
      : { label: mood, color: "bg-emerald-400", text: "text-white/55" };

  // Slim cyberpunk brand bar. The character name now lives on the stage; the rail
  // toggle is the side ≡ on desktop, so here it is a clean icon shown only on mobile.
  return (
    <header className="lilly-island flex items-center justify-between gap-3 rounded-[20px] px-4 py-2.5 animate-slide-up">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-rose-500 to-cyan-400 text-sm font-bold text-white shadow-[0_0_22px_-4px_var(--rose-500)] ${speaking ? "animate-breathe" : ""}`}
          style={{ fontFamily: "Fraunces, serif" }}
          aria-hidden
        >
          L
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] font-semibold tracking-[0.30em] text-white">LILLY</div>
          <div className="text-[8.5px] font-semibold uppercase tracking-[0.34em] text-cyan-200/55">Companion OS</div>
        </div>
      </div>
      <div className="flex items-center gap-2.5">
        <span className={`presence-pill ${presence.text}`} title={`${characterName} · ${presence.label}`}>
          <span className={`pill-dot ${presence.color} ${speaking || pendingSpeech || listening || userTyping || loading ? "animate-pulse" : ""}`} />
          <span className="pill-label">{characterName}</span>
          <span className="pill-value">{presence.label}</span>
        </span>
        <button
          type="button"
          onClick={toggleRail}
          className="lilly-island grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white/70 transition hover:text-white xl:hidden"
          title={railOpen ? "Hide companion panel" : "Show companion panel"}
          aria-label={railOpen ? "Hide companion panel" : "Show companion panel"}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
        </button>
      </div>
    </header>
  );
}

export default App;
