import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `base: "./"` est OBLIGATOIRE : les assets doivent être résolus en relatif,
// sinon ils cassent sur https://<user>.github.io/<repo>/ (chemins absolus /assets/...).
//
// La config des tests (clé `test`) vit dans vitest.config.ts : l'y mettre ici
// ferait tirer `vitest/config`, qui embarque ses propres types de vite et entre
// en conflit avec ceux de vite 8 sous `tsc --noEmit`.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
