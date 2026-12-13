/**
 * Access-control slice 0 — schema + shadow-mode proof.
 *
 * Checks first (slice A §6.2 row 0): migration 023 lands additively,
 * the access module evaluates entitlement with named reasons, and
 * shadow mode LOGS would-blocks while blocking nothing. The flag
 * defaults off. (Slice 1 later honoured 'enforce' for the publish
 * boundary — the flag test below follows that.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  accessLockMode,
  evaluateAccess,
  getEventAccessState,
  planGrandfatherBackfill,
  shadowCheck,
} from "@/features/access";
import { NextRequest } from "next/server";
import { POST as createRoute } from "@/app/api/events/route";
import { makeEvent, useTempDb } from "./setup";

const NOW = new Date().toISOString();
const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
const PAST = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

async function insertPass(partial: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  const row = {
    account_id: null,
    attached_event_id: null,
    kind: "event_pass",
    subscription_ref: null,
    status: "available",
    guest_cap: 120,
    source: "manual",
    source_ref: null,
    granted_at: NOW,
    expires_at: FUTURE,
    ...partial,
  };
  const cols = Object.keys(row);
  await (await getDb())
    .prepare(
      `INSERT INTO event_passes (id, ${cols.join(", ")})
       VALUES (?, ${cols.map(() => "?").join(", ")})`,
    )
    .run(id, ...Object.values(row));
  return id;
}

async function publish(eventId: string): Promise<void> {
  await (await getDb())
    .prepare(`UPDATE events SET published_at = ? WHERE id = ?`)
    .run(NOW, eventId);
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.restoreAllMocks();
});

describe("migration 023 schema", () => {
  it("adds is_operator (default 0), published_at, passes + audit tables", async () => {
    const { account } = await createAccount("op@example.com", "correct-horse-battery");
    const db = await getDb();
    const acct = await db
      .prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`)
      .get(account.id);
    expect(acct?.is_operator).toBe(0);
    const event = await makeEvent();
    const ev = await db
      .prepare(`SELECT published_at FROM events WHERE id = ?`)
      .get(event.id);
    expect(ev?.published_at).toBeNull();
    await db
      .prepare(
        `INSERT INTO access_audit_log
           (id, actor_kind, action, reason, created_at)
         VALUES (?, 'system', 'test', 'slice0', ?)`,
      )
      .run(randomUUID(), NOW);
  });

  it("unique(source, source_ref) makes grants idempotent; one pass per event", async () => {
    const event = await makeEvent();
    await insertPass({ source_ref: "order-1", attached_event_id: event.id, status: "active" });
    await expect(insertPass({ source_ref: "order-1" })).rejects.toThrow();
    await expect(
      insertPass({ source_ref: "order-2", attached_event_id: event.id, status: "active" }),
    ).rejects.toThrow();
    // NULL source_ref never collides (system/grandfathered grants).
    await insertPass({});
    await insertPass({});
  });
});

describe("flag", () => {
  it("defaults off; only exact 'shadow'/'enforce' engage (slice 1)", () => {
    expect(accessLockMode({})).toBe("off");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "shadow" })).toBe("shadow");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "enforce" })).toBe("enforce");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "SHADOW" })).toBe("off");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "ENFORCE" })).toBe("off");
  });
});

describe("evaluateAccess", () => {
  it("create_event: anonymous would-block ACCOUNT_REQUIRED, account allowed", async () => {
    const anon = await evaluateAccess({ action: "create_event", accountId: null });
    expect(anon).toMatchObject({ allowed: false, wouldBlock: true, reasonCode: "ACCOUNT_REQUIRED" });
    const { account } = await createAccount("host@example.com", "correct-horse-battery");
    const signed = await evaluateAccess({ action: "create_event", accountId: account.id });
    expect(signed).toMatchObject({ allowed: true, wouldBlock: false, reasonCode: "ALLOWED_ACCOUNT" });
  });

  it("publish_event: account, pass, cap, expiry and ownership all gate the verdict", async () => {
    const event = await makeEvent();
    const { account } = await createAccount("pub@example.com", "correct-horse-battery");
    const base = { action: "publish_event" as const, eventId: event.id, billableGuests: 200 };
    expect((await evaluateAccess({ ...base, accountId: null })).reasonCode).toBe("ACCOUNT_REQUIRED");
    expect((await evaluateAccess({ ...base, accountId: account.id })).reasonCode).toBe("ENTITLEMENT_REQUIRED");
    await insertPass({ account_id: account.id, guest_cap: 120 });
    expect((await evaluateAccess({ ...base, accountId: account.id })).reasonCode).toBe("GUEST_CAP_EXCEEDED");
    // Expired and other-account passes never count.
    await insertPass({ account_id: account.id, guest_cap: 600, expires_at: PAST });
    const { account: other } = await createAccount("other@example.com", "correct-horse-battery");
    await insertPass({ account_id: other.id, guest_cap: 600 });
    expect((await evaluateAccess({ ...base, accountId: account.id })).reasonCode).toBe("GUEST_CAP_EXCEEDED");
    // Smallest covering pass wins; a subscription-minted pass is a
    // first-class entitlement (pricing flexibility proof).
    const big = await insertPass({ account_id: account.id, guest_cap: 600 });
    const sub = await insertPass({
      account_id: account.id, guest_cap: 300,
      kind: "subscription_event", subscription_ref: "sub_future_1",
    });
    const verdict = await evaluateAccess({ ...base, accountId: account.id });
    expect(verdict.allowed).toBe(true);
    expect(verdict.entitlement).toMatchObject({ kind: "subscription_event", passId: sub, guestCap: 300 });
    expect(verdict.entitlement?.passId).not.toBe(big);
  });

  it("guest/door + export: draft denied, entitled allowed, guest protection after revoke", async () => {
    const event = await makeEvent();
    const guest = { action: "guest_or_door" as const, accountId: null, eventId: event.id };
    const exp = { action: "export_event" as const, accountId: null, eventId: event.id };
    expect((await evaluateAccess(guest)).reasonCode).toBe("ENTITLEMENT_REQUIRED");
    expect((await evaluateAccess(exp)).reasonCode).toBe("ENTITLEMENT_REQUIRED");
    await insertPass({ attached_event_id: event.id, status: "active", source: "grandfathered" });
    await publish(event.id);
    expect((await evaluateAccess(guest)).reasonCode).toBe("ALLOWED_ENTITLED");
    expect((await evaluateAccess(exp)).reasonCode).toBe("ALLOWED_ENTITLED");
    // Revoked after invitations are live: guests/door keep working,
    // host export does not (slice A §2.4 guest protection).
    await (await getDb())
      .prepare(`UPDATE event_passes SET status = 'revoked' WHERE attached_event_id = ?`)
      .run(event.id);
    expect((await evaluateAccess(guest)).reasonCode).toBe("ALLOWED_GUEST_PROTECTION");
    expect((await evaluateAccess(exp)).allowed).toBe(false);
  });

  it("demo always allowed; missing event named", async () => {
    const demo = await evaluateAccess({
      action: "export_event", accountId: null,
      eventId: "demo-meridian-labs-annual-dinner",
    });
    expect(demo).toMatchObject({ allowed: true, reasonCode: "ALLOWED_DEMO" });
    const missing = await evaluateAccess({
      action: "export_event", accountId: null, eventId: "no-such-event",
    });
    expect(missing.reasonCode).toBe("EVENT_NOT_FOUND");
  });
});

describe("shadowCheck — logs would-blocks, blocks nothing", () => {
  it("flag off: not evaluated, nothing logged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await shadowCheck({ action: "create_event", accountId: null });
    expect(result).toEqual({ mode: "off", decision: null, blocked: false });
    expect(warn).not.toHaveBeenCalled();
  });

  it("shadow: would-block is logged with reason, caller still proceeds", async () => {
    process.env.ACCESS_LOCK_MODE = "shadow";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await shadowCheck({ action: "create_event", accountId: null });
    expect(result.mode).toBe("shadow");
    expect(result.blocked).toBe(false);
    expect(result.decision?.wouldBlock).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(warn.mock.calls[0][0])) as {
      event: string; meta: Record<string, unknown>;
    };
    expect(line.event).toBe("access.shadow_would_block");
    expect(line.meta).toMatchObject({ action: "create_event", reasonCode: "ACCOUNT_REQUIRED" });
  });

  it("shadow: allowed actions log nothing", async () => {
    process.env.ACCESS_LOCK_MODE = "shadow";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { account } = await createAccount("ok@example.com", "correct-horse-battery");
    const result = await shadowCheck({ action: "create_event", accountId: account.id });
    expect(result.decision?.allowed).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("getEventAccessState + backfill shape", () => {
  it("state follows published_at + attached pass", async () => {
    const event = await makeEvent();
    expect((await getEventAccessState(event.id)).state).toBe("unpublished");
    await publish(event.id);
    expect((await getEventAccessState(event.id)).state).toBe("published_unentitled");
    await insertPass({ attached_event_id: event.id, status: "consumed", source: "grandfathered" });
    const state = await getEventAccessState(event.id);
    expect(state.state).toBe("published_entitled");
    expect(state.entitlement?.guestCap).toBe(120);
    expect((await getEventAccessState("nope")).state).toBe("missing");
  });

  it("grandfather plan: cap floor, demo source, consumed past, skips attached", () => {
    const now = new Date("2026-12-12T00:00:00.000Z");
    const { passes, skippedEventIds } = planGrandfatherBackfill(
      [
        { id: "ev-future", ownerAccountId: "acct-1", createdAt: "2026-12-01T00:00:00.000Z", date: "2027-03-12T19:00:00", billableGuests: 40, hasAttachedPass: false },
        { id: "ev-past", ownerAccountId: null, createdAt: "2026-01-01T00:00:00.000Z", date: "2026-02-01T19:00:00", billableGuests: 1500, hasAttachedPass: false },
        { id: "demo-meridian-labs-annual-dinner", ownerAccountId: null, createdAt: "2026-01-01T00:00:00.000Z", date: "2027-03-12T19:00:00", billableGuests: 120, hasAttachedPass: false },
        { id: "ev-done", ownerAccountId: "acct-1", createdAt: "2026-01-01T00:00:00.000Z", date: "2027-03-12T19:00:00", billableGuests: 10, hasAttachedPass: true },
      ],
      now,
    );
    expect(skippedEventIds).toEqual(["ev-done"]);
    expect(passes).toHaveLength(3);
    expect(passes[0]).toMatchObject({
      source: "grandfathered", status: "active", guestCap: 1000,
      publishedAt: "2026-12-01T00:00:00.000Z", sourceRef: "grandfather:ev-future",
    });
    expect(passes[1]).toMatchObject({ status: "consumed", guestCap: 1500, accountId: null });
    expect(passes[2]).toMatchObject({ source: "demo", accountId: null });
  });
});

describe("shadow hook on POST /api/events — zero blocks", () => {
  async function anonymousCreate(): Promise<number> {
    const venueId = (await makeEvent()).venueId;
    const res = await createRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Shadow Dinner",
          date: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
          venueId,
        }),
      }),
    );
    return res.status;
  }

  it("shadow on: anonymous create still succeeds (201) and logs would-block", async () => {
    process.env.ACCESS_LOCK_MODE = "shadow";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await anonymousCreate()).toBe(201);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes("access.shadow_would_block"))).toBe(true);
    expect(lines.some((l) => l.includes("ACCOUNT_REQUIRED"))).toBe(true);
  });

  it("flag off: anonymous create succeeds (201) and logs nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await anonymousCreate()).toBe(201);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes("access.shadow"))).toBe(false);
  });
});
