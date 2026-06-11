import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "../../types";
import { MicButton } from "../MicButton";
import { renderWithStageDirections } from "../ChatPanel";
import { moodBlobColor } from "../LillyStage";

/**
 * Presence-mode dialogue box — the character's words appear FROM her, visual
 * novel style: a glass panel bottom-center with a name plate, her latest line
 * (streaming live), a speaking indicator, small per-message actions, and a slim
 * composer docked directly underneath. Shares ChatPanel's text renderer and
 * LillyStage's mood palette instead of duplicating either.
 */

interface Props {
  characterName: string;
  messages: ChatMessage[];
  streamingText: string;
  loading: boolean;
  speaking: boolean;
  pendingSpeech: boolean;
  listening: boolean;
  /** Current stage expression (already resolved by App, same source LillyStage renders). */
  expression: string;
  mood: string;
  onSend: (text: string) => boolean | void | Promise<boolean | void>;
  onTypingChange: (isTyping: boolean) => void;
  onMicToggle: () => void;
  onPlayMessageVoice?: (index: number, text: string, regenerate?: boolean) => void;
  voiceBusyText?: string | null;
  onRetry?: () => void;
}

function formatExpressionLabel(value: string): string {
  return value.replace(/[_-]+/g, " ").trim() || "neutral";
}

export const PresenceDialogue = memo(function PresenceDialogue({
  characterName,
  messages,
  streamingText,
  loading,
  speaking,
  pendingSpeech,
  listening,
  expression,
  mood,
  onSend,
  onTypingChange,
  onMicToggle,
  onPlayMessageVoice,
  voiceBusyText,
  onRetry,
}: Props) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const latestAssistant = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (message.role === "assistant") return { message, index: i };
    }
    return null;
  }, [messages]);

  const lastMessage = messages[messages.length - 1];
  const latestIsStreaming = Boolean(lastMessage?.role === "assistant" && lastMessage.streaming);
  // While a reply streams it lives either as the last message (streaming flag)
  // or as the standalone streamingText buffer — mirror ChatPanel's handling.
  const liveText = latestIsStreaming
    ? lastMessage?.text ?? ""
    : streamingText || latestAssistant?.message.text || "";
  const isStreaming = latestIsStreaming || Boolean(streamingText);
  const thinking = loading && !isStreaming;
  const voiceActive = speaking || pendingSpeech;
  const failed = Boolean(latestAssistant?.message.failed) && !isStreaming;
  const tint = moodBlobColor(mood, "primary");

  // Keep long replies pinned to their newest line while streaming.
  useEffect(() => {
    const el = lineRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [liveText]);

  // Auto-grow the slim composer, capped so it stays a dock, not a panel.
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 96)}px`;
  }, [input]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setInput(e.target.value);
      onTypingChange(true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => onTypingChange(false), 1400);
    },
    [onTypingChange]
  );

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      const nextText = input.trim();
      if (!nextText || loading || submitLockRef.current) return;
      submitLockRef.current = true;
      onTypingChange(false);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      const result = onSend(nextText);
      if (result === false) {
        submitLockRef.current = false;
        return;
      }
      setInput("");
      void Promise.resolve(result)
        .then((accepted) => {
          if (accepted === false) setInput(nextText);
        })
        .finally(() => {
          window.setTimeout(() => {
            submitLockRef.current = false;
          }, 150);
        });
    },
    [input, loading, onSend, onTypingChange]
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  const voiceBusy = Boolean(latestAssistant && voiceBusyText === latestAssistant.message.text);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex flex-col items-center gap-2 px-3 sm:bottom-5 sm:px-6">
      {/* Dialogue box */}
      <section
        aria-label={`${characterName}'s latest words`}
        aria-live="polite"
        className="pointer-events-auto relative w-full max-w-[680px] rounded-[24px] border bg-[rgba(10,9,18,0.68)] px-5 pb-3.5 pt-5 shadow-[0_26px_90px_-26px_rgba(0,0,0,0.9)] backdrop-blur-2xl transition-[border-color,box-shadow] duration-700 animate-slide-up"
        style={{
          borderColor: tint,
          boxShadow: `0 26px 90px -26px rgba(0,0,0,0.9), 0 0 44px -16px ${tint}`,
        }}
      >
        {/* Name plate — tinted by current mood, labelled with the live expression */}
        <div
          className="absolute -top-3.5 left-5 flex items-center gap-2 rounded-full border bg-[rgba(13,11,21,0.94)] px-3 py-1 backdrop-blur-xl transition-[border-color] duration-700"
          style={{ borderColor: tint }}
        >
          <span
            className="text-[13px] font-semibold leading-none text-white"
            style={{ fontFamily: "Fraunces, serif" }}
          >
            {characterName}
          </span>
          <span className="text-[8.5px] font-semibold uppercase leading-none tracking-[0.26em] text-white/45">
            {formatExpressionLabel(expression)}
          </span>
          {voiceActive ? (
            <span className="voice-bars text-rose-300" aria-label={`${characterName} is speaking`}>
              <span />
              <span />
              <span />
              <span />
            </span>
          ) : isStreaming || thinking ? (
            <span className="typing-dots" aria-label={`${characterName} is composing`}>
              <span />
              <span />
              <span />
            </span>
          ) : null}
        </div>

        <div
          ref={lineRef}
          className="max-h-[26vh] overflow-y-auto pr-1 text-[15px] leading-relaxed text-white/95 scrollbar-thin scrollbar-rose"
        >
          {liveText ? (
            <p className="whitespace-pre-wrap break-words">
              {renderWithStageDirections(liveText)}
              {isStreaming && (
                <span className="ml-1 inline-block h-3 w-[2px] animate-pulse bg-rose-300 align-middle" />
              )}
            </p>
          ) : thinking ? (
            <p className="text-[13px] font-semibold uppercase tracking-[0.22em] text-rose-200/85">
              Thinking…
            </p>
          ) : (
            <p className="italic text-white/45">
              {characterName} is here with you — say something.
            </p>
          )}
        </div>

        {/* Footer row: mood/voice readout + tiny actions for the latest line */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-[9px] font-semibold uppercase tracking-[0.3em] text-white/30">
            {voiceActive ? "speaking" : listening ? "listening" : mood}
          </span>
          {latestAssistant && !isStreaming && !thinking && (
            <div className="flex items-center gap-1">
              {failed && onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry()}
                  className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-amber-50 transition hover:bg-amber-500/30"
                  title="That reply failed — retry it"
                >
                  Retry
                </button>
              )}
              {onPlayMessageVoice && latestAssistant.message.text.trim() && (
                <button
                  type="button"
                  onClick={() => onPlayMessageVoice(latestAssistant.index, latestAssistant.message.text)}
                  disabled={voiceBusy}
                  className="grid h-7 w-7 place-items-center rounded-full border border-white/12 bg-white/[0.04] text-[11px] text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-45"
                  title={voiceBusy ? "Synthesizing voice…" : "Play this line's voice"}
                  aria-label={`Play ${characterName}'s latest line`}
                >
                  {voiceBusy ? (
                    <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-white/40 border-t-white" />
                  ) : (
                    "▶"
                  )}
                </button>
              )}
              {onPlayMessageVoice && latestAssistant.message.text.trim() && (
                <button
                  type="button"
                  onClick={() => onPlayMessageVoice(latestAssistant.index, latestAssistant.message.text, true)}
                  disabled={voiceBusy}
                  className="grid h-7 w-7 place-items-center rounded-full border border-white/12 bg-white/[0.04] text-[11px] text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-45"
                  title="Re-synthesize this line's voice"
                  aria-label={`Regenerate ${characterName}'s voice for this line`}
                >
                  ♬
                </button>
              )}
              {onRetry && !failed && (
                <button
                  type="button"
                  onClick={() => onRetry()}
                  disabled={loading}
                  className="grid h-7 w-7 place-items-center rounded-full border border-white/12 bg-white/[0.04] text-[12px] text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-45"
                  title="Regenerate this reply"
                  aria-label={`Regenerate ${characterName}'s latest reply`}
                >
                  ↻
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Slim composer docked under the dialogue box */}
      <form
        id="lilly-presence-composer"
        onSubmit={handleSubmit}
        aria-label={`Message ${characterName}`}
        className={`pointer-events-auto flex w-full max-w-[680px] items-end gap-2 rounded-[24px] border bg-[rgba(10,9,18,0.72)] py-1.5 pl-4 pr-1.5 backdrop-blur-2xl transition-colors duration-300 ${
          listening ? "border-rose-300/45" : "border-white/12"
        }`}
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={handleInputChange}
          onKeyDown={onKeyDown}
          placeholder={
            listening
              ? "Listening... speak naturally"
              : loading
                ? `${characterName} is composing a reply...`
                : `Say something to ${characterName}...`
          }
          disabled={loading}
          maxLength={20000}
          aria-label={`Message to ${characterName}`}
          className="max-h-24 min-h-[38px] min-w-0 flex-1 resize-none bg-transparent py-2 text-[14px] leading-relaxed text-white outline-none placeholder:text-white/30 scrollbar-thin"
        />
        <MicButton listening={listening} onToggle={onMicToggle} />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label={loading ? "Sending..." : "Send message"}
          title={loading ? "Sending..." : input.trim() ? "Send (Enter)" : "Type a message first"}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-amber-400 text-white shadow-[0_8px_24px_-8px_rgba(255,94,143,0.7)] transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:from-white/10 disabled:to-white/10 disabled:text-white/30 disabled:shadow-none"
        >
          {loading ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/50 border-t-white" />
          ) : (
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M22 2L11 13" />
              <path d="M22 2l-7 20-4-9-9-4 20-7z" />
            </svg>
          )}
        </button>
      </form>
    </div>
  );
});
