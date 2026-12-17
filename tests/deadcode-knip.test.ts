/**
 * Knip dead-code gate pin (market-OSS round, 2026-12-17).
 * Adoption record: docs/open-source-adopted.md.
 *
 * The gate itself is `npm run check:deadcode` (knip over files,
 * dependencies, unlisted, binaries, unresolved — zero issues).
 * This test pins the wiring so the gate cannot quietly rot:
 * exact knip version, gate scope, and every ignore entry named.
 * Adding an ignore must be a deliberate, reviewed act: update
 * this pin and the justification table in the adoption doc.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"),
);

describe("knip dead-code gate", () => {
  it("knip is a pinned devDependency, never a runtime dependency", () => {
    expect(pkg.devDependencies.knip).toBe("6.56.2");
    expect(pkg.dependencies.knip).toBeUndefined();
  });

  it("the gate script covers files and dependencies at zero issues", () => {
    expect(pkg.scripts["check:deadcode"]).toBe(
      "knip --include files,dependencies,unlisted,binaries,unresolved --reporter compact",
    );
    expect(pkg.scripts["check:deadcode:report"]).toContain("--no-exit-code");
  });

  it("manual ops scripts are entry points, not dead files", () => {
    expect(pkg.knip.entry).toEqual(["scripts/**/*.{ts,mjs,js}"]);
  });

  it("every ignore is named and minimal", () => {
    // sharp: Next.js image optimization loads it at runtime when
    // installed; no source import exists by design.
    // postcss-load-config: referenced only by a JSDoc type in
    // postcss.config.js. k6: module provided by the k6 binary
    // for scripts/k6/night-300.js, not an npm package.
    expect(pkg.knip.ignoreDependencies).toEqual([
      "sharp",
      "postcss-load-config",
      "k6",
    ]);
    // openssl: system binary spawned by tests/pg-tls.test.ts.
    expect(pkg.knip.ignoreBinaries).toEqual(["openssl"]);
    // The shared barrel carries the layering rule and re-exports
    // nothing on purpose (one import path per shared module).
    expect(pkg.knip.ignoreFiles).toEqual(["src/lib/shared/index.ts"]);
  });

  it("the unused dependency knip found stays removed", () => {
    expect(pkg.dependencies["@ai-sdk/react"]).toBeUndefined();
    expect(pkg.devDependencies["@ai-sdk/react"]).toBeUndefined();
  });
});
