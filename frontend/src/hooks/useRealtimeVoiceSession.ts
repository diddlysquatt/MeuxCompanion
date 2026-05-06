import { useCallback, useRef, useState } from "react";
import {
  XaiRealtimeClient,
  requestXaiRealtimeSessionToken,
  type XaiRealtimeSessionToken,
} from "../services/realtimeVoice/xaiRealtimeClient";

export type VoiceSessionState =
  | "idle"
  | "requesting_token"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "interrupted"
  | "reconnecting"
  | "ended"
  | "error";

export interface RealtimeVoiceTranscriptEvent {
  role: "user" | "assistant" | "system";
  text: string;
  partial: boolean;
}

function transcriptFromEvent(event: Record<string, unknown>): RealtimeVoiceTranscriptEvent | null {
  const type = String(event.type || "");
  const text =
    typeof event.transcript === "string"
      ? event.transcript
      : typeof event.text === "string"
        ? event.text
        : typeof event.delta === "string"
          ? event.delta
          : "";
  if (!text) return null;
  const role = type.includes("input") || type.includes("user") ? "user" : type.includes("system") ? "system" : "assistant";
  return { role, text, partial: type.includes("delta") || type.includes("partial") };
}

export function useRealtimeVoiceSession() {
  const clientRef = useRef<XaiRealtimeClient | null>(null);
  const [state, setState] = useState<VoiceSessionState>("idle");
  const [token, setToken] = useState<XaiRealtimeSessionToken | null>(null);
  const [transcript, setTranscript] = useState<RealtimeVoiceTranscriptEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    clientRef.current?.close();
    clientRef.current = null;
    setState("ended");
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setTranscript([]);
    setState("requesting_token");
    try {
      const nextToken = await requestXaiRealtimeSessionToken();
      setToken(nextToken);
      setState("connecting");

      const client = new XaiRealtimeClient(nextToken);
      clientRef.current = client;
      client.onEvent((event) => {
        const type = String(event.type || "");
        const transcriptEvent = transcriptFromEvent(event);
        if (transcriptEvent) {
          setTranscript((prev) => [...prev, transcriptEvent]);
        }
        if (type.includes("response.audio") || type.includes("speech")) setState("speaking");
        else if (type.includes("input_audio_buffer.speech_started")) setState("listening");
        else if (type.includes("response.created")) setState("thinking");
        else if (type.includes("response.done")) setState("listening");
      });
      await client.connect();
      setState("listening");
    } catch (err) {
      clientRef.current?.close();
      clientRef.current = null;
      setError(err instanceof Error ? err.message : "Realtime voice failed to start.");
      setState("error");
    }
  }, []);

  return {
    state,
    token,
    transcript,
    error,
    start,
    stop,
    connected: state === "listening" || state === "thinking" || state === "speaking",
  };
}
