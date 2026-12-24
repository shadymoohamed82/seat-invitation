/**
 * Lane D — activation request duplicates + payment-reference
 * replay across events (residuals named by Inventory36).
 *
 * Defect 1: requestActivation read the event row UNLOCKED, then
 * checked for an open request, then inserted. On Postgres two
 * concurrent requests for the same event could both see "no open
 * request" and both insert — duplicate awaiting rows for one
 * night (migration 027 has no partial unique index on
 * (event_id) WHERE status IN ('awaiting','code_issued'), and
 * building one over duplicates the race already wrote is an
 * operator decision, not a migration's). The same window let a
 * request racing issue insert a fresh awaiting row beside the
 * code_issued one, and a request racing redeem insert awaiting
 * for an event that just published.
 *
 * Defect 2: the payment-reference claim ("one transfer, one
 * night") is a check-then-write scan across events. An event-row
 * lock serialises only ONE event, so two concurrent claims of
 * the same reference for two DIFFERENT events (request vs
 * request, correction vs request, or issue vs issue over
 * pre-existing duplicate awaiting rows) could both pass the scan
 * and both claim — one transfer paying for two nights.
 *
 * Fix shape: requestActivation takes the same event-row lock as
 * issue/redeem (eventRowLocked), and both reference-claiming
 * paths (request insert/correction, issue) take a
 * transaction-scoped advisory lock keyed by the normalised
 * reference (lockOperationId pattern) AFTER the event lock and
 * BEFORE the claim scan, so the scan re-reads committed state.
 * Global lock order: event row → reference advisory →
 * activation_requests/codes. Advisory-first (the check-in
 * precedent) is impossible here without a mixed order: issue
 * only learns the reference from the request row, which is only
 * stable under the event lock, and a mixed order is AB-BA on the
 * same event. Event-first cannot cycle: the advisory holder's
 * remaining writes touch only its own event's rows (already
 * event-locked) plus a plain-SELECT scan, so it never waits on
 * the waiter's event. Redeem takes no advisory: it moves
 * code_issued → redeemed, both already in every claim set, so
 * it creates no new claim. Authorisation checks stay BEFORE
 * the advisory/scan, so a stranger learns nothing about whether
 * a reference is claimed (same refusal either way).
 *
 * SQLite cannot reproduce the Postgres races (BEGIN IMMEDIATE
 * serialises writers; lockOperationId is a no-op there), so the
 * RED is structural — lock presence, keying and ordering in the
 * claim paths — plus behavioural invariants under parallel
 * calls that must hold on either engine. Named honestly: the
 * parallel cases pass on SQLite even unfixed; the structural
 * pins are what fail before the fix.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb, rows } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  issueActivationCode,
  redeemActivationCode,
  requestActivation,
} from "@/features/access";
import { makeEvent, useTempDb } from "./setup";

beforeEach(async () => {
  await useTempDb();
});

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

async function requestRows(): Promise<
  { id: string; event_id: string; status: string; note: string | null }[]
> {
  const db = await getDb();
  return rows(
    await db
      .prepare(
        `SELECT id, event_id, status, note FROM activation_requests ORDER BY created_at, id`,
      )
      .all(),
  );
}

/** Seed an awaiting row directly — a pre-fix duplicate pair. */
async function seedAwaiting(accountId: string, eventId: string, note: string) {
  const now = new Date().toISOString();
  await (await getDb())
    .prepare(
      `INSERT INTO activation_requests
         (id, account_id, event_id, channel, note, status, created_at, updated_at)
       VALUES (?, ?, ?, 'instapay', ?, 'awaiting', ?, ?)`,
    )
    .run(randomUUID(), accountId, eventId, note, now, now);
}

describe("activation request + reference claim serialisation", () => {
  it("parallel requests for one event land exactly one awaiting row, one id", async () => {
    const host = await account();
    const event = await draftFor(host, "Request Race Night");
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        requestActivation({
          accountId: host,
          eventId: event.id,
          channel: "instapay",
          note: "IPN-2026-8841-5520",
        }),
      ),
    );
    for (const r of results) expect(r.ok).toBe(true);
    const ids = new Set(results.flatMap((r) => (r.ok ? [r.requestId] : [])));
    expect(ids.size).toBe(1);
    const stored = await requestRows();
    expect(stored).toHaveLength(1);
    expect(stored[0].status).toBe("awaiting");
  });

  it("parallel same-reference claims for different events/accounts: exactly one wins", async () => {
    const host = await account();
    const other = await account();
    const a = await draftFor(host, "Reference Race A");
    const b = await draftFor(host, "Reference Race B");
    const c = await draftFor(other, "Reference Race C");
    // Same transfer, three formattings, three events.
    const results = await Promise.all([
      requestActivation({ accountId: host, eventId: a.id, channel: "instapay", note: "IPN-2026-8841-5520" }),
      requestActivation({ accountId: host, eventId: b.id, channel: "instapay", note: "ipn 2026 8841 5520" }),
      requestActivation({ accountId: other, eventId: c.id, channel: "vodafone-cash", note: "IPN202688415520" }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const loser of results.filter((r) => !r.ok)) {
      expect(loser).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    }
    expect(await requestRows()).toHaveLength(1);
  });

  it("parallel corrections to the same new reference: exactly one claims it", async () => {
    const host = await account();
    const a = await draftFor(host, "Correction Race A");
    const b = await draftFor(host, "Correction Race B");
    for (const event of [a, b]) {
      const seeded = await requestActivation({
        accountId: host, eventId: event.id,
        channel: "instapay", note: "sent this morning",
      });
      expect(seeded.ok).toBe(true);
    }
    const results = await Promise.all([
      requestActivation({ accountId: host, eventId: a.id, channel: "instapay", note: "VF-9999-8888-7777" }),
      requestActivation({ accountId: host, eventId: b.id, channel: "instapay", note: "vf 9999 8888 7777" }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, code: "VALIDATION_FAILED" },
    ]);
    const stored = await requestRows();
    expect(stored).toHaveLength(2);
    expect(
      stored.filter((r) => r.note?.replace(/[^a-z0-9]/gi, "").toLowerCase() === "vf999988887777"),
    ).toHaveLength(1);
  });

  it("parallel issues over duplicate awaiting rows sharing a reference: exactly one verifies", async () => {
    const operator = await account(true);
    const host = await account();
    const other = await account();
    const a = await draftFor(host, "Issue Reference Race A");
    const b = await draftFor(other, "Issue Reference Race B");
    // Pre-fix duplicates: both awaiting, same transfer claimed.
    await seedAwaiting(host, a.id, "IPN-2026-8841-5520");
    await seedAwaiting(other, b.id, "ipn202688415520");
    const results = await Promise.all([
      issue(operator, host, a.id),
      issue(operator, other, b.id),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, code: "VALIDATION_FAILED" },
    ]);
    const stored = await requestRows();
    expect(stored.filter((r) => r.status === "code_issued")).toHaveLength(1);
    expect(stored.filter((r) => r.status === "awaiting")).toHaveLength(1);
    const db = await getDb();
    const codes = rows<{ status: string }>(
      await db.prepare(`SELECT status FROM activation_codes`).all(),
    );
    expect(codes).toEqual([{ status: "issued" }]);
  });

  it("request racing issue/redeem on one event never duplicates or resurrects awaiting", async () => {
    const operator = await account(true);
    const host = await account();
    const event = await draftFor(host, "Request Issue Race Night");
    const first = await requestActivation({
      accountId: host, eventId: event.id,
      channel: "instapay", note: "IPN-2026-8841-5520",
    });
    if (!first.ok) throw new Error("seed request failed");

    const [again, issued] = await Promise.all([
      requestActivation({
        accountId: host, eventId: event.id,
        channel: "instapay", note: "IPN-2026-8841-5520",
      }),
      issue(operator, host, event.id),
    ]);
    if (!issued.ok) throw new Error("issue failed");
    // Idempotent either way: same single request, now code_issued.
    expect(again.ok && again.requestId === first.requestId).toBe(true);
    let stored = await requestRows();
    expect(stored).toHaveLength(1);
    expect(stored[0].status).toBe("code_issued");

    const [late, redeemed] = await Promise.all([
      requestActivation({
        accountId: host, eventId: event.id,
        channel: "instapay", note: "IPN-2026-8841-5520",
      }),
      redeemActivationCode({ accountId: host, eventId: event.id, code: issued.code }),
    ]);
    expect(redeemed.ok).toBe(true);
    // Before redeem: idempotent code_issued answer. After: the
    // event is open, so a plain state refusal. Never a new row.
    if (!late.ok) expect(late).toEqual({ ok: false, code: "PASS_STATE_CONFLICT" });
    stored = await requestRows();
    expect(stored).toHaveLength(1);
    expect(stored[0].status).toBe("redeemed");
  });

  it("a stranger's refusal reveals nothing about a claimed reference", async () => {
    const host = await account();
    const stranger = await account();
    const event = await draftFor(host, "Oracle Night");
    const claimed = await requestActivation({
      accountId: host, eventId: event.id,
      channel: "instapay", note: "IPN-2026-8841-5520",
    });
    expect(claimed.ok).toBe(true);
    // Foreign event: identical answer whether the reference is
    // claimed or free — authorisation is judged before the claim.
    const withClaimed = await requestActivation({
      accountId: stranger, eventId: event.id,
      channel: "instapay", note: "ipn202688415520",
    });
    const withFree = await requestActivation({
      accountId: stranger, eventId: event.id,
      channel: "instapay", note: "IPN-0000-1111-2222",
    });
    expect(withClaimed).toEqual(withFree);
    expect(withClaimed).toEqual({ ok: false, code: "OWNER_ACCOUNT_REQUIRED" });
    expect(await requestRows()).toHaveLength(1);
  });

  it("structural: event lock then reference advisory, before every claim scan/write", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/features/access/activation.ts"),
      "utf8",
    );
    // The claim helpers live in activation-claims.ts since the
    // 598/600 extraction; the call-order pins below still read
    // activation.ts, where request/issue/redeem call them.
    const claims = fs.readFileSync(
      path.join(process.cwd(), "src/features/access/activation-claims.ts"),
      "utf8",
    );
    expect(src).toContain('from "./activation-claims"');

    // One helper owns the advisory key, so request and issue can
    // never drift onto different locks for the same reference.
    const helper = claims.slice(
      claims.indexOf("async function lockPaymentReference"),
      claims.indexOf("async function referenceClaimedForOtherEvent"),
    );
    expect(helper).toContain("lockOperationId");
    expect(helper).toContain("activation-payment-reference:${key}");

    // Request: event row LOCKED (not the unlocked read), owner
    // judged before the advisory (no reference oracle for a
    // stranger), advisory before the claim scan and before the
    // open-request read / correction / insert it serialises.
    const requestFn = src.slice(src.indexOf("export async function requestActivation"));
    expect(requestFn).toContain("eventRowLocked");
    expect(requestFn).not.toContain("await eventRow(");
    const reqEventLock = requestFn.indexOf("eventRowLocked");
    const reqOwner = requestFn.indexOf("OWNER_ACCOUNT_REQUIRED");
    const reqAdvisory = requestFn.indexOf("lockPaymentReference");
    const reqScan = requestFn.indexOf("referenceClaimedForOtherEvent");
    expect(reqEventLock).toBeGreaterThan(-1);
    expect(reqEventLock).toBeLessThan(reqOwner);
    expect(reqOwner).toBeLessThan(reqAdvisory);
    expect(reqAdvisory).toBeLessThan(reqScan);
    expect(reqAdvisory).toBeLessThan(requestFn.indexOf("INSERT INTO activation_requests"));
    expect(reqAdvisory).toBeLessThan(
      requestFn.indexOf("UPDATE activation_requests SET channel"),
    );

    // Issue: same global order — event lock, then advisory keyed
    // by the (now stable) request note, then the claim scan,
    // then the code insert + code_issued transition.
    const issueFn = src.slice(
      src.indexOf("export async function issueActivationCode"),
      src.indexOf("interface CodeRow"),
    );
    const issueEventLock = issueFn.indexOf("eventRowLocked");
    const issueAdvisory = issueFn.indexOf("lockPaymentReference");
    const issueScan = issueFn.indexOf("referenceClaimedForOtherEvent");
    expect(issueEventLock).toBeGreaterThan(-1);
    expect(issueEventLock).toBeLessThan(issueAdvisory);
    expect(issueAdvisory).toBeLessThan(issueScan);
    expect(issueAdvisory).toBeLessThan(issueFn.indexOf("INSERT INTO activation_codes"));
    expect(issueAdvisory).toBeLessThan(
      issueFn.indexOf("SET status = 'code_issued'"),
    );

    // Redeem: no advisory — code_issued → redeemed stays inside
    // every claim set, and event → codes order is unchanged.
    const redeemFn = src.slice(
      src.indexOf("export async function redeemActivationCode"),
      src.indexOf("export async function revokeActivationCode"),
    );
    expect(redeemFn).toContain("eventRowLocked");
    expect(redeemFn).not.toContain("lockPaymentReference");
    expect(redeemFn).not.toContain("lockOperationId");
  });
});
