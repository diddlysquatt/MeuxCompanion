// One-off: capture every UI surface for the GPT-Image redesign brief.
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(scriptDir, "..", "output", "ui-redesign-shots");

function loadPlaywright() {
  const bundled = path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "node", "node_modules");
  const candidates = [process.env.PLAYWRIGHT_MODULE, "playwright", path.join(bundled, "playwright"), path.join(bundled, ".pnpm", "playwright@1.60.0", "node_modules", "playwright")].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch {} }
  throw new Error("playwright not found");
}
function exe() {
  const fs = require("node:fs");
  const cands = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean);
  return cands.find((c) => { try { return fs.existsSync(c); } catch { return false; } }) || "";
}

const base = process.env.LILLY_BROWSER_BASE_URL || "http://127.0.0.1:8012";
const { chromium } = loadPlaywright();
const browser = await chromium.launch({ executablePath: exe() || undefined, headless: true });
const page = await browser.newPage({ viewport: { width: 1536, height: 920 } });
const shot = async (name) => { await page.screenshot({ path: path.join(outDir, name) }); console.log("saved", name); };
const click = async (sel, wait = 900) => {
  const el = await page.$(sel);
  if (!el) { console.log("MISS", sel); return false; }
  await el.click().catch((e) => console.log("CLICKFAIL", sel, e.message));
  await page.waitForTimeout(wait);
  return true;
};
const dismiss = async () => { await page.keyboard.press("Escape").catch(() => {}); await page.waitForTimeout(500); };

await page.goto(base, { waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => !/loading lilly/i.test(document.body?.innerText || ""), { timeout: 45000 }).catch(() => {});
await page.waitForTimeout(3000);
const gate = await page.$("text=/i am 18/i");
if (gate) { await gate.click(); await page.waitForTimeout(1500); }
await page.waitForFunction(() => document.querySelectorAll("button").length > 20, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);

// 1. Main dashboard
await shot("01-main-dashboard.png");

// 2-4. Control rail tabs
if (await click('button:has-text("VOICE")')) await shot("02-rail-voice.png");
if (await click('button:has-text("MEMORY")')) await shot("03-rail-memory.png");
if (await click('button:has-text("ADVANCED")')) {
  await shot("04-rail-advanced.png");
  // expand Model & Provider drawer
  if (await click('summary:has-text("MODEL & PROVIDER")', 1100)) await shot("05-rail-model-provider.png");
  await click('summary:has-text("MODEL & PROVIDER")', 500);
}
await click('button:has-text("COMPANION")');

// 5. Stage background menu
if (await click('[aria-label="Open stage background menu"]')) { await shot("06-stage-bg-menu.png"); await dismiss(); }

// 6. Create-image composer
if (await click('[aria-label="Create an image"]', 1200)) { await shot("07-create-image-menu.png"); await dismiss(); }

// 7. Quick prompts
if (await click('[aria-label="Toggle quick prompts"]')) { await shot("08-quick-prompts.png"); await click('[aria-label="Toggle quick prompts"]', 400); }

// 8. Branch menu
if (await click('[aria-label*="Open conversation branches"]')) { await shot("09-branch-menu.png"); await dismiss(); }

// 9. Look Studio (lazy chunk — wait generously)
if (await click('[aria-label="Open Look Studio"]', 4000)) {
  await page.waitForTimeout(2500);
  await shot("10-look-studio.png");
  // try inner navigation: workshop / settings if visible
  const inner = await page.evaluate(() => [...document.querySelectorAll("button, [role=tab]")].map((b) => (b.innerText || "").trim()).filter(Boolean).slice(0, 80));
  console.log("LOOKSTUDIO_CONTROLS:", JSON.stringify(inner));
  if (await click('button:has-text("Expression")', 1500)) await shot("11-look-studio-expressions.png");
  if (await click('[aria-label*="settings" i], button:has-text("Settings")', 1500)) { await shot("12-look-studio-settings.png"); await dismiss(); }
  // close look studio
  const closed = (await click('[aria-label*="Close Look Studio" i]', 800)) || (await click('button:has-text("Return to chat")', 800));
  if (!closed) await dismiss();
  await page.waitForTimeout(800);
}

// 10. Character library
if (await click('button:has-text("Open Library")', 2500)) {
  await shot("13-character-library.png");
  const inner = await page.evaluate(() => [...document.querySelectorAll("button, [role=tab]")].map((b) => (b.innerText || "").trim()).filter(Boolean).slice(0, 80));
  console.log("LIBRARY_CONTROLS:", JSON.stringify(inner));
  if (await click('button:has-text("Starter")', 1500)) await shot("14-starter-gallery.png");
  await dismiss();
}

// 11. Theme variants of main view
await click('button:has-text("ADVANCED")');
if (await click('[aria-label="Use Cyan theme"]')) { await click('button:has-text("COMPANION")', 600); await shot("15-theme-cyan.png"); }
await click('button:has-text("ADVANCED")');
if (await click('[aria-label="Use Ember theme"]')) { await click('button:has-text("COMPANION")', 600); await shot("16-theme-ember.png"); }
await click('button:has-text("ADVANCED")');
await click('[aria-label="Use Rose theme"]');
await click('button:has-text("COMPANION")', 500);

await browser.close();
console.log("done");
