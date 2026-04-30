import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AvatarAsset,
  AvatarOutfit,
  Character,
  CharacterState,
  LillySettings,
  ModelInfo,
  ShadowMemoryProfile,
} from "../types";
import { StateMeters } from "./StateMeters";
import { NSFW_VIBE_CHIPS } from "../data/lookData";
import { getLookPackStatusLabel, normalizeLookPackStatus } from "../lib/lookPackStatus";
import { VibeChipRail } from "./lookstudio/VibeChipRail";
import { HeroPortraitCard } from "./lookstudio/HeroPortraitCard";
import { ExpressionPackProgress } from "./lookstudio/ExpressionPackProgress";

const MemoryStatePanel = lazy(() => import("./MemoryStatePanel").then((m) => ({ default: m.MemoryStatePanel })));

type RailTab = "companion" | "look" | "memory" | "advanced";

interface Props {
  characters: Character[];
  characterId: string;
  characterName: string;
  settings: LillySettings | null;
  memoryProfile: ShadowMemoryProfile | null;
  state: CharacterState | null;
  assets: AvatarAsset[];
  outfits: AvatarOutfit[];
  models: ModelInfo[];
  activeAssetId: string | null;
  generating: boolean;
  editing: boolean;
  nsfwOn: boolean;
  previewExpression: string | null;
  previewTalkingVariant: boolean;
  onToggleNsfw: () => void;
  onSelectAsset: (assetId: string) => void;
  onClose?: () => void;
  onConversationCleared: () => Promise<void>;
  onStateChanged: () => void;
  onRefreshData: () => Promise<void>;
  onSaveExperience: (patch: Partial<LillySettings["experience"]>) => Promise<void>;
  onSaveTtsSettings: (patch: Partial<LillySettings["tts"]>) => Promise<void>;
  onSaveAvatarSettings: (patch: Partial<LillySettings["avatar"]>) => Promise<void>;
  onSwitchTtsProvider: (provider: string) => Promise<void>;
  onSaveOpenClawSettings: (patch: Partial<LillySettings["openclaw"]>) => Promise<void>;
  onCharacterSwitch: (characterId: string) => Promise<void>;
  onFreshStart: () => Promise<void>;
  onApplyStagePreset: (preset: string) => Promise<void>;
  onGenerateBase: (prompt: string, tags: string[], slot?: string | null) => Promise<void>;
  onEditAsset: (assetId: string, prompt: string, tags: string[], slot?: string | null) => Promise<void>;
  onSaveOutfit: (payload: {
    name: string;
    tags: string[];
    slots: Record<string, string | null>;
    expression_base_asset_id?: string | null;
    expression_variants?: Record<string, string>;
    talk_variants?: Record<string, string>;
  }) => Promise<AvatarOutfit | null>;
  onApplyOutfit: (outfit: AvatarOutfit) => Promise<void>;
  onDeleteOutfit: (outfitId: string) => Promise<void>;
  onPreviewStageExpression: (expression: string | null, options?: { talkVariant?: boolean }) => void;
}

const TABS: { id: RailTab; label: string; icon: string }[] = [
  { id: "companion", label: "Companion", icon: "✦" },
  { id: "look", label: "Look Studio", icon: "✿" },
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
  { id: "light", label: "Light", blurb: "~3 min check" },
  { id: "playful", label: "Playful", blurb: "~2 min spark" },
  { id: "active_companion", label: "Active", blurb: "~1 min warmth" },
];

// Primary reply modes — we render Auto Voice as a sub-option of Voice in the UI
// to stop it looking like a duplicate of the "voice after mic input" toggle.
const REPLY_MODES = [
  { id: "text", label: "Text", hint: "Silent — just read" },
  { id: "voice", label: "Voice", hint: "Speak every reply" },
  { id: "text_and_voice", label: "Both", hint: "Text + voice together" },
];

const TTS_PROVIDER_OPTIONS = [
  { id: "openai_tts", label: "OpenAI", defaultVoice: "shimmer", requiresKey: true },
  { id: "xai_tts", label: "xAI Grok", defaultVoice: "eve", requiresKey: true },
  { id: "elevenlabs", label: "ElevenLabs", defaultVoice: "EXAVITQu4vr4xnSDxMaL", requiresKey: true },
  { id: "tiktok", label: "Fast Alt", defaultVoice: "en_us_001", requiresKey: false },
] as const;

const STAGE_PRESETS = [
  { id: "default", label: "Default" },
  { id: "close", label: "Close" },
  { id: "soft_portrait", label: "Soft" },
  { id: "playful", label: "Playful" },
];

// Wardrobe categories. NSFW-leaning categories are tagged and only rendered
// as filters when NSFW mode is on; looks themselves stay in the library either way.
const ASSET_FILTERS = [
  "all",
  "canonical",
  "casual",
  "office",
  "teasing",
  "soft",
  "bedroom",
  "lingerie",
  "beach",
] as const;
type AssetFilter = (typeof ASSET_FILTERS)[number];
const NSFW_CATEGORIES = new Set<AssetFilter>(["bedroom", "lingerie", "beach"]);
type ExpressionGenerationProgress = {
  label: string;
  completed: number;
  total: number;
  current: string;
  failed: number;
};

// Quick-add vibe chips that append to the generate prompt so the user doesn't
// have to type every time. SFW and NSFW lanes are clearly separated.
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
// Outfit-slot scaffold. Backend wardrobe will map real assets into each slot.
const OUTFIT_SLOTS = [
  { id: "top", label: "Top", icon: "⌂" },
  { id: "bottom", label: "Bottom", icon: "▱" },
  { id: "shoes", label: "Shoes", icon: "✦" },
  { id: "extras", label: "Extras", icon: "❀" },
];
const OUTFIT_SLOT_IDS = ["top", "bottom", "shoes", "extras", "fullbody"] as const;
type OutfitSlotId = (typeof OUTFIT_SLOT_IDS)[number];
const PORTRAIT_EXPRESSIONS = [
  { id: "neutral", label: "Neutral" },
  { id: "soft_smile", label: "Soft Smile" },
  { id: "happy", label: "Happy" },
  { id: "laugh", label: "Laugh" },
  { id: "playful", label: "Playful" },
  { id: "teasing", label: "Teasing" },
  { id: "smirk", label: "Smirk" },
  { id: "blush", label: "Blush" },
  { id: "flirty", label: "Flirty" },
  { id: "sultry", label: "Sultry" },
  { id: "dreamy", label: "Dreamy" },
  { id: "shy", label: "Shy" },
  { id: "wink", label: "Wink" },
  { id: "surprised", label: "Surprised" },
  { id: "excited", label: "Excited" },
  { id: "curious", label: "Curious" },
  { id: "thinking", label: "Thinking" },
  { id: "focused", label: "Focused" },
  { id: "serious", label: "Serious" },
  { id: "tender", label: "Tender" },
  { id: "reassuring", label: "Reassuring" },
  { id: "proud", label: "Proud" },
  { id: "mischievous", label: "Mischievous" },
  { id: "sleepy", label: "Sleepy" },
  { id: "pouting", label: "Pouting" },
  { id: "concerned", label: "Concerned" },
  { id: "longing", label: "Longing" },
  { id: "skeptical", label: "Skeptical" },
  { id: "relieved", label: "Relieved" },
  { id: "talking", label: "Talking" },
] as const;
const LOOK_PACK_REQUIRED_EXPRESSIONS = [
  "neutral",
  "soft_smile",
  "happy",
  "playful",
  "teasing",
  "flirty",
  "sultry",
  "tender",
  "curious",
  "talking",
] as const;
const LOOK_PACK_FILTERS = [
  { id: "all", label: "All" },
  { id: "ready", label: "Ready" },
  { id: "partial", label: "Partial" },
  { id: "missing", label: "Missing" },
  { id: "broken", label: "Broken" },
  { id: "hidden", label: "Hidden" },
] as const;
const PORTRAIT_EXPRESSION_MAP = new Map(PORTRAIT_EXPRESSIONS.map((expression) => [expression.id, expression]));
const EXPRESSION_PACKS = [
  {
    id: "foundation",
    label: "Foundation",
    blurb: "Core expressions for everyday conversation and soft connection.",
    expressionIds: ["neutral", "soft_smile", "happy", "laugh", "curious", "focused", "reassuring", "relieved", "tender", "proud"],
    defaultPromptSuffix: "clean portrait continuity, natural skin texture, cinematic polish, expressive eyes",
  },
  {
    id: "after_dark",
    label: "After Dark",
    blurb: "Sensual late-night chemistry: flirty, adult, magnetic, and confident.",
    expressionIds: ["flirty", "sultry", "dreamy", "longing", "smirk", "blush", "teasing", "shy", "wink", "tender", "sleepy"],
    defaultPromptSuffix: "adult after-dark energy, magnetic eye contact, glossy lips, warm low light, tasteful boudoir mood",
  },
  {
    id: "playful_trouble",
    label: "Playful Trouble",
    blurb: "Teasing, bratty, bright, mischievous energy with a sexy edge.",
    expressionIds: ["playful", "teasing", "smirk", "wink", "mischievous", "pouting", "excited", "blush", "happy"],
    defaultPromptSuffix: "playful teasing energy, cheeky attitude, lively eyes, feminine confidence",
  },
  {
    id: "story",
    label: "Story Beats",
    blurb: "Useful reactions for real conversations, roleplay beats, and emotional turns.",
    expressionIds: ["surprised", "curious", "thinking", "focused", "serious", "concerned", "skeptical", "relieved", "proud"],
    defaultPromptSuffix: "cinematic reaction shot, strong readability, same outfit and framing",
  },
  {
    id: "full_set",
    label: "Full Set",
    blurb: "Everything: build the whole portrait library plus talking variants.",
    expressionIds: PORTRAIT_EXPRESSIONS.map((expression) => expression.id),
    defaultPromptSuffix: "maintain exact character continuity across the full portrait library",
  },
] as const;
type ExpressionPackId = (typeof EXPRESSION_PACKS)[number]["id"];
type LookPackFilter = (typeof LOOK_PACK_FILTERS)[number]["id"];
type ExpressionGenerationJob = { expressionKey: string; talkVariant: boolean };

function mergeCsvTags(existingCsv: string, additions: string[]): string {
  const merged = new Set(
    existingCsv
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => item.toLowerCase())
  );
  for (const item of additions) {
    const cleaned = String(item || "").trim().toLowerCase();
    if (cleaned) merged.add(cleaned);
  }
  return Array.from(merged).join(", ");
}

export function LillyControlRail({
  characters,
  characterId,
  characterName,
  settings,
  memoryProfile,
  state,
  assets,
  outfits,
  models,
  activeAssetId,
  generating,
  editing,
  nsfwOn,
  previewExpression,
  previewTalkingVariant,
  onToggleNsfw,
  onSelectAsset,
  onClose,
  onConversationCleared,
  onStateChanged,
  onRefreshData,
  onSaveExperience,
  onSaveTtsSettings,
  onSaveAvatarSettings,
  onSwitchTtsProvider,
  onSaveOpenClawSettings,
  onCharacterSwitch,
  onFreshStart,
  onApplyStagePreset,
  onGenerateBase,
  onEditAsset,
  onSaveOutfit,
  onApplyOutfit,
  onDeleteOutfit,
  onPreviewStageExpression,
}: Props) {
  const [tab, setTab] = useState<RailTab>("companion");
  const [generatePrompt, setGeneratePrompt] = useState(
    "Lilly's canonical portrait: elegant, warm, confident, soft cinematic light, neutral expression, bust-length framing."
  );
  const [generateTags, setGenerateTags] = useState("default, portrait, canonical");
  const [generateSlot, setGenerateSlot] = useState<OutfitSlotId>("fullbody");
  const [editPrompt, setEditPrompt] = useState("Soft office look — gold jewelry, tucked blouse, teasing half smile.");
  const [editTags, setEditTags] = useState("office, soft-smile");
  const [editSlot, setEditSlot] = useState<OutfitSlotId>("fullbody");
  const [assetFilter, setAssetFilter] = useState<AssetFilter>("all");
  const [savingAssetMetaId, setSavingAssetMetaId] = useState<string | null>(null);
  const [resettingProfile, setResettingProfile] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<{ id: string; name: string }[]>([]);
  const [draftTtsProvider, setDraftTtsProvider] = useState<string>("tiktok");
  const [draftTtsVoice, setDraftTtsVoice] = useState<string>("en_us_001");
  const [draftTtsApiKeys, setDraftTtsApiKeys] = useState<Record<string, string>>({});
  const [showTtsKey, setShowTtsKey] = useState(false);
  const [applyingTts, setApplyingTts] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [voiceNotice, setVoiceNotice] = useState<{ kind: "info" | "success" | "error"; message: string } | null>(null);
  const [showFalKey, setShowFalKey] = useState(false);
  const [draftFalKey, setDraftFalKey] = useState("");
  const [draftAvatarModels, setDraftAvatarModels] = useState({
    default_model: "fal-ai/ideogram/character",
    nsfw_default_model: "fal-ai/ideogram/character",
    edit_model: "fal-ai/flux-pro/kontext",
    nsfw_edit_model: "fal-ai/flux-pro/kontext",
  });
  const [savingAvatarSettings, setSavingAvatarSettings] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [avatarNotice, setAvatarNotice] = useState<{ kind: "info" | "success" | "error"; message: string } | null>(null);
  const [draftOutfitSlots, setDraftOutfitSlots] = useState<Record<OutfitSlotId, string | null>>({
    top: null,
    bottom: null,
    shoes: null,
    extras: null,
    fullbody: null,
  });
  const [outfitName, setOutfitName] = useState("");
  const [outfitTags, setOutfitTags] = useState("signature, sexy");
  const [activeOutfitId, setActiveOutfitId] = useState<string | null>(null);
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [deletingOutfitId, setDeletingOutfitId] = useState<string | null>(null);
  const [outfitNotice, setOutfitNotice] = useState<string | null>(null);
  const [lookPackFilter, setLookPackFilter] = useState<LookPackFilter>("all");
  const [selectedExpressionKey, setSelectedExpressionKey] = useState<string>("neutral");
  const [selectedExpressionPackId, setSelectedExpressionPackId] = useState<ExpressionPackId>(
    nsfwOn ? "after_dark" : "foundation"
  );
  const [expressionPromptSuffix, setExpressionPromptSuffix] = useState("");
  const [selectedVibeChips, setSelectedVibeChips] = useState<Set<string>>(new Set());
  const [generatingExpression, setGeneratingExpression] = useState<"idle" | "single" | "single_talk" | "pack">("idle");
  const [expressionProgress, setExpressionProgress] = useState<ExpressionGenerationProgress | null>(null);

  const renderableAssets = useMemo(
    () => assets.filter((asset) => asset.image_usable !== false && !asset.hidden),
    [assets]
  );
  const toggleVibeChip = useCallback((chip: string) => {
    setSelectedVibeChips((prev) => {
      const next = new Set(prev);
      if (next.has(chip)) {
        next.delete(chip);
      } else {
        next.add(chip);
      }
      return next;
    });
    setGeneratePrompt((p) => (p.trim().endsWith(",") ? `${p} ${chip}` : `${p.replace(/\s*$/, "")}, ${chip}`));
    setGenerateTags((current) => mergeCsvTags(current, [chip]));
    setOutfitTags((current) => mergeCsvTags(current, [chip]));
    setExpressionPromptSuffix((current) =>
      current.trim().length ? `${current.trim()}, ${chip}` : chip
    );
  }, []);
  const activeAsset = useMemo(
    () =>
      renderableAssets.find((asset) => asset.id === activeAssetId) ??
      renderableAssets[0] ??
      assets.find((asset) => asset.id === activeAssetId) ??
      assets[0] ??
      null,
    [assets, renderableAssets, activeAssetId]
  );
  const replyMode = settings?.experience.reply_mode ?? "text";
  const toneMode = settings?.experience.tone_mode ?? "adaptive";
  const idleMode = settings?.experience.idle_mode ?? "light";
  const stagePreset = settings?.experience.stage_preset ?? "default";
  const ttsProvider = settings?.tts.provider ?? "tiktok";
  const ttsVoice = settings?.tts.voice ?? "en_us_001";
  const savedTtsProviders = useMemo(() => settings?.tts_providers ?? {}, [settings?.tts_providers]);
  const selectedTtsProvider =
    TTS_PROVIDER_OPTIONS.find((providerOption) => providerOption.id === draftTtsProvider) ?? TTS_PROVIDER_OPTIONS[0];
  const liveTtsProviderOption =
    TTS_PROVIDER_OPTIONS.find((providerOption) => providerOption.id === ttsProvider) ?? TTS_PROVIDER_OPTIONS[0];
  const savedSelectedTtsProvider = savedTtsProviders[draftTtsProvider] ?? {};
  const maskedTtsApiKey =
    draftTtsProvider === ttsProvider ? settings?.tts.api_key ?? null : savedSelectedTtsProvider.api_key ?? null;
  const providerNeedsTtsKey = selectedTtsProvider.requiresKey;
  const draftTtsApiKey = draftTtsApiKeys[draftTtsProvider] ?? "";
  const ttsConfigured = providerNeedsTtsKey ? Boolean(maskedTtsApiKey || draftTtsApiKey.trim()) : true;
  const ttsDirty =
    draftTtsProvider !== ttsProvider ||
    draftTtsVoice !== ttsVoice ||
    Boolean(draftTtsApiKey.trim());
  const draftVoiceLabel =
    availableVoices.find((voiceOption) => voiceOption.id === draftTtsVoice)?.name ?? draftTtsVoice;
  const liveVoiceLabel =
    draftTtsProvider === ttsProvider
      ? availableVoices.find((voiceOption) => voiceOption.id === ttsVoice)?.name ?? ttsVoice
      : ttsVoice;
  const savedFalKey = settings?.avatar?.fal_api_key ?? settings?.avatar?.api_key ?? null;
  const avatarSettingsDirty =
    draftAvatarModels.default_model !== (settings?.avatar?.default_model ?? "fal-ai/ideogram/character") ||
    draftAvatarModels.nsfw_default_model !== (settings?.avatar?.nsfw_default_model ?? "fal-ai/ideogram/character") ||
    draftAvatarModels.edit_model !== (settings?.avatar?.edit_model ?? "fal-ai/flux-pro/kontext") ||
    draftAvatarModels.nsfw_edit_model !== (settings?.avatar?.nsfw_edit_model ?? "fal-ai/flux-pro/kontext") ||
    Boolean(draftFalKey.trim());
  const resolveAssetById = useCallback(
    (assetId: string | null | undefined) => assets.find((asset) => asset.id === assetId) ?? null,
    [assets]
  );

  const filteredAssets = useMemo(
    () =>
      renderableAssets.filter(
        (a) =>
          !a.expression_variant_of &&
          (assetFilter === "all" || a.category === assetFilter)
      ),
    [renderableAssets, assetFilter]
  );
  const slotAssignments = useMemo(() => {
    const assigned: Record<string, AvatarAsset | undefined> = {};
    for (const slot of OUTFIT_SLOTS) {
      const candidates = renderableAssets.filter((asset) => asset.slot === slot.id);
      assigned[slot.id] =
        candidates.find((asset) => asset.id === activeAssetId) ??
        candidates.find((asset) => asset.is_primary) ??
        candidates[0];
    }
    return assigned;
  }, [renderableAssets, activeAssetId]);
  const defaultOutfitSlots = useMemo<Record<OutfitSlotId, string | null>>(() => {
    const fullbodyCandidates = renderableAssets.filter((asset) => asset.slot === "fullbody");
    const preferredFullbody =
      fullbodyCandidates.find((asset) => asset.id === activeAssetId) ??
      fullbodyCandidates.find((asset) => asset.is_primary) ??
      fullbodyCandidates[0];
    return {
      top: slotAssignments.top?.id ?? null,
      bottom: slotAssignments.bottom?.id ?? null,
      shoes: slotAssignments.shoes?.id ?? null,
      extras: slotAssignments.extras?.id ?? null,
      fullbody: preferredFullbody?.id ?? null,
    };
  }, [renderableAssets, activeAssetId, slotAssignments]);
  const effectiveOutfitSlots = useMemo<Record<OutfitSlotId, string | null>>(
    () => ({ ...defaultOutfitSlots, ...draftOutfitSlots }),
    [defaultOutfitSlots, draftOutfitSlots]
  );
  const expressionRootAsset = useMemo(() => {
    if (!activeAsset) return null;
    if (activeAsset.expression_variant_of) {
      return resolveAssetById(activeAsset.expression_variant_of) ?? activeAsset;
    }
    return activeAsset;
  }, [activeAsset, resolveAssetById]);
  const selectedExpressionVariant = useMemo(() => {
    if (!expressionRootAsset) return null;
    const variantId = expressionRootAsset.expression_variants?.[selectedExpressionKey];
    return resolveAssetById(variantId);
  }, [expressionRootAsset, resolveAssetById, selectedExpressionKey]);
  const selectedTalkVariant = useMemo(() => {
    if (!expressionRootAsset) return null;
    const variantId = expressionRootAsset.talk_variants?.[selectedExpressionKey];
    return resolveAssetById(variantId);
  }, [expressionRootAsset, resolveAssetById, selectedExpressionKey]);
  const activeExpressionPack = useMemo(
    () => EXPRESSION_PACKS.find((pack) => pack.id === selectedExpressionPackId) ?? EXPRESSION_PACKS[0],
    [selectedExpressionPackId]
  );
  const visibleExpressionOptions = useMemo(
    () =>
      activeExpressionPack.expressionIds
        .map((expressionId) => PORTRAIT_EXPRESSION_MAP.get(expressionId))
        .filter((expression): expression is (typeof PORTRAIT_EXPRESSIONS)[number] => Boolean(expression)),
    [activeExpressionPack]
  );
  const expressionPackCoverage = useMemo(() => {
    if (!expressionRootAsset) {
      return { expressionCount: 0, talkingCount: 0, total: activeExpressionPack.expressionIds.length };
    }
    const expressionCount = activeExpressionPack.expressionIds.filter(
      (expressionId) => Boolean(expressionRootAsset.expression_variants?.[expressionId])
    ).length;
    const talkingCount = activeExpressionPack.expressionIds.filter(
      (expressionId) => Boolean(expressionRootAsset.talk_variants?.[expressionId])
    ).length;
    return { expressionCount, talkingCount, total: activeExpressionPack.expressionIds.length };
  }, [activeExpressionPack, expressionRootAsset]);
  const activeOutfit = useMemo(
    () => outfits.find((outfit) => outfit.id === activeOutfitId) ?? null,
    [activeOutfitId, outfits]
  );
  const filteredOutfits = useMemo(
    () =>
      outfits.filter((outfit) => {
        if (lookPackFilter === "all") return true;
        const previewAsset =
          resolveAssetById(outfit.preview_asset_id) ??
          resolveAssetById(outfit.expression_base_asset_id) ??
          resolveAssetById(outfit.slots.fullbody) ??
          resolveAssetById(outfit.slots.top);
        if (lookPackFilter === "hidden") return Boolean(previewAsset?.hidden);
        if (lookPackFilter === "broken") {
          const status = normalizeLookPackStatus(outfit);
          return status === "broken" || previewAsset?.image_usable === false;
        }
        return normalizeLookPackStatus(outfit) === lookPackFilter;
      }),
    [lookPackFilter, outfits, resolveAssetById]
  );
  const currentSetupChips = useMemo(
    () => [
      {
        label: "Model",
        value: settings?.llm.preset_id ?? settings?.llm.model ?? "not set",
        tone: "cyan",
      },
      {
        label: "Voice",
        value: `${settings?.tts.provider ?? "tts"} / ${settings?.tts.voice ?? "voice"}`,
        tone: "rose",
      },
      {
        label: "Look",
        value: activeOutfit?.name ?? activeAsset?.category ?? "custom",
        tone: "amber",
      },
      {
        label: "Pack",
        value: activeOutfit
          ? normalizeLookPackStatus(activeOutfit)
          : `${expressionPackCoverage.expressionCount}/${expressionPackCoverage.total} faces`,
        tone: activeOutfit
          ? normalizeLookPackStatus(activeOutfit)
          : expressionPackCoverage.expressionCount > 0 || expressionPackCoverage.talkingCount > 0
            ? "partial"
            : "missing",
      },
    ],
    [activeAsset?.category, activeOutfit, expressionPackCoverage, settings?.llm.model, settings?.llm.preset_id, settings?.tts.provider, settings?.tts.voice]
  );
  const avatarHealthAssets = useMemo(
    () => assets.filter((asset) => asset.hidden || asset.image_usable === false),
    [assets]
  );
  const avatarHealthSummary = useMemo(() => {
    const hidden = assets.filter((asset) => asset.hidden).length;
    const broken = assets.filter((asset) => asset.image_usable === false && !asset.hidden).length;
    return { hidden, broken, total: hidden + broken };
  }, [assets]);

  useEffect(() => {
    setDraftOutfitSlots(defaultOutfitSlots);
    setActiveOutfitId(null);
  }, [characterId, defaultOutfitSlots]);

  useEffect(() => {
    if (!activeExpressionPack.expressionIds.some((expressionId) => expressionId === selectedExpressionKey)) {
      setSelectedExpressionKey(activeExpressionPack.expressionIds[0] ?? "neutral");
    }
  }, [activeExpressionPack, selectedExpressionKey]);

  useEffect(() => {
    if (!outfitNotice) return;
    const timer = window.setTimeout(() => setOutfitNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [outfitNotice]);

  useEffect(() => {
    if (!voiceNotice) return;
    const timer = window.setTimeout(() => setVoiceNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [voiceNotice]);

  useEffect(() => {
    if (!avatarNotice) return;
    const timer = window.setTimeout(() => setAvatarNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [avatarNotice]);

  useEffect(() => {
    const avatar = (settings?.avatar ?? {}) as Partial<LillySettings["avatar"]>;
    setDraftAvatarModels({
      default_model: avatar.default_model ?? "fal-ai/ideogram/character",
      nsfw_default_model: avatar.nsfw_default_model ?? "fal-ai/flux/dev",
      edit_model: avatar.edit_model ?? "fal-ai/flux-pro/kontext",
      nsfw_edit_model: avatar.nsfw_edit_model ?? "fal-ai/flux-pro/kontext",
    });
    setDraftFalKey("");
    setShowFalKey(false);
    setSavingAvatarSettings("idle");
  }, [
    settings?.avatar?.default_model,
    settings?.avatar?.nsfw_default_model,
    settings?.avatar?.edit_model,
    settings?.avatar?.nsfw_edit_model,
    settings?.avatar?.fal_api_key,
    settings?.avatar?.api_key,
  ]);

  const saveExperience = async (patch: Partial<LillySettings["experience"]>) => {
    await onSaveExperience(patch);
    await onRefreshData();
  };

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      try {
        const response = await fetch(`/api/voices/${draftTtsProvider}`, { signal: controller.signal });
        if (!response.ok) throw new Error("voice list failed");
        const data = await response.json();
        setAvailableVoices(Array.isArray(data) ? data : []);
      } catch {
        setAvailableVoices([]);
      }
    };
    void run();
    return () => controller.abort();
  }, [draftTtsProvider]);

  useEffect(() => {
    setDraftTtsProvider(ttsProvider);
    setDraftTtsVoice(ttsVoice);
    setDraftTtsApiKeys({});
    setShowTtsKey(false);
    setApplyingTts("idle");
  }, [ttsProvider, ttsVoice]);

  const updateAssetMeta = async (
    assetId: string,
    patch: { category?: string; is_primary?: boolean; slot?: string; hidden?: boolean }
  ) => {
    setSavingAssetMetaId(assetId);
    try {
      await fetch("/api/avatar/meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset_id: assetId, character_id: characterId, ...patch }),
      });
      await onRefreshData();
    } finally {
      setSavingAssetMetaId(null);
    }
  };

  const retryAvatarAsset = async (asset: AvatarAsset) => {
    if (!asset.source_url) {
      setAvatarNotice({ kind: "error", message: "That asset has no source URL to retry from." });
      return;
    }
    setSavingAssetMetaId(asset.id);
    try {
      await onEditAsset(
        asset.id,
        `Regenerate this ${asset.category ?? "portrait"} look from the saved source. Keep Lilly's identity, outfit intent, framing, and mood consistent, but produce a clean usable image.`,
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
  };

  const resetLillyProfile = async () => {
    setResettingProfile(true);
    try {
      await fetch("/api/memory/profile/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ character_id: characterId, clear_supermemory: true, clear_daily_notes: true }),
      });
      await onRefreshData();
    } finally {
      setResettingProfile(false);
    }
  };

  const switchTtsProvider = useCallback(
    (provider: string) => {
      if (provider === draftTtsProvider) return;
      const providerOption =
        TTS_PROVIDER_OPTIONS.find((providerCandidate) => providerCandidate.id === provider) ?? TTS_PROVIDER_OPTIONS[0];
      const savedVoice =
        savedTtsProviders[provider]?.voice ??
        (provider === ttsProvider ? ttsVoice : undefined) ??
        providerOption.defaultVoice;
      setDraftTtsProvider(provider);
      setDraftTtsVoice(savedVoice);
      setShowTtsKey(false);
      setVoiceNotice({ kind: "info", message: `Staged ${providerOption.label}. Preview it, then apply when ready.` });
    },
    [draftTtsProvider, savedTtsProviders, ttsProvider, ttsVoice]
  );

  const applyTtsSelection = useCallback(async () => {
    if (providerNeedsTtsKey && !ttsConfigured) {
      setApplyingTts("err");
      setVoiceNotice({ kind: "error", message: `Add a ${selectedTtsProvider.label} API key before applying this voice.` });
      window.setTimeout(() => setApplyingTts("idle"), 2200);
      return;
    }
    setApplyingTts("saving");
    try {
      if (draftTtsProvider !== ttsProvider) {
        await onSwitchTtsProvider(draftTtsProvider);
      }
      const patch: Partial<LillySettings["tts"]> = { voice: draftTtsVoice };
      const nextApiKey = draftTtsApiKey.trim();
      if (nextApiKey) {
        patch.api_key = nextApiKey;
      }
      await onSaveTtsSettings(patch);
      setDraftTtsApiKeys((prev) => ({ ...prev, [draftTtsProvider]: "" }));
      setApplyingTts("ok");
      setVoiceNotice({ kind: "success", message: `Applied ${selectedTtsProvider.label} · ${draftVoiceLabel}.` });
      window.setTimeout(() => setApplyingTts("idle"), 1800);
    } catch (error) {
      console.warn("apply tts selection failed", error);
      setApplyingTts("err");
      setVoiceNotice({ kind: "error", message: "Voice apply failed. Check the provider key and try again." });
      window.setTimeout(() => setApplyingTts("idle"), 2200);
    }
  }, [
    draftVoiceLabel,
    draftTtsApiKey,
    draftTtsProvider,
    draftTtsVoice,
    onSaveTtsSettings,
    onSwitchTtsProvider,
    providerNeedsTtsKey,
    selectedTtsProvider.label,
    ttsConfigured,
    ttsProvider,
  ]);

  const revertTtsDraft = useCallback(() => {
    setDraftTtsProvider(ttsProvider);
    setDraftTtsVoice(ttsVoice);
    setDraftTtsApiKeys((prev) => ({ ...prev, [draftTtsProvider]: "" }));
    setShowTtsKey(false);
    setApplyingTts("idle");
    setVoiceNotice({ kind: "info", message: "Reverted the staged voice changes." });
  }, [draftTtsProvider, ttsProvider, ttsVoice]);

  const saveAvatarProvider = useCallback(async () => {
    setSavingAvatarSettings("saving");
    try {
      const patch: Partial<LillySettings["avatar"]> = {
        provider: "fal",
        default_model: draftAvatarModels.default_model.trim(),
        nsfw_default_model: draftAvatarModels.nsfw_default_model.trim(),
        edit_model: draftAvatarModels.edit_model.trim(),
        nsfw_edit_model: draftAvatarModels.nsfw_edit_model.trim(),
      };
      if (draftFalKey.trim()) {
        patch.fal_api_key = draftFalKey.trim();
        patch.api_key = draftFalKey.trim();
      }
      await onSaveAvatarSettings(patch);
      setDraftFalKey("");
      setSavingAvatarSettings("ok");
      setAvatarNotice({ kind: "success", message: "Image provider saved." });
      window.setTimeout(() => setSavingAvatarSettings("idle"), 1800);
    } catch (error) {
      console.warn("avatar settings save failed", error);
      setSavingAvatarSettings("err");
      setAvatarNotice({ kind: "error", message: "Image provider save failed." });
      window.setTimeout(() => setSavingAvatarSettings("idle"), 2200);
    }
  }, [draftAvatarModels, draftFalKey, onSaveAvatarSettings]);

  const applyOutfitDraft = useCallback(
    (slots: Record<string, string | null | undefined>, outfitId?: string | null, outfit?: AvatarOutfit) => {
      const normalized: Record<OutfitSlotId, string | null> = {
        top: slots.top ?? null,
        bottom: slots.bottom ?? null,
        shoes: slots.shoes ?? null,
        extras: slots.extras ?? null,
        fullbody: slots.fullbody ?? null,
      };
      setDraftOutfitSlots(normalized);
      setActiveOutfitId(outfitId ?? null);
      const previewAssetId =
        normalized.fullbody ?? normalized.top ?? normalized.bottom ?? normalized.extras ?? normalized.shoes;
      if (outfit) {
        void onApplyOutfit(outfit);
      } else if (previewAssetId) {
        onSelectAsset(previewAssetId);
      }
    },
    [onApplyOutfit, onSelectAsset]
  );

  const assignActiveAssetToSlot = useCallback(
    (slot: OutfitSlotId) => {
      if (!activeAsset) return;
      setDraftOutfitSlots((prev) => ({ ...prev, [slot]: activeAsset.id }));
      setActiveOutfitId(null);
      setOutfitNotice(`Staged ${activeAsset.category ?? "look"} for ${slot}.`);
    },
    [activeAsset]
  );

  const clearOutfitSlot = useCallback((slot: OutfitSlotId) => {
    setDraftOutfitSlots((prev) => ({ ...prev, [slot]: null }));
    setActiveOutfitId(null);
  }, []);

  const saveOutfitPreset = useCallback(async () => {
    const trimmedName = outfitName.trim();
    if (!trimmedName) {
      setOutfitNotice("Give the outfit a name first.");
      return;
    }
    const hasAnySlot = Object.values(draftOutfitSlots).some(Boolean);
    if (!hasAnySlot) {
      setOutfitNotice("Assign at least one look slot before saving.");
      return;
    }
    setSavingOutfit(true);
    try {
      const outfit = await onSaveOutfit({
        name: trimmedName,
        tags: outfitTags
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        slots: draftOutfitSlots,
        expression_base_asset_id: expressionRootAsset?.id ?? null,
        expression_variants: expressionRootAsset?.expression_variants ?? {},
        talk_variants: expressionRootAsset?.talk_variants ?? {},
      });
      if (outfit) {
        setActiveOutfitId(outfit.id);
        void onApplyOutfit(outfit);
      }
      setOutfitName("");
      setOutfitNotice("Saved outfit preset.");
    } catch (error) {
      console.warn("save outfit failed", error);
      setOutfitNotice("Could not save this outfit.");
    } finally {
      setSavingOutfit(false);
    }
  }, [draftOutfitSlots, expressionRootAsset, onApplyOutfit, onSaveOutfit, outfitName, outfitTags]);

  const deleteOutfitPreset = useCallback(
    async (outfitId: string) => {
      setDeletingOutfitId(outfitId);
      try {
        await onDeleteOutfit(outfitId);
        if (activeOutfitId === outfitId) {
          setActiveOutfitId(null);
        }
      } catch (error) {
        console.warn("delete outfit failed", error);
        setOutfitNotice("Could not remove that outfit.");
      } finally {
        setDeletingOutfitId(null);
      }
    },
    [activeOutfitId, onDeleteOutfit]
  );

  const linkActiveAssetToExpression = useCallback(
    async (talkVariant: boolean) => {
      if (!activeAsset || !expressionRootAsset) return;
      setSavingAssetMetaId(activeAsset.id);
      try {
        await fetch("/api/avatar/meta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            asset_id: activeAsset.id,
            character_id: characterId,
            expression_key: selectedExpressionKey,
            expression_variant_of: expressionRootAsset.id,
            talk_variant: talkVariant,
          }),
        });
        await onRefreshData();
        setOutfitNotice(
          `${talkVariant ? "Talking" : "Expression"} variant linked for ${selectedExpressionKey.replace(/_/g, " ")}.`
        );
      } finally {
        setSavingAssetMetaId(null);
      }
    },
    [activeAsset, characterId, expressionRootAsset, onRefreshData, selectedExpressionKey]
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
        if (pack) {
          const jobs =
            explicitJobs.length > 0
              ? explicitJobs
              : packKeys.flatMap((expressionKey) => [
                  { expressionKey, talkVariant: false },
                  { expressionKey, talkVariant: true },
                ]);
          if (jobs.length === 0) {
            setOutfitNotice("That look pack already has every requested variant.");
            return;
          }
          let failed = 0;
          let succeeded = 0;
          const progressLabel = options.packLabel ?? `${packKeys.length || jobs.length}-variant`;
          setExpressionProgress({
            label: progressLabel,
            completed: 0,
            total: jobs.length,
            current: "starting",
            failed: 0,
          });

          for (let index = 0; index < jobs.length; index += 1) {
            const job = jobs[index];
            const readableExpression =
              PORTRAIT_EXPRESSIONS.find((expression) => expression.id === job.expressionKey)?.label ??
              job.expressionKey.replace(/_/g, " ");
            const current = `${job.talkVariant ? "Talking" : "Expression"} · ${readableExpression}`;
            setExpressionProgress({
              label: progressLabel,
              completed: index,
              total: jobs.length,
              current,
              failed,
            });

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
              }),
            });
            if (response.ok) {
              succeeded += 1;
            } else {
              failed += 1;
            }
            setExpressionProgress({
              label: progressLabel,
              completed: index + 1,
              total: jobs.length,
              current,
              failed,
            });
          }
        } else {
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
            }),
          });
          if (!response.ok) throw new Error("Expression generation failed");
        }
        await onRefreshData();
        setOutfitNotice(
          pack
            ? `Built ${options.packLabel ?? `${packKeys.length || explicitJobs.length}-variant`} set from the current look.`
            : `Generated ${talkVariant ? "talking " : ""}${selectedExpressionKey.replace(/_/g, " ")} variant.`
        );
      } catch (error) {
        console.warn("expression generation failed", error);
        setOutfitNotice("Expression generation failed. Try a simpler source look.");
      } finally {
        setGeneratingExpression("idle");
      }
    },
    [characterId, expressionPromptSuffix, expressionRootAsset?.id, nsfwOn, onRefreshData, selectedExpressionKey]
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

      const expressionVariants = {
        ...(outfit.expression_variants ?? {}),
        ...(baseAsset.expression_variants ?? {}),
      };
      const talkVariants = {
        ...(outfit.talk_variants ?? {}),
        ...(baseAsset.talk_variants ?? {}),
      };
      let jobs: ExpressionGenerationJob[] = [];

      try {
        const response = await fetch("/api/avatar/look-pack/missing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            character_id: characterId,
            base_asset_id: baseAssetId,
            expression_variants: expressionVariants,
            talk_variants: talkVariants,
            required_expressions: [...LOOK_PACK_REQUIRED_EXPRESSIONS],
          }),
        });
        if (response.ok) {
          const payload = (await response.json()) as {
            plan?: { missing_jobs?: { expression_key: string; talk_variant: boolean }[] };
          };
          jobs =
            payload.plan?.missing_jobs?.map((job) => ({
              expressionKey: job.expression_key,
              talkVariant: Boolean(job.talk_variant),
            })) ?? [];
        }
      } catch (error) {
        console.warn("look-pack missing plan failed", error);
      }

      if (jobs.length === 0) {
        jobs = LOOK_PACK_REQUIRED_EXPRESSIONS.flatMap((expressionKey) => {
          const missing: ExpressionGenerationJob[] = [];
          if (!expressionVariants[expressionKey]) missing.push({ expressionKey, talkVariant: false });
          if (!talkVariants[expressionKey]) missing.push({ expressionKey, talkVariant: true });
          return missing;
        });
      }

      if (jobs.length === 0) {
        setOutfitNotice(`${outfit.name} already has the required expression and talking variants.`);
        return;
      }

      applyOutfitDraft(outfit.slots, outfit.id, outfit);
      setOutfitNotice(`Completing ${outfit.name}: ${jobs.length} missing variant${jobs.length === 1 ? "" : "s"}.`);
      await generateExpressionVariant({
        baseAssetId,
        jobs,
        packLabel: `${outfit.name} completion`,
        packPromptSuffix:
          "same exact person, same outfit, same camera crop, expression-only changes, clean portrait continuity",
      });
    },
    [applyOutfitDraft, characterId, generateExpressionVariant, resolveAssetById]
  );

  return (
    <aside className="flex h-full min-h-[680px] flex-col overflow-hidden rounded-[28px] border border-white/[0.07] bg-[linear-gradient(180deg,rgba(15,19,32,0.85),rgba(9,11,20,0.95))] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.8)] xl:min-h-0">
      {/* Rail header */}
      <header className="border-b border-white/[0.07] px-5 py-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="section-label text-white/45">Lilly Console</div>
            <h2
              className="mt-1.5 text-2xl font-[600] tracking-tight text-white"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              {characterName}
            </h2>
            <p className="mt-1 text-xs text-white/50">{state?.relationship_summary || "A soft, attentive presence."}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onRefreshData()}
              className="lilly-btn lilly-btn-ghost !px-3 !py-1.5 !text-[10px] !tracking-[0.18em]"
              title="Refresh state"
            >
              ↻ SYNC
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/65 transition hover:bg-white/[0.1] hover:text-white xl:hidden"
                aria-label="Close console"
                title="Close (Esc)"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4">
          <StateMeters
            trust={state?.trust ?? 0}
            affection={state?.affection ?? 0}
            energy={state?.energy ?? 0.5}
            mood={state?.mood ?? "neutral"}
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {currentSetupChips.map((chip) => {
            const toneClass =
              chip.tone === "ready"
                ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-100"
                : chip.tone === "partial"
                  ? "border-amber-300/30 bg-amber-400/10 text-amber-100"
                  : chip.tone === "missing"
                    ? "border-white/10 bg-white/[0.03] text-white/70"
                    : chip.tone === "cyan"
                      ? "border-cyan-300/25 bg-cyan-300/10 text-cyan-100"
                      : chip.tone === "rose"
                        ? "border-rose-300/25 bg-rose-300/10 text-rose-100"
                        : "border-amber-300/25 bg-amber-300/10 text-amber-100";
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => setTab(chip.label === "Model" || chip.label === "Voice" ? "companion" : "look")}
                className={`min-w-0 rounded-xl border px-2.5 py-2 text-left transition hover:border-white/25 ${toneClass}`}
                title={`${chip.label}: ${chip.value}`}
              >
                <span className="block text-[8px] font-semibold uppercase tracking-[0.2em] opacity-60">
                  {chip.label}
                </span>
                <span className="mt-0.5 block truncate text-[11px] font-semibold">{chip.value}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Tone: ${toneMode.replace("-", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#ff8aaa" }} />
            <span className="pill-label">tone</span>
            <span className="pill-value">{toneMode.replace("-", " ")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Idle: ${idleMode.replace("_", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#f5c36a" }} />
            <span className="pill-label">idle</span>
            <span className="pill-value">{idleMode.replace("_", " ")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Reply mode: ${replyMode.replace("_", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#7ad8ff" }} />
            <span className="pill-label">reply</span>
            <span className="pill-value">
              {replyMode === "auto_voice"
                ? "voice · mic"
                : replyMode === "text_and_voice"
                  ? "text + voice"
                  : replyMode}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Visual preset: ${stagePreset.replace("_", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#b28bff" }} />
            <span className="pill-label">look</span>
            <span className="pill-value">{stagePreset.replace("_", " ")}</span>
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 rounded-full px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] transition-all ${
                tab === item.id
                  ? "bg-gradient-to-br from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.7)]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <span className="mr-1.5 opacity-75">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-5 scrollbar-thin scrollbar-rose">
        {tab === "companion" && (
          <div className="space-y-5">
            {/* Character + NSFW + LLM model picker — frontend scaffold.
                Backend wiring for multi-character memory + provider switching
                is tracked in HANDOFF_GPT5.md. */}
            <ProviderCharacterCard
              characters={characters}
              characterId={characterId}
              settings={settings}
              models={models}
              nsfwOn={nsfwOn}
              onToggleNsfw={onToggleNsfw}
              onRefreshData={onRefreshData}
              onCharacterSwitch={onCharacterSwitch}
            />

            {/* Presence and Personality */}
            <section className="lilly-card space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <div className="section-label">Presence</div>
                  <button
                    type="button"
                    onClick={() => void onFreshStart()}
                    className="lilly-btn !border-rose-400/40 !bg-rose-500/15 !text-rose-100 hover:!bg-rose-500/25 !px-3 !py-1 !text-[10px] !tracking-[0.18em]"
                  >
                    Fresh Start
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-white/60">
                  Tone {toneMode.replace("-", " ")} · idle {idleMode.replace("_", " ")} · replies {replyMode === "auto_voice" ? "voice after mic" : replyMode === "text_and_voice" ? "text + voice" : replyMode} · look {stagePreset.replace("_", " ")}.
                </p>
              </div>

              <div>
                <div className="section-label mb-2">Tone</div>
                <div className="grid grid-cols-2 gap-2">
                  {TONE_MODES.map((m) => {
                    const active = toneMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void saveExperience({ tone_mode: m.id })}
                        className={`group rounded-2xl border p-3 text-left transition-all ${
                          active
                            ? "border-rose-400/50 bg-rose-500/15 text-white shadow-[0_8px_24px_-10px_rgba(255,94,143,0.6)]"
                            : "border-white/10 bg-white/[0.02] text-white/70 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                        }`}
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-[0.22em]">{m.label}</div>
                        <div className="mt-1 text-[10px] text-white/50">{m.blurb}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="section-label mb-2">Idle Chatter</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {IDLE_MODES.map((m) => {
                    const active = idleMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void saveExperience({ idle_mode: m.id })}
                        className={`rounded-xl border px-2 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                          active
                            ? "border-amber-300/50 bg-amber-400/15 text-amber-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                        title={m.blurb}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Voice & Replies — reply mode + voice stack, deduped + with preview. */}
            <section className="lilly-card space-y-4">
              <div>
                <div className="section-label mb-2">Reply Mode</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {REPLY_MODES.map((m) => {
                    // Treat auto_voice like voice in the UI; it's a modifier below.
                    const active =
                      replyMode === m.id ||
                      (m.id === "voice" && replyMode === "auto_voice");
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void saveExperience({ reply_mode: m.id })}
                        title={m.hint}
                        className={`rounded-xl border px-2.5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                          active
                            ? "border-cyan-300/50 bg-cyan-500/15 text-cyan-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Voice-only sub-option: shown only when Voice is active, and drives
                  whether reply_mode becomes 'voice' (always) or 'auto_voice' (mic-only). */}
              {(replyMode === "voice" || replyMode === "auto_voice") && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-1 text-[10px] font-semibold uppercase tracking-[0.18em]">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => void saveExperience({ reply_mode: "voice", voice_auto_after_input: false })}
                      className={`rounded-lg px-2 py-2 transition-all ${
                        replyMode === "voice"
                          ? "bg-cyan-500/15 text-cyan-100"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      Always speak
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveExperience({ reply_mode: "auto_voice", voice_auto_after_input: true })}
                      className={`rounded-lg px-2 py-2 transition-all ${
                        replyMode === "auto_voice"
                          ? "bg-cyan-500/15 text-cyan-100"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      Only after mic
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="section-label mb-2">Voice Provider</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TTS_PROVIDER_OPTIONS.map((p) => {
                    const active = draftTtsProvider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          void switchTtsProvider(p.id);
                        }}
                        className={`rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                          active
                            ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-white/55">
                  {providerNeedsTtsKey ? (
                    <>
                      {ttsConfigured ? "Key loaded for this voice provider." : "This voice provider needs an API key before previews or spoken replies will work."}
                    </>
                  ) : (
                    <>No API key needed. This is the low-latency fallback voice route.</>
                  )}
                </div>
              </div>

              {providerNeedsTtsKey && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="section-label">
                      Voice Key {maskedTtsApiKey ? "· set" : "· not set"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTtsKey((value) => !value)}
                      className="lilly-btn lilly-btn-ghost !px-2.5 !py-1 !text-[10px] !tracking-[0.18em]"
                    >
                      {showTtsKey ? "hide" : "show"}
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type={showTtsKey ? "text" : "password"}
                      value={draftTtsApiKey}
                      onChange={(e) =>
                        setDraftTtsApiKeys((prev) => ({ ...prev, [draftTtsProvider]: e.target.value }))
                      }
                      placeholder={maskedTtsApiKey ? "•••• (leave blank to keep)" : "Enter provider API key"}
                      className="lilly-input !rounded-xl !py-2.5 !text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-white/55">
                <div>
                  Live now: <span className="font-semibold text-white/85">{liveTtsProviderOption.label}</span> ·{" "}
                  <span className="text-white/75">{liveVoiceLabel}</span>
                </div>
                <div className="mt-1">
                  {ttsDirty ? (
                    <>
                      Staged: <span className="font-semibold text-rose-100">{selectedTtsProvider.label}</span> ·{" "}
                      <span className="text-rose-100/90">{draftVoiceLabel}</span>
                    </>
                  ) : (
                    <>No pending voice changes.</>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="section-label">Voice</span>
                  <VoicePreviewButton
                    characterName={characterName}
                    provider={draftTtsProvider}
                    voice={draftTtsVoice}
                    apiKey={draftTtsApiKey.trim() || undefined}
                    disabled={providerNeedsTtsKey && !ttsConfigured}
                    voiceLabel={draftVoiceLabel}
                    onFeedback={setVoiceNotice}
                  />
                </div>
                <select
                  value={draftTtsVoice}
                  onChange={(e) => {
                    setDraftTtsVoice(e.target.value);
                  }}
                  className="lilly-input !rounded-xl !py-2.5 !text-sm"
                >
                  {availableVoices.map((voice) => (
                    <option key={voice.id} value={voice.id} className="bg-[var(--ink-800)]">
                      {voice.name}
                    </option>
                  ))}
                </select>
                <div className="mt-2 text-[11px] leading-relaxed text-white/50">
                  {draftTtsProvider === "elevenlabs"
                    ? "Highest voice variety. Best when you want a more polished feminine voice."
                    : draftTtsProvider === "openai_tts"
                      ? "Balanced quality. Cleaner than Fast Alt, usually slower than the fallback."
                      : "Fastest fallback route. Good when you care more about latency than polish."}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={revertTtsDraft}
                  disabled={!ttsDirty || applyingTts === "saving"}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70 transition-all hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={() => void applyTtsSelection()}
                  disabled={!ttsDirty || applyingTts === "saving" || (providerNeedsTtsKey && !ttsConfigured)}
                  className={`rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] transition-all ${
                    applyingTts === "ok"
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
                      : applyingTts === "err"
                        ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                        : "border-rose-400/40 bg-gradient-to-br from-rose-500/20 via-rose-500/10 to-amber-400/15 text-rose-100 hover:from-rose-500/30 hover:via-rose-500/20 disabled:cursor-not-allowed disabled:opacity-45"
                  }`}
                >
                  {applyingTts === "saving"
                    ? "Applying..."
                    : applyingTts === "ok"
                      ? "Applied"
                      : applyingTts === "err"
                        ? "Failed"
                        : "Apply Voice"}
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

            {/* Look */}
            <section className="lilly-card space-y-3">
              <div className="section-label">Visual Preset</div>
              <div className="grid grid-cols-2 gap-1.5">
                {STAGE_PRESETS.map((preset) => {
                  const active = stagePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void onApplyStagePreset(preset.id)}
                      className={`rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                        active
                          ? "border-lilac-300/40 text-white shadow-[0_6px_18px_-6px_rgba(178,139,255,0.55)]"
                          : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                      }`}
                      style={active ? { background: "rgba(178,139,255,0.18)" } : undefined}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3 text-xs leading-relaxed text-white/60">
                Voice route: <span className="font-semibold text-white/85">{ttsProvider.replace("_", " ")}</span>
                <br />
                OpenClaw agent: <span className="font-semibold text-white/85">{settings?.openclaw.agent_id ?? "main"}</span>
              </div>

              <button
                type="button"
                onClick={() => void onSaveOpenClawSettings({ shadow_activity_in_prompt: !(settings?.openclaw.shadow_activity_in_prompt ?? false) })}
                className={`w-full rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] transition-all ${
                  settings?.openclaw.shadow_activity_in_prompt
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
                    : "border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                }`}
                title="Let Lilly see a tiny recent-activity summary from OpenClaw when available"
              >
                {settings?.openclaw.shadow_activity_in_prompt ? "Activity Aware On" : "Activity Aware Off"}
              </button>
            </section>
          </div>
        )}

        {tab === "look" && (
          <div className="space-y-5">
            {/* Outfit slots — scaffold. Active look fills slot labels with current
                asset name once backend wardrobe mapping is live (see HANDOFF). */}
            <HeroPortraitCard
              activeOutfitSaved={Boolean(activeOutfitId)}
              fullbodyLabel={resolveAssetById(effectiveOutfitSlots.fullbody)?.category ?? "not assigned"}
              notice={outfitNotice}
              onSelectFullbody={() => {
                const assigned = resolveAssetById(effectiveOutfitSlots.fullbody);
                if (assigned) onSelectAsset(assigned.id);
              }}
            />

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>Advanced Library Tools</span>
                <span className="text-[9px] uppercase tracking-[0.22em] text-white/45">
                  selected: {activeAsset?.category ?? "none"}
                </span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
              <p className="text-[11px] leading-relaxed text-white/55">
                Clothing changes are generated as whole portrait looks. Slots stay here as organization hints, while the stage uses one coherent hero image.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {OUTFIT_SLOT_IDS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    disabled={!activeAsset}
                    onClick={() => assignActiveAssetToSlot(slot)}
                    className="rounded-xl border border-white/10 bg-white/[0.02] px-2.5 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40"
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {OUTFIT_SLOT_IDS.map((slot) => (
                  <button
                    key={`clear-${slot}`}
                    type="button"
                    onClick={() => clearOutfitSlot(slot)}
                    className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55 transition hover:text-white"
                  >
                    clear {slot}
                  </button>
                ))}
              </div>
              </div>
            </details>

            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Saved Look Packs</div>
                <span className="lilly-pill">{outfits.length}</span>
              </div>
              <input
                value={outfitName}
                onChange={(e) => setOutfitName(e.target.value)}
                className="lilly-input"
                placeholder="After Hours / Office Heat / Soft Tease"
              />
              <input
                value={outfitTags}
                onChange={(e) => setOutfitTags(e.target.value)}
                className="lilly-input"
                placeholder="signature, sexy, office"
              />
              <button
                type="button"
                onClick={() => void saveOutfitPreset()}
                disabled={savingOutfit}
                className="lilly-btn lilly-btn-primary w-full"
              >
                {savingOutfit ? "Saving Look Pack..." : "Save Look Pack"}
              </button>
              <div className="flex flex-wrap gap-1.5">
                {LOOK_PACK_FILTERS.map((filter) => {
                  const active = lookPackFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => setLookPackFilter(filter.id)}
                      className={`rounded-full border px-2.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.18em] transition ${
                        active
                          ? "border-cyan-300/45 bg-cyan-400/12 text-cyan-100"
                          : "border-white/10 bg-white/[0.02] text-white/55 hover:text-white"
                      }`}
                    >
                      {filter.label}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2">
                {filteredOutfits.map((outfit) => {
                  const previewAsset =
                    resolveAssetById(outfit.preview_asset_id) ??
                    resolveAssetById(outfit.expression_base_asset_id) ??
                    resolveAssetById(outfit.slots.fullbody) ??
                    resolveAssetById(outfit.slots.top);
                  const active = outfit.id === activeOutfitId;
                  const slotCount = Object.values(outfit.slots).filter(Boolean).length;
                  const faceCount = Object.keys(outfit.expression_variants ?? {}).length;
                  const talkCount = Object.keys(outfit.talk_variants ?? {}).length;
                  const lookPackLabel =
                    faceCount || talkCount
                      ? `${faceCount} face${faceCount === 1 ? "" : "s"} · ${talkCount} talk`
                      : "no expression pack";
                  const lookPackStatus = normalizeLookPackStatus(outfit);
                  const lookPackStatusLabel = getLookPackStatusLabel(lookPackStatus);
                  const lookPackStatusClass =
                    lookPackStatus === "ready"
                      ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-100"
                      : lookPackStatus === "partial"
                        ? "border-amber-300/35 bg-amber-400/10 text-amber-100"
                        : lookPackStatus === "broken"
                          ? "border-rose-300/35 bg-rose-400/12 text-rose-100"
                        : "border-white/10 bg-white/[0.03] text-white/55";
                  const missingExpressionCount = outfit.look_pack_missing?.length ?? 0;
                  return (
                    <div
                      key={outfit.id}
                      className={`rounded-2xl border p-3 transition ${
                        active
                          ? "border-rose-300/45 bg-rose-500/10"
                          : "border-white/10 bg-white/[0.02]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-white">{outfit.name}</div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {outfit.tags.slice(0, 4).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full border border-white/10 bg-white/[0.02] px-1.5 py-0.5 text-[9px] uppercase tracking-[0.18em] text-white/55"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                          <div className="mt-2 text-[10px] uppercase tracking-[0.2em] text-white/40">
                            {slotCount} slot{slotCount === 1 ? "" : "s"}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-white/45">
                            <span className={`rounded-full border px-1.5 py-0.5 ${lookPackStatusClass}`}>
                              {lookPackStatusLabel}
                            </span>
                            <span>{lookPackLabel}</span>
                            {missingExpressionCount > 0 && (
                              <span className="rounded-full border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-white/45">
                                {missingExpressionCount} missing
                              </span>
                            )}
                            {outfit.expression_base_asset_id && (
                              <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-1.5 py-0.5 text-cyan-100/70">
                                synced
                              </span>
                            )}
                          </div>
                        </div>
                        {previewAsset?.local_url && (
                          <img
                            src={previewAsset.local_url}
                            alt={outfit.name}
                            className="h-14 w-12 rounded-xl object-cover"
                          />
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyOutfitDraft(outfit.slots, outfit.id, outfit)}
                          className="min-w-[4.8rem] flex-1 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/70 transition hover:text-white"
                        >
                          Use
                        </button>
                        {lookPackStatus !== "ready" && (
                          <button
                            type="button"
                            onClick={() => void completeLookPack(outfit)}
                            disabled={generatingExpression !== "idle"}
                            className="min-w-[7rem] flex-1 rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-50 transition hover:bg-amber-400/18 disabled:opacity-40"
                          >
                            Complete Pack
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void deleteOutfitPreset(outfit.id)}
                          disabled={deletingOutfitId === outfit.id}
                          className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          {deletingOutfitId === outfit.id ? "..." : "Delete"}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {outfits.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-xs text-white/45">
                    Save a few signature looks so switching between sweet, office, and spicy moods takes one click.
                  </div>
                )}
                {outfits.length > 0 && filteredOutfits.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-xs text-white/45">
                    No look packs match the current filter.
                  </div>
                )}
              </div>
            </section>

            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Build Expression Pack</div>
                <span className="text-[9px] uppercase tracking-[0.22em] text-white/45">
                  {expressionRootAsset ? `base: ${expressionRootAsset.category ?? "portrait"}` : "pick a look"}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-white/55">
                Build curated portrait reactions from the current hero look. The stage will swap these automatically while she talks and reacts, and the late-night packs lean warmer, flirtier, and more adult.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {EXPRESSION_PACKS.map((pack) => {
                  const active = selectedExpressionPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => setSelectedExpressionPackId(pack.id)}
                      className={`rounded-2xl border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-rose-300/45 bg-rose-500/12 text-white shadow-[0_8px_24px_-10px_rgba(255,94,143,0.55)]"
                          : "border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                      }`}
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-[0.22em]">{pack.label}</div>
                      <div className="mt-1 text-[10px] leading-relaxed text-white/50">{pack.blurb}</div>
                    </button>
                  );
                })}
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-3 py-3 text-[11px] leading-relaxed text-white/60">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold uppercase tracking-[0.18em] text-white/50">{activeExpressionPack.label}</span>
                  <span className="text-[10px] uppercase tracking-[0.18em] text-white/45">
                    {expressionPackCoverage.expressionCount}/{expressionPackCoverage.total} faces · {expressionPackCoverage.talkingCount}/{expressionPackCoverage.total} talking
                  </span>
                </div>
                <p className="mt-2">{activeExpressionPack.blurb}</p>
              </div>
              {expressionProgress && (
                <ExpressionPackProgress
                  label={expressionProgress.label}
                  completed={expressionProgress.completed}
                  total={expressionProgress.total}
                  current={expressionProgress.current}
                  failed={expressionProgress.failed}
                />
              )}
              <div className="flex flex-wrap gap-1.5">
                {visibleExpressionOptions.map((expression) => {
                  const hasVariant = Boolean(expressionRootAsset?.expression_variants?.[expression.id]);
                  const hasTalk = Boolean(expressionRootAsset?.talk_variants?.[expression.id]);
                  const active = selectedExpressionKey === expression.id;
                  return (
                    <button
                      key={expression.id}
                      type="button"
                      onClick={() => {
                        setSelectedExpressionKey(expression.id);
                        onPreviewStageExpression(expression.id);
                      }}
                      className={`rounded-full border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition ${
                        active
                          ? "border-rose-300/50 bg-rose-500/15 text-rose-100"
                          : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                      }`}
                    >
                      {expression.label}
                      {(hasVariant || hasTalk) && (
                        <span className="ml-1 text-[9px] text-white/45">
                          {hasVariant ? "●" : "○"}{hasTalk ? "+" : ""}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!expressionRootAsset}
                  onClick={() => onPreviewStageExpression(selectedExpressionKey)}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40"
                >
                  Preview Stage
                </button>
                <button
                  type="button"
                  disabled={!expressionRootAsset}
                  onClick={() => onPreviewStageExpression(selectedExpressionKey, { talkVariant: true })}
                  className="rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40"
                >
                  Preview Talking
                </button>
                <button
                  type="button"
                  disabled={!previewExpression}
                  onClick={() => onPreviewStageExpression(null)}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/60 transition hover:text-white disabled:opacity-40"
                >
                  Clear Preview
                </button>
              </div>
              {previewExpression && (
                <div className="rounded-xl border border-rose-300/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-50/90">
                  Stage preview locked to <span className="font-semibold">{previewExpression.replace(/_/g, " ")}</span>
                  {previewTalkingVariant ? " · talking variant" : " · still variant"}.
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => selectedExpressionVariant && onPreviewStageExpression(selectedExpressionKey)}
                  disabled={!selectedExpressionVariant}
                  className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 text-left transition hover:border-white/20 disabled:cursor-default"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Expression</div>
                  {selectedExpressionVariant?.local_url ? (
                    <img
                      src={selectedExpressionVariant.local_url}
                      alt={selectedExpressionKey}
                      className="mt-2 h-28 w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div className="mt-2 grid h-28 place-items-center rounded-xl border border-dashed border-white/10 text-[11px] text-white/40">
                      no saved variant
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => selectedTalkVariant && onPreviewStageExpression(selectedExpressionKey, { talkVariant: true })}
                  disabled={!selectedTalkVariant}
                  className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 text-left transition hover:border-white/20 disabled:cursor-default"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Talking</div>
                  {selectedTalkVariant?.local_url ? (
                    <img
                      src={selectedTalkVariant.local_url}
                      alt={`${selectedExpressionKey} talking`}
                      className="mt-2 h-28 w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div className="mt-2 grid h-28 place-items-center rounded-xl border border-dashed border-white/10 text-[11px] text-white/40">
                      no talking variant
                    </div>
                  )}
                </button>
              </div>
              <input
                value={expressionPromptSuffix}
                onChange={(e) => setExpressionPromptSuffix(e.target.value)}
                className="lilly-input"
                placeholder={activeExpressionPack.defaultPromptSuffix}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!activeAsset || !expressionRootAsset || savingAssetMetaId === activeAsset.id}
                  onClick={() => void linkActiveAssetToExpression(false)}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40"
                >
                  Replace Expression
                </button>
                <button
                  type="button"
                  disabled={!activeAsset || !expressionRootAsset || savingAssetMetaId === activeAsset.id}
                  onClick={() => void linkActiveAssetToExpression(true)}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40"
                >
                  Replace Talking
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!expressionRootAsset || generatingExpression !== "idle"}
                  onClick={() => {
                    void generateExpressionVariant({ talkVariant: false });
                  }}
                  className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-40"
                >
                  {generatingExpression === "single"
                    ? "Generating..."
                    : selectedExpressionVariant
                      ? "Regenerate Expression"
                      : "Generate Expression"}
                </button>
                <button
                  type="button"
                  disabled={!expressionRootAsset || generatingExpression !== "idle"}
                  onClick={() => {
                    void generateExpressionVariant({ talkVariant: true });
                  }}
                  className="rounded-xl border border-fuchsia-400/35 bg-fuchsia-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40"
                >
                  {generatingExpression === "single_talk"
                    ? "Generating..."
                    : selectedTalkVariant
                      ? "Regenerate Talking"
                      : "Generate Talking"}
                </button>
              </div>
              <button
                type="button"
                disabled={!expressionRootAsset || generatingExpression !== "idle"}
                onClick={() =>
                  void generateExpressionVariant({
                    expressionKeys: [...activeExpressionPack.expressionIds],
                    packLabel: activeExpressionPack.label,
                    packPromptSuffix: activeExpressionPack.defaultPromptSuffix,
                  })
                }
                className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-50 transition hover:bg-amber-400/18 disabled:opacity-40"
              >
                {generatingExpression === "pack"
                  ? "Building Expression Set..."
                  : `Build ${activeExpressionPack.label} Pack + Talking`}
              </button>
              <button
                type="button"
                disabled={!expressionRootAsset || generatingExpression !== "idle"}
                onClick={() =>
                  void generateExpressionVariant({
                    expressionKeys: PORTRAIT_EXPRESSIONS.map((item) => item.id),
                    packLabel: "full 30-pack",
                    packPromptSuffix:
                      "maintain exact character continuity across the full portrait library, consistent glamour lighting, clean face readability",
                  })
                }
                className="lilly-btn lilly-btn-primary w-full"
              >
                {generatingExpression === "pack" ? "Building Full Expression Set..." : "Build Full 30-Pack + Talking Set"}
              </button>
            </section>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>Image Provider</span>
                <span className="text-[9px] uppercase tracking-[0.22em] text-white/45">
                  FAL {savedFalKey ? "key set" : "key needed"}
                </span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
              {avatarNotice && (
                <div
                  className={`rounded-xl border px-3 py-2 text-[11px] ${
                    avatarNotice.kind === "error"
                      ? "border-rose-400/40 bg-rose-500/10 text-rose-100"
                      : "border-emerald-400/35 bg-emerald-500/10 text-emerald-100"
                  }`}
                >
                  {avatarNotice.message}
                </div>
              )}
              <div className="flex gap-1.5">
                <input
                  type={showFalKey ? "text" : "password"}
                  value={draftFalKey}
                  onChange={(e) => setDraftFalKey(e.target.value)}
                  placeholder={savedFalKey ? "FAL key set" : "fal key"}
                  className="lilly-input !rounded-xl !py-2 !text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowFalKey((value) => !value)}
                  className="lilly-btn lilly-btn-ghost !px-2.5 !py-1.5 !text-[10px] !tracking-[0.18em]"
                  title={showFalKey ? "Hide key" : "Reveal key"}
                >
                  {showFalKey ? "hide" : "show"}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {([
                  ["default_model", "SFW base"],
                  ["nsfw_default_model", "18+ base"],
                  ["edit_model", "SFW edit"],
                  ["nsfw_edit_model", "18+ edit"],
                ] as const).map(([field, label]) => (
                  <label key={field} className="grid gap-1">
                    <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">{label}</span>
                    <input
                      value={draftAvatarModels[field]}
                      onChange={(e) =>
                        setDraftAvatarModels((prev) => ({ ...prev, [field]: e.target.value }))
                      }
                      className="lilly-input !rounded-xl !py-2 !text-sm"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={!avatarSettingsDirty || savingAvatarSettings === "saving"}
                onClick={() => void saveAvatarProvider()}
                className="lilly-btn lilly-btn-primary w-full"
              >
                {savingAvatarSettings === "saving"
                  ? "Saving..."
                  : savingAvatarSettings === "ok"
                    ? "Saved"
                    : savingAvatarSettings === "err"
                      ? "Save Failed"
                      : "Save Image Provider"}
              </button>
              </div>
            </details>

            {/* Generate */}
            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Generate Look</div>
                {nsfwOn && (
                  <span className="rounded-full border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-rose-100">
                    NSFW
                  </span>
                )}
              </div>
              <textarea
                rows={4}
                value={generatePrompt}
                onChange={(e) => setGeneratePrompt(e.target.value)}
                className="lilly-input resize-none"
              />

              {/* Quick vibe chips — append phrase to prompt. */}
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
                onChange={(e) => setGenerateTags(e.target.value)}
                className="lilly-input"
                placeholder="default, portrait, canonical"
              />
              <select
                value={generateSlot}
                onChange={(e) => setGenerateSlot(e.target.value as OutfitSlotId)}
                className="lilly-input !rounded-xl !py-2 !text-sm"
                title="Generated asset slot"
              >
                {OUTFIT_SLOT_IDS.map((slot) => (
                  <option key={slot} value={slot} className="bg-[var(--ink-800)]">
                    {slot}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={generating}
                onClick={() =>
                  void onGenerateBase(
                    generatePrompt,
                    generateTags.split(",").map((item) => item.trim()).filter(Boolean),
                    generateSlot
                  )
                }
                className="lilly-btn lilly-btn-primary w-full"
              >
                {generating ? "Generating..." : "Generate Look"}
              </button>
            </section>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>Avatar Health</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                    avatarHealthSummary.total > 0
                      ? "border-amber-300/40 bg-amber-400/10 text-amber-100"
                      : "border-emerald-300/35 bg-emerald-400/10 text-emerald-100"
                  }`}
                >
                  {avatarHealthSummary.total > 0 ? `${avatarHealthSummary.total} review` : "clean"}
                </span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
              <div className="grid grid-cols-3 gap-1.5">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Ready</div>
                  <div className="mt-1 text-lg font-semibold text-white">{renderableAssets.length}</div>
                </div>
                <div className="rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-amber-100/65">Broken</div>
                  <div className="mt-1 text-lg font-semibold text-amber-50">{avatarHealthSummary.broken}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Hidden</div>
                  <div className="mt-1 text-lg font-semibold text-white">{avatarHealthSummary.hidden}</div>
                </div>
              </div>
              {avatarHealthAssets.length > 0 ? (
                <div className="space-y-2">
                  {avatarHealthAssets.slice(0, 6).map((asset) => {
                    const broken = asset.image_usable === false;
                    const busy = savingAssetMetaId === asset.id || editing;
                    return (
                      <div key={asset.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-2.5">
                        <div className="flex gap-3">
                          {asset.local_url && asset.image_usable !== false ? (
                            <img
                              src={asset.local_url}
                              alt={asset.prompt}
                              className="h-16 w-16 shrink-0 rounded-xl object-cover"
                            />
                          ) : (
                            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl border border-dashed border-amber-300/30 bg-amber-400/10 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100">
                              {asset.image_status ?? "check"}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/75">
                                {asset.category ?? "look"}
                              </span>
                              <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] ${
                                broken ? "bg-amber-400/15 text-amber-100" : "bg-white/10 text-white/65"
                              }`}>
                                {asset.hidden ? "hidden" : asset.image_status ?? "review"}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/55">
                              {asset.prompt}
                            </p>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void updateAssetMeta(asset.id, { hidden: !asset.hidden })}
                            className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40"
                          >
                            {asset.hidden ? "Restore" : "Hide"}
                          </button>
                          <button
                            type="button"
                            disabled={busy || !asset.source_url}
                            onClick={() => void retryAvatarAsset(asset)}
                            className="rounded-full border border-amber-300/35 bg-amber-400/10 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100 transition hover:bg-amber-400/20 disabled:opacity-40"
                          >
                            Retry
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {avatarHealthAssets.length > 6 && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/50">
                      {avatarHealthAssets.length - 6} more hidden or broken assets are tucked away.
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/55">
                  No broken or hidden generated images found.
                </div>
              )}
              </div>
            </details>

            {/* Asset grid */}
            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Look Library</div>
                <span className="lilly-pill">
                  {renderableAssets.length} ready{renderableAssets.length !== assets.length ? ` · ${assets.length} total` : ""}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ASSET_FILTERS.filter((f) => nsfwOn || !NSFW_CATEGORIES.has(f)).map((f) => {
                  const spicy = NSFW_CATEGORIES.has(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setAssetFilter(f)}
                      className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                        assetFilter === f
                          ? spicy
                            ? "bg-gradient-to-r from-rose-600 to-rose-400 text-white shadow-[0_4px_14px_-4px_rgba(255,10,100,0.7)]"
                            : "bg-gradient-to-r from-rose-500 to-amber-400 text-white shadow-[0_4px_14px_-4px_rgba(255,94,143,0.6)]"
                          : spicy
                            ? "border border-rose-400/40 bg-rose-500/10 text-rose-100/80 hover:text-white"
                            : "border border-white/10 bg-white/[0.02] text-white/60 hover:text-white"
                      }`}
                    >
                      {spicy && "♥ "}{f}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {filteredAssets.map((asset) => {
                  const active = activeAsset?.id === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => onSelectAsset(asset.id)}
                      className={`group relative overflow-hidden rounded-[18px] border text-left transition-all ${
                        active
                          ? "border-rose-300/60 shadow-[0_8px_32px_-6px_rgba(255,94,143,0.55)]"
                          : "border-white/10 hover:border-white/20"
                      }`}
                    >
                      <img src={asset.local_url} alt={asset.prompt} className="h-28 w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgba(0,0,0,0.85)] via-[rgba(0,0,0,0.35)] to-transparent px-2.5 py-2">
                        <div className="flex gap-1">
                          {asset.is_primary && (
                            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white">
                              ★
                            </span>
                          )}
                          {asset.category && (
                            <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/85">
                              {asset.category}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredAssets.length === 0 && (
                  <div className="col-span-2 rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/50">
                    No looks in this category yet
                  </div>
                )}
              </div>

              {activeAsset && (
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={savingAssetMetaId === activeAsset.id || activeAsset.is_primary}
                      onClick={() => void updateAssetMeta(activeAsset.id, { is_primary: true })}
                      className={`rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                        activeAsset.is_primary
                          ? "bg-rose-500/25 text-rose-100"
                          : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                      } disabled:opacity-50`}
                    >
                      {activeAsset.is_primary ? "★ Primary" : "Set Primary"}
                    </button>
                    {ASSET_FILTERS.filter((c) => c !== "all").map((c) => (
                      <button
                        key={c}
                        type="button"
                        disabled={savingAssetMetaId === activeAsset.id}
                        onClick={() => void updateAssetMeta(activeAsset.id, { category: c })}
                        className={`rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                          activeAsset.category === c
                            ? "bg-gradient-to-r from-rose-500 to-amber-400 text-white"
                            : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                    {OUTFIT_SLOTS.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={savingAssetMetaId === activeAsset.id}
                        onClick={() => void updateAssetMeta(activeAsset.id, { slot: slot.id })}
                        className={`rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                          activeAsset.slot === slot.id
                            ? "bg-gradient-to-r from-fuchsia-500 to-rose-500 text-white"
                            : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={savingAssetMetaId === activeAsset.id}
                      onClick={() => void updateAssetMeta(activeAsset.id, { slot: "fullbody" })}
                      className={`rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                        activeAsset.slot === "fullbody"
                          ? "bg-gradient-to-r from-fuchsia-500 to-rose-500 text-white"
                          : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                      }`}
                    >
                      Fullbody
                    </button>
                  </div>

                  <div className="section-label">Create Variant</div>
                  <textarea
                    rows={3}
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    className="lilly-input resize-none"
                  />
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="lilly-input"
                    placeholder="office, teasing"
                  />
                  <select
                    value={editSlot}
                    onChange={(e) => setEditSlot(e.target.value as OutfitSlotId)}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                    title="Variant asset slot"
                  >
                    {OUTFIT_SLOT_IDS.map((slot) => (
                      <option key={slot} value={slot} className="bg-[var(--ink-800)]">
                        {slot}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={editing}
                    onClick={() =>
                      void onEditAsset(
                        activeAsset.id,
                        editPrompt,
                        editTags.split(",").map((item) => item.trim()).filter(Boolean),
                        editSlot
                      )
                    }
                    className="lilly-btn lilly-btn-primary w-full"
                  >
                    {editing ? "Creating Variant..." : "Create Outfit Variant"}
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "memory" && (
          <div className="space-y-5">
            {/* Memory Status Card */}
            <section className="lilly-card space-y-3">
              <div className="memory-section-header">
                <div className="flex items-center gap-2.5">
                  <span className="memory-section-icon memory-icon-summary">◉</span>
                  <div>
                    <div className="section-label text-white/55">Memory Core</div>
                    <div className="text-[11px] text-white/45">
                      {memoryProfile?.supermemory?.enabled ? "Live & persistent" : "Local scope"}
                    </div>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                    memoryProfile?.supermemory?.enabled
                      ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40"
                      : "bg-white/10 text-white/55"
                  }`}
                >
                  {memoryProfile?.supermemory?.enabled ? "● Live" : "○ Local"}
                </span>
              </div>

              {/* Stats strip */}
              <div className="flex gap-2">
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.supermemory?.static?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Core</span>
                </div>
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.supermemory?.dynamic?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Dynamic</span>
                </div>
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.supermemory?.relevant_memories?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Recall</span>
                </div>
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.daily_notes?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Notes</span>
                </div>
              </div>

              {memoryProfile?.supermemory?.summary && (
                <p className="text-sm leading-relaxed text-white/80">
                  {memoryProfile.supermemory.summary}
                </p>
              )}
              {!memoryProfile?.supermemory?.enabled && (
                <p className="text-xs leading-relaxed text-white/55">
                  Running on local Lilly memory scope. Supermemory is not active on this build.
                </p>
              )}
              {memoryProfile?.supermemory?.container_tag && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/50">
                  <span className="text-white/30">container</span>{" "}
                  <span className="text-white/80">{memoryProfile.supermemory.container_tag}</span>
                </div>
              )}
            </section>

            {/* Core Memories — static */}
            {(memoryProfile?.supermemory?.static?.length ?? 0) > 0 && (
              <section className="lilly-card space-y-3">
                <div className="memory-section-header">
                  <div className="flex items-center gap-2.5">
                    <span className="memory-section-icon memory-icon-core">♥</span>
                    <div>
                      <div className="section-label text-white/65">Core Memories</div>
                      <div className="text-[10px] text-white/40">Who I am to her</div>
                    </div>
                  </div>
                  <span className="lilly-pill">{memoryProfile?.supermemory?.static?.length}</span>
                </div>
                <div className="space-y-2">
                  {memoryProfile?.supermemory?.static?.slice(0, 5).map((item, idx) => (
                    <div key={idx} className="memory-item">
                      {item}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Dynamic Memories */}
            {(memoryProfile?.supermemory?.dynamic?.length ?? 0) > 0 && (
              <section className="lilly-card space-y-3">
                <div className="memory-section-header">
                  <div className="flex items-center gap-2.5">
                    <span className="memory-section-icon memory-icon-dynamic">⟡</span>
                    <div>
                      <div className="section-label text-white/65">Living Memory</div>
                      <div className="text-[10px] text-white/40">Threads that evolve</div>
                    </div>
                  </div>
                  <span className="lilly-pill">{memoryProfile?.supermemory?.dynamic?.length}</span>
                </div>
                <div className="space-y-2">
                  {memoryProfile?.supermemory?.dynamic?.slice(0, 6).map((item, idx) => (
                    <div key={idx} className="memory-item memory-item-dynamic">
                      {item}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Relevant Now — pulled for current context */}
            {(memoryProfile?.supermemory?.relevant_memories?.length ?? 0) > 0 && (
              <section className="lilly-card space-y-3">
                <div className="memory-section-header">
                  <div className="flex items-center gap-2.5">
                    <span className="memory-section-icon memory-icon-relevant">✦</span>
                    <div>
                      <div className="section-label text-white/65">Relevant Now</div>
                      <div className="text-[10px] text-white/40">Pulled for this moment</div>
                    </div>
                  </div>
                  <span className="lilly-pill">
                    {memoryProfile?.supermemory?.relevant_memories?.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {memoryProfile?.supermemory?.relevant_memories?.slice(0, 6).map((item, idx) => (
                    <div key={idx} className="memory-item memory-item-relevant">
                      <p>{item.memory}</p>
                      {typeof item.score === "number" && (
                        <div className="mt-1.5 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-cyan-200/55">
                          <span className="inline-block h-1 flex-1 overflow-hidden rounded-full bg-white/5">
                            <span
                              className="block h-full rounded-full bg-gradient-to-r from-cyan-300 to-lilac-300"
                              style={{ width: `${Math.max(8, Math.min(100, item.score * 100))}%` }}
                            />
                          </span>
                          <span className="tabular-nums">{Math.round(item.score * 100)}%</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Shadow summary — durable */}
            <section className="lilly-card space-y-2.5">
              <div className="memory-section-header">
                <div className="flex items-center gap-2.5">
                  <span className="memory-section-icon memory-icon-summary">⟐</span>
                  <div className="section-label text-white/65">Shadow Summary</div>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-white/75">
                {memoryProfile?.summary?.trim() || (
                  <span className="text-white/40 italic">
                    No durable summary has been written yet. Let her learn who you are.
                  </span>
                )}
              </p>
            </section>

            {/* Daily notes */}
            <section className="lilly-card space-y-3">
              <div className="memory-section-header">
                <div className="flex items-center gap-2.5">
                  <span className="memory-section-icon memory-icon-notes">☽</span>
                  <div>
                    <div className="section-label text-white/65">Daily Notes</div>
                    <div className="text-[10px] text-white/40">Quiet moments remembered</div>
                  </div>
                </div>
                <span className="lilly-pill">{memoryProfile?.daily_notes.length ?? 0}</span>
              </div>
              <div className="space-y-2">
                {(memoryProfile?.daily_notes ?? []).slice(0, 8).map((note, idx) => (
                  <div key={idx} className="memory-item memory-item-note">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                      {note.date}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-white/80">{note.content}</p>
                  </div>
                ))}
                {(memoryProfile?.daily_notes ?? []).length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-5 text-center text-xs text-white/45">
                    No daily notes yet. They'll show up here as you share moments.
                  </div>
                )}
              </div>
            </section>

            {/* Reset control */}
            <section className="lilly-card space-y-2.5">
              <div className="section-label text-white/60">Danger Zone</div>
              <p className="text-[11px] leading-relaxed text-white/50">
                Reset wipes supermemory, daily notes, and her sense of you. Rarely needed.
              </p>
              <button
                type="button"
                onClick={() => void resetLillyProfile()}
                disabled={resettingProfile}
                className="lilly-btn !border-rose-400/40 !bg-rose-500/15 !text-rose-100 hover:!bg-rose-500/25 w-full"
              >
                {resettingProfile ? "Resetting..." : "Reset Lilly Memory"}
              </button>
            </section>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>Advanced Debug Tools</span>
                <span className="text-white/40">↘</span>
              </summary>
              <div className="px-4 pb-4">
                <Suspense
                  fallback={
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-5 text-center text-xs text-white/50">
                      Loading advanced tools...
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
            </details>
          </div>
        )}

        {tab === "advanced" && (
          <div className="space-y-5">
            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Advanced Console</div>
                <span className="lilly-pill">{settings?.llm.provider ?? "llm"}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/40">LLM</div>
                  <div className="mt-1 truncate text-sm font-semibold text-white/85">
                    {settings?.llm.model ?? "not set"}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/40">Voice</div>
                  <div className="mt-1 truncate text-sm font-semibold text-white/85">
                    {settings?.tts.provider ?? "tts"} / {settings?.tts.voice ?? "voice"}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/40">Assets</div>
                  <div className="mt-1 text-sm font-semibold text-white/85">
                    {renderableAssets.length} ready / {assets.length} total
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/40">Health</div>
                  <div className="mt-1 text-sm font-semibold text-white/85">
                    {avatarHealthSummary.total > 0 ? `${avatarHealthSummary.total} review` : "clean"}
                  </div>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-white/50">
                Provider keys and raw image model fields are tucked into the Companion and Look Studio drawers so the default flow stays focused.
              </p>
            </section>

            <section className="lilly-card space-y-3">
              <div className="section-label">Runtime Status</div>
              <div className="space-y-2 text-[11px] leading-relaxed text-white/60">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <span>DeepSeek preset</span>
                  <span className="truncate font-semibold text-white/80">{settings?.llm.preset_id ?? "custom"}</span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <span>DeepSeek thinking</span>
                  <span className="font-semibold text-white/80">
                    {settings?.llm.reasoning_enabled ? settings?.llm.reasoning_effort ?? "high" : "off"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <span>FAL image key</span>
                  <span className="font-semibold text-white/80">{savedFalKey ? "set" : "missing"}</span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  <span>Active asset</span>
                  <span className="max-w-[12rem] truncate font-mono text-[10px] text-white/70">
                    {activeAssetId ?? "none"}
                  </span>
                </div>
              </div>
            </section>

            <section className="lilly-card space-y-3">
              <div className="section-label">Asset Internals</div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px] uppercase tracking-[0.18em] text-white/55">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  Live2D rigs <span className="float-right text-white/85">{models.filter((model) => model.type === "live2d").length}</span>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  Look packs <span className="float-right text-white/85">{outfits.length}</span>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  Broken <span className="float-right text-white/85">{avatarHealthSummary.broken}</span>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                  Hidden <span className="float-right text-white/85">{avatarHealthSummary.hidden}</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
}

const LLM_MODEL_PRESETS: {
  id: string;
  label: string;
  provider: string;
  baseHint: string;
  model: string;
  reasoningEnabled: boolean;
  reasoningEffort: "high" | "max";
  blurb: string;
}[] = [
  {
    id: "deepseek_v4_flash_companion",
    label: "DeepSeek V4 Flash Companion",
    provider: "deepseek",
    baseHint: "https://api.deepseek.com",
    model: "deepseek-v4-flash",
    reasoningEnabled: false,
    reasoningEffort: "high",
    blurb: "Fast default for live companion chat.",
  },
  {
    id: "deepseek_v4_pro_deep",
    label: "DeepSeek V4 Pro Deep",
    provider: "deepseek",
    baseHint: "https://api.deepseek.com",
    model: "deepseek-v4-pro",
    reasoningEnabled: true,
    reasoningEffort: "high",
    blurb: "Deeper reasoning for long memory, planning, and complex turns.",
  },
  {
    id: "openrouter_deepseek_v4_flash",
    label: "OpenRouter DeepSeek Flash",
    provider: "openrouter",
    baseHint: "https://openrouter.ai/api/v1",
    model: "deepseek/deepseek-v4-flash",
    reasoningEnabled: false,
    reasoningEffort: "high",
    blurb: "OpenRouter fallback for responsive DeepSeek V4 chat.",
  },
  {
    id: "openrouter_deepseek_v4_pro",
    label: "OpenRouter DeepSeek Pro",
    provider: "openrouter",
    baseHint: "https://openrouter.ai/api/v1",
    model: "deepseek/deepseek-v4-pro",
    reasoningEnabled: true,
    reasoningEffort: "high",
    blurb: "OpenRouter fallback for stronger V4 reasoning.",
  },
];

function inferLlmPresetId(provider: string, model: string, configuredPresetId?: string | null): string {
  if (configuredPresetId && LLM_MODEL_PRESETS.some((preset) => preset.id === configuredPresetId)) {
    return configuredPresetId;
  }
  return LLM_MODEL_PRESETS.find((preset) => preset.provider === provider && preset.model === model)?.id ?? "custom";
}

const LLM_PROVIDERS: { id: string; label: string; baseHint: string; models: string[] }[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    baseHint: "https://api.deepseek.com",
    models: [
      "deepseek-v4-flash",
      "deepseek-v4-pro",
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseHint: "https://openrouter.ai/api/v1",
    models: [
      "openrouter/auto",
      "deepseek/deepseek-v4-flash",
      "deepseek/deepseek-v4-pro",
      "moonshotai/kimi-k2.6",
      "anthropic/claude-opus-4.7",
      "anthropic/claude-sonnet-4.6",
      "x-ai/grok-4.20",
      "x-ai/grok-4.1-fast",
      "openai/gpt-5.4-mini",
      "openai/gpt-5-nano",
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    baseHint: "https://api.openai.com/v1",
    models: [
      "gpt-5.5",
      "gpt-5.4",
      "gpt-5.4-mini",
      "gpt-5.4-nano",
      "gpt-5.2",
      "gpt-5.2-pro",
      "gpt-5.1",
      "gpt-5",
      "gpt-5-mini",
      "gpt-5-nano",
    ],
  },
  {
    id: "openclaw",
    label: "OpenClaw",
    baseHint: "http://127.0.0.1:18789/v1",
    models: ["openclaw/main"],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    baseHint: "https://api.anthropic.com/v1",
    models: [
      "claude-opus-4-7",
      "claude-sonnet-4-6",
      "claude-haiku-4-5",
      "claude-opus-4-1",
      "claude-sonnet-4-5",
    ],
  },
  {
    id: "moonshot",
    label: "Moonshot (Kimi)",
    baseHint: "https://api.moonshot.ai/v1",
    models: [
      "kimi-k2.6",
      "kimi-k2.5",
      "kimi-k2-thinking-turbo",
      "kimi-k2-turbo-preview",
      "moonshot-v1-128k",
      "moonshot-v1-32k",
    ],
  },
  {
    id: "groq",
    label: "Groq",
    baseHint: "https://api.groq.com/openai/v1",
    models: [
      "openai/gpt-oss-20b",
      "openai/gpt-oss-120b",
      "groq/compound-mini",
      "groq/compound",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
    ],
  },
];

export function ProviderCharacterCard({
  characters,
  characterId,
  settings,
  models,
  nsfwOn,
  onToggleNsfw,
  onRefreshData,
  onCharacterSwitch,
}: {
  characters: Character[];
  characterId: string;
  settings: LillySettings | null;
  models: ModelInfo[];
  nsfwOn: boolean;
  onToggleNsfw: () => void;
  onRefreshData: () => Promise<void>;
  onCharacterSwitch: (characterId: string) => Promise<void>;
}) {
  const live2dModels = useMemo(() => models.filter((model) => model.type === "live2d"), [models]);
  const activeCharacter = useMemo(
    () => characters.find((character) => character.id === characterId) ?? null,
    [characters, characterId]
  );
  const activeLive2dModel = useMemo(
    () =>
      live2dModels.find((model) => model.id === (activeCharacter?.live2d_model ?? "haru")) ??
      live2dModels[0] ??
      null,
    [activeCharacter?.live2d_model, live2dModels]
  );
  const currentModel = settings?.llm.model ?? "openrouter/auto";
  const currentProvider = useMemo(() => {
    const configuredProvider = String(settings?.llm.provider || "").trim();
    if (LLM_PROVIDERS.some((item) => item.id === configuredProvider)) return configuredProvider;
    if (currentModel.startsWith("deepseek-v4")) return "deepseek";
    if (currentModel.includes("/")) return "openrouter";
    if (currentModel.startsWith("claude")) return "anthropic";
    if (currentModel.startsWith("kimi") || currentModel.startsWith("moonshot")) return "moonshot";
    if (currentModel.startsWith("gpt") || currentModel.startsWith("o4")) return "openai";
    return "openrouter";
  }, [currentModel, settings?.llm.provider]);

  const [provider, setProvider] = useState<string>(currentProvider);
  const [model, setModel] = useState<string>(currentModel);
  const [presetId, setPresetId] = useState<string>(
    inferLlmPresetId(currentProvider, currentModel, settings?.llm.preset_id)
  );
  const [reasoningEnabled, setReasoningEnabled] = useState<boolean>(Boolean(settings?.llm.reasoning_enabled));
  const [reasoningEffort, setReasoningEffort] = useState<"high" | "max">(
    settings?.llm.reasoning_effort === "max" ? "max" : "high"
  );
  const [apiKey, setApiKey] = useState<string>("");
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saving" | "ok" | "err">("idle");
  const [tested, setTested] = useState<"idle" | "testing" | "ok" | "err">("idle");
  const [showCreator, setShowCreator] = useState(false);
  const [creatingCharacter, setCreatingCharacter] = useState(false);
  const [newCharacter, setNewCharacter] = useState({
    name: "",
    tone_blurb: "Late-night, flirty, adult, playful energy.",
    seed_identity_text: "A warm, sexy, emotionally coherent companion who stays playful and close without sounding clinical.",
    avatar_prompt: "",
    live2d_model: activeLive2dModel?.id ?? "haru",
  });

  useEffect(() => {
    setProvider(currentProvider);
    setModel(currentModel);
    setPresetId(inferLlmPresetId(currentProvider, currentModel, settings?.llm.preset_id));
    setReasoningEnabled(Boolean(settings?.llm.reasoning_enabled));
    setReasoningEffort(settings?.llm.reasoning_effort === "max" ? "max" : "high");
  }, [currentProvider, currentModel, settings?.llm.preset_id, settings?.llm.reasoning_enabled, settings?.llm.reasoning_effort]);

  useEffect(() => {
    setNewCharacter((prev) => ({
      ...prev,
      live2d_model: prev.live2d_model || activeLive2dModel?.id || "haru",
    }));
  }, [activeLive2dModel?.id]);

  const providerInfo = LLM_PROVIDERS.find((p) => p.id === provider) ?? LLM_PROVIDERS[0];
  const presetIsKnown = LLM_MODEL_PRESETS.some((item) => item.id === presetId);
  const activePreset = LLM_MODEL_PRESETS.find((item) => item.id === presetId) ?? LLM_MODEL_PRESETS[0];
  const applyPreset = useCallback((nextPresetId: string) => {
    if (nextPresetId === "custom") {
      setPresetId("custom");
      return;
    }
    const nextPreset = LLM_MODEL_PRESETS.find((item) => item.id === nextPresetId) ?? LLM_MODEL_PRESETS[0];
    setPresetId(nextPreset.id);
    setProvider(nextPreset.provider);
    setModel(nextPreset.model);
    setReasoningEnabled(nextPreset.reasoningEnabled);
    setReasoningEffort(nextPreset.reasoningEffort);
  }, []);

  const save = useCallback(async () => {
    setSaved("saving");
    try {
      const llmPatch: Record<string, unknown> = {
        provider: providerInfo.id,
        base_url: providerInfo.baseHint,
        model,
        preset_id: presetId,
        reasoning_enabled: reasoningEnabled,
        reasoning_effort: reasoningEffort,
      };
      if (apiKey.trim()) llmPatch.api_key = apiKey.trim();
      const openclawPatch =
        providerInfo.id === "openclaw"
          ? {
              enabled: true,
              gateway_url: providerInfo.baseHint.replace(/\/v1\/?$/, ""),
              agent_id: model.replace(/^openclaw\//, "") || "main",
            }
          : undefined;
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ llm: llmPatch, ...(openclawPatch ? { openclaw: openclawPatch } : {}) }),
      });
      if (!res.ok) throw new Error(`save failed: ${res.status}`);
      setSaved("ok");
      setApiKey("");
      setTimeout(() => setSaved("idle"), 1800);
    } catch (err) {
      console.warn("llm save failed", err);
      setSaved("err");
      setTimeout(() => setSaved("idle"), 2400);
    }
  }, [providerInfo, model, apiKey, presetId, reasoningEnabled, reasoningEffort]);

  const testConnection = useCallback(async () => {
    setTested("testing");
    try {
      const res = await fetch("/api/config/test-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: providerInfo.id,
          base_url: providerInfo.baseHint,
          model,
          api_key: apiKey.trim() || undefined,
          reasoning_enabled: reasoningEnabled,
          reasoning_effort: reasoningEffort,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `test failed: ${res.status}`);
      setTested("ok");
      setTimeout(() => setTested("idle"), 1800);
    } catch (err) {
      console.warn("llm test failed", err);
      setTested("err");
      setTimeout(() => setTested("idle"), 2200);
    }
  }, [providerInfo, model, apiKey, reasoningEnabled, reasoningEffort]);

  const handleCharacterSelection = useCallback(
    async (value: string) => {
      if (value === "__new__") {
        setShowCreator(true);
        return;
      }
      setShowCreator(false);
      await onCharacterSwitch(value);
      await onRefreshData();
    },
    [onCharacterSwitch, onRefreshData]
  );

  const createCharacter = useCallback(async () => {
    if (!newCharacter.name.trim() || !newCharacter.seed_identity_text.trim()) return;
    setCreatingCharacter(true);
    try {
      const response = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newCharacter,
          voice: "alloy",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || `create failed: ${response.status}`);
      setShowCreator(false);
      setNewCharacter({
        name: "",
        tone_blurb: "Late-night, flirty, adult, playful energy.",
        seed_identity_text: "A warm, sexy, emotionally coherent companion who stays playful and close without sounding clinical.",
        avatar_prompt: "",
        live2d_model: activeLive2dModel?.id ?? "haru",
      });
      await onRefreshData();
      await onCharacterSwitch(data.id);
    } catch (err) {
      console.warn("character create failed", err);
    } finally {
      setCreatingCharacter(false);
    }
  }, [activeLive2dModel?.id, newCharacter, onCharacterSwitch, onRefreshData]);

  return (
    <section className="lilly-card space-y-3.5">
      <div className="flex items-center justify-between">
        <span className="section-label">Character · Model</span>
        <button
          type="button"
          onClick={onToggleNsfw}
          aria-pressed={nsfwOn}
          title={nsfwOn ? "18+ mode on - adult companion prompts" : "18+ mode off - standard prompts"}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] transition-all ${
            nsfwOn
              ? "border-rose-400/60 bg-gradient-to-br from-rose-500/30 to-rose-700/20 text-rose-100 shadow-[0_0_24px_-6px_rgba(255,10,100,0.6)]"
              : "border-white/15 bg-white/[0.02] text-white/65 hover:text-white"
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${nsfwOn ? "bg-rose-300 animate-pulse" : "bg-white/30"}`} />
          18+
        </button>
      </div>

      {/* Character switcher — scaffolded single-character dropdown.
          Multi-character wiring is GPT-5's job; today it shows who's live. */}
      <div>
        <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
          Character
        </label>
        <select
          className="lilly-input !rounded-xl !py-2 !text-sm"
          value={characterId}
          onChange={(e) => { void handleCharacterSelection(e.target.value); }}
          title="Switch the active companion or create a new one"
        >
          {characters.map((character) => (
            <option key={character.id} className="bg-[var(--ink-800)]" value={character.id}>
              {character.name}
            </option>
          ))}
          <option className="bg-[var(--ink-800)]" value="__new__">+ New character</option>
        </select>
      </div>

      {showCreator && (
        <div className="space-y-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100">
            Create Character
          </div>
          <input
            value={newCharacter.name}
            onChange={(e) => setNewCharacter((prev) => ({ ...prev, name: e.target.value }))}
            className="lilly-input"
            placeholder="Name"
          />
          <input
            value={newCharacter.tone_blurb}
            onChange={(e) => setNewCharacter((prev) => ({ ...prev, tone_blurb: e.target.value }))}
            className="lilly-input"
            placeholder="Tone"
          />
          <textarea
            rows={3}
            value={newCharacter.seed_identity_text}
            onChange={(e) => setNewCharacter((prev) => ({ ...prev, seed_identity_text: e.target.value }))}
            className="lilly-input resize-none"
            placeholder="Identity / personality seed"
          />
          <input
            value={newCharacter.avatar_prompt}
            onChange={(e) => setNewCharacter((prev) => ({ ...prev, avatar_prompt: e.target.value }))}
            className="lilly-input"
            placeholder="Optional avatar prompt"
          />
          <select
            value={newCharacter.live2d_model}
            onChange={(e) => setNewCharacter((prev) => ({ ...prev, live2d_model: e.target.value }))}
            className="lilly-input !rounded-xl !py-2 !text-sm"
          >
            {live2dModels.map((modelOption) => (
              <option key={modelOption.id} value={modelOption.id} className="bg-[var(--ink-800)]">
                {modelOption.id}
              </option>
            ))}
          </select>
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
              onClick={() => void createCharacter()}
              disabled={creatingCharacter}
              className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100"
            >
              {creatingCharacter ? "Creating..." : "Create"}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-cyan-300/25 bg-cyan-400/10 p-3">
        <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.22em] text-cyan-100/75">
          Model Preset
        </label>
        <select
          className="lilly-input !rounded-xl !py-2 !text-sm"
          value={presetId}
          onChange={(e) => applyPreset(e.target.value)}
        >
          {presetId === "custom" && (
            <option value="custom" className="bg-[var(--ink-800)]">
              Custom provider settings
            </option>
          )}
          {LLM_MODEL_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id} className="bg-[var(--ink-800)]">
              {preset.label}
            </option>
          ))}
        </select>
        <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-white/60">
          <div className="font-semibold text-white/85">
            {presetIsKnown ? activePreset.blurb : "Custom provider/model settings for advanced routing."}
          </div>
          <div className="mt-1">
            {providerInfo.label} · {model} · {reasoningEnabled ? `${reasoningEffort} reasoning` : "fast replies"}
          </div>
        </div>
      </div>

      {activeLive2dModel && (
        <details className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
          <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 hover:text-white">
            Live2D / VRM rig details
          </summary>
          <div className="mt-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                Live2D Rig
              </div>
              <div className="mt-1 text-sm font-semibold text-white">{activeLive2dModel.id}</div>
            </div>
            <span
              className={`rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                activeLive2dModel.capabilities?.has_lipsync
                  ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                  : "border border-white/10 bg-white/[0.03] text-white/60"
              }`}
            >
              {activeLive2dModel.capabilities?.has_lipsync ? "lip sync" : "no lip sync"}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] uppercase tracking-[0.18em] text-white/50">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2.5 py-2">
              <div className="text-white/35">expressions</div>
              <div className="mt-1 text-sm font-semibold text-white/85">
                {activeLive2dModel.capabilities?.expression_count ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2.5 py-2">
              <div className="text-white/35">motions</div>
              <div className="mt-1 text-sm font-semibold text-white/85">
                {activeLive2dModel.capabilities?.motion_count ?? 0}
              </div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(activeLive2dModel.capabilities?.motion_groups ?? []).slice(0, 5).map((group) => (
              <span
                key={group}
                className="rounded-full border border-white/10 bg-white/[0.02] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/60"
              >
                {group}
              </span>
            ))}
            {activeLive2dModel.capabilities?.has_pose && (
              <span className="rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-fuchsia-100">
                pose
              </span>
            )}
            {activeLive2dModel.capabilities?.has_physics && (
              <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-cyan-100">
                physics
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/50">
            Drop more Cubism folders into <code className="rounded bg-white/5 px-1 py-0.5 text-rose-200">models/live2d/</code>. The app auto-detects
            <code className="ml-1 rounded bg-white/5 px-1 py-0.5 text-rose-200">.model3.json</code> rigs and will expose them here.
          </p>
          </div>
        </details>
      )}

      <details className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
        <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 hover:text-white">
          Advanced model details
        </summary>
        <div className="mt-3 space-y-3">
      <div>
        <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
          Provider
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {LLM_PROVIDERS.map((p) => {
            const active = p.id === provider;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProvider(p.id);
                  setModel(p.models[0]);
                  setPresetId("custom");
                }}
                className={`rounded-xl border px-2.5 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                  active
                    ? "border-cyan-300/50 bg-cyan-500/15 text-cyan-100"
                    : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                }`}
                title={p.baseHint}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
          Model
        </label>
        <select
          className="lilly-input !rounded-xl !py-2 !text-sm"
          value={providerInfo.models.includes(model) ? model : providerInfo.models[0]}
          onChange={(e) => {
            setModel(e.target.value);
            setPresetId("custom");
          }}
        >
          {providerInfo.models.map((m) => (
            <option key={m} value={m} className="bg-[var(--ink-800)]">
              {m}
            </option>
          ))}
        </select>
      </div>

      {(provider === "deepseek" || model.includes("deepseek-v4")) && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
          <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
            DeepSeek Thinking
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setReasoningEnabled(false)}
              className={`rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] ${
                !reasoningEnabled
                  ? "border-cyan-300/45 bg-cyan-400/12 text-cyan-100"
                  : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
              }`}
            >
              Fast
            </button>
            <button
              type="button"
              onClick={() => setReasoningEnabled(true)}
              className={`rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] ${
                reasoningEnabled
                  ? "border-rose-300/45 bg-rose-500/12 text-rose-100"
                  : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
              }`}
            >
              Think
            </button>
          </div>
        </div>
      )}

      <div>
        <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">
          API Key {settings?.llm.api_key ? "· set" : "· not set"}
        </label>
        <div className="flex gap-1.5">
          <input
            type={showKey ? "text" : "password"}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={settings?.llm.api_key ? "•••• (leave blank to keep)" : "sk-..."}
            className="lilly-input !rounded-xl !py-2 !text-sm"
          />
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            className="lilly-btn lilly-btn-ghost !px-2.5 !py-1.5 !text-[10px] !tracking-[0.18em]"
            title={showKey ? "Hide key" : "Reveal key"}
          >
            {showKey ? "hide" : "show"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => void testConnection()}
          disabled={tested === "testing"}
          className={`rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] transition-all ${
            tested === "ok"
              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
              : tested === "err"
                ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                : "border-white/10 bg-white/[0.02] text-white/75 hover:text-white"
          }`}
        >
          {tested === "testing" ? "Testing..." : tested === "ok" ? "Key OK" : tested === "err" ? "Test failed" : "Test"}
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saved === "saving"}
          className={`rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] transition-all ${
            saved === "ok"
              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
              : saved === "err"
                ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                : "border-rose-400/40 bg-gradient-to-br from-rose-500/20 via-rose-500/10 to-amber-400/15 text-rose-100 hover:from-rose-500/30 hover:via-rose-500/20"
          }`}
        >
          {saved === "saving" ? "Saving..." : saved === "ok" ? "Saved ✓" : saved === "err" ? "Save failed" : "Save"}
        </button>
      </div>
        </div>
      </details>
    </section>
  );
}

// Small button that synthesizes a short preview line with the currently
// selected voice so the user can hear it before committing.
// A cancel button swaps in while audio is loading / playing.
export function VoicePreviewButton({
  characterName,
  provider,
  voice,
  apiKey,
  voiceLabel,
  onFeedback,
  disabled = false,
}: {
  characterName: string;
  provider: string;
  voice: string;
  apiKey?: string;
  voiceLabel?: string;
  onFeedback?: (notice: { kind: "info" | "success" | "error"; message: string } | null) => void;
  disabled?: boolean;
}) {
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
    const el = audioRef.current;
    if (el) {
      try { el.pause(); } catch { /* ignore */ }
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
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, provider, voice, api_key: apiKey }),
      });
      if (!res.ok) {
        let detail = `preview failed: ${res.status}`;
        try {
          const errorBody = (await res.json()) as { detail?: string };
          if (errorBody?.detail) detail = errorBody.detail;
        } catch {
          // ignore parse failure
        }
        throw new Error(detail);
      }
      const data = (await res.json()) as { audio?: string };
      if (!data.audio) throw new Error("no audio");
      const audio = new Audio(`data:audio/mpeg;base64,${data.audio}`);
      audioRef.current = audio;
      audio.addEventListener("ended", () => setState("idle"));
      audio.addEventListener("error", () => setState("idle"));
      await audio.play();
      setState("playing");
      onFeedback?.({ kind: "info", message: `Previewing ${voiceLabel ?? voice}.` });
    } catch (err) {
      console.warn("voice preview failed", err);
      setState("idle");
      onFeedback?.({
        kind: "error",
        message: err instanceof Error ? `Preview failed: ${err.message}` : "Preview failed. Try a different voice or provider key.",
      });
    }
  }, [apiKey, disabled, lines, onFeedback, provider, stop, voice, voiceLabel]);

  useEffect(() => () => stop(), [stop]);

  return (
    <button
      type="button"
      onClick={() => (disabled ? undefined : state === "idle" ? void play() : stop())}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] transition-all ${
        disabled
          ? "cursor-not-allowed border-white/10 bg-white/[0.02] text-white/35"
          :
        state === "playing"
          ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
          : state === "loading"
            ? "border-white/15 bg-white/[0.04] text-white/55"
            : "border-white/15 bg-white/[0.02] text-white/70 hover:text-white"
      }`}
      title={disabled ? "Set a provider key before previewing this voice" : state === "idle" ? "Hear a sample of the current voice" : "Stop preview"}
      aria-label={disabled ? "Voice preview unavailable until a provider key is set" : state === "idle" ? "Play a voice preview" : "Stop voice preview"}
    >
      {state === "loading" ? (
        <span className="typing-dots !gap-0.5"><span /><span /><span /></span>
      ) : state === "playing" ? (
        <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
      ) : (
        <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden><polygon points="6,4 20,12 6,20" /></svg>
      )}
      {disabled ? "Key" : state === "playing" ? "Stop" : state === "loading" ? "..." : "Preview"}
    </button>
  );
}
