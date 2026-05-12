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
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const fill = tone === "rose"
    ? "bg-gradient-to-r from-rose-400 to-amber-300"
    : "bg-gradient-to-r from-fuchsia-400 to-rose-300";
  const ring = tone === "rose" ? "text-rose-100/85" : "text-fuchsia-100/85";
  return (
    <div className="flex items-center gap-2">
      <span className={`w-12 text-[10px] font-semibold uppercase tracking-[0.22em] ${ring}`}>{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${fill} transition-all duration-300`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-12 shrink-0 text-right text-[10px] tabular-nums text-white/70">
        {done} / {total}
      </span>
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

  const selectedHasFace = isUsableAsset(resolveAssetById(expressionRootAsset?.expression_variants?.[selectedExpressionKey]));
  const selectedHasTalk = isUsableAsset(resolveAssetById(expressionRootAsset?.talk_variants?.[selectedExpressionKey]));
  const rootLabel = expressionRootAsset?.category ?? "No root";
  const showingLabel =
    heroAsset && expressionRootAsset && heroAsset.id !== expressionRootAsset.id
      ? "Expression image"
      : expressionRootAsset
        ? "Root portrait"
        : activeAsset
          ? "Active look"
          : "No image";
  const selectedReadiness = `${selectedHasFace ? "face ready" : "face missing"} / ${
    selectedHasTalk ? "talk ready" : "talk missing"
  }`;
  const stagePreviewState = previewExpression
    ? `${expressionLabel(previewExpression)} ${previewTalkingVariant ? "talking" : "still"}`
    : "No stage preview";
  const previewStageTitle = expressionRootAsset
    ? "Preview this expression on the stage."
    : "Pick a ready base portrait before previewing expressions.";
  const previewTalkingTitle = expressionRootAsset
    ? "Preview this expression's talking variant on the stage."
    : "Pick a ready base portrait before previewing talking variants.";
  const clearPreviewTitle = previewExpression
    ? "Clear the current stage expression preview."
    : "No stage expression preview is active.";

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
        <div className="relative mx-auto aspect-[3/4] h-[min(42vh,420px)] max-h-[420px] w-auto max-w-full shrink-0 overflow-hidden rounded-[28px] border border-white/10 bg-[rgba(6,8,14,0.65)] shadow-[0_22px_70px_-34px_rgba(255,94,143,0.65)] lg:h-[min(34vh,360px)] lg:max-h-[360px]">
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
            <div className="text-[9px] uppercase tracking-[0.22em] text-white/45">Expression</div>
            <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-white">
              {expressionLabel(selectedExpressionKey)}
            </div>
          </div>
        </div>

        {/* Split coverage: face vs talk */}
        <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.22em] text-white/45">
            <span>Coverage · {activePack.label}</span>
            <button
              type="button"
              onClick={() => onOpenWorkshopFor("expression_pack")}
              title="Open Workshop to build missing face and talking variants for this pack."
              aria-label={`Open Workshop to build missing variants for ${activePack.label}`}
              className="inline-flex min-h-6 items-center rounded-full px-1 text-rose-200/85 transition hover:text-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
            >
              Build pack →
            </button>
          </div>
          <CoverageBar label="Faces" done={expressionCoverage.faces} total={expressionCoverage.total} tone="rose" />
          <CoverageBar label="Talk" done={expressionCoverage.talking} total={expressionCoverage.total} tone="fuchsia" />
          <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {visibleExpressions.map((expression) => {
              const hasFace = isUsableAsset(resolveAssetById(expressionRootAsset?.expression_variants?.[expression.id]));
              const hasTalk = isUsableAsset(resolveAssetById(expressionRootAsset?.talk_variants?.[expression.id]));
              return (
                <button
                  key={`coverage-${expression.id}`}
                  type="button"
                  onClick={() => {
                    onSelectExpression(expression.id);
                    onPreviewStage(expression.id);
                  }}
                  className="flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-left transition hover:border-white/20 hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                  title={`${expression.label}: face ${hasFace ? "ready" : "missing"}, talking ${hasTalk ? "ready" : "missing"}`}
                >
                  <span className="min-w-0 truncate text-[11px] font-semibold text-white/75">
                    {expression.label}
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-1 text-[9px] font-semibold uppercase tracking-[0.16em] leading-tight">
                    <span className={hasFace ? "text-emerald-200" : "text-amber-200"}>Face {hasFace ? "Ready" : "Missing"}</span>
                    <span className="text-white/25">·</span>
                    <span className={hasTalk ? "text-emerald-200" : "text-amber-200"}>Talk {hasTalk ? "Ready" : "Missing"}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Stage controls */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!expressionRootAsset}
            onClick={() => onPreviewStage(selectedExpressionKey)}
            title={previewStageTitle}
            className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:text-white disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
          >
            Preview Stage
          </button>
          <button
            type="button"
            disabled={!expressionRootAsset}
            onClick={() => onPreviewStage(selectedExpressionKey, { talkVariant: true })}
            title={previewTalkingTitle}
            className="rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300/60"
          >
            Preview Talking
          </button>
          <button
            type="button"
            disabled={!previewExpression}
            onClick={() => onPreviewStage(null)}
            title={clearPreviewTitle}
            className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/60 transition hover:text-white disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
          >
            Clear
          </button>
        </div>
        {previewExpression && (
          <div className="rounded-xl border border-rose-300/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-50/90">
            Stage locked to <span className="font-semibold">{expressionLabel(previewExpression)}</span>
            {previewTalkingVariant ? " · talking" : " · still"}.
          </div>
        )}
      </section>

      {/* Expression chip strip — pure picker, no generators (those live in Workshop) */}
      <section className="lilly-card flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="section-label">Pick Expression</div>
          <label className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-white/45">
            <span>Pack</span>
            <select
              value={selectedExpressionPackId}
              onChange={(event) => onSelectPack(event.target.value as ExpressionPackId)}
              className="lilly-input !w-auto !rounded-xl !py-1.5 !text-xs"
              title="Filter the expression strip by pack"
            >
              {EXPRESSION_PACKS.map((pack) => (
                <option key={pack.id} value={pack.id} className="bg-[var(--ink-800)]">
                  {pack.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-[11px] leading-relaxed text-white/55">{activePack.blurb}</p>
        <div className="flex flex-wrap gap-1.5">
          {visibleExpressions.map((expression) => {
            const hasFace = isUsableAsset(resolveAssetById(expressionRootAsset?.expression_variants?.[expression.id]));
            const hasTalk = isUsableAsset(resolveAssetById(expressionRootAsset?.talk_variants?.[expression.id]));
            const active = selectedExpressionKey === expression.id;
            return (
              <button
                key={expression.id}
                type="button"
                onClick={() => {
                  onSelectExpression(expression.id);
                  onPreviewStage(expression.id);
                }}
                className={`rounded-full border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60 ${
                  active
                    ? "border-rose-300/55 bg-rose-500/15 text-rose-100"
                    : "border-white/10 bg-white/[0.02] text-white/65 hover:text-white"
                }`}
                title={expression.blurb}
              >
                {expression.label}
                <span className="ml-1 text-[9px] text-white/45">
                  {hasFace ? "●" : "○"}{hasTalk ? "+" : ""}
                </span>
              </button>
            );
          })}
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
            className="ml-2 inline-flex min-h-6 items-center rounded-full px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-200/85 transition hover:text-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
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
