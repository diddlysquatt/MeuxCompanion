import { useCallback, useRef, useState } from "react";
import type {
  XaiRealtimeClient,
  XaiRealtimeSessionToken,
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

export interface RealtimeVoiceStartOptions {
  characterId?: string;
  deviceId?: string;
  vadSensitivity?: number;
}

function transcriptFromEvent(event: Record<string, unknown>): RealtimeVoiceTranscriptEvent | null {
  const type = String(event.type || "");
  if (type.includes("audio") && !type.includes("transcript")) return null;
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
  const [micLevel, setMicLevel] = useState(0);
  const [outputAudioActive, setOutputAudioActive] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const transcriptRef = useRef<RealtimeVoiceTranscriptEvent[]>([]);
  const characterIdRef = useRef("lilly");

  const compactTranscript = useCallback((events: RealtimeVoiceTranscriptEvent[]) => {
    const compacted: { role: "user" | "assistant"; text: string }[] = [];
    for (const event of events) {
      if (event.role === "system") continue;
      const text = event.text.trim();
      if (!text) continue;
      const last = compacted[compacted.length - 1];
      if (last && last.role === event.role && event.partial) {
        last.text = `${last.text}${text}`.trim();
        continue;
      }
      if (last && last.role === event.role && last.text === text) {
        continue;
      }
      compacted.push({ role: event.role, text });
    }
    return compacted
      .map((item) => ({ ...item, text: item.text.replace(/\s+/g, " ").trim() }))
      .filter((item) => item.text.length > 0);
  }, []);

  const persistTranscript = useCallback(async () => {
    const messages = compactTranscript(transcriptRef.current);
    if (messages.length === 0) return;
    setSaveState("saving");
    try {
      const response = await fetch("/api/voice/realtime/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ character_id: characterIdRef.current, messages }),
      });
      if (!response.ok) throw new Error(`Transcript save failed: ${response.status}`);
      setSaveState("saved");
    } catch (err) {
      console.warn("live voice transcript save failed", err);
      setSaveState("error");
    }
  }, [compactTranscript]);

  const stop = useCallback(() => {
    void persistTranscript();
    clientRef.current?.close();
    clientRef.current = null;
    setMicLevel(0);
    setOutputAudioActive(false);
    setState("ended");
  }, [persistTranscript]);

  const start = useCallback(async (options: RealtimeVoiceStartOptions = {}) => {
    setError(null);
    setTranscript([]);
    transcriptRef.current = [];
    setMicLevel(0);
    setOutputAudioActive(false);
    setSaveState("idle");
    characterIdRef.current = options.characterId || "lilly";
    setState("requesting_token");
    try {
      // Load the realtime client on demand so it stays out of the initial bundle.
      const { XaiRealtimeClient: XaiRealtimeClientCtor, requestXaiRealtimeSessionToken } = await import(
        "../services/realtimeVoice/xaiRealtimeClient"
      );
      const nextToken = await requestXaiRealtimeSessionToken(options.characterId || "lilly");
      setToken(nextToken);
      setState("connecting");

      const client = new XaiRealtimeClientCtor(nextToken, {
        onMicLevel: setMicLevel,
        onOutputAudio: setOutputAudioActive,
        onConnectionProblem: (message) => {
          clientRef.current?.close();
          clientRef.current = null;
          setMicLevel(0);
          setOutputAudioActive(false);
          setError(message);
          setState("error");
        },
      });
      clientRef.current = client;
      client.onEvent((event) => {
        const type = String(event.type || "");
        const transcriptEvent = transcriptFromEvent(event);
        if (transcriptEvent) {
          transcriptRef.current = [...transcriptRef.current, transcriptEvent];
          setTranscript((prev) => [...prev, transcriptEvent]);
        }
        if (type.includes("response.audio") || type.includes("speech")) setState("speaking");
        else if (type.includes("input_audio_buffer.speech_started")) setState("listening");
        else if (type.includes("response.created")) setState("thinking");
        else if (type.includes("response.done")) setState("listening");
      });
      await client.connect({ vadSensitivity: options.vadSensitivity });
      await client.startMicrophone(options.deviceId);
      setState("listening");
    } catch (err) {
      clientRef.current?.close();
      clientRef.current = null;
      setMicLevel(0);
      setOutputAudioActive(false);
      setError(err instanceof Error ? err.message : "Realtime voice failed to start.");
      setState("error");
    }
  }, []);

  return {
    state,
    token,
    transcript,
    error,
    micLevel,
    outputAudioActive,
    saveState,
    start,
    stop,
    connected: state === "listening" || state === "thinking" || state === "speaking",
  };
}
