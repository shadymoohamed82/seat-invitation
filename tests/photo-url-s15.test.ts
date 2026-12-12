/**
 * S-15 — the venue photo as a cacheable URL: Venue.photo used to be
 * the ~270 kB data URL itself, so every dashboard/invite payload
 * re-downloaded it on each version-change reload. It is now the
 * photo route + a version hash; the bytes still live on the venue
 * row and the route serves them (proved byte-identical by the
 * round-trip test in tests/custom-venue.test.ts).
 */
import { describe, expect, it } from "vitest";
import { photoVersionHash, venuePhotoUrl } from "@/features/seating";

describe("S-15: venue photo URL", () => {
  const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD";

  it("maps a stored data URL to the photo route with a version hash", () => {
    const url = venuePhotoUrl("custom-abc", photo);
    expect(url).toBe(`/api/venues/custom-abc/photo?v=${photoVersionHash(photo)}`);
    expect(photoVersionHash(photo)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("a changed photo is a different URL (cache invalidation)", () => {
    const other = "data:image/jpeg;base64,/9j/4AAQDifferent";
    expect(venuePhotoUrl("custom-abc", other)).not.toBe(venuePhotoUrl("custom-abc", photo));
    expect(venuePhotoUrl("custom-abc", photo)).toBe(venuePhotoUrl("custom-abc", photo));
  });

  it("a legacy /venues/ file photo passes through unchanged", () => {
    expect(venuePhotoUrl("grand-hall", "/venues/grand-hall.jpg")).toBe("/venues/grand-hall.jpg");
  });

  it("no photo stays null", () => {
    expect(venuePhotoUrl("grand-hall", null)).toBe(null);
    expect(venuePhotoUrl("grand-hall", "")).toBe(null);
  });

  it("a non-image data URL, or a bare garbage string, maps to null — never a broken image", () => {
    expect(venuePhotoUrl("custom-abc", "data:text/html;base64,PHNjcmlwdD4=")).toBe(null);
    expect(venuePhotoUrl("custom-abc", "data:image/png;base64,")).toBe(null);
    expect(venuePhotoUrl("custom-abc", "not-a-photo")).toBe(null);
  });
});
