import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/**
 * Which Chromium to launch: the FULL chromium build already installed
 * under ~/.cache/ms-playwright (chromium-1148), NOT the headless-shell
 * build @playwright/test defaults to in headless mode — the shell
 * binary was never installed here, and every test failed at launch
 * until this pointed at the full binary (the same binary the
 * verify-screens harness resolves). Precedence mirrors the harness:
 * CHROME_PATH wins, else the newest chromium build's chrome-linux
 * binary under PLAYWRIGHT_BROWSERS_PATH or ~/.cache/ms-playwright.
 */
function resolveChromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const defaultCache = path.join(process.env.HOME ?? "~", ".cache/ms-playwright");
  const roots = process.env.PLAYWRIGHT_BROWSERS_PATH
    ? [process.env.PLAYWRIGHT_BROWSERS_PATH, defaultCache]
    : [defaultCache];
  for (const cache of roots) {
    try {
      const versions = fs
        .readdirSync(cache)
        .filter((d) => /^chromium-\d+$/.test(d))
        .sort((a, b) => Number(b.slice("chromium-".length)) - Number(a.slice("chromium-".length)));
      for (const version of versions) {
        for (const sub of ["chrome-linux/chrome", "chrome-linux64/chrome"]) {
          const candidate = path.join(cache, version, sub);
          if (fs.existsSync(candidate)) return candidate;
        }
      }
    } catch {
      // Cache missing or unreadable — try the next root.
    }
  }
  throw new Error(
    "visual baselines: no Chromium found under ~/.cache/ms-playwright — set CHROME_PATH or install the Playwright browser.",
  );
}

/**
 * Visual baselines for the money screens — see tests/visual/README.md.
 *
 * The spec requires an already-running SCRATCH production server
 * (never the live site): `DATABASE_PATH=$TMPDIR/screens.db npm run
 * start`, with the demo seeded (`npm run db:seed-demo`). Pass its
 * URL as BASE_URL. Global setup creates one baseline event + guest
 * through the public API and global teardown deletes it; nothing is
 * left behind in the scratch DB.
 *
 * Baselines live in tests/visual/__snapshots__/ next to the spec.
 * A diff is a failed assertion; updating a baseline is a deliberate,
 * reviewed act — never a reflex (`npx playwright test --update-snapshots`
 * rewrites them all, so review the diff like code).
 *
 * @playwright/test is NOT in package.json (this round may not touch
 * it): install it --no-save into node_modules to run these locally
 * (`npm install --no-save --legacy-peer-deps @playwright/test@1.49.1`
 * — the version that pairs with the installed chromium-1148 and the
 * repo's playwright-core 1.49.1). The coordinator adds the
 * devDependency when the suite wires into CI.
 */
export default defineConfig({
  testDir: "./tests/visual",
  globalSetup: "./tests/visual/global-setup.ts",
  globalTeardown: "./tests/visual/global-teardown.ts",
  snapshotPathTemplate: "{testDir}/__snapshots__/{arg}{ext}",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    launchOptions: {
      executablePath: resolveChromePath(),
      args: ["--no-sandbox"],
    },
  },
});
