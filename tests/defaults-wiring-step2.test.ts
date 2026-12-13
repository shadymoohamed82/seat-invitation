/**
 * Integration Step 2 — defaults wiring.
 *
 * - D2 sentinel (organizer-profiles.ts): NULL = "no default", [] =
 *   an explicit "no meals" default. An explicit [] round-trips
 *   through upsert; an omitted/null meals list stores as NULL and
 *   reads back as NULL; a legacy NULL row reads as NULL; a no-op
 *   profile save never flips "no default" into "explicit no meals"
 *   (profileMealsDraft / profileMealsSave).
 * - Client pre-fill (newEventDerived.resolveCreationDefaults):
 *   signed-in with defaults -> form initial state pre-filled and
 *   editable per event; anonymous / no defaults -> today's
 *   behaviour byte-identical; unknown/retired hall id -> no default.
 * - Precedence (pure): defaults survive a later preset tap
 *   (defaults > preset); a template fill applied after defaults
 *   replaces every defaulted field (template > defaults); a host
 *   hand-edit after the defaults land survives a later preset tap.
 * - Server fallback (POST /api/events, W6): fills omitted meals +
 *   door mode for saveToAccount creates only; explicit body fields
 *   win; anonymous and saveToAccount:false get no fallback.
 *   venueId is deliberately NOT filled server-side: in this API an
 *   omitted venueId IS the no-hall signal, so filling it would
 *   silently re-add the default hall to an explicit no-hall create
 *   (pinned by the "no-hall survives" test below).
 * - Duplicate never consults defaults: the source event's settings
 *   are the explicit copy.
 *
 * Teardown deletes scratch events by exact ID (never a time
 * cutoff). No test data touches the live DB (temp DB via setup.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  getOrganizerProfile,
  mealsEditAssertsDefault,
  profileMealsDraft,
  profileMealsSave,
  upsertOrganizerProfile,
} from "@/features/organizer";

import { createEvent, deleteEvent, getEvent } from "@/features/events";
import { duplicateEvent } from "@/features/events";
import { ensureVenues, getVenue, listBuiltInVenues } from "@/features/seating";
import { LAYOUTS } from "@/features/seating";
import { POST as createRoute } from "@/app/api/events/route";
import {
  applyEventTypePreset,
  DEFAULT_MEALS,
  resolveCreationDefaults,
  type OrganizerEventDefaults,
} from "@/lib/shared/new-event-presets";
import { templateSnapshotFill } from "@/lib/shared/new-event-derived";
import type { TemplateSnapshot } from "@/features/templates";
import type { Venue } from "@/lib/types";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";
let uniqCounter = 0;
function uniq(prefix: string): string {
  return `${prefix}-${Date.now()}-${++uniqCounter}@example.com`;
}
function futureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString();
}

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

interface SessionCreds {
  accountId: string;
  token: string;
  csrfToken: string;
}

async function makeAccountSession(email: string): Promise<SessionCreds> {
  const { account } = await createAccount(email, PASSWORD);
  const { token, csrfToken } = await createSession(account.id, "step2 device");
  return { accountId: account.id, token, csrfToken };
}

function postCreate(
  body: Record<string, unknown>,
  session?: SessionCreds,
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-forwarded-for": nextIp(),
  };
  if (session) {
    headers.Cookie = `si_session=${session.token}; si_csrf=${session.csrfToken}`;
    headers["x-csrf-token"] = session.csrfToken;
  }
  return createRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function venues(): Promise<Venue[]> {
  await ensureVenues();
  return listBuiltInVenues();
}

const FISH_DEFAULTS: OrganizerEventDefaults = {
  defaultVenueId: "garden-terrace",
  defaultMealOptions: ["Fish dish"],
  defaultMealOptionsAr: ["طبق سمك"],
  defaultDoorMode: "name-list",
};

describe("D2 sentinel — upsert + read", () => {
  it("an explicit [] stores distinctly and reads back as [] (explicit no meals)", async () => {
    const { account } = await createAccount(uniq("s2-explicit-empty"), PASSWORD);
    const { profile } = await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultMealOptions: [],
      defaultMealOptionsAr: [],
    });
    expect(profile.defaultMealOptions).toEqual([]);
    expect(profile.defaultMealOptionsAr).toEqual([]);
    // The stored value is the JSON text "[]", not NULL.
    const raw = await (await getDb())
      .prepare(
        `SELECT default_meal_options_json AS en, default_meal_options_ar_json AS ar FROM organizer_profiles WHERE account_id = ?`,
      )
      .get(account.id) as { en: string | null; ar: string | null };
    expect(raw.en).toBe("[]");
    expect(raw.ar).toBe("[]");
    expect((await getOrganizerProfile(account.id))?.defaultMealOptions).toEqual([]);
  });

  it("an omitted / null meals list stores as NULL and reads back as null (no default)", async () => {
    const { account } = await createAccount(uniq("s2-no-default"), PASSWORD);
    const { profile } = await upsertOrganizerProfile(account.id, {
      displayName: "Org",
    });
    expect(profile.defaultMealOptions).toBeNull();
    expect(profile.defaultMealOptionsAr).toBeNull();
    const raw = await (await getDb())
      .prepare(
        `SELECT default_meal_options_json AS en FROM organizer_profiles WHERE account_id = ?`,
      )
      .get(account.id) as { en: string | null };
    expect(raw.en).toBeNull();
    // A second PUT that omits meals clears a previous explicit []
    // back to no-default (PUT replaces the whole profile).
    await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultMealOptions: [],
    });
    expect((await getOrganizerProfile(account.id))?.defaultMealOptions).toEqual([]);
    await upsertOrganizerProfile(account.id, { displayName: "Org" });
    expect((await getOrganizerProfile(account.id))?.defaultMealOptions).toBeNull();
  });

  it("a legacy NULL row reads as null, and a non-empty list still round-trips", async () => {
    const { account } = await createAccount(uniq("s2-legacy"), PASSWORD);
    await (await getDb())
      .prepare(
        `INSERT INTO organizer_profiles (account_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)`,
      )
      .run(account.id, "Legacy Org", new Date().toISOString(), new Date().toISOString());
    const legacy = await getOrganizerProfile(account.id);
    expect(legacy?.defaultMealOptions).toBeNull();
    expect(legacy?.defaultMealOptionsAr).toBeNull();
    const { profile } = await upsertOrganizerProfile(account.id, {
      displayName: "Legacy Org",
      defaultMealOptions: ["Meat dish", "Vegetarian dish"],
      defaultMealOptionsAr: ["طبق لحم", "طبق نباتي"],
    });
    expect(profile.defaultMealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(profile.defaultMealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
  });
});

describe("D2 sentinel — editor load/save mapping", () => {
  it("no default loads as one blank row; a no-op save writes NULL back", () => {
    const draft = profileMealsDraft(null);
    expect(draft).toEqual({ rows: [{ en: "", ar: "" }], hasDefault: false });
    // The no-op save: the untouched blank row must NOT become an
    // explicit empty list.
    expect(profileMealsSave(draft.rows, draft.hasDefault)).toEqual({
      defaultMealOptions: null,
      defaultMealOptionsAr: null,
    });
  });

  it("an explicit [] loads as zero rows; a no-op save writes [] back", async () => {
    const { account } = await createAccount(uniq("s2-draft-empty"), PASSWORD);
    await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultMealOptions: [],
      defaultMealOptionsAr: [],
    });
    const profile = (await getOrganizerProfile(account.id))!;
    const draft = profileMealsDraft(profile);
    expect(draft).toEqual({ rows: [], hasDefault: true });
    expect(profileMealsSave(draft.rows, draft.hasDefault)).toEqual({
      defaultMealOptions: [],
      defaultMealOptionsAr: [],
    });
  });

  it("a saved list loads as one row per meal and saves back unchanged", async () => {
    const { account } = await createAccount(uniq("s2-draft-list"), PASSWORD);
    await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
    });
    const profile = (await getOrganizerProfile(account.id))!;
    const draft = profileMealsDraft(profile);
    expect(draft).toEqual({
      rows: [{ en: "Fish dish", ar: "طبق سمك" }],
      hasDefault: true,
    });
    expect(profileMealsSave(draft.rows, draft.hasDefault)).toEqual({
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
    });
    // Blank rows are dropped on save; a list blanked entirely
    // becomes an explicit [] (the host touched the list).
    expect(
      profileMealsSave([{ en: "  ", ar: "" }], true),
    ).toEqual({ defaultMealOptions: [], defaultMealOptionsAr: [] });
  });
});

describe("D2 gap fix — a mere keystroke never asserts a default", () => {
  it("type-then-erase leaves blank rows, which assert nothing — the save stays NULL", () => {
    // The no-default profile loads as one blank row; the host types
    // a meal, then erases it. Both states are blank rows only.
    expect(mealsEditAssertsDefault([{ en: "", ar: "" }])).toBe(false);
    expect(mealsEditAssertsDefault([{ en: "Meat", ar: "" }])).toBe(true);
    expect(mealsEditAssertsDefault([{ en: "", ar: "" }])).toBe(false);
    expect(mealsEditAssertsDefault([{ en: "  ", ar: " " }])).toBe(false);
    expect(mealsEditAssertsDefault([{ en: "", ar: "" }, { en: "", ar: "" }])).toBe(false);
    // The full round-trip: type-then-erase + save writes NULL back.
    const draft = profileMealsDraft(null);
    const hasDefault = draft.hasDefault || mealsEditAssertsDefault([{ en: "", ar: "" }]);
    expect(profileMealsSave([{ en: "", ar: "" }], hasDefault)).toEqual({
      defaultMealOptions: null,
      defaultMealOptionsAr: null,
    });
  });

  it("a real meal asserts a default; removing the last row asserts explicit no-meals", () => {
    expect(mealsEditAssertsDefault([{ en: "Fish dish", ar: "طبق سمك" }])).toBe(true);
    expect(mealsEditAssertsDefault([{ en: "", ar: "طبق سمك" }])).toBe(true);
    expect(mealsEditAssertsDefault([])).toBe(true);
    // And the save mapping honours it: zero rows + asserted = [].
    expect(profileMealsSave([], true)).toEqual({
      defaultMealOptions: [],
      defaultMealOptionsAr: [],
    });
  });
});

describe("resolveCreationDefaults — client pre-fill", () => {
  it("no defaults (null / undefined / all-null) is today's behaviour byte-identical", async () => {
    const list = await venues();
    for (const defaults of [null, undefined, {
      defaultVenueId: null,
      defaultMealOptions: null,
      defaultMealOptionsAr: null,
      defaultDoorMode: null,
    } satisfies OrganizerEventDefaults]) {
      const resolved = resolveCreationDefaults(list, defaults);
      expect(resolved.venueId).toBe("grand-hall");
      expect(resolved.meals).toEqual(DEFAULT_MEALS);
      expect(resolved.doorMode).toBe("qr");
      expect(resolved.eventType).toBe("annual-dinner");
      expect(resolved.touched).toEqual([]);
      expect(resolved.photo).toBe(
        list.find((v) => v.id === "grand-hall")?.photo ?? null,
      );
    }
  });

  it("full defaults pre-fill hall + meals + door, and rename the label custom", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, FISH_DEFAULTS);
    expect(resolved.venueId).toBe("garden-terrace");
    expect(resolved.meals).toEqual([{ en: "Fish dish", ar: "طبق سمك" }]);
    expect(resolved.doorMode).toBe("name-list");
    expect(resolved.eventType).toBe("custom");
    expect(resolved.touched).toEqual(["hall", "meals", "doorMode"]);
    expect(resolved.photo).toBe(
      list.find((v) => v.id === "garden-terrace")?.photo ?? null,
    );
  });

  it("defaults matching the annual-dinner preset keep the annual-dinner label", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, {
      defaultVenueId: "grand-hall",
      defaultMealOptions: ["Meat dish", "Vegetarian dish"],
      defaultMealOptionsAr: ["طبق لحم", "طبق نباتي"],
      defaultDoorMode: "qr",
    });
    expect(resolved.eventType).toBe("annual-dinner");
    expect(resolved.touched).toEqual(["hall", "meals", "doorMode"]);
  });

  it("a venue-only default keeps the annual-dinner label (any hall satisfies hall:true)", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, {
      defaultVenueId: "garden-terrace",
      defaultMealOptions: null,
      defaultMealOptionsAr: null,
      defaultDoorMode: null,
    });
    expect(resolved.venueId).toBe("garden-terrace");
    expect(resolved.eventType).toBe("annual-dinner");
    expect(resolved.touched).toEqual(["hall"]);
  });

  it("an explicit [] meals default pre-fills zero meals and renames the label custom", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, {
      defaultVenueId: null,
      defaultMealOptions: [],
      defaultMealOptionsAr: [],
      defaultDoorMode: null,
    });
    expect(resolved.meals).toEqual([]);
    expect(resolved.eventType).toBe("custom");
    expect(resolved.touched).toEqual(["meals"]);
  });

  it("an unknown or retired hall id reads as no default", async () => {
    const list = await venues();
    for (const id of ["no-such-hall", "summit-hall", "theatre-hall"]) {
      const resolved = resolveCreationDefaults(list, {
        defaultVenueId: id,
        defaultMealOptions: null,
        defaultMealOptionsAr: null,
        defaultDoorMode: null,
      });
      expect(resolved.venueId).toBe("grand-hall");
      expect(resolved.touched).toEqual([]);
      expect(resolved.eventType).toBe("annual-dinner");
    }
  });

  it("a door-only divergence renames the label custom", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, {
      defaultVenueId: null,
      defaultMealOptions: null,
      defaultMealOptionsAr: null,
      defaultDoorMode: "name-list",
    });
    expect(resolved.doorMode).toBe("name-list");
    expect(resolved.eventType).toBe("custom");
    expect(resolved.touched).toEqual(["doorMode"]);
  });
});

describe("precedence — defaults vs preset vs template vs hand edit", () => {
  it("defaults survive a later preset tap (defaults > preset)", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, FISH_DEFAULTS);
    const touched = new Set(resolved.touched);
    // Tapping Wedding (hall, 2 meals, one link, QR — Shady
    // Slice 2) must NOT overwrite any defaulted field.
    const next = applyEventTypePreset(
      "wedding",
      touched,
      {
        noHall: false,
        meals: resolved.meals,
        linkMode: "private",
        pickMode: "instant",
        doorMode: resolved.doorMode,
      },
    );
    expect(next.noHall).toBe(false);
    expect(next.meals).toEqual([{ en: "Fish dish", ar: "طبق سمك" }]);
    expect(next.doorMode).toBe("name-list");
    // Untouched fields DO take the preset: linkMode was never
    // defaulted, so Wedding's one link for all guests applies.
    expect(next.linkMode).toBe("general");
  });

  it("a template fill applied after defaults replaces every defaulted field (template > defaults)", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, FISH_DEFAULTS);
    const grandHall = (await getVenue("grand-hall"))!;
    const snapshot: TemplateSnapshot = {
      hall: {
        venueId: "grand-hall",
        venueName: grandHall.name,
        isCustom: false,
        hallType: null,
        layout: LAYOUTS["round"],
        theme: grandHall.theme,
        features: null,
        photo: grandHall.photo,
      },
      mealOptions: ["Meat dish", "Vegetarian dish"],
      mealOptionsAr: ["طبق لحم", "طبق نباتي"],
      linkMode: "private",
      generalOpen: true,
      seatCap: null,
      pickMode: "instant",
      autoApproveClean: false,
      inviteText: null,
      customQuestions: [],
      themeOverride: null,
      approvalExpectation: null,
      doorMode: "qr",
    };
    const fill = templateSnapshotFill(snapshot);
    // applyTemplate writes the fill unconditionally (Step 1) — the
    // fill must therefore carry a value for every field the
    // defaults set, or a default would survive the template.
    expect(fill.meals).toEqual(DEFAULT_MEALS);
    expect(fill.doorMode).toBe("qr");
    expect(fill.hall).not.toBeNull();
    expect(fill.hall?.kind).toBe("builtin");
    if (fill.hall?.kind === "builtin") {
      expect(fill.hall.venueId).toBe("grand-hall");
    }
    // The defaulted values are gone once the fill lands.
    expect(fill.meals).not.toEqual(resolved.meals);
    expect(fill.doorMode).not.toBe(resolved.doorMode);
  });

  it("a host hand-edit after the defaults land survives a later preset tap", async () => {
    const list = await venues();
    const resolved = resolveCreationDefaults(list, FISH_DEFAULTS);
    // The host re-types the menu by hand (still touched — the
    // touched setters mark it, and the initial touched set already
    // holds it from the defaults).
    const touched = new Set(resolved.touched);
    const handMeals = [{ en: "Steak dish", ar: "طبق ستيك" }];
    const next = applyEventTypePreset(
      "standing-reception",
      touched,
      {
        noHall: false,
        meals: handMeals,
        linkMode: "private",
        pickMode: "instant",
        doorMode: resolved.doorMode,
      },
    );
    expect(next.meals).toEqual(handMeals);
    expect(next.doorMode).toBe("name-list");
    expect(next.noHall).toBe(false);
  });
});

describe("W6 server fallback — POST /api/events", () => {
  it("saveToAccount + omitted meals/door fills them from defaults; omitted venueId stays no-hall", async () => {
    const me = await makeAccountSession(uniq("s2-w6-fill"));
    await upsertOrganizerProfile(me.accountId, {
      displayName: "Org",
      defaultVenueId: "garden-terrace",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
      defaultDoorMode: "name-list",
    });
    const res = await postCreate(
      { name: "Fallback Dinner", date: futureDate(), saveToAccount: true },
      me,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string }; claimed: boolean };
    expect(body.claimed).toBe(true);
    const stored = (await getEvent(body.event.id))!;
    expect(stored.mealOptions).toEqual(["Fish dish"]);
    expect(stored.mealOptionsAr).toEqual(["طبق سمك"]);
    expect(stored.doorMode).toBe("name-list");
    // The omitted venueId is the no-hall signal — the server must
    // NOT fill the default hall over it (W6 venue deviation).
    expect(stored.venueId).toBeNull();
    await deleteEvent(body.event.id);
  });

  it("explicit body fields win over defaults", async () => {
    const me = await makeAccountSession(uniq("s2-w6-explicit"));
    await upsertOrganizerProfile(me.accountId, {
      displayName: "Org",
      defaultVenueId: "garden-terrace",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
      defaultDoorMode: "name-list",
    });
    const seedEvent = await makeEvent();
    const venue = seedEvent.venueId;
    const res = await postCreate(
      {
        name: "Explicit Dinner",
        date: futureDate(),
        venueId: venue,
        mealOptions: ["Meat dish"],
        mealOptionsAr: ["طبق لحم"],
        doorMode: "qr",
        saveToAccount: true,
      },
      me,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string } };
    const stored = (await getEvent(body.event.id))!;
    expect(stored.venueId).toBe(venue);
    expect(stored.mealOptions).toEqual(["Meat dish"]);
    expect(stored.mealOptionsAr).toEqual(["طبق لحم"]);
    expect(stored.doorMode).toBe("qr");
    await deleteEvent(body.event.id);
    await deleteEvent(seedEvent.id);
  });

  it("an explicit [] meals body is never overwritten by a profile default", async () => {
    const me = await makeAccountSession(uniq("s2-w6-empty"));
    await upsertOrganizerProfile(me.accountId, {
      displayName: "Org",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
    });
    const res = await postCreate(
      {
        name: "No Meals Dinner",
        date: futureDate(),
        venueId: "grand-hall",
        mealOptions: [],
        saveToAccount: true,
      },
      me,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string } };
    const stored = (await getEvent(body.event.id))!;
    expect(stored.mealOptions).toEqual([]);
    await deleteEvent(body.event.id);
  });

  it("a profile explicit [] fills zero meals for a saveToAccount create", async () => {
    const me = await makeAccountSession(uniq("s2-w6-sentinel"));
    await upsertOrganizerProfile(me.accountId, {
      displayName: "Org",
      defaultMealOptions: [],
      defaultMealOptionsAr: [],
    });
    const res = await postCreate(
      { name: "Sentinel Dinner", date: futureDate(), venueId: "grand-hall", saveToAccount: true },
      me,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string } };
    const stored = (await getEvent(body.event.id))!;
    expect(stored.mealOptions).toEqual([]);
    await deleteEvent(body.event.id);
  });

  it("anonymous creates get no fallback (today's behaviour exactly)", async () => {
    const res = await postCreate({
      name: "Anon Dinner",
      date: futureDate(),
      venueId: "grand-hall",
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string }; claimed: boolean };
    expect(body.claimed).toBe(false);
    const stored = (await getEvent(body.event.id))!;
    expect(stored.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(stored.doorMode).toBe("qr");
    await deleteEvent(body.event.id);
  });

  it("signed-in without saveToAccount gets no fallback", async () => {
    const me = await makeAccountSession(uniq("s2-w6-nosave"));
    await upsertOrganizerProfile(me.accountId, {
      displayName: "Org",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
      defaultDoorMode: "name-list",
    });
    const res = await postCreate(
      { name: "No Save Dinner", date: futureDate(), venueId: "grand-hall" },
      me,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string }; claimed: boolean };
    expect(body.claimed).toBe(false);
    const stored = (await getEvent(body.event.id))!;
    expect(stored.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(stored.doorMode).toBe("qr");
    await deleteEvent(body.event.id);
  });

  it("saveToAccount with no profile at all falls back to built-ins", async () => {
    const me = await makeAccountSession(uniq("s2-w6-noprofile"));
    const res = await postCreate(
      { name: "No Profile Dinner", date: futureDate(), venueId: "grand-hall", saveToAccount: true },
      me,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string }; claimed: boolean };
    expect(body.claimed).toBe(true);
    const stored = (await getEvent(body.event.id))!;
    expect(stored.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(stored.doorMode).toBe("qr");
    await deleteEvent(body.event.id);
  });
});

describe("Duplicate never consults defaults", () => {
  it("a duplicate takes the source event's settings, not the organizer's defaults", async () => {
    const me = await makeAccountSession(uniq("s2-dup"));
    await upsertOrganizerProfile(me.accountId, {
      displayName: "Org",
      defaultVenueId: "garden-terrace",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
      defaultDoorMode: "name-list",
    });
    const source = await createEvent({
      name: "Source Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Steak dish"],
      mealOptionsAr: ["طبق ستيك"],
      doorMode: "qr",
    });
    const { event } = await duplicateEvent(source.id, {
      name: "Copy Dinner",
      date: "2028-03-12T19:00:00",
    });
    expect(event.venueId).toBe("grand-hall");
    expect(event.mealOptions).toEqual(["Steak dish"]);
    expect(event.mealOptionsAr).toEqual(["طبق ستيك"]);
    expect(event.doorMode).toBe("qr");
    await deleteEvent(source.id);
    await deleteEvent(event.id);
  });
});
