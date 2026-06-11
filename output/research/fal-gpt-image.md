# fal.ai GPT-Image Endpoints — Research Findings (June 2026)

## 1. GPT-Image-2 exists on fal — exact endpoint ids

**Yes.** GPT Image 2 launched April 21, 2026 (OpenAI's first image model with integrated reasoning); fal is an **official partner API**. Note the namespace is `openai/`, **not** `fal-ai/`:

| Purpose | Endpoint ID |
|---|---|
| Text-to-image | `openai/gpt-image-2` |
| **Image edit (input image + prompt)** | `openai/gpt-image-2/edit` |
| Previous gen (still live) | `fal-ai/gpt-image-1.5` and `fal-ai/gpt-image-1.5/edit` |
| Older/cheaper | `fal-ai/gpt-image-1-mini/edit`, `fal-ai/gpt-image-1/edit-image` (BYOK, requires `openai_api_key`) |

**Fallback edit endpoints for UI-mockup-from-screenshot:**
- `fal-ai/nano-banana-pro/edit` (= Gemini 3 Pro Image; alias `fal-ai/gemini-3-pro-image-preview/edit`) — up to 14 reference images, 1–4 outputs, $0.15/image ($0.30 4K)
- `fal-ai/nano-banana-2/edit` (= Gemini 3.1 Flash Image) — fast, $0.08/image (2K ×1.5, 4K ×2)
- `fal-ai/flux-2/edit` (dev), `fal-ai/flux-2-pro/edit` — multi-reference editing, ~$0.012/megapixel in+out (≈$0.024 for 1024² out + 512² in)
- `fal-ai/qwen-image-edit-2511` (latest Qwen), also `fal-ai/qwen-image-edit-plus` (2509), `fal-ai/qwen-image-2/edit`

## 2. REST call format — `openai/gpt-image-2/edit`

**Auth header (all fal endpoints):** `Authorization: Key $FAL_KEY`

**Sync URL:** `POST https://fal.run/openai/gpt-image-2/edit`
**Queue URL (recommended):** `POST https://queue.fal.run/openai/gpt-image-2/edit`

### Input schema (edit endpoint)

| Param | Type | Default | Notes |
|---|---|---|---|
| `prompt` | string | required | edit instruction |
| `image_urls` | list\<string\> | required | reference image(s). **Base64 data URIs ARE accepted** — fal docs: "You can pass a Base64 data URI as a file input. The API will handle the file decoding for you." Public hosted URLs also fine. |
| `image_size` | enum/object | `auto` | `square_hd`, `square`, `portrait_4_3`, `portrait_16_9`, `landscape_4_3`, `landscape_16_9`, `auto`, or `{"width": W, "height": H}` — edges multiples of 16, max edge 3840px, AR < 3:1, 655,360–8,294,400 total px. >2K flagged experimental by OpenAI. |
| `quality` | enum | `high` | `auto`, `low`, `medium`, `high` |
| `num_images` | int | 1 | 1–4 |
| `output_format` | enum | `png` | `jpeg`, `png`, `webp` |
| `mask_url` | string | — | optional inpainting mask |
| `sync_mode` | bool | false | returns image as data URI in response |

Note: `input_fidelity` and `background` exist on `fal-ai/gpt-image-1.5/edit` but are **disabled/absent on gpt-image-2** (all inputs treated as high fidelity automatically). Text-to-image schema is identical minus `image_urls`/`mask_url` (default `image_size: landscape_4_3`).

### Output schema
```json
{ "images": [ { "url": "...", "file_name": "...", "content_type": "image/png", "width": 1024, "height": 1024 } ] }
```

### Complete example curl (queue flow)
```bash
# 1. Submit
curl -X POST "https://queue.fal.run/openai/gpt-image-2/edit" \
  -H "Authorization: Key $FAL_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Redesign this app dashboard with a floating-island glassmorphism style, keep the layout structure",
    "image_urls": ["data:image/png;base64,iVBORw0KGgo..."],
    "image_size": "landscape_16_9",
    "quality": "high",
    "num_images": 2,
    "output_format": "png"
  }'
# -> {"request_id": "...", "queue_position": 0}

# 2. Poll status
curl "https://queue.fal.run/openai/gpt-image-2/requests/{request_id}/status?logs=1" \
  -H "Authorization: Key $FAL_KEY"

# 3. Fetch result when COMPLETED
curl "https://queue.fal.run/openai/gpt-image-2/requests/{request_id}" \
  -H "Authorization: Key $FAL_KEY"
```
Important queue quirk: the submit URL keeps the `/edit` subpath, but **status/result URLs drop the subpath** (use base app id `openai/gpt-image-2`). Optional webhook: append `?fal_webhook=https://your-server/hook` to the submit URL. Cancel: `PUT .../requests/{id}/cancel`.

## 3. Pricing

**GPT Image 2 per image** (token-backed: $5/M text-in, $8/M image-in, $30/M image-out; fal publishes these effective per-image prices):

| Resolution | Low | Medium | High |
|---|---|---|---|
| 1024×768 | $0.01 | $0.04 | $0.15 |
| 1024×1024 | $0.01 | $0.06 | $0.22 |
| 1024×1536 | $0.01 | $0.05 | $0.17 |
| 1920×1080 | $0.01 | $0.04 | $0.16 |
| 2560×1440 | $0.01 | $0.06 | $0.23 |
| 3840×2160 | $0.02 | $0.11 | $0.41 |

Edits add input-image tokens ($8/M, $2/M cached) on top. **GPT-Image-1.5** is cheaper: high ≈ $0.133 (1024²) / $0.20 (1024×1536); medium ≈ $0.034–0.051; low ≈ $0.009–0.013.

For UI mockups, `medium` quality at 1024×1536 or 1920×1080 (~$0.04–0.05/image) is the sweet spot; nano-banana-pro/edit ($0.15) is the strongest non-OpenAI alternative for text-heavy UI fidelity.

## 4. Content policy / moderation

- fal's `openai/gpt-image-2` and `/edit` schemas expose **no moderation/safety parameter** (no `moderation`, `input_moderation`, `safety_tolerance`, etc.) — confirmed against the published API schema.
- Requests are proxied to OpenAI, so **OpenAI's content policy applies and refusals do happen at the model level** (the model can return a content-policy error instead of an image). OpenAI's own API has a `moderation: auto|low` param, but fal does **not** pass it through on gpt-image-2 — you get the default (`auto`) filtering with no way to relax it via fal.
- Practical implication: screenshots of UIs are entirely safe territory; refusals are only a concern for people/NSFW content. Gemini (nano-banana) endpoints likewise apply Google's safety filtering with no exposed toggle; FLUX.2 and Qwen edit endpoints are the most permissive fallbacks.

## Sources

- https://fal.ai/models/openai/gpt-image-2 and https://fal.ai/models/openai/gpt-image-2/edit (schemas)
- https://fal.ai/gpt-image-2 (launch/landing, pricing range)
- https://fal.ai/learn/tools/gpt-image-2-review (pricing table, release date)
- https://fal.ai/learn/tools/how-to-use-gpt-image-2 (size constraints, code example)
- https://fal.ai/docs/model-apis/model-endpoints/queue (queue URL patterns, curl)
- https://fal.ai/models/fal-ai/gpt-image-1.5/edit (1.5 schema + pricing)
- https://fal.ai/models/fal-ai/nano-banana-pro/edit, https://fal.ai/models/fal-ai/nano-banana-2/edit (Gemini fallbacks + pricing)
- https://fal.ai/models/fal-ai/flux-2/edit, https://fal.ai/models/fal-ai/flux-2-pro/edit (FLUX.2 fallbacks)
- https://fal.ai/models/fal-ai/qwen-image-edit-2511 (Qwen fallback)
- https://developers.openai.com/api/docs/guides/image-generation (OpenAI moderation param reference)
