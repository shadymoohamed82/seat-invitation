/**
 * Backend lane A (2026-12-25) — performance claims, verified in code:
 * 1. Approvals GET loaded the event's WHOLE guest table (listGuests:
 *    every guest + every booking + every check-in) to filter the
 *    pending general-link guests in JS. listPendingGeneralGuests
 *    must return exactly that filtered list (shape, order, seats,
 *    check-in method) from predicate-scoped queries.
 * 2. decideBulk re-ran flagHoldRequest per pending request — each
 *    reloads hall + rules + keep-apart (~6 queries with no seating
 *    rules, more with them). Flags must come from ONE
 *    flagHoldRequests batch, while a keep-apart clash created BY an
 *    approval earlier in the same bulk still blocks the later
 *    request exactly as the sequential path did (left pending in
 *    approve-clean, never silently approved or denied).
 * 3. Auth/access SELECT * projections: host_accounts / host_sessions
 *    / activation_codes / support_access_grants / access_audit_log
 *    reads must name only the columns their mapper consumes — a
 *    session verify must not load csrf_hash, an account-by-id read
 *    must not load password_hash, etc.
 * 4. Health + auth-status rate limits already existed when this
 *    lane verified the claim (health pinned in tests/health.test.ts);
 *    auth-status gets its route-level 429 pin here so the claim
 *    cannot silently regress.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, getDb, type DbAdapter } from "@/lib/db";
import { updateEventSettings } from "@/features/events";
import { addKeepApart, listSeats } from "@/features/seating";
import {
  createHoldRequest,
  decideBulk,
  getHoldRequest,
  listGuests,
  listPendingGeneralGuests,
  saveGuests,
} from "@/features/guests";
import {
  createAccount,
  createSession,
  getAccountByEmail,
  getAccountById,
  getSessionByToken,
  listSessions,
  verifySessionToken,
} from "@/lib/host-accounts";
import {
  listOperatorAudit,
  listSupportGrants,
  redeemActivationCode,
  revokeActivationCode,
} from "@/features/access";
import { GET as authStatusGet } from "@/app/api/auth/better/status/route";

await useTempDb();

/** Wrap the real adapter, recording every executed statement's SQL. */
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
  await getDb(); // warm the migrated-schema probe so it is not captured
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

describe("lane A: approvals pending guests are predicate-scoped", () => {
  it("returns exactly the listGuests-filtered pending list, without loading the whole table", async () => {
    const event = await makeEvent(`LaneA pending ${Date.now()}`);
    const other = await makeEvent(`LaneA other ${Date.now()}`);
    const guests = await saveGuests(event.id, [
      { name: "Ziad Private", partySize: 1 },
      { name: "Pending One", partySize: 2, group: "Family" },
      { name: "Pending Two", partySize: 1 },
      { name: "Approved General", partySize: 1 },
      { name: "Declined Pending", partySize: 1 },
      ...Array.from({ length: 30 }, (_, i) => ({ name: `Private ${i}`, partySize: 1 })),
    ]);
    const db = await getDb();
    const setSource = (id: string, source: string, approved: number, status = "INVITED") =>
      db.prepare(`UPDATE guests SET source = ?, approved = ?, status = ? WHERE id = ?`)
        .run(source, approved, status, id);
    await setSource(guests[1].id, "general", 0);
    await setSource(guests[2].id, "general", 0);
    await setSource(guests[3].id, "general", 1);
    // The route's historic filter has no status check — a declined
    // unapproved general guest is in the queue today and stays in
    // (no behaviour change beyond the read shape).
    await setSource(guests[4].id, "general", 0, "DECLINED");
    const [foreign] = await saveGuests(other.id, [{ name: "Foreign Pending", partySize: 1 }]);
    await setSource(foreign.id, "general", 0);

    // A pending guest with a booking + a check-in row: seats and
    // checkinMethod must survive the scoped read exactly.
    const seat = (await listSeats(event.id))[0];
    await db.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, created_at) VALUES (?, ?, ?, ?)`,
    ).run(`bk-${guests[1].id}`, guests[1].id, seat.id, "2027-01-01T00:00:00.000Z");
    await db.prepare(
      `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, method)
       VALUES (?, ?, ?, ?, ?, 'qr')`,
    ).run(`ce-${guests[1].id}`, guests[1].id, `op-${guests[1].id}`,
      "2027-03-12T19:00:00.000Z", "2027-03-12T19:00:00.000Z");

    const expected = (await listGuests(event.id))
      .filter((g) => g.source === "general" && !g.approved);
    expect(expected.map((g) => g.id).sort()).toEqual(
      [guests[1].id, guests[2].id, guests[4].id].sort(),
    );

    const { result, sqls } = await capturing(() => listPendingGeneralGuests(event.id));
    expect(result).toEqual(expected);
    expect(result.map((g) => g.id)).not.toContain(foreign.id);
    // The guest read carries the predicate; no unfiltered
    // whole-event guest load, and bookings/check-ins are scoped to
    // the pending ids rather than the whole event.
    expect(countMatching(sqls, /FROM guests[^]*source = 'general'[^]*approved = 0/)).toBe(1);
    expect(countMatching(sqls, /FROM guests WHERE event_id = \? ORDER BY/)).toBe(0);
    expect(countMatching(sqls, /FROM bookings[^]*guest_id IN/)).toBe(1);
    expect(countMatching(sqls, /FROM checkin_events[^]*guest_id IN/)).toBe(1);
    expect(sqls.length).toBeLessThanOrEqual(3);
  });

  it("an event with nobody pending costs one query", async () => {
    const event = await makeEvent(`LaneA empty ${Date.now()}`);
    await saveGuests(event.id, [{ name: "Only Private", partySize: 1 }]);
    const { result, sqls } = await capturing(() => listPendingGeneralGuests(event.id));
    expect(result).toEqual([]);
    expect(sqls).toHaveLength(1);
  });
});

describe("lane A: decideBulk flags are one batch, semantics unchanged", () => {
  it("approve-clean over 8 pending loads hall/rules once and still blocks the keep-apart clash an earlier approval creates", async () => {
    const event = await makeEvent(`LaneA bulk ${Date.now()}`);
    await updateEventSettings(event.id, { pickMode: "approval" });
    const names = ["Apart A", "Apart B", ...Array.from({ length: 6 }, (_, i) => `Clean ${i}`)];
    const guests = await saveGuests(event.id, names.map((name) => ({ name, partySize: 1 })));
    await addKeepApart(event.id, guests[0].id, guests[1].id);

    const byTable = new Map<string, string[]>();
    for (const s of await listSeats(event.id)) {
      byTable.set(s.tableLabel, [...(byTable.get(s.tableLabel) ?? []), s.id]);
    }
    const tables = [...byTable.values()];
    expect(tables.length).toBeGreaterThanOrEqual(3);
    // A and B ask for two seats at the SAME table; neither is seated
    // yet, so both requests queue. Approving A first makes B
    // hard-blocked — the sequential path left B pending.
    const reqA = await createHoldRequest(guests[0].id, tables[0][0]);
    const reqB = await createHoldRequest(guests[1].id, tables[0][1]);
    const cleanSeats = tables.slice(1).flat().slice(0, 6);
    for (let i = 0; i < 6; i++) {
      await createHoldRequest(guests[2 + i].id, cleanSeats[i]);
    }
    // Pin oldest-first order deterministically (A before B).
    const db = await getDb();
    await db.prepare(`UPDATE seat_hold_requests SET created_at = ? WHERE id = ?`)
      .run("2027-01-01T00:00:00.000Z", reqA.id);
    await db.prepare(`UPDATE seat_hold_requests SET created_at = ? WHERE id = ?`)
      .run("2027-01-01T00:00:01.000Z", reqB.id);

    const { result, sqls } = await capturing(() => decideBulk(event.id, "approve-clean"));
    expect(result).toEqual({ approved: 7, declined: 0, blocked: 1, leftPending: 1 });
    expect((await getHoldRequest(event.id, reqA.id))?.status).toBe("approved");
    expect((await getHoldRequest(event.id, reqB.id))?.status).toBe("pending");
    // One shared flag context for the whole queue: before the fix
    // these were 8x (one flagHoldRequest reload per pending row).
    expect(countMatching(sqls, /FROM seating_rules/)).toBeLessThanOrEqual(2);
    expect(countMatching(sqls, /SELECT \* FROM tables WHERE event_id/)).toBeLessThanOrEqual(1);
  });
});

describe("lane A: auth/access projections name their columns", () => {
  it("account/session reads never SELECT * and never load hashes they do not consume", async () => {
    const email = `lane-a-${Date.now()}@example.com`;
    const { account } = await createAccount(email, "lane-a-password-123");
    const byEmail = await capturing(() => getAccountByEmail(email));
    expect(byEmail.result?.id).toBe(account.id);
    expect(byEmail.result?.passwordHash).toBeTruthy(); // its one job
    expect(countMatching(byEmail.sqls, /SELECT \* FROM host_accounts/)).toBe(0);

    const byId = await capturing(() => getAccountById(account.id));
    expect(byId.result).toEqual(account);
    expect(byId.sqls.join("\n")).not.toContain("password_hash");
    expect(byId.sqls.join("\n")).not.toContain("reset_code_hash");

    const { token, session } = await createSession(account.id, "Lane A test");
    const verified = await capturing(() => verifySessionToken(token));
    expect(verified.result?.account.id).toBe(account.id);
    expect(verified.result?.session.id).toBe(session.id);
    expect(countMatching(verified.sqls, /SELECT \* FROM host_sessions/)).toBe(0);
    expect(verified.sqls.join("\n")).not.toContain("csrf_hash");

    const byToken = await capturing(() => getSessionByToken(token));
    expect(byToken.result?.id).toBe(session.id);
    expect(countMatching(byToken.sqls, /SELECT \* FROM host_sessions/)).toBe(0);
    expect(byToken.sqls.join("\n")).not.toContain("csrf_hash");

    const listed = await capturing(() => listSessions(account.id));
    expect(listed.result).toHaveLength(1);
    expect(listed.result[0].deviceLabel).toBe("Lane A test");
    expect(countMatching(listed.sqls, /SELECT \* FROM host_sessions/)).toBe(0);
    expect(listed.sqls.join("\n")).not.toContain("token_hash");
    expect(listed.sqls.join("\n")).not.toContain("csrf_hash");
  });

  it("activation/support/audit reads never SELECT * (code_hash stays unread)", async () => {
    const email = `lane-a-op-${Date.now()}@example.com`;
    const { account } = await createAccount(email, "lane-a-password-456");
    const db = await getDb();
    await db.prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(account.id);
    const event = await makeEvent(`LaneA access ${Date.now()}`);

    const grants = await capturing(() => listSupportGrants(account.id));
    expect(grants.result).toEqual([]);
    expect(countMatching(grants.sqls, /SELECT \* FROM support_access_grants/)).toBe(0);

    const audit = await capturing(() => listOperatorAudit(5));
    expect(Array.isArray(audit.result)).toBe(true);
    expect(countMatching(audit.sqls, /SELECT \* FROM access_audit_log/)).toBe(0);

    const revoked = await capturing(() =>
      revokeActivationCode({ operatorAccountId: account.id, codeId: "no-such-code", reason: "lane a test" }));
    expect(revoked.result.ok).toBe(false);
    expect(countMatching(revoked.sqls, /SELECT \* FROM activation_codes/)).toBe(0);
    expect(revoked.sqls.join("\n")).not.toContain("code_hash");

    const redeemed = await capturing(() =>
      redeemActivationCode({ accountId: account.id, eventId: event.id, code: "AAAAAAAAAAAAAAAA" }));
    expect(redeemed.result.ok).toBe(false);
    expect(countMatching(redeemed.sqls, /SELECT \* FROM activation_codes/)).toBe(0);
    // code_hash appears only in the WHERE lookup, never the projection.
    for (const sql of redeemed.sqls.filter((s) => s.includes("activation_codes"))) {
      expect(sql.split(/WHERE/i)[0]).not.toContain("code_hash");
    }
  });
});

describe("lane A: auth-status rate limit (already present — pinned)", () => {
  it("answers 429 + Retry-After past the asset preset (600/min per identity)", async () => {
    const req = () => new NextRequest("http://localhost/api/auth/better/status", {
      headers: { "x-vercel-forwarded-for": "203.0.113.99" },
    });
    const first = await authStatusGet(req());
    expect(first.status).not.toBe(429); // 404 flag-off / 200 flag-on
    let last = first;
    for (let i = 0; i < 600; i++) last = await authStatusGet(req());
    expect(last.status).toBe(429);
    expect(last.headers.get("retry-after")).toBeTruthy();
  });
});
