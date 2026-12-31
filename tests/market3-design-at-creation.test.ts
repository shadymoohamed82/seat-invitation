import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { creationDesignId } from "@/lib/shared/occasion-defaults";
import { buildCreateBody } from "@/lib/shared/new-event-derived";
import { createSchema } from "@/lib/shared/event-create-schema";
import { executeEventCreation } from "@/features/events";
import { getWeddingFilm } from "@/features/wedding-film";
import { DEFAULT_EVENT_THEME } from "@/lib/types";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("design at creation — resolution (persona-true, hand wins)", () => {
  it("untouched: wedding suggestion only, other occasions wear their own world", () => {
    // Coherence36 root: garden-dusk/quiet-line defaults dressed
    // engagement/birthday/graduation as wedding worlds.
    expect(creationDesignId(null, "wedding")).toBe("arch-ivory");
    for (const t of ["engagement", "katb-kitab", "henna", "birthday", "graduation", "baby-shower"]) {
      expect(creationDesignId(null, t), t).toBeNull();
    }
  });
  it("hand-picked wedding design never dresses a non-wedding type", () => {
    expect(creationDesignId("quiet-line", "wedding")).toBe("quiet-line");
    expect(creationDesignId("quiet-line", "henna")).toBeNull();
    expect(creationDesignId("arch-ivory", "birthday")).toBeNull();
  });
  it("non-occasion types carry no design, even hand-picked earlier", () => {
    for (const t of ["annual-dinner", "conference", "standing-reception", "open-house", "custom"]) {
      expect(creationDesignId(null, t)).toBeNull();
      expect(creationDesignId("garden-dusk", t)).toBeNull();
    }
    expect(creationDesignId(null, null)).toBeNull();
  });
});

const bodyInput = {
  name: "Layla & Omar", date: "2027-06-01T19:00", linkMode: "general" as const,
  pickMode: "instant" as const, doorMode: "name-list" as const, meals: [],
  inviteText: "", customActive: false, customVenueName: "", customSeats: 0,
  customLayout: null, customPhoto: null, customTheme: DEFAULT_EVENT_THEME,
  venueId: "", signedIn: false, saveToAccount: false, lang: "en" as const,
  noHall: true, eventType: "wedding" as const,
};

describe("design at creation — create body + schema", () => {
  it("occasion design rides the body; null sends nothing", () => {
    expect(buildCreateBody({ ...bodyInput, designId: "garden-dusk" }, en).designId)
      .toBe("garden-dusk");
    expect("designId" in buildCreateBody({ ...bodyInput, designId: null }, en)).toBe(false);
    expect("designId" in buildCreateBody(bodyInput, en)).toBe(false);
  });
  it("schema accepts only the three catalogue ids", () => {
    const base = { name: "Layla & Omar", date: "2027-06-01T19:00:00.000Z", eventType: "wedding" };
    for (const id of ["arch-ivory", "garden-dusk", "quiet-line"]) {
      expect(createSchema.safeParse({ ...base, designId: id }).success).toBe(true);
    }
    expect(createSchema.safeParse({ ...base, designId: "castle" }).success).toBe(false);
    expect(createSchema.safeParse(base).success).toBe(true);
  });
});

describe("design at creation — persists to the event, guests see it", () => {
  const create = (patch: Record<string, unknown>) =>
    executeEventCreation(
      {
        name: "Layla & Omar", date: "2027-06-01T19:00:00.000Z",
        linkMode: "general", doorMode: "name-list", mealOptions: [],
        mealOptionsAr: [], eventType: "wedding", ...patch,
      } as never,
      { saveAccount: null },
    );

  it("wedding + design: film enabled with only the design set", async () => {
    const { event } = await create({ designId: "garden-dusk" });
    const film = await getWeddingFilm(event.id);
    expect(film?.designId).toBe("garden-dusk");
    expect(film?.enabled).toBe(true);
    // Nothing else forced: no music, no photos, no story.
    expect(film?.musicTrackId).toBeNull();
    expect(film?.photos).toEqual([]);
    expect(film?.storyEn).toBe("");
  });

  it("wedding without a design: no film row, exactly as before", async () => {
    const { event } = await create({});
    expect(await getWeddingFilm(event.id)).toBeNull();
  });

  it("design sent for a non-occasion type is ignored server-side", async () => {
    const { event } = await create({ eventType: "conference", designId: "quiet-line" });
    expect(await getWeddingFilm(event.id)).toBeNull();
  });
});

describe("design at creation — surface + copy", () => {
  it("picker + sample link live in the creation details, occasion-gated", () => {
    const details = read("src/components/new-event/EventDetails.tsx");
    expect(details).toContain("data-design-at-creation");
    expect(details).toContain("WeddingDesignPicker");
    expect(details).toContain("sampleHref(eventType as SampleKey)");
    expect(details).toContain('target="_blank"');
    const hook = read("src/components/new-event/useNewEventForm.ts");
    expect(hook).toContain("creationDesignId(handDesignId, eventType)");
  });
  it("new copy exists in both languages, purity held", () => {
    for (const key of ["designSeeSample", "designAtCreationNote"] as const) {
      expect(en[key]).toBeTruthy();
      expect(ar[key]).toBeTruthy();
      expect(/[؀-ۿ]/.test(en[key])).toBe(false);
      expect(/[A-Za-z]/.test(ar[key])).toBe(false);
    }
  });
});
