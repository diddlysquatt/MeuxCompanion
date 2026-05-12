export interface Character {
  id: string;
  name: string;
  live2d_model: string;
  voice: string;
  default_emotion: string;
  source_type?: "markdown" | "directory" | "config";
  preview_asset_id?: string;
  preview_asset_url?: string;
  preview_asset_status?: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  expression?: string;
  modelExpression?: string;
  responseMode?: "playful" | "soft" | "teasing" | "grounding" | "task-focused" | string;
  turnKind?: "casual" | "emotional" | "task" | string;
  failed?: boolean;
  wantsVoice?: boolean;
  streaming?: boolean;
}

export interface WardrobeAction {
  source?: string;
  outfit_id?: string;
  outfit_name?: string;
  category?: string;
  preview_asset_id?: string | null;
  expression_key?: string;
  expression_base_asset_id?: string | null;
  expression_variants?: Record<string, string>;
  talk_variants?: Record<string, string>;
  look_pack_status?: "ready" | "partial" | "missing" | string;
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
  visual_state?: {
    asset_id?: string | null;
    outfit_id?: string | null;
    outfit_name?: string;
    category?: string | null;
    expression?: string | null;
    source?: string;
    updated_at?: string | null;
  };
  previous_visual_state?: {
    asset_id?: string | null;
    outfit_id?: string | null;
    outfit_name?: string;
    category?: string | null;
    expression?: string | null;
    source?: string;
    updated_at?: string | null;
  };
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
  expression_mapping?: Record<string, string> | null;
  animations?: AnimationInfo[];
  capabilities?: {
    has_lipsync: boolean;
    lip_sync_params?: string[];
    expression_count?: number;
    loose_expression_count?: number;
    loose_expression_files?: string[];
    motion_groups?: string[];
    motion_count?: number;
    has_physics?: boolean;
    has_pose?: boolean;
    has_userdata?: boolean;
    param_ids?: string[];
  } | null;
}

export interface Voice {
  id: string;
  name: string;
}

export interface AvatarAsset {
  character_id?: string;
  id: string;
  kind: "base" | "edit" | string;
  provider?: string;
  model: string;
  prompt: string;
  tags: string[];
  category?: "canonical" | "casual" | "office" | "teasing" | "soft" | string;
  slot?: "top" | "bottom" | "shoes" | "extras" | "fullbody" | string;
  is_primary?: boolean;
  hidden?: boolean;
  source_url: string;
  local_url: string;
  local_path: string;
  width?: number | null;
  height?: number | null;
  seed?: number | null;
  parent_asset_id?: string | null;
  expression_key?: string | null;
  expression_variant_of?: string | null;
  talk_variant?: boolean;
  expression_variants?: Record<string, string>;
  talk_variants?: Record<string, string>;
  image_usable?: boolean;
  image_status?: "ok" | "all_black" | "corrupt" | "missing" | string;
  image_mean_luminance?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface AvatarOutfit {
  id: string;
  character_id: string;
  name: string;
  tags: string[];
  slots: {
    top?: string | null;
    bottom?: string | null;
    shoes?: string | null;
    extras?: string | null;
    fullbody?: string | null;
  };
  preview_asset_id?: string | null;
  expression_base_asset_id?: string | null;
  expression_variants?: Record<string, string>;
  talk_variants?: Record<string, string>;
  look_pack_status?: "ready" | "partial" | "missing" | string;
  look_pack_missing?: string[];
  created_at?: string;
  updated_at?: string;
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
  mempalace?: {
    enabled: boolean;
    auto_export?: boolean;
    auto_mine?: boolean;
    local_export_enabled?: boolean;
    export_path?: string;
    absolute_export_path?: string;
    export_exists?: boolean;
    cli_available?: boolean;
    cli_path?: string | null;
  };
}

export interface LillySettings {
  active_character?: string;
  llm: {
    provider: string;
    base_url: string;
    api_key?: string | null;
    model: string;
    preset_id?: string;
    reasoning_enabled?: boolean;
    reasoning_effort?: "high" | "max" | string;
  };
  tts: {
    provider: string;
    api_key?: string | null;
    voice: string;
  };
  tts_providers?: Record<
    string,
    {
      api_key?: string | null;
      voice?: string;
    }
  >;
  experience: {
    reply_mode: "text" | "voice" | "auto_voice" | "text_and_voice" | string;
    tone_mode: "adaptive" | "playful" | "soft" | "teasing" | "grounding" | "task-focused" | string;
    idle_mode: "off" | "light" | "playful" | "active_companion" | string;
    stage_preset: "default" | "close" | "soft_portrait" | "playful" | string;
    nsfw_on: boolean;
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
    shadow_activity_in_prompt?: boolean;
  };
  supermemory: {
    enabled: boolean;
    container_tag: string;
    shadow_sync: boolean;
  };
  mempalace?: {
    enabled: boolean;
    auto_export: boolean;
    auto_mine: boolean;
    export_filename: string;
  };
  voice_realtime?: {
    enabled: boolean;
    provider: string;
    model: string;
    voice: string;
    api_key?: string | null;
    websocket_url: string;
    ephemeral_token_ttl_seconds: number;
    turn_detection: string;
  };
  runpod?: {
    enabled: boolean;
    api_key?: string | null;
    endpoint_id: string;
    base_url: string;
    default_workflow: string;
    result_dir: string;
    workflows: Record<
      string,
      {
        label: string;
        engine: string;
        model_family: string;
        workflow_file: string;
        workflow_version?: string;
        workflow_sha256?: string;
        purpose?: string;
        recommended_for?: string[];
        quality_tier?: string;
        generation_defaults?: {
          width?: number;
          height?: number;
          steps?: number;
          cfg?: number;
        };
        preferred_lora_categories?: string[];
        supports_loras: boolean;
        supports_image_reference: boolean;
      }
    >;
    lora_registry: Array<{
      id: string;
      label: string;
      category?: string;
      modelFamily?: string;
      path?: string;
      defaultScale?: number;
      source?: string;
      installed?: boolean;
      safety?: string;
      blurb?: string;
    }>;
  };
  replicate?: {
    enabled: boolean;
    api_token?: string | null;
    base_url: string;
    default_model: string;
    default_edit_model: string;
    timeout_seconds: number;
    poll_interval_seconds: number;
    input_defaults?: Record<string, unknown>;
  };
  avatar: {
    provider?: string;
    api_key?: string | null;
    fal_api_key?: string | null;
    replicate_api_key?: string | null;
    default_model: string;
    nsfw_default_model?: string;
    edit_model: string;
    nsfw_edit_model?: string;
    fallback_models: string[];
    safety_tolerance?: string;
    asset_dir?: string;
  };
}
