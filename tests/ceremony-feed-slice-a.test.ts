/**
 * Ceremony feed slice A (ceremony creativity round 2, 2026-12-15):
 * the backend feed that closes the typographic-only gap — film
 * photos/programme/music/dress/location/countdown the couple added
 * reach the DEFAULT wedding ceremony even when the full film was
 * never enabled (adding is the opt-in; `enabled` governs only the
 * film phases). Privacy: an explicit showInCeremony=false hides
 * everything; the guest projection carries the host's gifts
 * chapter words + https gift links (Invite35), never hall
 * choice, phase internals, price or lock. No-photo parity: an
 * empty film feeds null, so the typographic ceremony stands alone
 * with no ghost sections. Occasion-agnostic shape: the same feed
 * serves henna/katb-kitab/etc. ceremonies when they mount.
 * Research + Waheed gate: emotion first (their photos/music),
 * choice diet (no extra enable switch to find), calm real imagery
 * (their own photos or none), one next step unchanged.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  emptyWeddingFilm,
  validateWeddingFilm,
  WEDDING_TRACKS,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
} from "@/lib/shared/ceremony-feed";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import { createEvent } from "@/features/events";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");
const tinyJpeg =
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9]).toString("base64");

function richFilm(over: Partial<WeddingFilm> = {}): WeddingFilm {
  return {
    ...emptyWeddingFilm(),
    enabled: false, // the gap: added everything, never found the film switch
    photos: [
      { dataUrl: tinyJpeg, captionEn: "By the Nile", captionAr: "على النيل" },
      { dataUrl: tinyJpeg, captionEn: "", captionAr: "" },
    ],
    program: [
      { time: "19:00", labelEn: "Zaffa", labelAr: "الزفة" },
      { time: "21:00", labelEn: "Dinner", labelAr: "العشاء" },
    ],
    musicTrackId: WEDDING_TRACKS[0].id,
    familiesEn: "The families of Sara and Omar",
    familiesAr: "عائلتا سارة وعمر",
    storyEn: "We met in Alexandria.",
    storyAr: "تقابلنا في الإسكندرية.",
    doorsTime: "18:30",
    locationNoteEn: "Garden entrance",
    locationNoteAr: "مدخل الحديقة",
    mapsUrl: "https://maps.example/hall",
    dressEn: "Evening formal",
    dressAr: "ملابس سهرة",
    parkingEn: "Valet at the gate",
    parkingAr: "خدمة صف السيارات عند البوابة",
    childrenEn: "Children welcome",
    childrenAr: "الأطفال مرحب بهم",
    giftsEn: "secret gift words",
    giftLinks: [{ label: "Registry", url: "https://gifts.example/x" }],
    thankYouEn: "secret thank-you draft",
    showCountdown: true,
    showMap: true,
    ...over,
  };
}

describe("ceremony feed projection: added content reaches the default ceremony", () => {
  it("film disabled but content added: photos/programme/music/dress/location/countdown feed through", () => {
    const feed = ceremonyFeedFromFilm(richFilm(), "wedding");
    expect(feed).not.toBeNull();
    expect(feed?.occasion).toBe("wedding");
    expect(feed?.photos).toHaveLength(2);
    expect(feed?.photos[0]).toEqual({ src: tinyJpeg, captionEn: "By the Nile", captionAr: "على النيل" });
    expect(feed?.programme).toEqual([
      { time: "19:00", labelEn: "Zaffa", labelAr: "الزفة" },
      { time: "21:00", labelEn: "Dinner", labelAr: "العشاء" },
    ]);
    expect(feed?.musicSrc).toBe(WEDDING_TRACKS[0].src);
    expect(feed?.dressEn).toBe("Evening formal");
    expect(feed?.locationNoteEn).toBe("Garden entrance");
    expect(feed?.mapsUrl).toBe("https://maps.example/hall");
    expect(feed?.doorsTime).toBe("18:30");
    expect(feed?.showCountdown).toBe(true);
    expect(feed?.showMap).toBe(true);
  });

  it("guest projection carries gifts chapter + https links, never thank-you draft, hall choice or phase internals", () => {
    const feed = ceremonyFeedFromFilm(richFilm(), "wedding");
    const wire = JSON.stringify(feed);
    // Invite35: the host's gifts chapter is guest content, exact.
    expect(feed?.giftsEn).toBe("secret gift words");
    expect(feed?.giftLinks).toEqual([
      { label: "Registry", url: "https://gifts.example/x" },
    ]);
    expect(wire).not.toContain("secret thank-you draft");
    for (const key of ["hallChoice", "hallPhoto", "phaseMode", "saveTheDateUntil", "enabled", "price", "lock"]) {
      expect(feed).not.toHaveProperty(key);
    }
  });

  it("no-photo parity: empty film and no film both feed null (typographic ceremony, no ghosts)", () => {
    expect(ceremonyFeedFromFilm(null, "wedding")).toBeNull();
    expect(ceremonyFeedFromFilm(emptyWeddingFilm(), "wedding")).toBeNull();
    // Dress-only is real content: feed exists, photos stay empty.
    const dressOnly = ceremonyFeedFromFilm(richFilm({ photos: [], program: [], musicTrackId: null, storyEn: "", storyAr: "" }), "wedding");
    expect(dressOnly?.photos).toEqual([]);
    expect(dressOnly?.musicSrc).toBeNull();
    expect(dressOnly?.dressEn).toBe("Evening formal");
  });

  it("privacy: showInCeremony=false hides everything, however rich", () => {
    expect(ceremonyFeedFromFilm(richFilm({ showInCeremony: false }), "wedding")).toBeNull();
  });

  it("validation at the guest boundary: unbundled music, non-https maps, non-image photos drop", () => {
    const hostile = richFilm({
      musicTrackId: "https://evil.example/song.mp3",
      mapsUrl: "javascript:alert(1)",
      photos: [
        { dataUrl: "data:text/html;base64,PHNjcmlwdD4=", captionEn: "x", captionAr: "" },
        { dataUrl: tinyJpeg, captionEn: "real", captionAr: "" },
      ],
      program: [{ time: " 19:00 ", labelEn: " Zaffa ", labelAr: "" }, { time: "", labelEn: "", labelAr: "" }],
    });
    const feed = ceremonyFeedFromFilm(hostile, "wedding");
    expect(feed?.musicSrc).toBeNull();
    expect(feed?.mapsUrl).toBeNull();
    expect(feed?.photos).toHaveLength(1);
    expect(feed?.photos[0].captionEn).toBe("real");
    expect(feed?.programme).toEqual([{ time: "19:00", labelEn: "Zaffa", labelAr: "" }]);
  });

  it("occasion-agnostic: henna/katb-kitab carry the same shape, label is presentation only", () => {
    for (const occasion of ["henna", "katb-kitab", "engagement", "birthday", "graduation", "baby-shower"]) {
      const feed = ceremonyFeedFromFilm(richFilm(), occasion);
      expect(feed?.occasion).toBe(occasion);
      expect(feed?.photos).toHaveLength(2);
      expect(feed?.programme).toHaveLength(2);
    }
    expect(ceremonyFeedFromFilm(richFilm(), null)?.occasion).toBeNull();
  });

  it("countdown/map choices are the couple's: off stays off in the feed", () => {
    const feed = ceremonyFeedFromFilm(richFilm({ showCountdown: false, showMap: false }), "wedding");
    expect(feed?.showCountdown).toBe(false);
    expect(feed?.showMap).toBe(false);
  });
});

describe("localized rich props for the ceremony component", () => {
  it("EN and AR each get their own words; empty optional text is undefined, never a ghost", () => {
    const feed = ceremonyFeedFromFilm(richFilm(), "wedding")!;
    const en = localizeCeremonyFeed(feed, "en");
    expect(en.photos[0].caption).toBe("By the Nile");
    expect(en.programme[0]).toEqual({ time: "19:00", label: "Zaffa" });
    expect(en.story).toBe("We met in Alexandria.");
    expect(en.dress).toBe("Evening formal");
    expect(en.locationNote).toBe("Garden entrance");
    expect(en.musicSrc).toBe(WEDDING_TRACKS[0].src);
    const ar = localizeCeremonyFeed(feed, "ar");
    expect(ar.photos[0].caption).toBe("على النيل");
    expect(ar.programme[0].label).toBe("الزفة");
    expect(ar.dress).toBe("ملابس سهرة");
    const bare = localizeCeremonyFeed(ceremonyFeedFromFilm(richFilm({ dressEn: "", dressAr: "", storyEn: "", storyAr: "" }), "wedding")!, "en");
    expect(bare.dress).toBeUndefined();
    expect(bare.story).toBeUndefined();
  });
});

describe("showInCeremony storage law", () => {
  it("defaults true for legacy rows; explicit false survives validation", () => {
    const legacy = { ...emptyWeddingFilm() } as Record<string, unknown>;
    delete legacy.showInCeremony;
    const parsed = validateWeddingFilm(legacy);
    expect(parsed.ok && parsed.film.showInCeremony).toBe(true);
    const hidden = validateWeddingFilm({ ...emptyWeddingFilm(), showInCeremony: false });
    expect(hidden.ok && hidden.film.showInCeremony).toBe(false);
  });

  it("round-trips through the store scoped to its own event only", async () => {
    const a = await createEvent({ name: "Sara & Omar", date: "2027-06-01T19:00:00.000Z", venueId: null, linkMode: "general", generalOpen: true, eventType: "wedding" } as never);
    const b = await createEvent({ name: "Layla & Karim", date: "2027-07-01T19:00:00.000Z", venueId: null, linkMode: "general", generalOpen: true, eventType: "wedding" } as never);
    expect((await saveWeddingFilm(a.id, richFilm())).ok).toBe(true);
    const feedA = ceremonyFeedFromFilm(await getWeddingFilm(a.id), "wedding");
    expect(feedA?.photos).toHaveLength(2);
    // Ownership isolation: the other event's ceremony gets nothing.
    expect(ceremonyFeedFromFilm(await getWeddingFilm(b.id), "wedding")).toBeNull();
    expect((await saveWeddingFilm(a.id, richFilm({ showInCeremony: false }))).ok).toBe(true);
    expect(ceremonyFeedFromFilm(await getWeddingFilm(a.id), "wedding")).toBeNull();
  });
});

describe("wiring: API feeds guests, both guest surfaces pass rich props", () => {
  it("GET returns a guest-safe ceremony feed; phase law still owns save-the-date/thank-you", () => {
    const route = read("src/app/api/events/[id]/wedding-film/route.ts");
    expect(route).toContain("ceremonyFeedFromFilm");
    expect(route).toContain("ceremony");
    // Disabled film: guests get the ceremony feed, never the raw film.
    expect(route).toContain("film: null, phase: null, ceremony");
  });

  it("ONE link + private link pass localized rich into WeddingCeremony", () => {
    for (const file of ["src/components/GeneralLinkForm.tsx", "src/components/invite/InviteScreen.tsx"]) {
      const src = read(file);
      expect(src).toContain("localizeCeremonyFeed");
      expect(src).toContain("rich={");
      expect(src).toContain("onCeremony");
    }
    const section = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(section).toContain("onCeremony");
    expect(section).toContain("ceremony");
  });

  it("confirmation-only parity: feed adds no QR/door/reply gating anywhere", () => {
    const feed = read("src/lib/shared/ceremony-feed.ts");
    expect(feed).not.toMatch(/\bQR\b|doorMode|entryCode/);
  });
});
