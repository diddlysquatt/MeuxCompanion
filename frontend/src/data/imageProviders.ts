import type { PirateConceptCategory } from "./pirateConceptCatalog";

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
  /** True if the endpoint can use the selected LoRA/concept stack. Pirate routes
   * append token-style concepts to the prompt instead of sending binary LoRAs. */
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
    acceptsLoras: true,
    blurb:
      "Graydient API route using Pirate Diffusion render syntax. Selected concept stacks are appended as Pirate tokens.",
    recommendedFor: ["base", "edit"],
  },
  {
    id: "pirate_skill",
    label: "Pirate Skill Command",
    endpoint: "graydient:skill",
    tone: "either",
    acceptsLoras: true,
    blurb:
      "Builds a Pirate // skill command. Selected concept tokens remain visible in the prompt for manual Telegram use.",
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
  /** Pirate concept token(s), or a legacy/user-supplied LoRA URL/path. */
  path: string;
  defaultScale: number;
  source: string;
  blurb: string;
  triggerWords?: string[];
  compatibleCategories?: PirateConceptCategory[];
  hash?: string;
  installed?: boolean;
}

// Seed library for Pirate / Graydient. These are not downloaded local LoRAs;
// they are concept tokens appended to Pirate prompts. Local/URL LoRA import is
// preserved for user archives, but the active Pirate path only sends token-like
// entries such as `<hyperrealistic-detail-xl:0.35>`.
export const NSFW_LORA_PRESETS: NsfwLoraPreset[] = [
  {
    id: "pirate_photo_detail",
    label: "Pirate Photo Detail",
    category: "realism",
    modelFamily: "sdxl",
    path: "<hyperrealistic-detail-xl:0.35> <skin-hair-detail:0.25>",
    defaultScale: 1.0,
    source: "Graydient concept tokens",
    blurb: "Light skin/hair detail for realistic, semi-real, and Pony-real routes without overpowering identity.",
    compatibleCategories: ["sdxl", "realistic", "semi_real"],
  },
  {
    id: "pirate_extreme_detail",
    label: "Pirate Extreme Detail",
    category: "detail",
    modelFamily: "sdxl",
    path: "<extreme-detail-xl:0.25>",
    defaultScale: 1.0,
    source: "Graydient concept token",
    blurb: "Small detail push for backgrounds, fabric, and hair. Keep it low to avoid crunchy output.",
    compatibleCategories: ["sdxl", "realistic", "semi_real", "pony", "illustrious", "noobai"],
  },
  {
    id: "pirate_background_detail",
    label: "Pirate Background Detail",
    category: "environment",
    modelFamily: "sdxl",
    path: "<conceptpony-background-xl:0.4> <extreme-detail-xl:0.2>",
    defaultScale: 1.0,
    source: "Graydient concept tokens",
    blurb: "Environment/detail stack for scene images. Best with full-body or three-quarter framing.",
    compatibleCategories: ["sdxl", "realistic", "semi_real", "pony", "illustrious", "noobai"],
  },
  {
    id: "pirate_anime_polish",
    label: "Pirate Anime Polish",
    category: "style",
    modelFamily: "sdxl",
    path: "<masterpiece:0.4> <beautiful-anime-xl:0.35>",
    defaultScale: 1.0,
    source: "Graydient concept tokens",
    blurb: "Small anime-quality boost for Illustrious, Animagine, NoobAI, and Pony variants.",
    compatibleCategories: ["illustrious", "animagine", "noobai", "pony", "legacy"],
  },
  {
    id: "pirate_noobai_detailer",
    label: "Pirate NoobAI Detailer",
    category: "detail",
    modelFamily: "sdxl",
    path: "<noobai-detailer-xl:0.35>",
    defaultScale: 1.0,
    source: "Graydient concept token",
    blurb: "NoobAI-specific detail helper from the live concept search. Use only with NoobAI-family models.",
    compatibleCategories: ["noobai"],
  },
  {
    id: "pirate_realism_helper",
    label: "Pirate CyberReal Helper",
    category: "realism",
    modelFamily: "sdxl",
    path: "<pos-cyberrealistic-xl:0.35>",
    defaultScale: 1.0,
    source: "Graydient concept token",
    blurb: "Realistic helper for CyberRealistic-style renders. Avoid stacking too much with Nova/PhotoP0rn.",
    compatibleCategories: ["realistic"],
  },
  {
    id: "pirate_outfit_slot",
    label: "Pirate Outfit Concept Slot",
    category: "outfit",
    modelFamily: "unknown",
    path: "",
    defaultScale: 1.0,
    source: "user-supplied concept token",
    blurb: "Paste a Pirate concept token for wardrobe or outfit style, e.g. <concept-name-xl:0.35>.",
  },
  {
    id: "pirate_pose_slot",
    label: "Pirate Pose / Framing Slot",
    category: "pose",
    modelFamily: "unknown",
    path: "",
    defaultScale: 1.0,
    source: "user-supplied concept token",
    blurb: "Paste a Pirate concept token for pose, camera angle, or composition.",
  },
  {
    id: "pirate_expression_slot",
    label: "Pirate Expression Slot",
    category: "expression",
    modelFamily: "unknown",
    path: "",
    defaultScale: 1.0,
    source: "user-supplied concept token",
    blurb: "Paste a Pirate concept token for smiles, blushes, speaking frames, or expression variants.",
  },
  {
    id: "pirate_lighting_slot",
    label: "Pirate Lighting / Mood Slot",
    category: "lighting",
    modelFamily: "unknown",
    path: "",
    defaultScale: 1.0,
    source: "user-supplied concept token",
    blurb: "Paste a Pirate concept token for cinematic, neon, daylight, low-key, or bedroom lighting.",
  },
  {
    id: "pirate_environment_slot",
    label: "Pirate Environment Slot",
    category: "environment",
    modelFamily: "unknown",
    path: "",
    defaultScale: 1.0,
    source: "user-supplied concept token",
    blurb: "Paste a Pirate concept token for bedrooms, offices, beaches, city scenes, or fantasy places.",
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
  compatibleCategories?: PirateConceptCategory[];
  hash?: string;
  installed?: boolean;
}

const PIRATE_CONCEPT_TOKEN_PATTERN = /<[^<>]+>/g;
const LORA_COMPATIBILITY_BY_ID = new Map(
  NSFW_LORA_PRESETS.map((preset) => [preset.id, preset.compatibleCategories ?? []])
);

export function extractPirateConceptTokens(value?: string | null): string[] {
  return String(value || "").match(PIRATE_CONCEPT_TOKEN_PATTERN) ?? [];
}

export function selectedLoraPirateTokens(lora: SelectedLora): string[] {
  const pathTokens = extractPirateConceptTokens(lora.path);
  const triggerTokens = (lora.triggerWords ?? []).flatMap((token) => extractPirateConceptTokens(token));
  return Array.from(new Set([...pathTokens, ...triggerTokens]));
}

export function selectedLoraHasPirateTokens(lora: SelectedLora): boolean {
  return selectedLoraPirateTokens(lora).length > 0;
}

export function selectedLoraCompatibleWithPirateCategory(
  lora: Pick<SelectedLora, "id" | "compatibleCategories">,
  category: PirateConceptCategory
): boolean {
  const compatibleCategories = lora.compatibleCategories ?? LORA_COMPATIBILITY_BY_ID.get(lora.id) ?? [];
  return compatibleCategories.length === 0 || compatibleCategories.includes(category);
}

function enrichSelectedLora(entry: SelectedLora): SelectedLora {
  const compatibleCategories = entry.compatibleCategories ?? LORA_COMPATIBILITY_BY_ID.get(entry.id);
  return compatibleCategories ? { ...entry, compatibleCategories } : entry;
}

export function pirateConceptTokenTextFromLoras(loras?: SelectedLora[]): string {
  return (loras ?? [])
    .flatMap((lora) => selectedLoraPirateTokens(lora))
    .filter(Boolean)
    .join(" ");
}

// v3: Pirate/Graydient concept-token stacks replaced the old Flux download seed
// library. Bumped so stale localStorage entries do not keep old RunPod/FAL-era
// LoRA URLs as the visible defaults.
const LORA_STORAGE_KEY = "lilly.nsfwLoraLibrary.v3";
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
    return parsed.filter((entry) => entry?.path).map(enrichSelectedLora);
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
