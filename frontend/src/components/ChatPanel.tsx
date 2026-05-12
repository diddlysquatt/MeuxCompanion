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
  characterId: string;
  characterName: string;
  onSend: (text: string) => boolean | void | Promise<boolean | void>;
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
  pendingSpeech?: boolean;
  userTyping?: boolean;
  visualNotice?: string | null;
  toneMode?: string;
  replyMode?: string;
  mood?: string;
  reactions?: Record<number, string>;
  onReact?: (index: number, emoji: string) => void;
  onReactionReply?: (emoji: string, assistantText: string) => void;
  onRetry?: () => void;
  branchName?: string;
  branchCount?: number;
  onOpenBranches?: () => void;
  onMessageAction?: (action: "edit" | "regenerate" | "branch" | "delete", index: number, message: ChatMessage) => void;
}

const REACTION_EMOJIS = ["❤️", "😘", "✨", "😊", "😳", "👍"];

export const ChatPanel = memo(function ChatPanel({
  messages,
  totalMessageCount,
  loading,
  streamingText,
  characterId,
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
  pendingSpeech = false,
  userTyping = false,
  visualNotice = null,
  toneMode = "adaptive",
  replyMode = "text",
  mood = "neutral",
  reactions = {},
  onReact,
  onReactionReply,
  onRetry,
  branchName = "Main",
  branchCount = 1,
  onOpenBranches,
  onMessageAction,
}: Props) {
  const [input, setInput] = useState("");
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [composerFocused, setComposerFocused] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const stickToBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastMessageCountRef = useRef(messages.length);
  const submitLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    stickToBottomRef.current = true;
    lastMessageCountRef.current = 0;
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    const resetTimer = window.setTimeout(() => {
      setUnreadCount(0);
      setShowJumpToLatest(false);
      setCopiedIdx(null);
      setInput("");
      setComposerExpanded(false);
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [characterId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && autoScrollEnabled && stickToBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: streamingText ? "auto" : "smooth" });
      window.setTimeout(() => {
        setUnreadCount(0);
        setShowJumpToLatest(false);
      }, 0);
    } else if (messages.length > lastMessageCountRef.current && !stickToBottomRef.current) {
      const delta = messages.length - lastMessageCountRef.current;
      window.setTimeout(() => setUnreadCount((c) => c + delta), 0);
    }
    lastMessageCountRef.current = messages.length;
  }, [messages, streamingText, autoScrollEnabled]);

  // Auto-resize textarea as user types
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, composerFocused ? 128 : 96)}px`;
  }, [composerFocused, input]);

  const hiddenCount = Math.max(0, totalMessageCount - messages.length);
  const isProcessing = loading || ttsLoading;
  const voiceQueued = pendingSpeech || ttsLoading;
  const latestMessageIsStreaming = Boolean(
    messages[messages.length - 1]?.role === "assistant" && messages[messages.length - 1]?.streaming
  );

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
  const actionTargetLabel = (msg: ChatMessage) => (msg.role === "user" ? "your message" : `${characterName}'s reply`);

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
    if (!input.trim() || isProcessing || submitLockRef.current) return;
    submitLockRef.current = true;
    const nextText = input.trim();
    onTypingChange(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    const result = onSend(nextText);
    if (result === false) {
      submitLockRef.current = false;
      return;
    }
    setInput("");
    void Promise.resolve(result).then((accepted) => {
      if (accepted === false) setInput(nextText);
    }).finally(() => {
      window.setTimeout(() => {
        submitLockRef.current = false;
      }, 150);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleQuickSend = (text: string) => {
    if (isProcessing || submitLockRef.current) return;
    submitLockRef.current = true;
    const result = onSend(text);
    if (result === false) {
      submitLockRef.current = false;
      return;
    }
    void Promise.resolve(result).finally(() => {
      window.setTimeout(() => {
        submitLockRef.current = false;
      }, 150);
    });
  };

  const sendDisabled = isProcessing || !input.trim();

  const statusLine = useMemo(() => {
    if (speaking) return { text: "Lilly is speaking", color: "text-rose-300", dot: "bg-rose-400" };
    if (voiceQueued) return { text: "Voice queued", color: "text-amber-300", dot: "bg-amber-400" };
    if (loading) return { text: "Lilly is thinking", color: "text-cyan-300", dot: "bg-cyan-400" };
    if (listening) return { text: "Listening", color: "text-rose-300", dot: "bg-rose-400" };
    if (userTyping) return { text: "Reading you", color: "text-amber-200", dot: "bg-amber-300" };
    return { text: `${characterName} · ${mood}`, color: "text-white/55", dot: "bg-emerald-400" };
  }, [speaking, voiceQueued, loading, listening, userTyping, characterName, mood]);

  return (
    <section
      aria-label={`Conversation with ${characterName}`}
      className="surface-glass relative flex h-full min-h-[360px] flex-col overflow-hidden rounded-[28px] animate-fade-in md:min-h-[460px] xl:h-[calc(100dvh-150px)] xl:min-h-0"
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
            <button
              type="button"
              onClick={onOpenBranches}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60 transition hover:border-cyan-300/35 hover:text-cyan-100"
              title="Conversation branches"
              aria-label={`Open conversation branches. Current branch: ${branchName}${branchCount > 1 ? `, ${branchCount} branches` : ""}`}
            >
              <span>Branch</span>
              <span className="max-w-[96px] truncate text-white/85">{branchName}</span>
              {branchCount > 1 && <span className="text-cyan-200/75">{branchCount}</span>}
            </button>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {latestAssistant?.text && (
            <button
              type="button"
              onClick={() => void copyMessage(-1, latestAssistant.text)}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:bg-white/[0.08] hover:text-white"
              title="Copy last reply"
              aria-label="Copy the most recent assistant reply to clipboard"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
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
              aria-label={`Autoscroll ${autoScrollEnabled ? "on — click to turn off" : "off — click to turn on"}`}
              aria-pressed={autoScrollEnabled}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          )}
          {onClearConversation && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onClearConversation()}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
              title="Clear chat (this session)"
              aria-label="Clear this conversation"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          )}
          {onFreshStart && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onFreshStart()}
              className="hidden items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 transition hover:bg-rose-500/25 disabled:opacity-40 sm:inline-flex"
              title="Clear this chat only. Memories stay intact."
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
        className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 scrollbar-thin scrollbar-rose md:px-5 md:py-5"
      >
        {hiddenCount > 0 && (
          <div className="mb-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-2.5 text-center text-[11px] text-white/50">
            Showing {messages.length} most recent of {totalMessageCount} messages · {hiddenCount} older tucked away
          </div>
        )}

        {visualNotice && (
          <div className="mb-4 rounded-2xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-center text-[11px] font-medium text-cyan-50/85">
            {visualNotice}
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
            const isFailed = !isUser && !!msg.failed;
            const bubbleClass = isUser
              ? "bubble-user rounded-tr-[8px]"
              : isFailed
                ? "bubble-assistant rounded-tl-[8px] !border-amber-400/40 !bg-amber-500/[0.10]"
                : msg.turnKind === "task"
                  ? "bubble-assistant-task rounded-tl-[8px]"
                  : "bubble-assistant rounded-tl-[8px]";
            const reaction = reactions[i];
            const isLastAssistant = !isUser && i === messages.length - 1;
            return (
              <li key={i} className={`flex ${isUser ? "justify-end" : "justify-start"} animate-slide-up`}>
                <div className={`group flex max-w-[82%] flex-col ${isUser ? "items-end" : "items-start"}`}>
                  <div className="mb-1 flex items-center gap-2 px-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                      {isUser ? "You" : characterName}
                    </span>
                    {!isUser && isFailed && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-100">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        </svg>
                        failed
                      </span>
                    )}
                    {!isUser && msg.streaming && (
                      <span className="typing-dots" aria-hidden>
                        <span />
                        <span />
                        <span />
                      </span>
                    )}
                  </div>
                  <div className={`relative rounded-[22px] px-5 py-3.5 text-[14.5px] leading-relaxed ${bubbleClass}`}>
                    <p className={`whitespace-pre-wrap break-words ${isFailed ? "text-amber-100/85" : ""}`}>
                      {isUser ? msg.text : renderWithStageDirections(msg.text)}
                      {!isUser && msg.streaming && (
                        <span className="ml-1 inline-block h-3 w-[2px] align-middle bg-rose-300 animate-pulse" />
                      )}
                    </p>
                    <div className="relative mt-2 flex flex-wrap items-center gap-1 opacity-100 transition-opacity duration-200 sm:absolute sm:-top-4 sm:right-3 sm:mt-0 sm:flex-nowrap sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      {isUser ? (
                        <button
                          type="button"
                          onClick={() => onMessageAction?.("edit", i, msg)}
                          className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                          title="Edit this message"
                          aria-label="Edit your message"
                        >
                          Edit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMessageAction?.("regenerate", i, msg)}
                          className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                          title="Regenerate from this reply"
                          aria-label={`Regenerate from ${actionTargetLabel(msg)}`}
                        >
                          Regen
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onMessageAction?.("branch", i, msg)}
                        className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                        title="Branch from this message"
                        aria-label={`Branch from ${actionTargetLabel(msg)}`}
                      >
                        Branch
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyMessage(i, msg.text)}
                        className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                        title="Copy this message"
                        aria-label={`Copy ${actionTargetLabel(msg)}`}
                      >
                        {copiedIdx === i ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onMessageAction?.("delete", i, msg)}
                        className="rounded-full border border-rose-300/25 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-rose-100/85 shadow-lg transition hover:text-rose-50"
                        title="Delete this message"
                        aria-label={`Delete ${actionTargetLabel(msg)}`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {isFailed && isLastAssistant && onRetry && (
                    <div className="mt-2 ml-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRetry()}
                        disabled={isProcessing}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-50 shadow-[0_4px_14px_-4px_rgba(251,191,36,0.4)] transition hover:-translate-y-0.5 hover:bg-amber-500/30 active:translate-y-0 disabled:opacity-40"
                        title="Retry the last message"
                        aria-label="Retry the last message"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <polyline points="23 4 23 10 17 10" />
                          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                        </svg>
                        Retry
                      </button>
                      <span className="text-[10px] text-white/55">Your message is safe — I'll try again.</span>
                    </div>
                  )}
                  {!isUser && !isFailed && onReact && (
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

          {streamingText && !latestMessageIsStreaming && (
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

      {/* Status stripe */}
      {(speaking || voiceQueued) && (
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-rose-500/[0.08] px-5 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
          <div className="flex items-center gap-2">
            <span className="voice-bars" aria-hidden>
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>{speaking ? "Playing voice" : "Voice queued"}</span>
          </div>
          <span className="text-white/50">{replyMode.replace("_", " ")}</span>
        </div>
      )}

      {/* Composer */}
      <form
        id="lilly-composer"
        onSubmit={handleSubmit}
        aria-label={`Message ${characterName}`}
        className={`relative shrink-0 border-t border-white/[0.07] px-3 py-3 transition-colors duration-300 md:px-4 ${
          listening ? "bg-rose-500/[0.04]" : composerFocused ? "bg-white/[0.015]" : ""
        }`}
      >
        {/* Focus accent rail — subtle colored gradient that appears on focus */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-[1px] transition-opacity duration-300 ${
            composerFocused || listening ? "opacity-100" : "opacity-0"
          }`}
          style={{
            background: listening
              ? "linear-gradient(90deg, transparent, rgba(255,94,143,0.55), transparent)"
              : "linear-gradient(90deg, transparent, rgba(255,176,76,0.45), rgba(255,94,143,0.45), transparent)",
          }}
          aria-hidden
        />

        {showJumpToLatest && (
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              onClick={jumpToLatest}
              className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] shadow-lg backdrop-blur transition-all hover:-translate-y-0.5 ${
                unreadCount > 0
                  ? "border-rose-300/50 bg-rose-500/25 text-rose-50"
                  : "border-white/20 bg-white/[0.04] text-white/75 hover:text-white"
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
          </div>
        )}

        {composerExpanded && messages.length > 0 && (
          <div className="mb-3">
            <QuickPrompts onSend={handleQuickSend} toneMode={toneMode} disabled={isProcessing} />
          </div>
        )}

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => setComposerExpanded((v) => !v)}
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition hover:bg-white/[0.09] hover:text-white ${
              composerExpanded ? "!border-rose-300/50 !bg-rose-500/20 !text-rose-100" : ""
            }`}
            aria-label="Toggle quick prompts"
              aria-expanded={composerExpanded}
              title="Quick prompts"
            >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`transition-transform duration-200 ${composerExpanded ? "rotate-45" : ""}`}
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>

          <div
            className={`relative min-w-0 flex-1 rounded-[22px] transition-all duration-200 ${
              listening
                ? "ring-2 ring-rose-400/50 ring-offset-2 ring-offset-[var(--ink-900,#0b0b14)]"
                : composerFocused
                  ? "ring-2 ring-rose-400/30"
                  : ""
            }`}
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={handleInputChange}
              onKeyDown={onKeyDown}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              placeholder={
                listening
                  ? "Listening... speak naturally"
                  : isProcessing
                    ? `${characterName} is composing a reply...`
                    : `Say something to ${characterName}...`
              }
              disabled={isProcessing}
              maxLength={4000}
              aria-label={`Message to ${characterName}`}
              className="lilly-input min-h-[48px] !rounded-[22px] !pl-5 !pr-14 !py-3 max-h-32 resize-none scrollbar-thin"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <MicButton listening={listening} onToggle={onMicToggle} />
            </div>
            {/* Character counter — appears only when you're deep into a message */}
            {input.length > 400 && (
              <div
                className={`pointer-events-none absolute -top-2.5 right-3 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tabular-nums ${
                  input.length > 3800
                    ? "bg-rose-500/80 text-white"
                    : input.length > 2500
                      ? "bg-amber-400/80 text-black"
                      : "bg-white/10 text-white/70"
                }`}
              >
                {input.length} / 4000
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={sendDisabled}
            aria-label={isProcessing ? "Sending..." : "Send message"}
            title={isProcessing ? "Sending..." : input.trim() ? "Send (Enter)" : "Type a message first"}
            className="group relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-amber-400 text-white shadow-[0_10px_30px_-8px_rgba(255,94,143,0.7)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-6px_rgba(255,94,143,0.8)] active:translate-y-0 disabled:from-white/10 disabled:to-white/10 disabled:text-white/30 disabled:shadow-none"
          >
            {isProcessing ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-white" />
            ) : (
              <svg
                className="h-5 w-5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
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
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5 text-[10px] font-medium text-white/40">
          <span className="flex min-w-0 items-center gap-2">
            {listening ? (
              <span className="inline-flex items-center gap-1.5 text-rose-200/90">
                <span className="voice-bars" aria-hidden>
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span className="uppercase tracking-[0.22em]">Listening — speak naturally</span>
              </span>
            ) : isProcessing ? (
                <span className="inline-flex items-center gap-1.5 text-cyan-200/90">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  <span className="uppercase tracking-[0.22em]">
                  {speaking ? "Voice playing" : voiceQueued ? "Voice queued" : `${characterName} is composing`}
                  </span>
                </span>
            ) : (
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  <span className="kbd">Enter</span> send
                </span>
                <span className="text-white/20">·</span>
                <span>
                  <span className="kbd">Shift</span>+<span className="kbd">Enter</span> newline
                </span>
                <span className="hidden sm:inline text-white/20">·</span>
                <span className="hidden sm:inline">
                  <span className="kbd">/</span> focus
                </span>
              </span>
            )}
          </span>
          <span className="max-w-[45%] shrink-0 truncate text-right uppercase tracking-[0.22em] text-white/55" title={composerModeHint}>
            {composerModeHint}
          </span>
        </div>
      </form>
    </section>
  );
});
