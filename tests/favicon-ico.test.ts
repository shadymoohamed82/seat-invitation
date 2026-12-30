/**
 * favicon.ico (v2.27).
 *
 * Chromium requests /favicon.ico on fresh contexts even though the
 * page declares /favicon.svg — and the 404 it got back failed the
 * guest-3d @390 screens check (CI runs #50/#53, and local screens
 * runs 2–3 of the v2.27 proof; the CDP Network watch named the URL
 * for the first time). The file is generated at build time from the
 * checked-in base64 in src/lib/favicon-ico-b64.ts, exactly like
 * og-seal.png — never committed as a binary.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

describe("favicon.ico", () => {
  it("public/favicon.ico exists, is a real ICO (magic 00 00 01 00), multi-size", () => {
    const file = path.join(ROOT, "public", "favicon.ico");
    expect(fs.existsSync(file)).toBe(true);
    const buf = fs.readFileSync(file);
    expect([...buf.subarray(0, 4)]).toEqual([0x00, 0x00, 0x01, 0x00]);
    // ICO directory count (bytes 4-5, little-endian): 16/32/48/64.
    expect(buf.readUInt16LE(4)).toBe(4);
    expect(buf.length).toBeGreaterThan(1000);
  });

  it("the write script is wired into prebuild / predev / pretest", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    for (const hook of ["prebuild", "predev", "pretest"]) {
      expect(pkg.scripts[hook]).toContain("write-favicon-ico");
    }
  });

  it("the generated file is gitignored (bytes live as text, like og-seal)", () => {
    const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
    expect(gitignore).toContain("public/favicon.ico");
  });
});
