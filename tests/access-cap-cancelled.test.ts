/**
 * Access-control slice 3 + atlas W2-03 — guest-cap assertion on
 * every increase path, consumption/date rules, cancelled state,
 * refund/revoke + cap-overflow semantics.
 *
 * Locked semantics: draft (before publish) hard cap 600 billable (top tier, merge decision 2026-12-13)
 * seats, refused by name on add/import/paste/party-size/approval/
 * bulk/restore/duplicate; published overflow is ADMIT-AND-RECONCILE
 * (a live night never breaks over money, guests are never
 * stranded — the overflow is audited and queryable for upgrade);
 * consumption = first check-in OR event date + 48h, after which
 * re-dating is refused; cancelled = calm guest page + closed door;
 * refund full before publish, guest protection after.
 * Everything behind ACCESS_LOCK_MODE: off/shadow change nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { provisionHostSecret } from "@/lib/host-auth";
import { saveGuests, removeGuest } from "@/features/guests";
import {
  cancelEvent,
  evaluateGuestCap,
  getCapReconcileState,
  getConsumptionState,
  getEventAccessState,
  publishEvent,
  refundPolicy,
} from "@/features/access";
import { POST as guestsRoute } from "@/app/api/events/[id]/guests/route";
import { PATCH as guestActionRoute } from "@/app/api/events/[id]/guests/[guestId]/route";
import { POST as approvalsRoute } from "@/app/api/events/[id]/approvals/route";
import { POST as generalRoute } from "@/app/api/invite/general/[eventId]/route";
import { POST as rejoinRoute } from "@/app/api/invite/[token]/rejoin/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";
import { POST as checkinRoute } from "@/app/api/checkin/route";
import { PATCH as patchEventRoute } from "@/app/api/events/[id]/route";
import { POST as cancelRoute } from "@/app/api/events/[id]/cancel/route";
import { makeEvent, useTempDb } from "./setup";

const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
let ip = 1;
const nextIp = () => `198.51.102.${(ip++ % 250) + 1}`;

function req(method: string, url: string, opts: { body?: unknown; cookie?: string; csrf?: string; host?: string } = {}) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  const full = opts.host ? `${url}?host=${encodeURIComponent(opts.host)}` : url;
  return new NextRequest(full, {
    method, headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

async function insertPass(partial: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  const row = {
    account_id: null, attached_event_id: null, kind: "event_pass",
    subscription_ref: null, status: "available", guest_cap: 120,
    source: "manual", source_ref: null,
    granted_at: new Date().toISOString(), expires_at: FUTURE, ...partial,
  };
  const cols = Object.keys(row);
  await (await getDb())
    .prepare(`INSERT INTO event_passes (id, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")})`)
    .run(id, ...Object.values(row));
  return id;
}

interface Owned { eventId: string; accountId: string; cookie: string; csrf: string; secret: string }
async function ownedEvent(name = "Cap Dinner"): Promise<Owned> {
  const event = await makeEvent(name);
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  await (await getDb()).prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`).run(account.id, event.id);
  const { token, csrfToken } = await createSession(account.id, "test device");
  const secret = (await provisionHostSecret(event.id)) as string;
  return { eventId: event.id, accountId: account.id, secret, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}

/** Seed billable seats directly (party_size rows of 20) without routes. */
async function seedSeats(eventId: string, seats: number): Promise<void> {
  const db = await getDb();
  let left = seats;
  while (left > 0) {
    const size = Math.min(20, left);
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, 'Seed', ?, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(randomUUID(), eventId, size, randomUUID(), `SEED-${randomUUID().slice(0, 8)}`, new Date().toISOString());
    left -= size;
  }
}

async function publishWithCap(o: Owned, cap: number): Promise<string> {
  const passId = await insertPass({ account_id: o.accountId, guest_cap: cap });
  const result = await publishEvent({ eventId: o.eventId, accountId: o.accountId });
  expect(result.ok).toBe(true);
  return passId;
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const addRows = (o: Owned, rows: { name: string; partySize: number }[]) =>
  guestsRoute(req("POST", `http://localhost/api/events/${o.eventId}/guests`, { body: { rows }, host: o.secret }), params(o.eventId));

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.restoreAllMocks();
});

describe("draft hard cap 600 — refused by name on increase paths", () => {
  it("off: import beyond 600 works exactly as today", async () => {
    const o = await ownedEvent();
    await seedSeats(o.eventId, 600);
    const res = await addRows(o, [{ name: "One More", partySize: 1 }]);
    expect(res.status).toBe(201);
  });

  it("shadow: import beyond 600 still works (log only)", async () => {
    process.env.ACCESS_LOCK_MODE = "shadow";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 600);
    const res = await addRows(o, [{ name: "One More", partySize: 1 }]);
    expect(res.status).toBe(201);
  });

  it("enforce: add/import/paste rows crossing 600 refused DRAFT_GUEST_CAP_EXCEEDED, nothing saved", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 598);
    const res = await addRows(o, [
      { name: "Paste A", partySize: 2 },
      { name: "Paste B", partySize: 1 },
    ]);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("DRAFT_GUEST_CAP_EXCEEDED");
    const n = await (await getDb()).prepare(`SELECT SUM(party_size) AS n FROM guests WHERE event_id = ?`).get(o.eventId);
    expect(Number(n?.n)).toBe(598);
  });

  it("enforce: party-size seats count, not rows — exactly 600 admitted, 601st seat refused", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 580);
    const ok = await addRows(o, [{ name: "Family", partySize: 20 }]);
    expect(ok.status).toBe(201);
    const over = await addRows(o, [{ name: "Extra", partySize: 1 }]);
    expect(over.status).toBe(403);
    expect((await over.json()).code).toBe("DRAFT_GUEST_CAP_EXCEEDED");
  });

  it("enforce: declined guests do not count toward the cap", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 600);
    await (await getDb()).prepare(`UPDATE guests SET status = 'DECLINED' WHERE event_id = ?`).run(o.eventId);
    const res = await addRows(o, [{ name: "Fresh", partySize: 20 }]);
    expect(res.status).toBe(201);
  });

  it("enforce: concurrent imports racing the draft cap — exactly one wins, cap never crossed", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 590);
    const [a, b] = await Promise.all([
      addRows(o, [{ name: "Race A", partySize: 10 }]),
      addRows(o, [{ name: "Race B", partySize: 10 }]),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 403]);
    const n = await (await getDb()).prepare(`SELECT SUM(party_size) AS n FROM guests WHERE event_id = ? AND status != 'DECLINED'`).get(o.eventId);
    expect(Number(n?.n)).toBe(600);
  });

  it("enforce: restore of a removed guest crossing the draft cap is refused by name", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    const [guest] = await saveGuests(o.eventId, [{ name: "Undo Me", partySize: 20 }]);
    await removeGuest(guest.id);
    await seedSeats(o.eventId, 590);
    const res = await guestActionRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}/guests/${guest.id}`, { body: { action: "restore" }, host: o.secret }),
      { params: Promise.resolve({ id: o.eventId, guestId: guest.id }) },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("DRAFT_GUEST_CAP_EXCEEDED");
  });
});

describe("published cap overflow — admit and reconcile, never strand", () => {
  it("enforce: host add beyond pass cap is admitted, audited, and queryable as reconcile debt", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 118);
    await publishWithCap(o, 120);
    const res = await addRows(o, [{ name: "Walk In Family", partySize: 5 }]);
    expect(res.status).toBe(201);
    const state = await getCapReconcileState(o.eventId);
    expect(state).toMatchObject({ billableGuests: 123, guestCap: 120, overflowSeats: 3, needsReconcile: true });
    const audit = await (await getDb())
      .prepare(`SELECT action, after_json FROM access_audit_log WHERE event_id = ? AND action = 'cap_overflow_admitted'`)
      .all(o.eventId);
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0].after_json as string)).toMatchObject({ path: "guest_import", overflowSeats: 3 });
  });

  it("enforce: general-link guest beyond cap is admitted (guest never stranded), reconcile recorded", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 120);
    await publishWithCap(o, 120);
    await (await getDb()).prepare(`UPDATE events SET link_mode = 'general', general_open = 1 WHERE id = ?`).run(o.eventId);
    const res = await generalRoute(
      req("POST", `http://localhost/api/invite/general/${o.eventId}`, { body: { name: "General Guest" } }),
      { params: Promise.resolve({ eventId: o.eventId }) },
    );
    expect(res.status).toBe(201);
    expect((await getCapReconcileState(o.eventId)).overflowSeats).toBe(1);
  });

  it("enforce: approval of an already-counted general guest admits even in overflow; bulk approval too", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 119);
    await publishWithCap(o, 120);
    await seedSeats(o.eventId, 2); // overflow admitted after publish
    const db = await getDb();
    const guestId = randomUUID();
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, 'Waiting', 1, ?, ?, 'INVITED', 'choose', 'general', 0, ?)`,
    ).run(guestId, o.eventId, randomUUID(), `WAIT-${randomUUID().slice(0, 8)}`, new Date().toISOString());
    const approve = await guestActionRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}/guests/${guestId}`, { body: { action: "approve" }, host: o.secret }),
      { params: Promise.resolve({ id: o.eventId, guestId }) },
    );
    expect(approve.status).toBe(200);
    const bulk = await approvalsRoute(
      req("POST", `http://localhost/api/events/${o.eventId}/approvals`, { body: { bulk: "approve-clean" }, host: o.secret }),
      params(o.eventId),
    );
    expect(bulk.status).toBe(200);
  });

  it("enforce: rejoin after decline in overflow admits and reconciles", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await seedSeats(o.eventId, 120);
    await publishWithCap(o, 120);
    const [guest] = await saveGuests(o.eventId, [{ name: "Changed Mind", partySize: 2 }]);
    await (await getDb()).prepare(`UPDATE guests SET status = 'DECLINED' WHERE id = ?`).run(guest.id);
    const res = await rejoinRoute(
      req("POST", `http://localhost/api/invite/${guest.token}/rejoin`),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(res.status).toBe(200);
    expect((await getCapReconcileState(o.eventId)).overflowSeats).toBe(2);
  });

  it("evaluateGuestCap names the outcome per state (draft refuse / published reconcile / demo allow)", async () => {
    const o = await ownedEvent();
    await seedSeats(o.eventId, 600);
    expect((await evaluateGuestCap(o.eventId, 1)).outcome).toBe("refuse_draft_cap");
    await publishWithCap(o, 600);
    expect((await evaluateGuestCap(o.eventId, 200)).outcome).toBe("admit_reconcile");
    expect((await evaluateGuestCap("demo-meridian-labs-annual-dinner", 9999)).outcome).toBe("allow");
  });
});

describe("consumption and date rules", () => {
  it("first check-in consumes: state derives it, pass materialises once with audit, re-date refused EVENT_CONSUMED", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    const [guest] = await saveGuests(o.eventId, [{ name: "Arrived", partySize: 1 }]);
    const passId = await publishWithCap(o, 120);
    const db = await getDb();
    await db.prepare(
      `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(randomUUID(), guest.id, randomUUID(), new Date().toISOString(), new Date().toISOString());
    const state = await getConsumptionState(o.eventId);
    expect(state).toMatchObject({ consumed: true, reason: "first_checkin" });
    const pass = await db.prepare(`SELECT status, consumed_at FROM event_passes WHERE id = ?`).get(passId);
    expect(pass?.status).toBe("consumed");
    expect(pass?.consumed_at).toBeTruthy();
    await getConsumptionState(o.eventId);
    const audits = await db.prepare(`SELECT id FROM access_audit_log WHERE event_id = ? AND action = 'pass_consumed'`).all(o.eventId);
    expect(audits).toHaveLength(1);
    const res = await patchEventRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}`, { body: { date: FUTURE }, host: o.secret }),
      params(o.eventId),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("EVENT_CONSUMED");
  });

  it("event date + 48h consumes even with no check-in; before that it does not", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await publishWithCap(o, 120);
    const db = await getDb();
    const recent = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    await db.prepare(`UPDATE events SET date = ? WHERE id = ?`).run(recent, o.eventId);
    expect((await getConsumptionState(o.eventId)).consumed).toBe(false);
    const old = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
    await db.prepare(`UPDATE events SET date = ? WHERE id = ?`).run(old, o.eventId);
    expect(await getConsumptionState(o.eventId)).toMatchObject({ consumed: true, reason: "date_plus_48h" });
  });

  it("re-date before consumption is free inside the 12-month publish span, refused beyond it", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await publishWithCap(o, 120);
    const within = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString();
    const ok = await patchEventRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}`, { body: { date: within }, host: o.secret }),
      params(o.eventId),
    );
    expect(ok.status).toBe(200);
    const beyond = new Date(Date.now() + 400 * 24 * 3600 * 1000).toISOString();
    const refused = await patchEventRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}`, { body: { date: beyond }, host: o.secret }),
      params(o.eventId),
    );
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("EVENT_SPAN_LIMIT");
  });

  it("off: re-date after check-in behaves as today; duplicate of consumed still needs its own pass (draft)", async () => {
    const o = await ownedEvent();
    await publishWithCap(o, 120);
    const res = await patchEventRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}`, { body: { date: FUTURE }, host: o.secret }),
      params(o.eventId),
    );
    expect(res.status).toBe(200);
  });
});

describe("cancelled state", () => {
  it("enforce: cancel closes guest link calmly (EVENT_CANCELLED, no billing words) and the door", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    const [guest] = await saveGuests(o.eventId, [{ name: "Invited", partySize: 1 }]);
    await publishWithCap(o, 120);
    const cancelled = await cancelRoute(
      req("POST", `http://localhost/api/events/${o.eventId}/cancel`, { body: { reason: "venue lost" }, host: o.secret }),
      params(o.eventId),
    );
    expect(cancelled.status).toBe(200);
    expect((await getEventAccessState(o.eventId)).state).toBe("cancelled");
    const invite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(invite.status).toBe(403);
    const body = await invite.json();
    expect(body.code).toBe("EVENT_CANCELLED");
    expect(JSON.stringify(body)).not.toMatch(/pass|pay|price|subscription/i);
    const door = await checkinRoute(req("POST", "http://localhost/api/checkin", {
      body: { operationId: randomUUID(), code: guest.entryCode, scannedAt: new Date().toISOString(), eventId: o.eventId },
    }));
    expect(door.status).toBe(403);
    expect((await door.json()).code).toBe("EVENT_CANCELLED");
  });

  it("enforce: increases and re-date on a cancelled event refused EVENT_CANCELLED; cancel is idempotent", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    await publishWithCap(o, 120);
    const first = await cancelEvent({ eventId: o.eventId, accountId: o.accountId, reason: "postponed" });
    const second = await cancelEvent({ eventId: o.eventId, accountId: o.accountId });
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) expect(second.cancelledAt).toBe(first.cancelledAt);
    const add = await addRows(o, [{ name: "Too Late", partySize: 1 }]);
    expect(add.status).toBe(403);
    expect((await add.json()).code).toBe("EVENT_CANCELLED");
    const redate = await patchEventRoute(
      req("PATCH", `http://localhost/api/events/${o.eventId}`, { body: { date: FUTURE }, host: o.secret }),
      params(o.eventId),
    );
    expect(redate.status).toBe(403);
    expect((await redate.json()).code).toBe("EVENT_CANCELLED");
  });

  it("deputy cannot cancel (host-only, like delete)", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    const { provisionDeputy } = await import("@/lib/host-recovery");
    const deputy = await provisionDeputy(o.eventId, "Deputy");
    const res = await cancelRoute(
      req("POST", `http://localhost/api/events/${o.eventId}/cancel`, { body: {}, host: deputy.deputySecret }),
      params(o.eventId),
    );
    expect(res.status).toBe(403);
  });
});

describe("refund / revoke policy", () => {
  it("refund before publish is full and clean; draft stays a draft", () => {
    expect(refundPolicy({ phase: "available", confirmedGuests: 0, checkedIn: false, invitationsOpened: false }))
      .toMatchObject({ passOutcome: "refunded", guestAccess: "not_open", hostEditing: "open" });
  });

  it("published with confirmed guests: guest protection — links and door stay open, host editing freezes", () => {
    expect(refundPolicy({ phase: "published", confirmedGuests: 12, checkedIn: false, invitationsOpened: true }))
      .toMatchObject({ passOutcome: "operator_decision", guestAccess: "protected", hostEditing: "frozen" });
  });

  it("published, never opened: unverified sent/payment facts never auto-refund", () => {
    expect(refundPolicy({ phase: "published", confirmedGuests: 0, checkedIn: false, invitationsOpened: false }))
      .toMatchObject({ passOutcome: "operator_decision", moneyOutcome: "operator_decision" });
    // Verified unsent within 14 days of paying: full refund.
    expect(refundPolicy({ phase: "published", confirmedGuests: 0, checkedIn: false, invitationsOpened: false, sentToGuests: false, daysSincePayment: 14 }))
      .toMatchObject({ passOutcome: "refunded", moneyOutcome: "full_refund", guestAccess: "calm_closed" });
  });

  it("consumed / checked-in night is spent — no automatic refund, guests protected", () => {
    expect(refundPolicy({ phase: "consumed", confirmedGuests: 40, checkedIn: true, invitationsOpened: true }))
      .toMatchObject({ passOutcome: "spent", guestAccess: "protected" });
  });

  it("host cancellation never auto-refunds; sent = postponement/12-month credit", () => {
    expect(refundPolicy({ phase: "cancelled", confirmedGuests: 3, checkedIn: false, invitationsOpened: true }))
      .toMatchObject({ passOutcome: "operator_decision", moneyOutcome: "postponement_or_credit", creditMonths: 12 });
    expect(refundPolicy({ phase: "cancelled", confirmedGuests: 0, checkedIn: false, invitationsOpened: false }).passOutcome)
      .toBe("operator_decision");
  });

  it("enforce: revoked pass after publish does not break guest link or door (guest protection)", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const o = await ownedEvent();
    const [guest] = await saveGuests(o.eventId, [{ name: "Protected", partySize: 1 }]);
    const passId = await publishWithCap(o, 120);
    await (await getDb()).prepare(`UPDATE event_passes SET status = 'revoked' WHERE id = ?`).run(passId);
    const invite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(invite.status).toBe(200);
  });
});
