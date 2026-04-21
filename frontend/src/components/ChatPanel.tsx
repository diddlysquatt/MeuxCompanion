import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "../types";
import { MicButton } from "./MicButton";
import { QuickPrompts } from "./QuickPrompts";

/**
 * Parses a message for *stage directions*, **bold emphasis**, and `inline code`.
 * Stage directions render in a dimmer italic Fraunces treatment, bold stays
 * punchy, and inline code gets a monospace pill. This is a lightweight, no-HTML
 * parser that plays well with streaming text.
 */
function renderWithStageDirections(text: string): React.ReactNode[] {
  // Split on our three forms: **bold**, *italic/stage*, `code`
  const regex = /(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|`[^`\n]+?`)/g;
  const parts = text.split(regex);
  return parts.map((chunk, idx) => {
    if (!chunk) return null;
    if (chunk.startsWith("**") && chunk.endsWith("**") && chunk.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {chunk.slice(2, -2)}
        </strong>
      );
    }
    if (chunk.startsWith("`") && chunk.endsWith("`") && chunk.length > 2) {
      return (
        <code
          key={idx}
          className="mx-0.5 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[13px] text-rose-100"
          style={{ fontFamily: "JetBrains Mono, ui-monospace, monospace" }}
        >
          {chunk.slice(1, -1)}
        </code>
      );
    }
    if (chunk.startsWith("*") && chunk.endsWith("*") && chunk.length > 2) {
      return (
        <em
          key={idx}
          className="text-white/55 italic font-normal"
          style={{ fontFamily: "Fraunces, serif" }}
        >
          {chunk.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{chunk}</span>;
  });
}

interface Props {
  messages: ChatMessage[];
  totalMessageCount: number;
  loading: boolean;
  streamingText: string;
  characterName: string;
  onSend: (text: string) => void;
  onClearConversation?: () => void;
  onFreshStart?: () => void;
  onTypingChange: (isTyping: boolean) => void;
  listening: boolean;
  onMicToggle: () => void;
  autoScrollEnabled?: boolean;
  onAutoScrollToggle?: (enabled: boolean) => void;
  composerModeHint?: string;
  ttsLoading?: boolean;
  speaking?: boolean;
  toneMode?: string;
  replyMode?: string;
  mood?: string;
  reactions?: Record<number, string>;
  onReact?: (index: number, emoji: string) => void;
  onReactionReply?: (emoji: string, assistantText: string) => void;
}

const REACTION_EMOJIS = ["❤️", "😘", "✨", "😊", "😳", "👍"];

export const ChatPanel = memo(function ChatPanel({
  messages,
  totalMessageCount,
  loading,
  streamingText,
  characterName,
  onSend,
  onClearConversation,
  onFreshStart,
  onTypingChange,
  listening,
  onMicToggle,
  autoScrollEnabled = true,
  onAutoScrollToggle,
  composerModeHint = "Text reply",
  ttsLoading = false,
  speaking = false,
  toneMode = "adaptive",
  replyMode = "text",
  mood = "neutral",
  reactions = {},
  onReact,
  onReactionReply,
}: Props) {
  const [input, setInput] = useState("");
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const stickToBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastMessageCountRef = useRef(messages.length);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && autoScrollEnabled && stickToBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: streamingText ? "auto" : "smooth" });
      setUnreadCount(0);
    } else if (messages.length > lastMessageCountRef.current && !stickToBottomRef.current) {
      setUnreadCount((c) => c + (messages.length - lastMessageCountRef.current));
    }
    lastMessageCountRef.current = messages.length;
  }, [messages, streamingText, autoScrollEnabled]);

  // Auto-resize textarea as user types
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  }, [input]);

  const hiddenCount = Math.max(0, totalMessageCount - messages.length);
  const isProcessing = loading || ttsLoading;

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance < 96;
    stickToBottomRef.current = near;
    setShowJumpToLatest(!near);
    if (near) setUnreadCount(0);
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    setUnreadCount(0);
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const latestAssistant = [...messages].reverse().find((m) => m.role === "assistant");

  const copyMessage = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1400);
    } catch (err) {
      console.error("clipboard:", err);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    onTypingChange(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTypingChange(false), 1400);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    onTypingChange(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    onSend(input.trim());
    setInput("");
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleQuickSend = (text: string) => {
    if (isProcessing) return;
    onSend(text);
  };

  const sendDisabled = isProcessing || !input.trim();

  const statusLine = useMemo(() => {
    if (speaking) return { text: "Lilly is speaking", color: "text-rose-300", dot: "bg-rose-400" };
    if (ttsLoading) return { text: "Warming up voice", color: "text-amber-300", dot: "bg-amber-400" };
    if (loading) return { text: "Lilly is thinking", color: "text-cyan-300", dot: "bg-cyan-400" };
    if (listening) return { text: "Listening", color: "text-rose-300", dot: "bg-rose-400" };
    return { text: `${characterName} · ${mood}`, color: "text-white/55", dot: "bg-emerald-400" };
  }, [speaking, ttsLoading, loading, listening, characterName, mood]);

  return (
    <section
      aria-label={`Conversation with ${characterName}`}
      className="surface-glass flex h-full min-h-[560px] flex-col overflow-hidden rounded-[28px] animate-fade-in"
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3 md:px-5 md:py-4">
        <div className="min-w-0 flex-1">
          <div className="section-label text-white/55">Conversation</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`inline-flex items-center gap-2 text-sm ${statusLine.color}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusLine.dot} animate-pulse`} />
              {statusLine.text}
            </span>
            <span className="hidden text-white/30 sm:inline">·</span>
            <span className="hidden text-xs text-white/45 sm:inline">
              {totalMessageCount} {totalMessageCount === 1 ? "msg" : "msgs"}
              {hiddenCount > 0 ? ` · ${hiddenCount} older` : ""}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {latestAssistant?.text && (
            <button
              type="button"
              onClick={() => void copyMessage(-1, latestAssistant.text)}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:bg-white/[0.08] hover:text-white"
              title="Copy last reply"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
          )}
          {onAutoScrollToggle && (
            <button
              type="button"
              onClick={() => onAutoScrollToggle(!autoScrollEnabled)}
              className={`grid h-8 w-8 place-items-center rounded-full border transition ${
                autoScrollEnabled
                  ? "border-cyan-400/40 bg-cyan-400/10 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-white/55 hover:text-white"
              }`}
              title={autoScrollEnabled ? "Autoscroll on" : "Autoscroll off"}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          )}
          {onClearConversation && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onClearConversation()}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
              title="Clear chat (this session)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          )}
          {onFreshStart && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onFreshStart()}
              className="hidden items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 transition hover:bg-rose-500/25 disabled:opacity-40 sm:inline-flex"
              title="Reset memory + conversation"
            >
              Fresh Start
            </button>
          )}
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto px-5 py-5 scrollbar-thin scrollbar-rose"
      >
        {hiddenCount > 0 && (
          <div className="mb-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-2.5 text-center text-[11px] text-white/50">
            Showing {messages.length} most recent of {totalMessageCount} messages · {hiddenCount} older tucked away
          </div>
        )}

        {messages.length === 0 && !streamingText && (
          <div className="mx-auto mt-10 max-w-md text-center animate-fade-in">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-[26px] bg-gradient-to-br from-rose-500/25 via-amber-400/12 to-cyan-400/15 shadow-[0_14px_40px_-10px_rgba(255,94,143,0.6)] animate-breathe">
              <svg className="h-7 w-7 text-rose-100 drop-shadow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 3l2.5 5.5L20 10l-4 4 1 6-5-2.5L7 20l1-6-4-4 5.5-1.5z" />
              </svg>
            </div>
            <h3 className="text-[22px] font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
              Say hi to {characterName}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-white/60">
              Start a conversation or try one of these. She remembers how you two talk.
            </p>
            <div className="mt-6 flex justify-center">
              <QuickPrompts onSend={handleQuickSend} toneMode={toneMode} disabled={isProcessing} />
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[10px] text-white/40">
              <span className="inline-flex items-center gap-1.5">
                <span className="kbd">/</span> focus
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="kbd">Enter</span> send
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="kbd">Ctrl</span>
                <span className="kbd">B</span> rail
              </span>
            </div>
          </div>
        )}

        <ul className="space-y-5">
          {messages.map((msg, i) => {
            const isUser = msg.role === "user";
            const bubbleClass = isUser
              ? "bubble-user rounded-tr-[8px]"
              : msg.turnKind === "task"
                ? "bubble-assistant-task rounded-tl-[8px]"
                : "bubble-assistant rounded-tl-[8px]";
            const reaction = reactions[i];
            return (
              <li key={i} className={`flex ${isUser ? "justify-end" : "justify-start"} animate-slide-up`}>
                <div className={`group flex max-w-[82%] flex-col ${isUser ? "items-end" : "items-start"}`}>
                  <div className="mb-1 flex items-center gap-2 px-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                      {isUser ? "You" : characterName}
                    </span>
                    {!isUser && msg.responseMode && (
                      <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/55">
                        {msg.responseMode}
                      </span>
                    )}
                    {!isUser && msg.expression && msg.expression !== "neutral" && (
                      <span className="text-[10px] text-rose-200/80">· {msg.expression}</span>
                    )}
                  </div>
                  <div className={`relative rounded-[22px] px-5 py-3.5 text-[14.5px] leading-relaxed ${bubbleClass}`}>
                    <p className="whitespace-pre-wrap break-words">
                      {isUser ? msg.text : renderWithStageDirections(msg.text)}
                    </p>
                    <div className="absolute -top-4 right-3 flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => void copyMessage(i, msg.text)}
                        className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                      >
                        {copiedIdx === i ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  {!isUser && onReact && (
                    <div className="mt-2 ml-2 flex items-center gap-1 opacity-70 transition-opacity hover:opacity-100">
                      {REACTION_EMOJIS.map((e) => {
                        const active = reaction === e;
                        return (
                          <button
                            key={e}
                            type="button"
                            onClick={() => {
                              onReact(i, e);
                              if (!active) onReactionReply?.(e, msg.text);
                            }}
                            className={`grid h-7 w-7 place-items-center rounded-full text-[14px] transition-all duration-200 hover:scale-110 active:scale-95 ${
                              active
                                ? "bg-rose-500/25 ring-1 ring-rose-300/60 shadow-[0_4px_12px_-4px_rgba(255,94,143,0.7)] animate-pop"
                                : "bg-white/[0.03] hover:bg-white/[0.10] hover:shadow-[0_2px_10px_-2px_rgba(255,255,255,0.15)]"
                            }`}
                            title={active ? "Reacted" : `React with ${e}`}
                            aria-pressed={active}
                            aria-label={active ? `Remove ${e} reaction` : `React with ${e}`}
                          >
                            {e}
                          </button>
                        );
                      })}
                      {reaction && (
                        <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-rose-300/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 animate-slide-up">
                          you reacted
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}

          {streamingText && (
            <li className="flex justify-start animate-fade-in">
              <div className="flex max-w-[82%] flex-col items-start">
                <div className="mb-1 flex items-center gap-2 px-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
                    {characterName}
                  </span>
                  <span className="typing-dots" aria-hidden>
                    <span />
                    <span />
                    <span />
                  </span>
                </div>
                <div className="bubble-assistant relative rounded-[22px] rounded-tl-[8px] px-5 py-3.5 text-[14.5px] leading-relaxed">
                  <p className="whitespace-pre-wrap break-words">
                    {renderWithStageDirections(streamingText)}
                    <span className="ml-1 inline-block h-3 w-[2px] align-middle bg-rose-300 animate-pulse" />
                  </p>
                </div>
              </div>
            </li>
          )}

          {loading && !streamingText && (
            <li className="flex justify-start animate-fade-in">
              <div className="flex max-w-[82%] flex-col items-start">
                <div className="mb-1 flex items-center gap-2 px-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
                    {characterName}
                  </span>
                </div>
                <div className="bubble-assistant rounded-[22px] rounded-tl-[8px] px-5 py-3.5">
                  <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-200/90">
                    <span>Thinking</span>
                    <span className="typing-dots" aria-hidden>
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                </div>
              </div>
            </li>
          )}
        </ul>
        <div className="h-4" />
      </div>

      {showJumpToLatest && (
        <button
          type="button"
          onClick={jumpToLatest}
          className={`absolute bottom-36 right-5 z-10 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] shadow-2xl backdrop-blur transition-all hover:-translate-y-0.5 ${
            unreadCount > 0
              ? "border-rose-300/50 bg-rose-500/20 text-rose-50 animate-pulse-ring"
              : "border-white/20 bg-[var(--ink-800)]/90 text-white/80 hover:text-white"
          }`}
        >
          {unreadCount > 0 && (
            <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-rose-400 px-1.5 text-[10px] text-white shadow-[0_0_12px_rgba(255,94,143,0.6)]">
              {unreadCount}
            </span>
          )}
          <span>
            {unreadCount > 0 ? "New message" : "Jump to latest"} ↓
          </span>
        </button>
      )}

      {/* Status stripe */}
      {(speaking || ttsLoading) && (
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-rose-500/[0.08] px-5 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
          <div className="flex items-center gap-2">
            <span className="voice-bars" aria-hidden>
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>{speaking ? "Playing voice" : "Synthesizing voice"}</span>
          </div>
          <span className="text-white/50">{replyMode.replace("_", " ")}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-white/[0.07] px-4 py-3"
      >
        {composerExpanded && messages.length > 0 && (
          <div className="mb-3">
            <QuickPrompts onSend={handleQuickSend} toneMode={toneMode} disabled={isProcessing} />
          </div>
        )}

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onClick={() => setComposerExpanded((v) => !v)}
            className={`grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition hover:bg-white/[0.09] hover:text-white ${
              composerExpanded ? "!border-rose-300/50 !bg-rose-500/20 !text-rose-100" : ""
            }`}
            aria-label="Toggle quick prompts"
            title="Quick prompts"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>

          <div className="relative flex-1">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={handleInputChange}
              onKeyDown={onKeyDown}
              placeholder={`Say something to ${characterName}...`}
              disabled={isProcessing}
              className="lilly-input !rounded-[22px] !pl-5 !pr-14 !py-3 max-h-40 resize-none scrollbar-thin"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <MicButton listening={listening} onToggle={onMicToggle} />
            </div>
          </div>

          <button
            type="submit"
            disabled={sendDisabled}
            className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-amber-400 text-white shadow-[0_10px_30px_-8px_rgba(255,94,143,0.7)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-6px_rgba(255,94,143,0.8)] active:translate-y-0 disabled:from-white/10 disabled:to-white/10 disabled:text-white/30 disabled:shadow-none"
          >
            {isProcessing ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-white" />
            ) : (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 2L11 13" />
                <path d="M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            )}
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between px-1.5 text-[10px] font-medium text-white/40">
          <span className="flex items-center gap-3">
            <span>
              Press <span className="kbd">Enter</span> to send · <span className="kbd">Shift</span>+<span className="kbd">Enter</span> for new line
            </span>
          </span>
          <span className="uppercase tracking-[0.22em]">{composerModeHint}</span>
        </div>
      </form>
    </section>
  );
});
