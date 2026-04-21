import { Suspense, lazy, useCallback, useMemo, useState } from "react";
import type { AudioLevels } from "../hooks/useAudioAnalyser";
import type { AvatarAsset, CharacterState, ModelInfo } from "../types";
import { AmbientParticles } from "./AmbientParticles";
import { MoodRing } from "./MoodRing";

const Live2DCanvas = lazy(() => import("./Live2DCanvas").then((m) => ({ default: m.Live2DCanvas })));
const VRMCanvas = lazy(() => import("./VRMCanvas").then((m) => ({ default: m.VRMCanvas })));

type StageStyle = "portrait" | "live2d" | "vrm";

interface Props {
  asset: AvatarAsset | null;
  characterName: string;
  currentExpression: string;
  selectedModel: ModelInfo | null;
  vrmModel: ModelInfo | null;
  speaking: boolean;
  userTyping: boolean;
  listening: boolean;
  state: CharacterState | null;
  getAudioLevels: () => AudioLevels;
  stageZoom: number;
  stageFraming: "full" | "half";
  stageBackground: string;
  stagePreset: string;
  stageStyle: StageStyle | string;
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
  characterName,
  currentExpression,
  selectedModel,
  vrmModel,
  speaking,
  userTyping,
  listening,
  state,
  getAudioLevels,
  stageZoom,
  stageFraming,
  stageBackground,
  stagePreset,
  stageStyle,
  onStageZoomChange,
  onStageFramingChange,
  onStageBackgroundChange,
  onStagePresetChange,
  onStageStyleChange,
}: Props) {
  const [showControls, setShowControls] = useState(false);

  const hasLive2D = Boolean(selectedModel?.path);
  const hasVRM = Boolean(vrmModel?.path);

  const effectiveStyle = useMemo<StageStyle>(() => {
    if (stageStyle === "live2d" && !hasLive2D) return "portrait";
    if (stageStyle === "vrm" && !hasVRM) return hasLive2D ? "live2d" : "portrait";
    return stageStyle as StageStyle;
  }, [stageStyle, hasLive2D, hasVRM]);

  const assetScale = Math.max(0.78, Math.min(1.5, stageZoom));
  const stageBg = stageBackground === "transparent" ? undefined : stageBackground;
  const mood = state?.mood ?? "neutral";
  const tagline = MOOD_TAGLINE[mood] ?? MOOD_TAGLINE.neutral;

  const statusLabel = speaking
    ? "voice active"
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
        {/* Top status row */}
        <header className="flex flex-col gap-3 px-5 pt-5 md:flex-row md:items-start md:justify-between md:gap-4 md:px-7 md:pt-7">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="section-label text-white/50">The Stage</span>
              <span className="lilly-pill !py-0.5 !px-2 !text-[9px] !tracking-[0.18em] !text-rose-200 !border-rose-300/40 !bg-rose-500/15">
                · {currentExpression}
              </span>
            </div>
            <h1
              className="mt-2 text-[32px] font-[600] leading-none tracking-tight text-white md:text-[42px]"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              {characterName}
            </h1>
            <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-white/65 md:mt-2 md:text-sm">{tagline}</p>
          </div>

          <div className="flex flex-row flex-wrap items-center gap-2 md:flex-col md:items-end">
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75">
              <span
                className={`h-2 w-2 rounded-full ${
                  speaking
                    ? "bg-emerald-400 shadow-[0_0_0_6px_rgba(52,211,153,0.18)]"
                    : listening
                      ? "bg-rose-400 animate-pulse"
                      : userTyping
                        ? "bg-cyan-300 animate-pulse"
                        : "bg-white/30"
                }`}
              />
              {statusLabel}
            </div>
            <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-1">
              {STAGE_STYLES.map((style) => {
                const enabled = style.id === "portrait" || (style.id === "live2d" && hasLive2D) || (style.id === "vrm" && hasVRM);
                const active = effectiveStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => enabled && onStageStyleChange(style.id)}
                    disabled={!enabled}
                    className={`rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all md:px-3 md:tracking-[0.22em] ${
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

        {/* Stage canvas */}
        <div className="relative mx-3 mt-4 h-[380px] overflow-hidden rounded-[22px] border border-white/[0.06] bg-[rgba(6,8,14,0.65)] shadow-inner md:mx-4 md:h-[460px] md:rounded-[26px]">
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
            speaking={speaking}
          />
          <AmbientParticles mood={mood} speaking={speaking} />

          {/* The avatar itself */}
          <div className="relative h-full w-full">
            {effectiveStyle === "live2d" && selectedModel?.type === "live2d" ? (
              <Suspense fallback={<StageLoader label="Loading Live2D..." />}>
                <Live2DCanvas
                  modelPath={selectedModel.path}
                  expression={currentExpression}
                  speaking={speaking}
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
                  speaking={speaking}
                  userTyping={userTyping}
                  zoom={stageZoom}
                  framing={stageFraming}
                  background={stageBg}
                  getAudioLevels={getAudioLevels}
                />
              </Suspense>
            ) : asset ? (
              <div className="relative flex h-full items-end justify-center">
                <img
                  src={asset.local_url}
                  alt={characterName}
                  className="max-h-full max-w-full select-none object-contain drop-shadow-[0_30px_60px_rgba(0,0,0,0.6)] transition-transform duration-700"
                  style={{
                    transform: `scale(${assetScale}) translateY(${stageFraming === "half" ? "0%" : "6%"})`,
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

          {/* Stage controls bottom */}
          <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowControls((v) => !v)}
                className={`rounded-full border border-white/15 bg-[var(--ink-800)]/85 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70 backdrop-blur transition hover:text-white ${
                  showControls ? "!border-rose-300/50 !bg-rose-500/20 !text-rose-100" : ""
                }`}
              >
                {showControls ? "Hide Stage" : "Stage"}
              </button>
              {showControls && (
                <>
                  <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[var(--ink-800)]/85 px-1 py-0.5 backdrop-blur">
                    <button
                      type="button"
                      onClick={() => adjustZoom(-0.05)}
                      className="grid h-7 w-7 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                    >
                      −
                    </button>
                    <span className="min-w-[3ch] text-center text-[10px] font-semibold tabular-nums text-white/75">
                      {Math.round(stageZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustZoom(0.05)}
                      className="grid h-7 w-7 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStageFramingChange(stageFraming === "full" ? "half" : "full")}
                    className="rounded-full border border-white/15 bg-[var(--ink-800)]/85 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/80 backdrop-blur hover:text-white"
                  >
                    {stageFraming === "half" ? "Half" : "Full"}
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {STAGE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onStagePresetChange(p.id)}
                  className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] backdrop-blur transition ${
                    stagePreset === p.id
                      ? "bg-gradient-to-r from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.6)]"
                      : "border border-white/15 bg-[var(--ink-800)]/80 text-white/65 hover:text-white"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Background drawer */}
          {showControls && (
            <div className="absolute inset-x-4 bottom-12 rounded-[18px] border border-white/10 bg-[var(--ink-800)]/92 px-3 py-2.5 shadow-xl backdrop-blur animate-slide-up">
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin">
                {BG_OPTIONS.map((bg) => (
                  <button
                    key={bg.name}
                    type="button"
                    onClick={() => onStageBackgroundChange(bg.value)}
                    className={`flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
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
          )}
        </div>

        {/* Bottom strip — model tag + live state meters */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.05] px-5 pb-5 pt-4 md:px-7 md:pb-6">
          <div className="flex flex-wrap items-center gap-2">
            {(asset?.tags ?? []).slice(0, 3).map((tag) => (
              <span key={tag} className="lilly-pill">{tag}</span>
            ))}
            {asset?.is_primary && (
              <span className="lilly-pill lilly-pill-active">Primary</span>
            )}
            {!asset?.tags?.length && effectiveStyle === "live2d" && (
              <span className="lilly-pill">Live2D · Haru</span>
            )}
            {!asset?.tags?.length && effectiveStyle === "vrm" && vrmModel && (
              <span className="lilly-pill">VRM · {vrmModel.id}</span>
            )}
            {!asset?.tags?.length && effectiveStyle === "portrait" && (
              <span className="lilly-pill">Portrait</span>
            )}
          </div>
          <div className="flex items-center gap-4 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/60">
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

