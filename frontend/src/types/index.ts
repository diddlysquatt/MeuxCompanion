export interface Character {
  id: string;
  name: string;
  live2d_model: string;
  voice: string;
  default_emotion: string;
  source_type?: "markdown" | "directory";
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  expression?: string;
  responseMode?: "playful" | "soft" | "teasing" | "grounding" | "task-focused" | string;
  turnKind?: "casual" | "emotional" | "task" | string;
}

export interface MemoryRecord {
  id: string;
  ts: string;
  type: "episodic" | "semantic" | "reflections" | string;
  summary: string;
  importance: number;
  tags: string[];
  metadata?: Record<string, unknown>;
}

export interface CharacterState {
  trust: number;
  affection: number;
  mood: string;
  energy: number;
  relationship_summary: string;
  updated_at?: string | null;
}

export interface ModelMapping {
  params: {
    mouthOpen: string;
    mouthForm: string;
    eyeLeftOpen: string;
    eyeRightOpen: string;
    breath: string;
    bodyAngleX: string;
  };
}

export interface AnimationInfo {
  name: string;
  path: string;
}

export interface ModelInfo {
  id: string;
  type: "live2d" | "vrm";
  model_file: string;
  path: string;
  mapping: ModelMapping | null;
  animations?: AnimationInfo[];
}

export interface Voice {
  id: string;
  name: string;
}

export interface AvatarAsset {
  id: string;
  kind: "base" | "edit" | string;
  model: string;
  prompt: string;
  tags: string[];
  category?: "canonical" | "casual" | "office" | "teasing" | "soft" | string;
  is_primary?: boolean;
  source_url: string;
  local_url: string;
  local_path: string;
  width?: number | null;
  height?: number | null;
  seed?: number | null;
  parent_asset_id?: string | null;
}

export interface ShadowMemoryNote {
  date: string;
  content: string;
}

export interface ShadowMemoryProfile {
  summary: string;
  daily_notes: ShadowMemoryNote[];
  supermemory?: {
    enabled: boolean;
    container_tag: string | null;
    static: string[];
    dynamic: string[];
    relevant_memories: { memory: string; score?: number | null; metadata?: Record<string, unknown> }[];
    summary: string;
  };
}

export interface LillySettings {
  llm: {
    provider: string;
    base_url: string;
    api_key?: string | null;
    model: string;
  };
  tts: {
    provider: string;
    api_key?: string | null;
    voice: string;
  };
  experience: {
    reply_mode: "text" | "voice" | "auto_voice" | "text_and_voice" | string;
    tone_mode: "adaptive" | "playful" | "soft" | "teasing" | "grounding" | "task-focused" | string;
    idle_mode: "off" | "light" | "playful" | "active_companion" | string;
    stage_preset: "default" | "close" | "soft_portrait" | "playful" | string;
    auto_scroll: boolean;
    voice_auto_after_input: boolean;
    stage_style: "portrait" | "live2d" | "vrm" | string;
    stage_zoom: number;
    stage_framing: "full" | "half";
    stage_background: string;
  };
  openclaw: {
    enabled: boolean;
    gateway_url: string;
    agent_id: string;
    session_user: string;
    message_channel: string;
  };
  supermemory: {
    enabled: boolean;
    container_tag: string;
    shadow_sync: boolean;
  };
  avatar: {
    default_model: string;
    edit_model: string;
    fallback_models: string[];
  };
}
