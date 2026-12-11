/**
 * Template library (Variant 2) — the picker side.
 *
 * The staged TemplatePicker only defined `onSelect(snapshot, id)`;
 * the form-side fill is this worker's job (see the create-route
 * test header: "TPL wires the picker side to pass them"). These
 * tests prove the fill, without rendering React (the repo has no
 * DOM test setup):
 *
 * - templateSnapshotFill maps a snapshot onto the create form: the
 *   hall (built-in stays a venue id; a custom hall becomes a custom
 *   draft), meals paired EN+AR, modes, and the carried settings
 *   (seatCap, generalOpen, autoApproveClean, approvalExpectation,
 *   customQuestions, themeOverride) — including an EXPLICIT
 *   generalOpen: false, which must survive instead of letting the
 *   F-1 pass-through reopen the link.
 * - buildCreateBody carries those settings into POST /api/events
 *   (and omits them when no template was applied), and a template's
 *   saved features win over the spec derivation for a custom hall.
 * - POST /api/events stores customQuestions + themeOverride when
 *   sent (the two snapshot fields the route did not accept before
 *   this worker) and refuses an over-long question list with 400.
 * - POST /api/templates/[id] answers 405 with the JSON shape (the
 *   stub the S-25 test does not cover — it only lists GETs).
 *
 * DF-45 proof: this file imports the apply route module (via
 * templates.test.ts's import of the same module — a `../access`
 * import fails at module load and errors the whole file, not one
 * test). tsc --noEmit over the tree is the second leg.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDict } from "@/lib/i18n";
import type { TemplateSnapshot } from "@/features/templates";
import {
  buildCreateBody,
  templateSnapshotFill,
} from "@/components/new-event/newEventDerived";
import { POST as createRoute } from "@/app/api/events/route";
import { POST as onePost } from "@/app/api/templates/[id]/route";
import { deleteEvent, getEvent } from "@/lib/events";

await useTempDb();

const dict = getDict("en");

const THEME = {
  bg: "#FAF6EF",
  surface: "#FFFDF8",
  ink: "#3B2A1E",
  muted: "#6B543F",
  gold: "#C9A227",
  goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};

function snapshot(over: Partial<TemplateSnapshot> = {}): TemplateSnapshot {
  return {
    hall: {
      venueId: "grand-hall",
      venueName: "The Grand Hall",
      isCustom: false,
      hallType: "gala",
      layout: [
        { label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 },
        { label: "T-02", kind: "round", x: 70, y: 30, vip: true, seats: 8 },
      ],
      theme: THEME,
      features: [{ label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 }],
      photo: null,
    },
    mealOptions: ["Meat dish", "Vegetarian dish"],
    mealOptionsAr: ["طبق لحم", "طبق نباتي"],
    linkMode: "general",
    generalOpen: false,
    seatCap: 150,
    pickMode: "approval",
    autoApproveClean: true,
    inviteText: "Welcome to our dinner!",
    customQuestions: ["Any food allergies?"],
    themeOverride: THEME,
    approvalExpectation: "We approve invitations every evening.",
    doorMode: "name-list",
    ...over,
  };
}

function baseBody() {
  return {
    name: "Gala",
    date: "2999-01-01T19:00",
    linkMode: "private" as const,
    pickMode: "instant" as const,
    meals: [{ en: "Meat", ar: "لحوم" }],
    inviteText: "",
    customActive: false,
    customVenueName: "",
    customSeats: 0,
    customLayout: null,
    customPhoto: null,
    customTheme: THEME,
    venueId: "grand-hall",
    signedIn: false,
    saveToAccount: false,
    lang: "en" as const,
    noHall: false,
    eventType: "annual-dinner" as const,
  };
}

describe("templateSnapshotFill", () => {
  it("a built-in hall stays a venue id; meals pair EN+AR; the carried settings ride along", () => {
    const fill = templateSnapshotFill(snapshot());
    expect(fill.hall).toEqual({ kind: "builtin", venueId: "grand-hall", venueName: "The Grand Hall", layout: snapshot().hall!.layout, theme: THEME, photo: null, features: [{ label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 }], seatingOff: false });
    expect(fill.meals).toEqual([
      { en: "Meat dish", ar: "طبق لحم" },
      { en: "Vegetarian dish", ar: "طبق نباتي" },
    ]);
    expect(fill.inviteText).toBe("Welcome to our dinner!");
    expect(fill.linkMode).toBe("general");
    expect(fill.pickMode).toBe("approval");
    expect(fill.doorMode).toBe("name-list");
    // The carried settings — above all the EXPLICIT closed link.
    expect(fill.carried).toEqual({
      seatCap: 150,
      generalOpen: false,
      autoApproveClean: true,
      approvalExpectation: "We approve invitations every evening.",
      customQuestions: ["Any food allergies?"],
      themeOverride: THEME,
      customFeatures: [{ label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 }],
      seatingOff: false,
    });
  });

  it("a custom hall becomes a custom draft with its saved layout, theme and photo", () => {
    const fill = templateSnapshotFill(
      snapshot({
        hall: {
          venueId: "custom-1",
          venueName: "My Garden Hall",
          isCustom: true,
          hallType: null,
          layout: [{ label: "L-01", kind: "long", x: 50, y: 60, vip: false, seats: 12 }],
          theme: THEME,
          features: null,
          photo: "data:image/jpeg;base64,x",
        },
      }),
    );
    // Phase 3 (M6): fill.hall is nullable now (hall-less templates
    // fill null) — narrow the local once, then the kind discriminant
    // narrows the rest.
    const hall = fill.hall;
    expect(hall?.kind).toBe("custom");
    if (hall?.kind === "custom") {
      expect(hall.venueName).toBe("My Garden Hall");
      expect(hall.layout).toHaveLength(1);
      expect(hall.photo).toBe("data:image/jpeg;base64,x");
      expect(hall.features).toBeNull();
    }
    expect(fill.carried.customFeatures).toBeNull();
  });

  it("a missing Arabic meal name pairs with an empty string, never undefined", () => {
    const fill = templateSnapshotFill(
      snapshot({ mealOptions: ["Meat dish", "Fish"], mealOptionsAr: ["طبق لحم"] }),
    );
    expect(fill.meals).toEqual([
      { en: "Meat dish", ar: "طبق لحم" },
      { en: "Fish", ar: "" },
    ]);
  });

  it("a seating-off snapshot fills the hall AS SAVED with seatingOff true (Step 6, D5)", () => {
    const fill = templateSnapshotFill(
      snapshot({
        hall: {
          venueId: "grand-hall",
          venueName: "The Grand Hall",
          isCustom: false,
          hallType: null,
          layout: [
            { label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 },
            { label: "T-02", kind: "round", x: 70, y: 30, vip: true, seats: 8 },
          ],
          theme: THEME,
          features: null,
          photo: null,
          seatingOff: true,
        },
      }),
    );
    // The hall is still filled (the venue stays) — only the marker
    // says the new event gets zero tables.
    expect(fill.hall?.kind).toBe("builtin");
    if (fill.hall?.kind === "builtin") {
      expect(fill.hall.venueId).toBe("grand-hall");
      expect(fill.hall.layout).toHaveLength(2);
      expect(fill.hall.seatingOff).toBe(true);
    }
    expect(fill.carried.seatingOff).toBe(true);
  });

  it("an old snapshot without the marker fills seatingOff false — seating on, as before", () => {
    const fill = templateSnapshotFill(snapshot());
    expect(fill.hall?.kind).toBe("builtin");
    if (fill.hall?.kind === "builtin") expect(fill.hall.seatingOff).toBe(false);
    expect(fill.carried.seatingOff).toBe(false);
  });
});

describe("buildCreateBody — template-carried fields", () => {
  it("carries the four route fields plus questions + theme override, including generalOpen: false", () => {
    const fill = templateSnapshotFill(snapshot());
    const body = buildCreateBody(
      {
        ...baseBody(),
        linkMode: fill.linkMode,
        pickMode: fill.pickMode,
        doorMode: fill.doorMode,
        meals: fill.meals,
        inviteText: fill.inviteText,
        seatCap: fill.carried.seatCap,
        generalOpen: fill.carried.generalOpen,
        autoApproveClean: fill.carried.autoApproveClean,
        approvalExpectation: fill.carried.approvalExpectation,
        customQuestions: fill.carried.customQuestions,
        themeOverride: fill.carried.themeOverride,
      },
      dict,
    );
    expect(body).toMatchObject({
      linkMode: "general",
      pickMode: "approval",
      doorMode: "name-list",
      seatCap: 150,
      generalOpen: false,
      autoApproveClean: true,
      approvalExpectation: "We approve invitations every evening.",
      customQuestions: ["Any food allergies?"],
      themeOverride: THEME,
    });
  });

  it("omits every carried field when no template was applied (creation defaults)", () => {
    const body = buildCreateBody(baseBody(), dict);
    expect(body.seatCap).toBeUndefined();
    expect(body.generalOpen).toBeUndefined();
    expect(body.autoApproveClean).toBeUndefined();
    expect(body.approvalExpectation).toBeUndefined();
    expect(body.customQuestions).toBeUndefined();
    expect(body.themeOverride).toBeUndefined();
    expect(body.seatingOff).toBeUndefined();
  });

  it("sends seatingOff: true for a seating-off fill, never false (Step 6, D5)", () => {
    const off = buildCreateBody({ ...baseBody(), seatingOff: true }, dict);
    expect(off.seatingOff).toBe(true);
    const on = buildCreateBody({ ...baseBody(), seatingOff: false }, dict);
    expect(on.seatingOff).toBeUndefined();
  });

  it("a template's saved features win over the spec derivation for a custom hall", () => {
    const saved = [{ label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 }];
    const body = buildCreateBody(
      {
        ...baseBody(),
        customActive: true,
        customVenueName: "Saved hall",
        customLayout: [{ label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 }],
        customTheme: THEME,
        customFeatures: saved,
      },
      dict,
    );
    const customVenue = body.customVenue as { features?: unknown };
    expect(customVenue.features).toEqual(saved);
  });
});

describe("POST /api/events — template snapshot fields", () => {
  function futureDate(): string {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString();
  }

  function postCreate(body: Record<string, unknown>) {
    return createRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  }

  it("stores customQuestions + themeOverride sent by a template fill", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Questions Dinner",
      date: futureDate(),
      venueId: venue,
      customQuestions: ["Any food allergies?"],
      themeOverride: THEME,
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { event: { id: string } };
    const stored = await getEvent(data.event.id);
    expect(stored?.customQuestions).toEqual(["Any food allergies?"]);
    expect(stored?.themeOverride).toEqual(THEME);
    await deleteEvent(data.event.id);
  });

  it("refuses more than 4 questions with 400 — the product cap every write path enforces", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Too Many Questions",
      date: futureDate(),
      venueId: venue,
      customQuestions: ["Q1", "Q2", "Q3", "Q4", "Q5"],
    });
    expect(res.status).toBe(400);
  });
});

describe("template routes — method stubs", () => {
  it("POST /api/templates/[id] answers 405 with the JSON shape", async () => {
    const res = await onePost();
    expect(res.status).toBe(405);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.code).toBe("METHOD_NOT_ALLOWED");
  });
});
