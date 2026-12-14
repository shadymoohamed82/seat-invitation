/**
 * Account-authority mode (design3 slice 6 — Shady 2026-12-14 19:22
 * EET: no big platform runs on a losable secret host link).
 *
 * OFF (default, shipped): today's product byte-for-byte — host
 * secret issued at creation, claim is additive, secret/deputy keep
 * working after claim.
 *
 * ON: the organizer account + team roles are the ONLY organizer
 * authority. No new host secret / recovery code / deputy secret is
 * issued in any flow; an event created by a signed-in organizer is
 * born owned with no secret at all; a legacy secret link's one job
 * is proving ownership at claim, after which the secret, recovery
 * code and deputy secret are retired in the same transaction.
 * Legacy UNOWNED events keep their existing secret until claimed
 * (safe transition — nobody is locked out mid-migration). Guest
 * invite links and the door credential are a different purpose and
 * are untouched. The demo stays open explore (named exception).
 */
export function accountAuthorityEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.ORGANIZER_ACCOUNT_AUTHORITY === "on";
}
