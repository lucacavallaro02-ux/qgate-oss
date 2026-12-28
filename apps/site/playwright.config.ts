import { defineConfig, devices } from "@playwright/test";

const BASE = process.env.QGATE_BASE_PATH ?? "/qgate-oss";

// Tests the built static export (npm run build, QGATE_BASE_PATH=/qgate-oss) as GitHub Pages serves it.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:4173${BASE}/`, trace: "off" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Pre-installed browser in CI containers; unset locally to use Playwright's own.
        launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
      },
    },
  ],
  webServer: { command: "node e2e/serve.mjs", url: `http://127.0.0.1:4173${BASE}/en/`, reuseExistingServer: true },
});
