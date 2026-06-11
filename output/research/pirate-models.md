# Pirate Diffusion (Graydient AI) Model Catalog Research — June 2026

**Doc situation up front:** piratediffusion.com now 301-redirects to https://graydient.ai/pirate-diffusion-guide/ (one giant guide page). The actual per-model concept browser (tags, previews, recommended settings) lives behind login at my.graydient.ai / cloud.graydient.ai ("Please login to your PRO account"), and their Featurebase changelog (https://piratediffusion.featurebase.app/changelog) is **empty** ("No changes published"). So the public web gives family-level info and command syntax, but NOT a per-concept settings table. Everything below is split into confirmed vs unconfirmable.

---

## 1. Current model catalog (June 2026)

### Confirmed model families advertised on graydient.ai (from https://graydient.ai/pirate-diffusion-guide/ and https://graydient.ai/ai-models-api-list/)

The 2026 marketing copy: PirateDiffusion "handles large language models like Kimi, DeepSeek, tens of thousands of image models including **Ernie, Z-Image, HiDream, Chroma, FLUX 2, Stable Diffusion 3.5, AuraFlow, Pony, and SDXL**, as well as video models like **Wan, Hunyuan and LightTricks (LTX)**."

| Family | Status June 2026 | Notes from public docs |
|---|---|---|
| **FLUX 2 / Flux.2 Klein fine-tunes** | Current flagship; "Hundreds of FLUX fine-tunes are now available" | Klein fine-tunes billed as "realistic images within seconds". Skill command `/flux2 <prompt>` exists (Skills V2). Workflow route: `/workflow /run:flux` |
| **Z-Image Turbo fine-tunes** | New 2026 photoreal star | "Flux 2 Klein and Z-Image Turbo Fine-Tunes" called out on the models page; Z-Image Turbo is tuned for realism, small enough that Graydient hosts many fine-tunes/LoRAs. **This is the most likely family for "Country Western 2.0" (see section below)** |
| **Qwen-Image (incl. Qwen-Image-Edit)** | Available via Skills/workflows | Skills route prompts to "Flux, SDXL, Qwen, Z-Image, Wan" automatically |
| **HiDream** | Hosted | Mentioned in models list + private-LoRA blog post (June 23, 2025: https://graydient.ai/vip-rare-loras-stablediffusion-flux-hidream-private/) |
| **Chroma** | Hosted | Named in guide overview only; no public settings doc |
| **Stable Diffusion 3.5** | Hosted | |
| **AuraFlow** | Hosted | |
| **Pony Diffusion (various, incl. realistic variants)** | Hosted, big ecosystem | Guide: "Pony Loras work best with Pony base models … improved prompt cohesion, especially for sexy stuff" — i.e. NSFW-capable, explicitly |
| **Illustrious (various)** | Hosted | Skill example `/anime-illustrious` |
| **SDXL finetunes** | Largest legacy pool (3000+ models / 2TB per older docs, "tens of thousands" now) | RealVis 4/5, Realistic Vision SDXL, Juggernaut, epiCRealism, CyberRealistic etc. confirmed historically |
| **SD 1.5** | Legacy, still hosted | Photon etc.; only family with unlimited LoRA training on Starter |
| **Video: WAN 2.1/2.2, LTX 2.3, HunYuan, SkyReels** | Plus-tier unlimited | Workflows: `video-wan22`, `animate-wan22`, `extend-wan22`, `video-ltx23`, `animate-ltx23`, `video-upscale`, `mmaudio` |
| **Audio: Ace Step XL, Heart Mula** | New May 2026 | `/makesong`, `/workflow /run:music-ace15`, `music-heartmula` (https://graydient.ai/unlimited-ai-music-generator-is-here-for-pro-and-plus-members/) |

**NoobAI / v-pred:** not named anywhere in public docs. Your app's catalog (frontend/src/data/pirateConceptCatalog.ts) already carries noobai_* concepts and a `vpred` flag from working usage — public docs add nothing here; the platform hosts them but documents nothing about v-pred handling. Your existing rule (plain k_euler, no Karras, lower CFG for v-pred) remains experience-derived, not doc-derived.

### "Country Western 2.0" — NOT publicly confirmable
I could not find any trace of a "Country Western" concept on piratediffusion.com, graydient.ai, the Telegram channel preview (t.me/s/piratediffusion shows no posts publicly), or Civitai (API search for "country western"/"countrywestern" checkpoints returns nothing matching). The repo also has no stored tag for it. Conclusion: it is almost certainly an **in-platform concept only visible in the logged-in concept browser**, plausibly one of Graydient's in-house Z-Image Turbo or Flux Klein photoreal fine-tunes. **To get the exact tag, run in Telegram: `/concept /search:country` and `/concept /search:western`** (docs confirm this search syntax), or browse my.graydient.ai concepts while logged in. Do not guess the token — concept triggers are exact strings in angle brackets (e.g. `<ponyrealism23ultra-xl>` format, matching your existing catalog).

### Concept invocation format (confirmed)
- `/concepts` — list trigger words in Telegram; `/concept /search:<term>`; `/concept /fave:<name>`; `/concept /default:<name>` (sets your default base model)
- Concepts are invoked by pasting the trigger token into the render prompt, `<slug>` style for LoRAs/checkpoints; recipes use `#hashtag` (e.g. `#boost`, `#sdxlreal`, `#quick`, `#nfix`, `#eggs`, `#everythingbad`)
- One base model per prompt; "the last mentioned full model wins"; LoRA weight range -2 to 2, typical 0.4–0.7; SD15/SDXL families must never be mixed

---

## 2. Per-model recommended settings (what's public)

Public docs only give family-level rules (no per-concept tables — those are in the paywalled browser):

| Situation | Guidance (CFG) | Steps | Sampler |
|---|---|---|---|
| Standard SD15/SDXL checkpoints | **7 default**; community photoreal practice 5–7 | default 50; 25–35 typical | `dpm2m /karras` recommended "for most users creating realistic images" |
| Turbo / Hyper / Lightning / LCM models | **1.5–2.5** | 4–12 | `lcm` for LCM: `/sampler:lcm /guidance:1.5 /steps:6 /nofix` |
| Aetherverse-XL (named example) | 2.5 | — | — |
| LPW parser mode | "around 7 or less" | — | — |
| Pony family | (not publicly stated) needs Pony bases + Pony LoRAs together; explicitly the NSFW-strong family | | |
| Flux/Flux2 | natural-language prompting, "beginner friendly"; no public CFG table — invoked via skills/workflows which preset everything | | |

Step presets: `waymore`=200, `more`=100, `less`=25, `wayless`=15.

Prompting styles: Flux/Qwen/Z-Image = natural language (skills auto-expand prompts via LLM); Pony = score tags + booru-ish (docs hint, not spelled out); Illustrious/NoobAI = danbooru tags (not in public docs — your catalog's existing notes stand).

## 3. Command syntax (2025–2026 state)

Confirmed current syntax (no breaking changes found; Midjourney-style `--flags` have never been valid):

```
/render <prompt> ((emphasis)) [[negative]] /size:1024x1024 /steps:30 /guidance:6 /sampler:dpm2m /karras /seed:123 /images:4 /vae:name /clipskip:2 /nofix /parser:new
```

- **Samplers (full public list, from https://graydient.ai/samplers-guide-which-is-the-best-sampler-for-stable-diffusion/):** `dpm2m`, `ddim`, `k_euler_a`, `k_euler`, `heun`, `upms` (UniPC), `lcm`. **Karras is a separate flag** (`/karras`) valid with exactly 4 samplers: `dpm2m`, `upms`, `k_euler`, `heun`. (So your backend's k_euler_a+karras combos would be silently invalid per docs.)
- `/samplers` (also `/sampler`) — lists available samplers in-bot
- **The big 2026 change is Skills V2 (May 25, 2026):** `// <prompt>` or `/skill <prompt>` auto-picks workflow+model and LLM-expands the prompt; named skills become commands (`/flux2`, `/any2real`, `/anime-illustrious`, `/mukbang`); `/skill /list`, `/skill /search`, `/skill /run:name`, `/skill /mute:name`, `/skill /new:name`. Source: https://graydient.ai/new-try-smart-generative-prompts-on-telegram-with-the-new-skill-commands/
- Workflows: `/workflow /run:<name>` (alias `/wf`), with `/slot1`, `/slot2` for workflow params
- Other: `/settings /save:name` + `/load:name` loadouts, `/adetailer`, `/freeu`, `/vass` (SDXL HDR), `/lpw`, `/compose`, `/remix`, `/blend`, `/edit`, `/inpaint`, `/outpaint`, `/control`, `/facepush`, `/faceswap`, `/bg`, `/describe /florence`, `/showprompt`, `/cancel`, `/monitor`

## 4. Upscalers and queue/concurrency

**Upscalers (confirmed):**
- `/highdef` — quick 2x, no parameters
- `/facelift` — 4x, portrait-retouch by default; `/facelift /photo` (no face retouch, for landscapes), `/facelift /anime`, `/facelift /size:2000x2000` (up to 4000x4000), `/strength:0.1–1`
- `/more` — variations + upscale
- **SUPIR** — NOT in the public guide at all. Confirmed working route (from your own handoff doc C:\Users\timse\Desktop\LillyCompanion\pirate_diffusion_llm_handoff_2026-05-26.md, derived from live usage): reply to an image with `/workflow /run:upscale-supir /slot1:0.7 <quality prompt> [[negatives]]` — `/slot1` maps to SUPIR guidance (0.55–0.7 typical); one image at a time, computationally heavy. Treat as platform-verified but undocumented publicly.
- Video: `/workflow /run:video-upscale`

**Concurrency/queue limits: NOT documented anywhere public.** I checked the guide, the FAQ (https://graydient.ai/support-and-frequently-asked-questions/), the pricing pages, and the changelog. No page states how many simultaneous renders a Starter/Plus/Pro account gets or what happens to back-to-back Telegram jobs. The only adjacent facts: `/cancel` aborts "what you're rendering" (singular phrasing), `/monitor` shows server-side rendering when delivery to Telegram lags, batches up to at least `/images:9` exist within one job, and "no tokens or credits" is the unlimited model. The "Cloud Pro" page advertises "Unlimited fast renders" with zero concurrency numbers. **For task #6 (queue collisions) you must determine empirically whether a second `/render` while one is in flight queues or errors — docs don't say.** Plans (from pricing pages + your handoff): Starter ~$15.99–29/mo (sources conflict; promo pricing varies) = unlimited images, SD1.5 LoRA trainer, Llama-8B, 100GB; Plus = unlimited video (WAN/LTX), SDXL LoRA trainer, API, 1TB; Pro ~$39 = 300GB+, private on-demand LoRA installs (Pro/Plus only per https://graydient.ai/vip-rare-loras-stablediffusion-flux-hidream-private/).

## 5. What I could NOT confirm (paywalled/absent)
- Exact concept tag for **Country Western 2.0** (and the full current concept list generally) — login-only browser; verify via `/concept /search:western` in Telegram
- Per-concept sampler/CFG/steps recommendations — login-only
- Any NoobAI/v-pred, Illustrious-specific, or Pony score-tag documentation — absent from public docs
- Per-plan concurrency/queue limits — absent
- Featurebase changelog — empty

**Sources:** [PirateDiffusion Guide](https://graydient.ai/pirate-diffusion-guide/), [AI models list](https://graydient.ai/ai-models-api-list/), [Samplers guide](https://graydient.ai/samplers-guide-which-is-the-best-sampler-for-stable-diffusion/), [Skills V2 announcement (2026-05-25)](https://graydient.ai/new-try-smart-generative-prompts-on-telegram-with-the-new-skill-commands/), [Music announcement (2026-05-23)](https://graydient.ai/unlimited-ai-music-generator-is-here-for-pro-and-plus-members/), [Video announcement (2025-02-28)](https://graydient.ai/generate-unlimited-ai-videos-with-graydient-now-available/), [Private LoRAs (2025-06-23)](https://graydient.ai/vip-rare-loras-stablediffusion-flux-hidream-private/), [FLUX/SD3.5 page](https://graydient.ai/flux-ai-model-free-stable-diffusion-3-free/), [Using Models tutorial](https://graydient.ai/stable-diffusion-beginners-tutorial/), [FAQ](https://graydient.ai/support-and-frequently-asked-questions/), [Choose a plan](https://graydient.ai/choose-a-plan/), [Featurebase changelog (empty)](https://piratediffusion.featurebase.app/changelog), local: C:\Users\timse\Desktop\LillyCompanion\pirate_diffusion_llm_handoff_2026-05-26.md, C:\Users\timse\Desktop\LillyCompanion\frontend\src\data\pirateConceptCatalog.ts
