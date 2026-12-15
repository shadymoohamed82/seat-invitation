import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  OCCASION_WORLDS,
  WORLD_KEYS,
  GUEST_FORBIDDEN_BADGES,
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
      "src/components/OccasionsDoor.tsx",
    ]) {
      const src = read(p);
      expect(src, p).not.toContain("starterChips");
      expect(src, p).not.toContain("chipNoHall");
      expect(src, p).not.toContain("chipGeneralLink");
      expect(src, p).not.toContain("chipConfirmationOnly");
    }
    const sample = read("src/components/templates/SamplePreview.tsx");
    // rich sample sections + own photo hero
    for (const needle of ["worldProgrammeTitle", "worldLocationTitle", "worldMapAction", "Countdown", "PersonaPhoto", "occasionWorld"]) {
      expect(sample).toContain(needle);
    }
    // wedding design catalogue is wedding-only (choice diet)
    expect(sample).toContain('def.key === "wedding"');
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(card).toContain("occasionWorld");
    expect(card).toContain("WorldMotif");
  });
});
