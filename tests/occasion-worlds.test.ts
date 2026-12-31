import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  OCCASION_WORLDS,
  WORLD_KEYS,
  GUEST_FORBIDDEN_BADGES,
  worldCountdownTarget,
  worldDateLabel,
} from "@/lib/shared/occasion-worlds";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const OCCASIONS = [
  "wedding", "engagement", "katb-kitab", "henna",
  "birthday", "graduation", "baby-shower",
] as const;

describe("occasion worlds distinct (ceremony slice B)", () => {
  it("every occasion + persona world has its own layout, palette and copy", () => {
    const layouts = WORLD_KEYS.map((k) => OCCASION_WORLDS[k].layout);
    expect(new Set(layouts).size).toBe(WORLD_KEYS.length);
    const grounds = OCCASIONS.map((k) => OCCASION_WORLDS[k].palette.ground);
    expect(new Set(grounds).size).toBe(OCCASIONS.length);
    for (const k of OCCASIONS) {
      const w = OCCASION_WORLDS[k];
      // rich guest sample: programme + date + venue + human note
      expect(w.programmeKeys.length).toBe(3);
      for (const key of [w.eyebrowKey, w.inviteKey, w.dateKey, w.venueKey, w.noteKey, ...w.programmeKeys]) {
        expect(en[key], `${k} ${key} EN`).toBeTruthy();
        expect(ar[key], `${k} ${key} AR`).toBeTruthy();
        expect(en[key]).not.toBe(ar[key]);
      }
    }
    // baby: date clarity, no countdown theatre; katb: quiet days
    expect(OCCASION_WORLDS["baby-shower"].countdownDays).toBeNull();
    expect(OCCASION_WORLDS["katb-kitab"].countdownQuiet).toBe(true);
    // henna is saturated/dark, wedding ivory-calm — not a recolour
    expect(OCCASION_WORLDS.henna.palette.ground).not.toBe(OCCASION_WORLDS.wedding.palette.ground);
    expect(OCCASION_WORLDS.henna.typeVoice).not.toBe(OCCASION_WORLDS.wedding.typeVoice);
  });

  it("henna: displayed date and countdown share one source (sampleAt)", () => {
    const henna = OCCASION_WORLDS.henna;
    // No second, relative horizon that can drift from the date.
    expect(henna.countdownDays).toBeNull();
    expect(henna.sampleAt).toBe("2027-06-11T20:00:00+03:00");
    const now = Date.parse("2026-12-15T12:00:00+02:00");
    expect(worldCountdownTarget(henna, now)).toBe(Date.parse(henna.sampleAt!));
    // 11 June 2027 is a Friday in Cairo; both labels say so, at 8pm.
    expect(worldDateLabel(henna, en, "en")).toBe(
      "Friday, 11 June 2027 · eight in the evening",
    );
    expect(worldDateLabel(henna, ar, "ar")).toBe(
      "الجمعة، ١١ يونيو ٢٠٢٧ · تمانية بالليل",
    );
    // Ceremony2 merge: every single-day world is single-source now
    // (F leftover closed) — birthday displays and counts to the
    // same instant; baby displays it but never counts down.
    const birthday = OCCASION_WORLDS.birthday;
    expect(birthday.countdownDays).toBeNull();
    expect(worldCountdownTarget(birthday, now)).toBe(Date.parse(birthday.sampleAt!));
    expect(worldDateLabel(birthday, en, "en")).toContain(en.worldBirthdayDate);
    expect(worldCountdownTarget(OCCASION_WORLDS["baby-shower"], now)).toBeNull();
    expect(worldDateLabel(OCCASION_WORLDS["baby-shower"], en, "en")).toContain(
      en.worldBabyShowerDate,
    );
  });

  it("starter descriptions are distinct human occasion language", () => {
    const descs = [
      en.starterWeddingDesc, en.starterEngagementDesc, en.starterKatbKitabDesc,
      en.starterHennaDesc, en.starterBirthdayDesc, en.starterGraduationDesc,
      en.starterBabyShowerDesc,
    ];
    expect(new Set(descs).size).toBe(descs.length);
    for (const d of descs) {
      for (const badge of GUEST_FORBIDDEN_BADGES) expect(d).not.toContain(badge);
    }
  });

  it("guest-facing template surfaces render no internal badges", () => {
    for (const p of [
      "src/components/templates/SamplePreview.tsx",
      "src/components/templates/TemplateLiveCard.tsx",
      // Simplify1: OccasionsDoor deleted from guest-facing surfaces.
    ]) {
      const src = read(p);
      expect(src, p).not.toContain("starterChips");
      expect(src, p).not.toContain("chipNoHall");
      expect(src, p).not.toContain("chipGeneralLink");
      expect(src, p).not.toContain("chipConfirmationOnly");
    }
    const sample = read("src/components/templates/SamplePreview.tsx");
    // rich sample sections + own photo hero
    for (const needle of ["worldProgrammeTitle", "worldLocationTitle", "Countdown", "InvitationMasthead", "occasionWorld"]) { // Coherence36 root 3 professional masthead
      expect(sample).toContain(needle);
    }
    // The sample venue is fictional: no Maps link may guess a real
    // place from its name (wrong-map bug; real invitations carry the
    // host's own place link instead).
    expect(sample).not.toContain("worldMapAction");
    expect(sample).not.toContain("maps.google.com");
    // wedding design catalogue is wedding-only (choice diet)
    expect(sample).toContain('def.key === "wedding"');
    // Coherence36: world + motif live in the one preview.
    const card = read("src/components/templates/TemplateWorldPreview.tsx");
    expect(card).toContain("worldVars");
    expect(card).toContain("WorldMotif");
    expect(card).toContain("PersonaPhoto");
  });
});
