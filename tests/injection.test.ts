/**
 * SQL-injection attempts — proving the booking engine is structurally
 * safe, not just lucky.
 *
 * Every database query in src/lib uses `?` placeholders (see the audit in
 * REPORT.md). These tests fire classic injection payloads at every
 * string that reaches SQL — guest names, tokens, entry codes, meals —
 * and prove three things:
 *   1. the tables survive (no DROP/DELETE ever executes),
 *   2. the payload is stored/displayed as harmless literal text,
 *   3. the lookup fails closed (null / NOT_FOUND), never matches a guest.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { saveGuests, getGuestById, getGuestByToken, getGuestByEntryCode } from "@/lib/guests";
import { holdSeat, confirmBooking } from "@/lib/booking";
import { listSeats } from "@/lib/events";
import { checkIn } from "@/lib/checkin";
import { nameSchema } from "@/lib/sanitize";

useTempDb();

function tablesExist(): boolean {
  const rows = getDb()
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('guests', 'bookings', 'seats', 'events')`,
    )
    .all() as { name: string }[];
  return rows.length === 4;
}

describe("SQL injection is impossible", () => {
  it("a guest name carrying DROP TABLE is stored as harmless text", () => {
    const event = makeEvent(`Injection dinner ${Date.now()}`);
    const payload = `'; DROP TABLE guests; --`;
    const [guest] = saveGuests(event.id, [{ name: payload, partySize: 1 }]);
    expect(tablesExist()).toBe(true);
    const stored = getGuestById(guest.id);
    expect(stored?.name).toBe(payload);
    // The guest count is exactly what we saved — nothing was deleted.
    const count = getDb()
      .prepare(`SELECT COUNT(*) AS c FROM guests WHERE event_id = ?`)
      .get(event.id) as { c: number };
    expect(count.c).toBe(1);
  });

  it("a token carrying OR 1=1 matches no guest", () => {
    const event = makeEvent(`Token injection ${Date.now()}`);
    saveGuests(event.id, [{ name: "Real Guest", partySize: 1 }]);
    expect(getGuestByToken(`' OR '1'='1`)).toBeUndefined();
    expect(getGuestByToken(`' OR 1=1 --`)).toBeUndefined();
    expect(getGuestByToken(`x' UNION SELECT * FROM guests --`)).toBeUndefined();
    expect(tablesExist()).toBe(true);
  });

  it("an entry code carrying SQL checks in nobody and breaks nothing", () => {
    const event = makeEvent(`Code injection ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Door Guest", partySize: 1 }]);
    const result = checkIn({
      operationId: `op-injection-${Date.now()}`,
      code: `'; DROP TABLE guests; --`,
      scannedAt: new Date().toISOString(),
      deviceLabel: "door",
    });
    expect(result.ok).toBe(false);
    expect(tablesExist()).toBe(true);
    // The real guest is untouched and still checkable-in.
    expect(getGuestById(guest.id)?.checkedInAt).toBeNull();
    expect(getGuestByEntryCode(guest.entryCode!)?.id).toBe(guest.id);
  });

  it("a meal carrying SQL is stored as literal text, tables survive", () => {
    const event = makeEvent(`Meal injection ${Date.now()}`);
    const seatId = listSeats(event.id)[0].id;
    const [guest] = saveGuests(event.id, [{ name: "Hungry Guest", partySize: 1 }]);
    holdSeat(guest.id, seatId);
    const payload = `Meat'; DELETE FROM bookings; --`;
    const result = confirmBooking(guest.id, payload, null);
    expect(result.seats).toHaveLength(1);
    expect(getGuestById(guest.id)?.meal).toBe(payload);
    expect(tablesExist()).toBe(true);
    const bookings = getDb()
      .prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
      .get(seatId) as { c: number };
    expect(bookings.c).toBe(1);
  });

  it("a name that is only markup is rejected by validation, not stored", () => {
    expect(nameSchema.safeParse(`<script>alert(1)</script>`).success).toBe(false);
    expect(nameSchema.safeParse(`<img src=x onerror=alert(1)>`).success).toBe(false);
    // A real name with markup around it is cleaned, not rejected.
    const cleaned = nameSchema.safeParse(`<b>Ahmed</b> Hassan`);
    expect(cleaned.success).toBe(true);
    if (cleaned.success) expect(cleaned.data).toBe("Ahmed Hassan");
  });
});
