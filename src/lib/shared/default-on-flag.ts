/**
 * Default-on staged flags (activate slice A, Shady 2026-12-17:
 * complete + activate the core — no clients/data exist yet).
 *
 * Account authority and team workspaces are the shipped product,
 * not a dark launch: unset (or empty) means ON, and only an
 * explicit off/0/false rolls back. Any other value also reads ON:
 * a typo must fail toward account authority / a live team surface,
 * never toward a losable secret link or a vanished team. The
 * rollback values are matched case-insensitively, trimmed — an
 * operator typing "OFF" in a hurry means off.
 */
const ROLLBACK_VALUES: ReadonlySet<string> = new Set(["off", "0", "false"]);

export function defaultOnFlagEnabled(value: string | undefined): boolean {
  if (value === undefined) return true;
  return !ROLLBACK_VALUES.has(value.trim().toLowerCase());
}

/** True only for the explicit rollback spellings above. */
export function isDefaultOnRollback(value: string | undefined): boolean {
  return value !== undefined && ROLLBACK_VALUES.has(value.trim().toLowerCase());
}
