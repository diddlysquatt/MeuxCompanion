interface LookStudioToastProps {
  outfitNotice?: string | null;
  avatarNotice?: { kind: "info" | "success" | "error"; message: string } | null;
}

// Small bottom-right slide-up that surfaces studio-wide notices regardless of
// which column the user is currently looking at. Auto-dismiss timers are
// managed by the workspace; this component is presentational.
export function LookStudioToast({ outfitNotice, avatarNotice }: LookStudioToastProps) {
  if (!outfitNotice && !avatarNotice) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[55] flex w-[min(360px,calc(100vw-2.5rem))] flex-col gap-2">
      {outfitNotice && (
        <div className="pointer-events-auto rounded-2xl border border-cyan-300/30 bg-cyan-400/12 px-3.5 py-2.5 text-[12px] leading-relaxed text-cyan-50 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)] backdrop-blur animate-slide-up">
          {outfitNotice}
        </div>
      )}
      {avatarNotice && (
        <div
          className={`pointer-events-auto rounded-2xl border px-3.5 py-2.5 text-[12px] leading-relaxed shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)] backdrop-blur animate-slide-up ${
            avatarNotice.kind === "error"
              ? "border-rose-400/40 bg-rose-500/12 text-rose-50"
              : avatarNotice.kind === "success"
                ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-50"
                : "border-cyan-400/35 bg-cyan-500/12 text-cyan-50"
          }`}
        >
          {avatarNotice.message}
        </div>
      )}
    </div>
  );
}
