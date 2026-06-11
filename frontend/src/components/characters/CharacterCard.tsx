import type { AvatarAsset, Character } from "../../types";
import {
  characterInitial,
  characterVoiceLabel,
  formatCharacterTags,
  hashString,
  resolveCharacterPortrait,
  summarizeCharacterAssets,
} from "./characterLibraryUtils";

interface CharacterCardProps {
  character: Character;
  active: boolean;
  assets?: AvatarAsset[];
  selected?: boolean;
  compact?: boolean;
  /** Deck-browse spotlight: the card fills a 2x2 grid area with larger type. */
  featured?: boolean;
  onClick?: () => void;
}

// Static class strings per accent — Tailwind can only see complete class names,
// so these cannot be built via string interpolation. Decorative variety only;
// selection/active chrome uses the theme accent tokens below.
const CARD_ACCENTS = {
  rose: { grad: "from-rose-500/55 to-amber-400/30", chip: "border-rose-200/30 bg-rose-500/15 text-rose-50" },
  violet: { grad: "from-violet-500/55 to-fuchsia-400/30", chip: "border-violet-200/30 bg-violet-500/15 text-violet-50" },
  cyan: { grad: "from-cyan-500/55 to-sky-400/30", chip: "border-cyan-200/30 bg-cyan-500/15 text-cyan-50" },
  amber: { grad: "from-amber-500/55 to-orange-400/30", chip: "border-amber-200/30 bg-amber-500/15 text-amber-50" },
  emerald: { grad: "from-emerald-500/55 to-teal-400/30", chip: "border-emerald-200/30 bg-emerald-500/15 text-emerald-50" },
  fuchsia: { grad: "from-fuchsia-500/55 to-rose-400/30", chip: "border-fuchsia-200/30 bg-fuchsia-500/15 text-fuchsia-50" },
} as const;

const ACCENT_KEYS = ["rose", "violet", "cyan", "amber", "emerald", "fuchsia"] as const;

// Theme-aware highlight chrome (follows --accent-rgb across all 10 themes).
const HIGHLIGHT_RING = "ring-[rgba(var(--accent-rgb),0.6)] shadow-[0_26px_70px_-26px_rgba(var(--accent-rgb),0.6),0_0_44px_-10px_rgba(var(--accent-rgb),0.42)]";
const FOCUS_RING = "focus-visible:ring-2 focus-visible:ring-[rgba(var(--accent-rgb),0.7)]";

/** Deterministic per-character accent so the gallery is colorful but stable. */
function accentForCharacter(id: string) {
  return CARD_ACCENTS[ACCENT_KEYS[hashString(id) % ACCENT_KEYS.length]];
}

export function CharacterCard({ character, active, assets = [], selected = false, compact = false, featured = false, onClick }: CharacterCardProps) {
  const summary = summarizeCharacterAssets(assets);
  const portrait = resolveCharacterPortrait(character, summary);
  const tags = formatCharacterTags(character);
  const accent = accentForCharacter(character.id);
  const highlighted = selected || active;

  // Compact horizontal card (used in the rail's active-character switcher).
  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`group flex h-[88px] w-full min-w-0 items-center gap-3 overflow-hidden rounded-2xl border p-2 text-left transition focus:outline-none ${FOCUS_RING} ${
          highlighted
            ? "border-white/20 bg-white/[0.06] shadow-[0_18px_46px_-22px_rgba(var(--accent-rgb),0.75)]"
            : "border-white/10 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]"
        }`}
      >
        <div className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-xl bg-[rgba(6,8,14,0.6)]">
          {portrait ? (
            <img src={portrait} alt={character.name} className="absolute inset-0 h-full w-full object-cover object-center" />
          ) : (
            <div className={`absolute inset-0 grid place-items-center bg-gradient-to-br ${accent.grad}`}>
              <span className="text-lg font-semibold text-white/90" style={{ fontFamily: "var(--font-display)" }}>{characterInitial(character.name)}</span>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{character.name}</div>
          <div className="mt-0.5 truncate text-[10px] uppercase tracking-[0.18em] text-white/45">
            {active ? "Active now" : `Voice · ${characterVoiceLabel(character)}`}
          </div>
        </div>
      </button>
    );
  }

  // Poster card: the portrait IS the card, with a gradient caption overlay.
  // Featured cards fill a 2x2 grid span (h-full kicks in once sibling rows
  // define the track size; aspect ratio is the fallback when alone).
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`group relative aspect-[4/5] h-full w-full overflow-hidden text-left ring-1 transition duration-300 focus:outline-none ${FOCUS_RING} ${
        featured ? "rounded-[26px]" : "rounded-3xl hover:-translate-y-1"
      } ${highlighted ? HIGHLIGHT_RING : "ring-white/10 hover:ring-white/25"}`}
    >
      {/* Portrait / placeholder */}
      {portrait ? (
        <img
          src={portrait}
          alt={character.name}
          className="absolute inset-0 h-full w-full object-cover object-center transition duration-500 group-hover:scale-[1.06]"
          loading="lazy"
        />
      ) : (
        <div className={`absolute inset-0 grid place-items-center bg-gradient-to-br ${accent.grad}`}>
          <div className="pointer-events-none absolute inset-0 opacity-70" style={{ background: "radial-gradient(120% 90% at 78% 0%, rgba(255,255,255,0.2), transparent 55%), radial-gradient(90% 70% at 18% 100%, rgba(0,0,0,0.35), transparent 60%)" }} />
          <span
            className={`relative font-semibold text-white/90 drop-shadow-lg transition duration-500 group-hover:scale-110 ${featured ? "text-8xl" : "text-5xl"}`}
            style={{ fontFamily: "var(--font-display)" }}
          >
            {characterInitial(character.name)}
          </span>
        </div>
      )}

      {/* Legibility scrim */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />

      {/* Featured spotlight sheen */}
      {featured && (
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(85% 55% at 50% -8%, rgba(var(--accent-rgb),0.22), transparent 62%)" }} />
      )}

      {/* Top badges */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2.5">
        <span className={`rounded-full border px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.18em] backdrop-blur ${character.adult_confirmed ? "border-[rgba(var(--accent-rgb),0.35)] bg-[rgba(var(--accent-rgb),0.25)] text-white" : "border-white/15 bg-black/40 text-white/55"}`}>
          {character.adult_confirmed ? "18+" : "set 18+"}
        </span>
        <span className="flex flex-col items-end gap-1">
          {featured && (
            <span className="rounded-full border border-[rgba(var(--accent-2-rgb),0.4)] bg-black/45 px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.2em] text-white/85 backdrop-blur">
              ★ Featured
            </span>
          )}
          {active && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.18em] text-white shadow">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              Active
            </span>
          )}
        </span>
      </div>

      {/* Caption overlay */}
      <div className={`absolute inset-x-0 bottom-0 flex flex-col ${featured ? "gap-2 p-4" : "gap-1.5 p-3"}`}>
        <div
          className={`truncate font-semibold leading-tight text-white drop-shadow ${featured ? "text-[28px]" : "text-[17px]"}`}
          style={{ fontFamily: "var(--font-display)" }}
        >
          {character.name}
        </div>
        {character.short_summary && (
          <p className={`leading-snug text-white/72 ${featured ? "line-clamp-3 text-[12px]" : "line-clamp-2 text-[11px]"}`}>{character.short_summary}</p>
        )}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.slice(0, featured ? 4 : 3).map((tag) => (
              <span key={tag} className={`rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.12em] backdrop-blur ${accent.chip}`}>
                {tag}
              </span>
            ))}
          </div>
        )}
        {summary.readyAssets === 0 && !character.preview_asset_id && (
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/40">Needs visuals</span>
        )}
      </div>
    </button>
  );
}
