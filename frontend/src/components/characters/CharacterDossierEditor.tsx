import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { AvatarAsset, Character, ShadowMemoryProfile } from "../../types";
import { characterInitial, resolveCharacterPortrait, summarizeCharacterAssets } from "./characterLibraryUtils";

type DossierTab = "identity" | "system_prompt" | "personality" | "visuals" | "voice" | "memory" | "state" | "prompt";
type DossierTextKey =
  | "personality"
  | "speech_style"
  | "relationship_style"
  | "backstory"
  | "scenario"
  | "boundaries"
  | "visual_notes"
  | "identity_lora"
  | "voice_notes"
  | "private_creator_notes";

interface CharacterDossierEditorProps {
  character: Character | null;
  assets?: AvatarAsset[];
  memoryProfile?: ShadowMemoryProfile | null;
  onClose: () => void;
  onSaved: (character: Character) => void;
  onOpenBasePicker: () => void;
}

const TABS: { id: DossierTab; label: string }[] = [
  { id: "identity", label: "Identity" },
  { id: "system_prompt", label: "System Prompt" },
  { id: "personality", label: "Personality" },
  { id: "visuals", label: "Visuals" },
  { id: "voice", label: "Voice" },
  { id: "memory", label: "Memory" },
  { id: "state", label: "State" },
  { id: "prompt", label: "Prompt Preview" },
];

const EMPTY_DOSSIER_TEXT: Record<DossierTextKey, string> = {
  personality: "",
  speech_style: "",
  relationship_style: "",
  backstory: "",
  scenario: "",
  boundaries: "",
  visual_notes: "",
  identity_lora: "",
  voice_notes: "",
  private_creator_notes: "",
};

export function CharacterDossierEditor({
  character,
  assets = [],
  memoryProfile,
  onClose,
  onSaved,
  onOpenBasePicker,
}: CharacterDossierEditorProps) {
  const [tab, setTab] = useState<DossierTab>("identity");
  const [name, setName] = useState("");
  const [tags, setTags] = useState("");
  const [shortSummary, setShortSummary] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [dossierText, setDossierText] = useState<Record<DossierTextKey, string>>(EMPTY_DOSSIER_TEXT);
  const [saving, setSaving] = useState(false);
  const [memoryAction, setMemoryAction] = useState<"idle" | "exporting" | "syncing">("idle");
  const [promptPreview, setPromptPreview] = useState<{ blocks: Record<string, string>; debug?: Record<string, unknown> } | null>(null);
  const [promptPreviewLoading, setPromptPreviewLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!character) return;
    setTab("identity");
    setName(character.name);
    setTags((character.tags ?? []).join(", "));
    setShortSummary(character.short_summary ?? "");
    setSystemPrompt(character.system_prompt ?? "");
    setAdultConfirmed(Boolean(character.adult_confirmed));
    setDossierText({
      personality: character.personality ?? "",
      speech_style: character.speech_style ?? "",
      relationship_style: character.relationship_style ?? "",
      backstory: character.backstory ?? "",
      scenario: character.scenario ?? "",
      boundaries: character.boundaries ?? "",
      visual_notes: character.visual_notes ?? "",
      identity_lora: character.identity_lora ?? "",
      voice_notes: character.voice_notes ?? "",
      private_creator_notes: character.private_creator_notes ?? "",
    });
    setNotice(null);
  }, [character]);

  useEffect(() => {
    if (!character || tab !== "prompt") return;
    let cancelled = false;
    setPromptPreviewLoading(true);
    fetch(`/api/characters/${encodeURIComponent(character.id)}/prompt-preview`)
      .then((response) => {
        if (!response.ok) throw new Error(`preview failed: ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setPromptPreview(data);
      })
      .catch(() => {
        if (!cancelled) setPromptPreview(null);
      })
      .finally(() => {
        if (!cancelled) setPromptPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [character, tab]);

  const summary = useMemo(() => (character ? summarizeCharacterAssets(assets) : null), [assets, character]);
  const portrait = character && summary ? resolveCharacterPortrait(character, summary) : null;
  const editable = character?.source_type === "config";
  const memoryCount =
    (memoryProfile?.supermemory?.static?.length ?? 0) +
    (memoryProfile?.supermemory?.dynamic?.length ?? 0) +
    (memoryProfile?.daily_notes?.length ?? 0);

  if (!character) return null;

  const updateDossierText = (field: DossierTextKey, value: string) => {
    setDossierText((prev) => ({ ...prev, [field]: value }));
  };

  const saveDossier = async () => {
    if (!editable) {
      setNotice("Only config-backed characters can be edited from this dossier shell.");
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/characters/${encodeURIComponent(character.id)}/dossier`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
          short_summary: shortSummary,
          system_prompt: systemPrompt,
          adult_confirmed: adultConfirmed,
          ...dossierText,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `save failed: ${response.status}`);
      onSaved(data as Character);
      setNotice("Dossier saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Dossier save failed.");
    } finally {
      setSaving(false);
    }
  };

  const runMemoryAction = async (action: "export" | "sync") => {
    setMemoryAction(action === "export" ? "exporting" : "syncing");
    setNotice(null);
    try {
      const response = await fetch(`/api/memory/${encodeURIComponent(character.id)}/mempalace/${action}`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `${action} failed: ${response.status}`);
      setNotice(action === "export" ? "MemPalace export refreshed." : "MemPalace sync requested.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `MemPalace ${action} failed.`);
    } finally {
      setMemoryAction("idle");
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[140] grid place-items-center bg-[rgba(5,6,10,0.78)] px-3 backdrop-blur-xl sm:px-4">
      <div className="surface-glass-strong flex max-h-[92dvh] w-[min(1180px,calc(100vw-24px))] flex-col overflow-hidden rounded-[24px]">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl bg-black/30">
              {portrait ? (
                <img src={portrait} alt={character.name} className="absolute inset-0 h-full w-full object-cover object-top" />
              ) : (
                <div
                  className="grid h-full w-full place-items-center bg-gradient-to-br from-rose-500/45 to-amber-400/30 text-lg font-semibold text-white/85"
                  style={{ fontFamily: "Fraunces, serif" }}
                >
                  {characterInitial(character.name)}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="section-label">Character Dossier</div>
              <h2 className="truncate text-xl font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
                {character.name}
              </h2>
            </div>
          </div>
          <button type="button" onClick={onClose} className="lilly-btn lilly-btn-ghost !px-3 !py-2 !text-[10px]">
            Close
          </button>
        </header>
        <div className="flex flex-wrap gap-2 border-b border-white/10 px-5 py-3">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`lilly-pill ${tab === item.id ? "lilly-pill-active" : ""}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-thin scrollbar-rose sm:p-5">
          {tab === "identity" && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_250px]">
              <section className="space-y-3">
                <label className="grid gap-1.5">
                  <span className="section-label">Display name</span>
                  <input value={name} onChange={(event) => setName(event.target.value)} disabled={!editable} className="lilly-input" />
                </label>
                <label className="grid gap-1.5">
                  <span className="section-label">Tags</span>
                  <input
                    value={tags}
                    onChange={(event) => setTags(event.target.value)}
                    disabled={!editable}
                    className="lilly-input"
                    placeholder="warm, office, playful"
                  />
                </label>
                <label className="grid gap-1.5">
                  <span className="section-label">Short description (card blurb)</span>
                  <textarea
                    rows={3}
                    value={shortSummary}
                    onChange={(event) => setShortSummary(event.target.value)}
                    disabled={!editable}
                    className="lilly-input resize-none"
                    placeholder="One short line shown on the character card — e.g. 'Late-night flirty companion'."
                  />
                  <span className="text-xs leading-relaxed text-white/45">
                    This is just a tag-line for the card. The actual instructions {character.name} follows live in the System Prompt tab.
                  </span>
                  {shortSummary.trim().length > 400 && (
                    <span className="rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                      This looks like a full prompt — consider moving it to the System Prompt tab.
                    </span>
                  )}
                </label>
                <label className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-3">
                  <span>
                    <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">Adult 18+ confirmed</span>
                    <span className="mt-1 block text-xs text-white/45">Required before this character is treated as adult-only.</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={adultConfirmed}
                    onChange={(event) => setAdultConfirmed(event.target.checked)}
                    disabled={!editable}
                    className="lilly-check"
                  />
                </label>
                {notice && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm text-white/65">
                    {notice}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void saveDossier()}
                  disabled={saving || !editable}
                  className="lilly-btn lilly-btn-primary w-full !text-[11px] disabled:opacity-45"
                >
                  {saving ? "Saving..." : editable ? "Save Dossier" : "Read Only Source"}
                </button>
              </section>
              <aside className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                <div className="section-label">Ownership</div>
                <DossierFact label="Source" value={character.source_type ?? "unknown"} />
                <DossierFact label="Character ID" value={character.id} />
                <DossierFact label="Voice" value={character.voice || "not set"} />
                <DossierFact label="Visuals" value={`${summary?.readyAssets ?? 0} ready assets`} />
                <button type="button" onClick={onOpenBasePicker} className="lilly-btn lilly-btn-ghost w-full !text-[10px]">
                  Open Base Picker
                </button>
              </aside>
            </div>
          )}

          {tab === "system_prompt" && (
            <SystemPromptTab
              characterName={character.name}
              editable={editable}
              saving={saving}
              notice={notice}
              value={systemPrompt}
              onChange={setSystemPrompt}
              onSave={() => void saveDossier()}
            />
          )}

          {tab === "personality" && (
            <EditableDossierSection
              editable={editable}
              saving={saving}
              notice={notice}
              onSave={() => void saveDossier()}
              fields={[
                {
                  key: "personality",
                  label: "Personality",
                  value: dossierText.personality,
                  placeholder: "Traits, emotional defaults, humor, interests, and what makes this character distinct.",
                },
                {
                  key: "speech_style",
                  label: "Speech style",
                  value: dossierText.speech_style,
                  placeholder: "Sentence shape, favorite phrasing, pacing, teasing level, warmth, and taboo phrasing.",
                },
                {
                  key: "relationship_style",
                  label: "Relationship style",
                  value: dossierText.relationship_style,
                  placeholder: "How this character relates to the user, including intimacy, trust, distance, and boundaries.",
                },
                {
                  key: "backstory",
                  label: "Backstory",
                  value: dossierText.backstory,
                  placeholder: "Relevant history that should shape behavior without overwhelming every chat turn.",
                },
                {
                  key: "boundaries",
                  label: "Boundaries / avoidances",
                  value: dossierText.boundaries,
                  placeholder: "Things this character should not do, identity drift to avoid, and creator guardrails.",
                },
                {
                  key: "private_creator_notes",
                  label: "Private creator notes",
                  value: dossierText.private_creator_notes,
                  placeholder: "Internal notes for maintaining the character. Not a provider key or secret store.",
                },
              ]}
              onFieldChange={updateDossierText}
            />
          )}

          {tab === "visuals" && (
            <EditableDossierSection
              editable={editable}
              saving={saving}
              notice={notice}
              onSave={() => void saveDossier()}
              fields={[
                {
                  key: "visual_notes",
                  label: "Visual notes",
                  value: dossierText.visual_notes,
                  placeholder: "Canonical face, body/framing, wardrobe, lighting, environment, and negative visual notes.",
                },
                {
                  key: "identity_lora",
                  label: "Identity LoRA (optional)",
                  value: dossierText.identity_lora,
                  placeholder: "Trained likeness concept for locking this character, e.g. <jane-likeness-xl:0.8>. Best fix for cross-image consistency.",
                },
              ]}
              onFieldChange={updateDossierText}
              extraFacts={[["Visual health", `${summary?.readyAssets ?? 0} ready · ${summary?.expressionSlots ?? 0} face slots · ${summary?.talkSlots ?? 0} talk slots`]]}
            />
          )}

          {tab === "voice" && (
            <EditableDossierSection
              editable={editable}
              saving={saving}
              notice={notice}
              onSave={() => void saveDossier()}
              fields={[
                {
                  key: "voice_notes",
                  label: "Voice notes",
                  value: dossierText.voice_notes,
                  placeholder: "Tone, pace, energy, delivery style, fallback guidance, and lines to preview.",
                },
              ]}
              onFieldChange={updateDossierText}
              extraFacts={[["Default voice", character.voice || "not set"]]}
            />
          )}

          {tab === "state" && (
            <EditableDossierSection
              editable={editable}
              saving={saving}
              notice={notice}
              onSave={() => void saveDossier()}
              fields={[
                {
                  key: "scenario",
                  label: "Current scenario",
                  value: dossierText.scenario,
                  placeholder: "Current scene, location, mood, outfit, props, and roleplay goal.",
                },
              ]}
              onFieldChange={updateDossierText}
              extraFacts={[["State owner", character.name]]}
            />
          )}

          {tab === "memory" && (
            <MemoryOwnershipTab
              character={character}
              memoryProfile={memoryProfile}
              memoryCount={memoryCount}
              memoryAction={memoryAction}
              notice={notice}
              onExport={() => void runMemoryAction("export")}
              onSync={() => void runMemoryAction("sync")}
            />
          )}

          {tab === "prompt" && (
            <PromptPreviewTab preview={promptPreview} loading={promptPreviewLoading} />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function DossierFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/40">{label}</div>
      <div className="mt-1 truncate text-sm font-semibold text-white/80" title={value}>{value}</div>
    </div>
  );
}

interface EditableDossierField {
  key: DossierTextKey;
  label: string;
  value: string;
  placeholder: string;
}

function EditableDossierSection({
  editable,
  saving,
  notice,
  fields,
  extraFacts = [],
  onFieldChange,
  onSave,
}: {
  editable: boolean;
  saving: boolean;
  notice: string | null;
  fields: EditableDossierField[];
  extraFacts?: Array<[string, string]>;
  onFieldChange: (field: DossierTextKey, value: string) => void;
  onSave: () => void;
}) {
  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-3">
        {fields.map((field) => (
          <label key={field.key} className="grid gap-1.5">
            <span className="section-label">{field.label}</span>
            <textarea
              rows={field.key === "private_creator_notes" ? 4 : 5}
              value={field.value}
              onChange={(event) => onFieldChange(field.key, event.target.value)}
              disabled={!editable}
              className="lilly-input resize-y"
              placeholder={field.placeholder}
            />
          </label>
        ))}
        {notice && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm text-white/65">
            {notice}
          </div>
        )}
        <button
          type="button"
          onClick={onSave}
          disabled={saving || !editable}
          className="lilly-btn lilly-btn-primary w-full !text-[11px] disabled:opacity-45"
        >
          {saving ? "Saving..." : editable ? "Save Dossier" : "Read Only Source"}
        </button>
      </div>
      <aside className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
        <div className="section-label">Dossier Scope</div>
        {extraFacts.length > 0 ? (
          extraFacts.map(([label, value]) => <DossierFact key={label} label={label} value={value} />)
        ) : (
          <DossierFact label="Persistence" value={editable ? "config-backed save" : "read-only source"} />
        )}
        <p className="text-xs leading-relaxed text-white/45">
          These fields are character-owned. Empty values remain empty defaults for older records until saved.
        </p>
      </aside>
    </section>
  );
}

function MemoryOwnershipTab({
  character,
  memoryProfile,
  memoryCount,
  memoryAction,
  notice,
  onExport,
  onSync,
}: {
  character: Character;
  memoryProfile?: ShadowMemoryProfile | null;
  memoryCount: number;
  memoryAction: "idle" | "exporting" | "syncing";
  notice: string | null;
  onExport: () => void;
  onSync: () => void;
}) {
  const localCounts = memoryProfile?.local_memory_counts ?? {};
  const supermemory = memoryProfile?.supermemory;
  const mempalace = memoryProfile?.mempalace;
  const exportDisabled = !mempalace?.local_export_enabled || memoryAction !== "idle";
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-rose-200/15 bg-rose-400/10 px-4 py-3">
        <div className="section-label">Memory owned by</div>
        <div className="mt-1 text-lg font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
          {character.name}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-white/55">
          Local buckets, Supermemory live recall, and MemPalace archive status are shown separately for this character.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <DossierFact label="Local profile" value={`${localCounts.profile ?? 0}`} />
        <DossierFact label="Relationship" value={`${localCounts.relationship ?? 0}`} />
        <DossierFact label="Journal" value={`${localCounts.journal ?? memoryProfile?.daily_notes?.length ?? 0}`} />
        <DossierFact label="Recall" value={`${supermemory?.relevant_memories?.length ?? 0}`} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
          <div className="section-label">Supermemory live</div>
          <div className="mt-2 grid gap-2">
            <DossierFact label="Status" value={supermemory?.enabled ? "live" : "off"} />
            <DossierFact label="Namespace" value={supermemory?.container_tag || `${character.id} namespace`} />
            <DossierFact label="Profile facts" value={`${supermemory?.static?.length ?? 0}`} />
            <DossierFact label="Relationship facts" value={`${supermemory?.dynamic?.length ?? 0}`} />
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
          <div className="section-label">MemPalace archive</div>
          <div className="mt-2 grid gap-2">
            <DossierFact label="Export" value={mempalace?.export_exists ? "ready" : mempalace?.local_export_enabled ? "pending" : "off"} />
            <DossierFact label="CLI" value={mempalace?.cli_available ? "available" : "not installed"} />
            <DossierFact label="Local file" value={mempalace?.export_exists ? "ready" : mempalace?.local_export_enabled ? "pending" : "not configured"} />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={onExport} disabled={exportDisabled} className="lilly-btn lilly-btn-ghost !text-[10px] disabled:opacity-45">
              {memoryAction === "exporting" ? "Exporting..." : "Export"}
            </button>
            <button
              type="button"
              onClick={onSync}
              disabled={!mempalace?.local_export_enabled || memoryAction !== "idle"}
              className="lilly-btn lilly-btn-ghost !text-[10px] disabled:opacity-45"
            >
              {memoryAction === "syncing" ? "Syncing..." : "Sync"}
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm text-white/65">
          {notice}
        </div>
      )}

      <DossierFact label="Visible memory entries" value={`${memoryCount}`} />
    </section>
  );
}

function SystemPromptTab({
  characterName,
  editable,
  saving,
  notice,
  value,
  onChange,
  onSave,
}: {
  characterName: string;
  editable: boolean;
  saving: boolean;
  notice: string | null;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-3">
        <label className="grid gap-1.5">
          <span className="section-label">System Prompt — the actual instructions this character follows</span>
          <span className="text-xs leading-relaxed text-white/50">
            This is the real prompt sent to the model. Write {characterName}&apos;s personality, rules, and roleplay framing here.
            Leave blank to auto-build from the identity fields.
          </span>
          <textarea
            rows={16}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={!editable}
            className="lilly-input resize-y font-mono text-sm leading-relaxed"
            placeholder={`You are ${characterName}, ...\n\nDescribe who this character is, how they speak, what they want, and any rules or boundaries the model must follow.`}
          />
        </label>
        {notice && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm text-white/65">
            {notice}
          </div>
        )}
        <button
          type="button"
          onClick={onSave}
          disabled={saving || !editable}
          className="lilly-btn lilly-btn-primary w-full !text-[11px] disabled:opacity-45"
        >
          {saving ? "Saving..." : editable ? "Save Dossier" : "Read Only Source"}
        </button>
      </div>
      <aside className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
        <div className="section-label">Authoritative Prompt</div>
        <p className="text-xs leading-relaxed text-white/55">
          This field takes priority. When it has content, it is used verbatim as the character&apos;s persona body — the
          Identity, Personality and other tabs are only used to auto-build a prompt when this is left blank.
        </p>
        <p className="text-xs leading-relaxed text-white/45">
          The image / visual identity is configured separately and is not affected by this prompt.
        </p>
      </aside>
    </section>
  );
}

function PromptPreviewTab({
  preview,
  loading,
}: {
  preview: { blocks: Record<string, string>; debug?: Record<string, unknown> } | null;
  loading: boolean;
}) {
  const blockLabels: Record<string, string> = {
    identity: "Character identity",
    personality: "Personality",
    relationship: "Relationship",
    scene: "Scene",
    memory: "Recent memory",
    voice_style: "Voice / style",
    safety_boundary: "Safety / boundary",
  };
  return (
    <section className="space-y-4">
      <div>
        <div className="section-label">Prompt Preview</div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-white/55">
          Read-only blocks show the current character-owned context that can be injected into chat. Provider keys and private creator notes are not shown here.
        </p>
      </div>
      {loading && <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm text-white/65">Loading preview...</div>}
      {!loading && !preview && (
        <div className="rounded-2xl border border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          Prompt preview is unavailable for this character.
        </div>
      )}
      {!loading && preview && (
        <div className="grid gap-3">
          {Object.entries(blockLabels).map(([key, label]) => (
            <div key={key} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <div className="section-label">{label}</div>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-white/70 scrollbar-thin scrollbar-rose">
                {preview.blocks[key] || "Empty."}
              </pre>
            </div>
          ))}
          <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
            <div className="section-label">Debug</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <DossierFact label="Private notes injected" value={preview.debug?.private_creator_notes_injected ? "yes" : "no"} />
              <DossierFact label="History messages" value={`${preview.debug?.history_messages ?? 0}`} />
              <DossierFact label="Relevant memories" value={`${preview.debug?.relevant_memory_count ?? 0}`} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
