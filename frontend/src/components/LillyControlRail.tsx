import { memo, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AvatarAsset,
  Character,
  CharacterState,
  LillySettings,
  ModelInfo,
  ShadowMemoryProfile,
  ShadowMemoryNote,
} from "../types";
import { CharacterSwitcher } from "./rail/CharacterSwitcher";
import { VoiceSessionPanel } from "./voice/VoiceSessionPanel";

const MemoryStatePanel = lazy(() => import("./MemoryStatePanel").then((m) => ({ default: m.MemoryStatePanel })));

type RailTab = "companion" | "voice" | "memory" | "advanced";

interface Props {
  characters: Character[];
  characterId: string;
  characterName: string;
  settings: LillySettings | null;
  memoryProfile: ShadowMemoryProfile | null;
  state: CharacterState | null;
  assets: AvatarAsset[];
  models: ModelInfo[];
  nsfwOn: boolean;
  onToggleNsfw: () => void;
  onClose?: () => void;
  onConversationCleared: () => Promise<void>;
  onStateChanged: () => void;
  onRefreshData: () => Promise<void>;
  onSaveExperience: (patch: Partial<LillySettings["experience"]>) => Promise<void>;
  onSaveTtsSettings: (patch: Partial<LillySettings["tts"]>) => Promise<void>;
  onSwitchTtsProvider: (provider: string) => Promise<void>;
  onSaveOpenClawSettings: (patch: Partial<LillySettings["openclaw"]>) => Promise<void>;
  onCharacterSwitch: (characterId: string) => Promise<void>;
  onFreshStart: () => Promise<void>;
  onApplyStagePreset: (preset: string) => Promise<void>;
  onLive2DModelChange: (modelId: string) => Promise<void> | void;
  onOpenLookStudio: () => void;
  lookStudioSummary?: { ready: number; outfits: number; faces: number; total: number };
}

const TABS: { id: RailTab; label: string; icon: string }[] = [
  { id: "companion", label: "Companion", icon: "✦" },
  { id: "voice", label: "Voice", icon: "◌" },
  { id: "memory", label: "Memory", icon: "⟡" },
  { id: "advanced", label: "Advanced", icon: "⚙" },
];

const TONE_MODES = [
  { id: "adaptive", label: "Adaptive", blurb: "reads the room" },
  { id: "playful", label: "Playful", blurb: "light + teasing" },
  { id: "soft", label: "Soft", blurb: "gentle + close" },
  { id: "teasing", label: "Teasing", blurb: "little spicy" },
  { id: "grounding", label: "Grounding", blurb: "calm + rooted" },
  { id: "task-focused", label: "Task", blurb: "help get it done" },
];

const IDLE_MODES = [
  { id: "off", label: "Off", blurb: "silent" },
  { id: "light", label: "Light", blurb: "~3 min" },
  { id: "playful", label: "Playful", blurb: "~2 min" },
  { id: "active_companion", label: "Active", blurb: "~1 min" },
];

const REPLY_MODES = [
  { id: "text", label: "Text Chat", shortLabel: "Text", hint: "Typed chat with silent text replies" },
  { id: "voice", label: "Spoken Reply", shortLabel: "Spoken", hint: "Typed chat with generated TTS replies" },
  { id: "auto_voice", label: "Push-to-Talk", shortLabel: "PTT", hint: "Mic input with spoken replies after voice input" },
  { id: "live_voice", label: "Live Voice", shortLabel: "Live", hint: "Realtime xAI voice session when configured" },
];

const TTS_PROVIDER_OPTIONS = [
  { id: "openai_tts", label: "OpenAI", defaultVoice: "shimmer", requiresKey: true },
  { id: "xai_tts", label: "xAI Grok", defaultVoice: "eve", requiresKey: true },
  { id: "elevenlabs", label: "ElevenLabs", defaultVoice: "EXAVITQu4vr4xnSDxMaL", requiresKey: true },
  { id: "tiktok", label: "Fast Alt", defaultVoice: "en_us_001", requiresKey: false },
] as const;

const STAGE_PRESETS = [
  { id: "default", label: "Default" },
  { id: "close", label: "Closeup" },
  { id: "soft_portrait", label: "Soft" },
  { id: "playful", label: "Playful" },
];

const UI_THEMES = [
  { id: "rose", label: "Rose", swatch: "linear-gradient(135deg,#ff5e8f,#ffb04c)" },
  { id: "cyan", label: "Cyan", swatch: "linear-gradient(135deg,#22d3ee,#f59e0b)" },
  { id: "violet", label: "Violet", swatch: "linear-gradient(135deg,#9b7cff,#5be1f2)" },
  { id: "ember", label: "Ember", swatch: "linear-gradient(135deg,#ef4444,#f59e0b)" },
  { id: "mono", label: "Mono", swatch: "linear-gradient(135deg,#64748b,#3b82f6)" },
];

const UI_BACKDROPS = [
  { id: "ambient", label: "Ambient" },
  { id: "quiet", label: "Quiet" },
  { id: "studio", label: "Studio" },
  { id: "midnight", label: "Midnight" },
];

const UI_DENSITIES = [
  { id: "comfortable", label: "Roomy" },
  { id: "compact", label: "Compact" },
];

interface LlmProvider {
  id: string;
  label: string;
  baseHint: string;
  models: string[];
}

const LLM_PROVIDERS: LlmProvider[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    baseHint: "https://api.deepseek.com",
    models: ["deepseek-v4-flash", "deepseek-v4-pro"],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseHint: "https://openrouter.ai/api/v1",
    models: [
      "openrouter/auto",
      "x-ai/grok-4.3",
      "x-ai/grok-4.3-fast",
      "openrouter/owl-alpha",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      "poolside/laguna-xs.2:free",
      "anthropic/claude-opus-4.8",
      "anthropic/claude-opus-4.8-fast",
      "anthropic/claude-opus-4.6",
      "anthropic/claude-opus-4.6-fast",
      "anthropic/claude-opus-4.5",
      "anthropic/claude-sonnet-4.6",
      "qwen/qwen3-next-80b-a3b-instruct:free",
      "qwen/qwen3-next-80b-a3b-thinking:free",
      "qwen/qwen3-coder:free",
      "qwen/qwen3-coder",
      "qwen/qwen3-max",
      "qwen/qwen3-plus",
      "qwen/qwen3-omni",
      "qwen/qwen3-vl-plus",
      "qwen/qwen3-vl-max",
      "qwen/qwq-32b",
      "moonshotai/kimi-k2.6",
      "deepseek/deepseek-v4-flash",
      "deepseek/deepseek-v4-pro",
      "google/gemini-3.1-pro",
      "openai/gpt-5.4-mini",
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    baseHint: "https://api.openai.com/v1",
    models: ["gpt-5.5", "gpt-5.4", "gpt-5.4-mini", "gpt-5.2-pro", "gpt-5.1", "gpt-5"],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    baseHint: "https://api.anthropic.com/v1",
    models: ["claude-opus-4-6", "claude-opus-4-5", "claude-sonnet-4-6", "claude-haiku-4-5"],
  },
  {
    id: "moonshot",
    label: "Moonshot (Kimi)",
    baseHint: "https://api.moonshot.ai/v1",
    models: ["kimi-k2.6", "kimi-k2.5", "kimi-k2-thinking-turbo"],
  },
  {
    id: "groq",
    label: "Groq",
    baseHint: "https://api.groq.com/openai/v1",
    models: ["openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  },
  {
    id: "openclaw",
    label: "OpenClaw",
    baseHint: "http://127.0.0.1:18789/v1",
    models: ["openclaw/main"],
  },
];

const NOTE_GROUPS = ["This week", "This month", "Older"] as const;
type NoteGroup = (typeof NOTE_GROUPS)[number];

function formatVisualValue(value?: string | null) {
  return String(value || "").replace(/[_-]+/g, " ").trim();
}

function detectProvider(model: string, configured?: string): string {
  const configuredId = String(configured || "").trim();
  if (LLM_PROVIDERS.some((provider) => provider.id === configuredId)) return configuredId;
  if (model.startsWith("deepseek-v4")) return "deepseek";
  if (model.startsWith("claude")) return "anthropic";
  if (model.startsWith("kimi") || model.startsWith("moonshot")) return "moonshot";
  if (model.startsWith("gpt") || model.startsWith("o4")) return "openai";
  if (model.includes("/")) return "openrouter";
  return "openrouter";
}

function bucketNote(note: ShadowMemoryNote): NoteGroup {
  const parsed = Date.parse(note.date);
  if (!Number.isFinite(parsed)) return "Older";
  const now = Date.now();
  const diffMs = now - parsed;
  if (diffMs < 7 * 24 * 60 * 60 * 1000) return "This week";
  if (diffMs < 31 * 24 * 60 * 60 * 1000) return "This month";
  return "Older";
}

interface MemorySearchHit {
  bucket: "Profile" | "Relationship" | "Recall" | "Journal" | "Summary";
  text: string;
  detail?: string;
}

interface OpenClawActivityItem {
  app?: string;
  summary?: string;
  window_title?: string;
  title?: string;
}

interface RunPodStatus {
  enabled: boolean;
  configured: boolean;
  has_api_key: boolean;
  endpoint_id: string;
  default_workflow?: string;
  workflows?: Record<
    string,
    {
      label?: string;
      description?: string;
      purpose?: string;
      family?: string;
      model_family?: string;
      quality_tier?: string;
      recommended_for?: string[];
      generation_defaults?: { width?: number; height?: number; steps?: number; cfg?: number };
      supports_loras?: boolean;
    }
  >;
  lora_registry?: Array<{ id: string; label: string; category?: string; modelFamily?: string; installed?: boolean; path?: string }>;
}

interface RealtimeVoiceStatus {
  enabled: boolean;
  configured: boolean;
  has_api_key: boolean;
  provider: string;
  model: string;
  voice: string;
}

function searchMemory(profile: ShadowMemoryProfile | null, query: string): MemorySearchHit[] {
  const term = query.trim().toLowerCase();
  if (!term || !profile) return [];
  const hits: MemorySearchHit[] = [];
  const matches = (text: string) => text.toLowerCase().includes(term);
  if (profile.summary && matches(profile.summary)) {
    hits.push({ bucket: "Summary", text: profile.summary });
  }
  for (const item of profile.supermemory?.static ?? []) {
    if (matches(item)) hits.push({ bucket: "Profile", text: item });
  }
  for (const item of profile.supermemory?.dynamic ?? []) {
    if (matches(item)) hits.push({ bucket: "Relationship", text: item });
  }
  for (const item of profile.supermemory?.relevant_memories ?? []) {
    if (matches(item.memory)) hits.push({ bucket: "Recall", text: item.memory });
  }
  for (const note of profile.daily_notes ?? []) {
    if (matches(note.content)) hits.push({ bucket: "Journal", text: note.content, detail: note.date });
  }
  return hits.slice(0, 24);
}

export const LillyControlRail = memo(function LillyControlRail({
  characters,
  characterId,
  characterName,
  settings,
  memoryProfile,
  state,
  assets,
  models,
  nsfwOn,
  onToggleNsfw,
  onClose,
  onConversationCleared,
  onStateChanged,
  onRefreshData,
  onSaveExperience,
  onSaveTtsSettings,
  onSwitchTtsProvider,
  onSaveOpenClawSettings,
  onCharacterSwitch,
  onFreshStart,
  onApplyStagePreset,
  onLive2DModelChange,
  onOpenLookStudio,
  lookStudioSummary,
}: Props) {
  const [tab, setTab] = useState<RailTab>("companion");
  const toneMode = settings?.experience.tone_mode ?? "adaptive";
  const idleMode = settings?.experience.idle_mode ?? "light";
  const replyMode = settings?.experience.reply_mode ?? "text";
  const stagePreset = settings?.experience.stage_preset ?? "default";
  const uiTheme = settings?.experience.ui_theme ?? "rose";
  const uiBackdrop = settings?.experience.ui_backdrop ?? "ambient";
  const uiDensity = settings?.experience.ui_density ?? "comfortable";
  const ttsProvider = settings?.tts.provider ?? "tiktok";
  const ttsVoice = settings?.tts.voice ?? "en_us_001";

  // ─── TTS staging ──────────────────────────────────────────────────────────
  const [availableVoices, setAvailableVoices] = useState<{ id: string; name: string }[]>([]);
  const [draftTtsProvider, setDraftTtsProvider] = useState<string>(ttsProvider);
  const [draftTtsVoice, setDraftTtsVoice] = useState<string>(ttsVoice);
  const [draftTtsApiKeys, setDraftTtsApiKeys] = useState<Record<string, string>>({});
  const [showTtsKey, setShowTtsKey] = useState(false);
  const [applyingTts, setApplyingTts] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [voiceNotice, setVoiceNotice] = useState<{ kind: "info" | "success" | "error"; message: string } | null>(null);
  const [openClawActivity, setOpenClawActivity] = useState<OpenClawActivityItem[]>([]);
  const [openClawActivityState, setOpenClawActivityState] = useState<"idle" | "loading" | "ok" | "err">("idle");
  const [runpodStatus, setRunpodStatus] = useState<RunPodStatus | null>(null);
  const [realtimeVoiceStatus, setRealtimeVoiceStatus] = useState<RealtimeVoiceStatus | null>(null);
  const [runpodEndpointDraft, setRunpodEndpointDraft] = useState(settings?.runpod?.endpoint_id ?? "");
  const [runpodWorkflowDraft, setRunpodWorkflowDraft] = useState(settings?.runpod?.default_workflow ?? "lilly_flux_lora_portrait");
  const [runpodKeyDraft, setRunpodKeyDraft] = useState("");
  const [showRunpodKey, setShowRunpodKey] = useState(false);
  const [runpodSaveState, setRunpodSaveState] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [realtimeModelDraft, setRealtimeModelDraft] = useState(settings?.voice_realtime?.model ?? "grok-voice-think-fast-1.0");
  const [realtimeVoiceDraft, setRealtimeVoiceDraft] = useState(settings?.voice_realtime?.voice ?? "eve");
  const [realtimeKeyDraft, setRealtimeKeyDraft] = useState("");
  const [showRealtimeKey, setShowRealtimeKey] = useState(false);
  const [realtimeSaveState, setRealtimeSaveState] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState("");
  const [vadSensitivity, setVadSensitivity] = useState(0.55);
  const [liveTranscriptEnabled, setLiveTranscriptEnabled] = useState(true);
  const [mempalaceSyncState, setMempalaceSyncState] = useState<"idle" | "syncing" | "ok" | "err">("idle");

  useEffect(() => {
    setDraftTtsProvider(ttsProvider);
    setDraftTtsVoice(ttsVoice);
  }, [ttsProvider, ttsVoice]);

  useEffect(() => {
    setRunpodEndpointDraft(settings?.runpod?.endpoint_id ?? "");
    setRunpodWorkflowDraft(settings?.runpod?.default_workflow ?? "lilly_flux_lora_portrait");
  }, [settings?.runpod?.default_workflow, settings?.runpod?.endpoint_id]);

  useEffect(() => {
    setRealtimeModelDraft(settings?.voice_realtime?.model ?? "grok-voice-think-fast-1.0");
    setRealtimeVoiceDraft(settings?.voice_realtime?.voice ?? "eve");
  }, [settings?.voice_realtime?.model, settings?.voice_realtime?.voice]);

  useEffect(() => {
    if (!voiceNotice) return undefined;
    const timer = window.setTimeout(() => setVoiceNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [voiceNotice]);

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices?.enumerateDevices) return undefined;
    navigator.mediaDevices.enumerateDevices()
      .then((devices) => {
        if (cancelled) return;
        const inputs = devices.filter((device) => device.kind === "audioinput");
        setMicDevices(inputs);
        setSelectedMicId((current) => current || inputs[0]?.deviceId || "");
      })
      .catch(() => {
        if (!cancelled) setMicDevices([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!settings?.openclaw.shadow_activity_in_prompt) {
      setOpenClawActivity([]);
      setOpenClawActivityState("idle");
      return undefined;
    }
    let cancelled = false;
    const controller = new AbortController();
    setOpenClawActivityState("loading");
    (async () => {
      try {
        const response = await fetch("/api/openclaw/activity?limit=5&since_minutes=120", { signal: controller.signal });
        if (!response.ok) throw new Error(`activity ${response.status}`);
        const data = (await response.json()) as { items?: OpenClawActivityItem[] };
        if (cancelled) return;
        setOpenClawActivity(Array.isArray(data.items) ? data.items : []);
        setOpenClawActivityState("ok");
      } catch (error) {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
        setOpenClawActivity([]);
        setOpenClawActivityState("err");
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [settings?.openclaw.shadow_activity_in_prompt]);

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      fetch("/api/image/runpod/status").then((response) => (response.ok ? response.json() : null)),
      fetch("/api/voice/realtime/status").then((response) => (response.ok ? response.json() : null)),
    ]).then(([runpod, realtime]) => {
      if (cancelled) return;
      if (runpod.status === "fulfilled") setRunpodStatus(runpod.value as RunPodStatus | null);
      if (realtime.status === "fulfilled") setRealtimeVoiceStatus(realtime.value as RealtimeVoiceStatus | null);
    });
    return () => {
      cancelled = true;
    };
  }, [settings?.runpod?.endpoint_id, settings?.runpod?.api_key, settings?.voice_realtime?.api_key, settings?.voice_realtime?.enabled]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(`/api/voices/${draftTtsProvider}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`voices ${response.status}`);
        const data = (await response.json()) as { id: string; name: string }[];
        if (!cancelled) setAvailableVoices(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setAvailableVoices([]);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [draftTtsProvider]);

  const savedTtsProviders = useMemo(() => settings?.tts_providers ?? {}, [settings?.tts_providers]);
  const selectedTtsProvider =
    TTS_PROVIDER_OPTIONS.find((option) => option.id === draftTtsProvider) ?? TTS_PROVIDER_OPTIONS[0];
  const liveTtsProviderOption =
    TTS_PROVIDER_OPTIONS.find((option) => option.id === ttsProvider) ?? TTS_PROVIDER_OPTIONS[0];
  const savedSelected = savedTtsProviders[draftTtsProvider] ?? {};
  const maskedTtsApiKey =
    draftTtsProvider === ttsProvider ? settings?.tts.api_key ?? null : savedSelected.api_key ?? null;
  const providerNeedsTtsKey = selectedTtsProvider.requiresKey;
  const draftTtsApiKey = draftTtsApiKeys[draftTtsProvider] ?? "";
  const ttsConfigured = providerNeedsTtsKey ? Boolean(maskedTtsApiKey || draftTtsApiKey.trim()) : true;
  const ttsDirty = draftTtsProvider !== ttsProvider || draftTtsVoice !== ttsVoice || draftTtsApiKey.trim().length > 0;
  const draftVoiceLabel = availableVoices.find((voice) => voice.id === draftTtsVoice)?.name ?? draftTtsVoice;
  const liveVoiceLabel =
    draftTtsProvider === ttsProvider
      ? availableVoices.find((voice) => voice.id === ttsVoice)?.name ?? ttsVoice
      : savedTtsProviders[ttsProvider]?.voice ?? ttsVoice;
  const replyModeOption = REPLY_MODES.find((option) => option.id === replyMode) ?? REPLY_MODES[0];
  const replyModeStatusLabel = replyMode === "auto_voice" ? "mic gated" : replyModeOption.shortLabel;
  const ttsKeyTitle = maskedTtsApiKey
    ? `${selectedTtsProvider.label} API key is saved; leave blank to keep it`
    : `${selectedTtsProvider.label} API key`;
  const previewDisabledReason =
    providerNeedsTtsKey && !ttsConfigured
      ? `Add a ${selectedTtsProvider.label} API key before previewing`
      : undefined;
  const applyVoiceDisabledReason =
    applyingTts === "saving"
      ? "Voice settings are being applied"
      : providerNeedsTtsKey && !ttsConfigured
        ? `Add a ${selectedTtsProvider.label} API key before applying`
        : !ttsDirty
          ? "Change provider, voice, or key before applying"
          : undefined;
  const liveVoiceSaveTitle =
    realtimeSaveState === "saving"
      ? "Live voice settings are being saved"
      : "Save the realtime xAI voice model, voice, microphone preference, and optional key";

  const switchTtsProviderDraft = useCallback(
    (providerId: string) => {
      if (providerId === draftTtsProvider) return;
      const option = TTS_PROVIDER_OPTIONS.find((opt) => opt.id === providerId) ?? TTS_PROVIDER_OPTIONS[0];
      const savedVoice =
        savedTtsProviders[providerId]?.voice ??
        (providerId === ttsProvider ? ttsVoice : undefined) ??
        option.defaultVoice;
      setDraftTtsProvider(providerId);
      setDraftTtsVoice(savedVoice);
      setShowTtsKey(false);
      setVoiceNotice({ kind: "info", message: `Staged ${option.label}. Preview, then apply.` });
    },
    [draftTtsProvider, savedTtsProviders, ttsProvider, ttsVoice]
  );

  const applyTtsSelection = useCallback(async () => {
    if (providerNeedsTtsKey && !ttsConfigured) {
      setApplyingTts("err");
      setVoiceNotice({ kind: "error", message: `Add a ${selectedTtsProvider.label} API key first.` });
      window.setTimeout(() => setApplyingTts("idle"), 2200);
      return;
    }
    setApplyingTts("saving");
    try {
      if (draftTtsProvider !== ttsProvider) await onSwitchTtsProvider(draftTtsProvider);
      const patch: Partial<LillySettings["tts"]> = { voice: draftTtsVoice };
      if (draftTtsApiKey.trim()) patch.api_key = draftTtsApiKey.trim();
      await onSaveTtsSettings(patch);
      setDraftTtsApiKeys((prev) => ({ ...prev, [draftTtsProvider]: "" }));
      setApplyingTts("ok");
      setVoiceNotice({ kind: "success", message: `Applied ${selectedTtsProvider.label} · ${draftVoiceLabel}.` });
      window.setTimeout(() => setApplyingTts("idle"), 1800);
    } catch (error) {
      console.warn("voice apply failed", error);
      setApplyingTts("err");
      setVoiceNotice({ kind: "error", message: "Voice apply failed. Check the provider key and try again." });
      window.setTimeout(() => setApplyingTts("idle"), 2200);
    }
  }, [draftTtsApiKey, draftTtsProvider, draftTtsVoice, draftVoiceLabel, onSaveTtsSettings, onSwitchTtsProvider, providerNeedsTtsKey, selectedTtsProvider.label, ttsConfigured, ttsProvider]);

  // ─── LLM provider ─────────────────────────────────────────────────────────
  const currentModel = settings?.llm.model ?? "openrouter/auto";
  const currentProvider = useMemo(
    () => detectProvider(currentModel, settings?.llm.provider),
    [currentModel, settings?.llm.provider]
  );
  const [llmProvider, setLlmProvider] = useState(currentProvider);
  const [llmModel, setLlmModel] = useState(currentModel);
  const [llmApiKey, setLlmApiKey] = useState("");
  const [showLlmKey, setShowLlmKey] = useState(false);
  const [llmReasoning, setLlmReasoning] = useState(Boolean(settings?.llm.reasoning_enabled));
  const [llmEffort, setLlmEffort] = useState<"high" | "max">(settings?.llm.reasoning_effort === "max" ? "max" : "high");
  const [llmSaved, setLlmSaved] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [llmTested, setLlmTested] = useState<"idle" | "testing" | "ok" | "err">("idle");

  useEffect(() => {
    setLlmProvider(currentProvider);
    setLlmModel(currentModel);
    setLlmReasoning(Boolean(settings?.llm.reasoning_enabled));
    setLlmEffort(settings?.llm.reasoning_effort === "max" ? "max" : "high");
  }, [currentProvider, currentModel, settings?.llm.reasoning_enabled, settings?.llm.reasoning_effort]);

  const llmProviderInfo = LLM_PROVIDERS.find((option) => option.id === llmProvider) ?? LLM_PROVIDERS[0];
  const llmModelOptions = useMemo(() => {
    if (llmProviderInfo.models.includes(llmModel)) return llmProviderInfo.models;
    return [llmModel, ...llmProviderInfo.models].filter(Boolean);
  }, [llmModel, llmProviderInfo]);

  const saveLlmConfig = useCallback(async () => {
    setLlmSaved("saving");
    try {
      const llmPatch: Record<string, unknown> = {
        provider: llmProviderInfo.id,
        base_url: llmProviderInfo.baseHint,
        model: llmModel,
        reasoning_enabled: llmReasoning,
        reasoning_effort: llmEffort,
      };
      if (llmApiKey.trim()) llmPatch.api_key = llmApiKey.trim();
      const response = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ llm: llmPatch }),
      });
      if (!response.ok) throw new Error(`save failed: ${response.status}`);
      setLlmSaved("ok");
      setLlmApiKey("");
      window.setTimeout(() => setLlmSaved("idle"), 1800);
    } catch (error) {
      console.warn("llm save failed", error);
      setLlmSaved("err");
      window.setTimeout(() => setLlmSaved("idle"), 2400);
    }
  }, [llmApiKey, llmEffort, llmModel, llmProviderInfo, llmReasoning]);

  const testLlmConnection = useCallback(async () => {
    setLlmTested("testing");
    try {
      const response = await fetch("/api/config/test-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: llmProviderInfo.id,
          base_url: llmProviderInfo.baseHint,
          model: llmModel,
          api_key: llmApiKey.trim() || undefined,
          reasoning_enabled: llmReasoning,
          reasoning_effort: llmEffort,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || `test failed: ${response.status}`);
      setLlmTested("ok");
      window.setTimeout(() => setLlmTested("idle"), 1800);
    } catch (error) {
      console.warn("llm test failed", error);
      setLlmTested("err");
      window.setTimeout(() => setLlmTested("idle"), 2200);
    }
  }, [llmApiKey, llmEffort, llmModel, llmProviderInfo, llmReasoning]);

  // ─── Memory ───────────────────────────────────────────────────────────────
  const [memoryQuery, setMemoryQuery] = useState("");
  const [memoryView, setMemoryView] = useState<"profile" | "relationship" | "journal" | "recall">("relationship");
  const [diagnosticsVisible, setDiagnosticsVisible] = useState(false);
  const memoryHits = useMemo(() => searchMemory(memoryProfile, memoryQuery), [memoryProfile, memoryQuery]);
  const hasMemoryQuery = memoryQuery.trim().length > 0;
  const supermemoryEnabled = Boolean(memoryProfile?.supermemory?.enabled);
  const mempalaceExportEnabled = Boolean(memoryProfile?.mempalace?.local_export_enabled);
  const mempalaceReady = Boolean(memoryProfile?.mempalace?.export_exists);
  const memoryStatusLabel =
    supermemoryEnabled && mempalaceExportEnabled
      ? "Live + archive"
      : supermemoryEnabled
        ? "Supermemory live"
        : mempalaceExportEnabled
          ? "Archive ready"
          : "Local only";
  const llmHasKey = Boolean(settings?.llm.api_key);
  const voiceHasKey = !liveTtsProviderOption.requiresKey || Boolean(settings?.tts.api_key);
  const falHasKey = Boolean(settings?.avatar.fal_api_key || settings?.avatar.api_key);
  const openClawSelected = settings?.llm.provider === "openclaw";
  const openClawEnabled = Boolean(settings?.openclaw.enabled);
  const openClawHealthOk = openClawSelected ? openClawEnabled : true;
  const openClawHealthDetail = openClawSelected ? (openClawEnabled ? "active" : "off") : "bypass";
  const memoryHealthDetail =
    supermemoryEnabled && mempalaceExportEnabled
      ? "live+archive"
      : supermemoryEnabled
        ? "live"
        : mempalaceExportEnabled
          ? "archive"
          : "local";
  const runpodKeyTitle = runpodStatus?.has_api_key
    ? "RunPod API key is saved; leave blank to keep it"
    : "RunPod API key";
  const runpodSaveTitle =
    runpodSaveState === "saving"
      ? "RunPod settings are being saved"
      : "Save RunPod endpoint, workflow profile, and optional API key";

  const groupedNotes = useMemo(() => {
    const groups = new Map<NoteGroup, ShadowMemoryNote[]>([
      ["This week", []],
      ["This month", []],
      ["Older", []],
    ]);
    for (const note of memoryProfile?.daily_notes ?? []) {
      const bucket = bucketNote(note);
      groups.get(bucket)?.push(note);
    }
    return groups;
  }, [memoryProfile]);

  // ─── Destructive actions ──────────────────────────────────────────────────
  const [resetConfirm, setResetConfirm] = useState("");
  const [resetting, setResetting] = useState(false);
  const resetMemoryTitle =
    resetting
      ? "Memory reset is running"
      : resetConfirm.trim().toUpperCase() === "RESET"
        ? "Reset profile memory, journal notes, relationship state, and visible conversation"
        : "Type RESET to enable the memory reset";

  const handleResetMemory = useCallback(async () => {
    if (resetConfirm.trim().toUpperCase() !== "RESET") return;
    setResetting(true);
    try {
      await fetch("/api/memory/profile/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          character_id: characterId,
          clear_supermemory: true,
          clear_daily_notes: true,
          clear_local_memories: true,
          reset_local_state: true,
          clear_conversation: true,
        }),
      });
      await onRefreshData();
      setResetConfirm("");
    } finally {
      setResetting(false);
    }
  }, [characterId, onRefreshData, resetConfirm]);

  const copyConfigJson = useCallback(async () => {
    if (!settings) return;
    try {
      const maskSecret = <T extends object | undefined>(section: T, key: string): T => {
        if (!section) return section;
        const record = section as Record<string, unknown>;
        return { ...section, [key]: record[key] ? "***" : null } as T;
      };
      const sanitized = {
        ...settings,
        llm: { ...settings.llm, api_key: settings.llm.api_key ? "***" : null },
        tts: { ...settings.tts, api_key: settings.tts.api_key ? "***" : null },
        avatar: {
          ...settings.avatar,
          api_key: settings.avatar.api_key ? "***" : null,
          fal_api_key: settings.avatar.fal_api_key ? "***" : null,
        },
        runpod: maskSecret(settings.runpod, "api_key"),
        voice_realtime: maskSecret(settings.voice_realtime, "api_key"),
        openclaw: maskSecret(settings.openclaw, "gateway_token"),
        supermemory: maskSecret(settings.supermemory, "api_key"),
      };
      await navigator.clipboard.writeText(JSON.stringify(sanitized, null, 2));
    } catch (error) {
      console.warn("copy failed", error);
    }
  }, [settings]);

  const runpodWorkflowOptions = useMemo(() => {
    const workflows = runpodStatus?.workflows ?? settings?.runpod?.workflows ?? {};
    return Object.entries(workflows).map(([id, workflow]) => ({
      id,
      label: workflow.label || id,
      family: workflow.model_family || workflow.family || "model",
      supportsLoras: Boolean(workflow.supports_loras),
      qualityTier: workflow.quality_tier || "custom",
      purpose: workflow.purpose || workflow.description || "",
      defaults: workflow.generation_defaults,
    }));
  }, [runpodStatus?.workflows, settings?.runpod?.workflows]);

  const saveRunpodConfig = useCallback(async () => {
    setRunpodSaveState("saving");
    try {
      const patch: Record<string, unknown> = {
        enabled: true,
        endpoint_id: runpodEndpointDraft.trim(),
        default_workflow: runpodWorkflowDraft,
      };
      if (runpodKeyDraft.trim()) patch.api_key = runpodKeyDraft.trim();
      const response = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runpod: patch }),
      });
      if (!response.ok) throw new Error(`RunPod save failed: ${response.status}`);
      setRunpodKeyDraft("");
      setRunpodSaveState("ok");
      await onRefreshData();
      window.setTimeout(() => setRunpodSaveState("idle"), 1800);
    } catch (error) {
      console.warn("runpod save failed", error);
      setRunpodSaveState("err");
      window.setTimeout(() => setRunpodSaveState("idle"), 2200);
    }
  }, [onRefreshData, runpodEndpointDraft, runpodKeyDraft, runpodWorkflowDraft]);

  const saveRealtimeVoiceConfig = useCallback(async () => {
    setRealtimeSaveState("saving");
    try {
      const patch: Record<string, unknown> = {
        enabled: true,
        provider: "xai",
        model: realtimeModelDraft.trim() || "grok-voice-think-fast-1.0",
        voice: realtimeVoiceDraft.trim() || "eve",
      };
      if (realtimeKeyDraft.trim()) patch.api_key = realtimeKeyDraft.trim();
      const response = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice_realtime: patch }),
      });
      if (!response.ok) throw new Error(`Live voice save failed: ${response.status}`);
      setRealtimeKeyDraft("");
      setRealtimeSaveState("ok");
      await onRefreshData();
      window.setTimeout(() => setRealtimeSaveState("idle"), 1800);
    } catch (error) {
      console.warn("live voice save failed", error);
      setRealtimeSaveState("err");
      window.setTimeout(() => setRealtimeSaveState("idle"), 2200);
    }
  }, [onRefreshData, realtimeKeyDraft, realtimeModelDraft, realtimeVoiceDraft]);

  const syncMempalaceArchive = useCallback(async () => {
    setMempalaceSyncState("syncing");
    try {
      const response = await fetch(`/api/memory/${characterId}/mempalace/export`, { method: "POST" });
      if (!response.ok) throw new Error(`MemPalace export failed: ${response.status}`);
      setMempalaceSyncState("ok");
      await onRefreshData();
      window.setTimeout(() => setMempalaceSyncState("idle"), 1800);
    } catch (error) {
      console.warn("mempalace export failed", error);
      setMempalaceSyncState("err");
      window.setTimeout(() => setMempalaceSyncState("idle"), 2200);
    }
  }, [characterId, onRefreshData]);

  // ─── Header ───────────────────────────────────────────────────────────────
  const presenceText = `Tone ${toneMode.replace("-", " ")} · idle ${idleMode.replace("_", " ")} · replies ${
    replyMode === "auto_voice" ? "voice (mic)" : replyMode === "text_and_voice" ? "text + voice" : replyMode
  }`;

  return (
    <aside className="surface-glass flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[24px] border border-white/8">
      <header className="flex flex-col gap-3 border-b border-white/5 px-5 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.32em] text-rose-200/85">Companion Panel</div>
            <div className="mt-0.5 truncate text-base font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
              {characterName}
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="lilly-btn lilly-btn-ghost !px-2.5 !py-1 !text-[10px] !tracking-[0.18em] xl:hidden"
              aria-label="Close console"
            >
              Close
            </button>
          )}
        </div>
        <p className="text-[11px] leading-relaxed text-white/55">{presenceText}</p>

        <button
          type="button"
          onClick={onOpenLookStudio}
          className="group relative w-full overflow-hidden rounded-2xl border border-rose-300/45 bg-gradient-to-br from-rose-500/25 via-rose-500/10 to-amber-400/15 px-4 py-3 text-left shadow-[0_8px_28px_-10px_rgba(255,94,143,0.6)] transition-all hover:from-rose-500/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-rose-100">Look Studio</div>
              <div className="mt-0.5 text-xs text-white/75">
                {lookStudioSummary
                  ? `${lookStudioSummary.faces} ready / ${lookStudioSummary.total} needed faces · ${lookStudioSummary.outfits} look pack${lookStudioSummary.outfits === 1 ? "" : "s"}`
                  : "Wardrobe + expressions"}
              </div>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-full border border-rose-200/40 bg-rose-500/30 text-base text-white">
              ✿
            </span>
          </div>
        </button>

        <nav className="rounded-[22px] border border-white/10 bg-white/[0.03] p-1" aria-label="Companion panel sections">
          <div className="grid grid-cols-2 gap-1 min-[420px]:grid-cols-4">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-label={item.label}
                title={`${item.label} controls`}
                className={`rounded-full px-1.5 py-2 text-[9px] font-semibold uppercase tracking-[0.1em] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                  tab === item.id
                    ? "bg-gradient-to-br from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.7)]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <span className="mr-0.5 opacity-75" aria-hidden="true">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
        </nav>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-5 scrollbar-thin scrollbar-rose">
        {tab === "companion" && (
          <div className="space-y-5">
            <CharacterSwitcher
              characters={characters}
              characterId={characterId}
              assets={assets}
              models={models}
              memoryProfile={memoryProfile}
              nsfwOn={nsfwOn}
              stageStyle={settings?.experience.stage_style}
              onCharacterSwitch={onCharacterSwitch}
              onRefreshData={onRefreshData}
              onToggleNsfw={onToggleNsfw}
              onUseLive2D={() => onSaveExperience({ stage_style: "live2d" })}
              onLive2DModelChange={onLive2DModelChange}
              onOpenLookStudio={onOpenLookStudio}
            />

            <section className="lilly-card space-y-3 !p-3.5">
              <div className="flex items-center justify-between">
                <div className="section-label">Presence</div>
                <button
                  type="button"
                  onClick={() => void onFreshStart()}
                  title="Clear this chat only. Memories stay intact."
                  className="lilly-btn !border-rose-400/40 !bg-rose-500/15 !text-rose-100 hover:!bg-rose-500/25 !px-3 !py-1 !text-[10px] !tracking-[0.18em]"
                >
                  Fresh Start
                </button>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="section-label">Tone</div>
                  {state?.mood && (
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/45">
                      {state.mood}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TONE_MODES.map((option) => {
                    const active = toneMode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => void onSaveExperience({ tone_mode: option.id })}
                        title={option.blurb}
                        className={`rounded-xl border px-2.5 py-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                          active
                            ? "border-rose-400/50 bg-rose-500/15 text-white shadow-[0_8px_24px_-10px_rgba(255,94,143,0.6)]"
                            : "border-white/10 bg-white/[0.02] text-white/70 hover:border-white/20 hover:text-white"
                        }`}
                      >
                        <div className="truncate text-[10px] font-semibold uppercase tracking-[0.18em]">{option.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-2">
                <div>
                  <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">Idle Chatter</div>
                  <div className="grid grid-cols-4 gap-1">
                  {IDLE_MODES.map((option) => {
                    const active = idleMode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => void onSaveExperience({ idle_mode: option.id })}
                        className={`rounded-lg border px-1.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                          active
                            ? "border-amber-300/50 bg-amber-400/15 text-amber-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                        title={option.blurb}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">Stage Mood</div>
                  <div className="grid grid-cols-4 gap-1">
                  {STAGE_PRESETS.map((preset) => {
                    const active = stagePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => void onApplyStagePreset(preset.id)}
                        className={`rounded-lg border px-1.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                          active
                            ? "border-lilac-300/40 text-white"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                        style={active ? { background: "rgba(178,139,255,0.18)" } : undefined}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  </div>
                </div>
              </div>
            </section>

            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="section-label">Appearance</div>
                  <div className="mt-1 text-[11px] text-white/45">
                    {UI_THEMES.find((item) => item.id === uiTheme)?.label ?? uiTheme} ·{" "}
                    {UI_BACKDROPS.find((item) => item.id === uiBackdrop)?.label ?? uiBackdrop}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onSaveExperience({ ui_theme: "rose", ui_backdrop: "ambient", ui_density: "comfortable" })}
                  className="lilly-btn lilly-btn-ghost !px-2.5 !py-1.5 !text-[9px] !tracking-[0.16em]"
                  title="Restore the default LillyCompanion appearance."
                >
                  Reset
                </button>
              </div>
              <div>
                <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">Theme</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {UI_THEMES.map((theme) => {
                    const active = uiTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => void onSaveExperience({ ui_theme: theme.id })}
                        className={`group grid min-h-12 place-items-center rounded-xl border p-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                          active ? "border-white/45 bg-white/[0.08]" : "border-white/10 bg-white/[0.02] hover:border-white/20"
                        }`}
                        title={`Use ${theme.label} theme`}
                        aria-label={`Use ${theme.label} theme`}
                      >
                        <span className="h-5 w-5 rounded-full border border-white/25 shadow" style={{ background: theme.swatch }} />
                        <span className="mt-1 text-[8px] font-semibold uppercase tracking-[0.1em] text-white/60 group-hover:text-white">
                          {theme.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_96px]">
                <div>
                  <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">Backdrop</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {UI_BACKDROPS.map((backdrop) => {
                      const active = uiBackdrop === backdrop.id;
                      return (
                        <button
                          key={backdrop.id}
                          type="button"
                          onClick={() => void onSaveExperience({ ui_backdrop: backdrop.id })}
                          className={`rounded-xl border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.14em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                            active ? "border-cyan-300/45 bg-cyan-400/12 text-cyan-100" : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white"
                          }`}
                        >
                          {backdrop.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">Density</div>
                  <div className="grid gap-1.5">
                    {UI_DENSITIES.map((density) => {
                      const active = uiDensity === density.id;
                      return (
                        <button
                          key={density.id}
                          type="button"
                          onClick={() => void onSaveExperience({ ui_density: density.id })}
                          className={`rounded-xl border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.14em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                            active ? "border-amber-300/45 bg-amber-400/12 text-amber-100" : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white"
                          }`}
                        >
                          {density.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {tab === "voice" && (
          <div className="space-y-5">
            <section className="lilly-card space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="section-label">Voice</div>
                  <div className="mt-1 text-[11px] font-semibold text-white/55">
                    {liveTtsProviderOption.label} · {liveVoiceLabel}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full border border-cyan-300/25 bg-cyan-500/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-cyan-100"
                  title={replyModeOption.hint}
                >
                  {replyModeStatusLabel}
                </span>
              </div>
              <div>
                <div className="section-label mb-2">Reply Mode</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {REPLY_MODES.map((option) => {
                    const active = replyMode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => void onSaveExperience({ reply_mode: option.id })}
                        title={option.hint}
                        aria-label={`${option.label}: ${option.hint}`}
                        className={`rounded-xl border px-2.5 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 ${
                          active
                            ? "border-cyan-300/50 bg-cyan-500/15 text-cyan-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                      >
                        <span className="block">{option.shortLabel}</span>
                        <span className="mt-0.5 block text-[8px] font-medium normal-case tracking-normal text-white/45">
                          {option.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {(replyMode === "voice" || replyMode === "auto_voice") && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-1 text-[10px] font-semibold uppercase tracking-[0.18em]">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => void onSaveExperience({ reply_mode: "voice", voice_auto_after_input: false })}
                      title="Typed chat always requests generated TTS replies"
                      aria-label="Always speak: typed chat always requests generated TTS replies"
                      className={`rounded-lg px-2 py-2 transition ${
                        replyMode === "voice" ? "bg-cyan-500/15 text-cyan-100" : "text-white/55 hover:text-white"
                      }`}
                    >
                      Always speak
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSaveExperience({ reply_mode: "auto_voice", voice_auto_after_input: true })}
                      title="Only microphone input requests generated TTS replies"
                      aria-label="Only after mic: only microphone input requests generated TTS replies"
                      className={`rounded-lg px-2 py-2 transition ${
                        replyMode === "auto_voice" ? "bg-cyan-500/15 text-cyan-100" : "text-white/55 hover:text-white"
                      }`}
                    >
                      Only after mic
                    </button>
                  </div>
                </div>
              )}
              {replyMode === "live_voice" && (
                <div className="space-y-2.5 rounded-xl border border-cyan-300/25 bg-cyan-500/10 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-100">
                        Live Voice · xAI
                      </div>
                      <div className="mt-1 text-[11px] leading-relaxed text-cyan-50/65">
                        Realtime voice uses the active character, memory, state, and recent chat context.
                      </div>
                    </div>
                    <span
                      className="rounded-full border border-cyan-200/25 bg-cyan-300/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-cyan-100"
                      title={realtimeVoiceStatus?.configured ? "Live Voice can request realtime xAI sessions" : "Save an xAI realtime key before starting Live Voice"}
                    >
                      {realtimeVoiceStatus?.configured ? "ready" : "key"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <input
                      value={realtimeModelDraft}
                      onChange={(event) => setRealtimeModelDraft(event.target.value)}
                      className="lilly-input min-w-0 !rounded-xl !py-2 !text-xs"
                      placeholder="grok-voice-think-fast-1.0"
                      title="xAI realtime voice model"
                      aria-label="xAI realtime voice model"
                    />
                    <input
                      value={realtimeVoiceDraft}
                      onChange={(event) => setRealtimeVoiceDraft(event.target.value)}
                      className="lilly-input min-w-0 !rounded-xl !py-2 !text-xs"
                      placeholder="eve"
                      title="xAI realtime voice"
                      aria-label="xAI realtime voice"
                    />
                  </div>
                  <select
                    value={selectedMicId}
                    onChange={(event) => setSelectedMicId(event.target.value)}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                    title="Microphone device for Live Voice sessions"
                    aria-label="Microphone device for Live Voice sessions"
                  >
                    {micDevices.length === 0 ? (
                      <option value="" className="bg-[var(--ink-800)]">Default microphone</option>
                    ) : (
                      micDevices.map((device, index) => (
                        <option key={device.deviceId || index} value={device.deviceId} className="bg-[var(--ink-800)]">
                          {device.label || `Microphone ${index + 1}`}
                        </option>
                      ))
                    )}
                  </select>
                  <label className="block rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                      <span>VAD sensitivity</span>
                      <span className="text-cyan-100">{Math.round(vadSensitivity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="0.9"
                      step="0.05"
                        value={vadSensitivity}
                        onChange={(event) => setVadSensitivity(Number(event.target.value))}
                        className="mt-2 w-full accent-cyan-300"
                        title="Voice activity detection sensitivity"
                        aria-label="Voice activity detection sensitivity"
                      />
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/70">
                    <span>Show live transcript in panel</span>
                      <input
                        type="checkbox"
                        className="lilly-check"
                        checked={liveTranscriptEnabled}
                        onChange={(event) => setLiveTranscriptEnabled(event.target.checked)}
                        title="Show live voice transcript in the panel"
                        aria-label="Show live voice transcript in panel"
                      />
                  </label>
                  <VoiceSessionPanel
                    disabled={!realtimeVoiceStatus?.configured}
                    characterId={characterId}
                    deviceId={selectedMicId}
                    vadSensitivity={vadSensitivity}
                    showTranscript={liveTranscriptEnabled}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type={showRealtimeKey ? "text" : "password"}
                      value={realtimeKeyDraft}
                      onChange={(event) => setRealtimeKeyDraft(event.target.value)}
                      className="lilly-input !rounded-xl !py-2 !text-sm"
                      placeholder={realtimeVoiceStatus?.has_api_key ? "xAI key set — leave blank to keep" : "xAI API key"}
                      title={realtimeVoiceStatus?.has_api_key ? "xAI realtime key is saved; leave blank to keep it" : "xAI realtime API key"}
                      aria-label="xAI realtime API key"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRealtimeKey((value) => !value)}
                      title={showRealtimeKey ? "Hide xAI realtime key" : "Show xAI realtime key"}
                      aria-label={showRealtimeKey ? "Hide xAI realtime key" : "Show xAI realtime key"}
                      className="lilly-btn lilly-btn-ghost !px-2.5 !py-2 !text-[10px]"
                    >
                      {showRealtimeKey ? "Hide" : "Show"}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void saveRealtimeVoiceConfig()}
                    disabled={realtimeSaveState === "saving"}
                    title={liveVoiceSaveTitle}
                    aria-label="Save Live Voice settings"
                    className="lilly-btn w-full !border-cyan-400/40 !bg-cyan-500/15 !text-cyan-100"
                  >
                    {realtimeSaveState === "saving" ? "Saving..." : realtimeSaveState === "ok" ? "Saved" : realtimeSaveState === "err" ? "Failed" : "Save Live Voice"}
                  </button>
                </div>
              )}
              <div>
                <div className="section-label mb-2">Generated TTS Provider</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TTS_PROVIDER_OPTIONS.map((option) => {
                    const active = draftTtsProvider === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => switchTtsProviderDraft(option.id)}
                        title={`${option.label} generated TTS provider${option.requiresKey ? "; API key required" : "; no API key required"}`}
                        aria-label={`${option.label} generated TTS provider${option.requiresKey ? ", API key required" : ", no API key required"}`}
                        className={`rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                          active
                            ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {providerNeedsTtsKey && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
                    <span>Voice Key {maskedTtsApiKey ? "· set" : "· missing"}</span>
                    <button
                      type="button"
                      onClick={() => setShowTtsKey((value) => !value)}
                      title={showTtsKey ? `Hide ${selectedTtsProvider.label} key` : `Show ${selectedTtsProvider.label} key`}
                      aria-label={showTtsKey ? `Hide ${selectedTtsProvider.label} key` : `Show ${selectedTtsProvider.label} key`}
                      className="lilly-btn lilly-btn-ghost !px-2 !py-1 !text-[10px]"
                    >
                      {showTtsKey ? "hide" : "show"}
                    </button>
                  </div>
                  <input
                    type={showTtsKey ? "text" : "password"}
                    value={draftTtsApiKey}
                    onChange={(event) => setDraftTtsApiKeys((prev) => ({ ...prev, [draftTtsProvider]: event.target.value }))}
                    placeholder={maskedTtsApiKey ? "•••• (leave blank to keep)" : "Provider API key"}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                    title={ttsKeyTitle}
                    aria-label={`${selectedTtsProvider.label} API key`}
                  />
                </div>
              )}
              <div>
                <div className="section-label mb-2">Generated TTS Voice</div>
                <select
                  value={draftTtsVoice}
                  onChange={(event) => setDraftTtsVoice(event.target.value)}
                  className="lilly-input !rounded-xl !py-2 !text-sm"
                  title={`${selectedTtsProvider.label} generated TTS voice`}
                  aria-label={`${selectedTtsProvider.label} generated TTS voice`}
                >
                  {availableVoices.map((voice) => (
                    <option key={voice.id} value={voice.id} className="bg-[var(--ink-800)]">{voice.name}</option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-white/55">
                Live: <span className="font-semibold text-white/85">{liveTtsProviderOption.label}</span> · {liveVoiceLabel}
                {ttsDirty && (
                  <div className="mt-1 text-rose-100/85">
                    Staged: <span className="font-semibold">{selectedTtsProvider.label}</span> · {draftVoiceLabel}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <VoicePreviewButton
                  characterName={characterName}
                  provider={draftTtsProvider}
                  voice={draftTtsVoice}
                  apiKey={draftTtsApiKey.trim() || undefined}
                  voiceLabel={draftVoiceLabel}
                  disabled={providerNeedsTtsKey && !ttsConfigured}
                  disabledReason={previewDisabledReason}
                  onFeedback={setVoiceNotice}
                />
                <button
                  type="button"
                  onClick={() => void applyTtsSelection()}
                  disabled={!ttsDirty || applyingTts === "saving" || (providerNeedsTtsKey && !ttsConfigured)}
                  title={applyVoiceDisabledReason ?? `Apply ${selectedTtsProvider.label} · ${draftVoiceLabel}`}
                  aria-label="Apply generated TTS voice settings"
                  className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {applyingTts === "saving" ? "Applying..." : applyingTts === "ok" ? "Applied" : applyingTts === "err" ? "Failed" : "Apply Voice"}
                </button>
              </div>
              {voiceNotice && (
                <div
                  className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                    voiceNotice.kind === "success"
                      ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-100"
                      : voiceNotice.kind === "error"
                        ? "border-rose-400/35 bg-rose-500/10 text-rose-100"
                        : "border-cyan-400/35 bg-cyan-500/10 text-cyan-100"
                  }`}
                >
                  {voiceNotice.message}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "companion" && (
          <div className="mt-5 space-y-5">
            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>Model & Provider</span>
                <span className="text-[10px] uppercase tracking-[0.18em] text-white/40">{llmProviderInfo.label}</span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
                <select
                  value={llmProvider}
                  onChange={(event) => {
                    const next = event.target.value;
                    setLlmProvider(next);
                    const provider = LLM_PROVIDERS.find((option) => option.id === next);
                    if (provider && !provider.models.includes(llmModel)) setLlmModel(provider.models[0]);
                  }}
                  className="lilly-input !rounded-xl !py-2 !text-sm"
                >
                  {LLM_PROVIDERS.map((option) => (
                    <option key={option.id} value={option.id} className="bg-[var(--ink-800)]">{option.label}</option>
                  ))}
                </select>
                <select
                  value={llmModel}
                  onChange={(event) => setLlmModel(event.target.value)}
                  className="lilly-input !rounded-xl !py-2 !text-sm"
                >
                  {llmModelOptions.map((model) => (
                    <option key={model} value={model} className="bg-[var(--ink-800)]">{model}</option>
                  ))}
                </select>
                <input
                  value={llmModel}
                  onChange={(event) => setLlmModel(event.target.value.trim())}
                  placeholder="Custom model id, e.g. openrouter/owl-alpha"
                  className="lilly-input !rounded-xl !py-2 !text-sm"
                />
                <div className="flex gap-1.5">
                  <input
                    type={showLlmKey ? "text" : "password"}
                    value={llmApiKey}
                    onChange={(event) => setLlmApiKey(event.target.value)}
                    placeholder={settings?.llm.api_key ? "•••• (leave blank to keep)" : "Provider API key"}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLlmKey((value) => !value)}
                    className="lilly-btn lilly-btn-ghost !px-2.5 !py-1 !text-[10px] !tracking-[0.18em]"
                  >
                    {showLlmKey ? "hide" : "show"}
                  </button>
                </div>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/70">
                  <span>Reasoning</span>
                  <input
                    type="checkbox"
                    className="lilly-check"
                    checked={llmReasoning}
                    onChange={(event) => setLlmReasoning(event.target.checked)}
                  />
                </label>
                {llmReasoning && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["high", "max"] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setLlmEffort(level)}
                        className={`rounded-xl border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition ${
                          llmEffort === level
                            ? "border-cyan-300/45 bg-cyan-400/12 text-cyan-100"
                            : "border-white/10 bg-white/[0.02] text-white/60"
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void testLlmConnection()}
                    disabled={llmTested === "testing"}
                    className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70 hover:text-white disabled:opacity-45"
                  >
                    {llmTested === "testing" ? "Testing..." : llmTested === "ok" ? "Test ✓" : llmTested === "err" ? "Test ✗" : "Test"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveLlmConfig()}
                    disabled={llmSaved === "saving"}
                    className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 hover:bg-rose-500/25 disabled:opacity-45"
                  >
                    {llmSaved === "saving" ? "Saving..." : llmSaved === "ok" ? "Saved" : llmSaved === "err" ? "Failed" : "Save"}
                  </button>
                </div>
              </div>
            </details>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>OpenClaw Activity</span>
                <span className={`text-[10px] uppercase tracking-[0.18em] ${settings?.openclaw.shadow_activity_in_prompt ? "text-emerald-200" : "text-white/40"}`}>
                  {settings?.openclaw.shadow_activity_in_prompt ? "on" : "off"}
                </span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
                <p className="text-[11px] leading-relaxed text-white/55">
                  Lets {characterName} see a tiny recent-activity summary from OpenClaw when available.
                </p>
                <button
                  type="button"
                  onClick={() => void onSaveOpenClawSettings({ shadow_activity_in_prompt: !(settings?.openclaw.shadow_activity_in_prompt ?? false) })}
                  className={`w-full rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] transition ${
                    settings?.openclaw.shadow_activity_in_prompt
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
                      : "border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                  }`}
                >
                  {settings?.openclaw.shadow_activity_in_prompt ? "Activity Aware On" : "Activity Aware Off"}
                </button>
                {settings?.openclaw.shadow_activity_in_prompt && (
                  <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                    <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.2em] text-white/35">
                      <span>Recent Context</span>
                      <span>{openClawActivityState === "loading" ? "loading" : openClawActivityState === "err" ? "offline" : `${openClawActivity.length} seen`}</span>
                    </div>
                    {openClawActivity.length > 0 ? (
                      openClawActivity.slice(0, 5).map((item, index) => {
                        const summary = item.summary || item.window_title || item.title || "Activity";
                        return (
                          <div key={`${summary}-${index}`} className="rounded-lg bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-white/60">
                            {item.app && <span className="text-white/35">{item.app}: </span>}
                            {summary}
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-lg px-3 py-2 text-[11px] text-white/40">
                        {openClawActivityState === "err" ? "OpenClaw activity is unavailable." : "No recent activity from OpenClaw yet."}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </details>
          </div>
        )}

        {tab === "memory" && (
          <div className="space-y-5">
            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Memory System</div>
                <span
                  title={memoryStatusLabel}
                  className={`rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                    supermemoryEnabled || mempalaceExportEnabled
                      ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40"
                      : "bg-white/10 text-white/55"
                  }`}
                >
                  {memoryStatusLabel}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px] uppercase tracking-[0.18em]">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-white/35">Supermemory</div>
                  <div className="mt-1 truncate font-semibold text-white/80" title={memoryProfile?.supermemory?.container_tag || ""}>
                    {supermemoryEnabled ? "live" : "off"}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-white/35">MemPalace</div>
                  <div className="mt-1 truncate font-semibold text-white/80" title={memoryProfile?.mempalace?.absolute_export_path || memoryProfile?.mempalace?.export_path || ""}>
                    {mempalaceReady ? "archive ready" : mempalaceExportEnabled ? "export pending" : "off"}
                  </div>
                </div>
              </div>
              <input
                value={memoryQuery}
                onChange={(event) => setMemoryQuery(event.target.value)}
                className="lilly-input"
                placeholder="Search profile, relationship, recall, journal…"
                aria-label="Search profile, relationship, recall, and journal memory"
                title="Search profile, relationship, recall, and journal memory"
              />
              {hasMemoryQuery && (
                <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Search Results</div>
                    <button
                      type="button"
                      onClick={() => setMemoryQuery("")}
                      className="rounded-full border border-white/10 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/55 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                      title="Clear memory search and return to memory buckets"
                    >
                      Clear
                    </button>
                  </div>
                  {memoryHits.length === 0 ? (
                    <div className="rounded-lg px-3 py-3 text-center text-[11px] text-white/45">
                      No matches in saved memory.
                    </div>
                  ) : (
                    memoryHits.map((hit, idx) => (
                      <div key={`${hit.bucket}-${idx}`} className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
                        <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
                          <span>{hit.bucket}</span>
                          {hit.detail && <span>{hit.detail}</span>}
                        </div>
                        <p className="mt-1 text-[12px] leading-relaxed text-white/80">{hit.text}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
              {!hasMemoryQuery && (
                <>
                  {memoryProfile?.supermemory?.summary && (
                    <p className="text-sm leading-relaxed text-white/80">{memoryProfile.supermemory.summary}</p>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: "profile", label: `Profile ${memoryProfile?.supermemory?.static?.length ?? 0}`, title: "Saved profile facts from Supermemory" },
                      { id: "relationship", label: `Relationship ${memoryProfile?.supermemory?.dynamic?.length ?? 0}`, title: "Relationship memory from Supermemory" },
                      { id: "journal", label: `Journal ${memoryProfile?.daily_notes?.length ?? 0}`, title: "Daily local journal notes" },
                      { id: "recall", label: `Recall ${memoryProfile?.supermemory?.relevant_memories?.length ?? 0}`, title: "Relevant memories pulled for the current moment" },
                    ].map((option) => {
                      const active = memoryView === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setMemoryView(option.id as typeof memoryView)}
                          className={`w-full rounded-full border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                            active
                              ? "border-cyan-300/45 bg-cyan-400/12 text-cyan-100"
                              : "border-white/10 bg-white/[0.02] text-white/55 hover:text-white"
                          }`}
                          title={option.title}
                          aria-label={`${option.title}: ${option.label}`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="space-y-2">
                    {memoryView === "profile" && (memoryProfile?.supermemory?.static ?? []).slice(0, 8).map((item, idx) => (
                      <div key={idx} className="memory-item">{item}</div>
                    ))}
                    {memoryView === "relationship" && (memoryProfile?.supermemory?.dynamic ?? []).slice(0, 8).map((item, idx) => (
                      <div key={idx} className="memory-item memory-item-dynamic">{item}</div>
                    ))}
                    {memoryView === "journal" && NOTE_GROUPS.map((group) => {
                      const items = groupedNotes.get(group) ?? [];
                      if (items.length === 0) return null;
                      return (
                        <div key={group} className="space-y-2">
                          <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">{group}</div>
                          {items.slice(0, 6).map((note, idx) => (
                            <div key={`${group}-${idx}`} className="memory-item memory-item-note">
                              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">{note.date}</div>
                              <p className="mt-1">{note.content}</p>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                    {memoryView === "recall" && (memoryProfile?.supermemory?.relevant_memories ?? []).slice(0, 8).map((item, idx) => (
                      <div key={idx} className="memory-item memory-item-relevant">
                        <p>{item.memory}</p>
                        {typeof item.score === "number" && (
                          <div className="mt-1 flex items-center gap-2 text-[9px] uppercase tracking-[0.22em] text-cyan-200/55">
                            <span className="inline-block h-1 flex-1 overflow-hidden rounded-full bg-white/5">
                              <span className="block h-full rounded-full bg-gradient-to-r from-cyan-300 to-rose-300" style={{ width: `${Math.max(8, Math.min(100, item.score * 100))}%` }} />
                            </span>
                            <span className="tabular-nums">{Math.round(item.score * 100)}%</span>
                          </div>
                        )}
                      </div>
                    ))}
                    {memoryView === "profile" && (memoryProfile?.supermemory?.static ?? []).length === 0 && (
                      <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-4 text-center text-xs text-white/45">
                        No profile memories yet.
                      </div>
                    )}
                    {memoryView === "relationship" && (memoryProfile?.supermemory?.dynamic ?? []).length === 0 && (
                      <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-4 text-center text-xs text-white/45">
                        No relationship memories yet.
                      </div>
                    )}
                    {memoryView === "journal" && (memoryProfile?.daily_notes ?? []).length === 0 && (
                      <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-4 text-center text-xs text-white/45">
                        No journal notes yet.
                      </div>
                    )}
                    {memoryView === "recall" && (memoryProfile?.supermemory?.relevant_memories ?? []).length === 0 && (
                      <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-4 text-center text-xs text-white/45">
                        No memories pulled for the current moment.
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>

            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Archive Sync</div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                    mempalaceExportEnabled
                      ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-300/35"
                      : "bg-white/10 text-white/55"
                  }`}
                >
                  {mempalaceExportEnabled ? "Local export on" : "Local only"}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-white/55">
                MemPalace is treated as an archive/export layer. Lilly still uses the main local memory buckets above.
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-[10px] uppercase tracking-[0.18em]">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-white/35">Export file</div>
                  <div className="mt-1 truncate font-semibold text-white/80" title={memoryProfile?.mempalace?.absolute_export_path || memoryProfile?.mempalace?.export_path || ""}>
                    {memoryProfile?.mempalace?.export_exists ? "ready" : memoryProfile?.mempalace?.local_export_enabled ? "pending" : "off"}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-white/35">CLI sync</div>
                  <div className="mt-1 truncate font-semibold text-white/80">
                    {memoryProfile?.mempalace?.cli_available ? "available" : "not installed"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void syncMempalaceArchive()}
                disabled={!mempalaceExportEnabled || mempalaceSyncState === "syncing"}
                className="lilly-btn w-full !border-emerald-300/35 !bg-emerald-400/10 !py-2 !text-[10px] !text-emerald-100 disabled:cursor-not-allowed disabled:opacity-45"
                title={
                  !mempalaceExportEnabled
                    ? "Turn on MemPalace local export before syncing"
                    : mempalaceSyncState === "syncing"
                      ? "MemPalace archive sync is already running"
                      : "Export current memory buckets to the MemPalace archive"
                }
                aria-label="Sync MemPalace archive"
              >
                {mempalaceSyncState === "syncing"
                  ? "Syncing Archive..."
                  : mempalaceSyncState === "ok"
                    ? "Archive Synced"
                    : mempalaceSyncState === "err"
                      ? "Sync Failed"
                  : "Sync MemPalace Archive"}
              </button>
            </section>
          </div>
        )}

        {tab === "advanced" && (
          <div className="space-y-5">
            <section className="lilly-card space-y-3">
              <div className="section-label">System</div>
              <dl className="grid grid-cols-1 gap-1.5 text-[11px]">
                <DefRow label="LLM provider" value={llmProviderInfo.label} />
                <DefRow label="Model" value={settings?.llm.model ?? "not set"} mono />
                <DefRow label="Reasoning" value={settings?.llm.reasoning_enabled ? settings?.llm.reasoning_effort ?? "high" : "off"} />
                <DefRow label="Voice provider" value={`${liveTtsProviderOption.label} · ${liveVoiceLabel}`} />
                <DefRow label="Image provider" value={settings?.avatar.provider ?? "fal"} />
                <DefRow label="FAL key" value={settings?.avatar.fal_api_key || settings?.avatar.api_key ? "set" : "missing"} />
                <DefRow label="Active character" value={`${characters.find((c) => c.id === characterId)?.name ?? "?"} (${characterId})`} mono />
                <DefRow label="Look (last)" value={formatVisualValue(state?.visual_state?.outfit_name) || formatVisualValue(state?.visual_state?.category) || "signature"} />
                <DefRow label="Expression (last)" value={formatVisualValue(state?.visual_state?.expression) || "neutral"} />
              </dl>
              <button
                type="button"
                onClick={() => void copyConfigJson()}
                title="Copy sanitized config JSON with provider keys masked"
                aria-label="Copy sanitized config JSON"
                className="lilly-btn lilly-btn-ghost w-full !text-[11px]"
              >
                Copy Config JSON
              </button>
            </section>

            <section className="lilly-card space-y-3">
              <div className="section-label">Provider Health</div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px] uppercase tracking-[0.18em]">
                <HealthChip label="LLM" ok={llmHasKey} detail={llmHasKey ? "ok" : "key"} title={llmHasKey ? "LLM provider key is saved" : "LLM provider key is missing"} />
                <HealthChip label="Voice" ok={voiceHasKey} detail={voiceHasKey ? "ok" : "key"} title={voiceHasKey ? "Generated TTS provider is configured" : "Generated TTS provider key is missing"} />
                <HealthChip label="FAL" ok={falHasKey} detail={falHasKey ? "ok" : "key"} title={falHasKey ? "FAL image key is saved" : "FAL image key is missing"} />
                <HealthChip label="Memory" ok={Boolean(memoryProfile?.supermemory?.enabled || memoryProfile?.mempalace?.local_export_enabled)} detail={memoryHealthDetail} title={memoryStatusLabel} />
                <HealthChip
                  label="OpenClaw"
                  ok={openClawHealthOk}
                  detail={openClawHealthDetail}
                  title={openClawSelected ? "OpenClaw is selected as the LLM provider" : "OpenClaw is bypassed because the active LLM provider is not OpenClaw"}
                />
                <HealthChip label="Live2D rigs" ok={models.filter((model) => model.type === "live2d").length > 0} title="Live2D rig inventory status" />
                <HealthChip
                  label="RunPod"
                  ok={Boolean(runpodStatus?.configured)}
                  detail={runpodStatus?.endpoint_id ? "endpoint" : runpodStatus?.has_api_key ? "needs endpoint" : "key"}
                  title={runpodStatus?.configured ? "RunPod image backend has an endpoint and key" : "RunPod image backend needs configuration"}
                />
                <HealthChip
                  label="Live Voice"
                  ok={Boolean(realtimeVoiceStatus?.configured)}
                  detail={realtimeVoiceStatus?.configured ? realtimeVoiceStatus?.voice : "xAI key"}
                  title={realtimeVoiceStatus?.configured ? "Realtime xAI Live Voice is configured" : "Realtime xAI Live Voice key is missing"}
                />
              </div>
            </section>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary
                className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white"
                title="Open RunPod image backend settings"
              >
                <span>RunPod Image Backend</span>
                <span className="text-[9px] text-white/45">
                  {runpodStatus?.configured ? "Ready" : runpodStatus?.has_api_key ? "Needs endpoint" : "Needs key"}
                </span>
              </summary>
              <div className="space-y-2.5 px-4 pb-4">
                <input
                  value={runpodEndpointDraft}
                  onChange={(event) => setRunpodEndpointDraft(event.target.value)}
                  className="lilly-input !rounded-xl !py-2 !text-sm"
                  placeholder="RunPod serverless endpoint id"
                  title="RunPod serverless endpoint ID"
                  aria-label="RunPod serverless endpoint ID"
                />
                <div className="flex gap-1.5">
                  <input
                    type={showRunpodKey ? "text" : "password"}
                    value={runpodKeyDraft}
                    onChange={(event) => setRunpodKeyDraft(event.target.value)}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                    placeholder={runpodStatus?.has_api_key ? "RunPod key set — leave blank to keep" : "RunPod API key"}
                    title={runpodKeyTitle}
                    aria-label="RunPod API key"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRunpodKey((value) => !value)}
                    title={showRunpodKey ? "Hide RunPod API key" : "Show RunPod API key"}
                    aria-label={showRunpodKey ? "Hide RunPod API key" : "Show RunPod API key"}
                    className="lilly-btn lilly-btn-ghost !px-2.5 !py-2 !text-[10px]"
                  >
                    {showRunpodKey ? "Hide" : "Show"}
                  </button>
                </div>
                <div>
                  <div className="section-label mb-2">Model Profile</div>
                  <select
                    value={runpodWorkflowDraft}
                    onChange={(event) => setRunpodWorkflowDraft(event.target.value)}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                    title="RunPod model workflow profile"
                    aria-label="RunPod model workflow profile"
                  >
                    {runpodWorkflowOptions.length === 0 ? (
                      <option value="lilly_flux_lora_portrait" className="bg-[var(--ink-800)]">
                        Flux LoRA portrait
                      </option>
                    ) : (
                      runpodWorkflowOptions.map((workflow) => (
                        <option key={workflow.id} value={workflow.id} className="bg-[var(--ink-800)]">
                          {workflow.label} · {workflow.family}{workflow.supportsLoras ? " · LoRA" : ""} · {workflow.qualityTier}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                {runpodWorkflowOptions.length > 0 && (
                  <div className="grid gap-1.5">
                    {runpodWorkflowOptions
                      .filter((workflow) => workflow.id === runpodWorkflowDraft)
                      .map((workflow) => (
                        <div key={workflow.id} className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-white/55">
                          <div className="font-semibold text-white/75">{workflow.purpose || "ComfyUI profile"}</div>
                          {workflow.defaults && (
                            <div className="mt-1 text-white/45">
                              Defaults: {workflow.defaults.width ?? "?"}x{workflow.defaults.height ?? "?"} · {workflow.defaults.steps ?? "?"} steps · CFG {workflow.defaults.cfg ?? "?"}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                )}
                {runpodStatus?.lora_registry && runpodStatus.lora_registry.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-white/55">
                    LoRA registry: <span className="font-semibold text-white/75">{runpodStatus.lora_registry.length}</span> curated slots and adapters across Flux/SDXL.
                  </div>
                )}
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-white/55">
                  Saved workflow: <span className="font-semibold text-white/80">{settings?.runpod?.default_workflow ?? "lilly_flux_lora_portrait"}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void saveRunpodConfig()}
                  disabled={runpodSaveState === "saving"}
                  title={runpodSaveTitle}
                  aria-label="Save RunPod image backend settings"
                  className="lilly-btn w-full !border-rose-400/40 !bg-rose-500/15 !text-rose-100"
                >
                  {runpodSaveState === "saving" ? "Saving..." : runpodSaveState === "ok" ? "Saved" : runpodSaveState === "err" ? "Failed" : "Save RunPod"}
                </button>
              </div>
            </details>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary
                className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200 hover:text-rose-100"
                title="Open scoped reset controls"
              >
                <span>Danger Zone</span>
                <span className="text-rose-200/70">Scoped resets</span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
                <div className="rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-[11px] text-amber-100">
                  <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.22em] text-amber-100/80">
                    Long-term memory reset
                  </div>
                  Reset wipes profile memory, journal notes, and {characterName}'s relationship state. It keeps provider
                  settings and generated visual assets. Type
                  <span className="mx-1 font-semibold">RESET</span>
                  to confirm.
                </div>
                <input
                  value={resetConfirm}
                  onChange={(event) => setResetConfirm(event.target.value)}
                  className="lilly-input"
                  placeholder="Type RESET to enable"
                  title="Type RESET to enable memory reset"
                  aria-label="Type RESET to enable memory reset"
                />
                <button
                  type="button"
                  onClick={() => void handleResetMemory()}
                  disabled={resetting || resetConfirm.trim().toUpperCase() !== "RESET"}
                  title={resetMemoryTitle}
                  aria-label="Reset memory"
                  className="lilly-btn !border-rose-400/50 !bg-rose-500/20 !text-rose-100 hover:!bg-rose-500/30 w-full disabled:opacity-40"
                >
                  {resetting ? "Resetting..." : "Reset Memory"}
                </button>
                <button
                  type="button"
                  onClick={() => void onConversationCleared()}
                  className="lilly-btn lilly-btn-ghost w-full !text-[11px]"
                  title="Clears only the active visible chat. Long-term memory and generated assets are preserved."
                  aria-label="Clear conversation only"
                >
                  Clear Conversation Only
                </button>
                <p className="text-[10px] leading-relaxed text-white/45">
                  Conversation clearing preserves long-term memory. Full character deletion belongs in Settings, not this
                  companion rail.
                </p>
              </div>
            </details>

            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="section-label">Diagnostics</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                    Internal memory and provider debug views are hidden until explicitly opened.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDiagnosticsVisible((value) => !value)}
                  title={diagnosticsVisible ? "Hide diagnostics panel" : "Show diagnostics panel"}
                  aria-label={diagnosticsVisible ? "Hide diagnostics panel" : "Show diagnostics panel"}
                  className="lilly-btn lilly-btn-ghost shrink-0 !px-3 !py-2 !text-[10px]"
                >
                  {diagnosticsVisible ? "Hide" : "Show"}
                </button>
              </div>
              {diagnosticsVisible && (
                <div>
                <Suspense
                  fallback={
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-5 text-center text-xs text-white/50">
                      Loading...
                    </div>
                  }
                >
                  <MemoryStatePanel
                    characterId={characterId}
                    characterName={characterName}
                    liveState={state}
                    onConversationCleared={onConversationCleared}
                    onStateChanged={onStateChanged}
                  />
                </Suspense>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </aside>
  );
});

function DefRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
      <dt className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">{label}</dt>
      <dd
        className={`max-w-[60%] truncate text-right text-white/85 ${mono ? "font-mono text-[10px]" : "font-semibold"}`}
        title={`${label}: ${value}`}
      >
        {value}
      </dd>
    </div>
  );
}

function HealthChip({ label, ok, detail, title }: { label: string; ok: boolean; detail?: string; title?: string }) {
  const resolvedDetail = detail || (ok ? "ok" : "check");
  return (
    <div
      title={title ?? `${label}: ${resolvedDetail}`}
      aria-label={`${label}: ${resolvedDetail}`}
      className={`flex min-w-0 items-center gap-1 rounded-full border px-2 py-1.5 ${
        ok ? "border-emerald-300/35 bg-emerald-500/10 text-emerald-100" : "border-amber-300/35 bg-amber-400/10 text-amber-100"
      }`}
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-300" : "bg-amber-300"}`} />
      <span className="min-w-0 truncate font-semibold tracking-[0.18em]">{label}</span>
      <span className="ml-auto shrink-0 text-[9px] opacity-70">{resolvedDetail}</span>
    </div>
  );
}

interface VoicePreviewButtonProps {
  characterName: string;
  provider: string;
  voice: string;
  apiKey?: string;
  voiceLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  onFeedback?: (notice: { kind: "info" | "success" | "error"; message: string } | null) => void;
}

export function VoicePreviewButton({
  characterName,
  provider,
  voice,
  apiKey,
  voiceLabel,
  disabled = false,
  disabledReason,
  onFeedback,
}: VoicePreviewButtonProps) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lines = useMemo(
    () => [
      `Hey, it's ${characterName}. This is how I sound.`,
      `Mmm, ${characterName} here — say the word and I'm yours.`,
      `${characterName}, at your service. Wanna hear more?`,
    ],
    [characterName]
  );

  const stop = useCallback(() => {
    const element = audioRef.current;
    if (element) {
      try { element.pause(); } catch { /* ignore */ }
      audioRef.current = null;
    }
    setState("idle");
  }, []);

  const play = useCallback(async () => {
    if (disabled) return;
    stop();
    setState("loading");
    try {
      const text = lines[Math.floor(Math.random() * lines.length)];
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, provider, voice, api_key: apiKey }),
      });
      if (!response.ok) {
        let detail = `preview failed: ${response.status}`;
        try {
          const errorBody = (await response.json()) as { detail?: string };
          if (errorBody?.detail) detail = errorBody.detail;
        } catch { /* ignore */ }
        throw new Error(detail);
      }
      const data = (await response.json()) as { audio?: string };
      if (!data.audio) throw new Error("no audio");
      const audio = new Audio(`data:audio/mpeg;base64,${data.audio}`);
      audioRef.current = audio;
      audio.addEventListener("ended", () => setState("idle"));
      audio.addEventListener("error", () => setState("idle"));
      await audio.play();
      setState("playing");
      onFeedback?.({ kind: "info", message: `Previewing ${voiceLabel ?? voice}.` });
    } catch (error) {
      console.warn("voice preview failed", error);
      setState("idle");
      onFeedback?.({
        kind: "error",
        message: error instanceof Error ? `Preview failed: ${error.message}` : "Preview failed.",
      });
    }
  }, [apiKey, disabled, lines, onFeedback, provider, stop, voice, voiceLabel]);

  useEffect(() => () => stop(), [stop]);

  const actionLabel = state === "playing" ? "Stop generated TTS preview" : "Preview generated TTS voice";
  const actionTitle =
    disabledReason ??
    (state === "loading"
      ? "Loading generated TTS preview"
      : state === "playing"
        ? "Stop generated TTS preview"
        : `Preview ${voiceLabel ?? voice}`);

  return (
    <button
      type="button"
      onClick={() => (disabled ? undefined : state === "idle" ? void play() : stop())}
      disabled={disabled}
      title={actionTitle}
      aria-label={actionLabel}
      className={`rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
        disabled
          ? "cursor-not-allowed border-white/10 bg-white/[0.02] text-white/35"
          : state === "playing"
            ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
            : "border-white/15 bg-white/[0.04] text-white/75 hover:text-white"
      }`}
    >
      {state === "loading" ? "..." : state === "playing" ? "Stop" : "Preview"}
    </button>
  );
}
