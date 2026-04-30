interface HeroPortraitCardProps {
  activeOutfitSaved: boolean;
  fullbodyLabel: string;
  notice?: string | null;
  onSelectFullbody?: () => void;
}

export function HeroPortraitCard({
  activeOutfitSaved,
  fullbodyLabel,
  notice,
  onSelectFullbody,
}: HeroPortraitCardProps) {
  return (
    <section className="lilly-card space-y-3">
      <div className="flex items-center justify-between">
        <div className="section-label">Hero Portrait</div>
        <span className="text-[9px] uppercase tracking-[0.22em] text-white/45">
          active pack: {activeOutfitSaved ? "saved" : "custom"}
        </span>
      </div>
      <button
        type="button"
        onClick={onSelectFullbody}
        className="flex w-full items-center justify-between rounded-xl border border-fuchsia-300/35 bg-fuchsia-500/10 px-3 py-2.5 text-left transition text-white"
        title="Current hero portrait for this look"
      >
        <span>
          <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-white/60">
            Current Hero
          </span>
          <span className="block text-[11px] text-white/65">{fullbodyLabel || "not assigned"}</span>
        </span>
        <span className="text-xs text-white/45">preview</span>
      </button>
      {notice && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/65">
          {notice}
        </div>
      )}
    </section>
  );
}
