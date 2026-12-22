/**
 * Market-gaps2 slice C: per-occasion photography.
 * Every occasion its own own-generated photo (never another
 * persona's room), budgeted, provenance-recorded, static files
 * only (never in the DB), SVG Atmosphere fallback underneath.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { OCCASION_DEFAULTS, OCCASION_KEYS } from "@/lib/shared/occasion-defaults";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const OCCASION_FILES = [
  "engagement", "katb-kitab", "henna",
  "birthday", "graduation", "baby-shower",
];

describe("occasion photography: own, separated, budgeted, provenanced", () => {
  it("six occasion photos exist at 1600x900, each <=220KB, six <=900KB", () => {
    let total = 0;
    for (const name of OCCASION_FILES) {
      const file = path.join(process.cwd(), `public/imagery/${name}.jpg`);
      const bytes = fs.statSync(file).size;
      expect(bytes).toBeLessThanOrEqual(220 * 1024);
      total += bytes;
      // JPEG SOF0/SOF2 carries the frame size; assert 1600x900.
      const buf = fs.readFileSync(file);
      let dims: [number, number] | null = null;
      for (let i = 2; i < buf.length - 9; i++) {
        if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) {
          dims = [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
          break;
        }
      }
      expect(dims).toEqual([1600, 900]);
    }
    expect(total).toBeLessThanOrEqual(900 * 1024);
  });

  it("no occasion borrows another persona's room, on any surface", () => {
    for (const key of OCCASION_KEYS) {
      const img = OCCASION_DEFAULTS[key].imagery;
      expect(img.kind).toBe("photo");
      if (img.kind === "photo") {
        expect(img.src).toBe(`/imagery/${key === "wedding" ? "weddings" : key}.jpg`);
        expect(img.provenance).toBe("own-generated-photo");
      }
    }
    const photo = read("src/components/design/PersonaPhoto.tsx");
    for (const name of OCCASION_FILES) {
      expect(photo).toContain(`"/imagery/${name}.jpg"`);
    }
    // The old borrowing is gone: couple occasions no longer map to
    // the weddings room, family group art is not the halls ballroom.
    expect(photo).not.toContain('engagement: "/imagery/weddings.jpg"');
    // Design transformation B: the dashboard masthead photo is
    // deleted — the occasion bar carries no occasion imagery at
    // all, so no persona room can leak into another's header.
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    for (const name of OCCASION_FILES) expect(header).not.toContain(`"${name}"`);
  });

  it("provenance doc records every file with its real SHA-256", () => {
    const doc = read("docs/imagery-licences.md");
    for (const name of [...OCCASION_FILES, "weddings", "halls", "conferences", "companies"]) {
      const buf = fs.readFileSync(path.join(process.cwd(), `public/imagery/${name}.jpg`));
      const sha = createHash("sha256").update(buf).digest("hex");
      expect(doc).toContain(`${name}.jpg`);
      expect(doc).toContain(sha);
    }
    expect(doc).toContain("own generated");
    expect(doc).toContain("never");
    const occasionDoc = read("docs/occasion-imagery-music.md");
    for (const key of OCCASION_KEYS) expect(occasionDoc).toContain(key);
    expect(occasionDoc).toContain("never stored in the DB");
  });

  it("static only: no external URL, SVG fallback under every photo", () => {
    const photo = read("src/components/design/PersonaPhoto.tsx");
    expect(photo).toContain("Atmosphere");
    expect(photo).toContain("next/image");
    expect(photo).not.toMatch(/https?:\/\//);
    expect(read("src/lib/shared/occasion-defaults.ts")).not.toMatch(/https?:\/\//);
  });
});
