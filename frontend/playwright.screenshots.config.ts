import { defineConfig, devices } from "@playwright/test";

import e2e from "./playwright.config";

/**
 * Retakes the README screenshots in docs/images with `npm run screenshots`. It starts the same
 * servers as the e2e tests, so it also replaces `.next` with a production build.
 */
export default defineConfig({
  ...e2e,
  testDir: "./screenshots",
  outputDir: "./screenshots/test-results",
  retries: 0,
  reporter: "list",
  timeout: 60_000,
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // 1280px is the widest layout's breakpoint; 2x keeps text sharp on high-density screens.
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 2,
        // The README shows the light theme.
        colorScheme: "light",
        reducedMotion: "reduce",
      },
    },
  ],
});
