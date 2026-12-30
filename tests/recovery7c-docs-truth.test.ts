/**
 * REC-7 Lane C — docs/board truth at live head 059f7cf (CI #525).
 * Fail-first pins: STATUS/README/ARCHITECTURE still named the
 * 2026-12-25 head 1911fa5 as current and STATUS said OpenAPI
 * 2.0.0 while the contract is 2.1.0; no beta-readiness ranking
 * existed. Docs must match code/Git/live today and distinguish
 * local / committed / CI-verified / live-verified.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("docs truth (REC-7C, head-pointer since Detail30-D)", () => {
  it("STATUS points at board/CI/health, pins contract versions", () => {
    const s = read("docs/STATUS.md");
    expect(s).toContain("/api/health");
    expect(s).toMatch(/final-head CI/);
    expect(s).not.toContain("059f7cf");
    expect(s).toContain("OpenAPI `2.1.0`");
    expect(s).not.toContain("OpenAPI `2.0.0`");
    expect(s).not.toMatch(/Remote `main` head \| `1911fa5/);
    expect(s).toContain("000`–`055");
    expect(s).toContain("beta-readiness.md");
  });

  it("migrations on disk match the documented range", () => {
    const files = readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort();
    expect(files[0]).toMatch(/^000-/);
    expect(files[files.length - 1]).toMatch(/^055-/);
    expect(files).toHaveLength(56);
    expect(read("docs/versioning.md")).toContain("`000`–`055` (next free `056`)");
  });

  it("README and ARCHITECTURE point at board/health, no copied head", () => {
    for (const f of ["README.md", "ARCHITECTURE.md"]) {
      expect(read(f), f).toContain("/api/health");
      expect(read(f), f).not.toContain("059f7cf");
    }
  });

  it("backup drill records the REC-7C re-measurement honestly", () => {
    const d = read("docs/backup-drill.md");
    expect(d).toContain("2026-12-29");
    expect(d).toContain("BACKUP DRILL: PASS");
    expect(d).toMatch(/Neon instant-restore remains undrilled|never run/);
    expect(d).toMatch(/staging PG proof still owed|not a Neon RTO/);
  });

  it("beta-readiness ranks blockers with owners and named human gates", () => {
    expect(existsSync("docs/beta-readiness.md")).toBe(true);
    const b = read("docs/beta-readiness.md");
    expect(b).toMatch(/launch-essential/i);
    expect(b).toMatch(/deferrable/i);
    for (const needle of [
      "/api/health",
      "Shady",
      "real organizer",
      "door",
      "Neon",
      "token HIGH",
      "pricing",
      "not a CI gate",
      "300",
      "WEBHOOK_MASTER_KEY",
      "R2",
      "FIX-closer",
    ]) expect(b, needle).toContain(needle);
    // Never claim what is not proven.
    expect(b).not.toMatch(/300 concurrent (is|are) proven/);
    expect(b).not.toMatch(/Neon restore (is|was) (drilled|proven)/);
  });
});
