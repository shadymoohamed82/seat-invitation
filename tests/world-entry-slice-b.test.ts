/**
 * Slice B — each world specialized at its entry points.
 * The sample page spoke the couple's dialect to every world
 * ("share one link", "your guests", joyful reply, household
 * party count) and sent hall owners into a company-dinner
 * template. Entry copy now comes from each world's own keys.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SAMPLE_KEYS } from "@/lib/shared/template-sample";
import { worldEntry, worldStartHref } from "@/lib/shared/world-entry";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("world entry map", () => {
  it("covers every sample key with existing EN+AR copy", () => {
    for (const key of SAMPLE_KEYS) {
      const e = worldEntry(key);
      for (const k of [e.nameKey, e.whoKey, e.backKey, e.startKey, ...e.journeyKeys]) {
        expect(en[k], `${key}:${k} en`).toBeTruthy();
        expect(ar[k], `${key}:${k} ar`).toBeTruthy();
      }
    }
  });

  it("one-link journey belongs only to general-link family worlds", () => {
    for (const key of SAMPLE_KEYS) {
      const journey = worldEntry(key).journeyKeys;
      const oneLink = journey.includes("sampleJourneyShare");
      const family = !["annual-dinner", "conference", "halls"].includes(key);
      expect(oneLink, key).toBe(family);
    }
    expect(worldEntry("conference").journeyKeys[0]).toBe("confWorldRow1Title");
    expect(worldEntry("halls").journeyKeys[0]).toBe("hallWorldRow1Title");
    expect(worldEntry("annual-dinner").journeyKeys).toContain("chipPrivateLinks");
  });

  it("professional worlds: no household party, no joyful reply", () => {
    for (const key of ["annual-dinner", "conference", "halls"] as const) {
      expect(worldEntry(key).householdParty, key).toBe(false);
      expect(worldEntry(key).joyfulReply, key).toBe(false);
    }
    expect(worldEntry("wedding").householdParty).toBe(true);
    expect(worldEntry("wedding").joyfulReply).toBe(true);
  });

  it("hall owners start at their halls, others at their template", () => {
    expect(worldStartHref(worldEntry("halls"), "builtin-annual-dinner")).toBe("/home#my-halls");
    expect(worldEntry("halls").startKey).toBe("galleryHallsAction");
    expect(worldStartHref(worldEntry("conference"), "builtin-conference"))
      .toBe("/events/new?template=builtin-conference");
  });

  it("back door returns to the world's own door", () => {
    expect(worldEntry("wedding").backHref).toBe("/templates?persona=weddings");
    expect(worldEntry("henna").backHref).toBe("/templates?persona=weddings");
    expect(worldEntry("conference").backHref).toBe("/templates?persona=conferences");
    expect(worldEntry("birthday").backHref).toBe("/templates");
    // Reception's card lives in the gallery, not the halls door.
    expect(worldEntry("standing-reception").backHref).toBe("/templates");
  });
});

describe("entry surfaces use the map", () => {
  it("sample page: world eyebrow/who/journey/back/start", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page).toContain("worldEntry(def.key)");
    expect(page).toContain("dict[entry.nameKey]");
    const [metadata, rendered] = page.split("export default async function TemplateSamplePage");
    expect(metadata.match(/dict\[entry\.whoKey\]/g)).toHaveLength(1);
    expect(metadata).toContain("const description = dict[entry.whoKey];");
    expect(rendered).not.toContain("entry.whoKey"); // share metadata only; one promise line rendered
    // Leap slice B: journey steps render from the world-journey
    // leaf (title + what per world), after the phone preview.
    expect(page).toContain("worldJourney(def.key, lang)");
    expect(page).toContain("journey.steps");
    expect(page).toContain("journey.ritual");
    expect(page).toContain("entry.backHref");
    expect(page).toContain("worldStartHref(entry, starter.id)");
    // Honesty line survives: a sample saves nothing.
    expect(page).toContain("data-sample-honesty"); // Efficiency37: honesty kept, repetition deleted
  });

  it("sample preview: party/joyful gated, entry card in world voice", () => {
    const preview = read("src/components/templates/SamplePreview.tsx");
    expect(preview).toContain("entry.householdParty");
    expect(preview).toContain("entry.joyfulReply");
    expect(preview).toContain("dict.confirmAttendance");
    expect(preview).not.toContain('className="font-script text-4xl leading-tight">{name}');
    expect(preview).toContain("dict[startLabelKey]");
  });

  it("S3: weddings door is the launch-4 shelf, no folded soup", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).toContain("catalogueForPersona(persona)"); // Coherence36 catalogue wraps galleryKeysForPersona
    expect(page).not.toContain("occasionsCoupleTitle");
  });

  it("masthead: company/conference open in modern voice, not script", () => {
    const masthead = read("src/components/invite/InvitationMasthead.tsx");
    expect(masthead).toContain("dict.eventTypeConference");
    expect(masthead).toContain("dict.eventTypeAnnualDinner");
    expect(masthead).toContain("world-name-modern");
    expect(masthead).toContain("data-masthead-world");
  });
});
