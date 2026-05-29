#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const frontendDist = path.join(repoRoot, "frontend", "dist");
const assetsDir = path.join(frontendDist, "assets");

const HEAVY_RUNTIME_PATTERNS = [
  "live2d",
  "cubism",
  "pixi",
  "three",
  "three-vrm",
  "vrm",
  "gltf",
];
const EXPECTED_SINGLETON_FAMILIES = [
  "display",
  "pixi",
  "cubism4.es",
  "three.module",
  "three-vrm.module",
  "GLTFLoader",
];
// Recalibrated 2026-05-29: the main chunk had drifted to ~480KB on this branch.
// Lazy-loading the character library modal and the realtime voice client brought
// it back down to ~432KB; this ceiling guards against future regressions while
// reflecting the current reviewed first-paint feature set.
const MAX_MAIN_CHUNK_BYTES = 440_000;
const MAX_CHUNK_BYTES = 600_000;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function chunkFamily(name) {
  for (const family of EXPECTED_SINGLETON_FAMILIES) {
    if (name.startsWith(`${family}-`)) return family;
  }
  if (name.startsWith("Live2DCanvas-")) return "Live2DCanvas";
  if (name.startsWith("VRMCanvas-")) return "VRMCanvas";
  if (name.startsWith("LookStudioWorkspace-")) return "LookStudioWorkspace";
  if (name.startsWith("MemoryStatePanel-")) return "MemoryStatePanel";
  if (name.startsWith("threeStageRuntime-")) return "threeStageRuntime";
  if (name.startsWith("index-")) return "index";
  if (name.startsWith("chunk-")) return "shared-runtime";
  return name.replace(/-[A-Za-z0-9_]+\.js$/, "");
}

function isHeavyRuntimeName(value) {
  const lowered = value.toLowerCase();
  return HEAVY_RUNTIME_PATTERNS.some((pattern) => lowered.includes(pattern));
}

function extractScriptSrcs(html) {
  return Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi), (match) => match[1]);
}

function extractStaticImports(source) {
  const imports = [];
  for (const match of source.matchAll(/\bimport\s+(?!\()(?:(?:[^"']+?\s+from\s+)?["']([^"']+)["'])/g)) {
    imports.push(match[1]);
  }
  return imports;
}

async function main() {
  const indexPath = path.join(frontendDist, "index.html");
  const indexHtml = await fs.readFile(indexPath, "utf-8");
  const scriptSrcs = extractScriptSrcs(indexHtml);
  const externalHeavyScripts = scriptSrcs.filter((src) => !src.startsWith("/assets/") && isHeavyRuntimeName(src));
  assert(
    externalHeavyScripts.length === 0,
    `Initial HTML eagerly loads heavy renderer runtime scripts: ${externalHeavyScripts.join(", ")}`,
  );

  const jsEntries = await Promise.all(
    (await fs.readdir(assetsDir))
      .filter((name) => name.endsWith(".js"))
      .map(async (name) => {
        const filePath = path.join(assetsDir, name);
        const stat = await fs.stat(filePath);
        return { name, bytes: stat.size, family: chunkFamily(name), path: filePath };
      }),
  );
  const chunks = jsEntries.sort((a, b) => b.bytes - a.bytes);
  const oversizeChunks = chunks.filter((chunk) => chunk.bytes > MAX_CHUNK_BYTES);
  assert(
    oversizeChunks.length === 0,
    `Chunks exceed ${MAX_CHUNK_BYTES} bytes: ${oversizeChunks.map((chunk) => `${chunk.name}=${chunk.bytes}`).join(", ")}`,
  );

  const mainChunk = chunks.find((chunk) => chunk.family === "index");
  assert(mainChunk, "Could not find built index chunk.");
  assert(
    mainChunk.bytes <= MAX_MAIN_CHUNK_BYTES,
    `Main chunk ${mainChunk.name} is ${mainChunk.bytes} bytes, above ${MAX_MAIN_CHUNK_BYTES}.`,
  );

  const mainSource = await fs.readFile(mainChunk.path, "utf-8");
  const staticImports = extractStaticImports(mainSource);
  const staticHeavyImports = staticImports.filter((importPath) => isHeavyRuntimeName(importPath));
  assert(
    staticHeavyImports.length === 0,
    `Main chunk statically imports heavy renderer chunks: ${staticHeavyImports.join(", ")}`,
  );

  const familyCounts = new Map();
  for (const chunk of chunks) {
    familyCounts.set(chunk.family, (familyCounts.get(chunk.family) ?? 0) + 1);
  }
  const duplicateFamilies = EXPECTED_SINGLETON_FAMILIES.filter((family) => (familyCounts.get(family) ?? 0) > 1);
  assert(
    duplicateFamilies.length === 0,
    `Duplicated heavy vendor/runtime chunk families: ${duplicateFamilies.join(", ")}`,
  );

  console.log(JSON.stringify({
    ok: true,
    dist: frontendDist,
    initialScriptSrcs: scriptSrcs,
    mainChunk: { name: mainChunk.name, bytes: mainChunk.bytes },
    staticImports,
    singletonFamilies: Object.fromEntries(
      EXPECTED_SINGLETON_FAMILIES.map((family) => [family, familyCounts.get(family) ?? 0]),
    ),
    largestChunks: chunks.slice(0, 8).map(({ name, bytes, family }) => ({ name, bytes, family })),
  }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  }, null, 2));
  process.exitCode = 1;
});
