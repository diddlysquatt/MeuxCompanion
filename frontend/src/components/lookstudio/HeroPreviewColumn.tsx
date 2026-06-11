import { useMemo } from "react";
import type { AvatarAsset } from "../../types";
import {
  EXPRESSION_PACKS,
  EXPRESSION_PACK_BY_ID,
  EXPRESSION_PALETTE,
  expressionsForPack,
  type ExpressionPackId,
} from "../../data/expressionPalette";

export type ExpressionGenerationProgress = {
  label: string;
  completed: number;
  total: number;
  current: string;
  failed: number;
};

export type ExpressionGenerationJob = { expressionKey: string; talkVariant: boolean };

export type FailedExpressionJob = {
  expressionKey: string;
  talkVariant: boolean;
  detail: string;
};

function isUsableAsset(asset: AvatarAsset | null | undefined): asset is AvatarAsset {
  return Boolean(asset && asset.image_usable !== false);
}

interface HeroPreviewColumnProps {
  characterName: string;
  activeAsset: AvatarAsset | null;
  expressionRootAsset: AvatarAsset | null;
  selectedExpressionKey: string;
  selectedExpressionPackId: ExpressionPackId;
  previewExpression: string | null;
  previewTalkingVariant: boolean;
  onSelectExpression: (key: string) => void;
  onSelectPack: (pack: ExpressionPackId) => void;
  onPreviewStage: (key: string | null, options?: { talkVariant?: boolean }) => void;
  onOpenWorkshopFor: (mode: "new_base" | "edit_selected" | "expression_pack", expressionKey?: string) => void;
  onAssignExpressionAsset: (assetId: string, expressionKey: string, options?: { talkVariant?: boolean }) => void;
  resolveAssetById: (id: string | null | undefined) => AvatarAsset | null;
}

function expressionLabel(key: string): string {
  return EXPRESSION_PALETTE.find((expression) => expression.id === key)?.label ?? key.replace(/_/g, " ");
}

function CoverageBar({
  label,
  done,
  total,
  tone,
}: {
  label: string;
  done: number;
  total: number;
  tone: "rose" | "fuchsia";
}) {
  // Pack progress reads like film frames filling in on a strip — one cell per
  // expression, lit amber/rose as each variant lands.
  const fill = tone === "rose"
    ? "bg-gradient-to-b from-amber-200 to-amber-400 shadow-[0_0_6px_rgba(255,196,110,0.5)]"
    : "bg-gradient-to-b from-rose-300 to-fuchsia-400 shadow-[0_0_6px_rgba(244,114,182,0.45)]";
  const ring = tone === "rose" ? "text-amber-100/85" : "text-fuchsia-100/85";
  return (
    <div className="flex items-center gap-2">
      <span className={`w-12 text-[10px] font-semibold uppercase tracking-[0.22em] ${ring}`}>{label}</span>
      <div
        className="flex h-2.5 flex-1 items-stretch gap-[3px] rounded-[3px] border border-black/50 bg-[#0c0906] p-[2px]"
        role="img"
        aria-label={`${done} of ${total} ${label.toLowerCase()} frames ready`}
      >
        {Array.from({ length: Math.max(total, 1) }, (_, index) => (
          <span
            key={index}
            className={`flex-1 rounded-[1.5px] transition-colors duration-300 ${index < done ? fill : "bg-white/10"}`}
          />
        ))}
      </div>
      <span className="w-12 shrink-0 text-right text-[10px] tabular-nums text-white/70">
        {done} / {total}
      </span>
    </div>
  );
}

/** Sprocket-hole edge for the expression film strip. Pure decor. */
function FilmStripEdge() {
  return (
    <div aria-hidden className="flex h-[10px] w-full items-center bg-[#0a0703]">
      <div className="h-[5px] w-full bg-[radial-gradient(circle_at_center,rgba(243,233,210,0.38)_1.5px,transparent_2px)] bg-repeat-x [background-size:11px_5px]" />
    </div>
  );
}

export function HeroPreviewColumn({
  characterName,
  activeAsset,
  expressionRootAsset,
  selectedExpressionKey,
  selectedExpressionPackId,
  previewExpression,
  previewTalkingVariant,
  onSelectExpression,
  onSelectPack,
  onPreviewStage,
  onOpenWorkshopFor,
  onAssignExpressionAsset,
  resolveAssetById,
}: HeroPreviewColumnProps) {
  const activePack = EXPRESSION_PACK_BY_ID.get(selectedExpressionPackId) ?? EXPRESSION_PACKS[0];
  const visibleExpressions = useMemo(
    () => expressionsForPack(selectedExpressionPackId),
    [selectedExpressionPackId]
  );

  const heroAsset = useMemo<AvatarAsset | null>(() => {
    if (!expressionRootAsset) return activeAsset;
    const variantId = expressionRootAsset.expression_variants?.[selectedExpressionKey];
    if (!variantId) return expressionRootAsset;
    const variant = resolveAssetById(variantId);
    return isUsableAsset(variant) ? variant : expressionRootAsset;
  }, [activeAsset, expressionRootAsset, resolveAssetById, selectedExpressionKey]);

  const expressionCoverage = useMemo(() => {
    if (!expressionRootAsset) {
      return { faces: 0, talking: 0, total: visibleExpressions.length };
    }
    const expressions = expressionRootAsset.expression_variants ?? {};
    const talks = expressionRootAsset.talk_variants ?? {};
    return {
      faces: visibleExpressions.filter((expression) => isUsableAsset(resolveAssetById(expressions[expression.id]))).length,
      talking: visibleExpressions.filter((expression) => isUsableAsset(resolveAssetById(talks[expression.id]))).length,
      total: visibleExpressions.length,
    };
  }, [expressionRootAsset, resolveAssetById, visibleExpressions]);

  const rootLabel = expressionRootAsset?.category ?? "No root";
  const showingLabel =
    heroAsset && expressionRootAsset && heroAsset.id !== expressionRootAsset.id
      ? "Expression image"
      : expressionRootAsset
        ? "Root portrait"
        : activeAsset
          ? "Active look"
          : "No image";
  const selectedHasFace = isUsableAsset(resolveAssetById(expressionRootAsset?.expression_variants?.[selectedExpressionKey]));
  const selectedHasTalk = isUsableAsset(resolveAssetById(expressionRootAsset?.talk_variants?.[selectedExpressionKey]));
  const selectedReadiness = `${selectedHasFace ? "face ready" : "face missing"} / ${
    selectedHasTalk ? "talk ready" : "talk missing"
  }`;
  const stagePreviewState = previewExpression
    ? `${expressionLabel(previewExpression)} ${previewTalkingVariant ? "talking" : "still"}`
    : "No stage preview";

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      {/* Hero portrait — large preview, centered */}
      <section className="lilly-card flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="section-label">Hero Portrait</div>
          <span className="text-[10px] uppercase tracking-[0.18em] text-white/45">
            {expressionRootAsset?.category ?? "no base set"}
          </span>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-3">
          <HeroStateChip label="Root" value={rootLabel} title="Base portrait used for expression and talking variants." />
          <HeroStateChip label="Showing" value={showingLabel} title={selectedReadiness} />
          <HeroStateChip label="Stage" value={stagePreviewState} title="Current stage preview state." />
        </div>
        {/* Lightbox table — the hero print sits on a glowing, tungsten-rimmed surface. */}
        <div className="relative mx-auto w-full max-w-[480px] rounded-[26px] border border-amber-200/15 bg-[linear-gradient(180deg,rgba(255,196,120,0.12)_0%,rgba(255,170,80,0.05)_42%,rgba(8,5,3,0.5)_100%)] p-3 shadow-[inset_0_0_46px_-14px_rgba(255,182,92,0.35),0_24px_70px_-30px_rgba(0,0,0,0.8)]">
          <div aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/60 to-transparent" />
          <div className="relative mx-auto aspect-[3/4] h-[min(42vh,420px)] max-h-[420px] w-auto max-w-full shrink-0 overflow-hidden rounded-[18px] border border-amber-200/20 bg-[rgba(10,7,4,0.7)] shadow-[0_18px_60px_-24px_rgba(255,168,76,0.55),0_0_0_1px_rgba(255,210,150,0.12)] lg:h-[min(34vh,360px)] lg:max-h-[360px]">
            {heroAsset?.local_url ? (
              <img
                src={heroAsset.local_url}
                alt={characterName}
                className="absolute inset-0 h-full w-full object-cover object-top"
                draggable={false}
              />
            ) : (
              <div className="grid h-full place-items-center px-4 text-center text-sm text-white/55">
                Pick a look from the Library on the left, or generate a new one from the Workshop on the right.
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgba(0,0,0,0.85)] via-[rgba(0,0,0,0.2)] to-transparent px-3 py-2">
              <div className="text-[9px] uppercase tracking-[0.22em] text-amber-100/55">Expression</div>
              <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-white">
                {expressionLabel(selectedExpressionKey)}
              </div>
            </div>
          </div>
        </div>

        {/* Expression Board: split coverage plus per-slot actions */}
        <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-[0.22em] text-white/45">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span>Expression Board</span>
              <select
                value={selectedExpressionPackId}
                onChange={(event) => onSelectPack(event.target.value as ExpressionPackId)}
                className="lilly-input !w-auto !rounded-lg !px-2 !py-1 !text-[10px]"
                title="Choose the expression pack shown in this board."
                aria-label="Expression pack"
              >
                {EXPRESSION_PACKS.map((pack) => (
                  <option key={pack.id} value={pack.id} className="bg-[var(--ink-800)]">
                    {pack.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => onOpenWorkshopFor("expression_pack")}
              title="Open Workshop to build missing face and talking variants for this pack."
              aria-label={`Open Workshop to build missing variants for ${activePack.label}`}
              className="inline-flex min-h-6 items-center rounded-full px-1 text-amber-200/85 transition hover:text-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            >
              Build pack →
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-white/50">{activePack.blurb}</p>
          <CoverageBar label="Faces" done={expressionCoverage.faces} total={expressionCoverage.total} tone="rose" />
          <CoverageBar label="Talk" done={expressionCoverage.talking} total={expressionCoverage.total} tone="fuchsia" />
          {/* Horizontal film strip — each expression is a frame on the strip;
              the selected frame is "circled" in amber like a marked contact print. */}
          <div className="mt-3 overflow-hidden rounded-[10px] border border-black/60 bg-[#0a0703] shadow-[0_16px_38px_-20px_rgba(0,0,0,0.95)]">
            <FilmStripEdge />
            <div className="flex items-stretch gap-1.5 overflow-x-auto px-1.5 py-1.5 scrollbar-thin scrollbar-rose">
              {visibleExpressions.map((expression) => {
                const faceAsset = resolveAssetById(expressionRootAsset?.expression_variants?.[expression.id]);
                const hasFace = isUsableAsset(faceAsset);
                const hasTalk = isUsableAsset(resolveAssetById(expressionRootAsset?.talk_variants?.[expression.id]));
                const frameImage = hasFace ? faceAsset : null;
                const selected = selectedExpressionKey === expression.id;
                return (
                  <div
                    key={`coverage-${expression.id}`}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "copy";
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const assetId = event.dataTransfer.getData("application/x-lilly-avatar-asset") || event.dataTransfer.getData("text/plain");
                      if (assetId) onAssignExpressionAsset(assetId, expression.id, { talkVariant: event.shiftKey });
                    }}
                    className={`flex w-[110px] shrink-0 flex-col rounded-[6px] border p-1 transition ${
                      selected
                        ? "border-amber-300/85 bg-amber-400/[0.07] shadow-[0_0_14px_-3px_rgba(255,196,96,0.6)]"
                        : "border-[#241a10] bg-[#120d08] hover:border-amber-200/30"
                    }`}
                    title={`${expression.label}: face ${hasFace ? "ready" : "missing"}, talking ${hasTalk ? "ready" : "missing"}. Drop an image here to assign it as a face slot; hold Shift while dropping for talk.`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectExpression(expression.id);
                        onPreviewStage(expression.id);
                      }}
                      className="block w-full overflow-hidden rounded-[4px] border border-[#e8e0cf]/15 bg-black/50 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                      title={`Preview ${expression.label}.`}
                      aria-label={`Preview ${expression.label}`}
                    >
                      {frameImage?.local_url ? (
                        <img
                          src={frameImage.local_url}
                          alt={`${expression.label} expression frame`}
                          loading="lazy"
                          decoding="async"
                          className="aspect-[4/5] w-full object-cover object-top"
                        />
                      ) : expressionRootAsset?.local_url ? (
                        <img
                          src={expressionRootAsset.local_url}
                          alt={`${expression.label} placeholder from root portrait`}
                          loading="lazy"
                          decoding="async"
                          className="aspect-[4/5] w-full object-cover object-top opacity-30 saturate-50"
                        />
                      ) : (
                        <span className="grid aspect-[4/5] w-full place-items-center px-1 text-center text-[9px] uppercase tracking-[0.16em] text-white/35">
                          No frame
                        </span>
                      )}
                    </button>
                    <div className="mt-1 truncate text-center text-[10px] font-semibold text-white/85" title={expression.label}>
                      {expression.label}
                    </div>
                    <div className="mt-0.5 flex items-center justify-center gap-1 text-[8px] font-semibold uppercase tracking-[0.14em] leading-tight">
                      <span className={hasFace ? "text-emerald-200" : "text-amber-200/85"} title={`Face ${hasFace ? "ready" : "missing"}`}>
                        Face {hasFace ? "✓" : "—"}
                      </span>
                      <span className="text-white/25">·</span>
                      <span className={hasTalk ? "text-emerald-200" : "text-amber-200/85"} title={`Talking ${hasTalk ? "ready" : "missing"}`}>
                        Talk {hasTalk ? "✓" : "—"}
                      </span>
                    </div>
                    <div className="mt-1 grid gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenWorkshopFor("expression_pack", expression.id)}
                        className="rounded-[4px] border border-amber-300/30 bg-amber-400/10 px-1.5 py-1 text-[8px] font-semibold uppercase tracking-[0.14em] text-amber-100 transition hover:bg-amber-400/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                      >
                        {hasFace && hasTalk ? "Repair" : "Generate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (expressionRootAsset) onAssignExpressionAsset(expressionRootAsset.id, expression.id, { talkVariant: true });
                        }}
                        disabled={!expressionRootAsset}
                        title="Assign the current root portrait as a talking placeholder for this slot."
                        className="rounded-[4px] border border-fuchsia-300/25 bg-fuchsia-500/10 px-1.5 py-1 text-[8px] font-semibold uppercase tracking-[0.14em] text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300/60"
                      >
                        Mark Talk
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <FilmStripEdge />
          </div>
          <div className="rounded-xl border border-white/8 bg-white/[0.015] px-3 py-2 text-[11px] text-white/58">
            Pack state: {expressionCoverage.faces > 0 || expressionCoverage.talking > 0 ? "draft / active candidates found" : "empty draft"}.
            Existing face and talking assets are shown as ready slots; missing slots stay attached to this board until generated or repaired.
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-white/[0.015] px-3 py-2 text-[11px] text-white/65">
          {selectedHasFace
            ? selectedHasTalk
              ? `${expressionLabel(selectedExpressionKey)} has both face and talking variants for this base.`
              : `${expressionLabel(selectedExpressionKey)} has a face variant — talking variant missing.`
            : `${expressionLabel(selectedExpressionKey)} has no variant yet.`}
          <button
            type="button"
            onClick={() => onOpenWorkshopFor("expression_pack", selectedExpressionKey)}
            title={`Open Workshop to build or repair ${expressionLabel(selectedExpressionKey)} variants.`}
            aria-label={`Open Workshop to build or repair ${expressionLabel(selectedExpressionKey)} variants`}
            className="ml-2 inline-flex min-h-6 items-center rounded-full px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-200/85 transition hover:text-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
          >
            Open Workshop →
          </button>
        </div>
      </section>
    </div>
  );
}

function HeroStateChip({ label, value, title }: { label: string; value: string; title: string }) {
  return (
    <div
      className="min-w-0 rounded-xl border border-white/8 bg-white/[0.018] px-2.5 py-2"
      title={title}
    >
      <div className="text-[8px] font-semibold uppercase tracking-[0.22em] text-white/38">{label}</div>
      <div className="mt-0.5 truncate text-[11px] font-semibold text-white/78">{value}</div>
    </div>
  );
}
