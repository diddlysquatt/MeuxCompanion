import { useCallback, useEffect, useMemo, useRef } from "react";
import type { AudioLevels } from "./useAudioAnalyser";

type ThreeRuntime = typeof import("../renderers/threeStageRuntime")["THREE"];
type VRMModule = typeof import("@pixiv/three-vrm");
type GLTFLoaderModule = typeof import("three/examples/jsm/loaders/GLTFLoader.js");
type VRM = import("@pixiv/three-vrm").VRM;
type WebGLRenderer = InstanceType<ThreeRuntime["WebGLRenderer"]>;
type Scene = InstanceType<ThreeRuntime["Scene"]>;
type PerspectiveCamera = InstanceType<ThreeRuntime["PerspectiveCamera"]>;
type Clock = InstanceType<ThreeRuntime["Clock"]>;
type VRMRuntime = {
  THREE: ThreeRuntime;
  VRMLoaderPlugin: VRMModule["VRMLoaderPlugin"];
  VRMUtils: VRMModule["VRMUtils"];
  GLTFLoader: GLTFLoaderModule["GLTFLoader"];
};

let vrmRuntimePromise: Promise<VRMRuntime> | null = null;

function loadVRMRuntime(): Promise<VRMRuntime> {
  vrmRuntimePromise ??= Promise.all([
    import("../renderers/threeStageRuntime"),
    import("@pixiv/three-vrm"),
    import("three/examples/jsm/loaders/GLTFLoader.js"),
  ]).then(([threeModule, vrmModule, gltfModule]) => ({
    THREE: threeModule.THREE,
    VRMLoaderPlugin: vrmModule.VRMLoaderPlugin,
    VRMUtils: vrmModule.VRMUtils,
    GLTFLoader: gltfModule.GLTFLoader,
  }));
  return vrmRuntimePromise;
}

/** Blendshape name guesses by expected emotion label */
const EMOTION_TO_EXPRESSION: Record<string, string[]> = {
  neutral: ["neutral"],
  happy: ["happy", "joy", "smile"],
  sad: ["sad", "sorrow"],
  angry: ["angry", "anger"],
  surprised: ["surprised", "surprise"],
  relaxed: ["relaxed", "fun"],
  thinking: ["neutral"],
  embarrassed: ["sad", "sorrow"],
  excited: ["happy", "joy", "smile"],
  tired: ["sad"],
  shy: ["sad"],
  playful: ["happy", "fun", "joy"],
  teasing: ["happy", "joy"],
};

export interface VRMDebugInfo {
  modelLoaded: boolean;
  currentEmotion: string;
  availableExpressions: string[];
  availableAnimations: string[];
  mouthValue: number;
  typingReacting: boolean;
}

interface VRMRefs {
  canvas: HTMLCanvasElement | null;
  runtime: VRMRuntime | null;
  renderer: WebGLRenderer | null;
  scene: Scene | null;
  camera: PerspectiveCamera | null;
  vrm: VRM | null;
  clock: Clock | null;
  raf: number | null;
  resizeObserver: ResizeObserver | null;
  resizeHandler: (() => void) | null;
  lipSyncFn: (() => AudioLevels) | null;
  lipSyncActive: boolean;
  currentExpression: string;
  typingReaction: boolean;
  pointer: { x: number; y: number };
  idleTime: number;
  blinkTimer: number;
  speakingPulse: number;
  audioLevel: number;
  blinkInterval: number;
  dragOffset: { x: number; y: number };
  zoom: number;
  framing: "full" | "half";
}

/**
 * Three.js powered VRM viewer. Renders the anime character with idle breathing,
 * blinks, cursor tracking, speaking-driven lip + head sway, and optional drag
 * repositioning. Designed to slot into the same Stage container as Live2D.
 */
export function useVRM(canvasRef: React.RefObject<HTMLCanvasElement | null>) {
  const refs = useRef<VRMRefs>({
    canvas: null,
    runtime: null,
    renderer: null,
    scene: null,
    camera: null,
    vrm: null,
    clock: null,
    raf: null,
    resizeObserver: null,
    resizeHandler: null,
    lipSyncFn: null,
    lipSyncActive: false,
    currentExpression: "neutral",
    typingReaction: false,
    pointer: { x: 0, y: 0 },
    idleTime: 0,
    blinkTimer: 0,
    speakingPulse: 0,
    audioLevel: 0,
    blinkInterval: 3.8,
    dragOffset: { x: 0, y: 0 },
    zoom: 1,
    framing: "half",
  });
  const tickRef = useRef<() => void>(() => {});

  const ensureRenderer = useCallback(async (canvas: HTMLCanvasElement) => {
    const runtime = await loadVRMRuntime();
    const { THREE } = runtime;
    const r = refs.current;
    r.runtime = runtime;
    if (r.renderer && r.canvas === canvas) return r;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 25);
    camera.position.set(0, 1.38, 2.25);
    camera.lookAt(0, 1.38, 0);

    // Rim + key + fill lights — soft cinematic
    const key = new THREE.DirectionalLight(0xfff4f2, 1.0);
    key.position.set(1.6, 2.4, 2.2);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xb28bff, 0.45);
    fill.position.set(-1.8, 1.1, 1.2);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x38d4ef, 0.35);
    rim.position.set(-0.2, 2.0, -2.6);
    scene.add(rim);

    const ambient = new THREE.HemisphereLight(0xffffff, 0x2b2540, 0.22);
    scene.add(ambient);

    r.renderer = renderer;
    r.scene = scene;
    r.camera = camera;
    r.clock = new THREE.Clock();
    r.canvas = canvas;
    return r;
  }, []);

  const updateCameraFraming = useCallback(() => {
    const r = refs.current;
    if (!r.camera || !r.vrm) return;
    const baseY = 1.42;
    const zoom = r.zoom;
    const framing = r.framing;

    // Target distances: half (upper body) = closer; full = further
    const targetZ = framing === "half" ? 1.7 / zoom : 2.55 / zoom;
    const targetY = framing === "half" ? baseY + 0.12 : baseY - 0.35;
    const offsetX = r.dragOffset.x * 0.0022;
    const offsetY = r.dragOffset.y * 0.0022;

    r.camera.position.set(offsetX, targetY - offsetY, targetZ);
    r.camera.lookAt(offsetX, targetY - offsetY, 0);
  }, []);

  const tick = useCallback(() => {
    const r = refs.current;
    if (!r.renderer || !r.scene || !r.camera) return;

    const delta = r.clock ? r.clock.getDelta() : 0.016;
    r.idleTime += delta;
    r.blinkTimer += delta;

    const vrm = r.vrm;
    if (vrm) {
      // Lip sync
      const expr = vrm.expressionManager;
      let mouth = 0;
      if (r.lipSyncActive && r.lipSyncFn) {
        const levels = r.lipSyncFn();
        mouth = Math.max(0, Math.min(1, levels.mouthOpen));
        r.audioLevel = r.audioLevel * 0.65 + levels.volume * 0.35;
      } else {
        r.audioLevel *= 0.9;
      }

      if (expr) {
        expr.setValue("aa", mouth * 0.9);
        expr.setValue("ih", Math.max(0, (mouth - 0.4)) * 0.4);
        expr.setValue("ou", Math.max(0, (mouth - 0.2)) * 0.25);

        // Reset all common emotion shapes, then assert the current one
        const allEmotions = ["happy", "angry", "sad", "relaxed", "surprised", "fun", "joy", "sorrow", "neutral"];
        allEmotions.forEach((name) => expr.setValue(name, 0));
        const preferred = EMOTION_TO_EXPRESSION[r.currentExpression] ?? ["neutral"];
        for (const key of preferred) {
          const mapped = expr.expressions.find((item) => item.expressionName === key);
          if (mapped) {
            expr.setValue(key, r.currentExpression === "neutral" ? 0 : 1);
            break;
          }
        }

        // Blink every 3-5s; shorter during typing
        const nextBlinkInterval = r.typingReaction ? 2.4 : 3.8;
        if (r.blinkTimer > r.blinkInterval) {
          r.blinkTimer = 0;
          r.blinkInterval = nextBlinkInterval;
        }
        const blinkPhase = Math.min(1, Math.max(0, (0.15 - r.blinkTimer)) / 0.15) * 2;
        const blinkValue = blinkPhase > 1 ? 2 - blinkPhase : blinkPhase;
        expr.setValue("blink", Math.max(0, Math.min(1, blinkValue)));
      }

      // Head + chest breathing/sway
      const head = vrm.humanoid?.getNormalizedBoneNode("head");
      const chest = vrm.humanoid?.getNormalizedBoneNode("chest") ?? vrm.humanoid?.getNormalizedBoneNode("spine");
      const neck = vrm.humanoid?.getNormalizedBoneNode("neck");

      const breath = Math.sin(r.idleTime * 1.2) * 0.018;
      if (chest) {
        chest.rotation.x = breath * 0.6;
      }

      if (head) {
        // Point head at pointer in NDC (-1..1)
        const pointerX = r.pointer.x;
        const pointerY = r.pointer.y;
        const targetYaw = pointerX * 0.35;
        const targetPitch = -pointerY * 0.25;
        head.rotation.y += (targetYaw - head.rotation.y) * 0.06;
        head.rotation.x += (targetPitch - head.rotation.x) * 0.06;
        // small speaking bob
        head.rotation.x += r.audioLevel * 0.04 * Math.sin(r.idleTime * 6);
        head.rotation.z = Math.sin(r.idleTime * 0.7) * 0.025 + (r.typingReaction ? 0.05 : 0);
      }
      if (neck) {
        neck.rotation.y += (r.pointer.x * 0.15 - neck.rotation.y) * 0.05;
      }

      vrm.update(delta);
    }

    r.renderer.render(r.scene, r.camera);
    r.raf = requestAnimationFrame(() => tickRef.current());
  }, []);

  useEffect(() => {
    tickRef.current = tick;
  }, [tick]);

  const setupPointerTracking = useCallback((canvas: HTMLCanvasElement) => {
    const handler = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const r = refs.current;
      r.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      r.pointer.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    canvas.addEventListener("pointermove", handler);
    return () => canvas.removeEventListener("pointermove", handler);
  }, []);

  const loadModel = useCallback(
    async (modelPath: string) => {
      const canvas = canvasRef.current;
      if (!canvas) throw new Error("VRM canvas not ready");

      const r = await ensureRenderer(canvas);
      const runtime = r.runtime ?? await loadVRMRuntime();

      // Clean up any previous VRM
      if (r.vrm && r.scene) {
        r.scene.remove(r.vrm.scene);
        runtime.VRMUtils.deepDispose(r.vrm.scene);
        r.vrm = null;
      }

      const loader = new runtime.GLTFLoader();
      loader.register((parser) => new runtime.VRMLoaderPlugin(parser));

      const gltf = await loader.loadAsync(modelPath);
      const vrm: VRM = gltf.userData.vrm;
      runtime.VRMUtils.removeUnnecessaryVertices(gltf.scene);
      runtime.VRMUtils.combineSkeletons(gltf.scene);

      vrm.scene.rotation.y = Math.PI; // face the camera
      vrm.scene.position.y = 0;
      r.scene?.add(vrm.scene);
      r.vrm = vrm;

      updateCameraFraming();
      if (r.raf === null) {
        r.clock?.start();
        r.raf = requestAnimationFrame(tick);
      }
    },
    [canvasRef, ensureRenderer, tick, updateCameraFraming]
  );

  const setExpression = useCallback((expression: string) => {
    refs.current.currentExpression = expression || "neutral";
  }, []);

  const startLipSync = useCallback((getLevels?: () => AudioLevels) => {
    const r = refs.current;
    r.lipSyncFn = getLevels ?? null;
    r.lipSyncActive = true;
  }, []);

  const stopLipSync = useCallback(() => {
    const r = refs.current;
    r.lipSyncActive = false;
    r.audioLevel = 0;
  }, []);

  const setTypingReaction = useCallback((value: boolean) => {
    refs.current.typingReaction = value;
  }, []);

  const setViewport = useCallback(
    (zoom: number, framing: "full" | "half", offsetX = 0, offsetY = 0) => {
      const r = refs.current;
      r.zoom = zoom;
      r.framing = framing;
      r.dragOffset = { x: offsetX, y: offsetY };
      updateCameraFraming();
    },
    [updateCameraFraming]
  );

  const getDebug = useCallback((): VRMDebugInfo => {
    const r = refs.current;
    const exprNames = r.vrm?.expressionManager?.expressions.map((e) => e.expressionName) ?? [];
    return {
      modelLoaded: Boolean(r.vrm),
      currentEmotion: r.currentExpression,
      availableExpressions: exprNames,
      availableAnimations: [],
      mouthValue: r.audioLevel,
      typingReacting: r.typingReaction,
    };
  }, []);

  // Resize handling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const r = refs.current;
      if (!r.renderer || !r.camera) return;
      const parent = canvas.parentElement;
      const w = parent?.clientWidth ?? canvas.clientWidth ?? 400;
      const h = parent?.clientHeight ?? canvas.clientHeight ?? 500;
      r.renderer.setSize(w, h, false);
      r.camera.aspect = w / Math.max(h, 1);
      r.camera.updateProjectionMatrix();
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener("resize", resize);
    refs.current.resizeObserver = ro;
    refs.current.resizeHandler = resize;

    const detachPointer = setupPointerTracking(canvas);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", resize);
      detachPointer();
    };
  }, [canvasRef, setupPointerTracking]);

  // Cleanup on unmount
  useEffect(() => {
    const currentRefs = refs.current;
    return () => {
      const r = currentRefs;
      if (r.raf !== null) cancelAnimationFrame(r.raf);
      if (r.vrm && r.scene) {
        r.scene.remove(r.vrm.scene);
        r.runtime?.VRMUtils.deepDispose(r.vrm.scene);
      }
      r.renderer?.dispose();
    };
  }, []);

  return useMemo(
    () => ({ loadModel, setExpression, startLipSync, stopLipSync, setTypingReaction, setViewport, getDebug }),
    [loadModel, setExpression, startLipSync, stopLipSync, setTypingReaction, setViewport, getDebug]
  );
}
