/**
 * Row 6 (feature boundaries): door/checkin extraction.
 * Structure pins: door UI behind src/features/door/index.tsx,
 * server check-in behind src/features/checkin/index.ts, no god
 * file >500 lines in the door surface, old paths gone (no shims).
 * Behaviour (QR, 2nd scan, name-list, offline, PIN, C#10) is
 * proven by the existing door and checkin suites re-pointed at
 * the feature indexes.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(ROOT, p));
const lines = (p: string) => read(p).split("\n").length;

describe("row 6 door feature extraction", () => {
  it("door UI lives behind the feature index; old component path is gone", () => {
    expect(exists("src/features/door/index.tsx")).toBe(true);
    expect(exists("src/features/door/door-view.tsx")).toBe(true);
    expect(exists("src/components/DoorView.tsx")).toBe(false);
    expect(read("src/app/door/page.tsx")).toContain("@/features/door");
  });

  it("server check-in lives behind its feature index; old lib path is gone", () => {
    expect(exists("src/features/checkin/index.ts")).toBe(true);
    expect(exists("src/lib/checkin.ts")).toBe(false);
  });

  it("no door-surface file exceeds 500 lines", () => {
    const files = [
      ...fs.readdirSync(path.join(ROOT, "src/features/door")).map((f) => `src/features/door/${f}`),
      ...fs.readdirSync(path.join(ROOT, "src/features/checkin")).map((f) => `src/features/checkin/${f}`),
      ...fs.readdirSync(path.join(ROOT, "src/components/door")).map((f) => `src/components/door/${f}`),
    ].filter((f) => /\.tsx?$/.test(f));
    for (const f of files) expect(lines(f), f).toBeLessThanOrEqual(500);
  });

  it("client door barrel never re-exports server check-in (pg leak guard)", () => {
    const idx = read("src/features/door/index.tsx");
    expect(idx).not.toMatch(/from\s+"[^"]*features\/checkin/);
    expect(idx).not.toMatch(/export \{[^}]*\bcheckIn\b/);
  });
});
