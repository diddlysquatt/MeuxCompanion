import { useRef, useCallback, useState, useEffect } from "react";
import { useAudioAnalyser } from "./useAudioAnalyser";

export interface SentenceTask {
  index: number;
  expression: string;
  modelExpression?: string;
  text: string;
}

interface QueueEntry {
  task: SentenceTask;
  audio: string | null;
}

interface CachedAudioBlob {
  url: string;
  mimeType: string;
}

const AUDIO_BLOB_CACHE_LIMIT = 48;
const PENDING_AUDIO_GRACE_MS = 520;
const FINAL_EXPRESSION_SETTLE_MS = 220;

export function useAudioQueue() {
  const [speaking, setSpeaking] = useState(false);
  const [pendingSpeech, setPendingSpeech] = useState(false);
  const entriesRef = useRef<Map<number, QueueEntry>>(new Map());
  const nextToPlayRef = useRef(0);
  const playingRef = useRef(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const onExpressionChangeRef = useRef<((expr: string, modelExpr?: string) => void) | null>(null);
  const neutralExpressionRef = useRef({ expression: "neutral", modelExpression: "neutral" });
  const audioBlobCacheRef = useRef<Map<string, CachedAudioBlob>>(new Map());
  const pendingAudioTimeoutRef = useRef<number | null>(null);
  const expressionSettleTimeoutRef = useRef<number | null>(null);
  const { connectAudio, getAudioLevels, disconnect } = useAudioAnalyser();
  const pendingSpeechEnvelopeRef = useRef(0);

  // Store connect/disconnect in refs to avoid stale closures
  const connectRef = useRef(connectAudio);
  const disconnectRef = useRef(disconnect);
  useEffect(() => { connectRef.current = connectAudio; }, [connectAudio]);
  useEffect(() => { disconnectRef.current = disconnect; }, [disconnect]);

  const getCachedAudioBlob = useCallback((base64Audio: string) => {
    const cache = audioBlobCacheRef.current;
    const cached = cache.get(base64Audio);
    if (cached) {
      cache.delete(base64Audio);
      cache.set(base64Audio, cached);
      return cached;
    }

    const byteChars = atob(base64Audio);
    const byteArray = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArray[i] = byteChars.charCodeAt(i);
    }
    const mimeType = "audio/mp3";
    const blob = new Blob([byteArray], { type: mimeType });
    const nextEntry = {
      url: URL.createObjectURL(blob),
      mimeType,
    };
    cache.set(base64Audio, nextEntry);
    while (cache.size > AUDIO_BLOB_CACHE_LIMIT) {
      const oldestKey = cache.keys().next().value;
      if (!oldestKey) break;
      const oldestEntry = cache.get(oldestKey);
      if (oldestEntry) {
        URL.revokeObjectURL(oldestEntry.url);
      }
      cache.delete(oldestKey);
    }
    return nextEntry;
  }, []);

  useEffect(() => {
    const audioBlobCache = audioBlobCacheRef.current;
    return () => {
      if (pendingAudioTimeoutRef.current) {
        clearTimeout(pendingAudioTimeoutRef.current);
      }
      if (expressionSettleTimeoutRef.current) {
        clearTimeout(expressionSettleTimeoutRef.current);
      }
      for (const cached of audioBlobCache.values()) {
        URL.revokeObjectURL(cached.url);
      }
      audioBlobCache.clear();
    };
  }, []);

  const clearPendingTimers = useCallback(() => {
    if (pendingAudioTimeoutRef.current) {
      clearTimeout(pendingAudioTimeoutRef.current);
      pendingAudioTimeoutRef.current = null;
    }
    if (expressionSettleTimeoutRef.current) {
      clearTimeout(expressionSettleTimeoutRef.current);
      expressionSettleTimeoutRef.current = null;
    }
  }, []);

  const resetPresenceToNeutral = useCallback(() => {
    setSpeaking(false);
    setPendingSpeech(false);
    onExpressionChangeRef.current?.(
      neutralExpressionRef.current.expression,
      neutralExpressionRef.current.modelExpression,
    );
  }, []);

  const findNextQueuedIndex = useCallback((startIndex: number) => {
    let nextIndex: number | null = null;
    for (const index of entriesRef.current.keys()) {
      if (index < startIndex) continue;
      if (nextIndex === null || index < nextIndex) {
        nextIndex = index;
      }
    }
    return nextIndex;
  }, []);

  const playAudioChunk = useCallback(
    (base64Audio: string): Promise<void> => {
      return new Promise((resolve) => {
        disconnectRef.current();
        const cachedAudio = getCachedAudioBlob(base64Audio);

        const audio = new Audio(cachedAudio.url);
        audio.crossOrigin = "anonymous";
        activeAudioRef.current = audio;

        const cleanup = () => {
          disconnectRef.current();
          audio.oncanplay = null;
          audio.onended = null;
          audio.onerror = null;
          if (activeAudioRef.current === audio) {
            activeAudioRef.current = null;
          }
          audio.src = "";
          audio.load(); // Release internal audio resources
        };

        audio.oncanplay = () => {
          connectRef.current(audio);
        };

        audio.onended = () => {
          cleanup();
          resolve();
        };

        audio.onerror = () => {
          cleanup();
          resolve();
        };

        audio.play().catch(() => {
          const resumePlay = () => {
            audio.play().catch(() => {});
            document.removeEventListener("click", resumePlay);
            document.removeEventListener("keydown", resumePlay);
          };
          document.addEventListener("click", resumePlay, { once: true });
          document.addEventListener("keydown", resumePlay, { once: true });
        });
      });
    },
    [getCachedAudioBlob]
  );

  const processQueue = useCallback(async () => {
    if (playingRef.current) return;
    clearPendingTimers();

    const entries = entriesRef.current;
    const initialIndex = entries.has(nextToPlayRef.current)
      ? nextToPlayRef.current
      : findNextQueuedIndex(nextToPlayRef.current);
    if (initialIndex === null) {
      if (!playingRef.current) {
        resetPresenceToNeutral();
      }
      return;
    }
    nextToPlayRef.current = initialIndex;

    const entry = entries.get(nextToPlayRef.current);
    if (!entry || entry.audio === null) return;

    playingRef.current = true;
    setSpeaking(true);

    // Play all ready entries sequentially
    while (true) {
      let idx = nextToPlayRef.current;
      let e = entriesRef.current.get(idx);
      if (!e) {
        const nextExistingIndex = findNextQueuedIndex(idx);
        if (nextExistingIndex === null) break;
        nextToPlayRef.current = nextExistingIndex;
        idx = nextExistingIndex;
        e = entriesRef.current.get(idx);
      }
      if (!e || e.audio === null) break;

      // Set expression
      onExpressionChangeRef.current?.(e.task.expression, e.task.modelExpression);

      // Play audio
      await playAudioChunk(e.audio);

      // Advance
      entriesRef.current.delete(idx);
      nextToPlayRef.current = idx + 1;
    }

    playingRef.current = false;
    const nextQueuedIndex = entriesRef.current.has(nextToPlayRef.current)
      ? nextToPlayRef.current
      : findNextQueuedIndex(nextToPlayRef.current);
    if (nextQueuedIndex !== null) {
      nextToPlayRef.current = nextQueuedIndex;
    }
    const pendingNextEntry = nextQueuedIndex === null ? null : entriesRef.current.get(nextQueuedIndex);
    if (pendingNextEntry && pendingNextEntry.audio === null) {
      pendingAudioTimeoutRef.current = window.setTimeout(() => {
        pendingAudioTimeoutRef.current = null;
        const waitingEntry = entriesRef.current.get(nextToPlayRef.current);
        if (!playingRef.current && waitingEntry && waitingEntry.audio === null) {
          resetPresenceToNeutral();
        }
      }, PENDING_AUDIO_GRACE_MS);
      return;
    }

    setSpeaking(false);
    expressionSettleTimeoutRef.current = window.setTimeout(() => {
      expressionSettleTimeoutRef.current = null;
      if (!playingRef.current) {
        setPendingSpeech(false);
        onExpressionChangeRef.current?.(
          neutralExpressionRef.current.expression,
          neutralExpressionRef.current.modelExpression,
        );
      }
    }, FINAL_EXPRESSION_SETTLE_MS);
  }, [clearPendingTimers, findNextQueuedIndex, playAudioChunk, resetPresenceToNeutral]);

  // Store processQueue in ref so addAudio always has latest
  const processQueueRef = useRef(processQueue);
  useEffect(() => { processQueueRef.current = processQueue; }, [processQueue]);

  const addSentence = useCallback((task: SentenceTask) => {
    setPendingSpeech(true);
    entriesRef.current.set(task.index, {
      task,
      audio: null,
    });
  }, []);

  const addAudio = useCallback((index: number, audio: string) => {
    clearPendingTimers();
    const entry = entriesRef.current.get(index);
    if (entry) {
      entry.audio = audio;
    } else {
      entriesRef.current.set(index, {
        task: { index, expression: "neutral", modelExpression: "neutral", text: "" },
        audio,
      });
    }
    // Try to play if not already playing
    if (!playingRef.current) {
      processQueueRef.current();
    }
  }, [clearPendingTimers]);

  const markAudioUnavailable = useCallback((index: number) => {
    clearPendingTimers();
    const entry = entriesRef.current.get(index);
    if (!entry) {
      return;
    }

    entriesRef.current.delete(index);

    if (entriesRef.current.size === 0) {
      nextToPlayRef.current = 0;
      if (!playingRef.current) {
        resetPresenceToNeutral();
      }
      return;
    }

    if (!playingRef.current) {
      const nextQueuedIndex = findNextQueuedIndex(nextToPlayRef.current);
      if (nextQueuedIndex === null) {
        nextToPlayRef.current = 0;
        resetPresenceToNeutral();
        return;
      }
      nextToPlayRef.current = nextQueuedIndex;
      const nextEntry = entriesRef.current.get(nextQueuedIndex);
      if (nextEntry?.audio) {
        processQueueRef.current();
      } else {
        setPendingSpeech(true);
        setSpeaking(false);
      }
    }
  }, [clearPendingTimers, findNextQueuedIndex, resetPresenceToNeutral]);

  const clearQueue = useCallback(() => {
    entriesRef.current.clear();
    nextToPlayRef.current = 0;
    playingRef.current = false;
    clearPendingTimers();
    setSpeaking(false);
    setPendingSpeech(false);
    pendingSpeechEnvelopeRef.current = 0;
    if (activeAudioRef.current) {
      try { activeAudioRef.current.pause(); } catch { /* best-effort pause */ }
      try { activeAudioRef.current.currentTime = 0; } catch { /* best-effort seek reset */ }
      activeAudioRef.current = null;
    }
    disconnectRef.current();
    onExpressionChangeRef.current?.(
      neutralExpressionRef.current.expression,
      neutralExpressionRef.current.modelExpression,
    );
  }, [clearPendingTimers]);

  const setOnExpressionChange = useCallback((cb: (expr: string, modelExpr?: string) => void) => {
    onExpressionChangeRef.current = cb;
  }, []);

  const setNeutralExpression = useCallback((expr: string, modelExpr?: string) => {
    neutralExpressionRef.current = {
      expression: expr,
      modelExpression: modelExpr ?? expr,
    };
  }, []);

  const getPendingSpeechLevel = useCallback(() => {
    // When speech is queued but no audio chunk has started yet, keep a gentle
    // synthetic envelope so portrait mode can animate instead of freezing.
    if (speaking) {
      const live = getAudioLevels().mouthOpen ?? 0;
      pendingSpeechEnvelopeRef.current =
        pendingSpeechEnvelopeRef.current * 0.6 + live * 0.4;
      return pendingSpeechEnvelopeRef.current;
    }
    if (pendingSpeech) {
      const t = Date.now() / 1000;
      const baseline = 0.12 + Math.abs(Math.sin(t * 5.4)) * 0.14;
      pendingSpeechEnvelopeRef.current =
        pendingSpeechEnvelopeRef.current * 0.82 + baseline * 0.18;
      return pendingSpeechEnvelopeRef.current;
    }
    pendingSpeechEnvelopeRef.current *= 0.72;
    if (pendingSpeechEnvelopeRef.current < 0.01) {
      pendingSpeechEnvelopeRef.current = 0;
    }
    return pendingSpeechEnvelopeRef.current;
  }, [getAudioLevels, pendingSpeech, speaking]);

  return {
    speaking,
    pendingSpeech,
    addSentence,
    addAudio,
    markAudioUnavailable,
    clearQueue,
    getAudioLevels,
    getPendingSpeechLevel,
    setOnExpressionChange,
    setNeutralExpression,
  };
}
