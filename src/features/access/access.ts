/**
 * Access feature — entitlement evaluation, shadow mode, and the
 * slice-1 publish-boundary gate.
 *
 * Behind ACCESS_LOCK_MODE (default off), staged flip (slice 5):
 * off = no database read, zero behaviour change; shadow =
 * evaluate + log would-blocks, block nothing; enforce-publish =
 * the publish boundary (guest/door/export) refuses with named
 * 403 codes while account-to-create still only shadow-logs;
 * enforce = full lock (create gate joins). Enforcement landed
 * slice by slice behind the same decision shape (publish
 * boundary slice 1, account-to-create slice 2, caps slice 3),
 * so shadow logs predict enforcement exactly. No enforcing
 * stage may be set before the slice-5 grandfather backfill and
 * the operator passkey gate (reconcile.ts proves readiness), or
 * healthy existing nights would read as drafts. Rollback is
 * always flag off.
 *
 * The two independent checks (slice A §5.1): authentication /
 * ownership stays where it lives today (session, secret, deputy,
 * PIN, token); this module is only the entitlement half. Passing
 * one never skips the other, and a secret link is never an input
 * here — it authenticates an actor, it does not prove payment.
 *
 * No entitlement cache (slice A §6.1): one indexed lookup per
 * check. A stale cache is how a revoked pass keeps working — or a
 * paid host gets blocked at the door.
 */
import type { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { ERROR_CODES } from "@/lib/error-codes";
import { getDb, row, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { logWarn } from "@/lib/logger";
import {
  accessLockMode,
  createGateEnforced,
  publishGateEnforced,
} from "@/lib/shared/access-mode";
import type {
  AccessCheckInput,
  AccessDecision,
  AccessLockMode,
  EntitlementKind,
  EntitlementRef,
  EventAccessState,
  PassStatus,
} from "./index";

/** The rollout flag lives in the shared leaf (slice 3: the
 *  guest-cap assertion inside guests-feature transactions reads
 *  the same definition); re-exported here as the feature surface,
 *  with the staged-flip predicates (slice 5). */
export { accessLockMode, createGateEnforced, publishGateEnforced };

interface PassRow {
  id: string;
  kind: string;
  status: string;
  guest_cap: number;
  expires_at: string | null;
}

function passRef(pass: PassRow): EntitlementRef {
  return {
    kind: pass.kind as EntitlementKind,
    passId: pass.id,
    guestCap: pass.guest_cap,
  };
}

/** A pass entitles its event while the night is live or spent.
 *  Refunded/revoked/expired attached passes entitle nothing for
 *  the host — but see guest protection in evaluateAccess. */
function passEntitles(status: string): boolean {
  const s = status as PassStatus;
  return s === "active" || s === "consumed";
}

function decide(
  input: AccessCheckInput,
  allowed: boolean,
  reasonCode: AccessDecision["reasonCode"],
  entitlement: EntitlementRef | null = null,
): AccessDecision {
  return {
    action: input.action,
    allowed,
    wouldBlock: !allowed,
    reasonCode,
    entitlement,
  };
}

async function attachedPass(eventId: string): Promise<PassRow | undefined> {
  const db = await getDb();
  return row<PassRow>(
    await db
      .prepare(`SELECT id, kind, status, guest_cap, expires_at
                FROM event_passes WHERE attached_event_id = ?`)
      .get(eventId),
  );
}

/** Smallest available pass of THIS account covering the billable
 *  guest count (preserve larger passes), or the reason none fits.
 *  A future subscription answers here too — either as
 *  kind='subscription_event' rows this query already sees, or as a
 *  direct subscription lookup returning kind='subscription'. */
async function publishEntitlement(
  accountId: string,
  billableGuests: number,
): Promise<{ ref: EntitlementRef } | { capTooSmall: true } | null> {
  const db = await getDb();
  const now = new Date().toISOString();
  const best = row<PassRow>(
    await db
      .prepare(`SELECT id, kind, status, guest_cap, expires_at
                FROM event_passes
                WHERE account_id = ? AND status = 'available'
                  AND attached_event_id IS NULL
                  AND (expires_at IS NULL OR expires_at > ?)
                  AND guest_cap >= ?
                ORDER BY guest_cap ASC LIMIT 1`)
      .get(accountId, now, billableGuests),
  );
  if (best) return { ref: passRef(best) };
  const any = row<{ id: string }>(
    await db
      .prepare(`SELECT id FROM event_passes
                WHERE account_id = ? AND status = 'available'
                  AND attached_event_id IS NULL
                  AND (expires_at IS NULL OR expires_at > ?) LIMIT 1`)
      .get(accountId, now),
  );
  return any ? { capTooSmall: true } : null;
}

export interface UnpublishedDraft {
  eventId: string;
  createdAt: string;
}

/** The account's unpublished drafts, oldest first. The demo is
 *  never a draft and never occupies a slot. */
export async function listUnpublishedDrafts(
  accountId: string,
): Promise<UnpublishedDraft[]> {
  const db = await getDb();
  const found = (await db
    .prepare(
      `SELECT id, created_at FROM events
       WHERE owner_account_id = ? AND published_at IS NULL AND id != ?
       ORDER BY created_at ASC, id ASC`,
    )
    .all(accountId, DEMO_EVENT_ID)) as { id: string; created_at: string }[];
  return found.map((r) => ({ eventId: r.id, createdAt: r.created_at }));
}

/** The entitlement verdict for one attempted action. Pure read:
 *  no writes, no logging, no blocking — callers decide what a
 *  verdict means (slice 0 callers: log it in shadow, proceed). */
export async function evaluateAccess(
  input: AccessCheckInput,
): Promise<AccessDecision> {
  if (input.action === "create_event") {
    // Registration before anything real is saved (slice A §1.2).
    // The draft itself needs no pass; publishing it does. One
    // unpublished draft per account (slice 2): a draft is an owned
    // event with published_at still null. Grandfathered events
    // read as published once slice 5 backfills published_at — the
    // flag must not reach enforce before that, or an existing
    // owned night would occupy its host's draft slot.
    if (!input.accountId) return decide(input, false, "ACCOUNT_REQUIRED");
    const drafts = await listUnpublishedDrafts(input.accountId);
    return drafts.length > 0
      ? decide(input, false, "DRAFT_LIMIT")
      : decide(input, true, "ALLOWED_ACCOUNT");
  }
  const eventId = input.eventId ?? "";
  if (eventId === DEMO_EVENT_ID) {
    return decide(input, true, "ALLOWED_DEMO", {
      kind: "demo",
      passId: null,
      guestCap: null,
    });
  }
  const db = await getDb();
  const event = row<{ id: string; published_at: string | null; cancelled_at: string | null }>(
    await db.prepare(`SELECT id, published_at, cancelled_at FROM events WHERE id = ?`).get(eventId),
  );
  if (!event) return decide(input, false, "EVENT_NOT_FOUND");
  const pass = await attachedPass(eventId);
  const entitled = pass !== undefined && passEntitles(pass.status);
  const ref = entitled && pass ? passRef(pass) : null;

  if (event.cancelled_at && input.action !== "export_event") {
    // Cancelled (slice 3): a host act, not billing. Guest link
    // answers the calm EVENT_CANCELLED, door closed, publish
    // refused. Export of the host's own data stays allowed below
    // — own data is never held hostage.
    return decide(input, false, "EVENT_CANCELLED");
  }
  if (input.action === "guest_or_door") {
    // Guest protection (slice A §2.4): once invitations are live,
    // no billing state breaks the guests' night. Slice 0 reads
    // "live" as published_at set; slice 1/3 refine the
    // refund-before-the-night case with confirmation state.
    if (event.published_at) {
      return entitled
        ? decide(input, true, "ALLOWED_ENTITLED", ref)
        : decide(input, true, "ALLOWED_GUEST_PROTECTION");
    }
    return decide(input, false, "ENTITLEMENT_REQUIRED");
  }
  if (input.action === "export_event") {
    // Exports/print are the usable-without-us output: published +
    // entitled only. A consumed pass still exports — the host's
    // own data is never held hostage (slice A §1.2).
    return entitled && event.published_at
      ? decide(input, true, "ALLOWED_ENTITLED", ref)
      : decide(input, false, "ENTITLEMENT_REQUIRED");
  }
  // publish_event
  if (entitled && event.published_at) {
    return decide(input, true, "ALLOWED_ENTITLED", ref); // idempotent
  }
  if (!input.accountId) return decide(input, false, "ACCOUNT_REQUIRED");
  const found = await publishEntitlement(
    input.accountId,
    input.billableGuests ?? 0,
  );
  if (found && "ref" in found) {
    return decide(input, true, "ALLOWED_ENTITLED", found.ref);
  }
  if (found?.capTooSmall) return decide(input, false, "GUEST_CAP_EXCEEDED");
  return decide(input, false, "ENTITLEMENT_REQUIRED");
}

export interface ShadowResult {
  mode: AccessLockMode;
  /** Null when the flag is off (not evaluated) or evaluation
   *  failed open. Never a reason to refuse the caller. */
  decision: AccessDecision | null;
  /** Slice 0 invariant: shadow mode blocks nothing, ever. */
  blocked: false;
}

/** Evaluate + log a would-block, when the flag says shadow.
 *  Fail-open by construction: any error is logged and swallowed,
 *  because a shadow check must never break the product it watches.
 *  Log meta carries ids/action/reason only — never secrets,
 *  tokens, PINs, codes or guest data (slice A §5.4). */
export async function shadowCheck(
  input: AccessCheckInput,
): Promise<ShadowResult> {
  const mode = accessLockMode();
  if (mode === "off") return { mode, decision: null, blocked: false };
  try {
    const decision = await evaluateAccess(input);
    if (decision.wouldBlock) {
      logWarn("access.shadow_would_block", {
        meta: {
          action: decision.action,
          reasonCode: decision.reasonCode,
          accountId: input.accountId,
          eventId: input.eventId ?? null,
        },
      });
    }
    return { mode, decision, blocked: false };
  } catch (err) {
    logWarn("access.shadow_error", {
      message: err instanceof Error ? err.message : "shadow check failed",
      meta: { action: input.action, eventId: input.eventId ?? null },
    });
    return { mode, decision: null, blocked: false };
  }
}

/** Where one event stands, for later host/operator surfaces. */
export async function getEventAccessState(
  eventId: string,
): Promise<EventAccessState> {
  if (eventId === DEMO_EVENT_ID) {
    return {
      eventId,
      state: "demo",
      publishedAt: null,
      entitlement: { kind: "demo", passId: null, guestCap: null },
    };
  }
  const db = await getDb();
  const event = row<{ published_at: string | null; cancelled_at: string | null }>(
    await db.prepare(`SELECT published_at, cancelled_at FROM events WHERE id = ?`).get(eventId),
  );
  if (!event) {
    return { eventId, state: "missing", publishedAt: null, entitlement: null };
  }
  const pass = await attachedPass(eventId);
  const entitled = pass !== undefined && passEntitles(pass.status);
  const state = event.cancelled_at
    ? "cancelled"
    : !event.published_at
      ? "unpublished"
      : entitled
        ? "published_entitled"
        : "published_unentitled";
  return {
    eventId,
    state,
    publishedAt: event.published_at,
    entitlement: entitled && pass ? passRef(pass) : null,
  };
}

/**
 * The slice-1 gate every guest/door/export route calls.
 *
 * - off: returns null without touching the database — the route
 *   behaves exactly as before the lock existed.
 * - shadow: evaluates, logs a would-block, returns null.
 * - enforce-publish / enforce: returns null when allowed; when
 *   denied, the exact
 *   403 response the route must return. Guest/door denials answer
 *   the neutral EVENT_NOT_PUBLISHED (no event details, no billing
 *   vocabulary — slice A §2.4); export denials answer
 *   ENTITLEMENT_REQUIRED for the host.
 *
 * Guest protection lives in evaluateAccess: a published event's
 * guest/door action is allowed even if its pass was later
 * revoked/refunded, so this gate can never break a live night.
 */
export async function gateAccess(
  input: AccessCheckInput,
): Promise<NextResponse | null> {
  const mode = accessLockMode();
  if (mode === "off") return null;
  if (!publishGateEnforced(mode)) {
    await shadowCheck(input);
    return null;
  }
  const decision = await evaluateAccess(input);
  if (decision.allowed) return null;
  if (input.action === "guest_or_door") {
    // Cancelled answers its own calm code; every other guest/door
    // denial stays the neutral EVENT_NOT_PUBLISHED.
    const code = decision.reasonCode === "EVENT_CANCELLED"
      ? "EVENT_CANCELLED"
      : "EVENT_NOT_PUBLISHED";
    return errorResponse(ERROR_CODES[code].message, 403, code);
  }
  return errorResponse(
    ERROR_CODES.ENTITLEMENT_REQUIRED.message, 403, "ENTITLEMENT_REQUIRED",
  );
}

/** Boolean form of the gate for list/batch surfaces (door event
 *  picker, offline sync) where one draft must not refuse the
 *  whole response. Same flag semantics as gateAccess. */
export async function isAccessBlocked(
  input: AccessCheckInput,
): Promise<boolean> {
  const mode = accessLockMode();
  if (mode === "off") return false;
  if (!publishGateEnforced(mode)) {
    await shadowCheck(input);
    return false;
  }
  return !(await evaluateAccess(input)).allowed;
}

/**
 * Account-to-create gate (slice 2, slice A §1.2/§5.2). Every
 * create path passes here — the form route, duplicate (a copy is
 * a new draft needing its own pass later), and the AI confirm
 * route — so no path can mint a second draft around the others.
 * `accountId` is session-resolved or null: a secret link is
 * authentication, never entitlement, so it is not an input (a
 * secret-only host keeps their existing night; a NEW event needs
 * an account, slice A §3.2). The register wall itself is the
 * screens slice's; this is the server truth it renders.
 */
export async function gateCreateEvent(
  accountId: string | null,
): Promise<NextResponse | null> {
  const mode = accessLockMode();
  if (mode === "off") return null;
  if (!createGateEnforced(mode)) {
    // shadow AND enforce-publish: the create gate lands last in
    // the staged flip, so stage 2 only logs its would-blocks.
    await shadowCheck({ action: "create_event", accountId });
    return null;
  }
  const decision = await evaluateAccess({ action: "create_event", accountId });
  if (decision.allowed) return null;
  const code = decision.reasonCode === "DRAFT_LIMIT" ? "DRAFT_LIMIT" : "ACCOUNT_REQUIRED";
  return errorResponse(ERROR_CODES[code].message, 403, code);
}

/** Thrown inside a creation transaction when the draft slot is
 *  taken; the transaction rolls back and the route answers the
 *  named 403. */
export class DraftLimitError extends Error {
  readonly code = "DRAFT_LIMIT" as const;
  constructor() {
    super(ERROR_CODES.DRAFT_LIMIT.message);
    this.name = "DraftLimitError";
  }
}

/**
 * Authoritative one-draft check, inside the caller's creation
 * transaction: lock the account row, then count drafts. The
 * pre-check alone would let two simultaneous creates both pass,
 * and ownership is only stamped after creation (claim) — under
 * the lock, a concurrent create waits and re-reads committed
 * state, so exactly one draft wins (booking.ts pattern: Postgres
 * `FOR UPDATE`, SQLite serialised by BEGIN IMMEDIATE). No-op
 * unless the create gate enforces (full enforce; shadow and
 * enforce-publish already logged at the gate).
 */
export async function assertDraftSlotInTransaction(
  tx: DbAdapter,
  accountId: string,
): Promise<void> {
  if (!createGateEnforced()) return;
  const lockSql =
    tx.kind === "pg"
      ? `SELECT id FROM host_accounts WHERE id = ? FOR UPDATE`
      : `SELECT id FROM host_accounts WHERE id = ?`;
  await tx.prepare(lockSql).get(accountId);
  const drafts = await listUnpublishedDrafts(accountId);
  if (drafts.length > 0) throw new DraftLimitError();
}
