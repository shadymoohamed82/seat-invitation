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
import { saveGuests, getGuestById, getGuestByToken, getGuestByEntryCode } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { listSeats } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { nameSchema } from "@/lib/sanitize";

await useTempDb();

async function tablesExist(): Promise<boolean> {
  const rows = await (await getDb()).prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('guests', 'bookings', 'seats', 'events')`,
    )
    .all() as { name: string }[];
  return rows.length === 4;
}

describe("SQL injection is impossible", () => {
  it("a guest name carrying DROP TABLE is stored as harmless text", async () => {
    const event = await makeEvent(`Injection dinner ${Date.now()}`);
    const payload = `'; DROP TABLE guests; --`;
    const [guest] = await saveGuests(event.id, [{ name: payload, partySize: 1 }]);
    expect(await tablesExist()).toBe(true);
    const stored = await getGuestById(guest.id);
    expect(stored?.name).toBe(payload);
    // The guest count is exactly what we saved — nothing was deleted.
    const count = await (await getDb()).prepare(`SELECT COUNT(*) AS c FROM guests WHERE event_id = ?`)
      .get(event.id) as { c: number };
    expect(count.c).toBe(1);
  });

  it("a token carrying OR 1=1 matches no guest", async () => {
    const event = await makeEvent(`Token injection ${Date.now()}`);
    await saveGuests(event.id, [{ name: "Real Guest", partySize: 1 }]);
    expect(await getGuestByToken(`' OR '1'='1`)).toBeUndefined();
    expect(await getGuestByToken(`' OR 1=1 --`)).toBeUndefined();
    expect(await getGuestByToken(`x' UNION SELECT * FROM guests --`)).toBeUndefined();
    expect(await tablesExist()).toBe(true);
  });

  it("an entry code carrying SQL checks in nobody and breaks nothing", async () => {
    const event = await makeEvent(`Code injection ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Door Guest", partySize: 1 }]);
    const result = await checkIn({
      operationId: `op-injection-${Date.now()}`,
      code: `'; DROP TABLE guests; --`,
      scannedAt: new Date().toISOString(),
      deviceLabel: "door",
    });
    expect(result.ok).toBe(false);
    expect(await tablesExist()).toBe(true);
    // The real guest is untouched and still checkable-in.
    expect((await getGuestById(guest.id))?.checkedInAt).toBeNull();
    expect((await getGuestByEntryCode(guest.entryCode!))?.id).toBe(guest.id);
  });

  it("a meal carrying SQL is stored as literal text, tables survive", async () => {
    const event = await makeEvent(`Meal injection ${Date.now()}`);
    const seatId = (await listSeats(event.id))[0].id;
    const [guest] = await saveGuests(event.id, [{ name: "Hungry Guest", partySize: 1 }]);
    await holdSeat(guest.id, seatId);
    const payload = `Meat'; DELETE FROM bookings; --`;
    const result = await confirmBooking(guest.id, payload, null);
    expect(result.seats).toHaveLength(1);
    expect((await getGuestById(guest.id))?.meal).toBe(payload);
    expect(await tablesExist()).toBe(true);
    const bookings = await (await getDb()).prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
      .get(seatId) as { c: number };
    expect(bookings.c).toBe(1);
  });

  it("a name that is only markup is rejected by validation, not stored", async () => {
    expect(nameSchema.safeParse(`<script>alert(1)</script>`).success).toBe(false);
    expect(nameSchema.safeParse(`<img src=x onerror=alert(1)>`).success).toBe(false);
    // A real name with markup around it is cleaned, not rejected.
    const cleaned = nameSchema.safeParse(`<b>Ahmed</b> Hassan`);
    expect(cleaned.success).toBe(true);
    if (cleaned.success) expect(cleaned.data).toBe("Ahmed Hassan");
  });
});
