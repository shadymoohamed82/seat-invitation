/**
 * og preview image (Wave 3, Worker C).
 *
 * The invitation's og image was the monogram seal as an SVG
 * (/favicon.svg), which some chat previews (WhatsApp included) do
 * not render — the preview showed no image. It is now a static PNG
 * (/og-seal.png, 1200x630, rendered once from the SVG by
 * scripts/render-og-seal.ts). This pins the asset and the metadata
 * reference, so a future edit cannot silently point the preview
 * back at the SVG.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { publicShareMetadata } from "@/lib/shared/seo";

const ROOT = process.cwd();

describe("og seal PNG", () => {
  it("public/og-seal.png exists, is a PNG, and is 1200x630", () => {
    const file = path.join(ROOT, "public", "og-seal.png");
    expect(fs.existsSync(file)).toBe(true);
    const buf = fs.readFileSync(file);
    // PNG signature + IHDR width/height (big-endian, bytes 16-23).
    expect([...buf.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(buf.readUInt32BE(16)).toBe(1200);
    expect(buf.readUInt32BE(20)).toBe(630);
    expect(buf.length).toBeGreaterThan(1000);
  });

  it("the invite page points its og + twitter images at the PNG, never the SVG", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src", "app", "invite", "[token]", "page.tsx"),
      "utf8",
    );
    // Market-prep 2026-12-22: image comes from the shared
    // publicShareMetadata helper — pin its returned card.
    expect(src).toContain("ogCardForOccasion(event.eventType).image"); // Design44 occasion image
    const card = publicShareMetadata("ar", "Brand", "Title", "Desc");
    expect(card.openGraph?.images).toEqual([
      { url: "/og-seal.png", alt: "Brand", width: 1200, height: 630 },
    ]);
    expect(card.twitter?.images).toEqual(["/og-seal.png"]);
    expect(src).not.toMatch(/images:\s*\[\s*"?\/?favicon\.svg"?/);
    expect(src).not.toContain('url: "/favicon.svg"');
  });
});
