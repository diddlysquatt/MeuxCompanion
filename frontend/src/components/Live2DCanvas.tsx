import { useRef, useEffect, useState, memo, useCallback } from "react";
import { useLive2D } from "../hooks/useLive2D";
import type { DebugInfo } from "../hooks/useLive2D";
import type { ModelMapping } from "../types";

interface Props {
  modelPath: string | null;
  modelMapping: ModelMapping | null;
  expression: string;
  speaking: boolean;
  userTyping: boolean;
  background: string;
  zoom: number;
  framing: "full" | "half";
  onZoomChange: (zoom: number) => void;
  onFramingChange: (framing: "full" | "half") => void;
  onBackgroundChange: (bg: string) => void;
  stagePreset: string;
  onStagePresetChange: (preset: string) => void;
  getAudioLevels?: () => { volume: number; mouthOpen: number; mouthForm: number };
}

export const Live2DCanvas = memo(function Live2DCanvas({
  modelPath,
  modelMapping,
  expression,
  speaking,
  userTyping,
  background,
  zoom,
  framing,
  getAudioLevels,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { loadModel, setExpression, startLipSync, stopLipSync, setViewport, setTypingReaction, getDebug } =
    useLive2D(canvasRef);
  const prevModelPath = useRef<string | null>(null);
  const prevExpression = useRef<string>("");
  const [modelLoading, setModelLoading] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [debugInfo, setDebugInfo] = useState<DebugInfo | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  const loadSelectedModel = useCallback(
    async (nextModelPath: string, nextModelMapping: ModelMapping | null) => {
      setModelLoading(true);
      try {
        await loadModel(nextModelPath, nextModelMapping || undefined);
        setViewport(zoom, framing, dragOffset.x, dragOffset.y);
      } finally {
        setModelLoading(false);
      }
    },
    [dragOffset.x, dragOffset.y, framing, loadModel, setViewport, zoom]
  );

  useEffect(() => {
    if (modelPath && modelPath !== prevModelPath.current) {
      prevModelPath.current = modelPath;
      void loadSelectedModel(modelPath, modelMapping);
    }
  }, [modelPath, modelMapping, loadModel, loadSelectedModel]);

  useEffect(() => {
    if (expression && expression !== prevExpression.current) {
      prevExpression.current = expression;
      setExpression(expression);
    }
  }, [expression, setExpression]);

  useEffect(() => {
    if (speaking) startLipSync(getAudioLevels);
    else stopLipSync();
  }, [speaking, startLipSync, stopLipSync, getAudioLevels]);

  useEffect(() => {
    setViewport(zoom, framing, dragOffset.x, dragOffset.y);
  }, [zoom, framing, dragOffset, setViewport]);

  useEffect(() => {
    setTypingReaction(userTyping);
  }, [userTyping, setTypingReaction]);

  useEffect(() => {
    if (!showDebug) return;
    const interval = setInterval(() => {
      setDebugInfo(getDebug());
    }, 200);
    return () => clearInterval(interval);
  }, [showDebug, getDebug]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.buttons === 2)) return;
    isDraggingRef.current = true;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPosRef.current.x;
    const dy = e.clientY - lastPosRef.current.y;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    setDragOffset((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
  };
  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{ background }}
    >
      {modelLoading && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
          <div className="surface-glass-strong rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/80">
            Loading Live2D...
          </div>
        </div>
      )}
      {!modelPath && (
        <div className="text-center text-white/55">
          <p className="text-base">No Live2D model loaded</p>
          <p className="mt-2 text-xs">
            Drop a model into <code className="rounded-md bg-white/5 px-1.5 py-0.5 text-rose-200">models/live2d/</code>
          </p>
        </div>
      )}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="h-full w-full cursor-pointer"
        style={{ display: modelPath ? "block" : "none", touchAction: "none" }}
      />

      {/* Hold Shift / Ctrl to drag hint */}
      {modelPath && !modelLoading && (dragOffset.x !== 0 || dragOffset.y !== 0) && (
        <button
          type="button"
          onClick={() => setDragOffset({ x: 0, y: 0 })}
          className="absolute right-3 top-3 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75 backdrop-blur transition hover:bg-white/20 hover:text-white"
        >
          Recenter
        </button>
      )}

      {/* Debug toggle — small and unobtrusive */}
      {modelPath && (
        <button
          onClick={() => setShowDebug((v) => !v)}
          title="Show Live2D debug overlay"
          className={`absolute left-2 top-2 grid h-5 w-5 place-items-center rounded-full text-[8px] font-semibold uppercase tracking-[0.2em] backdrop-blur transition ${
            showDebug
              ? "bg-emerald-400/25 text-emerald-200 ring-1 ring-emerald-400/50"
              : "bg-white/[0.05] text-white/35 opacity-50 hover:opacity-100 hover:bg-white/15 hover:text-white"
          }`}
        >
          <span aria-hidden>·</span>
          <span className="sr-only">Toggle debug</span>
        </button>
      )}

      {showDebug && debugInfo && (
        <div className="pointer-events-none absolute left-3 top-12 z-40 max-w-xs space-y-1.5 rounded-2xl border border-white/10 bg-[var(--ink-900)]/95 p-3 text-[11px] font-mono text-white/75 shadow-2xl">
          <div className="pointer-events-auto mb-2 flex items-center justify-between border-b border-white/10 pb-1.5 font-bold text-white">
            <span>Live2D Debug</span>
            <button onClick={() => setShowDebug(false)} className="text-white/50 hover:text-white">×</button>
          </div>
          <Row label="Model" value={debugInfo.modelLoaded ? "loaded" : "none"} ok={debugInfo.modelLoaded} />
          <Row label="Emotion" value={debugInfo.currentEmotion || "-"} />
          <Row label="Motion" value={debugInfo.motionPlaying || "idle"} />
          <Row label="Lip Sync" value={debugInfo.lipSyncActive ? "ON" : "off"} ok={debugInfo.lipSyncActive} />
          <Row label="Mouth" value={String(debugInfo.mouthValue)} />
          {debugInfo.lastError && (
            <div className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/10 p-2 text-rose-200">
              {debugInfo.lastError}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function Row({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-white/55">{label}</span>
      <span
        className={`rounded-md bg-white/5 px-2 py-0.5 font-semibold ${
          ok !== undefined ? (ok ? "text-emerald-300" : "text-rose-300") : "text-white/85"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
