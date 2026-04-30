import { memo, useMemo } from "react";

interface Props {
  mood: string;
  speaking?: boolean;
  density?: number;
}

const MOOD_HUES: Record<string, string[]> = {
  neutral: ["#b28bff", "#7eeaff", "#d5b9ff"],
  happy: ["#ff8b2a", "#ff3572", "#ffc978"],
  playful: ["#ff3572", "#ff8b2a", "#ffc978"],
  warm: ["#ff5e8f", "#ffb04c", "#ffd9e6"],
  teasing: ["#ff5e8f", "#b28bff", "#ffd9e6"],
  soft: ["#d5b9ff", "#ff8caf", "#ffc978"],
  calm: ["#7eeaff", "#b28bff", "#d5b9ff"],
  grounding: ["#38d4ef", "#b28bff", "#d5b9ff"],
  focused: ["#7eeaff", "#b28bff", "#38d4ef"],
  tender: ["#ff8caf", "#d5b9ff", "#ffd9e6"],
  sad: ["#7eeaff", "#565e7c", "#b28bff"],
};

function deterministicUnit(index: number, salt: number): number {
  const raw = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

/**
 * Floating pastel particles that slowly drift over the avatar to make the
 * stage feel alive. Colors come from the current mood palette; density and
 * speed increase when Lilly is actively speaking.
 */
export const AmbientParticles = memo(function AmbientParticles({
  mood,
  speaking,
  density = 14,
}: Props) {
  const particles = useMemo(() => {
    const palette = MOOD_HUES[mood] ?? MOOD_HUES.neutral;
    const count = Math.round(density * (speaking ? 1.3 : 1));
    return Array.from({ length: count }).map((_, i) => ({
      id: i,
      color: palette[i % palette.length],
      left: Math.round(deterministicUnit(i, 1) * 100),
      delay: Math.round(deterministicUnit(i, 2) * 8 * 10) / 10,
      duration: 9 + Math.round(deterministicUnit(i, 3) * 12),
      size: 2 + Math.round(deterministicUnit(i, 4) * 3),
      drift: (deterministicUnit(i, 5) - 0.5) * 40,
      opacity: 0.18 + deterministicUnit(i, 6) * 0.3,
    }));
  }, [mood, speaking, density]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {particles.map((p) => (
        <span
          key={p.id}
          className="ambient-particle"
          style={
            {
              left: `${p.left}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              background: p.color,
              boxShadow: `0 0 8px ${p.color}`,
              animationDuration: `${p.duration}s`,
              animationDelay: `${p.delay}s`,
              opacity: p.opacity,
              "--drift": `${p.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
});
