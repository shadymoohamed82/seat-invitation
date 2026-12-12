/**
 * Copy-on-write for shared custom venue rows (Step 9 item 7 fix).
 *
 * The dedupe reuse and Duplicate both leave two events pointing at
 * ONE custom venue row. A hall-map edit on event A must not reshape
 * event B's stored hall: when the row is shared, the edit clones
 * the row first, repoints ONLY this event at the clone, then mutates
 * the clone — all inside the edit's transaction, so a concurrent
 * edit cannot interleave. A row referenced by exactly one event is
 * still mutated in place (no clone, no extra row). Built-in venues
 * are never cloned and never mutated by this path (updateVenueLayout
 * refuses them outright).
 *
 * Written test-first: every test below FAILED against the
 * pre-fix code (the shared-row hazard proved in
 * polish-step9-custom-venue-dedupe-hazard.test.ts) and passes
 * with copy-on-write. Teardown deletes scratch events by exact ID.
 * No test data touches the live DB (temp DB via setup.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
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

async function createCustomEvent(name: string, hall: string) {
  const res = await postCreate({
    name,
    date: futureDate(),
    customVenue: {
      name: hall,
      layout: layout8(),
      theme: THEME,
      features: [STAGE_FEATURE, ENTRANCE_FEATURE, DANCE_FLOOR_FEATURE],
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()).event as { id: string; venueId: string };
}

async function countCustomVenues(): Promise<number> {
  const db = await getDb();
  const found = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM venues WHERE is_custom = 1`)
      .get(),
  );
  return found?.n ?? 0;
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

describe("copy-on-write — shared custom venue row", () => {
  it("Duplicate path: editing A's map clones the row; B keeps its own hall", async () => {
    const a = await createCustomEvent("COW Dinner A1", "COW Hall A");
    const dup = await duplicateEvent(a.id, {
      name: "COW Dinner A2",
      date: futureDate(),
    });
    const b = { id: dup.event.id, venueId: dup.event.venueId };
    // Precondition: Duplicate shares the source event's venueId.
    expect(b.venueId).toBe(a.venueId);
    const venuesBefore = await countCustomVenues();
    try {
      const before = await getVenue(b.venueId);
      expect(tableX(before?.layoutJson ?? [], "T-01")).not.toBe(25);
      const { event: edited } = await updateVenueLayout(a.id, editedLayout());
      // Only A moved: A now points at a fresh clone, B still points
      // at the original row.
      expect(edited.venueId).not.toBe(a.venueId);
      expect((await getEvent(b.id))?.venueId).toBe(a.venueId);
      expect(await countCustomVenues()).toBe(venuesBefore + 1);
      // The clone carries the same hall data, with A's edit.
      const clone = await getVenue(edited.venueId);
      expect(clone?.name).toBe("COW Hall A");
      expect(tableX(clone?.layoutJson ?? [], "T-01")).toBe(25);
      // B's stored layout is untouched by A's edit.
      const after = await getVenue(b.venueId);
      expect(tableX(after?.layoutJson ?? [], "T-01")).not.toBe(25);
      // …and B's rebuilds still read B's original hall.
      const dupB = await duplicateEvent(b.id, {
        name: "COW Dinner A2 copy",
        date: futureDate(),
      });
      try {
        expect(tableX(await listTables(dupB.event.id), "T-01")).not.toBe(25);
        expect(dupB.event.venueId).toBe(b.venueId);
      } finally {
        await deleteEvent(dupB.event.id);
      }
      await setEventSeating(b.id, false);
      await setEventSeating(b.id, true);
      expect(tableX(await listTables(b.id), "T-01")).not.toBe(25);
      // A's own live map is the edit.
      expect(tableX(await listTables(a.id), "T-01")).toBe(25);
    } finally {
      await deleteEvent(a.id);
      await deleteEvent(b.id);
    }
  });

  it("template re-apply path: editing A's map clones the row; B keeps its own hall", async () => {
    const a = await createCustomEvent("COW Dinner B1", "COW Hall B");
    const b = await createCustomEvent("COW Dinner B2", "COW Hall B");
    // Precondition: the dedupe reuse left both events on one row.
    expect(b.venueId).toBe(a.venueId);
    try {
      await updateVenueLayout(a.id, editedLayout());
      const after = await getVenue(b.venueId);
      expect(tableX(after?.layoutJson ?? [], "T-01")).not.toBe(25);
      expect((await getEvent(a.id))?.venueId).not.toBe(b.venueId);
      const dupB = await duplicateEvent(b.id, {
        name: "COW Dinner B2 copy",
        date: futureDate(),
      });
      try {
        expect(tableX(await listTables(dupB.event.id), "T-01")).not.toBe(25);
      } finally {
        await deleteEvent(dupB.event.id);
      }
      await setEventSeating(b.id, false);
      await setEventSeating(b.id, true);
      expect(tableX(await listTables(b.id), "T-01")).not.toBe(25);
    } finally {
      await deleteEvent(a.id);
      await deleteEvent(b.id);
    }
  });

  it("single-event case: the row is still mutated in place — no clone", async () => {
    const a = await createCustomEvent("COW Dinner C1", "COW Hall C");
    const venuesBefore = await countCustomVenues();
    try {
      const { event: edited } = await updateVenueLayout(a.id, editedLayout());
      // Same venue row — no clone was created.
      expect(edited.venueId).toBe(a.venueId);
      expect(await countCustomVenues()).toBe(venuesBefore);
      const after = await getVenue(a.venueId);
      expect(tableX(after?.layoutJson ?? [], "T-01")).toBe(25);
      expect(tableX(await listTables(a.id), "T-01")).toBe(25);
    } finally {
      await deleteEvent(a.id);
    }
  });

  it("built-in venue: the edit is refused and no custom row appears", async () => {
    const { makeEvent } = await import("./setup");
    const event = await makeEvent("COW Built-in Dinner");
    const venuesBefore = await countCustomVenues();
    try {
      await expect(updateVenueLayout(event.id, editedLayout())).rejects.toThrow(
        "Only a custom hall's map can be changed.",
      );
      expect(await countCustomVenues()).toBe(venuesBefore);
      expect((await getEvent(event.id))?.venueId).toBe("grand-hall");
    } finally {
      await deleteEvent(event.id);
    }
  });
});
