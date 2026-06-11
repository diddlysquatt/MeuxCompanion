import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChatMessage, PirateJobNotice } from "../types";
import { MicButton } from "./MicButton";
import { QuickPrompts } from "./QuickPrompts";
import { PirateJobCard } from "./chat/PirateJobCard";
import {
  PIRATE_FRAMING_PROMPTS,
  PIRATE_UPSCALE_PRESETS,
  type PirateFraming,
  type PirateImageIntent,
  type PirateImageRequestPayload,
  type PiratePromptDraftPayload,
  type PirateRoute,
  styleById,
} from "../data/pirateDiffusionPresets";
import { PIRATE_CONCEPT_PRESETS, PIRATE_LORA_PRESETS, PIRATE_VAE_PRESETS, conceptPresetById, renderDefaultsForConcept, suggestConceptForRequest, type PirateConceptCategory } from "../data/pirateConceptCatalog";

/**
 * Parses a message for *stage directions*, **bold emphasis**, and `inline code`.
 * Stage directions render in a dimmer italic Fraunces treatment, bold stays
 * punchy, and inline code gets a monospace pill. This is a lightweight, no-HTML
 * parser that plays well with streaming text.
 */
export function renderWithStageDirections(text: string): React.ReactNode[] {
  // Split on our three forms: **bold**, *italic/stage*, `code`
  const regex = /(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|`[^`\n]+?`)/g;
  const parts = text.split(regex);
  return parts.map((chunk, idx) => {
    if (!chunk) return null;
    if (chunk.startsWith("**") && chunk.endsWith("**") && chunk.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {chunk.slice(2, -2)}
        </strong>
      );
    }
    if (chunk.startsWith("`") && chunk.endsWith("`") && chunk.length > 2) {
      return (
        <code
          key={idx}
          className="mx-0.5 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[13px] text-rose-100"
          style={{ fontFamily: "JetBrains Mono, ui-monospace, monospace" }}
        >
          {chunk.slice(1, -1)}
        </code>
      );
    }
    if (chunk.startsWith("*") && chunk.endsWith("*") && chunk.length > 2) {
      return (
        <em
          key={idx}
          className="text-white/55 italic font-normal"
          style={{ fontFamily: "Fraunces, serif" }}
        >
          {chunk.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{chunk}</span>;
  });
}

interface Props {
  messages: ChatMessage[];
  totalMessageCount: number;
  loading: boolean;
  streamingText: string;
  characterId: string;
  characterName: string;
  /** Active portrait of the character, shown beside her chat replies for a personal feel. */
  characterPortraitUrl?: string;
  onSend: (text: string) => boolean | void | Promise<boolean | void>;
  onClearConversation?: () => void;
  onFreshStart?: () => void;
  onTypingChange: (isTyping: boolean) => void;
  listening: boolean;
  onMicToggle: () => void;
  autoScrollEnabled?: boolean;
  onAutoScrollToggle?: (enabled: boolean) => void;
  composerModeHint?: string;
  ttsLoading?: boolean;
  speaking?: boolean;
  pendingSpeech?: boolean;
  userTyping?: boolean;
  visualNotice?: string | null;
  toneMode?: string;
  replyMode?: string;
  mood?: string;
  reactions?: Record<number, string>;
  onReact?: (index: number, emoji: string) => void;
  onReactionReply?: (emoji: string, assistantText: string) => void;
  onRetry?: () => void;
  branchName?: string;
  branchCount?: number;
  onOpenBranches?: () => void;
  onMessageAction?: (action: "edit" | "regenerate" | "branch" | "delete", index: number, message: ChatMessage) => void;
  pirateJobs?: PirateJobNotice[];
  pirateReferenceLabel?: string;
  pirateSeedRequest?: { id: number; text: string } | null;
  onRequestPirateImage?: (payload: PirateImageRequestPayload) => Promise<boolean | void> | boolean | void;
  onDraftPiratePrompt?: (payload: PiratePromptDraftPayload) => Promise<string | null | undefined> | string | null | undefined;
  onPirateReplyCommand?: (jobId: string, command: string, assetIndex: number) => Promise<boolean | void> | boolean | void;
  onPirateImportImage?: (jobId: string, assetIndex: number, allowPreview?: boolean) => Promise<boolean | void> | boolean | void;
  onSendPirateJob?: (jobId: string) => void | Promise<void>;
  onCancelPirateJob?: (jobId: string) => void | Promise<void>;
  onOpenLookStudio?: () => void;
  /** Play (first call synthesizes + caches; later calls replay instantly). regenerate forces fresh synthesis. */
  onPlayMessageVoice?: (index: number, text: string, regenerate?: boolean) => void;
  /** Message text currently synthesizing (for a spinner state). */
  voiceBusyText?: string | null;
  /** Resolve the exact studio command for the current settings so the user can review/edit it. */
  onBuildExactCommand?: (payload: PirateImageRequestPayload) => Promise<string | null | undefined> | string | null | undefined;
  /**
   * "desktop" (default) keeps the classic 3-zone sizing (incl. the xl dvh cap);
   * "fill" stretches to the parent box — used inside the presence history drawer.
   */
  heightVariant?: "desktop" | "fill";
}

const REACTION_EMOJIS = ["❤️", "😘", "✨", "😊", "😳", "👍"];
const PIRATE_CONCEPT_GROUPS: Array<{ id: PirateConceptCategory; label: string }> = [
  { id: "semi_real", label: "Current semi-real / 3D" },
  { id: "realistic", label: "Realistic SDXL" },
  { id: "illustrious", label: "Illustrious" },
  { id: "animagine", label: "Animagine" },
  { id: "noobai", label: "NoobAI" },
  { id: "pony", label: "Pony / hybrid" },
  { id: "sdxl", label: "SDXL base" },
  { id: "flux", label: "Flux" },
  { id: "detailer", label: "Detail helpers" },
  { id: "legacy", label: "Older fallback" },
];

export const ChatPanel = memo(function ChatPanel({
  messages,
  totalMessageCount,
  loading,
  streamingText,
  characterId,
  characterName,
  characterPortraitUrl,
  onSend,
  onClearConversation,
  onFreshStart,
  onTypingChange,
  listening,
  onMicToggle,
  autoScrollEnabled = true,
  onAutoScrollToggle,
  composerModeHint = "Text reply",
  ttsLoading = false,
  speaking = false,
  pendingSpeech = false,
  userTyping = false,
  visualNotice = null,
  toneMode = "adaptive",
  replyMode = "text",
  mood = "neutral",
  reactions = {},
  onReact,
  onReactionReply,
  onRetry,
  branchName = "Main",
  branchCount = 1,
  onOpenBranches,
  onMessageAction,
  pirateJobs = [],
  pirateReferenceLabel = "No active reference image",
  pirateSeedRequest = null,
  onRequestPirateImage,
  onDraftPiratePrompt,
  onPirateReplyCommand,
  onPirateImportImage,
  onSendPirateJob,
  onCancelPirateJob,
  onOpenLookStudio,
  onPlayMessageVoice,
  voiceBusyText,
  onBuildExactCommand,
  heightVariant = "desktop",
}: Props) {
  const [input, setInput] = useState("");
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [composerFocused, setComposerFocused] = useState(false);
  const [imageMenuOpen, setImageMenuOpen] = useState(false);
  const [imageIntent, setImageIntent] = useState<PirateImageIntent>("moment");
  // Default to the current confirmed best-performing Pirate concept from the
  // user's working prompt instead of the generic <sdxl> base.
  const [imageConceptId, setImageConceptId] = useState("nova3dcg9");
  // When on, the model is auto-matched to the natural-language request (e.g.
  // "sexy anime girl" -> WAI Illustrious). Turned off the moment the user picks
  // a model by hand, so the dropdown stays the source of truth.
  const [imageModelAuto, setImageModelAuto] = useState(true);
  const [imageLoraId, setImageLoraId] = useState("none");
  const [imageVaeId, setImageVaeId] = useState("auto");
  const [customImageLoras, setCustomImageLoras] = useState("");
  // Graydient renders a whole batch inside ONE held render-server window, so 6
  // images come back in roughly the time of 1 — default to a full batch so every
  // request yields a spread to pick from (clamped 1-8).
  const [imageCount, setImageCount] = useState(6);
  const [imageFraming, setImageFraming] = useState<PirateFraming>("three-quarter");
  const [imageUpscaleId, setImageUpscaleId] = useState("download");
  const [imageUseReference, setImageUseReference] = useState(false);
  const [imagePromptDraft, setImagePromptDraft] = useState("");
  const [imagePromptDirty, setImagePromptDirty] = useState(false);
  const [imagePromptDrafting, setImagePromptDrafting] = useState(false);
  // Remember a hand-edited or character-written prompt so reopening the image
  // menu restores it instead of wiping it back to the auto-suggestion.
  const lastUserImagePromptRef = useRef("");
  // Exact-command preview: when enabled, imageRawText is sent to the studio verbatim.
  const [imageAppendIdentity, setImageAppendIdentity] = useState(false);
  const [imageRawCommandEnabled, setImageRawCommandEnabled] = useState(false);
  const [imageRawText, setImageRawText] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [pirateReplyBusy, setPirateReplyBusy] = useState<string | null>(null);
  const [pirateImportBusy, setPirateImportBusy] = useState<string | null>(null);
  const [selectedPirateImage, setSelectedPirateImage] = useState<{
    url: string;
    jobId: string;
    index: number;
    prompt?: string;
    width?: number;
    height?: number;
    qualityStatus?: string;
    qualityWarnings?: string[];
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const stickToBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastMessageCountRef = useRef(messages.length);
  const submitLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    stickToBottomRef.current = true;
    lastMessageCountRef.current = 0;
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    const resetTimer = window.setTimeout(() => {
      setUnreadCount(0);
      setShowJumpToLatest(false);
      setCopiedIdx(null);
      setInput("");
      setComposerExpanded(false);
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [characterId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && autoScrollEnabled && stickToBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: streamingText ? "auto" : "smooth" });
      window.setTimeout(() => {
        setUnreadCount(0);
        setShowJumpToLatest(false);
      }, 0);
    } else if (messages.length > lastMessageCountRef.current && !stickToBottomRef.current) {
      const delta = messages.length - lastMessageCountRef.current;
      window.setTimeout(() => setUnreadCount((c) => c + delta), 0);
    }
    lastMessageCountRef.current = messages.length;
  }, [messages, streamingText, autoScrollEnabled]);

  // Auto-resize textarea as user types
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, composerFocused ? 128 : 96)}px`;
  }, [composerFocused, input]);

  const hiddenCount = Math.max(0, totalMessageCount - messages.length);
  const isProcessing = loading || ttsLoading;
  const voiceQueued = pendingSpeech || ttsLoading;
  const latestMessageIsStreaming = Boolean(
    messages[messages.length - 1]?.role === "assistant" && messages[messages.length - 1]?.streaming
  );

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance < 96;
    stickToBottomRef.current = near;
    setShowJumpToLatest(!near);
    if (near) setUnreadCount(0);
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    setUnreadCount(0);
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const latestAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const actionTargetLabel = (msg: ChatMessage) => (msg.role === "user" ? "your message" : `${characterName}'s reply`);
  // A small face beside her replies makes the chat feel like talking to her, not a bot.
  const charMonogram = (characterName.trim()[0] ?? "?").toUpperCase();
  const renderCharacterAvatar = (extraClass = "") =>
    characterPortraitUrl ? (
      <img
        src={characterPortraitUrl}
        alt={characterName}
        loading="lazy"
        className={`h-9 w-9 shrink-0 rounded-full object-cover object-top ring-1 ring-rose-300/35 ${extraClass}`}
      />
    ) : (
      <div
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-500/55 to-amber-400/35 text-xs font-semibold text-white/90 ring-1 ring-rose-300/35 ${extraClass}`}
        style={{ fontFamily: "Fraunces, serif" }}
        aria-hidden
      >
        {charMonogram}
      </div>
    );
  const visiblePirateJobs = pirateJobs.slice(0, 6);
  const selectablePirateConcepts = useMemo(() => PIRATE_CONCEPT_PRESETS.filter((preset) => preset.tokens.length > 0), []);
  const imageConcept = conceptPresetById(imageConceptId);
  const compatibleLoraPresets = useMemo(
    () =>
      PIRATE_LORA_PRESETS.filter(
        (preset) =>
          !preset.compatibleCategories?.length ||
          preset.compatibleCategories.includes(imageConcept.category)
      ),
    [imageConcept.category]
  );
  const imageLora = compatibleLoraPresets.find((preset) => preset.id === imageLoraId) ?? PIRATE_LORA_PRESETS[0];
  const imageUpscale = PIRATE_UPSCALE_PRESETS.find((preset) => preset.id === imageUpscaleId) || PIRATE_UPSCALE_PRESETS[0];
  const imageDefaults = renderDefaultsForConcept(imageConcept);
  const imageVae = PIRATE_VAE_PRESETS.find((preset) => preset.id === imageVaeId) || PIRATE_VAE_PRESETS[0];
  const effectiveVae = imageVaeId === "auto" ? imageDefaults.vae : imageVae.value;
  const selectedConceptIsAnime = ["illustrious", "animagine", "noobai", "pony", "legacy"].includes(imageConcept.category);
  // The chosen MODEL/concept drives everything — there is no separate "style
  // route" picker to confuse people. Pick the prompt grammar (and therefore the
  // render route) from the concept family.
  const promptStyle =
    selectedConceptIsAnime
      ? styleById("anime_sdxl")
      : imageConcept.category === "semi_real"
        ? styleById("semi_real")
        : styleById("realistic_sdxl");
  const imageStyle = promptStyle;
  const imageStyleUsesWorkflow = imageStyle.route.startsWith("workflow:");
  const selectedConceptDefaults = imageStyleUsesWorkflow
    ? "Defaults: workflow route uses Pirate's built-in model stack; the model dropdown is ignored for the base workflow."
    : `Defaults: ${imageDefaults.note}`;
  const suggestedImagePrompt = useMemo(() => {
    const basePrompt = input.trim() || `${characterName} in the current conversation moment`;
    return [
      promptStyle.promptPrefix,
      imageStyleUsesWorkflow ? "" : imageConcept.tokens.join(" "),
      imageStyleUsesWorkflow ? "" : imageLora.tokens.join(" "),
      imageStyleUsesWorkflow ? "" : customImageLoras.trim(),
      PIRATE_FRAMING_PROMPTS[imageFraming],
      imageIntent === "expression" ? "clear readable facial expression, speaking-friendly mouth shape" : "",
      imageIntent === "look" ? "new coherent look, outfit and pose suitable for a single-character look preview" : "",
      imageIntent === "remix" ? "remix the current look while preserving identity" : "",
      basePrompt,
    ].filter(Boolean).join(", ");
  }, [characterName, customImageLoras, imageConcept, imageFraming, imageIntent, imageLora, imageStyleUsesWorkflow, input, promptStyle]);

  useEffect(() => {
    if (!imageMenuOpen || imagePromptDirty) return;
    setImagePromptDraft(suggestedImagePrompt);
  }, [imageMenuOpen, imagePromptDirty, suggestedImagePrompt]);

  useEffect(() => {
    if (!pirateSeedRequest?.text) return;
    setInput(pirateSeedRequest.text);
    setImageMenuOpen(true);
    setImagePromptDirty(false);
    // A fresh chat-driven request re-arms auto model matching.
    setImageModelAuto(true);
  }, [pirateSeedRequest?.id, pirateSeedRequest?.text]);

  // Auto-match the model to the natural-language request ("sexy anime girl" ->
  // WAI Illustrious, "realistic photo" -> RealVis, etc). Keyed off the raw
  // request `input`, NOT the engineered prompt (whose style prefix would skew
  // every detection toward "photoreal"). User picks override this (see onChange).
  useEffect(() => {
    if (!imageModelAuto || !imageMenuOpen) return;
    const suggested = suggestConceptForRequest(input);
    if (suggested && suggested !== imageConceptId && selectablePirateConcepts.some((preset) => preset.id === suggested)) {
      setImageConceptId(suggested);
    }
  }, [imageModelAuto, imageMenuOpen, input, imageConceptId, selectablePirateConcepts]);

  useEffect(() => {
    if (!selectablePirateConcepts.some((preset) => preset.id === imageConceptId)) {
      setImageConceptId(selectablePirateConcepts[0]?.id ?? "sdxl_base");
    }
  }, [imageConceptId, selectablePirateConcepts]);

  useEffect(() => {
    if (!compatibleLoraPresets.some((preset) => preset.id === imageLoraId)) {
      setImageLoraId("none");
    }
  }, [compatibleLoraPresets, imageLoraId]);

  const copyMessage = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1400);
    } catch (err) {
      console.error("clipboard:", err);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    onTypingChange(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTypingChange(false), 1400);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isProcessing || submitLockRef.current) return;
    submitLockRef.current = true;
    const nextText = input.trim();
    onTypingChange(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    const result = onSend(nextText);
    if (result === false) {
      submitLockRef.current = false;
      return;
    }
    setInput("");
    void Promise.resolve(result).then((accepted) => {
      if (accepted === false) setInput(nextText);
    }).finally(() => {
      window.setTimeout(() => {
        submitLockRef.current = false;
      }, 150);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleQuickSend = (text: string) => {
    if (isProcessing || submitLockRef.current) return;
    submitLockRef.current = true;
    const result = onSend(text);
    if (result === false) {
      submitLockRef.current = false;
      return;
    }
    void Promise.resolve(result).finally(() => {
      window.setTimeout(() => {
        submitLockRef.current = false;
      }, 150);
    });
  };

  // The render route is derived from the selected model/concept family.
  const effectiveRoute: PirateRoute = (imageStyle.route as PirateRoute) ?? "render";

  const submitImageMenu = () => {
    const prompt = imagePromptDraft.trim() || suggestedImagePrompt;
    const payload: PirateImageRequestPayload = {
      prompt,
      intent: imageIntent,
      route: effectiveRoute,
      styleId: imageStyle.id,
      conceptId: imageConcept.id,
      loraId: imageLora.id,
      useReferenceImage: imageUseReference,
      imageCount,
      framing: imageFraming,
      upscaleId: imageUpscale.id,
      postprocessCommand: imageUpscale.command || undefined,
      sampler: imageDefaults.sampler,
      steps: imageDefaults.steps,
      guidance: imageDefaults.guidance,
      karras: imageDefaults.karras,
      clipskip: imageDefaults.clipskip,
      vae: effectiveVae || undefined,
    };
    const result = onRequestPirateImage?.(payload);
    void Promise.resolve(result).then((accepted) => {
      if (accepted !== false) {
        setInput("");
        setImageMenuOpen(false);
        setImagePromptDirty(false);
      }
    });
  };

  // Resolve the exact command the studio will receive, drop it into an editable
  // box, and switch to "send exactly this" mode — so the user can see and trim
  // the full prompt (honouring the Add-identity toggle) before anything is sent.
  const previewExactCommand = async () => {
    if (!onBuildExactCommand || previewBusy) return;
    setPreviewBusy(true);
    try {
      const command = await onBuildExactCommand({
        prompt: imagePromptDraft.trim() || suggestedImagePrompt,
        intent: imageIntent,
        route: effectiveRoute,
        styleId: imageStyle.id,
        conceptId: imageConcept.id,
        loraId: imageLora.id,
        useReferenceImage: imageUseReference,
        imageCount,
        framing: imageFraming,
        upscaleId: imageUpscale.id,
        appendIdentity: imageAppendIdentity,
        sampler: imageDefaults.sampler,
        steps: imageDefaults.steps,
        guidance: imageDefaults.guidance,
        karras: imageDefaults.karras,
        clipskip: imageDefaults.clipskip,
        vae: effectiveVae || undefined,
      });
      if (command) {
        setImageRawText(command);
        setImageRawCommandEnabled(true);
      }
    } finally {
      setPreviewBusy(false);
    }
  };

  const draftImagePromptFromCompanion = () => {
    if (!onDraftPiratePrompt || imagePromptDrafting) return;
    setImagePromptDrafting(true);
    const result = onDraftPiratePrompt({
      userRequest: input.trim(),
      intent: imageIntent,
      styleLabel: `${promptStyle.label} / ${imageConcept.label}`,
      conceptTokens: imageConcept.tokens,
      loraTokens: imageLora.tokens,
      customLoras: customImageLoras,
      framing: imageFraming,
      framingPrompt: PIRATE_FRAMING_PROMPTS[imageFraming],
    });
    void Promise.resolve(result)
      .then((draft) => {
        if (!draft) return;
        setImagePromptDraft(draft);
        setImagePromptDirty(true);
        lastUserImagePromptRef.current = draft;
      })
      .finally(() => setImagePromptDrafting(false));
  };

  const sendDisabled = isProcessing || !input.trim();

  const sendPirateReplyCommand = (command: string) => {
    if (!selectedPirateImage || !onPirateReplyCommand || pirateReplyBusy) return;
    const busyKey = `${selectedPirateImage.jobId}:${selectedPirateImage.index}:${command}`;
    setPirateReplyBusy(busyKey);
    const result = onPirateReplyCommand(selectedPirateImage.jobId, command, selectedPirateImage.index);
    void Promise.resolve(result).finally(() => setPirateReplyBusy(null));
  };

  const importSelectedPirateImage = (allowPreview = false) => {
    if (!selectedPirateImage || !onPirateImportImage || pirateImportBusy) return;
    const busyKey = `${selectedPirateImage.jobId}:${selectedPirateImage.index}`;
    setPirateImportBusy(busyKey);
    const result = onPirateImportImage(selectedPirateImage.jobId, selectedPirateImage.index, allowPreview);
    void Promise.resolve(result).then((accepted) => {
      if (accepted !== false) setSelectedPirateImage(null);
    }).finally(() => setPirateImportBusy(null));
  };

  const statusLine = useMemo(() => {
    if (speaking) return { text: "Lilly is speaking", color: "text-rose-300", dot: "bg-rose-400" };
    if (voiceQueued) return { text: "Voice queued", color: "text-amber-300", dot: "bg-amber-400" };
    if (loading) return { text: "Lilly is thinking", color: "text-cyan-300", dot: "bg-cyan-400" };
    if (listening) return { text: "Listening", color: "text-rose-300", dot: "bg-rose-400" };
    if (userTyping) return { text: "Reading you", color: "text-amber-200", dot: "bg-amber-300" };
    return { text: `${characterName} · ${mood}`, color: "text-white/55", dot: "bg-emerald-400" };
  }, [speaking, voiceQueued, loading, listening, userTyping, characterName, mood]);

  return (
    <section
      aria-label={`Conversation with ${characterName}`}
      className={`lilly-island lilly-island-rose relative flex h-full flex-col overflow-hidden rounded-[28px] animate-fade-in ${
        heightVariant === "fill"
          ? "min-h-0"
          : "min-h-[360px] md:min-h-[460px] xl:h-[calc(100dvh-150px)] xl:min-h-0"
      }`}
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3 md:px-5 md:py-4">
        <div className="min-w-0 flex-1">
          <div className="section-label text-white/55">Conversation</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`inline-flex items-center gap-2 text-sm ${statusLine.color}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusLine.dot} animate-pulse`} />
              {statusLine.text}
            </span>
            <span className="hidden text-white/30 sm:inline">·</span>
            <span className="hidden text-xs text-white/45 sm:inline">
              {totalMessageCount} {totalMessageCount === 1 ? "msg" : "msgs"}
              {hiddenCount > 0 ? ` · ${hiddenCount} older` : ""}
            </span>
            <button
              type="button"
              onClick={onOpenBranches}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60 transition hover:border-cyan-300/35 hover:text-cyan-100"
              title="Conversation branches"
              aria-label={`Open conversation branches. Current branch: ${branchName}${branchCount > 1 ? `, ${branchCount} branches` : ""}`}
            >
              <span>Branch</span>
              <span className="max-w-[96px] truncate text-white/85">{branchName}</span>
              {branchCount > 1 && <span className="text-cyan-200/75">{branchCount}</span>}
            </button>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {latestAssistant?.text && (
            <button
              type="button"
              onClick={() => void copyMessage(-1, latestAssistant.text)}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:bg-white/[0.08] hover:text-white"
              title="Copy last reply"
              aria-label="Copy the most recent assistant reply to clipboard"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
          )}
          {onAutoScrollToggle && (
            <button
              type="button"
              onClick={() => onAutoScrollToggle(!autoScrollEnabled)}
              className={`grid h-8 w-8 place-items-center rounded-full border transition ${
                autoScrollEnabled
                  ? "border-cyan-400/40 bg-cyan-400/10 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-white/55 hover:text-white"
              }`}
              title={autoScrollEnabled ? "Autoscroll on" : "Autoscroll off"}
              aria-label={`Autoscroll ${autoScrollEnabled ? "on — click to turn off" : "off — click to turn on"}`}
              aria-pressed={autoScrollEnabled}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          )}
          {onClearConversation && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onClearConversation()}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
              title="Clear chat (this session)"
              aria-label="Clear this conversation"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          )}
          {onFreshStart && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onFreshStart()}
              className="hidden items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 transition hover:bg-rose-500/25 disabled:opacity-40 sm:inline-flex"
              title="Clear this chat only. Memories stay intact."
            >
              Fresh Start
            </button>
          )}
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 scrollbar-thin scrollbar-rose md:px-5 md:py-5"
      >
        {hiddenCount > 0 && (
          <div className="mb-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-2.5 text-center text-[11px] text-white/50">
            Showing {messages.length} most recent of {totalMessageCount} messages · {hiddenCount} older tucked away
          </div>
        )}

        {visualNotice && (
          <div className="mb-4 rounded-2xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-center text-[11px] font-medium text-cyan-50/85">
            {visualNotice}
          </div>
        )}

        {selectedPirateImage && createPortal((
          <div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xl animate-fade-in" onClick={() => setSelectedPirateImage(null)}>
            <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-[24px] border border-[color:var(--accent-image)]/35 bg-[var(--ink-850)] shadow-[0_40px_120px_-24px_rgba(0,0,0,0.85)] animate-slide-up" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
                <div className="min-w-0">
                  <div className="t-eyebrow" style={{ color: "var(--accent-image)" }}>Generated image</div>
                  <div className="truncate text-[11px] text-white/45">
                    Job {selectedPirateImage.jobId} · Image {selectedPirateImage.index + 1}
                    {selectedPirateImage.width && selectedPirateImage.height ? ` · ${selectedPirateImage.width}x${selectedPirateImage.height}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPirateImage(null)}
                  className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="min-h-0 overflow-auto bg-black/25 p-3">
                {selectedPirateImage.qualityStatus === "preview" && (
                  <div className="mx-auto mb-3 max-w-2xl rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-[11px] leading-relaxed text-amber-50/90">
                    This is a low-resolution preview. Use Enhance ▸ Full file (or HighDef) for the full image before saving — or save the preview anyway below.
                    {selectedPirateImage.qualityWarnings?.length ? (
                      <span className="mt-1 block text-amber-100/70">{selectedPirateImage.qualityWarnings[0]}</span>
                    ) : null}
                  </div>
                )}
                {selectedPirateImage.qualityStatus === "usable" && (
                  <div className="mx-auto mb-3 max-w-2xl rounded-xl border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-[11px] leading-relaxed text-emerald-50/90">
                    Full-quality image is ready. Saving adds it to the Look Library as a draft without changing the active look.
                  </div>
                )}
                <img
                  src={selectedPirateImage.url}
                  alt={`Pirate Diffusion result ${selectedPirateImage.index + 1}`}
                  className="mx-auto max-h-[68vh] max-w-full rounded-xl object-contain ring-1 ring-white/10"
                />
              </div>
              <div className="flex flex-col gap-2.5 border-t border-white/10 px-3 py-2.5">
                {/* Primary: import + create-more */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => importSelectedPirateImage(false)}
                    disabled={!onPirateImportImage || Boolean(pirateImportBusy) || selectedPirateImage.qualityStatus === "preview"}
                    title={selectedPirateImage.qualityStatus === "preview" ? "This is a preview. Get the full file first (Enhance ▸ Full file / HighDef), then save." : "Save this image to the Look Library as a draft."}
                    className="lilly-btn lilly-btn-primary"
                  >
                    {pirateImportBusy ? "Saving…" : "Save to library"}
                  </button>
                  {selectedPirateImage.qualityStatus === "preview" && (
                    <button
                      type="button"
                      onClick={() => importSelectedPirateImage(true)}
                      disabled={!onPirateImportImage || Boolean(pirateImportBusy)}
                      title="Save this lower-resolution preview to the library anyway."
                      className="lilly-chip"
                    >
                      Save preview anyway
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setInput(`${characterName}, make another image like this result, same character and mood, one person only, medium-shot framing`);
                      setImageMenuOpen(true);
                      setSelectedPirateImage(null);
                    }}
                    className="lilly-chip"
                  >
                    ✨ More like this
                  </button>
                  <a href={selectedPirateImage.url} target="_blank" rel="noreferrer" className="lilly-chip">
                    Open file
                  </a>
                </div>

                {/* Enhance: fetch full file / clean up before saving */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="t-eyebrow text-white/35">Enhance</span>
                  <button type="button" onClick={() => sendPirateReplyCommand("/download")} disabled={!onPirateReplyCommand || Boolean(pirateReplyBusy)} title="Ask the studio for the full-resolution file." className="lilly-chip disabled:opacity-35">
                    Full file
                  </button>
                  <button type="button" onClick={() => sendPirateReplyCommand("/highdef")} disabled={!onPirateReplyCommand || Boolean(pirateReplyBusy)} title="HighDef upscale." className="lilly-chip disabled:opacity-35">
                    HighDef
                  </button>
                  <button type="button" onClick={() => sendPirateReplyCommand(selectedConceptIsAnime ? "/facelift /anime" : "/facelift /photo")} disabled={!onPirateReplyCommand || Boolean(pirateReplyBusy)} title="Refine the face." className="lilly-chip disabled:opacity-35">
                    Facelift
                  </button>
                  {/* SUPIR is the strongest creative upscaler — surface it directly, one click. */}
                  <button
                    type="button"
                    onClick={() => sendPirateReplyCommand("/workflow /run:upscale-supir")}
                    disabled={!onPirateReplyCommand || Boolean(pirateReplyBusy)}
                    title="High-quality creative upscale (SUPIR workflow)."
                    className="lilly-chip lilly-chip-active disabled:opacity-35"
                  >
                    ⤴ Upscale (SUPIR)
                  </button>
                  <details className="group relative">
                    <summary className="lilly-chip list-none [&::-webkit-details-marker]:hidden">More upscalers ▾</summary>
                    <div className="absolute right-0 z-10 mt-1.5 flex w-max flex-col gap-1 rounded-xl border border-white/12 bg-[#0c1018] p-1.5 shadow-xl">
                      <button type="button" onClick={() => sendPirateReplyCommand("/workflow /run:upscale-remacri")} disabled={!onPirateReplyCommand || Boolean(pirateReplyBusy)} className="lilly-chip justify-start disabled:opacity-35">Remacri (clean enlarge)</button>
                      <button type="button" onClick={() => sendPirateReplyCommand("/workflow /run:upscale-srpo")} disabled={!onPirateReplyCommand || Boolean(pirateReplyBusy)} className="lilly-chip justify-start disabled:opacity-35">SRPO (low-change)</button>
                      <button type="button" onClick={() => { setImageIntent("upscale"); setImageMenuOpen(true); setSelectedPirateImage(null); }} className="lilly-chip justify-start">All upscale options…</button>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </div>
        ), document.body)}

        {messages.length === 0 && !streamingText && (
          <div className="mx-auto mt-10 max-w-md text-center animate-fade-in">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-[26px] bg-gradient-to-br from-rose-500/25 via-amber-400/12 to-cyan-400/15 shadow-[0_14px_40px_-10px_rgba(255,94,143,0.6)] animate-breathe">
              <svg className="h-7 w-7 text-rose-100 drop-shadow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 3l2.5 5.5L20 10l-4 4 1 6-5-2.5L7 20l1-6-4-4 5.5-1.5z" />
              </svg>
            </div>
            <h3 className="text-[22px] font-semibold text-white" style={{ fontFamily: "Fraunces, serif" }}>
              Say hi to {characterName}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-white/60">
              Start a conversation or try one of these. She remembers how you two talk.
            </p>
            <div className="mt-6 flex justify-center">
              <QuickPrompts onSend={handleQuickSend} toneMode={toneMode} disabled={isProcessing} />
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[10px] text-white/40">
              <span className="inline-flex items-center gap-1.5">
                <span className="kbd">/</span> focus
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="kbd">Enter</span> send
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="kbd">Ctrl</span>
                <span className="kbd">B</span> rail
              </span>
            </div>
          </div>
        )}

        <ul className="space-y-5">
          {messages.map((msg, i) => {
            const isUser = msg.role === "user";
            const isFailed = !isUser && !!msg.failed;
            const bubbleClass = isUser
              ? "bubble-user rounded-tr-[8px]"
              : isFailed
                ? "bubble-assistant rounded-tl-[8px] !border-amber-400/40 !bg-amber-500/[0.10]"
                : msg.turnKind === "task"
                  ? "bubble-assistant-task rounded-tl-[8px]"
                  : "bubble-assistant rounded-tl-[8px]";
            const reaction = reactions[i];
            const isLastAssistant = !isUser && i === messages.length - 1;
            return (
              <li key={i} className={`flex ${isUser ? "justify-end" : "justify-start gap-2.5"} animate-slide-up`}>
                {!isUser && renderCharacterAvatar("mt-6")}
                <div className={`group flex max-w-[82%] flex-col ${isUser ? "items-end" : "items-start"}`}>
                  <div className="mb-1 flex items-center gap-2 px-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                      {isUser ? "You" : characterName}
                    </span>
                    {!isUser && isFailed && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-100">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        </svg>
                        failed
                      </span>
                    )}
                    {!isUser && msg.streaming && (
                      <span className="typing-dots" aria-hidden>
                        <span />
                        <span />
                        <span />
                      </span>
                    )}
                  </div>
                  <div className={`relative rounded-[22px] px-5 py-3.5 text-[14.5px] leading-relaxed ${bubbleClass}`}>
                    <p className={`whitespace-pre-wrap break-words ${isFailed ? "text-amber-100/85" : ""}`}>
                      {isUser ? msg.text : renderWithStageDirections(msg.text)}
                      {!isUser && msg.streaming && (
                        <span className="ml-1 inline-block h-3 w-[2px] align-middle bg-rose-300 animate-pulse" />
                      )}
                    </p>
                    <div className="relative mt-2 flex flex-wrap items-center gap-1 opacity-100 transition-opacity duration-200 sm:absolute sm:-top-4 sm:right-3 sm:mt-0 sm:flex-nowrap sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      {isUser ? (
                        <button
                          type="button"
                          onClick={() => onMessageAction?.("edit", i, msg)}
                          className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                          title="Edit this message"
                          aria-label="Edit your message"
                        >
                          Edit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMessageAction?.("regenerate", i, msg)}
                          className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                          title="Regenerate from this reply"
                          aria-label={`Regenerate from ${actionTargetLabel(msg)}`}
                        >
                          Regen
                        </button>
                      )}
                      {!isUser && onPlayMessageVoice && msg.text.trim() && (
                        <button
                          type="button"
                          onClick={() => onPlayMessageVoice(i, msg.text)}
                          disabled={voiceBusyText === msg.text}
                          className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                          title="Play voice (replays instantly after the first time)"
                          aria-label={`Play ${actionTargetLabel(msg)} voice`}
                        >
                          {voiceBusyText === msg.text ? "Voicing…" : "▶ Voice"}
                        </button>
                      )}
                      {!isUser && onPlayMessageVoice && msg.text.trim() && (
                        <button
                          type="button"
                          onClick={() => onPlayMessageVoice(i, msg.text, true)}
                          disabled={voiceBusyText === msg.text}
                          className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                          title="Re-synthesize this message's voice"
                          aria-label={`Regenerate ${actionTargetLabel(msg)} voice`}
                        >
                          ↻ Audio
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onMessageAction?.("branch", i, msg)}
                        className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                        title="Branch from this message"
                        aria-label={`Branch from ${actionTargetLabel(msg)}`}
                      >
                        Branch
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyMessage(i, msg.text)}
                        className="rounded-full border border-white/20 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-white/80 shadow-lg transition hover:text-white"
                        title="Copy this message"
                        aria-label={`Copy ${actionTargetLabel(msg)}`}
                      >
                        {copiedIdx === i ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onMessageAction?.("delete", i, msg)}
                        className="rounded-full border border-rose-300/25 bg-[var(--ink-800)]/90 px-2 py-1 text-[10px] font-semibold text-rose-100/85 shadow-lg transition hover:text-rose-50"
                        title="Delete this message"
                        aria-label={`Delete ${actionTargetLabel(msg)}`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {isFailed && isLastAssistant && onRetry && (
                    <div className="mt-2 ml-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRetry()}
                        disabled={isProcessing}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-50 shadow-[0_4px_14px_-4px_rgba(251,191,36,0.4)] transition hover:-translate-y-0.5 hover:bg-amber-500/30 active:translate-y-0 disabled:opacity-40"
                        title="Retry the last message"
                        aria-label="Retry the last message"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <polyline points="23 4 23 10 17 10" />
                          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                        </svg>
                        Retry
                      </button>
                      <span className="text-[10px] text-white/55">Your message is safe — I'll try again.</span>
                    </div>
                  )}
                  {!isUser && !isFailed && onReact && (
                    <div className="mt-2 ml-2 flex items-center gap-1 opacity-70 transition-opacity hover:opacity-100">
                      {REACTION_EMOJIS.map((e) => {
                        const active = reaction === e;
                        return (
                          <button
                            key={e}
                            type="button"
                            onClick={() => {
                              onReact(i, e);
                              if (!active) onReactionReply?.(e, msg.text);
                            }}
                            className={`grid h-7 w-7 place-items-center rounded-full text-[14px] transition-all duration-200 hover:scale-110 active:scale-95 ${
                              active
                                ? "bg-rose-500/25 ring-1 ring-rose-300/60 shadow-[0_4px_12px_-4px_rgba(255,94,143,0.7)] animate-pop"
                                : "bg-white/[0.03] hover:bg-white/[0.10] hover:shadow-[0_2px_10px_-2px_rgba(255,255,255,0.15)]"
                            }`}
                            title={active ? "Reacted" : `React with ${e}`}
                            aria-pressed={active}
                            aria-label={active ? `Remove ${e} reaction` : `React with ${e}`}
                          >
                            {e}
                          </button>
                        );
                      })}
                      {reaction && (
                        <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-rose-300/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-100 animate-slide-up">
                          you reacted
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}

          {visiblePirateJobs.map((job) => (
            <PirateJobCard
              key={`pirate-inline-${job.id}`}
              job={job}
              characterName={characterName}
              onOpenImage={setSelectedPirateImage}
              onSend={onSendPirateJob}
              onCancel={onCancelPirateJob}
            />
          ))}

          {streamingText && !latestMessageIsStreaming && (
            <li className="flex justify-start animate-fade-in">
              <div className="flex max-w-[82%] flex-col items-start">
                <div className="mb-1 flex items-center gap-2 px-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
                    {characterName}
                  </span>
                  <span className="typing-dots" aria-hidden>
                    <span />
                    <span />
                    <span />
                  </span>
                </div>
                <div className="bubble-assistant relative rounded-[22px] rounded-tl-[8px] px-5 py-3.5 text-[14.5px] leading-relaxed">
                  <p className="whitespace-pre-wrap break-words">
                    {renderWithStageDirections(streamingText)}
                    <span className="ml-1 inline-block h-3 w-[2px] align-middle bg-rose-300 animate-pulse" />
                  </p>
                </div>
              </div>
            </li>
          )}

          {loading && !streamingText && (
            <li className="flex justify-start animate-fade-in">
              <div className="flex max-w-[82%] flex-col items-start">
                <div className="mb-1 flex items-center gap-2 px-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
                    {characterName}
                  </span>
                </div>
                <div className="bubble-assistant rounded-[22px] rounded-tl-[8px] px-5 py-3.5">
                  <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-200/90">
                    <span>Thinking</span>
                    <span className="typing-dots" aria-hidden>
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                </div>
              </div>
            </li>
          )}
        </ul>
        <div className="h-4" />
      </div>

      {/* Status stripe */}
      {(speaking || voiceQueued) && (
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-rose-500/[0.08] px-5 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/90">
          <div className="flex items-center gap-2">
            <span className="voice-bars" aria-hidden>
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>{speaking ? "Playing voice" : "Voice queued"}</span>
          </div>
          <span className="text-white/50">{replyMode.replace("_", " ")}</span>
        </div>
      )}

      {/* Composer. NOTE: intentionally NOT position:relative — the create-image
          overlay below uses absolute inset-0 to cover the whole chat <section>
          (which IS relative), so it must not anchor to this composer. */}
      <form
        id="lilly-composer"
        onSubmit={handleSubmit}
        aria-label={`Message ${characterName}`}
        className={`shrink-0 border-t border-white/[0.07] px-3 py-3 transition-colors duration-300 md:px-4 ${
          listening ? "bg-rose-500/[0.04]" : composerFocused ? "bg-white/[0.015]" : ""
        }`}
      >
        {/* Focus accent rail — subtle colored gradient that appears on focus */}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-[64px] h-[1px] transition-opacity duration-300 ${
            composerFocused || listening ? "opacity-100" : "opacity-0"
          }`}
          style={{
            background: listening
              ? "linear-gradient(90deg, transparent, rgba(255,94,143,0.55), transparent)"
              : "linear-gradient(90deg, transparent, rgba(255,176,76,0.45), rgba(255,94,143,0.45), transparent)",
          }}
          aria-hidden
        />

        {showJumpToLatest && (
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              onClick={jumpToLatest}
              className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] shadow-lg backdrop-blur transition-all hover:-translate-y-0.5 ${
                unreadCount > 0
                  ? "border-rose-300/50 bg-rose-500/25 text-rose-50"
                  : "border-white/20 bg-white/[0.04] text-white/75 hover:text-white"
              }`}
            >
              {unreadCount > 0 && (
                <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-rose-400 px-1.5 text-[10px] text-white shadow-[0_0_12px_rgba(255,94,143,0.6)]">
                  {unreadCount}
                </span>
              )}
              <span>
                {unreadCount > 0 ? "New message" : "Jump to latest"} ↓
              </span>
            </button>
          </div>
        )}

        {composerExpanded && messages.length > 0 && (
          <div className="mb-3">
            <QuickPrompts onSend={handleQuickSend} toneMode={toneMode} disabled={isProcessing} />
          </div>
        )}

        {imageMenuOpen && (
          <div className="absolute inset-0 z-40 flex flex-col overflow-hidden rounded-[28px] animate-fade-in" style={{ background: "rgba(7,7,16,0.97)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <div className="t-title">Create an image</div>
                <div className="t-micro mt-0.5 truncate">Describe it — {characterName} sends it to the studio and the result appears right here.</div>
              </div>
              <button
                type="button"
                onClick={() => setImageMenuOpen(false)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.05] text-white/75 transition hover:border-rose-300/50 hover:bg-rose-500/15 hover:text-white"
                aria-label="Close image creator"
                title="Close image creator (Esc)"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 scrollbar-thin scrollbar-rose">

            {/* Tier 1 — the prompt and the few choices that matter */}
            <label className="mt-3 block t-eyebrow text-white/45">
              What should we make?
              <textarea
                value={imagePromptDraft}
                onChange={(event) => {
                  setImagePromptDirty(true);
                  setImagePromptDraft(event.target.value);
                  lastUserImagePromptRef.current = event.target.value;
                }}
                rows={3}
                placeholder={`e.g. ${characterName} laughing in a sunlit kitchen, cozy morning light`}
                className="mt-1.5 min-h-[84px] w-full resize-y rounded-xl border bg-[#0a0714] px-3 py-2 text-[13px] leading-relaxed normal-case tracking-normal text-white outline-none placeholder:text-white/25"
                style={{ borderColor: "rgba(178,139,255,0.3)" }}
              />
            </label>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="t-eyebrow text-white/45">
                Vibe
                <select value={imageIntent} onChange={(event) => setImageIntent(event.target.value as PirateImageIntent)} className="pirate-select mt-1 w-full rounded-xl border border-white/10 bg-[#08121a] px-3 py-2 text-[12px] normal-case tracking-normal text-white outline-none">
                  <option value="moment">Moment shot</option>
                  <option value="look">New look</option>
                  <option value="expression">Expression / talking</option>
                  <option value="remix">Remix current look</option>
                  <option value="upscale">Upscale / cleanup</option>
                </select>
              </label>
              <label className="t-eyebrow text-white/45">
                Framing
                <select value={imageFraming} onChange={(event) => setImageFraming(event.target.value as PirateFraming)} className="pirate-select mt-1 w-full rounded-xl border border-white/10 bg-[#08121a] px-3 py-2 text-[12px] normal-case tracking-normal text-white outline-none">
                  <option value="waist-up">Waist-up</option>
                  <option value="cowboy-shot">Cowboy shot</option>
                  <option value="three-quarter">Three-quarter</option>
                  <option value="full-body">Full body</option>
                  <option value="portrait">Portrait</option>
                </select>
              </label>
              <label className="t-eyebrow text-white/45">
                How many
                <select value={imageCount} onChange={(event) => setImageCount(Number(event.target.value) || 1)} className="pirate-select mt-1 w-full rounded-xl border border-white/10 bg-[#08121a] px-3 py-2 text-[12px] normal-case tracking-normal text-white outline-none">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => (
                    <option key={count} value={count}>{count}{count === 1 ? " image" : " images"}{count === 6 ? " · full batch (recommended)" : ""}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Actions */}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={submitImageMenu}
                disabled={!onRequestPirateImage || isProcessing}
                aria-label="Generate Pirate image from chat"
                className="lilly-btn lilly-btn-primary"
                style={{ background: "linear-gradient(135deg, var(--lilac-400), var(--rose-400))" }}
              >
                Generate
              </button>
              <button
                type="button"
                onClick={draftImagePromptFromCompanion}
                disabled={!onDraftPiratePrompt || imagePromptDrafting}
                className="lilly-chip"
                title={`Have ${characterName} write a detailed prompt from the conversation. It stays here so you can tweak it.`}
              >
                {imagePromptDrafting ? "Writing…" : `✨ Let ${characterName} write it`}
              </button>
              <button
                type="button"
                onClick={() => {
                  lastUserImagePromptRef.current = "";
                  setImagePromptDirty(false);
                  setImagePromptDraft(suggestedImagePrompt);
                }}
                className="lilly-chip"
                title="Reset the prompt box to an auto-suggestion built from your last chat message + the settings below."
              >
                Reset from chat
              </button>
            </div>

            {/* Exact command — see & edit precisely what goes to the studio */}
            <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="t-eyebrow text-white/45">Exact command</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImageAppendIdentity((v) => !v)}
                    className={`lilly-chip ${imageAppendIdentity ? "lilly-chip-active" : ""}`}
                    title="When on, the character's saved identity/look is added to the prompt. Off by default."
                  >
                    {imageAppendIdentity ? "✓ " : ""}Add character identity
                  </button>
                  {onBuildExactCommand && (
                    <button
                      type="button"
                      onClick={previewExactCommand}
                      disabled={previewBusy}
                      className="lilly-chip"
                      title="Build the exact command for these settings so you can review/edit it before sending."
                    >
                      {previewBusy ? "Building…" : imageRawCommandEnabled ? "Rebuild from settings" : "Preview & edit"}
                    </button>
                  )}
                </div>
              </div>
              {imageRawCommandEnabled ? (
                <>
                  <textarea
                    value={imageRawText}
                    onChange={(event) => setImageRawText(event.target.value)}
                    rows={4}
                    spellCheck={false}
                    className="mt-2 w-full resize-y rounded-lg border border-lilac-400/30 bg-[#0a0714] px-2.5 py-2 text-[12px] leading-relaxed text-white/90 outline-none"
                    style={{ fontFamily: "JetBrains Mono, ui-monospace, monospace" }}
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="t-micro text-white/45">This exact text is sent to the studio — edit freely. Generate sends it verbatim.</span>
                    <button
                      type="button"
                      onClick={() => { setImageRawCommandEnabled(false); setImageRawText(""); }}
                      className="t-micro text-white/40 hover:text-white/70"
                    >
                      Use guided settings instead
                    </button>
                  </div>
                </>
              ) : (
                <p className="mt-1.5 t-micro text-white/40">
                  Generate uses the guided settings above. Tap <span className="text-white/60">Preview &amp; edit</span> to see and tweak the precise command first, or type <span className="text-white/60">/render …</span> in chat to send your own.
                </p>
              )}
            </div>

            {onOpenLookStudio && (
              <button
                type="button"
                onClick={() => {
                  setImageMenuOpen(false);
                  onOpenLookStudio();
                }}
                className="mt-2 t-micro text-left text-white/45 underline-offset-2 hover:text-white/75 hover:underline"
              >
                Need outfits, expressions, or a full library? Open Look Studio →
              </button>
            )}

            {/* Model + finish + concept tokens — always visible (no Advanced disclosure) */}
            <div className="mt-3 border-t border-white/8 pt-3">
              <div className="t-eyebrow text-white/45">Model &amp; finish</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="t-eyebrow text-white/45 sm:col-span-2">
                  <span className="flex items-center justify-between gap-2">
                    <span>Model{imageModelAuto ? " · auto-matched" : ""}</span>
                    <button
                      type="button"
                      onClick={() => setImageModelAuto((value) => !value)}
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] transition ${
                        imageModelAuto ? "border-cyan-300/45 bg-cyan-500/15 text-cyan-100" : "border-white/15 bg-white/[0.04] text-white/55 hover:text-white"
                      }`}
                      title="Auto-pick the best model from what you ask for. Turn off to choose manually."
                    >
                      {imageModelAuto ? "✨ Auto" : "Manual"}
                    </button>
                  </span>
                  <select
                    value={imageConceptId}
                    onChange={(event) => {
                      setImageConceptId(event.target.value);
                      setImageModelAuto(false);
                    }}
                    aria-label="Pirate image model"
                    className="pirate-select mt-1 w-full rounded-xl border border-cyan-300/25 bg-[#08121a] px-3 py-2.5 text-[13px] normal-case tracking-normal text-cyan-50 outline-none"
                  >
                    {PIRATE_CONCEPT_GROUPS.map((group) => {
                      const concepts = selectablePirateConcepts.filter((preset) => preset.category === group.id);
                      if (!concepts.length) return null;
                      return (
                        <optgroup key={group.id} label={group.label}>
                          {concepts.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </label>
                <label className="t-eyebrow text-white/45 sm:col-span-2">
                  VAE
                  <select
                    value={imageVaeId}
                    onChange={(event) => setImageVaeId(event.target.value)}
                    aria-label="Pirate VAE override"
                    className="pirate-select mt-1 w-full rounded-xl border border-cyan-300/20 bg-[#08121a] px-3 py-2 text-[12px] normal-case tracking-normal text-cyan-50 outline-none"
                  >
                    {PIRATE_VAE_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </select>
                </label>
                <label className="t-eyebrow text-white/45 sm:col-span-2">
                  Finish
                  <select
                    value={imageUpscaleId}
                    onChange={(event) => setImageUpscaleId(event.target.value)}
                    aria-label="Pirate finish action"
                    className="pirate-select mt-1 w-full rounded-xl border border-white/10 bg-[#08121a] px-3 py-2 text-[12px] normal-case tracking-normal text-white outline-none"
                  >
                    {PIRATE_UPSCALE_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </select>
                </label>
                <label className="t-eyebrow text-white/45 sm:col-span-2">
                  Extra concept stack
                  <select
                    value={imageLoraId}
                    onChange={(event) => setImageLoraId(event.target.value)}
                    aria-label="Pirate helper concept stack"
                    className="pirate-select mt-1 w-full rounded-xl border border-white/10 bg-[#08121a] px-3 py-2 text-[12px] normal-case tracking-normal text-white outline-none"
                  >
                    {compatibleLoraPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}{preset.tokens.length ? ` - ${preset.tokens.join(" ")}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="t-eyebrow text-white/45 sm:col-span-2">
                  Custom Pirate tokens
                  <input
                    value={customImageLoras}
                    onChange={(event) => setCustomImageLoras(event.target.value)}
                    placeholder="<concept-name-xl:0.35> <another-lora:0.25>"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[12px] normal-case tracking-normal text-white outline-none placeholder:text-white/25"
                  />
                </label>
                <label className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-[11px] normal-case tracking-normal text-white/65 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={imageUseReference}
                    onChange={(event) => setImageUseReference(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[color:var(--accent-image)]"
                  />
                  <span>
                    <span className="block t-label">Use current image as reference</span>
                    <span className="mt-1 block t-micro">Off by default. Turn this on only when you want to edit/preserve the visible stage image.</span>
                  </span>
                </label>
              </div>
              <div className="mt-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 t-micro leading-relaxed text-white/55">
                <span className="font-semibold text-white/75">{imageConcept.label}</span>
                {imageConcept.tokens.length ? <> — concept {imageConcept.tokens.join(" ")}</> : null}. {selectedConceptDefaults}{" "}
                VAE: {effectiveVae ? effectiveVae : "model default/baked"}.{" "}
                Reference: {imageUseReference ? pirateReferenceLabel : "off — text-to-image only"}. {imageLora.note} {imageUpscale.note}
              </div>
            </div>
              <button
                type="button"
                onClick={() => setImageMenuOpen(false)}
                className="mt-4 w-full rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-[12px] font-semibold uppercase tracking-[0.18em] text-white/70 transition hover:border-rose-300/45 hover:bg-rose-500/12 hover:text-white"
              >
                Close image creator
              </button>
            </div>
          </div>
        )}

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => {
              setImageMenuOpen((value) => {
                const next = !value;
                if (next) {
                  // Restore a previously written/edited prompt; only fall back to
                  // the auto-suggestion if the user never wrote one.
                  const saved = lastUserImagePromptRef.current.trim();
                  if (saved) {
                    setImagePromptDirty(true);
                    setImagePromptDraft(saved);
                  } else {
                    setImagePromptDirty(false);
                    setImagePromptDraft(suggestedImagePrompt);
                  }
                }
                return next;
              });
            }}
            disabled={!onRequestPirateImage}
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border border-cyan-300/25 bg-cyan-300/10 text-cyan-100 transition hover:bg-cyan-300/18 disabled:opacity-40 ${
              imageMenuOpen ? "!border-cyan-200/60 !bg-cyan-300/20" : ""
            }`}
            aria-label="Create an image"
            aria-expanded={imageMenuOpen}
            title="Create an image"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="9" cy="9" r="2" />
              <path d="m21 15-3.5-3.5L9 20" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setComposerExpanded((v) => !v)}
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition hover:bg-white/[0.09] hover:text-white ${
              composerExpanded ? "!border-rose-300/50 !bg-rose-500/20 !text-rose-100" : ""
            }`}
            aria-label="Toggle quick prompts"
              aria-expanded={composerExpanded}
              title="Quick prompts"
            >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`transition-transform duration-200 ${composerExpanded ? "rotate-45" : ""}`}
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>

          <div
            className={`relative min-w-0 flex-1 rounded-[22px] transition-all duration-200 ${
              listening
                ? "ring-2 ring-rose-400/50 ring-offset-2 ring-offset-[var(--ink-900,#0b0b14)]"
                : composerFocused
                  ? "ring-2 ring-rose-400/30"
                  : ""
            }`}
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={handleInputChange}
              onKeyDown={onKeyDown}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              placeholder={
                listening
                  ? "Listening... speak naturally"
                  : isProcessing
                    ? `${characterName} is composing a reply...`
                    : `Say something to ${characterName}...`
              }
              disabled={isProcessing}
              maxLength={20000}
              aria-label={`Message to ${characterName}`}
              className="lilly-input min-h-[48px] !rounded-[22px] !pl-5 !pr-14 !py-3 max-h-32 resize-none scrollbar-thin"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <MicButton listening={listening} onToggle={onMicToggle} />
            </div>
            {/* Character counter — appears only when you're deep into a message */}
            {input.length > 2000 && (
              <div
                className={`pointer-events-none absolute -top-2.5 right-3 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tabular-nums ${
                  input.length > 18000
                    ? "bg-rose-500/80 text-white"
                    : input.length > 12000
                      ? "bg-amber-400/80 text-black"
                      : "bg-white/10 text-white/70"
                }`}
              >
                {input.length} / 20000
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={sendDisabled}
            aria-label={isProcessing ? "Sending..." : "Send message"}
            title={isProcessing ? "Sending..." : input.trim() ? "Send (Enter)" : "Type a message first"}
            className="group relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-amber-400 text-white shadow-[0_10px_30px_-8px_rgba(255,94,143,0.7)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-6px_rgba(255,94,143,0.8)] active:translate-y-0 disabled:from-white/10 disabled:to-white/10 disabled:text-white/30 disabled:shadow-none"
          >
            {isProcessing ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-white" />
            ) : (
              <svg
                className="h-5 w-5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M22 2L11 13" />
                <path d="M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            )}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5 text-[10px] font-medium text-white/40">
          <span className="flex min-w-0 items-center gap-2">
            {listening ? (
              <span className="inline-flex items-center gap-1.5 text-rose-200/90">
                <span className="voice-bars" aria-hidden>
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span className="uppercase tracking-[0.22em]">Listening — speak naturally</span>
              </span>
            ) : isProcessing ? (
                <span className="inline-flex items-center gap-1.5 text-cyan-200/90">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  <span className="uppercase tracking-[0.22em]">
                  {speaking ? "Voice playing" : voiceQueued ? "Voice queued" : `${characterName} is composing`}
                  </span>
                </span>
            ) : (
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  <span className="kbd">Enter</span> send
                </span>
                <span className="text-white/20">·</span>
                <span>
                  <span className="kbd">Shift</span>+<span className="kbd">Enter</span> newline
                </span>
                <span className="hidden sm:inline text-white/20">·</span>
                <span className="hidden sm:inline">
                  <span className="kbd">/</span> focus
                </span>
              </span>
            )}
          </span>
          <span className="max-w-[45%] shrink-0 truncate text-right uppercase tracking-[0.22em] text-white/55" title={composerModeHint}>
            {composerModeHint}
          </span>
        </div>
      </form>
    </section>
  );
});
