/**
 * Step 9 polish (item 7) — the dedupe SHARED-ROW hazard, proved.
 *
 * The dedupe change (POST /api/events reuses a custom venue row on an
 * exact snapshot match) is recorded in the route with a KNOWN LIMIT:
 * "a reused row is SHARED — Duplicate already shares the source
 * event's venueId, and updateVenueLayout mutates the custom venue row
 * in place, so a hall-map edit on one event reshapes the other's
 * stored layout too."
 *
 * This file proves that limit is real, and draws its exact boundary:
 *
 * 1. The shared row IS mutated in place: editing event A's map
 *    rewrites the venue row's stored layout_json, so
 *    getVenue(B.venueId).layoutJson is A's edited map, not B's.
 * 2. B's LIVE map is NOT immediately reshaped: B's own tables/seats
 *    rows are per-event (listTables(B) still shows the original
 *    positions), because the dashboard/guest map reads per-event
 *    rows, not the venue row.
 * 3. But every future REBUILD from that venue reads the mutated
 *    row — so the edit reaches B through two real paths:
 *    (a) duplicating B builds the copy from A's edited layout
 *        (createEvent resolves the layout from venue.layoutJson);
 *    (b) turning B's seating OFF then back ON rebuilds B's own
 *        tables from the edited layout (setEventSeating ON reads
 *        venue.layoutJson) — B's own hall is reshaped by A's edit.
 *
 * VERDICT: HAZARD. The cross-event mutation is real — delayed
 * (rebuild paths, not the live map) but real, and it needs the
 * copy-on-write fix the route comment names before dedupe ships
 * as a safe default. Teardown deletes scratch events by exact ID.
 * No test data touches the live DB (temp DB via setup.ts).
 *
 * UPDATE (copy-on-write fix): the hazard above is FIXED — the
 * expectations below now assert the CORRECT behaviour, i.e. that
 * A's edit does NOT reach B through any path. The file keeps its
 * shape (same three scenarios, same boundary) so the proof still
 * pins the boundary; only the expected direction flipped, because
 * the old expectations described the bug. The new dedicated
 * coverage lives in polish-step9-custom-venue-cow.test.ts
 * (Duplicate path, single-event in-place, built-in guard).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import {
  deleteEvent,
  getEvent,
} from "@/features/events";
import {
  listTables,
  setEventSeating,
  updateVenueLayout,
} from "@/features/seating";
import { duplicateEvent } from "@/features/events";
import { getVenue } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DANCE_FLOOR_FEATURE, ENTRANCE_FEATURE, STAGE_FEATURE } from "@/features/seating";
import { POST as createRoute } from "@/app/api/events/route";

await useTempDb();

const THEME = {
  bg: "#FAF6EF",
  surface: "#FFFDF8",
  ink: "#3B2A1E",
  muted: "#6B543F",
  gold: "#C9A227",
  goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};

function futureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString();
}

/** A valid 8-round-table hall, generated — never hand-drawn geometry. */
function layout8() {
  const { tables } = generateLayout({
    roundTables: 8,
    seatsPerRound: 8,
    longTables: 0,
    seatsPerLong: 20,
    vipTables: 0,
    danceFloor: true,
  });
  return tables;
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

/** Two events sharing ONE custom venue row via the dedupe reuse. */
async function sharedPair(hall: string, eventA: string, eventB: string) {
  const body = (name: string) => ({
    name,
    date: futureDate(),
    customVenue: {
      name: hall,
      layout: layout8(),
      theme: THEME,
      features: [STAGE_FEATURE, ENTRANCE_FEATURE, DANCE_FLOOR_FEATURE],
    },
  });
  const first = await postCreate(body(eventA));
  expect(first.status).toBe(201);
  const a = (await first.json()).event as { id: string; venueId: string };
  const second = await postCreate(body(eventB));
  expect(second.status).toBe(201);
  const b = (await second.json()).event as { id: string; venueId: string };
  // The precondition: one shared row, two events.
  expect(b.venueId).toBe(a.venueId);
  return { a, b };
}

/** T-01 moved one step right — a small, valid map edit. */
function editedLayout() {
  return layout8().map((t, i) => (i === 0 ? { ...t, x: 25 } : t));
}

function tableX(
  tables: { label: string; x: number }[],
  label: string,
): number {
  const t = tables.find((row) => row.label === label);
  if (!t) throw new Error(`no table ${label}`);
  return t.x;
}

describe("Step 9 item 7 — dedupe shared-row hazard (copy-on-write fix)", () => {
  it("editing A's map leaves B's stored layout untouched (A clones the row)", async () => {
    const { a, b } = await sharedPair(
      "Hazard Hall A",
      "Hazard Dinner A1",
      "Hazard Dinner A2",
    );
    try {
      const before = await getVenue(b.venueId);
      expect(tableX(before?.layoutJson ?? [], "T-01")).not.toBe(25);
      const { event: edited } = await updateVenueLayout(a.id, editedLayout());
      // FIXED (was: the row B points at stored A's edited map):
      // A was repointed at a clone, so B's stored layout is still
      // B's original — and B's own live tables were never touched.
      expect(edited.venueId).not.toBe(b.venueId);
      const after = await getVenue(b.venueId);
      expect(tableX(after?.layoutJson ?? [], "T-01")).not.toBe(25);
      expect(tableX(await listTables(b.id), "T-01")).not.toBe(25);
      // A's edit did land — on A's own clone.
      const clone = await getVenue(edited.venueId);
      expect(tableX(clone?.layoutJson ?? [], "T-01")).toBe(25);
    } finally {
      await deleteEvent(a.id);
      await deleteEvent(b.id);
    }
  });

  it("duplicating B after A's edit builds the copy from B's original layout", async () => {
    const { a, b } = await sharedPair(
      "Hazard Hall B",
      "Hazard Dinner B1",
      "Hazard Dinner B2",
    );
    let dupId: string | undefined;
    try {
      await updateVenueLayout(a.id, editedLayout());
      expect(tableX(await listTables(b.id), "T-01")).not.toBe(25);
      const dup = await duplicateEvent(b.id, {
        name: "Hazard Dinner B copy",
        date: futureDate(),
      });
      dupId = dup.event.id;
      // FIXED (was: the copy's hall was A's edit — the edit crossed
      // from A into a new event through B). The copy now builds from
      // B's untouched stored layout, on B's row.
      expect(tableX(await listTables(dup.event.id), "T-01")).not.toBe(25);
      expect(await getEvent(dup.event.id)).toMatchObject({
        venueId: b.venueId,
      });
    } finally {
      await deleteEvent(a.id);
      await deleteEvent(b.id);
      if (dupId) await deleteEvent(dupId);
    }
  });

  it("seating OFF then ON rebuilds B's own tables from B's original layout", async () => {
    const { a, b } = await sharedPair(
      "Hazard Hall C",
      "Hazard Dinner C1",
      "Hazard Dinner C2",
    );
    try {
      await updateVenueLayout(a.id, editedLayout());
      expect(tableX(await listTables(b.id), "T-01")).not.toBe(25);
      const off = await setEventSeating(b.id, false);
      expect(off.seating).toBe(false);
      const on = await setEventSeating(b.id, true);
      expect(on.seating).toBe(true);
      // FIXED (was: B's own hall was now A's edit — the host of B
      // never touched the map, yet B's tables moved). B rebuilds
      // from its own untouched stored layout.
      expect(tableX(await listTables(b.id), "T-01")).not.toBe(25);
    } finally {
      await deleteEvent(a.id);
      await deleteEvent(b.id);
    }
  });
});
