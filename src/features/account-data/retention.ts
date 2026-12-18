/**
 * Account-data feature — retention windows + erasure coverage
 * inventory (privacy slice B; docs/retention-policy.md).
 *
 * Shady's rule: we must not retain guests'/clients' data. These
 * constants are the decided windows; they are POLICY, not a job —
 * no auto-delete cron flips on the back of this file. Anything
 * past its window is due for the operator-run purge the policy
 * doc names; erasure execution (erasure-execution.ts) applies
 * the "at erasure" column immediately, in one transaction.
 *
 * Windows are operator policy defaults, not legal advice: the
 * accounting/audit windows (passes, access audit) need Shady's /
 * an accountant's confirmation before they are quoted to a
 * client as a legal retention period.
 */

/** Days each class may live. `0` = deleted/scrubbed at erasure. */
export const RETENTION_WINDOWS_DAYS = {
  /** Removed-guest undo snapshot (name/phone/token/entry code).
   *  Undo is a same-week host action; beyond this the snapshot
   *  is pure retained guest PII with no product purpose. */
  deletedGuestTombstone: 30,
  /** Deleted-event marker (name + invite tokens on the normal
   *  delete path; erasure anonymises/drops both immediately). */
  deletedEventTombstone: 90,
  /** Agent task input/result payloads (may quote guest/event
   *  names). Deleted at erasure; terminal tasks age out here. */
  agentTaskPayload: 90,
  /** Automation outbox payloads + run history (ids/counts). */
  automationHistory: 90,
  /** AI telemetry rows (metadata + scope hash, no prompt text). */
  aiTelemetry: 90,
  /** Agent/automation audit, anonymised by tenant at erasure. */
  agentAuditAnonymised: 365,
  /** Support-grant trail, reasons scrubbed at erasure. */
  supportGrantTrail: 365,
  /** Audit log, detail + account link scrubbed at erasure. */
  auditLogAnonymised: 730,
  /** Money trail: passes + access audit (note/reason scrubbed
   *  at erasure; amounts/dates/status retained). */
  accountingRecords: 730,
  /** Erasure request trail itself (counts + operator reasons). */
  erasureRequestTrail: 730,
  /** Operator file backups: erasure reaches a backup only when
   *  it rotates. TARGET ceiling — rotation is operator-run
   *  today, not automated (docs/retention-policy.md), so copy
   *  must never promise erasure from backups inside this window
   *  until rotation is enforced and proven. */
  backupFilesTarget: 35,
} as const;

export type RetentionClass = keyof typeof RETENTION_WINDOWS_DAYS;

const DAY_MS = 86_400_000;

/** ISO instant before which rows of this class are due. */
export function retentionCutoffIso(
  cls: RetentionClass, now: Date = new Date(),
): string {
  return new Date(now.getTime() - RETENTION_WINDOWS_DAYS[cls] * DAY_MS)
    .toISOString();
}

/** True when a row created at `createdAtIso` is past its window.
 *  Unparseable dates are NOT due — a purge must never guess. */
export function isRetentionDue(
  cls: RetentionClass, createdAtIso: string, now: Date = new Date(),
): boolean {
  const created = Date.parse(createdAtIso);
  if (Number.isNaN(created)) return false;
  return created < now.getTime() - RETENTION_WINDOWS_DAYS[cls] * DAY_MS;
}

/** Replacement tenant/actor id in retained audit trails. A
 *  constant, never a hash of the account id: a hash stays
 *  linkable by anyone who knows the id it came from. */
export const ERASED_ACTOR_ID = "erased";

/**
 * Erasure disposition for EVERY table the product owns (the
 * backup inventory is the table list of record). The retention
 * test fails when a table exists without a disposition here —
 * a new table must decide its erasure story before it ships,
 * never silently retain client data.
 */
export const ERASURE_COVERAGE = {
  venues: "custom-unreferenced deleted (+r2 object); shared catalogue retained",
  host_accounts: "anonymised tombstone (email/name/password scrubbed)",
  organizer_profiles: "deleted (logo included)",
  workspaces: "deleted when memberless (blocker otherwise)",
  events: "deleted",
  event_identity_overrides: "deleted with event",
  event_passes: "retained for accounting; note scrubbed, event unlinked",
  tables: "cascade with event",
  guests: "deleted",
  seats: "released, then cascade with event",
  bookings: "cascade with guest/event",
  checkin_events: "deleted before guests",
  keep_apart: "cascade with guest/event",
  seating_rules: "cascade with guest/event",
  guest_link_resends: "cascade with guest",
  seat_hold_requests: "cascade with guest/event",
  event_templates: "deleted",
  deleted_events: "anonymised marker retained (no name)",
  deleted_event_invites: "deleted (tokens are credentials)",
  deleted_guests: "deleted (snapshot holds name/phone/token)",
  host_sessions: "deleted",
  rate_limit_counters: "hashed scope keys, self-pruning by window",
  audit_log: "retained; detail + account link scrubbed",
  ai_requests: "event rows deleted; account metadata ages out (90d)",
  ai_create_keys: "deleted",
  access_audit_log: "retained; before/after/reason scrubbed for erased account/events",
  activation_requests: "deleted (note is free text)",
  activation_codes: "deleted (code hashes are credentials)",
  hall_photos: "deleted when orphaned",
  halls: "deleted",
  hall_setups: "deleted",
  hall_setup_versions: "deleted",
  hall_event_keys: "deleted",
  event_client_labels: "deleted (per event and per owner)",
  event_wedding_film: "deleted (couple photos/story)",
  event_design_revisions: "deleted with event (design history incl. film photos); actor anonymised on surviving events",
  event_catering_freeze: "deleted",
  event_print_runs: "deleted",
  account_identities: "deleted",
  auth_sessions: "deleted",
  auth_verifications: "deleted by email identifier",
  auth_passkeys: "deleted",
  workspace_members: "deleted",
  workspace_invites: "deleted (sent, accepted, and bound to the erased email)",
  workspace_audit_log: "owned-workspace rows deleted; actor/target anonymised elsewhere",
  erasure_requests: "trail retained (counts + operator reasons, 730d)",
  support_access_grants: "retained; reasons scrubbed, live grants revoked",
  agent_tasks: "deleted (input/result may quote guest data)",
  agent_approvals: "deleted with tasks",
  agent_audit_log: "retained anonymised (tenant/actor/detail scrubbed)",
  automation_rules: "deleted",
  automation_outbox: "deleted",
  automation_runs: "deleted",
  automation_inbox: "deleted",
  automation_audit_log: "retained anonymised (tenant/actor/detail scrubbed)",
  webhook_endpoints: "deleted",
  webhook_deliveries: "deleted",
  webhook_audit_log: "retained anonymised (tenant/actor/detail scrubbed)",
} as const;

export type ErasureCoveredTable = keyof typeof ERASURE_COVERAGE;
