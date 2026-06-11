# Pirate Diffusion / Graydient AI — Research Findings (June 2026)

## 1. Official API

**Yes — there is a documented official REST API with webhooks.** The Telegram bot (PirateDiffusion) and web UI are the consumer interfaces; the API is a separate, first-class offering.

- REST API v3, endpoint base `https://app.graydient.ai/api/v3/`, Bearer-token auth, `Content-Type: application/vnd.api+json`. Documented endpoints: `POST /api/v3/render/` (async text-to-image, ~15s/image), `GET /api/v3/render/{hash}` (status), `wss://app.graydient.ai/render-events/{hash}` (WebSocket progress), `POST /api/v3/chat/` (LLM personas, supports `sync: true` or callback), Knowledge Base (`/api/v3/knowledge`), Skills (`/api/v3/skills`), and Virtual Users (`POST /api/v3/virtualuser/user` — multi-tenant user provisioning, relevant if building an app for many end users).
- Webhook delivery is the default render pattern: "when images are completed, they will be delivered to your completion endpoint (webhook)" with optional error webhooks. Example shows `"callback_url": "https://mydev.ngrok.io/webhook/render"`.
- Docs: https://app.graydient.ai/api-help/ (public). Marketing pages: https://graydient.ai/api-capabilities/ and https://graydient.ai/api-for-ai-llm-and-stable-diffusion/. They also run "a dedicated API group chat for developers."
- **Developer tier exists:** API access appears on the retail **Pro Plus Video** plan ("API access (this plan only)" per the pricing page) and on the **Business/Enterprise** plans. The ToS, however, says retail plans must NOT be used for API/resale purposes (see below) — there is tension between the pricing page listing API access on Pro Plus and the ToS heading; the safe reading is: hobby API use on Pro Plus, anything commercial needs Business+.

## 2. Terms of Service (https://graydient.ai/terms-of-use/)

Operating entity per ToS: "GRAYDIENT, Inc., as well as its subsidiaries and sister companies ('PIRATE DIFFUSION')".

**(a) Account sharing across many users:** No explicit clause found prohibiting or permitting multi-person use of one account. The ToS only makes the holder "solely responsible … for all activities that occur or actions taken under the account." However, the resale clause below covers the practical case (many users funneling through one subscription = "unintended use").

**(b)/(c) Reselling generations / building a commercial product on a personal subscription:** Explicitly restricted. Section heading: **"NO RESALE OR API USE OF RETAIL 'PRO' AND 'PLUS' OR 'VIP' PLANS"**. Verbatim body:

> "Unlimited renders for individual, personal user plans is defined by a non-specific number within the upper range average of all other visitors. The average end-user generates well beneath 30,000 images a month. Users exceeding this numbers will be asked to upgrade to a higher end API business plan, and at GRAYDIENT's sole discretion the account may be immediately suspended upon suspicion of abusing individual plans as reseller accounts or other unintended use."

- Selling the *images themselves* is fine — outputs come with a "perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare, publicly display, publicly perform, distribute, and create derivative works" (marketed as "royalty free" commercial use).
- Third-party software disclaimer: "Coding your own software with our API, or using your own third-party software is at Your own risk" with "no liability or responsibility for any damage, loss of data."
- Refunds: 7-business-day satisfaction guarantee; content violations = "immediate account termination with no refund."
- **Could not confirm:** governing law / jurisdiction / arbitration clause (not present in the fetched ToS text).

## 3. Plans, pricing, limits (June 2026, from https://graydient.ai/free-ai-image-generator/ and https://graydient.ai/start-an-ai-business-products-for-business/)

| Tier | Price (annual prepaid / monthly) | Key contents |
|---|---|---|
| Starter | $13/mo / $15.99 | Unlimited images (HD), SD1.5 LoRA trainer, unlimited chatbots, Llama 8B LLM, 100GB |
| Pro | $25/mo / $29.99 | Unlimited images + music, Llama 70B, 300GB, "faster servers" |
| Pro Plus Video | $42/mo / $49.99 | "Unlimited Pics, Music, Video*" (*video unlimited for LTX 2.3, Wan, SkyReels, HunYuan only), SDXL LoRA trainer, "a dozen unlimited LLMs", 1TB, **"API access (this plan only)"** |
| Business | $249/mo prepaid / $299 | "1M LLM tokens /mo, 300K images /mo, 4TB Storage", 99.9% uptime guarantee, no contracts, "$2,000 free credits" promo |
| Enterprise | $833/mo prepaid / $999 | "10M LLM tokens/mo, 1M images/mo, 20TB Storage", "Fastest Servers, SLA" |

- **"Unlimited" definition:** soft fair-use cap — see verbatim ToS quote above (~30,000 images/month is the stated "well beneath" benchmark; exceeding it triggers forced upgrade or suspension). Note Business/Enterprise are *metered* (300K / 1M images per month), i.e., the truly quantified tiers.
- **Concurrency:** Not formally documented anywhere official. Closest official statements: batches deliver "typically under one minute (up to 9 images at a time)"; renders give you "full reign over the computer processing your request for 3 minutes"; for business: "We don't throttle business accounts, a burst of image or chat requests are always delivered within a reasonable time frame"; enterprise: "if you have a specific rate and frequency goal in mind, contact our developers, and we can create an SLA with dedicated hardware." One third-party aggregator search result claimed Business = 5 req/s and Enterprise = 10 req/s with queuing — **I could not confirm this on any official Graydient page; treat as unverified.** Per-tier simultaneous-job counts for retail plans (e.g., 1 vs 2 parallel renders): **not confirmed**.
- "VIP" is named in the ToS heading but does not appear on the current pricing page — likely a legacy tier name. Unconfirmed.

## 4. White-label / reseller / partner programs

**All three exist:**
- **White-label turnkey** (https://graydient.ai/api-for-ai-llm-and-stable-diffusion/, https://graydient.ai/start-an-ai-business-products-for-business/): "True white label, no Graydient branding", "Your logo, edit css, mod rules", "Text, Images, and Ai Bot templates available", "One time setup cost – contact us". Payment integrations offered for white-label clients: "CCbill, Patreon, Chargebee, PayPal, Clerk" (CCbill is the adult-industry processor — they expect NSFW resale businesses).
- **Affiliate program** (https://graydient.ai/become-a-graydient-ai-affiliate/): "Earn 15%, paid bi-weekly, for the lifetime of every subscription", 30-day cookie, $100 minimum payout via Wise/PayPal. Notably the affiliate page itself advertises: **"API Key – Generate images inside any app, build and resell our service"** — i.e., reselling is explicitly invited *through the API/business path*.
- **Evidence of apps built on Graydient:** weak. The business page has two anonymous testimonials ("up and running already", "made so many sales by week two, with no development cost") and claims "15,000+ hosted creator spaces". **No named third-party app built on Graydient could be found in public search results.**

## 5. Content policy (https://piratediffusion.com/piratediffusion-content-guidelines/)

Deliberately uncensored for adult content, with hard lines:
- **Allowed:** broad NSFW/fantasy genres, LGBTQ+ content, "celebrity photoshopped memes and parodies".
- **Prohibited — minors:** "Nude or suggestive images of children will not be tolerated in group or private spaces" — applies to *fictional* characters too; loli/anime-child content prohibited, toddler models banned, age-slider tools monitored. ToS echoes: "underaged persons (real or fictional)" = immediate termination, no refund.
- **Prohibited — real people:** "Distributing deepfake content, especially porn" is not allowed; non-consensual intimate imagery flagged as legally risky; you "cannot upload photos without rights to them." (Parody memes allowed; porn of real people not.)
- **Public vs private distinction:** controversial content may be created privately but not shared in public groups or monetized publicly; Nazi imagery, racism, mocking minorities, gore, fake news barred from public spaces. Guiding rule quoted: "don't make people feel bad."

## 6. Company background

- **Entity:** "GRAYDIENT, Inc." (per ToS). **Incorporation state not confirmed** (no public registry hit surfaced; governing-law clause absent from ToS text).
- **Location:** Miami, Florida 33136, US per their LinkedIn (https://www.linkedin.com/company/graydient-ai); 2–10 employees; founded 2022 (about page) / 2023 (LinkedIn).
- **People** (https://graydient.ai/about-us-who-what-is-graydient/): Yanier Gonzalez — "Created world-famous gaming brand Destructoid, sold to NYSE:EGLX" (Enthusiast Gaming); Anthony Lackner — "50K+ lines of code committed to Graydient. Sold a search engine once." Stats claimed: 35M+ images created, 100M+ interactions.
- **Payments accepted:** credit/debit card and PayPal ("You can also pay by Paypal" — https://graydient.ai/docs/). **No crypto option found.** That they retain PayPal despite NSFW content is a platform-risk note (PayPal historically drops adult merchants); their own white-label stack pushes CCbill for adult billing.

## Could not confirm
1. Governing law / jurisdiction / arbitration terms (absent from fetched ToS).
2. State of incorporation of Graydient, Inc.
3. Hard per-tier concurrency numbers (simultaneous renders) for retail plans; the 5/10 req/s Business/Enterprise figures are third-party and unverified.
4. Whether "VIP" remains a live tier.
5. Any named third-party product built on Graydient.
6. An explicit account-sharing clause (none exists in the ToS as fetched — sharing is ungoverned except via the fair-use/reseller clause).

## Sources
- https://graydient.ai/terms-of-use/
- https://graydient.ai/api-capabilities/
- https://graydient.ai/api-for-ai-llm-and-stable-diffusion/
- https://app.graydient.ai/api-help/
- https://graydient.ai/free-ai-image-generator/
- https://graydient.ai/start-an-ai-business-products-for-business/
- https://graydient.ai/become-a-graydient-ai-affiliate/
- https://piratediffusion.com/piratediffusion-content-guidelines/
- https://graydient.ai/about-us-who-what-is-graydient/
- https://graydient.ai/docs/
- https://graydient.ai/choose-a-plan/
- https://www.linkedin.com/company/graydient-ai
- https://aitopreviews.com/tools/pirate-diffusion/ (unverified Business/Enterprise rate-limit claim)
