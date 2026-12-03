/**
 * Final review round UI (v2.6) — the UI-facing logic the new screens
 * depend on, proved without a browser:
 * - every built-in venue (the two original shapes + the five new hall
 *   types) has a translated name/city/tagline, so the picker can say
 *   WHO each hall is for in either language;
 * - the demo event reads with its Arabic name in an Arabic UI;
 * - the hall-type segment defaults the picker applies (gala private,
 *   theatre gated general, banquet host-assigned);
 * - the dead duplicateNameWarning string is gone from both dicts;
 * - the new server messages the change/resend flows show are
 *   translated at render.
 */
import { describe, expect, it } from "vitest";
import {
  demoEventName,
  dicts,
  translateKnownMessage,
  VENUE_I18N,
} from "@/lib/i18n";
import { HALL_TYPE_DEFAULTS, generateBanquetLayout, layoutTablesToPreview } from "@/lib/custom-venue";
import { DEFAULT_VENUES } from "@/lib/venues";

const BUILT_IN_IDS = [
  "grand-hall",
  "metropolitan-ballroom",
  "garden-terrace",
  "summit-hall",
  "gala-hall",
  "cabaret-hall",
  "theatre-hall",
  "garden-hall",
  "banquet-hall",
];

describe("v2.6 UI — picker translations", () => {
  it("every built-in venue (9) is seeded", async () => {
    expect(DEFAULT_VENUES.map((v) => v.id).sort()).toEqual(
      [...BUILT_IN_IDS].sort(),
    );
  });

  it("every built-in venue has an EN + AR name and tagline", async () => {
    for (const id of BUILT_IN_IDS) {
      const entry = VENUE_I18N[id];
      expect(entry, `VENUE_I18N[${id}]`).toBeDefined();
      expect(entry.name.en).toBeTruthy();
      expect(entry.name.ar).toBeTruthy();
      expect(entry.tagline.en).toBeTruthy();
      expect(entry.tagline.ar).toBeTruthy();
      // The tagline is the "who it is for" line — it must say more
      // than the name alone.
      expect(entry.tagline.en).not.toEqual(entry.name.en);
    }
  });

  it("the five hall types carry a hallType on the seeded row", async () => {
    for (const [id, type] of [
      ["gala-hall", "gala"],
      ["cabaret-hall", "cabaret"],
      ["theatre-hall", "theatre"],
      ["garden-hall", "garden"],
      ["banquet-hall", "banquet"],
    ] as const) {
      expect(DEFAULT_VENUES.find((v) => v.id === id)?.hallType).toBe(type);
    }
  });
});

describe("v2.6 UI — picker preview keeps the hall's geometry", () => {
  it("the banquet preview keeps horizontal long tables (not vertical bars)", async () => {
    const { tables } = generateBanquetLayout(4, 16);
    const preview = layoutTablesToPreview(tables);
    expect(preview).toHaveLength(5);
    // The head table and every long table are horizontal.
    for (const t of preview) {
      expect(t.kind).toBe("long");
      expect(t.orient).toBe("h");
      expect(t.hPct).toBeGreaterThan(0);
    }
    expect(preview[0].displayName).toBe("Head Table");
    // The last long table is the step-free one.
    expect(preview[4].accessible).toBe(true);
  });
});

describe("v2.6 UI — hall-type segment defaults", () => {
  it("gala and cabaret start private, theatre starts on the gated general link", async () => {
    expect(HALL_TYPE_DEFAULTS.gala.linkMode).toBe("private");
    expect(HALL_TYPE_DEFAULTS.cabaret.linkMode).toBe("private");
    expect(HALL_TYPE_DEFAULTS.theatre.linkMode).toBe("general");
    expect(HALL_TYPE_DEFAULTS.theatre.generalOpen).toBe(true);
  });

  it("banquet defaults to host-assigned", async () => {
    expect(HALL_TYPE_DEFAULTS.banquet.hostAssigned).toBe(true);
    expect(HALL_TYPE_DEFAULTS.gala.hostAssigned).toBe(false);
  });
});

describe("v2.6 UI — demo Arabic name + dead string", () => {
  it("the demo reads Arabic in an Arabic UI and keeps its name otherwise", async () => {
    expect(
      demoEventName(
        "demo-meridian-labs-annual-dinner",
        "Meridian Labs Annual Dinner",
        "ar",
      ),
    ).toBe("العشاء السنوي لمختبرات ميريديان");
    expect(
      demoEventName(
        "demo-meridian-labs-annual-dinner",
        "Meridian Labs Annual Dinner",
        "en",
      ),
    ).toBe("Meridian Labs Annual Dinner");
    // Any other event keeps its name exactly as the host typed it.
    expect(demoEventName("other-id", "My Dinner", "ar")).toBe("My Dinner");
  });

  it("the never-rendered duplicateNameWarning string is gone", async () => {
    expect("duplicateNameWarning" in dicts.en).toBe(false);
    expect("duplicateNameWarning" in dicts.ar).toBe(false);
  });

  it("the new handover / change / resend keys exist in both dicts", async () => {
    for (const key of [
      "handoverTitle",
      "recoveryCodeLabel",
      "deputyTitle",
      "changeMySeat",
      "resendTitle",
      "accessChoiceTitle",
      "pickYourHall",
      "visionTitle",
      "bulkTitle",
      "printTitle",
      "needsYouTitle",
      "heroTryDemo",
      "importSummary",
      "stillOutsideTitle",
    ] as const) {
      expect(dicts.en[key], `en.${key}`).toBeTruthy();
      expect(dicts.ar[key], `ar.${key}`).toBeTruthy();
    }
  });
});

describe("v2.6 UI — translated server messages", () => {
  it("a meal that is not on the menu reads Arabic in an Arabic UI", async () => {
    expect(
      translateKnownMessage(
        "That meal is not on this event's menu — please choose one of the listed meals.",
        dicts.ar,
      ),
    ).toBe(dicts.ar.mealNotOnMenu);
  });

  it("a photo with no readable tables falls back to the honest vision message", async () => {
    expect(
      translateKnownMessage(
        "The photo did not show any tables clearly — try a photo taken from the entrance, with the whole room in one shot, or describe the hall instead.",
        dicts.ar,
      ),
    ).toBe(dicts.ar.visionUnavailable);
  });
});
