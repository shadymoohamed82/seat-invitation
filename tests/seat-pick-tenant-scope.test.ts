/**
 * Seat-pick request reads: tenant-scoped joins + bounded list.
 * Same class as the link-resends fix (Inventory30): explicit
 * columns, every JOIN scoped to the request's event, and a LIMIT.
 * A corrupt / pre-composite-FK row naming another event's guest
 * or seat must surface only the fallbacks ("Removed guest", no
 * labels) — never the foreign event's name or seat/table labels —
 * while staying visible so the host can still deny it and the
 * deadline sweep can still settle it. Legitimate rows resolve
 * exactly as before.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { listSeats } from "@/features/seating";
import {
  getHoldRequest,
  listHoldRequests,
  listHoldRequestsForGuest,
  saveGuests,
} from "@/features/guests";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;

async function insertRequest(
  id: string,
  eventId: string,
  guestId: string,
  seatId: string,
  status = "pending",
  createdAt = new Date().toISOString(),
) {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO seat_hold_requests
         (id, event_id, guest_id, seat_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, eventId, guestId, seatId, status, createdAt);
}

describe("seat-pick request tenant scoping", () => {
  it("a corrupt cross-event row never surfaces foreign guest/seat/table labels", async () => {
    const eventA = await makeEvent(`SeatPickScope A ${uniq()}`);
    const eventB = await makeEvent(`SeatPickScope B ${uniq()}`);
    const [foreignGuest] = await saveGuests(eventB.id, [
      { name: "Foreign Secret Name", partySize: 3 },
    ]);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await db
      .prepare(`UPDATE seats SET label = 'ForeignSeatLabel' WHERE id = ?`)
      .run(foreignSeat.id);
    await db
      .prepare(`UPDATE tables SET label = 'ForeignTableLabel' WHERE id = ?`)
      .run(foreignSeat.tableId);
    // Simulate a pre-composite-FK / corrupt legacy row: event A's
    // request naming event B's guest and seat.
    const requestId = `corrupt-${uniq()}`;
    await db.prepare("PRAGMA foreign_keys = OFF").run();
    try {
      await insertRequest(requestId, eventA.id, foreignGuest.id, foreignSeat.id);
    } finally {
      await db.prepare("PRAGMA foreign_keys = ON").run();
    }

    const listed = await listHoldRequests(eventA.id, "pending");
    // Still visible to event A's host (deny/sweep must reach it),
    // but carrying only fallbacks — no foreign data at all.
    expect(listed).toHaveLength(1);
    expect(listed[0].guestName).toBe("Removed guest");
    expect(listed[0].seatLabel).toBe("");
    expect(listed[0].tableLabel).toBe("");
    expect(listed[0].partySize).toBe(1);
    const serialized = JSON.stringify(listed);
    expect(serialized).not.toContain("Foreign Secret Name");
    expect(serialized).not.toContain("ForeignSeatLabel");
    expect(serialized).not.toContain("ForeignTableLabel");

    const one = await getHoldRequest(eventA.id, requestId);
    expect(one?.guestName).toBe("Removed guest");
    expect(one?.seatLabel).toBe("");
    // The foreign guest asking through event A sees no labels either.
    const own = await listHoldRequestsForGuest(eventA.id, foreignGuest.id);
    expect(JSON.stringify(own)).not.toContain("Foreign Secret Name");
    // And event B's own list never gains event A's request.
    expect(await listHoldRequests(eventB.id)).toHaveLength(0);
  });

  it("a legitimate same-event row still resolves name and labels", async () => {
    const event = await makeEvent(`SeatPickScope Legit ${uniq()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Local Guest", partySize: 2 },
    ]);
    const seat = (await listSeats(event.id))[0];
    await insertRequest(`legit-${uniq()}`, event.id, guest.id, seat.id);
    const listed = await listHoldRequests(event.id, "pending");
    expect(listed).toHaveLength(1);
    expect(listed[0].guestName).toBe("Local Guest");
    expect(listed[0].partySize).toBe(2);
    expect(listed[0].seatLabel).toBe(seat.label);
    expect(listed[0].tableLabel).not.toBe("");
    expect(listed[0].status).toBe("pending");
  });

  it("the request list is bounded to the oldest 1000 rows", async () => {
    const event = await makeEvent(`SeatPickScope Bound ${uniq()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Bound Guest", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id))[0];
    const base = Date.now();
    // Multi-row inserts: 1005 sequential awaited inserts took
    // ~21s alone and timed out (30s) under shard load — the
    // bound being proven is the list LIMIT, not insert speed.
    const db = await getDb();
    for (let start = 0; start < 1005; start += 335) {
      const chunk = Array.from(
        { length: Math.min(335, 1005 - start) },
        (_, k) => start + k,
      );
      await db
        .prepare(
          `INSERT INTO seat_hold_requests
             (id, event_id, guest_id, seat_id, status, created_at)
           VALUES ${chunk.map(() => "(?, ?, ?, ?, ?, ?)").join(", ")}`,
        )
        .run(
          ...chunk.flatMap((i) => [
            `bound-${i}-${uniq()}`,
            event.id,
            guest.id,
            seat.id,
            "denied",
            new Date(base + i * 1000).toISOString(),
          ]),
        );
    }
    const listed = await listHoldRequests(event.id);
    expect(listed).toHaveLength(1000);
    // Oldest first — the approval queue's fairness order is kept.
    expect(listed[0].createdAt).toBe(new Date(base).toISOString());
    expect(listed[999].createdAt).toBe(new Date(base + 999_000).toISOString());
  });
});
