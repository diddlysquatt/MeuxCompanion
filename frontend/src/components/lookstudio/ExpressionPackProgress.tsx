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
  return (
    <div className="rounded-xl border border-cyan-300/25 bg-cyan-400/8 p-2.5">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-cyan-100/80">
        <span>{label}</span>
        <span>{completed}/{total}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-rose-300 transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[10px] text-white/60">
        <span>{current}</span>
        <span>{failed > 0 ? `${failed} failed` : "clean run"}</span>
      </div>
    </div>
  );
}
