/**
 * Step 6 (integration round) — template experience completion.
 *
 * WHAT THIS FILE PROVES:
 * - D5 (the real fix): a hall event with seating OFF saves as a
 *   template (venue design layout + seatingOff marker) and applies
 *   as a hall with seating off — builtin hall and custom hall —
 *   through the KEPT apply path (client fill + POST /api/events).
 *   Old snapshots without the marker still apply seating-on.
 * - E P8 (one apply path): the kept path never carries guests, the
 *   host secret, the recovery code, the door PIN, the numbers
 *   deadline or seating rules — the fresh-secret proof that used
 *   to live in tests/templates.test.ts, through the path the UI
 *   actually uses now. And the deleted server apply route is
 *   GONE (route file absent, lib applyTemplate unexported).
 * - E P4 (preview): TemplatePreview renders the hall map, the full
 *   settings list, the not-carried + own-look lines and the
 *   "Use this setup" second tap — and no hall section for a
 *   hall-less template.
 * - E P6/P7 (shared row + findable): TemplateRowContent shows the
 *   created date + source-event name in EN and AR (language purity:
 *   the AR row carries AR copy, never EN labels); the pure helpers
 *   filterTemplateSummaries / isDuplicateTemplateName behave; the
 *   source-event name reaches the list through GET /api/templates
 *   and through getHomeTemplates; /home rename + delete work over
 *   the account session (the same two-tap API the dashboard uses).
 * - D-1 fix: the AR preview and the shared AR row show the Arabic
 *   meal names (snapshot.mealOptionsAr / summary.mealsAr) through
 *   mealOptionsLine — no English meal names leak into Arabic — with
 *   a per-item English fallback when an Arabic name is missing.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx files compile JSX to React.createElement with no
// React import (Next's compiler provides it at build time); under
// vitest the global has to be provided here, before rendering.
(globalThis as unknown as { React: typeof React }).React = React;
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { formatShortDate } from "@/lib/i18n-core";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  createEvent,
  deleteEvent,
  getEvent,
  updateEventSettings,
} from "@/features/events";
import {
  listTablesWithSeats,
  setEventSeating,
} from "@/features/seating";
import { getVenue } from "@/features/seating";
import { listGuests, saveGuests } from "@/features/guests";
import { assignSeatToGuest, declineInvitation } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { addSeatingRule, listSeatingRules } from "@/features/seating";
import { addKeepApart, listKeepApart } from "@/features/seating";
import { provisionHostSecret } from "@/lib/host-auth";
import { provisionRecoveryCode } from "@/lib/host-recovery";
import {
  createTemplateFromEvent,
  getTemplate,
  templateSummary,
  type TemplateSummary,
} from "@/features/templates";
import { getHomeTemplates } from "@/app/home/organizer-home";
import {
  filterTemplateSummaries,
  isDuplicateTemplateName,
} from "@/lib/shared/template-display";
import {
  buildCreateBody,
  templateSnapshotFill,
  type TemplateFormFill,
} from "@/lib/shared/new-event-derived";
import { POST as createRoute } from "@/app/api/events/route";
import { GET as listGet } from "@/app/api/templates/route";
import { DELETE as oneDelete, PATCH as onePatch } from "@/app/api/templates/[id]/route";
import TemplatePreview from "@/components/TemplatePreview";
import { TemplateRowContent } from "@/components/TemplateRow";

await useTempDb();

const FUTURE = "2028-03-12T19:00:00";
const PASSWORD = "correct-horse-battery-staple";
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

async function makeSeatedEvent(name: string) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    linkMode: "general",
    generalOpen: false,
    seatCap: 150,
    mealOptions: ["Meat dish", "Vegetarian dish"],
    mealOptionsAr: ["طبق لحم", "طبق نباتي"],
    pickMode: "approval",
    doorMode: "name-list",
    numbersDeadline: "2027-03-01T19:00:00",
  });
}

async function makeHallLessEvent(name: string) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: null,
    mealOptions: ["Meat dish"],
    mealOptionsAr: ["طبق لحم"],
    linkMode: "general",
    doorMode: "name-list",
  });
}

/** A lived-in event: guests (booked, checked in, declined), a host secret, a recovery code, a door PIN, a numbers deadline, seating rules and a keep-apart pair. */
async function makeLivedInEvent(name: string) {
  const source = await makeSeatedEvent(name);
  await updateEventSettings(source.id, {
    themeOverride: (await getVenue("metropolitan-ballroom"))!.theme,
    approvalExpectation: "We approve invitations every evening.",
    autoApproveClean: true,
    doorPin: "1234",
  });
  const secret = await provisionHostSecret(source.id);
  const recovery = await provisionRecoveryCode(source.id);
  const [arrived, booked, declined] = await saveGuests(source.id, [
    { name: "Arrived Guest", partySize: 2 },
    { name: "Booked Guest", partySize: 1 },
    { name: "Declined Guest", partySize: 1 },
  ]);
  const seats = await listTablesWithSeats(source.id);
  await assignSeatToGuest(source.id, arrived.id, seats[0].seats[0].id);
  await assignSeatToGuest(source.id, booked.id, seats[0].seats[1].id);
  await checkIn({
    operationId: "op-step6-lived-in",
    code: arrived.entryCode!,
    scannedAt: "2027-03-12T19:30:00.000Z",
  });
  await declineInvitation(declined.id);
  await addSeatingRule(source.id, "must_together", arrived.id, booked.id);
  await addSeatingRule(source.id, "vip_near_stage", arrived.id, null);
  await addKeepApart(source.id, booked.id, declined.id);
  return { source: (await getEvent(source.id))!, secret: secret!, recovery };
}

/**
 * The KEPT apply path (E P8) — the way the UI applies a template:
 * fill the snapshot, build the create body exactly as
 * useNewEventForm.create() does, POST /api/events.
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
  const res = await createRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  expect(res.status).toBe(201);
  const data = (await res.json()) as { event: { id: string }; hostSecret: string };
  const event = await getEvent(data.event.id);
  expect(event).toBeTruthy();
  return { event: event!, hostSecret: data.hostSecret };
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

function futureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString();
}

describe("D5 — a seating-OFF hall event saves and applies as a hall with seating off", () => {
  it("save: snapshot keeps the venue design layout + seatingOff marker", async () => {
    const source = await makeSeatedEvent(`Off save ${Date.now()}`);
    await setEventSeating(source.id, false, "host");
    expect(await listTablesWithSeats(source.id)).toEqual([]);
    const t = await createTemplateFromEvent(source.id, "General admission", null);
    expect(t.snapshot.hall).not.toBeNull();
    expect(t.snapshot.hall!.seatingOff).toBe(true);
    // The layout is the VENUE's design layout (turning seating
    // back on rebuilds exactly this), not an empty layout — a
    // saved hall stays drawable.
    expect(t.snapshot.hall!.layout.length).toBe(10);
    expect(t.snapshot.hall!.layout.reduce((n, tb) => n + tb.seats, 0)).toBe(120);
    const summary = templateSummary(t);
    expect(summary.seatingOff).toBe(true);
    expect(summary.tables).toBe(10);
    expect(summary.seats).toBe(120);
  });

  it("apply (builtin hall): the new event keeps the hall and has zero tables", async () => {
    const source = await makeSeatedEvent(`Off apply ${Date.now()}`);
    await setEventSeating(source.id, false, "host");
    const t = await createTemplateFromEvent(source.id, "General admission", null);
    const { event } = await applyViaFill(
      templateSnapshotFill(t.snapshot),
      "General Admission 2028",
    );
    expect(event.venueId).toBe("grand-hall");
    expect(await listTablesWithSeats(event.id)).toEqual([]);
    // Meals and settings still carry — only the seats are off.
    expect(event.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(event.doorMode).toBe("name-list");
  });

  it("POST /api/events with seatingOff + venueId: 201, venue kept, zero tables", async () => {
    const res = await postCreate({
      name: "Off via route",
      date: futureDate(),
      venueId: "grand-hall",
      seatingOff: true,
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { event: { id: string } };
    const stored = await getEvent(data.event.id);
    expect(stored?.venueId).toBe("grand-hall");
    expect(await listTablesWithSeats(data.event.id)).toEqual([]);
    await deleteEvent(data.event.id);
  });

  it("POST /api/events with seatingOff + customVenue: 201, custom hall filed, zero tables", async () => {
    const res = await postCreate({
      name: "Off custom",
      date: futureDate(),
      seatingOff: true,
      customVenue: {
        name: "Rooftop",
        layout: [{ label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 }],
        theme: THEME,
        photo: null,
      },
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { event: { id: string } };
    const stored = await getEvent(data.event.id);
    expect(stored?.venueId).not.toBeNull();
    expect(stored?.venueId).not.toBe("grand-hall");
    expect(await listTablesWithSeats(data.event.id)).toEqual([]);
    await deleteEvent(data.event.id);
  });

  it("an old snapshot without the marker still applies seating-on (120 seats)", async () => {
    const source = await makeSeatedEvent(`Old snap ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Old snapshot", null);
    // Simulate a pre-Step-6 snapshot: no seatingOff key at all.
    const { seatingOff: _dropped, ...hall } = t.snapshot.hall!;
    const oldSnapshot = { ...t.snapshot, hall };
    const { event } = await applyViaFill(
      templateSnapshotFill(oldSnapshot),
      "Old Snapshot Copy",
    );
    expect(event.venueId).toBe("grand-hall");
    const tables = await listTablesWithSeats(event.id);
    expect(tables.length).toBe(10);
    expect(tables.reduce((n, tb) => n + tb.seats.length, 0)).toBe(120);
  });
});

describe("E P8 — the kept apply path never carries guests, secrets, PINs, deadlines or rules", () => {
  it("fill + POST from a lived-in event: fresh secret, nothing lived-in comes along", async () => {
    const { source, secret } = await makeLivedInEvent(`Never carry ${Date.now()}`);
    expect(await listGuests(source.id)).toHaveLength(3);
    const t = await createTemplateFromEvent(source.id, "Never carry", null);
    const { event, hostSecret } = await applyViaFill(
      templateSnapshotFill(t.snapshot),
      "Applied Clean",
    );
    expect(event.id).not.toBe(source.id);
    // A fresh secret — never the source's.
    expect(hostSecret).toBeTruthy();
    expect(hostSecret).not.toBe(secret);
    // Nothing lived-in comes along.
    expect(await listGuests(event.id)).toEqual([]);
    expect(event.numbersDeadline).toBeNull();
    expect(event.doorPin).toBeNull();
    expect(await listSeatingRules(event.id)).toEqual([]);
    expect(await listKeepApart(event.id)).toEqual([]);
    // What SHOULD carry does: hall, meals, settings.
    expect(event.venueId).toBe("grand-hall");
    expect(await listTablesWithSeats(event.id)).toHaveLength(10);
    expect(event.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(event.doorMode).toBe("name-list");
    expect(event.themeOverride).toEqual((await getVenue("metropolitan-ballroom"))!.theme);
  });

  it("a tampered snapshot is refused at read time — no event is ever created", async () => {
    const source = await makeSeatedEvent(`Tamper ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Tamper", null);
    const db = await getDb();
    const before = row<{ n: number }>(
      (await db.prepare(`SELECT COUNT(*) AS n FROM events`).get())!,
    )!.n;
    await db
      .prepare(`UPDATE event_templates SET snapshot_json = ? WHERE id = ?`)
      .run(
        JSON.stringify({ ...t.snapshot, mealOptions: "not-an-array" }),
        t.id,
      );
    await expect(getTemplate(t.id)).rejects.toThrow("damaged");
    const after = row<{ n: number }>(
      (await db.prepare(`SELECT COUNT(*) AS n FROM events`).get())!,
    )!.n;
    expect(after).toBe(before);
  });
});

describe("E P8 — the server apply route is gone", () => {
  it("no route file, no lib export", () => {
    expect(
      existsSync(join(process.cwd(), "src/app/api/templates/[id]/apply/route.ts")),
    ).toBe(false);
    const lib = readFileSync(join(process.cwd(), "src/features/templates/templates.ts"), "utf8");
    expect(lib).not.toContain("export function applyTemplate");
    expect(lib).not.toContain("export type ApplyTemplateInput");
    expect(lib).not.toContain("export async function applyTemplate");
  });
});

describe("E P4 — TemplatePreview renders the map, the settings and the second tap", () => {
  it("seated template: hall map + settings + not-carried + own-look + 'Use this setup'", async () => {
    const source = await makeSeatedEvent(`Preview ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Preview tpl", null);
    const html = renderToStaticMarkup(
      createElement(TemplatePreview, {
        snapshot: t.snapshot,
        summary: templateSummary(t),
        dict: en,
        lang: "en",
        onApply: () => {},
      }),
    );
    // The hall section with the mini-map (a real table label from
    // the snapshot layout, through SeatMap).
    expect(html).toContain(en.templatesPreviewHall);
    expect(html).toContain("T-01");
    // The settings list names the door mode and the seat cap.
    expect(html).toContain(en.doorModeNameList);
    expect(html).toContain("150");
    // The plain lines: what is NOT carried, and whose look it brings.
    expect(html).toContain(en.templatesPreviewNoGuests);
    expect(html).toContain(en.templatesPreviewOwnLook);
    // Apply is a second, explicit tap.
    expect(html).toContain(en.templatesPreviewUse);
  });

  it("seating-off template: the map still shows the design, with the seating-off note", async () => {
    const source = await makeSeatedEvent(`Preview off ${Date.now()}`);
    await setEventSeating(source.id, false, "host");
    const t = await createTemplateFromEvent(source.id, "Preview off tpl", null);
    const html = renderToStaticMarkup(
      createElement(TemplatePreview, {
        snapshot: t.snapshot,
        summary: templateSummary(t),
        dict: en,
        lang: "en",
        onApply: () => {},
      }),
    );
    expect(html).toContain("T-01");
    expect(html).toContain(en.templatesPreviewSeatingOff.replace(/'/g, "&#x27;")); // React-escaped apostrophe
  });

  it("hall-less template: the same preview with NO hall section", async () => {
    const source = await makeHallLessEvent(`Preview hall-less ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Preview hall-less tpl", null);
    const html = renderToStaticMarkup(
      createElement(TemplatePreview, {
        snapshot: t.snapshot,
        summary: templateSummary(t),
        dict: en,
        lang: "en",
        onApply: () => {},
      }),
    );
    expect(html).not.toContain(en.templatesPreviewHall);
    expect(html).not.toContain("T-01");
    expect(html).toContain(en.templatesPreviewUse);
    expect(html).toContain(en.templatesPreviewNoGuests);
  });
});

describe("E P6/P7 — the shared row shows the created date + source-event name, in both languages", () => {
  async function savedSummary(name: string): Promise<TemplateSummary> {
    const source = await makeSeatedEvent(`${name} ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, name, null);
    const summary = templateSummary(t);
    return { ...summary, sourceEventName: source.name };
  }

  it("EN row: date + source name, and the seating-off line for an off template", async () => {
    const summary = await savedSummary("Row EN");
    const html = renderToStaticMarkup(
      createElement(TemplateRowContent, { t: summary, dict: en, lang: "en" }),
    );
    expect(html).toContain(formatShortDate(new Date(summary.createdAt), "en"));
    expect(html).toContain(summary.sourceEventName!);
    expect(html).toContain("The Grand Hall");
    // Seating-off hall line: venue + the off marker.
    const off = await (async () => {
      const source = await makeSeatedEvent(`Row off ${Date.now()}`);
      await setEventSeating(source.id, false, "host");
      const t = await createTemplateFromEvent(source.id, "Row off", null);
      return templateSummary(t);
    })();
    const offHtml = renderToStaticMarkup(
      createElement(TemplateRowContent, { t: off, dict: en, lang: "en" }),
    );
    expect(offHtml).toContain(en.templatesSeatingOff);
  });

  it("AR row: AR copy only — no English labels leak in", async () => {
    const summary = await savedSummary("Row AR");
    const html = renderToStaticMarkup(
      createElement(TemplateRowContent, { t: summary, dict: ar, lang: "ar" }),
    );
    expect(html).toContain(formatShortDate(new Date(summary.createdAt), "ar"));
    expect(html).toContain(summary.sourceEventName!);
    // The rules line and the meta line come from the AR dict.
    expect(html).toContain(ar.templatesRulesNone);
    expect(html).not.toContain(en.templatesRulesNone);
    expect(html).not.toContain(en.templatesMetaDate.replace("{date}", ""));
  });
});

describe("D-1 fix — AR preview + row show the Arabic meal names (language purity)", () => {
  it("AR preview: the meals row reads Arabic, no English meal names leak in", async () => {
    const source = await makeSeatedEvent(`D1 preview ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "D1 preview tpl", null);
    const html = renderToStaticMarkup(
      createElement(TemplatePreview, {
        snapshot: t.snapshot,
        summary: templateSummary(t),
        dict: ar,
        lang: "ar",
        onApply: () => {},
      }),
    );
    expect(html).toContain("طبق لحم · طبق نباتي");
    expect(html).not.toContain("Meat dish");
    expect(html).not.toContain("Vegetarian dish");
  });

  it("EN preview: unchanged — the English meal names still show", async () => {
    const source = await makeSeatedEvent(`D1 preview EN ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "D1 preview EN tpl", null);
    const html = renderToStaticMarkup(
      createElement(TemplatePreview, {
        snapshot: t.snapshot,
        summary: templateSummary(t),
        dict: en,
        lang: "en",
        onApply: () => {},
      }),
    );
    expect(html).toContain("Meat dish · Vegetarian dish");
  });

  it("AR row: the meals line reads Arabic, no English meal names leak in", async () => {
    const source = await makeSeatedEvent(`D1 row ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "D1 row tpl", null);
    const html = renderToStaticMarkup(
      createElement(TemplateRowContent, {
        t: templateSummary(t),
        dict: ar,
        lang: "ar",
      }),
    );
    expect(html).toContain("طبق لحم · طبق نباتي");
    expect(html).not.toContain("Meat dish");
    expect(html).not.toContain("Vegetarian dish");
  });

  it("per-item fallback: a meal with no Arabic name shows its English name in AR", async () => {
    const source = await makeSeatedEvent(`D1 fallback ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "D1 fallback tpl", null);
    const snapshot = { ...t.snapshot, mealOptionsAr: ["طبق لحم", ""] };
    const summary = { ...templateSummary(t), mealsAr: ["طبق لحم", ""] };
    const previewHtml = renderToStaticMarkup(
      createElement(TemplatePreview, {
        snapshot,
        summary,
        dict: ar,
        lang: "ar",
        onApply: () => {},
      }),
    );
    expect(previewHtml).toContain("طبق لحم · Vegetarian dish");
    const rowHtml = renderToStaticMarkup(
      createElement(TemplateRowContent, { t: summary, dict: ar, lang: "ar" }),
    );
    expect(rowHtml).toContain("طبق لحم · Vegetarian dish");
  });
});

describe("E P7 — filter + duplicate-name warn (pure helpers)", () => {
  const LIST: TemplateSummary[] = [
    {
      id: "a",
      name: "Annual Dinner 2027",
      sourceEventId: "e1",
      sourceEventName: "Meridian Dinner",
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
      venueName: "The Grand Hall",
      venueId: "grand-hall",
      tables: 10,
      seats: 120,
      meals: ["Meat dish"],
      linkMode: "private",
      pickMode: "instant",
      seatCap: null,
      doorMode: "qr",
      rulesCarried: 0,
      rulesNotCarried: 0,
    },
    {
      id: "b",
      name: "Wedding",
      sourceEventId: "e2",
      sourceEventName: null,
      createdAt: "2026-12-02T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
      venueName: null,
      venueId: null,
      tables: 0,
      seats: 0,
      meals: [],
      linkMode: "general",
      pickMode: "instant",
      seatCap: null,
      doorMode: "name-list",
      rulesCarried: 0,
      rulesNotCarried: 0,
    },
  ];

  it("filter matches name, venue name and source-event name, case-insensitively", () => {
    expect(filterTemplateSummaries(LIST, "")).toHaveLength(2);
    expect(filterTemplateSummaries(LIST, "annual").map((t) => t.id)).toEqual(["a"]);
    expect(filterTemplateSummaries(LIST, "GRAND").map((t) => t.id)).toEqual(["a"]);
    expect(filterTemplateSummaries(LIST, "meridian").map((t) => t.id)).toEqual(["a"]);
    expect(filterTemplateSummaries(LIST, "wedding").map((t) => t.id)).toEqual(["b"]);
    expect(filterTemplateSummaries(LIST, "zzz")).toEqual([]);
  });

  it("duplicate-name warn is case-insensitive, trimmed, and never blocks (exceptId skips the row itself)", () => {
    expect(isDuplicateTemplateName(LIST, "Annual Dinner 2027")).toBe(true);
    expect(isDuplicateTemplateName(LIST, "  annual dinner 2027  ")).toBe(true);
    expect(isDuplicateTemplateName(LIST, "Annual Dinner 2027", "a")).toBe(false);
    expect(isDuplicateTemplateName(LIST, "Something else")).toBe(false);
  });
});

describe("E P6/P7 — the source-event name reaches every list", () => {
  it("GET /api/templates (source event) and getHomeTemplates (account) both carry it", async () => {
    const { account } = await createAccount(
      `step6-meta-${Date.now()}@example.com`,
      PASSWORD,
    );
    await createSession(account.id);
    const source = await makeSeatedEvent(`Meta source ${Date.now()}`);
    const saved = await createTemplateFromEvent(source.id, "Meta tpl", account.id);

    // The event-scoped list needs host access to the source event
    // (its secret), not the account session — the session only
    // scopes the account's own list.
    const secret = await provisionHostSecret(source.id);
    const res = await listGet(
      new NextRequest(
        `http://localhost/api/templates?eventId=${source.id}&host=${secret}`,
        { method: "GET" },
      ),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      templates: Array<{ id: string; sourceEventName?: string | null }>;
    };
    const row1 = data.templates.find((t) => t.id === saved.id);
    expect(row1?.sourceEventName).toBe(source.name);

    const home = await getHomeTemplates(account.id);
    const homeRow = home.find((t) => t.id === saved.id);
    expect(homeRow?.sourceEventName).toBe(source.name);
    expect(homeRow?.createdAt).toBeTruthy();
  });

  it("/home rename + delete work over the account session (two-tap API, same as the dashboard)", async () => {
    const { account } = await createAccount(
      `step6-home-${Date.now()}@example.com`,
      PASSWORD,
    );
    const { token, csrfToken } = await createSession(account.id);
    const source = await makeSeatedEvent(`Home manage ${Date.now()}`);
    const saved = await createTemplateFromEvent(source.id, "Home tpl", account.id);

    const authed = (method: string, path: string, body?: unknown) => {
      const headers: Record<string, string> = {
        Cookie: `si_session=${token}; si_csrf=${csrfToken}`,
        "x-csrf-token": csrfToken,
      };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      return new NextRequest(new URL(`http://localhost${path}`), {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    };

    const renamed = await onePatch(
      authed("PATCH", `/api/templates/${saved.id}`, { name: "Renamed on home" }),
      { params: Promise.resolve({ id: saved.id }) },
    );
    expect(renamed.status).toBe(200);
    expect((await getTemplate(saved.id))!.name).toBe("Renamed on home");

    const deleted = await oneDelete(authed("DELETE", `/api/templates/${saved.id}`), {
      params: Promise.resolve({ id: saved.id }),
    });
    expect(deleted.status).toBe(200);
    expect(await getTemplate(saved.id)).toBeUndefined();
  });
});
