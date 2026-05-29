export interface Character {
  id: string;
  name: string;
  live2d_model: string;
  voice: string;
  default_emotion: string;
  source_type?: "markdown" | "directory" | "config";
  tags?: string[];
  short_summary?: string;
  adult_confirmed?: boolean;
  personality?: string;
  speech_style?: string;
  relationship_style?: string;
  backstory?: string;
  scenario?: string;
  boundaries?: string;
  visual_notes?: string;
  identity_lora?: string;
  voice_notes?: string;
  private_creator_notes?: string;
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
  display_name?: string;
  model_file: string;
  path: string;
  mapping: ModelMapping | null;
  expression_mapping?: Record<string, string> | null;
  animations?: AnimationInfo[];
  capabilities?: {
    display_name?: string;
    load_ready?: boolean;
    missing_files?: string[];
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
  repair_dismissed?: boolean;
  source_url: string;
  local_url: string;
  local_path: string;
  width?: number | null;
  height?: number | null;
  seed?: number | null;
  parent_asset_id?: string | null;
  origin_character_id?: string | null;
  origin_asset_id?: string | null;
  asset_role?: string | null;
  expression_key?: string | null;
  expression_variant_of?: string | null;
  talk_variant?: boolean;
  expression_variants?: Record<string, string>;
  talk_variants?: Record<string, string>;
  image_usable?: boolean;
  image_status?: "ok" | "all_black" | "corrupt" | "missing" | string;
  image_mean_luminance?: number | null;
  metadata_missing?: boolean;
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

export interface GenerationRouteLoraSummary {
  id: string;
  label: string;
  scale: number;
  path_present: boolean;
  source: "remote" | "local" | "missing" | string;
  reason?: string;
}

export interface GenerationRouteReferenceSummary {
  asset_id: string;
  character_id?: string;
  category?: string;
  slot?: string;
  image_status?: string;
  image_usable?: boolean;
  hidden?: boolean;
  asset_role?: string | null;
  origin_character_id?: string | null;
  origin_asset_id?: string | null;
}

export interface ResolvedGenerationRoute {
  job_type: string;
  character_id: string;
  provider: string;
  endpoint: string;
  model: string;
  input_source: string;
  reference_image_support: boolean;
  reference_image?: GenerationRouteReferenceSummary | null;
  requested_adult_state: boolean;
  adult_support: string;
  lora_support: boolean;
  loras_sent: GenerationRouteLoraSummary[];
  loras_ignored: GenerationRouteLoraSummary[];
  destination: string;
  fallback: string[];
  refusal_risk: "low" | "medium" | "high" | "unknown" | string;
  warnings: string[];
  route_ready: boolean;
  provider_key_configured: boolean;
}

export interface RunPodJobImportPayload {
  character_id: string;
  prompt?: string;
  tags?: string[];
  slot?: string | null;
  kind?: "base" | "edit" | string;
  parent_asset_id?: string | null;
  expression_key?: string | null;
  talk_variant?: boolean;
}

export interface RunPodJobNotice {
  id: string;
  status: string;
  kind: "base" | "edit" | "expression" | string;
  endpoint_id?: string | null;
  workflow_id?: string | null;
  prompt?: string;
  created_at?: string;
  updated_at?: string;
  error?: string | null;
  importing?: boolean;
  imported_asset_id?: string | null;
  import_payload?: RunPodJobImportPayload;
  local_record?: {
    path?: string;
    assets?: Array<{
      path?: string;
      local_url?: string;
      url?: string;
      bytes?: number;
      source?: string;
      error?: string;
    }>;
  };
  request?: {
    prompt?: string;
    workflow_id?: string;
    metadata?: Record<string, unknown>;
  };
  runpod_response?: Record<string, unknown>;
}

export interface PirateJobImportPayload {
  character_id: string;
  prompt?: string;
  tags?: string[];
  slot?: string | null;
  kind?: "base" | "edit" | string;
  asset_index?: number;
  prefer_best?: boolean;
  allow_preview?: boolean;
}

export interface PirateJobNotice {
  id: string;
  status: string;
  kind: "base" | "edit" | string;
  prompt?: string;
  created_at?: string;
  updated_at?: string;
  error?: string | null;
  warning?: string | null;
  importing?: boolean;
  imported_asset_id?: string | null;
  import_payload?: PirateJobImportPayload;
  request?: {
    prompt?: string;
    telegram_command?: string;
    character_id?: string;
    tags?: string[];
    slot?: string;
    kind?: string;
    reference_asset_id?: string | null;
    postprocess_command?: string | null;
    sampler?: string | null;
    steps?: number | null;
    guidance?: number | null;
    karras?: boolean | null;
    clipskip?: number | null;
    metadata?: Record<string, unknown>;
  };
  local_record?: {
    path?: string;
    assets?: Array<{
      path?: string;
      local_url?: string;
      url?: string;
      bytes?: number;
      width?: number;
      height?: number;
      quality_status?: "preview" | "usable" | "unknown" | string;
      quality_warnings?: string[];
      source?: string;
      error?: string;
      telegram_message_id?: number;
    }>;
  };
  telegram?: {
    bot_username?: string;
    sent_message_id?: number;
    sent_at?: string;
    last_refreshed_at?: string;
    reply_texts?: Array<{
      telegram_message_id?: number;
      text?: string;
      at?: string;
    }>;
  };
  postprocess?: Array<{
    command?: string;
    asset_index?: number;
    reply_to_telegram_message_id?: number;
    sent_message_id?: number;
    sent_at?: string;
    status?: string;
  }>;
  graydient_response?: Record<string, unknown>;
  graydient_status?: Record<string, unknown>;
}

export interface RunPodEndpointHealth {
  jobs?: {
    completed?: number;
    failed?: number;
    inProgress?: number;
    inQueue?: number;
    retried?: number;
  };
  workers?: {
    idle?: number;
    initializing?: number;
    ready?: number;
    running?: number;
    throttled?: number;
    unhealthy?: number;
  };
  error?: string | null;
  checked_at?: string;
}

export interface RepairQueueAction {
  id: string;
  label: string;
  requires_confirmation?: boolean;
}

export interface RepairQueueItem {
  item_id: string;
  kind: "hidden_asset" | "broken_asset" | "orphan_asset" | "missing_expression_slot" | "missing_talk_frame" | string;
  severity: "blocked" | "missing" | "review" | string;
  label: string;
  detail: string;
  asset_id?: string;
  character_id?: string;
  affects?: Record<string, unknown>;
  actions: RepairQueueAction[];
}

export interface ShadowMemoryNote {
  date: string;
  content: string;
}

export interface ShadowMemoryProfile {
  summary: string;
  daily_notes: ShadowMemoryNote[];
  local_memory_counts?: {
    profile?: number;
    relationship?: number;
    journal?: number;
    total?: number;
  };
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
    ui_theme?: "rose" | "violet" | "cyan" | "ember" | "mono" | string;
    ui_backdrop?: "ambient" | "quiet" | "studio" | "midnight" | string;
    ui_density?: "comfortable" | "compact" | string;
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
    configured?: boolean;
    has_api_key?: boolean;
    api_key?: string | null;
    endpoint_id: string;
    base_url: string;
    default_workflow: string;
    result_dir: string;
    installed_checkpoints?: string[];
    workflows: Record<
      string,
      {
        id: string;
        label: string;
        engine: string;
        model_family: string;
        model_key?: string;
        base_model?: string;
        model_repo?: string;
        storage_path?: string;
        identity_strategy?: string;
        framing_guidance?: string;
        adult_private_capable?: boolean;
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
    model_catalog?: Array<{
      id: string;
      label: string;
      track: string;
      model_family: string;
      role: string;
      source?: string;
      repo?: string;
      storage_path?: string;
      estimated_size_gb?: number;
      download_priority?: string;
      license_note?: string;
      recommended_gpu?: string;
      adult_private_capable?: boolean;
      identity_strategy?: string;
      framing_guidance?: string;
      notes?: string;
    }>;
    upscaler_catalog?: Array<{
      id: string;
      label: string;
      track: string;
      model_family: string;
      role: string;
      storage_path?: string;
      estimated_size_gb?: number;
      download_priority?: string;
      recommended_scale?: string;
      notes?: string;
    }>;
  };
  graydient?: {
    enabled: boolean;
    configured?: boolean;
    has_api_key?: boolean;
    api_key?: string | null;
    base_url: string;
    mode: "api" | "command" | string;
    default_route: "render" | "skill" | string;
    default_size: string;
    default_steps: number;
    default_guidance: number;
    result_dir: string;
    telegram?: {
      enabled?: boolean;
      auto_send?: boolean;
      bot_username?: string;
      api_id?: number | string | null;
      api_hash?: string | null;
      phone?: string | null;
      session_path?: string;
      has_api_id?: boolean;
      has_api_hash?: boolean;
      has_phone?: boolean;
      authorized?: boolean;
      telethon_installed?: boolean;
      error?: string;
    };
  };
  avatar: {
    provider?: string;
    api_key?: string | null;
    fal_api_key?: string | null;
    default_model: string;
    nsfw_default_model?: string;
    edit_model: string;
    nsfw_edit_model?: string;
    fallback_models: string[];
    safety_tolerance?: string;
    asset_dir?: string;
  };
}
