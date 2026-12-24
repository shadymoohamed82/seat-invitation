/**
 * Access feature — activation claim serialisation (extracted
 * from activation.ts when Inventory37 pushed it to 598/600;
 * behaviour unchanged, pinned by
 * tests/activation-claims-characterisation.test.ts, which
 * passes against the public API before and after the move).
 *
 * One cohesive job: the locks and claim check that make "one
 * live code per event" and "one transfer, one night" true
 * under concurrency, in the single global order every claim
 * path takes — event row lock first, then the payment-
 * reference advisory, then activation_requests/codes. Both
 * locks and the scan they serialise live here so request,
 * issue and redeem cannot drift onto different orders or
 * different reference keys.
 *
 * Internal to the access feature: index.ts does not re-export
 * this module, so the public API is exactly what it was.
 */
import { lockOperationId, row, rows, type DbAdapter } from "@/lib/db";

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
export function paymentReferenceKey(note: string | null | undefined): string | null {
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
export async function lockPaymentReference(db: DbAdapter, key: string): Promise<void> {
  await lockOperationId(db, `activation-payment-reference:${key}`);
}

/**
 * Is this reference already claimed for a DIFFERENT event in
 * one of `statuses`? Deliberately a scan, for now: the note is
 * free text and no normalised-reference column or index exists
 * (migrations 027/042 index event/status/account only), so
 * there is no indexed lookup to switch to without a migration
 * — backfill of existing notes under exactly
 * paymentReferenceKey's normalisation, dual-write on request
 * insert/correction, and an operator decision on pre-existing
 * duplicate claims before any unique index could build over
 * them. SQL-side normalisation is not a safe shortcut either:
 * SQLite and Postgres share no regexp/case-fold semantics
 * matching the JS key (non-ASCII digits and letters strip and
 * fold differently per engine), and without an expression
 * index it would still scan, just inside the database. The
 * status predicate can ride idx_activation_requests_status;
 * awaiting/code_issued are manual-queue sized, redeemed rows
 * accumulate — that accumulation becoming measurable is the
 * trigger to revisit, as a migration (nullable key column +
 * non-unique index first, advisory lock kept), not before.
 * Correctness never depended on the scan's speed: the
 * advisory lock above serialises claimants, the scan then
 * reads committed state.
 */
export async function referenceClaimedForOtherEvent(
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
export async function eventRowLocked(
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
