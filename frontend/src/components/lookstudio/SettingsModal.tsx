import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarAsset, LillySettings, RepairQueueItem } from "../../types";
import {
  IMAGE_PROVIDER_PRESETS,
  extractPirateConceptTokens,
  isPirateEndpoint,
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
  characterId: string;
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
  onUpdateAssetMeta: (assetId: string, patch: { hidden?: boolean; is_primary?: boolean; category?: string; slot?: string; repair_dismissed?: boolean }) => Promise<void> | void;
  onRetryAsset: (asset: AvatarAsset) => Promise<void> | void;
  onRepairQueueChanged?: () => Promise<void> | void;
}

export function SettingsModal({
  open,
  initialSection = "provider",
  characterId,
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
  onRepairQueueChanged,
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
  const [draftGraydientKey, setDraftGraydientKey] = useState("");
  const [showGraydientKey, setShowGraydientKey] = useState(false);

  const [loraLibrary, setLoraLibrary] = useState<NsfwLoraPreset[]>(() => loadLoraLibrary());
  const [loraSelection, setLoraSelection] = useState<SelectedLora[]>(() => loadLoraSelection());
  const [customLoraPath, setCustomLoraPath] = useState("");
  const [customLoraScale, setCustomLoraScale] = useState(0.85);
  const [localLoraPath, setLocalLoraPath] = useState("");
  const [localLoraState, setLocalLoraState] = useState<"idle" | "importing" | "ok" | "err">("idle");
  const [localLoraError, setLocalLoraError] = useState("");
  const [loraCategoryFilter, setLoraCategoryFilter] = useState<string>("all");
  const [selectedLoraPresetId, setSelectedLoraPresetId] = useState("");
  const [repairQueue, setRepairQueue] = useState<RepairQueueItem[]>([]);
  const [repairLoading, setRepairLoading] = useState(false);
  const [clearingRepair, setClearingRepair] = useState(false);
  const [repairError, setRepairError] = useState("");
  const [pirateTelegramStatus, setPirateTelegramStatus] = useState<NonNullable<LillySettings["graydient"]>["telegram"] | null>(settings?.graydient?.telegram ?? null);
  const [pirateTelegramNotice, setPirateTelegramNotice] = useState<{ kind: "info" | "success" | "error"; message: string } | null>(null);
  const [draftPirateTelegramEnabled, setDraftPirateTelegramEnabled] = useState(Boolean(settings?.graydient?.telegram?.enabled));
  const [draftPirateTelegramAutoSend, setDraftPirateTelegramAutoSend] = useState(Boolean(settings?.graydient?.telegram?.auto_send));
  const [draftPirateTelegramBot, setDraftPirateTelegramBot] = useState(settings?.graydient?.telegram?.bot_username || "piratediffusion_bot");
  const [draftPirateTelegramApiId, setDraftPirateTelegramApiId] = useState("");
  const [draftPirateTelegramApiHash, setDraftPirateTelegramApiHash] = useState("");
  const [draftPirateTelegramPhone, setDraftPirateTelegramPhone] = useState("");
  const [draftPirateTelegramCode, setDraftPirateTelegramCode] = useState("");
  const [draftPirateTelegramPassword, setDraftPirateTelegramPassword] = useState("");
  const [pirateTelegramBusy, setPirateTelegramBusy] = useState<"idle" | "saving" | "code" | "login">("idle");

  const savedGraydientKey = settings?.graydient?.api_key ?? null;

  const providerDirty =
    draftSfwBase !== (settings?.avatar?.default_model || sfwBasePreset.endpoint) ||
    draftNsfwBase !== (settings?.avatar?.nsfw_default_model || nsfwBasePreset.endpoint) ||
    draftSfwEdit !== (settings?.avatar?.edit_model || sfwEditPreset.endpoint) ||
    draftNsfwEdit !== (settings?.avatar?.nsfw_edit_model || nsfwEditPreset.endpoint) ||
    Boolean(draftGraydientKey.trim());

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
      setPirateTelegramStatus(settings?.graydient?.telegram ?? null);
      setDraftPirateTelegramEnabled(Boolean(settings?.graydient?.telegram?.enabled));
      setDraftPirateTelegramAutoSend(Boolean(settings?.graydient?.telegram?.auto_send));
      setDraftPirateTelegramBot(settings?.graydient?.telegram?.bot_username || "piratediffusion_bot");
    }, 0);
    return () => window.clearTimeout(syncTimer);
  }, [
    settings?.avatar?.default_model,
    settings?.avatar?.edit_model,
    settings?.avatar?.nsfw_default_model,
    settings?.avatar?.nsfw_edit_model,
    settings?.graydient?.telegram,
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

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setRepairLoading(true);
    setRepairError("");
    (async () => {
      try {
        const response = await fetch(`/api/avatar/repair-queue?character_id=${encodeURIComponent(characterId)}`);
        const data = (await response.json().catch(() => ({}))) as { queue?: RepairQueueItem[]; detail?: string };
        if (!response.ok) throw new Error(data.detail || "Repair queue unavailable");
        if (!cancelled) setRepairQueue(Array.isArray(data.queue) ? data.queue : []);
      } catch (error) {
        if (!cancelled) {
          setRepairQueue([]);
          setRepairError(error instanceof Error ? error.message : "Repair queue unavailable.");
        }
      } finally {
        if (!cancelled) setRepairLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [characterId, open]);

  // Focus management + body scroll lock + Esc handler.
  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus();
    };
  }, [open]);

  const refreshPirateTelegramStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/image/pirate/telegram/status");
      const data = (await response.json().catch(() => ({}))) as NonNullable<LillySettings["graydient"]>["telegram"] & { detail?: string };
      if (!response.ok) throw new Error(data.detail || "Telegram status unavailable.");
      setPirateTelegramStatus(data);
      return data;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Telegram status unavailable.";
      setPirateTelegramStatus((current) => ({ ...(current || {}), error: message }));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshPirateTelegramStatus();
  }, [open, refreshPirateTelegramStatus]);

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
            compatibleCategories: preset.compatibleCategories,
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
    const label = extractPirateConceptTokens(path)[0] || path.split("/").pop() || "custom concept";
    const next: SelectedLora[] = [
      ...loraSelection,
      { id, label, path, scale: customLoraScale, category: "custom", modelFamily: "unknown" },
    ];
    setLoraSelection(next);
    const nextLibrary: NsfwLoraPreset[] = [
      ...loraLibrary,
      { id, label, path, defaultScale: customLoraScale, source: "user", blurb: "Custom Pirate concept tokens.", category: "custom", modelFamily: "unknown" },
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
      provider: "graydient",
      default_model: draftSfwBase || "graydient:render",
      nsfw_default_model: draftNsfwBase || "graydient:render",
      edit_model: draftSfwEdit || "graydient:render",
      nsfw_edit_model: draftNsfwEdit || "graydient:render",
    };
    await onSaveAvatarSettings(patch);
    if (draftGraydientKey.trim()) {
      await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          graydient: {
            enabled: true,
            api_key: draftGraydientKey.trim(),
            base_url: settings?.graydient?.base_url || "https://app.graydient.ai/api/v3",
            mode: settings?.graydient?.mode || "api",
          },
        }),
      });
    }
    setDraftGraydientKey("");
  }, [draftGraydientKey, draftNsfwBase, draftNsfwEdit, draftSfwBase, draftSfwEdit, onSaveAvatarSettings, settings?.graydient?.base_url, settings?.graydient?.mode]);

  const savePirateTelegramConfig = useCallback(async () => {
    if (pirateTelegramBusy !== "idle") return;
    setPirateTelegramBusy("saving");
    setPirateTelegramNotice(null);
    const telegramPatch: Record<string, unknown> = {
      enabled: draftPirateTelegramEnabled,
      auto_send: draftPirateTelegramAutoSend,
      bot_username: draftPirateTelegramBot.trim().replace(/^@/, "") || "piratediffusion_bot",
    };
    if (draftPirateTelegramApiId.trim()) telegramPatch.api_id = Number(draftPirateTelegramApiId.trim());
    if (draftPirateTelegramApiHash.trim()) telegramPatch.api_hash = draftPirateTelegramApiHash.trim();
    if (draftPirateTelegramPhone.trim()) telegramPatch.phone = draftPirateTelegramPhone.trim();
    try {
      const response = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          graydient: {
            enabled: true,
            telegram: telegramPatch,
          },
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { detail?: string };
      if (!response.ok) throw new Error(data.detail || "Telegram bridge settings failed to save.");
      setDraftPirateTelegramApiId("");
      setDraftPirateTelegramApiHash("");
      setDraftPirateTelegramPhone("");
      await refreshPirateTelegramStatus();
      setPirateTelegramNotice({ kind: "success", message: "Telegram bridge settings saved." });
    } catch (error) {
      setPirateTelegramNotice({ kind: "error", message: error instanceof Error ? error.message : "Telegram bridge settings failed to save." });
    } finally {
      setPirateTelegramBusy("idle");
    }
  }, [
    draftPirateTelegramApiHash,
    draftPirateTelegramApiId,
    draftPirateTelegramAutoSend,
    draftPirateTelegramBot,
    draftPirateTelegramEnabled,
    draftPirateTelegramPhone,
    pirateTelegramBusy,
    refreshPirateTelegramStatus,
  ]);

  const requestPirateTelegramCode = useCallback(async () => {
    if (pirateTelegramBusy !== "idle") return;
    setPirateTelegramBusy("code");
    setPirateTelegramNotice(null);
    try {
      const response = await fetch("/api/image/pirate/telegram/login-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_id: draftPirateTelegramApiId.trim() ? Number(draftPirateTelegramApiId.trim()) : undefined,
          api_hash: draftPirateTelegramApiHash.trim() || undefined,
          phone: draftPirateTelegramPhone.trim() || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { detail?: string };
      if (!response.ok) throw new Error(data.detail || "Telegram login code failed.");
      setPirateTelegramNotice({ kind: "success", message: "Telegram sent a login code. Enter it here to authorize the local session." });
    } catch (error) {
      setPirateTelegramNotice({ kind: "error", message: error instanceof Error ? error.message : "Telegram login code failed." });
    } finally {
      setPirateTelegramBusy("idle");
    }
  }, [draftPirateTelegramApiHash, draftPirateTelegramApiId, draftPirateTelegramPhone, pirateTelegramBusy]);

  const completePirateTelegramLogin = useCallback(async () => {
    if (pirateTelegramBusy !== "idle" || !draftPirateTelegramCode.trim()) return;
    setPirateTelegramBusy("login");
    setPirateTelegramNotice(null);
    try {
      const response = await fetch("/api/image/pirate/telegram/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: draftPirateTelegramCode.trim(),
          password: draftPirateTelegramPassword.trim() || undefined,
          phone: draftPirateTelegramPhone.trim() || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { detail?: string };
      if (!response.ok) throw new Error(data.detail || "Telegram login failed.");
      setDraftPirateTelegramCode("");
      setDraftPirateTelegramPassword("");
      await refreshPirateTelegramStatus();
      setPirateTelegramNotice({ kind: "success", message: "Telegram session authorized. Pirate image requests can now be sent from chat." });
    } catch (error) {
      setPirateTelegramNotice({ kind: "error", message: error instanceof Error ? error.message : "Telegram login failed." });
    } finally {
      setPirateTelegramBusy("idle");
    }
  }, [draftPirateTelegramCode, draftPirateTelegramPassword, draftPirateTelegramPhone, pirateTelegramBusy, refreshPirateTelegramStatus]);

  const sortedHealthAssets = useMemo(() => avatarHealthAssets.slice(0, 12), [avatarHealthAssets]);
  const visibleRepairQueue = useMemo(() => repairQueue.slice(0, 18), [repairQueue]);
  const clearRepairQueue = useCallback(async () => {
    if (repairQueue.length === 0 || clearingRepair) return;
    const itemIds = repairQueue.map((item) => item.item_id).filter(Boolean);
    const assetIds = Array.from(
      new Set(repairQueue.map((item) => item.asset_id).filter((assetId): assetId is string => Boolean(assetId)))
    );
    setClearingRepair(true);
    setRepairError("");
    try {
      const response = await fetch("/api/avatar/repair-queue/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ character_id: characterId, item_ids: itemIds, asset_ids: assetIds }),
      });
      const data = (await response.json().catch(() => ({}))) as { detail?: string };
      if (!response.ok) throw new Error(data.detail || "Could not clear repair items.");
      const dismissed = new Set(itemIds);
      setRepairQueue((prev) => prev.filter((item) => !dismissed.has(item.item_id)));
      await onRepairQueueChanged?.();
    } catch (error) {
      setRepairError(error instanceof Error ? error.message : "Could not clear repair items.");
    } finally {
      setClearingRepair(false);
    }
  }, [characterId, clearingRepair, onRepairQueueChanged, repairQueue]);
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
  const selectedLoraPreset = useMemo(
    () => filteredLoraLibrary.find((preset) => preset.id === selectedLoraPresetId) ?? filteredLoraLibrary[0] ?? null,
    [filteredLoraLibrary, selectedLoraPresetId]
  );
  useEffect(() => {
    if (!selectedLoraPreset && filteredLoraLibrary[0]) {
      setSelectedLoraPresetId(filteredLoraLibrary[0].id);
    }
  }, [filteredLoraLibrary, selectedLoraPreset]);

  const deleteLoraPreset = useCallback(
    (presetId: string) => {
      const nextLibrary = loraLibrary.filter((preset) => preset.id !== presetId);
      const nextSelection = loraSelection.filter((entry) => entry.id !== presetId);
      setLoraLibrary(nextLibrary);
      setLoraSelection(nextSelection);
      setSelectedLoraPresetId(nextLibrary[0]?.id ?? "");
      persistLoras(nextLibrary, nextSelection);
    },
    [loraLibrary, loraSelection, persistLoras]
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
                Pirate {savedGraydientKey ? "set" : "command only"}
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
            <section className="rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.06] p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-cyan-100/80">Pirate Diffusion / Graydient</div>
                  <div className="mt-0.5 text-[11px] text-white/55">
                    Official Graydient API route plus a Telegram command fallback. Character image requests are stored as Pirate drafts before import.
                  </div>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] ${
                  savedGraydientKey
                    ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-100"
                    : "border-amber-300/35 bg-amber-400/10 text-amber-100"
                }`}>
                  {savedGraydientKey ? "api set" : "command only"}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <MiniFact label="API" value={savedGraydientKey ? "set" : "missing"} />
                <MiniFact label="Mode" value={settings?.graydient?.mode || "api"} />
                <MiniFact label="Size" value={settings?.graydient?.default_size || "1024x1024"} />
              </div>
              <p className="mt-2 rounded-xl border border-white/8 bg-black/10 px-2.5 py-1.5 text-[10px] leading-relaxed text-white/55">
                Use the Pirate provider presets below to route new looks, remixes, and chat image requests through Graydient. If the token is missing, LillyCompanion still builds the exact Telegram command to paste into @piratediffusion_bot.
              </p>
              <div className="mt-2 rounded-xl border border-cyan-300/15 bg-black/15 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-100/75">Telegram bot bridge</div>
                    <div className="mt-0.5 text-[10px] text-white/50">
                      Sends commands to your Hybrid/Pirate bot chat and imports returned images as drafts.
                    </div>
                    <a
                      href="https://my.telegram.org/apps"
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex text-[10px] font-semibold text-cyan-100 underline decoration-cyan-100/35 underline-offset-4"
                      title="Open Telegram's app page to create or view the API ID and API hash for this bridge."
                    >
                      Get Telegram API ID/hash
                    </a>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] ${
                    pirateTelegramStatus?.authorized
                      ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-100"
                      : "border-amber-300/35 bg-amber-400/10 text-amber-100"
                  }`}>
                    {pirateTelegramStatus?.authorized ? "authorized" : "login needed"}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2 py-1.5 text-[10px] text-white/65">
                    <input
                      type="checkbox"
                      checked={draftPirateTelegramEnabled}
                      onChange={(event) => setDraftPirateTelegramEnabled(event.target.checked)}
                    />
                    Enable Telegram bridge
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2 py-1.5 text-[10px] text-white/65">
                    <input
                      type="checkbox"
                      checked={draftPirateTelegramAutoSend}
                      onChange={(event) => setDraftPirateTelegramAutoSend(event.target.checked)}
                    />
                    Auto-send image requests
                  </label>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input
                    value={draftPirateTelegramBot}
                    onChange={(event) => setDraftPirateTelegramBot(event.target.value)}
                    className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white outline-none"
                    placeholder="piratediffusion_bot"
                    title="Telegram bot username."
                  />
                  <input
                    value={draftPirateTelegramApiId}
                    onChange={(event) => setDraftPirateTelegramApiId(event.target.value)}
                    className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white outline-none"
                    placeholder={pirateTelegramStatus?.has_api_id ? "API ID saved" : "Telegram API ID"}
                    title="Telegram API ID from my.telegram.org/apps."
                  />
                  <input
                    value={draftPirateTelegramApiHash}
                    onChange={(event) => setDraftPirateTelegramApiHash(event.target.value)}
                    className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white outline-none"
                    placeholder={pirateTelegramStatus?.has_api_hash ? "API hash saved" : "Telegram API hash"}
                    type="password"
                    title="Telegram API hash from my.telegram.org/apps."
                  />
                  <input
                    value={draftPirateTelegramPhone}
                    onChange={(event) => setDraftPirateTelegramPhone(event.target.value)}
                    className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white outline-none"
                    placeholder={pirateTelegramStatus?.has_phone ? "Phone saved" : "+15551234567"}
                    title="Telegram account phone number for the user session."
                  />
                  <input
                    value={draftPirateTelegramCode}
                    onChange={(event) => setDraftPirateTelegramCode(event.target.value)}
                    className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white outline-none"
                    placeholder="Telegram login code"
                    title="Code sent by Telegram."
                  />
                  <input
                    value={draftPirateTelegramPassword}
                    onChange={(event) => setDraftPirateTelegramPassword(event.target.value)}
                    className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white outline-none"
                    placeholder="2FA password if needed"
                    type="password"
                    title="Telegram two-step password, only if your account asks for it."
                  />
                </div>
                <div className="mt-2 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.06] px-2.5 py-1.5 text-[10px] leading-relaxed text-cyan-50/75">
                  Use your Telegram user API ID/hash from my.telegram.org/apps, not a Telegram bot token. The bridge logs in as your Telegram account so it can talk to the Hybrid/Pirate bot and read the images it sends back.
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={savePirateTelegramConfig}
                    disabled={pirateTelegramBusy !== "idle"}
                    className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-50 disabled:opacity-40"
                  >
                    Save bridge
                  </button>
                  <button
                    type="button"
                    onClick={requestPirateTelegramCode}
                    disabled={pirateTelegramBusy !== "idle"}
                    className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70 disabled:opacity-40"
                  >
                    Send code
                  </button>
                  <button
                    type="button"
                    onClick={completePirateTelegramLogin}
                    disabled={pirateTelegramBusy !== "idle" || !draftPirateTelegramCode.trim()}
                    className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-50 disabled:opacity-40"
                  >
                    Authorize
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshPirateTelegramStatus()}
                    disabled={pirateTelegramBusy !== "idle"}
                    className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70 disabled:opacity-40"
                  >
                    Refresh
                  </button>
                </div>
                {pirateTelegramNotice && (
                  <div className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[10px] ${
                    pirateTelegramNotice.kind === "error"
                      ? "border-rose-300/30 bg-rose-400/10 text-rose-50"
                      : pirateTelegramNotice.kind === "success"
                        ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-50"
                        : "border-cyan-300/30 bg-cyan-400/10 text-cyan-50"
                  }`}>
                    {pirateTelegramNotice.message}
                  </div>
                )}
                {pirateTelegramStatus?.error && (
                  <div className="mt-2 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2.5 py-1.5 text-[10px] text-amber-50/80">
                    {pirateTelegramStatus.error}
                  </div>
                )}
              </div>
            </section>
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
              open={!savedGraydientKey}
              className="rounded-2xl border border-white/10 bg-white/[0.02] [&_summary]:cursor-pointer"
            >
              <summary className="flex items-center justify-between gap-2 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55 hover:text-white">
                <span>Provider token</span>
                <span className="text-[9px] text-white/35">
                  Pirate {savedGraydientKey ? "set" : "optional"}
                </span>
              </summary>
              <div className="grid gap-2 px-3 pb-3">
                <div className="flex gap-1.5">
                  <input
                    type={showGraydientKey ? "text" : "password"}
                    value={draftGraydientKey}
                    onChange={(event) => setDraftGraydientKey(event.target.value)}
                    placeholder={savedGraydientKey ? "Graydient key set — paste to replace" : "Graydient / Pirate API token"}
                    aria-label="Graydient API token"
                    title={savedGraydientKey ? "Graydient API token is already saved. Paste a new token here only to replace it." : "Paste the Graydient API token used for Pirate Diffusion render jobs."}
                    className="lilly-input !rounded-xl !py-2 !text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGraydientKey((value) => !value)}
                    aria-label={showGraydientKey ? "Hide Graydient API token" : "Show Graydient API token"}
                    title={showGraydientKey ? "Hide the Graydient token field." : "Show the Graydient token field."}
                    className="lilly-btn lilly-btn-ghost !px-2.5 !py-1.5 !text-[10px] !tracking-[0.18em]"
                  >
                    {showGraydientKey ? "hide" : "show"}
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
              Image generation routes through Pirate Diffusion / Graydient. With an API token set, looks render via the Graydient API; otherwise LillyCompanion builds the exact Telegram command to paste into @piratediffusion_bot.
            </p>
          </section>

          {/* LORA STACK */}
          <section className="space-y-3 rounded-2xl border border-white/8 bg-white/[0.015] p-4">
            <div className="flex items-center justify-between">
              <div className="section-label">Concept Stack</div>
              <span className={`text-[9px] uppercase tracking-[0.22em] ${baseAcceptsLoras ? "text-rose-200" : "text-white/35"}`}>
                {baseAcceptsLoras ? `${loraSelection.length} active` : "base ignores"}
              </span>
            </div>
            {!baseAcceptsLoras && (
              <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                The current base ({activeBasePreset.label}) does not append Pirate concept tokens. Switch to a Pirate render route above to use this stack.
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
                      aria-label={`Remove ${entry.label} from the concept stack`}
                      title={`Remove ${entry.label} from the active concept stack.`}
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
                  No concept tokens stacked. Pick from the seed list below or paste custom Pirate tokens.
                </div>
              )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Seed library</div>
                <select
                  value={loraCategoryFilter}
                  onChange={(event) => setLoraCategoryFilter(event.target.value)}
                  className="lilly-input max-w-[180px] !rounded-xl !py-1.5 !text-[11px]"
                  aria-label="Concept token category filter"
                  title="Filter the concept seed dropdown by category."
                >
                  {loraCategories.map((category) => (
                    <option key={category} value={category} className="bg-[var(--ink-800)]">
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                {selectedLoraPreset ? (
                  <div className="space-y-2">
                    <select
                      value={selectedLoraPreset.id}
                      onChange={(event) => setSelectedLoraPresetId(event.target.value)}
                      className="lilly-input !rounded-xl !py-2 !text-sm"
                      aria-label="Concept token seed preset"
                      title="Choose a Pirate concept seed to add, inspect, or delete."
                    >
                      {filteredLoraLibrary.map((preset) => (
                        <option key={preset.id} value={preset.id} className="bg-[var(--ink-800)]">
                          {preset.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex flex-wrap gap-1">
                      <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                        {selectedLoraPreset.category || "custom"}
                      </span>
                      <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                        {selectedLoraPreset.modelFamily || "flux"}
                      </span>
                      <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                        {selectedLoraPreset.compatibleCategories?.length
                          ? selectedLoraPreset.compatibleCategories.join(", ")
                          : "any model"}
                      </span>
                      <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-white/45">
                        {loraSelection.some((entry) => entry.id === selectedLoraPreset.id) ? "stacked" : selectedLoraPreset.path ? "ready" : "blank"}
                      </span>
                    </div>
                    <div className="line-clamp-2 text-[10px] leading-relaxed text-white/45">{selectedLoraPreset.blurb}</div>
                    <div className="truncate text-[9px] text-white/35" title={selectedLoraPreset.path || selectedLoraPreset.source}>
                      {selectedLoraPreset.path || selectedLoraPreset.source}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => addLoraFromPreset(selectedLoraPreset)}
                        disabled={!selectedLoraPreset.path || loraSelection.some((entry) => entry.id === selectedLoraPreset.id)}
                        className="lilly-btn lilly-btn-ghost !text-[11px]"
                        aria-label={`Add ${selectedLoraPreset.label} to concept stack`}
                        title={
                          loraSelection.some((entry) => entry.id === selectedLoraPreset.id)
                            ? `${selectedLoraPreset.label} is already in the active concept stack.`
                            : selectedLoraPreset.path
                              ? `Add ${selectedLoraPreset.label} to the active concept stack.`
                              : `${selectedLoraPreset.label} has no Pirate token yet. Paste custom concept tokens below to use this slot.`
                        }
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteLoraPreset(selectedLoraPreset.id)}
                        className="lilly-btn lilly-btn-ghost !border-rose-300/30 !text-[11px] !text-rose-100"
                        aria-label={`Delete ${selectedLoraPreset.label} from concept library`}
                        title={`Delete ${selectedLoraPreset.label} from the concept seed library and active stack.`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-center text-[11px] text-white/45">
                    No concept seeds in this category.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Custom Pirate Tokens</div>
              <input
                value={customLoraPath}
                onChange={(event) => setCustomLoraPath(event.target.value)}
                className="lilly-input"
                placeholder="<concept-name-xl:0.35> <another-token:0.25>"
                aria-label="Custom Pirate concept tokens"
                title="Paste Pirate Diffusion concept tokens in angle brackets."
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
                  title={`Set the strength for the custom concept tokens before adding them. Current scale ${customLoraScale.toFixed(2)}.`}
                />
                <span className="w-10 text-right tabular-nums text-white/80">{customLoraScale.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={addCustomLora}
                disabled={!customLoraPath.trim()}
                title={customLoraPath.trim() ? "Add these custom Pirate concept tokens to the active stack." : "Paste a custom Pirate token first."}
                className="lilly-btn lilly-btn-ghost w-full !text-[11px]"
              >
                Add to stack
              </button>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Legacy local .safetensors</div>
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
                title="Legacy archive path only. Pirate Diffusion jobs send angle-bracket concept tokens, not local files."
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
                      ? "Import this legacy local LoRA file and add it to the active stack."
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
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Repair Queue v1</div>
                <div className="flex items-center gap-2">
                  <span className="text-[9px] uppercase tracking-[0.18em] text-white/35">
                    {repairLoading ? "loading" : `${repairQueue.length} item${repairQueue.length === 1 ? "" : "s"}`}
                  </span>
                  <button
                    type="button"
                    disabled={repairQueue.length === 0 || clearingRepair || repairLoading}
                    onClick={() => void clearRepairQueue()}
                    title="Dismiss the current repair queue without deleting any local image files."
                    className="rounded-full border border-white/10 bg-white/[0.035] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/65 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
                  >
                    {clearingRepair ? "Clearing" : "Clear list"}
                  </button>
                </div>
              </div>
              {repairError && (
                <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                  {repairError}
                </div>
              )}
              {visibleRepairQueue.length > 0 ? (
                <div className="space-y-2">
                  {visibleRepairQueue.map((item) => (
                    <RepairQueueItemCard
                      key={item.item_id}
                      item={item}
                      busy={Boolean(item.asset_id && savingAssetMetaId === item.asset_id) || editing}
                      onUpdateAssetMeta={onUpdateAssetMeta}
                    />
                  ))}
                  {repairQueue.length > visibleRepairQueue.length && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/50">
                      {repairQueue.length - visibleRepairQueue.length} more repair items are available after this page.
                    </div>
                  )}
                </div>
              ) : !repairLoading ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-white/55">
                  No hidden, broken, orphan, missing face-slot, or missing talk-frame items found.
                </div>
              ) : null}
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

function repairKindLabel(kind: string) {
  return kind
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function MiniFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/8 bg-black/15 px-2 py-1.5" title={`${label}: ${value}`}>
      <div className="text-[8px] font-semibold uppercase tracking-[0.18em] text-white/40">{label}</div>
      <div className="mt-0.5 truncate text-[10px] font-semibold text-white/80">{value}</div>
    </div>
  );
}

function RepairQueueItemCard({
  item,
  busy,
  onUpdateAssetMeta,
}: {
  item: RepairQueueItem;
  busy: boolean;
  onUpdateAssetMeta: (assetId: string, patch: { hidden?: boolean; is_primary?: boolean; category?: string; slot?: string; repair_dismissed?: boolean }) => Promise<void> | void;
}) {
  const tone =
    item.severity === "blocked"
      ? "border-rose-300/35 bg-rose-500/10"
      : item.severity === "missing"
        ? "border-amber-300/30 bg-amber-400/10"
        : "border-white/10 bg-white/[0.02]";
  const assetId = item.asset_id || (typeof item.affects?.asset_id === "string" ? item.affects.asset_id : "");

  const runAction = (actionId: string) => {
    if (!assetId) return;
    if (actionId === "restore") void onUpdateAssetMeta(assetId, { hidden: false });
    if (actionId === "hide") void onUpdateAssetMeta(assetId, { hidden: true });
  };

  return (
    <div className={`rounded-2xl border p-3 ${tone}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-white/50">
              {repairKindLabel(item.kind)}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-white/40">
              {item.severity}
            </span>
          </div>
          <div className="mt-1 truncate text-[12px] font-semibold text-white">{item.label}</div>
          <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-white/55" title={item.detail}>
            {item.detail}
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {item.actions.map((action) => {
          const canRunInline = Boolean(assetId && ["restore", "hide"].includes(action.id));
          const disabled = busy || !canRunInline;
          return (
            <button
              key={action.id}
              type="button"
              disabled={disabled}
              onClick={() => runAction(action.id)}
              title={
                action.requires_confirmation
                  ? `${action.label} requires explicit confirmation before it can touch files.`
                  : canRunInline
                    ? action.label
                    : `${action.label} is listed for workflow clarity; full action wiring is staged behind the safe repair queue.`
              }
              className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/65 transition hover:text-white disabled:opacity-45"
            >
              {action.label}
              {action.requires_confirmation ? "!" : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ProviderSelect({ label, value, onChange, kind, tones, highlight }: ProviderSelectProps) {
  const options = IMAGE_PROVIDER_PRESETS.filter(
    (preset) => preset.recommendedFor.includes(kind) && tones.includes(preset.tone)
  );
  const active = IMAGE_PROVIDER_PRESETS.find((preset) => preset.endpoint === value);
  const customValue = value && !active ? value : "";
  const providerFamily = isPirateEndpoint(value) ? "Pirate" : "Custom";
  const loraSupport = active?.acceptsLoras || value.toLowerCase().includes("lora")
    ? "Concept tokens"
    : "No token stack";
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
          loraSupport === "Concept tokens"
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
            placeholder="graydient:render or graydient:skill"
            spellCheck={false}
            aria-label={`${label} custom endpoint`}
            title={`Custom endpoint override for ${label}. Use a graydient:render or graydient:skill value.`}
          />
        </div>
      </details>
      <span className="text-[10px] leading-relaxed text-white/55">
        {active?.blurb ?? "Custom endpoint. Use a graydient:render or graydient:skill value."}
      </span>
    </label>
  );
}
