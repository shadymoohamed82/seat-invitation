import { describe, expect, it } from "vitest";
import {
  emptyWeddingFilm,
  hallChoiceNeedsAsset,
  resolveHallPresentation,
  validateWeddingFilm,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import { createEvent } from "@/features/events";

const tinyJpeg =
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9]).toString("base64");

const film = (patch: Partial<WeddingFilm>): WeddingFilm => ({ ...emptyWeddingFilm(), enabled: true, ...patch });
const noVenue = { hasVenue: false, venuePhoto: null as string | null };
const withVenue = { hasVenue: true, venuePhoto: "data:image/jpeg;base64,AAAA" };
const venueNoPhoto = { hasVenue: true, venuePhoto: null as string | null };

describe("couple hall choice — guest presentation per path", () => {
  it("(a) uploaded hall photo shows even with no venue attached", () => {
    const f = film({ hallChoice: "photo", hallPhoto: { dataUrl: tinyJpeg, captionEn: "Our hall", captionAr: "قاعتنا" } });
    expect(resolveHallPresentation(f, noVenue)).toBe("uploaded-photo");
    expect(hallChoiceNeedsAsset(f, noVenue)).toBe(false);
  });
  it("(a) photo chosen but nothing uploaded yet is honest pending, never a fake hall", () => {
    const f = film({ hallChoice: "photo", hallPhoto: null });
    expect(resolveHallPresentation(f, withVenue)).toBe("pending");
    expect(hallChoiceNeedsAsset(f, withVenue)).toBe(true);
  });
  it("(b) shape choice shows the twin once a hall is attached, pending before", () => {
    const f = film({ hallChoice: "shape" });
    expect(resolveHallPresentation(f, venueNoPhoto)).toBe("twin");
    expect(resolveHallPresentation(f, noVenue)).toBe("pending");
    expect(hallChoiceNeedsAsset(f, noVenue)).toBe(true);
  });
  it("(c) ready hall shows its photo, or its twin when it has no photo", () => {
    const f = film({ hallChoice: "ready" });
    expect(resolveHallPresentation(f, withVenue)).toBe("venue-photo");
    expect(resolveHallPresentation(f, venueNoPhoto)).toBe("twin");
    expect(resolveHallPresentation(f, noVenue)).toBe("pending");
  });
  it("(d) none is typographic even when a venue photo exists", () => {
    const f = film({ hallChoice: "none", hallPhoto: { dataUrl: tinyJpeg, captionEn: "", captionAr: "" } });
    expect(resolveHallPresentation(f, withVenue)).toBe("typographic");
    expect(hallChoiceNeedsAsset(f, withVenue)).toBe(false);
  });
  it("undecided (null) keeps today's behaviour exactly", () => {
    const f = film({ hallChoice: null });
    expect(resolveHallPresentation(f, withVenue)).toBe("venue-photo");
    expect(resolveHallPresentation(f, venueNoPhoto)).toBe("twin");
    expect(resolveHallPresentation(f, noVenue)).toBe("typographic");
  });
});

describe("couple hall choice — validation + store", () => {
  it("rejects an unknown choice and an oversized/non-image hall photo", () => {
    expect(validateWeddingFilm({ ...film({}), hallChoice: "castle" }).ok).toBe(false);
    expect(validateWeddingFilm(film({ hallChoice: "photo", hallPhoto: { dataUrl: "data:text/html;base64,AAAA", captionEn: "", captionAr: "" } })).ok).toBe(false);
    const big = "data:image/jpeg;base64," + "A".repeat(300_000);
    expect(validateWeddingFilm(film({ hallChoice: "photo", hallPhoto: { dataUrl: big, captionEn: "", captionAr: "" } })).ok).toBe(false);
  });
  it("old stored films without the choice still validate (back-compat)", () => {
    const old = { ...emptyWeddingFilm(), enabled: true } as Record<string, unknown>;
    delete old.hallChoice; delete old.hallPhoto; delete old.hallNoteEn; delete old.hallNoteAr;
    const v = validateWeddingFilm(old);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.film.hallChoice).toBeNull();
  });
  it("round-trips and is changeable anytime (photo -> none -> shape)", async () => {
    const event = await createEvent({
      name: "Lina & Karim", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "general", generalOpen: true, eventType: "wedding",
    } as never);
    const a = await saveWeddingFilm(event.id, film({ hallChoice: "photo", hallPhoto: { dataUrl: tinyJpeg, captionEn: "Hall", captionAr: "القاعة" } }));
    expect(a.ok).toBe(true);
    expect((await getWeddingFilm(event.id))?.hallChoice).toBe("photo");
    expect((await getWeddingFilm(event.id))?.hallPhoto?.captionAr).toBe("القاعة");
    await saveWeddingFilm(event.id, film({ hallChoice: "none" }));
    expect((await getWeddingFilm(event.id))?.hallChoice).toBe("none");
    await saveWeddingFilm(event.id, film({ hallChoice: "shape", hallNoteEn: "Round tables", hallNoteAr: "طاولات مستديرة" }));
    const read = await getWeddingFilm(event.id);
    expect(read?.hallChoice).toBe("shape");
    expect(read?.hallNoteAr).toBe("طاولات مستديرة");
  });
});

describe("day program + section choices (optional, nothing forced)", () => {
  it("program capped at 6, empty rows dropped, toggles default on", () => {
    const many = film({ program: Array.from({ length: 7 }, () => ({ time: "7", labelEn: "x", labelAr: "س" })) });
    expect(validateWeddingFilm(many).ok).toBe(false);
    const v = validateWeddingFilm(film({ program: [{ time: "", labelEn: "", labelAr: "" }, { time: "19:00", labelEn: "Doors", labelAr: "الأبواب" }] }));
    expect(v.ok).toBe(true);
    if (v.ok) { expect(v.film.program).toHaveLength(1); expect(v.film.showCountdown).toBe(true); expect(v.film.showMap).toBe(true); }
    const off = validateWeddingFilm(film({ showCountdown: false, showMap: false }));
    if (off.ok) { expect(off.film.showCountdown).toBe(false); expect(off.film.showMap).toBe(false); }
  });
});
