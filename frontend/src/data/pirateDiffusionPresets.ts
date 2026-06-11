export type PirateImageIntent = "moment" | "look" | "expression" | "remix" | "upscale";
export type PirateRoute = "skill" | "render" | "flux2" | "pie" | "workflow:any2real" | "workflow:zimage-turbo";
export type PirateFraming = "waist-up" | "cowboy-shot" | "three-quarter" | "full-body" | "portrait";

export interface PirateStylePreset {
  id: string;
  label: string;
  route: PirateRoute;
  promptPrefix: string;
  searchCommands: string[];
  note: string;
}

export interface PirateUpscalePreset {
  id: string;
  label: string;
  command: string;
  note: string;
}

export interface PirateImageRequestPayload {
  prompt: string;
  intent: PirateImageIntent;
  route: PirateRoute;
  styleId: string;
  conceptId?: string;
  loraId?: string;
  useReferenceImage?: boolean;
  imageCount?: number;
  framing: PirateFraming;
  upscaleId?: string;
  postprocessCommand?: string;
  sampler?: string;
  steps?: number;
  guidance?: number;
  karras?: boolean;
  clipskip?: number;
  vae?: string;
  /** When set, send this exact command to the studio verbatim (no auto-append). */
  rawCommand?: string;
  /** Opt in to appending the character identity/dossier to the prompt. */
  appendIdentity?: boolean;
}

export interface PiratePromptDraftPayload {
  userRequest: string;
  intent: PirateImageIntent;
  styleLabel: string;
  conceptTokens: string[];
  loraTokens: string[];
  customLoras: string;
  framing: PirateFraming;
  framingPrompt: string;
}

export const PIRATE_STYLE_PRESETS: PirateStylePreset[] = [
  {
    id: "sdxl_character",
    label: "SDXL Character",
    route: "render",
    promptPrefix: "high quality SDXL single-character image, one person only, balanced character composition, body language visible, consistent face, consistent hair, consistent body type, natural expression, coherent anatomy",
    searchCommands: ["/concept /search:sdxl", "/concept /search:realvis", "/concept /search:epicrealism"],
    note: "Manual render lane with a selectable SDXL-family concept trigger.",
  },
  {
    id: "realistic_sdxl",
    label: "Realistic",
    route: "render",
    promptPrefix: "photorealistic SDXL single-subject image, one person only, balanced character composition, body language visible, natural skin texture, natural light, detailed environment, consistent identity",
    searchCommands: ["/concept /search:realvis", "/concept /search:epicrealism", "/concept /search:cyberreal", "/concept /search:lustify", "/concept /search:bigasp"],
    note: "Use with RealVis, EpicRealism, CyberRealistic, or the Lustify/bigASP NSFW photo concepts (all live-verified 2026-06-10).",
  },
  {
    id: "any2real_photo",
    label: "Any2Real Photo",
    route: "workflow:any2real",
    promptPrefix: "photorealistic cinematic/editorial photograph, one confirmed adult woman, same person across images, realistic skin texture with visible pores and natural imperfections, individual hair strands, realistic fabric texture, sharp subject focus, cinematic lighting, natural human anatomy, no anime features, no plastic skin",
    searchCommands: ["/workflow /run:any2real", "/workflow /run:upscale-pid", "/workflow /run:upscale-remacri"],
    note: "Workflow lane distilled from the strongest photo histories. It ignores the model dropdown and uses Pirate's Any2Real workflow stack.",
  },
  {
    id: "zimage_turbo_photo",
    label: "Z-Image Turbo",
    route: "workflow:zimage-turbo",
    promptPrefix: "casual candid realistic photo, one confirmed adult woman, same person across images, natural skin texture, expressive face, clear body language, detailed setting, soft realistic light, sharp focus",
    searchCommands: ["/workflow /run:zimage-turbo", "/workflow /run:upscale-srpo", "/workflow /run:upscale-supir"],
    note: "Fast workflow lane from working histories. Good for natural scene drafts before an upscale.",
  },
  {
    id: "anime_sdxl",
    label: "Anime",
    route: "render",
    promptPrefix: "solo, single character, high quality anime character art, expressive face, clean linework, consistent character design, coherent pose",
    searchCommands: ["/concept /search:illustrious", "/concept /search:animagine", "/concept /search:noobai", "/concept /search:wai-nsfw", "/concept /search:oneobsession"],
    note: "Use with Illustrious, Animagine, NoobAI, WAI, or One Obsession concepts. Defaults to Euler A, 28 steps, CFG 5, no Karras (Karras only works with dpm2m/upms/k_euler/heun).",
  },
  {
    id: "semi_real",
    label: "Semi Real",
    route: "render",
    promptPrefix: "semi realistic single-character illustration, one person only, balanced character composition, body language visible, realistic lighting, stylized beauty, consistent identity",
    searchCommands: ["/concept /search:realcartoon", "/concept /search:dreamshaper", "/concept /search:rev animated"],
    note: "Good bridge between realistic and illustrated outputs.",
  },
  {
    id: "fast_draft",
    label: "Fast Draft",
    route: "render",
    promptPrefix: "fast draft, clear composition, coherent character, low step preview",
    searchCommands: ["/concept /search:turbo", "/concept /search:lightning", "/concept /search:lcm"],
    note: "Use for quick composition checks before a final render.",
  },
];

export const PIRATE_UPSCALE_PRESETS: PirateUpscalePreset[] = [
  { id: "none", label: "No upscale", command: "", note: "Generate only." },
  { id: "highdef", label: "HighDef", command: "/highdef", note: "Reply to the result for a quick high-res fix." },
  { id: "facelift_photo", label: "Facelift Photo", command: "/facelift /photo", note: "Reply after HighDef for realistic portraits." },
  { id: "facelift_anime", label: "Facelift Anime", command: "/facelift /anime", note: "Reply after HighDef for anime/illustration." },
  { id: "upscale_pid", label: "PID Upscale", command: "/workflow /run:upscale-pid", note: "Photo-oriented final upscale used by several strong Any2Real histories." },
  { id: "upscale_remacri", label: "Remacri Upscale", command: "/workflow /run:upscale-remacri", note: "Clean enlargement pass that usually preserves the look better than creative restoration." },
  { id: "upscale_srpo", label: "SRPO Upscale", command: "/workflow /run:upscale-srpo", note: "Low-change upscale lane for keeping a good result close to the original." },
  { id: "supir", label: "SUPIR Workflow", command: "/workflow /run:upscale-supir", note: "Creative restoration/upscale when the workflow is available." },
  { id: "download", label: "Raw Download", command: "/download", note: "Reply to get the uncompressed file from Graydient." },
];

export const PIRATE_FRAMING_PROMPTS: Record<PirateFraming, string> = {
  "waist-up": "waist-up framing, upper body visible, one person only, not a face-only close-up",
  "cowboy-shot": "cowboy shot from head to mid-thigh, balanced body framing, one person only",
  "three-quarter": "three-quarter body framing, body language visible, one person only",
  "full-body": "full body, standing, looking at viewer, centered composition, head to toe, arms visible, hands visible, legs visible, feet visible, one person only",
  portrait: "portrait framing with shoulders visible, not extreme close-up",
};

export function styleById(id: string): PirateStylePreset {
  return PIRATE_STYLE_PRESETS.find((preset) => preset.id === id) || PIRATE_STYLE_PRESETS[0];
}
