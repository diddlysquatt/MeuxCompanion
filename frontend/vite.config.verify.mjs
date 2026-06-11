// TEMPORARY presence-mode verification config — safe to delete.
// Runs the Vite dev server (new source) with /api and /static proxied to the
// already-running integrated LillyCompanion server on :8012.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  plugins: [react(), tailwindcss()],
  server: {
    port: 5199,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8013",
      "/static": "http://127.0.0.1:8013",
    },
  },
});
