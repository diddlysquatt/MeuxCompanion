import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNowMs } from "../../hooks/useNowMs";
import type { AvatarAsset, AvatarOutfit } from "../../types";
import { getLookPackStatusLabel, normalizeLookPackStatus } from "../../lib/lookPackStatus";

const LOOK_PACK_FILTERS = [
  { id: "all", label: "All" },
  { id: "ready", label: "Ready" },
  { id: "partial", label: "Partial" },
  { id: "missing", label: "Missing" },
  { id: "broken", label: "Broken" },
  { id: "hidden", label: "Hidden" },
] as const;
type LookPackFilter = (typeof LOOK_PACK_FILTERS)[number]["id"];

const ASSET_FILTERS = [
  { id: "all", label: "All photos", title: "Show every usable base and expression image." },
  { id: "base", label: "Base looks", title: "Show base portraits only." },
  { id: "expressions", label: "Expressions", title: "Show expression and talking-frame images." },
  { id: "folder", label: "Folder images", title: "Show image files found in the folder even when metadata is missing." },
  { id: "hidden", label: "Hidden", title: "Show hidden photos." },
  { id: "broken", label: "Needs repair", title: "Show photos that failed validation or are missing from disk." },
  { id: "canonical", label: "Canonical", title: "Show canonical base looks." },
  { id: "casual", label: "Casual", title: "Show casual looks." },
  { id: "office", label: "Office", title: "Show office looks." },
  { id: "teasing", label: "Teasing", title: "Show teasing looks." },
  { id: "soft", label: "Soft", title: "Show soft looks." },
  { id: "bedroom", label: "Bedroom", title: "Show bedroom looks. 18+ category." },
  { id: "lingerie", label: "Lingerie", title: "Show lingerie looks. 18+ category." },
  { id: "beach", label: "Beach", title: "Show beach looks. 18+ category." },
] as const;
type AssetFilter = (typeof ASSET_FILTERS)[number]["id"];
const NSFW_CATEGORIES = new Set<AssetFilter>(["bedroom", "lingerie", "beach"]);

// Required talk variant count per look pack — used by the inline mini-meters on
// each saved-pack tile so they read like the hero column's coverage bars.
const REQUIRED_FACE_KEYS = 10;

interface LibraryColumnProps {
  assets: AvatarAsset[];
  outfits: AvatarOutfit[];
  activeAssetId: string | null;
  activeOutfitId: string | null;
  characterName: string;
  nsfwOn: boolean;
  outfitName: string;
  outfitTags: string;
  savingOutfit: boolean;
  deletingOutfitId: string | null;
  generatingPack: boolean;
  assetFilter: AssetFilter;
  lookPackFilter: LookPackFilter;
  onAssetFilterChange: (filter: AssetFilter) => void;
  onLookPackFilterChange: (filter: LookPackFilter) => void;
  onSelectAsset: (assetId: string) => void;
  onApplyOutfit: (outfit: AvatarOutfit) => void | Promise<void>;
  onCompleteOutfit: (outfit: AvatarOutfit) => void | Promise<void>;
  onDeleteOutfit: (outfitId: string) => void | Promise<void>;
  onSaveCurrentLook: () => void | Promise<void>;
  onOutfitNameChange: (value: string) => void;
  onOutfitTagsChange: (value: string) => void;
  // New per-asset menu actions
  expressionRootAsset: AvatarAsset | null;
  onEditAssetInWorkshop: (assetId: string) => void;
  onSaveAssetAsPack: (assetId: string) => void;
  onSetAssetPrimary: (assetId: string) => void;
  onToggleAssetHidden: (asset: AvatarAsset) => void;
  onDeleteAsset?: (assetId: string) => void;
}

export const LibraryColumn = memo(function LibraryColumn({
  assets,
  outfits,
  activeAssetId,
  activeOutfitId,
  characterName,
  nsfwOn,
  outfitName,
  outfitTags,
  savingOutfit,
  deletingOutfitId,
  generatingPack,
  assetFilter,
  lookPackFilter,
  onAssetFilterChange,
  onLookPackFilterChange,
  onSelectAsset,
  onApplyOutfit,
  onCompleteOutfit,
  onDeleteOutfit,
  onSaveCurrentLook,
  onOutfitNameChange,
  onOutfitTagsChange,
  expressionRootAsset,
  onEditAssetInWorkshop,
  onSaveAssetAsPack,
  onSetAssetPrimary,
  onToggleAssetHidden,
  onDeleteAsset,
}: LibraryColumnProps) {
  const assetById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const renderableAssets = useMemo(
    () => assets.filter((asset) => asset.image_usable !== false && !asset.hidden),
    [assets]
  );

  const filteredAssets = useMemo(() => {
    const list = assets.filter((asset) => {
      const usable = asset.image_usable !== false;
      const visible = usable && !asset.hidden;
      if (assetFilter === "all") return visible;
      if (assetFilter === "base") return visible && !asset.expression_variant_of;
      if (assetFilter === "expressions") return visible && Boolean(asset.expression_variant_of || asset.expression_key || asset.talk_variant);
      if (assetFilter === "folder") return visible && Boolean(asset.metadata_missing);
      if (assetFilter === "hidden") return Boolean(asset.hidden);
      if (assetFilter === "broken") return asset.image_usable === false;
      return visible && !asset.expression_variant_of && asset.category === assetFilter;
    });
    // Newest first so a freshly generated portrait lands at the top-left and is
    // immediately visible. Falls back to id ordering for assets without a
    // created_at timestamp.
    return list.slice().sort((a, b) => {
      const aTs = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bTs = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (aTs !== bTs) return bTs - aTs;
      return (b.id || "").localeCompare(a.id || "");
    });
  }, [assets, assetFilter]);

  // Treat anything created in the last 3 minutes as "new" so the user can spot
  // the fresh generation at a glance. Time tick keeps the badge from going stale
  // while the modal stays open without violating the pure-render rule.
  const nowMs = useNowMs(15_000);
  const newSinceMs = nowMs - 3 * 60 * 1000;

  const filteredOutfits = useMemo(() => {
    const resolveAssetById = (assetId: string | null | undefined) =>
      (assetId ? assetById.get(assetId) : null) ?? null;
    return outfits.filter((outfit) => {
      if (lookPackFilter === "all") return true;
      const previewAsset =
        resolveAssetById(outfit.preview_asset_id) ??
        resolveAssetById(outfit.expression_base_asset_id) ??
        resolveAssetById(outfit.slots.fullbody) ??
        resolveAssetById(outfit.slots.top);
      if (lookPackFilter === "hidden") return Boolean(previewAsset?.hidden);
      if (lookPackFilter === "broken") {
        const status = normalizeLookPackStatus(outfit);
        return status === "broken" || previewAsset?.image_usable === false;
      }
      return normalizeLookPackStatus(outfit) === lookPackFilter;
    });
  }, [assetById, lookPackFilter, outfits]);

  // ---- Currently Applied banner data ----
  const appliedOutfit = outfits.find((outfit) => outfit.id === activeOutfitId) ?? null;
  const appliedAsset = activeAssetId ? assetById.get(activeAssetId) ?? null : null;
  const appliedPreview =
    appliedAsset?.local_url ??
    (appliedOutfit
      ? (
          (appliedOutfit.preview_asset_id ? assetById.get(appliedOutfit.preview_asset_id) : null) ??
          (appliedOutfit.expression_base_asset_id ? assetById.get(appliedOutfit.expression_base_asset_id) : null) ??
          (appliedOutfit.slots.fullbody ? assetById.get(appliedOutfit.slots.fullbody) : null)
        )?.local_url ?? null
      : null);
  const appliedName = appliedOutfit?.name ?? appliedAsset?.category ?? "Custom look";
  const expressionRootForSave = expressionRootAsset ?? null;
  const expressionRootFaceCount = Object.keys(expressionRootForSave?.expression_variants ?? {}).length;
  const expressionRootTalkCount = Object.keys(expressionRootForSave?.talk_variants ?? {}).length;
  const formatCoverageValue = (count: number) =>
    count > REQUIRED_FACE_KEYS ? `${REQUIRED_FACE_KEYS}/${REQUIRED_FACE_KEYS}+` : `${count}/${REQUIRED_FACE_KEYS}`;
  const expressionRootState = !expressionRootForSave
    ? "No root"
    : expressionRootForSave.image_usable === false
      ? "Broken root"
      : expressionRootForSave.hidden
        ? "Hidden root"
        : `${expressionRootForSave.category ?? "Root"} ready`;
  const savePackDisabledReason = !expressionRootForSave
    ? "Pick an active ready look first."
    : expressionRootForSave.image_usable === false
      ? "Cannot save pack: the selected look is broken and needs repair."
      : expressionRootForSave.hidden
        ? "Cannot save pack: restore the selected hidden look first."
        : !outfitName.trim()
          ? "Name this pack before saving."
          : "";
  const savePackDisabled = savingOutfit || Boolean(savePackDisabledReason);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* 1. CURRENTLY APPLIED BANNER */}
      <section className="lilly-card order-1 flex items-center gap-3 !p-3">
        <div className="grid h-14 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-[rgba(6,8,14,0.55)]">
          {appliedPreview ? (
            <img src={appliedPreview} alt={appliedName} className="h-full w-full object-cover object-top" decoding="async" />
          ) : (
            <span className="text-[9px] uppercase tracking-[0.18em] text-white/40">none</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[9px] font-semibold uppercase tracking-[0.22em] text-rose-200/80">
            {appliedOutfit ? "Applied pack" : appliedAsset ? "Applied look" : "No look applied"}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold text-white">
            {appliedOutfit || appliedAsset ? appliedName : "Pick a look below to apply."}
          </div>
          {appliedAsset && (
            <button
              type="button"
              onClick={() => onEditAssetInWorkshop(appliedAsset.id)}
              title={`Open ${appliedName} in Workshop.`}
              aria-label={`Edit ${appliedName} in Workshop`}
              className="mt-1 inline-flex min-h-6 items-center rounded-full px-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-200/85 transition hover:text-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            >
              Edit this look →
            </button>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <AppliedStatePill label="Root" value={expressionRootState} />
            <AppliedStatePill label="Faces" value={formatCoverageValue(expressionRootFaceCount)} />
            <AppliedStatePill label="Talk" value={formatCoverageValue(expressionRootTalkCount)} />
          </div>
        </div>
      </section>

      {/* 2. LOOK PACKS */}
      <section className="lilly-card order-3 flex max-h-[220px] min-h-[170px] flex-none flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="section-label">Look Packs</div>
          <span className="text-[10px] uppercase tracking-[0.18em] text-white/40">
            {filteredOutfits.length}/{outfits.length}
          </span>
        </div>
        <p className="hidden text-[11px] leading-relaxed text-white/50 xl:block">
          Reusable saved outfits. Status shows whether each pack already has the required faces and talking frames.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {LOOK_PACK_FILTERS.map((filter) => {
            const active = lookPackFilter === filter.id;
            return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => onLookPackFilterChange(filter.id)}
                  title={`Show ${filter.label.toLowerCase()} look packs.`}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                    active
                      ? "border-cyan-300/45 bg-cyan-400/12 text-cyan-100"
                    : "border-white/10 bg-white/[0.02] text-white/55 hover:text-white"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
        <div className="min-h-0 space-y-2 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
          {filteredOutfits.map((outfit) => {
            const previewAsset =
              (outfit.preview_asset_id ? assetById.get(outfit.preview_asset_id) : null) ??
              (outfit.expression_base_asset_id ? assetById.get(outfit.expression_base_asset_id) : null) ??
              (outfit.slots.fullbody ? assetById.get(outfit.slots.fullbody) : null) ??
              (outfit.slots.top ? assetById.get(outfit.slots.top) : null);
            const active = outfit.id === activeOutfitId;
            const faceCount = Object.keys(outfit.expression_variants ?? {}).length;
            const talkCount = Object.keys(outfit.talk_variants ?? {}).length;
            const faceRequiredCount = Math.min(faceCount, REQUIRED_FACE_KEYS);
            const talkRequiredCount = Math.min(talkCount, REQUIRED_FACE_KEYS);
            const facePct = Math.min(100, Math.round((faceRequiredCount / REQUIRED_FACE_KEYS) * 100));
            const talkPct = Math.min(100, Math.round((talkRequiredCount / REQUIRED_FACE_KEYS) * 100));
            const status = normalizeLookPackStatus(outfit);
            const statusClass =
              status === "ready"
                ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-100"
                : status === "partial"
                  ? "border-amber-300/35 bg-amber-400/10 text-amber-100"
                  : status === "broken"
                  ? "border-rose-300/35 bg-rose-400/12 text-rose-100"
                  : "border-white/10 bg-white/[0.03] text-white/55";
            const statusTitle = getLookPackStatusTitle(outfit, status, faceCount, talkCount);
            return (
              <div
                key={outfit.id}
                className={`rounded-2xl border p-2.5 transition ${
                  active ? "border-rose-300/45 bg-rose-500/10" : "border-white/10 bg-white/[0.02]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">{outfit.name}</div>
                    <span
                      className={`mt-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.16em] ${statusClass}`}
                      title={statusTitle}
                    >
                      {getLookPackStatusLabel(status)}
                    </span>
                  </div>
                  {previewAsset?.local_url && (
                    <img
                      src={previewAsset.local_url}
                      alt={outfit.name}
                      className="h-16 w-14 shrink-0 rounded-xl object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                </div>
                {/* Two-bar coverage so the same pack tile reads like the hero column */}
                <div className="mt-2 space-y-1">
                  <CoverageRow label="Faces" pct={facePct} available={faceCount} required={REQUIRED_FACE_KEYS} tone="rose" />
                  <CoverageRow label="Talk" pct={talkPct} available={talkCount} required={REQUIRED_FACE_KEYS} tone="fuchsia" />
                </div>
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyOutfit(outfit)}
                    title={`Apply ${outfit.name} to the stage.`}
                    className="flex-1 rounded-xl border border-rose-300/45 bg-rose-500/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-100 transition hover:bg-rose-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                  >
                    Use
                  </button>
                  <OutfitOverflowMenu
                    outfit={outfit}
                    status={status}
                    generatingPack={generatingPack}
                    deletingOutfitId={deletingOutfitId}
                    onComplete={() => onCompleteOutfit(outfit)}
                    onDelete={() => onDeleteOutfit(outfit.id)}
                  />
                </div>
              </div>
            );
          })}
          {outfits.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-xs text-white/45">
              Save a few signature looks so switching between sweet, office, and spicy moods takes one click.
            </div>
          )}
          {outfits.length > 0 && filteredOutfits.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-xs text-white/45">
              No look packs match this filter.
            </div>
          )}
        </div>
      </section>

      {/* 3. LOOK LIBRARY */}
      <section className="lilly-card order-2 flex min-h-[360px] flex-[2.8] flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="section-label">Look Library</div>
          <span className="lilly-pill">
            {renderableAssets.length} ready{renderableAssets.length !== assets.length ? ` · ${assets.length} total` : ""}
          </span>
        </div>
        <p className="hidden text-[11px] leading-relaxed text-white/50 xl:block">
          Pick any generated photo for {characterName}. Base looks and expression images share one photobook; the tile menu handles base, edit, pack, hide, and delete.
        </p>
        <label className="grid gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/40">
            Photobook filter
          </span>
          <select
            value={assetFilter}
            onChange={(event) => onAssetFilterChange(event.target.value as AssetFilter)}
            className="lilly-input !rounded-xl !py-2 !text-sm"
            aria-label="Look Library photobook filter"
            title="Choose which photos to show in the Library photobook."
          >
            {ASSET_FILTERS.filter((filter) => nsfwOn || !NSFW_CATEGORIES.has(filter.id)).map((filter) => (
              <option key={filter.id} value={filter.id} className="bg-[var(--ink-800)]">
                {filter.label}
              </option>
            ))}
          </select>
          <span className="text-[10px] leading-relaxed text-white/42" title={ASSET_FILTERS.find((filter) => filter.id === assetFilter)?.title}>
            {ASSET_FILTERS.find((filter) => filter.id === assetFilter)?.title}
          </span>
        </label>
        <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-3 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
          {filteredAssets.map((asset) => {
            const active = activeAssetId === asset.id;
            const caption = (asset.prompt || "").trim().split(/\s+/).slice(0, 6).join(" ");
            const createdMs = asset.created_at ? new Date(asset.created_at).getTime() : 0;
            const isNew = createdMs > newSinceMs;
            return (
              <AssetTile
                key={asset.id}
                asset={asset}
                active={active}
                caption={caption}
                isNew={isNew}
                onSelect={() => onSelectAsset(asset.id)}
                onEdit={() => {
                  onSelectAsset(asset.id);
                  onEditAssetInWorkshop(asset.id);
                }}
                onSaveAsPack={() => onSaveAssetAsPack(asset.id)}
                onSetPrimary={() => onSetAssetPrimary(asset.id)}
                onToggleHidden={() => onToggleAssetHidden(asset)}
                onDelete={onDeleteAsset ? () => onDeleteAsset(asset.id) : undefined}
              />
            );
          })}
          {filteredAssets.length === 0 && (
            <div className="col-span-full rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/50">
              No looks in this category yet.
            </div>
          )}
        </div>
      </section>

      {/* 4. SAVE CURRENT LOOK FOOTER */}
      <section className="lilly-card order-4 space-y-2 !p-3">
        <div className="flex items-center justify-between">
          <div className="section-label">Save Active Look as a Pack</div>
          <span className="lilly-pill">{outfits.length}</span>
        </div>
        {!expressionRootForSave ? (
          <p className="text-[11px] leading-relaxed text-white/45">
            Pick a look from the library above first, then name it to save.
          </p>
        ) : (
          <>
            <input
              value={outfitName}
              onChange={(event) => onOutfitNameChange(event.target.value)}
              className="lilly-input"
              placeholder="After Hours · Office Heat · Soft Tease"
            />
            <input
              value={outfitTags}
              onChange={(event) => onOutfitTagsChange(event.target.value)}
              className="lilly-input"
              placeholder="signature, office (optional)"
            />
            <button
              type="button"
              onClick={onSaveCurrentLook}
              disabled={savePackDisabled}
              title={savePackDisabledReason || "Save the active look as a reusable pack."}
              className="lilly-btn lilly-btn-primary w-full"
            >
              {savingOutfit ? "Saving..." : "Save Look Pack"}
            </button>
            {savePackDisabledReason && (
              <p className="text-[10px] leading-relaxed text-white/45">{savePackDisabledReason}</p>
            )}
          </>
        )}
      </section>
    </div>
  );
});

function AppliedStatePill({ label, value }: { label: string; value: string }) {
  return (
    <span
      className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-white/8 bg-white/[0.025] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/55"
      title={`${label}: ${value}`}
    >
      <span className="text-white/35">{label}</span>
      <span className="truncate text-white/72">{value}</span>
    </span>
  );
}

interface CoverageRowProps {
  label: string;
  pct: number;
  available: number;
  required: number;
  tone: "rose" | "fuchsia";
}

function CoverageRow({ label, pct, available, required, tone }: CoverageRowProps) {
  const fill = tone === "rose"
    ? "bg-gradient-to-r from-rose-400 to-amber-300"
    : "bg-gradient-to-r from-fuchsia-400 to-rose-300";
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/55">{label}</span>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${fill} transition-all duration-300`} style={{ width: `${pct}%` }} />
      </div>
      <span
        className="w-24 shrink-0 text-right text-[9px] tabular-nums text-white/55"
        title={`${available} available / ${required} required`}
      >
        {available} avail / {required} req
      </span>
    </div>
  );
}

function summarizeMissingExpressions(keys: string[]) {
  if (keys.length === 0) return "no named missing expressions";
  const preview = keys.slice(0, 4).join(", ");
  return keys.length > 4 ? `${preview}, +${keys.length - 4} more` : preview;
}

function getLookPackStatusTitle(
  outfit: AvatarOutfit,
  status: ReturnType<typeof normalizeLookPackStatus>,
  faceCount: number,
  talkCount: number
) {
  const missing = outfit.look_pack_missing ?? [];
  const coverage = `${faceCount}/${REQUIRED_FACE_KEYS} face variants, ${talkCount}/${REQUIRED_FACE_KEYS} talking variants`;
  if (status === "ready") return `Look pack ready: ${coverage}.`;
  if (status === "partial") {
    return `Partial look pack: ${coverage}. Missing ${summarizeMissingExpressions(missing)}. Complete missing rebuilds only absent variants.`;
  }
  if (status === "broken") return `Broken look pack: ${coverage}. Open Repair for hidden or unusable source assets.`;
  return `Missing look pack: ${coverage}. Complete missing builds the required face and talking variants.`;
}

interface OutfitOverflowMenuProps {
  outfit: AvatarOutfit;
  status: ReturnType<typeof normalizeLookPackStatus>;
  generatingPack: boolean;
  deletingOutfitId: string | null;
  onComplete: () => void;
  onDelete: () => void;
}

function OutfitOverflowMenu({
  outfit,
  status,
  generatingPack,
  deletingOutfitId,
  onComplete,
  onDelete,
}: OutfitOverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuItemCount = status !== "ready" ? 2 : 1;
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const handler = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return undefined;
    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 160;
      const estimatedHeight = menuItemCount * 34;
      const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
      const top = rect.top >= estimatedHeight + 12
        ? rect.top - estimatedHeight - 4
        : rect.bottom + 4;
      setMenuPosition({ left, top, width });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [menuItemCount, open]);

  const isDeleting = deletingOutfitId === outfit.id;
  const missingExpressions = outfit.look_pack_missing ?? [];
  const completeTitle = generatingPack
    ? "Wait for the current pack generation to finish."
    : `Build only missing face/talking variants for ${outfit.name}: ${summarizeMissingExpressions(missingExpressions)}. Existing variants stay unchanged.`;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-white/[0.02] text-white/65 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
        aria-label={`More actions for ${outfit.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`More actions for ${outfit.name}`}
      >
        ⋮
      </button>
      {open && menuPosition && (
        <div
          role="menu"
          className="fixed z-[120] overflow-hidden rounded-xl border border-white/10 bg-[var(--ink-800)]/95 shadow-xl backdrop-blur"
          style={{ left: menuPosition.left, top: menuPosition.top, width: menuPosition.width }}
        >
          {status !== "ready" && (
            <button
              type="button"
              role="menuitem"
              disabled={generatingPack}
              aria-label={`Complete missing look-pack variants for ${outfit.name}`}
              title={completeTitle}
              onClick={() => {
                setOpen(false);
                onComplete();
              }}
              className="block w-full px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-100 transition hover:bg-amber-400/10 disabled:opacity-40"
            >
              Complete missing
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            disabled={isDeleting}
            title={isDeleting ? `Deleting ${outfit.name}...` : `Delete ${outfit.name}.`}
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            className="block w-full px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:bg-rose-500/10 disabled:opacity-40"
          >
            {isDeleting ? "Deleting..." : "Delete pack"}
          </button>
        </div>
      )}
    </div>
  );
}

interface AssetTileProps {
  asset: AvatarAsset;
  active: boolean;
  caption: string;
  isNew?: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onSaveAsPack: () => void;
  onSetPrimary: () => void;
  onToggleHidden: () => void;
  onDelete?: () => void;
}

function AssetTile({
  asset,
  active,
  caption,
  isNew,
  onSelect,
  onEdit,
  onSaveAsPack,
  onSetPrimary,
  onToggleHidden,
  onDelete,
}: AssetTileProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const assetLabel = `${asset.category || "look"}${caption ? `: ${caption}` : ""}`;
  const isExpressionImage = Boolean(asset.expression_variant_of || asset.expression_key || asset.talk_variant);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handler = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  return (
    <div
      ref={containerRef}
      className="relative min-w-0"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Select ${assetLabel}`}
        title={`Select ${asset.category || "look"}${asset.is_primary ? " base" : ""}${isExpressionImage ? " expression image" : ""}. ${caption || "Generated portrait."}`}
        className={`group relative block w-full overflow-hidden rounded-[18px] border text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
          active
            ? "border-rose-300/60 shadow-[0_8px_32px_-6px_rgba(255,94,143,0.55)]"
            : isNew
              ? "border-emerald-300/60 shadow-[0_8px_32px_-6px_rgba(74,222,128,0.45)]"
              : "border-white/10 hover:border-white/20"
        }`}
      >
        <img
          src={asset.local_url}
          alt={asset.prompt}
          loading="lazy"
          decoding="async"
          className="aspect-[4/5] w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgba(0,0,0,0.9)] via-[rgba(0,0,0,0.35)] to-transparent px-2.5 py-1.5">
          <div className="flex items-center gap-1">
            {isNew && (
              <span className="rounded-full bg-emerald-400/95 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-950 shadow">
                New
              </span>
            )}
            {asset.is_primary && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white">Base</span>
            )}
            {isExpressionImage && (
              <span className="rounded-full bg-fuchsia-500/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white">
                {asset.talk_variant ? "Talk" : "Expr"}
              </span>
            )}
            {asset.metadata_missing && (
              <span className="rounded-full bg-cyan-400/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-cyan-950">
                Folder
              </span>
            )}
            {asset.category && (
              <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/85">
                {asset.category}
              </span>
            )}
          </div>
          {caption && (
            <div className="mt-1 line-clamp-1 text-[10px] text-white/75" title={asset.prompt}>
              {caption}
            </div>
          )}
        </div>
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((value) => !value);
        }}
        className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full border border-white/10 bg-[rgba(6,8,14,0.7)] text-[14px] text-white/75 backdrop-blur transition hover:bg-[rgba(6,8,14,0.9)] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
        aria-label={`Asset actions for ${assetLabel}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={`Asset actions for ${assetLabel}`}
      >
        ⋮
      </button>
      {menuOpen && (
        <div
          role="menu"
          className="absolute left-1.5 right-1.5 top-7 z-30 overflow-hidden rounded-xl border border-white/10 bg-[var(--ink-800)]/95 shadow-xl backdrop-blur"
        >
          <AssetMenuItem
            label={asset.is_primary ? "Base image" : "Use as base"}
            title={asset.is_primary ? "This photo is already the base image." : "Use this photo as the character's base image and stage portrait."}
            disabled={asset.is_primary}
            onClick={() => {
              setMenuOpen(false);
              onSetPrimary();
            }}
          />
          <AssetMenuItem
            label="Edit"
            title="Edit this look in Workshop."
            onClick={() => {
              setMenuOpen(false);
              onEdit();
            }}
          />
          <AssetMenuItem
            label="Save pack"
            title="Save this look as a reusable Look Pack."
            onClick={() => {
              setMenuOpen(false);
              onSaveAsPack();
            }}
          />
          <AssetMenuItem
            label={asset.hidden ? "Restore" : "Hide"}
            title={asset.hidden ? "Restore this look to the visible library." : "Hide this look from the visible library."}
            onClick={() => {
              setMenuOpen(false);
              onToggleHidden();
            }}
          />
          {onDelete && (
            <AssetMenuItem
              label="Delete"
              title="Delete this photo from the local library."
              destructive
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

interface AssetMenuItemProps {
  label: string;
  onClick: () => void;
  title?: string;
  disabled?: boolean;
  destructive?: boolean;
}

function AssetMenuItem({ label, onClick, title, disabled, destructive }: AssetMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      title={title ?? label}
      className={`block w-full px-2.5 py-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.18em] transition disabled:opacity-40 ${
        destructive ? "text-rose-100 hover:bg-rose-500/15" : "text-white/80 hover:bg-white/[0.05] hover:text-white"
      }`}
    >
      {label}
    </button>
  );
}

export type { LookPackFilter, AssetFilter };
export { ASSET_FILTERS, NSFW_CATEGORIES };
