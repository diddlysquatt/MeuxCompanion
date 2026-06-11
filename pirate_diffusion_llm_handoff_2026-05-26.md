# Pirate Diffusion / Graydient Telegram Image Generation Handoff

**Date target:** May 26, 2026  
**Plan scope:** Graydient / Pirate Diffusion **Starter**, the roughly $15.99/month plan below the video-heavy Plus tier.  
**Purpose:** give another LLM enough grounded context to generate valid Pirate Diffusion Telegram prompts and commands without hallucinating Midjourney-style flags or obsolete model choices.

---

## 0. Executive summary for the prompt-generating LLM

Use **Skills first** unless the user specifically asks for manual control. In Telegram, the most future-proof entry point is:

```text
// <natural-language image request>
```

or a known skill command such as:

```text
/flux2 <natural-language image request>
/any2real <edit instruction, when replying to an image>
```

Skills are current as of May 25, 2026, and are intended to auto-select an appropriate workflow, expand simple prompts into detailed ones, and route to models/workflows like Flux, SDXL, Qwen, Z-Image, Wan, and others. For this Starter-tier handoff, **do not route to video** unless the user explicitly says they upgraded. Video is advertised as Plus-tier unlimited, not Starter-tier.

For manual image generation, use:

```text
/render <prompt> /size:1024x1024 /steps:25-35 /guidance:5-7
```

For modern photorealism, prefer **FLUX / FLUX 2**, **Z-Image Turbo fine-tunes**, and strong current SDXL realistic checkpoints/workflows such as **Realistic Vision / RealVisXL v5 style routes** when available. Use `/concept /search:<keyword>` or the web concept browser to confirm exact trigger names. Do not invent exact concept trigger strings.

For final image cleanup/upscale, use a staged route:

1. Generate near native model resolution.
2. If needed, use `/highdef` or `/more` as a second pass.
3. For creative photoreal restoration, reply with `/workflow /run:upscale-supir ...`.
4. For final 4x enlargement, reply with `/facelift /photo`, `/facelift`, or `/facelift /anime` depending on content.

Critical anti-hallucination rule: Pirate Diffusion does **not** use Midjourney flags like `--ar`, `--v`, `--style raw`, or `--s`. Use Pirate Diffusion parameters such as `/size:1024x1024`, `/steps:30`, `/guidance:6`, `/sampler:dpm2m /karras`, `/seed:123`, `/nofix`, etc.

---

## 1. Plan scope and what is included

For this document, assume the user has the **Starter** plan, listed publicly as monthly at **$15.99** or a discounted annual-prepaid price. Starter includes unlimited images, HD image quality, unlimited SD1.5 LoRA trainer, unlimited chat bots, a Llama 8B LLM route, email/chat support, and 100GB storage.

Do not assume the Starter plan includes unlimited video. Public pricing says video models such as LTX and Wan are unlimited on the **Plus** plan. Plus also includes photo-to-video/text-to-video, MP4/GIF outputs, unlimited SDXL LoRA trainer, more LLMs, API access, and 1TB storage.

Starter-tier command generation should therefore focus on:

- Text-to-image
- Image-to-image
- Image editing
- Background removal and replacement
- Inpainting/outpainting where available
- Face swap / face push where allowed by model family
- Upscaling
- Existing public/preinstalled concepts, LoRAs, workflows, recipes, and skills
- SD1.5 LoRA training if the user specifically asks about training

Do **not** assume Starter can privately install arbitrary LoRA files. Graydient’s private LoRA install guide says on-demand private model install requires Pro or Plus, not Starter. Starter can still use preinstalled public concepts/LoRAs, and pricing lists unlimited SD1.5 LoRA trainer.

---

## 2. Activation and primary interfaces

### Telegram activation

The normal bot is:

```text
@piratediffusion_bot
```

Basic startup/debug commands:

```text
/start
/debug
/email user@example.com
```

If `/debug` shows something like “free-free”, the bot account is not fully activated. The user may need Graydient support or email activation.

### Web / Studio interfaces

Useful commands:

```text
/webui
/studio
/refine
```

`/webui` opens the web editor/dashboard. `/studio` opens newer web editors. `/refine` is useful when a Telegram render needs to be continued or edited through the web UI.

Community password commands:

```text
/community /password:somepassword
/community /password:none
```

---

## 3. Generation modes: choose in this order

### A. Skills route, best default

Use this when the user gives normal creative intent and does not need exact manual settings.

```text
// <prompt>
```

Equivalent long form:

```text
/skill <prompt>
```

Run a specific skill:

```text
/skill /run:name <prompt>
```

Known example:

```text
/flux2 A 1940s pinup girl, at size 666x444
```

Skill management:

```text
/skill /list
/skill /search <keyword>
/skill /show:name
/skill /run:name
/skill /browser
/skill /mute:name
/skill /tune
/skill /ui:name
/skills /commands
```

Use Skills because they can select workflows automatically, expand user intent into a richer prompt, and hide a lot of syntax complexity.

### B. Manual `/render` route

Use this when the user wants explicit model/control syntax.

```text
/render <positive prompt> [[negative prompt]] /size:1024x1024 /steps:30 /guidance:6
```

Example:

```text
/render photorealistic candid iPhone photo of a golden retriever sitting beside a rainy window, natural soft light, shallow depth of field [[blurry, low resolution, deformed, extra limbs, text, watermark]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras
```

### C. Workflow route

Use this when a named workflow is known.

```text
/workflow /run:workflow-name <prompt and parameters>
/wf /run:workflow-name <prompt and parameters>
```

Examples:

```text
/workflow /run:flux cinematic photo of a cat walking through neon rain /size:1024x1024
/wf /run:edit-qwen /initimage:IMAGE_ID Change the shirt to red
/workflow /run:zoomout-flux fireflies at night /slot1:200 /slot2:50 /slot3:100 /slot4:300
```

For image-to-image workflows, inspect the workflow first if possible:

```text
/workflow /show:name
```

Skills documentation explicitly warns that different workflows use different image variable names, such as `/initimage`, `/image1`, and `/image2`.

### D. Polly/custom bot route

Use this if the user wants a chatbot-style assistant to help prompt or wants a themed bot.

```text
/polly <prompt>
/polly /raw <prompt>
/bots
/bots /new
```

---

## 4. Model routing policy: newest/best routes and what to ignore

### Default modern photorealism

Try these routes first:

1. **Skill auto-route**:

```text
// <photorealistic prompt>
```

2. **FLUX 2 or FLUX skill/workflow** if available:

```text
/flux2 <prompt, at size 1024x1024>
/workflow /run:flux <prompt> /size:1024x1024
```

3. **Z-Image Turbo fine-tune skill/workflow** if it exists in the user’s current skill list. Use `/skill /search z-image` or the web model browser. Do not invent the command name.

4. **SDXL realistic checkpoint route**, such as Realistic Vision / RealVisXL v5 style concepts, when exact concept names are confirmed:

```text
/concept /search:realvis
/concept /search:realistic vision
/render <confirmed-concept-token> <prompt> /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras
```

### Fast drafts

Use high-efficiency model families tagged as Turbo, Hyper, LCM, or Lightning. These typically need much lower steps and lower guidance than classic models.

Typical command shape:

```text
/render <confirmed lightning/turbo concept> <prompt> /size:1024x1024 /steps:8 /guidance:2 /nofix
```

or with LCM sampler:

```text
/render <prompt> /sampler:lcm /guidance:1.5 /steps:6 /images:9 /size:1024x1024 /nofix
```

Use fast routes for ideation, not final renders, unless the result already looks excellent.

### SDXL balanced route

Use this when the user wants high-quality general images and model names are confirmed.

```text
/render <prompt> /size:1024x1024 /steps:25-35 /guidance:5-7 /sampler:dpm2m /karras
```

SDXL can often tolerate larger shapes than SD1.5, but do not try to render direct 4K. Generate around native size and upscale.

### SD1.5 route

Use SD1.5 only when:

- The user needs a specific SD1.5 LoRA or older checkpoint.
- The user is training or using the Starter plan’s SD1.5 LoRA trainer.
- The exact style/model only exists in SD1.5.
- The user wants cheap/fast draft work before upscaling.

SD1.5 native resolution is much lower, so keep first renders around 512x512 to 768x768. Too-large SD1.5 renders are prone to repeated subjects, double heads, and mutations.

Good SD1.5 workflow pattern:

```text
/render <prompt> /size:512x768 /steps:25 /guidance:7 /adetailer
```

Then upscale in stages.

### Anime / illustration

For anime, manga, stylized illustration, and certain stylized realism, prefer Pony / Illustrious / SDXL illustration routes if available:

```text
/concept /search:pony
/concept /search:illustrious
```

For final upscale of illustrations:

```text
/facelift /anime
```

### Product / object / logo work

Use FLUX/Flux 2 or Skills first, because FLUX is recommended by Graydient as a strong first model and has better natural-language handling and text rendering than many older Stable Diffusion routes. For consistent product work, use `/upload` and reference images, or an image-to-image/edit workflow.

### What to avoid or de-prioritize

Do not lead with these unless the user specifically asks:

- Old SD1.5 default model routes for modern photorealism.
- Older versions of a model family when a current version is available, such as old RealVisXL versions when v5-like routes are available.
- Instruct Pix2Pix-era editing if newer Flux/Qwen edit workflows are available.
- Legacy “styles” if recipes/skills/concepts are available.
- Rendering directly at 2K/4K instead of using proper upscale stages.
- Arbitrary model names copied from the internet unless `/concept /search` or the Graydient concept browser confirms availability.

---

## 5. Concepts, LoRAs, model lookup, and trigger policy

Pirate Diffusion calls models, LoRAs, textual inversions, and related assets **concepts**.

Concept commands:

```text
/concept
/concept /search:keyword
/concept /recent
/concept /fave:name
/concept /default:name
/concept /inpainting
/concept /edit
```

Use concepts by including the trigger/concept token in the prompt. Do not assume exact names. Search first.

Model composition rule:

- Usually use **one base/checkpoint**.
- Add **one to three LoRAs/inversions** max unless the user is deliberately experimenting.
- Do not mix incompatible model families. FLUX LoRAs go with FLUX; SDXL LoRAs go with SDXL; SD1.5 LoRAs go with SD1.5, etc.
- LoRA weights are commonly controlled around 0 to 2, with defaults around 0.7 when unspecified in Graydient private install examples.
- Excessive LoRA weight can glitch or overpower the base image.

Negative inversions can be used as negative prompt concepts, generally in square brackets, with sensible low-to-moderate influence.

Starter limitation:

- Public/preinstalled concepts and LoRAs are usable if present.
- Private installation of arbitrary LoRA files is a Pro/Plus feature, not Starter.
- Starter includes unlimited SD1.5 LoRA training, but do not assume SDXL LoRA training on Starter.

---

## 6. Prompt syntax rules

### Positive and negative prompts

Round parentheses emphasize positives:

```text
((high quality, photorealistic, natural light))
```

Square brackets emphasize negatives:

```text
[[low resolution, blurry, deformed, extra fingers, watermark, text]]
```

Do not overdo brackets. Too much weight can reduce creativity or cause glitches.

### Word order

Put the most important things near the beginning:

```text
/render candid iPhone photo of one young woman in a red summer dress standing in a sunny garden, natural expression, soft afternoon light, shallow depth of field [[blurry, deformed, extra limbs, watermark]] /size:1024x1024
```

Good order:

1. Camera/style/medium
2. Main subject count and identity
3. Action/pose
4. Setting/background
5. Lighting/lens/mood
6. Quality/negative controls
7. Parameters

### Long prompts

Default parser is most compatible but may hit a roughly 77-token prompt interpretation limit. Use `/lpw` for longer prompts, but avoid combining LPW with heavy weight syntax, remix, LCM, or lots of LoRAs. Use `/parser:new` for explicit weights like `(blue cat:0.8)` and negative weighted blocks, but do not combine `/parser:new` with `/lpw`.

```text
/render <long prompt> /lpw /guidance:6
/render (blue cat:0.8) [(red dog:1.4)] /parser:new
```

### Translation

For non-English prompt input:

```text
/render /translate un perro muy guapo
```

---

## 7. Core parameter cheat sheet

```text
/size:1024x1024       Exact dimensions
/portrait             Portrait preset
/tall                 Tall preset
/landscape            Landscape preset
/wide                 Wide preset
/seed:123456          Reproduce a render if prompt/model/settings match
/steps:30             Diffusion steps
/guidance:6           CFG guidance
/images:4             Number of images
/sampler:dpm2m        Sampler choice
/karras               Karras scheduler modifier for compatible samplers
/sampler:lcm          Fast low-step sampler route
/nofix                Disable SDXL refiner/high-res fix where relevant
/vass                 SDXL HDR/composition/color assist
/vae:<vae-name>       VAE override
/clipskip:2           Clip skip, often useful for anime/older routes
/adetailer            Face/hand/eye detail pass for SDXL/SD1.5
/freeu:1.1,1.2,0.9,0.2 FreeU quality tweak
/project:name         Organize outputs into project folder/topic
/format:png           Request PNG where supported
```

Safe default manual SDXL-ish render:

```text
/render <prompt> [[low resolution, blurry, deformed, watermark, text]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras
```

Fast draft route:

```text
/render <prompt> /size:1024x1024 /steps:8 /guidance:2 /nofix
```

---

## 8. Reference images, uploads, image editing, and ControlNet-style controls

### Upload reusable images

```text
/upload /new:mydog
/upload /show:mydog
/upload /search:mydog
/upload /list
```

Use uploaded images in workflows/editing:

```text
/edit make him into a cat /initimage:mydog
/wf /run:edit-qwen /initimage:IMAGE_ID Change the shirt to red
```

### Edit images

Reply to an image:

```text
/edit remove the background and put a purple hat on him
```

Skill route can infer edits:

```text
// remove the background and put a purple hat on him
```

Manual workflow examples:

```text
/workflow /run:edit-kontext-flux add fireworks to the sky
/wf /run:edit-qwen /initimage:IMAGE_ID Change the shirt to red
```

Keep edit prompts simple and direct.

### Compose regional scenes

Use `/compose` for region-based composition. It works best with larger canvases and one final image. Good for assigning prompts to zones such as background, bottom, top, etc.

```text
/compose <regional prompt instructions>
```

### Blend/reference images

Create controls first:

```text
/control /new:chicken
/control /new:zelda
```

Then blend:

```text
/render /blend:chicken:1 /blend:zelda:-0.4 <prompt>
```

Optional controls:

```text
/blendnoise:0.25
/blendguidance:0.7
```

### ControlNet-style command set

Common control modes include contours, depth, edges, hands, pose, reference, segment, skeleton, and face-oriented controls.

```text
/control /new:name
/control /show:name
/render <prompt> /control:name /cg:0.3
```

`/cg` is control guidance; practical values often sit around 0.1 to 0.5, but the full supported range is broader.

### Face swap / face push

Face swap is a reply command:

```text
/faceswap myfavoriteguy2
/faceswap /strength:0.5 myfavoriteguy2
```

Face push can be used during render, but it is described as experimental and SD1.5-realistic-model-specific:

```text
/render <prompt> /facepush:myfavoriteguy2
```

If facepush fails, render first and use `/faceswap` afterward.

---

## 9. Upscaling and restoration

### Core rule

Do **not** render direct 4K as the first step. Generate near native resolution, then upscale.

Native-ish starting points:

- SD1.5: 512x512 to 768x768, then upscale.
- SDXL: 1024x1024, or modest non-square shapes such as 1200x800.
- FLUX/modern workflows: use the skill/workflow’s native recommendation; 1024-ish is usually safer than direct huge renders.

### `/highdef`

Quick pixel doubler/high-res fix style command. Reply to a generated image:

```text
/highdef
```

Use case: quick upscale from standard low-res output. It has no parameters. Official docs describe it as a convenience command; `/more` gives more control.

### `/more`

Reply command for variations and second-phase upscaling:

```text
/more
/more /size:1300x1300 /images:2
/more /strength:0.4 /guidance:6 /size:1300x1300
```

Use `/more` when you like the image but want variations or a controlled second pass.

### SUPIR route

SUPIR is a creative, SDXL-style upscaler/restoration workflow. It can add details that were not in the original. Best for photoreal restoration and high-quality creative upscales, but it may alter fidelity.

Reply to an image:

```text
/workflow /run:upscale-supir
```

With prompt guidance:

```text
/workflow /run:upscale-supir high quality, intricate details, iphone photo [[anime, illustration]]
```

With SUPIR guidance mapped to `/slot1`:

```text
/workflow /run:upscale-supir /slot1:0.7 high quality, intricate details, iphone photo [[anime, illustration]]
```

Use one image at a time. SUPIR is computationally heavy.

Recommended SUPIR prompts:

Photo restoration:

```text
/workflow /run:upscale-supir /slot1:0.7 high quality, realistic photograph, natural skin texture, detailed hair, clean shadows, subtle film grain [[anime, illustration, waxy skin, overprocessed, plastic, blurry]]
```

Candid phone photo:

```text
/workflow /run:upscale-supir /slot1:0.65 candid iPhone photo, natural texture, realistic lighting, preserved face identity, fine fabric detail [[anime, cartoon, CGI, over-sharpened, plastic skin]]
```

Artwork/illustration:

```text
/workflow /run:upscale-supir /slot1:0.55 clean linework, high resolution illustration, crisp edges, rich color, preserved composition [[photo, blur, muddy detail]]
```

### `/facelift`

Final 4x upscaler family. Reply to an image:

```text
/facelift
/facelift /photo
/facelift /anime
/facelift /size:2000x2000
/facelift /strength:0.6
```

Use:

- `/facelift` for realistic portrait photographs when face enhancement is desired.
- `/facelift /photo` for landscapes, objects, or natural-looking portraits where you do not want face smoothing.
- `/facelift /anime` for illustrations, anime, line art, and non-photo art.

Typical final chain:

```text
/render <prompt> /size:1024x1024 /steps:30 /guidance:6
(reply) /workflow /run:upscale-supir /slot1:0.7 high quality, realistic photograph [[anime, blurry]]
(reply) /facelift /photo /size:3000x3000
```

### RealSR / Real-ESRGAN note

Public Graydient docs confirm multiple upscalers and workflow-based upscaling, but I did not find an official public Pirate Diffusion command named exactly `RealSR` as of this research pass. RealSR and Real-ESRGAN are real external upscaler families: RealSR is the real-world super-resolution method based on kernel estimation/noise injection, and Real-ESRGAN is a practical general image/video restoration family.

If the user specifically asks for RealSR/Real-ESRGAN inside Pirate Diffusion, do this instead of hallucinating:

1. Search/browse upscaler workflows in the current Graydient UI or ask the bot for workflow names.
2. Inspect the exact workflow with:

```text
/workflow /show:name
```

3. If no RealSR/Real-ESRGAN workflow is available, choose:

- SUPIR for creative photoreal restoration.
- `/facelift /photo` for cleaner conservative photo upscaling.
- `/facelift /anime` for illustration/linework.

---

## 10. Inpainting, outpainting, background, describe, and utility commands

### Inpaint / generative fill

Usually opens a GUI/mask tool:

```text
/inpaint <prompt>
```

Mask invert example:

```text
/inpaint /mask:MASK_ID /maskinvert a majestic view of the night sky with planets and comets
```

### Outpaint / zoom out

Newest FLUX route:

```text
/workflow /run:zoomout-flux fireflies at night
/workflow /run:zoomout-flux fireflies at night /slot1:200 /slot2:50 /slot3:100 /slot4:300
```

Slot directions are counter-clockwise, with `/slot1` meaning top.

Older SDXL route:

```text
/outpaint fireflies at night
/outpaint /side:top /blur:10 /zoom:6 /contract:50 /strength:1 the moon is exploding, fireworks
```

Check inpainting model names:

```text
/concept /inpainting
```

### Background removal and replacement

Reply to an image:

```text
/bg
/bg /anime
/bg /format:png
/bg /anime /format:png /color:FF4433
/bg /masks
```

Background replacement is multi-step: first remove background/get mask, then use inpainting or a background replace/control workflow.

### Spin

Creates rotational/turnaround style outputs; often works better after background removal:

```text
/spin
/spin /guidance:6 /steps:100
```

### Describe

Use image captioning to inspect an image:

```text
/describe
/describe /florence
```

### Download / history / prompt recovery

```text
/download
/history
/showprompt
/showprompt /history
/delete
/cancel
```

Telegram compresses images, so use `/download` when the user needs an uncompressed original.

### Vector / PNG output

```text
/format:png
/trace
```

Use `/trace` for SVG/vector-like tracing where supported.

---

## 11. Recipes, settings, loadouts, and projects

Recipes are prompt macros/templates. Browse:

```text
/recipes
```

Use a recipe hashtag with render:

```text
/render #quick <prompt>
/render #sdxlreal <prompt>
```

Common recipes mentioned in docs include examples like `#quick`, `#nfix`, `#eggs`, `#boost`, `#everythingbad`, and `#sdxlreal`. Do not over-stack recipes; one recipe is usually cleaner.

Projects:

```text
/project:client-name
```

Settings/loadouts:

```text
/settings
/settings /reset
/settings /save:name
/settings /show:name
/settings /load:name
/settings /silent:on
/settings /silent:off
```

Use loadouts for recurring model/sampler/style setups such as “realism final”, “anime draft”, or “SDXL lightning draft”.

---

## 12. Practical command templates

### Template 1: default realistic photo through Skills

```text
// Create a photorealistic candid iPhone photo of one young woman walking through a sunny city park, natural expression, soft afternoon light, realistic skin texture, shallow depth of field, at size 1024x1024
```

### Template 2: direct FLUX 2 skill if available

```text
/flux2 candid iPhone photo of one golden retriever sitting beside a rainy window, natural soft light, shallow depth of field, realistic fur texture, at size 1024x1024
```

### Template 3: manual SDXL/realistic route

```text
/render photorealistic candid iPhone photo of one golden retriever sitting beside a rainy window, natural soft light, shallow depth of field, realistic fur texture [[blurry, low resolution, deformed, extra limbs, text, watermark, CGI, cartoon]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras
```

### Template 4: fast draft route

```text
/render cinematic photo of one black cat sitting on a red velvet chair in a smoky jazz club, moody lighting, film grain [[low quality, blurry, deformed]] /size:1024x1024 /steps:8 /guidance:2 /nofix
```

### Template 5: SD1.5 LoRA/draft route

```text
/render <confirmed-sd15-concept-or-lora-token> portrait photo of one person in a leather jacket, city lights at night, shallow depth of field [[bad hands, extra fingers, deformed face, low resolution]] /size:512x768 /steps:25 /guidance:7 /adetailer
```

Then reply:

```text
/highdef
```

Then reply:

```text
/facelift /photo /size:2000x3000
```

### Template 6: SUPIR + final photo upscale

Reply to the image:

```text
/workflow /run:upscale-supir /slot1:0.7 high quality, realistic photograph, natural detail, fine hair texture, clean shadows, preserved composition [[anime, illustration, blurry, overprocessed, waxy skin]]
```

Then reply:

```text
/facelift /photo /size:3000x3000
```

### Template 7: image edit

Reply to an image:

```text
// Change the jacket to deep red leather, keep the same person, same pose, same background, realistic photo lighting
```

or manual:

```text
/wf /run:edit-qwen /initimage:IMAGE_ID Change the jacket to deep red leather while preserving the same person, pose, background, and lighting
```

### Template 8: background removal

Reply to an image:

```text
/bg /format:png
```

For illustration:

```text
/bg /anime /format:png
```

### Template 9: outpaint / zoom out

Reply to image:

```text
/workflow /run:zoomout-flux extend the scene into a wider cinematic night city street, neon signs, wet pavement, realistic perspective /slot1:50 /slot2:250 /slot3:50 /slot4:250
```

### Template 10: describe image

Reply to an image:

```text
/describe /florence
```

---

## 13. Machine-readable routing spec for another LLM

```yaml
pirate_diffusion_handoff:
  date: "2026-05-26"
  plan_scope: "Starter monthly ~15.99 USD; image generation/upscaling focus; no Plus video assumptions"

  hard_rules:
    - "Never use Midjourney flags such as --ar, --v, --style raw, --s."
    - "Use Pirate Diffusion slash params: /size, /steps, /guidance, /sampler, /seed, /images, /nofix, etc."
    - "Prefer Skills first for ordinary user requests: // prompt."
    - "Do not invent exact model, LoRA, concept, or workflow names. Search or inspect first."
    - "Do not route to video unless the user says they have Plus/video access."
    - "Do not assume Starter can privately install arbitrary LoRAs; Pro/Plus required for private install."
    - "Do not render direct 4K first; generate native-ish size then upscale."
    - "Keep SD1.5 first renders around 512-768 px on the long side unless a known workflow says otherwise."
    - "Use one base model plus at most 1-3 LoRAs/inversions for normal use."
    - "Do not combine /lpw and /parser:new."
    - "Reply commands must be used as replies to an image: /highdef, /more, /facelift, /bg, /faceswap, /remix, /describe, /download, etc."

  primary_routes:
    text_to_image_default:
      command: "// {natural_language_prompt}"
      rationale: "Skills auto-select workflow and expand prompt."
    text_to_image_flux2_if_available:
      command: "/flux2 {prompt, at size WxH}"
      lookup: "/skill /list or /skill /search flux"
    text_to_image_manual:
      command: "/render {prompt} [[{negatives}]] /size:{W}x{H} /steps:{steps} /guidance:{cfg}"
    workflow_known:
      command: "/workflow /run:{workflow_name} {prompt_and_params}"
      inspect: "/workflow /show:{workflow_name}"

  model_policy:
    photorealism:
      prefer:
        - "Skills auto-route"
        - "FLUX 2 / FLUX workflows or skills"
        - "Z-Image Turbo fine-tunes if present"
        - "Current SDXL realistic concepts such as RealVisXL v5 style routes if confirmed"
      avoid:
        - "Old SD1.5 default for modern photorealism"
        - "Old versions of realistic checkpoints when newer versions exist"
    fast_draft:
      prefer_tags: ["Turbo", "Hyper", "LCM", "Lightning"]
      settings: "/steps:4-12 /guidance:1.5-2.5 /nofix"
    sdxl_balanced:
      settings: "/size:1024x1024 /steps:25-35 /guidance:5-7 /sampler:dpm2m /karras"
    sd15:
      use_only_for:
        - "specific SD1.5 LoRA/checkpoint"
        - "Starter SD1.5 LoRA trainer outputs"
        - "drafts that will be upscaled"
      settings: "/size:512x768 or /size:768x768 /steps:25 /guidance:7 /adetailer"
    anime_illustration:
      prefer:
        - "Pony / Illustrious / SDXL illustration concepts if confirmed"
      upscale: "/facelift /anime"

  lookup_commands:
    skills:
      - "/skill /list"
      - "/skill /search keyword"
      - "/skill /show:name"
    concepts:
      - "/concept /search:keyword"
      - "/concept /recent"
      - "/concept /fave:name"
      - "/concept /default:name"
      - "/concept /inpainting"
    uploads:
      - "/upload /new:name"
      - "/upload /show:name"
      - "/upload /search:name"
      - "/upload /list"

  upscale_policy:
    quick:
      command: "/highdef"
      note: "reply command; no params; quick pixel doubler"
    controlled_variation:
      command: "/more /size:1300x1300 /images:2"
      note: "reply command; can accept strength/guidance/size"
    supir:
      command: "/workflow /run:upscale-supir /slot1:0.7 high quality, intricate details, realistic photograph [[anime, illustration, blurry]]"
      note: "reply to image; creative SDXL-style upscaler; may add details"
    final_photo:
      command: "/facelift /photo /size:3000x3000"
    final_portrait_beauty:
      command: "/facelift /strength:0.6"
    final_illustration:
      command: "/facelift /anime"

  editing_policy:
    easiest: "Reply to image with // {edit instruction}"
    manual_qwen: "/wf /run:edit-qwen /initimage:IMAGE_ID {edit instruction}"
    manual_flux_context: "/workflow /run:edit-kontext-flux {edit instruction}"
    bg_remove: "/bg /format:png"
    bg_remove_illustration: "/bg /anime /format:png"
    outpaint_flux: "/workflow /run:zoomout-flux {prompt} /slot1:{top} /slot2:{right} /slot3:{bottom} /slot4:{left}"

  prompt_quality_defaults:
    structure:
      - "medium/camera style"
      - "exact subject count"
      - "subject description"
      - "action/pose"
      - "environment"
      - "lighting/lens/mood"
      - "quality details"
      - "negative block"
      - "parameters"
    common_negative_photo: "[[low resolution, blurry, deformed, extra limbs, bad hands, extra fingers, text, watermark, CGI, cartoon, waxy skin]]"
    common_negative_illustration: "[[blurry, muddy colors, low resolution, messy linework, extra limbs, watermark, text]]"
```

---

## 14. Final practical advice to the LLM using this handoff

When generating a Pirate Diffusion command, output one clean command at a time. Do not bury three different alternatives unless the user asked for options. If using a reply command, say “reply to the image with:” before the command. If a model/workflow name is unknown, generate a lookup command first instead of guessing.

Best simple answer shape:

```text
Reply to the image with:
/workflow /run:upscale-supir /slot1:0.7 high quality, realistic photograph, natural detail [[anime, illustration, blurry, overprocessed]]
```

Best simple text-to-image shape:

```text
// Create a photorealistic candid iPhone photo of one [subject], [action], [setting], natural light, realistic texture, at size 1024x1024
```

Best manual route shape:

```text
/render [camera/style] of one [subject] [action] in [setting], [lighting], [lens/mood], [quality details] [[negative terms]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras
```

