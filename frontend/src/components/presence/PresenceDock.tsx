/**
 * Presence-mode floating dock — the few controls that survive full-bleed mode:
 * the companion panel (rail, which also hosts the character library), Look
 * Studio, and the exit back to the regular three-zone layout.
 */

interface Props {
  railOpen: boolean;
  onToggleRail: () => void;
  onOpenLookStudio: () => void;
  onExitPresence: () => void;
}

export function PresenceDock({ railOpen, onToggleRail, onOpenLookStudio, onExitPresence }: Props) {
  const buttonClass =
    "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60";
  return (
    <div className="fixed left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-white/10 bg-[rgba(10,9,18,0.72)] p-1 shadow-[0_16px_50px_-16px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:left-4 sm:top-4 sm:translate-x-0">
      <button
        type="button"
        onClick={onToggleRail}
        className={`${buttonClass} ${
          railOpen ? "bg-cyan-400/15 text-cyan-100" : "text-white/65 hover:bg-white/[0.07] hover:text-white"
        }`}
        title="Companion panel — settings, memories, character library (Ctrl+B)"
        aria-label={railOpen ? "Close companion panel" : "Open companion panel"}
        aria-pressed={railOpen}
      >
        <span aria-hidden>≡</span>
        Panel
      </button>
      <button
        type="button"
        onClick={onOpenLookStudio}
        className={`${buttonClass} text-white/65 hover:bg-white/[0.07] hover:text-white`}
        title="Open Look Studio"
        aria-label="Open Look Studio"
      >
        <span aria-hidden>✿</span>
        Looks
      </button>
      <span className="mx-0.5 h-4 w-px bg-white/12" aria-hidden />
      <button
        type="button"
        onClick={onExitPresence}
        className={`${buttonClass} border border-rose-300/35 bg-rose-500/12 text-rose-100 hover:bg-rose-500/22`}
        title="Exit presence mode — back to the full desktop layout"
        aria-label="Exit presence mode"
      >
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
        </svg>
        Exit
      </button>
    </div>
  );
}
