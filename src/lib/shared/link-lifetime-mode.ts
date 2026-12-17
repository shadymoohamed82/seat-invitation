/**
 * Link-lifetime flag — shared leaf (market2 slice A; default-on
 * activation round, 2026-12-17).
 * enforce (DEFAULT, unset) = guest view / reply / door refuse
 * past their persona-true close, for non-grandfathered events
 * only: pre-existing events are grandfathered by migration 037,
 * the demo is exempt, a bad date or gate error fails toward the
 * guest, and host surfaces are never gated — so the default
 * cannot suddenly lock out an existing night, and no external
 * requirement (provider, payment, pricing) gates it.
 * shadow = evaluate + log would-blocks, block nothing.
 * off = explicit rollback, no database read on gates.
 * A typo'd value reads off (fail toward the live night) and is
 * named ignored by the flag registry audit.
 */
export type LinkLifetimeMode = "off" | "shadow" | "enforce";

export function linkLifetimeMode(
  env: Record<string, string | undefined> = process.env,
): LinkLifetimeMode {
  const v = env.LINK_LIFETIME_MODE;
  if (v === undefined || v === "enforce") return "enforce";
  if (v === "shadow") return "shadow";
  return "off";
}
