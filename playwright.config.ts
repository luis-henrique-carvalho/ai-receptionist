import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3005);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;

const webServerEnv = Object.fromEntries(
  Object.entries({
    ...process.env,
    AI_PROVIDER: process.env.AI_PROVIDER || "mock",
    DEMO_REFERENCE_NOW: process.env.DEMO_REFERENCE_NOW || "2030-05-15T09:00:00-03:00",
  }).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
);

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: webServerEnv,
  },
});
