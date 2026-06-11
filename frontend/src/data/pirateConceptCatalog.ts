export type PirateConceptCategory =
  | "sdxl"
  | "illustrious"
  | "animagine"
  | "noobai"
  | "pony"
  | "realistic"
  | "semi_real"
  | "flux"
  | "detailer"
  | "legacy";

export interface PirateConceptPreset {
  id: string;
  label: string;
  category: PirateConceptCategory;
  tokens: string[];
  note: string;
  source: "official-docs" | "telegram-search" | "working-user-command" | "mixed";
  /** Optional preview thumbnail (e.g. CivitAI sample) so the picker can show what the model looks like. */
  previewImageUrl?: string;
  /** Optional short blurb describing the model's look/strengths. */
  description?: string;
  /** V-prediction checkpoint (e.g. NoobAI v-pred). Forces plain Euler (not
   *  ancestral), NO Karras, and lower CFG — ancestral/Karras/high CFG push
   *  v-pred models into oversaturated, uncanny "haunted" output. */
  vpred?: boolean;
}

export interface PirateLoraPreset {
  id: string;
  label: string;
  tokens: string[];
  note: string;
  compatibleCategories?: PirateConceptCategory[];
}

export interface PirateRenderDefaults {
  sampler: string;
  steps: number;
  guidance: number;
  karras: boolean;
  nofix: boolean;
  clipskip?: number;
  vae?: string;
  scoreTags: boolean;
  note: string;
}

export interface PirateVaePreset {
  id: string;
  label: string;
  value?: string;
  note: string;
}

export const BRIGHT_SDXL_VAE = "GraydientPlatformAPI__bright-vae-xl";

export const PIRATE_VAE_PRESETS: PirateVaePreset[] = [
  {
    id: "auto",
    label: "Auto recommended",
    note: "Uses the selected model's recommended override when LillyCompanion knows one; otherwise leaves the baked/default VAE alone.",
  },
  {
    id: "none",
    label: "Model default / baked VAE",
    value: "",
    note: "Sends no /vae override.",
  },
  {
    id: "bright_sdxl",
    label: "Bright VAE (SDXL)",
    value: BRIGHT_SDXL_VAE,
    note: "Graydient SDXL runtime VAE override for stronger color, contrast, and saturation.",
  },
];

// Karras is only meaningful with these samplers on Pirate Diffusion (per the
// official samplers guide). With k_euler_a (ancestral) the /karras flag does
// NOTHING, so we never emit it there — it's just a junk flag in the command.
export const KARRAS_COMPATIBLE_SAMPLERS = ["dpm2m", "upms", "k_euler", "heun"];

export function renderDefaultsForConcept(preset: PirateConceptPreset): PirateRenderDefaults {
  const lowerTokens = preset.tokens.join(" ").toLowerCase();
  if (lowerTokens.includes("nova3dcg9")) {
    return {
      sampler: "k_euler_a",
      steps: 50,
      guidance: 2,
      karras: false, // Karras is a no-op with Euler A — the bot ignores it.
      nofix: true,
      clipskip: 2,
      vae: BRIGHT_SDXL_VAE,
      scoreTags: false,
      note: "Nova 3DCG 9: Euler A, 50 steps, CFG 2, NoFix, Clip Skip 2, Bright SDXL VAE. (Karras dropped: ignored with Euler A.)",
    };
  }
  if (lowerTokens.includes("nova3dcg-illus")) {
    return {
      sampler: "k_euler_a",
      steps: 40,
      guidance: 4,
      karras: false, // Karras is a no-op with Euler A — the bot ignores it.
      nofix: true,
      clipskip: 2,
      vae: BRIGHT_SDXL_VAE,
      scoreTags: true,
      note: "Nova 3DCG Illus: Euler A, 40 steps, CFG 4, NoFix, Clip Skip 2, Bright SDXL VAE. (Karras dropped: ignored with Euler A.)",
    };
  }
  if (lowerTokens.includes("photop0rn")) {
    return {
      sampler: "k_euler_a",
      steps: 40,
      guidance: 4,
      karras: false, // Karras is a no-op with Euler A — the bot ignores it.
      nofix: true,
      clipskip: 2,
      scoreTags: false,
      note: "PhotoP0rn: Euler A, 40 steps, CFG 4, NoFix, Clip Skip 2. (Karras dropped: ignored with Euler A.)",
    };
  }
  if (lowerTokens.includes("ponyrealism") || lowerTokens.includes("cyberrealpony")) {
    return {
      sampler: "dpm2m",
      steps: 30,
      guidance: lowerTokens.includes("cyberrealpony") ? 5 : 6,
      karras: true,
      nofix: false,
      clipskip: 2,
      scoreTags: true,
      note: "Photoreal Pony: DPM2M + Karras, 30 steps, CFG 5-6, Clip Skip 2, score tags on.",
    };
  }
  if (preset.vpred || lowerTokens.includes("vpred") || lowerTokens.includes("noobai135")) {
    return {
      sampler: "k_euler",
      steps: 30,
      guidance: 4,
      karras: false,
      nofix: true,
      clipskip: 2,
      scoreTags: false,
      note: "V-pred: plain Euler (NOT ancestral), NO Karras, CFG 4, Clip Skip 2, masterpiece/booru quality tags (score tags are Pony-only).",
    };
  }
  if (["wai-nsfw", "hassaku", "prefect"].some((marker) => lowerTokens.includes(marker))) {
    const ponyPrefect = lowerTokens.includes("prefect4") || lowerTokens.includes("prefect5");
    return {
      sampler: "k_euler_a",
      steps: 30,
      guidance: 6,
      karras: false,
      nofix: true,
      clipskip: 2,
      // score_9 prefills are a Pony convention; WAI/Hassaku are Illustrious and
      // take masterpiece/booru quality tags instead.
      scoreTags: ponyPrefect,
      note: ponyPrefect
        ? "Prefect Pony: Euler A, 30 steps, CFG 6, NoFix, Clip Skip 2, score tags on."
        : "Current Illustrious anime: Euler A, 30 steps, CFG 6, NoFix, Clip Skip 2, masterpiece quality tags (no score tags).",
    };
  }
  if (["realvis4light", "juggernaut11light", "boltning", "lightning", "dmd"].some((marker) => lowerTokens.includes(marker))) {
    return {
      sampler: "dpm2m",
      steps: 10,
      guidance: 2,
      karras: true,
      nofix: false,
      clipskip: preset.category === "sdxl" ? 2 : undefined,
      scoreTags: false,
      note: "Fast/light profile: DPM2M + Karras, 10 steps, CFG 2, refiner allowed.",
    };
  }
  if (["western-cartoon2", "nova-cartoon", "novacartoon"].some((marker) => lowerTokens.includes(marker))) {
    // Western Cartoon 2.0 (Event Horizon Cartoon) + Nova Cartoon: Illustrious
    // cartoon checkpoints; creators recommend Euler a, 20-30 steps, CFG 3-5.
    return {
      sampler: "k_euler_a",
      steps: 28,
      guidance: 4,
      karras: false,
      nofix: true,
      clipskip: 2,
      scoreTags: false,
      note: "Cartoon Illustrious (Western Cartoon 2.0 / Nova Cartoon): Euler A, 28 steps, CFG 4 (creator range 3-5), NoFix, Clip Skip 2, masterpiece quality tags (no score tags).",
    };
  }
  if (["illustrious", "noobai", "pony"].includes(preset.category)) {
    const isPony = preset.category === "pony";
    return {
      sampler: "k_euler_a",
      steps: 28,
      guidance: 5,
      karras: false,
      nofix: true,
      clipskip: 2,
      // score_9 prefills are Pony-specific; Illustrious/NoobAI take
      // masterpiece/booru quality tags instead (backend profile injects them).
      scoreTags: isPony,
      note: isPony
        ? "Euler ancestral, 28 steps, CFG 5, NoFix, Clip Skip 2, score tags on."
        : "Euler ancestral, 28 steps, CFG 5, NoFix, Clip Skip 2, masterpiece quality tags (no score tags).",
    };
  }
  if (["animagine", "legacy"].includes(preset.category)) {
    return {
      sampler: "k_euler_a",
      steps: 28,
      guidance: 5,
      karras: false,
      nofix: true,
      clipskip: 2,
      scoreTags: false,
      note: "Euler ancestral, 28 steps, CFG 5, NoFix, Clip Skip 2.",
    };
  }
  if (preset.category === "semi_real") {
    return {
      sampler: "dpm2m",
      steps: 30,
      guidance: 6,
      karras: true,
      nofix: false,
      scoreTags: false,
      note: "DPM2M + Karras, refiner on, 30 steps, CFG 6.",
    };
  }
  return {
    sampler: "dpm2m",
    steps: 30,
    // Photoreal SDXL looks most lifelike at CFG ~3-5; 6+ "deep-fries" skin/eyes.
    guidance: 4.5,
    karras: true,
    nofix: false,
    clipskip: preset.category === "sdxl" ? 2 : undefined,
    scoreTags: false,
    note: preset.category === "sdxl" ? "DPM2M + Karras, refiner on, 30 steps, CFG 4.5, Clip Skip 2." : "DPM2M + Karras, refiner on, 30 steps, CFG 4.5.",
  };
}

export const PIRATE_CONCEPT_PRESETS: PirateConceptPreset[] = [
  {
    id: "nova3dcg9",
    label: "Nova 3DCG 9",
    category: "semi_real",
    tokens: ["<nova3dcg9-xl>"],
    note: "Confirmed 2026-06 raw catalog base and known-good user prompt model. Best current default for toon-real / 3D character images.",
    source: "working-user-command",
    description: "Current best known LillyCompanion default: 3D/toon-real character images with strong color and detail. Uses Bright SDXL VAE by default.",
  },
  {
    id: "photop0rn3",
    label: "PhotoP0rn 3",
    category: "realistic",
    tokens: ["<photop0rn3-xl>"],
    note: "Confirmed 2026-06 raw catalog base. Current PhotoP0rn branch: Euler A recommended, 20-45 steps, CFG 3-9.",
    source: "telegram-search",
  },
  {
    id: "wai_illustrious_v12",
    label: "WAI-NSFW Illustrious 12",
    category: "illustrious",
    tokens: ["<wai-nsfw12-ill-xl>"],
    note: "Confirmed raw catalog token. Current WAI Illustrious branch; use concise booru tags, Euler A, 15-30 steps, CFG 5-7.",
    source: "telegram-search",
    description: "Current WAI Illustrious anime base with integrated VAE and strong high-coherence character output. Keep prompt/negative text short.",
  },
  {
    id: "prefect_pony_5",
    label: "Prefect Pony 5",
    category: "pony",
    tokens: ["<prefect5-xl>"],
    note: "Confirmed raw catalog token. Clean showcase-grade Pony anime checkpoint; Clip Skip 2 and score tags.",
    source: "telegram-search",
  },
  {
    id: "hassaku_ill12",
    label: "Hassaku Illustrious 1.2",
    category: "illustrious",
    tokens: ["<hassaku-ill12-xl>"],
    note: "Confirmed raw catalog token. Bright clean Illustrious anime route; Euler A, Clip Skip 2, concise booru tags.",
    source: "telegram-search",
  },
  {
    id: "prefect_ill2p",
    label: "Prefect Illustrious 2P",
    category: "illustrious",
    tokens: ["<prefect-ill2p-xl>"],
    note: "Confirmed raw catalog token. Prefect branch for Illustrious-style anime; Clip Skip 2, score tags, Euler A.",
    source: "telegram-search",
  },
  {
    id: "sdxl_base",
    label: "SDXL Base",
    category: "sdxl",
    tokens: ["<sdxl>"],
    note: "Clean base SDXL route. Use this when you want the least style lock and maximum prompt control.",
    source: "official-docs",
  },
  {
    id: "sdxl_inpaint",
    label: "SDXL Inpaint",
    category: "sdxl",
    tokens: ["<inpaint-sdxl>"],
    note: "Use for edit/remix style requests where preserving an existing image matters.",
    source: "telegram-search",
  },
  {
    id: "sdxl_pop_art",
    label: "SDXL Pop Art",
    category: "sdxl",
    tokens: ["<pop-art-style-sdxl-xl>"],
    note: "Graphic SDXL style option for bold poster-like images.",
    source: "telegram-search",
  },
  {
    id: "illustrious_guided",
    label: "Illustrious Guided",
    category: "illustrious",
    tokens: ["<illustrious-guided-xl>"],
    note: "Best first Illustrious pick from the live concept search; strong anime tag following.",
    source: "telegram-search",
  },
  {
    id: "wai_ani_nsfw7",
    label: "WAI-NSFW Illustrious 7",
    category: "illustrious",
    tokens: ["<wai-nsfw7-ill-xl>"],
    note: "Confirmed raw catalog token. Older WAI Illustrious fallback; use booru-style tags, Euler A, Clip Skip 2.",
    source: "telegram-search",
  },
  {
    id: "illustrious_jibmix",
    label: "JibMix Illustrious 2",
    category: "illustrious",
    tokens: ["<jibmix-ill2-xl>"],
    note: "Working-history Illustrious trigger for detailed anime/semi-real outputs.",
    source: "working-user-command",
  },
  {
    id: "illustrious_duelpony_animix",
    label: "DuelPony Animix",
    category: "illustrious",
    tokens: ["<duelpony-animix-xl>"],
    note: "Working-history anime/Pony hybrid. Use with score tags and low extra LoRA weights.",
    source: "working-user-command",
  },
  {
    id: "illustrious_copycat",
    label: "Copycat Illustrious",
    category: "illustrious",
    tokens: ["<copycat-illustrious-xl>"],
    note: "Illustrious variant for flexible modern anime output.",
    source: "telegram-search",
  },
  {
    id: "illustrious_ponymix",
    label: "Illustrious PonyMix 2",
    category: "illustrious",
    tokens: ["<illustrious-ponymix2-xl>"],
    note: "Hybrid Illustrious/Pony-style concept; useful when pure Illustrious is too flat.",
    source: "telegram-search",
  },
  {
    id: "illustrious_crystal",
    label: "Illustrious Crystal",
    category: "illustrious",
    tokens: ["<illustrious-crystal-xl>"],
    note: "Polished anime illustration flavor from the Illustrious search set.",
    source: "telegram-search",
  },
  {
    id: "illustrious_pencil",
    label: "Illustrious Pencil",
    category: "illustrious",
    tokens: ["<illustriouspencil-xl>"],
    note: "Softer sketch and illustration leaning Illustrious variant.",
    source: "telegram-search",
  },
  {
    id: "illustrious_cyber",
    label: "Cyber Illustrious",
    category: "illustrious",
    tokens: ["<cyberillustrious-xl>"],
    note: "WAI-NSFW-Illustrious merged with NoobAI Epsilon-pred 1.1. Richer style range while staying explicit-capable. Booru tags, Euler A.",
    source: "telegram-search",
    description: "WAI-NSFW-Illustrious base merged with NoobAI Epsilon-pred v1.1. Richer style range and composition while staying explicit-capable.",
  },
  {
    id: "animagine_current",
    label: "Animagine 4",
    category: "animagine",
    tokens: ["<animagine4-xl>"],
    note: "Polished anime SDXL retrained on 8.4M images. Clean linework, strong character knowledge; NSFW via explicit rating tag. Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/44382db0-b992-4058-b8b1-369a58cc2604/original=true/57571454.jpeg",
    description: "Polished anime SDXL retrained on 8.4M images. Clean linework, accurate proportions, strong character knowledge. NSFW via explicit rating tag.",
  },
  {
    id: "animagine_aesthetic",
    label: "Aesthetic Animagine",
    category: "animagine",
    tokens: ["<aesthetic-animagine-xl>"],
    note: "Animagine variant for prettier, polished character images.",
    source: "telegram-search",
  },
  {
    id: "animagine_bolero",
    label: "BoleroMix Animagine 4",
    category: "animagine",
    tokens: ["<boleromix2-animagine4-xl>"],
    note: "Animagine 4 mix for richer illustration style.",
    source: "telegram-search",
  },
  {
    id: "animagine31",
    label: "Animagine 3.1",
    category: "animagine",
    tokens: ["<animagine31-xl>"],
    note: "Older but reliable Animagine 3.1 fallback.",
    source: "telegram-search",
  },
  {
    id: "animagine3",
    label: "Animagine 3",
    category: "animagine",
    tokens: ["<animagine3-xl>"],
    note: "Legacy Animagine 3 fallback.",
    source: "telegram-search",
  },
  {
    id: "noobai_current",
    label: "NoobAI 1.35 v3",
    category: "noobai",
    tokens: ["<noobai135v3-xl>"],
    vpred: true,
    note: "V-prediction NoobAI: richer color/contrast, vibrant lighting vs eps. Uncensored anime. MUST avoid Karras; plain Euler (not ancestral), CFG ~4.",
    source: "telegram-search",
    description: "V-prediction NoobAI: richer color/contrast, vibrant lighting vs eps. Uncensored anime. MUST avoid Karras; plain Euler (not ancestral), lower CFG ~4.",
  },
  {
    id: "noobai_coco_5",
    label: "Coco NoobAI",
    category: "noobai",
    tokens: ["<coco-noobai-xl>"],
    note: "Confirmed raw catalog token. Fresh NoobAI branch; good first alternate when NoobAI 1.35 v3 gets oversaturated.",
    source: "telegram-search",
  },
  {
    id: "noobai_adastra_eps11",
    label: "Adastra NoobAI EPS 1.1",
    category: "noobai",
    tokens: ["<adastra-noobai-eps11-xl>"],
    note: "Confirmed 2026-05 Telegram search base. Epsilon NoobAI 1.1 family; Euler A lane, not the v-pred Euler-only lane.",
    source: "telegram-search",
  },
  {
    id: "noobai_duc_cine",
    label: "DUC NoobAI Cine",
    category: "noobai",
    tokens: ["<duc-noobai-cine-xl>"],
    note: "Confirmed 2026-05 Telegram search base for more cinematic NoobAI anime outputs.",
    source: "telegram-search",
  },
  {
    id: "noobai_yomama_25d",
    label: "Yomama NoobAI 2.5D",
    category: "noobai",
    tokens: ["<yomama-noobai25d-xl>"],
    note: "Working-history NoobAI/2.5D trigger. Good for tag-first anime drafts.",
    source: "working-user-command",
  },
  {
    id: "noobai_xl",
    label: "NoobAI XL",
    category: "noobai",
    tokens: ["<noobai-xl>"],
    note: "Base NoobAI XL trigger from the search set.",
    source: "telegram-search",
  },
  {
    id: "noobai_epsilon",
    label: "NoobAI Epsilon Pred",
    category: "noobai",
    tokens: ["<noobai-epsilonpred1-xl>"],
    note: "Anime base on full Danbooru + e621. Strong uncensored booru-tag knowledge, broad coverage. Epsilon = standard SDXL sampling, Euler A.",
    source: "telegram-search",
    description: "Anime/illustration base trained on full Danbooru + e621. Strong uncensored booru-tag knowledge; broad character/concept coverage.",
  },
  {
    id: "noobai_mistoon",
    label: "MisToonAnime NoobAI",
    category: "noobai",
    tokens: ["<mistoonanime-noobai-xl>"],
    note: "NoobAI toon/anime mix for stylized outputs.",
    source: "telegram-search",
  },
  {
    id: "noobai_3d",
    label: "3D Style NoobAI",
    category: "noobai",
    tokens: ["<3d-style-for-noobai-xl>"],
    note: "NoobAI 3D-leaning style concept. NOTE (2026-06-10, /concept /recent): the platform lists this as an SDXL LORA, not a base — stack it on a NoobAI base (e.g. <noobai-epsilonpred1-xl>) rather than using it alone.",
    source: "telegram-search",
  },
  {
    id: "noobai_styles",
    label: "SomeStyles NoobAI",
    category: "noobai",
    tokens: ["<somestyles-noobai-xl>"],
    note: "NoobAI style mixer from the live concept search.",
    source: "telegram-search",
  },
  {
    id: "noobai_detailer",
    label: "NoobAI Detailer",
    category: "noobai",
    tokens: ["<noobai-detailer-xl>"],
    note: "Fresh Telegram concept-search trigger for sharpening NoobAI outputs without switching the base style.",
    source: "telegram-search",
  },
  {
    id: "noobai_kyouan",
    label: "Kyouan NoobAI",
    category: "noobai",
    tokens: ["<noobai-kyouan-xl>"],
    note: "Fresh NoobAI style variant from the 2026-05-29 Telegram search.",
    source: "telegram-search",
  },
  {
    id: "noobai_collection",
    label: "NoobAI Collection",
    category: "noobai",
    tokens: ["<noobai-collection-xl>"],
    note: "Broad NoobAI collection trigger surfaced by live Telegram search.",
    source: "telegram-search",
  },
  {
    id: "ponyrealism23ultra",
    label: "PonyRealism 23 Ultra",
    category: "pony",
    tokens: ["<ponyrealism23ultra-xl>"],
    note: "Photoreal Pony merge: natural skin, balanced lighting, strong darks. Best Pony for adult photo-style. score_9 + Danbooru, Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/9bf417f4-6b5f-4453-9e6f-18861f08aa0e/width=768/image.jpeg",
    description: "Photoreal Pony merge: natural skin, balanced lighting, strong darks. Best Pony for adult photo-style. score_9 + Danbooru, Euler A.",
  },
  {
    id: "ponyrealism22",
    label: "PonyRealism 22",
    category: "pony",
    tokens: ["<ponyrealism22-xl>"],
    note: "PonyRealism fallback from the Telegram concept search.",
    source: "telegram-search",
  },
  {
    id: "pony_realism_enhancer2",
    label: "Pony Realism Enhancer 2",
    category: "pony",
    tokens: ["<pony-realism-enhancer2-xl>"],
    note: "Helper-style Pony realism trigger; pair with a clean character prompt.",
    source: "telegram-search",
  },
  {
    id: "realvis",
    label: "RealVis 5",
    category: "realistic",
    tokens: ["<realvis5-xl>"],
    note: "Realistic Vision 5 SDXL trigger from Graydient docs; best photoreal starting point when available.",
    source: "official-docs",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/aeba5afe-8bde-41d2-9150-8eea2eeda9a4/width=450,optimized=true/aeba5afe-8bde-41d2-9150-8eea2eeda9a4.jpeg",
    description: "Top photoreal SDXL: lifelike skin, accurate faces/anatomy, strong lighting. Best all-round realistic base; SFW+NSFW capable.",
  },
  {
    id: "photop0rn",
    label: "PhotoP0rn",
    category: "realistic",
    tokens: ["<photop0rn-xl>"],
    note: "Confirmed 2026-06 Telegram search base from working histories. Strong adult SDXL route; Euler A + Karras usually works better than high-CFG DPM.",
    source: "telegram-search",
  },
  {
    id: "realvis51",
    label: "RealVis 5.1",
    category: "realistic",
    tokens: ["<realvis51>"],
    note: "RealVis 5.1 trigger surfaced by the live Telegram concept search.",
    source: "telegram-search",
  },
  {
    id: "realvis4light",
    label: "RealVis 4 Light",
    category: "realistic",
    tokens: ["<realvis4light-xl>"],
    note: "Working-history lightweight realistic trigger. Useful for fast realistic drafts and low guidance remix passes.",
    source: "working-user-command",
  },
  {
    id: "realvis5light",
    label: "RealVis 5 Light",
    category: "realistic",
    tokens: ["<realvis5light-xl>"],
    note: "Confirmed Telegram search trigger. Faster RealVis 5 branch; app applies the low-step light profile.",
    source: "telegram-search",
  },
  {
    id: "juggernaut11light",
    label: "Juggernaut 11 Light",
    category: "realistic",
    tokens: ["<juggernaut11light-xl>"],
    note: "Working-history realistic light trigger for quick, low-guidance variation passes.",
    source: "working-user-command",
  },
  {
    id: "juggernaut_ragnarok",
    label: "Juggernaut XIII Ragnarok",
    category: "realistic",
    tokens: ["<juggernaut-ragnarok-xl>"],
    note: "Gold-standard photoreal SDXL (final XIII release). Cinematic lighting, rich skin/fabric/environment detail.",
    source: "telegram-search",
    previewImageUrl: "https://diffus-public-us-west-2.s3.amazonaws.com/images/gallery/93284248.webp",
    description: "Gold-standard photoreal SDXL. Cinematic lighting, rich skin/fabric/environment detail, clean anatomy. Final SDXL release in the series.",
  },
  {
    id: "juggernaut_cinema2",
    label: "Juggernaut Cinema 2",
    category: "realistic",
    tokens: ["<juggernaut-cinema2-xl>"],
    note: "Cinematic Juggernaut variant from the Telegram search set.",
    source: "telegram-search",
  },
  {
    id: "juggernaut9light",
    label: "Juggernaut 9 Light",
    category: "realistic",
    tokens: ["<juggernaut9light-xl>"],
    note: "Fast Juggernaut light fallback from the live search set.",
    source: "telegram-search",
  },
  {
    id: "realvis4",
    label: "RealVis 4",
    category: "realistic",
    tokens: ["<realvis4-xl>"],
    note: "Older Realistic Vision SDXL trigger from Graydient docs.",
    source: "official-docs",
  },
  {
    id: "epicrealism",
    label: "EpicRealism 9",
    category: "realistic",
    tokens: ["<epicrealism9-xl>"],
    note: "Newest EpicRealism SDXL trigger found by live search.",
    source: "telegram-search",
  },
  {
    id: "epicrealism_vxv",
    label: "EpicRealism VXV",
    category: "realistic",
    tokens: ["<epicrealism-vxv-xl>"],
    note: "Recent EpicRealism variant from the Telegram search set.",
    source: "telegram-search",
  },
  {
    id: "epicrealism8",
    label: "EpicRealism 8",
    category: "realistic",
    tokens: ["<epicrealism8-xl>"],
    note: "Recent EpicRealism fallback from the same search family.",
    source: "telegram-search",
  },
  {
    id: "epicrealism_light",
    label: "EpicRealism Light",
    category: "realistic",
    tokens: ["<epicrealism-light-xl>"],
    note: "Faster/lighter EpicRealism option for draft-like photoreal work.",
    source: "telegram-search",
  },
  {
    id: "cyberrealistic",
    label: "CyberRealistic 8 Redux",
    category: "realistic",
    tokens: ["<cyberrealistic8redux-xl>"],
    note: "Latest CyberRealistic-style trigger found by live search.",
    source: "telegram-search",
  },
  {
    id: "cyberreal1p1",
    label: "CyberReal 1.1",
    category: "realistic",
    tokens: ["<cyberreal1p1-xl>"],
    note: "CyberRealistic-family trigger from the latest Telegram search pass.",
    source: "telegram-search",
  },
  {
    id: "cyberreal2",
    label: "CyberReal 2",
    category: "realistic",
    tokens: ["<cyberreal2-xl>"],
    note: "Older CyberRealistic fallback.",
    source: "telegram-search",
  },
  {
    id: "cyberreal_positive",
    label: "CyberRealistic Positive Helper",
    category: "detailer",
    tokens: ["<pos-cyberrealistic-xl>"],
    note: "Positive helper token for CyberRealistic-style renders.",
    source: "telegram-search",
  },
  {
    id: "nova3dcg_illus",
    label: "Nova 3DCG Illus",
    category: "semi_real",
    tokens: ["<nova3dcg-illus-xl>"],
    note: "Confirmed 2026-06 Telegram search base. More illustrated companion to Nova 3DCG 9.",
    source: "telegram-search",
  },
  {
    id: "nova_unreal2",
    label: "Nova Unreal 2",
    category: "semi_real",
    tokens: ["<nova-unreal2-xl>"],
    note: "Confirmed 2026-06 Telegram search base. Semi-real cinematic/Unreal-like character route.",
    source: "telegram-search",
  },
  {
    id: "nova_unreal",
    label: "Nova Unreal",
    category: "semi_real",
    tokens: ["<nova-unreal-xl>"],
    note: "Confirmed 2026-06 Telegram search base and seen in working histories as a semi-real detail/style route.",
    source: "telegram-search",
  },
  {
    id: "realcartoon",
    label: "RealCartoon Real 8",
    category: "semi_real",
    tokens: ["<realcartoon-real8>"],
    note: "Semi-real SDXL-style route from the live DreamShaper/RealCartoon search.",
    source: "telegram-search",
  },
  {
    id: "realcartoon3d",
    label: "RealCartoon 3D 11",
    category: "semi_real",
    tokens: ["<realcartoon3d-11>"],
    note: "3D semi-real character look.",
    source: "telegram-search",
  },
  {
    id: "realcartoonpony",
    label: "RealCartoon Pony",
    category: "semi_real",
    tokens: ["<realcartoonpony-xl>"],
    note: "Semi-real/anime bridge, useful when realistic routes feel too photographic.",
    source: "telegram-search",
  },
  {
    id: "detailer_photo",
    label: "Photo Detailers",
    category: "detailer",
    tokens: ["<hyperrealistic-detail-xl>", "<detail-enhancer>", "<extreme-detail-xl>", "<skin-hair-detail>", "<hair-detailer>"],
    note: "Detail helpers for final polish.",
    source: "telegram-search",
  },
  {
    id: "lightning_xl",
    label: "Lightning XL",
    category: "detailer",
    tokens: ["<lightning-xl>"],
    note: "Fast/light helper from Telegram search. The app applies the low-step light profile.",
    source: "telegram-search",
  },
  {
    id: "lightning_xl_8step",
    label: "Lightning XL 8-Step",
    category: "detailer",
    tokens: ["<lightning-xl-8step>"],
    note: "Fast 8-step Lightning helper from Telegram search.",
    source: "telegram-search",
  },
  {
    id: "zimage_perform",
    label: "Z-Image Perform",
    category: "detailer",
    tokens: ["<zimage-perform-zit>"],
    note: "Z-Image related helper trigger from Telegram search. Use with non-workflow renders only.",
    source: "telegram-search",
  },
  {
    id: "diving5plus_helper",
    label: "Diving5Plus Helper",
    category: "detailer",
    tokens: ["<diving5plus-xl>"],
    note: "Working-history helper concept. Keep weight implicit or low and pair with a clear base route.",
    source: "working-user-command",
  },
  {
    id: "anime_quality_helpers",
    label: "Anime Quality Helpers",
    category: "detailer",
    tokens: ["<masterpiece>", "<zuki-bestanime-xl>", "<beautiful-anime-xl>"],
    note: "General anime quality helpers found from the live concept search. Use sparingly with a base concept.",
    source: "telegram-search",
  },
  {
    id: "anything_legacy",
    label: "Anything XL",
    category: "legacy",
    tokens: ["<anything-xl>"],
    note: "Older but useful anime fallback family.",
    source: "telegram-search",
  },
  {
    id: "anything_av45",
    label: "Anything V4.5",
    category: "legacy",
    tokens: ["<av45>"],
    note: "Legacy Anything V4.5 style trigger.",
    source: "telegram-search",
  },
  {
    id: "anything_av3",
    label: "Anything V3",
    category: "legacy",
    tokens: ["<av3>"],
    note: "Older legacy anime fallback.",
    source: "telegram-search",
  },
  // --- Researched 2026-05 NSFW-capable catalog expansion (previews + blurbs) ---
  // Realistic SDXL
  {
    id: "lustify_v8",
    label: "Lustify v7 (SDXL)",
    category: "realistic",
    tokens: ["<lustify7-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:lustify). Newest hosted Lustify is v7 — no V8 Apex token exists yet (search:lustify8 returns nothing). Confirmed alternates: <lustify6-olt-xl>, <lustify5-endgame-xl>, <lustify4dmd-xl> (fast).",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/fc5a9be1-471f-4e5e-b84e-488a671bdaee/width=768/image.jpeg",
    description: "Top NSFW photoreal SDXL. Explicit adult scenes, lifelike skin and lighting. Understands natural language + danbooru.",
  },
  {
    id: "bigasp_v2",
    label: "bigASP v2.0",
    category: "realistic",
    tokens: ["<bigasp2-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:bigasp). Amateur/realistic NSFW photo aesthetic (6.7M photos). Natural language + booru + quality-score tags. Alternate: <bigasp-xl> (v1), <bigasp2lustify-xl> (merge with Lustify).",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/88c910ee-0c3b-4593-9b58-5b80bcdb1699/width=768/36427260.jpeg",
    description: "Amateur/realistic NSFW photo aesthetic, trained on 6.7M photos. Natural language + booru + quality-score tags. Use stable v2.0.",
  },
  {
    id: "biglust_v16",
    label: "Big Lust v1.7",
    category: "realistic",
    tokens: ["<biglust17-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:biglust). bigASP + Lustify merge: realism with cleaner aesthetics. Natural-language NSFW photoreal. Alternates: <biglust16-xl>, <biglust15-xl>, <reallybiglust97-xl>; also exists as a LoRA <biglust-lora-xl>.",
    source: "telegram-search",
    description: "bigASP + Lustify merge: bigASP realism with cleaner aesthetics. Natural-language NSFW photoreal, great all-round adult companion looks.",
  },
  {
    id: "epicrealism_xl_purefix",
    label: "epiCRealism XL",
    category: "realistic",
    tokens: ["<epicrealism-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:epicrealism). No 'Pure_fix' token exists; <epicrealism-xl> is the live unversioned epiCRealism XL base. Confirmed alternates: <epicrealismvx-finalkiss-xl>, <epicrealism-lastfame-xl>, <epicrealism5-ultimate-xl>, <epicrealism-zeus-xl>. Prefers few/no negatives.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/c3e2609d-4fd2-4c09-923f-cb65ca409a5c/original=true/6168253.jpeg",
    description: "Photoreal SDXL with deep texture, expressive faces, natural lighting. Latest 'Pure_fix' build. NSFW; prefers few/no negatives.",
  },
  {
    id: "cyberrealistic_xl_v10",
    label: "CyberRealistic XL 5.7",
    category: "realistic",
    tokens: ["<cyberreal57-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:cyberreal). v10 is NOT hosted; newest live CyberRealistic XL is 5.7. Confirmed alternates: <cyberreal2-xl>, <cyberreal1p1-xl>. Photoreal SDXL by Cyberdelia; great full-body and unusual compositions.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/359a26eb-b7ce-468c-af34-b6f6668eed13/width=450,optimized=true/359a26eb-b7ce-468c-af34-b6f6668eed13.jpeg",
    description: "Photoreal SDXL by Cyberdelia. Handles complex scenes, unusual compositions and full-body shots well. v10 has notably stronger NSFW.",
  },
  {
    id: "realvis5_lightning",
    label: "RealVis 5 Lightning",
    category: "realistic",
    tokens: [],
    note: "Still unverified 2026-06-10: /concept /search:realvis shows no Lightning build. Use the tokened RealVis 5 Light preset (<realvis5light-xl>) for the fast lane; full version is <realvis5-xl>. CFG 1-2.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/aeba5afe-8bde-41d2-9150-8eea2eeda9a4/width=450,optimized=true/aeba5afe-8bde-41d2-9150-8eea2eeda9a4.jpeg",
    description: "Speed variant of RealVis V5: same photoreal look in 4-6 steps at CFG 1-2. DPM++ SDE / LCM, Karras. Fast NSFW-capable realism.",
  },
  {
    id: "boltning_xl",
    label: "Boltning Lightning Hyper",
    category: "realistic",
    tokens: ["<boltning-xl>"],
    note: "Realistic SDXL Lightning/Hyper merge; detailed anatomy in ~10 steps. App applies the fast/light profile (Euler a / LCM, CFG ~1-1.5).",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/bc920822-78cb-432d-8e65-45d29081bd74/width=525/bc920822-78cb-432d-8e65-45d29081bd74.jpeg",
    description: "Realistic SDXL Lightning/Hyper merge; detailed anatomy, strong prompt adherence in ~10 steps. Euler a / LCM only, CFG ~1-1.5.",
  },
  // Semi-real / 2.5D
  {
    id: "realcartoon_xl_v7",
    label: "RealCartoon-XL 6",
    category: "semi_real",
    tokens: ["<realcartoon6-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:realcartoon). V7 is not hosted; newest live XL build is <realcartoon6-xl>. Newer non-XL branches confirmed: <realcartoon-real12>, <realcartoon3d-17>, <realcartoon17>. Needs explicit prompting for NSFW.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/01979be9-b3af-4e94-96d8-b1f7526b3b47/original=true/22187803.jpeg",
    description: "SDXL semi-real/2.5D: clean cartoon-leaning realism, natural-language prompts. Uncensored but mild; needs explicit prompting for NSFW.",
  },
  {
    id: "realcartoon_pony_v3",
    label: "RealCartoon-Pony 2.8D",
    category: "semi_real",
    tokens: ["<realcartoonpony28d-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:realcartoon). V3 is not hosted; the live branches are <realcartoonpony28d-xl> (2.8D) and <realcartoonpony-xl>. Semi-real Pony merge; app routes it through the semi-real DPM2M lane.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/70639590-5383-4b5a-93aa-c4bf1d72143c/original=true/55620041.jpeg",
    description: "Semi-real / 2.5D Pony merge: painterly-but-grounded characters, strong anatomy. Best all-round NSFW pick in this family. score_9 + Euler A.",
  },
  {
    id: "mergestein_25d",
    label: "Mergestein Reborn",
    category: "semi_real",
    tokens: ["<mergestein-reborn-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:mergestein). 'Reborn' is the semi-realistic-lighting remerge (Civitai); confirmed alternates: <mergestein-animuplus-xl> (2D anime), <mergestein-uncannyr2-xl>. Booru tags, Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/30d5ec80-1eb9-4416-8355-1a9e157b6e3c/original=true/126056805.jpeg",
    description: "Illustrious-based 3D/2.5D anime-realism merge; glossy semi-real characters, booru tags, NSFW-capable. Euler A, clip skip 2.",
  },
  // Pony
  {
    id: "pony_v6_xl",
    label: "Pony Diffusion V6 XL",
    category: "pony",
    tokens: ["<pony>"],
    note: "Foundational SDXL fine-tune; strongest NSFW pose cohesion. Prefix score_9..score_4_up; clip skip 2 mandatory, Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/4790674c-e16d-4dc7-b384-af4381fcfa3f/original=true/5706937.jpeg",
    description: "Foundational SDXL fine-tune; stylized anime/furry, strongest NSFW pose cohesion. Prefix score_9..score_4_up; clip skip 2, Euler A.",
  },
  {
    id: "cyberrealistic_pony_v18",
    label: "CyberRealistic Pony v18",
    category: "pony",
    tokens: ["<cyberrealpony18-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:cyberrealistic). Cinematic photoreal Pony: detailed skin, moody light. score_9 + DPM2M Karras, CFG 5. Confirmed alternates: <cyberrealpony13-xl>, <cyberrealpony8-xl>; helper inversion <neg-cyberrealistic-pony-xl>.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/6f02f31f-0de1-4d12-8e99-fe83f036e7ff/original=true/128392606.jpeg",
    description: "Cinematic photoreal Pony: detailed skin, moody light, adult-capable. score_9 + DPM++ 2M Karras, CFG 5, clip skip 2.",
  },
  {
    id: "prefect_pony_v6",
    label: "Prefect Pony 4",
    category: "pony",
    tokens: ["<prefect4-xl>"],
    note: "Confirmed raw catalog token. Older Prefect Pony fallback; score tags, Euler A or DPM2M, Clip Skip 2.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/4b414f64-bd8a-4398-8a99-11186dae78d9/original=true/94281632.jpeg",
    description: "Showcase-grade 2D anime Pony checkpoint. Crisp edges and controlled illustrative surface. score_9/score_8_up tags, Clip Skip 2.",
  },
  // Illustrious
  {
    id: "wai_illustrious_v17",
    label: "WAI-NSFW-Illustrious v15",
    category: "illustrious",
    tokens: ["<wai-nsfw15-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:wai-nsfw). v17 is not hosted; newest live WAI build is <wai-nsfw15-xl> (also <wai-nsfw14-xl>, <wai-nsfw12-ill-xl>). Most popular adult-strong anime Illustrious finetune. Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/bf704a4b-9e7c-4651-9387-91f121b24ef3/original=true/128374653.jpeg",
    description: "Most popular adult-strong anime Illustrious finetune. Polished, high-coherence NSFW; integrated VAE. v17 hires-fix auto-corrects hands/feet.",
  },
  {
    id: "hassaku_illustrious_v3",
    label: "Hassaku XL Illustrious 3.4",
    category: "illustrious",
    tokens: ["<hassaku3p4-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:hassaku). Newest live 3.x build is <hassaku3p4-xl>; confirmed alternates <hassaku3p3-xl>, <hassaku31-xl>. Bright, clean anime Illustrious finetune, NSFW-strong. Booru tags, Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://huggingface.co/LyliaEngine/hassakuXLIllustrious_v22/resolve/main/images/00840-3560508207.png",
    description: "Bright, clean anime Illustrious finetune, very popular and NSFW-strong (bundles WAI-NSFW). v3 broadens character coverage. Booru tags, Euler A.",
  },
  {
    id: "illustrious_xl_20",
    label: "Illustrious XL 2.0",
    category: "illustrious",
    tokens: ["<illustrious2-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:illustrious2). Official OnomaAI anime base: clean lines, sharp detail to 1536px. Danbooru + 4-tier rating tags.",
    source: "telegram-search",
    description: "Official OnomaAI anime/illustration base. Clean lines, sharp detail to 1536px. Danbooru tags + 4-tier rating tags. Euler A.",
  },
  // NoobAI
  {
    id: "noobai_eps_11",
    label: "NoobAI EPS 1.1",
    category: "noobai",
    tokens: ["<noobai-epsilon1p1-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:noobai). Refined epsilon build over 1.0 (better anatomy/composition). Euler A, no Karras, clip skip 2.",
    source: "telegram-search",
    description: "Refined epsilon build over 1.0 (better anatomy/composition). Uncensored Danbooru+e621 anime base. Euler A, no Karras, clip skip 2.",
  },
  // One Obsession family (Civitai 1318945 + branches) — very current Illustrious/NoobAI
  // NSFW line. Tokens live-verified 2026-06-10 via /concept /search:oneobsession:
  // numbered line 9..19 + bold20, NoobAI builds (noob15/16noob), Mature EPS line
  // (mature3/mature4/mature7eps), plus <oneobsession-ikarus-xl>.
  {
    id: "one_obsession",
    label: "One Obsession 19 (Illustrious)",
    category: "illustrious",
    tokens: ["<oneobsession19-xl>"],
    note: "Live-verified 2026-06-10. v19 'Atypical' (brighter 2D/3D balance) is the newest numbered live build; confirmed alternates <oneobsession-bold20-xl> (v20 Bold), <oneobsession18-xl>, <oneobsession17red-xl>. Booru tags, Euler A, CFG 3-6, clip skip 2.",
    source: "telegram-search",
    description: "Polished, explicit-capable Illustrious/NoobAI anime line with many versioned releases. Booru tags + rating tags, Euler A, clip skip 2.",
  },
  {
    id: "one_obsession_vpred",
    label: "One Obsession Mature (EPS)",
    category: "illustrious",
    tokens: ["<oneobsession-mature7eps-xl>"],
    note: "Live-verified 2026-06-10. CORRECTION: the hosted Mature line (<oneobsession-mature7eps-xl>, <oneobsession-mature4-xl>, <oneobsession-mature3-xl>) is EPS Illustrious per Civitai 1368727 — NOT v-pred. The old noob-vpred builds (v2/v3) have no live token, so the v-pred lane no longer applies here.",
    source: "telegram-search",
    description: "Mature NSFW branch of One Obsession (epsilon Illustrious). Booru tags, Euler A, clip skip 2 — standard anime lane, not the v-pred lane.",
  },
  {
    id: "one_obsession_25d",
    label: "One Obsession 18 (semi-real)",
    category: "illustrious",
    tokens: ["<oneobsession18-xl>"],
    note: "Live-verified 2026-06-10. The 2.3D v12/13 builds are not hosted; v18 is the live semi-real branch (enhanced hands/feet, softer look per Civitai 1318945). Booru tags, Euler A, clip skip 2.",
    source: "telegram-search",
    description: "Semi-real branch of One Obsession: glossy anime-to-photoreal bridge. Booru tags, Euler A, clip skip 2.",
  },
  // Flux
  {
    id: "fluxed_up_v11",
    label: "Fluxed Up (Flux)",
    category: "flux",
    tokens: ["<fluxedup5-flux>"],
    note: "Live-verified 2026-06-10 (/concept /search:fluxed). Hosted builds are <fluxedup5-flux> and <fluxedup24-flux> (Civitai's newest 11.1 is not hosted). Flux.1 dev checkpoint biased to photoreal nude female subjects. Natural-language, no score/booru tags.",
    source: "telegram-search",
    description: "Flux.1 dev checkpoint heavily biased to photoreal nude female subjects. Best uncensored Flux base; natural-language prompts, no score/booru tags.",
  },
  {
    id: "pony_v7_base",
    label: "Pony Diffusion V7 base",
    category: "flux",
    tokens: [],
    note: "Still unverified 2026-06-10: /concept /search:pony7 only finds the <duc-pony7-xl> merge — the official AuraFlow V7 base has no live token. New AuraFlow-based gen (NOT SDXL; no clip skip/karras). Natural-language; NSFW but prompting inconsistent.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/7b6b238a-bd6d-42e2-8ae3-95683e573fc6/original=true/104586467.jpeg",
    description: "New AuraFlow-based gen (NOT SDXL; no clip skip/karras). Natural-language, better spatial/multi-char + backgrounds. NSFW but prompting inconsistent.",
  },
  // --- 2026-06-10 live concept-search additions (scripts/pirate_concept_search.py) ---
  {
    id: "realvis6",
    label: "RealVis 6",
    category: "realistic",
    tokens: ["<realvis6>"],
    note: "Live-verified 2026-06-10 (/concept /search:realvis). Newest RealVis line; Pirate's own AI-influencer tutorial pairs <realvis6> with character LoRAs at 0.24-0.5, #boost, /adetailer, guidance 7-8.",
    source: "telegram-search",
    description: "Newest RealVis photoreal base hosted on Pirate. Lifelike skin and lighting; the platform's documented pick for consistent-character photo work.",
  },
  {
    id: "wai_real10",
    label: "WAI Real 10",
    category: "realistic",
    tokens: ["<wai-real10-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:wai). WAI's realistic line (REALMIX v10) — photoreal SDXL from the WAI family, NSFW-capable.",
    source: "telegram-search",
    description: "WAI's photoreal SDXL branch (v10). Realistic skin and lighting with the WAI family's strong subject coherence.",
  },
  {
    id: "bigasp2lustify",
    label: "bigASP2 x Lustify merge",
    category: "realistic",
    tokens: ["<bigasp2lustify-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:bigasp). Platform-hosted merge of bigASP v2 and Lustify: amateur-photo realism plus Lustify's cleaner aesthetics.",
    source: "telegram-search",
    description: "bigASP v2 + Lustify merge base: amateur NSFW photo realism with cleaner aesthetics. Natural-language photoreal.",
  },
  {
    id: "partist_realwestern",
    label: "P-Artist RealWestern",
    category: "realistic",
    tokens: ["<partist-realwestern>"],
    note: "Live-verified 2026-06-10 (/concept /search:western). The only photoreal western-themed BASE on the platform. (The 'Country Western 2.0' hunt resolved to the cartoon model <western-cartoon2-xl> — see western_cartoon2.) Family unconfirmed (token has no -xl suffix); keep LoRAs off it.",
    source: "telegram-search",
    description: "Photoreal western/Americana base. Frontier towns, denim, dust and warm natural light.",
  },
  {
    id: "western_cartoon2",
    label: "Western Cartoon 2.0",
    category: "illustrious",
    tokens: ["<western-cartoon2-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:western cartoon; /concept /recent maps it to civitai 2331368). MYSTERY SOLVED: the hunted model was 'WESTERN CARTOON 2.0' (not 'Country Western') — Civitai 'Event Horizon Cartoon — Western Cartoon v2.0' by ElectricDreams, an Illustrious checkpoint (the EH-heart red-hood-girl-with-cat poster). Creator settings: Euler a, 20-30 steps, CFG 3-5, clip skip 1-2. Companion LoRA <western-cartoon-xl> also live.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/3a482492-f019-4f94-b542-3cc7e0e3cc1a/anim=false,width=450,optimized=true/c5a5ae4b-2239-4b30-856a-9e4bb473266c.jpeg",
    description: "Modern western-animation cartoon style on Illustrious: expressive characters, bold clean shading, vibrant cinematic color. 'Next level cartoon style.'",
  },
  {
    id: "nova_cartoon6",
    label: "Nova Cartoon XL 6",
    category: "illustrious",
    tokens: ["<nova-cartoon6-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:nova cartoon). Nova Cartoon XL (Civitai 1570391, Illustrious) — best live sibling to Western Cartoon 2.0. Older builds <novacartoon3-xl>, <novacartoon-xl> also hosted. Euler A, CFG 4-6, clip skip 2.",
    source: "telegram-search",
    description: "TV-cartoon / western-animation style from the Nova (martineux) Illustrious family. Bold lines and flat vivid color; booru tags.",
  },
  {
    id: "zavychroma10",
    label: "ZavyChroma 10",
    category: "sdxl",
    tokens: ["<zavychroma10-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:chroma). Artistic-realism SDXL base; versions 6-10 hosted. Note: the actual Chroma (flux-family) base has NO live token — only -chroma suffixed LoRAs.",
    source: "telegram-search",
    description: "ZavyChroma v10: artistic-realism SDXL with rich color and cinematic polish.",
  },
  {
    id: "qwen_base",
    label: "Qwen-Image",
    category: "flux",
    tokens: ["<qwen>"],
    note: "Live-verified 2026-06-10 (/concept /search:qwen). Natural-language family (no score/booru tags, no clipskip/karras). Pair only with -qwen suffixed LoRAs; <qwen-edit> instruct concept also live.",
    source: "telegram-search",
    description: "Qwen-Image base: natural-language prompting with strong text rendering and instruction following.",
  },
  // --- 2026-06-10 round-2 live additions (Western Cartoon hunt + newest-model sweep) ---
  {
    id: "rouwei",
    label: "RouWei 0.8 (v-pred)",
    category: "illustrious",
    tokens: ["<rouwei080-xl>"],
    vpred: true,
    note: "Live-verified 2026-06-10 (/concept /search:rouwei). Civitai 950531 headline build is 'v0.8.0 vpred' — treat as v-pred: plain Euler, NO Karras, CFG 3-5. If output looks flat/gray try the confirmed epsilon build <rouwei-epsilon06-xl> (Euler A, CFG ~7). Merge <wai-rouwei-xl> also live.",
    source: "telegram-search",
    description: "Top artist-tag Illustrious base: deep danbooru artist-style knowledge, strong anatomy. V-pred lane (plain Euler, low CFG).",
  },
  {
    id: "amanatsu2",
    label: "Amanatsu 2 (Illustrious)",
    category: "illustrious",
    tokens: ["<amanatsu2-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:amanatsu). Civitai 1325426 'Amanatsu (Illustrious)' v2; older <amanatsu11-xl> also hosted. Euler A, CFG 4-7, clip skip 2, masterpiece prefix.",
    source: "telegram-search",
    description: "Distinctively detailed anime look on Illustrious — rich linework and color depth. Booru tags.",
  },
  {
    id: "janku",
    label: "JANKU 6.9 (Illustrious)",
    category: "illustrious",
    tokens: ["<janku6p9>"],
    note: "Live-verified 2026-06-10 (/concept /search:rouwei). JANKU Trained + Chenkin & NoobAI + RouWei merge (Civitai 1277670). Alternates: <janku-trained6-xl>, <janku4-stylea-xl>. Euler A, clip skip 2, masterpiece prefix.",
    source: "telegram-search",
    description: "Popular Illustrious mega-merge (NoobAI + RouWei lineage): polished anime with strong style range. Booru tags, Euler A.",
  },
  {
    id: "nova_anime14",
    label: "Nova Anime XL 14",
    category: "illustrious",
    tokens: ["<nova-anime14-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:nova anime). Nova Anime XL IL line (Civitai 376130); newest hosted numbered build. Creator rec: Euler A, CFG 4-6, 'masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest' prefix.",
    source: "telegram-search",
    description: "Flagship Nova anime Illustrious line: clean aesthetic 2D with strong composition. Danbooru tags, Euler A, CFG 4-6.",
  },
  {
    id: "nova_orange12",
    label: "Nova Orange XL 12",
    category: "illustrious",
    tokens: ["<nova-orange12-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:nova orange). Nova Orange XL (Civitai 967405): vivid high-saturation sibling of Nova Anime. Euler A, CFG 4-6, clip skip 2.",
    source: "telegram-search",
    description: "Vivid, color-rich Illustrious anime from the Nova family — punchier palette than Nova Anime.",
  },
  {
    id: "nova_reality5",
    label: "Nova Reality XL 5",
    category: "illustrious",
    tokens: ["<novareality5-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:nova reality). Nova Reality XL (Civitai 453428, Illustrious-based photoreal). Creator rec: Euler A, 20-30 steps, CFG 4-6, clip skip 1-2, add 'photorealistic' to the quality prefix. Alternate <novareality4-xl>, Illustrious build <nova-realityill-xl>.",
    source: "telegram-search",
    description: "Photoreal renders driven by booru tags (Illustrious-based realism). Bridges anime prompting and photo output.",
  },
  {
    id: "ntrmix_xiii",
    label: "NTR MIX XIII",
    category: "illustrious",
    tokens: ["<ntrmix-xiii-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:ntrmix). NTR MIX | illustrious-XL | Noob-XL (Civitai 926443), current XIII build; alternates <ntrmixxii-xl>, <ntrmix777-xl>, <ntrmix-4il-xl>. Euler A, CFG 5-7, clip skip 2.",
    source: "telegram-search",
    description: "Very popular Illustrious/NoobAI NSFW anime merge with glossy finished shading. Booru tags, Euler A.",
  },
  {
    id: "miaomiao_harem195",
    label: "MiaoMiao Harem 1.95",
    category: "illustrious",
    tokens: ["<miaomiao-harem195-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:miaomiao). Civitai 934764; 1.x line is Illustrious-based (the newest Anima-architecture builds are NOT hosted). Creator rec: Euler A, 30 steps, CFG 3.8-6, prefix 'masterpiece, best quality, absurdres, newest, very aesthetic, amazing quality'. Semi-real branch <miaomiao-realskin1p3-xl> also live.",
    source: "telegram-search",
    description: "Multi-girl / harem-strong NSFW Illustrious merge; coherent group scenes booru-tag prompting struggles with elsewhere.",
  },
  {
    id: "wai_shufflenoob",
    label: "WAI Shuffle Noob",
    category: "noobai",
    tokens: ["<wai-shufflenoob-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:wai-shuffle). WAI's NoobAI-based shuffle build — WAI polish on the NoobAI eps lane. Euler A, CFG 5-6, clip skip 2, masterpiece prefix.",
    source: "telegram-search",
    description: "WAI-family NoobAI merge: WAI coherence with NoobAI's broader uncensored booru knowledge.",
  },
  {
    id: "phonypony5",
    label: "PhonyPonyPepperoni 5",
    category: "pony",
    tokens: ["<phonyponypepperoni5-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:newreality). Popular amateur-photo realism Pony checkpoint. Pony lane: score_9 prefix, Euler A or DPM2M+Karras, CFG ~5, clip skip 2.",
    source: "telegram-search",
    description: "Amateur-snapshot photoreal Pony: candid, flash-photo NSFW realism with Pony pose cohesion.",
  },
  {
    id: "urpm_pony",
    label: "URPM Pony",
    category: "pony",
    tokens: ["<urpm-pony-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:urpm; also in /concept /recent → civitai 790652). Uber Realistic Porn Merge's Pony build; hybrid <urpm-hybridpony-xl> and legacy SD15 <urpm13> also live. score_9 prefix, DPM2M+Karras, CFG 5, clip skip 2.",
    source: "telegram-search",
    description: "Long-running adult photoreal line (URPM) on the Pony lane: explicit-strong with realistic skin.",
  },
  {
    id: "stoiqo_pro",
    label: "STOIQO Pro",
    category: "realistic",
    tokens: ["<stoiqo-pro-xl>"],
    note: "Live-verified 2026-06-10 (/concept /search:stoiq). STOIQO photoreal SDXL line; related live bases <newreality4-xl>, <newreality-light-xl> (fast). DPM2M+Karras, 30 steps, CFG 4-5.",
    source: "telegram-search",
    description: "STOIQO's polished photoreal SDXL: modern editorial realism, strong faces and lighting.",
  },
  {
    id: "afrodite_flux",
    label: "Afrodite (Flux)",
    category: "flux",
    tokens: ["<afrodite-flux>"],
    note: "Live-verified 2026-06-10 (/concept /search:stoiq). Photoreal NSFW-leaning Flux fine-tune. Natural-language prompts only: no score/booru/masterpiece tags, no bracket negatives, no clipskip/karras.",
    source: "telegram-search",
    description: "Photoreal Flux fine-tune biased to glamour/NSFW subjects. Describe the scene in plain sentences.",
  },
];

export function conceptPresetById(id: string): PirateConceptPreset {
  return PIRATE_CONCEPT_PRESETS.find((preset) => preset.id === id) || PIRATE_CONCEPT_PRESETS[0];
}

/**
 * Pick the best CONFIRMED concept id for a natural-language image request so the
 * companion can "just generate a sexy anime girl" / "a realistic photo of you"
 * and land on the right model automatically — no dropdown fiddling. Returns only
 * ids whose tokens are live (so a render never fails on a guessed token), or null
 * when nothing matches confidently (the caller then keeps its current selection).
 */
export function suggestConceptForRequest(text: string): string | null {
  const t = (text || "").toLowerCase();
  if (!t.trim()) return null;
  const has = (...words: string[]) => words.some((w) => t.includes(w));

  // Explicit rendered / 3D / game-art look → the toon-real semi-real default.
  if (has("3d render", "3d cg", "cgi", "video game", "videogame", "game character", "cel shad", "render of", "3d model")) {
    return "nova3dcg9";
  }

  // Western-animation / cartoon look → the dedicated cartoon Illustrious lane
  // (Western Cartoon 2.0), not the anime lane.
  if (has("cartoon", "toon style", "western animation", "comic style", "saturday morning")) {
    return "western_cartoon2";
  }

  const wantsAnime = has(
    "anime", "hentai", "manga", "waifu", "1girl", "1boy", "booru", "doujin", "ahegao", "ecchi",
    "weeb", "catgirl", "nekomimi", "kitsune", "elf girl", "magical girl", "tsundere", "yandere",
    "succubus", "monster girl", "miko", "gyaru", "oni",
  );
  const wantsReal = has(
    "realistic", "photoreal", "photo-real", "photo real", "photograph", "photo of", "real life",
    "lifelike", "irl", "selfie", "amateur", "candid", "dslr", "instagram", "onlyfans", "real woman",
  );
  const wantsSemiReal = has("2.5d", "semi-real", "semi real", "painterly", "stylized realism", "glossy", "pinup");

  // Mixed "realistic anime / thicc detailed" → Pony realism bridges both.
  if (wantsAnime && (wantsReal || has("thicc", "detailed skin", "realistic anime"))) return "ponyrealism23ultra";

  if (wantsAnime) {
    if (has("vibrant", "saturated", "neon", "glowing", "v-pred", "vpred", "noobai")) return "noobai_current";
    if (has("pony")) return "prefect_pony_5";
    return "wai_illustrious_v12"; // de-facto explicit-anime workhorse
  }

  if (wantsReal) {
    if (has("western", "cowboy", "rodeo", "ranch", "saloon", "frontier")) return "partist_realwestern";
    if (has("porn", "explicit", "hardcore", "xxx", "graphic", "nsfw photo")) return "photop0rn3";
    if (has("cinematic", "editorial", "film still", "movie", "dramatic light", "magazine")) return "juggernaut_ragnarok";
    return "realvis"; // best all-round photoreal
  }

  if (wantsSemiReal) return "realcartoonpony";

  return null;
}

// LoRA weight rules (Pirate Diffusion docs, 2026-06): range -2..2, default 0.7
// when omitted, 0.4-0.7 typical for general/detail LoRAs, character LoRAs as
// low as 0.25-0.5, stack 1-3 max and lower each weight when stacking. Every
// preset declares compatibleCategories so auto-apply can gate by model family
// (SDXL/SD15/Pony/Illustrious LoRAs must never cross families).
export const PIRATE_LORA_PRESETS: PirateLoraPreset[] = [
  {
    id: "none",
    label: "No extra concept",
    tokens: [],
    note: "Only the selected base concept is sent.",
  },
  {
    id: "photo_detail",
    label: "Photo detail stack",
    tokens: ["<hyperrealistic-detail-xl:0.45>", "<skin-hair-detail:0.35>"],
    note: "Adds skin/hair detail for photo and toon-real SDXL routes (weights in the documented 0.4-0.7 sweet spot; raise toward 0.7 for stronger effect). Hidden for anime/Pony models to avoid identity/style drift.",
    compatibleCategories: ["sdxl", "realistic", "semi_real"],
  },
  {
    id: "anime_polish",
    label: "Anime polish stack",
    tokens: ["<masterpiece:0.4>", "<beautiful-anime-xl:0.35>"],
    note: "Small anime quality boost for Illustrious, Animagine, or NoobAI. Keep stacks to 1-3 LoRAs and lower each weight when stacking.",
    compatibleCategories: ["illustrious", "animagine", "noobai", "pony", "legacy"],
  },
  {
    id: "cyberreal_helper",
    label: "CyberRealistic helper",
    tokens: ["<pos-cyberrealistic-xl:0.35>"],
    note: "Positive inversion for CyberRealistic-style renders (live-verified 2026-06-10). Inversions run lower than LoRAs; keep ~0.35.",
    compatibleCategories: ["realistic"],
  },
  {
    id: "noobai_detailer",
    label: "NoobAI detailer",
    tokens: ["<noobai-detailer-xl:0.45>"],
    note: "NoobAI-family detail helper; only offered when a NoobAI base is selected. Newer <noobai-detailer2-xl> also live-verified 2026-06-10 if this one drifts.",
    compatibleCategories: ["noobai"],
  },
  {
    id: "biglust_realism",
    label: "BigLust realism LoRA",
    tokens: ["<biglust-lora-xl:0.5>"],
    note: "Live-verified 2026-06-10 (/concept /search:lustify). BigLust's NSFW photo-realism as a LoRA on top of any photoreal SDXL base. 0.4-0.7 typical.",
    compatibleCategories: ["sdxl", "realistic"],
  },
  {
    id: "background_detail",
    label: "Background detail",
    tokens: ["<conceptpony-background-xl:0.4>", "<extreme-detail-xl:0.25>"],
    note: "Adds environment detail. Keep weight low if the subject starts drifting.",
    compatibleCategories: ["sdxl", "realistic", "semi_real", "pony", "illustrious", "noobai"],
  },
  {
    id: "western_cartoon_style",
    label: "Western Cartoon style LoRA",
    tokens: ["<western-cartoon-xl:0.6>"],
    note: "Live-verified 2026-06-10 (/concept /search:western cartoon). The Western Cartoon line as a LoRA — pushes bold western-animation shading onto other anime/SDXL bases. 0.5-0.7 typical; or just switch to the <western-cartoon2-xl> base for the full look.",
    compatibleCategories: ["illustrious", "noobai", "animagine", "sdxl", "semi_real"],
  },
  {
    id: "boring_reality",
    label: "Boring Reality (candid photo)",
    tokens: ["<boring-reality4-xl:0.5>"],
    note: "Live-verified 2026-06-10 (/concept /search:nova reality). De-glamorizes photoreal SDXL output toward candid amateur-snapshot realism (flat light, casual framing). 0.4-0.7; pairs well with bigASP/Lustify/RealVis bases.",
    compatibleCategories: ["sdxl", "realistic"],
  },
  {
    id: "noobai_3d_style",
    label: "3D style (NoobAI LoRA)",
    tokens: ["<3d-style-for-noobai-xl:0.6>"],
    note: "Live-verified 2026-06-10 (/concept /recent lists it as an SDXL lora). Pushes NoobAI bases toward a 3D/CG rendered look without leaving the booru-tag lane.",
    compatibleCategories: ["noobai"],
  },
];

export function loraPresetById(id: string): PirateLoraPreset {
  return PIRATE_LORA_PRESETS.find((preset) => preset.id === id) || PIRATE_LORA_PRESETS[0];
}
