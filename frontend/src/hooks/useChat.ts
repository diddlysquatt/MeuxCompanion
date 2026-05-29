import { useState, useCallback, useRef } from "react";
import type { ChatMessage, WardrobeAction } from "../types";
import type { SentenceTask } from "./useAudioQueue";
import { EXPRESSION_BY_ID, FACE_TOKEN_REGEX } from "../data/expressionPalette";

interface SendMessageOptions {
  visibleUserMessage?: boolean;
  isRetry?: boolean;
  wantsVoice?: boolean;
}

interface StreamSentenceEvent {
  type: "sentence";
  index: number;
  expression: string;
  model_expression?: string;
  text: string;
  streaming_text?: string;
}

interface StreamAudioUnavailableEvent {
  type: "audio_unavailable";
  index: number;
  expression?: string;
  model_expression?: string;
  text?: string;
}

interface AbortActiveResponseOptions {
  keepResolvedText?: boolean;
}

const MAX_VISIBLE_MESSAGES = 40;

// Phrases that indicate a failed / dropped streaming reply.
// Used to de-dupe and mark them in the UI.
const FAILED_REPLY_MARKERS = [
  "Sorry, the connection dropped before I could finish",
  "Sorry, I couldn't get that response through cleanly",
  "Sorry, I couldn't respond right now",
];

function isFailedReply(text: string): boolean {
  if (!text) return false;
  return FAILED_REPLY_MARKERS.some((marker) => text.includes(marker));
}

function trimVisibleMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= MAX_VISIBLE_MESSAGES) {
    return messages;
  }
  return messages.slice(-MAX_VISIBLE_MESSAGES);
}

function joinResolvedSegments(segments: string[]): string {
  return segments
    .map((segment) => segment.trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

// Tracks the most recent [face: X] token observed mid-stream so the parent
// can swap the portrait in real time. Returns the latest expression id
// (or null) and strips the token from text before display.
export function extractLatestFaceToken(text: string): { latest: string | null; cleaned: string } {
  let latest: string | null = null;
  const cleaned = String(text || "").replace(FACE_TOKEN_REGEX, (_match, key?: string) => {
    if (key) {
      const normalized = String(key).trim().toLowerCase();
      if (EXPRESSION_BY_ID.has(normalized)) {
        latest = normalized;
      }
    }
    return "";
  });
  return { latest, cleaned };
}

function cleanAssistantDisplayText(text: string): string {
  return String(text || "")
    .replace(/<<\/?[^>]*>>\s*/g, "")
    .replace(FACE_TOKEN_REGEX, "")
    .replace(/\[expression:\s*[^\]]+\]\s*/gi, "")
    .replace(/\[(?:emotion|mood|tone|stage direction|internal):[^\]]+\]\s*/gi, "")
    .replace(/(^|\s)\*([^*\n]{1,90})\*/g, (match, prefix: string, inner: string) => {
      const lower = inner.trim().toLowerCase();
      const looksLikeStageDirection =
        /\b(smiles?|laughs?|blushes?|whispers?|leans?|sighs?|giggles?|looks?|touches?|winks?|nods?|tilts?|breathes?|grins?|pouts?|raises?|pauses?)\b/.test(lower) ||
        /\b(softly|teasingly|playfully|sultry|flirty|tenderly|quietly)\b/.test(lower);
      return looksLikeStageDirection ? prefix : match;
    })
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [totalMessageCount, setTotalMessageCount] = useState(0);
  const activeRequestIdRef = useRef(0);
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const activeAbortStateRef = useRef<{ requestId: number; keepResolvedText: boolean } | null>(null);
  const onSentenceRef = useRef<((task: SentenceTask) => void) | null>(null);
  const onAudioRef = useRef<((index: number, audio: string) => void) | null>(null);
  const onAudioUnavailableRef = useRef<((task: SentenceTask) => void) | null>(null);
  const onWardrobeActionRef = useRef<((action: WardrobeAction) => void) | null>(null);
  const onLiveExpressionRef = useRef<((expression: string) => void) | null>(null);
  const streamingDraftRef = useRef<{ requestId: number } | null>(null);
  const activeTurnKeyRef = useRef<string | null>(null);
  // Bumped by both loadHistory and sendMessage so a slow startup history-load
  // never clobbers a message the user already sent while it was in flight.
  const historyLoadTokenRef = useRef(0);

  const sendMessage = useCallback(
    async (characterId: string, text: string, options: SendMessageOptions = {}) => {
      const messageText = text.trim();
      if (!messageText) return null;
      const visibleUserMessage = options.visibleUserMessage ?? true;
      const turnModeKey = options.isRetry ? "retry" : visibleUserMessage ? "visible" : "hidden";
      const turnKey = `${characterId}\u0000${turnModeKey}\u0000${messageText}`;
      if (activeTurnKeyRef.current) {
        return null;
      }
      activeTurnKeyRef.current = turnKey;
      // Invalidate any in-flight history load so it can't overwrite this turn.
      historyLoadTokenRef.current += 1;
      activeAbortControllerRef.current?.abort();
      streamingDraftRef.current = null;
      setMessages((prev) => prev.map((message) => (
        message.streaming ? { ...message, streaming: false } : message
      )));
      if (visibleUserMessage) {
        const userMsg: ChatMessage = { role: "user", text: messageText };
        setMessages((prev) => trimVisibleMessages([...prev, userMsg]));
        setTotalMessageCount((prev) => prev + 1);
      }

      const requestId = activeRequestIdRef.current + 1;
      activeRequestIdRef.current = requestId;
      const controller = new AbortController();
      activeAbortControllerRef.current = controller;
      activeAbortStateRef.current = { requestId, keepResolvedText: false };
      setLoading(true);
      setStreamingText("");

      let rawTailText = "";
      let streamingBaseText = "";
      let lastExpression = "neutral";
      let responseMode = "playful";
      let turnKind = "casual";
      let streamFailed = false;
      const resolvedSegments: string[] = [];
      const isCurrentRequest = () => activeRequestIdRef.current === requestId;
      const wantsVoice = options.wantsVoice ?? false;

      const upsertStreamingDraft = (textValue: string) => {
        const nextText = textValue.trim();
        if (!nextText || !isCurrentRequest()) return;
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (
            streamingDraftRef.current?.requestId === requestId &&
            last?.role === "assistant" &&
            last.streaming
          ) {
            next[next.length - 1] = {
              ...last,
              text: nextText,
              expression: lastExpression,
              responseMode,
              turnKind,
              wantsVoice,
            };
            return trimVisibleMessages(next);
          }

          streamingDraftRef.current = { requestId };
          return trimVisibleMessages([
            ...next,
            {
              role: "assistant",
              text: nextText,
              expression: lastExpression,
              responseMode,
              turnKind,
              wantsVoice,
              streaming: true,
            },
          ]);
        });
      };

      const finalizeAssistant = (assistantMsg: ChatMessage) => {
        if (!isCurrentRequest()) return;
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (
            streamingDraftRef.current?.requestId === requestId &&
            last?.role === "assistant" &&
            last.streaming
          ) {
            next[next.length - 1] = { ...assistantMsg, streaming: false };
            return trimVisibleMessages(next);
          }
          return trimVisibleMessages([...next, assistantMsg]);
        });
        streamingDraftRef.current = null;
        setTotalMessageCount((prev) => prev + 1);
      };

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            character_id: characterId,
            message: messageText,
            is_retry: options.isRetry ?? false,
            wants_voice: options.wantsVoice ?? false,
          }),
        });

        if (!res.ok) throw new Error("Chat request failed");

        const reader = res.body?.getReader();
        if (!reader) throw new Error("No reader");

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const dataStr = line.slice(6);
            try {
              const data = JSON.parse(dataStr);

              if (data.type === "meta") {
                responseMode = data.response_mode?.style ?? responseMode;
                turnKind = data.response_mode?.turn_kind ?? turnKind;
                if (data.wardrobe_action) {
                  onWardrobeActionRef.current?.(data.wardrobe_action as WardrobeAction);
                }
              } else if (data.type === "text") {
                rawTailText += data.text;
                // Detect [face: X] tokens as they stream and push expression
                // updates immediately so the portrait swaps on the same beat
                // the LLM "feels" — not when the sentence finishes.
                const { latest: liveFace } = extractLatestFaceToken(rawTailText);
                if (liveFace && liveFace !== lastExpression && isCurrentRequest()) {
                  lastExpression = liveFace;
                  onLiveExpressionRef.current?.(liveFace);
                }
                const cleanTail = cleanAssistantDisplayText(rawTailText);
                const nextStreamingText = [streamingBaseText, cleanTail.trim()].filter(Boolean).join(" ").trim();
                if (isCurrentRequest()) {
                  setStreamingText(nextStreamingText);
                  upsertStreamingDraft(nextStreamingText);
                }
              } else if (data.type === "sentence") {
                const sentence = data as StreamSentenceEvent;
                const cleanSentenceText = cleanAssistantDisplayText(sentence.text);
                // If the SSE event already supplies an expression we trust it,
                // but a mid-sentence [face: X] token can override it for that
                // beat. Backend should still consider this the canonical event.
                lastExpression = sentence.expression;
                resolvedSegments[sentence.index] = cleanSentenceText;
                rawTailText = "";
                streamingBaseText =
                  typeof sentence.streaming_text === "string" && sentence.streaming_text.trim()
                    ? cleanAssistantDisplayText(sentence.streaming_text)
                    : joinResolvedSegments(resolvedSegments);
                if (streamingBaseText && isCurrentRequest()) {
                  setStreamingText(streamingBaseText);
                  upsertStreamingDraft(streamingBaseText);
                }
                if (isCurrentRequest()) {
                  onSentenceRef.current?.({
                    index: sentence.index,
                    expression: sentence.expression,
                    modelExpression: sentence.model_expression ?? sentence.expression,
                    text: cleanSentenceText,
                  });
                }
              } else if (data.type === "audio") {
                // Audio data for a sentence
                if (isCurrentRequest()) {
                  onAudioRef.current?.(data.index, data.audio);
                }
              } else if (data.type === "audio_unavailable") {
                const audioUnavailable = data as StreamAudioUnavailableEvent;
                if (isCurrentRequest()) {
                  onAudioUnavailableRef.current?.({
                    index: audioUnavailable.index,
                    expression: audioUnavailable.expression ?? lastExpression,
                    modelExpression: audioUnavailable.model_expression ?? audioUnavailable.expression ?? lastExpression,
                    text: audioUnavailable.text ?? "",
                  });
                }
              } else if (data.type === "error") {
                streamFailed = true;
              } else if (data.type === "done") {
                if (data.failed) streamFailed = true;
              }
            } catch {
              // skip malformed JSON
            }
          }
        }

        // Strip tags from final display text
        const cleanFull = [streamingBaseText, rawTailText]
          .filter(Boolean)
          .join(" ")
          .trim();
        const resolvedFull = joinResolvedSegments(resolvedSegments);
        const finalResolvedText = cleanAssistantDisplayText(resolvedFull || cleanFull);
        const failed = streamFailed || isFailedReply(finalResolvedText);
        const finalText =
          failed && !finalResolvedText.trim()
            ? "The connection dropped before I could finish — tap retry and I'll try again."
            : finalResolvedText;
        const assistantMsg: ChatMessage = {
          role: "assistant",
          text: finalText,
          expression: lastExpression,
          modelExpression: undefined,
          responseMode,
          turnKind,
          failed,
          wantsVoice: options.wantsVoice ?? false,
        };
        if (isCurrentRequest()) {
          finalizeAssistant(assistantMsg);
          setStreamingText("");
        }
        return assistantMsg;
      } catch (err) {
        const aborted = err instanceof DOMException
          ? err.name === "AbortError"
          : typeof err === "object" && err !== null && "name" in err && err.name === "AbortError";
        if (aborted) {
          const abortState = activeAbortStateRef.current;
          const partialResolvedText = joinResolvedSegments(resolvedSegments);
          if (isCurrentRequest()) {
            setStreamingText("");
            if (
              abortState?.requestId === requestId &&
              abortState.keepResolvedText &&
              partialResolvedText
            ) {
              const assistantMsg: ChatMessage = {
                role: "assistant",
                text: partialResolvedText,
                expression: lastExpression,
                modelExpression: undefined,
                responseMode,
                turnKind,
                failed: false,
                wantsVoice: options.wantsVoice ?? false,
              };
              finalizeAssistant(assistantMsg);
              return assistantMsg;
            }
            const draftRequestId = (streamingDraftRef.current as { requestId: number } | null)?.requestId;
            if (draftRequestId === requestId) {
              setMessages((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                if (last?.role === "assistant" && last.streaming) {
                  next.pop();
                  return trimVisibleMessages(next);
                }
                return prev;
              });
              streamingDraftRef.current = null;
            }
          }
          return null;
        }

        const errorMsg: ChatMessage = {
          role: "assistant",
          text: "Sorry, I couldn't get that response through cleanly. Your message stayed in the chat. Tap Regen to try again.",
          expression: "neutral",
          modelExpression: undefined,
          responseMode: "grounding",
          turnKind: "task",
          failed: true,
          wantsVoice: options.wantsVoice ?? false,
        };
        if (isCurrentRequest()) {
          finalizeAssistant(errorMsg);
          setStreamingText("");
        }
        return errorMsg;
      } finally {
        if (activeRequestIdRef.current === requestId) {
          activeAbortControllerRef.current = null;
          activeAbortStateRef.current = null;
          setLoading(false);
        }
        if (activeTurnKeyRef.current === turnKey) {
          activeTurnKeyRef.current = null;
        }
      }
    },
    []
  );

  const abortActiveResponse = useCallback((options: AbortActiveResponseOptions = {}) => {
    const controller = activeAbortControllerRef.current;
    const abortState = activeAbortStateRef.current;
    if (!controller || !abortState) {
      return false;
    }
    activeAbortStateRef.current = {
      ...abortState,
      keepResolvedText: options.keepResolvedText ?? true,
    };
    controller.abort();
    return true;
  }, []);

  const retryLast = useCallback(
    async (characterId: string, options: { wantsVoice?: boolean } = {}) => {
      // Pop the last assistant bubble from the UI and ask the backend to retry.
      let lastUserText: string | null = null;
      let retryWantsVoice = options.wantsVoice ?? false;
      setMessages((prev) => {
        const next = [...prev];
        // Drop trailing assistant bubble(s) — these were the failed reply
        while (next.length > 0 && next[next.length - 1].role === "assistant") {
          const dropped = next.pop();
          if (typeof dropped?.wantsVoice === "boolean") {
            retryWantsVoice = dropped.wantsVoice;
          }
        }
        // Find the last user message to re-send
        for (let i = next.length - 1; i >= 0; i--) {
          if (next[i].role === "user") {
            lastUserText = next[i].text;
            break;
          }
        }
        return next;
      });
      // Mirror this on the backend — drop trailing assistant turn from the session file
      try {
        await fetch(`/api/chat/drop_last?character_id=${encodeURIComponent(characterId)}`, {
          method: "POST",
        });
      } catch (err) {
        console.error("Drop last error:", err);
      }
      if (!lastUserText) return;
      // Re-send the last user message without re-adding it visibly (it's still in the list)
      // and flag is_retry so the backend doesn't duplicate the user turn in the session log.
      await sendMessage(characterId, lastUserText, {
        visibleUserMessage: false,
        isRetry: true,
        wantsVoice: retryWantsVoice,
      });
    },
    [sendMessage]
  );

  const loadHistory = useCallback(async (characterId: string) => {
    const token = (historyLoadTokenRef.current += 1);
    const isStale = () => historyLoadTokenRef.current !== token;
    try {
      // One-shot cleanup of any "connection dropped" rows left from previous backend hiccups.
      try {
        await fetch(`/api/chat/prune_failed?character_id=${encodeURIComponent(characterId)}`, {
          method: "POST",
        });
      } catch {
        /* best-effort cleanup */
      }

      const res = await fetch(`/api/chat/history/${characterId}?limit=24`);
      if (!res.ok) throw new Error("Failed to load chat history");
      const data = await res.json();
      // A send (or newer load) happened while this was in flight — don't clobber it.
      if (isStale()) return null;
      const restored: ChatMessage[] = (data.messages || [])
        .filter((msg: { role?: string; content?: string }) => msg.role === "user" || msg.role === "assistant")
        .map((msg: { role: "user" | "assistant"; content: string }) => {
          const text = msg.role === "assistant" ? cleanAssistantDisplayText(msg.content) : msg.content;
          return {
            role: msg.role,
            text,
            failed: msg.role === "assistant" && isFailedReply(text),
          };
        });
      setMessages(trimVisibleMessages(restored));
      setTotalMessageCount(restored.length);
      setStreamingText("");
      return restored;
    } catch (err) {
      console.error("History load error:", err);
      if (isStale()) return null;
      setMessages([]);
      setTotalMessageCount(0);
      setStreamingText("");
      return [];
    }
  }, []);

  const clearMessages = useCallback(async (characterId?: string) => {
    const controller = activeAbortControllerRef.current;
    const abortState = activeAbortStateRef.current;
    if (controller && abortState) {
      activeAbortStateRef.current = { ...abortState, keepResolvedText: false };
      controller.abort();
    }
    if (characterId) {
      try {
        await fetch(`/api/chat/clear?character_id=${encodeURIComponent(characterId)}`, {
          method: "POST",
        });
      } catch (err) {
        console.error("Clear chat error:", err);
      }
    }
    setMessages([]);
    setTotalMessageCount(0);
    setStreamingText("");
  }, []);

  const setOnSentence = useCallback((cb: (task: SentenceTask) => void) => {
    onSentenceRef.current = cb;
  }, []);

  const setOnAudio = useCallback((cb: (index: number, audio: string) => void) => {
    onAudioRef.current = cb;
  }, []);

  const setOnAudioUnavailable = useCallback((cb: (task: SentenceTask) => void) => {
    onAudioUnavailableRef.current = cb;
  }, []);

  const setOnWardrobeAction = useCallback((cb: (action: WardrobeAction) => void) => {
    onWardrobeActionRef.current = cb;
  }, []);

  const setOnLiveExpression = useCallback((cb: (expression: string) => void) => {
    onLiveExpressionRef.current = cb;
  }, []);

  return {
    messages,
    totalMessageCount,
    loading,
    streamingText,
    sendMessage,
    retryLast,
    loadHistory,
    clearMessages,
    setOnSentence,
    setOnAudio,
    setOnAudioUnavailable,
    setOnWardrobeAction,
    setOnLiveExpression,
    abortActiveResponse,
  };
}
