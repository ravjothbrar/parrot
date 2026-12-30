import { defineConfig } from "@playwright/test"
import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"

const audio = (name: string) => fileURLToPath(new URL(`e2e/audio/${name}.wav`, import.meta.url))
/** A browser whose microphone hears a recording. */
const hearing = (name: string) => ({
  permissions: ["microphone"],
  launchOptions: {
    ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${audio(name)}`],
  },
})

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  fullyParallel: true,
  use: { baseURL: "http://localhost:4173" },
  webServer: { command: "npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: !process.env.CI },
  projects: [
    { name: "app", testMatch: /app|model/, use: hearing("lecture") },
    { name: "dictation", testMatch: /dictation/, use: hearing("lecture") },
    { name: "tutor", testMatch: /tutor/, use: hearing("stroma") },
  ],
})
