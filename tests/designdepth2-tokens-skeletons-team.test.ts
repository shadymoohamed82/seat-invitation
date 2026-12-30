import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8");
const tsxIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxIn(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []);

// Named exclusions: print CSS must stay black-on-white paper, the QR
// modules need fixed dark/light, and the hall caption sits on a photo.
const EXCLUDED = ["PrintSection.tsx", "ShareLinkSheet.tsx", "HallMapSection.tsx"];

describe("design-depth2 — dashboard/door/guests colours are tokens", () => {
  it("no hardcoded hex or bg-white/bg-black/5 outside named exclusions", () => {
    const offenders: string[] = [];
    for (const dir of ["src/components/dashboard", "src/components/door", "src/components/guests"]) {
      for (const file of tsxIn(dir)) {
        if (EXCLUDED.some((x) => file.endsWith(x))) continue;
        const src = read(file);
        if (/#[0-9a-fA-F]{3,8}\b/.test(src) || src.includes("bg-white") || src.includes("bg-black/5")) {
          offenders.push(file);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("new tokens exist in both themes", () => {
    const css = read("src/app/tokens.css"); // S9
    expect(css.match(/--chrome-danger-hairline:/g)).toHaveLength(2);
    expect(css).toContain("--live-track:");
  });
});

describe("design-depth2 — remaining route skeletons", () => {
  const routes: Array<[string, string]> = [
    ["src/app/events/new/loading.tsx", "event-new"],
    ["src/app/home/profile/loading.tsx", "profile"],
    ["src/app/team/loading.tsx", "team"],
    ["src/app/operator/loading.tsx", "operator"],
    ["src/app/templates/sample/[key]/loading.tsx", "sample"],
    ["src/app/docs/loading.tsx", "docs"],
  ];
  it("each delegates to RouteSkeleton with its variant, no copy", () => {
    for (const [file, variant] of routes) {
      expect(existsSync(file), file).toBe(true);
      const src = read(file);
      expect(src).toContain(`variant="${variant}"`);
      expect(src).not.toMatch(/>[A-Za-z\u0600-\u06FF]/);
    }
    const skeleton = read("src/components/shared/RouteSkeleton.tsx");
    for (const [, variant] of routes) expect(skeleton).toContain(`case "${variant}":`);
  });
  it("guest/door mount their own shape, never RouteSkeleton", () => {
    for (const f of ["src/app/door/loading.tsx", "src/app/invite/[token]/loading.tsx", "src/app/invite/general/[eventId]/loading.tsx"]) {
      expect(existsSync(f), f).toBe(true);
      expect(read(f), f).not.toContain("RouteSkeleton");
      expect(read(f), f).toContain('aria-busy="true"');
    }
    expect(existsSync("src/app/invite/loading.tsx")).toBe(false);
  });
});

describe("design-depth2 — team manage UI", () => {
  it("owner-only rename/transfer/delete with explicit confirmation", () => {
    const src = read("src/app/team/TeamPanel.tsx");
    expect(src).toContain('current.role === "owner"');
    expect(src).toContain("transferToAccountId");
    expect(src).toContain('method: "DELETE"');
    expect(src).toContain("dict.teamTransferConfirm");
    expect(src).toContain("dict.teamDeleteConfirm");
    expect(src).toContain("dict.cancel");
  });
  it("copy exists EN and AR, Arabic pure", () => {
    const en = read("src/lib/i18n/en.ts");
    const ar = read("src/lib/i18n/ar.ts");
    for (const key of ["teamManageTitle", "teamRenameWhat", "teamTransferWhat", "teamTransferAction",
      "teamTransferConfirm", "teamDeleteWhat", "teamDeleteAction", "teamDeleteConfirm"]) {
      expect(en, key).toContain(`${key}:`);
      const line = ar.split("\n").find((l) => l.includes(`${key}:`)) ?? "";
      expect(line, key).toMatch(/[\u0600-\u06FF]/);
      expect(line.replace(key, ""), key).not.toMatch(/[A-Za-z]{3,}/);
    }
  });
});
