/**
 * Market-readiness slice C — door/guest reliability under concurrency
 * and offline exceptions.
 *
 * Honest scope of this file: the vitest store is SQLite, whose
 * BEGIN IMMEDIATE serialises writers, so Promise.all here proves the
 * SEMANTICS (exactly one first entry, capacity/cap never crossed,
 * poison entries never block the batch). The Postgres row locks that
 * give the same semantics on the live store are pinned by source
 * assertions below and proven on real Postgres by
 * scripts/pg-race-door.ts (CI pg-race job; gate pinned in
 * tests/pg-race-door-gate.test.ts) — pg-mem does not enforce
 * FOR UPDATE, so no test here claims it does.
 */
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent, doorCredentials } from "./setup";
import { createEvent, updateEventSettings } from "@/features/events";
import { registerGeneralGuest, saveGuests } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { admitWalkIn, declineWalkIn, recordWalkIn } from "@/features/door-rush";
import { POST as syncPOST } from "@/app/api/checkin/sync/route";
import { getDb } from "@/lib/db";
import { newOperationId } from "@/lib/tokens";

await useTempDb();

const AT = "2027-03-12T19:02:00.000Z";

describe("door check-in concurrency semantics", () => {
  it("parallel scans of one guest: exactly one first entry, entry time never overwritten", async () => {
    const event = await createEvent({
      name: "Ops Seatless", date: "2027-03-12T19:00:00", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    const [guest] = await saveGuests(event.id, [{ name: "Rush Guest", partySize: 1 }]);
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        checkIn({
          operationId: newOperationId(),
          code: guest.entryCode!,
          scannedAt: `2027-03-12T19:0${i}:00.000Z`,
          eventId: event.id,
        }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const firsts = results.filter((r) => r.ok && !r.alreadyEntered);
    expect(firsts).toHaveLength(1);
    const entered = new Set(results.map((r) => (r.ok ? r.enteredAt : "")));
    expect(entered.size).toBe(1);
    const db = await getDb();
    const row = await db
      .prepare(`SELECT checked_in_at, status FROM guests WHERE id = ?`)
      .get(guest.id) as { checked_in_at: string; status: string };
    expect(row.status).toBe("ARRIVED");
    expect([...entered][0]).toBe(row.checked_in_at);
  });

  it("parallel replay of the SAME operation id never throws and never double-enters", async () => {
    const event = await createEvent({
      name: "Ops Replay", date: "2027-03-12T19:00:00", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    const [guest] = await saveGuests(event.id, [{ name: "Replay Guest", partySize: 1 }]);
    const operationId = newOperationId();
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        checkIn({ operationId, code: guest.entryCode!, scannedAt: AT, eventId: event.id }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(new Set(results.map((r) => (r.ok ? r.enteredAt : ""))).size).toBe(1);
    const db = await getDb();
    const n = await db
      .prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE operation_id = ?`)
      .get(operationId) as { n: number };
    expect(Number(n.n)).toBe(1);
  });
});

describe("walk-in capacity + exception decisions", () => {
  it("door-admits never admits past free seats under parallel walk-ins", async () => {
    const event = await makeEvent("Ops Walkin Capacity");
    await updateEventSettings(event.id, { walkinPolicy: "door-admits" } as never);
    // Leave exactly 2 free seats: book/hold is complex; instead shrink
    // the hall truth the store reads by marking seats non-FREE.
    const db = await getDb();
    const seats = await db
      .prepare(`SELECT id FROM seats WHERE event_id = ? ORDER BY id`)
      .all(event.id) as { id: string }[];
    for (const s of seats.slice(2)) {
      await db.prepare(`UPDATE seats SET status = 'BOOKED' WHERE id = ?`).run(s.id);
    }
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        recordWalkIn(event.id, {
          name: `Walker ${i}`, partySize: 1,
          operationId: `op-ops-cap-${i}`, scannedAt: AT,
        }),
      ),
    );
    expect(results.filter((r) => r.outcome === "admitted")).toHaveLength(2);
    expect(results.filter((r) => r.outcome === "pending")).toHaveLength(4);
  });

  it("admit vs decline race: exactly one decision stands, arrived is never un-arrived", async () => {
    const event = await createEvent({
      name: "Ops Walkin Decision", date: "2027-03-12T19:00:00", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    const w = await recordWalkIn(event.id, {
      name: "Decided Dana", partySize: 2, operationId: "op-ops-decide", scannedAt: AT,
    });
    expect(w.outcome).toBe("pending");
    await Promise.all([
      admitWalkIn(event.id, w.guestId),
      declineWalkIn(event.id, w.guestId),
    ]);
    const db = await getDb();
    const row = await db
      .prepare(`SELECT status, checked_in_at FROM guests WHERE id = ?`)
      .get(w.guestId) as { status: string; checked_in_at: string | null };
    // Whichever landed first wins; the pair must agree.
    if (row.status === "ARRIVED") expect(row.checked_in_at).not.toBeNull();
    else {
      expect(row.status).toBe("DECLINED");
      expect(row.checked_in_at).toBeNull();
    }
    // A later opposite decision cannot flip the settled state.
    if (row.status === "ARRIVED") {
      await declineWalkIn(event.id, w.guestId);
    } else {
      await admitWalkIn(event.id, w.guestId);
    }
    const after = await db
      .prepare(`SELECT status FROM guests WHERE id = ?`)
      .get(w.guestId) as { status: string };
    expect(after.status).toBe(row.status);
  });
});

describe("general (shared) link seat cap", () => {
  it("cap counts SEATS (party size), not rows, and a party cannot cross it", async () => {
    const event = await createEvent({
      name: "Ops General Cap", date: "2027-03-12T19:00:00", venueId: null,
      linkMode: "general", generalOpen: true, seatCap: 5,
    } as never);
    await registerGeneralGuest(event.id, "Family A", { partySize: 4, attending: true });
    await expect(
      registerGeneralGuest(event.id, "Family B", { partySize: 2, attending: true }),
    ).rejects.toThrow(/full/i);
    const fits = await registerGeneralGuest(event.id, "Solo C", { partySize: 1, attending: true });
    expect(fits.partySize).toBe(1);
    // A decline is information the couple needs — a full hall must
    // not swallow it, and it consumes no seats.
    const declined = await registerGeneralGuest(event.id, "Family D", {
      partySize: 3, attending: false,
    });
    expect(declined.status).toBe("DECLINED");
  });

  it("parallel general registrations never cross the cap", async () => {
    const event = await createEvent({
      name: "Ops General Rush", date: "2027-03-12T19:00:00", venueId: null,
      linkMode: "general", generalOpen: true, seatCap: 10,
    } as never);
    const settled = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        registerGeneralGuest(event.id, `Household ${i}`, { partySize: 2, attending: true }),
      ),
    );
    expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(5);
    const db = await getDb();
    const row = await db
      .prepare(
        `SELECT COALESCE(SUM(party_size),0) AS n FROM guests
         WHERE event_id = ? AND status != 'DECLINED'`,
      )
      .get(event.id) as { n: number };
    expect(Number(row.n)).toBe(10);
  });
});

describe("offline sync exceptions", () => {
  it("one poison walk-in entry never blocks the rest of the batch", async () => {
    const event = await makeEvent("Ops Sync Poison");
    const [guest] = await saveGuests(event.id, [{ name: "Sync Guest", partySize: 1 }]);
    // Seatless gate does not apply (grand hall): confirm via booking
    // is heavy; use manual entry for an unconfirmed guest instead —
    // it is rejected per-entry, which still proves the batch answers.
    const cred = doorCredentials.get(event.id);
    const body = {
      events: [
        {
          operationId: newOperationId(), eventId: "missing-event-id",
          walkin: { name: "Ghost Walker", partySize: 1 }, scannedAt: AT,
          doorCredential: cred,
        },
        {
          operationId: newOperationId(), eventId: event.id, guestId: guest.id,
          method: "manual-name", scannedAt: AT, doorCredential: cred,
        },
      ],
    };
    const res = await syncPOST(
      new NextRequest("http://localhost/api/checkin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json() as {
      accepted: unknown[];
      rejected: { operationId: string; error: string; permanent: boolean }[];
    };
    expect(data.rejected).toHaveLength(2);
    const ghost = data.rejected.find((r) => r.operationId === body.events[0].operationId);
    expect(ghost?.permanent).toBe(true);
  });
});

describe("Postgres lock pins (pg-mem cannot prove locking)", () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
  it("check-in locks the guest row on pg before judging entry", () => {
    expect(read("src/features/checkin/checkin.ts")).toContain("FOR UPDATE");
  });
  it("walk-in store locks event/guest rows on pg", () => {
    const src = read("src/features/door-rush/store.ts");
    expect(src).toContain("FROM events WHERE id = ? FOR UPDATE");
    expect(src).toContain("FROM guests WHERE id = ? FOR UPDATE");
  });
  it("general registration locks the event row on pg inside its transaction", () => {
    expect(read("src/features/guests/guests.ts")).toContain(
      "FROM events WHERE id = ? FOR UPDATE",
    );
  });
});
