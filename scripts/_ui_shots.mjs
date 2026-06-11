// One-off: screenshot the surfaces being redesigned in round 2.
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(scriptDir, "..", "output", "browser-smoke");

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

await page.goto(base, { waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => !/loading lilly/i.test(document.body?.innerText || ""), { timeout: 45000 }).catch(() => {});
await page.waitForTimeout(2000);
const gate = await page.$("text=/i am 18/i");
if (gate) { await gate.click(); await page.waitForTimeout(1500); }
await page.waitForFunction(() => !/loading lilly/i.test(document.body?.innerText || ""), { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);

await shot("ui-main.png");

// Create-image menu
const img = await page.$('[aria-label="Create an image"]');
if (img) { await img.click(); await page.waitForTimeout(900); await shot("ui-create-image.png");
  // close it again
  const close = await page.$('text=/^close$/i'); if (close) await close.click().catch(()=>{});
  await page.keyboard.press("Escape").catch(()=>{});
  await page.waitForTimeout(400);
}

// Library
const lib = await page.$("text=/open library/i");
if (lib) { await lib.click(); await page.waitForTimeout(1600); await shot("ui-library.png");
  const starters = await page.$("text=/starter gallery/i");
  if (starters) { await starters.click(); await page.waitForTimeout(1000); await shot("ui-starters.png"); }
  const ret = await page.$("text=/return to chat/i"); if (ret) await ret.click().catch(()=>{});
  await page.waitForTimeout(500);
}

await browser.close();
console.log("done");
