/**
 * Access lock rollout flag — shared leaf (slice 3; staged flip
 * slice 5).
 *
 * Moved from src/features/access/access.ts so the guest-cap
 * assertion (src/lib/shared/guest-cap.ts), which the guests
 * feature must call inside its own transactions, reads the SAME
 * flag definition without a sibling-feature import (feature
 * boundaries rule; the billable-guests precedent). The access
 * feature re-exports it — callers outside shared still import
 * from "@/features/access".
 *
 * STAGED FLIP (slice 5, locked sequence — one stage at a time,
 * rollback is always flag off):
 *   off              today's product, no database read on gates.
 *   shadow           evaluate + log would-blocks, block nothing.
 *                    Enable alongside/after the grandfather
 *                    backfill; before it, existing nights log
 *                    would-block noise (slice 0, named).
 *   enforce-publish  the publish boundary enforces (guest/door/
 *                    export refuse on drafts, cap + cancelled +
 *                    consumed rules live); account-to-create
 *                    still only shadow-logs, so registration
 *                    friction lands last, on its own.
 *   enforce          full lock: publish boundary + account-to-
 *                    create + one-draft limit.
 *
 * Enforce in ANY enforcing stage is forbidden before the slice-5
 * grandfather backfill has run and the operator passkey gate
 * verifies (slice 4: password step-up is refused once the lock
 * enforces — flipping first locks the operator surface rather
 * than running it password-only). The flip machinery that proves
 * readiness lives in src/features/access/reconcile.ts; this leaf
 * only names the stages.
 *
 * Only the exact strings engage the lock; anything else (unset,
 * typo, wrong case) is off — a mis-set environment must fail
 * toward today's product, never toward blocking a live night.
 */
export type AccessLockMode = "off" | "shadow" | "enforce-publish" | "enforce";

export function accessLockMode(
  env: Record<string, string | undefined> = process.env,
): AccessLockMode {
  if (env.ACCESS_LOCK_MODE === "enforce") return "enforce";
  if (env.ACCESS_LOCK_MODE === "enforce-publish") return "enforce-publish";
  return env.ACCESS_LOCK_MODE === "shadow" ? "shadow" : "off";
}

/** Stage order for the flip machinery: the lock only ever moves
 *  one step up this ladder; moving down (rollback) is always
 *  allowed, from any stage, to off or shadow. */
export const ACCESS_LOCK_STAGES: readonly AccessLockMode[] = [
  "off",
  "shadow",
  "enforce-publish",
  "enforce",
];

/** Does the publish boundary (guest/door/export, cap, cancelled,
 *  consumed) refuse in this mode? True from enforce-publish up. */
export function publishGateEnforced(
  mode: AccessLockMode = accessLockMode(),
): boolean {
  return mode === "enforce-publish" || mode === "enforce";
}

/** Does account-to-create (anonymous refusal, one-draft limit,
 *  forced claim) refuse in this mode? Only at full enforce —
 *  during enforce-publish it shadow-logs, exactly like shadow. */
export function createGateEnforced(
  mode: AccessLockMode = accessLockMode(),
): boolean {
  return mode === "enforce";
}

/** Does the manual-activation funnel exist in this mode?
 *  (Slice 6: code issue/redeem, awaiting state, funnel screens,
 *  price preview.) Off = zero change — routes answer 404 and
 *  the funnel page does not render. Shadow and up: the funnel
 *  is live for hosts while the gates still only log, so the
 *  money path is proven before any boundary enforces. */
export function accessFunnelEnabled(
  mode: AccessLockMode = accessLockMode(),
): boolean {
  return mode !== "off";
}

/** Anti-abuse ceiling on a draft's billable seats (slice A §1.2,
 *  decided 2026-12-12; raised 500→600 at merge 2026-12-13 to match the top pricing tier cap, so a draft can hold a full top-tier night before publish). Asserted on every guest-increase path
 *  before publish (slice 3); the screens slice reads it through
 *  getDraftHooks to say it early and kindly. */
export const DRAFT_GUEST_HARD_CAP = 600;
