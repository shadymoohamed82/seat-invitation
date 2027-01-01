/**
 * Product41 Lane B — invitation worlds/guest pins.
 * Date one format, no duplicated tap line, immediate shaped
 * skeleton (no blank first paint), reply inside the world,
 * scenes per world, names huge, countdown furniture.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatCeremonyDate } from "@/components/invite/ceremony-logic";
import { formatEventDate } from "@/lib/i18n-core";

const read = (p: string) => readFileSync(p, "utf8");
const sample = read("src/components/templates/SamplePreview.tsx");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const sealed = read("src/components/invite/WeddingSealedEnvelope.tsx");
const occasion = read("src/components/invite/OccasionCeremony.tsx");
const worlds = read("src/components/invite/wedding-worlds.tsx");
const motif = read("src/components/invite/OccasionMotif.tsx");
const weddingCss = read("src/components/invite/wedding-ceremony.module.css");
const occasionCss = read("src/components/invite/occasion-worlds.module.css");

describe("one date format on every guest surface", () => {
  it("formatCeremonyDate equals the platform formatEventDate", () => {
    const d = new Date("2027-06-18T19:00:00");
    expect(formatCeremonyDate(d, "en-US")).toBe(formatEventDate(d, "en"));
    expect(formatCeremonyDate(d, "ar-EG")).toBe(formatEventDate(d, "ar"));
    expect(formatCeremonyDate(d, "en-US")).toContain("2027");
  });
  it("sealed, hero and occasion all use the one helper", () => {
    expect(sealed).toContain("formatCeremonyDate(date, locale)");
    expect(wedding).toContain("formatCeremonyDate(date, locale)");
    expect(occasion).toContain("formatCeremonyDate(date, locale)");
    expect(wedding).not.toContain('month: "long" })');
  });
});

describe("blank first paint + duplicated tap line fixed", () => {
  it("ceremony skeleton paints immediately, full first screen", () => {
    expect(sample).toContain("data-ceremony-skeleton");
    expect(sample).toContain("calc(100dvh - var(--guest-top, 3.5rem))");
    const loading = sample.slice(sample.indexOf("const CeremonyLoading"));
    expect(loading.slice(0, 900)).not.toContain("DelayedLoading");
  });
  it("no tap line duplicated under the art", () => {
    expect(sample).not.toContain("data-sample-next-reason");
    expect(sample.match(/dict\.filmTapToOpen/g) ?? []).toHaveLength(0);
  });
});

describe("reply inside the world", () => {
  it("sample wires the in-world reply verb to its reply step", () => {
    expect(sample).toContain('onReply={() => goTo(Math.max(1, steps.indexOf("rsvp")))}');
    expect(wedding).toContain("onReplyClick");
    expect(occasion).toContain("onReplyClick");
  });
  it("sample reply/meal/declined wear world material", () => {
    expect(sample).toContain("worldStepStyle");
    expect(sample).toContain("data-sample-reply style={worldStepStyle}");
  });
});

describe("rich scenes, huge names, countdown furniture", () => {
  it("each wedding world has its own scene", () => {
    expect(worlds).toContain("BotanicalCorners");
    expect(worlds).toContain("StageArch");
    expect(worlds).toContain("PalmHorizon");
    expect(wedding).toContain("WorldHeroScene");
  });
  it("each occasion world has its own scene", () => {
    expect(motif).toContain("OccasionScene");
    expect(occasion).toContain("<OccasionScene occasion={occasion} />");
  });
  it("names huge and hero never shrinks them", () => {
    expect(weddingCss).toContain("clamp(3.4rem, 16vw, 4.6rem)");
    expect(weddingCss).toContain(".heroCard .names { font-size: clamp(3.2rem, 15vw, 4.3rem); }");
    expect(occasionCss).toContain("--ns: clamp(3.7rem, 17vw, 5rem)");
  });
  it("countdown is tiles, not a grey line", () => {
    expect(weddingCss).toContain(".countdownCell");
    expect(occasionCss).toContain(".countTile");
    expect(occasion).toContain("worldStyles.countTiles");
  });
  it("sealed cover carries names/date/place/seal", () => {
    expect(sealed).toContain('data-part="venue"');
    expect(wedding).toContain("venueText={venue ? venueLine(venue, lang)");
  });
});

describe("delete-first: scenes replace old layers, not stack", () => {
  it("old wedding motifs/CSS/copy surfaces are gone", () => {
    const all = wedding + sealed + worlds + weddingCss;
    for (const dead of ["PressedFlower", "RoseArch", "StringLights",
      "mashrabiya", "duskHorizon", "duskSun", "candleGlow",
      "sparkles", "pressedCard", "countdownLine"]) {
      expect(all, dead).not.toContain(dead);
    }
    expect(wedding).not.toContain('data-part="hero-seal"');
  });
  it("old occasion motifs/dead CSS/programme forks are gone", () => {
    const sections = read("src/components/invite/OccasionCeremonySections.tsx");
    const logic = read("src/components/invite/occasion-ceremony-logic.ts");
    for (const dead of ["RoseSprig", "StageLight", "confettiBurst"]) {
      expect(motif, dead).not.toContain(dead);
    }
    for (const dead of ["ribbonRule", "tierBlock", "nameEngagement",
      "nameGraduation", "progRibbon", "progAgendaRow"]) {
      expect(occasionCss + read("src/components/invite/occasion-ceremony.module.css"), dead)
        .not.toContain(dead);
    }
    expect(logic).not.toContain("programmeStyle");
    expect(sections).toContain("worldStyles.progRow");
    expect(occasion).toContain("export interface OccasionCeremonyRich");
    expect(occasion).not.toContain("occasion-ceremony-rich");
  });
  it("masthead: one date format, no duplicate place photo", () => {
    const masthead = read("src/components/invite/InvitationMasthead.tsx");
    expect(masthead).toContain("formatCeremonyDate(date, locale)");
    expect(masthead).not.toContain("venue.photo");
    expect(masthead).not.toContain("dayNumeral");
  });
});
