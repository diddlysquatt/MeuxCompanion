#!/usr/bin/env node
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const outputDir = path.join(repoRoot, "output", "browser-smoke");

function parseArgs(argv) {
  const args = {
    baseUrl: process.env.LILLY_BROWSER_BASE_URL || "http://127.0.0.1:8012",
    headed: process.env.LILLY_BROWSER_HEADED === "1",
    executablePath: defaultChromiumExecutable(),
    skipRendererToggle: process.env.LILLY_BROWSER_SKIP_RENDERER === "1",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base-url" && argv[i + 1]) {
      args.baseUrl = argv[i + 1];
      i += 1;
    } else if (arg === "--headed") {
      args.headed = true;
    } else if (arg === "--executable-path" && argv[i + 1]) {
      args.executablePath = argv[i + 1];
      i += 1;
    } else if (arg === "--skip-renderer-toggle") {
      args.skipRendererToggle = true;
    }
  }
  return args;
}

function loadPlaywright() {
  const bundledNodeModules = path.join(
    os.homedir(),
    ".cache",
    "codex-runtimes",
    "codex-primary-runtime",
    "dependencies",
    "node",
    "node_modules",
  );
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    "playwright",
    path.join(bundledNodeModules, "playwright"),
    path.join(bundledNodeModules, ".pnpm", "playwright@1.60.0", "node_modules", "playwright"),
  ].filter(Boolean);

  const errors = [];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (error) {
      errors.push(`${candidate}: ${error.message}`);
    }
  }

  throw new Error(
    [
      "Playwright is not available.",
      "Install it with `npm i -D playwright` or set PLAYWRIGHT_MODULE to an existing Playwright package path.",
      ...errors.map((item) => `- ${item}`),
    ].join("\n"),
  );
}

function defaultChromiumExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  return candidates.find((candidate) => {
    try {
      return fsSyncExists(candidate);
    } catch {
      return false;
    }
  }) || "";
}

function fsSyncExists(candidate) {
  return require("node:fs").existsSync(candidate);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function waitForBodyText(page, needle, timeoutMs = 30000) {
  try {
    await page.waitForFunction(
      (expected) => document.body?.innerText?.includes(expected),
      needle,
      { timeout: timeoutMs },
    );
  } catch (error) {
    throw new Error(`Timed out waiting for body text: ${needle}`);
  }
}

async function waitForBodyTextPattern(page, patternSource, timeoutMs = 30000) {
  try {
    await page.waitForFunction(
      (source) => {
        const pattern = new RegExp(source, "i");
        return pattern.test(document.body?.innerText || "");
      },
      patternSource,
      { timeout: timeoutMs },
    );
  } catch (error) {
    throw new Error(`Timed out waiting for body text pattern: ${patternSource}`);
  }
}

async function visibleBodyText(page) {
  return page.locator("body").innerText({ timeout: 5000 });
}

async function runFirstScreenSmoke(page) {
  await waitForBodyText(page, "CONVERSATION");
  await waitForBodyText(page, "STAGE");
  const title = await page.title();
  const url = page.url();
  const bodyText = await visibleBodyText(page);
  const stageVisible = bodyText.includes("STAGE") || bodyText.includes("Stage");
  const conversationVisible = bodyText.includes("CONVERSATION") || bodyText.includes("Conversation");
  const loadingVisible = bodyText.includes("Loading Lilly");
  assert(title.includes("Lilly"), `Expected Lilly page title, saw "${title}".`);
  assert(stageVisible, "First meaningful screen should include the Stage surface.");
  assert(conversationVisible, "First meaningful screen should include the Conversation surface.");
  assert(!loadingVisible, "First meaningful screen is still stuck on Loading Lilly.");
  return { title, url, stageVisible, conversationVisible, loadingVisible };
}

function isExpectedBrowserWarning(message) {
  return (
    message.includes("WebGL") ||
    message.includes("GL Driver") ||
    message.includes("GPU stall due to ReadPixels") ||
    message.includes("fonts.googleapis.com")
  );
}

function isExpectedRequestFailure(request) {
  const failureText = request.failure()?.errorText || "";
  return (
    (request.url().includes("/api/voices/") && failureText.includes("ERR_ABORTED")) ||
    (request.url().includes("/api/avatar/route-summary") && failureText.includes("ERR_ABORTED")) ||
    request.url().startsWith("https://fonts.googleapis.com/")
  );
}

const HEAVY_RENDERER_CHUNK_PATTERNS = [
  "Live2DCanvas",
  "VRMCanvas",
  "pixi",
  "cubism",
  "three.module",
  "three-vrm",
  "GLTFLoader",
  "display",
  "threeStageRuntime",
];

async function loadedScriptNames(page) {
  return page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((entry) => entry.initiatorType === "script" || entry.name.endsWith(".js"))
      .map((entry) => entry.name.split("/").pop())
      .filter(Boolean)
      .sort(),
  );
}

function rendererChunkNames(assetScriptNames) {
  return assetScriptNames.filter((name) =>
    HEAVY_RENDERER_CHUNK_PATTERNS.some((pattern) => name.includes(pattern)),
  );
}

function sseLine(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

async function installChatMock(page) {
  await page.route("**/api/chat/stream", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }

    const body = [
      sseLine({
        type: "meta",
        response_mode: { style: "playful", turn_kind: "casual" },
      }),
      sseLine({ type: "text", text: "Browser smoke " }),
      sseLine({
        type: "sentence",
        index: 0,
        expression: "soft_smile",
        model_expression: "soft_smile",
        text: "Browser smoke reply.",
        streaming_text: "Browser smoke reply.",
      }),
      sseLine({
        type: "audio_unavailable",
        index: 0,
        expression: "soft_smile",
        model_expression: "soft_smile",
        text: "Browser smoke reply.",
      }),
      sseLine({ type: "done" }),
    ].join("");

    await route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body,
    });
  });
}

async function installProviderMocks(page) {
  const calls = { tts: 0, generateBase: 0 };

  await page.addInitScript(() => {
    const resolved = () => Promise.resolve();
    HTMLMediaElement.prototype.play = resolved;
    HTMLMediaElement.prototype.pause = function pause() {};
    HTMLMediaElement.prototype.load = function load() {};
  });

  await page.route("**/api/tts", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    calls.tts += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ audio: "AA==" }),
    });
  });

  await page.route("**/api/avatar/generate-base", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    calls.generateBase += 1;
    const body = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        asset: {
          id: "smoke_generated_asset",
          character_id: body?.character_id || "lilly",
          kind: "base",
          provider: "smoke",
          model: "smoke/mock-image-model",
          prompt: body?.prompt || "browser smoke image",
          tags: body?.tags || ["smoke", "portrait"],
          category: "canonical",
          slot: body?.slot || "fullbody",
          is_primary: false,
          source_url: "smoke://generated/avatar.webp",
          local_url: "/generated/avatar/lilly/smoke-generated.webp",
          local_path: "smoke-generated.webp",
          image_usable: true,
          image_status: "ok",
          expression_variants: {},
          talk_variants: {},
        },
      }),
    });
  });

  return calls;
}

async function installSmokeSettingsGuard(page) {
  let smokeSettings = null;

  function mergeSettingsPatch(patch) {
    smokeSettings = {
      ...(smokeSettings || {}),
      ...patch,
      experience: {
        ...((smokeSettings || {}).experience || {}),
        ...(patch.experience || {}),
      },
      tts: {
        ...((smokeSettings || {}).tts || {}),
        ...(patch.tts || {}),
      },
      llm: {
        ...((smokeSettings || {}).llm || {}),
        ...(patch.llm || {}),
      },
    };
  }

  await page.route("**/api/settings", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      if (!smokeSettings) {
        const response = await route.fetch();
        smokeSettings = await response.json();
      }
      smokeSettings = {
        ...smokeSettings,
        experience: {
          ...(smokeSettings.experience || {}),
          stage_style: "portrait",
        },
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(smokeSettings),
      });
      return;
    }

    if (request.method() === "POST") {
      const patch = request.postDataJSON();
      mergeSettingsPatch(patch || {});
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }

    await route.continue();
  });
}

async function runChatComposerSmoke(page) {
  const composer = page.getByPlaceholder(/Say something to/i);
  await composer.waitFor({ state: "visible", timeout: 10000 });
  await composer.fill("browser smoke ping");
  await composer.press("Enter");
  await page.getByText("browser smoke ping", { exact: true }).waitFor({ state: "visible", timeout: 10000 });
  await waitForBodyText(page, "Browser smoke reply.", 10000);

  const replyCount = await page.getByText("Browser smoke reply.", { exact: true }).count();
  assert(replyCount === 1, `Expected one mocked assistant reply, found ${replyCount}.`);
  const value = await composer.inputValue();
  assert(value === "", "Composer should clear after sending.");

  await composer.fill("rapid duplicate guard");
  const sendButton = page.getByRole("button", { name: "Send message" });
  await sendButton.waitFor({ state: "visible", timeout: 10000 });
  await sendButton.click();
  await sendButton.click({ timeout: 1000 }).catch(() => {});
  await page.getByText("rapid duplicate guard", { exact: true }).waitFor({ state: "visible", timeout: 10000 });
  await page.waitForFunction(() => {
    return (document.body?.innerText?.match(/Browser smoke reply\./g) || []).length >= 2;
  }, { timeout: 10000 });
  const afterRapidSubmitReplyCount = await page.getByText("Browser smoke reply.", { exact: true }).count();
  assert(
    afterRapidSubmitReplyCount === 2,
    `Expected duplicate-submit guard to allow exactly two total mocked replies, found ${afterRapidSubmitReplyCount}.`,
  );

  return { replyCount, afterRapidSubmitReplyCount };
}

async function acceptAdultGateIfPresent(page) {
  const gateButton = page.locator("button").filter({ hasText: /I\s*AM\s*18\+/i }).first();
  try {
    await gateButton.waitFor({ state: "visible", timeout: 8000 });
    await gateButton.click();
    await gateButton.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
  } catch {
    // Gate was already accepted or is not shown.
  }
}

async function openLookStudio(page) {
  const stageOpenButton = page.locator('main button[aria-label="Open Look Studio"]');
  if (await stageOpenButton.count()) {
    await stageOpenButton.click();
    return "stage";
  }
  const railOpenButtons = page.getByRole("button", { name: "Open Look Studio" });
  const railOpenButtonCount = await railOpenButtons.count();
  assert(railOpenButtonCount > 0, "Could not find an Open Look Studio button.");
  await railOpenButtons.last().click();
  return "rail";
}

async function closeLookStudio(page) {
  const closeButton = page.locator('button[aria-label^="Close Look Studio"]').last();
  if (await closeButton.count()) {
    await closeButton.evaluate((button) => button.click());
  }
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForFunction(() => !/LOOK STUDIO/i.test(document.body?.innerText || ""), { timeout: 10000 });
}

async function runWardrobeSmoke(page, mockCalls) {
  const openedFrom = await openLookStudio(page);
  await waitForBodyText(page, "HERO PORTRAIT");
  // Look Studio status now lives in the WorkflowMap row (header chip strip was
  // consolidated away). These labels are the canonical status surface.
  await waitForBodyTextPattern(page, "Current job");
  await waitForBodyTextPattern(page, "Provider");
  await waitForBodyTextPattern(page, "Health");
  await waitForBodyTextPattern(page, "Expression Board");
  await waitForBodyTextPattern(page, "Pack state");
  await waitForBodyTextPattern(page, "Next Job Will Send");
  await waitForBodyTextPattern(page, "Drafts");
  await waitForBodyTextPattern(page, "Owned by|Owner unknown|Compatible|Review owner|No looks in this category yet");
  const ownershipChipCount = await page.getByText(/Owned by|Owner unknown|Copied from|Compatible|Review owner/i).count();
  const bodyText = await visibleBodyText(page);
  const emptyLookLibrary = /No looks in this category yet/i.test(bodyText);
  assert(
    emptyLookLibrary || ownershipChipCount > 0,
    "Look Studio should render asset ownership chips when the active character has look assets.",
  );
  assert(
    !bodyText.includes("Lilly's canonical portrait") || /Character:\s*Lilly/i.test(bodyText),
    "Look Studio should not show Lilly's canonical prompt while another character is active.",
  );
  if (bodyText.toLowerCase().includes("look library") || bodyText.toLowerCase().includes("look packs")) {
    await page.waitForFunction(
      () => /(?:^|\n)\s*(?:Saved\s+)?Look Packs\s*(?:\n|$)/i.test(document.body?.innerText || ""),
      { timeout: 10000 },
    );
    await page.getByText("Generation Setup", { exact: true }).waitFor({ state: "visible", timeout: 10000 });
    const useButtons = page.getByRole("button", { name: "Use" });
    const useCount = await useButtons.count();
    return {
      generatedLookCalls: mockCalls.generateBase,
      savedOutfitUseButtons: useCount,
      clickedUse: false,
      workspace: "look-studio",
      openedFrom,
      ownershipChipCount,
    };
  }
  await page.getByText("Image Provider", { exact: true }).scrollIntoViewIfNeeded();
  await page.getByText("FAL", { exact: false }).waitFor({ state: "visible", timeout: 10000 });
  const generateLookButton = page.getByRole("button", { name: "Generate Look" });
  await generateLookButton.scrollIntoViewIfNeeded();
  await generateLookButton.waitFor({ state: "visible", timeout: 10000 });
  await Promise.all([
    page.waitForResponse((response) =>
      response.url().includes("/api/avatar/generate-base") && response.status() === 200,
      { timeout: 10000 },
    ),
    generateLookButton.click(),
  ]);
  assert(mockCalls.generateBase === 1, `Expected one mocked image-generation call, saw ${mockCalls.generateBase}.`);

  await page.getByText("Saved Look Packs", { exact: true }).scrollIntoViewIfNeeded();
  const useButtons = page.getByRole("button", { name: "Use" });
  const useCount = await useButtons.count();
  let clickedUse = false;
  if (useCount > 0) {
    await useButtons.first().click();
    clickedUse = true;
  }

  await page.getByText("Build Expression Pack", { exact: true }).scrollIntoViewIfNeeded();
  await page.getByText("Avatar Health", { exact: true }).scrollIntoViewIfNeeded();
  return { generatedLookCalls: mockCalls.generateBase, savedOutfitUseButtons: useCount, clickedUse, openedFrom, ownershipChipCount };
}

async function runProviderSmoke(page, mockCalls) {
  await page.locator('button[aria-label="Voice"]').click();
  await page.getByText("Reply Mode", { exact: true }).scrollIntoViewIfNeeded();

  const voiceSection = page.locator("section").filter({ hasText: "Generated TTS Provider" }).first();
  await voiceSection.scrollIntoViewIfNeeded();
  await voiceSection.getByRole("button", { name: /Fast Alt/i }).click();
  const previewButton = voiceSection.getByRole("button", { name: /Preview/i });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/tts") && response.status() === 200, {
      timeout: 10000,
    }),
    previewButton.click(),
  ]);
  assert(mockCalls.tts === 1, `Expected one mocked TTS preview call, saw ${mockCalls.tts}.`);

  await page.locator('button[aria-label="Companion"]').click();
  const modelProviderDetails = page.locator("details").filter({ hasText: "Model & Provider" }).first();
  assert(await modelProviderDetails.count(), "Model & Provider controls should remain visible after voice staging.");
  await modelProviderDetails.scrollIntoViewIfNeeded();
  const modelProviderSummary = modelProviderDetails.locator("summary").first();
  const isOpen = await modelProviderDetails.evaluate((node) => node.open);
  if (!isOpen) await modelProviderSummary.click();

  const providerSelect = modelProviderDetails.locator("select").first();
  await providerSelect.waitFor({ state: "visible", timeout: 10000 });
  const deepSeekOption = providerSelect.locator('option[value="deepseek"]');
  assert(await deepSeekOption.count(), "DeepSeek provider option should be available for staging.");
  await providerSelect.selectOption("deepseek");
  const stagedLlmProvider = await providerSelect.inputValue();
  assert(stagedLlmProvider === "deepseek", `Expected staged LLM provider deepseek, saw ${stagedLlmProvider}.`);

  const text = await visibleBodyText(page);
  assert(text.toLowerCase().includes("provider"), "Provider controls should remain visible after provider staging.");
  return { voicePreviewCalls: mockCalls.tts, stagedLlmProvider };
}

async function runCharacterLibrarySmoke(page) {
  const railToggle = page.getByRole("button", { name: /^Rail$/i }).first();
  if (await railToggle.isVisible().catch(() => false)) {
    await railToggle.click();
  }
  const openLibraryButton = page.getByRole("button", { name: /Open Library/i }).first();
  await openLibraryButton.waitFor({ state: "visible", timeout: 10000 });
  await openLibraryButton.click();
  await waitForBodyText(page, "Character Library", 10000);
  await waitForBodyText(page, "CHARACTERS", 10000);
  await page.getByRole("button", { name: /Edit Dossier/i }).waitFor({ state: "visible", timeout: 10000 });
  await page.getByRole("button", { name: /Edit Dossier/i }).click();
  await waitForBodyText(page, "CHARACTER DOSSIER", 10000);
  await waitForBodyText(page, "IDENTITY", 10000);
  await page.locator("button").filter({ hasText: /^Personality$/i }).last().click();
  await waitForBodyTextPattern(page, "Speech style");
  await waitForBodyTextPattern(page, "Relationship style");
  await page.locator("button").filter({ hasText: /^Memory$/i }).last().click();
  await waitForBodyTextPattern(page, "Memory owned by");
  await waitForBodyTextPattern(page, "Supermemory live");
  await waitForBodyTextPattern(page, "MemPalace archive");
  await page.locator("button").filter({ hasText: /^Prompt Preview$/i }).last().click();
  await waitForBodyTextPattern(page, "Character identity");
  await waitForBodyTextPattern(page, "Private notes injected");
  await page.locator("button").filter({ hasText: /^Identity$/i }).last().click();
  await page.getByRole("button", { name: /Open Base Picker/i }).click();
  await waitForBodyText(page, "BASE IMAGE PICKER", 10000);
  await page.getByRole("button", { name: /^Close$/i }).last().click();
  await page.getByRole("button", { name: /^Close$/i }).first().click();
  await page.getByRole("button", { name: /Return to Chat/i }).click();
  await waitForBodyText(page, "CONVERSATION", 10000);
  return {
    openedLibrary: true,
    openedDossier: true,
    openedDossierFields: true,
    openedMemoryOwnership: true,
    openedPromptPreview: true,
    openedBasePicker: true,
    returnedToChat: true,
  };
}

async function runRendererSmoke(page, skipRendererToggle) {
  if (skipRendererToggle) {
    return { skipped: true };
  }

  const live2dButton = page.locator("button").filter({ hasText: "LIVE2D" }).first();
  const live2dCount = await page.locator("button").filter({ hasText: "LIVE2D" }).count();
  if (!live2dCount || !(await live2dButton.isEnabled())) {
    return { live2dAvailable: false };
  }

  await live2dButton.click();
  await page.waitForFunction(() => document.querySelectorAll("canvas").length > 0, { timeout: 15000 });
  const canvasAfterLive2D = await page.locator("canvas").count();
  const heavyChunksAfterLive2D = rendererChunkNames(await loadedScriptNames(page));

  const portraitButton = page.locator("button").filter({ hasText: "PORTRAIT" }).first();
  await portraitButton.click();
  await page.waitForFunction(() => document.querySelectorAll("canvas").length === 0, { timeout: 10000 });
  const canvasAfterPortrait = await page.locator("canvas").count();

  return { live2dAvailable: true, canvasAfterLive2D, canvasAfterPortrait, heavyChunksAfterLive2D };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { chromium } = loadPlaywright();
  await fs.mkdir(outputDir, { recursive: true });

  const browser = await chromium.launch({
    headless: !args.headed,
    ...(args.executablePath ? { executablePath: args.executablePath } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const consoleMessages = [];
  const failedRequests = [];

  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("requestfailed", (request) => {
    if (isExpectedRequestFailure(request)) return;
    failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || ""}`.trim());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });

  const summary = {};
  const screenshotPath = path.join(outputDir, "latest.png");

  try {
    await installChatMock(page);
    const mockCalls = await installProviderMocks(page);
    await installSmokeSettingsGuard(page);
    await page.addInitScript(() => {
      window.localStorage.setItem("lilly.adult_gate_accepted", "1");
    });
    await page.goto(args.baseUrl, { waitUntil: "domcontentloaded", timeout: 20000 });
    await acceptAdultGateIfPresent(page);
    summary.firstScreen = await runFirstScreenSmoke(page);
    const portraitOnlyScripts = await loadedScriptNames(page);
    const portraitOnlyHeavyChunks = rendererChunkNames(portraitOnlyScripts);
    summary.lazyLoad = { portraitOnlyScripts, portraitOnlyHeavyChunks };
    assert(
      portraitOnlyHeavyChunks.length === 0,
      `Portrait-only load pulled heavy renderer chunks early: ${portraitOnlyHeavyChunks.join(", ")}`,
    );

    summary.chat = await runChatComposerSmoke(page);
    summary.characterLibrary = await runCharacterLibrarySmoke(page);
    summary.providers = await runProviderSmoke(page, mockCalls);
    summary.renderer = await runRendererSmoke(page, args.skipRendererToggle);
    summary.wardrobe = await runWardrobeSmoke(page, mockCalls);

    await page.screenshot({ path: screenshotPath, fullPage: true });

    const nonWebglMessages = consoleMessages.filter((message) => !isExpectedBrowserWarning(message));
    assert(failedRequests.length === 0, `Browser smoke saw failed requests:\n${failedRequests.join("\n")}`);
    assert(
      nonWebglMessages.length === 0,
      `Browser smoke saw console errors/warnings:\n${nonWebglMessages.join("\n")}`,
    );

    console.log(JSON.stringify({
      ok: true,
      baseUrl: args.baseUrl,
      summary,
      ignoredWebglWarningCount: consoleMessages.length - nonWebglMessages.length,
      screenshot: screenshotPath,
    }, null, 2));
  } catch (error) {
    await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    console.error(JSON.stringify({
      ok: false,
      baseUrl: args.baseUrl,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : "",
      failedRequests,
      consoleMessages,
      screenshot: screenshotPath,
    }, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

await main();
