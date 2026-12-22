/**
 * Security Lane S2 — server entitlement binding at publish.
 *
 * Postgres READ COMMITTED lets an operator move/cap-change, an
 * event transfer, or a cancellation commit between publish's
 * SELECTs and its conditional UPDATEs. The UPDATE predicates are
 * therefore the binding: claim must re-check account + cap +
 * expiry, stamp must re-check owner + not-cancelled. SQLite
 * serialises writers (BEGIN IMMEDIATE) so that interleaving
 * cannot be reproduced here — the predicate shape is pinned
 * directly, and the evaluate/publish consistency half is proven
 * behaviourally: an available-but-attached pass (the state a
 * lost race or a return-to-available would leave) must not read
 * as publish entitlement when publish itself would refuse it.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { evaluateAccess, publishEvent } from "@/features/access";
import { makeEvent, useTempDb } from "./setup";

const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});

describe("S2 publish binding", () => {
  it("conditional claim/stamp carry account, cap, expiry, owner, not-cancelled", () => {
    const source = readFileSync("src/features/access/publish.ts", "utf8");
    const claim = source.match(/UPDATE event_passes[\s\S]*?\.run\(eventId, now, candidate\.id[^)]*\)/)?.[0] ?? "";
    expect(claim).toContain("account_id = ?");
    expect(claim).toContain("guest_cap >= ?");
    expect(claim).toContain("expires_at IS NULL OR expires_at > ?");
    const stamp = source.match(/UPDATE events SET published_at[\s\S]*?\.run\(now, eventId[^)]*\)/)?.[0] ?? "";
    expect(stamp).toContain("owner_account_id = ?");
    expect(stamp).toContain("cancelled_at IS NULL");
  });

  it("available-but-attached pass is not publish entitlement (evaluate agrees with publish)", async () => {
    const event = await makeEvent("S2 Binding Night");
    const other = await makeEvent("S2 Other Night");
    const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    const db = await getDb();
    await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`).run(account.id, event.id);
    await db.prepare(
      `INSERT INTO event_passes
         (id, account_id, attached_event_id, kind, status, guest_cap, source, granted_at, expires_at)
       VALUES (?, ?, ?, 'event_pass', 'available', 600, 'manual', ?, ?)`,
    ).run(randomUUID(), account.id, other.id, new Date().toISOString(), FUTURE);

    const verdict = await evaluateAccess({
      action: "publish_event", accountId: account.id, eventId: event.id, billableGuests: 10,
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe("ENTITLEMENT_REQUIRED");
    expect(await publishEvent({ eventId: event.id, accountId: account.id }))
      .toMatchObject({ ok: false, code: "ENTITLEMENT_REQUIRED" });
  });
});
