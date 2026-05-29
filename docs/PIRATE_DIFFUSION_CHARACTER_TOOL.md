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

Use this reference path for remix/edit/look-preservation work. Live testing on 2026-05-28 showed that invalid upload names cause the follow-up command to fail with `unknown /initimage:name`, so treat upload-name validation as part of the reference workflow. For exact likeness beyond reference editing, prefer a trained identity concept/LoRA or a private RunPod/ComfyUI workflow.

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

- Realistic SDXL / RealVis / EpicRealism / CyberRealistic: `/steps:30 /guidance:6 /sampler:dpm2m /karras /nofix`.
- Realistic light models such as RealVis Light, Juggernaut Light, and Boltning: `/steps:10 /guidance:2 /sampler:dpm2m /karras`, no forced `/nofix`.
- Semi-real / RealCartoon: `/steps:30 /guidance:6 /sampler:dpm2m /karras /nofix`.
- Illustrious / NoobAI / Pony-style hybrids: score tags on, tag-first prompt grammar, `/steps:28 /guidance:5 /sampler:k_euler_a /nofix /clipskip:2`, no Karras.
- Animagine / older anime: anime tag grammar, `/steps:28 /guidance:5 /sampler:k_euler_a /nofix /clipskip:2`, no Karras.
- LCM or other fast draft routes are special cases: use low steps and low guidance only when the selected concept is actually an LCM/fast concept.

Incorrect:

```text
/render /Animagine high quality anime character art
```

## Curated Concept Catalog

Live `/concept /search` checks were refreshed on 2026-05-29 and saved in `data/pirate_results/concept_search_2026-05-29_045930.json`. The app dropdown focuses on SDXL, Illustrious, Animagine, NoobAI, Pony/hybrid, realistic SDXL, semi-real, and helper concepts, with newer/better-looking variants first and older fallbacks lower.

SDXL base and utility:

- `<sdxl>` - clean base SDXL route.
- `<inpaint-sdxl>` - edit/remix route.
- `<pop-art-style-sdxl-xl>` - graphic SDXL style.

Illustrious:

- `<illustrious-guided-xl>` - first Illustrious pick.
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
