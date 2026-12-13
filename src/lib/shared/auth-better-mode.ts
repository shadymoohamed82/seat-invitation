/**
 * Better Auth rollout flag — shared leaf (Track B slice 4).
 *
 * Staged build, default OFF: while off, the existing email+password,
 * secret-link, deputy and door-PIN flows are the product, byte-for-
 * byte. Only the exact string "on" engages the new sign-in surface;
 * anything else (unset, typo, wrong case) is off — a mis-set
 * environment must fail toward today's product, never toward a
 * half-configured OAuth surface. Same discipline as access-mode.ts.
 *
 * This flag is independent of the access lock: sign-in method never
 * proves entitlement, and entitlement never depends on how a host
 * signed in.
 */
export type AuthBetterMode = "off" | "on";

export function authBetterMode(
  env: Record<string, string | undefined> = process.env,
): AuthBetterMode {
  return env.AUTH_BETTER_ENABLED === "on" ? "on" : "off";
}

export function authBetterEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return authBetterMode(env) === "on";
}
