import { defineConfig, devices } from "@playwright/test";

/**
 * Browser smoke tests: the built game (apps/client/dist, as it ships in the APK) served by
 * `vite preview` and driven in Chromium at a tablet size and a phone size, with the online game
 * server and a stand-in for the app's local-network server beside it. Build first:
 *   OURJONG_APK=1 npm run build -w client && npm run e2e -w e2e
 */
export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, hasTouch: true } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "npm run preview -w client -- --host 127.0.0.1 --port 4173 --strictPort",
      cwd: "..",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // Play Together: the online game server (apps/server), on its own port.
    {
      command: "npx tsx apps/server/src/index.ts",
      cwd: "..",
      url: "http://127.0.0.1:3101/health",
      env: { PORT: "3101" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // Play Together on the Wi-Fi: a stand-in for the app's local server (tools/lan-relay.mjs).
    {
      command: "node e2e/tools/lan-relay.mjs 4180",
      cwd: "..",
      url: "http://127.0.0.1:4180/address",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // A second relay for the board games' Wi-Fi test (a relay carries one host at a time).
    {
      command: "node e2e/tools/lan-relay.mjs 4181",
      cwd: "..",
      url: "http://127.0.0.1:4181/address",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // A third for the card tables' Wi-Fi test.
    {
      command: "node e2e/tools/lan-relay.mjs 4182",
      cwd: "..",
      url: "http://127.0.0.1:4182/address",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // A fourth for Rummy Tiles on the Wi-Fi (one host per relay, so each Wi-Fi test has its own).
    {
      command: "node e2e/tools/lan-relay.mjs 4183",
      cwd: "..",
      url: "http://127.0.0.1:4183/address",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
