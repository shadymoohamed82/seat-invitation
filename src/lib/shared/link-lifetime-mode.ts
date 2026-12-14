/**
 * Link-lifetime rollout flag — shared leaf (market2 slice A).
 * Same staged discipline as ACCESS_LOCK_MODE: off (default) =
 * today's product, no database read on gates; shadow = evaluate
 * + log would-blocks, block nothing; enforce = guest view /
 * reply / door refuse past their persona-true close, for
 * non-grandfathered events only. Rollback is always flag off.
 * Only exact strings engage; a typo fails toward today's
 * product, never toward closing a live night.
 */
export type LinkLifetimeMode = "off" | "shadow" | "enforce";

export function linkLifetimeMode(
  env: Record<string, string | undefined> = process.env,
): LinkLifetimeMode {
  if (env.LINK_LIFETIME_MODE === "enforce") return "enforce";
  return env.LINK_LIFETIME_MODE === "shadow" ? "shadow" : "off";
}
