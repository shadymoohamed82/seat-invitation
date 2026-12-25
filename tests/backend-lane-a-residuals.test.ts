/**
 * Backend lane A residuals (2026-12-25) — judged, fail-first:
 * 1. sweepDeadlineRequests was N+1 in both dispositions: decline
 *    paid decideHoldRequest's SELECT + UPDATE + joined re-read per
 *    pending request (3N); approve-clean additionally reloaded the
 *    whole flag context (flagHoldRequest) and the full guest row
 *    (getGuestById, SELECT *) per request. Decline must settle in
 *    ONE batched UPDATE; approve-clean must judge from ONE flag
 *    batch + ONE guest-status read, while a keep-apart clash an
 *    approval earlier in the same sweep creates still declines the
 *    later request with the keep-apart reason (sequential outcome).
 * 2. decideBulk "decline-all" was the same 3N. It must batch the
 *    same way, preserving decided_at semantics: timestamps are
 *    generated per row in pending (oldest-first) order, so they
 *    stay non-decreasing in that order — the only property any
 *    consumer (latest-decided sort, MAX fingerprint) can observe —
 *    and a row the host already decided is never rewritten.
 * 3. SELECT * hot paths with a provably-safe projection:
 *    decideHoldRequest (status/guest/seat only), the phone-resend
 *    candidate scan (id/name/phone for every phoned guest, full
 *    row only for the unique winner — tokens/answers of the whole
 *    event no longer load), suggestSeating's unseated load
 *    (id/name/party_size/group_name/access_request only).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, getDb, type DbAdapter } from "@/lib/db";
import { updateEventSettings } from "@/features/events";
import { addKeepApart, declineInvitation, listSeats, suggestSeating } from "@/features/seating";
import {
  createHoldRequest,
  decideBulk,
  decideHoldRequest,
  findGuestForResend,
  getHoldRequest,
  listHoldRequests,
  saveGuests,
  sweepDeadlineRequests,
} from "@/features/guests";

await useTempDb();

let sharedWrapper: DbAdapter | null = null;
let captured: string[] = [];
async function capturing<T>(fn: () => Promise<T>): Promise<{ result: T; sqls: string[] }> {
  const real = await getDb();
  if (!sharedWrapper) {
    const wrapper: DbAdapter = {
      kind: real.kind,
      prepare(sql: string) {
        const stmt = real.prepare(sql);
        return {
          run: async (...p: unknown[]) => { captured.push(sql); return stmt.run(...p); },
          get: async (...p: unknown[]) => { captured.push(sql); return stmt.get(...p); },
          all: async (...p: unknown[]) => { captured.push(sql); return stmt.all(...p); },
        };
      },
      exec: (sql: string) => real.exec(sql),
      close: async () => { /* the real adapter outlives the wrapper */ },
    };
    sharedWrapper = wrapper;
  }
  await __setDbForTests(sharedWrapper);
  await getDb();
  captured = [];
  try {
    const result = await fn();
    return { result, sqls: captured };
  } finally {
    await __setDbForTests(null);
  }
}

const countMatching = (sqls: string[], re: RegExp) =>
  sqls.filter((s) => re.test(s)).length;

async function approvalEvent(name: string) {
  const event = await makeEvent(`${name} ${Date.now()}-${Math.random()}`);
  await updateEventSettings(event.id, { pickMode: "approval" });
  return event;
}

async function freezeNumbers(eventId: string) {
  await updateEventSettings(eventId, {
    numbersDeadline: new Date(Date.now() - 60_000).toISOString(),
  });
}

/** N pending requests, oldest-first pinned by created_at. */
async function pendingQueue(eventId: string, n: number) {
  const guests = await saveGuests(
    eventId,
    Array.from({ length: n }, (_, i) => ({ name: `Guest ${i}`, partySize: 1 })),
  );
  const seats = await listSeats(eventId);
  const reqs = [];
  for (let i = 0; i < n; i++) reqs.push(await createHoldRequest(guests[i].id, seats[i].id));
  const db = await getDb();
  for (let i = 0; i < n; i++) {
    await db.prepare(`UPDATE seat_hold_requests SET created_at = ? WHERE id = ?`)
      .run(`2027-01-01T00:00:0${i}.000Z`, reqs[i].id);
  }
  return reqs;
}

function expectNonDecreasing(values: (string | null)[]) {
  for (let i = 1; i < values.length; i++) {
    expect(values[i]! >= values[i - 1]!).toBe(true);
  }
}

describe("lane A residuals: deadline sweep batches", () => {
  it("decline disposition settles 8 pending in one UPDATE, decided_at ordered, re-run no-op", async () => {
    const event = await approvalEvent("SweepBatchDecline");
    const reqs = await pendingQueue(event.id, 8);
    await freezeNumbers(event.id);

    const { result, sqls } = await capturing(() => sweepDeadlineRequests(event.id));
    expect(result).toBe(8);
    expect(countMatching(sqls, /UPDATE seat_hold_requests/)).toBe(1);
    expect(countMatching(sqls, /SELECT \* FROM seat_hold_requests/)).toBe(0);
    expect(sqls.length).toBeLessThanOrEqual(4); // event + pending list + 1 update

    const decided = await listHoldRequests(event.id, "denied");
    expect(decided.map((r) => r.id)).toEqual(reqs.map((r) => r.id));
    for (const r of decided) expect(r.reason).toBe("numbers deadline passed");
    expectNonDecreasing(decided.map((r) => r.decidedAt));
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
  });

  it("approve-clean judges from one flag batch + one guest-status read; in-sweep clash still declines with the keep-apart reason", async () => {
    const event = await approvalEvent("SweepBatchClean");
    await updateEventSettings(event.id, { deadlineDisposition: "approve-clean" });
    const names = ["Apart A", "Apart B", "Declined Guest",
      ...Array.from({ length: 5 }, (_, i) => `Clean ${i}`)];
    const guests = await saveGuests(event.id, names.map((name) => ({ name, partySize: 1 })));
    await addKeepApart(event.id, guests[0].id, guests[1].id);

    const byTable = new Map<string, string[]>();
    for (const s of await listSeats(event.id)) {
      byTable.set(s.tableLabel, [...(byTable.get(s.tableLabel) ?? []), s.id]);
    }
    const tables = [...byTable.values()];
    expect(tables.length).toBeGreaterThanOrEqual(3);
    // A and B ask for two seats at the SAME table; approving A in
    // the sweep makes B hard-blocked — the sequential sweep
    // declined B with the keep-apart reason.
    const reqA = await createHoldRequest(guests[0].id, tables[0][0]);
    const reqB = await createHoldRequest(guests[1].id, tables[0][1]);
    const rest = tables.slice(1).flat();
    const reqDeclined = await createHoldRequest(guests[2].id, rest[0]);
    for (let i = 0; i < 5; i++) await createHoldRequest(guests[3 + i].id, rest[1 + i]);
    await declineInvitation(guests[2].id);
    const db = await getDb();
    await db.prepare(`UPDATE seat_hold_requests SET created_at = ? WHERE id = ?`)
      .run("2027-01-01T00:00:00.000Z", reqA.id);
    await db.prepare(`UPDATE seat_hold_requests SET created_at = ? WHERE id = ?`)
      .run("2027-01-01T00:00:01.000Z", reqB.id);
    await freezeNumbers(event.id);

    const { result, sqls } = await capturing(() => sweepDeadlineRequests(event.id));
    expect(result).toBe(8);
    expect((await getHoldRequest(event.id, reqA.id))?.status).toBe("approved");
    const b = await getHoldRequest(event.id, reqB.id);
    expect(b?.status).toBe("denied");
    expect(b?.reason).toBe("Must sit apart from a guest already at this table.");
    const d = await getHoldRequest(event.id, reqDeclined.id);
    expect(d?.status).toBe("denied");
    expect(d?.reason).toMatch(/declined/i);
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(0);
    // One shared flag context (was: one reload per pending row)
    // and one guest-status read for the declined check (was:
    // getGuestById per request). Approvals still load their guest
    // row inside holdSeat — booking-engine territory, unchanged.
    expect(countMatching(sqls, /FROM seating_rules/)).toBeLessThanOrEqual(2);
    expect(countMatching(sqls, /SELECT id, status FROM guests/)).toBe(1);
    expect(await sweepDeadlineRequests(event.id)).toBe(0);
  });
});

describe("lane A residuals: decline-all batches, decided_at preserved", () => {
  it("declines 8 pending in one UPDATE with cleaned reason and ordered decided_at; host-decided row untouched", async () => {
    const event = await approvalEvent("DeclineAllBatch");
    const reqs = await pendingQueue(event.id, 9);
    // Host decides the oldest first — decline-all must not rewrite it.
    await decideHoldRequest(event.id, reqs[0].id, false, "Host said no");
    const hostDecided = await getHoldRequest(event.id, reqs[0].id);

    const { result, sqls } = await capturing(() =>
      decideBulk(event.id, "decline-all", "  No room this time  "));
    expect(result).toEqual({ approved: 0, declined: 8, blocked: 0, leftPending: 0 });
    expect(countMatching(sqls, /UPDATE seat_hold_requests/)).toBe(1);
    expect(countMatching(sqls, /SELECT \* FROM seat_hold_requests/)).toBe(0);
    expect(sqls.length).toBeLessThanOrEqual(4); // pending list + 1 update + recount

    const decided = await listHoldRequests(event.id, "denied");
    expect(decided.map((r) => r.id)).toEqual(reqs.map((r) => r.id));
    expect(decided[0].reason).toBe("Host said no");
    expect(decided[0].decidedAt).toBe(hostDecided?.decidedAt);
    for (const r of decided.slice(1)) expect(r.reason).toBe("No room this time");
    expectNonDecreasing(decided.slice(1).map((r) => r.decidedAt));
  });

  it("decline-all chunks past 100 rows without breaking decided_at order", async () => {
    const event = await approvalEvent("DeclineAllChunks");
    const [guest] = await saveGuests(event.id, [{ name: "Chunk Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    // Direct inserts: the app-level one-pending-per-seat rule is
    // not a DB constraint, and 150 real requests would need 150
    // seats — the batch UPDATE is what is under test here.
    const db = await getDb();
    for (let i = 0; i < 150; i++) {
      await db.prepare(
        `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
      ).run(`chunk-${String(i).padStart(3, "0")}`, event.id, guest.id, seat.id,
        `2027-01-01T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`);
    }
    const { result, sqls } = await capturing(() => decideBulk(event.id, "decline-all", null));
    expect(result).toEqual({ approved: 0, declined: 150, blocked: 0, leftPending: 0 });
    expect(countMatching(sqls, /UPDATE seat_hold_requests/)).toBe(2); // 100 + 50
    const decided = await listHoldRequests(event.id, "denied");
    expect(decided).toHaveLength(150);
    expect(decided[0].id).toBe("chunk-000");
    expect(decided[149].id).toBe("chunk-149");
    for (const r of decided) expect(r.reason).toBeNull();
    expectNonDecreasing(decided.map((r) => r.decidedAt));
  });

  it("single decide names its columns (no SELECT *)", async () => {
    const event = await approvalEvent("DecideProjection");
    const [req] = await pendingQueue(event.id, 1);
    const { result, sqls } = await capturing(() =>
      decideHoldRequest(event.id, req.id, false, "No"));
    expect(result.request.status).toBe("denied");
    expect(countMatching(sqls, /SELECT \* FROM seat_hold_requests/)).toBe(0);
    expect(countMatching(sqls, /SELECT status, guest_id, seat_id FROM seat_hold_requests/)).toBe(1);
  });
});

describe("lane A residuals: SELECT * hot-path projections", () => {
  it("phone resend scans id/name/phone only; full row loads once, for the unique winner", async () => {
    const event = await makeEvent(`ResendProjection ${Date.now()}`);
    const guests = await saveGuests(event.id, [
      { name: "Layla Hassan", partySize: 1, phone: "+20 100 123 4567" },
      { name: "Omar Adel", partySize: 1, phone: "+20 101 999 8888" },
      { name: "Twin Name", partySize: 1, phone: "+20 102 111 2222" },
      { name: "Twin Name", partySize: 1, phone: "0102 111 2222" },
    ]);
    const { result, sqls } = await capturing(() =>
      findGuestForResend({ name: "layla hassan", eventId: event.id, phone: "0100 123 4567" }));
    expect(result?.id).toBe(guests[0].id);
    expect(result?.token).toBeTruthy(); // winner still gets the full guest
    expect(countMatching(sqls, /SELECT id, name, phone FROM guests/)).toBe(1);
    // The one remaining SELECT * is getGuestById for the winner —
    // not one full row (token, entry code, answers) per candidate.
    expect(countMatching(sqls, /SELECT \* FROM guests/)).toBe(1);

    // Ambiguous name+phone still hands out neither link.
    expect(await findGuestForResend({
      name: "Twin Name", eventId: event.id, phone: "+201021112222",
    })).toBeUndefined();
    expect(await findGuestForResend({
      name: "Layla Hassan", eventId: event.id, phone: "+20 100 000 0000",
    })).toBeUndefined();
  });

  it("suggestSeating loads only the unseated fields it consumes", async () => {
    const event = await makeEvent(`SuggestProjection ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "Solo One", partySize: 1 },
      { name: "Solo Two", partySize: 2, group: "Family" },
      { name: "Solo Three", partySize: 1, group: "Family" },
    ]);
    const { result, sqls } = await capturing(() => suggestSeating(event.id));
    expect(result.length).toBeGreaterThan(0);
    expect(countMatching(
      sqls,
      /SELECT id, name, party_size, group_name, access_request FROM guests/,
    )).toBe(1);
    expect(countMatching(sqls, /SELECT \* FROM guests/)).toBe(0);
  });
});
