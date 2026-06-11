# LoRA Usage on Pirate Diffusion / Graydient AI — Research Report (June 2026)

## 1. Exact LoRA syntax in renders

Pirate Diffusion calls models/LoRAs/embeddings **"concepts"** and triggers them with **angle brackets** inside `/render` prompts. Two equivalent forms are documented:

```
/render a dog <realvis4-xl>
/render (your prompt) <lora:lora_name:0.75>
/render (your prompt) <concept-token:0.5>
```

- **Weight notation:** append `:number` after the token — `<highlands-doll:0.24>`. Civitai-style `<lora:name:weight>` is also accepted ("same syntax as Civitai").
- **Weight range:** **-2 to 2** ("The limits of weights are -2 (negative) and 2 (max)"). **Default 0.7** if no weight given (one page says 0.75 / "75% effect by default").
- **Recommended ranges:** 0.4–0.7 "typically works best" for general LoRAs; **character LoRAs as low as 0.25–0.5** for consistent-character work ("a DNA, a common ground"); effect/style LoRAs can run higher (1.0–2.0); anatomy-fix LoRAs at very low weights. Too high = "overly blurry or your people look like beef jerky."
- **Stacking:** "you can use both and many of them at once, though most people stick to **1–3** as that's easier to balance. Always use 1 base model, and add loras and inversions." Tutorial advice: "keep three or fewer LoRAs combined to avoid conflicts."
- **Family lock:** "Families are not compatible with each other. An SDXL base cannot be used with an SD15 Lora… Pony Loras work best with Pony base models."
- Two character LoRAs in one prompt usually yields **twins** — `(prompt) <char1:0.5> <char2:0.5>` is documented but inpaint is recommended instead. (Matches the SDXL twinning limit already in your memory.)
- Full real-world example (AI influencer tutorial, verbatim):

```
/render /seed:346034 /adetailer #boost /guidance:8 A portrait of a woman named Louise Betsy Jean, a 24 year old Texan American, bright orange curly hair, freckles, wearing a red dress, at a fancy restaurant in Switzerland <realvis6> <highlands-doll:0.24> )))) high quality, best quality, in focus
```

Sources: [PirateDiffusion Guide](https://graydient.ai/pirate-diffusion-guide/), [LoRA support announcement](https://graydient.ai/lora-stable-diffusion-models-now-supported/), [AI influencer tutorial](https://piratediffusion.com/creating-ai-influencer-in-stable-diffusion-tutorial/)

## 2. Browsing, finding, and importing LoRAs

**Telegram commands:**
| Command | Purpose |
|---|---|
| `/concepts` | List all available models/LoRAs with trigger words + link to visual web browser |
| `/concept /search:emma` | Search by name from Telegram |
| `/concept /recent` | Recall last-used concepts |
| `/concept /fave:concept-name` | Save to personal favorites list |
| `/concept /default:concept-name` | Set your default base model |
| `/concept /edit` | Get a secure private link to **install custom LoRAs** |
| `/makelora` | Train a personal LoRA (LoRaMaker) from a private chat |
| `/models` | Model listing (older alias) |

**Web catalog:** my.graydient.ai → Advanced editor → "Concepts" button; also piratediffusion.com/models (updated daily with preloaded LoRAs).

**Custom imports (VIP/private LoRAs):**
- Requires **Pro or Plus plan**; "no limit" on quantity, but unused LoRAs auto-archive after 3 months.
- Via `/concept /edit` you fill in: Concept Name, Prompt Token (activation keyword), Download URL, description/example image, tags + adult flag, and **Model Family** (documented choices: **SDXL, FLUX, WAN** — pick the correct one).
- **HuggingFace hotlinks recommended; Civitai direct hotlinks discouraged** ("can be deleted at any moment, or not be accessible") — i.e., download from Civitai, re-host on HuggingFace, then import.
- After install: use the token with weight `<token:0.3>` … `<token:2>` (defaults 0.7).
- Graydient also sells custom LoRA design as a service, and LoRaMaker trains LoRAs from ~20 uploaded photos.

Sources: [Private LoRA install feature](https://graydient.ai/vip-rare-loras-stablediffusion-flux-hidream-private/), [PirateDiffusion Guide](https://graydient.ai/pirate-diffusion-guide/), [LoRaMaker guide](https://graydient.ai/loramaker-instruction-guide/), [Models page](https://graydient.ai/models/)

## 3. Detailers (ADetailer-style features)

- **`/adetailer`** — flag added anywhere in a `/render` prompt: `/render /adetailer a close-up photo of a gorilla jogging in the park`. Runs **YOLO-face + YOLO-hands** detection immediately after render and redraws faces/hands/eyes when ≥70% confident. **"All or nothing, with no additional parameters"** — no face/hand selection, no strength, no detailer prompt, confidence not adjustable. Works on SD1.5 and SDXL; not applicable to `/remix`. Can subtly alter expressions/likeness.
- **`/facelift`** — phase-2 portrait upscaler/face-restorer (reply to an image). Modes: `/facelift` (default beautify), `/facelift /photo` (upscale only, no face retouch), `/facelift /anime` (illustration boost), `/facelift /size:2000x2000`.
- **`/highdef`** — quick pixel doubler, reply to image, no params.
- **`/freeu:1.1,1.2,0.9,0.2`** — experimental detailer, four 0–2 values adjusting guidance across render intervals.
- **`/nofix`** — disables the SDXL refiner noise cleanup (more color/detail, less smoothing).
- **Hand-fix "LoRA-negatively" trick:** load bad-hand embeddings at negative weight — `[[<bad-hands-v5:-1>]]`, `[[<negative-hands:-1.5>]]` — "loading poorly-rendered hands negatively produces better hands."

Sources: [Adetailer tutorial](https://piratediffusion.com/how-to-use-after-detailer-adetailer/), [Facelift guide](https://piratediffusion.com/free-image-upscaler-stable-diffusion-guide/), [PirateDiffusion Guide](https://graydient.ai/pirate-diffusion-guide/), [Boosting Quality](https://piratediffusion.com/how-to-use-negative-embeddings-stable-diffusion/)

## 4. Recommended LoRA pairings per base family

**SDXL photoreal (RealVis6, etc.) — PD's own documented stack:**
- Base `<realvis6>` (cinematic) or Photon/Lazy/Photogasm (natural) + character LoRA at **0.24–0.5** + `#boost` + `/adetailer` + `/guidance:7-8`. Guidance 12+ "improves cohesion with LoRAs"; sampler `dpm2m` recommended.
- Generic detail: **Detail Tweaker XL** (`add-detail-xl`), weight range -3…3, start **1.5**.

**Pony / Pony-realism:**
- **Pony Detail Tweaker v2** — detail/realism booster; higher weight = more detail, marginal composition impact (v1 needed "realistic, 3d" in negatives to avoid uncanny valley).
- **Realism LoRA by Stable Yogi (Pony)** — skin/texture realism, **1.0–1.3**.
- Civitai comparison ("Which Detailer to Use? (PONY)"): **Vixon's PS** and **Adjust D&PR** give strongest realism at small weights; Pony DT gives sharper detail.
- Plus zPDXL-style positive/negative embeddings + score-tag prefill (below).

**Illustrious / NoobAI anime:**
- **Smooth Detailer Booster (NoobAI/Illustrious/Pony)** — color/lighting/shadow overhaul; "the more LoRAs you use the lower the weight should be."
- **TrendCraft People's Style Detailer** — style sharpening + anatomy; most blends best at **0.4–0.6**.
- **Illustrious Detailer v2.0** — lighting/fine detail/reflections, **0.8–1.0**.
- Stack rule of thumb: default 0.4 per LoRA when stacking several.

**Flux:**
- **Amateur Snapshot Photo (spectrum0001)** — de-AI-ifies lighting/bokeh, adds skin/eye/hair detail.
- **InstaPic UltraReal** — hard-flash social-media realism, strength **0.8–1.2** (start 1.0).
- Realism LoRA by Stable Yogi also ships Flux variants (~1.0).
- On Graydient, Flux LoRAs use the same `<token:weight>` notation; FLUX is one of the three importable families.

Sources: [AI influencer tutorial](https://piratediffusion.com/creating-ai-influencer-in-stable-diffusion-tutorial/), [Pony Detail Tweaker](https://civitai.com/models/383086/pony-detail-tweaker), [Detail Tweaker XL](https://civitai.com/models/122359/detail-tweaker-xl), [Which Detailer (Pony)](https://civitai.com/articles/13634/which-detailer-to-use-pony), [Stable Yogi Realism](https://civitai.com/models/1098033/realism-lora-by-stable-yogi-pony), [Smooth Detailer Booster](https://civitai.com/models/1145743/smooth-detailer-booster-noobaiillustriouspony), [TrendCraft](https://civitai.com/models/1350877/trendcraft-the-peoples-style-detailer-noobillustrious-base), [Illustrious Detailer](https://civitai.com/models/1586731/illustrious-detailer), [Amateur Snapshot Photo](https://civitai.com/models/970862/improved-amateur-snapshot-photo-realism-style-lora-flux-spectrum0001-by-aicharacters), [InstaPic](https://civitai.com/models/2168120/instapic-ultrareal-the-authentic-social-media-lora-or-realism-flux-or-zit-or-flux-2-klein)

## 5. Negative prompt / quality-tag conventions

**Pirate Diffusion platform syntax (all families):**
- Negatives use **square brackets**, not a separate field: `[ugly, blurry]`. Stacking brackets increases weight; warning: "don't do (mutated limbs) or you will get double the mutated limbs."
- Positive emphasis: `((text))` ≈ 1.1x per paren pair.
- **Negative embeddings** (verbatim, double-bracket + negative weight): `[[<verybad-negative:-1.5>]]`, `[[<fast-negative:-1.5>]]`, `[[<bad-hands-v5:-1>]]`, `[[<bad-artist-anime:-1.5>]]`, `[[<negative-hands:-1.5>]]`.
- **Recipes (hashtag macros, browse with `/recipes`):** `#boost` = quality bundle (`<verybad-negative:-2> <fast-negative:-2> <negative-hands:-1.5>` + quality tags); `#everythingbad` loads ~20 negative inversions.

**Pony family:** prefill positives `score_9, score_8_up, score_7_up` (use at least top 3, up to top 6, at prompt start; `score_9` alone underperforms). Optional `source_anime`/`rating_safe` selectors. Negatives: `score_5, score_4` (score tags weaker in negatives) plus standard `lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, jpeg artifacts, signature, watermark, username, blurry`.

**Illustrious family:** positives `masterpiece, best quality, amazing quality` at prompt front, optionally `very aesthetic, newest`. Very sensitive to negatives (unlike Pony). Short negative: `lowres, worst quality, bad quality, bad anatomy, sketch, jpeg artifacts, signature, watermark, artist name, old, oldest`; long version adds `extra digits, multiple views, error, unfinished, displeasing, chromatic aberration, artistic error, username, scan`.

**Flux family:** no score/masterpiece tags — natural-language prompts. Flux does not natively support negative prompts or CFG ≠ 1 (workarounds like Dynamic Thresholding exist but are not a documented PD `/render` feature); rely on positive phrasing + LoRAs instead. Pirate Diffusion's bracket negatives apply to SD15/SDXL/Pony/Illustrious renders.

Sources: [Boosting Quality (PD)](https://piratediffusion.com/how-to-use-negative-embeddings-stable-diffusion/), [PirateDiffusion Guide](https://graydient.ai/pirate-diffusion-guide/), [Quick Start](https://piratediffusion.com/stable-diffusion-beginners-tutorial-quick-start/), [score_9 explained (Civitai)](https://civitai.com/articles/4248/what-is-score9-and-how-to-use-it-in-pony-diffusion), [Pony prompt tags](https://stable-diffusion-art.com/pony-diffusion-prompt-tags/), [Illustrious prompting tips (Civitai)](https://civitai.com/articles/8380/tips-for-illustrious-xl-prompting-updates), [Flux negative prompting](https://civitai.com/models/625042/flux-negative-prompting-workflows)

**Caveats:** Graydient's docs pages self-flag as possibly >30 days stale; the `/concept /edit` import families list (SDXL/FLUX/WAN) is the newest doc — Pony/Illustrious LoRAs import under the SDXL family. The `/adetailer` "no parameters" statement dates to the March-2024-era tutorial and is the latest published behavior found.
