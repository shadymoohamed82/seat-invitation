/**
 * Inventory39 lane D — 3D/cost/security sibling sweep.
 *
 * 1. Door-rush capacity: the separated-hall free-seat count joined
 *    seats to tables on table_id alone. A corrupt seat in event A
 *    pointing at event B's table (section "men") counted as a free
 *    men's seat in A, so door-admits could admit a walk-in past a
 *    full hall. The join must bind both sides (t.event_id =
 *    s.event_id), like every other seat/table join.
 * 2. AI create prompt: template names were capped (C8, 20 x 120)
 *    but the venue list in the same prompt was joined unbounded.
 *    Built-ins are 6 today, so capping the builder at the same
 *    20 x 120 changes nothing legitimate; server-side venue
 *    resolution still searches the full list.
 * 3. Door still-outside poll: 3 s forever, even 12 h+ after the
 *    event (a forgotten unlocked tablet paid the guest-list query
 *    1200x/hour indefinitely). It now rides phasePollBaseMs with
 *    urgent=true: 3 s through the night (live surface unchanged),
 *    stopped 12 h after start. The initial load on unlock still
 *    renders finished-event history.
 * 4. Remaining one-sided joins in the same class, pinned scoped:
 *    panel-context seat_count, seat-pick table label, demo-sample
 *    seat lookup.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { updateEventSettings } from "@/features/events";
import { recordWalkIn } from "@/features/door-rush";
import { listSeats, listTables } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { validateHallSections } from "@/lib/shared/hall-sections";
import { buildCreatePrompt } from "@/lib/ai-create-merge";
import type { Venue } from "@/lib/types";

await useTempDb();

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: null, gateEn: "", gateAr: "", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: null, gateEn: "", gateAr: "", noteEn: "", noteAr: "" },
] as const;

async function twoHallDoorAdmits(name: string) {
  const ev = await makeEvent(name);
  await updateEventSettings(ev.id, {
    hallSections: validateHallSections(SECTIONS),
    walkinPolicy: "door-admits",
  } as never);
  return ev;
}

describe("door-rush free-seat count binds the table to the seat's event", () => {
  it("a corrupt seat pointing at a foreign men's table does not create capacity", async () => {
    const evA = await twoHallDoorAdmits(`Inv39 rush A ${Date.now()}`);
    const evB = await makeEvent(`Inv39 rush B ${Date.now()}`);
    const db = await getDb();
    const tablesA = await listTables(evA.id);
    const tablesB = await listTables(evB.id);
    // A's men's hall exists (one table assigned), B's table is
    // labelled men's in B.
    await db.prepare(`UPDATE tables SET section_id = 'men' WHERE id = ?`).run(tablesA[0].id);
    await db.prepare(`UPDATE tables SET section_id = 'men' WHERE id = ?`).run(tablesB[0].id);
    // A's hall is full: every A seat booked, except one corrupt
    // FREE seat whose table pointer names B's men's table.
    await db.prepare(`UPDATE seats SET status = 'BOOKED' WHERE event_id = ?`).run(evA.id);
    const corrupt = (await listSeats(evA.id))[0];
    // Legacy/pre-composite-FK row: fresh schema forbids storing it,
    // older databases may already hold it (seat-pick precedent).
    await db.prepare("PRAGMA foreign_keys = OFF").run();
    try {
      await db
        .prepare(`UPDATE seats SET status = 'FREE', table_id = ? WHERE id = ?`)
        .run(tablesB[0].id, corrupt.id);
    } finally {
      await db.prepare("PRAGMA foreign_keys = ON").run();
    }

    const w = await recordWalkIn(evA.id, {
      name: "Overflow Walker",
      partySize: 1,
      operationId: newOperationId(),
      scannedAt: new Date().toISOString(),
      sectionId: "men",
    });
    // No real free men's seat in A: pending for capacity, never
    // admitted on the foreign table's section.
    expect(w.outcome).toBe("pending");
    expect(w.reason).toBe("capacity");
  });

  it("a legitimate free seat in the hall still admits (control)", async () => {
    const ev = await twoHallDoorAdmits(`Inv39 rush legit ${Date.now()}`);
    const db = await getDb();
    const tables = await listTables(ev.id);
    await db.prepare(`UPDATE tables SET section_id = 'men' WHERE id = ?`).run(tables[0].id);
    const w = await recordWalkIn(ev.id, {
      name: "Legit Walker",
      partySize: 1,
      operationId: newOperationId(),
      scannedAt: new Date().toISOString(),
      sectionId: "men",
    });
    expect(w.outcome).toBe("admitted");
  });
});

const venue = (i: number, name = `Hall-${i}`): Venue =>
  ({ id: `v-${i}`, name, capacity: 100 } as Venue);
const createPrompt = (venues: Venue[]) =>
  buildCreatePrompt(
    "Wedding in June",
    {},
    {
      venues,
      defaultVenueId: null,
      templateNames: [],
      organizerName: null,
      now: new Date("2026-12-24T10:00:00Z"),
    },
    "en",
  );
const hallLine = (venues: Venue[]) => {
  const lines = createPrompt(venues).split("\n");
  const head = lines.findIndex((l) => l.includes("Halls the host can pick"));
  return head >= 0 ? (lines[head + 1] ?? "") : "";
};

describe("AI create prompt: venue-list input cap (template-cap sibling)", () => {
  it("the real built-in-sized list (<=20) is unchanged", () => {
    const line = hallLine([venue(0, "Grand Hall"), venue(1, "Garden Terrace")]);
    expect(line).toContain("Grand Hall — 100; Garden Terrace — 100");
  });

  it("caps count at 20, keeping the first venues", () => {
    const line = hallLine(Array.from({ length: 100 }, (_, i) => venue(i)));
    expect(line).toContain("Hall-0");
    expect(line).toContain("Hall-19");
    expect(line).not.toContain("Hall-20");
    expect(line).not.toContain("Hall-99");
  });

  it("bounds the line even with max-length names", () => {
    const venues = Array.from({ length: 100 }, (_, i) => venue(i, "x".repeat(500)));
    // 20 names x 120 chars + " — 100; " separators + fixed prefix.
    expect(hallLine(venues).length).toBeLessThanOrEqual(20 * 130 + 60);
  });

  it("no venues still reads as no halls", () => {
    expect(createPrompt([])).toContain("No halls.");
  });
});

describe("door poll stops after the event; join siblings stay scoped", () => {
  it("door still-outside poll is phase-aware with urgent 3s (stops +12h)", () => {
    const door = fs.readFileSync("src/features/door/door-view.tsx", "utf8");
    expect(door).toContain("phasePollBaseMs(eventDateRef.current, Date.now(), true)");
    expect(door).not.toContain("{ baseMs: 3000 }");
  });

  it("panel-context seat_count only counts this event's seats", () => {
    const src = fs.readFileSync("src/app/api/ai/panel-context/route.ts", "utf8");
    expect(src).toContain(
      "SELECT COUNT(*) FROM seats s WHERE s.booked_by_guest_id = g.id AND s.event_id = g.event_id",
    );
  });

  it("seat-pick table label read is bound to the guest's event", () => {
    const src = fs.readFileSync("src/features/guests/seat-pick-requests.ts", "utf8");
    expect(src).toContain(
      "SELECT label FROM tables WHERE id = ? AND event_id = ?",
    );
  });

  it("demo-sample seat lookup binds the table to the seat's event", () => {
    const src = fs.readFileSync("src/features/demo-samples/index.ts", "utf8");
    expect(src).toContain(
      "JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id",
    );
  });
});
