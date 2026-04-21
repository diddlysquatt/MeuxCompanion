import { memo, useMemo } from "react";

interface Props {
  onSend: (text: string) => void;
  toneMode: string;
  disabled?: boolean;
}

interface Preset {
  emoji: string;
  label: string;
  text: string;
  tone: string;
}

const BASE_PRESETS: Preset[] = [
  { emoji: "💭", label: "What have you been thinking about?", text: "Lilly, what's been on your mind since we last talked?", tone: "soft" },
  { emoji: "✨", label: "Pep talk me", text: "I need a soft pep talk. Remind me I can do this.", tone: "soft" },
  { emoji: "🎯", label: "Focus sprint", text: "Help me lock in for a 25-minute focus sprint. Start with a quick plan.", tone: "task-focused" },
  { emoji: "😏", label: "Flirt a little", text: "Be playful and flirty with me for a sec.", tone: "playful" },
  { emoji: "🧠", label: "Brain dump", text: "Let me brain dump at you. Just listen and reflect back what matters.", tone: "grounding" },
  { emoji: "🎵", label: "Set the mood", text: "Set the mood. Paint a small scene of where we are right now.", tone: "teasing" },
  { emoji: "🫶", label: "Check in", text: "How are you feeling today? Tell me honestly.", tone: "adaptive" },
  { emoji: "🌙", label: "Wind down", text: "Help me wind down. Speak softly.", tone: "soft" },
];

export const QuickPrompts = memo(function QuickPrompts({ onSend, toneMode, disabled }: Props) {
  const presets = useMemo(() => {
    const priority = BASE_PRESETS.filter((p) => p.tone === toneMode || p.tone === "adaptive");
    const rest = BASE_PRESETS.filter((p) => !priority.includes(p));
    return [...priority, ...rest].slice(0, 6);
  }, [toneMode]);

  return (
    <div className="flex flex-wrap gap-2">
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          disabled={disabled}
          onClick={() => onSend(p.text)}
          className="group flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-3.5 py-2 text-xs text-white/75 transition-all hover:-translate-y-0.5 hover:border-rose-300/40 hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="text-sm leading-none">{p.emoji}</span>
          <span className="font-medium">{p.label}</span>
        </button>
      ))}
    </div>
  );
});
