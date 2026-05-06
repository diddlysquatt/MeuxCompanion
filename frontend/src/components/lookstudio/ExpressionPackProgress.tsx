interface ExpressionPackProgressProps {
  label: string;
  completed: number;
  total: number;
  current: string;
  failed: number;
}

export function ExpressionPackProgress({
  label,
  completed,
  total,
  current,
  failed,
}: ExpressionPackProgressProps) {
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  const finished = total > 0 && completed >= total;
  const hasFailures = failed > 0;
  return (
    <div
      className={`rounded-xl border p-2.5 ${
        hasFailures
          ? "border-rose-400/35 bg-rose-500/8"
          : "border-cyan-300/25 bg-cyan-400/8"
      }`}
    >
      <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-white/75">
        <span>{label}</span>
        <span>
          {completed}/{total}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            hasFailures
              ? "bg-gradient-to-r from-rose-400 to-amber-300"
              : "bg-gradient-to-r from-cyan-300 to-rose-300"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[10px] text-white/60">
        <span className="truncate pr-2">{current}</span>
        <span
          className={
            hasFailures ? "font-semibold text-rose-200" : "text-emerald-200/80"
          }
        >
          {hasFailures ? `${failed} failed` : finished ? "clean run" : "running"}
        </span>
      </div>
      {finished && hasFailures && (
        <div className="mt-2 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] font-semibold text-rose-100">
          Finished with {failed} failure{failed === 1 ? "" : "s"} — check the failed-jobs list below to retry.
        </div>
      )}
    </div>
  );
}
