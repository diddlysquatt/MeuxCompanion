import type { AvatarAsset, Character } from "../../types";
import {
  characterInitial,
  characterMemoryLabel,
  characterVoiceLabel,
  formatCharacterTags,
  resolveCharacterPortrait,
  summarizeCharacterAssets,
} from "./characterLibraryUtils";

interface CharacterCardProps {
  character: Character;
  active: boolean;
  assets?: AvatarAsset[];
  selected?: boolean;
  compact?: boolean;
  onClick?: () => void;
}

export function CharacterCard({ character, active, assets = [], selected = false, compact = false, onClick }: CharacterCardProps) {
  const summary = summarizeCharacterAssets(assets);
  const portrait = resolveCharacterPortrait(character, summary);
  const tags = formatCharacterTags(character);
  const visualLabel =
    summary.readyAssets > 0
      ? `${summary.readyAssets} assets · ${summary.expressionSlots} faces`
      : character.preview_asset_id
        ? "preview only"
        : "needs visuals";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`group flex w-full min-w-0 overflow-hidden rounded-2xl border text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
        selected || active
          ? "border-rose-300/55 bg-rose-500/10 shadow-[0_10px_34px_-18px_rgba(255,94,143,0.75)]"
          : "border-white/10 bg-white/[0.025] hover:border-white/18 hover:bg-white/[0.055]"
      } ${compact ? "h-[104px]" : "min-h-[172px] flex-col"}`}
    >
      <div className={`${compact ? "h-full w-[82px] shrink-0" : "h-32 w-full"} relative bg-[rgba(6,8,14,0.58)]`}>
        {portrait ? (
          <img src={portrait} alt={character.name} className="absolute inset-0 h-full w-full object-cover object-top" />
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <div
              className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-rose-500/45 to-amber-400/30 text-2xl font-semibold text-white/85"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              {characterInitial(character.name)}
            </div>
          </div>
        )}
        {active && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-white shadow">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            Active
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{character.name}</div>
          <div className="mt-1 truncate text-[10px] uppercase tracking-[0.18em] text-white/45">
            {character.source_type ?? "character"} · {character.adult_confirmed ? "18+ confirmed" : "needs 18+ confirm"}
          </div>
        </div>
        {!compact && character.short_summary && (
          <p className="line-clamp-2 text-[11px] leading-relaxed text-white/58">{character.short_summary}</p>
        )}
        {!compact && tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <span key={tag} className="rounded-full border border-white/10 bg-white/[0.035] px-2 py-1 text-[9px] uppercase tracking-[0.16em] text-white/55">
                {tag}
              </span>
            ))}
          </div>
        )}
        <div className="mt-auto grid grid-cols-1 gap-1 text-[10px] uppercase tracking-[0.16em] text-white/48">
          <div className="truncate">Voice · {characterVoiceLabel(character)}</div>
          <div className="truncate">Memory · {characterMemoryLabel(character)}</div>
          <div className="truncate">Visuals · {visualLabel}</div>
        </div>
      </div>
    </button>
  );
}
