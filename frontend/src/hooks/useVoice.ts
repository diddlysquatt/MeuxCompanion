import { useState, useCallback, useRef } from "react";
import { useAudioAnalyser } from "./useAudioAnalyser";
import type { SpeechRecognitionEvent, SpeechRecognitionInstance } from "../speech";

function getSpeechRecognitionConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function useVoice() {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { connectAudio, getAudioLevels, disconnect } = useAudioAnalyser();

  const startListening = useCallback(
    (onResult: (text: string) => void) => {
      const SpeechRecognition = getSpeechRecognitionConstructor();
      if (!SpeechRecognition) {
        console.error("Speech recognition not supported");
        return false;
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = "en-US";

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        const transcript = event.results[0][0].transcript;
        onResult(transcript);
        setListening(false);
      };

      recognition.onerror = () => {
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      return true;
    },
    []
  );

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const playAudio = useCallback(
    (base64Audio: string): Promise<void> => {
      return new Promise((resolve) => {
        // Disconnect previous audio element
        disconnect();

        const audio = new Audio(`data:audio/mp3;base64,${base64Audio}`);
        // Need crossOrigin for AudioContext to work with data URIs in some browsers
        audio.crossOrigin = "anonymous";
        audioRef.current = audio;

        audio.oncanplay = () => {
          // Connect to analyser once audio is ready
          connectAudio(audio);
        };

        audio.onplay = () => {
          setSpeaking(true);
        };

        audio.onended = () => {
          setSpeaking(false);
          disconnect();
          resolve();
        };

        audio.onerror = () => {
          setSpeaking(false);
          disconnect();
          resolve();
        };

        audio.play().catch(() => {
          // Autoplay blocked — wait for user interaction then retry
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
    [connectAudio, disconnect]
  );

  const fetchAndPlayTTS = useCallback(
    async (text: string, voice: string): Promise<void> => {
      setTtsLoading(true);
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, voice }),
        });

        if (!res.ok) return;

        const data = await res.json();
        if (data.audio) {
          await playAudio(data.audio);
        }
      } catch (err) {
        console.error("TTS error:", err);
      } finally {
        setTtsLoading(false);
      }
    },
    [playAudio]
  );

  return {
    supported: typeof window !== "undefined" ? Boolean(getSpeechRecognitionConstructor()) : false,
    listening,
    speaking,
    ttsLoading,
    startListening,
    stopListening,
    fetchAndPlayTTS,
    getAudioLevels,
  };
}
