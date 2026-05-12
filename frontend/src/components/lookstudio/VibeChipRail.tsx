interface VibeChipRailProps {
  label: string;
  chips: readonly string[];
  selected: Set<string>;
  onToggle: (chip: string) => void;
  tone?: "sfw" | "nsfw";
}

export function VibeChipRail({ label, chips, selected, onToggle, tone = "sfw" }: VibeChipRailProps) {
  return (
    <div className="space-y-1.5">
      <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((chip) => {
          const active = selected.has(chip);
          return (
            <button
              key={chip}
              type="button"
              onClick={() => onToggle(chip)}
              className={`min-h-6 rounded-full border px-2.5 py-1 text-[10px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                tone === "nsfw"
                  ? active
                    ? "vibe-chip-selected border-rose-300/55 bg-rose-500/22 text-rose-100"
                    : "border-rose-400/40 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20"
                  : active
                    ? "vibe-chip-selected border-cyan-300/45 bg-cyan-400/14 text-cyan-100"
                    : "border-white/10 bg-white/[0.02] text-white/70 hover:border-white/20 hover:text-white"
              }`}
              aria-label={`${active ? "Remove" : "Add"} ${chip} prompt chip`}
              title={`${active ? "Remove" : "Add"} ${chip} from the prompt mood chips.`}
            >
              + {chip}
            </button>
          );
        })}
      </div>
    </div>
  );
}
