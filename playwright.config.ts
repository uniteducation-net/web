import { defineConfig, devices } from "@playwright/test";

// The built Worker on the real runtime, with a stand-in for GitHub and the AI
// (vite.config.ts, mode e2e). Run: pnpm test:e2e
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/support/fill-library.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 3,
  timeout: 30_000,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    actionTimeout: 6_000,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: [
    {
      command: "node tests/e2e/support/fake-github.mjs",
      url: "http://localhost:4010/test/ready",
      reuseExistingServer: !process.env.CI,
    },
    {
      command:
        "node tests/e2e/support/write-secrets.mjs && vite preview --mode e2e --port 3000 --strictPort",
      url: "http://localhost:3000/robots.txt",
      timeout: 60_000,
    },
  ],
});
