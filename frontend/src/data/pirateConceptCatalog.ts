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
}

export interface PirateRenderDefaults {
  sampler: string;
  steps: number;
  guidance: number;
  karras: boolean;
  nofix: boolean;
  clipskip?: number;
  scoreTags: boolean;
  note: string;
}

export function renderDefaultsForConcept(preset: PirateConceptPreset): PirateRenderDefaults {
  const lowerTokens = preset.tokens.join(" ").toLowerCase();
  if (preset.vpred || lowerTokens.includes("vpred") || lowerTokens.includes("noobai135")) {
    return {
      sampler: "k_euler",
      steps: 30,
      guidance: 4,
      karras: false,
      nofix: true,
      clipskip: 2,
      scoreTags: true,
      note: "V-pred: plain Euler (NOT ancestral), NO Karras, CFG 4, Clip Skip 2, score tags on.",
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
  if (["illustrious", "noobai", "pony"].includes(preset.category)) {
    return {
      sampler: "k_euler_a",
      steps: 28,
      guidance: 5,
      karras: false,
      nofix: true,
      clipskip: 2,
      scoreTags: true,
      note: "Euler ancestral, 28 steps, CFG 5, NoFix, Clip Skip 2, score tags on.",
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
    note: "NoobAI 3D-leaning style concept.",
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
    label: "Lustify SDXL V8 Apex",
    category: "realistic",
    tokens: [],
    note: "Top NSFW photoreal SDXL. Search 'LUSTIFY SDXL V8' in Look Studio concepts to wire a token. Natural language + danbooru; native 1536px.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/fc5a9be1-471f-4e5e-b84e-488a671bdaee/width=768/image.jpeg",
    description: "Top NSFW photoreal SDXL. Explicit adult scenes, lifelike skin and lighting. Understands natural language + danbooru. V8 adds native 1536px.",
  },
  {
    id: "bigasp_v2",
    label: "bigASP v2.0",
    category: "realistic",
    tokens: [],
    note: "Amateur/realistic NSFW photo aesthetic (6.7M photos). Search 'bigASP' in Look Studio concepts. Natural language + booru + quality-score tags.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/88c910ee-0c3b-4593-9b58-5b80bcdb1699/width=768/36427260.jpeg",
    description: "Amateur/realistic NSFW photo aesthetic, trained on 6.7M photos. Natural language + booru + quality-score tags. Use stable v2.0.",
  },
  {
    id: "biglust_v16",
    label: "Big Lust v1.6",
    category: "realistic",
    tokens: [],
    note: "bigASP + Lustify merge: realism with cleaner aesthetics. Search 'Big Lust' in Look Studio concepts. Natural-language NSFW photoreal.",
    source: "telegram-search",
    description: "bigASP + Lustify merge: bigASP realism with cleaner aesthetics. Natural-language NSFW photoreal, great all-round adult companion looks.",
  },
  {
    id: "epicrealism_xl_purefix",
    label: "epiCRealism XL Pure_fix",
    category: "realistic",
    tokens: [],
    note: "Photoreal SDXL, deep texture, expressive faces. Search 'epiCRealism XL Pure_fix' in Look Studio concepts. Prefers few/no negatives.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/c3e2609d-4fd2-4c09-923f-cb65ca409a5c/original=true/6168253.jpeg",
    description: "Photoreal SDXL with deep texture, expressive faces, natural lighting. Latest 'Pure_fix' build. NSFW; prefers few/no negatives.",
  },
  {
    id: "cyberrealistic_xl_v10",
    label: "CyberRealistic XL v10",
    category: "realistic",
    tokens: [],
    note: "Photoreal SDXL by Cyberdelia; great full-body and unusual compositions. Search 'CyberRealistic XL' in Look Studio. v10 stronger NSFW.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/359a26eb-b7ce-468c-af34-b6f6668eed13/width=450,optimized=true/359a26eb-b7ce-468c-af34-b6f6668eed13.jpeg",
    description: "Photoreal SDXL by Cyberdelia. Handles complex scenes, unusual compositions and full-body shots well. v10 has notably stronger NSFW.",
  },
  {
    id: "realvis5_lightning",
    label: "RealVis 5 Lightning",
    category: "realistic",
    tokens: [],
    note: "Fast RealVis V5: same photoreal look in 4-6 steps. Search 'RealVisXL V5 Lightning' in Look Studio; full ver is <realvis5-xl>. CFG 1-2.",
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
    label: "RealCartoon-XL V7",
    category: "semi_real",
    tokens: [],
    note: "SDXL semi-real/2.5D: clean cartoon-leaning realism. Search 'RealCartoon-XL V7' in Look Studio concepts. Needs explicit prompting for NSFW.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/01979be9-b3af-4e94-96d8-b1f7526b3b47/original=true/22187803.jpeg",
    description: "SDXL semi-real/2.5D: clean cartoon-leaning realism, natural-language prompts. Uncensored but mild; needs explicit prompting for NSFW.",
  },
  {
    id: "realcartoon_pony_v3",
    label: "RealCartoon-Pony V3",
    category: "semi_real",
    tokens: [],
    note: "Semi-real / 2.5D Pony merge: painterly-but-grounded characters, strong anatomy. Search 'RealCartoon-Pony V3' in Look Studio. score_9 + Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/70639590-5383-4b5a-93aa-c4bf1d72143c/original=true/55620041.jpeg",
    description: "Semi-real / 2.5D Pony merge: painterly-but-grounded characters, strong anatomy. Best all-round NSFW pick in this family. score_9 + Euler A.",
  },
  {
    id: "mergestein_25d",
    label: "Mergestein 3D/2.5D",
    category: "semi_real",
    tokens: [],
    note: "Illustrious-based 3D/2.5D anime-realism merge; glossy semi-real characters. Search 'Mergestein 3D 2.5D' in Look Studio. Booru tags, Euler A.",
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
    tokens: [],
    note: "Cinematic photoreal Pony: detailed skin, moody light. Search 'CyberRealistic Pony v18' in Look Studio. score_9 + DPM++ 2M Karras, CFG 5.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/6f02f31f-0de1-4d12-8e99-fe83f036e7ff/original=true/128392606.jpeg",
    description: "Cinematic photoreal Pony: detailed skin, moody light, adult-capable. score_9 + DPM++ 2M Karras, CFG 5, clip skip 2.",
  },
  {
    id: "prefect_pony_v6",
    label: "Prefect Pony XL v6",
    category: "pony",
    tokens: [],
    note: "Showcase-grade 2D anime Pony: crisp edges, strong NSFW. Search 'Prefect Pony XL v6' in Look Studio. score_9/score_8_up tags, Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/4b414f64-bd8a-4398-8a99-11186dae78d9/original=true/94281632.jpeg",
    description: "Showcase-grade 2D anime Pony checkpoint. Crisp edges, controlled illustrative surface, strong NSFW. score_9/score_8_up tags, Euler A.",
  },
  // Illustrious
  {
    id: "wai_illustrious_v17",
    label: "WAI-NSFW-Illustrious v17",
    category: "illustrious",
    tokens: [],
    note: "Most popular adult-strong anime Illustrious finetune. Search 'WAI-NSFW-Illustrious v17' in Look Studio. Hires-fix on (leave fix ON), Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/bf704a4b-9e7c-4651-9387-91f121b24ef3/original=true/128374653.jpeg",
    description: "Most popular adult-strong anime Illustrious finetune. Polished, high-coherence NSFW; integrated VAE. v17 hires-fix auto-corrects hands/feet.",
  },
  {
    id: "hassaku_illustrious_v3",
    label: "Hassaku XL Illustrious v3",
    category: "illustrious",
    tokens: [],
    note: "Bright, clean anime Illustrious finetune, NSFW-strong (bundles WAI-NSFW). Search 'Hassaku XL Illustrious v3' in Look Studio. Booru tags, Euler A.",
    source: "telegram-search",
    previewImageUrl: "https://huggingface.co/LyliaEngine/hassakuXLIllustrious_v22/resolve/main/images/00840-3560508207.png",
    description: "Bright, clean anime Illustrious finetune, very popular and NSFW-strong (bundles WAI-NSFW). v3 broadens character coverage. Booru tags, Euler A.",
  },
  {
    id: "illustrious_xl_20",
    label: "Illustrious XL 2.0",
    category: "illustrious",
    tokens: [],
    note: "Official OnomaAI anime base: clean lines, sharp detail to 1536px. Search 'Illustrious XL 2.0' in Look Studio. Danbooru + 4-tier rating tags.",
    source: "telegram-search",
    description: "Official OnomaAI anime/illustration base. Clean lines, sharp detail to 1536px. Danbooru tags + 4-tier rating tags. Euler A.",
  },
  // NoobAI
  {
    id: "noobai_eps_11",
    label: "NoobAI EPS 1.1",
    category: "noobai",
    tokens: [],
    note: "Refined epsilon build over 1.0 (better anatomy/composition). Search 'NoobAI-XL EPS 1.1' in Look Studio. Euler A, no Karras, clip skip 2.",
    source: "telegram-search",
    description: "Refined epsilon build over 1.0 (better anatomy/composition). Uncensored Danbooru+e621 anime base. Euler A, no Karras, clip skip 2.",
  },
  // Flux
  {
    id: "fluxed_up_v11",
    label: "Fluxed Up NSFW v11",
    category: "flux",
    tokens: [],
    note: "Flux.1 dev checkpoint biased to photoreal nude female subjects. Search 'Fluxed Up' in Look Studio. Natural-language, no score/booru tags.",
    source: "telegram-search",
    description: "Flux.1 dev checkpoint heavily biased to photoreal nude female subjects. Best uncensored Flux base; natural-language prompts, no score/booru tags.",
  },
  {
    id: "pony_v7_base",
    label: "Pony Diffusion V7 base",
    category: "flux",
    tokens: [],
    note: "New AuraFlow-based gen (NOT SDXL; no clip skip/karras). Search 'Pony V7 base' in Look Studio. Natural-language; NSFW but prompting inconsistent.",
    source: "telegram-search",
    previewImageUrl: "https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/7b6b238a-bd6d-42e2-8ae3-95683e573fc6/original=true/104586467.jpeg",
    description: "New AuraFlow-based gen (NOT SDXL; no clip skip/karras). Natural-language, better spatial/multi-char + backgrounds. NSFW but prompting inconsistent.",
  },
];

export function conceptPresetById(id: string): PirateConceptPreset {
  return PIRATE_CONCEPT_PRESETS.find((preset) => preset.id === id) || PIRATE_CONCEPT_PRESETS[0];
}

export const PIRATE_LORA_PRESETS: PirateLoraPreset[] = [
  {
    id: "none",
    label: "No extra LoRA",
    tokens: [],
    note: "Only the selected base concept is sent.",
  },
  {
    id: "photo_detail",
    label: "Photo detail stack",
    tokens: ["<hyperrealistic-detail-xl:0.35>", "<skin-hair-detail:0.25>"],
    note: "Adds light skin/hair detail without overpowering the base model.",
  },
  {
    id: "anime_polish",
    label: "Anime polish stack",
    tokens: ["<masterpiece:0.4>", "<beautiful-anime-xl:0.35>"],
    note: "Small anime quality boost for Illustrious, Animagine, or NoobAI.",
  },
  {
    id: "cyberreal_helper",
    label: "CyberRealistic helper",
    tokens: ["<pos-cyberrealistic-xl:0.35>"],
    note: "Realistic helper concept for CyberRealistic-style renders.",
  },
  {
    id: "background_detail",
    label: "Background detail",
    tokens: ["<conceptpony-background-xl:0.4>", "<extreme-detail-xl:0.25>"],
    note: "Adds environment detail. Keep weight low if the subject starts drifting.",
  },
];

export function loraPresetById(id: string): PirateLoraPreset {
  return PIRATE_LORA_PRESETS.find((preset) => preset.id === id) || PIRATE_LORA_PRESETS[0];
}
