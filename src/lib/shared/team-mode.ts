/**
 * Team workspaces flag — shared leaf (slice 3; the access-mode
 * precedent). Lives in shared so auth-middleware (lib) can read
 * it without importing a feature.
 *
 * ON by default (activate slice A, Shady 2026-12-17): unset env
 * means team workspaces are live — routes answer, the /team
 * surface exists, membership scopes every query. Only an explicit
 * TEAM_WORKSPACES=off (or 0/false) rolls back: every team function
 * refuses and routes answer 404, team tables dormant, no data
 * loss. Any other value reads ON (see default-on-flag.ts).
 */
import { defaultOnFlagEnabled } from "./default-on-flag";

export function teamWorkspacesEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return defaultOnFlagEnabled(env.TEAM_WORKSPACES);
}
