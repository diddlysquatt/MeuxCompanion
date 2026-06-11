import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Presence-mode history drawer — a slim translucent right-edge tab that slides
 * out the FULL ChatPanel (passed as children so all of its internals — message
 * list, streaming, job cards, image lightbox, branch/regen actions, image
 * creator — are reused rather than duplicated).
 *
 * The drawer auto-opens when a chat-driven image request fires (the image
 * creator overlay lives inside ChatPanel, which only exists while the drawer
 * is mounted) and shows an in-flight job badge on the collapsed tab.
 */

interface Props {
  characterName: string;
  /** Bumps when chat parses an image request; opens the drawer so the image creator can appear. */
  seedRequestId?: number | null;
  /** Number of image jobs currently generating — shown as a badge on the collapsed tab. */
  activeJobCount?: number;
  children: ReactNode;
}

export function PresenceHistoryDrawer({
  characterName,
  seedRequestId = null,
  activeJobCount = 0,
  children,
}: Props) {
  const [open, setOpen] = useState(false);
  // Only NEW seed requests (after mount) should pop the drawer — entering
  // presence mode with a stale seed in App state must not replay it.
  const lastSeedRef = useRef<number | null>(seedRequestId);

  useEffect(() => {
    if (seedRequestId == null || seedRequestId === lastSeedRef.current) return;
    lastSeedRef.current = seedRequestId;
    setOpen(true);
  }, [seedRequestId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed right-0 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-2 rounded-l-2xl border border-r-0 border-white/12 bg-[rgba(12,10,20,0.72)] px-2 py-4 text-white/60 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl transition hover:bg-[rgba(20,16,30,0.85)] hover:text-white"
        title={`Open the conversation history with ${characterName}`}
        aria-label="Open conversation history"
        aria-expanded={false}
      >
        {activeJobCount > 0 && (
          <span
            className="grid h-5 min-w-[20px] place-items-center rounded-full bg-rose-400 px-1 text-[10px] font-bold text-white shadow-[0_0_12px_rgba(255,94,143,0.6)]"
            title={`${activeJobCount} image ${activeJobCount === 1 ? "job" : "jobs"} in flight`}
          >
            {activeJobCount}
          </span>
        )}
        <span
          className="text-[9px] font-semibold uppercase tracking-[0.3em]"
          style={{ writingMode: "vertical-rl" }}
        >
          History
        </span>
      </button>
    );
  }

  return (
    <aside
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[460px] flex-col gap-2 p-2 sm:p-3 animate-slide-in-right"
      role="complementary"
      aria-label="Conversation history"
    >
      <div className="flex shrink-0 items-center justify-between rounded-full border border-white/10 bg-[rgba(10,8,16,0.72)] px-4 py-2 backdrop-blur-xl">
        <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/55">
          History
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60 transition hover:text-white"
          title="Collapse history (Esc)"
          aria-label="Collapse conversation history"
        >
          Close ✕
        </button>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </aside>
  );
}
