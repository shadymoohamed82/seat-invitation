/**
 * Wave 6 Worker P2 (c) — NewEventForm split pin tests.
 *
 * NewEventForm.tsx (1817 lines) was split into a thin composer
 * (NewEventForm.tsx) + a hook (new-event/useNewEventForm.ts) + pure
 * derivations (new-event/newEventDerived.ts) + focused sections
 * (new-event/StepShape, StepDescribe, StepReview, StepLook,
 * VenuePhotoSection, EventDetails, CreatedPanel, formFields), with
 * NO behaviour change. There was no component-level new-event test
 * before — coverage lived in the API tests + verify:screens' new
 * event walk — so this file pins the split three ways:
 *
 * 1. The pure derivations are unit-tested directly: the default
 *    hall (Grand Hall, never the alphabetical first row), the
 *    theme order, the step titles, the validation order, and the
 *    create payload (built-in vs custom-venue branch, saveToAccount
 *    flag). A regression here would silently create the wrong hall
 *    or send the wrong body.
 * 2. The moved JSX renders to the same strings: the thin shell
 *    still renders its step-1 shape cards, and each extracted
 *    section still shows its copy (renderToString runs no effects,
 *    so no fetch happens — this pins the module graph and the moved
 *    markup, not the network flow; the new-event walk in
 *    scripts/verify-screens.ts covers that end to end). The
 *    next/navigation router is mocked — the hook calls useRouter,
 *    which throws outside the app router.
 * 3. The split's shape is pinned structurally: the composer is
 *    thin (no useState, no fetch), the hook owns the state, and
 *    each section's copy lives in its own file.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/events/new" }));
import { renderToString } from "react-dom/server";
import React from "react";
// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement) while Next uses the automatic one —
// the components intentionally import no React. Expose it globally
// for these render pins only; production is unaffected.
Object.assign(globalThis, { React });
import NewEventForm from "@/components/NewEventForm";
import CreatedPanel from "@/components/new-event/CreatedPanel";
import EventDetails from "@/components/new-event/EventDetails";
import StepDescribe from "@/components/new-event/StepDescribe";
import StepLook from "@/components/new-event/StepLook";
import StepReview from "@/components/new-event/StepReview";
import StepShape from "@/components/new-event/StepShape";
import VenuePhotoSection from "@/components/new-event/VenuePhotoSection";
import { SelectField, StepperField, UnderstoodRow } from "@/components/new-event/formFields";
import type { NewEventFormState } from "@/components/new-event/useNewEventForm";
import {
  defaultPhoto,
  defaultVenueId,
  orderedVenues,
  orderHallTypeVenues,
  stepEyebrowFor,
  stepTitleFor,
  themeLineFor,
} from "@/lib/shared/new-event-presets";
import { buildCreateBody, validateInputs } from "@/lib/shared/new-event-derived";
import { getDict } from "@/lib/i18n";
import { DEFAULT_VENUES } from "@/features/seating";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import type { Venue } from "@/lib/types";

const dict = getDict("en");
// DEFAULT_VENUES rows omit layoutJson/isCustom (the DB adds them) —
// complete them once here so the fixtures type as Venue[].
const venues: Venue[] = DEFAULT_VENUES.map((v) => ({
  ...v,
  layoutJson: null,
  isCustom: false,
}));
const layouts: Record<string, ReturnType<typeof layoutTablesForVenue>> = {};
for (const v of venues) layouts[v.id] = layoutTablesForVenue(v);

/** A minimal form object for rendering one section standalone. */
function fakeForm(over: Partial<NewEventFormState> = {}): NewEventFormState {
  return {
    dict,
    lang: "en",
    venues,
    dark: false,
    previewTheme: (t) => t,
    step: 1,
    setStep: () => {},
    stepTitle: dict.pickYourHall,
    stepEyebrow: dict.pickerStepShape,
    venueId: "grand-hall",
    selected: venues.find((v) => v.id === "grand-hall"),
    shape: "round",
    roundDefault: venues.find((v) => v.id === "grand-hall"),
    hallTypeVenues: venues.filter((v) => v.hallType),
    orderedVenues,
    themeLine: (venue: Venue) => themeLineFor(venue, dict),
    pickVenue: () => {},
    pickHall: () => {},
    name: "",
    setName: () => {},
    date: "",
    setDate: () => {},
    meals: [
      { en: "Meat", ar: "لحوم" },
      { en: "Vegetarian", ar: "نباتي" },
    ],
    setMeals: () => {},
    inviteText: "",
    setInviteText: () => {},
    linkMode: "private",
    setLinkMode: () => {},
    pickMode: "instant",
    setPickMode: () => {},
    photo: null,
    uploading: false,
    fileRef: { current: null },
    onPhoto: () => {},
    removePhoto: () => {},
    customActive: false,
    description: "",
    setDescription: () => {},
    customVenueName: "",
    setCustomVenueName: () => {},
    customPhoto: null,
    setCustomPhoto: () => {},
    customFileRef: { current: null },
    onCustomPhoto: () => {},
    parsed: null,
    setParsed: () => {},
    spec: {
      roundTables: 10,
      seatsPerRound: 10,
      longTables: 0,
      seatsPerLong: 12,
      vipTables: 1,
      danceFloor: true,
    },
    customLayout: null,
    setCustomLayout: () => {},
    customNotes: [],
    specError: false,
    editingMap: false,
    setEditingMap: () => {},
    customTheme: venues[0].theme,
    setCustomTheme: () => {},
    customPreview: [],
    customSeats: 0,
    startCustom: () => {},
    backToShape: () => {},
    discardCustom: () => {},
    onDrawMyHall: () => {},
    changeSpec: () => {},
    vision: null,
    visionBusy: false,
    visionError: null,
    onReadPhoto: () => {},
    saving: false,
    error: null,
    setError: () => {},
    create: () => {},
    created: null,
    deputyName: "",
    setDeputyName: () => {},
    deputyLink: null,
    deputyBusy: false,
    deputyError: null,
    nameDeputy: () => {},
    openGuests: () => {},
    openDashboard: () => {},
    signedIn: false,
    saveToAccount: true,
    setSaveToAccount: () => {},
    ...over,
  } as NewEventFormState;
}

describe("newEventDerived — pure derivations", () => {
  it("default hall is the Grand Hall, never the alphabetical first row", () => {
    expect(defaultVenueId(venues)).toBe("grand-hall");
    expect(defaultVenueId([])).toBe("");
    // Alphabetical first is Banquet Hall — the old venues[0] bug.
    expect(venues.map((v) => v.id).sort()[0]).toBe("banquet-hall");
  });
  it("default photo follows the same hall", () => {
    expect(defaultPhoto(venues)).toBe(
      venues.find((v) => v.id === "grand-hall")!.photo,
    );
  });
  it("step titles and eyebrows follow the step", () => {
    expect(stepTitleFor(1, dict)).toBe(dict.pickYourHall);
    expect(stepTitleFor("describe", dict)).toBe(dict.customVenueTitle);
    expect(stepTitleFor("review", dict)).toBe(dict.checkMapTitle);
    expect(stepTitleFor(2, dict)).toBe(dict.chooseTheme);
    expect(stepEyebrowFor(1, dict)).toBe(dict.pickerStepShape);
    expect(stepEyebrowFor(2, dict)).toBe(dict.pickerStepTheme);
  });
  it("theme order is the product order, Grand Hall first", () => {
    expect(orderedVenues(venues).map((v) => v.id).slice(0, 3)).toEqual([
      "grand-hall",
      "metropolitan-ballroom",
      "garden-terrace",
    ]);
    // v2.23 (F16): the hall-type venues follow in the approved
    // picker order, so step 2 agrees with step 1.
    expect(orderedVenues(venues).map((v) => v.id).slice(3, 6)).toEqual([
      "gala-hall",
      "garden-hall",
      "banquet-hall",
    ]);
  });
  it("hall-type picker order is Gala, Garden, Banquet — not alphabetical (cabaret retired 2026-12-13)", () => {
    // The database returns venues ORDER BY name, so the raw filter
    // order is Banquet, Cabaret, Gala, Garden. The picker must show
    // the approved order instead.
    const alphabetical = [...venues.filter((v) => v.hallType)].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    expect(alphabetical.map((v) => v.id)).toEqual([
      "banquet-hall",
      "gala-hall",
      "garden-hall",
    ]);
    expect(orderHallTypeVenues(alphabetical).map((v) => v.id)).toEqual([
      "gala-hall",
      "garden-hall",
      "banquet-hall",
    ]);
  });
  it("theme lines follow the venue", () => {
    const byId = (id: string) => venues.find((v) => v.id === id)!;
    // R2-2: theme line = the hall's own identity line.
    expect(themeLineFor(byId("metropolitan-ballroom"), dict)).toContain("Graphite");
    expect(themeLineFor(byId("garden-terrace"), dict)).toContain("Dusk");
    expect(themeLineFor(byId("grand-hall"), dict)).toContain("Ivory");
  });
  it("validation fails in order: name, date, past date, meal scripts, custom hall — and zero meals is valid", () => {
    const base = {
      name: "Gala",
      date: "2999-01-01T19:00",
      meals: [{ en: "Meat", ar: "لحوم" }],
      customActive: false,
      customLayout: null,
      specError: false,
    };
    expect(validateInputs(base, dict)).toBeNull();
    expect(validateInputs({ ...base, name: "  " }, dict)?.title).toBe(dict.eventNameRequired);
    expect(validateInputs({ ...base, date: "" }, dict)?.title).toBe(dict.dateInvalid);
    expect(validateInputs({ ...base, date: "2001-01-01T19:00" }, dict)?.title).toBe(dict.datePast);
    // Phase 3 (M2): zero meals is a valid choice — a blank meal row
    // is dropped, not an error, and an empty list passes outright.
    expect(validateInputs({ ...base, meals: [{ en: " ", ar: "" }] }, dict)).toBeNull();
    expect(validateInputs({ ...base, meals: [] }, dict)).toBeNull();
    // v2.28 (meal language): Arabic in the English name, and Latin
    // in the Arabic name, are refused with the plain reason.
    expect(
      validateInputs({ ...base, meals: [{ en: "لحوم", ar: "" }] }, dict)?.reason,
    ).toBe(dict.mealNameEnScript);
    expect(
      validateInputs({ ...base, meals: [{ en: "Meat", ar: "Chicken" }] }, dict)?.reason,
    ).toBe(dict.mealNameArScript);
    expect(
      validateInputs({ ...base, customActive: true, customLayout: null }, dict)?.title,
    ).toBe(dict.customDrawFailed);
    expect(
      validateInputs({ ...base, customActive: true, customLayout: [], specError: true }, dict)?.title,
    ).toBe(dict.customDrawFailed);
  });
  it("create body: built-in venue sends venueId, no customVenue", () => {
    const body = buildCreateBody(
      {
        name: " Gala ",
        date: "2999-01-01T19:00",
        linkMode: "private",
        pickMode: "instant",
        meals: [
          { en: "Meat", ar: "لحوم" },
          { en: " ", ar: "" },
        ],
        inviteText: "  ",
        customActive: false,
        customVenueName: "",
        customSeats: 0,
        customLayout: null,
        customPhoto: null,
        customTheme: venues[0].theme,
        venueId: "grand-hall",
        signedIn: false,
        saveToAccount: true,
        lang: "en",
        noHall: false,
        eventType: "annual-dinner",
      },
      dict,
    );
    expect(body).toMatchObject({
      name: "Gala",
      date: "2999-01-01T19:00",
      venueId: "grand-hall",
      mealOptions: ["Meat"],
      mealOptionsAr: ["لحوم", ""],
      inviteText: undefined,
    });
    expect(body.customVenue).toBeUndefined();
    expect(body.saveToAccount).toBeUndefined();
  });
  it("create body: custom venue sends customVenue, venueId undefined, named hall", () => {
    const theme = venues[0].theme;
    const body = buildCreateBody(
      {
        name: "Gala",
        date: "2999-01-01T19:00",
        linkMode: "general",
        pickMode: "approval",
        meals: [{ en: "Meat", ar: "لحوم" }],
        inviteText: "Welcome",
        customActive: true,
        customVenueName: "",
        customSeats: 42,
        customLayout: [],
        customPhoto: "data:image/jpeg;base64,x",
        customTheme: theme,
        venueId: "grand-hall",
        signedIn: true,
        saveToAccount: true,
        lang: "en",
        noHall: false,
        eventType: "custom",
      },
      dict,
    );
    expect(body.venueId).toBeUndefined();
    expect(body.saveToAccount).toBe(true);
    const custom = body.customVenue as { name: string; theme: unknown; photo: string };
    expect(custom.name).toContain("42");
    expect(custom.theme).toBe(theme);
    expect(custom.photo).toBe("data:image/jpeg;base64,x");
  });

  it("create body: custom venue carries the features the live map will draw (v2.24)", async () => {
    const { generateLayout } = await import("@/features/seating");
    const { DEFAULT_HALL_SPEC } = await import("@/features/seating");
    const theme = venues[0].theme;
    const baseInput = {
      name: "Gala",
      date: "2999-01-01T19:00",
      linkMode: "private" as const,
      pickMode: "instant" as const,
      meals: [{ en: "Meat", ar: "لحوم" }],
      inviteText: "",
      customActive: true,
      customVenueName: "My Hall",
      customPhoto: null,
      customTheme: theme,
      venueId: "",
      signedIn: false,
      saveToAccount: false,
      lang: "en" as const,
      noHall: false,
      eventType: "custom" as const,
    };
    // Dance floor OFF: the body carries no DANCE FLOOR — the live
    // map must not resurrect one (the gap-close bug).
    const offSpec = { ...DEFAULT_HALL_SPEC, danceFloor: false };
    const offLayout = generateLayout(offSpec).tables;
    const offBody = buildCreateBody(
      { ...baseInput, customSeats: 120, customLayout: offLayout, spec: offSpec },
      dict,
    );
    const offFeatures = (offBody.customVenue as { features: Array<{ label: string }> }).features;
    expect(offFeatures.map((f) => f.label).sort()).toEqual(["ENTRANCE", "STAGE"]);
    // Dance floor ON + screen + auction: all three ride along.
    const onSpec = { ...DEFAULT_HALL_SPEC, danceFloor: true, screen: true, auctionArea: true };
    const onLayout = generateLayout(onSpec).tables;
    const onBody = buildCreateBody(
      { ...baseInput, customSeats: 120, customLayout: onLayout, spec: onSpec },
      dict,
    );
    const onFeatures = (onBody.customVenue as { features: Array<{ label: string }> }).features;
    expect(onFeatures.map((f) => f.label).sort()).toEqual([
      "AUCTION", "DANCE FLOOR", "ENTRANCE", "SCREEN", "STAGE",
    ]);
  });
});

describe("split render pins — the moved JSX still renders its copy", () => {
  it("composer renders step 1: shape cards + hall types + custom card", () => {
    // signedIn: true — the pre-guard behaviour (static render runs
    // no effects, so the picker's list fetch never fires here).
    const html = renderToString(
      React.createElement(NewEventForm, { venues, layouts, signedIn: true }),
    );
    // R2-2: the round card is the Grand Hall identity card (one
    // name), with the shape line as its footer.
    expect(html).toContain("The Grand Hall");
    expect(html).toContain(dict.shapeRound);
    // v2.23: the cinema shape is retired — no cinema card renders.
    expect(html).not.toContain(dict.layoutCinema);
    expect(html).toContain(dict.customVenueCard);
    expect(html).toContain("Charity Gala");
    expect(html).toContain(dict.createEvent);
  });
  it("StepShape renders round + hall types + custom (no cinema card)", () => {
    const html = renderToString(
      React.createElement(StepShape, { form: fakeForm(), layouts }),
    );
    expect(html).toContain("The Grand Hall");
    expect(html).not.toContain(dict.layoutCinema);
    expect(html).toContain(dict.customVenueCard);
    expect(html).toContain("Charity Gala");
  });
  it("StepDescribe renders photo + description + vision + draw button", () => {
    const html = renderToString(
      React.createElement(StepDescribe, { form: fakeForm() }),
    );
    expect(html).toContain(dict.customVenueName);
    expect(html).toContain(dict.customVenueDescLabel);
    expect(html).toContain(dict.visionTitle);
    expect(html).toContain(dict.drawMyHall);
  });
  it("StepReview renders the map, the assumption chips and the structured form", () => {
    const html = renderToString(
      React.createElement(StepReview, {
        form: fakeForm({
          parsed: {
            spec: {
              roundTables: 10,
              seatsPerRound: 10,
              longTables: 0,
              seatsPerLong: 12,
              vipTables: 1,
              danceFloor: true,
            },
            understood: {
              roundTables: true,
              seatsPerRound: true,
              longTables: true,
              seatsPerLong: true,
              vipTables: false,
              danceFloor: true,
              tableGroups: false,
              headTable: false,
              stagePosition: false,
              screen: false,
              auctionArea: false,
              entrancePosition: false,
              squareTables: false,
              seatsPerSquare: false,
              ovalTables: false,
              seatsPerOval: false,
            },
            unparsed: "",
            guestCount: null,
            contradictions: [],
            unsupported: [],
            capacityNote: null,
            stageMentioned: false,
          },
        }),
      }),
    );
    expect(html).toContain(dict.assumptionChipsTitle); // W2-09: chips replaced the read-only list
    expect(html).toContain(dict.looksRight);
    expect(html).toContain(dict.adjustMap);
    // v2.23 gap-close: the button is disabled with no map yet, and
    // the screen says why, next to the button.
    expect(html).toContain(dict.looksRightDrawFirst);
  });
  it("StepReview says why the looks-right button is disabled when the spec cannot be drawn", () => {
    const html = renderToString(
      React.createElement(StepReview, {
        form: fakeForm({ specError: true }),
      }),
    );
    expect(html).toContain(dict.looksRightFixFirst);
    expect(html).not.toContain(dict.looksRightDrawFirst);
  });
  // v2.24 (item 4 follow-up): the "stage stays at the far end" line
  // was true when the stage never moved. A stage on the left/right IS
  // drawn there now, so the line must not claim otherwise.
  const stageMentionedParsed = {
    spec: {
      roundTables: 8,
      seatsPerRound: 10,
      longTables: 2,
      seatsPerLong: 20,
      vipTables: 2,
      danceFloor: true,
      stagePosition: "left" as const,
      screen: true,
      auctionArea: true,
      entrancePosition: "right" as const,
    },
    understood: {
      roundTables: true,
      seatsPerRound: true,
      longTables: true,
      seatsPerLong: true,
      vipTables: false,
      danceFloor: true,
      tableGroups: false,
      headTable: false,
      stagePosition: true,
      screen: true,
      auctionArea: true,
      entrancePosition: true,
      squareTables: false,
      seatsPerSquare: false,
      ovalTables: false,
      seatsPerOval: false,
    },
    unparsed: "",
    guestCount: null,
    contradictions: [],
    unsupported: [],
    capacityNote: null,
    stageMentioned: true,
  };
  it("StepReview hides the stage-stays line when the stage moved left", () => {
    const html = renderToString(
      React.createElement(StepReview, {
        form: fakeForm({
          parsed: stageMentionedParsed,
          spec: { ...stageMentionedParsed.spec },
        }),
      }),
    );
    expect(html).not.toContain(dict.stageFixed);
  });
  it("StepReview keeps the stage-stays line when the stage did not move", () => {
    const html = renderToString(
      React.createElement(StepReview, {
        form: fakeForm({
          parsed: stageMentionedParsed,
          spec: { ...stageMentionedParsed.spec, stagePosition: undefined },
        }),
      }),
    );
    expect(html).toContain(dict.stageFixed);
  });
  it("StepLook renders the hall-type panel for a hall-type venue", () => {
    const gala = venues.find((v) => v.id === "gala-hall")!;
    const html = renderToString(
      React.createElement(StepLook, {
        form: fakeForm({ selected: gala, venueId: "gala-hall" }),
        layouts,
      }),
    );
    expect(html).toContain("Charity Gala");
    expect(html).toContain(dict.linkPrivateGuide);
  });
  it("VenuePhotoSection renders the place heading + add-photo button", () => {
    const html = renderToString(
      React.createElement(VenuePhotoSection, { form: fakeForm() }),
    );
    expect(html).toContain(dict.thePlace);
    expect(html).toContain(dict.addVenuePhoto);
  });
  it("EventDetails renders name, date, meals, link mode, dial, create", () => {
    const html = renderToString(
      React.createElement(EventDetails, { form: fakeForm() }),
    );
    expect(html).toContain(dict.eventName);
    expect(html).toContain(dict.mealOptions);
    expect(html).toContain(dict.linkModeTitle);
    expect(html).toContain(dict.dialTitle);
    expect(html).toContain(dict.createEvent);
    expect(html).toContain(dict.createNeedsDetails);
  });
  it("CreatedPanel renders the handover checklist with host link + recovery code", () => {
    const html = renderToString(
      React.createElement(CreatedPanel, {
        form: fakeForm({
          created: {
            eventId: "e1",
            eventName: "Gala Night",
            hostLink: "https://example.test/events/e1?host=secret",
            hostSecret: "secret",
            recoveryCode: "ABCD-1234",
            claimFailed: false,
          },
        }),
      }),
    );
    expect(html).toContain("Gala Night");
    expect(html).toContain(dict.handoverTitle);
    expect(html).toContain("https://example.test/events/e1?host=secret");
    expect(html).toContain("ABCD-1234");
    expect(html).toContain(dict.handoverStepDeputy);
    expect(html).toContain(dict.hostGateButton);
  });
  it("formFields render: understood row, stepper, select", () => {
    expect(
      renderToString(
        React.createElement(UnderstoodRow, {
          label: "Round tables",
          value: "10",
          understood: true,
          dict,
        }),
      ),
    ).toContain(dict.understood);
    const stepper = renderToString(
      React.createElement(StepperField, {
        label: "Round tables",
        value: 10,
        min: 0,
        max: 30,
        onChange: () => {},
      }),
    );
    expect(stepper).toContain("10");
    const select = renderToString(
      React.createElement(SelectField, {
        label: "Seats",
        value: 10,
        options: [6, 8, 10, 12],
        onChange: () => {},
      }),
    );
    expect(select).toContain("<option");
  });
});

describe("split shape — composer thin, hook owns state", () => {
  const root = path.resolve(__dirname, "../src/components");
  const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");
  it("composer is thin: no useState, no fetch, no router", () => {
    const src = read("NewEventForm.tsx");
    expect(src).not.toContain("useState");
    expect(src).not.toContain("fetch(");
    expect(src).not.toContain("useRouter");
    // Step 2 (integration round): the cap moved 120 -> 130 for the
    // `defaults` prop — a data prop resolved server-side by
    // /events/new and passed straight to the hook. The composer
    // still holds no state, no fetch and no router (the three
    // assertions above); only the prop threading costs lines.
    // Step 5 (integration round): the cap moved 130 -> 145 for the
    // demo card's two href props — the same prop threading, and
    // the card itself lives in its own file (DemoStartCard), so
    // the composer holds no section copy either.
    expect(src.split("\n").length).toBeLessThan(145);
  });
  it("hook owns the state and the creation POST", () => {
    // Row 5 slice 5G: the creation POST lives in the create-actions
    // factory the hook wires; the pin reads both, assertions same.
    const src =
      read("new-event/useNewEventForm.ts") +
      read("new-event/new-event-create-actions.ts");
    expect(src).toContain("useState");
    expect(src).toContain('fetch("/api/events"');
    expect(src).toContain("useLayoutEffect");
  });
  it("each section's copy lives in its own file", () => {
    expect(read("new-event/StepShape.tsx")).toContain("HallIdentityCard"); // R2-2 identity card
    expect(read("new-event/StepDescribe.tsx")).toContain("dict.drawMyHall");
    expect(read("new-event/StepReview.tsx")).toContain("dict.looksRight");
    expect(read("new-event/StepLook.tsx")).toContain("dict.backToShape");
    expect(read("new-event/EventDetails.tsx")).toContain("dict.createEvent");
    expect(read("new-event/CreatedPanel.tsx")).toContain("dict.handoverTitle");
    expect(read("new-event/VenuePhotoSection.tsx")).toContain("dict.venuePhotoHint");
    expect(read("new-event/DemoStartCard.tsx")).toContain("dict.demoSeeFirstTitle");
  });
  it("hook never reads next-themes (F-A follow-up): useTheme() in this hook returns the no-provider fallback (resolvedTheme undefined) on the first load in dark mode, so the date / meal inputs rendered dark-on-dark while the toggle read the real theme. Dark is read from the <html> class instead. Root cause, proven 2026-12-04 (see tests/theme-hydration.test.ts): SSR / hydration divergence — the server renders the fallback and hydration does not patch the mismatched attributes — NOT the two copies of the module in the bundle (a scratch splitChunks dedupe to one chunk left the symptom unchanged)", () => {
    // The isHtmlDark doc comment names the module — strip comments so
    // only real imports trip this pin (same pattern as design-tokens).
    const code = read("new-event/useNewEventForm.ts")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)\/\/.*$/gm, "$1");
    expect(code).not.toContain("next-themes");
    expect(code).toContain("isHtmlDark");
  });
});

// v2.24 (F-A follow-up) — dark mode is read from the <html> class,
// the ground truth globals.css keys on. Fake docs only: the vitest
// environment is node, so no real document exists here.
describe("isHtmlDark — dark mode from the <html> class", () => {
  const fakeDoc = (dark: boolean) =>
    ({
      documentElement: {
        classList: { contains: (c: string) => c === "dark" && dark },
      },
    }) as unknown as Document;
  it("false without the dark class, true with it", async () => {
    const { isHtmlDark } = await import(
      "@/components/new-event/useNewEventForm"
    );
    expect(isHtmlDark(fakeDoc(false))).toBe(false);
    expect(isHtmlDark(fakeDoc(true))).toBe(true);
  });
});
