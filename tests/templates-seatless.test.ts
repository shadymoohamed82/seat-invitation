/**
 * Phase 3, M6 — templates + duplicate, seatless.
 *
 * Proved without a browser (same pattern as tests/templates.test.ts
 * and tests/dashboard-seatless.test.ts):
 * - Saving a template from a no-hall event WORKS (before M6 it was
 *   refused with "This event has no hall to save."): the snapshot
 *   carries hall: null and mealOptions may be [].
 * - Applying a hall-less template passes venueId: null through and
 *   produces a no-hall event; applying an OLD hall template still
 *   produces the same hall event, unchanged.
 * - A tampered snapshot fails loudly — no event is created — whether
 *   the tamper is in the hall or in the meals.
 * - Duplicate needs no code change (venueId already flows through):
 *   a hall-less duplicate stays hall-less, a seated duplicate is
 *   unchanged. Both are pinned by test here.
 * - The picker rows render "No hall · no seats" for hall-less
 *   templates (EN + AR), and the create-form fill maps a hall-less
 *   snapshot to hall: null, so POST /api/events sends neither
 *   venueId nor customVenue.
 * - Step 6 (integration round, D5 — the real fix): a hall WITH
 *   seating turned off (a general-admission event) now SAVES — the
 *   snapshot keeps the venue's design layout plus a
 *   `seatingOff: true` marker, and applying it creates the new
 *   event with that hall and zero tables. The old refusal ("no
 *   seats to save") is gone.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";

// The app's .tsx files compile JSX to React.createElement with no
// React import (Next's compiler provides it at build time); under
// vitest the global has to be provided here, before rendering.
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
import {
  createEvent,
  getEvent,
} from "@/features/events";
import {
  listTablesWithSeats,
  setEventSeating,
} from "@/features/seating";
import { listGuests, saveGuests } from "@/features/guests";
import { getDict } from "@/lib/i18n";
import {
  createTemplateFromEvent,
  getTemplate,
  templateSummary,
  type TemplateSnapshot,
  type TemplateSummary,
} from "@/features/templates";
import { templateHallLine } from "@/lib/shared/template-display";
import { duplicateEvent } from "@/features/events";
import {
  buildCreateBody,
  templateSnapshotFill,
  type TemplateFormFill,
} from "@/lib/shared/new-event-derived";
import { TemplatePickerRow } from "@/components/TemplatePickerRow";
import { POST as createTemplatePost } from "@/app/api/templates/route";
import { POST as createEventPost } from "@/app/api/events/route";
import { provisionHostSecret } from "@/lib/host-auth";

await useTempDb();

const FUTURE = "2028-03-12T19:00:00";
const en = getDict("en");
const ar = getDict("ar");

const THEME = {
  bg: "#FAF6EF",
  surface: "#FFFDF8",
  ink: "#3B2A1E",
  muted: "#6B543F",
  gold: "#C9A227",
  goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};

/** A no-hall event, straight through the service (no HTTP). */
async function makeHallLessEvent(
  name: string,
  opts?: { mealOptions?: string[]; mealOptionsAr?: string[]; linkMode?: "private" | "general"; doorMode?: "qr" | "name-list" },
) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: null,
    mealOptions: opts?.mealOptions ?? [],
    mealOptionsAr: opts?.mealOptionsAr ?? [],
    linkMode: opts?.linkMode ?? "general",
    doorMode: opts?.doorMode ?? "name-list",
  });
}

async function makeSeatedEvent(name: string) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    mealOptions: ["Meat dish", "Vegetarian dish"],
    mealOptionsAr: ["طبق لحم", "طبق نباتي"],
  });
}

async function countEvents() {
  const db = await getDb();
  return row<{ n: number }>(await db.prepare(`SELECT COUNT(*) AS n FROM events`).get())!.n;
}

/**
 * Step 6 (E P8): the KEPT apply path — the server apply route and
 * lib applyTemplate are deleted, so an apply in tests goes the way
 * the UI goes: fill the snapshot, build the create body exactly as
 * useNewEventForm.create() does, POST /api/events. Returns the
 * created event row plus the host secret the route returns once.
 */
async function applyViaFill(
  fill: TemplateFormFill,
  name: string,
  date: string = FUTURE,
): Promise<{ event: NonNullable<Awaited<ReturnType<typeof getEvent>>>; hostSecret: string }> {
  const hall = fill.hall;
  const body = buildCreateBody(
    {
      name,
      date,
      linkMode: fill.linkMode,
      pickMode: fill.pickMode,
      doorMode: fill.doorMode,
      meals: fill.meals,
      inviteText: fill.inviteText,
      customActive: hall?.kind === "custom",
      customVenueName: hall?.kind === "custom" ? hall.venueName : "",
      customSeats: hall ? hall.layout.reduce((n, t) => n + t.seats, 0) : 0,
      customLayout: hall?.kind === "custom" ? hall.layout : null,
      customPhoto: hall?.kind === "custom" ? hall.photo : null,
      customTheme: hall?.theme ?? THEME,
      customFeatures: fill.carried.customFeatures,
      seatCap: fill.carried.seatCap,
      generalOpen: fill.carried.generalOpen,
      autoApproveClean: fill.carried.autoApproveClean,
      approvalExpectation: fill.carried.approvalExpectation,
      customQuestions: fill.carried.customQuestions,
      themeOverride: fill.carried.themeOverride,
      seatingOff: fill.carried.seatingOff,
      venueId: hall?.kind === "builtin" ? hall.venueId : "grand-hall",
      signedIn: false,
      saveToAccount: false,
      lang: "en",
      noHall: hall === null,
      eventType: fill.eventType,
    },
    en,
  );
  const res = await createEventPost(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as {
    event: { id: string };
    hostSecret: string;
  };
  const event = await getEvent(data.event.id);
  expect(event).toBeTruthy();
  return { event: event!, hostSecret: data.hostSecret };
}

describe("createTemplateFromEvent — hall-less events", () => {
  it("saves a no-hall, no-meal event: snapshot hall is null, meals are []", async () => {
    const source = await makeHallLessEvent(`Hall-less ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Standing reception", null);
    expect(t.snapshot.hall).toBeNull();
    expect(t.snapshot.mealOptions).toEqual([]);
    expect(t.snapshot.mealOptionsAr).toEqual([]);
    expect(t.snapshot.linkMode).toBe("general");
    expect(t.snapshot.doorMode).toBe("name-list");
    const summary = templateSummary(t);
    expect(summary.venueName).toBeNull();
    expect(summary.tables).toBe(0);
    expect(summary.seats).toBe(0);
    expect(summary.meals).toEqual([]);
  });

  it("saves a no-hall event WITH meals: the meals carry, the hall stays null", async () => {
    const source = await makeHallLessEvent(`Hall-less meals ${Date.now()}`, {
      mealOptions: ["Meat dish", "Vegetarian dish"],
      mealOptionsAr: ["طبق لحم", "طبق نباتي"],
    });
    const t = await createTemplateFromEvent(source.id, "Wedding — no hall", null);
    expect(t.snapshot.hall).toBeNull();
    expect(t.snapshot.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(t.snapshot.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
    expect(templateSummary(t).venueName).toBeNull();
  });

  it("a hall WITH seating turned off saves — venue design layout + seatingOff marker (Step 6, D5)", async () => {
    const source = await makeSeatedEvent(`General admission ${Date.now()}`);
    await setEventSeating(source.id, false, "host");
    expect((await getEvent(source.id))!.venueId).toBe("grand-hall");
    expect(await listTablesWithSeats(source.id)).toEqual([]);
    const t = await createTemplateFromEvent(source.id, "General admission", null);
    expect(t.snapshot.hall).not.toBeNull();
    expect(t.snapshot.hall!.seatingOff).toBe(true);
    // The layout is the VENUE's design layout (the hall as
    // designed — turning seating back on rebuilds exactly this),
    // not an empty layout: a saved hall stays drawable.
    expect(t.snapshot.hall!.layout.length).toBe(10);
    expect(t.snapshot.hall!.layout.reduce((n, tb) => n + tb.seats, 0)).toBe(120);
    expect(templateSummary(t).seatingOff).toBe(true);
  });
});

describe("kept apply path (fill + POST /api/events) — hall-less round trip", () => {
  it("a hall-less template produces a no-hall event, settings carried, nothing else", async () => {
    const source = await makeHallLessEvent(`Apply hall-less ${Date.now()}`, {
      mealOptions: ["Meat dish"],
      mealOptionsAr: ["طبق لحم"],
    });
    const t = await createTemplateFromEvent(source.id, "Hall-less", null);
    const { event, hostSecret } = await applyViaFill(
      templateSnapshotFill(t.snapshot),
      "Standing Reception 2028",
    );
    expect(event.id).not.toBe(source.id);
    expect(event.name).toBe("Standing Reception 2028");
    expect(event.venueId).toBeNull();
    expect(await listTablesWithSeats(event.id)).toEqual([]);
    expect(event.mealOptions).toEqual(["Meat dish"]);
    expect(event.mealOptionsAr).toEqual(["طبق لحم"]);
    expect(event.linkMode).toBe("general");
    expect(event.doorMode).toBe("name-list");
    expect(await listGuests(event.id)).toEqual([]);
    expect(hostSecret).toBeTruthy();
  });

  it("an OLD hall template still applies unchanged — hall event, same twin", async () => {
    const source = await makeSeatedEvent(`Old hall ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Old hall", null);
    expect(t.snapshot.hall).not.toBeNull();
    const { event } = await applyViaFill(templateSnapshotFill(t.snapshot), "Old hall copy");
    expect(event.venueId).toBe("grand-hall");
    const tables = await listTablesWithSeats(event.id);
    expect(tables.length).toBe(10);
    expect(tables.reduce((n, tb) => n + tb.seats.length, 0)).toBe(120);
    expect(event.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
  });

  it("a tampered hall-less snapshot fails loudly — no event is created", async () => {
    const source = await makeHallLessEvent(`Tamper ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Tamper", null);
    const db = await getDb();
    const before = await countEvents();
    // Tamper 1: a hall object with zero tables (fails the snapshot schema).
    await db
      .prepare(`UPDATE event_templates SET snapshot_json = ? WHERE id = ?`)
      .run(
        JSON.stringify({
          ...t.snapshot,
          hall: { venueId: "grand-hall", venueName: "The Grand Hall", isCustom: false, hallType: "gala", layout: [], theme: THEME, features: null, photo: null },
        }),
        t.id,
      );
    // The kept path refuses a corrupt snapshot at READ time
    // (mapTemplate validates on every read) — before any fill, and
    // with no event created.
    await expect(getTemplate(t.id)).rejects.toThrow("damaged");
    // Tamper 2: nine meal options (over the 8 cap).
    await db
      .prepare(`UPDATE event_templates SET snapshot_json = ? WHERE id = ?`)
      .run(
        JSON.stringify({
          ...t.snapshot,
          mealOptions: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
        }),
        t.id,
      );
    await expect(getTemplate(t.id)).rejects.toThrow("damaged");
    // Tamper 3: hall is a string, not an object or null.
    await db
      .prepare(`UPDATE event_templates SET snapshot_json = ? WHERE id = ?`)
      .run(JSON.stringify({ ...t.snapshot, hall: "grand-hall" }), t.id);
    await expect(getTemplate(t.id)).rejects.toThrow("damaged");
    expect(await countEvents()).toBe(before);
  });
});

describe("duplicate — hall-less stays hall-less, seated stays seated", () => {
  it("duplicate of a hall-less event stays hall-less (with guests copied, invited, seatless)", async () => {
    const source = await makeHallLessEvent(`Dup hall-less ${Date.now()}`);
    await saveGuests(source.id, [
      { name: "Guest One", partySize: 2 },
      { name: "Guest Two", partySize: 1 },
    ]);
    const { event } = await duplicateEvent(source.id, {
      name: "Dup hall-less copy",
      date: FUTURE,
      withGuests: true,
    });
    expect(event.venueId).toBeNull();
    expect(await listTablesWithSeats(event.id)).toEqual([]);
    expect(event.mealOptions).toEqual([]);
    const guests = await listGuests(event.id);
    expect(guests.map((g) => g.name).sort()).toEqual(["Guest One", "Guest Two"]);
    expect(guests.every((g) => g.status === "INVITED")).toBe(true);
  });

  it("duplicate of a seated event is unchanged — same hall, same twin", async () => {
    const source = await makeSeatedEvent(`Dup seated ${Date.now()}`);
    const { event } = await duplicateEvent(source.id, {
      name: "Dup seated copy",
      date: FUTURE,
    });
    expect(event.venueId).toBe("grand-hall");
    const tables = await listTablesWithSeats(event.id);
    expect(tables.length).toBe(10);
    expect(tables.reduce((n, tb) => n + tb.seats.length, 0)).toBe(120);
    expect(event.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
  });
});

describe("templateHallLine + picker rows", () => {
  it("the client rows import the display helper, never the server module — pg must not enter the client bundle", () => {
    // templates.ts is server-only (it reads the database via pg).
    // A VALUE import of it from a "use client" component breaks the
    // production build ("Can't resolve 'net'"). The row line lives
    // in the pure template-display module instead; type-only imports
    // are erased at compile time and are fine.
    for (const file of [
      "src/components/TemplatePicker.tsx",
      "src/components/dashboard/TemplatesSection.tsx",
    ]) {
      const src = fs.readFileSync(path.join(process.cwd(), file), "utf-8");
      expect(src).not.toMatch(/^import \{[^}]*\} from "@\/lib\/templates";/m);
      expect(src).toContain('from "@/lib/shared/template-display"');
    }
  });

  it("hall-less: 'No hall · no seats' in EN, Arabic only in AR; hall: venue · tables · seats", () => {
    const hallLess: TemplateSummary = {
      id: "t1",
      name: "Standing",
      sourceEventId: null,
      createdAt: "2027-01-01",
      updatedAt: "2027-01-01",
      venueName: null,
      venueId: null,
      tables: 0,
      seats: 0,
      meals: [],
      linkMode: "general",
      pickMode: "instant",
      seatCap: null,
      doorMode: "qr",
      rulesCarried: 0,
      rulesNotCarried: 0,
    };
    expect(templateHallLine(hallLess, en.templatesNoHall, en.templatesTablesSeats)).toBe(
      "No hall · no seats",
    );
    expect(templateHallLine(hallLess, ar.templatesNoHall, ar.templatesTablesSeats)).toBe(
      "من غير قاعة · من غير مقاعد",
    );
    const hall: TemplateSummary = { ...hallLess, venueName: "The Grand Hall", venueId: "grand-hall", tables: 10, seats: 120 };
    expect(templateHallLine(hall, en.templatesNoHall, en.templatesTablesSeats)).toBe(
      "The Grand Hall · 10 tables · 120 seats",
    );
    // Step 5 (D4 follow-up): the venue name localizes from the id —
    // the Arabic name lives in VENUE_I18N, so the AR row shows
    // القاعة الكبرى, never the English name.
    expect(templateHallLine(hall, ar.templatesNoHall, ar.templatesTablesSeats, "ar")).toBe(
      "القاعة الكبرى · 10 ترابيزات · 120 مقعد",
    );
    // A venue id with no VENUE_I18N entry falls back to the stored
    // name (custom venues keep their own name in both languages).
    const custom: TemplateSummary = { ...hall, venueName: "My Garden Hall", venueId: "custom-1" };
    expect(templateHallLine(custom, ar.templatesNoHall, ar.templatesTablesSeats, "ar")).toBe(
      "My Garden Hall · 10 ترابيزات · 120 مقعد",
    );
  });

  it("TemplatePickerRow renders the no-hall line EN + AR, and the hall line for a hall template", async () => {
    const hallLessSource = await makeHallLessEvent(`Row hall-less ${Date.now()}`);
    const hallLessTpl = await createTemplateFromEvent(hallLessSource.id, "Row hall-less", null);
    const hallLess = templateSummary(hallLessTpl);
    const noop = () => {};
    const htmlEn = renderToStaticMarkup(
      createElement(TemplatePickerRow, { t: hallLess, dict: en, selected: false, disabled: false, onSelect: noop }),
    );
    expect(htmlEn).toContain("Row hall-less");
    expect(htmlEn).toContain("No hall · no seats");
    expect(htmlEn).not.toContain("tables");
    const htmlAr = renderToStaticMarkup(
      createElement(TemplatePickerRow, { t: hallLess, dict: ar, selected: false, disabled: false, onSelect: noop }),
    );
    expect(htmlAr).toContain("من غير قاعة · من غير مقاعد");
    expect(htmlAr).not.toContain("No hall");
    const seatedSource = await makeSeatedEvent(`Row seated ${Date.now()}`);
    const seatedTpl = await createTemplateFromEvent(seatedSource.id, "Row seated", null);
    const htmlHall = renderToStaticMarkup(
      createElement(TemplatePickerRow, { t: templateSummary(seatedTpl), dict: en, selected: false, disabled: false, onSelect: noop }),
    );
    expect(htmlHall).toContain("The Grand Hall · 10 tables · 120 seats");
  });
});

describe("templateSnapshotFill — hall-less snapshot", () => {
  it("fills hall: null and carries the settings; meals [] fills to []", () => {
    const snapshot: TemplateSnapshot = {
      hall: null,
      mealOptions: [],
      mealOptionsAr: [],
      linkMode: "general",
      generalOpen: true,
      seatCap: null,
      pickMode: "instant",
      autoApproveClean: false,
      inviteText: null,
      customQuestions: [],
      themeOverride: null,
      approvalExpectation: null,
      doorMode: "name-list",
    };
    const fill = templateSnapshotFill(snapshot);
    expect(fill.hall).toBeNull();
    expect(fill.meals).toEqual([]);
    expect(fill.linkMode).toBe("general");
    expect(fill.doorMode).toBe("name-list");
    expect(fill.carried.customFeatures).toBeNull();
    expect(fill.carried.seatCap).toBeNull();
  });

  it("a hall-less fill sends NEITHER venueId NOR customVenue to POST /api/events", () => {
    const fill = templateSnapshotFill({
      hall: null,
      mealOptions: [],
      mealOptionsAr: [],
      linkMode: "general",
      generalOpen: true,
      seatCap: null,
      pickMode: "instant",
      autoApproveClean: false,
      inviteText: "",
      customQuestions: [],
      themeOverride: null,
      approvalExpectation: null,
      doorMode: "qr",
    });
    const body = buildCreateBody(
      {
        name: "Standing",
        date: "2028-03-12T19:00",
        linkMode: fill.linkMode,
        pickMode: fill.pickMode,
        doorMode: fill.doorMode,
        meals: fill.meals,
        inviteText: fill.inviteText,
        customActive: false,
        customVenueName: "",
        customSeats: 0,
        customLayout: null,
        customPhoto: null,
        customTheme: THEME,
        customFeatures: fill.carried.customFeatures,
        seatCap: fill.carried.seatCap,
        generalOpen: fill.carried.generalOpen,
        autoApproveClean: fill.carried.autoApproveClean,
        approvalExpectation: fill.carried.approvalExpectation,
        customQuestions: fill.carried.customQuestions,
        themeOverride: fill.carried.themeOverride,
        venueId: "grand-hall",
        signedIn: false,
        saveToAccount: false,
        lang: "en",
        noHall: true,
        eventType: "standing-reception",
      },
      en,
    );
    expect(body.venueId).toBeUndefined();
    expect(body.customVenue).toBeUndefined();
    expect(body.mealOptions).toEqual([]);
  });

  it("POST /api/events with the hall-less fill body creates a no-hall event (201)", async () => {
    const res = await createEventPost(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Standing via fill",
          date: FUTURE,
          linkMode: "general",
          pickMode: "instant",
          doorMode: "name-list",
          mealOptions: [],
          mealOptionsAr: [],
          eventType: "standing-reception",
        }),
      }),
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as { event: { id: string } };
    const stored = await getEvent(data.event.id);
    expect(stored?.venueId).toBeNull();
    expect(await listTablesWithSeats(data.event.id)).toEqual([]);
    expect(stored?.mealOptions).toEqual([]);
  });
});

describe("template API routes — hall-less", () => {
  it("POST /api/templates saves a hall-less event (201) with a null venueName summary", async () => {
    const source = await makeHallLessEvent(`Route hall-less ${Date.now()}`);
    const secret = await provisionHostSecret(source.id);
    const res = await createTemplatePost(
      new NextRequest(`http://localhost/api/templates?host=${secret}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: source.id, name: "Route hall-less" }),
      }),
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      template: { venueName: string | null; tables: number; seats: number };
    };
    expect(data.template.venueName).toBeNull();
    expect(data.template.tables).toBe(0);
    expect(data.template.seats).toBe(0);
  });
});
