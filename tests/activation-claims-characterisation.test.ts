/**
 * Characterisation of the activation claim rules, written BEFORE
 * extracting them from activation.ts into activation-claims.ts
 * (activation.ts hit 598/600 after Inventory37). Every case goes
 * through the public feature API (@/features/access) only, so the
 * file must pass unchanged before and after the extraction —
 * that is the zero-behaviour-change proof for the move.
 *
 * Pinned here, beyond the race/structural pins in
 * activation-request-reference-race.test.ts and the reuse cases
 * in access-activation.test.ts:
 * - the exact paymentReferenceKey boundaries (alnum length,
 *   digit count, digit share) that decide whether a free-text
 *   note keys as a transfer reference at all;
 * - which stored statuses claim a reference against a new
 *   request (awaiting/code_issued/redeemed) and which do not
 *   (cancelled), versus against issue (code_issued/redeemed
 *   only — a rival awaiting claim does not block issue, the
 *   first verified claim wins and then blocks the rival);
 * - non-keying notes (prose, empty, non-ASCII digits) never
 *   collide, including with the ASCII form of the same digits:
 *   the JS normalisation strips everything outside [a-z0-9]
 *   after lowercasing, so any future normalised column/index
 *   must reproduce exactly that or it changes behaviour;
 * - the same event re-claiming its own reference is idempotent
 *   (the scan excludes the caller's event by construction);
 * - getActivationState's event read (the unlocked eventRow the
 *   extraction moves) still answers owner vs stranger.
 */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb, rows } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  getActivationState,
  issueActivationCode,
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

function request(accountId: string, eventId: string, note?: string | null) {
  return requestActivation({
    accountId, eventId, channel: "instapay", note,
  });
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

/** Seed a request row directly, in a status no API path reaches
 *  on demand (cancelled / redeemed / a rival awaiting claim). */
async function seedRequest(
  accountId: string, eventId: string, note: string, status: string,
) {
  const now = new Date().toISOString();
  await (await getDb())
    .prepare(
      `INSERT INTO activation_requests
         (id, account_id, event_id, channel, note, status, created_at, updated_at)
       VALUES (?, ?, ?, 'instapay', ?, ?, ?, ?)`,
    )
    .run(randomUUID(), accountId, eventId, note, status, now, now);
}

/** Two events, same host: claim noteA on the first, then noteB
 *  on the second. Returns the second result. */
async function secondClaim(noteA: string, noteB: string) {
  const host = await account();
  const a = await draftFor(host, "Claim A");
  const b = await draftFor(host, "Claim B");
  const first = await request(host, a.id, noteA);
  expect(first.ok).toBe(true);
  return request(host, b.id, noteB);
}

describe("payment-reference keying boundaries (characterisation)", () => {
  it("keys at exactly 8 alnum / 6 digits, separators and case ignored", async () => {
    expect(await secondClaim("AB123456", "ab 123456"))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
  });

  it("keys when digits are exactly half the alnum length", async () => {
    // ABCDEF123456: 12 alnum, 6 digits, 6*2 >= 12.
    expect(await secondClaim("ABCDEF123456", "abcdef-123456"))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
  });

  it("does not key when digits are under half, however long", async () => {
    // ABCDEFG123456: 13 alnum, 6 digits, 6*2 < 13 — prose-shaped.
    const second = await secondClaim("ABCDEFG123456", "abcdefg 123456");
    expect(second.ok).toBe(true);
  });

  it("does not key under 6 digits or under 8 alnum", async () => {
    // ABC12345: 8 alnum but only 5 digits.
    expect((await secondClaim("ABC12345", "abc-12345")).ok).toBe(true);
    // AB12345: 7 alnum (and 5 digits) — under both floors.
    expect((await secondClaim("AB12345", "ab 12345")).ok).toBe(true);
  });

  it("prose carrying digits never collides with itself", async () => {
    const note = "paid 123456 on tuesday morning, thanks";
    expect((await secondClaim(note, note)).ok).toBe(true);
  });

  it("empty and whitespace notes claim nothing", async () => {
    const host = await account();
    for (const note of [null, "", "   "]) {
      const event = await draftFor(host, "No Reference Night");
      expect((await request(host, event.id, note)).ok).toBe(true);
    }
  });

  it("non-ASCII digits strip out: no key, no collision with the ASCII form", async () => {
    // Arabic-Indic digits are outside [a-z0-9], so this note
    // normalises to "ipn" and never keys — pinned as-is; the
    // human verifying the money is the last word either way.
    const arabicDigits = "IPN-٢٠٢٦-٨٨٤١-٥٥٢٠";
    expect((await secondClaim(arabicDigits, arabicDigits)).ok).toBe(true);
    expect((await secondClaim("IPN-2026-8841-5520", arabicDigits)).ok)
      .toBe(true);
  });

  it("the same event re-claiming its own reference stays one request", async () => {
    const host = await account();
    const event = await draftFor(host, "Own Reference Night");
    const first = await request(host, event.id, "IPN-2026-8841-5520");
    if (!first.ok) throw new Error("seed request failed");
    const again = await request(host, event.id, "ipn 2026 8841 5520");
    expect(again.ok && again.requestId === first.requestId).toBe(true);
    const stored = rows(
      await (await getDb())
        .prepare(`SELECT id FROM activation_requests WHERE event_id = ?`)
        .all(event.id),
    );
    expect(stored).toHaveLength(1);
  });
});

describe("which stored statuses claim a reference (characterisation)", () => {
  it("awaiting, code_issued and redeemed block a new request; cancelled does not", async () => {
    const host = await account();
    const cases: [string, string, boolean][] = [
      // [seeded status, reference, second request allowed?]
      ["awaiting", "IPN-1000-2000-3000", false],
      ["code_issued", "IPN-1000-2000-3001", false],
      ["redeemed", "IPN-1000-2000-3002", false],
      ["cancelled", "IPN-1000-2000-3003", true],
    ];
    for (const [status, note, allowed] of cases) {
      const holder = await draftFor(host, `Holder ${status}`);
      await seedRequest(host, holder.id, note, status);
      const challenger = await draftFor(host, `Challenger ${status}`);
      const result = await request(host, challenger.id, note.toLowerCase());
      expect(result.ok, `${status} claim`).toBe(allowed);
      if (!allowed) {
        expect(result).toEqual({ ok: false, code: "VALIDATION_FAILED" });
      }
    }
  });

  it("issue is blocked by code_issued/redeemed rivals, not by an awaiting rival", async () => {
    const operator = await account(true);
    const host = await account();

    // Rival only awaiting: first verified claim wins.
    const rivalAwaiting = await draftFor(host, "Rival Awaiting");
    await seedRequest(host, rivalAwaiting.id, "IPN-4000-5000-6000", "awaiting");
    const winner = await draftFor(host, "First Verified");
    await seedRequest(host, winner.id, "ipn400050006000", "awaiting");
    expect((await issue(operator, host, winner.id)).ok).toBe(true);

    // Rival already verified (code_issued) or spent (redeemed):
    // the same transfer can never verify a second night.
    for (const [status, note] of [
      ["code_issued", "IPN-4000-5000-6001"],
      ["redeemed", "IPN-4000-5000-6002"],
    ] as const) {
      const holder = await draftFor(host, `Verified Holder ${status}`);
      await seedRequest(host, holder.id, note, status);
      const challenger = await draftFor(host, `Issue Challenger ${status}`);
      await seedRequest(host, challenger.id, note.toLowerCase(), "awaiting");
      expect(await issue(operator, host, challenger.id))
        .toEqual({ ok: false, code: "VALIDATION_FAILED" });
      const codes = rows(
        await (await getDb())
          .prepare(`SELECT id FROM activation_codes WHERE event_id = ?`)
          .all(challenger.id),
      );
      expect(codes).toHaveLength(0);
    }
  });

  it("issue with a non-keying note is never blocked by an identical note elsewhere", async () => {
    const operator = await account(true);
    const host = await account();
    const other = await draftFor(host, "Prose Holder");
    await seedRequest(host, other.id, "paid tuesday morning", "redeemed");
    const event = await draftFor(host, "Prose Challenger");
    await seedRequest(host, event.id, "paid tuesday morning", "awaiting");
    expect((await issue(operator, host, event.id)).ok).toBe(true);
  });
});

describe("activation state event read (characterisation)", () => {
  it("owner sees draft, stranger sees null, unknown event sees null", async () => {
    const host = await account();
    const stranger = await account();
    const event = await draftFor(host, "State Night");
    const state = await getActivationState({
      accountId: host, eventId: event.id,
    });
    expect(state?.state).toBe("draft");
    expect(state?.eventId).toBe(event.id);
    expect(await getActivationState({
      accountId: stranger, eventId: event.id,
    })).toBeNull();
    expect(await getActivationState({
      accountId: host, eventId: randomUUID(),
    })).toBeNull();
  });
});
