import { defineConfig, devices } from "@playwright/test";

import { e2eEnv, PORT } from "./e2e/settings";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/start-fakes.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Whatever is running already could be another build, on another database.
    reuseExistingServer: false,
    timeout: 180_000,
    env: e2eEnv(),
  },
});
