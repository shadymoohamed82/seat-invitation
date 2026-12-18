/**
 * Backup table inventory — every table the product owns, in
 * dependency order (parents first), extracted verbatim from
 * backup.ts (god-file extraction; backup.ts re-exports it, so
 * the public surface is unchanged). The per-table rationale
 * comments below are the record of why each table is backed up
 * and why it restores where it does — keep them with the list.
 */

/** Every table the product owns, in dependency order (parents first). */
export const BACKUP_TABLES = [
  "venues",
  "host_accounts",
  "organizer_profiles",
  // Team workspaces (migration 035): events.workspace_id FKs here,
  // so workspaces restore before events; members/invites/audit at
  // the end (children of workspaces + host_accounts).
  "workspaces",
  "events",
  // O5 (migration 019): per-event identity overrides — a child of
  // events (FK events(id) ON DELETE CASCADE), so it restores right
  // after its parent.
  "event_identity_overrides",
  // Access control (migration 023): entitlement passes — child of
  // host_accounts + events (FKs, no cascade), so it restores after
  // both parents. A backup without passes loses who paid.
  "event_passes",
  "tables",
  // S-10 (migration 011): guests is a PARENT of seats now — a
  // seat's booked_by / held_by must name a guest of the same
  // event — so guests must restore BEFORE seats. The old order
  // (seats before guests) restored booked seats before their
  // owner existed and the FK refused the whole restore
  // ("FOREIGN KEY constraint failed" in backup-wave5). The
  // reverse (delete) order deletes seats before guests, which
  // the same FKs also require.
  "guests",
  "seats",
  "bookings",
  "checkin_events",
  "keep_apart",
  "seating_rules",
  "guest_link_resends",
  "seat_hold_requests",
  // Template library (Variant 2, migration 015): templates are a
  // host's own data — a backup without them loses next year's
  // setups. No FK: deleting a source event never deletes its
  // templates, so order here is only about restore grouping.
  "event_templates",
  "deleted_events",
  "deleted_event_invites",
  "deleted_guests",
  "host_sessions",
  "rate_limit_counters",
  "audit_log",
  // Direction 3, stage 1 (migration 021): AI telemetry, metadata
  // only. No FK on event_id, so order here is only about grouping.
  "ai_requests",
  // Event creation (migration 022): idempotency keys. No FK, so
  // order here is only about grouping — but the rows MUST be
  // backed up: without them, a restore would let a replayed
  // confirm tap create a second event.
  "ai_create_keys",
  // Access control (migration 023): append-only money trail. No
  // FK, so order here is only about grouping.
  "access_audit_log",
  // Access control (migration 027): manual-activation requests
  // + one-time codes (hashes only). Children of host_accounts +
  // events (+ event_passes for the redeemed pass), so they
  // restore after every parent. Without them a restore loses
  // who is awaiting confirmation and which codes are live.
  "activation_requests",
  "activation_codes",
  // My halls (migration 028, Wave 3 Slice 3): the versioned hall
  // asset. hall_photos is the content-addressed parent of
  // halls.photo_hash; halls belong to host_accounts; setups and
  // their append-only versions hang below halls. A backup without
  // them loses the owner's halls, setups and past-night pins
  // (events.hall_id itself rides the events rows above).
  // hall_event_keys has no FK — without it a replayed one-tap
  // after restore could mint a twin night.
  "hall_photos",
  "halls",
  "hall_setups",
  "hall_setup_versions",
  "hall_event_keys",
  // Wave 3 Slice 4 (migration 029): private client labels —
  // children of host_accounts + events, restore after parents.
  "event_client_labels",
  // Wave 4 Slice 2 (migration 030): wedding film content — child
  // of events, restore after parents. A backup without it loses
  // the couple's photos/story on the one link.
  "event_wedding_film",
  // S3 InvitationDesign persistence (migration 048): append-only
  // design history — child of events (FK CASCADE), restore after
  // its parent. A backup without it loses every design version
  // (and the idempotency anchors that stop a replayed save
  // writing twice after a restore).
  "event_design_revisions",
  // Wave 4 Slice 3 (migration 031): catering freeze + print-pack
  // runs — children of events, restore after parents.
  "event_catering_freeze",
  "event_print_runs",
  // Better Auth staged (migration 034): credential identities +
  // sessions + verifications + passkey public keys — children of
  // host_accounts. A backup without them loses who can sign in how.
  // Provider tokens are never stored, so nothing here leaks a
  // Google/Microsoft session.
  "account_identities",
  "auth_sessions",
  "auth_verifications",
  "auth_passkeys",
  // Team workspaces (migration 035): membership is the access
  // truth, invites carry token hashes only, audit is append-only.
  "workspace_members",
  "workspace_invites",
  "workspace_audit_log",
  // Account data rights (migration 038, gap 9.10): pending erasure
  // requests — child of host_accounts. A backup without them loses
  // who asked to be erased, which must never be silently dropped.
  "erasure_requests",
  // Support break-glass (migration 039): grant trail — a backup
  // without it loses proof of who looked at whose night, when.
  "support_access_grants",
  // Agentic durable store (migration 044): agent tasks + approvals
  // + audit. Tasks hold canonical tool inputs, so a backup file
  // carries whatever an agent proposed — treat it like the
  // database copy it already is. Approvals FK agent_tasks, so
  // tasks restore first; the audit log has no FK and restores
  // anywhere. Without these rows a restore loses pending
  // approvals and the idempotency anchors that stop a replayed
  // proposal executing twice.
  "agent_tasks",
  "agent_approvals",
  "agent_audit_log",
  // Durable automation outbox (migration 045): rules, outbox, runs
  // and audit. No FKs between them, so restore order is free.
  // Without these rows a restore loses pending events/runs and
  // the idempotency anchors that stop a replayed emit or run
  // firing twice. Payloads are ids/counts only (catalog-enforced).
  "automation_rules",
  "automation_outbox",
  "automation_runs",
  "automation_audit_log",
  "automation_inbox",
  // Webhook delivery (migration 050): endpoints (URL + secret
  // version only — the secret is derived, never stored),
  // deliveries (pinned body hash + attempt state; the dedupe
  // anchor that stops a replayed run sending twice) and audit.
  // No body, no secret in the backup either.
  "webhook_endpoints",
  "webhook_deliveries",
  "webhook_audit_log",
] as const;
