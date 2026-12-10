/**
 * Feature-boundary gate — tests/feature-boundaries.test.ts
 *
 * The CI gate for the boundary rule (GUIDE.md §4.1, bulletproof-react):
 * `scripts/check-feature-boundaries.mjs` is dependency-free and runs
 * under plain node; this file wires it into the vitest suite so a
 * boundary violation fails CI the same way a failing unit test does.
 *
 * The first test runs the checker against the REAL tree — that is the
 * gate. The remaining tests run it against small throwaway fixture
 * trees in the OS temp dir and prove the checker FAILS on each kind
 * of violation (fail-before proof), so a green suite means the gate
 * actually bites and not that it never runs.
 *
 * The last test proves the pilot migration (src/features/organizer):
 * the new public API and the legacy shims export the same symbols.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECKER = path.join(REPO_ROOT, "scripts", "check-feature-boundaries.mjs");

function runChecker(root: string): { code: number; out: string } {
  try {
    const out = execFileSync("node", [CHECKER, "--root", root], { encoding: "utf8" });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

/** Build a minimal fixture tree under a temp dir. files: relPath -> content. */
function fixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-boundary-"));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return dir;
}

const CLEAN_FEATURE = {
  "src/features/alpha/index.ts": `export * from "./internals";\n`,
  "src/features/alpha/internals.ts": `export const ALPHA = 1;\nexport type Alpha = { n: number };\n`,
  "src/app/page.tsx": `import { ALPHA } from "@/features/alpha";\n export default function Page() { return ALPHA; }\n`,
};

describe("feature-boundary gate (real tree)", () => {
  it("the checker passes on the current tree", () => {
    const { code, out } = runChecker(REPO_ROOT);
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });

  it("a feature directory without a public index.ts fails (R1)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/orphan/impl.ts": `export const X = 1;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R1]");
    expect(out).toContain("orphan");
  });
});

describe("feature-boundary gate (fail-before fixtures)", () => {
  it("a deep import into another feature fails (R2)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/beta/consumer.ts": `import { ALPHA } from "../alpha/internals";\n export const B = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("a deep import from the app layer fails (R2)", () => {
    const dir = fixture({
      "src/features/alpha/index.ts": `export * from "./internals";\n`,
      "src/features/alpha/internals.ts": `export const ALPHA = 1;\n`,
      "src/app/page.tsx": `import { ALPHA } from "@/features/alpha/internals";\n export default function Page() { return ALPHA; }\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("a feature importing another feature's public index fails (R3)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/beta/index.ts": `export * from "./impl";\n`,
      "src/features/beta/impl.ts": `import { ALPHA } from "@/features/alpha";\n export const B = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R3]");
  });

  it("a feature importing app code fails (R4)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/alpha/internals.ts": `import { x } from "@/app/helper";\n export const ALPHA = x;\n`,
      "src/app/helper.ts": `export const x = 1;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R4]");
  });

  it("shared code importing a feature fails (R5)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/lib/helper.ts": `import { ALPHA } from "@/features/alpha";\n export const H = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R5]");
  });

  it("a value cycle inside src/features fails (R6)", () => {
    const dir = fixture({
      "src/features/alpha/index.ts": `export * from "./a";\n`,
      "src/features/alpha/a.ts": `import { b } from "./b";\n export const a = b;\n`,
      "src/features/alpha/b.ts": `import { a } from "./a";\n export const b = a;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R6]");
  });

  it("a clean tree — app imports only the public index — passes", () => {
    const { code, out } = runChecker(fixture(CLEAN_FEATURE));
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });
});

describe("pilot migration: src/features/organizer", () => {
  it("the public index exports the identity + logo API", async () => {
    const mod = await import("@/features/organizer");
    expect(typeof mod.resolveDisplayName).toBe("function");
    expect(typeof mod.organizerMonogram).toBe("function");
    expect(typeof mod.accentPassesContrast).toBe("function");
    expect(typeof mod.validateLogoFile).toBe("function");
    expect(typeof mod.processLogoFile).toBe("function");
    expect(mod.ACCENT_MIN_CONTRAST_ON_BLACK).toBe(4.5);
    expect(mod.ORGANIZER_LOGO_MAX_CHARS).toBe(400_000);
    expect(mod.LOGO_MIN_SHORT_SIDE_PX).toBe(256);
  });

  it("the legacy shims re-export exactly the same symbols", async () => {
    const feature = await import("@/features/organizer");
    const identityShim = await import("@/lib/organizer-identity");
    const logoShim = await import("@/lib/organizer-logo");
    // Same function references: the shim is a pass-through, not a copy.
    expect(identityShim.resolveDisplayName).toBe(feature.resolveDisplayName);
    expect(identityShim.organizerMonogram).toBe(feature.organizerMonogram);
    expect(identityShim.accentPassesContrast).toBe(feature.accentPassesContrast);
    expect(logoShim.validateLogoFile).toBe(feature.validateLogoFile);
    expect(logoShim.processLogoFile).toBe(feature.processLogoFile);
    expect(logoShim.ORGANIZER_LOGO_MAX_CHARS).toBe(feature.ORGANIZER_LOGO_MAX_CHARS);
  });
});
