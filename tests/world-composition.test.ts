/**
 * Design lane C, Slice A+B (plan invitation-studio-hall §3.1-3.4,
 * §3.7-3.8, §4): the four launch occasions are four OBJECTS, never
 * one card recoloured. Slice A pins the composition contract as
 * data + current guest behaviour (sections opt-in by data, return
 * visit skips, preview = published component identity, guest copy
 * never internal state). Slice B pins the visible transformation:
 * distinct closed objects/openings, accent discipline (the accent
 * text IS the world accent — no gold impostor in rose/teal/navy
 * worlds), Arabic voices (birthday reaches Cairo), still defaults
 * (no infinite seal pulse / ken-burns / candle flicker, no petals
 * on a wedding), one-shot opening ≤900ms.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dicts } from "@/lib/i18n";
import {
  GUEST_FORBIDDEN_BADGES,
  OCCASION_WORLDS,
} from "@/lib/shared/occasion-worlds";
import {
  LAUNCH_WORLD_KEYS,
  WORLD_COMPOSITIONS,
  worldComposition,
} from "@/lib/shared/world-composition";
import { contrastRatio } from "@/lib/types";
import {
  occasionCeremonyConfig,
  occasionSections,
} from "@/components/invite/occasion-ceremony-logic";

const read = (p: string) => readFileSync(p, "utf8");
const occasionTsx = read("src/components/invite/OccasionCeremony.tsx");
const occasionCss = read("src/components/invite/occasion-ceremony.module.css");
const weddingTsx =
  read("src/components/invite/WeddingCeremony.tsx") +
  read("src/components/invite/WeddingSealedEnvelope.tsx");
const weddingCss = read("src/components/invite/wedding-ceremony.module.css");

describe("Slice A — composition contract as data", () => {
  it("covers exactly the four launch worlds", () => {
    expect([...LAUNCH_WORLD_KEYS].sort()).toEqual(
      ["birthday", "engagement", "graduation", "wedding"].sort(),
    );
    expect(worldComposition("henna")).toBeNull();
    expect(worldComposition(null)).toBeNull();
    for (const key of LAUNCH_WORLD_KEYS) {
      expect(WORLD_COMPOSITIONS[key].key).toBe(key);
      expect(OCCASION_WORLDS[key]).toBeTruthy();
    }
  });

  it("closed object, distinct element, opening and date treatment never repeat", () => {
    const all = LAUNCH_WORLD_KEYS.map((k) => WORLD_COMPOSITIONS[k]);
    for (const pick of [
      (c: (typeof all)[number]) => c.closedObject,
      (c: (typeof all)[number]) => c.distinctElement,
      (c: (typeof all)[number]) => c.opening.transform,
      (c: (typeof all)[number]) => c.dateTreatment,
    ]) {
      expect(new Set(all.map(pick)).size).toBe(4);
    }
    // Engagement is the start-aligned editorial world; the other
    // three are centred-formal/poster — alignment is composition.
    expect(WORLD_COMPOSITIONS.engagement.align).toBe("start");
    expect(WORLD_COMPOSITIONS.wedding.align).toBe("center");
  });

  it("opening is one tap, ≤900ms, return visit skips, reduced-motion is the final frame", () => {
    for (const key of LAUNCH_WORLD_KEYS) {
      const { opening } = WORLD_COMPOSITIONS[key];
      expect(opening.gesture).toBe("tap-object");
      expect(opening.motionMs).toBeGreaterThan(0);
      expect(opening.motionMs).toBeLessThanOrEqual(900);
      expect(opening.returnVisit).toBe("skip");
      expect(opening.reducedMotion).toBe("final-frame");
    }
    // The contract drives the real timers, not a parallel number.
    expect(occasionTsx).toContain("worldComposition(occasion)");
  });

  it("chapters are opt-in by data: absent data leaves no section", () => {
    for (const key of ["engagement", "birthday", "graduation"] as const) {
      expect(WORLD_COMPOSITIONS[key].chapters[0]).toBe("hero");
      expect(
        occasionSections(key, {
          photoCount: 0, programmeCount: 0,
          hasVenue: false, countdownLive: false,
        }),
      ).toEqual(["hero"]);
      expect(
        occasionSections(key, {
          photoCount: 3, programmeCount: 2,
          hasVenue: true, countdownLive: true,
        }),
      ).toEqual(["hero", "countdown", "programme", "location", "gallery"]);
    }
  });

  it("reply shape is persona-true data (maybe only where the persona says maybe)", () => {
    expect(WORLD_COMPOSITIONS.engagement.reply.maybe).toBe(true);
    expect(WORLD_COMPOSITIONS.wedding.reply.maybe).toBe(false);
    expect(WORLD_COMPOSITIONS.birthday.reply.maybe).toBe(false);
    expect(WORLD_COMPOSITIONS.graduation.reply.maybe).toBe(false);
    for (const key of LAUNCH_WORLD_KEYS) {
      expect(dicts.en[WORLD_COMPOSITIONS[key].reply.verbKey]).toBeTruthy();
      expect(dicts.ar[WORLD_COMPOSITIONS[key].reply.verbKey]).toBeTruthy();
      expect(dicts.en[WORLD_COMPOSITIONS[key].tapVerbKey]).toBeTruthy();
      expect(dicts.ar[WORLD_COMPOSITIONS[key].tapVerbKey]).toBeTruthy();
    }
  });

  it("guest copy on the closed object never exposes internal state", () => {
    for (const key of ["engagement", "birthday", "graduation"] as const) {
      const config = occasionCeremonyConfig(key);
      for (const dictKey of [config.eyebrowKey, config.sealedKey]) {
        for (const badge of GUEST_FORBIDDEN_BADGES) {
          expect(dicts.en[dictKey]).not.toContain(badge);
          expect(dicts.ar[dictKey]).not.toContain(badge);
        }
      }
    }
    for (const badge of GUEST_FORBIDDEN_BADGES) {
      expect(dicts.en.cordiallyInvited).not.toContain(badge);
      expect(dicts.ar.cordiallyInvited).not.toContain(badge);
    }
  });

  it("preview = published: samples and studio render the guest components themselves", () => {
    expect(read("src/components/invite/WeddingSampleCeremony.tsx"))
      .toContain("<WeddingCeremony");
    expect(read("src/components/invite/OccasionSampleCeremony.tsx"))
      .toContain("<OccasionCeremony");
    const preview = read("src/components/studio/StudioPreview.tsx");
    expect(preview).toContain("<WeddingCeremony");
    expect(preview).toContain("<OccasionCeremony");
  });

  it("return visit skips the opening in both ceremonies", () => {
    expect(occasionTsx).toContain("ceremonyOpenedKey(event.id)");
    expect(weddingTsx).toContain("ceremonyOpenedKey(event.id)");
    // The open-card rise must not replay on a return visit.
    expect(occasionTsx).toContain('instant ? "" : styles.reveal');
  });
});

describe("Slice B — four objects, accent discipline, Arabic voices, stillness", () => {
  it("accent text is the world accent voice, AA on its ground (gold stays wedding's)", () => {
    // Rose Garden / Party Poster: accent text IS the accent.
    for (const key of ["engagement", "birthday"] as const) {
      expect(occasionCeremonyConfig(key).accentText)
        .toBe(OCCASION_WORLDS[key].palette.accent);
    }
    // Violet Academic: the accent #9C7FF0 is furniture on violet
    // night; text takes the AA lavender derivation, exact.
    expect(OCCASION_WORLDS.graduation.palette.accent).toBe("#9C7FF0");
    expect(occasionCeremonyConfig("graduation").accentText).toBe("#D8CCFF");
    for (const key of ["engagement", "birthday", "graduation"] as const) {
      expect(
        contrastRatio(
          occasionCeremonyConfig(key).accentText,
          OCCASION_WORLDS[key].palette.ground,
        ),
        key,
      ).toBeGreaterThanOrEqual(4.5);
    }
    for (const key of LAUNCH_WORLD_KEYS) {
      // Accent appears only on the named furniture, ~10%.
      expect(WORLD_COMPOSITIONS[key].accentOn.length).toBeLessThanOrEqual(4);
      expect(WORLD_COMPOSITIONS[key].accentOn).toContain("reply-verb");
    }
  });

  it("each launch occasion has its own closed-object branch, not the generic skeleton", () => {
    const objects = read("src/components/invite/OccasionMotif.tsx");
    // Invite35 material worlds: each launch occasion has its own
    // closed-object branch (rings / poster ticket / plaque).
    expect(objects).toContain('occasion === "engagement"');
    expect(objects).toContain('occasion === "birthday"');
    expect(objects).toContain('occasion === "graduation"');
    // Design40 compositions: engagement ribbon band, birthday
    // poster (no ticket stub), graduation certificate frame+stamp.
    expect(objects).toContain('data-part="ribbon"');
    expect(objects).toContain("styles.ribbonCross");
        // Product41 stronger: certificate folio fold + date stamp.
    expect(objects).toContain("styles.folioFold");
    expect(objects).toContain("styles.dateStamp");
    expect(objects).not.toContain("world.ticket");
    expect(objects).not.toContain("world.plaque");
    expect(occasionTsx).toContain("<OccasionClosedObject");
  });

  it("birthday Arabic reaches its Cairo display voice; no Arabic letter-spacing", () => {
    expect(occasionCss).toContain("--font-display-birthday-ar");
    expect(WORLD_COMPOSITIONS.birthday.nameVoice.ar).toBe("cairo-bold");
    expect(WORLD_COMPOSITIONS.wedding.nameVoice.ar).toBe("amiri-ceremonial");
    expect(WORLD_COMPOSITIONS.engagement.nameVoice.ar).toBe("amiri-light");
    expect(WORLD_COMPOSITIONS.graduation.nameVoice.ar).toBe("amiri-bold");
    // Names scale and balance; never break Arabic mid-word.
    expect(occasionTsx).not.toContain("overflow-wrap:anywhere");
    expect(weddingTsx).not.toContain("overflow-wrap:anywhere");
    expect(occasionCss).toContain("text-wrap: balance");
  });

  it("still defaults: no infinite pulse/drift/flicker, no wedding petals, no static confetti", () => {
    expect(weddingCss).not.toContain("sealPulse");
    expect(weddingCss).not.toContain("kenburns");
    expect(weddingCss).not.toContain(".petal");
    expect(weddingTsx).not.toContain("styles.petal");
    expect(occasionCss).not.toContain("kenburns");
    expect(occasionCss).not.toContain(".confetti");
    expect(occasionCss).not.toMatch(/\.flame \{[^}]*infinite/);
    // The only infinite left in either module is the playing-music
    // equaliser — state feedback, still when paused.
    for (const css of [occasionCss, weddingCss]) {
      for (const line of css.split("\n")) {
        if (line.includes("animation:") && line.includes("infinite"))
          expect(line).toContain("eq");
      }
    }
  });

  it("wedding closed date is not Latin-caps treatment; seal initials unspaced in Arabic", () => {
    const envelope = read("src/components/invite/WeddingSealedEnvelope.tsx");
    expect(envelope).not.toMatch(/dateLine[^"]*uppercase/);
    expect(weddingCss).toMatch(/dir="rtl"[^}]*\.sealInitials|sealInitials[^}]*letter-spacing: 0/);
  });
});
