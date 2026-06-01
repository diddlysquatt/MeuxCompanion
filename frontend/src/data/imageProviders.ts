// Curated image provider + LoRA presets for the Look Studio Generator.
//
// Image generation is Pirate Diffusion / Graydient only. The provider presets
// below route new looks, remixes, and chat image requests through the Pirate
// bridge. LoRAs are handled as Pirate concepts rather than local LoRA files,
// but the LoRA library/selection machinery is kept because the Look Studio
// LoRA stack UI still uses it for prompt assembly.

export type ImageProviderTone = "sfw" | "nsfw" | "either";

export type ImageProviderId = "graydient";

export interface ImageProviderPreset {
  id: string;
  label: string;
  /** Provider endpoint id. Pirate routes use `graydient:<route>`. */
  endpoint: string;
  tone: ImageProviderTone;
  /** True if the endpoint accepts a `loras: [{path, scale}]` array. */
  acceptsLoras: boolean;
  /** Short blurb shown under the dropdown. */
  blurb: string;
  /** Recommended for {kind} = base|edit. Used to pre-fill both fields together. */
  recommendedFor: ("base" | "edit")[];
}

export const IMAGE_PROVIDER_PRESETS: ImageProviderPreset[] = [
  {
    id: "pirate_render",
    label: "Pirate Diffusion / Graydient",
    endpoint: "graydient:render",
    tone: "either",
    acceptsLoras: false,
    blurb:
      "Graydient API route using Pirate Diffusion render syntax. Great for quick character-image trials; LoRAs are handled as Pirate concepts, not local LoRA files.",
    recommendedFor: ["base", "edit"],
  },
  {
    id: "pirate_skill",
    label: "Pirate Skill Command",
    endpoint: "graydient:skill",
    tone: "either",
    acceptsLoras: false,
    blurb:
      "Builds a Pirate // skill command. If no API token is configured, the app gives you a clean Telegram command to paste.",
    recommendedFor: ["base", "edit"],
  },
];

export const IMAGE_PROVIDER_BY_ID = new Map(IMAGE_PROVIDER_PRESETS.map((preset) => [preset.id, preset]));

export const DEFAULT_PROVIDER_ID: ImageProviderId = "graydient";

export function isPirateEndpoint(endpoint: string | undefined | null): boolean {
  return typeof endpoint === "string" && (endpoint.startsWith("graydient:") || endpoint.startsWith("pirate:"));
}

export interface NsfwLoraPreset {
  id: string;
  label: string;
  category?: "identity" | "realism" | "detail" | "style" | "outfit" | "pose" | "expression" | "lighting" | "environment" | "custom";
  modelFamily?: "flux" | "sdxl" | "sd15" | "unknown";
  /** Direct download URL (CivitAI API or HuggingFace blob). Public. */
  path: string;
  defaultScale: number;
  source: string;
  blurb: string;
  triggerWords?: string[];
  hash?: string;
  installed?: boolean;
}

// Seed library. HuggingFace URLs are public and download without auth; CivitAI
// URLs need an account-bound API token appended as `?token=<your-token>`
// (CivitAI > Account > API Keys). The Settings modal lets you paste a
// fully-formed URL if you'd rather not edit this file.
//
// Anything explicit / NSFW intentionally lives behind CivitAI templates rather
// than direct adult-model links, so the dropdown is useful out of the box for
// realism + style work and the user opts in to spicier adapters by pasting a
// token-tagged URL.
export const NSFW_LORA_PRESETS: NsfwLoraPreset[] = [
  // ---- Realism / quality (public HF, direct download) ----
  {
    id: "flux_realism_xlabs",
    label: "Flux Realism (XLabs)",
    category: "realism",
    modelFamily: "flux",
    path: "https://huggingface.co/XLabs-AI/flux-RealismLora/resolve/main/lora.safetensors",
    defaultScale: 0.9,
    source: "HuggingFace · XLabs-AI",
    blurb: "Photoreal skin + grounded lighting. Great default to layer with anything.",
  },
  {
    id: "flux_anti_blur",
    label: "Flux Anti-Blur (Shakker)",
    category: "detail",
    modelFamily: "flux",
    path: "https://huggingface.co/Shakker-Labs/FLUX.1-dev-LoRA-AntiBlur/resolve/main/FLUX-dev-lora-AntiBlur.safetensors",
    defaultScale: 0.6,
    source: "HuggingFace · Shakker-Labs",
    blurb: "Sharper details, fewer mushy faces. Subtle — keep the scale low (~0.5).",
  },
  {
    id: "flux_add_details",
    label: "Flux Add-Details (Shakker)",
    category: "detail",
    modelFamily: "flux",
    path: "https://huggingface.co/Shakker-Labs/FLUX.1-dev-LoRA-add-details/resolve/main/FLUX-dev-lora-add_details.safetensors",
    defaultScale: 0.7,
    source: "HuggingFace · Shakker-Labs",
    blurb: "Boosts micro-detail (skin texture, fabric, jewelry).",
  },
  {
    id: "flux_amateur_photo",
    label: "Flux Amateur Photo (Strangerzonehf)",
    category: "realism",
    modelFamily: "flux",
    path: "https://huggingface.co/strangerzonehf/Flux-Super-Realism-LoRA/resolve/main/super-realism.safetensors",
    defaultScale: 0.85,
    source: "HuggingFace · strangerzonehf",
    blurb: "Casual phone-photo realism — shallower DoF, natural skin imperfections.",
  },
  // ---- Style ----
  {
    id: "flux_anime_style",
    label: "Flux Anime (alvdansen sonny)",
    category: "style",
    modelFamily: "flux",
    path: "https://huggingface.co/alvdansen/sonny-anime-fixed/resolve/main/araminta_k_sonnyanime_fluxd_fixed.safetensors",
    defaultScale: 1.0,
    source: "HuggingFace · alvdansen",
    blurb: "Stylized anime/illustration look without losing pose fidelity.",
  },
  {
    id: "flux_identity_slot",
    label: "Flux Identity LoRA (local/import)",
    category: "identity",
    modelFamily: "flux",
    path: "",
    defaultScale: 0.75,
    source: "local or user-supplied",
    blurb: "Slot for a trained Lilly Flux identity LoRA. Import a .safetensors file or paste a direct URL.",
  },
  {
    id: "sdxl_identity_slot",
    label: "SDXL Identity LoRA (local/import)",
    category: "identity",
    modelFamily: "sdxl",
    path: "",
    defaultScale: 0.8,
    source: "local or user-supplied",
    blurb: "Slot for a trained Lilly SDXL identity LoRA. Best for expression packs and broad community LoRA compatibility.",
  },
  {
    id: "flux_office_outfit_slot",
    label: "Flux Office / Wardrobe Slot",
    category: "outfit",
    modelFamily: "flux",
    path: "",
    defaultScale: 0.7,
    source: "user-supplied",
    blurb: "Paste a direct outfit LoRA URL for workwear, formal, casual, or themed wardrobe packs.",
  },
  {
    id: "flux_pose_slot",
    label: "Flux Pose / Framing Slot",
    category: "pose",
    modelFamily: "flux",
    path: "",
    defaultScale: 0.65,
    source: "user-supplied",
    blurb: "Use for pose, camera angle, portrait framing, and scene composition adapters.",
  },
  {
    id: "sdxl_expression_slot",
    label: "SDXL Expression Slot",
    category: "expression",
    modelFamily: "sdxl",
    path: "",
    defaultScale: 0.6,
    source: "user-supplied",
    blurb: "Use for smiles, blushes, mouth-open frames, and talk-pack facial variation LoRAs.",
  },
  {
    id: "flux_lighting_slot",
    label: "Flux Lighting / Mood Slot",
    category: "lighting",
    modelFamily: "flux",
    path: "",
    defaultScale: 0.45,
    source: "user-supplied",
    blurb: "Use for cinematic, bedroom, neon, office, daylight, or low-key lighting adapters.",
  },
  {
    id: "sdxl_environment_slot",
    label: "SDXL Environment Slot",
    category: "environment",
    modelFamily: "sdxl",
    path: "",
    defaultScale: 0.55,
    source: "user-supplied",
    blurb: "Use for bedrooms, offices, beaches, city scenes, and other reusable background moods.",
  },

  // ---- CivitAI templates (need ?token= appended) ----
  {
    id: "civitai_template_intimacy",
    label: "CivitAI: Boudoir / Intimacy template",
    category: "pose",
    modelFamily: "flux",
    path: "",
    defaultScale: 0.8,
    source: "user-supplied · CivitAI",
    blurb: "Browse civitai.com for a Flux LoRA, copy 'Download' URL, append ?token=<YOUR_API_TOKEN>, paste here.",
  },
  {
    id: "civitai_template_lingerie",
    label: "CivitAI: Lingerie / Outfit template",
    category: "outfit",
    modelFamily: "flux",
    path: "",
    defaultScale: 0.75,
    source: "user-supplied · CivitAI",
    blurb: "Same flow as above — works for outfit, body, and pose LoRAs alike.",
  },
];

export const NSFW_LORA_BY_ID = new Map(NSFW_LORA_PRESETS.map((preset) => [preset.id, preset]));

export interface SelectedLora {
  id: string;
  label: string;
  path: string;
  scale: number;
  category?: string;
  modelFamily?: string;
  triggerWords?: string[];
  hash?: string;
  installed?: boolean;
}

// v2: refreshed seed library with curated public Flux LoRAs + CivitAI templates.
// Bumped from v1 so existing browsers don't get stuck on the old two-entry list.
const LORA_STORAGE_KEY = "lilly.nsfwLoraLibrary.v2";
const LORA_SELECTION_STORAGE_KEY = "lilly.nsfwLoraSelection.v1";

export function loadLoraLibrary(): NsfwLoraPreset[] {
  if (typeof window === "undefined") return NSFW_LORA_PRESETS;
  try {
    const stored = window.localStorage.getItem(LORA_STORAGE_KEY);
    if (!stored) return NSFW_LORA_PRESETS;
    const parsed = JSON.parse(stored) as NsfwLoraPreset[];
    if (!Array.isArray(parsed) || parsed.length === 0) return NSFW_LORA_PRESETS;
    return parsed;
  } catch {
    return NSFW_LORA_PRESETS;
  }
}

export function saveLoraLibrary(library: NsfwLoraPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LORA_STORAGE_KEY, JSON.stringify(library));
  } catch {
    /* quota / private mode — ignore */
  }
}

export function loadLoraSelection(): SelectedLora[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = window.localStorage.getItem(LORA_SELECTION_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as SelectedLora[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry?.path);
  } catch {
    return [];
  }
}

export function saveLoraSelection(selection: SelectedLora[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LORA_SELECTION_STORAGE_KEY, JSON.stringify(selection));
  } catch {
    /* ignore */
  }
}
