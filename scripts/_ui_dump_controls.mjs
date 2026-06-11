// One-off: dump clickable controls on the main screen so shots can target them.
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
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
await page.goto(base, { waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => !/loading lilly/i.test(document.body?.innerText || ""), { timeout: 45000 }).catch(() => {});
await page.waitForTimeout(2500);
const gate = await page.$("text=/i am 18/i");
if (gate) { await gate.click(); await page.waitForTimeout(1500); }

await page.waitForTimeout(2500);
const bodyText = await page.evaluate(() => (document.body?.innerText || "").slice(0, 400));
const btnCount = await page.evaluate(() => document.querySelectorAll("button").length);
console.error("BODY:", JSON.stringify(bodyText));
console.error("BTN_COUNT:", btnCount);
await page.screenshot({ path: "output/ui-redesign-shots/_dump_state.png" });
const controls = await page.evaluate(() => {
  const els = [...document.querySelectorAll("button, [role=button], a, [role=tab], summary")];
  return els.map((el) => ({
    tag: el.tagName.toLowerCase(),
    text: (el.innerText || "").trim().slice(0, 60).replace(/\n/g, " | "),
    aria: el.getAttribute("aria-label") || "",
    title: el.getAttribute("title") || "",
    cls: (el.className && typeof el.className === "string" ? el.className : "").slice(0, 60),
    visible: !!(el.offsetWidth || el.offsetHeight),
  })).filter((c) => c.visible && (c.text || c.aria || c.title));
});
console.log(JSON.stringify(controls, null, 1));
await browser.close();
