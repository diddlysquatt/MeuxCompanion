import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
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
}

const STAGE_STYLES: { id: StageStyle; label: string; hint: string }[] = [
  { id: "portrait", label: "Portrait", hint: "Generated look" },
  { id: "live2d", label: "Live2D", hint: "2D rig" },
  { id: "vrm", label: "VRM 3D", hint: "3D avatar" },
];

const STAGE_PRESETS = [
  { id: "default", label: "Default" },
  { id: "close", label: "Close" },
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

function moodBlobColor(mood: string, slot: "primary" | "secondary" | "accent"): string {
  return (MOOD_BLOBS[mood] ?? MOOD_BLOBS.neutral)[slot];
}

/**
 * The Stage — a large, cinematic window showing the avatar.
 * Supports Live2D, VRM 3D, and static portrait modes with a mood-aura
 * ring, floating stage controls, and an ambient background.
 */
export function LillyStage({
  asset,
  assets,
  characterName,
  currentExpression,
  forceTalkingVariant = false,
  selectedModel,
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
}: Props) {
  const [showControls, setShowControls] = useState(false);
  const [stageIdle, setStageIdle] = useState(false);
  const [portraitAudioState, setPortraitAudioState] = useState({ mouthOpen: 0, volume: 0 });
  const [portraitTalkHoldUntilMs, setPortraitTalkHoldUntilMs] = useState(0);
  const voicePresence = speaking || pendingSpeech;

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
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [effectiveStyle, getAudioLevels, getPendingSpeechLevel, voicePresence]);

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
      forceTalkingVariant || (voicePresence && (mouthOpen > 0.1 || Date.now() < portraitTalkHoldUntilMs));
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
  }, [assetById, forceTalkingVariant, portraitAudioState.mouthOpen, portraitBaseAsset, portraitDisplayExpressionKey, portraitTalkHoldUntilMs, voicePresence]);

  const resolvedPortraitExpression = useMemo(() => {
    if (effectiveStyle !== "portrait") return null;
    return portraitDisplayAsset?.expression_key ?? portraitDisplayExpressionKey;
  }, [effectiveStyle, portraitDisplayAsset?.expression_key, portraitDisplayExpressionKey]);

  const stageExpressionLabel = effectiveStyle === "portrait"
    ? portraitDisplayExpressionKey
    : currentExpression;
  const portraitVariantLabel = useMemo(() => {
    if (effectiveStyle !== "portrait" || !portraitDisplayAsset) return null;
    if (!portraitDisplayAsset.expression_variant_of) return "base";
    return portraitDisplayAsset.talk_variant ? "talking" : "expression";
  }, [effectiveStyle, portraitDisplayAsset]);
  const portraitCoverageLabel = useMemo(() => {
    if (effectiveStyle !== "portrait" || !portraitBaseAsset) return null;
    const faces = Object.keys(portraitBaseAsset.expression_variants ?? {}).length;
    const talking = Object.keys(portraitBaseAsset.talk_variants ?? {}).length;
    if (!faces && !talking) return "0 faces";
    return `${faces} faces / ${talking} talk`;
  }, [effectiveStyle, portraitBaseAsset]);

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

  return (
    <section className="relative overflow-hidden rounded-[32px] border border-white/[0.07] bg-[linear-gradient(180deg,rgba(20,14,30,0.85),rgba(10,10,18,0.95))] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)] animate-fade-in">
      {/* Ambient backdrop — colors respond to current mood */}
      <div className="pointer-events-none absolute inset-0">
        <div className="aurora absolute inset-0 animate-aurora opacity-[0.18]" />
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
      </div>

      <div className="relative flex flex-col">
        {/* Compact single-row stage header — no duplicate name, minimal chrome.
            The character name lives in the global TopStrip; here we only surface
            mood, expression, tagline, presence, and rendering style. */}
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 md:px-5 md:pt-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="section-label text-white/50">Stage</span>
            <span className="lilly-pill !py-0.5 !px-2 !text-[9px] !tracking-[0.18em] !text-rose-200 !border-rose-300/40 !bg-rose-500/15">
              · {stageExpressionLabel}
            </span>
            {portraitVariantLabel && (
              <span className="lilly-pill !py-0.5 !px-2 !text-[9px] !tracking-[0.18em]">
                {portraitVariantLabel}
              </span>
            )}
            {portraitCoverageLabel && (
              <span className="hidden rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/45 md:inline-flex">
                {portraitCoverageLabel}
              </span>
            )}
            <span className="hidden truncate text-[11px] italic text-white/55 md:inline">{tagline}</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75">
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
            <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-0.5">
              {STAGE_STYLES.map((style) => {
                const enabled = style.id === "portrait" || (style.id === "live2d" && hasLive2D) || (style.id === "vrm" && hasVRM);
                const active = effectiveStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => enabled && onStageStyleChange(style.id)}
                    disabled={!enabled}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                      active
                        ? "bg-gradient-to-br from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.7)]"
                        : enabled
                          ? "text-white/70 hover:bg-white/5 hover:text-white"
                          : "cursor-not-allowed text-white/25"
                    }`}
                    title={enabled ? style.hint : `${style.label} unavailable · drop files into models/${style.id === "vrm" ? "vrm" : "live2d"}/`}
                  >
                    {style.label === "VRM 3D" ? "VRM" : style.label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Stage canvas — portrait-friendly on desktop, compact+wide on mobile so
            the avatar is visible but the chat below stays dominant. */}
        <div className="relative mx-3 mt-3 h-[280px] overflow-hidden rounded-[22px] border border-white/[0.06] bg-[rgba(6,8,14,0.65)] shadow-inner sm:h-[340px] md:mx-auto md:mt-4 md:aspect-[3/4] md:h-auto md:max-w-[520px] md:rounded-[26px] lg:max-w-[560px] xl:max-w-[600px]">
          <div
            className="absolute inset-0"
            style={{ background: stageBg }}
            aria-hidden
          />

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
                  framing={stageFraming}
                  onZoomChange={onStageZoomChange}
                  onBackgroundChange={onStageBackgroundChange}
                  onFramingChange={onStageFramingChange}
                  stagePreset={stagePreset}
                  onStagePresetChange={onStagePresetChange}
                  getAudioLevels={getAudioLevels}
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
                  framing={stageFraming}
                  background={stageBg}
                  getAudioLevels={getAudioLevels}
                />
              </Suspense>
            ) : portraitDisplayAsset ? (
              <div className="relative flex h-full items-end justify-center">
                <img
                  src={portraitDisplayAsset.local_url}
                  alt={characterName}
                  className="max-h-full max-w-full select-none object-contain drop-shadow-[0_30px_60px_rgba(0,0,0,0.6)] transition-transform duration-700"
                  style={{
                    transform: `scale(${assetScale}) scaleY(${1 + portraitAudioState.mouthOpen * 0.025}) translateY(${stageFraming === "half" ? "0%" : "6%"})`,
                    transformOrigin: "bottom center",
                  }}
                  draggable={false}
                />
              </div>
            ) : (
              <div className="grid h-full w-full place-items-center px-8 text-center">
                <div>
                  <div className="section-label text-white/45">Empty stage</div>
                  <p className="mt-3 max-w-sm text-base text-white/75">
                    Generate a canonical portrait from the wardrobe panel, or drop a Live2D / VRM model into <code className="rounded-md bg-white/5 px-1.5 py-0.5 text-white/85">models/</code>.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Stage controls — compact when collapsed, full panel when open */}
          <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowControls((v) => !v)}
                aria-expanded={showControls}
                className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[var(--ink-800)]/85 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70 backdrop-blur transition hover:text-white ${
                  showControls ? "!border-rose-300/50 !bg-rose-500/20 !text-rose-100" : ""
                }`}
                title={showControls ? "Hide stage controls" : "Show stage controls (presets, zoom, framing)"}
              >
                <svg
                  viewBox="0 0 16 16"
                  className={`h-3 w-3 transition-transform ${showControls ? "rotate-180" : ""}`}
                  aria-hidden
                >
                  <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {showControls ? "Hide" : "Stage"}
              </button>
              {/* Always-visible active preset indicator */}
              {!showControls && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[var(--ink-800)]/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 backdrop-blur"
                  title="Current stage preset"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-300/80" />
                  {(STAGE_PRESETS.find((p) => p.id === stagePreset)?.label ?? stagePreset)}
                </span>
              )}
            </div>

            {/* Compact framing quick-toggle always available */}
            {!showControls && (
              <button
                type="button"
                onClick={() => onStageFramingChange(stageFraming === "full" ? "half" : "full")}
                className="rounded-full border border-white/15 bg-[var(--ink-800)]/85 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75 backdrop-blur transition hover:text-white"
                title={`Switch to ${stageFraming === "full" ? "half" : "full"} body framing`}
              >
                {stageFraming === "half" ? "Half" : "Full"}
              </button>
            )}
          </div>

          {/* Expanded controls panel */}
          {showControls && (
            <div className="absolute inset-x-4 bottom-12 space-y-2.5 rounded-[20px] border border-white/10 bg-[var(--ink-800)]/92 p-3 shadow-xl backdrop-blur animate-slide-up">
              {/* Row 1 — zoom + framing */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => adjustZoom(-0.05)}
                    className="grid h-7 w-7 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                    title="Zoom out"
                  >
                    −
                  </button>
                  <span className="min-w-[3.5ch] text-center text-[10px] font-semibold tabular-nums text-white/80">
                    {Math.round(stageZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustZoom(0.05)}
                    className="grid h-7 w-7 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                    title="Zoom in"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onStageFramingChange(stageFraming === "full" ? "half" : "full")}
                  className="rounded-full border border-white/15 bg-white/[0.03] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/80 hover:text-white"
                  title="Toggle framing"
                >
                  {stageFraming === "half" ? "Half body" : "Full body"}
                </button>
              </div>

              {/* Row 2 — presets */}
              <div>
                <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.26em] text-white/40">Preset</div>
                <div className="flex flex-wrap gap-1.5">
                  {STAGE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onStagePresetChange(p.id)}
                      className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] transition ${
                        stagePreset === p.id
                          ? "bg-gradient-to-r from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.6)]"
                          : "border border-white/15 bg-white/[0.02] text-white/65 hover:text-white"
                      }`}
                      aria-pressed={stagePreset === p.id}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 3 — background */}
              <div>
                <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.26em] text-white/40">Background</div>
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin">
                  {BG_OPTIONS.map((bg) => (
                    <button
                      key={bg.name}
                      type="button"
                      onClick={() => onStageBackgroundChange(bg.value)}
                      className={`flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                        stageBackground === bg.value
                          ? "border-rose-300/50 bg-rose-500/15 text-rose-100"
                          : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-white/20"
                        style={{
                          background: bg.value === "transparent" ? "rgba(255,255,255,0.06)" : bg.value,
                        }}
                      />
                      {bg.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom strip — tight model/asset tags + inline state meters.
            Keeps total stage chrome small so the avatar has room. */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 pt-2 md:px-5 md:pb-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(portraitDisplayAsset?.tags ?? []).slice(0, 3).map((tag) => (
              <span key={tag} className="lilly-pill !py-0.5 !px-2 !text-[9px]">{tag}</span>
            ))}
            {portraitBaseAsset?.is_primary && (
              <span className="lilly-pill lilly-pill-active !py-0.5 !px-2 !text-[9px]">Primary</span>
            )}
            {!portraitDisplayAsset?.tags?.length && effectiveStyle === "live2d" && (
              <span className="lilly-pill !py-0.5 !px-2 !text-[9px]">Live2D · Haru</span>
            )}
            {!portraitDisplayAsset?.tags?.length && effectiveStyle === "vrm" && vrmModel && (
              <span className="lilly-pill !py-0.5 !px-2 !text-[9px]">VRM · {vrmModel.id}</span>
            )}
            {effectiveStyle === "portrait" && (
              <span className="lilly-pill !py-0.5 !px-2 !text-[9px]">
                Portrait · {portraitDisplayExpressionKey.replace(/_/g, " ")}
              </span>
            )}
            {!portraitDisplayAsset?.tags?.length && effectiveStyle === "portrait" && (
              <span className="lilly-pill !py-0.5 !px-2 !text-[9px]">Portrait</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/60">
            <StageStateMeter label="affection" value={state?.affection ?? 0} from="#ff5e8f" to="#ffb04c" icon="♥" />
            <StageStateMeter label="trust"     value={state?.trust     ?? 0} from="#7eeaff" to="#b28bff" icon="✦" />
            <StageStateMeter label="energy"    value={state?.energy    ?? 0.5} from="#ffb04c" to="#ff5e8f" icon="⚡" />
          </div>
        </div>
      </div>
    </section>
  );
}

function StageLoader({ label }: { label: string }) {
  return (
    <div className="grid h-full w-full place-items-center">
      <div className="surface-glass-strong rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/80">
        {label}
      </div>
    </div>
  );
}

interface StageStateMeterProps {
  label: string;
  value: number; // 0..1
  from: string;
  to: string;
  icon: string;
}

// Compact horizontal meter shown along the stage's bottom strip. Uses a
// mini progress bar with a subtle baseline so the meter is visible even
// at zero, and a gradient fill that scales with the value.
function StageStateMeter({ label, value, from, to, icon }: StageStateMeterProps) {
  const pct = Math.max(0, Math.min(1, value));
  const display = Math.round(pct * 100);
  return (
    <div
      className="group flex items-center gap-2"
      title={`${label}: ${display}%`}
      aria-label={`${label} ${display} percent`}
    >
      <span
        className="text-[12px] leading-none transition-transform duration-300 group-hover:scale-110"
        style={{ color: to, textShadow: `0 0 10px ${to}55` }}
        aria-hidden
      >
        {icon}
      </span>
      <div className="flex flex-col gap-1">
        <span className="flex items-baseline gap-1.5 leading-none">
          <span>{label}</span>
          <span className="tabular-nums text-white/90">{display}</span>
        </span>
        <div
          className="h-1 w-14 overflow-hidden rounded-full bg-white/[0.08] ring-1 ring-inset ring-white/[0.04]"
          role="progressbar"
          aria-valuenow={display}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full transition-[width] duration-700 ease-out"
            style={{
              width: `${Math.max(pct * 100, 6)}%`,
              background: `linear-gradient(90deg, ${from}, ${to})`,
              boxShadow: `0 0 10px -2px ${to}55`,
              opacity: pct > 0 ? 1 : 0.4,
            }}
          />
        </div>
      </div>
    </div>
  );
}
