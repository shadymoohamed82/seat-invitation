/**
 * Step 9 polish (item 7) — custom-hall re-apply de-duplication.
 *
 * THE BUG (lost in Step 6 when the server apply route was deleted):
 * the client fill files a FRESH custom venue row on every template
 * apply — apply the same template twice and the venues table holds
 * two identical custom halls. POST /api/events now reuses the
 * existing custom venue row when the snapshot matches exactly
 * (name + layout + theme + photo + features), instead of inserting
 * a duplicate.
 *
 * MATCH RULE (exact, all five): a genuinely different layout, a
 * different name, a different theme or a different photo still
 * creates a new row — only a byte-identical snapshot reuses. A
 * fill that omits features matches the row whose stored features
 * are the derived defaults for that layout (what createCustomVenue
 * stores when features are omitted), so old snapshots without a
 * stored feature list dedupe too.
 *
 * NEVER-CARRY (unchanged): reusing the VENUE row carries no event
 * data — the second event is born with zero guests, zero bookings,
 * zero check-ins, its own host secret. The venue row is the hall's
 * definition, not the event's.
 *
 * KNOWN LIMIT (recorded, not hidden): a reused row is SHARED —
 * Duplicate already shares the source event's venueId, and
 * updateVenueLayout mutates the custom venue row in place, so a
 * hall-map edit on one event reshapes the other's stored layout
 * too. That pre-dates this change (Duplicate) and needs its own
 * copy-on-write fix; this round does not touch updateVenueLayout.
 * Teardown deletes scratch events by exact ID. No test data touches
 * the live DB (temp DB via setup.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { deleteEvent, getEvent } from "@/features/events";
import { getDb } from "@/lib/db";
import { listGuests } from "@/features/guests";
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

async function customVenueRows(name: string): Promise<{ id: string }[]> {
  const db = await getDb();
  return (await db
    .prepare(`SELECT id FROM venues WHERE is_custom = 1 AND name = ?`)
    .all(name)) as { id: string }[];
}

describe("Step 9 item 7 — custom-venue re-apply dedupe", () => {
  it("re-applying the same custom hall reuses the venue row (one row, two events)", async () => {
    const hall = "Dedupe Hall A";
    const body = (eventName: string) => ({
      name: eventName,
      date: futureDate(),
      customVenue: {
        name: hall,
        layout: layout8(),
        theme: THEME,
        features: [STAGE_FEATURE, ENTRANCE_FEATURE, DANCE_FLOOR_FEATURE],
      },
    });
    const first = await postCreate(body("Dedupe Dinner One"));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const second = await postCreate(body("Dedupe Dinner Two"));
    expect(second.status).toBe(201);
    const secondBody = await second.json();
    try {
      // Same hall row, two different events.
      expect(secondBody.event.venueId).toBe(firstBody.event.venueId);
      expect(secondBody.event.id).not.toBe(firstBody.event.id);
      expect((await customVenueRows(hall)).map((r) => r.id)).toEqual([
        firstBody.event.venueId,
      ]);
      // Never-carry: the second event is born empty — no guests,
      // no bookings, its own secret. (listGuests is empty; the
      // event row itself carries no guest data.)
      expect(await listGuests(secondBody.event.id)).toEqual([]);
      expect(await getEvent(secondBody.event.id)).toMatchObject({
        venueId: firstBody.event.venueId,
      });
    } finally {
      await deleteEvent(firstBody.event.id);
      await deleteEvent(secondBody.event.id);
    }
  });

  it("a genuinely different layout still creates a new venue row", async () => {
    const hall = "Dedupe Hall B";
    const moved = layout8().map((t, i) =>
      i === 0 ? { ...t, x: 25 } : t,
    );
    const first = await postCreate({
      name: "Dedupe Moved One",
      date: futureDate(),
      customVenue: { name: hall, layout: layout8(), theme: THEME },
    });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const second = await postCreate({
      name: "Dedupe Moved Two",
      date: futureDate(),
      customVenue: { name: hall, layout: moved, theme: THEME },
    });
    expect(second.status).toBe(201);
    const secondBody = await second.json();
    try {
      expect(secondBody.event.venueId).not.toBe(firstBody.event.venueId);
      expect((await customVenueRows(hall)).map((r) => r.id).sort()).toEqual(
        [firstBody.event.venueId, secondBody.event.venueId].sort(),
      );
    } finally {
      await deleteEvent(firstBody.event.id);
      await deleteEvent(secondBody.event.id);
    }
  });

  it("the same layout under a different name is a different hall", async () => {
    const layout = layout8();
    const first = await postCreate({
      name: "Dedupe Named One",
      date: futureDate(),
      customVenue: { name: "Dedupe Hall C1", layout, theme: THEME },
    });
    const second = await postCreate({
      name: "Dedupe Named Two",
      date: futureDate(),
      customVenue: { name: "Dedupe Hall C2", layout, theme: THEME },
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstBody = await first.json();
    const secondBody = await second.json();
    try {
      expect(secondBody.event.venueId).not.toBe(firstBody.event.venueId);
    } finally {
      await deleteEvent(firstBody.event.id);
      await deleteEvent(secondBody.event.id);
    }
  });

  it("the same layout with a different theme is a different hall", async () => {
    const layout = layout8();
    const otherTheme = { ...THEME, gold: "#D4AF37" };
    const first = await postCreate({
      name: "Dedupe Themed One",
      date: futureDate(),
      customVenue: { name: "Dedupe Hall D", layout, theme: THEME },
    });
    const second = await postCreate({
      name: "Dedupe Themed Two",
      date: futureDate(),
      customVenue: { name: "Dedupe Hall D", layout, theme: otherTheme },
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstBody = await first.json();
    const secondBody = await second.json();
    try {
      expect(secondBody.event.venueId).not.toBe(firstBody.event.venueId);
    } finally {
      await deleteEvent(firstBody.event.id);
      await deleteEvent(secondBody.event.id);
    }
  });

  it("a fill without features dedupes against the derived-defaults row", async () => {
    const hall = "Dedupe Hall E";
    const body = (eventName: string) => ({
      name: eventName,
      date: futureDate(),
      customVenue: { name: hall, layout: layout8(), theme: THEME },
    });
    const first = await postCreate(body("Dedupe Bare One"));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const second = await postCreate(body("Dedupe Bare Two"));
    expect(second.status).toBe(201);
    const secondBody = await second.json();
    try {
      expect(secondBody.event.venueId).toBe(firstBody.event.venueId);
      expect((await customVenueRows(hall)).map((r) => r.id)).toEqual([
        firstBody.event.venueId,
      ]);
    } finally {
      await deleteEvent(firstBody.event.id);
      await deleteEvent(secondBody.event.id);
    }
  });
});
