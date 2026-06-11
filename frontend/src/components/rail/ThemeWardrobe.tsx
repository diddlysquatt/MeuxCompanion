import { memo } from "react";

/* ─────────────────────────────────────────────────────────────────────
   THEME WARDROBE
   Skin switcher for the Advanced tab: a grid of cards, one per skin,
   each painting a mini stage/chat/rail layout in that skin's literal
   palette (CSS vars can't preview a theme that isn't applied, so the
   preview colors are duplicated here from index.css on purpose).
   ───────────────────────────────────────────────────────────────────── */

export interface WardrobeTheme {
  id: string;
  label: string;
  tagline: string;
  /** Card preview palette — literal colors mirroring the skin in index.css. */
  bg: string;
  panel: string;
  border: string;
  stage: string;
  bubbleA: string;
  bubbleB: string;
  accent: string;
  accent2: string;
  glow: string;
  text: string;
}

export const WARDROBE_THEMES: WardrobeTheme[] = [
  {
    id: "rose",
    label: "Rose",
    tagline: "signature neon rose",
    bg: "linear-gradient(135deg, #1a0a1c 0%, #05060e 60%, #081018 100%)",
    panel: "rgba(16, 20, 38, 0.92)",
    border: "rgba(136, 246, 255, 0.18)",
    stage: "linear-gradient(160deg, rgba(255,10,130,0.4), rgba(157,107,255,0.25) 55%, rgba(24,220,255,0.3))",
    bubbleA: "rgba(255, 94, 143, 0.65)",
    bubbleB: "rgba(255, 255, 255, 0.22)",
    accent: "#ff2e96",
    accent2: "#18dcff",
    glow: "rgba(255, 46, 150, 0.5)",
    text: "#f5f3fd",
  },
  {
    id: "cyan",
    label: "Cyan",
    tagline: "electric pool glow",
    bg: "linear-gradient(135deg, #04141c 0%, #05060e 60%, #071218 100%)",
    panel: "rgba(12, 22, 34, 0.92)",
    border: "rgba(103, 232, 249, 0.22)",
    stage: "linear-gradient(160deg, rgba(34,211,238,0.45), rgba(8,145,178,0.3) 55%, rgba(245,158,11,0.25))",
    bubbleA: "rgba(34, 211, 238, 0.6)",
    bubbleB: "rgba(255, 255, 255, 0.22)",
    accent: "#22d3ee",
    accent2: "#f59e0b",
    glow: "rgba(34, 211, 238, 0.5)",
    text: "#eefcff",
  },
  {
    id: "violet",
    label: "Violet",
    tagline: "ultraviolet dream",
    bg: "linear-gradient(135deg, #140b26 0%, #05060e 60%, #0a0918 100%)",
    panel: "rgba(20, 16, 40, 0.92)",
    border: "rgba(155, 124, 255, 0.24)",
    stage: "linear-gradient(160deg, rgba(155,124,255,0.45), rgba(107,68,214,0.3) 55%, rgba(91,225,242,0.28))",
    bubbleA: "rgba(155, 124, 255, 0.62)",
    bubbleB: "rgba(255, 255, 255, 0.22)",
    accent: "#9b7cff",
    accent2: "#5be1f2",
    glow: "rgba(155, 124, 255, 0.5)",
    text: "#f3f0ff",
  },
  {
    id: "ember",
    label: "Ember",
    tagline: "warm fire & spice",
    bg: "linear-gradient(135deg, #1c0a06 0%, #0a0508 60%, #160a06 100%)",
    panel: "rgba(34, 16, 12, 0.92)",
    border: "rgba(249, 115, 91, 0.24)",
    stage: "linear-gradient(160deg, rgba(239,68,68,0.45), rgba(185,28,28,0.32) 55%, rgba(245,158,11,0.3))",
    bubbleA: "rgba(239, 68, 68, 0.6)",
    bubbleB: "rgba(255, 255, 255, 0.22)",
    accent: "#ef4444",
    accent2: "#f59e0b",
    glow: "rgba(239, 68, 68, 0.5)",
    text: "#fff2ec",
  },
  {
    id: "mono",
    label: "Mono",
    tagline: "minimal ink & steel",
    bg: "linear-gradient(135deg, #0d1118 0%, #07090d 100%)",
    panel: "rgba(19, 24, 33, 0.94)",
    border: "rgba(255, 255, 255, 0.14)",
    stage: "linear-gradient(160deg, rgba(139,149,168,0.4), rgba(71,85,105,0.32) 55%, rgba(96,165,250,0.25))",
    bubbleA: "rgba(139, 149, 168, 0.55)",
    bubbleB: "rgba(255, 255, 255, 0.2)",
    accent: "#8b95a8",
    accent2: "#60a5fa",
    glow: "rgba(148, 163, 184, 0.4)",
    text: "#f3f4f6",
  },
  {
    id: "velvet",
    label: "Velvet Lounge",
    tagline: "wine, gold & candlelight",
    bg: "linear-gradient(135deg, #2a0c18 0%, #140409 60%, #1d0810 100%)",
    panel: "rgba(38, 12, 22, 0.94)",
    border: "rgba(212, 175, 55, 0.32)",
    stage: "linear-gradient(160deg, rgba(142,31,60,0.55), rgba(74,14,32,0.5) 55%, rgba(212,175,55,0.3))",
    bubbleA: "rgba(216, 95, 117, 0.65)",
    bubbleB: "rgba(243, 223, 168, 0.3)",
    accent: "#d4af37",
    accent2: "#c23c58",
    glow: "rgba(212, 175, 55, 0.45)",
    text: "#f9f0e4",
  },
  {
    id: "cozy",
    label: "Date Night",
    tagline: "warm dusk & dusty rose",
    bg: "linear-gradient(135deg, #39201f 0%, #1f0f14 60%, #2a1517 100%)",
    panel: "rgba(54, 32, 38, 0.92)",
    border: "rgba(255, 198, 168, 0.3)",
    stage: "linear-gradient(160deg, rgba(255,150,96,0.5), rgba(231,95,76,0.4) 55%, rgba(255,185,104,0.35))",
    bubbleA: "rgba(249, 126, 102, 0.65)",
    bubbleB: "rgba(255, 235, 220, 0.3)",
    accent: "#f97e66",
    accent2: "#ffb968",
    glow: "rgba(249, 126, 102, 0.5)",
    text: "#fff4ea",
  },
  {
    id: "holo",
    label: "Hologram",
    tagline: "cyan-magenta neon",
    bg: "linear-gradient(135deg, #03102a 0%, #01030a 60%, #020611 100%)",
    panel: "rgba(4, 10, 26, 0.94)",
    border: "rgba(43, 226, 255, 0.4)",
    stage: "linear-gradient(160deg, rgba(27,210,255,0.45), rgba(8,30,80,0.5) 55%, rgba(255,78,207,0.35))",
    bubbleA: "rgba(27, 210, 255, 0.6)",
    bubbleB: "rgba(255, 78, 207, 0.4)",
    accent: "#1bd2ff",
    accent2: "#ff4ecf",
    glow: "rgba(27, 210, 255, 0.55)",
    text: "#ecfcff",
  },
  {
    id: "y2k",
    label: "Y2K Sparkle",
    tagline: "chrome & bubblegum",
    bg: "linear-gradient(135deg, #2c2350 0%, #0f0c1c 60%, #1d1638 100%)",
    panel: "rgba(32, 27, 63, 0.92)",
    border: "rgba(238, 242, 255, 0.4)",
    stage: "linear-gradient(160deg, rgba(255,98,197,0.5), rgba(198,206,230,0.4) 55%, rgba(114,219,255,0.45))",
    bubbleA: "rgba(255, 98, 197, 0.65)",
    bubbleB: "rgba(114, 219, 255, 0.5)",
    accent: "#ff62c5",
    accent2: "#72dbff",
    glow: "rgba(255, 98, 197, 0.55)",
    text: "#f8f6ff",
  },
  {
    id: "midnight",
    label: "Penthouse",
    tagline: "midnight city glow",
    bg: "linear-gradient(135deg, #0a0c10 0%, #020304 60%, #060709 100%)",
    panel: "rgba(9, 11, 15, 0.95)",
    border: "rgba(255, 255, 255, 0.12)",
    stage: "linear-gradient(160deg, rgba(219,161,88,0.3), rgba(10,14,20,0.6) 55%, rgba(130,182,233,0.25))",
    bubbleA: "rgba(219, 161, 88, 0.55)",
    bubbleB: "rgba(241, 239, 234, 0.22)",
    accent: "#dba158",
    accent2: "#82b6e9",
    glow: "rgba(219, 161, 88, 0.4)",
    text: "#f1efea",
  },
];

interface Props {
  activeTheme: string;
  onApply: (themeId: string) => void;
}

export const ThemeWardrobe = memo(function ThemeWardrobe({ activeTheme, onApply }: Props) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Theme wardrobe">
      {WARDROBE_THEMES.map((t) => {
        const active = t.id === activeTheme;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onApply(t.id)}
            aria-label={active ? `${t.label} theme (active)` : `Apply ${t.label} theme`}
            title={`${t.label} — ${t.tagline}`}
            className={`theme-card group ${active ? "theme-card-active" : ""}`}
            style={{ "--card-glow": t.glow, "--card-accent": t.accent } as React.CSSProperties}
          >
            {/* Mini layout preview: stage / chat / rail in the skin's palette */}
            <div className="theme-card-preview" style={{ background: t.bg }} aria-hidden="true">
              <div
                className="flex-[1.05] rounded-[5px]"
                style={{ background: t.stage, border: `1px solid ${t.border}` }}
              />
              <div
                className="flex flex-[1.6] flex-col gap-[3px] rounded-[5px] p-[3px]"
                style={{ background: t.panel, border: `1px solid ${t.border}` }}
              >
                <span className="h-[6px] w-[78%] rounded-full" style={{ background: t.bubbleA }} />
                <span className="h-[6px] w-[56%] self-end rounded-full" style={{ background: t.bubbleB }} />
                <span className="h-[6px] w-[70%] rounded-full" style={{ background: t.bubbleA }} />
                <span className="mt-auto h-[5px] w-full rounded-full" style={{ background: t.bubbleB, opacity: 0.65 }} />
              </div>
              <div
                className="flex flex-[0.8] flex-col gap-[3px] rounded-[5px] p-[3px]"
                style={{ background: t.panel, border: `1px solid ${t.border}` }}
              >
                <span className="h-[5px] w-full rounded-full" style={{ background: t.accent }} />
                <span className="h-[4px] w-[85%] rounded-full" style={{ background: t.text, opacity: 0.35 }} />
                <span className="h-[4px] w-[68%] rounded-full" style={{ background: t.text, opacity: 0.25 }} />
                <span className="h-[4px] w-[80%] rounded-full" style={{ background: t.accent2, opacity: 0.8 }} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-1.5 px-0.5 pb-0.5">
              <div className="min-w-0">
                <div className="truncate text-[10px] font-semibold tracking-[0.06em] text-white/85">{t.label}</div>
                <div className="truncate text-[8.5px] text-white/40">{t.tagline}</div>
              </div>
              {active ? (
                <span
                  className="shrink-0 rounded-full px-1.5 py-0.5 text-[7.5px] font-bold uppercase tracking-[0.14em]"
                  style={{ background: t.accent, color: "#0b0a12" }}
                >
                  Active
                </span>
              ) : (
                <span className="shrink-0 rounded-full border border-white/0 px-1.5 py-0.5 text-[7.5px] font-bold uppercase tracking-[0.14em] text-white/0 transition group-hover:border-white/20 group-hover:text-white/80">
                  Apply
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
});
