interface Props {
  listening: boolean;
  onToggle: () => void;
  size?: "sm" | "md";
}

export function MicButton({ listening, onToggle, size = "sm" }: Props) {
  const dims = size === "md" ? "h-10 w-10" : "h-9 w-9";
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`relative grid place-items-center rounded-full transition-all duration-200 ${dims} ${
        listening
          ? "bg-gradient-to-br from-rose-500 to-amber-400 text-white mic-ring scale-105"
          : "text-white/55 hover:text-white hover:bg-white/10 active:scale-95"
      }`}
      title={listening ? "Stop listening" : "Start voice input"}
      aria-pressed={listening}
      aria-label={listening ? "Stop listening" : "Start voice input"}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="currentColor"
        className="h-4 w-4"
      >
        <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3z" />
        <path d="M17 11a1 1 0 10-2 0 3 3 0 01-6 0 1 1 0 10-2 0 5 5 0 004 4.9V19H9a1 1 0 100 2h6a1 1 0 100-2h-2v-3.1A5 5 0 0017 11z" />
      </svg>
    </button>
  );
}
