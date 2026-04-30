import { memo, useEffect, useRef, useState } from "react";
import { useVRM } from "../hooks/useVRM";
import type { AudioLevels } from "../hooks/useAudioAnalyser";

interface Props {
  modelPath: string | null;
  expression: string;
  speaking: boolean;
  userTyping: boolean;
  zoom: number;
  framing: "full" | "half";
  background?: string;
  getAudioLevels?: () => AudioLevels;
}

/**
 * A compact Three.js + VRM viewer. Mirrors the Live2D component API so the
 * Stage can swap between Live2D, VRM, and static portraits without
 * rearranging the parent.
 */
export const VRMCanvas = memo(function VRMCanvas({
  modelPath,
  expression,
  speaking,
  userTyping,
  zoom,
  framing,
  background,
  getAudioLevels,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { loadModel, setExpression, startLipSync, stopLipSync, setTypingReaction, setViewport, getDebug } =
    useVRM(canvasRef);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  // Load the model whenever modelPath changes
  const lastPathRef = useRef<string | null>(null);
  useEffect(() => {
    if (!modelPath || modelPath === lastPathRef.current) return;
    lastPathRef.current = modelPath;
    queueMicrotask(() => {
      setLoading(true);
      setError(null);
    });
    loadModel(modelPath)
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error("VRM load error:", err);
        setError(message);
      })
      .finally(() => setLoading(false));
  }, [modelPath, loadModel]);

  // Propagate expression changes
  useEffect(() => {
    setExpression(expression);
  }, [expression, setExpression]);

  // Lip sync on speaking toggle
  useEffect(() => {
    if (speaking) startLipSync(getAudioLevels);
    else stopLipSync();
  }, [speaking, startLipSync, stopLipSync, getAudioLevels]);

  // Typing reaction
  useEffect(() => {
    setTypingReaction(userTyping);
  }, [userTyping, setTypingReaction]);

  // Viewport updates
  useEffect(() => {
    setViewport(zoom, framing, dragOffset.x, dragOffset.y);
  }, [zoom, framing, dragOffset, setViewport]);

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

  const resetOffset = () => setDragOffset({ x: 0, y: 0 });

  void getDebug;

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ background }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="block h-full w-full"
        style={{ touchAction: "none" }}
      />

      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="surface-glass-strong rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/80">
            Loading avatar...
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-x-6 top-6 rounded-2xl border border-rose-400/40 bg-rose-500/20 px-4 py-3 text-xs text-rose-50 shadow-lg backdrop-blur">
          VRM failed to load: {error}
        </div>
      )}

      {!loading && !error && modelPath && (dragOffset.x || dragOffset.y) !== 0 && (
        <button
          type="button"
          onClick={resetOffset}
          className="absolute right-3 top-3 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/70 backdrop-blur transition hover:bg-white/20 hover:text-white"
        >
          Recenter
        </button>
      )}

      {!modelPath && (
        <div className="absolute inset-0 grid place-items-center text-center text-white/60">
          <div className="max-w-xs">
            <div className="text-[11px] font-semibold uppercase tracking-[0.32em] text-white/40">3D Stage</div>
            <p className="mt-3 text-sm">
              Drop a <span className="text-white">.vrm</span> file into <code className="text-rose-200">models/vrm/</code> and pick a character.
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
