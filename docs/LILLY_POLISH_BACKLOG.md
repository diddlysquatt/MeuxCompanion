# LillyCompanion — Polish & Model Backlog (loop-driven)

This is the work queue for the self-paced iteration loop. Work items **top-to-bottom**,
one at a time. After each item: `cd frontend && npm run build`, capture a screenshot via
`node scripts/_ui_shots.mjs` (server on :8012), eyeball it, run `npm run smoke:browser`,
then check the item off here. **Stop the loop if the build or smoke fails** (fix-forward
or revert that item first) and never leave the tree red.

## Loop protocol (per iteration)
1. Pick the first unchecked `[ ]` item.
2. Implement the smallest complete version of it.
3. `cd frontend && npm run build` — must be green.
4. `node scripts/_ui_shots.mjs` then Read the relevant screenshot; judge it by eye.
5. `npm run smoke:browser` — must report `"ok": true`.
6. Check the item `[x]`, add a one-line note, move on.
7. If nothing left, stop and summarize.

## UI polish
- [ ] **Stage controls → one zoom.** Remove the preset words (default/close/soft/playful) and the half/full framing toggle and the non-working background selector from the stage. Replace with a single intuitive zoom (slider or +/−) on the portrait, optional vertical pan. Keep stage-style (portrait/live2d/vrm) switch.
- [ ] **Companion rail redesign.** Restyle every rail button to the sharp cyberpunk look (neon edges, crisp hover). Rework the "Current character" block: prominent current character + a horizontal strip of OTHER characters' picture thumbnails (click to switch); REMOVE the voice line (it churns). Improve the Presence block. Investigate + fix or remove the "Appearance" control (theme/backdrop/density) if it does nothing visible — make theme switching obviously change the look.
- [ ] **Look Studio header: dedupe close.** Confirm there's a single, clear close (X); remove any redundant second X/close button.
- [ ] **Cyberpunk pass across all surfaces.** Sharpen `.lilly-chip`, `.lilly-pill`, `.lilly-input`, `.pirate-select`, focus rings, and the rail's inline Tailwind blocks toward the neon look. Verify under each theme + nsfw-on with a screenshot.
- [ ] **Library: generate portraits.** Trigger Telegram/Graydient renders for roster characters that lack a portrait so the cards show faces (use each character's avatar_prompt + suggestedModel).

## Models (confirm tokens LIVE before wiring — never guess)
- [ ] **Concept-search harness.** Add a tiny script using the authorized `pirate_telegram` Telethon session to send `/concept /search:<q>` and print the bot's reply, so tokens can be confirmed. (Read-only; don't spam.)
- [ ] **Wire confirmed tokens** into the tokenless stubs (lustify_v8, bigasp_v2, biglust_v16, wai_illustrious_v17, hassaku_illustrious_v3, illustrious_xl_20, noobai_eps_11, cyberrealistic_xl_v10, realcartoon_xl_v7, mergestein_25d, cyberrealistic_pony_v18, One Obsession family) once `/concept /search` confirms them; fill `tokens: []`.
- [ ] **Per-family prompt requirements.** Ensure Pony models inject score_9/score_8_up/…rating tags; Illustrious/NoobAI booru + rating tags; v-pred uses Euler/no-Karras/CFG~4; auto-route the recommended VAE per model (extend renderDefaultsForConcept + backend `_pirate_render_profile`, in sync).
- [ ] **Model-aware concept stacks.** Make `PIRATE_LORA_PRESETS` filtering tighter per selected model (only stacks that actually help that family), add a few more useful helper LoRAs, and confirm the weight slider works per stack.
- [ ] **Add more models** (latest/best, more anime) one by one, each with correct category + render defaults + tokens confirmed.

## Content
- [ ] **Dirtier / more subservient roster.** Add more 18+ consensual starter characters skewing submissive/service + a wide variety; map each to the best model; give each a generated portrait.

## Verify loop (every increment)
`cd frontend && npm run build` + `node ../scripts/_ui_shots.mjs` (read screenshot) + `npm run smoke:browser` + (when touching backend) `python -m pytest tests/test_pirate_telegram.py -q`.
