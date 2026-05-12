import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarAsset, LillySettings } from "../../types";
import {
  IMAGE_PROVIDER_PRESETS,
  loadLoraLibrary,
  loadLoraSelection,
  saveLoraLibrary,
  saveLoraSelection,
  type ImageProviderPreset,
  type NsfwLoraPreset,
  type SelectedLora,
} from "../../data/imageProviders";

interface SettingsModalProps {
  open: boolean;
  initialSection?: "provider" | "repair";
  nsfwOn: boolean;
  settings: LillySettings | null;
  editing: boolean;
  avatarHealthAssets: AvatarAsset[];
  avatarHealthSummary: { hidden: number; broken: number; total: number };
  savingAssetMetaId: string | null;
  savingAvatarSettings: "idle" | "saving" | "ok" | "err";
  avatarNotice?: { kind: "info" | "success" | "error"; message: string } | null;
  onClose: () => void;
  onSaveAvatarSettings: (patch: Partial<LillySettings["avatar"]>) => Promise<void>;
  onUpdateAssetMeta: (assetId: string, patch: { hidden?: boolean; is_primary?: boolean; category?: string; slot?: string }) => Promise<void> | void;
  onRetryAsset: (asset: AvatarAsset) => Promise<void> | void;
}

export function SettingsModal({
  open,
  initialSection = "provider",
  nsfwOn,
  settings,
  editing,
  avatarHealthAssets,
  avatarHealthSummary,
  savingAssetMetaId,
  savingAvatarSettings,
  avatarNotice,
  onClose,
  onSaveAvatarSettings,
  onUpdateAssetMeta,
  onRetryAsset,
}: SettingsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const providerSectionRef = useRef<HTMLElement | null>(null);
  const repairSectionRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Provider drafts — local state so the user can preview changes before saving.
  const findPresetByEndpoint = useCallback(
    (endpoint: string | undefined, kind: "base" | "edit"): ImageProviderPreset => {
      const match = IMAGE_PROVIDER_PRESETS.find(
        (preset) => preset.endpoint === endpoint && preset.recommendedFor.includes(kind)
      );
      if (match) return match;
      return (
        IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === endpoint) ??
        IMAGE_PROVIDER_PRESETS.find((preset) => preset.recommendedFor.includes(kind)) ??
        IMAGE_PROVIDER_PRESETS[0]
      );
    },
    []
  );

  const sfwBasePreset = findPresetByEndpoint(settings?.avatar?.default_model, "base");
  const nsfwBasePreset = findPresetByEndpoint(settings?.avatar?.nsfw_default_model, "base");
  const sfwEditPreset = findPresetByEndpoint(settings?.avatar?.edit_model, "edit");
  const nsfwEditPreset = findPresetByEndpoint(settings?.avatar?.nsfw_edit_model, "edit");

  const [draftSfwBase, setDraftSfwBase] = useState(sfwBasePreset.endpoint);
  const [draftNsfwBase, setDraftNsfwBase] = useState(nsfwBasePreset.endpoint);
  const [draftSfwEdit, setDraftSfwEdit] = useState(sfwEditPreset.endpoint);
  const [draftNsfwEdit, setDraftNsfwEdit] = useState(nsfwEditPreset.endpoint);
  const [draftFalKey, setDraftFalKey] = useState("");
  const [draftReplicateKey, setDraftReplicateKey] = useState("");
  const [showFalKey, setShowFalKey] = useState(false);
  const [showReplicateKey, setShowReplicateKey] = useState(false);

  const [loraLibrary, setLoraLibrary] = useState<NsfwLoraPreset[]>(() => loadLoraLibrary());
  const [loraSelection, setLoraSelection] = useState<SelectedLora[]>(() => loadLoraSelection());
  const [customLoraPath, setCustomLoraPath] = useState("");
  const [customLoraScale, setCustomLoraScale] = useState(0.85);
  const [localLoraPath, setLocalLoraPath] = useState("");
  const [localLoraState, setLocalLoraState] = useState<"idle" | "importing" | "ok" | "err">("idle");
  const [localLoraError, setLocalLoraError] = useState("");
  const [loraCategoryFilter, setLoraCategoryFilter] = useState<string>("all");

  const savedFalKey = settings?.avatar?.fal_api_key ?? settings?.avatar?.api_key ?? null;
  const savedReplicateKey = settings?.avatar?.replicate_api_key ?? settings?.replicate?.api_token ?? null;

  const providerDirty =
    draftSfwBase !== (settings?.avatar?.default_model || sfwBasePreset.endpoint) ||
    draftNsfwBase !== (settings?.avatar?.nsfw_default_model || nsfwBasePreset.endpoint) ||
    draftSfwEdit !== (settings?.avatar?.edit_model || sfwEditPreset.endpoint) ||
    draftNsfwEdit !== (settings?.avatar?.nsfw_edit_model || nsfwEditPreset.endpoint) ||
    Boolean(draftFalKey.trim()) ||
    Boolean(draftReplicateKey.trim());

  const activeBaseEndpoint = nsfwOn ? draftNsfwBase : draftSfwBase;
  const activeBasePreset = findPresetByEndpoint(activeBaseEndpoint, "base");
  const baseAcceptsLoras =
    activeBasePreset.acceptsLoras || activeBaseEndpoint.toLowerCase().includes("lora");

  // Sync local drafts when the upstream settings change (e.g. saved server-side).
  useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      setDraftSfwBase(settings?.avatar?.default_model || sfwBasePreset.endpoint);
      setDraftNsfwBase(settings?.avatar?.nsfw_default_model || nsfwBasePreset.endpoint);
      setDraftSfwEdit(settings?.avatar?.edit_model || sfwEditPreset.endpoint);
      setDraftNsfwEdit(settings?.avatar?.nsfw_edit_model || nsfwEditPreset.endpoint);
    }, 0);
    return () => window.clearTimeout(syncTimer);
  }, [
    settings?.avatar?.default_model,
    settings?.avatar?.edit_model,
    settings?.avatar?.nsfw_default_model,
    settings?.avatar?.nsfw_edit_model,
    sfwBasePreset.endpoint,
    nsfwBasePreset.endpoint,
    sfwEditPreset.endpoint,
    nsfwEditPreset.endpoint,
  ]);

  // Pull LoRA library/selection from backend if available; falls back to localStorage.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/avatar/loras");
        if (!response.ok) return;
        const data = (await response.json()) as { library?: NsfwLoraPreset[]; selection?: SelectedLora[] };
        if (cancelled) return;
        if (Array.isArray(data.library) && data.library.length > 0) {
          setLoraLibrary(data.library);
          saveLoraLibrary(data.library);
        }
        if (Array.isArray(data.selection)) {
          setLoraSelection(data.selection);
          saveLoraSelection(data.selection);
        }
      } catch {
        // Local storage stays the fallback cache when the backend is unavailable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Focus management + body scroll lock + Esc handler.
  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const target = initialSection === "repair" ? repairSectionRef.current : providerSectionRef.current;
    const timer = window.setTimeout(() => {
      if (!target || !scrollContainerRef.current) return;
      const containerTop = scrollContainerRef.current.getBoundingClientRect().top;
      const targetTop = target.getBoundingClientRect().top;
      scrollContainerRef.current.scrollTop += targetTop - containerTop;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialSection, open]);

  useEffect(() => {
    if (!open) return undefined;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Only close the modal — workspace handler is registered on `window` too,
        // but our stopPropagation here keeps the workspace open.
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose, open]);

  const persistLoras = useCallback((library: NsfwLoraPreset[], selection: SelectedLora[]) => {
    saveLoraLibrary(library);
    saveLoraSelection(selection);
    void fetch("/api/avatar/loras", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ library, selection }),
    }).catch(() => undefined);
  }, []);

  const addLoraFromPreset = useCallback(
    (preset: NsfwLoraPreset) => {
      if (!preset.path) return;
      setLoraSelection((prev) => {
        if (prev.some((entry) => entry.id === preset.id)) return prev;
        const next: SelectedLora[] = [
          ...prev,
          {
            id: preset.id,
            label: preset.label,
            path: preset.path,
            scale: preset.defaultScale,
            category: preset.category,
            modelFamily: preset.modelFamily,
            triggerWords: preset.triggerWords,
          },
        ];
        persistLoras(loraLibrary, next);
        return next;
      });
    },
    [loraLibrary, persistLoras]
  );

  const removeLora = useCallback(
    (id: string) => {
      setLoraSelection((prev) => {
        const next = prev.filter((entry) => entry.id !== id);
        persistLoras(loraLibrary, next);
        return next;
      });
    },
    [loraLibrary, persistLoras]
  );

  const updateLoraScale = useCallback(
    (id: string, scale: number) => {
      setLoraSelection((prev) => {
        const next = prev.map((entry) => (entry.id === id ? { ...entry, scale } : entry));
        persistLoras(loraLibrary, next);
        return next;
      });
    },
    [loraLibrary, persistLoras]
  );

  const addCustomLora = useCallback(() => {
    const path = customLoraPath.trim();
    if (!path) return;
    const id = `custom_${Date.now()}`;
    const label = path.split("/").pop() || "custom LoRA";
    const next: SelectedLora[] = [
      ...loraSelection,
      { id, label, path, scale: customLoraScale, category: "custom", modelFamily: "unknown" },
    ];
    setLoraSelection(next);
    const nextLibrary: NsfwLoraPreset[] = [
      ...loraLibrary,
      { id, label, path, defaultScale: customLoraScale, source: "user", blurb: "Custom LoRA URL.", category: "custom", modelFamily: "unknown" },
    ];
    setLoraLibrary(nextLibrary);
    persistLoras(nextLibrary, next);
    setCustomLoraPath("");
  }, [customLoraPath, customLoraScale, loraLibrary, loraSelection, persistLoras]);

  const importLocalLora = useCallback(async () => {
    const sourcePath = localLoraPath.trim();
    if (!sourcePath || localLoraState === "importing") return;
    setLocalLoraState("importing");
    setLocalLoraError("");
    try {
      const response = await fetch("/api/avatar/loras/import-local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_path: sourcePath,
          scale: customLoraScale,
          category: "custom",
          modelFamily: "unknown",
          add_to_stack: true,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { detail?: string };
        throw new Error(data.detail || `Import failed (${response.status})`);
      }
      const data = (await response.json()) as { library?: NsfwLoraPreset[]; selection?: SelectedLora[] };
      if (Array.isArray(data.library)) {
        setLoraLibrary(data.library);
        saveLoraLibrary(data.library);
      }
      if (Array.isArray(data.selection)) {
        setLoraSelection(data.selection);
        saveLoraSelection(data.selection);
      }
      setLocalLoraPath("");
      setLocalLoraState("ok");
    } catch (error) {
      setLocalLoraError(error instanceof Error ? error.message : "Local LoRA import failed.");
      setLocalLoraState("err");
    }
  }, [customLoraScale, localLoraPath, localLoraState]);

  const saveProviderConfig = useCallback(async () => {
    const patch: Partial<LillySettings["avatar"]> = {
      provider: "fal",
      default_model: draftSfwBase || "fal-ai/ideogram/character",
      nsfw_default_model: draftNsfwBase || "fal-ai/flux-lora",
      edit_model: draftSfwEdit || "fal-ai/flux-pro/kontext",
      nsfw_edit_model: draftNsfwEdit || "fal-ai/flux-pro/kontext",
    };
    if (draftFalKey.trim()) {
      patch.fal_api_key = draftFalKey.trim();
      patch.api_key = draftFalKey.trim();
    }
    if (draftReplicateKey.trim()) {
      patch.replicate_api_key = draftReplicateKey.trim();
    }
    await onSaveAvatarSettings(patch);
    setDraftFalKey("");
    setDraftReplicateKey("");
  }, [draftFalKey, draftNsfwBase, draftNsfwEdit, draftReplicateKey, draftSfwBase, draftSfwEdit, onSaveAvatarSettings]);

  const sortedHealthAssets = useMemo(() => avatarHealthAssets.slice(0, 12), [avatarHealthAssets]);
  const loraCategories = useMemo(() => {
    const categories = new Set(loraLibrary.map((preset) => preset.category || "custom"));
    return ["all", ...Array.from(categories).sort()];
  }, [loraLibrary]);
  const filteredLoraLibrary = useMemo(
    () =>
      loraCategoryFilter === "all"
        ? loraLibrary
        : loraLibrary.filter((preset) => (preset.category || "custom") === loraCategoryFilter),
    [loraCategoryFilter, loraLibrary]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-stretch justify-end bg-[rgba(6,8,14,0.82)] backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Look Studio settings"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-[560px] flex-col overflow-hidden border-l border-white/10 bg-[var(--ink-900)]/95 shadow-[0_0_60px_-10px_rgba(0,0,0,0.8)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-4 sm:px-6">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.32em] text-rose-200/80">Look Studio</div>
            <h2 className="mt-0.5 text-base font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
              Settings
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            aria-label="Close Settings (Esc)"
            title="Close (Esc)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div ref={scrollContainerRef} className="flex-1 space-y-5 overflow-y-auto px-5 py-5 scrollbar-thin scrollbar-rose sm:px-6">
          {/* IMAGE PROVIDER */}
          <section ref={providerSectionRef} className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="section-label">Image Provider</div>
              <span className="text-[9px] uppercase tracking-[0.22em] text-white/45">
                FAL {savedFalKey ? "set" : "needed"} · Replicate {savedReplicateKey ? "set" : "needed"}
              </span>
            </div>
            {avatarNotice && (
              <div
                className={`rounded-xl border px-3 py-2 text-[11px] ${
                  avatarNotice.kind === "error"
                    ? "border-rose-400/40 bg-rose-500/10 text-rose-100"
                    : avatarNotice.kind === "success"
                      ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-100"
                      : "border-cyan-400/35 bg-cyan-500/10 text-cyan-100"
                }`}
              >
                {avatarNotice.message}
              </div>
            )}
            <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-50/80">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-100">FAL reality check</div>
              <p className="mt-1">
                FAL is a useful stopgap while RunPod is unavailable, but it is not a dependable NSFW backend. Adult prompts can be refused by FAL or an upstream model even when Adult Mode is on.
                Replicate Aisha models are now listed here as the practical next lane; they still need a Replicate API token.
              </p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                Daily model routing
              </div>
              <span className="text-[9px] uppercase tracking-[0.18em] text-white/35">
                presets first
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ProviderSelect
                label="SFW Base"
                value={draftSfwBase}
                onChange={setDraftSfwBase}
                kind="base"
                tones={["sfw", "either"]}
              />
              <ProviderSelect
                label="NSFW Base"
                value={draftNsfwBase}
                onChange={setDraftNsfwBase}
                kind="base"
                tones={["nsfw", "either"]}
                highlight
              />
              <ProviderSelect
                label="SFW Edit"
                value={draftSfwEdit}
                onChange={setDraftSfwEdit}
                kind="edit"
                tones={["sfw", "either"]}
              />
              <ProviderSelect
                label="NSFW Edit"
                value={draftNsfwEdit}
                onChange={setDraftNsfwEdit}
                kind="edit"
                tones={["nsfw", "either"]}
                highlight
              />
            </div>
            <details
              open={!savedFalKey || !savedReplicateKey}
              className="rounded-2xl border border-white/10 bg-white/[0.02] [&_summary]:cursor-pointer"
            >
              <summary className="flex items-center justify-between gap-2 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 hover:text-white">
                <span>Provider tokens</span>
                <span className="text-[9px] text-white/35">
                  FAL {savedFalKey ? "set" : "needed"} · Replicate {savedReplicateKey ? "set" : "needed"}
                </span>
              </summary>
              <div className="grid gap-2 px-3 pb-3">
                <div className="flex gap-1.5">
                  <input
                    type={showFalKey ? "text" : "password"}
                    value={draftFalKey}
                    onChange={(event) => setDraftFalKey(event.target.value)}
                    placeholder={savedFalKey ? "FAL key set — paste to replace" : "FAL key"}
                    aria-label="FAL API key"
                    title={savedFalKey ? "FAL key is already saved. Paste a new key here only to replace it." : "Paste the FAL API key used for FAL image endpoints."}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFalKey((value) => !value)}
                    aria-label={showFalKey ? "Hide FAL API key" : "Show FAL API key"}
                    title={showFalKey ? "Hide the FAL key field." : "Show the FAL key field."}
                    className="lilly-btn lilly-btn-ghost !px-2.5 !py-1.5 !text-[10px] !tracking-[0.18em]"
                  >
                    {showFalKey ? "hide" : "show"}
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type={showReplicateKey ? "text" : "password"}
                    value={draftReplicateKey}
                    onChange={(event) => setDraftReplicateKey(event.target.value)}
                    placeholder={savedReplicateKey ? "Replicate token set — paste to replace" : "Replicate API token"}
                    aria-label="Replicate API token"
                    title={savedReplicateKey ? "Replicate token is already saved. Paste a new token here only to replace it." : "Paste the Replicate token used for Replicate image endpoints."}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowReplicateKey((value) => !value)}
                    aria-label={showReplicateKey ? "Hide Replicate API token" : "Show Replicate API token"}
                    title={showReplicateKey ? "Hide the Replicate token field." : "Show the Replicate token field."}
                    className="lilly-btn lilly-btn-ghost !px-2.5 !py-1.5 !text-[10px] !tracking-[0.18em]"
                  >
                    {showReplicateKey ? "hide" : "show"}
                  </button>
                </div>
              </div>
            </details>
            <button
              type="button"
              disabled={!providerDirty || savingAvatarSettings === "saving"}
              onClick={() => void saveProviderConfig()}
              title={
                savingAvatarSettings === "saving"
                  ? "Provider settings are currently saving."
                  : providerDirty
                    ? "Save provider, model, and token changes."
                    : "No provider changes to save."
              }
              className="lilly-btn lilly-btn-primary w-full"
            >
              {savingAvatarSettings === "saving"
                ? "Saving..."
                : savingAvatarSettings === "ok"
                  ? "Saved"
                  : savingAvatarSettings === "err"
                    ? "Save Failed"
                    : "Save Provider"}
            </button>
            <p className="text-[11px] leading-relaxed text-white/55">
              Ideogram is SFW only. FAL LoRA endpoints can use the stack below but may still refuse adult prompts. Replicate endpoints use the Replicate token and the Aisha model shown in the dropdown; they ignore this LoRA stack unless the model schema exposes a LoRA input.
            </p>
          </section>

          {/* LORA STACK */}
          <section className="space-y-3 rounded-2xl border border-white/8 bg-white/[0.015] p-4">
            <div className="flex items-center justify-between">
              <div className="section-label">LoRA Stack</div>
              <span className={`text-[9px] uppercase tracking-[0.22em] ${baseAcceptsLoras ? "text-rose-200" : "text-white/35"}`}>
                {baseAcceptsLoras ? `${loraSelection.length} active` : "base ignores"}
              </span>
            </div>
            {!baseAcceptsLoras && (
              <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                The current base ({activeBasePreset.label}) doesn't accept LoRA URLs. Switch to Flux 1 Dev + LoRA or Flux 2 Dev + LoRA above to use this stack.
              </div>
            )}
            <div className="rounded-2xl border border-white/10 bg-black/15 p-3">
              <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-white/45">
                <span>Active Stack</span>
                <span>{loraSelection.length} selected</span>
              </div>
              <div className="space-y-2">
              {loraSelection.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-rose-300/25 bg-rose-500/10 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="truncate text-sm font-semibold text-white/85">{entry.label}</div>
                        <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                          {entry.category || "style"}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                          {entry.modelFamily || "flux"}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-white/45" title={entry.path}>
                        {entry.path}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLora(entry.id)}
                      aria-label={`Remove ${entry.label} from the LoRA stack`}
                      title={`Remove ${entry.label} from the active LoRA stack.`}
                      className="min-h-6 rounded-full border border-rose-400/35 bg-rose-500/10 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:bg-rose-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-white/55">
                    <span className="uppercase tracking-[0.18em]">Scale</span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={entry.scale}
                      onChange={(event) => updateLoraScale(entry.id, parseFloat(event.target.value))}
                      aria-label={`Scale for ${entry.label}`}
                      title={`Adjust ${entry.label} strength. Current scale ${entry.scale.toFixed(2)}.`}
                      className="lilly-range flex-1"
                    />
                    <span className="w-10 text-right tabular-nums text-white/80">{entry.scale.toFixed(2)}</span>
                  </div>
                </div>
              ))}
              {loraSelection.length === 0 && (
                <div className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-center text-[11px] text-white/45">
                  No LoRAs stacked. Pick from the seed list below or paste a custom URL.
                </div>
              )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Seed library</div>
                <div className="flex flex-wrap justify-end gap-1">
                  {loraCategories.map((category) => (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setLoraCategoryFilter(category)}
                      title={category === "all" ? "Show every LoRA seed category." : `Show ${category} LoRA seeds only.`}
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] ${
                        loraCategoryFilter === category
                          ? "border-cyan-300/45 bg-cyan-500/15 text-cyan-100"
                          : "border-white/10 bg-white/[0.02] text-white/45 hover:text-white"
                      }`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredLoraLibrary.map((preset) => {
                  const stacked = loraSelection.some((entry) => entry.id === preset.id);
                  const ready = Boolean(preset.path);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => ready && addLoraFromPreset(preset)}
                      disabled={stacked || !ready}
                      className={`min-h-[96px] rounded-2xl border px-3 py-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                        stacked
                          ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-50"
                          : ready
                            ? "border-white/10 bg-white/[0.02] text-white/75 hover:border-rose-300/35 hover:text-white"
                            : "border-amber-300/30 bg-amber-400/10 text-amber-100/70"
                      }`}
                      aria-label={`${stacked ? "Already stacked" : ready ? "Add" : "Missing URL for"} ${preset.label}`}
                      title={
                        stacked
                          ? `${preset.label} is already in the active LoRA stack.`
                          : ready
                            ? `Add ${preset.label} to the active LoRA stack. ${preset.blurb}`
                            : `${preset.label} has no URL yet. Paste a custom LoRA URL below to use this slot.`
                      }
                    >
                      <div className="flex items-start justify-between gap-2 text-[11px] font-semibold">
                        <span className="leading-snug">{preset.label}</span>
                        <span className="text-[9px] uppercase tracking-[0.18em] opacity-65">
                          {stacked ? "stacked" : ready ? "add" : "blank"}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                          {preset.category || "custom"}
                        </span>
                        <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                          {preset.modelFamily || "flux"}
                        </span>
                      </div>
                      <div className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-white/45">{preset.blurb}</div>
                      <div className="mt-1 truncate text-[9px] text-white/35">{preset.source}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Custom LoRA URL</div>
              <input
                value={customLoraPath}
                onChange={(event) => setCustomLoraPath(event.target.value)}
                className="lilly-input"
                placeholder="https://huggingface.co/.../lora.safetensors or CivitAI download URL"
                aria-label="Custom LoRA URL"
                title="Paste a Hugging Face, CivitAI, or direct safetensors LoRA URL."
              />
              <div className="flex items-center gap-2 text-[10px] text-white/55">
                <span className="uppercase tracking-[0.18em]">Scale</span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={customLoraScale}
                  onChange={(event) => setCustomLoraScale(parseFloat(event.target.value))}
                  className="lilly-range flex-1"
                  aria-label="Custom LoRA scale"
                  title={`Set the strength for the custom LoRA before adding it. Current scale ${customLoraScale.toFixed(2)}.`}
                />
                <span className="w-10 text-right tabular-nums text-white/80">{customLoraScale.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={addCustomLora}
                disabled={!customLoraPath.trim()}
                title={customLoraPath.trim() ? "Add this custom LoRA URL to the active stack." : "Paste a custom LoRA URL first."}
                className="lilly-btn lilly-btn-ghost w-full !text-[11px]"
              >
                Add to stack
              </button>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Local .safetensors</div>
                <span
                  className={`text-[9px] uppercase tracking-[0.18em] ${
                    localLoraState === "ok"
                      ? "text-emerald-200"
                      : localLoraState === "err"
                        ? "text-rose-200"
                        : "text-white/35"
                  }`}
                >
                  {localLoraState === "importing" ? "importing" : localLoraState === "ok" ? "imported" : localLoraState === "err" ? "failed" : "windows path"}
                </span>
              </div>
              <input
                value={localLoraPath}
                onChange={(event) => {
                  setLocalLoraPath(event.target.value);
                  setLocalLoraState("idle");
                  setLocalLoraError("");
                }}
                className="lilly-input"
                placeholder="C:\\Models\\loras\\my-lora.safetensors"
                spellCheck={false}
                aria-label="Local LoRA safetensors path"
                title="Enter a Windows path to a local .safetensors LoRA file."
              />
              {localLoraError && (
                <div className="rounded-xl border border-rose-300/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-100">
                  {localLoraError}
                </div>
              )}
              <button
                type="button"
                onClick={() => void importLocalLora()}
                disabled={!localLoraPath.trim() || localLoraState === "importing"}
                title={
                  localLoraState === "importing"
                    ? "Local LoRA import is already running."
                    : localLoraPath.trim()
                      ? "Import this local LoRA file and add it to the active stack."
                      : "Enter a Windows path to a local .safetensors file first."
                }
                className="lilly-btn lilly-btn-ghost w-full !text-[11px]"
              >
                Import local file
              </button>
            </div>
          </section>

          {/* AVATAR HEALTH */}
          <section ref={repairSectionRef} className="space-y-3 rounded-2xl border border-white/8 bg-white/[0.015] p-4">
            <div className="flex items-center justify-between">
              <div className="section-label">Avatar Health</div>
              <span
                className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] ${
                  avatarHealthSummary.total > 0
                    ? "border-amber-300/40 bg-amber-400/10 text-amber-100"
                    : "border-emerald-300/35 bg-emerald-400/10 text-emerald-100"
                }`}
              >
                {avatarHealthSummary.total > 0 ? `${avatarHealthSummary.total} review` : "clean"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Hidden</div>
                <div className="mt-1 text-lg font-semibold text-white">{avatarHealthSummary.hidden}</div>
              </div>
              <div className="rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-amber-100/65">Broken</div>
                <div className="mt-1 text-lg font-semibold text-amber-50">{avatarHealthSummary.broken}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Total</div>
                <div className="mt-1 text-lg font-semibold text-white">{avatarHealthSummary.total}</div>
              </div>
            </div>
            {sortedHealthAssets.length > 0 ? (
              <div className="space-y-2.5">
                {sortedHealthAssets.map((asset) => {
                  const broken = asset.image_usable === false;
                  const busy = savingAssetMetaId === asset.id || editing;
                  return (
                    <div key={asset.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                      <div className="grid grid-cols-[76px_minmax(0,1fr)] gap-3">
                        {asset.local_url && asset.image_usable !== false ? (
                          <img src={asset.local_url} alt={asset.prompt} className="h-24 w-[76px] shrink-0 rounded-xl object-cover object-top" />
                        ) : (
                          <div className="flex h-24 w-[76px] shrink-0 items-center justify-center rounded-xl border border-dashed border-amber-300/30 bg-amber-400/10 px-2 text-center text-[9px] font-semibold uppercase tracking-[0.14em] text-amber-100">
                            <span className="break-words">{asset.image_status ?? "check"}</span>
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/75">
                              {asset.category ?? "look"}
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] ${
                                broken ? "bg-amber-400/15 text-amber-100" : "bg-white/10 text-white/65"
                              }`}
                            >
                              {asset.hidden ? "hidden" : asset.image_status ?? "review"}
                            </span>
                          </div>
                          <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-white/55">{asset.prompt}</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onUpdateAssetMeta(asset.id, { hidden: !asset.hidden })}
                              title={busy ? "Wait for the current repair action to finish." : asset.hidden ? "Restore this asset to the visible library." : "Hide this asset from the visible library."}
                              className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40"
                            >
                              {asset.hidden ? "Restore" : "Hide"}
                            </button>
                            <button
                              type="button"
                              disabled={busy || !asset.source_url}
                              onClick={() => void onRetryAsset(asset)}
                              title={
                                busy
                                  ? "Wait for the current repair action to finish."
                                  : asset.source_url
                                    ? "Retry downloading or validating this asset."
                                    : "This asset has no source URL to retry."
                              }
                              className="rounded-full border border-amber-300/35 bg-amber-400/10 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100 transition hover:bg-amber-400/20 disabled:opacity-40"
                            >
                              Retry
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {avatarHealthAssets.length > sortedHealthAssets.length && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/50">
                    {avatarHealthAssets.length - sortedHealthAssets.length} more hidden or broken assets are tucked away.
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/55">
                No broken or hidden generated images found.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

interface ProviderSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  kind: "base" | "edit";
  tones: ImageProviderPreset["tone"][];
  highlight?: boolean;
}

function ProviderSelect({ label, value, onChange, kind, tones, highlight }: ProviderSelectProps) {
  const options = IMAGE_PROVIDER_PRESETS.filter(
    (preset) => preset.recommendedFor.includes(kind) && tones.includes(preset.tone)
  );
  const active = IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === value);
  const customValue = value && !active ? value : "";
  const providerFamily = value.startsWith("replicate:")
    ? "Replicate"
    : value.startsWith("fal-ai/")
      ? "FAL"
      : "Custom";
  const loraSupport = active?.acceptsLoras || value.toLowerCase().includes("lora")
    ? "LoRA capable"
    : "No LoRA input";
  return (
    <label
      className={`grid gap-1.5 rounded-2xl border p-3.5 ${
        highlight ? "border-rose-300/35 bg-rose-500/8" : "border-white/10 bg-white/[0.02]"
      }`}
    >
      <span
        className={`text-[9px] font-semibold uppercase tracking-[0.22em] ${
          highlight ? "text-rose-100/85" : "text-white/45"
        }`}
      >
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="lilly-input !rounded-xl !py-1.5 !text-sm"
        aria-label={`${label} preset endpoint`}
        title={`Choose a saved ${label} endpoint preset.`}
      >
        {customValue && (
          <option value={customValue} className="bg-[var(--ink-800)]">
            Custom · {customValue}
          </option>
        )}
        {options.map((preset) => (
          <option key={preset.id} value={preset.endpoint} className="bg-[var(--ink-800)]">
            {preset.label}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap gap-1">
        <span className="rounded-full border border-white/10 bg-white/[0.035] px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-white/48">
          {providerFamily}
        </span>
        <span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] ${
          loraSupport === "LoRA capable"
            ? "border-rose-300/25 bg-rose-500/10 text-rose-100/75"
            : "border-white/10 bg-white/[0.035] text-white/42"
        }`}>
          {loraSupport}
        </span>
      </div>
      <details className="rounded-xl border border-white/8 bg-white/[0.015] [&_summary]:cursor-pointer">
        <summary className="px-2.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-white/42 hover:text-white/70">
          Custom endpoint override
        </summary>
        <div className="px-2.5 pb-2.5">
          <input
            value={value}
            onChange={(event) => onChange(event.target.value.trim())}
            className="lilly-input !rounded-xl !py-1.5 !text-[11px]"
            placeholder="fal-ai/model-endpoint or replicate:owner/model"
            spellCheck={false}
            aria-label={`${label} custom endpoint`}
            title={`Custom endpoint override for ${label}. Use replicate:owner/model for Replicate or fal-ai/model-endpoint for FAL.`}
          />
        </div>
      </details>
      <span className="text-[10px] leading-relaxed text-white/55">
        {active?.blurb ?? "Custom endpoint. Use replicate:owner/model for Replicate, or fal-ai/model-endpoint for FAL."}
      </span>
    </label>
  );
}
