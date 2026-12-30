import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

export default defineConfig({
  // Relative paths, so the site works at any address, including a project page on GitHub Pages.
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  build: { target: "es2023", chunkSizeWarningLimit: 700 },
  test: { include: ["tests/**/*.test.ts"] },
})
