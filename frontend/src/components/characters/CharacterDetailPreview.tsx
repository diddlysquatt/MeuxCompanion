import type { AvatarAsset, Character, ShadowMemoryProfile } from "../../types";
import {
  characterInitial,
  characterVoiceLabel,
  personalityStatsFromTags,
  primaryArchetypeLabel,
  resolveCharacterPortrait,
  summarizeCharacterAssets,
} from "./characterLibraryUtils";

interface CharacterDetailPreviewProps {
  character: Character | null;
  activeCharacterId: string;
  assets?: AvatarAsset[];
  memoryProfile?: ShadowMemoryProfile | null;
  switching: boolean;
  onSwitch: (characterId: string) => void;
  onOpenDossier: (character: Character) => void;
  onOpenLookStudio: () => void;
}

export function CharacterDetailPreview({
  character,
  activeCharacterId,
  assets = [],
  memoryProfile,
  switching,
  onSwitch,
  onOpenDossier,
  onOpenLookStudio,
}: CharacterDetailPreviewProps) {
  if (!character) {
    return (
      <aside className="hidden min-h-0 rounded-2xl border border-white/10 bg-white/[0.025] p-4 text-sm text-white/55 lg:block">
        Select a character to inspect voice, memory, and visual readiness before switching.
      </aside>
    );
  }

  const active = character.id === activeCharacterId;
  const summary = summarizeCharacterAssets(assets);
  const portrait = resolveCharacterPortrait(character, summary);
  const stats = personalityStatsFromTags(character.tags, character.id);
  const archetype = primaryArchetypeLabel(character.tags);
  const localMemoryCount =
    (memoryProfile?.supermemory?.static?.length ?? 0) +
    (memoryProfile?.supermemory?.dynamic?.length ?? 0) +
    (memoryProfile?.daily_notes?.length ?? 0);

  return (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
      <div className="relative h-56 shrink-0 bg-[rgba(6,8,14,0.6)]">
        {portrait ? (
          <img src={portrait} alt={character.name} className="absolute inset-0 h-full w-full object-cover object-top" />
        ) : (
          <div className="absolute inset-0 grid place-items-center" style={{ background: "radial-gradient(110% 90% at 50% 0%, rgba(var(--accent-rgb),0.28), transparent 65%)" }}>
            <div
              className="grid h-20 w-20 place-items-center rounded-full text-4xl font-semibold text-white/90 shadow-[0_14px_40px_-14px_rgba(var(--accent-rgb),0.7)]"
              style={{ fontFamily: "var(--font-display)", background: "linear-gradient(135deg, rgba(var(--accent-rgb),0.55), rgba(var(--accent-2-rgb),0.3))" }}
            >
              {characterInitial(character.name)}
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[rgba(5,6,10,0.92)] via-transparent to-transparent" />
        {active && (
          <span className="absolute left-3 top-3 rounded-full bg-emerald-500/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white">
            Active character
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 p-4 pb-3">
          <h3 className="text-2xl font-semibold leading-tight text-white drop-shadow" style={{ fontFamily: "var(--font-display)" }}>
            {character.name}
          </h3>
          <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.24em] text-[rgba(var(--accent-rgb),0.95)]">{archetype}</div>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin scrollbar-rose">
        <p className="text-[12px] leading-relaxed text-white/58">
          {character.short_summary || "No public card summary yet. Open the dossier to give this character a clearer identity spine."}
        </p>

        {(character.tags?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1">
            {(character.tags ?? []).filter(Boolean).slice(0, 6).map((tag) => (
              <span key={tag} className="rounded-full border border-[rgba(var(--accent-rgb),0.3)] bg-[rgba(var(--accent-rgb),0.1)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/75">
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Personality vibe bars — deterministic from tags so every character reads distinct. */}
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
          <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/42">Personality</div>
          <div className="space-y-2">
            {stats.map((stat) => (
              <div key={stat.label} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/50">{stat.label}</span>
                <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${stat.label} ${stat.value} out of 100`}>
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{ width: `${stat.value}%`, background: "linear-gradient(90deg, rgba(var(--accent-rgb),0.95), rgba(var(--accent-2-rgb),0.75))" }}
                  />
                </div>
                <span className="w-6 shrink-0 text-right text-[9px] tabular-nums text-white/40">{stat.value}</span>
              </div>
            ))}
          </div>
        </div>

        <dl className="grid gap-2 text-[11px]">
          <DetailRow label="Voice" value={characterVoiceLabel(character)} />
          <DetailRow label="Memory" value={active ? `${localMemoryCount} visible local entries` : "loads after switch"} />
          <DetailRow label="Look" value={summary.primary?.category || "signature"} />
          <DetailRow label="Assets" value={`${summary.readyAssets} ready · ${summary.brokenAssets} broken`} />
          <DetailRow label="Expressions" value={`${summary.expressionSlots} face · ${summary.talkSlots} talk`} />
          <DetailRow label="Owner health" value={summary.ownerUnknown ? `${summary.ownerUnknown} unknown` : "owned"} />
        </dl>

        <div className="grid gap-2">
          <button
            type="button"
            onClick={() => onSwitch(character.id)}
            disabled={active || switching}
            className="lilly-btn lilly-btn-primary w-full !rounded-2xl !py-3.5 !text-[13px] !tracking-[0.14em] disabled:opacity-45"
          >
            {active ? "★ Active Now" : switching ? "Activating…" : "Activate"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onOpenDossier(character)} className="lilly-btn lilly-btn-ghost !text-[10px]">
              Edit Dossier
            </button>
            <button type="button" onClick={onOpenLookStudio} className="lilly-btn lilly-btn-ghost !text-[10px]">
              Look Studio
            </button>
          </div>
          <button
            type="button"
            disabled
            title="Archive is intentionally disabled in P0 until the safe archive flow exists."
            className="lilly-btn lilly-btn-ghost w-full !text-[10px] opacity-40"
          >
            Archive Disabled
          </button>
        </div>
      </div>
    </aside>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2">
      <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/42">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold text-white/78">{value}</dd>
    </div>
  );
}
