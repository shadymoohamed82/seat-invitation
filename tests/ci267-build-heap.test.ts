/**
 * CI267: `next build` OOM'd under the self-imposed 1536MB heap cap.
 * Fix reduces real webpack memory and raises the cap to builder
 * capacity — without weakening build gates. Pin both halves so a
 * future "fix" cannot silently re-cap the heap or skip lint/types.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

describe("CI267 build heap", () => {
  it("heap cap matches CI/Vercel builder capacity, not 1536", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    const m = pkg.scripts.build.match(/--max-old-space-size=(\d+)/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(4096);
  });

  it("webpack memory optimizations on, lint/type gates stay on", () => {
    const cfg = read("next.config.ts");
    expect(cfg).toContain("webpackMemoryOptimizations: true");
    expect(cfg).not.toContain("ignoreDuringBuilds");
    expect(cfg).not.toContain("ignoreBuildErrors");
  });
});
