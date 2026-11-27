/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `base: "./"` est OBLIGATOIRE : les assets doivent être résolus en relatif,
// sinon ils cassent sur https://<user>.github.io/<repo>/ (chemins absolus /assets/...).
export default defineConfig({
  base: "./",
  plugins: [react()],
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});