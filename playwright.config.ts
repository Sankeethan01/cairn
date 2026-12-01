import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    // Optional: point at a Chromium you already have instead of the one Playwright downloads.
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Production build, in-memory database, no AI keys: the whole suite runs offline and is deterministic.
    command: `npm run build && npx next start -p ${port}`,
    port,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      // Default: embedded in-memory Postgres. Set E2E_DATABASE_URL to run the suite against a real server.
      PGLITE_DIR: "memory://",
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "",
      AUTH_SECRET: "e2e-secret-not-for-production-0123456789",
      AUTH_TRUST_HOST: "true",
      ANTHROPIC_API_KEY: "",
      OPENAI_API_KEY: "",
      LOG_LEVEL: "warn",
    },
  },
});
