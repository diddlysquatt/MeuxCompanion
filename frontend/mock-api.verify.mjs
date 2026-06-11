// TEMPORARY presence-mode verification mock API — safe to delete.
// Serves just enough of the LillyCompanion API for the frontend to boot so the
// presence layout can be exercised without touching the live backend.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const avatarCandidates = [
  path.join(repoRoot, "output", "browser-smoke", "latest.png"),
];
const avatarFile = avatarCandidates.find((p) => fs.existsSync(p)) ?? null;

const NOW = new Date().toISOString();
const settings = {
  llm: { provider: "mock", model: "mock-model" },
  tts: { provider: "none", voice: "" },
  tts_providers: {},
  llm_providers: {},
  active_character: "lilly",
  onboarding_complete: true,
  experience: {
    mode: "lilly_desktop",
    reply_mode: "text",
    tone_mode: "adaptive",
    idle_mode: "off",
    stage_preset: "default",
    nsfw_on: false,
    auto_scroll: true,
    voice_auto_after_input: true,
    stage_style: "portrait",
    stage_zoom: 1.05,
    stage_framing: "half",
    stage_background: "transparent",
    ui_theme: "rose",
    ui_backdrop: "ambient",
    ui_density: "comfortable",
  },
  openclaw: { enabled: false, gateway_url: "", agent_id: "", session_user: "", message_channel: "" },
  supermemory: { enabled: false, container_tag: "", shadow_sync: false },
  avatar: {},
};

const asset = {
  id: "mock-asset-1",
  character_id: "lilly",
  category: "canonical",
  slot: "fullbody",
  prompt: "mock",
  tags: [],
  local_url: "/static/mock-avatar.png",
  is_primary: true,
  image_usable: true,
  hidden: false,
  expression_variants: {},
  talk_variants: {},
  created_at: NOW,
};

const routes = {
  "/api/characters": [
    { id: "lilly", name: "Lilly", live2d_model: null, preview_asset_id: asset.id, preview_asset_url: asset.local_url },
  ],
  "/api/models": [],
  "/api/settings": settings,
  "/api/memory/profile": { facts: [], summary: "", updated_at: NOW },
  "/api/avatar/assets": { assets: [asset] },
  "/api/avatar/outfits": { outfits: [] },
  "/api/state/lilly": {
    state: {
      trust: 0.42,
      affection: 0.58,
      mood: "warm",
      energy: 0.7,
      relationship_summary: "mock",
      updated_at: NOW,
      visual_state: {
        asset_id: asset.id,
        outfit_id: null,
        outfit_name: "",
        category: "canonical",
        expression: "soft_smile",
        source: "mock",
        updated_at: NOW,
      },
    },
  },
  "/api/image/pirate/jobs": { jobs: [] },
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const route = url.pathname;
  if (route === "/static/mock-avatar.png" && avatarFile) {
    res.writeHead(200, { "Content-Type": "image/png" });
    fs.createReadStream(avatarFile).pipe(res);
    return;
  }
  if (route.startsWith("/api/chat/history/")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ messages: [
      { role: "user", content: "Hey, are you there?" },
      { role: "assistant", content: "*smiles softly* Always. I was just thinking about you." },
    ], total: 2 }));
    return;
  }
  if (route in routes) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(routes[route]));
    return;
  }
  if (req.method === "POST") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ detail: `mock: no route ${route}` }));
});

server.listen(8013, "127.0.0.1", () => {
  console.log("mock api on http://127.0.0.1:8013 (avatar: " + (avatarFile ?? "none") + ")");
});
