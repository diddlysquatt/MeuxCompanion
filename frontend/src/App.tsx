import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { ChatPanel } from "./components/ChatPanel";
import { LillyControlRail } from "./components/LillyControlRail";
import { LillyStage } from "./components/LillyStage";
import { useChat } from "./hooks/useChat";
import { useAudioQueue } from "./hooks/useAudioQueue";
import { useVoice } from "./hooks/useVoice";
import type {
  AvatarAsset,
  Character,
  CharacterState,
  LillySettings,
  ModelInfo,
  ShadowMemoryProfile,
} from "./types";

type InputSource = "text" | "voice" | "system";
type StageStyle = "portrait" | "live2d" | "vrm";

const IDLE_DELAY_BY_MODE: Record<string, number> = {
  off: 0,
  light: 180_000,
  playful: 120_000,
  active_companion: 75_000,
};

const IDLE_PROMPT_BANK: Record<string, string[]> = {
  off: [],
  light: [
    "The user has been quiet for a while. Send one short, warm, low-pressure message that feels natural and easy.",
    "Check in gently with one brief line that feels affectionate and calm, not needy or attention-seeking.",
    "Send one small, playful nudge that feels casual and human, then leave space.",
  ],
  playful: [
    "The user has been quiet for a while. Send one short, flirty, playful line that feels fun and easygoing.",
    "Break the silence with one teasing little message that feels inviting, not pushy.",
    "Send a quick playful check-in with a little spark and personality, then stop.",
  ],
  active_companion: [
    "The user has been away for a bit. Send one short companion-style message that feels warm, fun, and connected.",
    "Offer one small thought or question that feels like natural ongoing company, not an attention grab.",
    "Send one brief flirty companion check-in that feels alive and continuous without sounding needy.",
  ],
};

const STAGE_PRESET_VALUES: Record<
  string,
  { stage_zoom: number; stage_framing: "full" | "half"; stage_background: string }
> = {
  default: { stage_zoom: 1.05, stage_framing: "half", stage_background: "transparent" },
  close: {
    stage_zoom: 1.18,
    stage_framing: "half",
    stage_background: "linear-gradient(180deg,#1a1016,#2e1a23 45%,#4a2234)",
  },
  soft_portrait: {
    stage_zoom: 1.12,
    stage_framing: "half",
    stage_background: "linear-gradient(180deg,#140c24,#1f1234 55%,#2a1942)",
  },
  playful: {
    stage_zoom: 1.08,
    stage_framing: "full",
    stage_background: "linear-gradient(180deg,#0c1b28,#132034 50%,#182a40)",
  },
};

function App() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedCharId, setSelectedCharId] = useState("");
  const [currentExpression, setCurrentExpression] = useState("neutral");
  const [userTyping, setUserTyping] = useState(false);
  const [characterState, setCharacterState] = useState<CharacterState | null>(null);
  const [settings, setSettings] = useState<LillySettings | null>(null);
  const [memoryProfile, setMemoryProfile] = useState<ShadowMemoryProfile | null>(null);
  const [avatarAssets, setAvatarAssets] = useState<AvatarAsset[]>([]);
  const [activeAssetId, setActiveAssetId] = useState<string | null>(null);
  const [generatingAsset, setGeneratingAsset] = useState(false);
  const [editingAsset, setEditingAsset] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ kind: "success" | "error" | "info"; message: string } | null>(null);
  const [rightColumnOpen, setRightColumnOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.innerWidth >= 1280;
  });
  const [reactionByMessage, setReactionByMessage] = useState<Record<number, string>>({});

  const { messages, totalMessageCount, loading, streamingText, sendMessage, loadHistory, clearMessages, setOnSentence, setOnAudio } =
    useChat();
  const { listening, supported: voiceSupported, startListening, stopListening } = useVoice();
  const { speaking, addSentence, addAudio, clearQueue, getAudioLevels, setOnExpressionChange } = useAudioQueue();

  const idleTimerRef = useRef<number | null>(null);
  const hasGreetedRef = useRef<Set<string>>(new Set());
  const currentTurnVoiceEnabledRef = useRef(false);
  const hiddenTurnInFlightRef = useRef(false);

  const showStatus = useCallback((kind: "success" | "error" | "info", message: string) => {
    setStatusNotice({ kind, message });
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [statusNotice]);

  useEffect(() => {
    const onResize = () => {
      const wide = window.innerWidth >= 1280;
      setRightColumnOpen((prev) => (wide ? prev : false));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Global keyboard shortcuts:
  //  "/"          focus the composer input
  //  "Esc"        close the rail if open / dismiss overlays
  //  "Ctrl/Cmd+B" toggle the rail
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        setRightColumnOpen((v) => !v);
        return;
      }

      if (e.key === "/" && !inEditable) {
        const composer = document.querySelector<HTMLTextAreaElement>(
          'textarea[placeholder^="Say something"]'
        );
        if (composer) {
          e.preventDefault();
          composer.focus();
        }
      }

      if (e.key === "Escape") {
        if (window.innerWidth < 1280) setRightColumnOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshCharacterState = useCallback(async (characterId: string) => {
    try {
      const res = await fetch(`/api/state/${characterId}`);
      if (!res.ok) throw new Error("Failed to load state");
      const data = await res.json();
      setCharacterState(data.state ?? null);
    } catch (err) {
      console.error("State load error:", err);
      setCharacterState(null);
    }
  }, []);

  useEffect(() => {
    setOnExpressionChange((expr: string) => setCurrentExpression(expr));
  }, [setOnExpressionChange]);

  useEffect(() => {
    setOnSentence((task) => {
      if (!currentTurnVoiceEnabledRef.current) return;
      addSentence(task);
    });
    setOnAudio((index, audio) => {
      if (!currentTurnVoiceEnabledRef.current) return;
      addAudio(index, audio);
    });
  }, [setOnSentence, setOnAudio, addSentence, addAudio]);

  const refreshDesktopData = useCallback(async () => {
    try {
      const [charactersRes, modelsRes, settingsRes, memoryRes, avatarRes] = await Promise.all([
        fetch("/api/characters"),
        fetch("/api/models"),
        fetch("/api/settings"),
        fetch("/api/memory/profile"),
        fetch("/api/avatar/assets"),
      ]);
      const nextCharacters = await charactersRes.json();
      const nextModels = await modelsRes.json();
      const nextSettings = await settingsRes.json();
      const nextMemory = await memoryRes.json();
      const nextAvatar = await avatarRes.json();

      setCharacters(nextCharacters);
      setModels(nextModels);
      setSettings(nextSettings);
      setMemoryProfile(nextMemory);
      setAvatarAssets(nextAvatar.assets || []);

      const lillyCharacter = nextCharacters.find((character: Character) => character.id === "lilly");
      const nextSelectedCharId = lillyCharacter?.id || nextCharacters[0]?.id || "";
      setSelectedCharId((prev) => prev || nextSelectedCharId);

      setActiveAssetId((prev) => {
        if (prev && (nextAvatar.assets || []).some((asset: AvatarAsset) => asset.id === prev)) return prev;
        return nextAvatar.assets?.[0]?.id ?? null;
      });
    } catch (error) {
      console.error("Desktop refresh error:", error);
      showStatus("error", "Lilly desktop data could not refresh cleanly.");
    }
  }, [showStatus]);

  useEffect(() => {
    void refreshDesktopData();
  }, [refreshDesktopData]);

  const selectedChar = useMemo(
    () => characters.find((c) => c.id === selectedCharId),
    [characters, selectedCharId]
  );

  const selectedModel = useMemo(() => {
    if (!selectedChar?.live2d_model) return null;
    return models.find((m) => m.id === selectedChar.live2d_model) ?? null;
  }, [selectedChar, models]);

  const vrmModel = useMemo(() => models.find((m) => m.type === "vrm") ?? null, [models]);

  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const sendIdleMessageRef = useRef<() => void>(() => {});

  const startIdleTimer = useCallback(() => {
    resetIdleTimer();
    const idleMode = settings?.experience.idle_mode ?? "light";
    const idleDelay = IDLE_DELAY_BY_MODE[idleMode] ?? IDLE_DELAY_BY_MODE.light;
    if (!idleDelay) return;
    idleTimerRef.current = window.setTimeout(() => {
      sendIdleMessageRef.current();
    }, idleDelay);
  }, [resetIdleTimer, settings]);

  const runHiddenSystemMessage = useCallback(
    async (text: string) => {
      if (!selectedCharId || hiddenTurnInFlightRef.current) return;
      hiddenTurnInFlightRef.current = true;
      currentTurnVoiceEnabledRef.current = false;
      resetIdleTimer();
      clearQueue();
      try {
        await sendMessage(selectedCharId, text, { visibleUserMessage: false });
        await refreshCharacterState(selectedCharId);
      } finally {
        hiddenTurnInFlightRef.current = false;
        startIdleTimer();
      }
    },
    [selectedCharId, resetIdleTimer, clearQueue, sendMessage, refreshCharacterState, startIdleTimer]
  );

  const sendIdleMessage = useCallback(async () => {
    const idleMode = settings?.experience.idle_mode ?? "light";
    if (
      !selectedCharId ||
      idleMode === "off" ||
      loading ||
      listening ||
      userTyping ||
      Boolean(streamingText) ||
      hiddenTurnInFlightRef.current
    ) {
      return;
    }

    const idlePrompts = IDLE_PROMPT_BANK[idleMode] ?? IDLE_PROMPT_BANK.light;
    const prompt = idlePrompts[Math.floor(Math.random() * idlePrompts.length)];
    if (!prompt) return;

    await runHiddenSystemMessage(`[system: ${prompt}]`);
  }, [selectedCharId, settings, loading, listening, userTyping, streamingText, runHiddenSystemMessage]);

  useEffect(() => {
    sendIdleMessageRef.current = sendIdleMessage;
  }, [sendIdleMessage]);

  const shouldEnableVoiceForInput = useCallback(
    (inputSource: InputSource) => {
      const replyMode = settings?.experience.reply_mode ?? "text";
      const autoAfterVoiceInput = settings?.experience.voice_auto_after_input ?? true;
      if (inputSource === "system") return false;
      if (replyMode === "voice" || replyMode === "text_and_voice") return true;
      if (replyMode === "auto_voice") return inputSource === "voice" && autoAfterVoiceInput;
      return false;
    },
    [settings]
  );

  const handleSend = useCallback(
    async (text: string, options: { inputSource?: InputSource; visibleUserMessage?: boolean } = {}) => {
      if (!selectedCharId) return;
      currentTurnVoiceEnabledRef.current = shouldEnableVoiceForInput(options.inputSource ?? "text");
      resetIdleTimer();
      clearQueue();

      await sendMessage(selectedCharId, text, {
        visibleUserMessage: options.visibleUserMessage,
      });
      await refreshCharacterState(selectedCharId);
      startIdleTimer();
    },
    [selectedCharId, sendMessage, resetIdleTimer, startIdleTimer, clearQueue, refreshCharacterState, shouldEnableVoiceForInput]
  );

  useEffect(() => {
    if (!selectedCharId) return;
    clearMessages();
    void loadHistory(selectedCharId);
    void refreshCharacterState(selectedCharId);
    startIdleTimer();
  }, [selectedCharId, loadHistory, clearMessages, refreshCharacterState, startIdleTimer]);

  useEffect(() => {
    if (!selectedCharId || hasGreetedRef.current.has(selectedCharId) || messages.length > 0) return;

    const timer = setTimeout(async () => {
      hasGreetedRef.current.add(selectedCharId);
      await runHiddenSystemMessage(
        "[system: The user just opened the app. Greet them warmly and in-character. Keep it short — 1-2 sentences.]"
      );
    }, 2000);

    return () => clearTimeout(timer);
  }, [selectedCharId, messages.length, runHiddenSystemMessage]);

  const handleTypingChange = useCallback(
    (isTyping: boolean) => {
      setUserTyping(isTyping);
      if (isTyping) resetIdleTimer();
      else startIdleTimer();
    },
    [resetIdleTimer, startIdleTimer]
  );

  const handleMicToggle = useCallback(() => {
    if (listening) {
      stopListening();
    } else {
      if (!voiceSupported) {
        showStatus("error", "Voice input needs a browser with Speech Recognition support.");
        return;
      }
      const started = startListening((transcript) => {
        handleSend(transcript, { inputSource: "voice" });
      });
      if (!started) showStatus("error", "Voice input could not start.");
    }
  }, [listening, voiceSupported, startListening, stopListening, handleSend, showStatus]);

  const handleFreshStart = useCallback(async () => {
    if (!selectedCharId) return;
    resetIdleTimer();
    clearQueue();
    hiddenTurnInFlightRef.current = false;
    await fetch("/api/memory/profile/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clear_supermemory: true, clear_daily_notes: true }),
    });
    await clearMessages(selectedCharId);
    await refreshCharacterState(selectedCharId);
    await refreshDesktopData();
    startIdleTimer();
    showStatus("success", "Lilly was reset to a clean starting point.");
  }, [selectedCharId, resetIdleTimer, clearQueue, clearMessages, refreshCharacterState, refreshDesktopData, startIdleTimer, showStatus]);

  const charName = selectedChar?.name || "Companion";
  const stateMoodLabel = characterState?.mood ? characterState.mood : "neutral";

  const activeAsset = useMemo(
    () => avatarAssets.find((asset) => asset.id === activeAssetId) ?? avatarAssets[0] ?? null,
    [avatarAssets, activeAssetId]
  );

  const saveExperience = useCallback(async (patch: Partial<LillySettings["experience"]>) => {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ experience: patch }),
    });
    setSettings((prev) =>
      prev ? { ...prev, experience: { ...prev.experience, ...patch } } : prev
    );
  }, []);

  const saveTtsSettings = useCallback(async (patch: Partial<LillySettings["tts"]>) => {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tts: patch }),
    });
    setSettings((prev) => (prev ? { ...prev, tts: { ...prev.tts, ...patch } } : prev));
  }, []);

  const handleGenerateBase = useCallback(
    async (prompt: string, tags: string[]) => {
      setGeneratingAsset(true);
      try {
        const response = await fetch("/api/avatar/generate-base", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, tags }),
        });
        if (!response.ok) throw new Error("Avatar generation failed");
        const data = await response.json();
        await refreshDesktopData();
        setActiveAssetId(data.asset?.id ?? null);
        showStatus("success", "Generated a new primary Lilly portrait.");
      } catch (error) {
        console.error("Generate avatar error:", error);
        showStatus("error", "Portrait generation failed. Check the fal key or try again.");
      } finally {
        setGeneratingAsset(false);
      }
    },
    [refreshDesktopData, showStatus]
  );

  const handleEditAsset = useCallback(
    async (assetId: string, prompt: string, tags: string[]) => {
      setEditingAsset(true);
      try {
        const response = await fetch("/api/avatar/edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ asset_id: assetId, prompt, tags }),
        });
        if (!response.ok) throw new Error("Avatar edit failed");
        const data = await response.json();
        await refreshDesktopData();
        setActiveAssetId(data.asset?.id ?? assetId);
        showStatus("success", "Created a new Lilly look variant.");
      } catch (error) {
        console.error("Edit avatar error:", error);
        showStatus("error", "Variant generation failed. Try a simpler prompt.");
      } finally {
        setEditingAsset(false);
      }
    },
    [refreshDesktopData, showStatus]
  );

  const stageZoom = settings?.experience.stage_zoom ?? 1.05;
  const stageFraming = settings?.experience.stage_framing ?? "half";
  const stageBackground = settings?.experience.stage_background ?? "transparent";
  const stagePreset = settings?.experience.stage_preset ?? "default";
  const stageStyle = (settings?.experience.stage_style as StageStyle) ?? "portrait";

  const saveStageExperience = useCallback(
    async (patch: Partial<LillySettings["experience"]>) => {
      await saveExperience(patch);
    },
    [saveExperience]
  );

  const applyStagePreset = useCallback(
    async (preset: string) => {
      const values = STAGE_PRESET_VALUES[preset] ?? STAGE_PRESET_VALUES.default;
      await saveStageExperience({ stage_preset: preset, ...values });
    },
    [saveStageExperience]
  );

  const handleStageStyleChange = useCallback(
    (style: StageStyle) => {
      void saveStageExperience({ stage_style: style });
    },
    [saveStageExperience]
  );

  const composerModeHint = useMemo(() => {
    const replyMode = settings?.experience.reply_mode ?? "text";
    switch (replyMode) {
      case "voice":
        return "Voice reply mode";
      case "auto_voice":
        return "Voice follows voice input";
      case "text_and_voice":
        return "Text + voice";
      default:
        return "Text reply";
    }
  }, [settings]);

  if (!selectedCharId) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <div className="flex flex-col items-center gap-5 animate-fade-in">
          <div className="typing-dots" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          <div className="text-sm font-semibold uppercase tracking-[0.32em] text-white/55">Loading Lilly</div>
        </div>
      </div>
    );
  }

  return (
    <div className="lilly-shell">
      {statusNotice && (
        <div
          role="status"
          className={`surface-glass-strong fixed left-1/2 top-5 z-50 -translate-x-1/2 rounded-full border px-5 py-2.5 text-sm font-medium shadow-2xl animate-slide-up ${
            statusNotice.kind === "error"
              ? "border-rose-400/40 text-rose-100"
              : statusNotice.kind === "success"
                ? "border-emerald-400/40 text-emerald-100"
                : "border-cyan-400/40 text-cyan-100"
          }`}
        >
          {statusNotice.message}
        </div>
      )}

      {/* Top strip */}
      <TopStrip
        characterName={charName}
        modelName={settings?.llm.model ?? "not configured"}
        mood={stateMoodLabel}
        voiceSupported={voiceSupported}
        state={characterState}
        speaking={speaking}
        listening={listening}
        toggleRail={() => setRightColumnOpen((v) => !v)}
        railOpen={rightColumnOpen}
      />

      <div className="grid flex-1 gap-6 xl:grid-cols-[minmax(0,1fr)_430px]">
        <main className="flex min-w-0 flex-col gap-6">
          <LillyStage
            asset={activeAsset}
            characterName={charName}
            currentExpression={currentExpression}
            selectedModel={selectedModel}
            vrmModel={vrmModel}
            speaking={speaking}
            userTyping={userTyping}
            listening={listening}
            state={characterState}
            getAudioLevels={getAudioLevels}
            stageZoom={stageZoom}
            stageFraming={stageFraming}
            stageBackground={stageBackground}
            stagePreset={stagePreset}
            stageStyle={stageStyle}
            onStageZoomChange={(zoom) => void saveStageExperience({ stage_zoom: zoom })}
            onStageFramingChange={(framing) => void saveStageExperience({ stage_framing: framing })}
            onStageBackgroundChange={(background) => void saveStageExperience({ stage_background: background })}
            onStagePresetChange={(preset) => void applyStagePreset(preset)}
            onStageStyleChange={handleStageStyleChange}
          />

          <ChatPanel
            messages={messages}
            totalMessageCount={totalMessageCount}
            loading={loading}
            streamingText={streamingText}
            characterName={charName}
            onSend={handleSend}
            onClearConversation={async () => {
              resetIdleTimer();
              clearQueue();
              await clearMessages(selectedCharId);
              await refreshCharacterState(selectedCharId);
              startIdleTimer();
              setReactionByMessage({});
            }}
            onFreshStart={async () => {
              await handleFreshStart();
              setReactionByMessage({});
            }}
            onTypingChange={handleTypingChange}
            listening={listening}
            onMicToggle={handleMicToggle}
            autoScrollEnabled={settings?.experience.auto_scroll ?? true}
            onAutoScrollToggle={(enabled) => void saveExperience({ auto_scroll: enabled })}
            composerModeHint={composerModeHint}
            speaking={speaking}
            toneMode={settings?.experience.tone_mode ?? "adaptive"}
            replyMode={settings?.experience.reply_mode ?? "text"}
            mood={stateMoodLabel}
            reactions={reactionByMessage}
            onReact={(idx, emoji) => setReactionByMessage((prev) => ({ ...prev, [idx]: emoji }))}
            onReactionReply={(emoji, assistantText) => {
              const snippet = assistantText.length > 80 ? `${assistantText.slice(0, 77)}…` : assistantText;
              const prompt = `[system: Tim just reacted to your last message with ${emoji}. The message was: "${snippet}". Reply briefly and warmly — 1 short sentence — acknowledging the reaction in-character without naming the emoji literally.]`;
              void runHiddenSystemMessage(prompt);
            }}
          />
        </main>

        {rightColumnOpen && (
          <>
            {/* Mobile scrim — closes rail when tapped */}
            <button
              type="button"
              aria-label="Close Lilly console"
              onClick={() => setRightColumnOpen(false)}
              className="fixed inset-0 z-30 cursor-default bg-black/55 backdrop-blur-sm xl:hidden"
            />
            <div
              className="fixed right-0 top-0 z-40 h-full w-full max-w-md overflow-hidden p-4 animate-slide-up xl:static xl:z-auto xl:h-auto xl:w-[430px] xl:max-w-none xl:p-0"
            >
              <LillyControlRail
                characterId={selectedCharId}
                characterName={charName}
                settings={settings}
                memoryProfile={memoryProfile}
                state={characterState}
                assets={avatarAssets}
                activeAssetId={activeAssetId}
                generating={generatingAsset}
                editing={editingAsset}
                onSelectAsset={setActiveAssetId}
                onClose={() => setRightColumnOpen(false)}
                onConversationCleared={async () => {
                  await clearMessages(selectedCharId);
                }}
                onStateChanged={() => {
                  if (selectedCharId) void refreshCharacterState(selectedCharId);
                }}
                onRefreshData={refreshDesktopData}
                onSaveExperience={saveExperience}
                onSaveTtsSettings={saveTtsSettings}
                onFreshStart={handleFreshStart}
                onApplyStagePreset={applyStagePreset}
                onGenerateBase={handleGenerateBase}
                onEditAsset={handleEditAsset}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface TopStripProps {
  characterName: string;
  modelName: string;
  mood: string;
  voiceSupported: boolean;
  state: CharacterState | null;
  speaking: boolean;
  listening: boolean;
  toggleRail: () => void;
  railOpen: boolean;
}

function TopStrip({ characterName, modelName, mood, voiceSupported, state, speaking, listening, toggleRail, railOpen }: TopStripProps) {
  const affection = Math.round((state?.affection ?? 0) * 100);
  const trust = Math.round((state?.trust ?? 0) * 100);
  const shortModel = useMemo(() => {
    const pieces = modelName.split("/");
    const tail = pieces[pieces.length - 1] ?? modelName;
    return tail.length > 22 ? `${tail.slice(0, 20)}…` : tail;
  }, [modelName]);

  const presence = speaking
    ? { label: "speaking", color: "bg-rose-400", text: "text-rose-200" }
    : listening
      ? { label: "listening", color: "bg-amber-300", text: "text-amber-200" }
      : { label: mood, color: "bg-emerald-400", text: "text-white/55" };

  return (
    <header className="surface-glass flex items-center gap-3 rounded-[22px] px-3.5 py-3 animate-slide-up md:gap-4 md:px-5 md:py-3.5">
      <div
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose-500 to-amber-400 text-base text-white font-[600] shadow-lg shadow-rose-500/30 transition-transform ${
          speaking ? "animate-breathe" : ""
        }`}
        style={{ fontFamily: "Fraunces, serif" }}
      >
        {characterName[0]}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 truncate">
          <span
            className="truncate text-[18px] font-semibold text-white"
            style={{ fontFamily: "Fraunces, serif" }}
          >
            {characterName}
          </span>
          <span className={`hidden shrink-0 text-[10px] font-semibold uppercase tracking-[0.2em] sm:inline-flex sm:items-center sm:gap-1.5 ${presence.text}`}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${presence.color} ${speaking || listening ? "animate-pulse" : ""}`} />
            {presence.label}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/55">
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${voiceSupported ? "bg-emerald-400" : "bg-amber-400"}`}
            title={voiceSupported ? "Voice ready" : "Voice limited"}
          />
          <span className="truncate tabular-nums">
            ♥ {affection} · △ {trust} · {shortModel}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={toggleRail}
        className="lilly-btn lilly-btn-ghost shrink-0 !px-3 !py-1.5 !text-[10px] !tracking-[0.18em]"
        title={railOpen ? "Collapse the side rail (Ctrl+B)" : "Open companion settings rail (Ctrl+B)"}
      >
        <span>{railOpen ? "Hide Rail" : "Rail"}</span>
        <span className="ml-1 hidden items-center gap-0.5 opacity-60 md:inline-flex">
          <span className="kbd !py-0 !px-1 !text-[9px]">⌃B</span>
        </span>
      </button>
    </header>
  );
}

export default App;
