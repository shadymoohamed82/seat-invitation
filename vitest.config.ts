import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    // Runs once per test-file worker, before the test file: drops any
    // DATABASE_URL, points DATABASE_PATH at a fresh temp SQLite file,
    // and migrates it (see tests/vitest.setup.ts). Test files that
    // call useTempDb() replace it with their own migrated temp DB.
    setupFiles: ["./tests/vitest.setup.ts"],
    // Each test file runs in its own worker, so each gets its own
    // DATABASE_PATH temp file and its own database singleton.
    isolate: true,
    testTimeout: 30_000,
    // Wave 5: hookTimeout 60s (vitest default is 10s). The pg-mem
    // test files seed the demo + migrate in beforeAll, which takes
    // ~10.5s in the current tree — at the default the hook times out
    // under load (seen on tests/event-list-privacy.test.ts and
    // tests/checkin-events-privacy.test.ts). A test's own timeout is
    // still 30s; only the setup/teardown hooks get the longer budget.
    hookTimeout: 60_000,
    // Premium round: Playwright visual specs live under tests/visual/
    // and run via `npx playwright test`, never under vitest — vitest
    // would try to collect money-screens.spec.ts and fail on
    // Playwright's beforeAll/globalSetup. The defaults are repeated
    // here because setting `exclude` replaces them.
    exclude: [
      "node_modules/**",
      "dist/**",
      ".idea/**",
      ".git/**",
      ".cache/**",
      "tests/visual/**",
    ],
    // v2.5.1: cap parallel test files at 2. The suite flaked on
    // ~1.5-CPU machines because every pg test file spawns its own
    // bridge worker thread on top of its vitest worker — with the
    // default (CPU-count) parallelism the pg-mem workers starved
    // past the bridge timeout and the kill destroyed their in-memory
    // database (see pg-bridge.ts). Two files at a time keeps the
    // suite fast on big machines and reliable on small ones.
    maxWorkers: 2,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
