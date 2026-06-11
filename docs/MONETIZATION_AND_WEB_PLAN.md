# LillyCompanion → Paid Web Product — Plan v2

Created 2026-06-06, **rewritten 2026-06-10** with verified research (sources in
`output/research/*.md`: Graydient ToS/API, NSFW payments landscape, competitor
teardown). v1 said "check these things"; v2 has the answers.

## TL;DR — the straight answers

**Q: Can I just let people go at it with my Pirate Diffusion account/API key?**
**No.** Graydient's ToS has an explicit section titled *"NO RESALE OR API USE OF
RETAIL 'PRO' AND 'PLUS' OR 'VIP' PLANS"* — accounts suspected of being "reseller
accounts or other unintended use" get suspended at their sole discretion, no refund.
Your Telegram session is also literally your personal logged-in account; one user
doing something dumb costs you the subscription you use yourself. Keep your
personal plan personal.

**Q: So is Pirate Diffusion a dead end for the business?**
**The opposite — they're openly courting this exact business, just through the
right door.** Verified June 2026:
- Official **REST API v3** (`app.graydient.ai/api/v3/`): async render + webhooks,
  chat/personas, and a **Virtual Users endpoint** (`POST /api/v3/virtualuser/user`)
  built specifically for provisioning many end-users under one business account.
- **Business plan: $249/mo prepaid ($299 monthly) = 300K images/mo metered**
  (≈ $0.001/image), 99.9% uptime, no contract. Enterprise $833/mo = 1M images.
- A **white-label program**: "True white label, no Graydient branding, your logo,
  edit CSS" with payment integrations they list themselves: **CCBill, Patreon,
  Chargebee, PayPal, Clerk**. They listing CCBill = they expect NSFW resellers.
- Their affiliate page literally advertises: *"API Key — Generate images inside
  any app, build and resell our service."*

So the path is: **prototype on your retail plan (today's app), launch on a
Graydient Business API account.** Same models, same uncensored capability, no ToS
exposure. One conversation with their team (they run a developer group chat)
settles concurrency and NSFW-via-API parity in writing before you pay.

**Q: Subscription instead of ads?**
Yes — and not just preference: ad networks ban adult AI content anyway. The whole
category runs subscription + credits, zero ads. Benchmarks (June 2026): Candy.ai
$12.99/mo + ~$0.40/image tokens (engaged users spend $16–23/mo, heavy $25–80);
SpicyChat $14.95 mid-tier unlocks in-chat images; GirlfriendGPT $15–50/mo with
expiring monthly coins; CrushOn from $4.99. Category cumulative downloads 220M+,
Candy alone ~$25M ARR. The money is real.

**Q: Could the Civitai thing happen to me / to Pirate Diffusion?**
What actually happened to Civitai (May 2025): their **card processor** dropped them
for *refusing to remove NSFW* — even after Civitai pre-emptively banned fetish and
celebrity content. Lesson: **the processor is the real regulator, and concessions
don't save you.** Civitai survived by (a) selling an internal currency (Buzz) so
payment rails are swappable, (b) splitting into civitai.green (card-friendly SFW)
+ civitai.com (crypto-only NSFW). Graydient itself could get squeezed someday —
they still take PayPal, which is historically trigger-happy on adult — which is
exactly why our architecture below keeps the image backend swappable
(Runware/Novita per-image APIs ≈ $0.003–0.01/img, or self-hosted ComfyUI on
RunPod serverless ≈ $0.002–0.005/img with our own Illustrious/Pony checkpoints).

---

## 1. The defensive architecture (Civitai lessons as design rules)

1. **Sell credits, not features.** One internal currency, granted by subscription
   and purchasable in packs. "Money in" is decoupled from "what it's spent on" —
   if a payment rail dies, the product doesn't.
2. **Swappable payment rails.** Card MOR: **Segpay first call** (they publish an
   actual "Adult AI Site Approval" roadmap; ~5–15% + 5% rolling reserve for 6 mo)
   or **CCBill** (10.8–14.5%, the adult default, and already integrated with
   Graydient white-label). Parallel rail from day one: **NOWPayments crypto
   (0.5%)**, optionally BTCPay (0%, self-hosted) later. **Never Stripe/PayPal/
   Coinbase Commerce for the NSFW entity** — undisclosed adult on Stripe risks the
   permanent MATCH blacklist.
3. **Swappable image backend.** `ImageBackend` interface: GraydientAPI (launch) /
   Runware / Novita / RunPodComfy (scale or emergency exit). The current
   Telegram transport becomes the "local single-user dev" backend.
4. **SFW/NSFW split-readiness.** Single product at launch (age-gated), but keep
   branding/domain plans so a civitai.green-style split is a config change, not a
   rebuild.

## 2. Compliance (these are underwriting requirements, not ethics theater)

- **Hard-block, logged, at prompt level:** minors in any form (real or fictional —
  also Graydient's own termination line), real-person likeness/celebrity prompts
  (TAKE IT DOWN Act, May 2025 — federal criminal exposure for NICs incl. AI
  deepfakes), non-consent themes, bestiality. The existing `adult_safety.py` is
  the seed; processors will ask to see the moderation pipeline documented.
- **Age verification:** post-*FSC v. Paxton* (SCOTUS 2025), ~24 US states require
  AV for sites with >1/3 adult material; UK OSA requires "highly effective age
  assurance" and Ofcom is actually fining. Plan: AV vendor (Yoti/Ondato,
  ~$0.10–0.50/check) triggered by geo-IP for covered states + UK, verify-and-
  discard (the laws *prohibit* retaining ID data). Do it at signup, smoothly —
  JanitorAI's botched April 2026 face-scan rollout caused a user revolt; don't be
  that.
- **2257:** does NOT apply to purely synthetic content (no actual humans), but
  publish an exemption-statement page like Civitai's, plus ToS/Privacy/Refund
  pages with 18+ language and an age gate before any explicit pixel. Processors
  check all of this at onboarding.
- **Web-only PWA, forever.** Apple/Google ban this category outright; every
  serious player (Candy, Janitor, SpicyChat, Civitai) is browser-first. Also
  dodges the 15–30% store tax.

## 3. Audience + library strategy (research-backed)

- **Two money pools:** text-roleplay spend skews **female** (Janitor is ~70–80%
  women; Character.AI's all-time top characters are *male* anime archetypes), and
  image-gen spend skews **male** (CrushOn 76% male). We have both surfaces, so
  serve both: gorgeous male characters are not optional — they're half the market.
- **Starter library: ~48 polished ORIGINALS** (now in `starterCharacters.ts`),
  ~45% F / ~45% M / ~10% other, covering the demand grid: mafia boss, cold CEO,
  yandere/tsundere both genders, vampire, werewolf, goth gf, MILF + silver fox,
  succubus, monster, elf, knight, teacher, childhood friend, cowboy/cowgirl,
  femboy, comfort characters. **Zero canon IP** — Disney C&D'd Character.AI
  (Sept 2025) over exactly "studio characters + NSFW-capable platform"; original
  trope-true characters are the only durable posture.
- **Stickiness levers** (what reviews praise/punish across the market): memory
  quality (#1 complaint everywhere — our per-character memory is a genuine edge),
  visual identity consistency (Candy's whole moat; our identity-LoRA per
  character is the right mechanism), expression reactivity (our Live2D/expression
  stage is rare in the category), and zero-friction onboarding (Janitor's growth
  engine: no API-key homework on the free tier).

## 4. Plans (tuned to verified competitor pricing + real COGS)

| Plan | Price | Credits/mo | What it buys |
|---|---|---|---|
| Free | $0 | 100 + 20/day drip | chat on cheap LLM, SFW images only, watermark, 1 character slot |
| Starter | $9.99 | 1,500 | NSFW unlock (post-AV), all SDXL/Illustrious models, 2-img batches |
| Pro | $19.99 | 5,000 | premium LLM picks, 6-img batches, SUPIR upscales, expression packs, faster queue |
| VIP | $39.99 | 15,000 | everything + LoRA "twin" training, video (when Graydient WAN/LTX via API), agents beta |

COGS check: image ≈ $0.001 (Graydient Business at volume) to $0.01 (worst case
API fallback); sell at ~10–20 credits ≈ $0.10–0.20 effective → ~95%+ gross margin
on media. Payment processing (10–15%) + AV checks are the dominant real costs.
Expiring monthly credits + non-expiring purchased packs (GirlfriendGPT pattern) =
breakage + habit.

## 5. Phasing (unchanged shape, de-risked order)

- **P0 — Graydient REST transport** behind an `ImageBackend` interface (also
  fixes desktop single-flight pain). Talk to Graydient about Business/API + NSFW
  parity in writing.
- **P1 — multi-user core:** auth (Clerk), `user_id` scoping on every owned row,
  stub credit ledger, Postgres + R2.
- **P2 — billing:** Segpay application (start it EARLY — underwriting takes
  weeks and wants the compliance pages live), NOWPayments in parallel, plan
  gating, credits HUD.
- **P3 — compliance hardening:** AV vendor by geo, moderation pipeline docs,
  2257-exemption/ToS/Privacy pages, retention/delete controls.
- **P4 — growth:** referral program, character sharing/UGC (with takedown
  process), LoRA twins, video tier, Graydient affiliate kickback on overflow.

## 6. Honest risk register

1. **Graydient dependency** — small company (2–10 people, Miami), could get
   processor-squeezed themselves. Mitigation: backend interface + credits
   decoupling; exit to RunPod/Runware is a config change.
2. **Payment underwriting friction** — expect 5% rolling reserves, registration
   fees (~$1k/yr per card network), documentation demands. Budget for it.
3. **Regulatory drift** — AV laws spreading; design verify-once flows now.
4. **It's a crowded category** — differentiation is presence (stage + expressions
   + voice + consistent identity images), not "uncensored" alone, which is table
   stakes now.
5. **Your own anonymity/entity** — form an LLC before touching processors; all
   of them KYC the owner.
