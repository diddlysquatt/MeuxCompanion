import type { AvatarAsset, Character, ShadowMemoryProfile } from "../../types";
import {
  characterInitial,
  characterVoiceLabel,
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
  const localMemoryCount =
    (memoryProfile?.supermemory?.static?.length ?? 0) +
    (memoryProfile?.supermemory?.dynamic?.length ?? 0) +
    (memoryProfile?.daily_notes?.length ?? 0);

  return (
    <aside className="min-h-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
      <div className="relative h-56 bg-[rgba(6,8,14,0.6)]">
        {portrait ? (
          <img src={portrait} alt={character.name} className="absolute inset-0 h-full w-full object-cover object-top" />
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <div
              className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-rose-500/45 to-amber-400/30 text-4xl font-semibold text-white/85"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              {characterInitial(character.name)}
            </div>
          </div>
        )}
        {active && (
          <span className="absolute left-3 top-3 rounded-full bg-emerald-500/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white">
            Active character
          </span>
        )}
      </div>
      <div className="space-y-4 p-4">
        <div>
          <h3 className="text-xl font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
            {character.name}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-white/58">
            {character.short_summary || "No public card summary yet. Open the dossier to give this character a clearer identity spine."}
          </p>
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
            className="lilly-btn lilly-btn-primary w-full !text-[11px] disabled:opacity-45"
          >
            {active ? "Current Character" : switching ? "Switching..." : "Switch to Character"}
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
