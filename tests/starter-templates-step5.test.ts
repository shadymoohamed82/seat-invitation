/**
 * Integration Step 5 — starter templates + demo funnel (D3, D4).
 *
 * What this file proves:
 * - The starters exist as code constants (no database rows):
 *   ids, snapshots, and the exact setups from the proposal — the
 *   annual dinner is the demo setup minus its guests (Grand Hall,
 *   2 meals, private links, QR door), wedding / standing reception /
 *   conference match their EVENT_TYPE_PRESETS entries.
 * - The annual-dinner snapshot layout IS the live Grand Hall layout
 *   (DEMO_LAYOUT), so client-fill apply re-uses the venue row per
 *   D6 instead of filing a custom copy.
 * - Starters never appear in a host's private list (listTemplates
 *   reads the database only; getHomeTemplates likewise).
 * - The API serves starters to anonymous callers (?builtins=1 and
 *   GET one starter), keeps the 401 for the private list without
 *   the flag, and refuses every mutation of a starter with 404 —
 *   read-only holds at the API layer, not just in the UI.
 * - Demo explore is open to anonymous visitors, but CREATING from
 *   it needs an account (account authority default-on): anonymous
 *   duplicate refuses ACCOUNT_REQUIRED; a signed-in duplicate
 *   returns 201 born owned, secretless, demo setup, zero guests.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { DEMO_LAYOUT } from "@/features/seating";
import { getVenue } from "@/features/seating";
import {
  getEvent,
  deleteEvent,
} from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/features/events";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  BUILTIN_TEMPLATE_KEYS,
  builtinTemplateId,
  builtinTemplateKey,
  createTemplateFromEvent,
  getBuiltinTemplate,
  getTemplate,
  isBuiltinTemplateId,
  listBuiltinTemplates,
  listTemplates,
  templateSnapshotSchema,
  templateSummary,
  type BuiltinTemplateKey,
} from "@/features/templates";
import { getHomeTemplates } from "@/app/home/organizer-home";
import { snapshotLayoutMatchesLiveVenue, templateSnapshotFill } from "@/lib/shared/new-event-derived";
import {
  builtinKeyFromId,
  starterDescKey,
  starterNameKey,
} from "@/components/TemplatePicker";
import { getDict } from "@/lib/i18n";
import { GET as listGet } from "@/app/api/templates/route";
import {
  DELETE as oneDelete,
  GET as oneGet,
  PATCH as onePatch,
} from "@/app/api/templates/[id]/route";
import { POST as duplicatePost } from "@/app/api/events/[id]/duplicate/route";

await useTempDb();

const FUTURE = "2028-03-12T19:00:00";
const PASSWORD = "correct-horse-battery-staple";

function req(
  method: string,
  path: string,
  opts?: { body?: unknown; sessionToken?: string; csrfToken?: string },
): NextRequest {
  const headers: Record<string, string> = {};
  if (opts?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (opts?.sessionToken) {
    headers.Cookie = opts.csrfToken
      ? `si_session=${opts.sessionToken}; si_csrf=${opts.csrfToken}`
      : `si_session=${opts.sessionToken}`;
  }
  if (opts?.csrfToken) headers["x-csrf-token"] = opts.csrfToken;
  return new NextRequest(new URL(`http://localhost${path}`), {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

describe("starter templates — code constants, exact setups", () => {
  it("ships exactly the starters, in display order", async () => {
    expect(BUILTIN_TEMPLATE_KEYS).toEqual([
      "annual-dinner",
      "wedding",
      "engagement",
      "katb-kitab",
      "henna",
      "birthday",
      "graduation",
      "baby-shower",
      "standing-reception",
      "conference",
    ]);
    const starters = listBuiltinTemplates();
    expect(starters.map((t) => t.id)).toEqual([
      "builtin-annual-dinner",
      "builtin-wedding",
      "builtin-engagement",
      "builtin-katb-kitab",
      "builtin-henna",
      "builtin-birthday",
      "builtin-graduation",
      "builtin-baby-shower",
      "builtin-standing-reception",
      "builtin-conference",
    ]);
    // No database row backs any starter — getTemplate reads the
    // database only, so a starter id is unknown there.
    for (const t of starters) {
      expect(await getTemplate(t.id)).toBeUndefined();
    }
  });

  it("id helpers round-trip, and unknown ids are never starters", () => {
    for (const key of BUILTIN_TEMPLATE_KEYS) {
      expect(builtinTemplateId(key)).toBe(`builtin-${key}`);
      expect(isBuiltinTemplateId(builtinTemplateId(key))).toBe(true);
      expect(builtinTemplateKey(builtinTemplateId(key))).toBe(key);
      expect(getBuiltinTemplate(builtinTemplateId(key))?.id).toBe(
        builtinTemplateId(key),
      );
    }
    expect(isBuiltinTemplateId("builtin-nope")).toBe(false);
    expect(isBuiltinTemplateId("annual-dinner")).toBe(false);
    expect(builtinTemplateKey("builtin-nope")).toBeNull();
    expect(getBuiltinTemplate("builtin-nope")).toBeUndefined();
    // The picker-side id parser agrees with the server ids.
    expect(builtinKeyFromId("builtin-wedding")).toBe("wedding");
    expect(builtinKeyFromId("builtin-nope")).toBeNull();
    expect(builtinKeyFromId("wedding")).toBeNull();
  });

  it("every starter snapshot validates, and names/descs exist in both languages", () => {
    for (const t of listBuiltinTemplates()) {
      expect(() => templateSnapshotSchema.parse(t.snapshot)).not.toThrow();
      const key = builtinTemplateKey(t.id) as BuiltinTemplateKey;
      for (const lang of ["en", "ar"] as const) {
        const dict = getDict(lang);
        expect(dict[starterNameKey(key)]).toBeTruthy();
        expect(dict[starterDescKey(key)]).toBeTruthy();
      }
    }
  });

  it("annual dinner is the demo setup minus its guests", async () => {
    const demo = await ensureDemoSeeded();
    const starter = getBuiltinTemplate("builtin-annual-dinner")!;
    const s = starter.snapshot;
    expect(s.eventType).toBe("annual-dinner");
    expect(s.hall).not.toBeNull();
    expect(s.hall!.venueId).toBe("grand-hall");
    expect(s.hall!.venueName).toBe("The Grand Hall");
    expect(s.hall!.isCustom).toBe(false);
    // 10 tables, 120 seats — the demo hall, exactly.
    expect(s.hall!.layout).toHaveLength(10);
    expect(s.hall!.layout.reduce((n, t) => n + t.seats, 0)).toBe(120);
    expect(s.hall!.layout).toEqual(DEMO_LAYOUT);
    expect(s.hall!.theme).toEqual((await getVenue("grand-hall"))!.theme);
    expect(s.hall!.features).toBeNull();
    expect(s.hall!.photo).toBeNull();
    // The demo's own settings, read from the seeded demo row.
    const demoEvent = demo ? demo.event : (await getEvent(DEMO_EVENT_ID))!;
    expect(s.mealOptions).toEqual(demoEvent.mealOptions);
    expect(s.mealOptionsAr).toEqual(demoEvent.mealOptionsAr);
    // Market-readiness item 5: the demo itself runs general+open
    // (the public try-it path), but the starter deliberately does
    // NOT mirror the demo's link mode — a company dinner's host
    // invites named guests, so the starter keeps private links.
    expect(s.linkMode).toBe("private");
    expect(s.generalOpen).toBe(false);
    expect(s.pickMode).toBe(demoEvent.pickMode);
    expect(s.doorMode).toBe(demoEvent.doorMode);
    // Nothing a starter must never carry.
    expect(s.seatCap).toBeNull();
    expect(s.customQuestions).toEqual([]);
    expect(s.themeOverride).toBeNull();
    expect(s.inviteText).toBeNull();
    expect(s.approvalExpectation).toBeNull();
    expect(s.autoApproveClean).toBe(false);
  });

  it("wedding / standing reception / conference mirror their presets", () => {
    const wedding = getBuiltinTemplate("builtin-wedding")!.snapshot;
    // Wave 3 Slice 2 (W3-02): hall + private + QR by default.
    expect(wedding.eventType).toBe("wedding");
    // R2-8 Shady 2026-12-13 19:24: RSVP-only, seating opt-in.
    expect(wedding.hall).toBeNull();
    expect(wedding.mealOptions).toEqual([]);
    expect(wedding.mealOptionsAr).toEqual([]);
    expect(wedding.linkMode).toBe("general"); // Shady 2026-12-13: one link for all guests
    expect(wedding.generalOpen).toBe(true);
    expect(wedding.pickMode).toBe("instant");
    // Shady 2026-12-14: confirmation only, no QR by default.
    expect(wedding.doorMode).toBe("name-list");

    const reception = getBuiltinTemplate("builtin-standing-reception")!.snapshot;
    expect(reception.eventType).toBe("standing-reception");
    expect(reception.hall).toBeNull();
    expect(reception.mealOptions).toEqual([]);
    expect(reception.mealOptionsAr).toEqual([]);
    expect(reception.linkMode).toBe("general");
    expect(reception.generalOpen).toBe(true);
    expect(reception.pickMode).toBe("instant");
    expect(reception.doorMode).toBe("name-list");

    const conference = getBuiltinTemplate("builtin-conference")!.snapshot;
    expect(conference.eventType).toBe("conference");
    expect(conference.hall).toBeNull();
    expect(conference.mealOptions).toEqual([]);
    expect(conference.mealOptionsAr).toEqual([]);
    expect(conference.linkMode).toBe("private");
    expect(conference.generalOpen).toBe(false);
    expect(conference.pickMode).toBe("instant");
    expect(conference.doorMode).toBe("qr");
  });

  it("client fill of the annual starter re-uses the live Grand Hall (D6)", async () => {
    const starter = getBuiltinTemplate("builtin-annual-dinner")!;
    const fill = templateSnapshotFill(starter.snapshot);
    expect(fill.eventType).toBe("annual-dinner");
    expect(fill.hall).not.toBeNull();
    expect(fill.hall?.kind).toBe("builtin");
    if (!fill.hall || fill.hall.kind !== "builtin") throw new Error("unreachable");
    expect(fill.hall.venueId).toBe("grand-hall");
    // The saved layout IS the live venue's layout, so applyTemplate
    // takes the pickVenue branch — no custom copy is filed.
    const venue = (await getVenue("grand-hall"))!;
    expect(snapshotLayoutMatchesLiveVenue(fill.hall.layout, venue)).toBe(true);
    expect(fill.meals).toEqual([
      { en: "Meat dish", ar: "طبق لحم" },
      { en: "Vegetarian dish", ar: "طبق نباتي" },
    ]);
    expect(fill.linkMode).toBe("private");
    expect(fill.doorMode).toBe("qr");
  });

  it("client fill of the hall-less starters fills no hall", () => {
    for (const id of ["builtin-wedding", "builtin-standing-reception", "builtin-conference"]) {
      const fill = templateSnapshotFill(getBuiltinTemplate(id)!.snapshot);
      expect(fill.hall).toBeNull();
    }
  });

  it("summaries carry the starter key, and private lists never include starters", async () => {
    const summaries = listBuiltinTemplates().map(templateSummary);
    expect(summaries.map((s) => s.builtinKey)).toEqual(BUILTIN_TEMPLATE_KEYS);
    expect(summaries[0].venueName).toBe("The Grand Hall");
    expect(summaries[0].tables).toBe(10);
    expect(summaries[0].seats).toBe(120);
    // R2-8: wedding summary is seatless (RSVP-only default).
    expect(summaries[1].venueName).toBeNull();
    expect(summaries[1].tables).toBe(0);
    expect(summaries[1].seats).toBe(0);

    const { account } = await createAccount(
      `step5-list-${Date.now()}@example.com`,
      PASSWORD,
    );
    const own = await makeEvent(`Step5 own ${Date.now()}`);
    const saved = await createTemplateFromEvent(own.id, "My own setup", account.id);
    expect((await listTemplates(account.id, null)).map((t) => t.id)).toEqual([
      saved.id,
    ]);
    expect((await listTemplates(null, null)).map((t) => t.id)).toEqual([]);
    expect((await getHomeTemplates(account.id)).map((t) => t.id)).toEqual([
      saved.id,
    ]);
    expect(JSON.stringify(await listTemplates(account.id, null))).not.toContain(
      "builtin-",
    );
  });
});

describe("starter templates — API routes", () => {
  it("anonymous GET ?builtins=1 returns the starters, no private list, no snapshot leak", async () => {
    const res = await listGet(req("GET", "/api/templates?builtins=1"));
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      templates?: unknown[];
      builtins?: Array<{
        id: string;
        builtinKey?: string;
        venueName?: string | null;
        venueId?: string | null;
      }>;
    };
    expect(data.templates).toEqual([]);
    expect(data.builtins?.map((b) => b.id)).toEqual([
      "builtin-annual-dinner",
      "builtin-wedding",
      "builtin-engagement",
      "builtin-katb-kitab",
      "builtin-henna",
      "builtin-birthday",
      "builtin-graduation",
      "builtin-baby-shower",
      "builtin-standing-reception",
      "builtin-conference",
    ]);
    expect(data.builtins?.map((b) => b.builtinKey)).toEqual(BUILTIN_TEMPLATE_KEYS);
    // Step 5 (D4 follow-up): the hall line localizes the venue from
    // the id — the annual starter carries the Grand Hall id, the
    // hall-less starters carry null.
    expect(data.builtins?.[0].venueName).toBe("The Grand Hall");
    expect(data.builtins?.[0].venueId).toBe("grand-hall");
    expect(data.builtins?.slice(1).map((b) => b.venueId)).toEqual(Array(9).fill(null));
    expect(JSON.stringify(data)).not.toContain("snapshot_json");
    expect(JSON.stringify(data)).not.toContain("host_secret");
  });

  it("anonymous GET without builtins is still 401, and signed-in GET merges owned + starters", async () => {
    const anon = await listGet(req("GET", "/api/templates"));
    expect(anon.status).toBe(401);

    const { account } = await createAccount(
      `step5-merge-${Date.now()}@example.com`,
      PASSWORD,
    );
    const { token } = await createSession(account.id);
    const own = await makeEvent(`Step5 merge ${Date.now()}`);
    const saved = await createTemplateFromEvent(own.id, "Merged own", account.id);

    const merged = await listGet(
      req("GET", "/api/templates?builtins=1", { sessionToken: token }),
    );
    expect(merged.status).toBe(200);
    const data = (await merged.json()) as {
      templates?: Array<{ id: string; builtinKey?: string }>;
      builtins?: Array<{ id: string }>;
    };
    expect(data.templates?.map((t) => t.id)).toEqual([saved.id]);
    expect(data.templates?.[0].builtinKey).toBeUndefined();
    expect(data.builtins?.map((b) => b.id)).toHaveLength(10);

    // Without the flag, the signed-in list is exactly today's shape.
    const plain = await listGet(req("GET", "/api/templates", { sessionToken: token }));
    expect(plain.status).toBe(200);
    const plainData = (await plain.json()) as Record<string, unknown>;
    expect(Object.keys(plainData)).toEqual(["templates"]);
    expect(
      (plainData.templates as Array<{ id: string }>).map((t) => t.id),
    ).toEqual([saved.id]);
  });

  it("anonymous GET one starter returns its snapshot; unknown ids 404", async () => {
    const res = await oneGet(
      req("GET", "/api/templates/builtin-annual-dinner"),
      { params: Promise.resolve({ id: "builtin-annual-dinner" }) },
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      template?: { id: string; snapshot?: { hall?: { venueId?: string } | null } };
    };
    expect(data.template?.id).toBe("builtin-annual-dinner");
    expect(data.template?.snapshot?.hall?.venueId).toBe("grand-hall");

    const missing = await oneGet(req("GET", "/api/templates/builtin-nope"), {
      params: Promise.resolve({ id: "builtin-nope" }),
    });
    expect(missing.status).toBe(404);
  });

  it("every mutation of a starter refuses with 404 — read-only at the API layer", async () => {
    const { account } = await createAccount(
      `step5-ro-${Date.now()}@example.com`,
      PASSWORD,
    );
    const { token, csrfToken } = await createSession(account.id);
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
      authed("PATCH", "/api/templates/builtin-wedding", { name: "Renamed" }),
      { params: Promise.resolve({ id: "builtin-wedding" }) },
    );
    expect(renamed.status).toBe(404);
    const deleted = await oneDelete(
      authed("DELETE", "/api/templates/builtin-wedding"),
      { params: Promise.resolve({ id: "builtin-wedding" }) },
    );
    expect(deleted.status).toBe(404);
    // Step 6 (E P8): the server apply route is deleted — a starter
    // is applied through the picker's client fill, never through an
    // apply endpoint — so there is no apply-404 to pin here anymore.
    // The starters are still all there afterwards.
    expect(listBuiltinTemplates()).toHaveLength(10);
    expect(getBuiltinTemplate("builtin-wedding")!.name).toBe("Wedding");
  });
});

describe("demo funnel — explore open, creating needs an account", () => {
  it("anonymous duplicate refuses; signed-in duplicate is born owned + secretless with demo setup, zero guests", async () => {
    // Shipped default-on (suite baseline is explicit rollback).
    delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
    await ensureDemoSeeded();
    const anon = await duplicatePost(
      req("POST", `/api/events/${DEMO_EVENT_ID}/duplicate`, {
        body: { name: "Copy of the demo dinner", date: FUTURE },
      }),
      { params: Promise.resolve({ id: DEMO_EVENT_ID }) },
    );
    expect(anon.status).toBe(403);
    expect((await anon.json()).code).toBe("ACCOUNT_REQUIRED");
    const { account } = await createAccount("demo-copy@example.com", PASSWORD);
    const { token, csrfToken } = await createSession(account.id, "test");
    const res = await duplicatePost(
      req("POST", `/api/events/${DEMO_EVENT_ID}/duplicate`, {
        body: { name: "Copy of the demo dinner", date: FUTURE },
        sessionToken: token, csrfToken,
      }),
      { params: Promise.resolve({ id: DEMO_EVENT_ID }) },
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      event?: { id: string; venueId?: string | null };
      hostSecret?: string | null;
      hostLink?: string | null;
    };
    expect(data.event?.id).toBeTruthy();
    expect(data.event?.id).not.toBe(DEMO_EVENT_ID);
    expect(data.hostSecret).toBeNull();
    expect(data.hostLink).toBeNull();
    const copy = (await getEvent(data.event!.id))!;
    expect(copy.venueId).toBe("grand-hall");
    expect(copy.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(copy.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
    // Market-readiness item 5: the demo runs general+open (the
    // public try-it path), and a duplicate carries the source's
    // setup — so the copy is general+open too. The host can switch
    // it to private links in Settings.
    expect(copy.linkMode).toBe("general");
    expect(copy.generalOpen).toBe(true);
    expect(copy.doorMode).toBe("qr");
    expect(copy.pickMode).toBe("instant");
    expect((await listTablesWithSeats(copy.id)).length).toBe(10);
    const db = await getDb();
    const guests = await db
      .prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`)
      .get(copy.id);
    expect((guests as { n: number }).n).toBe(0);
    // Cleanup: the copy is scratch, created by this test.
    await deleteEvent(copy.id);
    expect(await getEvent(copy.id)).toBeUndefined();
    // The demo itself is untouched: still the empty 120-seat hall.
    const demo = (await getEvent(DEMO_EVENT_ID))!;
    expect(demo.name).toBe("Meridian Labs Annual Dinner");
    expect((await listTablesWithSeats(DEMO_EVENT_ID)).length).toBe(10);
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
  });

  it("the demo's own duplicate page would carry no guests to copy", async () => {
    await ensureDemoSeeded();
    const db = await getDb();
    const guests = await db
      .prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`)
      .get(DEMO_EVENT_ID);
    expect((guests as { n: number }).n).toBe(0);
  });
});
