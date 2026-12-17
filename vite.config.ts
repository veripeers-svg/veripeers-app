// VeriPeers — Vite config (standalone / deploy edition)
// The client lives in ./client (index.html loads ./src/main.tsx).
// `bun run dev:client` serves it with hot reload on http://localhost:5173
// and proxies /actions to the local Bun server on :8787.
// `bun run build` outputs to ./client/dist, which the local server serves.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      "/actions": "http://localhost:8787",
    },
  },
});
