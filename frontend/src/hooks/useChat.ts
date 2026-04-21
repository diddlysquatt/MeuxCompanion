import { useState, useCallback, useRef } from "react";
import type { ChatMessage } from "../types";
import type { SentenceTask } from "./useAudioQueue";

interface SendMessageOptions {
  visibleUserMessage?: boolean;
}

const MAX_VISIBLE_MESSAGES = 40;

function trimVisibleMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= MAX_VISIBLE_MESSAGES) {
    return messages;
  }
  return messages.slice(-MAX_VISIBLE_MESSAGES);
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [totalMessageCount, setTotalMessageCount] = useState(0);
  const onSentenceRef = useRef<((task: SentenceTask) => void) | null>(null);
  const onAudioRef = useRef<((index: number, audio: string) => void) | null>(null);

  const sendMessage = useCallback(
    async (characterId: string, text: string, options: SendMessageOptions = {}) => {
      if (options.visibleUserMessage ?? true) {
        const userMsg: ChatMessage = { role: "user", text };
        setMessages((prev) => trimVisibleMessages([...prev, userMsg]));
        setTotalMessageCount((prev) => prev + 1);
      }
      setLoading(true);
      setStreamingText("");

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ character_id: characterId, message: text }),
        });

        if (!res.ok) throw new Error("Chat request failed");

        const reader = res.body?.getReader();
        if (!reader) throw new Error("No reader");

        const decoder = new TextDecoder();
        let displayText = "";
        let lastExpression = "neutral";
        let responseMode = "playful";
        let turnKind = "casual";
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
              } else if (data.type === "text") {
                // Streaming text for display (raw from LLM, may contain tags)
                displayText += data.text;
                // Strip expression tags for display
                const cleanDisplay = displayText
                  .replace(/<<\/?[^>]*>>\s*/g, "")
                  .replace(/\[expression:\s*[^\]]+\]\s*/g, "");
                setStreamingText(cleanDisplay);
              } else if (data.type === "sentence") {
                // Per-sentence event with expression
                lastExpression = data.expression;
                onSentenceRef.current?.({
                  index: data.index,
                  expression: data.expression,
                  text: data.text,
                });
              } else if (data.type === "audio") {
                // Audio data for a sentence
                onAudioRef.current?.(data.index, data.audio);
              }
            } catch {
              // skip malformed JSON
            }
          }
        }

        // Strip tags from final display text
        const cleanFull = displayText
          .replace(/<<\/?[^>]*>>\s*/g, "")
          .replace(/\[expression:\s*[^\]]+\]\s*/g, "");
        const assistantMsg: ChatMessage = {
          role: "assistant",
          text: cleanFull,
          expression: lastExpression,
          responseMode,
          turnKind,
        };
        setMessages((prev) => trimVisibleMessages([...prev, assistantMsg]));
        setTotalMessageCount((prev) => prev + 1);
        setStreamingText("");
        return assistantMsg;
      } catch (err) {
        console.error("Chat error:", err);
        const errorMsg: ChatMessage = {
          role: "assistant",
          text: "Sorry, I couldn't respond right now...",
          expression: "neutral",
          responseMode: "grounding",
          turnKind: "task",
        };
        setMessages((prev) => trimVisibleMessages([...prev, errorMsg]));
        setTotalMessageCount((prev) => prev + 1);
        setStreamingText("");
        return errorMsg;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadHistory = useCallback(async (characterId: string) => {
    try {
      const res = await fetch(`/api/chat/history/${characterId}?limit=24`);
      if (!res.ok) throw new Error("Failed to load chat history");
      const data = await res.json();
      const restored: ChatMessage[] = (data.messages || [])
        .filter((msg: { role?: string; content?: string }) => msg.role === "user" || msg.role === "assistant")
        .map((msg: { role: "user" | "assistant"; content: string }) => ({
          role: msg.role,
          text: msg.content,
        }));
      setMessages(trimVisibleMessages(restored));
      setTotalMessageCount(restored.length);
      setStreamingText("");
      return restored;
    } catch (err) {
      console.error("History load error:", err);
      setMessages([]);
      setTotalMessageCount(0);
      setStreamingText("");
      return [];
    }
  }, []);

  const clearMessages = useCallback(async (characterId?: string) => {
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

  return {
    messages,
    totalMessageCount,
    loading,
    streamingText,
    sendMessage,
    loadHistory,
    clearMessages,
    setOnSentence,
    setOnAudio,
  };
}
