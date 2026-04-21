import { memo } from "react";

interface Props {
  trust: number;
  affection: number;
  energy: number;
  mood: string;
  compact?: boolean;
}

const METERS = [
  { key: "trust" as const, label: "Trust", from: "#7eeaff", to: "#b28bff" },
  { key: "affection" as const, label: "Affection", from: "#ff5e8f", to: "#ffb04c" },
  { key: "energy" as const, label: "Energy", from: "#ffb04c", to: "#ff5e8f" },
];

export const StateMeters = memo(function StateMeters({ trust, affection, energy, mood, compact }: Props) {
  const values = { trust, affection, energy };

  if (compact) {
    return (
      <div className="flex items-center gap-3">
        {METERS.map((m) => {
          const v = Math.max(0, Math.min(1, values[m.key]));
          return (
            <div key={m.key} className="flex items-center gap-2">
              <div className="h-6 w-6 grid place-items-center rounded-full" style={{
                background: `conic-gradient(from -90deg, ${m.to} 0deg, ${m.from} ${v * 360}deg, rgba(255,255,255,0.08) ${v * 360}deg)`,
              }}>
                <div className="h-[16px] w-[16px] rounded-full bg-[var(--ink-900)]" />
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">{m.label}</span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-3">
      {METERS.map((m) => {
        const v = Math.max(0, Math.min(1, values[m.key]));
        const pct = Math.round(v * 100);
        return (
          <div key={m.key} className="lilly-card !p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/50">{m.label}</span>
              <span className="text-[11px] font-semibold text-white/80 tabular-nums">{pct}</span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
              <div
                className="h-full rounded-full transition-[width] duration-500 ease-out"
                style={{
                  width: `${pct}%`,
                  background: `linear-gradient(90deg, ${m.from}, ${m.to})`,
                  boxShadow: `0 0 16px -4px ${m.to}`,
                }}
              />
            </div>
          </div>
        );
      })}
      <div className="lilly-card !p-3 col-span-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/50">Mood</span>
        <div className="mt-1 text-sm font-medium text-white capitalize">{mood}</div>
      </div>
    </div>
  );
});
