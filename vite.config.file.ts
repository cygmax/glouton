/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Config utilisée UNIQUEMENT pour produire le fichier unique ouvrable
 * directement depuis le disque (double-clic sur `glouton.html`).
 *
 * Deux différences avec la config normale, et c'est important :
 *  - `format: "iife"` : un script classique, pas un module ES. Les modules ES
 *    sont bloqués par les navigateurs sur les URL `file://` (CORS), donc
 *    `dist/index.html` ouvert par double-clic affiche une page blanche.
 *  - `base: "./"` pour que les chemins soient relatifs.
 */
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist-file",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    rollupOptions: {
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "app.js",
        assetFileNames: "app.[ext]",
      },
    },
  },
});