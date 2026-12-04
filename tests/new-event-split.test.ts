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
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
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
  buildCreateBody,
  defaultPhoto,
  defaultVenueId,
  orderedVenues,
  stepEyebrowFor,
  stepTitleFor,
  themeLineFor,
  validateInputs,
} from "@/components/new-event/newEventDerived";
import { getDict } from "@/lib/i18n";
import { DEFAULT_VENUES } from "@/lib/venues";
import { layoutTablesForVenue } from "@/lib/events";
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
    cinemaDefault: venues.find((v) => v.id === "summit-hall"),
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
    expect(orderedVenues(venues).map((v) => v.id).slice(0, 4)).toEqual([
      "grand-hall",
      "metropolitan-ballroom",
      "garden-terrace",
      "summit-hall",
    ]);
  });
  it("theme lines follow the venue", () => {
    const byId = (id: string) => venues.find((v) => v.id === id)!;
    expect(themeLineFor(byId("metropolitan-ballroom"), dict)).toBe(dict.themeLineBlackGold);
    expect(themeLineFor(byId("garden-terrace"), dict)).toBe(dict.themeLineGarden);
    expect(themeLineFor(byId("summit-hall"), dict)).toBe(dict.themeLineCinema);
    expect(themeLineFor(byId("grand-hall"), dict)).toBe(dict.themeLineGrand);
  });
  it("validation fails in order: name, date, past date, meals, custom hall", () => {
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
    expect(validateInputs({ ...base, meals: [{ en: " ", ar: "" }] }, dict)?.title).toBe(dict.errorTitle);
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
});

describe("split render pins — the moved JSX still renders its copy", () => {
  it("composer renders step 1: shape cards + hall types + custom card", () => {
    const html = renderToString(
      React.createElement(NewEventForm, { venues, layouts }),
    );
    expect(html).toContain(dict.layoutRound);
    expect(html).toContain(dict.layoutCinema);
    expect(html).toContain(dict.customVenueCard);
    expect(html).toContain("Charity Gala");
    expect(html).toContain(dict.createEvent);
  });
  it("StepShape renders the three shapes", () => {
    const html = renderToString(
      React.createElement(StepShape, { form: fakeForm(), layouts }),
    );
    expect(html).toContain(dict.layoutRound);
    expect(html).toContain(dict.layoutCinema);
    expect(html).toContain(dict.customVenueCard);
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
  it("StepReview renders the map, the understood list and the structured form", () => {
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
            },
            unparsed: "",
            guestCount: null,
            contradictions: [],
            unsupported: [],
            capacityNote: null,
            stageMentioned: false,
            suggestCinema: false,
          },
        }),
      }),
    );
    expect(html).toContain(dict.understoodTitle);
    expect(html).toContain(dict.looksRight);
    expect(html).toContain(dict.adjustMap);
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
    expect(src.split("\n").length).toBeLessThan(120);
  });
  it("hook owns the state and the creation POST", () => {
    const src = read("new-event/useNewEventForm.ts");
    expect(src).toContain("useState");
    expect(src).toContain('fetch("/api/events"');
    expect(src).toContain("useLayoutEffect");
  });
  it("each section's copy lives in its own file", () => {
    expect(read("new-event/StepShape.tsx")).toContain("dict.layoutRound");
    expect(read("new-event/StepDescribe.tsx")).toContain("dict.drawMyHall");
    expect(read("new-event/StepReview.tsx")).toContain("dict.looksRight");
    expect(read("new-event/StepLook.tsx")).toContain("dict.themeCinemaFixed");
    expect(read("new-event/EventDetails.tsx")).toContain("dict.createEvent");
    expect(read("new-event/CreatedPanel.tsx")).toContain("dict.handoverTitle");
    expect(read("new-event/VenuePhotoSection.tsx")).toContain("dict.venuePhotoHint");
  });
});
