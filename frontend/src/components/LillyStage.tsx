import { memo, Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import type { AudioLevels } from "../hooks/useAudioAnalyser";
import type { AvatarAsset, CharacterState, ModelInfo } from "../types";
import { AmbientParticles } from "./AmbientParticles";
import { MoodRing } from "./MoodRing";
import { PORTRAIT_EXPRESSION_ALIASES, PORTRAIT_EXPRESSION_FALLBACKS } from "../data/lookData";

const Live2DCanvas = lazy(() => import("./Live2DCanvas").then((m) => ({ default: m.Live2DCanvas })));
const VRMCanvas = lazy(() => import("./VRMCanvas").then((m) => ({ default: m.VRMCanvas })));

type StageStyle = "portrait" | "live2d" | "vrm";

interface Props {
  asset: AvatarAsset | null;
  assets: AvatarAsset[];
  characterName: string;
  currentExpression: string;
  forceTalkingVariant?: boolean;
  selectedModel: ModelInfo | null;
  live2dModels: ModelInfo[];
  vrmModel: ModelInfo | null;
  speaking: boolean;
  pendingSpeech?: boolean;
  userTyping: boolean;
  listening: boolean;
  state: CharacterState | null;
  getAudioLevels: () => AudioLevels;
  getPendingSpeechLevel?: () => number;
  stageZoom: number;
  stageFraming: "full" | "half";
  stageBackground: string;
  stagePreset: string;
  stageStyle: StageStyle | string;
  onResolvedPortraitExpressionChange?: (expression: string | null) => void;
  onStageZoomChange: (zoom: number) => void;
  onStageFramingChange: (framing: "full" | "half") => void;
  onStageBackgroundChange: (background: string) => void;
  onStagePresetChange: (preset: string) => void;
  onStageStyleChange: (style: StageStyle) => void;
  onLive2DModelChange: (modelId: string) => Promise<void> | void;
  onOpenLookStudio?: () => void;
  /** Open the chat image creator (used by the empty-stage CTA). */
  onCreateLook?: () => void;
  /**
   * "panel" (default) — the classic 3-zone stage card with header + toolbar.
   * "presence" — full-bleed visual-novel backdrop: no chrome, no rounded
   * frame; the avatar fills the container while the presence dialogue, dock
   * and history drawer float on top of it.
   */
  variant?: "panel" | "presence";
  /** Whether presence mode is currently active (for the toggle's aria state). */
  presenceActive?: boolean;
  /** Renders a PRESENCE toggle next to the Portrait/Live2D buttons (panel variant). */
  onEnterPresence?: () => void;
}

const STAGE_STYLES: { id: StageStyle; label: string; hint: string }[] = [
  { id: "portrait", label: "Portrait", hint: "Generated look" },
  { id: "live2d", label: "Live2D", hint: "2D rig" },
];

const STAGE_PRESETS = [
  { id: "default", label: "Default" },
  { id: "close", label: "Closeup" },
  { id: "soft_portrait", label: "Soft" },
  { id: "playful", label: "Playful" },
];

const BG_OPTIONS = [
  { name: "Ink", value: "transparent" },
  { name: "Warm Sunset", value: "linear-gradient(180deg,#1b0f1c,#2d1624 45%,#3a1a22)" },
  { name: "Cyan Mist", value: "linear-gradient(180deg,#0c1b28,#132034 50%,#182a40)" },
  { name: "Rose Gold", value: "linear-gradient(180deg,#1a1016,#2e1a23 45%,#4a2234)" },
  { name: "Lilac Dream", value: "linear-gradient(180deg,#140c24,#1f1234 55%,#2a1942)" },
  { name: "Forest Night", value: "linear-gradient(180deg,#0e1a12,#14281a 55%,#1a3422)" },
];

const PORTRAIT_TYPING_EXPRESSIONS: Record<string, string> = {
  neutral: "curious",
  soft_smile: "curious",
  happy: "soft_smile",
  laugh: "happy",
  playful: "playful",
  teasing: "teasing",
  smirk: "smirk",
  blush: "blush",
  flirty: "flirty",
  sultry: "sultry",
  dreamy: "dreamy",
  shy: "shy",
  wink: "playful",
  surprised: "curious",
  excited: "curious",
  curious: "curious",
  thinking: "thinking",
  focused: "focused",
  serious: "focused",
  tender: "tender",
  reassuring: "reassuring",
  proud: "proud",
  mischievous: "mischievous",
  sleepy: "dreamy",
  pouting: "pouting",
  concerned: "concerned",
  longing: "longing",
  skeptical: "skeptical",
  relieved: "soft_smile",
  talking: "curious",
};

function normalizePortraitExpression(expression: string): string {
  const normalized = expression.trim().toLowerCase().replace(/-/g, "_").replace(/\s+/g, "_");
  return PORTRAIT_EXPRESSION_ALIASES[normalized] ?? "neutral";
}

function resolveTypingPortraitExpression(expressionKey: string): string {
  return PORTRAIT_TYPING_EXPRESSIONS[expressionKey] ?? expressionKey;
}

function isRenderableAsset(asset: AvatarAsset | null | undefined): asset is AvatarAsset {
  return asset != null && asset.image_usable !== false;
}

function formatLive2DRigLabel(model: ModelInfo): string {
  if (model.display_name) {
    const capabilities = model.capabilities;
    const details = [
      capabilities?.has_lipsync ? "lip sync" : null,
      capabilities?.motion_count ? `${capabilities.motion_count} motions` : null,
      capabilities?.expression_count ? `${capabilities.expression_count} expressions` : null,
    ].filter(Boolean);
    return details.length ? `${model.display_name} - ${details.join(", ")}` : model.display_name;
  }
  const trimmed = model.id
    .replace(/^eikanya_/i, "")
    .replace(/^galgame_live2d_/i, "")
    .replace(/^live2d_/i, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const name = trimmed
    ? trimmed.replace(/\b\w/g, (char) => char.toUpperCase())
    : model.model_file.replace(/\.model3\.json$/i, "");
  const capabilities = model.capabilities;
  const details = [
    capabilities?.has_lipsync ? "lip sync" : null,
    capabilities?.motion_count ? `${capabilities.motion_count} motions` : null,
    capabilities?.expression_count ? `${capabilities.expression_count} expressions` : null,
  ].filter(Boolean);
  return details.length ? `${name} - ${details.join(", ")}` : name;
}

function resolveVariantAssetId(
  variants: Record<string, string> | undefined,
  expressionKey: string,
): string | null {
  if (!variants) return null;
  const fallbackKeys = [expressionKey, ...(PORTRAIT_EXPRESSION_FALLBACKS[expressionKey] ?? []), "neutral"];
  for (const key of fallbackKeys) {
    const assetId = variants[key];
    if (assetId) return assetId;
  }
  return null;
}

const MOOD_TAGLINE: Record<string, string> = {
  neutral: "Warm, present, here for you.",
  happy: "All smiles — tell her something good.",
  playful: "In a teasing mood. Try her.",
  soft: "Gentle energy. Slow and close.",
  teasing: "Little sparkle in her eye.",
  warm: "Open, melty, affectionate.",
  focused: "Locked in with you.",
  tender: "Protective. Close to the heart.",
  sad: "Down, but still here.",
};

// Mood-reactive ambient blobs — primary/secondary/accent colors per mood.
// Keeps a consistent dark palette while letting the stage breathe with Lilly.
const MOOD_BLOBS: Record<string, { primary: string; secondary: string; accent: string }> = {
  neutral:  { primary: "rgba(255,94,143,0.22)", secondary: "rgba(56,212,239,0.14)",  accent: "rgba(255,176,76,0.14)" },
  happy:    { primary: "rgba(255,176,76,0.28)", secondary: "rgba(255,94,143,0.20)",  accent: "rgba(255,210,120,0.18)" },
  playful:  { primary: "rgba(255,94,143,0.30)", secondary: "rgba(178,139,255,0.22)", accent: "rgba(255,176,76,0.16)" },
  soft:     { primary: "rgba(178,139,255,0.22)", secondary: "rgba(56,212,239,0.14)", accent: "rgba(255,94,143,0.16)" },
  teasing:  { primary: "rgba(255,94,143,0.30)", secondary: "rgba(255,176,76,0.20)",  accent: "rgba(178,139,255,0.18)" },
  warm:     { primary: "rgba(255,130,95,0.28)", secondary: "rgba(255,94,143,0.22)",  accent: "rgba(255,176,76,0.20)" },
  focused:  { primary: "rgba(56,212,239,0.22)", secondary: "rgba(178,139,255,0.18)", accent: "rgba(255,255,255,0.08)" },
  tender:   { primary: "rgba(255,140,175,0.24)", secondary: "rgba(178,139,255,0.20)", accent: "rgba(255,94,143,0.14)" },
  sad:      { primary: "rgba(120,140,200,0.20)", secondary: "rgba(56,212,239,0.16)",  accent: "rgba(178,139,255,0.14)" },
};

export function moodBlobColor(mood: string, slot: "primary" | "secondary" | "accent"): string {
  return (MOOD_BLOBS[mood] ?? MOOD_BLOBS.neutral)[slot];
}

/**
 * The Stage — a large, cinematic window showing the avatar.
 * Supports Live2D, VRM 3D, and static portrait modes with a mood-aura
 * ring, floating stage controls, and an ambient background.
 */
export const LillyStage = memo(function LillyStage({
  asset,
  assets,
  characterName,
  currentExpression,
  forceTalkingVariant = false,
  selectedModel,
  live2dModels,
  vrmModel,
  speaking,
  pendingSpeech = false,
  userTyping,
  listening,
  state,
  getAudioLevels,
  getPendingSpeechLevel,
  stageZoom,
  stageFraming,
  stageBackground,
  stagePreset,
  stageStyle,
  onResolvedPortraitExpressionChange,
  onStageZoomChange,
  onStageFramingChange,
  onStageBackgroundChange,
  onStagePresetChange,
  onStageStyleChange,
  onLive2DModelChange,
  onOpenLookStudio,
  onCreateLook,
  variant = "panel",
  presenceActive = false,
  onEnterPresence,
}: Props) {
  const presence = variant === "presence";
  const [rigSaving, setRigSaving] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [stageIdle, setStageIdle] = useState(false);
  const [portraitAudioState, setPortraitAudioState] = useState({ mouthOpen: 0, volume: 0 });
  const [portraitTalkHoldUntilMs, setPortraitTalkHoldUntilMs] = useState(0);
  const [portraitTalkHoldActive, setPortraitTalkHoldActive] = useState(false);
  const voicePresence = speaking || pendingSpeech || Boolean(forceTalkingVariant);

  // Declare stage "idle" after ~28s of no activity (speaking, listening, typing).
  // This drops the aurora ring into a calmer, slower state so the UI feels like it's resting.
  useEffect(() => {
    const reset = window.setTimeout(() => setStageIdle(false), 0);
    if (voicePresence || listening || userTyping) {
      return () => window.clearTimeout(reset);
    }
    const t = window.setTimeout(() => setStageIdle(true), 28000);
    return () => {
      window.clearTimeout(reset);
      window.clearTimeout(t);
    };
  }, [voicePresence, listening, userTyping]);

  const hasLive2D = Boolean(selectedModel?.path);
  const hasVRM = Boolean(vrmModel?.path);

  const effectiveStyle = useMemo<StageStyle>(() => {
    if (stageStyle === "live2d" && !hasLive2D) return "portrait";
    if (stageStyle === "vrm" && !hasVRM) return hasLive2D ? "live2d" : "portrait";
    return stageStyle as StageStyle;
  }, [stageStyle, hasLive2D, hasVRM]);
  const selectedLive2DModelId = selectedModel?.type === "live2d" ? selectedModel.id : live2dModels[0]?.id ?? "";
  const handleLive2DRigChange = useCallback(
    async (modelId: string) => {
      if (!modelId || modelId === selectedLive2DModelId) return;
      setRigSaving(true);
      try {
        onStageFramingChange("full");
        onStageZoomChange(1);
        await onLive2DModelChange(modelId);
      } finally {
        setRigSaving(false);
      }
    },
    [onLive2DModelChange, onStageFramingChange, onStageZoomChange, selectedLive2DModelId]
  );

  useEffect(() => {
    if (effectiveStyle !== "portrait") {
      const timer = window.setTimeout(() => {
        setPortraitAudioState({ mouthOpen: 0, volume: 0 });
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (!voicePresence) {
      const timer = window.setTimeout(() => {
        setPortraitAudioState({ mouthOpen: 0, volume: 0 });
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setInterval(() => {
      const levels = getAudioLevels();
      const pendingLevel = getPendingSpeechLevel?.() ?? 0;
      const mouthOpen = Math.max(levels.mouthOpen ?? 0, pendingLevel);
      setPortraitAudioState({
        mouthOpen,
        volume: levels.volume ?? 0,
      });
      if (mouthOpen > 0.1) {
        setPortraitTalkHoldUntilMs(Date.now() + 220);
        setPortraitTalkHoldActive(true);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [effectiveStyle, getAudioLevels, getPendingSpeechLevel, voicePresence]);

  useEffect(() => {
    if (!voicePresence || portraitTalkHoldUntilMs <= Date.now()) {
      const timeout = window.setTimeout(() => setPortraitTalkHoldActive(false), 0);
      return () => window.clearTimeout(timeout);
    }
    const timeout = window.setTimeout(() => {
      setPortraitTalkHoldActive(false);
    }, Math.max(0, portraitTalkHoldUntilMs - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [portraitTalkHoldUntilMs, voicePresence]);

  const assetById = useMemo(
    () => new Map(assets.map((item) => [item.id, item])),
    [assets]
  );
  const fallbackPortraitAsset = useMemo(
    () =>
      assets.find((item) => !item.expression_variant_of && item.image_usable !== false) ??
      assets.find((item) => item.image_usable !== false) ??
      null,
    [assets]
  );
  const portraitBaseAsset = useMemo(() => {
    const preferredAsset = isRenderableAsset(asset) ? asset : fallbackPortraitAsset;
    if (!preferredAsset) return null;
    if (preferredAsset.expression_variant_of) {
      const parentAsset = assetById.get(preferredAsset.expression_variant_of);
      return isRenderableAsset(parentAsset) ? parentAsset : preferredAsset;
    }
    return preferredAsset;
  }, [asset, assetById, fallbackPortraitAsset]);
  const portraitExpressionKey = useMemo(
    () => normalizePortraitExpression(currentExpression),
    [currentExpression]
  );
  const portraitDisplayExpressionKey = useMemo(() => {
    if (!userTyping || voicePresence || listening) return portraitExpressionKey;
    return resolveTypingPortraitExpression(portraitExpressionKey);
  }, [listening, portraitExpressionKey, userTyping, voicePresence]);
  const portraitDisplayAsset = useMemo(() => {
    if (!portraitBaseAsset) return null;
    const expressionVariants = portraitBaseAsset.expression_variants ?? {};
    const talkVariants = portraitBaseAsset.talk_variants ?? {};
    const mouthOpen = portraitAudioState.mouthOpen;
    const useTalkingVariant =
      forceTalkingVariant || (voicePresence && (mouthOpen > 0.1 || portraitTalkHoldActive));
    if (useTalkingVariant) {
      const talkId =
        resolveVariantAssetId(talkVariants, portraitDisplayExpressionKey) ??
        talkVariants.talking ??
        talkVariants.neutral;
      const talkingVariant = talkId ? assetById.get(talkId) : null;
      if (isRenderableAsset(talkingVariant)) {
        return talkingVariant;
      }
    }
    const expressionId = resolveVariantAssetId(expressionVariants, portraitDisplayExpressionKey);
    const expressionVariant = expressionId ? assetById.get(expressionId) : null;
    if (isRenderableAsset(expressionVariant)) {
      return expressionVariant;
    }
    return portraitBaseAsset;
  }, [assetById, forceTalkingVariant, portraitAudioState.mouthOpen, portraitBaseAsset, portraitDisplayExpressionKey, portraitTalkHoldActive, voicePresence]);
  const portraitTargetUrl = portraitDisplayAsset?.local_url ?? null;
  const [displayPortraitUrl, setDisplayPortraitUrl] = useState<string | null>(portraitTargetUrl);
  const [portraitSwapPending, setPortraitSwapPending] = useState(false);

  const portraitVariantUrls = useMemo(() => {
    if (!portraitBaseAsset) return [];
    const ids = new Set<string>([
      ...Object.values(portraitBaseAsset.expression_variants ?? {}),
      ...Object.values(portraitBaseAsset.talk_variants ?? {}),
    ]);
    return Array.from(ids)
      .map((id) => assetById.get(id)?.local_url)
      .filter((url): url is string => Boolean(url));
  }, [assetById, portraitBaseAsset]);

  useEffect(() => {
    if (effectiveStyle !== "portrait") return undefined;
    portraitVariantUrls.forEach((url) => {
      const image = new Image();
      image.decoding = "async";
      image.src = url;
    });
    return undefined;
  }, [effectiveStyle, portraitVariantUrls]);

  useEffect(() => {
    if (!portraitTargetUrl) {
      setDisplayPortraitUrl(null);
      setPortraitSwapPending(false);
      return undefined;
    }
    if (displayPortraitUrl === portraitTargetUrl) {
      setPortraitSwapPending(false);
      return undefined;
    }
    let cancelled = false;
    setPortraitSwapPending(true);
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (cancelled) return;
      setDisplayPortraitUrl(portraitTargetUrl);
      setPortraitSwapPending(false);
    };
    image.onerror = () => {
      if (cancelled) return;
      setDisplayPortraitUrl(portraitTargetUrl);
      setPortraitSwapPending(false);
    };
    image.src = portraitTargetUrl;
    return () => {
      cancelled = true;
    };
  }, [displayPortraitUrl, portraitTargetUrl]);

  const resolvedPortraitExpression = useMemo(() => {
    if (effectiveStyle !== "portrait") return null;
    return portraitDisplayAsset?.expression_key ?? portraitDisplayExpressionKey;
  }, [effectiveStyle, portraitDisplayAsset?.expression_key, portraitDisplayExpressionKey]);

  const stageExpressionLabel = effectiveStyle === "portrait"
    ? portraitDisplayExpressionKey
    : currentExpression;
  useEffect(() => {
    onResolvedPortraitExpressionChange?.(resolvedPortraitExpression);
  }, [onResolvedPortraitExpressionChange, resolvedPortraitExpression]);

  const assetScale = Math.max(0.78, Math.min(1.5, stageZoom));
  const stageBg = stageBackground === "transparent" ? undefined : stageBackground;
  const mood = state?.mood ?? "neutral";
  const tagline = MOOD_TAGLINE[mood] ?? MOOD_TAGLINE.neutral;

  const statusLabel = speaking
    ? "voice active"
    : pendingSpeech
      ? "voice queued"
    : listening
      ? "listening"
      : userTyping
        ? "reading you"
        : "ready";

  const adjustZoom = useCallback(
    (delta: number) => {
      const next = Math.max(0.5, Math.min(2, Math.round((stageZoom + delta) * 100) / 100));
      onStageZoomChange(next);
    },
    [stageZoom, onStageZoomChange]
  );
  const handleOpenLookStudio = useCallback(() => {
    onOpenLookStudio?.();
  }, [onOpenLookStudio]);

  return (
    <section
      className={
        presence
          ? "relative flex h-full min-h-0 flex-col overflow-hidden bg-[linear-gradient(180deg,rgba(16,11,24,0.92),rgba(8,8,15,0.98))] animate-fade-in"
          : "relative flex h-full min-h-[520px] flex-col overflow-hidden rounded-[32px] border border-[color:var(--lilac-400)]/18 bg-[linear-gradient(180deg,rgba(20,14,30,0.85),rgba(10,10,18,0.95))] shadow-[0_44px_130px_-32px_rgba(0,0,0,0.92),0_0_64px_-18px_rgba(178,139,255,0.35)] animate-fade-in"
      }
    >
      {/* Ambient backdrop — colors respond to current mood */}
      <div className="pointer-events-none absolute inset-0">
        <div className="aurora absolute inset-0 animate-aurora opacity-[0.26]" />
        <div
          className="absolute -left-12 top-14 h-72 w-72 rounded-full blur-3xl transition-colors duration-[1600ms]"
          style={{ background: moodBlobColor(mood, "primary") }}
        />
        <div
          className="absolute -right-8 bottom-0 h-80 w-80 rounded-full blur-3xl transition-colors duration-[1600ms]"
          style={{ background: moodBlobColor(mood, "secondary") }}
        />
        <div
          className="absolute left-1/3 -bottom-16 h-60 w-60 rounded-full blur-3xl transition-colors duration-[1600ms]"
          style={{ background: moodBlobColor(mood, "accent") }}
        />
        {/* Soft vignette for depth so the avatar reads as lit from within the scene */}
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_18%,transparent_42%,rgba(0,0,0,0.45)_100%)]" />
      </div>

      <div className="relative flex flex-1 flex-col">
        {/* Stage header — the character's NAME lives here, over her portrait
            (the global top bar is now just the app brand). Expression + presence
            sit beside it; the long tagline is kept to the library/rail.
            Hidden entirely in presence variant — the dialogue's name plate and
            the floating dock carry that job there. */}
        {!presence && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 md:px-5 md:pt-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="truncate text-[21px] font-semibold text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)]"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              {characterName}
            </span>
            <span className="shrink-0 lilly-pill !py-0.5 !px-2 !text-[9px] !tracking-[0.18em] !text-rose-200 !border-rose-300/40 !bg-rose-500/15">
              {stageExpressionLabel}
            </span>
            <span className="hidden truncate text-[11px] italic text-white/40 lg:inline">{tagline}</span>
          </div>

          <div className="shrink-0 flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                voicePresence
                  ? "bg-emerald-400 shadow-[0_0_0_5px_rgba(52,211,153,0.18)]"
                  : listening
                    ? "bg-rose-400 animate-pulse"
                    : userTyping
                      ? "bg-cyan-300 animate-pulse"
                      : stageIdle
                        ? "bg-violet-300/70 animate-breathe"
                        : "bg-white/30"
              }`}
            />
            {stageIdle && !voicePresence && !listening && !userTyping ? "resting" : statusLabel}
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2">
            <div className="shrink-0 flex rounded-full border border-white/10 bg-white/[0.03] p-0.5">
              {STAGE_STYLES.map((style) => {
                const enabled = style.id === "portrait" || (style.id === "live2d" && hasLive2D) || (style.id === "vrm" && hasVRM);
                const active = effectiveStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => {
                      if (!enabled) return;
                      setShowControls(false);
                      onStageStyleChange(style.id);
                    }}
                    disabled={!enabled}
                    className={`min-h-6 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                      active
                        ? "bg-gradient-to-br from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.7)]"
                        : enabled
                          ? "text-white/70 hover:bg-white/5 hover:text-white"
                          : "cursor-not-allowed text-white/25"
                    }`}
                    title={enabled ? style.hint : `${style.label} unavailable · drop files into models/${style.id === "vrm" ? "vrm" : "live2d"}/`}
                    aria-label={`Switch stage renderer to ${style.label}`}
                  >
                    {style.label === "VRM 3D" ? "VRM" : style.label}
                  </button>
                );
              })}
              {onEnterPresence && (
                <>
                  <span className="mx-0.5 my-auto h-3.5 w-px bg-white/12" aria-hidden />
                  <button
                    type="button"
                    onClick={onEnterPresence}
                    className="min-h-6 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition-all hover:bg-white/5 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                    title={`Presence mode — ${characterName} fills the screen, her words float over her (visual-novel layout)`}
                    aria-label="Enter presence mode"
                    aria-pressed={presenceActive}
                  >
                    Presence
                  </button>
                </>
              )}
            </div>
            {effectiveStyle === "live2d" && live2dModels.length > 0 && (
              <label className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-rose-300/35 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-100 sm:max-w-[260px]">
                <span className="shrink-0 text-rose-100/70">Rig</span>
                <select
                  value={selectedLive2DModelId}
                  disabled={rigSaving}
                  onChange={(event) => void handleLive2DRigChange(event.target.value)}
                  className="min-h-6 min-w-0 flex-1 truncate rounded-full bg-transparent py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white outline-none disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-rose-300/60 [&_option]:bg-[var(--ink-800)]"
                  title="Change Live2D rig"
                  aria-label="Change Live2D rig"
                >
                  {live2dModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {formatLive2DRigLabel(model)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>
        )}

        {/* Stage canvas — portrait-friendly on desktop, compact+wide on mobile so
            the avatar is visible but the chat below stays dominant. In presence
            variant it is the entire frame: full-bleed, no border, no margins. */}
        <div
          className={
            presence
              ? "group/stage relative min-h-0 flex-1 overflow-hidden"
              : `group/stage relative mx-3 mt-3 h-[280px] overflow-hidden rounded-[22px] border bg-[rgba(6,8,14,0.65)] shadow-inner transition-[box-shadow,border-color] duration-500 sm:h-[340px] md:mx-auto md:mb-4 md:mt-4 md:h-auto md:min-h-0 md:w-full md:max-w-[560px] md:flex-1 md:rounded-[26px] lg:max-w-[600px] xl:max-w-[640px] ${
                  voicePresence
                    ? "border-rose-300/40 shadow-[0_0_60px_-12px_rgba(255,94,143,0.55),inset_0_0_0_1px_rgba(255,94,143,0.18)]"
                    : listening
                      ? "border-cyan-300/35 shadow-[0_0_52px_-14px_rgba(56,212,239,0.45)]"
                      : "border-white/[0.06]"
                }`
          }
        >
          <div
            className="absolute inset-0"
            style={{ background: stageBg }}
            aria-hidden
          />
          {/* Speaking "breath": a soft rose glow rising from the base while the
              character talks, so the stage feels alive and tied to her voice. */}
          {voicePresence && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1/3 animate-pulse bg-[linear-gradient(0deg,rgba(255,94,143,0.22),transparent)]"
              aria-hidden
            />
          )}
          {onOpenLookStudio && !presence && (
            <button
              type="button"
              onPointerDown={handleOpenLookStudio}
              onClick={handleOpenLookStudio}
              className="absolute right-3 top-3 z-20 hidden items-center gap-1.5 rounded-full border border-rose-300/45 bg-[rgba(6,8,14,0.7)] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 opacity-0 backdrop-blur transition focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 md:inline-flex md:group-hover/stage:opacity-100 md:group-focus-within/stage:opacity-100"
              title="Open Look Studio"
              aria-label="Open Look Studio"
            >
              <span aria-hidden>✿</span>
              Look Studio
            </button>
          )}

          {/* Subtle soft floor */}
          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-[rgba(0,0,0,0.5)] via-transparent to-transparent" />

          <MoodRing
            mood={mood}
            affection={state?.affection ?? 0.15}
            trust={state?.trust ?? 0.12}
            energy={state?.energy ?? 0.5}
            speaking={voicePresence}
            listening={listening}
            userTyping={userTyping}
            idle={stageIdle}
          />
          <AmbientParticles mood={mood} speaking={voicePresence} />

          {/* The avatar itself */}
          <div className="relative h-full w-full">
            {effectiveStyle === "live2d" && selectedModel?.type === "live2d" ? (
              <Suspense fallback={<StageLoader label="Loading Live2D..." />}>
                <Live2DCanvas
                  modelPath={selectedModel.path}
                  expression={currentExpression}
                  speaking={voicePresence}
                  userTyping={userTyping}
                  background={stageBackground}
                  zoom={stageZoom}
                  framing={presence ? "full" : stageFraming}
                  onZoomChange={onStageZoomChange}
                  onBackgroundChange={onStageBackgroundChange}
                  onFramingChange={onStageFramingChange}
                  stagePreset={stagePreset}
                  onStagePresetChange={onStagePresetChange}
                  getAudioLevels={getAudioLevels}
                  getPendingSpeechLevel={getPendingSpeechLevel}
                  modelMapping={selectedModel.mapping ?? null}
                />
              </Suspense>
            ) : effectiveStyle === "vrm" && vrmModel?.path ? (
              <Suspense fallback={<StageLoader label="Loading VRM..." />}>
                <VRMCanvas
                  modelPath={vrmModel.path}
                  expression={currentExpression}
                  speaking={voicePresence}
                  userTyping={userTyping}
                  zoom={stageZoom}
                  framing={presence ? "full" : stageFraming}
                  background={stageBg}
                  getAudioLevels={getAudioLevels}
                />
              </Suspense>
            ) : portraitDisplayAsset ? (
              <div className={`relative flex h-full justify-center ${presence || stageFraming === "full" ? "items-end" : "items-center"}`}>
                {/* Presence: full-bleed VN framing — the portrait fills the viewport
                    height bottom-anchored; sides crop tastefully on narrow screens.
                    Panel: classic contained fit with the user's zoom applied. */}
                <img
                  src={displayPortraitUrl ?? portraitDisplayAsset.local_url}
                  alt={characterName}
                  className={`select-none object-contain transition-[opacity,transform,filter] duration-500 ${
                    presence
                      ? "h-full max-w-none drop-shadow-[0_40px_90px_rgba(0,0,0,0.75)]"
                      : "max-h-[94%] max-w-[94%] drop-shadow-[0_30px_60px_rgba(0,0,0,0.6)]"
                  } ${portraitSwapPending ? "opacity-[0.92] saturate-95" : "opacity-100 saturate-100"}`}
                  style={
                    presence
                      ? {
                          transform: `scaleY(${1 + portraitAudioState.mouthOpen * 0.025})`,
                          transformOrigin: "bottom center",
                        }
                      : {
                          transform: `scale(${assetScale}) scaleY(${1 + portraitAudioState.mouthOpen * 0.025})`,
                          transformOrigin: stageFraming === "full" ? "bottom center" : "center",
                        }
                  }
                  draggable={false}
                />
              </div>
            ) : (
              <div className="grid h-full w-full place-items-center px-8 text-center">
                <div>
                  <div className="section-label text-white/45">No look yet</div>
                  <p className="mt-2.5 max-w-sm text-base text-white/80">
                    Give {characterName} a face — describe a look and generate it right from chat. It appears here.
                  </p>
                  {onCreateLook && (
                    <button
                      type="button"
                      onClick={onCreateLook}
                      className="lilly-btn lilly-btn-primary mt-4"
                      style={{ background: "linear-gradient(135deg, var(--lilac-400), var(--rose-400))" }}
                    >
                      ✨ Create her first look
                    </button>
                  )}
                  <p className="mt-3 max-w-sm text-[11px] leading-relaxed text-white/40">
                    Or type <span className="text-white/60">/render …</span> in chat, or drop a Live2D rig into <code className="rounded-md bg-white/5 px-1.5 py-0.5 text-white/75">models/live2d/</code>.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Single consolidated bottom toolbar — preset chip · framing · zoom · background popover.
              Hidden in presence variant: the floating dock + dialogue own the screen there. */}
          {!presence && (
          <>
          <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 rounded-full border border-white/12 bg-[var(--ink-800)]/85 px-1 py-0.5 text-[10px] backdrop-blur">
              {STAGE_PRESETS.map((preset) => {
                const active = stagePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setShowControls(false);
                      onStagePresetChange(preset.id);
                    }}
                    className={`min-h-6 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                      active
                        ? "bg-gradient-to-r from-rose-500/85 to-amber-400/85 text-white shadow-[0_4px_14px_-4px_rgba(255,94,143,0.6)]"
                        : "text-white/60 hover:text-white"
                    }`}
                    aria-pressed={active}
                    aria-label={`Use ${preset.label} stage preset`}
                    title={`Stage preset: ${preset.label}`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShowControls(false);
                  onStageFramingChange(stageFraming === "full" ? "half" : "full");
                }}
                className="rounded-full border border-white/12 bg-[var(--ink-800)]/85 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75 backdrop-blur transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                title={`Switch to ${stageFraming === "full" ? "half" : "full"} body framing`}
              >
                {stageFraming === "half" ? "Half" : "Full"}
              </button>
              <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[var(--ink-800)]/85 px-1 py-0.5 text-[10px] backdrop-blur">
                <button
                  type="button"
                  onClick={() => {
                    setShowControls(false);
                    adjustZoom(-0.05);
                  }}
                  className="grid h-6 w-6 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                  title="Zoom out"
                  aria-label="Zoom out"
                >
                  −
                </button>
                <span className="min-w-[3ch] text-center text-[10px] font-semibold tabular-nums text-white/80">
                  {Math.round(stageZoom * 100)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowControls(false);
                    adjustZoom(0.05);
                  }}
                  className="grid h-6 w-6 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                  title="Zoom in"
                  aria-label="Zoom in"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowControls((v) => !v)}
                aria-expanded={showControls}
                aria-label={showControls ? "Close stage background menu" : "Open stage background menu"}
                className={`rounded-full border border-white/12 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] backdrop-blur transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                  showControls
                    ? "border-rose-300/50 bg-rose-500/20 text-rose-100"
                    : "bg-[var(--ink-800)]/85 text-white/70 hover:text-white"
                }`}
                title="Backgrounds"
              >
                BG
              </button>
            </div>
          </div>

          {showControls && (
            <div className="absolute bottom-20 right-3 z-30 space-y-1.5 rounded-[18px] border border-white/12 bg-[var(--ink-800)]/95 p-2.5 shadow-xl backdrop-blur animate-slide-up">
              <div className="text-[9px] font-semibold uppercase tracking-[0.26em] text-white/40">Background</div>
              <div className="grid grid-cols-2 gap-1">
                {BG_OPTIONS.map((bg) => (
                  <button
                    key={bg.name}
                    type="button"
                    onClick={() => {
                      onStageBackgroundChange(bg.value);
                      setShowControls(false);
                    }}
                    className={`flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                      stageBackground === bg.value
                        ? "border-rose-300/50 bg-rose-500/15 text-rose-100"
                        : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-white/20"
                      style={{ background: bg.value === "transparent" ? "rgba(255,255,255,0.06)" : bg.value }}
                    />
                    {bg.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          </>
          )}
        </div>

      </div>
    </section>
  );
});

function StageLoader({ label }: { label: string }) {
  return (
    <div className="grid h-full w-full place-items-center">
      <div className="surface-glass-strong rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/80">
        {label}
      </div>
    </div>
  );
}
