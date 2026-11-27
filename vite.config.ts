import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// `base: "./"` est OBLIGATOIRE : les assets doivent être résolus en relatif,
// sinon ils cassent sur https://<user>.github.io/<repo>/ (chemins absolus /assets/...).
//
// La config des tests (clé `test`) vit dans vitest.config.ts : l'y mettre ici
// ferait tirer `vitest/config`, qui embarque ses propres types de vite et entre
// en conflit avec ceux de vite 8 sous `tsc --noEmit`.
//
// La PWA (service worker + manifest) n'est activée que si VITE_PWA=true
// (build de déploiement, `npm run build:pwa`) : en dev et dans le fichier
// unique `glouton.html` (file://), un service worker ne servirait à rien.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const avecPwa = env.VITE_PWA === "true";
  return {
    base: "./",
    plugins: [
      react(),
      ...(avecPwa
        ? [
            VitePWA({
              registerType: "autoUpdate",
              // Enregistrement du SW fait à la main dans main.tsx.
              injectRegister: null,
              includeAssets: [
                "glouton.svg",
                "apple-touch-icon.png",
                "icon-192.png",
                "icon-512.png",
                "icon-512-maskable.png",
              ],
              manifest: {
                name: "Glouton — carnet de recettes",
                short_name: "Glouton",
                description: "Tes meilleures recettes, dans un carnet qui ne se tache pas.",
                theme_color: "#a86a2a",
                background_color: "#fffdf8",
                display: "standalone",
                start_url: ".",
                scope: ".",
                icons: [
                  { src: "glouton.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
                  { src: "icon-192.png", sizes: "192x192", type: "image/png" },
                  { src: "icon-512.png", sizes: "512x512", type: "image/png" },
                  {
                    src: "icon-512-maskable.png",
                    sizes: "512x512",
                    type: "image/png",
                    purpose: "maskable",
                  },
                ],
              },
            }),
          ]
        : []),
    ],
  };
});
