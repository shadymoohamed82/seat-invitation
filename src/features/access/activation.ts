/**
 * Access feature — manual activation (slice 6, slice B/C §5.3/5.5).
 *
 * Manual-first money flow (approved 2026-12-21): the host
 * pays by InstaPay or Vodafone Cash first (bank/Fiverr/PayPal
 * stay recordable for operator-arranged cases); a HUMAN
 * confirms the money
 * actually arrived (never a screenshot as proof, no provider
 * integration, nothing sent automatically — the code reaches the
 * host by whatever human channel they already talk on); the
 * operator generates a one-time code bound to ONE account + ONE
 * event; the host redeems it and that event opens.
 *
 * Security shape:
 * - The plaintext code exists once, in the issue response. Only
 *   its SHA-256 hash is stored; audit rows carry cap/channel/
 *   event, never the code or its hash.
 * - Binding is checked server-side on redeem: a code held by
 *   another account, or aimed at another event, answers the same
 *   generic ACTIVATION_CODE_INVALID as a wrong code — the
 *   response never confirms which binding failed. USED/EXPIRED
 *   are named only when the binding itself matches, so they
 *   cannot be used to probe someone else's code.
 * - Single-use is a conditional UPDATE (issued → redeemed) in
 *   the same transaction that attaches the pass and stamps
 *   published_at: exactly one redeemer wins, a replay spends
 *   nothing, and a cap refusal leaves the code live.
 * - Issue re-checks is_operator inside its transaction (slice 4
 *   rule: a route bug cannot mint money), needs a typed reason,
 *   and revokes any previous live code for the event — one live
 *   code per night, so a leaked old code dies on re-issue. That
 *   invariant is serialised on the event row lock (see
 *   eventRowLocked): without it, two concurrent issues on
 *   Postgres could both revoke the same prior state and both
 *   insert, leaving two live codes.
 * - Redeem is rate-limited at the route (auth bucket); the code
 *   itself carries ~80 bits from an unambiguous alphabet.
 *
 * The pass minted on redeem is source='manual', source_ref = the
 * code id, so the ledger traces money → code → pass → night.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getDb, lockOperationId, nowIso, row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { countBillableGuests } from "@/lib/shared/billable-guests";
import { priceWithinBand, tierForCap } from "@/lib/shared/pricing";

export const ACTIVATION_CHANNELS = ["instapay", "vodafone-cash", "bank", "fiverr", "paypal"] as const;
export type ActivationChannel = (typeof ACTIVATION_CHANNELS)[number];

/** A code lives 30 days from issue — long enough for a host
 *  preparing a night, short enough that a stray code dies. */
export const ACTIVATION_CODE_TTL_MS = 30 * 24 * 3600 * 1000;

export type ActivationErrorCode =
  | "OPERATOR_REQUIRED"
  | "REASON_REQUIRED"
  | "ACCOUNT_NOT_FOUND"
  | "EVENT_NOT_FOUND"
  | "OWNER_ACCOUNT_REQUIRED"
  | "EVENT_CANCELLED"
  | "PASS_STATE_CONFLICT"
  | "VALIDATION_FAILED"
  | "ACTIVATION_CODE_INVALID"
  | "ACTIVATION_CODE_USED"
  | "ACTIVATION_CODE_EXPIRED"
  | "GUEST_CAP_EXCEEDED";

export type ActivationResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: ActivationErrorCode };

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

function generateCode(): string {
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

/** Paste-friendly normalisation: case, spaces and dashes are
 *  presentation, not identity. */
export function normaliseActivationCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z2-9]/g, "");
}

function hashCode(normalised: string): string {
  return createHash("sha256").update(normalised, "utf8").digest("hex");
}

function cleanReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const clean = reason.trim().slice(0, 500);
  return clean.length >= 3 ? clean : null;
}

/**
 * Anti-fraud key for a payer-typed transfer reference (the note).
 * Only reference-shaped notes key: mostly digits, ≥6 of them,
 * separators/case ignored — "IPN-2026-8841" = "ipn 2026 8841",
 * prose never collides. A reference claimed for a DIFFERENT
 * event cannot pay for a second night/account. The scan below
 * is serialised by lockPaymentReference; long-term shape is a
 * structured column + unique index (migration) — this scan is
 * sized for the manual queue, human verify stays last word.
 */
function paymentReferenceKey(note: string | null | undefined): string | null {
  if (!note) return null;
  const alnum = note.toLowerCase().replace(/[^a-z0-9]/g, "");
  const digits = alnum.replace(/[^0-9]/g, "").length;
  if (alnum.length < 8 || digits < 6 || digits * 2 < alnum.length) return null;
  return alnum;
}

/**
 * Serialise one payment-reference claim across events: claims
 * for two events hold two different event rows, so both could
 * pass the scan below and both write — one transfer paying for
 * two nights. This transaction-scoped advisory lock, keyed by
 * the normalised reference (lockOperationId pattern; no-op on
 * SQLite, whose BEGIN IMMEDIATE serialises writers), makes the
 * second claim wait, then scan committed state and refuse. One
 * helper owns the key so request/issue cannot drift apart.
 *
 * Global order: event row → this advisory → requests/codes, in
 * BOTH claim paths. Advisory-first (check-in precedent) cannot
 * work for issue — its reference is known only from the request
 * row, stable only under the event lock — and a mixed order
 * would AB-BA deadlock on one event. Event-first cannot cycle:
 * the holder's remaining writes touch only its own already-
 * event-locked event's rows and its scan is a plain SELECT, so
 * it never waits on a waiter's event. Callers authorise first
 * (no probing a claimed reference); redeem takes none, as
 * code_issued → redeemed stays inside every claim set.
 */
async function lockPaymentReference(db: DbAdapter, key: string): Promise<void> {
  await lockOperationId(db, `activation-payment-reference:${key}`);
}

async function referenceClaimedForOtherEvent(
  db: DbAdapter, key: string, eventId: string, statuses: readonly string[],
): Promise<boolean> {
  const placeholders = statuses.map(() => "?").join(", ");
  const claimed = rows<{ note: string | null }>(
    await db.prepare(
      `SELECT note FROM activation_requests
       WHERE event_id != ? AND status IN (${placeholders}) AND note IS NOT NULL`,
    ).all(eventId, ...statuses),
  );
  return claimed.some((r) => paymentReferenceKey(r.note) === key);
}

export interface EventRow {
  owner_account_id: string | null;
  published_at: string | null;
  cancelled_at: string | null;
}

export async function eventRow(db: DbAdapter, eventId: string): Promise<EventRow | undefined> {
  return row<EventRow>(
    await db
      .prepare(`SELECT owner_account_id, published_at, cancelled_at FROM events WHERE id = ?`)
      .get(eventId),
  );
}

/**
 * The event row, locked for the rest of the caller's transaction
 * (Postgres `FOR UPDATE`; SQLite serialises writers with BEGIN
 * IMMEDIATE, so it needs no lock clause — the link-resends /
 * seating-rules / print-version precedent).
 *
 * This lock is what makes "one live code per event" true under
 * concurrency: issue reads the event state, revokes superseded
 * codes and inserts the new code all under it, so a concurrent
 * issuer waits, then re-reads the committed state and revokes
 * the winner's code instead of inserting beside it. A partial
 * unique index on (event_id) WHERE status = 'issued' would be
 * the other guard, but it would fail to build over any duplicate
 * issued rows the unlocked race already wrote, and picking which
 * live code dies is an operator decision — the lock prevents new
 * duplicates without touching history.
 *
 * Lock order is event row → reference advisory (claim paths
 * only, lockPaymentReference) → activation_requests/codes:
 * issue, redeem and request all take this lock first, so none
 * can AB-BA deadlock another (redeem's published_at stamp
 * writes the event row last) and each re-reads committed state
 * — a redeem that wins publishes before a racing re-issue can
 * mint a live code for an open event or a racing request can
 * insert awaiting beside it, and concurrent requests for one
 * event land one open row instead of duplicates. Callers must
 * already hold a transaction and hold no code/request-row or
 * advisory locks before calling this.
 */
async function eventRowLocked(
  db: DbAdapter,
  eventId: string,
): Promise<EventRow | undefined> {
  const lock = db.kind === "pg" ? " FOR UPDATE" : "";
  return row<EventRow>(
    await db
      .prepare(
        `SELECT owner_account_id, published_at, cancelled_at FROM events WHERE id = ?${lock}`,
      )
      .get(eventId),
  );
}

async function audit(
  db: DbAdapter,
  entry: {
    actorAccountId: string;
    actorKind: "operator" | "owner";
    action: string;
    passId?: string | null;
    eventId?: string | null;
    targetAccountId?: string | null;
    after?: unknown;
    reason?: string | null;
  },
): Promise<void> {
  await db.prepare(
    `INSERT INTO access_audit_log
       (id, actor_account_id, actor_kind, action, pass_id, event_id,
        target_account_id, after_json, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(), entry.actorAccountId, entry.actorKind, entry.action,
    entry.passId ?? null, entry.eventId ?? null, entry.targetAccountId ?? null,
    entry.after === undefined ? null : JSON.stringify(entry.after),
    entry.reason ?? null, nowIso(),
  );
}

export interface IssueActivationCodeInput {
  operatorAccountId: string;
  accountId: string;
  eventId: string;
  guestCap: number;
  channel: string;
  priceMinor?: number | null;
  currency?: string | null;
  expiresAt?: string | null;
  reason: string;
}

/**
 * Generate the one-time code. Operator + reason + binding are
 * all re-checked inside the transaction; the plaintext is
 * returned exactly once and stored nowhere.
 */
export async function issueActivationCode(
  input: IssueActivationCodeInput,
): Promise<ActivationResult<{ code: string; codeId: string; expiresAt: string; guestCap: number }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  const tier = tierForCap(input.guestCap);
  if (!tier) return { ok: false, code: "VALIDATION_FAILED" };
  if (!ACTIVATION_CHANNELS.includes(input.channel as ActivationChannel)) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  // Exact amount + currency actually received are required:
  // a code is the receipt for verified money, and the ledger
  // (refund/credit reconciliation) cannot reconcile a null
  // amount. No silent USD default for an EGP transfer either.
  const currency = (input.currency?.trim() || "").toUpperCase();
  const priceMinor = input.priceMinor ?? null;
  if (priceMinor === null || !Number.isInteger(priceMinor) || priceMinor <= 0) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  if (!priceWithinBand(tier, priceMinor, currency)) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  if (input.eventId === DEMO_EVENT_ID) return { ok: false, code: "VALIDATION_FAILED" };
  const expiresAt = input.expiresAt
    ?? new Date(Date.now() + ACTIVATION_CODE_TTL_MS).toISOString();

  return withTransaction(async (db) => {
    const operator = row<{ is_operator: number }>(
      await db.prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`)
        .get(input.operatorAccountId),
    );
    if (operator?.is_operator !== 1) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const account = row<{ id: string }>(
      await db.prepare(`SELECT id FROM host_accounts WHERE id = ?`).get(input.accountId),
    );
    if (!account) return { ok: false, code: "ACCOUNT_NOT_FOUND" } as const;
    // Locked read: owner/cancelled/published checks, the revoke
    // of superseded codes and the insert below are one serialised
    // unit per event (eventRowLocked) — a concurrent issue or
    // redeem for this event waits, then sees committed state.
    const event = await eventRowLocked(db, input.eventId);
    if (!event) return { ok: false, code: "EVENT_NOT_FOUND" } as const;
    if (event.owner_account_id !== input.accountId) {
      return { ok: false, code: "OWNER_ACCOUNT_REQUIRED" } as const;
    }
    if (event.cancelled_at) return { ok: false, code: "EVENT_CANCELLED" } as const;
    if (event.published_at) return { ok: false, code: "PASS_STATE_CONFLICT" } as const;

    const request = row<{ id: string; channel: string; note: string | null }>(
      await db.prepare(
        `SELECT id, channel, note FROM activation_requests
         WHERE event_id = ? AND account_id = ? AND status = 'awaiting'
         ORDER BY created_at DESC LIMIT 1`,
      ).get(input.eventId, input.accountId),
    );
    if (request) {
      // Issuing against a different channel than the payer
      // claimed is a mismatch, not a silent correction.
      if (request.channel !== input.channel) {
        return { ok: false, code: "VALIDATION_FAILED" } as const;
      }
      // One transfer, one night: a reference already verified
      // for another event can never verify here. Advisory lock
      // (event already locked above) before the scan, so a
      // concurrent claim for another event serialises here.
      const key = paymentReferenceKey(request.note);
      if (key) await lockPaymentReference(db, key);
      if (key && await referenceClaimedForOtherEvent(db, key, input.eventId, ["code_issued", "redeemed"])) {
        return { ok: false, code: "VALIDATION_FAILED" } as const;
      }
    }
    const now = nowIso();
    // One live code per event: re-issuing kills the previous
    // one. Atomic with the insert under the event row lock, so
    // no concurrent issuer's code can survive beside this one.
    await db.prepare(
      `UPDATE activation_codes SET status = 'revoked'
       WHERE event_id = ? AND status = 'issued'`,
    ).run(input.eventId);
    const code = generateCode();
    const codeId = randomUUID();
    await db.prepare(
      `INSERT INTO activation_codes
         (id, code_hash, account_id, event_id, request_id, guest_cap,
          channel, price_minor, currency, status, issued_by, issued_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?)`,
    ).run(
      codeId, hashCode(normaliseActivationCode(code)), input.accountId,
      input.eventId, request?.id ?? null, input.guestCap, input.channel,
      priceMinor, currency,
      input.operatorAccountId, now, expiresAt,
    );
    if (request) {
      await db.prepare(
        `UPDATE activation_requests SET status = 'code_issued', updated_at = ? WHERE id = ?`,
      ).run(now, request.id);
    }
    await audit(db, {
      actorAccountId: input.operatorAccountId, actorKind: "operator",
      action: "activation_code_issued", eventId: input.eventId,
      targetAccountId: input.accountId, reason,
      after: {
        codeId, guestCap: input.guestCap, channel: input.channel,
        priceMinor, currency, expiresAt,
      },
    });
    return { ok: true, code, codeId, expiresAt, guestCap: input.guestCap } as const;
  });
}

interface CodeRow {
  id: string;
  account_id: string;
  event_id: string;
  request_id: string | null;
  guest_cap: number;
  channel: string;
  price_minor: number | null;
  currency: string | null;
  status: string;
  expires_at: string;
}

/**
 * Redeem: claim the code, mint+attach its pass and stamp
 * published_at in ONE transaction. A refusal before the claim
 * (wrong binding, expired, cap overflow) consumes nothing.
 */
export async function redeemActivationCode(input: {
  accountId: string;
  eventId: string;
  code: string;
}): Promise<ActivationResult<{ publishedAt: string; guestCap: number; passId: string }>> {
  const normalised = normaliseActivationCode(input.code ?? "");
  if (normalised.length !== 16) return { ok: false, code: "ACTIVATION_CODE_INVALID" };
  return withTransaction(async (db) => {
    // Event row lock FIRST, before the code is read or claimed:
    // the same event → codes order issue takes (eventRowLocked),
    // so the two cannot deadlock and neither can act on state
    // the other is mid-way through changing. A missing event
    // takes no lock and still answers the generic refusal below.
    const event = await eventRowLocked(db, input.eventId);
    const found = row<CodeRow>(
      await db.prepare(`SELECT * FROM activation_codes WHERE code_hash = ?`)
        .get(hashCode(normalised)),
    );
    // Generic refusal: unknown code, wrong account and wrong
    // event are indistinguishable from outside.
    if (!found || found.account_id !== input.accountId || found.event_id !== input.eventId) {
      return { ok: false, code: "ACTIVATION_CODE_INVALID" } as const;
    }
    // Ownership re-checked at spend time: if the event changed
    // hands, the old owner's code must not publish it.
    if (!event || event.owner_account_id !== input.accountId) {
      return { ok: false, code: "ACTIVATION_CODE_INVALID" } as const;
    }
    if (found.status === "redeemed") {
      return { ok: false, code: "ACTIVATION_CODE_USED" } as const;
    }
    if (found.status !== "issued") {
      return { ok: false, code: "ACTIVATION_CODE_INVALID" } as const;
    }
    const now = nowIso();
    if (found.expires_at <= now) {
      return { ok: false, code: "ACTIVATION_CODE_EXPIRED" } as const;
    }
    if (event.cancelled_at) return { ok: false, code: "EVENT_CANCELLED" } as const;
    if (event.published_at) return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
    const billable = await countBillableGuests(db, input.eventId);
    if (billable > found.guest_cap) {
      // Said before anything is spent: trim the list or ask for
      // a larger code — this code stays live either way.
      return { ok: false, code: "GUEST_CAP_EXCEEDED" } as const;
    }
    const passId = randomUUID();
    // Pass first (the code's redeemed_pass_id FK names it), then
    // the conditional claim — a lost claim throws so the pass
    // insert rolls back with it; nothing is spent twice.
    await db.prepare(
      `INSERT INTO event_passes
         (id, account_id, attached_event_id, kind, status, guest_cap, source,
          source_ref, price_minor, currency, granted_by, granted_at, activated_at)
       VALUES (?, ?, ?, 'event_pass', 'active', ?, 'manual', ?, ?, ?, NULL, ?, ?)`,
    ).run(
      passId, input.accountId, input.eventId, found.guest_cap, found.id,
      found.price_minor, found.currency, now, now,
    );
    const claimed = await db.prepare(
      `UPDATE activation_codes
       SET status = 'redeemed', redeemed_at = ?, redeemed_pass_id = ?
       WHERE id = ? AND status = 'issued'`,
    ).run(now, passId, found.id);
    if (claimed.changes !== 1) {
      throw new Error("activation code claim lost to a concurrent redeem");
    }
    const stamped = await db.prepare(
      `UPDATE events SET published_at = ? WHERE id = ? AND published_at IS NULL`,
    ).run(now, input.eventId);
    if (stamped.changes !== 1) {
      // A concurrent publish won; roll everything back by
      // refusing inside the transaction is not possible, so
      // throw to roll back the claim + pass with it.
      throw new Error("activation redeem raced a publish");
    }
    if (found.request_id) {
      await db.prepare(
        `UPDATE activation_requests SET status = 'redeemed', updated_at = ? WHERE id = ?`,
      ).run(now, found.request_id);
    }
    await audit(db, {
      actorAccountId: input.accountId, actorKind: "owner",
      action: "activation_code_redeemed", passId, eventId: input.eventId,
      targetAccountId: input.accountId,
      after: { codeId: found.id, guestCap: found.guest_cap, channel: found.channel, billableGuests: billable },
    });
    await audit(db, {
      actorAccountId: input.accountId, actorKind: "owner",
      action: "publish_event", passId, eventId: input.eventId,
      targetAccountId: input.accountId,
      after: { publishedAt: now, guestCap: found.guest_cap, billableGuests: billable, via: "activation_code" },
    });
    return { ok: true, publishedAt: now, guestCap: found.guest_cap, passId } as const;
  });
}

/** Operator kills a live code (wrong night, leaked, refunded
 *  before redeem). Reason + audit, same transaction. */
export async function revokeActivationCode(input: {
  operatorAccountId: string;
  codeId: string;
  reason: string;
}): Promise<ActivationResult<{ codeId: string }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  return withTransaction(async (db) => {
    const operator = row<{ is_operator: number }>(
      await db.prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`)
        .get(input.operatorAccountId),
    );
    if (operator?.is_operator !== 1) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const found = row<CodeRow>(
      await db.prepare(`SELECT * FROM activation_codes WHERE id = ?`).get(input.codeId),
    );
    if (!found || found.status !== "issued") {
      return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
    }
    const revoked = await db.prepare(
      `UPDATE activation_codes SET status = 'revoked' WHERE id = ? AND status = 'issued'`,
    ).run(input.codeId);
    if (revoked.changes !== 1) {
      // A concurrent revoke/redeem won; no second audit row.
      return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
    }
    await audit(db, {
      actorAccountId: input.operatorAccountId, actorKind: "operator",
      action: "activation_code_revoked", eventId: found.event_id,
      targetAccountId: found.account_id, reason,
      after: { codeId: found.id, guestCap: found.guest_cap, channel: found.channel },
    });
    return { ok: true, codeId: found.id } as const;
  });
}

/**
 * The host's "I have paid" signal. Channel + optional typed
 * reference only; no upload — proof is money arriving, checked
 * by a person. Idempotent while open; a corrected channel/
 * reference while awaiting updates the one request (audited,
 * reference itself never audited) instead of keeping the typo.
 */
export async function requestActivation(input: {
  accountId: string;
  eventId: string;
  channel: string;
  note?: string | null;
}): Promise<ActivationResult<{ requestId: string; status: string }>> {
  if (!ACTIVATION_CHANNELS.includes(input.channel as ActivationChannel)) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  return withTransaction(async (db) => {
    // Event lock first (issue/redeem order): open-request check
    // + insert/correction serialise per event — no duplicate
    // awaiting rows, no writing beside a racing issue/redeem.
    const event = await eventRowLocked(db, input.eventId);
    if (!event) return { ok: false, code: "EVENT_NOT_FOUND" } as const;
    if (event.owner_account_id !== input.accountId) {
      return { ok: false, code: "OWNER_ACCOUNT_REQUIRED" } as const;
    }
    if (event.cancelled_at) return { ok: false, code: "EVENT_CANCELLED" } as const;
    if (event.published_at) return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
    const note = input.note?.trim().slice(0, 500) || null;
    const referenceKey = paymentReferenceKey(note);
    // Advisory after authorisation (no reference oracle for a
    // stranger), before the scan: cross-event claims serialise.
    if (referenceKey) await lockPaymentReference(db, referenceKey);
    if (referenceKey && await referenceClaimedForOtherEvent(db, referenceKey, input.eventId, ["awaiting", "code_issued", "redeemed"])) {
      return { ok: false, code: "VALIDATION_FAILED" } as const;
    }
    const open = row<{ id: string; status: string; channel: string; note: string | null }>(
      await db.prepare(
        `SELECT id, status, channel, note FROM activation_requests
         WHERE event_id = ? AND account_id = ? AND status IN ('awaiting', 'code_issued')
         ORDER BY created_at DESC LIMIT 1`,
      ).get(input.eventId, input.accountId),
    );
    if (open) {
      const correctedChannel = open.status === "awaiting" && input.channel !== open.channel;
      const correctedNote = open.status === "awaiting" && note !== null && note !== open.note;
      if (correctedChannel || correctedNote) {
        const now = nowIso();
        await db.prepare(
          `UPDATE activation_requests SET channel = ?, note = ?, updated_at = ?
           WHERE id = ? AND status = 'awaiting'`,
        ).run(input.channel, correctedNote ? note : open.note, now, open.id);
        await audit(db, {
          actorAccountId: input.accountId, actorKind: "owner",
          action: "activation_request_updated", eventId: input.eventId,
          targetAccountId: input.accountId,
          after: { requestId: open.id, channel: input.channel, referenceUpdated: correctedNote },
        });
      }
      return { ok: true, requestId: open.id, status: open.status } as const;
    }
    const now = nowIso();
    const requestId = randomUUID();
    await db.prepare(
      `INSERT INTO activation_requests
         (id, account_id, event_id, channel, note, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'awaiting', ?, ?)`,
    ).run(requestId, input.accountId, input.eventId, input.channel, note, now, now);
    await audit(db, {
      actorAccountId: input.accountId, actorKind: "owner",
      action: "activation_requested", eventId: input.eventId,
      targetAccountId: input.accountId,
      after: { requestId, channel: input.channel },
    });
    return { ok: true, requestId, status: "awaiting" } as const;
  });
}
