import { describe, expect, it } from "vitest";
import {
  MAX_WEDDING_PHOTOS,
  MAX_WEDDING_PHOTO_BYTES,
  WEDDING_TRACKS,
  emptyWeddingFilm,
  resolveWeddingPhase,
  validateWeddingFilm,
} from "@/lib/shared/wedding-film";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import { createEvent } from "@/features/events";
import { registerGeneralGuest } from "@/features/guests";

const tinyJpeg =
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9]).toString("base64");

describe("wedding film pure rules", () => {
  it("phase: auto save-the-date -> invitation -> thank-you by date", () => {
    const film = { ...emptyWeddingFilm(), enabled: true, saveTheDateUntil: "2027-01-01T00:00:00.000Z" };
    const date = "2027-06-01T19:00:00.000Z";
    expect(resolveWeddingPhase(film, date, new Date("2026-12-01T00:00:00Z"))).toBe("save-the-date");
    expect(resolveWeddingPhase(film, date, new Date("2027-02-01T00:00:00Z"))).toBe("invitation");
    expect(resolveWeddingPhase(film, date, new Date("2027-06-03T00:00:00Z"))).toBe("thank-you");
  });
  it("phase: host override wins over dates", () => {
    const film = { ...emptyWeddingFilm(), enabled: true, phaseMode: "thank-you" as const };
    expect(resolveWeddingPhase(film, "2027-06-01T19:00:00.000Z", new Date("2026-01-01T00:00:00Z"))).toBe("thank-you");
  });
  it("photos capped at 7 and ~180KB, music bundled-only", () => {
    expect(MAX_WEDDING_PHOTOS).toBe(7);
    expect(MAX_WEDDING_PHOTO_BYTES).toBeLessThanOrEqual(185 * 1024);
    const many = { ...emptyWeddingFilm(), enabled: true, photos: Array.from({ length: 8 }, () => ({ dataUrl: tinyJpeg, captionEn: "", captionAr: "" })) };
    expect(validateWeddingFilm(many).ok).toBe(false);
    const badTrack = { ...emptyWeddingFilm(), enabled: true, musicTrackId: "https://evil.example/song.mp3" };
    expect(validateWeddingFilm(badTrack).ok).toBe(false);
    for (const t of WEDDING_TRACKS) expect(t.src.startsWith("/music/")).toBe(true);
  });
  it("gift links https only, display only", () => {
    const film = { ...emptyWeddingFilm(), enabled: true, giftLinks: [{ label: "x", url: "javascript:alert(1)" }] };
    expect(validateWeddingFilm(film).ok).toBe(false);
  });
});

describe("wedding film store + family RSVP", () => {
  it("round-trips film and family party size on the one link", async () => {
    const event = await createEvent({
      name: "Sara & Omar", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "general", generalOpen: true, eventType: "wedding",
    } as never);
    const film = { ...emptyWeddingFilm(), enabled: true, photos: [{ dataUrl: tinyJpeg, captionEn: "Cairo", captionAr: "القاهرة" }], musicTrackId: WEDDING_TRACKS[0].id, dressEn: "Evening formal", dressAr: "ملابس سهرة" };
    const saved = await saveWeddingFilm(event.id, film);
    expect(saved.ok).toBe(true);
    const read = await getWeddingFilm(event.id);
    expect(read?.photos).toHaveLength(1);
    expect(read?.musicTrackId).toBe(WEDDING_TRACKS[0].id);
    const guest = await registerGeneralGuest(event.id, "Family of Hassan", { partySize: 5, attending: true });
    expect(guest.partySize).toBe(5);
    const declined = await registerGeneralGuest(event.id, "Family of Nour", { partySize: 3, attending: false });
    expect(declined.status).toBe("DECLINED");
  });
});
