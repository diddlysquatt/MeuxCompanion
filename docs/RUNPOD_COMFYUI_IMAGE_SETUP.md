# RunPod ComfyUI Image Setup

This file intentionally contains no API keys.

## Current App Contract

LillyCompanion treats FAL as the cheap stopgap and RunPod as the controlled ComfyUI lane for private adult-capable fictional character image work.

The app now exposes:

- `/api/image/runpod/status` for masked RunPod setup, workflow profiles, LoRA seeds, and model catalog.
- `/api/image/runpod/endpoints` for sanitized endpoint discovery.
- `/api/image/runpod/network-volumes` for sanitized persistent-volume discovery.
- `/api/image/runpod/setup-summary` for the account-safe endpoint, volume, catalog, and storage-cost summary.
- `/api/image/runpod/validate` for ComfyUI workflow/profile validation.
- `/api/image/runpod/jobs` for submitting a ComfyUI job to the configured endpoint.

Generated RunPod outputs are stored under `data/runpod_results` until explicitly promoted into character assets.

## Account State Checked

The configured RunPod key is present and the saved endpoint id is set. The configured endpoint is attached to the 200GB `lilly-companion-models-200gb` network volume in `US-KS-2`.

Do not create additional RunPod volumes or endpoints silently from the app. It is billable infrastructure. Create or expand it explicitly in the RunPod console or through a user-confirmed script.

## Recommended RunPod Storage

Create one network volume in the same datacenter you want to run the serverless endpoint in.

RunPod standard network volume pricing is currently `$0.07/GB/month` under 1TB. Volumes can be grown later, but they should not be treated as shrinkable. Do not start at 500GB unless the product is already earning enough to justify it.

Budget-sized first choices:

| Plan | Fixed storage cost | Use when |
| --- | ---: | --- |
| 100 GB | ~$7.00/month | Current balance is tight and only the core test set should be downloaded. |
| 150 GB | ~$10.50/month | Lean setup for core models, but tight once custom nodes, LoRAs, caches, and outputs accumulate. |
| 200 GB | ~$14.00/month | Recommended first real setup for a `$30-40/month` personal budget. |
| 250 GB | ~$17.50/month | Comfortable model lab, but too much fixed cost until the core workflow proves itself. |

The recommended first setup is 200GB: Qwen Image Edit, RealVisXL, Illustrious XL, SeedVR2 fast restore/upscale, light upscalers, ComfyUI custom nodes, LoRA/import room, caches, and draft outputs. The public bootstrap currently installs about 70GB of model files, plus Hugging Face cache. FLUX.1 Kontext Dev is still the best planned identity-edit lane, but it is gated on Hugging Face and needs `HF_TOKEN` after the model terms are accepted. CivitAI LoRAs need a separate CivitAI token and explicit model/version URLs. Defer 250/500GB until output quality and usage justify the higher fixed monthly storage.

RunPod mounts the volume at:

```text
/runpod-volume
```

Suggested layout:

```text
/runpod-volume/models/flux2
/runpod-volume/models/flux1-kontext
/runpod-volume/models/qwen-image-edit
/runpod-volume/models/checkpoints
/runpod-volume/models/loras
/runpod-volume/models/vae
/runpod-volume/models/controlnet
/runpod-volume/models/ipadapter
/runpod-volume/models/seedvr2
/runpod-volume/outputs
```

## Model Lanes

Use these as selectable workflow lanes, not as one giant image pile.

| Lane | Purpose | Storage |
| --- | --- | --- |
| FLUX.2 Dev reference realism | Best planned realism and multi-reference character continuity; gated/token-required | `/runpod-volume/models/flux2` |
| FLUX.1 Kontext Dev identity edit | Best source-image-preserving expression, wardrobe, scene, and lighting edits; gated/token-required | `/runpod-volume/models/flux1-kontext` |
| Qwen Image Edit | Non-adult cleanup and appearance-preserving instruction edits | `/runpod-volume/models/qwen-image-edit` |
| RealVisXL V5 | SDXL realistic fallback with broad LoRA compatibility | `/runpod-volume/models/checkpoints/realvisxl_v5_fp16.safetensors` |
| CyberRealistic XL | Alternate SDXL realism for A/B testing skin and faces | `/runpod-volume/models/checkpoints/cyberrealisticXL.safetensors` |
| Illustrious XL | Anime foundation lane | `/runpod-volume/models/checkpoints/illustrious_xl_v11.safetensors` |
| Animagine XL 4.0 | Cleaner anime/illustration alternate | `/runpod-volume/models/checkpoints/animagine-xl-4.0-opt.safetensors` |
| Pony Diffusion V6 XL | Semi-real/anime tag-prompted character-art experiment | `/runpod-volume/models/checkpoints/ponyDiffusionV6XL.safetensors` |
| SeedVR2 fast restore | Modern fast conservative restoration/upscale lane | `/runpod-volume/models/seedvr2` |

## FAL Cheap Draft Lane

FAL remains useful for cheap drafts and fast comparison runs. The app includes GPT Image 2 Low as a selectable FAL route:

- Base endpoint: `openai/gpt-image-2`
- Edit endpoint: `openai/gpt-image-2/edit`
- Forced defaults: `quality=low`, `num_images=1`, `output_format=png`
- LoRAs are intentionally ignored for this route.

Use this to test whether a reference-preserving model does better than Flux/FAL for a particular character. Do not treat it as the private NSFW backbone; RunPod ComfyUI remains the controlled lane.

## Expression-Pack Rules

Expression generation should preserve identity and framing:

- Use the active base portrait as reference.
- Do not zoom into face-only crops unless the user chooses face-only.
- Default to half-body, waist-up, three-quarter, or full-body.
- Keep same gender presentation, hairstyle, outfit, lighting, background, body proportions, and camera distance.
- Change only the requested expression or mouth/talking shape.
- Keep blush subtle and natural.

## Bootstrap State

The 200GB RunPod network volume exists and is attached to the configured endpoint. The first public model bootstrap has been run against `/runpod-volume`.

Do not download large models to ephemeral worker storage. Temporary bootstrap pods should be stopped and deleted as soon as downloads finish or if SSH/startup is blocked.

Public bootstrap completed successfully on the 200GB volume. The local proof copy is `output/runpod-lilly-bootstrap-manifest.json`; the authoritative volume copy is `/runpod-volume/lilly_bootstrap_manifest.json`.

To rerun or repair the public bootstrap:

```bash
python /tmp/runpod_bootstrap_public_models.py
```

If a Hugging Face token is available and the FLUX.1 Kontext terms have been accepted on that account, opt into gated downloads explicitly:

```bash
HF_TOKEN=... LILLY_INCLUDE_GATED=1 python /tmp/runpod_bootstrap_public_models.py
```

The script writes `/runpod-volume/lilly_bootstrap_manifest.json`. It intentionally skips CivitAI LoRAs until a CivitAI token and exact model-version URLs are configured.

## Subscription Economics

If this ships commercially, do not resell a personal RunPod key. Use one of two paths:

- Bring-your-own-provider mode for power users: users paste their own RunPod/FAL/OpenAI keys and LillyCompanion stores only local config.
- Managed-credit mode: the app sells image credits, rate limits jobs, keeps all generated outputs in Drafts first, charges more credits for upscales/batches, and enforces retention limits.

The managed mode must use commercially cleared model licenses. FLUX dev-family models are useful for private prototyping, but commercial deployment needs paid/self-serve licensing or model lanes with permissive commercial terms.
