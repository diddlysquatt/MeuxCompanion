import { memo } from "react";

interface Props {
  mood: string;
  affection: number;
  trust: number;
  energy: number;
  speaking?: boolean;
  listening?: boolean;
  userTyping?: boolean;
  idle?: boolean;
}

const MOOD_COLORS: Record<string, { from: string; to: string; accent: string }> = {
  neutral: { from: "#b28bff", to: "#38d4ef", accent: "#7eeaff" },
  happy: { from: "#ff8b2a", to: "#ff3572", accent: "#ffc978" },
  warm: { from: "#ff5e8f", to: "#ffb04c", accent: "#ffd9e6" },
  calm: { from: "#7eeaff", to: "#b28bff", accent: "#d5b9ff" },
  playful: { from: "#ff3572", to: "#ff8b2a", accent: "#ffc978" },
  teasing: { from: "#ff5e8f", to: "#b28bff", accent: "#ffd9e6" },
  soft: { from: "#d5b9ff", to: "#ff8caf", accent: "#ffc978" },
  grounding: { from: "#38d4ef", to: "#b28bff", accent: "#d5b9ff" },
  focused: { from: "#7eeaff", to: "#b28bff", accent: "#38d4ef" },
  tender: { from: "#ff8caf", to: "#d5b9ff", accent: "#ffd9e6" },
  sad: { from: "#7eeaff", to: "#565e7c", accent: "#b28bff" },
};

/**
 * Animated radial gauge that wraps avatar content. Ring color reflects mood,
 * thickness reflects affection, secondary halo reflects energy, inner dot
 * shows trust level.
 */
export const MoodRing = memo(function MoodRing({
  mood,
  affection,
  trust,
  energy,
  speaking,
  listening,
  userTyping,
  idle,
}: Props) {
  const palette = MOOD_COLORS[mood] ?? MOOD_COLORS.neutral;
  const affectionPct = Math.max(0.08, Math.min(1, affection));
  const trustPct = Math.max(0.05, Math.min(1, trust));
  const energyPct = Math.max(0.05, Math.min(1, energy));
  const ringStrength = 0.5 + affectionPct * 0.5;

  // When idle for a while, soften the aurora and slow it down so the stage "rests".
  const ringOpacity = idle ? 0.22 + ringStrength * 0.2 : 0.35 + ringStrength * 0.3;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* outer aurora ring */}
      <div
        className={`absolute inset-[6%] rounded-[44%] blur-2xl ${idle ? "animate-mood-spin-slow" : "animate-mood-spin"}`}
        style={{
          background: `conic-gradient(from 0deg, ${palette.from}, ${palette.to}, ${palette.accent}, ${palette.from})`,
          opacity: ringOpacity,
        }}
      />
      {/* speaking pulse */}
      {speaking && (
        <div
          className="absolute inset-[14%] rounded-[44%] blur-3xl animate-breathe"
          style={{ background: `radial-gradient(circle, ${palette.from}bb, transparent 60%)` }}
        />
      )}
      {/* listening pulse — rose halo that breathes while mic is active */}
      {listening && !speaking && (
        <div
          className="absolute inset-[12%] rounded-[44%] blur-[60px] animate-breathe"
          style={{ background: "radial-gradient(circle, rgba(255,94,143,0.55), transparent 62%)" }}
        />
      )}
      {/* user-typing cue — cyan shimmer from below while Lilly 'reads' you */}
      {userTyping && !speaking && !listening && (
        <div
          className="absolute inset-x-0 bottom-0 h-[46%] blur-[54px] opacity-70"
          style={{ background: "radial-gradient(80% 60% at 50% 100%, rgba(126,234,255,0.32), transparent 75%)" }}
        />
      )}
      {/* trust/energy dust */}
      <div className="absolute inset-0">
        <span
          className="absolute left-[12%] top-[22%] block h-2 w-2 rounded-full animate-sparkle"
          style={{ background: palette.accent, boxShadow: `0 0 12px ${palette.accent}`, opacity: trustPct }}
        />
        <span
          className="absolute right-[18%] top-[14%] block h-1.5 w-1.5 rounded-full animate-sparkle"
          style={{ background: palette.from, boxShadow: `0 0 10px ${palette.from}`, animationDelay: "0.6s", opacity: energyPct }}
        />
        <span
          className="absolute bottom-[18%] left-[22%] block h-1.5 w-1.5 rounded-full animate-sparkle"
          style={{ background: palette.to, boxShadow: `0 0 10px ${palette.to}`, animationDelay: "1.2s", opacity: trustPct * 0.8 }}
        />
        <span
          className="absolute bottom-[24%] right-[14%] block h-2 w-2 rounded-full animate-sparkle"
          style={{ background: palette.accent, boxShadow: `0 0 14px ${palette.accent}`, animationDelay: "1.8s", opacity: energyPct * 0.9 }}
        />
      </div>
    </div>
  );
});
