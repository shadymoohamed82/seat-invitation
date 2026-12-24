/**
 * Lane D — activation code invariant: ONE live code per occasion.
 *
 * Defect: issueActivationCode revoked prior issued codes and
 * inserted the new one inside withTransaction, but took no
 * event-row lock and migration 027 has no partial unique index
 * on (event_id) WHERE status='issued'. On Postgres (READ
 * COMMITTED, one pooled client per transaction) two concurrent
 * issues for the same event could both revoke the same prior
 * state, both insert, and both commit — two live codes, the
 * superseded one never invalidated. Redemption is CAS-protected
 * (issued→redeemed conditional UPDATE + published_at stamp), so
 * this was an invariant/honesty defect, not a double-spend: the
 * operator is told re-issue kills the old code, yet a leaked old
 * code stayed redeemable.
 *
 * Fix shape (house precedents: link-resends, seating-rules,
 * print-version): serialise issuance under the event-row lock —
 * `SELECT ... FROM events WHERE id = ? FOR UPDATE` on Postgres,
 * SQLite serialised by BEGIN IMMEDIATE — with the event state
 * checks, the revoke of superseded codes and the insert all
 * under that lock, so the second issuer waits and then revokes
 * the first issuer's code. No partial-unique migration: it would
 * fail to build over any duplicate issued rows the race already
 * wrote, and choosing which live code to kill is an operator
 * decision, not a migration's.
 *
 * Lock order is event row → activation_codes everywhere: redeem
 * takes the same event lock before reading/claiming its code.
 * Without that, issue (event→codes) racing redeem (codes→event,
 * via the published_at stamp) is an AB-BA deadlock on Postgres,
 * and issue could insert a live code for an event a concurrent
 * redeem just published.
 *
 * SQLite cannot reproduce the Postgres statement race (writers
 * serialise), so the RED here is structural — the lock machinery
 * and its ordering must exist in the issue/redeem paths — plus
 * the behavioural proof that parallel issues land exactly one
 * issued code with every superseded code dead, per event.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getDb, rows } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { issueActivationCode, redeemActivationCode } from "@/features/access";
import { makeEvent, useTempDb } from "./setup";

await useTempDb();

async function account(operator = false): Promise<string> {
  const { account: created } = await createAccount(
    `${randomUUID()}@example.com`,
    "correct-horse-battery",
  );
  if (operator) {
    await (await getDb())
      .prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`)
      .run(created.id);
  }
  return created.id;
}

/** A draft owned by `ownerId` (owner_account_id set, unpublished). */
async function draftFor(ownerId: string, name: string) {
  const event = await makeEvent(name);
  await (await getDb())
    .prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(ownerId, event.id);
  return event;
}

function issue(operatorId: string, ownerId: string, eventId: string) {
  return issueActivationCode({
    operatorAccountId: operatorId,
    accountId: ownerId,
    eventId,
    guestCap: 120,
    channel: "instapay",
    priceMinor: 5900,
    currency: "USD",
    reason: "Payment received and confirmed by hand",
  });
}

async function codeStatuses(eventId: string): Promise<string[]> {
  const db = await getDb();
  return rows<{ status: string }>(
    await db
      .prepare(
        `SELECT status FROM activation_codes WHERE event_id = ? ORDER BY issued_at, id`,
      )
      .all(eventId),
  ).map((r) => r.status);
}

describe("activation code issuance invariant", () => {
  it("parallel issues for one event leave exactly one live code; superseded codes are dead", async () => {
    const operator = await account(true);
    const host = await account();
    const event = await draftFor(host, "Issue Race Night");

    const results = await Promise.all(
      Array.from({ length: 8 }, () => issue(operator, host, event.id)),
    );
    for (const result of results) expect(result.ok).toBe(true);
    const issued = results.flatMap((r) => (r.ok ? [r] : []));

    const statuses = await codeStatuses(event.id);
    expect(statuses).toHaveLength(8);
    expect(statuses.filter((s) => s === "issued")).toHaveLength(1);
    expect(statuses.filter((s) => s === "revoked")).toHaveLength(7);

    // The one surviving code redeems; every superseded code the
    // operator was handed along the way refuses generically.
    const db = await getDb();
    const live = rows<{ id: string }>(
      await db
        .prepare(
          `SELECT id FROM activation_codes WHERE event_id = ? AND status = 'issued'`,
        )
        .all(event.id),
    );
    expect(live).toHaveLength(1);
    const survivor = issued.find((r) => r.codeId === live[0].id);
    expect(survivor).toBeDefined();
    for (const superseded of issued.filter((r) => r.codeId !== live[0].id)) {
      expect(
        await redeemActivationCode({
          accountId: host,
          eventId: event.id,
          code: superseded.code,
        }),
      ).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
    }
    const redeemed = await redeemActivationCode({
      accountId: host,
      eventId: event.id,
      code: survivor!.code,
    });
    expect(redeemed.ok).toBe(true);
    expect(await codeStatuses(event.id)).not.toContain("issued");
  });

  it("parallel issues for different events each keep their own one live code", async () => {
    const operator = await account(true);
    const host = await account();
    const a = await draftFor(host, "Issue Race A");
    const b = await draftFor(host, "Issue Race B");

    const results = await Promise.all([
      ...Array.from({ length: 4 }, () => issue(operator, host, a.id)),
      ...Array.from({ length: 4 }, () => issue(operator, host, b.id)),
    ]);
    for (const result of results) expect(result.ok).toBe(true);
    for (const event of [a, b]) {
      const statuses = await codeStatuses(event.id);
      expect(statuses).toHaveLength(4);
      expect(statuses.filter((s) => s === "issued")).toHaveLength(1);
      expect(statuses.filter((s) => s === "revoked")).toHaveLength(3);
    }
  });

  it("issue racing redeem never leaves a live code on a published event, nor two live codes", async () => {
    const operator = await account(true);
    const host = await account();
    const event = await draftFor(host, "Issue Redeem Race Night");
    const first = await issue(operator, host, event.id);
    if (!first.ok) throw new Error("seed issue failed");

    const [reissue, redeem] = await Promise.all([
      issue(operator, host, event.id),
      redeemActivationCode({ accountId: host, eventId: event.id, code: first.code }),
    ]);

    const db = await getDb();
    const ev = rows<{ published_at: string | null }>(
      await db.prepare(`SELECT published_at FROM events WHERE id = ?`).all(event.id),
    )[0];
    const statuses = await codeStatuses(event.id);
    expect(statuses.filter((s) => s === "issued").length).toBeLessThanOrEqual(1);
    if (redeem.ok) {
      // Redeem won: event open, re-issue must have refused rather
      // than minting a live code for an already-open night.
      expect(ev.published_at).not.toBeNull();
      expect(reissue.ok).toBe(false);
      expect(statuses).not.toContain("issued");
    } else {
      // Issue won: old code revoked before redeem read it, the
      // new code is the one live code, event still unpublished.
      expect(redeem).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
      expect(reissue.ok).toBe(true);
      expect(ev.published_at).toBeNull();
      expect(statuses.filter((s) => s === "issued")).toHaveLength(1);
    }
  });

  it("structural: issue and redeem serialise on the event row lock, event before codes", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/features/access/activation.ts"),
      "utf8",
    );
    // The locked event read lives in activation-claims.ts since
    // the 598/600 extraction; the call-order pins below still
    // read activation.ts, where issue/redeem take the lock.
    const claims = fs.readFileSync(
      path.join(process.cwd(), "src/features/access/activation-claims.ts"),
      "utf8",
    );
    expect(src).toContain('from "./activation-claims"');
    // The locked event read exists and is Postgres-only (SQLite
    // serialises writers with BEGIN IMMEDIATE — house precedent).
    const helper = claims.slice(claims.indexOf("async function eventRowLocked"));
    expect(helper).toContain('kind === "pg"');
    expect(helper).toContain("FOR UPDATE");
    expect(helper).toContain("FROM events WHERE id = ?");

    // Issue: the event lock is taken before superseded codes are
    // revoked and the new code inserted, inside the transaction.
    const issueFn = src.slice(
      src.indexOf("export async function issueActivationCode"),
      src.indexOf("interface CodeRow"),
    );
    expect(issueFn).toContain("withTransaction");
    const issueLockAt = issueFn.indexOf("eventRowLocked");
    expect(issueLockAt).toBeGreaterThan(-1);
    expect(issueLockAt).toBeLessThan(
      issueFn.indexOf("UPDATE activation_codes SET status = 'revoked'"),
    );
    expect(issueLockAt).toBeLessThan(
      issueFn.indexOf("INSERT INTO activation_codes"),
    );

    // Redeem: same lock order (event row before the code read and
    // claim), so issue-vs-redeem cannot AB-BA deadlock and a
    // redeem that wins publishes before any re-issue can mint.
    const redeemFn = src.slice(
      src.indexOf("export async function redeemActivationCode"),
      src.indexOf("export async function revokeActivationCode"),
    );
    const redeemLockAt = redeemFn.indexOf("eventRowLocked");
    expect(redeemLockAt).toBeGreaterThan(-1);
    expect(redeemLockAt).toBeLessThan(redeemFn.indexOf("WHERE code_hash = ?"));
    expect(redeemLockAt).toBeLessThan(
      redeemFn.indexOf("SET status = 'redeemed'"),
    );
  });
});
