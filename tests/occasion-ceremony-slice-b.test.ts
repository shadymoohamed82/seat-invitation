/**
 * Occasion ceremonies slice B (Shady 2026-12-15): engagement,
 * katb-kitab, henna, birthday, graduation and baby-shower guests
 * each open their OWN ceremony — ritual, layout, motif, typography
 * and measured 60-30-10 — never the wedding arch recoloured and
 * never one masthead renamed. Research:
 * ~/workspace/research_notes/invitation-ceremony-research-20261215/
 * + Waheed checks (emotion first, one distinct element, one next
 * step, choice diet). Persona-true: photos/music/programme/hall
 * are opt-ins; absent data leaves no ghost section; no price,
 * lock or internal jargon reaches the guest.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { dicts } from "@/lib/i18n";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import {
  OCCASION_CEREMONY_KEYS,
  contrastRatio,
  daysUntil,
  isOccasionCeremony,
  occasionCeremonyConfig,
  occasionSections,
} from "@/components/invite/occasion-ceremony-logic";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf-8");

describe("six occasions, six rituals — not recolours", () => {
  it("covers exactly the six non-wedding confirmation occasions", () => {
    expect([...OCCASION_CEREMONY_KEYS].sort()).toEqual(
      ["baby-shower", "birthday", "engagement", "graduation", "henna", "katb-kitab"].sort(),
    );
    expect(isOccasionCeremony("wedding")).toBe(false);
    expect(isOccasionCeremony("conference")).toBe(false);
    expect(isOccasionCeremony(null)).toBe(false);
    for (const key of OCCASION_CEREMONY_KEYS) {
      expect(isOccasionCeremony(key)).toBe(true);
    }
  });

  it("opening, layout, motif, programme shape and name voice are distinct per occasion", () => {
    const configs = OCCASION_CEREMONY_KEYS.map(occasionCeremonyConfig);
    for (const field of ["opening", "layout", "motif", "programmeStyle"] as const) {
      expect(new Set(configs.map((c) => c[field])).size).toBe(6);
    }
    // Typography voices differ where the persona differs: the
    // birthday speaks modern sans, the henna display serif.
    const byKey = Object.fromEntries(configs.map((c) => [c.key, c]));
    expect(byKey.birthday.nameVoice).toBe("modern");
    expect(byKey.henna.nameVoice).toBe("display");
    expect(byKey.engagement.align).toBe("start");
    expect(byKey["katb-kitab"].align).toBe("center");
  });

  it("countdown follows the persona: quiet for katb-kitab, none for baby", () => {
    expect(occasionCeremonyConfig("katb-kitab").countdown).toBe("quiet-days");
    expect(occasionCeremonyConfig("baby-shower").countdown).toBe("none");
    for (const key of ["engagement", "henna", "birthday", "graduation"] as const) {
      expect(occasionCeremonyConfig(key).countdown).toBe("full");
    }
  });

  it("measured 60-30-10: ink, muted and accent-text pass AA on the ground", () => {
    for (const key of OCCASION_CEREMONY_KEYS) {
      const world = OCCASION_WORLDS[key];
      const config = occasionCeremonyConfig(key);
      expect(contrastRatio(world.palette.ink, world.palette.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(config.mutedText ?? world.palette.muted, world.palette.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(config.accentText, world.palette.ground)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("sections exist only when their data does", () => {
  it("default occasion (no opt-ins): hero, countdown, location only", () => {
    expect(
      occasionSections("engagement", {
        photoCount: 0, programmeCount: 0, hasVenue: true, countdownLive: true,
      }),
    ).toEqual(["hero", "countdown", "location"]);
  });

  it("baby never gets countdown theatre; date clarity stands instead", () => {
    expect(
      occasionSections("baby-shower", {
        photoCount: 0, programmeCount: 0, hasVenue: false, countdownLive: true,
      }),
    ).toEqual(["hero"]);
  });

  it("rich opt-ins keep research order; one photo is the hero, not a gallery", () => {
    expect(
      occasionSections("henna", {
        photoCount: 3, programmeCount: 3, hasVenue: true, countdownLive: true,
      }),
    ).toEqual(["hero", "countdown", "programme", "location", "gallery"]);
    expect(
      occasionSections("birthday", {
        photoCount: 1, programmeCount: 0, hasVenue: false, countdownLive: false,
      }),
    ).toEqual(["hero"]);
  });

  it("quiet countdown counts whole days ahead, never negative theatre", () => {
    const now = new Date("2027-05-01T12:00:00");
    expect(daysUntil("2027-05-15T19:00:00", now)).toBe(14);
    expect(daysUntil("2027-04-01T19:00:00", now)).toBeNull();
    expect(daysUntil("not-a-date", now)).toBeNull();
  });
});

describe("wiring: real guests get the ceremony, other personas untouched", () => {
  const form = read("src/components/GeneralLinkForm.tsx");
  const screen = read("src/components/invite/InviteScreen.tsx");
  const ceremony = read("src/components/invite/OccasionCeremony.tsx") +
    read("src/components/invite/OccasionCeremonySections.tsx");

  it("ONE link: occasion ceremony gates the reply until the tap", () => {
    expect(form).toContain("<OccasionCeremony");
    expect(form).toContain("isOccasionCeremony(event?.eventType)");
    // Lifecycle L3: the reply verb exists only while replies are open.
    expect(form).toContain('replyHref={repliesOpen ? "#rsvp" : undefined}');
    // Company/conference/custom keep the masthead; wedding keeps slice A.
    expect(form).toContain("<InvitationMasthead");
    expect(form).toContain("<WeddingCeremony");
  });

  it("private link: same ceremony, guest greeted by name, CTA after tap", () => {
    expect(screen).toContain("<OccasionCeremony");
    expect(screen).toContain("guestName={guest.name}");
    expect(screen).toContain("isOccasionCeremony(event.eventType)");
  });

  it("ceremony: closed object first, return-visit skip, music only when chosen", () => {
    expect(ceremony).toContain("data-occasion-sealed");
    expect(ceremony).toContain("data-occasion-ceremony");
    expect(ceremony).toContain("ceremonyOpenedKey(event.id)");
    expect(ceremony).toContain("rich?.musicSrc &&");
    expect(ceremony).toContain("dict.filmDirections");
    expect(ceremony).toContain("dict.worldProgrammeTitle");
  });

  it("guest surface never prints price, lock or internal jargon", () => {
    expect(ceremony).not.toMatch(/\bQR\b|doorMode|name-list|confirmation-only|\bprice\b|\block\b/i);
  });

  it("sample rendering is the real ceremony with sample data", () => {
    const sample = read("src/components/invite/OccasionSampleCeremony.tsx");
    expect(sample).toContain("<OccasionCeremony");
    expect(sample).toContain("alwaysSealed");
    expect(sample).not.toContain("samplePreviewBadge"); // art gate: honesty in chrome below art
  });
});

describe("i18n additions are language-pure", () => {
  const keys = [
    "ceremonyBirthdayEyebrow", "ceremonyCalendar",
    "ceremonySealedEngagement", "ceremonySealedKatbKitab",
    "ceremonySealedHenna", "ceremonySealedBirthday",
    "ceremonySealedGraduation", "ceremonySealedBabyShower",
  ] as const;
  it("EN has no Arabic, AR has no Latin", () => {
    for (const key of keys) {
      expect(dicts.en[key]).not.toMatch(/[\u0600-\u06FF]/);
      expect(dicts.ar[key]).not.toMatch(/[A-Za-z]/);
    }
  });
});
