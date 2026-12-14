/**
 * Premium slice 2 — wedding film envelope + restraint.
 * Phase law is pure (film-sections.ts): save-the-date must never leak
 * the night/programme (it did on the base head), thank-you is memory
 * only. Source checks pin the ceremony: a real envelope button, no
 * glyph play buttons, reduced-motion honoured, edit-in-place override.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  countdownParts,
  filmSections,
  sealInitials,
} from "@/components/wedding-film/film-sections";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("film phase law (one link, three phases)", () => {
  it("save-the-date shows countdown only — no night/programme/story/gifts/hall", () => {
    expect(filmSections("save-the-date")).toEqual({
      night: false, programme: false, story: false,
      gifts: false, hall: false, countdown: true,
    });
  });
  it("thank-you is memory only — story, nothing practical", () => {
    expect(filmSections("thank-you")).toEqual({
      night: false, programme: false, story: true,
      gifts: false, hall: false, countdown: false,
    });
  });
  it("invitation shows everything the couple chose", () => {
    expect(filmSections("invitation")).toEqual({
      night: true, programme: true, story: true,
      gifts: true, hall: true, countdown: true,
    });
  });
});

describe("countdown arithmetic", () => {
  it("splits whole units and never goes negative", () => {
    const now = new Date("2027-05-30T18:00:00.000Z");
    expect(countdownParts("2027-06-01T19:30:15.000Z", now)).toEqual({
      days: 2, hours: 1, minutes: 30, seconds: 15,
    });
    expect(countdownParts("2027-05-30T18:00:00.000Z", now)).toBeNull();
    expect(countdownParts("not-a-date", now)).toBeNull();
  });
});

describe("envelope seal initials", () => {
  it("derives from the couple's names, EN and AR, diamond fallback", () => {
    expect(sealInitials("Sara & Omar")).toBe("S · O");
    expect(sealInitials("سارة وعمر")).toBe("س · ع");
    expect(sealInitials("123")).toBe("◆");
  });
});

describe("envelope ceremony (source pins)", () => {
  const src = read("src/components/wedding-film/WeddingFilmSection.tsx");
  const css = read("src/components/wedding-film/wedding-film.module.css");
  it("closed state is one envelope button with one quiet line", () => {
    expect(src).toContain("styles.envelope");
    expect(src).toContain("sealInitials(eventName)");
    expect(src).not.toContain("filmPlayInvitation");
  });
  it("no glyph play/pause buttons anywhere in the film", () => {
    expect(src).not.toContain("▶");
    expect(src).not.toContain("❚❚");
  });
  it("music still starts synchronously in the tap, preload none", () => {
    expect(src).toContain('preload="none"');
    expect(src).toContain("openInvitation");
  });
  it("reduced motion stops flap, drift and equaliser", () => {
    expect(css).toContain("prefers-reduced-motion");
    expect(src).toContain("prefers-reduced-motion");
  });
  it("edit-in-place override renders without fetching", () => {
    expect(src).toContain("filmOverride");
    expect(src).toContain("onOpened");
  });
  it("countdown unit words exist in both languages, pure", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    for (const k of ["filmCountdownDays", "filmCountdownHours", "filmCountdownMinutes", "filmCountdownSeconds"] as const) {
      expect(en[k]).toMatch(/^[A-Za-z ]+$/);
      expect(ar[k]).toMatch(/^[\u0600-\u06FF ]+$/);
    }
  });
});
