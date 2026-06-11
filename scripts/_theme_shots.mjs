// One-off: switch through all 10 skins via the Theme Wardrobe UI and
// screenshot each to output/ui-redesign-shots/themes/<id>.png.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(scriptDir, "..", "output", "ui-redesign-shots", "themes");
fs.mkdirSync(outDir, { recursive: true });

function loadPlaywright() {
  const bundled = path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "node", "node_modules");
  const candidates = [process.env.PLAYWRIGHT_MODULE, "playwright", path.join(bundled, "playwright"), path.join(bundled, ".pnpm", "playwright@1.60.0", "node_modules", "playwright")].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch {} }
  throw new Error("playwright not found");
}
function exe() {
  const cands = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean);
  return cands.find((c) => { try { return fs.existsSync(c); } catch { return false; } }) || "";
}

const THEMES = [
  ["rose", "Rose"],
  ["cyan", "Cyan"],
  ["violet", "Violet"],
  ["ember", "Ember"],
  ["mono", "Mono"],
  ["velvet", "Velvet Lounge"],
  ["cozy", "Date Night"],
  ["holo", "Hologram"],
  ["y2k", "Y2K Sparkle"],
  ["midnight", "Penthouse"],
];

const base = process.env.LILLY_BROWSER_BASE_URL || "http://127.0.0.1:8012";
const { chromium } = loadPlaywright();
const browser = await chromium.launch({ executablePath: exe() || undefined, headless: true });
const page = await browser.newPage({ viewport: { width: 1536, height: 920 } });

await page.goto(base, { waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => !/loading lilly/i.test(document.body?.innerText || ""), { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(2000);
const gate = await page.$("text=/i am 18/i");
if (gate) { await gate.click(); await page.waitForTimeout(1500); }
await page.waitForFunction(() => !/loading lilly/i.test(document.body?.innerText || ""), { timeout: 60000 }).catch(() => {});

// The Theme Wardrobe lives in the Companion tab (rail default tab).
const companionTab = page.locator('button[aria-label="Companion"]').first();
await companionTab.waitFor({ state: "visible", timeout: 90000 });
await companionTab.click();
await page.waitForSelector('button[role="radio"][aria-label*="theme"]', { timeout: 30000 });
await page.waitForTimeout(500);

for (const [id, label] of THEMES) {
  const card = page.locator(`button[role="radio"][aria-label*="${label} theme"]`).first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  // theme is applied via settings POST -> state -> html[data-ui-theme]
  await page.waitForFunction((want) => document.documentElement.dataset.uiTheme === want, id, { timeout: 8000 });
  await page.waitForTimeout(900); // let backdrop/glow transitions settle
  await page.screenshot({ path: path.join(outDir, `${id}.png`) });
  console.log("saved", `${id}.png`, "data-ui-theme =", await page.evaluate(() => document.documentElement.dataset.uiTheme));
}

// Leave the app on the default skin
const rose = page.locator('button[role="radio"][aria-label*="Rose theme"]').first();
await rose.scrollIntoViewIfNeeded();
await rose.click();
await page.waitForFunction(() => document.documentElement.dataset.uiTheme === "rose", { timeout: 8000 });

await browser.close();
console.log("done");
