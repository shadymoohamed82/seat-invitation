/**
 * Access feature — shared types (access-control slice 0).
 *
 * The vocabulary of the lock, defined once. Design:
 * access-control-20261212 REPORT.md + slice-a-lock.md §2/§5/§6.
 *
 * PRICING SHAPE (hybrid approved 2026-12-21: per-occasion/
 * per-event first, subscription only after a free pilot): an
 * entitlement is NOT synonymous with a
 * pass. `EntitlementKind` already names 'subscription' so a future
 * subscription answers the same decision shape — either by minting
 * kind='subscription_event' pass rows, or by the access module
 * consulting a subscriptions table directly. Callers switch on the
 * decision, never on "does a pass row exist", so neither future
 * needs an API reshape.
 *
 * SIGN-IN INDEPENDENCE (Shady, 2026-12-12): entitlement keys off
 * account_id only — never a credential. is_operator attaches to
 * the account, passes attach to account/event, and no type here
 * mentions passwords, reset codes or sessions, so a future
 * OAuth/passkey identity (auth-modernization round) slots in as
 * another way to prove "this account" with zero lock rework.
 * Operator step-up (slice 4) likewise must be satisfiable by a
 * passkey, not password-only re-confirmation — operator passkey
 * is mandatory before the lock goes live (Shady, 2026-12-12).
 */

/** Rollout flag (slice A §3 staged rollout, slice 5 machinery):
 *  off → shadow (log would-blocks, block nothing) →
 *  enforce-publish (publish boundary refuses, create still
 *  shadow-logs) → enforce (create gate joins). No enforcing
 *  stage before the grandfather backfill + operator passkey
 *  gate; rollback is always flag off. See
 *  src/lib/shared/access-mode.ts and reconcile.ts. */
export type { AccessLockMode } from "@/lib/shared/access-mode";

/** What is being attempted. Grows slice by slice; slice 0 evaluates
 *  these four and wires exactly one shadow hook (create_event). */
export type AccessAction =
  | "create_event"
  | "publish_event"
  | "export_event"
  | "guest_or_door";

/** Why a decision came out the way it did. Denials explain
 *  themselves (slice A §5.1, the EnforceEx lesson). These codes are
 *  module-internal in slice 0; they join the central registry
 *  (src/lib/error-codes.ts) with EN+AR copy in the first enforcing
 *  slice — registering them now would demand user copy for refusals
 *  nobody can hit yet. */
export type AccessReasonCode =
  | "ALLOWED_DEMO"
  | "ALLOWED_ENTITLED"
  | "ALLOWED_ACCOUNT"
  | "ALLOWED_GUEST_PROTECTION"
  | "ACCOUNT_REQUIRED"
  | "DRAFT_LIMIT"
  | "ENTITLEMENT_REQUIRED"
  | "GUEST_CAP_EXCEEDED"
  | "EVENT_CANCELLED"
  | "EVENT_NOT_FOUND";

/** Where an entitlement came from. 'subscription' has no producer
 *  yet — it arrives only after a free pilot proves weekly use. */
export type EntitlementKind =
  | "event_pass"
  | "subscription_event"
  | "subscription"
  | "grandfathered"
  | "demo";

export type PassStatus =
  | "available"
  | "active"
  | "consumed"
  | "expired"
  | "refunded"
  | "revoked";

/** The entitlement that satisfied (or would satisfy) a check. */
export interface EntitlementRef {
  kind: EntitlementKind;
  /** Pass row id when the entitlement is a pass; null for demo and
   *  for a future direct subscription answer. A pass id alone
   *  authorises nothing — ownership is checked against the session
   *  (slice A §5.4). */
  passId: string | null;
  guestCap: number | null;
}

/** One entitlement verdict. `allowed` is what enforcement WOULD do;
 *  in slice 0 nothing enforces, so `wouldBlock` is the shadow
 *  signal and every caller proceeds regardless. */
export interface AccessDecision {
  action: AccessAction;
  allowed: boolean;
  wouldBlock: boolean;
  reasonCode: AccessReasonCode;
  entitlement: EntitlementRef | null;
}

export interface AccessCheckInput {
  action: AccessAction;
  /** Signed-in account id, or null for anonymous / secret-link /
   *  deputy / door / guest actors. A secret link is authentication,
   *  never entitlement (slice A §5.3), so it is deliberately not an
   *  input here. */
  accountId: string | null;
  eventId?: string | null;
  /** Billable guests (seats = sum of party sizes) the action needs
   *  the entitlement to cover, when relevant (publish). */
  billableGuests?: number;
}

/** Event-level access state, for dashboards/operator views later. */
export type EventAccessStateKind =
  | "demo"
  | "published_entitled"
  | "published_unentitled"
  | "unpublished"
  | "cancelled"
  | "missing";

export interface EventAccessState {
  eventId: string;
  state: EventAccessStateKind;
  publishedAt: string | null;
  entitlement: EntitlementRef | null;
}
