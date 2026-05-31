import { memo } from "react";
import type { PirateJobNotice } from "../../types";
import { useNowMs } from "../../hooks/useNowMs";

type PirateAsset = NonNullable<NonNullable<PirateJobNotice["local_record"]>["assets"]>[number];

interface OpenImageArgs {
  url: string;
  jobId: string;
  index: number;
  prompt?: string;
  width?: number;
  height?: number;
  qualityStatus?: string;
  qualityWarnings?: string[];
}

interface Props {
  job: PirateJobNotice;
  characterName: string;
  onOpenImage: (args: OpenImageArgs) => void;
  /** Send a drafted job to the studio (explicit, so generating never auto-fires). */
  onSend?: (jobId: string) => void | Promise<void>;
  /** Cancel an in-flight job so the next queued one can start. */
  onCancel?: (jobId: string) => void | Promise<void>;
}

const STEP_LABELS = ["Queued", "Sending", "Rendering", "Ready"] as const;

const FAILED_STATUSES = new Set(["TELEGRAM_FAILED", "FAILED", "TELEGRAM_STALE", "CANCELLED"]);

/** Maps a raw job status to a 0..3 stepper index + failed flag + friendly label. */
function resolveProgress(job: PirateJobNotice): {
  step: number;
  failed: boolean;
  done: boolean;
  label: string;
  active: boolean;
} {
  const status = String(job.status || "").toUpperCase();
  const hasAssets = (job.local_record?.assets ?? []).some((a) => a?.local_url && !a?.error);
  if (FAILED_STATUSES.has(status) && !hasAssets) {
    const label = status === "TELEGRAM_STALE" ? "Timed out" : status === "CANCELLED" ? "Cancelled" : "Failed";
    return { step: -1, failed: true, done: false, active: false, label };
  }
  if (status === "TELEGRAM_COMPLETE" || hasAssets) {
    return { step: 3, failed: false, done: true, active: false, label: "Ready" };
  }
  if (status === "TELEGRAM_WAITING") {
    return { step: 2, failed: false, done: false, active: true, label: "Rendering" };
  }
  if (status === "TELEGRAM_SENT" || status === "TELEGRAM_READY") {
    return { step: 1, failed: false, done: false, active: true, label: "Sending to studio" };
  }
  // DRAFTED / COMMAND_READY / TELEGRAM_QUEUED / SUBMITTED / unknown
  return { step: 0, failed: false, done: false, active: true, label: status === "TELEGRAM_QUEUED" ? "Queued" : "Preparing" };
}

function badgeFor(quality?: string | null): { label: string; className: string } | null {
  const q = String(quality || "").toLowerCase();
  if (q === "preview") return { label: "Preview", className: "bg-amber-400/85 text-black" };
  if (q === "usable") return { label: "Full", className: "bg-emerald-400/85 text-black" };
  return null;
}

function formatElapsed(fromIso?: string, now?: number): string {
  if (!fromIso || !now) return "";
  const start = Date.parse(fromIso);
  if (Number.isNaN(start)) return "";
  const secs = Math.max(0, Math.round((now - start) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  return `${mins}m ${secs % 60}s`;
}

/**
 * Chat-native progress card for a Pirate Diffusion image job. Render-only: it
 * maps the existing PirateJobNotice fields to a friendly stepper, thumbnails,
 * and a clear failed/ready state. All actions (open/import/upscale) live in the
 * lightbox opened via onOpenImage.
 */
export const PirateJobCard = memo(function PirateJobCard({ job, characterName, onOpenImage, onSend, onCancel }: Props) {
  const progress = resolveProgress(job);
  // A draft is built but not yet sent — show an explicit Send button so
  // generating an image never auto-fires it to the studio.
  const isDraft = /COMMAND_READY|DRAFT/i.test(String(job.status || "")) && !progress.done && !progress.failed;
  // An in-flight (sent/rendering) job can be cancelled so the next queued one starts.
  const isInFlight = progress.active && !progress.done && !progress.failed && !isDraft;
  const now = useNowMs(progress.done || progress.failed ? 600_000 : 5_000);
  const assets = (job.local_record?.assets ?? []).filter((a) => a?.local_url && !a?.error) as PirateAsset[];
  const promptText = job.prompt || job.request?.prompt || "";
  const elapsed = progress.done || progress.failed ? "" : formatElapsed(job.created_at, now);

  return (
    <li className="flex justify-start animate-slide-up">
      <div className="flex max-w-[88%] flex-col items-start">
        <div className="mb-1 flex items-center gap-2 px-2">
          <span className="t-eyebrow" style={{ color: "var(--accent-image)" }}>
            {characterName}
          </span>
          <span className="t-eyebrow text-white/30">Image</span>
        </div>

        <div
          className="w-full rounded-[22px] rounded-tl-[8px] border p-3.5 shadow-[0_16px_40px_-28px_rgba(178,139,255,0.9)]"
          style={{
            borderColor: progress.failed ? "rgba(255,107,107,0.3)" : "rgba(178,139,255,0.28)",
            background: progress.failed ? "rgba(255,107,107,0.06)" : "rgba(178,139,255,0.07)",
          }}
        >
          {/* Header row: status + elapsed */}
          <div className="flex items-center justify-between gap-2">
            <span
              className="t-label"
              style={{ color: progress.failed ? "var(--accent-danger)" : progress.done ? "var(--accent-ok)" : "var(--text-primary)" }}
            >
              {progress.label}
            </span>
            {elapsed && <span className="t-micro tabular-nums text-white/40">{elapsed}</span>}
          </div>

          {/* Stepper */}
          {!progress.failed && (
            <div className="lilly-stepper mt-2.5" role="progressbar" aria-label={`Image ${progress.label}`}>
              {STEP_LABELS.map((label, idx) => {
                const cls =
                  progress.done || idx < progress.step
                    ? "lilly-step lilly-step-done"
                    : idx === progress.step && progress.active
                      ? "lilly-step lilly-step-active"
                      : "lilly-step";
                return <span key={label} className={cls} title={label} />;
              })}
            </div>
          )}

          {promptText && <div className="mt-2.5 line-clamp-3 t-body text-white/65">{promptText}</div>}

          {progress.failed && job.warning && (
            <div className="mt-2 t-micro" style={{ color: "var(--accent-warn)" }}>
              {job.warning}
            </div>
          )}
          {job.error && (
            <div className="mt-2 t-micro" style={{ color: "var(--accent-danger)" }}>
              {job.error}
            </div>
          )}

          {isDraft && onSend && (
            <button
              type="button"
              onClick={() => {
                void onSend(job.id);
              }}
              className="lilly-btn lilly-btn-primary mt-3 w-full justify-center text-[11px]"
              title="Send this draft to the studio to render it."
            >
              ✨ Send to studio
            </button>
          )}
          {isInFlight && onCancel && (
            <button
              type="button"
              onClick={() => {
                void onCancel(job.id);
              }}
              className="mt-2.5 w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-white/70 transition hover:border-rose-300/40 hover:bg-rose-500/12 hover:text-rose-100"
              title="Cancel this image and let the next one start."
            >
              Cancel
            </button>
          )}

          {/* Thumbnails or live placeholder */}
          {assets.length > 0 ? (
            <div className={`mt-3 grid gap-1.5 ${assets.length === 1 ? "grid-cols-1 max-w-[140px]" : "grid-cols-4"}`}>
              {assets.slice(0, 8).map((asset, assetIndex) => {
                const badge = badgeFor(asset.quality_status);
                return (
                  <button
                    key={`${asset.local_url}-${assetIndex}`}
                    type="button"
                    onClick={() =>
                      onOpenImage({
                        url: asset.local_url || "",
                        jobId: job.id,
                        index: assetIndex,
                        prompt: promptText,
                        width: asset.width,
                        height: asset.height,
                        qualityStatus: asset.quality_status,
                        qualityWarnings: asset.quality_warnings,
                      })
                    }
                    className="group relative aspect-[3/4] overflow-hidden rounded-xl ring-1 ring-white/10 transition hover:ring-[color:var(--accent-image)]"
                    title={asset.quality_status === "preview" ? "Open preview-quality image" : "Open image"}
                  >
                    <img
                      src={asset.local_url}
                      alt={`Generated result ${assetIndex + 1}`}
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.04]"
                      loading="lazy"
                    />
                    {badge && (
                      <span className={`pointer-events-none absolute left-1 top-1 rounded-full px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.12em] ${badge.className}`}>
                        {badge.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : !progress.failed ? (
            <div className="mt-3 flex items-center gap-2 t-micro text-white/45">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full" style={{ background: "var(--accent-image)" }} />
              {progress.step >= 2 ? "Studio is rendering — this usually takes a moment." : "Sending your request to the studio…"}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
});
