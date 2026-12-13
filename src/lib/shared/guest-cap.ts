/**
 * Guest-cap assertion — the ONE cap policy (access slice 3 +
 * atlas W2-03), in a shared leaf so every increase path asserts
 * it inside its own transaction without sibling-feature imports
 * (guests feature, access feature and routes all call this; the
 * billable-guests precedent).
 *
 * Locked semantics:
 * - BEFORE publish (draft): hard cap DRAFT_GUEST_HARD_CAP (600, top tier)
 *   billable seats. An increase crossing it is REFUSED by name
 *   (DRAFT_GUEST_CAP_EXCEEDED) and nothing is saved — the host
 *   trims or publishes with a fitting pass first. Publish itself
 *   already refuses a pass whose cap is below the billable count
 *   (slice 1), so a draft can never publish over its pass.
 * - AFTER publish: overflow is ADMIT-AND-RECONCILE. A live night
 *   never breaks over money and a guest is never stranded at the
 *   door of a spreadsheet: the increase is admitted, the overflow
 *   is written to access_audit_log (action cap_overflow_admitted,
 *   with path/before/after/overflow) and stays queryable as
 *   reconcile debt (getCapReconcileState) until the operator
 *   raises the cap / the host upgrades (slice 4). This replaces
 *   design §2.5's refuse-after-publish reading per atlas W2-03.
 * - Cancelled event: increases refused EVENT_CANCELLED.
 * - Consumed by date+48h (the night is over): increases refused
 *   EVENT_CONSUMED. Consumed by first check-in (the night is
 *   LIVE): increases admit-and-reconcile — walk-ins on the night
 *   are exactly who must never be stranded.
 * - Demo: always allowed, never audited.
 * - Flag off: no database read at all, zero behaviour change.
 *   Shadow: evaluate + log would-refuse / would-reconcile, admit
 *   everything, write no audit rows. The cap is publish-boundary
 *   law: it enforces from enforce-publish up (slice 5 staged
 *   flip), while account-to-create still shadow-logs.
 *
 * Concurrency: assertGuestCapInTransaction locks the event row
 * (Postgres FOR UPDATE; SQLite serialised by BEGIN IMMEDIATE —
 * the booking/draft-slot pattern) before counting, so two racing
 * imports cannot both pass the draft cap. Billable = seats, one
 * definition (shared/billable-guests).
 */
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, type DbAdapter } from "@/lib/db";
import { ERROR_CODES } from "@/lib/error-codes";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { logWarn } from "@/lib/logger";
import {
  accessLockMode,
  publishGateEnforced,
  DRAFT_GUEST_HARD_CAP,
} from "./access-mode";
import { countBillableGuests } from "./billable-guests";

/** Which increase path is asserting — named in audit + shadow log
 *  so reconcile debt says where the overflow came from. */
export type GuestIncreasePath =
  | "guest_import" // add / import / paste / bulk rows (one route)
  | "party_size" // a party-size increase (delta seats)
  | "approval" // general-link approval (already counted: delta 0)
  | "bulk_approval" // seat-pick bulk decide (delta 0)
  | "restore" // undo a removal
  | "general_link" // guest self-registration
  | "rejoin" // declined guest returns (billable again)
  | "duplicate"; // copy into a new draft

export type GuestCapOutcome =
  | "allow"
  | "admit_reconcile"
  | "refuse_draft_cap"
  | "refuse_cancelled"
  | "refuse_consumed";

export interface GuestCapDecision {
  outcome: GuestCapOutcome;
  /** Billable seats before this increase. */
  billableGuests: number;
  /** Seats this increase adds (0 for approval of counted guests). */
  deltaSeats: number;
  /** The cap that applies: 600 draft, pass cap published, null demo/unentitled. */
  guestCap: number | null;
  /** Seats over the cap after this increase (0 when inside). */
  overflowSeats: number;
  published: boolean;
  cancelled: boolean;
}

/** Thrown inside an increase transaction on a named refusal; the
 *  transaction rolls back (nothing half-saved) and the route
 *  answers the named 403. */
export class GuestCapError extends Error {
  readonly code: "DRAFT_GUEST_CAP_EXCEEDED" | "EVENT_CANCELLED" | "EVENT_CONSUMED";
  constructor(code: GuestCapError["code"]) {
    super(ERROR_CODES[code].message);
    this.name = "GuestCapError";
    this.code = code;
  }
}

interface EventCapRow {
  published_at: string | null;
  cancelled_at: string | null;
  date: string;
}

const DAY_MS = 24 * 3600 * 1000;

/** The night is over (not merely started): date + 48h passed. */
export function isDateConsumed(eventDate: string, now = new Date()): boolean {
  const at = new Date(eventDate).getTime();
  return Number.isFinite(at) && now.getTime() > at + 2 * DAY_MS;
}

async function readEvent(db: DbAdapter, eventId: string): Promise<EventCapRow | undefined> {
  return row<EventCapRow>(
    await db
      .prepare(`SELECT published_at, cancelled_at, date FROM events WHERE id = ?`)
      .get(eventId),
  );
}

async function attachedCap(db: DbAdapter, eventId: string): Promise<number | null> {
  const pass = row<{ guest_cap: number; status: string }>(
    await db
      .prepare(`SELECT guest_cap, status FROM event_passes WHERE attached_event_id = ?`)
      .get(eventId),
  );
  // A refunded/revoked pass entitles nothing for the host, but the
  // guests already invited are protected (slice A §2.4): their
  // increases still admit-and-reconcile against the cap they were
  // promised, never a refusal invented by billing state.
  return pass ? pass.guest_cap : null;
}

/** Pure-read cap verdict for one increase. No writes, no logging. */
export async function evaluateGuestCap(
  eventId: string,
  deltaSeats: number,
  db?: DbAdapter,
  now = new Date(),
): Promise<GuestCapDecision> {
  const delta = Math.max(0, Math.floor(deltaSeats) || 0);
  if (eventId === DEMO_EVENT_ID) {
    return {
      outcome: "allow", billableGuests: 0, deltaSeats: delta,
      guestCap: null, overflowSeats: 0, published: true, cancelled: false,
    };
  }
  const adapter = db ?? (await getDb());
  const event = await readEvent(adapter, eventId);
  if (!event) {
    // Missing event: the caller's own not-found handling owns the
    // answer; the cap policy invents no refusal for it.
    return {
      outcome: "allow", billableGuests: 0, deltaSeats: delta,
      guestCap: null, overflowSeats: 0, published: false, cancelled: false,
    };
  }
  const billable = await countBillableGuests(adapter, eventId);
  const published = event.published_at !== null;
  const cancelled = event.cancelled_at !== null;
  const cap = published ? await attachedCap(adapter, eventId) : DRAFT_GUEST_HARD_CAP;
  const overflow = cap === null ? 0 : Math.max(0, billable + delta - cap);
  const base = {
    billableGuests: billable, deltaSeats: delta, guestCap: cap,
    overflowSeats: overflow, published, cancelled,
  };
  if (cancelled) return { ...base, outcome: "refuse_cancelled" };
  if (!published) {
    return { ...base, outcome: overflow > 0 ? "refuse_draft_cap" : "allow" };
  }
  if (isDateConsumed(event.date, now)) {
    return { ...base, outcome: "refuse_consumed" };
  }
  // Published and the night is not over: never strand a guest.
  // No attached pass (published_unentitled / pre-backfill) also
  // admits — guest protection — with cap null and no overflow
  // number invented.
  return { ...base, outcome: overflow > 0 ? "admit_reconcile" : "allow" };
}

function refusalCode(outcome: GuestCapOutcome): GuestCapError["code"] | null {
  if (outcome === "refuse_draft_cap") return "DRAFT_GUEST_CAP_EXCEEDED";
  if (outcome === "refuse_cancelled") return "EVENT_CANCELLED";
  if (outcome === "refuse_consumed") return "EVENT_CONSUMED";
  return null;
}

async function writeReconcileAudit(
  db: DbAdapter,
  eventId: string,
  path: GuestIncreasePath,
  decision: GuestCapDecision,
): Promise<void> {
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO access_audit_log
         (id, actor_account_id, actor_kind, action, event_id, after_json, created_at)
       VALUES (?, NULL, 'system', 'cap_overflow_admitted', ?, ?, ?)`,
    )
    .run(
      randomUUID(), eventId,
      JSON.stringify({
        path,
        billableBefore: decision.billableGuests,
        deltaSeats: decision.deltaSeats,
        guestCap: decision.guestCap,
        overflowSeats: decision.overflowSeats,
      }),
      now,
    );
}

function logShadow(eventId: string, path: GuestIncreasePath, decision: GuestCapDecision): void {
  logWarn("access.shadow_would_block", {
    meta: {
      action: "guest_cap",
      reasonCode: decision.outcome,
      eventId,
      path,
      overflowSeats: decision.overflowSeats,
    },
  });
}

/**
 * Authoritative assertion inside the caller's increase
 * transaction: lock the event row, count, decide. Enforce +
 * refusal throws GuestCapError (rollback = nothing saved);
 * enforce + admit-reconcile writes the audit row in the SAME
 * transaction as the guests, so debt and guests land together
 * or not at all. Off = immediate no-op (no DB read); shadow =
 * evaluate + log, admit, no audit row.
 */
export async function assertGuestCapInTransaction(
  tx: DbAdapter,
  eventId: string,
  deltaSeats: number,
  path: GuestIncreasePath,
): Promise<GuestCapDecision | null> {
  const mode = accessLockMode();
  if (mode === "off") return null;
  if (eventId !== DEMO_EVENT_ID && tx.kind === "pg") {
    await tx.prepare(`SELECT id FROM events WHERE id = ? FOR UPDATE`).get(eventId);
  }
  const decision = await evaluateGuestCap(eventId, deltaSeats, tx);
  if (!publishGateEnforced(mode)) {
    if (decision.outcome !== "allow") logShadow(eventId, path, decision);
    return decision;
  }
  const code = refusalCode(decision.outcome);
  if (code) throw new GuestCapError(code);
  if (decision.outcome === "admit_reconcile" && decision.deltaSeats > 0) {
    await writeReconcileAudit(tx, eventId, path, decision);
  }
  return decision;
}

/**
 * Route-level gate for increase paths without their own
 * transaction (approval, bulk decide, rejoin, duplicate):
 * returns the named 403 response to send, or null to proceed.
 * Admit-reconcile audits here too. Callers that DO own a
 * transaction must use assertGuestCapInTransaction instead —
 * this gate alone would race.
 */
export async function gateGuestCap(
  eventId: string,
  deltaSeats: number,
  path: GuestIncreasePath,
): Promise<{ status: 403; code: GuestCapError["code"]; message: string } | null> {
  const mode = accessLockMode();
  if (mode === "off") return null;
  const db = await getDb();
  const decision = await evaluateGuestCap(eventId, deltaSeats, db);
  if (!publishGateEnforced(mode)) {
    if (decision.outcome !== "allow") logShadow(eventId, path, decision);
    return null;
  }
  const code = refusalCode(decision.outcome);
  if (code) return { status: 403, code, message: ERROR_CODES[code].message };
  if (decision.outcome === "admit_reconcile" && decision.deltaSeats > 0) {
    await writeReconcileAudit(db, eventId, path, decision);
  }
  return null;
}
