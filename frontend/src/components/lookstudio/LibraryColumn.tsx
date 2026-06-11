import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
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
  { id: "all", label: "Base sets", title: "Show usable base looks; expression images stay grouped under each base set." },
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

function isExpressionAsset(asset: AvatarAsset): boolean {
  return Boolean(asset.expression_variant_of || asset.expression_key || asset.talk_variant);
}

interface LibraryColumnProps {
  assets: AvatarAsset[];
  outfits: AvatarOutfit[];
  activeAssetId: string | null;
  activeOutfitId: string | null;
  characterId: string;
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
  onDuplicateOutfit: (outfit: AvatarOutfit) => void | Promise<void>;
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
  onDeleteAssets?: (assetIds: string[]) => void;
}

export const LibraryColumn = memo(function LibraryColumn({
  assets,
  outfits,
  activeAssetId,
  activeOutfitId,
  characterId,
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
  onDuplicateOutfit,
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
  onDeleteAssets,
}: LibraryColumnProps) {
  const [detailOutfitId, setDetailOutfitId] = useState<string | null>(null);
  const [assetSetRootId, setAssetSetRootId] = useState<string | null>(null);
  const assetById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const renderableAssets = useMemo(
    () => assets.filter((asset) => asset.image_usable !== false && !asset.hidden),
    [assets]
  );
  const renderableBaseAssets = useMemo(
    () => renderableAssets.filter((asset) => !isExpressionAsset(asset)),
    [renderableAssets]
  );
  const renderableVariantCount = renderableAssets.length - renderableBaseAssets.length;
  const variantGroups = useMemo(() => {
    const groups = new Map<string, AvatarAsset[]>();
    for (const asset of assets) {
      const rootId = asset.expression_variant_of;
      if (!rootId) continue;
      const group = groups.get(rootId) ?? [];
      group.push(asset);
      groups.set(rootId, group);
    }
    for (const [rootId, group] of groups.entries()) {
      groups.set(
        rootId,
        group.slice().sort((a, b) => {
          const aTalk = a.talk_variant ? 1 : 0;
          const bTalk = b.talk_variant ? 1 : 0;
          if (aTalk !== bTalk) return aTalk - bTalk;
          return (a.expression_key || a.id).localeCompare(b.expression_key || b.id);
        })
      );
    }
    return groups;
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const list = assets.filter((asset) => {
      const usable = asset.image_usable !== false;
      const visible = usable && !asset.hidden;
      const expressionImage = isExpressionAsset(asset);
      if (assetFilter === "all") return visible && !expressionImage;
      if (assetFilter === "base") return visible && !expressionImage;
      if (assetFilter === "expressions") return visible && expressionImage;
      if (assetFilter === "folder") return visible && Boolean(asset.metadata_missing);
      if (assetFilter === "hidden") return Boolean(asset.hidden);
      if (assetFilter === "broken") return asset.image_usable === false;
      return visible && !expressionImage && asset.category === assetFilter;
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
  const selectedSetRoot = assetSetRootId ? assetById.get(assetSetRootId) ?? null : null;
  const selectedSetVariants = selectedSetRoot ? variantGroups.get(selectedSetRoot.id) ?? [] : [];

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
  const detailOutfit = detailOutfitId ? outfits.find((outfit) => outfit.id === detailOutfitId) ?? null : null;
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
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      {/* 1. CURRENTLY APPLIED BANNER */}
      <section className="lilly-card order-2 flex items-center gap-2.5 !p-2.5">
        <div className="grid h-11 w-10 shrink-0 -rotate-[1.6deg] place-items-center overflow-hidden rounded-[4px] border-2 border-[#efe6d2]/85 bg-[rgba(10,7,4,0.6)] shadow-[0_5px_12px_-4px_rgba(0,0,0,0.85)]">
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
          <div className="mt-1.5 flex flex-wrap gap-1">
            <AppliedStatePill label="Root" value={expressionRootState} />
            <AppliedStatePill label="Faces" value={formatCoverageValue(expressionRootFaceCount)} />
            <AppliedStatePill label="Talk" value={formatCoverageValue(expressionRootTalkCount)} />
          </div>
        </div>
      </section>

      {/* 2. LOOK PACKS */}
      <details className="lilly-card order-3 flex-none !p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <span className="section-label">Saved Look Packs</span>
          <span className="text-[10px] uppercase tracking-[0.18em] text-white/40">
            {filteredOutfits.length}/{outfits.length}
          </span>
        </summary>
        <p className="hidden text-[11px] leading-relaxed text-white/50">
          Reusable saved outfits. Status shows whether each pack already has the required faces and talking frames.
        </p>
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-thin scrollbar-rose">
          {LOOK_PACK_FILTERS.map((filter) => {
            const active = lookPackFilter === filter.id;
            return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => onLookPackFilterChange(filter.id)}
                  title={`Show ${filter.label.toLowerCase()} look packs.`}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    active
                      ? "border-amber-300/45 bg-amber-400/12 text-amber-100"
                    : "border-white/10 bg-white/[0.02] text-white/55 hover:text-white"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
        <div className="mt-2 max-h-[260px] min-h-0 space-y-2 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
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
                className={`relative rounded-2xl border p-2.5 transition ${
                  active
                    ? "border-amber-300/55 bg-amber-400/[0.08] shadow-[0_0_18px_-6px_rgba(255,196,96,0.45)]"
                    : "border-white/10 bg-white/[0.02]"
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
                      className="h-16 w-14 shrink-0 rotate-[1.4deg] rounded-[4px] border-2 border-[#efe6d2]/85 object-cover shadow-[0_5px_12px_-4px_rgba(0,0,0,0.85)]"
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
                    className="flex-1 rounded-xl border border-amber-300/45 bg-amber-400/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100 transition hover:bg-amber-400/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                  >
                    Use
                  </button>
                  <OutfitOverflowMenu
                    outfit={outfit}
                    status={status}
                    generatingPack={generatingPack}
                    deletingOutfitId={deletingOutfitId}
                    onDetails={() => setDetailOutfitId(outfit.id)}
                    onComplete={() => onCompleteOutfit(outfit)}
                    onDuplicate={() => onDuplicateOutfit(outfit)}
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
      </details>

      {/* 3. LOOK LIBRARY */}
      <section className="lilly-card order-1 flex min-h-[520px] flex-[1_1_auto] flex-col gap-2.5 !p-3">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_210px]">
          <div className="min-w-0">
            <div className="section-label">Look Library</div>
            <div className="mt-1 truncate text-[11px] text-white/45">
              {renderableBaseAssets.length} base sets · {renderableVariantCount} expression/talk images grouped
            </div>
          </div>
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
        </div>
        <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2.5 overflow-y-auto rounded-xl border border-amber-100/8 bg-[linear-gradient(180deg,rgba(20,15,10,0.55),rgba(10,7,4,0.65))] p-2 pr-2 shadow-[inset_0_1px_0_rgba(255,218,170,0.05)] scrollbar-thin scrollbar-rose">
          {filteredAssets.map((asset, index) => {
            const active = activeAssetId === asset.id;
            const caption = (asset.prompt || "").trim().split(/\s+/).slice(0, 6).join(" ");
            const createdMs = asset.created_at ? new Date(asset.created_at).getTime() : 0;
            const isNew = createdMs > newSinceMs;
            const variantCount = variantGroups.get(asset.id)?.length ?? 0;
            return (
              <AssetTile
                key={asset.id}
                asset={asset}
                active={active}
                caption={caption}
                isNew={isNew}
                variantCount={variantCount}
                frameIndex={index}
                currentCharacterId={characterId}
                characterName={characterName}
                onSelect={() => onSelectAsset(asset.id)}
                onOpenSet={() => setAssetSetRootId(asset.id)}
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
        {selectedSetRoot && (
          <AssetSetDialog
            root={selectedSetRoot}
            variants={selectedSetVariants}
            currentCharacterId={characterId}
            characterName={characterName}
            onClose={() => setAssetSetRootId(null)}
            onSelect={(assetId) => {
              onSelectAsset(assetId);
              setAssetSetRootId(null);
            }}
            onEdit={(assetId) => {
              onSelectAsset(assetId);
              onEditAssetInWorkshop(assetId);
            }}
            onToggleHidden={(asset) => onToggleAssetHidden(asset)}
            onDeleteAsset={onDeleteAsset}
            onDeleteAssets={onDeleteAssets}
          />
        )}
      </section>

      {/* 4. SAVE CURRENT LOOK FOOTER */}
      <details className="lilly-card order-4 group space-y-2 !p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <span className="section-label">Save Active Look as a Pack</span>
          <span className="lilly-pill">{outfits.length}</span>
        </summary>
        <div className="pt-2">
          {!expressionRootForSave ? (
            <p className="text-[11px] leading-relaxed text-white/45">
              Pick a look from the library above first, then name it to save.
            </p>
          ) : (
            <div className="space-y-2">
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
            </div>
          )}
        </div>
      </details>
      {detailOutfit && (
        <LookPackDetailDialog
          outfit={detailOutfit}
          assetById={assetById}
          active={detailOutfit.id === activeOutfitId}
          generatingPack={generatingPack}
          deleting={deletingOutfitId === detailOutfit.id}
          onClose={() => setDetailOutfitId(null)}
          onApply={() => onApplyOutfit(detailOutfit)}
          onComplete={() => onCompleteOutfit(detailOutfit)}
          onDuplicate={() => onDuplicateOutfit(detailOutfit)}
          onArchive={() => onDeleteOutfit(detailOutfit.id)}
        />
      )}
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

interface LookPackDetailDialogProps {
  outfit: AvatarOutfit;
  assetById: Map<string, AvatarAsset>;
  active: boolean;
  generatingPack: boolean;
  deleting: boolean;
  onClose: () => void;
  onApply: () => void | Promise<void>;
  onComplete: () => void | Promise<void>;
  onDuplicate: () => void | Promise<void>;
  onArchive: () => void | Promise<void>;
}

function LookPackDetailDialog({
  outfit,
  assetById,
  active,
  generatingPack,
  deleting,
  onClose,
  onApply,
  onComplete,
  onDuplicate,
  onArchive,
}: LookPackDetailDialogProps) {
  const baseAsset =
    (outfit.expression_base_asset_id ? assetById.get(outfit.expression_base_asset_id) : null) ??
    (outfit.preview_asset_id ? assetById.get(outfit.preview_asset_id) : null) ??
    (outfit.slots.fullbody ? assetById.get(outfit.slots.fullbody) : null) ??
    null;
  const coverAsset =
    (outfit.preview_asset_id ? assetById.get(outfit.preview_asset_id) : null) ??
    baseAsset ??
    (outfit.slots.top ? assetById.get(outfit.slots.top) : null) ??
    null;
  const faceCount = Object.keys(outfit.expression_variants ?? {}).length;
  const talkCount = Object.keys(outfit.talk_variants ?? {}).length;
  const status = normalizeLookPackStatus(outfit);
  const missing = outfit.look_pack_missing ?? [];
  const archivedTitle = "Archive removes the saved pack reference only; image assets remain in the local library.";

  const handleArchive = () => {
    const confirmed = window.confirm(`Archive ${outfit.name}? ${archivedTitle}`);
    if (!confirmed) return;
    void onArchive();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-[rgba(6,8,14,0.72)] px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${outfit.name} Look Pack detail`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="max-h-[86vh] w-full max-w-[760px] overflow-hidden rounded-2xl border border-white/10 bg-[var(--ink-900)] shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-rose-200/75">Look Pack Detail</div>
            <h3 className="mt-1 truncate text-lg font-semibold text-white">{outfit.name}</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/60">
                {getLookPackStatusLabel(status)}
              </span>
              {active && (
                <span className="rounded-full border border-rose-300/35 bg-rose-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-rose-100">
                  Active
                </span>
              )}
              {outfit.tags.map((tag) => (
                <span key={tag} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] uppercase tracking-[0.16em] text-white/45">
                  {tag}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/70 transition hover:bg-white/10 hover:text-white"
            aria-label="Close Look Pack detail"
            title="Close"
          >
            ×
          </button>
        </header>
        <div className="grid max-h-[calc(86vh-92px)] gap-4 overflow-y-auto p-5 scrollbar-thin scrollbar-rose md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
              <div className="px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Cover</div>
              {coverAsset?.local_url ? (
                <img src={coverAsset.local_url} alt={`${outfit.name} cover`} className="aspect-[4/5] w-full object-cover object-top" />
              ) : (
                <div className="grid aspect-[4/5] place-items-center px-4 text-center text-[11px] text-white/45">No cover image</div>
              )}
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
              <div className="px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-white/45">Base</div>
              {baseAsset?.local_url ? (
                <img src={baseAsset.local_url} alt={`${outfit.name} base`} className="aspect-[4/5] w-full object-cover object-top" />
              ) : (
                <div className="grid aspect-[4/5] place-items-center px-4 text-center text-[11px] text-white/45">No base image</div>
              )}
            </div>
          </div>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <CoverageSummaryCard label="Expression coverage" value={`${faceCount}/${REQUIRED_FACE_KEYS}`} />
              <CoverageSummaryCard label="Talk coverage" value={`${talkCount}/${REQUIRED_FACE_KEYS}`} />
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Generation History</div>
              <div className="mt-2 grid gap-1.5 text-[11px] leading-relaxed text-white/55">
                <div>Base asset: <span className="text-white/75">{baseAsset?.id ?? "none"}</span></div>
                <div>Cover asset: <span className="text-white/75">{coverAsset?.id ?? "none"}</span></div>
                <div>Updated: <span className="text-white/75">{outfit.updated_at ?? "unknown"}</span></div>
                <div>Missing: <span className="text-white/75">{missing.length ? summarizeMissingExpressions(missing) : "none"}</span></div>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">Actions</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void onApply()} className="lilly-btn lilly-btn-primary !text-[10px]">
                  Activate
                </button>
                <button type="button" disabled={generatingPack || status === "ready"} onClick={() => void onComplete()} className="lilly-btn lilly-btn-ghost !text-[10px] disabled:opacity-45">
                  Edit / Complete
                </button>
                <button type="button" onClick={() => void onDuplicate()} className="lilly-btn lilly-btn-ghost !text-[10px]">
                  Duplicate
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleArchive}
                  title={archivedTitle}
                  className="lilly-btn lilly-btn-ghost !border-rose-300/30 !text-[10px] !text-rose-100 disabled:opacity-45"
                >
                  {deleting ? "Archiving..." : "Archive"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function CoverageSummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-3 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/45">{label}</div>
      <div className="mt-1 text-lg font-semibold text-white">{value}</div>
    </div>
  );
}

interface OutfitOverflowMenuProps {
  outfit: AvatarOutfit;
  status: ReturnType<typeof normalizeLookPackStatus>;
  generatingPack: boolean;
  deletingOutfitId: string | null;
  onDetails: () => void;
  onComplete: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

function OutfitOverflowMenu({
  outfit,
  status,
  generatingPack,
  deletingOutfitId,
  onDetails,
  onComplete,
  onDuplicate,
  onDelete,
}: OutfitOverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuItemCount = status !== "ready" ? 4 : 3;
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
          <button
            type="button"
            role="menuitem"
            aria-label={`Open detail view for ${outfit.name}`}
            title={`Open ${outfit.name} detail view.`}
            onClick={() => {
              setOpen(false);
              onDetails();
            }}
            className="block w-full px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75 transition hover:bg-white/5 hover:text-white"
          >
            Details
          </button>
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
            aria-label={`Duplicate ${outfit.name}`}
            title={`Duplicate ${outfit.name} as a new Look Pack.`}
            onClick={() => {
              setOpen(false);
              onDuplicate();
            }}
            className="block w-full px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100 transition hover:bg-cyan-400/10"
          >
            Duplicate
          </button>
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

/** Sprocket-hole strip for the contact-sheet / film-frame tiles. Pure decor. */
function FilmEdge({ frameLabel }: { frameLabel?: string }) {
  return (
    <div aria-hidden className="relative flex h-[11px] w-full items-center overflow-hidden bg-[#0a0703]">
      <div className="h-[5px] w-full bg-[radial-gradient(circle_at_center,rgba(243,233,210,0.38)_1.4px,transparent_1.9px)] bg-repeat-x [background-size:10px_5px]" />
      {frameLabel && (
        <span className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-[#0a0703] pl-1 font-mono text-[7px] font-semibold tracking-[0.18em] text-amber-200/80">
          {frameLabel}
        </span>
      )}
    </div>
  );
}

/** Grease-pencil style selection ring drawn over the active contact-sheet frame. */
function GreasePencilRing() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-[3px] z-10 rotate-[-1.1deg] rounded-[14px] border-[2.5px] border-amber-300/90 shadow-[0_0_16px_-2px_rgba(255,196,96,0.55)] [filter:blur(0.4px)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-[5px] z-10 rotate-[0.9deg] rounded-[16px] border border-amber-200/45 [filter:blur(0.3px)]"
      />
    </>
  );
}

interface AssetTileProps {
  asset: AvatarAsset;
  active: boolean;
  caption: string;
  isNew?: boolean;
  variantCount: number;
  frameIndex?: number;
  currentCharacterId: string;
  characterName: string;
  onSelect: () => void;
  onOpenSet: () => void;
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
  variantCount,
  frameIndex,
  currentCharacterId,
  characterName,
  onSelect,
  onOpenSet,
  onEdit,
  onSaveAsPack,
  onSetPrimary,
  onToggleHidden,
  onDelete,
}: AssetTileProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const assetLabel = `${asset.category || "look"}${caption ? `: ${caption}` : ""}`;
  const isExpressionImage = isExpressionAsset(asset);
  const ownershipChips = buildAssetOwnershipChips(asset, currentCharacterId, characterName);
  const frameLabel = typeof frameIndex === "number" ? `#${String(frameIndex + 1).padStart(2, "0")}` : undefined;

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
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "copy";
          event.dataTransfer.setData("application/x-lilly-avatar-asset", asset.id);
          event.dataTransfer.setData("text/plain", asset.id);
        }}
        onClick={onSelect}
        aria-label={`Select ${assetLabel}`}
        title={`Select ${asset.category || "look"}${asset.is_primary ? " base" : ""}${isExpressionImage ? " expression image" : ""}. ${caption || "Generated portrait."}`}
        className={`group relative block w-full overflow-hidden rounded-[10px] border bg-[#15100a] text-left shadow-[0_10px_26px_-14px_rgba(0,0,0,0.85)] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
          active
            ? "border-amber-300/60 shadow-[0_8px_32px_-6px_rgba(255,184,96,0.5)]"
            : isNew
              ? "border-emerald-300/60 shadow-[0_8px_32px_-6px_rgba(74,222,128,0.45)]"
              : "border-[#2a2014] hover:border-amber-200/35"
        }`}
      >
        <FilmEdge />
        <div className="relative border-y border-[#e8e0cf]/15">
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
            {asset.asset_role === "draft_generation" && !asset.is_primary && (
              <span className="rounded-full bg-cyan-400/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-cyan-950">
                Draft
              </span>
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
            <div className="mt-1 flex flex-wrap gap-1">
              {ownershipChips.map((chip) => (
                <span
                  key={`${chip.kind}:${chip.label}`}
                  title={chip.title}
                  className={`max-w-full truncate rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.14em] ${chip.className}`}
                >
                  {chip.label}
                </span>
              ))}
            </div>
          </div>
        </div>
        <FilmEdge frameLabel={frameLabel} />
      </button>
      {active && <GreasePencilRing />}
      {!isExpressionImage && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenSet();
          }}
          className="absolute left-1.5 top-[15px] rounded-full border border-amber-200/25 bg-[rgba(18,12,6,0.78)] px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-amber-50 shadow backdrop-blur transition hover:bg-amber-400/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
          title={`Open this base set with ${variantCount} expression/talking variant${variantCount === 1 ? "" : "s"}.`}
        >
          Set {variantCount}
        </button>
      )}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((value) => !value);
        }}
        className="absolute right-1.5 top-[15px] grid h-7 w-7 place-items-center rounded-full border border-white/10 bg-[rgba(14,9,5,0.72)] text-[14px] text-white/75 backdrop-blur transition hover:bg-[rgba(14,9,5,0.92)] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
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

interface AssetSetDialogProps {
  root: AvatarAsset;
  variants: AvatarAsset[];
  currentCharacterId: string;
  characterName: string;
  onClose: () => void;
  onSelect: (assetId: string) => void;
  onEdit: (assetId: string) => void;
  onToggleHidden: (asset: AvatarAsset) => void;
  onDeleteAsset?: (assetId: string) => void;
  onDeleteAssets?: (assetIds: string[]) => void;
}

function AssetSetDialog({
  root,
  variants,
  currentCharacterId,
  characterName,
  onClose,
  onSelect,
  onEdit,
  onToggleHidden,
  onDeleteAsset,
  onDeleteAssets,
}: AssetSetDialogProps) {
  const allSetAssets = [root, ...variants];
  const visibleVariants = variants.filter((asset) => asset.image_usable !== false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectedCount = selectedIds.size;
  const bulkDeleteDisabled = selectedCount === 0 || !onDeleteAssets;

  const toggleSelection = (assetId: string, extend: boolean) => {
    setSelectedIds((current) => {
      const next = extend ? new Set(current) : new Set<string>();
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  };

  const deleteSelected = () => {
    if (!onDeleteAssets || selectedIds.size === 0) return;
    onDeleteAssets(Array.from(selectedIds));
    setSelectedIds(new Set());
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/72 px-4 py-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`${root.category || "Base"} image set`}>
      <div className="flex max-h-[90vh] w-full max-w-6xl min-h-0 flex-col overflow-hidden rounded-2xl border border-white/12 bg-[var(--ink-900)] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <div className="section-label">Base Image Set</div>
            <div className="mt-1 truncate text-sm font-semibold text-white">
              {root.category || "look"} · {visibleVariants.length} variant{visibleVariants.length === 1 ? "" : "s"}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
              {selectedCount} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              disabled={selectedCount === 0}
              className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/65 transition hover:text-white disabled:opacity-35"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={deleteSelected}
              disabled={bulkDeleteDisabled}
              className="rounded-full border border-rose-300/35 bg-rose-500/12 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-35"
              title={onDeleteAssets ? "Delete selected images in one request." : "Bulk delete is not available."}
            >
              Delete selected
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            aria-label="Close base image set"
            title="Close"
          >
            ×
          </button>
        </div>
        <div className="grid min-h-0 flex-1 gap-4 overflow-hidden p-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
            <AssetSetCard
              asset={root}
              currentCharacterId={currentCharacterId}
              characterName={characterName}
              isRoot
              selected={selectedIds.has(root.id)}
              onSelect={() => onSelect(root.id)}
              onToggleSelect={(event) => toggleSelection(root.id, event.ctrlKey || event.metaKey || event.shiftKey)}
              onEdit={() => onEdit(root.id)}
              onToggleHidden={() => onToggleHidden(root)}
              onDelete={onDeleteAsset ? () => onDeleteAsset(root.id) : undefined}
            />
          </div>
          <div className="min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
            {variants.length > 0 ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3">
                {allSetAssets.slice(1).map((asset) => (
                  <AssetSetCard
                    key={asset.id}
                    asset={asset}
                    currentCharacterId={currentCharacterId}
                    characterName={characterName}
                    selected={selectedIds.has(asset.id)}
                    onSelect={() => onSelect(asset.id)}
                    onToggleSelect={(event) => toggleSelection(asset.id, event.ctrlKey || event.metaKey || event.shiftKey)}
                    onEdit={() => onEdit(asset.id)}
                    onToggleHidden={() => onToggleHidden(asset)}
                    onDelete={onDeleteAsset ? () => onDeleteAsset(asset.id) : undefined}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/12 px-4 py-10 text-center text-xs text-white/50">
                No expression or talking frames are attached to this base image yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface AssetSetCardProps {
  asset: AvatarAsset;
  currentCharacterId: string;
  characterName: string;
  isRoot?: boolean;
  selected?: boolean;
  onSelect: () => void;
  onToggleSelect: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onEdit: () => void;
  onToggleHidden: () => void;
  onDelete?: () => void;
}

function AssetSetCard({
  asset,
  currentCharacterId,
  characterName,
  isRoot,
  selected,
  onSelect,
  onToggleSelect,
  onEdit,
  onToggleHidden,
  onDelete,
}: AssetSetCardProps) {
  const chips = buildAssetOwnershipChips(asset, currentCharacterId, characterName);
  const label = isRoot
    ? "Base"
    : asset.talk_variant
      ? `Talk · ${asset.expression_key || "frame"}`
      : `Face · ${asset.expression_key || "expression"}`;
  return (
    <div
      className={`min-w-0 rounded-2xl border p-2 transition ${
        selected
          ? "border-rose-300/60 bg-rose-500/12"
          : isRoot
            ? "border-cyan-200/25 bg-cyan-400/10"
            : "border-white/10 bg-white/[0.025]"
      }`}
    >
      {asset.local_url && asset.image_usable !== false ? (
        <button
          type="button"
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey) {
              onToggleSelect(event);
              return;
            }
            onSelect();
          }}
          className="block w-full overflow-hidden rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
          title="Select this image. Ctrl-click or Shift-click to select multiple for deletion."
        >
          <img src={asset.local_url} alt={asset.prompt} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover object-top" />
        </button>
      ) : (
        <div className="flex aspect-[4/5] w-full items-center justify-center rounded-xl border border-dashed border-amber-300/30 bg-amber-400/10 px-2 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-100">
          {asset.image_status ?? "unusable"}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/75">
          {label}
        </span>
        {asset.hidden && (
          <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-amber-100">
            Hidden
          </span>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-white/50">{asset.prompt}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {chips.map((chip) => (
          <span key={`${asset.id}:${chip.kind}:${chip.label}`} title={chip.title} className={`max-w-full truncate rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.12em] ${chip.className}`}>
            {chip.label}
          </span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1">
        <button type="button" onClick={onToggleSelect} className={`rounded-lg border px-1.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] transition ${selected ? "border-rose-300/35 bg-rose-500/15 text-rose-100" : "border-white/10 bg-white/[0.04] text-white/70 hover:text-white"}`}>
          {selected ? "Selected" : "Select"}
        </button>
        <button type="button" onClick={onEdit} className="rounded-lg border border-white/10 bg-white/[0.04] px-1.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/70 transition hover:text-white">
          Edit
        </button>
        <button type="button" onClick={onToggleHidden} className="rounded-lg border border-white/10 bg-white/[0.04] px-1.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/70 transition hover:text-white">
          {asset.hidden ? "Restore" : "Hide"}
        </button>
      </div>
      <div className="mt-1 grid grid-cols-1">
        <button type="button" disabled={!onDelete} onClick={onDelete} className="rounded-lg border border-rose-300/20 bg-rose-500/10 px-1.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-rose-100 transition hover:bg-rose-500/18 disabled:opacity-35">
          Delete
        </button>
      </div>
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

function formatOwnerId(value: string | null | undefined, fallback: string) {
  const normalized = String(value || "").trim();
  if (!normalized) return fallback;
  return normalized
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function buildAssetOwnershipChips(asset: AvatarAsset, currentCharacterId: string, characterName: string) {
  const ownerId = String(asset.character_id || "").trim();
  const originId = String(asset.origin_character_id || "").trim();
  const ownerCurrent = ownerId && ownerId === currentCharacterId;
  const ownerLabel = ownerCurrent
    ? `Owned by ${characterName}`
    : ownerId
      ? `Owned by ${formatOwnerId(ownerId, "Unknown")}`
      : "Owner unknown";
  const chips = [
    {
      kind: "owner",
      label: ownerLabel,
      title: ownerId
        ? `Asset owner: ${ownerId}`
        : "This asset is missing explicit character ownership metadata.",
      className: ownerCurrent
        ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-100"
        : "border-amber-300/25 bg-amber-400/10 text-amber-100",
    },
  ];
  if (originId && originId !== ownerId) {
    chips.push({
      kind: "origin",
      label: `Copied from ${formatOwnerId(originId, "Unknown")}`,
      title: `Copied from ${originId}${asset.origin_asset_id ? ` / ${asset.origin_asset_id}` : ""}`,
      className: "border-cyan-300/25 bg-cyan-400/10 text-cyan-100",
    });
  }
  if (!ownerId) {
    chips.push({
      kind: "orphan",
      label: asset.metadata_missing ? "Folder only" : "Orphan check",
      title: asset.metadata_missing
        ? "Found from the folder without full metadata."
        : "This asset should be reviewed for owner metadata.",
      className: "border-white/12 bg-white/[0.06] text-white/70",
    });
  } else if (!ownerCurrent) {
    chips.push({
      kind: "compatibility",
      label: "Review owner",
      title: `This asset belongs to ${ownerId}, not the current character ${currentCharacterId}.`,
      className: "border-amber-300/25 bg-amber-400/10 text-amber-100",
    });
  } else {
    chips.push({
      kind: "compatibility",
      label: "Compatible",
      title: `This asset belongs to the current character ${currentCharacterId}.`,
      className: "border-white/10 bg-white/[0.05] text-white/70",
    });
  }
  return chips;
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
