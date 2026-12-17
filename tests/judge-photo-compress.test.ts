/** Judge-photo (2026-12-17): compression decisions, node-testable.
 *  Canvas encode itself is browser-only; these pin the logic that
 *  decides sizes, formats and acceptance before any canvas runs. */
import { describe, expect, it } from "vitest";
import {
  budgetLadder,
  encodeOrder,
  extensionFor,
  fitWithinEdge,
  MAX_SOURCE_PHOTO_BYTES,
  PHOTO_ACCEPT,
  photoFileProblem,
} from "@/lib/shared/photo-compress";

describe("photoFileProblem — accept what phones produce", () => {
  it("accepts a typical 6 MB phone JPEG (refused before at 5 MB)", () => {
    expect(photoFileProblem("IMG_1.jpg", "image/jpeg", 6 * 1024 * 1024)).toBeNull();
  });
  it("accepts iPhone HEIC by type and by extension with no type", () => {
    expect(photoFileProblem("IMG_2.heic", "image/heic", 3_000_000)).toBeNull();
    expect(photoFileProblem("IMG_2.HEIC", "", 3_000_000)).toBeNull();
  });
  it("refuses non-photos and absurd sizes only", () => {
    expect(photoFileProblem("a.pdf", "application/pdf", 1000)).toBe("not-a-photo");
    expect(photoFileProblem("a.jpg", "image/jpeg", MAX_SOURCE_PHOTO_BYTES + 1)).toBe("too-big");
  });
  it("accept list offers HEIC in the file picker", () => {
    expect(PHOTO_ACCEPT).toContain(".heic");
  });
});

describe("fitWithinEdge — downscale, never upscale", () => {
  it("4032x3024 phone photo -> 1600x1200", () => {
    expect(fitWithinEdge(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
  });
  it("portrait 3024x4032 keeps aspect", () => {
    expect(fitWithinEdge(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("small photo is untouched (no upscale, no invented pixels)", () => {
    expect(fitWithinEdge(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
  it("degenerate sizes stay >= 1px", () => {
    expect(fitWithinEdge(1, 4000, 1600).width).toBe(1);
  });
});

describe("budgetLadder — quality before pixels", () => {
  it("starts at full edge/high quality and only descends", () => {
    const ladder = budgetLadder();
    expect(ladder[0]).toEqual({ maxEdge: 1600, quality: 0.85 });
    for (let i = 1; i < ladder.length; i++) {
      expect(ladder[i].maxEdge).toBeLessThanOrEqual(ladder[i - 1].maxEdge);
      expect(ladder[i].quality).toBeLessThanOrEqual(ladder[i - 1].quality);
    }
  });
  it("second rung spends quality, not pixels", () => {
    expect(budgetLadder()[1].maxEdge).toBe(1600);
    expect(budgetLadder()[1].quality).toBeLessThan(0.85);
  });
  it("last rung is small enough for the 180 KB couple-photo budget", () => {
    const last = budgetLadder().at(-1)!;
    expect(last.maxEdge).toBeLessThanOrEqual(640);
    expect(last.quality).toBeGreaterThanOrEqual(0.5);
  });
});

describe("format choice — WebP first, verified JPEG fallback", () => {
  it("tries WebP before JPEG", () => {
    expect(encodeOrder()).toEqual(["image/webp", "image/jpeg"]);
  });
  it("extension matches the actual encoded type", () => {
    expect(extensionFor("image/webp")).toBe(".webp");
    expect(extensionFor("image/jpeg")).toBe(".jpg");
  });
});
