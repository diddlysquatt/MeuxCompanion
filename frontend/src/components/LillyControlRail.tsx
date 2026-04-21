import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import type { AvatarAsset, CharacterState, LillySettings, ShadowMemoryProfile } from "../types";
import { StateMeters } from "./StateMeters";

const MemoryStatePanel = lazy(() => import("./MemoryStatePanel").then((m) => ({ default: m.MemoryStatePanel })));

type RailTab = "companion" | "wardrobe" | "memory";

interface Props {
  characterId: string;
  characterName: string;
  settings: LillySettings | null;
  memoryProfile: ShadowMemoryProfile | null;
  state: CharacterState | null;
  assets: AvatarAsset[];
  activeAssetId: string | null;
  generating: boolean;
  editing: boolean;
  onSelectAsset: (assetId: string) => void;
  onClose?: () => void;
  onConversationCleared: () => Promise<void>;
  onStateChanged: () => void;
  onRefreshData: () => Promise<void>;
  onSaveExperience: (patch: Partial<LillySettings["experience"]>) => Promise<void>;
  onSaveTtsSettings: (patch: Partial<LillySettings["tts"]>) => Promise<void>;
  onFreshStart: () => Promise<void>;
  onApplyStagePreset: (preset: string) => Promise<void>;
  onGenerateBase: (prompt: string, tags: string[]) => Promise<void>;
  onEditAsset: (assetId: string, prompt: string, tags: string[]) => Promise<void>;
}

const TABS: { id: RailTab; label: string; icon: string }[] = [
  { id: "companion", label: "Companion", icon: "✦" },
  { id: "wardrobe", label: "Wardrobe", icon: "✿" },
  { id: "memory", label: "Memory", icon: "⟡" },
];

const TONE_MODES = [
  { id: "adaptive", label: "Adaptive", blurb: "reads the room" },
  { id: "playful", label: "Playful", blurb: "light + teasing" },
  { id: "soft", label: "Soft", blurb: "gentle + close" },
  { id: "teasing", label: "Teasing", blurb: "little spicy" },
  { id: "grounding", label: "Grounding", blurb: "calm + rooted" },
  { id: "task-focused", label: "Task", blurb: "help get it done" },
];

const IDLE_MODES = [
  { id: "off", label: "Off", blurb: "silent" },
  { id: "light", label: "Light", blurb: "~3 min check" },
  { id: "playful", label: "Playful", blurb: "~2 min spark" },
  { id: "active_companion", label: "Active", blurb: "~1 min warmth" },
];

const REPLY_MODES = [
  { id: "text", label: "Text" },
  { id: "voice", label: "Voice" },
  { id: "auto_voice", label: "Auto Voice" },
  { id: "text_and_voice", label: "Text + Voice" },
];

const STAGE_PRESETS = [
  { id: "default", label: "Default" },
  { id: "close", label: "Close" },
  { id: "soft_portrait", label: "Soft" },
  { id: "playful", label: "Playful" },
];

const ASSET_FILTERS = ["all", "canonical", "casual", "office", "teasing", "soft"] as const;
type AssetFilter = (typeof ASSET_FILTERS)[number];

export function LillyControlRail({
  characterId,
  characterName,
  settings,
  memoryProfile,
  state,
  assets,
  activeAssetId,
  generating,
  editing,
  onSelectAsset,
  onClose,
  onConversationCleared,
  onStateChanged,
  onRefreshData,
  onSaveExperience,
  onSaveTtsSettings,
  onFreshStart,
  onApplyStagePreset,
  onGenerateBase,
  onEditAsset,
}: Props) {
  const [tab, setTab] = useState<RailTab>("companion");
  const [generatePrompt, setGeneratePrompt] = useState(
    "Lilly's canonical portrait: elegant, warm, confident, soft cinematic light, neutral expression, bust-length framing."
  );
  const [generateTags, setGenerateTags] = useState("default, portrait, canonical");
  const [editPrompt, setEditPrompt] = useState("Soft office look — gold jewelry, tucked blouse, teasing half smile.");
  const [editTags, setEditTags] = useState("office, soft-smile");
  const [assetFilter, setAssetFilter] = useState<AssetFilter>("all");
  const [savingAssetMetaId, setSavingAssetMetaId] = useState<string | null>(null);
  const [resettingProfile, setResettingProfile] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<{ id: string; name: string }[]>([]);

  const activeAsset = useMemo(
    () => assets.find((asset) => asset.id === activeAssetId) ?? assets[0] ?? null,
    [assets, activeAssetId]
  );
  const replyMode = settings?.experience.reply_mode ?? "text";
  const toneMode = settings?.experience.tone_mode ?? "adaptive";
  const idleMode = settings?.experience.idle_mode ?? "light";
  const stagePreset = settings?.experience.stage_preset ?? "default";
  const voiceAutoAfterInput = settings?.experience.voice_auto_after_input ?? true;
  const ttsProvider = settings?.tts.provider ?? "openai_tts";
  const ttsVoice = settings?.tts.voice ?? "shimmer";

  const filteredAssets = useMemo(
    () => assets.filter((a) => assetFilter === "all" || a.category === assetFilter),
    [assets, assetFilter]
  );

  const saveExperience = async (patch: Partial<LillySettings["experience"]>) => {
    await onSaveExperience(patch);
    await onRefreshData();
  };

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      try {
        const response = await fetch(`/api/voices/${ttsProvider}`, { signal: controller.signal });
        if (!response.ok) throw new Error("voice list failed");
        const data = await response.json();
        setAvailableVoices(Array.isArray(data) ? data : []);
      } catch {
        setAvailableVoices([]);
      }
    };
    void run();
    return () => controller.abort();
  }, [ttsProvider]);

  const updateAssetMeta = async (assetId: string, patch: { category?: string; is_primary?: boolean }) => {
    setSavingAssetMetaId(assetId);
    try {
      await fetch("/api/avatar/meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset_id: assetId, ...patch }),
      });
      await onRefreshData();
    } finally {
      setSavingAssetMetaId(null);
    }
  };

  const resetLillyProfile = async () => {
    setResettingProfile(true);
    try {
      await fetch("/api/memory/profile/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear_supermemory: true, clear_daily_notes: true }),
      });
      await onRefreshData();
    } finally {
      setResettingProfile(false);
    }
  };

  return (
    <aside className="flex h-full min-h-[680px] flex-col overflow-hidden rounded-[28px] border border-white/[0.07] bg-[linear-gradient(180deg,rgba(15,19,32,0.85),rgba(9,11,20,0.95))] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.8)]">
      {/* Rail header */}
      <header className="border-b border-white/[0.07] px-5 py-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="section-label text-white/45">Lilly Console</div>
            <h2
              className="mt-1.5 text-2xl font-[600] tracking-tight text-white"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              {characterName}
            </h2>
            <p className="mt-1 text-xs text-white/50">{state?.relationship_summary || "A soft, attentive presence."}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onRefreshData()}
              className="lilly-btn lilly-btn-ghost !px-3 !py-1.5 !text-[10px] !tracking-[0.18em]"
              title="Refresh state"
            >
              ↻ SYNC
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/65 transition hover:bg-white/[0.1] hover:text-white xl:hidden"
                aria-label="Close console"
                title="Close (Esc)"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4">
          <StateMeters
            trust={state?.trust ?? 0}
            affection={state?.affection ?? 0}
            energy={state?.energy ?? 0.5}
            mood={state?.mood ?? "neutral"}
          />
        </div>

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Tone: ${toneMode.replace("-", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#ff8aaa" }} />
            <span className="pill-label">tone</span>
            <span className="pill-value">{toneMode.replace("-", " ")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Idle: ${idleMode.replace("_", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#f5c36a" }} />
            <span className="pill-label">idle</span>
            <span className="pill-value">{idleMode.replace("_", " ")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Reply mode: ${replyMode.replace("_", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#7ad8ff" }} />
            <span className="pill-label">reply</span>
            <span className="pill-value">{replyMode.replace("_", " ")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("companion")}
            className="presence-pill group"
            title={`Visual preset: ${stagePreset.replace("_", " ")}`}
          >
            <span className="pill-dot" style={{ background: "#b28bff" }} />
            <span className="pill-label">look</span>
            <span className="pill-value">{stagePreset.replace("_", " ")}</span>
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 rounded-full px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] transition-all ${
                tab === item.id
                  ? "bg-gradient-to-br from-rose-500/90 to-amber-400/90 text-white shadow-[0_6px_18px_-6px_rgba(255,94,143,0.7)]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <span className="mr-1.5 opacity-75">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-5 scrollbar-thin scrollbar-rose">
        {tab === "companion" && (
          <div className="space-y-5">
            {/* Presence and Personality */}
            <section className="lilly-card space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <div className="section-label">Presence</div>
                  <button
                    type="button"
                    onClick={() => void onFreshStart()}
                    className="lilly-btn !border-rose-400/40 !bg-rose-500/15 !text-rose-100 hover:!bg-rose-500/25 !px-3 !py-1 !text-[10px] !tracking-[0.18em]"
                  >
                    Fresh Start
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-white/60">
                  Tone {toneMode.replace("-", " ")} · idle {idleMode.replace("_", " ")} · replies {replyMode.replace("_", " ")} · look {stagePreset.replace("_", " ")}.
                </p>
              </div>

              <div>
                <div className="section-label mb-2">Tone</div>
                <div className="grid grid-cols-2 gap-2">
                  {TONE_MODES.map((m) => {
                    const active = toneMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void saveExperience({ tone_mode: m.id })}
                        className={`group rounded-2xl border p-3 text-left transition-all ${
                          active
                            ? "border-rose-400/50 bg-rose-500/15 text-white shadow-[0_8px_24px_-10px_rgba(255,94,143,0.6)]"
                            : "border-white/10 bg-white/[0.02] text-white/70 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                        }`}
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-[0.22em]">{m.label}</div>
                        <div className="mt-1 text-[10px] text-white/50">{m.blurb}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="section-label mb-2">Idle Chatter</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {IDLE_MODES.map((m) => {
                    const active = idleMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void saveExperience({ idle_mode: m.id })}
                        className={`rounded-xl border px-2 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                          active
                            ? "border-amber-300/50 bg-amber-400/15 text-amber-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                        title={m.blurb}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Voice & Replies */}
            <section className="lilly-card space-y-4">
              <div>
                <div className="section-label mb-2">Reply Mode</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {REPLY_MODES.map((m) => {
                    const active = replyMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void saveExperience({ reply_mode: m.id })}
                        className={`rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                          active
                            ? "border-cyan-300/50 bg-cyan-500/15 text-cyan-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-3 text-xs text-white/70">
                <span className="flex flex-col">
                  <span className="font-medium text-white/85">Auto-enable voice</span>
                  <span className="text-[10px] text-white/45">after voice input</span>
                </span>
                <input
                  type="checkbox"
                  className="lilly-check"
                  checked={voiceAutoAfterInput}
                  onChange={(e) => void saveExperience({ voice_auto_after_input: e.target.checked })}
                />
              </label>

              <div>
                <div className="section-label mb-2">Voice Provider</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: "openai_tts", label: "OpenAI", default: "shimmer" },
                    { id: "tiktok", label: "Fast Alt", default: "en_us_001" },
                  ].map((p) => {
                    const active = ttsProvider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          void onSaveTtsSettings({ provider: p.id, voice: p.default }).then(onRefreshData);
                        }}
                        className={`rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                          active
                            ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                            : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="section-label mb-2">Voice</div>
                <select
                  value={ttsVoice}
                  onChange={(e) => {
                    void onSaveTtsSettings({ voice: e.target.value }).then(onRefreshData);
                  }}
                  className="lilly-input !rounded-xl !py-2.5 !text-sm"
                >
                  {availableVoices.map((voice) => (
                    <option key={voice.id} value={voice.id} className="bg-[var(--ink-800)]">
                      {voice.name}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* Look */}
            <section className="lilly-card space-y-3">
              <div className="section-label">Visual Preset</div>
              <div className="grid grid-cols-2 gap-1.5">
                {STAGE_PRESETS.map((preset) => {
                  const active = stagePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void onApplyStagePreset(preset.id)}
                      className={`rounded-xl border px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition-all ${
                        active
                          ? "border-lilac-300/40 text-white shadow-[0_6px_18px_-6px_rgba(178,139,255,0.55)]"
                          : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                      }`}
                      style={active ? { background: "rgba(178,139,255,0.18)" } : undefined}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3 text-xs leading-relaxed text-white/60">
                Voice route: <span className="font-semibold text-white/85">{ttsProvider.replace("_", " ")}</span>
                <br />
                OpenClaw agent: <span className="font-semibold text-white/85">{settings?.openclaw.agent_id ?? "main"}</span>
              </div>
            </section>
          </div>
        )}

        {tab === "wardrobe" && (
          <div className="space-y-5">
            {/* Generate */}
            <section className="lilly-card space-y-3">
              <div className="section-label">Generate Canonical Look</div>
              <textarea
                rows={4}
                value={generatePrompt}
                onChange={(e) => setGeneratePrompt(e.target.value)}
                className="lilly-input resize-none"
              />
              <input
                value={generateTags}
                onChange={(e) => setGenerateTags(e.target.value)}
                className="lilly-input"
                placeholder="default, portrait, canonical"
              />
              <button
                type="button"
                disabled={generating}
                onClick={() =>
                  void onGenerateBase(
                    generatePrompt,
                    generateTags.split(",").map((item) => item.trim()).filter(Boolean)
                  )
                }
                className="lilly-btn lilly-btn-primary w-full"
              >
                {generating ? "Generating..." : "Generate Canonical Portrait"}
              </button>
            </section>

            {/* Asset grid */}
            <section className="lilly-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="section-label">Wardrobe</div>
                <span className="lilly-pill">{assets.length} saved</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ASSET_FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAssetFilter(f)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                      assetFilter === f
                        ? "bg-gradient-to-r from-rose-500 to-amber-400 text-white shadow-[0_4px_14px_-4px_rgba(255,94,143,0.6)]"
                        : "border border-white/10 bg-white/[0.02] text-white/60 hover:text-white"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {filteredAssets.map((asset) => {
                  const active = activeAsset?.id === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => onSelectAsset(asset.id)}
                      className={`group relative overflow-hidden rounded-[18px] border text-left transition-all ${
                        active
                          ? "border-rose-300/60 shadow-[0_8px_32px_-6px_rgba(255,94,143,0.55)]"
                          : "border-white/10 hover:border-white/20"
                      }`}
                    >
                      <img src={asset.local_url} alt={asset.prompt} className="h-28 w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgba(0,0,0,0.85)] via-[rgba(0,0,0,0.35)] to-transparent px-2.5 py-2">
                        <div className="flex gap-1">
                          {asset.is_primary && (
                            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white">
                              ★
                            </span>
                          )}
                          {asset.category && (
                            <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/85">
                              {asset.category}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredAssets.length === 0 && (
                  <div className="col-span-2 rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/50">
                    No looks in this category yet
                  </div>
                )}
              </div>

              {activeAsset && (
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={savingAssetMetaId === activeAsset.id || activeAsset.is_primary}
                      onClick={() => void updateAssetMeta(activeAsset.id, { is_primary: true })}
                      className={`rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                        activeAsset.is_primary
                          ? "bg-rose-500/25 text-rose-100"
                          : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                      } disabled:opacity-50`}
                    >
                      {activeAsset.is_primary ? "★ Primary" : "Set Primary"}
                    </button>
                    {ASSET_FILTERS.filter((c) => c !== "all").map((c) => (
                      <button
                        key={c}
                        type="button"
                        disabled={savingAssetMetaId === activeAsset.id}
                        onClick={() => void updateAssetMeta(activeAsset.id, { category: c })}
                        className={`rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] transition ${
                          activeAsset.category === c
                            ? "bg-gradient-to-r from-rose-500 to-amber-400 text-white"
                            : "border border-white/10 bg-white/[0.02] text-white/70 hover:text-white"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>

                  <div className="section-label">Create Variant</div>
                  <textarea
                    rows={3}
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    className="lilly-input resize-none"
                  />
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="lilly-input"
                    placeholder="office, teasing"
                  />
                  <button
                    type="button"
                    disabled={editing}
                    onClick={() =>
                      void onEditAsset(
                        activeAsset.id,
                        editPrompt,
                        editTags.split(",").map((item) => item.trim()).filter(Boolean)
                      )
                    }
                    className="lilly-btn lilly-btn-primary w-full"
                  >
                    {editing ? "Creating Variant..." : "Create Outfit Variant"}
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "memory" && (
          <div className="space-y-5">
            {/* Memory Status Card */}
            <section className="lilly-card space-y-3">
              <div className="memory-section-header">
                <div className="flex items-center gap-2.5">
                  <span className="memory-section-icon memory-icon-summary">◉</span>
                  <div>
                    <div className="section-label text-white/55">Memory Core</div>
                    <div className="text-[11px] text-white/45">
                      {memoryProfile?.supermemory?.enabled ? "Live & persistent" : "Local scope"}
                    </div>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                    memoryProfile?.supermemory?.enabled
                      ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40"
                      : "bg-white/10 text-white/55"
                  }`}
                >
                  {memoryProfile?.supermemory?.enabled ? "● Live" : "○ Local"}
                </span>
              </div>

              {/* Stats strip */}
              <div className="flex gap-2">
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.supermemory?.static?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Core</span>
                </div>
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.supermemory?.dynamic?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Dynamic</span>
                </div>
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.supermemory?.relevant_memories?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Recall</span>
                </div>
                <div className="memory-stat">
                  <span className="memory-stat-value tabular-nums">
                    {memoryProfile?.daily_notes?.length ?? 0}
                  </span>
                  <span className="memory-stat-label">Notes</span>
                </div>
              </div>

              {memoryProfile?.supermemory?.summary && (
                <p className="text-sm leading-relaxed text-white/80">
                  {memoryProfile.supermemory.summary}
                </p>
              )}
              {!memoryProfile?.supermemory?.enabled && (
                <p className="text-xs leading-relaxed text-white/55">
                  Running on local Lilly memory scope. Supermemory is not active on this build.
                </p>
              )}
              {memoryProfile?.supermemory?.container_tag && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/50">
                  <span className="text-white/30">container</span>{" "}
                  <span className="text-white/80">{memoryProfile.supermemory.container_tag}</span>
                </div>
              )}
            </section>

            {/* Core Memories — static */}
            {(memoryProfile?.supermemory?.static?.length ?? 0) > 0 && (
              <section className="lilly-card space-y-3">
                <div className="memory-section-header">
                  <div className="flex items-center gap-2.5">
                    <span className="memory-section-icon memory-icon-core">♥</span>
                    <div>
                      <div className="section-label text-white/65">Core Memories</div>
                      <div className="text-[10px] text-white/40">Who I am to her</div>
                    </div>
                  </div>
                  <span className="lilly-pill">{memoryProfile?.supermemory?.static?.length}</span>
                </div>
                <div className="space-y-2">
                  {memoryProfile?.supermemory?.static?.slice(0, 5).map((item, idx) => (
                    <div key={idx} className="memory-item">
                      {item}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Dynamic Memories */}
            {(memoryProfile?.supermemory?.dynamic?.length ?? 0) > 0 && (
              <section className="lilly-card space-y-3">
                <div className="memory-section-header">
                  <div className="flex items-center gap-2.5">
                    <span className="memory-section-icon memory-icon-dynamic">⟡</span>
                    <div>
                      <div className="section-label text-white/65">Living Memory</div>
                      <div className="text-[10px] text-white/40">Threads that evolve</div>
                    </div>
                  </div>
                  <span className="lilly-pill">{memoryProfile?.supermemory?.dynamic?.length}</span>
                </div>
                <div className="space-y-2">
                  {memoryProfile?.supermemory?.dynamic?.slice(0, 6).map((item, idx) => (
                    <div key={idx} className="memory-item memory-item-dynamic">
                      {item}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Relevant Now — pulled for current context */}
            {(memoryProfile?.supermemory?.relevant_memories?.length ?? 0) > 0 && (
              <section className="lilly-card space-y-3">
                <div className="memory-section-header">
                  <div className="flex items-center gap-2.5">
                    <span className="memory-section-icon memory-icon-relevant">✦</span>
                    <div>
                      <div className="section-label text-white/65">Relevant Now</div>
                      <div className="text-[10px] text-white/40">Pulled for this moment</div>
                    </div>
                  </div>
                  <span className="lilly-pill">
                    {memoryProfile?.supermemory?.relevant_memories?.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {memoryProfile?.supermemory?.relevant_memories?.slice(0, 6).map((item, idx) => (
                    <div key={idx} className="memory-item memory-item-relevant">
                      <p>{item.memory}</p>
                      {typeof item.score === "number" && (
                        <div className="mt-1.5 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-cyan-200/55">
                          <span className="inline-block h-1 flex-1 overflow-hidden rounded-full bg-white/5">
                            <span
                              className="block h-full rounded-full bg-gradient-to-r from-cyan-300 to-lilac-300"
                              style={{ width: `${Math.max(8, Math.min(100, item.score * 100))}%` }}
                            />
                          </span>
                          <span className="tabular-nums">{Math.round(item.score * 100)}%</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Shadow summary — durable */}
            <section className="lilly-card space-y-2.5">
              <div className="memory-section-header">
                <div className="flex items-center gap-2.5">
                  <span className="memory-section-icon memory-icon-summary">⟐</span>
                  <div className="section-label text-white/65">Shadow Summary</div>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-white/75">
                {memoryProfile?.summary?.trim() || (
                  <span className="text-white/40 italic">
                    No durable summary has been written yet. Let her learn who you are.
                  </span>
                )}
              </p>
            </section>

            {/* Daily notes */}
            <section className="lilly-card space-y-3">
              <div className="memory-section-header">
                <div className="flex items-center gap-2.5">
                  <span className="memory-section-icon memory-icon-notes">☽</span>
                  <div>
                    <div className="section-label text-white/65">Daily Notes</div>
                    <div className="text-[10px] text-white/40">Quiet moments remembered</div>
                  </div>
                </div>
                <span className="lilly-pill">{memoryProfile?.daily_notes.length ?? 0}</span>
              </div>
              <div className="space-y-2">
                {(memoryProfile?.daily_notes ?? []).slice(0, 8).map((note, idx) => (
                  <div key={idx} className="memory-item memory-item-note">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                      {note.date}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-white/80">{note.content}</p>
                  </div>
                ))}
                {(memoryProfile?.daily_notes ?? []).length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/10 px-3.5 py-5 text-center text-xs text-white/45">
                    No daily notes yet. They'll show up here as you share moments.
                  </div>
                )}
              </div>
            </section>

            {/* Reset control */}
            <section className="lilly-card space-y-2.5">
              <div className="section-label text-white/60">Danger Zone</div>
              <p className="text-[11px] leading-relaxed text-white/50">
                Reset wipes supermemory, daily notes, and her sense of you. Rarely needed.
              </p>
              <button
                type="button"
                onClick={() => void resetLillyProfile()}
                disabled={resettingProfile}
                className="lilly-btn !border-rose-400/40 !bg-rose-500/15 !text-rose-100 hover:!bg-rose-500/25 w-full"
              >
                {resettingProfile ? "Resetting..." : "Reset Lilly Memory"}
              </button>
            </section>

            <details className="lilly-card !p-0 [&_summary]:cursor-pointer">
              <summary className="flex items-center justify-between px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/65 hover:text-white">
                <span>Advanced Debug Tools</span>
                <span className="text-white/40">↘</span>
              </summary>
              <div className="px-4 pb-4">
                <Suspense
                  fallback={
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-5 text-center text-xs text-white/50">
                      Loading advanced tools...
                    </div>
                  }
                >
                  <MemoryStatePanel
                    characterId={characterId}
                    characterName={characterName}
                    onConversationCleared={onConversationCleared}
                    onStateChanged={onStateChanged}
                  />
                </Suspense>
              </div>
            </details>
          </div>
        )}
      </div>
    </aside>
  );
}
