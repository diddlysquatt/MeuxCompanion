# Pirate Diffusion Character Tool

Last updated: 2026-05-29

Purpose: give LillyCompanion and future character/tool prompts a grounded local reference for sending image requests to Pirate Diffusion / Graydient through Telegram.

## Routing Policy

Default to the skill route unless the user asks for manual control:

```text
// <natural-language image request>
```

Use manual render only when the app/user wants explicit parameters:

```text
/render <positive prompt> [[negative prompt]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras /images:1
```

Preferred manual route for selectable model concepts:

```text
/render <sdxl-family-concept> <positive prompt> [[negative prompt]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras /images:1
```

`/images:` is controlled by the app menu and is clamped to 1-8. Do not append `/project:`; the Telegram bot currently rejects it as an unknown command.

Preferred workflow routes distilled from successful Pirate histories:

```text
/workflow /run:any2real /size:864x1280 <photorealistic positive prompt>
/workflow /run:zimage-turbo /size:832x1216 /images:1-8 <casual realistic positive prompt>
```

Use `any2real` for polished photoreal/editorial results. Use `zimage-turbo` for faster realistic scene drafts that can be upscaled after a good composition appears. These workflows use Pirate's built-in model stack, so the model/concept dropdown is intentionally ignored for the base workflow command.

Default sampler/profile routing, grounded in Graydient's current public docs:

- SDXL/realistic/semi-real: `/sampler:dpm2m /karras /nofix /steps:30 /guidance:6`.
- SDXL base also sends `/clipskip:2`, matching Graydient's documented "safe" Clip Skip 2 guidance.
- Fast/light concepts such as `<realvis4light-xl>`, `<juggernaut11light-xl>`, and `<boltning-xl>`: `/sampler:dpm2m /karras /steps:10 /guidance:2`, with refiner allowed instead of forcing `/nofix`.
- Illustrious/NoobAI/Pony-style hybrids: `/sampler:k_euler_a /nofix /steps:28 /guidance:5 /clipskip:2`, score tags enabled in the prompt family, no Karras.
- Animagine/legacy anime: `/sampler:k_euler_a /nofix /steps:28 /guidance:5 /clipskip:2`, no Karras.
- LCM/fast routes are the only default exception: use `/sampler:lcm /steps:8-12 /guidance:2-4 /nofix` only when the selected concept is actually an LCM/Lightning/Turbo-style concept.

The app sends these as structured job fields, not just UI copy, so the backend command uses the same visible defaults the menu shows.

Do not use Midjourney flags such as `--ar`, `--v`, `--s`, or `--style raw`. Pirate uses slash parameters like `/size:`, `/steps:`, `/guidance:`, `/seed:`, `/project:`, `/sampler:`, and `/karras`.

Reference behavior: text-only Telegram renders can preserve character direction through visual notes and model/LoRA triggers, but they do not fully lock a face. When the app has a selected local reference asset, the Telegram bridge should upload it first:

```text
/upload /new:lc_character_asset
```

Use a compact alphanumeric upload name. The bot rejected underscore-heavy names like `lc_jane_asset_001` during live testing.

Then it should send the documented edit/init-image command:

```text
/edit <positive prompt> /initimage:lccharacterasset
```

Use this reference path for remix/edit/look-preservation work. Live testing on 2026-05-28 showed that invalid upload names cause the follow-up command to fail with `unknown /initimage:name`, so treat upload-name validation as part of the reference workflow. For exact likeness beyond reference editing, prefer a trained identity concept/LoRA or a Graydient-supported identity workflow rather than reintroducing local RunPod/FAL image routes.

## Character Prompt Rules

Use visual identity only: visual notes, avatar prompt, active look, outfit, scene, expression, and user image request.

Do not include private creator notes, raw memory, chat history, local file paths, API keys, or full relationship/roleplay prompts.

Always add identity/quality guardrails:

```text
same person across images, consistent face, consistent hair, consistent body type, natural expression, coherent anatomy
```

For normal companion images, force a single subject unless the user explicitly asks for a group:

```text
single complete subject per image, one person only, no duplicate versions, no character sheet, no split view
```

Default framing should avoid face-only closeups. Do not stack mutually exclusive framing phrases. If the user asks for full-body/head-to-toe, remove medium-shot, waist-up, cowboy-shot, and upper-torso phrases before sending:

```text
medium-shot composition, shoulders and upper torso visible, hands or body language visible when possible, waist-up, cowboy-shot, three-quarter body, or full-body framing unless the user explicitly asks for a close-up, not a face-only crop, not an extreme close-up
```

For anime, Illustrious, Animagine, and NoobAI routes, prefer concise tag-first framing instead of realistic camera prose:

```text
1girl, solo, full body, standing, looking at viewer, centered composition, simple background, head to toe, full-length, arms visible, hands visible, legs visible, feet visible
```

Use `832x1216` for full-body anime/NoobAI renders unless the user explicitly chose a size. Avoid square full-body outputs for these routes because they are more likely to crop, collage, or create floating body parts.

## Prompt Kits From Strong Histories

The successful prompt histories share reusable structure. Store the structure, not raw private prompt logs:

- Photo/editorial kit: subject identity, pose/framing, outfit/props, environment, lighting, lens/depth-of-field feel, material/detail pass, and a compact negative block.
- Any2Real kit: `photorealistic cinematic/editorial photograph`, one confirmed adult woman, same person across images, realistic skin texture with pores and natural imperfections, individual hair strands, realistic fabric texture, sharp focus, cinematic or natural light, natural anatomy, no anime features, no plastic skin.
- Lifestyle identity kit: same person as reference, new pose and new composition, medium-full body shot, soft natural light, shallow depth of field, realistic skin/hair/fabric/environment detail.
- Flash/night kit: high quality realistic flash photo, hard flash or night ambience, realistic skin, gritty/candid styling, clear single-subject composition.
- Anime kit: tag-first prompt, score tags for NoobAI/Illustrious/Pony-style concepts, one character only, medium or full-body framing, clean linework, expressive face, coherent pose, negative tags for duplicate bodies, cropped body parts, bad hands, childlike proportions, text, watermark, and collage.

Do not over-stack mutually contradictory camera terms. If full body is requested, do not also send close-up, face focus, medium closeup, or waist-up unless the user explicitly asks for that contradiction.

## Model and Concept Lookup

Pirate concepts change over time. Do not invent exact trigger names. Use these searches and pin exact triggers only after the bot confirms them:

```text
/concept /search:realvis
/concept /search:realistic vision
/concept /search:juggernaut
/concept /search:epicrealism
/concept /search:illustrious
/concept /search:animagine
/concept /search:noobai
/concept /search:waifu
/concept /search:realcartoon
/concept /search:dreamshaper
/concept /search:rev animated
/concept /search:hyperrealistic-detail
```

Concepts use angle brackets. Slash-prefixed text is reserved for commands and parameters. Correct:

```text
/render <animagine4-xl> 1girl, solo, high quality anime character art, three-quarter body framing
```

LoRA-style add-ons stack the same way as other Graydient concepts: put more angle-bracket tokens after the base concept. Use weights conservatively:

```text
/render <animagine4-xl> <beautiful-anime-xl:0.35> <hyperrealistic-detail-xl:0.25> high quality character art /images:4
```

Keep extra LoRA weights low, usually around `0.2` to `0.5`, because heavy stacks can overpower character likeness or base-model style.

Default parameter profiles used by the app:

- Realistic SDXL / RealVis / EpicRealism / CyberRealistic / Juggernaut: `/steps:30 /guidance:4.5 /sampler:dpm2m /karras`, with `/clipskip:2` for SDXL concepts. Do not force `/nofix` on these unless a specific concept needs it.
- Realistic light models such as RealVis Light, Juggernaut Light, and Boltning: `/steps:10 /guidance:2 /sampler:dpm2m /karras`, no forced `/nofix`.
- Nova 3DCG 9: `/vae:GraydientPlatformAPI__bright-vae-xl /steps:50 /guidance:2 /sampler:k_euler_a /karras /nofix /clipskip:2`. This is the current LillyCompanion default because the model plus Bright VAE combination has produced the strongest toon-real outputs.
- PhotoP0rn / PhotoP0rn 3: `/steps:40 /guidance:4 /sampler:k_euler_a /karras /nofix /clipskip:2`.
- Semi-real / RealCartoon: `/steps:30 /guidance:6 /sampler:dpm2m /karras`.
- WAI / Hassaku / Prefect Illustrious/Pony anime: score tags on, tag-first prompt grammar, `/steps:30 /guidance:6 /sampler:k_euler_a /nofix /clipskip:2`, no Karras.
- Generic Illustrious / NoobAI / Pony-style hybrids: score tags on, tag-first prompt grammar, `/steps:28 /guidance:5 /sampler:k_euler_a /nofix /clipskip:2`, no Karras.
- PonyRealism: score tags on, tag-first prompt grammar, `/steps:30 /guidance:6 /sampler:dpm2m /karras /clipskip:2`, no forced `/nofix`.
- Animagine / older anime: anime tag grammar, `/steps:28 /guidance:5 /sampler:k_euler_a /nofix /clipskip:2`, no Karras.
- LCM or other fast draft routes are special cases: use low steps and low guidance only when the selected concept is actually an LCM/fast concept.

Incorrect:

```text
/render /Animagine high quality anime character art
```

## Curated Concept Catalog

Live `/concept /search` checks were refreshed on 2026-05-29 and saved in `data/pirate_results/concept_search_2026-05-29_045930.json`. The app dropdown focuses on SDXL, Illustrious, Animagine, NoobAI, Pony/hybrid, realistic SDXL, semi-real, and helper concepts, with newer/better-looking variants first and older fallbacks lower. Only concepts with confirmed angle-bracket tokens are selectable in the app; researched entries without confirmed Pirate tokens stay documented but hidden so they cannot generate `unknown /model` or `unknown /project` style failures.

SDXL base and utility:

- `<sdxl>` - clean base SDXL route.
- `<inpaint-sdxl>` - edit/remix route.
- `<pop-art-style-sdxl-xl>` - graphic SDXL style.

Illustrious:

- `<wai-nsfw12-ill-xl>` - current WAI Illustrious pick; concise booru tags, Euler A.
- `<hassaku-ill12-xl>` - bright clean Hassaku Illustrious route.
- `<prefect-ill2p-xl>` - confirmed Prefect Illustrious fallback.
- `<illustrious-guided-xl>` - first Illustrious pick.
- `<wai-nsfw7-ill-xl>` - older WAI Illustrious fallback.
- `<jibmix-ill2-xl>` - working-history Illustrious trigger.
- `<duelpony-animix-xl>` - working-history anime/Pony hybrid.
- `<copycat-illustrious-xl>` - flexible modern anime output.
- `<illustrious-ponymix2-xl>` - hybrid anime route.
- `<illustrious-crystal-xl>` - polished illustration variant.
- `<illustriouspencil-xl>` - softer sketch/illustration variant.
- `<cyberillustrious-xl>` - sharper hybrid look.

Animagine:

- `<animagine4-xl>` - newest Animagine trigger found.
- `<aesthetic-animagine-xl>` - prettier/polished character output.
- `<boleromix2-animagine4-xl>` - richer Animagine 4 mix.
- `<animagine31-xl>` - reliable older fallback.
- `<animagine3-xl>` - legacy fallback.

NoobAI:

- `<noobai135v3-xl>` - first NoobAI pick.
- `<coco-noobai-xl>` - confirmed current Coco NoobAI token.
- `<yomama-noobai25d-xl>` - working-history NoobAI/2.5D trigger.
- `<noobai-xl>` - base NoobAI XL trigger.
- `<noobai-epsilonpred1-xl>` - detailed anime variant.
- `<mistoonanime-noobai-xl>` - toon/anime mix.
- `<3d-style-for-noobai-xl>` - 3D-leaning style.
- `<somestyles-noobai-xl>` - style mixer.
- `<noobai-detailer-xl>` - NoobAI detail helper.
- `<noobai-kyouan-xl>` - fresh NoobAI style variant.
- `<noobai-collection-xl>` - broad NoobAI collection trigger.

Pony / hybrid:

- `<ponyrealism23ultra-xl>` - current PonyRealism pick.
- `<prefect5-xl>` - current Prefect Pony pick.
- `<prefect4-xl>` - older Prefect Pony fallback.
- `<ponyrealism22-xl>` - PonyRealism fallback.
- `<pony-realism-enhancer2-xl>` - helper-style Pony realism trigger.

Realistic SDXL:

- `<realvis5-xl>` - Realistic Vision 5 SDXL.
- `<realvis51>` - RealVis 5.1 trigger from the latest search.
- `<realvis4light-xl>` - lightweight RealVis route seen in working histories.
- `<juggernaut11light-xl>` - lightweight realistic route seen in working histories.
- `<juggernaut-ragnarok-xl>` - current Juggernaut trigger.
- `<juggernaut-cinema2-xl>` - cinematic Juggernaut variant.
- `<juggernaut9light-xl>` - fast Juggernaut fallback.
- `<realvis4-xl>` - older Realistic Vision fallback.
- `<epicrealism9-xl>` - newest EpicRealism search result.
- `<epicrealism-vxv-xl>` - recent EpicRealism variant.
- `<epicrealism8-xl>` - recent EpicRealism fallback.
- `<epicrealism-light-xl>` - lighter/faster EpicRealism route.
- `<cyberrealistic8redux-xl>` - newest CyberRealistic search result.
- `<cyberreal1p1-xl>` - CyberRealistic-family variant.
- `<cyberreal2-xl>` - older CyberReal fallback.

Semi-real:

- `<realcartoon-real8>` - semi-real character route.
- `<realcartoon3d-11>` - 3D semi-real character route.
- `<realcartoonpony-xl>` - semi-real/anime bridge.

Helpers and older fallbacks:

- `<hyperrealistic-detail-xl>`, `<detail-enhancer>`, `<extreme-detail-xl>`, `<skin-hair-detail>`, `<hair-detailer>` - detail helpers.
- `<diving5plus-xl>` - helper concept seen in working histories; keep conservative.
- `<masterpiece>`, `<zuki-bestanime-xl>`, `<beautiful-anime-xl>` - anime quality helpers.
- `<anything-xl>`, `<av45>`, `<av3>` - older anime fallbacks.

## Upscale and Post-Processing

Use as reply commands to a generated image:

```text
/highdef
/facelift /photo
/facelift /anime
/workflow /run:upscale-supir
/workflow /run:upscale-pid
/workflow /run:upscale-remacri
/workflow /run:upscale-srpo
/download
```

Recommended order:

1. Generate near native resolution.
2. Treat the first Telegram image as a preview unless it comes back at full resolution.
3. Reply `/download` to retrieve the uncompressed file before importing into Look Studio.
4. Reply `/highdef`, `/workflow /run:upscale-pid`, `/workflow /run:upscale-remacri`, `/workflow /run:upscale-srpo`, or `/workflow /run:upscale-supir` when the preview is good but too small.
5. Reply `/facelift /photo` for realistic portraits or `/facelift /anime` for illustrated/anime images.

Upscale choice:

- `upscale-pid`: photo-oriented final pass after strong Any2Real outputs.
- `upscale-remacri`: clean enlargement that usually preserves the source better than creative restoration.
- `upscale-srpo`: low-change preservation pass when the source is already good.
- `upscale-supir`: stronger restoration, useful when the source needs more creative cleanup but can drift.

Telegram display media is often compressed. The app marks undersized or tiny returned files as `preview` quality and warns the user to download/upscale before using them as canonical visual assets.

## App Integration

LillyCompanion should:

- Intercept explicit chat image requests such as `/image`, `/img`, `/pirate`, `/render`, and natural requests like “generate an image of...”.
- Open the Pirate image editor instead of silently sending the job. The user can pick model/style/count/framing, ask the companion to draft the prompt, edit it, then generate.
- Send the job to the Telegram bridge when the bridge is authorized.
- For reference jobs, upload the selected local asset with `/upload /new:name`, using an alphanumeric name, then send `/edit ... /initimage:name`.
- For chat-triggered character images, send text-only by default. Attach the active stage image only when the user explicitly enables the reference-image checkbox, so Pirate does not accidentally turn every new image into an edit/remix job.
- Show the job in chat immediately.
- Queue Telegram sends behind any active Pirate Telegram job. Do not stack multiple new prompts into the bot while a prior render is still waiting for results.
- Refresh returned Telegram media into local Pirate job assets.
- Surface Telegram text errors like unknown concepts instead of waiting forever.
- Keep Pirate job history filtered to the active character.
- Cap displayed returned images to the job's `/images:` count so old bot replies do not pollute the current job.
- Let the user reply to a selected returned image with safe post-processing commands: `/highdef`, `/facelift /photo`, `/facelift /anime`, `/workflow /run:upscale-supir`, or `/download`.
- When the user chooses a Finish option in the image menu, store it as job metadata and send it automatically once the first Pirate result arrives; never inject it into the image prompt.
- Import final selected outputs into Look Studio as drafts, not active looks.
- Keep generated images visible both in chat and in Look Studio.

## 2026-06-10 Live Concept Verification (scripts/pirate_concept_search.py)

A live verification harness now exists: `python scripts/pirate_concept_search.py <term> [...]` sends `/concept /search:<term>` to the bot through the app's existing Telethon session and prints the replies (`--raw` sends verbatim commands like `/concept /recent`; `--urls` also prints the per-concept info links). Full transcript: `output/research/concept-search-results.txt`.

### Country Western 2.0 — SOLVED: it is "WESTERN CARTOON 2.0" (`<western-cartoon2-xl>`)

The round-1 hunt failed because the name was misremembered. The real model is **WESTERN CARTOON 2.0** — found live on 2026-06-10 via `/concept /search:western cartoon` as base token `<western-cartoon2-xl>`. `/concept /recent` maps it to Civitai 2331368: **"Event Horizon Cartoon — Western Cartoon v2.0" by ElectricDreams, an Illustrious checkpoint** (the "EH" heart logo on the promo poster = Event Horizon; red-hooded white-haired girl holding a cat, tagline "next level cartoon style"). Creator settings: Euler a, 20-30 steps, CFG 3-5, clip skip 1-2 (DMD2-LoRA fast lane: LCM, 12 steps, CFG 1-1.5). Wired into the catalog as `western_cartoon2` with a dedicated render-defaults branch (Euler A / 28 steps / CFG 4 / clipskip 2 / nofix) plus the style-LoRA preset `<western-cartoon-xl:0.6>`. `suggestConceptForRequest` now routes "cartoon" requests here instead of the anime lane. The old round-1 search log (country/cowboy/honkytonk/etc.) remains in `output/research/concept-search-results.txt` for the record; `<partist-realwestern>` stays as the photoreal-western base.

### Newly live-verified base tokens (now wired in pirateConceptCatalog.ts)

- Lustify line: `<lustify7-xl>` newest (NO v8 token), `<lustify6-olt-xl>`, `<lustify5-endgame-xl>`, `<lustify4dmd-xl>`
- bigASP: `<bigasp2-xl>`, `<bigasp-xl>`, merge `<bigasp2lustify-xl>`
- BigLust: `<biglust16-xl>`, `<biglust15-xl>`, LoRA `<biglust-lora-xl>`
- epiCRealism XL: `<epicrealism-xl>` (no Pure_fix build; also finalkiss/lastfame/zeus/5-ultimate)
- CyberRealistic XL: newest is `<cyberreal57-xl>` (v10 NOT hosted); Pony branch `<cyberrealpony18-xl>` (also 13/8)
- WAI: `<wai-nsfw15-xl>` newest (v17 NOT hosted), `<wai-nsfw14-xl>`, `<wai-nsfw12-ill-xl>`, realistic `<wai-real10-xl>`
- Hassaku: `<hassaku3p4-xl>` newest 3.x (also `<hassaku3p3-xl>`, `<hassaku31-xl>`)
- Illustrious official 2.0: `<illustrious2-xl>`; NoobAI EPS 1.1: `<noobai-epsilon1p1-xl>`
- One Obsession: `<oneobsession19-xl>`, `<oneobsession-bold20-xl>`, `<oneobsession18-xl>` (semi-real), `<oneobsession17red-xl>`, Mature line `<oneobsession-mature7eps-xl>`/`-mature4`/`-mature3` — CORRECTION: Mature line is EPS Illustrious per Civitai 1368727, NOT v-pred; no live v-pred One Obsession token exists
- Mergestein: `<mergestein-reborn-xl>`, `<mergestein-animuplus-xl>`, `<mergestein-uncannyr2-xl>`
- RealCartoon: `<realcartoon6-xl>` (XL; no V7), `<realcartoon-real12>`, `<realcartoon3d-17>`, `<realcartoonpony28d-xl>`
- RealVis: `<realvis6>` is live (newest line)
- Fluxed Up: `<fluxedup5-flux>`, `<fluxedup24-flux>` (Civitai 11.x NOT hosted)
- Flux/Z-Image/Qwen: `<qwen>` base + `<qwen-edit>` instruct live; Z-Image family uses the `-zit` suffix (LoRAs only surfaced); Pony V7 base still has NO live token (only `<duc-pony7-xl>` merge); HiDream: nothing found
- ZavyChroma: `<zavychroma10-xl>` (6-10 hosted). The actual Chroma base has no token — only `-chroma` suffixed LoRAs

### Sampler/Karras + prefill rules (applied to frontend defaults AND backend profile)

- Karras is only honored by `dpm2m`, `upms`, `k_euler`, `heun`. It does NOTHING with `k_euler_a`, so no profile pairs Euler A with `/karras` anymore (Nova 3DCG 9/Illus and PhotoP0rn kept their sampler/steps/CFG; only the junk flag was dropped).
- V-pred rules unchanged: plain `k_euler`, no Karras, CFG 4, clipskip 2.
- score_9/score_8_up/score_7_up prefills are PONY-only (Pony bases, PonyRealism, CyberRealistic Pony, Prefect Pony). Illustrious/NoobAI (incl. WAI, Hassaku, One Obsession) now get `masterpiece, best quality, amazing quality` instead.
- LoRA weights: range -2..2, default 0.7 when omitted, 0.4-0.7 typical, character LoRAs 0.25-0.5, stack max 1-3. Every PIRATE_LORA_PRESETS entry declares compatibleCategories so helpers only attach to compatible model families.
- Hand-fix trick from docs: load bad-hand embeddings negatively, e.g. `[[<bad-hands-v5:-1>]]`, `[[<negative-hands:-1.5>]]`.
Late addition (search:biglust): newest BigLust is `<biglust17-xl>` (wired); also live: `<reallybiglust97-xl>`, `<biglustydonutmix12-xl>`.

## 2026-06-10 Round 2: newest-model sweep + MODEL RECIPES

### New live-verified bases wired into pirateConceptCatalog.ts

- **Western Cartoon 2.0**: `<western-cartoon2-xl>` (see above) + sibling `<nova-cartoon6-xl>` (Nova Cartoon XL, Civitai 1570391)
- **RouWei 0.8**: `<rouwei080-xl>` (v-pred — plain Euler, CFG 3-5), epsilon build `<rouwei-epsilon06-xl>`, merge `<wai-rouwei-xl>`
- **Amanatsu**: `<amanatsu2-xl>` (also `<amanatsu11-xl>`)
- **JANKU**: `<janku6p9>` (also `<janku-trained6-xl>`, `<janku4-stylea-xl>`)
- **Nova family**: `<nova-anime14-xl>` (newest hosted Nova Anime IL), `<nova-orange12-xl>`, `<novareality5-xl>` (Illustrious-based photoreal; also `<novareality4-xl>`, `<nova-realityill-xl>`, `<nova-furry6b-xl>`)
- **NTR MIX**: `<ntrmix-xiii-xl>` (also XII/777/4il/35il and `<n40naillous-xl>`)
- **MiaoMiao Harem**: `<miaomiao-harem195-xl>` — 1.x line is ILLUSTRIOUS-based (verified via Civitai 934764; newest Anima-architecture builds NOT hosted); semi-real branch `<miaomiao-realskin1p3-xl>`, 3D branches also live
- **WAI Shuffle Noob**: `<wai-shufflenoob-xl>`
- **PhonyPonyPepperoni 5**: `<phonyponypepperoni5-xl>` (amateur-photo Pony)
- **URPM Pony**: `<urpm-pony-xl>` (also `<urpm-hybridpony-xl>`, legacy SD15 `<urpm13>`)
- **STOIQO**: `<stoiqo-pro-xl>`; related `<newreality4-xl>`, `<newreality-light-xl>`
- **Afrodite (Flux)**: `<afrodite-flux>` — natural-language lane, no negatives/score tags
- Not added (no live token): Flashpoint Toonforce, JANKU 7.77, Nova Anime IL v19, MiaoMiao Anima builds
- Catalog corrections: `<3d-style-for-noobai-xl>` is actually an SDXL **LoRA** per `/concept /recent` (note updated + new LoRA preset); new LoRA presets `<western-cartoon-xl:0.6>` (cartoon style) and `<boring-reality4-xl:0.5>` (candid amateur photo realism)

### MODEL RECIPES (backend/data/pirate_knowledge.md)

21 new `recipe_*` sections cover ~28 models (RealVis, Juggernaut Ragnarok, Lustify/BigLust, bigASP v2, CyberRealistic XL+Pony, epiCRealism, PhotoP0rn 3, STOIQO/Afrodite, P-Artist RealWestern, WAI, NoobAI eps+v-pred, Hassaku, Animagine 4, Pony V6/Prefect, PonyRealism/PPP/URPM, One Obsession, RouWei, MiaoMiao, NTR MIX/Amanatsu/JANKU, Nova family, Western Cartoon/Nova Cartoon). Each holds 1-3 positive prompt skeletons, LoRA pairings with weights, negatives, and gotchas, distilled from creator pages and Civitai usage research. `backend/services/pirate_knowledge.py` keyword matching was extended so a model mention OR its raw token (e.g. `<lustify7-xl>`) retrieves its recipe inside the existing 1200-char injection cap; `infer_concept_category` learned the new token families. Section ids stay lowercase+underscore only — the parser regex rejects digits.
