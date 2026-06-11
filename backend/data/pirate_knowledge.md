# Pirate Diffusion operational knowledge (distilled June 2026)

On-demand expertise for image generation. Parsed by backend/services/pirate_knowledge.py:
each `## section_id — Title` block is independently retrievable, so keep sections short
(roughly 400-650 chars) and self-contained. Source research: output/research/pirate-models.md,
output/research/pirate-loras.md, and output/research/concept-search-results.txt.

The `recipe_*` sections form the MODEL RECIPES cookbook (added 2026-06-10): per-model
prompt skeletons, LoRA pairings with weights, negatives, and gotchas, distilled from
creator pages and Civitai usage research. Section ids must stay lowercase letters and
underscores only (the parser regex rejects digits).

## photoreal — Photorealistic people (SDXL realistic lane)
Bases: RealVis 5 (all-round), Juggernaut Ragnarok (cinematic), EpicRealism 9, CyberRealistic, PhotoP0rn 3 (explicit). Settings: sampler dpm2m + Karras, 25-35 steps, CFG 4-5 (CFG 6+ deep-fries skin into the uncanny look), clipskip 2. Fast Lightning/Turbo/LCM variants: 4-12 steps, CFG 1.5-2.5. Describe naturally plus photo terms: candid, DSLR, soft light, detailed skin texture. Negatives go in [[double brackets]]: low quality, bad anatomy, deformed hands, watermark. Add /adetailer to auto-redraw faces and hands after the render.

## anime — Anime: Illustrious / NoobAI / Animagine (booru-tag lane)
Prompt in comma-separated danbooru tags; lead with the count tag (1girl, solo / 1boy, solo / 2girls). Quality prefix: masterpiece, best quality, amazing quality (optionally very aesthetic, newest). Settings: Euler ancestral (k_euler_a), NO Karras, 28-30 steps, CFG 5-6, clipskip 2, /nofix. V-pred checkpoints (NoobAI v-pred line): plain k_euler (NOT ancestral), NO Karras, CFG ~4 — ancestral, Karras, or high CFG oversaturate v-pred into "haunted" output. Illustrious is negative-sensitive; keep negatives short: lowres, worst quality, bad anatomy, sketch, jpeg artifacts, signature, watermark.

## pony — Pony family (score-tag lane)
Start the prompt with score_9, score_8_up, score_7_up (at least these three; score_9 alone underperforms). Optional source/rating selectors: source_anime, source_pony, rating_safe, rating_explicit. Negatives: score_5, score_4 plus standard booru negatives (bad anatomy, bad hands, watermark). Settings: clipskip 2 mandatory, Euler A (or dpm2m + Karras for PonyRealism photoreal merges), CFG 5-6. Pony LoRAs only work with Pony bases. Strongest family for NSFW pose cohesion; PonyRealism for photo-style adult renders.

## flux — Flux / Z-Image / Qwen (natural-language lane)
Write plain natural-language sentences — NO score tags, NO masterpiece tags, NO booru tag lists, and no bracket negatives (Flux ignores negative prompts and CFG; phrase what you WANT instead). These run via skills/workflows (e.g. /flux2, zimage-turbo) that preset sampler and steps. Best for fast, beginner-friendly realism and complex scene layouts.

## loras — LoRA stacking
Syntax <token:weight>; weight range -2..2, default 0.7, typical 0.4-0.7. Character LoRAs as low as 0.25-0.5; drop everything toward ~0.4 when stacking. Stack at most 2-3 LoRAs over exactly ONE base model (the last full model mentioned wins). Family lock: SDXL LoRA with SDXL base, Pony LoRA with Pony base — never SD15 with SDXL. Per-family detailers: Detail Tweaker XL (SDXL), Pony Detail Tweaker, NoobAI detailer, Illustrious Detailer (0.8-1.0). Hand fix: load bad-hand embeddings negatively, e.g. [[<bad-hands-v5:-1>]]. Two character LoRAs in one render usually yields twins — inpaint instead.

## framing — Framing & composition vocabulary
Shots: full body shot (head-to-toe, include shoes), cowboy shot (mid-thigh), waist-up, upper body, portrait / headshot, close-up. Angles and views: from behind, from above, from below, looking at viewer, looking back, POV, selfie, dutch angle. Anime models understand these as booru tags; photoreal models read them as plain English. Use taller sizes for full body (e.g. 832x1216) and squarer sizes for faces. State framing once — never near-duplicates like "full body, full body shot".

## upscale — Upscaling & post-processing
/highdef: quick 2x, no parameters — default polish for sharing. /facelift: 4x with face retouch, best for portraits; /facelift /photo skips the face retouch (landscapes, no-face scenes); /facelift /anime for illustrations. SUPIR (maximum quality, slow, one image at a time): reply to the image with /workflow /run:upscale-supir /slot1:0.7 plus a short quality prompt. Choosing: quick share = highdef; portrait close-up = facelift; final hero shot = SUPIR.

## batching — Multi-image batches & seeds
/images:N renders up to 9 variations of one prompt in a single job (one render = one batch unit). Use a batch to explore a pose, outfit, or scene, then upscale only the best frame. /seed:N pins a result for reproducible tweaks — keep the seed and change one clause at a time to iterate on a look.

## pitfalls — What does NOT work
Never mix SD15 and SDXL families (bases or LoRAs). No Midjourney-style flags (--ar, --v, --no, --style) — Pirate Diffusion does not understand them. /karras is only valid with dpm2m, upms, k_euler, and heun — never with k_euler_a. V-pred models: no ancestral samplers, no Karras, keep CFG ~4. Do not put score_9 tags on plain Illustrious bases or masterpiece tags on Flux. Do not add ((emphasis)) inside negatives — (mutated limbs) in a negative doubles the mutated limbs. One base model per prompt; the last one mentioned wins.

## recipe_realvis — RealVis 5/6 photo recipe
Skeleton: "photo of [subject], [outfit], [setting], candid pose, soft natural light, detailed skin texture, shot on DSLR". Platform's documented consistent-character stack: <realvis6> + character LoRA at 0.24-0.5 + #boost + /adetailer + guidance 7-8 (raise CFG only when stacking LoRAs — solo renders look best at CFG 4-5, dpm2m + Karras, 30 steps). Negatives: [[cartoon, 3d, illustration, anime, deformed hands, watermark]]. Gotcha: CFG 6+ without LoRAs plastic-wraps skin.

## recipe_juggernaut — Juggernaut XIII Ragnarok recipe
RunDiffusion's own settings: 832x1216 portraits, dpm2m + Karras, 30-40 steps, CFG 3-6 — CFG 3 is the most photographic. Trained with booru tokens for anatomy, so light tag use works. Skeleton: "cinematic photo of [subject], [outfit], [scene], 35mm, dramatic lighting, film grain". Start with NO negatives; add terms only to remove a specific artifact. Pair <hyperrealistic-detail-xl:0.45> for texture. Gotcha: heavy negative walls dull its cinematic grade.

## recipe_lustify — Lustify v7 / BigLust recipe
Creator rec (OLT line): DPM++ SDE, 30 steps, CFG 2.5-4.5 — on Pirate use dpm2m + Karras, CFG ~4. Camera tags punch hard: "shot on Polaroid SX-70", "analog photo", "glamour photography", "cinematic lighting". Skeleton: "[act/pose in plain English], [lighting], analog photo, shot on Canon EOS 5D". Keep prompts sane — tag walls hurt every SDXL model. /adetailer for distant full-body. LoRA: <biglust-lora-xl:0.5> carries the look onto other bases. Negatives short: [[cartoon, drawing, deformed]].

## recipe_bigasp — bigASP v2 recipe
Natural-language captions work best (trained on JoyCaption sentences), optionally ending with a short tag string. Put score_8_up at the front; low scores go negative: [[score_1, score_2, watermark]]. CFG 3-6, dpm2m + Karras, ~30 steps. Skeleton: "score_8_up, an amateur photo of [subject] doing [action] in [place], harsh flash, slightly grainy". Gotcha: terse booru-only prompts underperform — write sentences; the amateur look IS the aesthetic, don't fight it with "masterpiece".

## recipe_cyberrealistic — CyberRealistic XL / Pony recipe
Pony build (<cyberrealpony18-xl>): "score_9, score_8_up, score_7_up, [photo terms], [subject sentence]" — dpm2m + Karras (or Euler A), 30+ steps, CFG 5, clipskip 2, 832x1216. Negative: [[score_6, score_5, score_4, worst quality, bad hands, unnatural face]] or load <neg-cyberrealistic-pony-xl> negatively. XL build (<cyberreal57-xl>): drop score tags, plain photo English, CFG 4-5, helper <pos-cyberrealistic-xl:0.35>. Gotcha: score tags on the non-Pony XL build do nothing.

## recipe_epicrealism — epiCRealism XL recipe
Less is more: short plain-English photo prompts, few or NO negatives — this model degrades under negative walls. CFG 4-5, dpm2m + Karras, 25-35 steps. Skeletons: "photo of [subject], [place], natural light, film grain" / "instagram photo, [subject], golden hour, candid". Gotcha: piling on quality tags ("8k, masterpiece, ultra detailed") pushes it back toward a rendered look.

## recipe_photoporn — PhotoP0rn 3 recipe
Euler A (not dpm2m), 20-45 steps, CFG 3-9 with ~4 the sweet spot, clipskip 2, /nofix. Explicit subject-first sentences plus photo vocabulary ("amateur photo", "POV", "harsh flash"). /adetailer rescues faces in action poses. Negatives: [[cartoon, anime, 3d, deformed hands]]. Gotcha: it is a one-trick explicit model — for tasteful/SFW shots switch to RealVis or Juggernaut.

## recipe_stoiqo — STOIQO / NewReality / Afrodite recipe
<stoiqo-pro-xl> and <newreality4-xl>: editorial photoreal SDXL — dpm2m + Karras, 30 steps, CFG 4-5, plain photo English ("editorial portrait of [subject], studio strobes, sharp focus"). <newreality-light-xl> is the fast lane (10 steps, CFG 2). <afrodite-flux> is FLUX: natural sentences only — no bracket negatives, no score/masterpiece tags, no clipskip/karras.

## recipe_western — P-Artist RealWestern recipe
<partist-realwestern>: photoreal Americana base. Skeleton: "photo of [subject] in [denim/flannel/boots], [frontier town/ranch/saloon], dust in the air, warm golden-hour light, weathered textures". dpm2m + Karras, 30 steps, CFG 4-5. Gotcha: token has no -xl suffix and its family is unconfirmed — run it bare (no LoRA stack) to avoid family mismatches. For western-ANIMATION cartoon style use <western-cartoon2-xl> instead.

## recipe_wai — WAI-NSFW Illustrious recipe
Prefix exactly "masterpiece, best quality, amazing quality" then booru tags: "1girl, solo, [traits], [outfit], [pose], [scene]". Euler A, 25-30 steps, CFG 5-7, clipskip 2, sizes at or above 1024px. Creator's SHORT negative: [[bad quality, worst quality, worst detail, sketch, censor]] — for SFW also put "nsfw" in the negative. Gotcha: extra quality tags or long negatives literally blur WAI output; newest hosted build is <wai-nsfw15-xl>.

## recipe_noobai — NoobAI recipe (eps + v-pred)
Eps (<noobai-epsilon1p1-xl>): Euler A, 28 steps, CFG 5. V-pred (<noobai135v3-xl>): plain Euler ONLY, 28-35 steps, CFG 4-5, NO Karras. Positive: "masterpiece, best quality, newest, absurdres, [booru tags]"; negative: [[worst aesthetic, worst quality, low quality, bad quality]]. Danbooru ARTIST tags steer style hard — use 1-2, or skip artists when stacking a style LoRA (<noobai-detailer-xl:0.45>). Gotcha: ancestral/Karras/high CFG = haunted v-pred output.

## recipe_hassaku — Hassaku XL Illustrious recipe
"masterpiece, best quality, very aesthetic, absurdres" + booru tags. Euler A, 25-30 steps, CFG 5-7, clipskip 2. Bright clean color is its signature — push it with "vibrant colors, sharp lineart". Newest hosted build <hassaku3p4-xl>. Negative = short Illustrious set: [[lowres, worst quality, bad anatomy, sketch, jpeg artifacts, watermark]].

## recipe_animagine — Animagine 4 recipe
Official tag ORDER matters: "1girl/1boy, [character], [series], [rating tag], [tags...], masterpiece, high score, great score, absurdres" — quality tags at the END, and they differ from Illustrious (high score / great score, NOT amazing quality). Euler A, 28 steps, CFG 5. Negative: [[lowres, bad anatomy, bad hands, worst quality, low score, bad score, average score, watermark, blurry]].

## recipe_pony — Pony V6 / Prefect recipe
"score_9, score_8_up, score_7_up, [source_anime or rating_explicit], [booru tags]" — Euler A, 25-30 steps, CFG 5-7, clipskip 2 MANDATORY. Negative: [[score_5, score_4, bad anatomy, bad hands, watermark]]. Prefect Pony (<prefect5-xl>) = clean showcase 2D at CFG 6. Only Pony-family LoRAs stack here. Gotcha: score_9 alone underperforms — always use at least the top three score tags.

## recipe_ponyrealism — photoreal Pony recipe (PonyRealism / PPP / URPM)
"score_9, score_8_up, score_7_up, realistic, photo, detailed face, detailed skin, [subject sentence]" — dpm2m + Karras, 30 steps, CFG 5, clipskip 2 (Euler A also works). Negative: [[score_6, score_5, score_4, 3d, cgi, painting, cartoon]]. <phonyponypepperoni5-xl> + "amateur photo, harsh flash, candid" = social-media realism; <urpm-pony-xl> = most explicit; <ponyrealism23ultra-xl> = best balanced skin and light.

## recipe_obsession — One Obsession recipe
Epsilon Illustrious line (NOT v-pred): Euler A, CFG 3-6, clipskip 2. "masterpiece, best quality, [booru tags], [rating tag]". <oneobsession19-xl> (v19) = brighter 2D/3D balance; <oneobsession-bold20-xl> = bolder contrast; Mature line (<oneobsession-mature7eps-xl>) leans adult. Keep negatives short Illustrious-style: [[lowres, worst quality, bad anatomy, watermark]].

## recipe_rouwei — RouWei recipe
<rouwei080-xl> is the v-pred build: plain Euler, 20-28 steps, CFG 3-5, NO Karras, ~1MP at any aspect ratio (multiples of 32). Its superpower is danbooru ARTIST tags — "by [artist]" blends styles strongly; quality prefix "masterpiece, best quality". Flat or gray output → switch to the epsilon build <rouwei-epsilon06-xl> (Euler A, CFG ~7). Skip artist tags when a style LoRA is stacked.

## recipe_miaomiao — MiaoMiao Harem recipe
Illustrious-based 1.x line (<miaomiao-harem195-xl>): Euler A, 30 steps, CFG 3.8-6, clipskip 2. Creator prefix: "masterpiece, best quality, absurdres, newest, very aesthetic, amazing quality". Specialty: multi-girl/group scenes — "3girls, [per-girl hair/outfit tag clusters]" stays coherent better than most models. Semi-real skin branch <miaomiao-realskin1p3-xl>. Gotcha: the newest Anima-architecture builds are not hosted; stay on the 1.x tokens.

## recipe_ntrmix — current Illustrious merges (NTR MIX / Amanatsu / JANKU)
All run the standard Illustrious lane: Euler A, 25-30 steps, CFG 5-7 (Amanatsu is happy down to 4.5), clipskip 2, masterpiece prefix, short negatives. <ntrmix-xiii-xl>: glossy finished NSFW shading. <amanatsu2-xl>: delicate detailed linework. <janku6p9>: balanced mega-merge (NoobAI + RouWei lineage) — a good default when style drifts elsewhere.

## recipe_nova — Nova family recipe (martineux)
All booru-tag models. Anime (<nova-anime14-xl>): Euler A, CFG 4-6, prefix "masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest"; add "depth of field, volumetric lighting" for polish. Orange (<nova-orange12-xl>): vivid palette. Reality (<novareality5-xl>): photoreal from booru tags — add "photorealistic" to the prefix, 20-30 steps, CFG 4-6. 3DCG (<nova3dcg9-xl>): Euler A, 50 steps, CFG 2 + bright SDXL VAE. Unreal (<nova-unreal2-xl>): cinematic semi-real.

## recipe_cartoon — Western Cartoon 2.0 / Nova Cartoon recipe
Illustrious cartoon lane: Euler A, 20-30 steps, CFG 3-5 (use 4), clipskip 1-2. "masterpiece, best quality, [booru tags], western cartoon style, bold lineart, flat colors, cel shading, [scene]". <western-cartoon2-xl> = expressive modern western-animation (Event Horizon Cartoon v2.0 by ElectricDreams); <nova-cartoon6-xl> = TV-cartoon sibling. The style also exists as a LoRA for other bases: <western-cartoon-xl:0.6>. Gotchas: never put "cartoon" in the negative here; CFG 6+ over-inks the lines.
