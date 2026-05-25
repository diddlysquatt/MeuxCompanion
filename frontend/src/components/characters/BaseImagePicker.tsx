import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { AvatarAsset, Character } from "../../types";

interface BaseImagePickerProps {
  open: boolean;
  characters: Character[];
  targetCharacterId?: string;
  assetsByCharacter: Record<string, AvatarAsset[]>;
  onClose: () => void;
  onConfirm: (asset: AvatarAsset, sourceCharacterId: string) => void;
}

export function BaseImagePicker({
  open,
  characters,
  targetCharacterId,
  assetsByCharacter,
  onClose,
  onConfirm,
}: BaseImagePickerProps) {
  const [scope, setScope] = useState<"current" | "all">("all");
  const [selectedAssetId, setSelectedAssetId] = useState<string>("");

  const options = useMemo(() => {
    const rows: Array<{ asset: AvatarAsset; character: Character | undefined }> = [];
    for (const character of characters) {
      if (scope === "current" && targetCharacterId && character.id !== targetCharacterId) continue;
      for (const asset of assetsByCharacter[character.id] ?? []) {
        if (asset.image_usable === false || asset.hidden || !asset.local_url || asset.expression_variant_of) continue;
        rows.push({ asset, character });
      }
    }
    return rows.sort((a, b) => {
      if (a.asset.is_primary !== b.asset.is_primary) return a.asset.is_primary ? -1 : 1;
      const aTs = a.asset.created_at ? Date.parse(a.asset.created_at) : 0;
      const bTs = b.asset.created_at ? Date.parse(b.asset.created_at) : 0;
      return bTs - aTs || a.asset.id.localeCompare(b.asset.id);
    });
  }, [assetsByCharacter, characters, scope, targetCharacterId]);

  const selected = options.find((row) => row.asset.id === selectedAssetId) ?? options[0] ?? null;

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[150] grid place-items-center bg-[rgba(5,6,10,0.78)] px-4 backdrop-blur-xl">
      <div className="surface-glass-strong flex max-h-[86dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px]">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div>
            <div className="section-label">Base Image Picker</div>
            <p className="mt-1 text-xs text-white/55">Confirming copies the source image into the target character by default.</p>
          </div>
          <button type="button" onClick={onClose} className="lilly-btn lilly-btn-ghost !px-3 !py-2 !text-[10px]">
            Close
          </button>
        </header>
        <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-h-0 flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`lilly-pill ${scope === "all" ? "lilly-pill-active" : ""}`}
              >
                All Characters
              </button>
              <button
                type="button"
                onClick={() => setScope("current")}
                className={`lilly-pill ${scope === "current" ? "lilly-pill-active" : ""}`}
              >
                Current Only
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-rose">
              {options.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-6 text-center text-sm text-white/55">
                  No usable base images found for this filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {options.map(({ asset, character }) => {
                    const selectedTile = selected?.asset.id === asset.id;
                    return (
                      <button
                        key={`${character?.id ?? "unknown"}:${asset.id}`}
                        type="button"
                        onClick={() => setSelectedAssetId(asset.id)}
                        className={`overflow-hidden rounded-2xl border bg-white/[0.025] text-left transition ${
                          selectedTile ? "border-rose-300/60 shadow-[0_12px_28px_-16px_rgba(255,94,143,0.8)]" : "border-white/10 hover:border-white/20"
                        }`}
                      >
                        <div className="relative aspect-[3/4] bg-black/25">
                          <img src={asset.local_url} alt={asset.prompt || asset.id} className="absolute inset-0 h-full w-full object-cover object-top" />
                        </div>
                        <div className="space-y-1 p-2">
                          <div className="truncate text-[11px] font-semibold text-white">{asset.category || "photo"}</div>
                          <div className="truncate text-[9px] uppercase tracking-[0.16em] text-white/45">
                            owned by {character?.name ?? asset.character_id ?? "unknown"}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <aside className="min-h-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
            {selected ? (
              <div className="flex h-full flex-col">
                <div className="relative h-64 bg-black/25">
                  <img src={selected.asset.local_url} alt={selected.asset.prompt || selected.asset.id} className="absolute inset-0 h-full w-full object-cover object-top" />
                </div>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div>
                    <div className="text-sm font-semibold text-white">{selected.asset.category || "Selected image"}</div>
                    <div className="mt-1 text-[11px] uppercase tracking-[0.18em] text-white/45">
                      Source: {selected.character?.name ?? selected.asset.character_id ?? "unknown"}
                    </div>
                  </div>
                  <p className="line-clamp-4 text-xs leading-relaxed text-white/55">
                    {selected.asset.prompt || "No prompt metadata on this asset."}
                  </p>
                  <div className="mt-auto grid gap-2">
                    <button
                      type="button"
                      onClick={() => onConfirm(selected.asset, selected.character?.id ?? selected.asset.character_id ?? "")}
                      className="lilly-btn lilly-btn-primary w-full !text-[11px]"
                    >
                      Copy as Base Image
                    </button>
                    <button type="button" onClick={onClose} className="lilly-btn lilly-btn-ghost w-full !text-[10px]">
                      Cancel Without Changes
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid h-full place-items-center p-4 text-center text-sm text-white/55">
                Select an image to preview copy ownership and destination.
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>,
    document.body
  );
}
