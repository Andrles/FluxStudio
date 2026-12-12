import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.FLUX_STUDIO_TEST_URL ?? "http://127.0.0.1:7863",
    viewport: { width: 1512, height: 900 },
    colorScheme: "dark",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    },
  },
  outputDir: "test-results",
});
