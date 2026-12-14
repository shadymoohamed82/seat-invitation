/**
 * Team workspaces rollout flag — shared leaf (slice 3; the
 * access-mode precedent). Lives in shared so auth-middleware (lib)
 * can read it in the integration slice without importing a
 * feature. Only the exact string "on" engages; unset/typo/wrong
 * case = off — a mis-set environment fails toward today's product.
 * Flag off: every team function refuses and no route calls them,
 * so live behaviour is unchanged.
 */
export function teamWorkspacesEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.TEAM_WORKSPACES === "on";
}
