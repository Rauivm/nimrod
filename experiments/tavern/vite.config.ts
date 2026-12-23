/* import { defineConfig } from "vite";

// Prototipo isolado dentro de nimrod/experiments/tavern, mas falando com o
// backend REAL do Nimrod. Proxy identico ao de frontend/vite.config.js —
// sem ele, chamadas a /api/* caem na propria dev-server do Vite (que
// devolve index.html pra qualquer rota desconhecida, causando erros tipo
// "Unexpected token '<', <!doctype... is not valid JSON").
export default defineConfig({
  root: ".",
  server: {
    port: 5183,
    proxy: {
      "/api": { target: "http://localhost:3001", changeOrigin: true },
      "/uploads": { target: "http://localhost:3001", changeOrigin: true },
      "/ws": { target: "ws://localhost:3001", ws: true, changeOrigin: true },
    },
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
  },
});
 */

import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  server: {
    port: 5183,
    proxy: {
      "/api": {
        target: "http://localhost:8081",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:8081",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:8081",
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
  },
});