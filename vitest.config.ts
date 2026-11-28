import { defineConfig } from "vitest/config";

// Config des tests uniquement. Quand ce fichier existe, Vitest le lit à la
// place de vite.config.ts : `base` et le plugin react ne servent que dans le
// build/dev, pas pour les tests. Les tests vivent dans `tests/` (dossier dédié),
// pas à côté du code testé.
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
