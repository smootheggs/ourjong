import { defineConfig } from "vitest/config";

// Unit tests for the client's plain TypeScript (settings, models). Screens are covered by the
// browser smoke tests in e2e/.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify("test"), __ONLINE_SERVER__: JSON.stringify("") },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
