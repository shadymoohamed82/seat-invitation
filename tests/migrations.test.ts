/**
 * Migration system tests (proposal 4, option A).
 *
 * Proves the four behaviours the migration round promises, on both
 * stores where it matters:
 * - Fresh install: an empty database + db:migrate produces a schema
 *   identical to the one the OLD first-open code built (dump-diffed
 *   against tests/fixtures/v28-schema-sqlite.txt, captured from the
 *   old await getDb() before the migration round).
 * - Upgrade: a v2.8 database (schema + data, no schema_migrations)
 *   + db:migrate records 000 with ZERO DDL, keeps every row, and
 *   applies 003 (scratch orphans gone, demo + real events intact).
 * - Failure: a broken migration stops the run, rolls back, leaves
 *   the database serving reads, and records nothing for that version.
 * - Idempotency + checksum drift + getDb fail-fast.
 *
 * The parallel rate-limit agent owns migrations/002-*.sql and the
 * 004 hotfix owns migrations/004-*.sql: these tests never assume
 * which numbered files exist beyond 000, 001, 002, 003, 004, 005
 * 007 and 008 (they copy files into temp dirs when they need a
 * controlled set).
 */
import { createRequire } from "node:module";
import { describe, expect, it, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  __setDbForTests,
  closeDb,
  getDb,
  openDb,
  row,
  rows,
  type DbAdapter,
} from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  applyMigrations,
  BASELINE_TABLE_COLUMNS,
  getTableColumns,
  listMigrationFiles,
  migrateDatabase,
  MigrationError,
  MIGRATIONS_DIR,
  verifyBaselineSchema,
} from "@/lib/migrations";
import { verifyHostSecret } from "@/lib/host-auth";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import { createPgMemAdapter } from "./pgmem";
import { ensureDemoSeeded, DEMO_EVENT_ID, SCRATCH_CLEANUP_IDS } from "@/features/events";
import { ensureVenues } from "@/features/seating";
import {
  createEvent,
  createEventWithHostSecret,
  getEvent,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";

const require = createRequire(import.meta.url);

afterEach(async () => {
  // Close first: await closeDb() closes the test adapter (pg bridge) while
  // it is still installed; clearing it first would orphan the worker.
  await closeDb();
  await __setDbForTests(null);
});

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-mig-${name}-`));
  return path.join(dir, "test.db");
}

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-mig-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

/** Raw read-only dump of one SQLite file, in the fixture's format. */
function dumpSchema(file: string): string {
  const raw = new DatabaseSync(file, { readOnly: true });
  try {
    const lines: string[] = [];
    const objects = raw
      .prepare(
        `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name`,
      )
      .all() as Array<{ type: string; name: string; tbl_name: string; sql: string | null }>;
    for (const o of objects) lines.push(`${o.type} ${o.name} ON ${o.tbl_name}: ${o.sql ?? ""}`);
    lines.push("--- columns ---");
    const tables = objects.filter((o) => o.type === "table").map((o) => o.name);
    for (const t of tables) {
      const cols = raw.prepare(`PRAGMA table_info(${t})`).all() as Array<{
        name: string;
        type: string;
        notnull: number;
        dflt_value: unknown;
        pk: number;
      }>;
      lines.push(
        `TABLE ${t}: ` +
          cols
            .map(
              (c) =>
                `${c.name} ${c.type}${c.notnull ? " NOT NULL" : ""}${c.dflt_value !== null && c.dflt_value !== undefined ? " DEFAULT " + JSON.stringify(c.dflt_value) : ""}${c.pk ? " PK" : ""}`,
            )
            .join(" | "),
      );
    }
    lines.push("--- indexes ---");
    for (const t of tables) {
      const idxs = raw.prepare(`PRAGMA index_list(${t})`).all() as Array<{
        name: string;
        unique: number;
      }>;
      for (const ix of idxs) {
        const cols = raw.prepare(`PRAGMA index_info(${ix.name})`).all() as Array<{
          name: string;
        }>;
        lines.push(
          `INDEX ${ix.name} ON ${t}(${cols.map((c) => c.name).join(",")})${ix.unique ? " UNIQUE" : ""}`,
        );
      }
    }
    return lines.join("\n") + "\n";
  } finally {
    raw.close();
  }
}

/**
 * Parse the fixture dump into { objects: Map<name, sql>, columns:
 * Map<table, line>, indexes: Map<name, line> }. Object sql may span
 * lines (CREATE TABLE bodies); continuation lines belong to the
 * previous entry until the next `table|index ... ON ...:` line or a
 * `---` separator.
 */
function parseFixture(text: string): {
  objects: Map<string, string>;
  columns: Map<string, string>;
  indexes: Map<string, string>;
} {
  const objects = new Map<string, string>();
  const columns = new Map<string, string>();
  const indexes = new Map<string, string>();
  let current: { map: Map<string, string>; key: string } | null = null;
  for (const line of text.split("\n")) {
    const obj = /^(table|index) (\S+) ON (\S+): (.*)$/.exec(line);
    if (obj) {
      current = { map: objects, key: `${obj[1]} ${obj[2]}` };
      current.map.set(current.key, obj[4]);
      continue;
    }
    const col = /^TABLE (\S+): (.*)$/.exec(line);
    if (col) {
      columns.set(col[1], col[2]);
      current = null;
      continue;
    }
    const idx = /^INDEX (\S+) ON (\S+)\((.*)\)( UNIQUE)?$/.exec(line);
    if (idx) {
      indexes.set(idx[1], line);
      current = null;
      continue;
    }
    if (line.startsWith("---")) {
      current = null;
      continue;
    }
    if (current && line !== "") {
      current.map.set(current.key, current.map.get(current.key) + "\n" + line);
    }
  }
  return { objects, columns, indexes };
}

function fixtureText(): string {
  return fs.readFileSync(
    new URL("./fixtures/v28-schema-sqlite.txt", import.meta.url),
    "utf8",
  );
}

/**
 * SQLite's `ALTER TABLE ... RENAME TO` rewrites the stored CREATE
 * TABLE text with the new name DOUBLE-QUOTED (`CREATE TABLE
 * "bookings" (...)`), and rewrites any FK in another table that
 * pointed at the renamed table the same way (bookings' references
 * to seats read `REFERENCES "seats"(id)`). That is a storage
 * artefact of the rename, not a schema difference: the columns,
 * types, constraints and indexes are identical, as the columns /
 * indexes comparisons below prove. Strip the quotes before
 * comparing stored SQL for 010-rebuilt tables.
 */
function dequoteSql(sql: string | undefined): string | undefined {
  return sql?.replace(/"([A-Za-z_][A-Za-z0-9_]*)"/g, "$1");
}

describe("migrations: fresh install (SQLite)", () => {
  it("produces a schema identical to the old first-open code (v2.8)", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("000");
    expect(report.applied).toContain("001");
    expect(report.applied).toContain("003");
    expect(report.skipped).toEqual([]);
    await closeDb();

    const expected = await parseFixture(await fixtureText());
    const actual = await parseFixture(await dumpSchema(file));
    // Every v2.8 table: stored CREATE TABLE text byte-identical
    // (verbatim SCHEMA + ALTER-appended columns, same order) — EXCEPT
    // `table events`, whose stored text gains the 001 column, and
    // `table guests`, whose stored text gains the 007 column (see
    // below): SQLite rewrites the stored CREATE text when ALTER
    // TABLE ADD COLUMN runs, appending the column before the
    // closing paren (proved by hand for 001: the FK is real —
    // PRAGMA foreign_key_list shows it).
    for (const [key, sql] of expected.objects) {
      if (key === "table events") {
        // 016 rebuilds events (venue_id nullable + event_type
        // appended last, one column per line — the ALTER-appended
        // one-liners are expanded by the rewrite). The stored text
        // is the 016 CREATE TABLE text, with the table name
        // double-quoted by the rename (the same artefact 010's
        // rebuilds leave behind).
        expect(actual.objects.get(key), `stored SQL differs for ${key}`).toBe(
          `CREATE TABLE "events" (\n  id TEXT PRIMARY KEY,\n  name TEXT NOT NULL,\n  date TEXT NOT NULL,\n  venue_id TEXT REFERENCES venues(id),\n  link_mode TEXT NOT NULL DEFAULT 'private',\n  general_open INTEGER NOT NULL DEFAULT 1,\n  seat_cap INTEGER,\n  meal_options TEXT NOT NULL DEFAULT '["Meat","Vegetarian"]',\n  meal_options_ar TEXT NOT NULL DEFAULT '[]',\n  invite_text TEXT,\n  theme_override TEXT,\n  host_secret_hash TEXT,\n  custom_questions TEXT NOT NULL DEFAULT '[]',\n  status TEXT NOT NULL DEFAULT 'active',\n  created_at TEXT NOT NULL,\n  door_pin TEXT,\n  recovery_hash TEXT,\n  deputy_name TEXT,\n  deputy_secret_hash TEXT,\n  numbers_deadline TEXT,\n  pick_mode TEXT NOT NULL DEFAULT 'instant',\n  approval_expectation TEXT,\n  general_link_opens INTEGER NOT NULL DEFAULT 0,\n  auto_approve_clean INTEGER NOT NULL DEFAULT 0,\n  owner_account_id TEXT REFERENCES host_accounts(id),\n  door_mode TEXT NOT NULL DEFAULT 'qr',\n  deadline_disposition TEXT NOT NULL DEFAULT 'decline',\n  event_type TEXT\n, published_at TEXT, cancelled_at TEXT, hall_id TEXT, hall_setup_version_id TEXT, walkin_policy TEXT NOT NULL DEFAULT 'host-decides', workspace_id TEXT REFERENCES workspaces(id), door_credential_hash TEXT, link_lifetime_grandfathered INTEGER NOT NULL DEFAULT 1, hall_sections TEXT, studio_operation_key TEXT)`,
        );
        continue;
      }
      if (key === "table audit_log") {
        // 038 appends account_id (account-level audit rows).
        expect(actual.objects.get(key), `stored SQL differs for ${key}`).toBe(
          sql.replace(/\n\)$/, "\n, account_id TEXT)"),
        );
        continue;
      }
      // 006 drops rate_limit_hits (SEC-A): the fixture still lists
      // the table + index, the migrated database no longer has them.
      if (key === "table rate_limit_hits" || key === "index idx_rate_limit_hits_key_ts") continue;
      if (key === "table checkin_events") {
        // 013 appends the method column (door mode); 016 rebuilds
        // the table, so the stored CREATE text is the 016 text —
        // same columns, one per line, table name double-quoted by
        // the rename (see the events branch above).
        expect(actual.objects.get(key), `stored SQL differs for ${key}`).toBe(
          `CREATE TABLE "checkin_events" (\n  id TEXT PRIMARY KEY,\n  guest_id TEXT NOT NULL REFERENCES "guests"(id),\n  operation_id TEXT NOT NULL UNIQUE,\n  scanned_at TEXT NOT NULL,\n  received_at TEXT NOT NULL,\n  device_label TEXT,\n  method TEXT\n)`,
        );
        continue;
      }
      if (key === "table guests") {
        // 016 rebuilds guests (same columns, plus the UNIQUE
        // (id, event_id) table constraint — the composite-FK target
        // the rebuilt children need; see the 016 header). Table
        // name double-quoted by the rename, as above.
        expect(actual.objects.get(key), `stored SQL differs for ${key}`).toBe(
          `CREATE TABLE "guests" (\n  id TEXT PRIMARY KEY,\n  event_id TEXT NOT NULL REFERENCES "events"(id) ON DELETE CASCADE,\n  name TEXT NOT NULL,\n  party_size INTEGER NOT NULL DEFAULT 1,\n  token TEXT UNIQUE,\n  entry_code TEXT UNIQUE,\n  status TEXT NOT NULL DEFAULT 'INVITED',\n  meal TEXT,\n  note TEXT,\n  mode TEXT NOT NULL DEFAULT 'choose',\n  source TEXT NOT NULL DEFAULT 'private',\n  approved INTEGER NOT NULL DEFAULT 1,\n  reminder_sent_at TEXT,\n  checked_in_at TEXT,\n  phone TEXT,\n  group_name TEXT,\n  answers TEXT,\n  created_at TEXT NOT NULL,\n  access_request TEXT,\n  is_vip INTEGER NOT NULL DEFAULT 0, is_sample INTEGER NOT NULL DEFAULT 0, is_walkin INTEGER NOT NULL DEFAULT 0, walkin_operation_id TEXT, waitlist_at TEXT, invite_sent_at TEXT, link_opened_at TEXT, link_last_opened_at TEXT, link_open_count INTEGER NOT NULL DEFAULT 0, reminder_count INTEGER NOT NULL DEFAULT 0, section_id TEXT, token_hash TEXT, entry_code_hash TEXT, token_version INTEGER NOT NULL DEFAULT 0, code_version INTEGER NOT NULL DEFAULT 0, pepper_id TEXT, entry_code_prefix TEXT, import_operation_key TEXT,\n  UNIQUE (id, event_id)\n)`,
        );
        continue;
      }
      if (key === "table tables") {
        // 016 rebuilds tables (same columns, plus the UNIQUE
        // (id, event_id) table constraint — same reason as guests
        // above). Table name double-quoted by the rename, as above.
        // 043 appends section_id inside the display_name line;
        // 046 appends straight after the UNIQUE constraint.
        expect(actual.objects.get(key), `stored SQL differs for ${key}`).toBe(
          `CREATE TABLE "tables" (\n  id TEXT PRIMARY KEY,\n  event_id TEXT NOT NULL REFERENCES "events"(id) ON DELETE CASCADE,\n  label TEXT NOT NULL,\n  kind TEXT NOT NULL,\n  x REAL NOT NULL,\n  y REAL NOT NULL,\n  vip INTEGER NOT NULL DEFAULT 0,\n  scale REAL,\n  h_pct REAL,\n  orient TEXT,\n  accessible INTEGER NOT NULL DEFAULT 0,\n  display_name TEXT, section_id TEXT, straight INTEGER,\n  UNIQUE (id, event_id)\n)`,
        );
        continue;
      }
      // 010 rebuilds six tables (same columns, plus the composite
      // FKs — and bookings.event_id). The stored SQL is the fixture
      // SQL with those fragments appended before the closing paren,
      // in exactly the order migration 010 writes them. 011 rebuilds
      // seats once more, appending the two seat-owner FKs
      // (booked_by / held_by) after 010's table FK — same pattern.
      const rebuilt010: Record<string, string> = {
        "table seats":
          ",\n  UNIQUE (id, event_id),\n  FOREIGN KEY (table_id, event_id) REFERENCES tables (id, event_id) ON DELETE CASCADE,\n  FOREIGN KEY (booked_by_guest_id, event_id) REFERENCES guests (id, event_id),\n  FOREIGN KEY (held_by_guest_id, event_id) REFERENCES guests (id, event_id)\n)",
        "table bookings":
          ",\n  event_id TEXT,\n  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,\n  FOREIGN KEY (seat_id, event_id) REFERENCES seats (id, event_id)\n)",
        "table keep_apart":
          ",\n  FOREIGN KEY (guest_a_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,\n  FOREIGN KEY (guest_b_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE\n)",
        "table seating_rules":
          ",\n  FOREIGN KEY (guest_a_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,\n  FOREIGN KEY (guest_b_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE\n)",
        "table guest_link_resends":
          ",\n  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE\n)",
        "table seat_hold_requests":
          ",\n  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,\n  FOREIGN KEY (seat_id, event_id) REFERENCES seats (id, event_id) ON DELETE CASCADE\n)",
    };
      if (key in rebuilt010) {
        expect(dequoteSql(actual.objects.get(key)), `stored SQL differs for ${key}`).toBe(
          sql.replace(/\n\)$/, rebuilt010[key]),
        );
        continue;
      }
      expect(actual.objects.get(key), `stored SQL differs for ${key}`).toBe(sql);
    }
    // No extra baseline tables (schema_migrations is runner infra;
    // rate_limit_counters belongs to the parallel 002 agent;
    // host_accounts / host_sessions + their index belong to 001;
    // uq_guests_id_event / uq_tables_id_event belong to 010;
    // idx_checkin_events_guest belongs to 012; the event_templates
    // table + its indexes belong to 015; the organizer_profiles
    // table belongs to 017; the event_identity_overrides table
    // belongs to 019; the ai_requests table + its indexes belong
    // to 021; the ai_create_keys table + its index belong to 022;
    // the event_passes / access_audit_log tables + their indexes
    // belong to 023.)
    for (const key of actual.objects.keys()) {
      if (
        key === "table schema_migrations" ||
        key === "table rate_limit_counters" ||
        key === "table host_accounts" ||
        key === "table host_sessions" ||
        key === "table event_templates" ||
        key === "table organizer_profiles" ||
        key === "table event_identity_overrides" ||
        key === "table ai_requests" ||
        key === "table ai_create_keys" ||
        key === "table event_passes" ||
        key === "table access_audit_log" ||
        // 027 adds activation_requests + activation_codes
        // (access-control slice 6).
        key === "table activation_requests" ||
        key === "table activation_codes" ||
        // 028 adds the my-halls asset tables (Wave 3 Slice 3).
        key === "table hall_photos" ||
        key === "table halls" ||
        key === "table hall_setups" ||
        key === "table hall_setup_versions" ||
        key === "table hall_event_keys" ||
        // 029 adds event_client_labels (Wave 3 Slice 4).
        key === "table event_client_labels" ||
          key === "table event_wedding_film" ||
        key === "table event_catering_freeze" ||
        key === "table event_print_runs" ||
        // 034 adds Better Auth staged tables (Track B slice 4).
        key === "table account_identities" ||
        key === "table auth_sessions" ||
        key === "table auth_verifications" ||
        key === "table auth_passkeys" ||
        // 035 adds team workspace tables (slice 3).
        key === "table workspaces" ||
        key === "table workspace_members" ||
        key === "table workspace_invites" ||
        key === "table workspace_audit_log" ||
        key === "index idx_host_sessions_account" ||
        key === "index uq_guests_id_event" ||
        key === "index uq_tables_id_event" ||
        key === "index idx_checkin_events_guest" ||
        key === "index idx_event_templates_owner" ||
        key === "index idx_event_templates_source" ||
        key === "index idx_ai_requests_scope" ||
        key === "index idx_ai_requests_created" ||
        key === "index idx_ai_create_keys_event" ||
        key === "index idx_event_passes_account" ||
        key === "index idx_access_audit_created" ||
        key === "index idx_access_audit_event" ||
        // 025 adds operator step-up columns + ledger/audit indexes
        // (access-control slice 4).
        key === "index idx_event_passes_status_source" ||
        key === "index idx_access_audit_pass" ||
        key === "index idx_access_audit_target" ||
        // 027 activation indexes (access-control slice 6).
        key === "index idx_activation_requests_event" ||
        key === "index idx_activation_requests_status" ||
        key === "index idx_activation_codes_event" ||
        key === "index idx_activation_codes_account" ||
        // 028 my-halls indexes.
        key === "index idx_halls_owner" ||
        key === "index idx_hall_setups_hall" ||
        key === "index idx_hall_setup_versions_setup" ||
        key === "index idx_events_hall_date" ||
        // 029 client-label index (Wave 3 Slice 4).
        key === "index idx_event_client_labels_owner" ||
        key === "index idx_print_runs_event" ||
        key === "index idx_guests_walkin_op" ||
        // 034 Better Auth indexes (Track B slice 4).
        key === "index idx_account_identities_account" ||
        key === "index idx_auth_sessions_account" ||
        key === "index idx_auth_verifications_identifier" ||
        key === "index idx_auth_passkeys_account" ||
        // 035 team workspace indexes.
        key === "index idx_workspace_members_account" ||
        key === "index idx_workspace_invites_workspace" ||
        key === "index idx_workspace_audit_workspace" ||
        key === "index idx_events_workspace" ||
        // 038 adds erasure_requests + audit account index (9.10).
        key === "table erasure_requests" ||
        key === "index idx_audit_log_account" ||
        key === "index idx_erasure_one_pending" ||
        key === "index idx_erasure_account" ||
        // 039 adds support break-glass grants (slice B).
        key === "table support_access_grants" ||
        key === "index idx_support_grants_operator" ||
        key === "index idx_support_grants_event" ||
        // 040 hot-path indexes (slice H engineering audit).
        key === "index idx_tables_event" ||
        key === "index idx_events_owner_created" ||
        key === "index idx_guests_event_status_approved" ||
        key === "index idx_hold_requests_guest" ||
        key === "index idx_checkin_events_scanned" ||
        // 041 FK hot-path indexes (DB slice C).
        key === "index idx_seats_table" ||
        key === "index idx_seats_booked_by" ||
        key === "index idx_bookings_event" ||
        key === "index idx_events_venue" ||
        key === "index idx_resends_guest" ||
        key === "index idx_hold_requests_seat" ||
        key === "index idx_keep_apart_guest_a" ||
        key === "index idx_keep_apart_guest_b" ||
        key === "index idx_seating_rules_guest_a" ||
        key === "index idx_seating_rules_guest_b" ||
        key === "index idx_activation_requests_account" ||
        key === "index idx_activation_codes_request" ||
        key === "index idx_activation_codes_redeemed_pass" ||
        key === "index idx_workspace_invites_invited_by" ||
        key === "index idx_workspace_invites_accepted_by" ||
        key === "index idx_workspaces_created_by" ||
        key === "index idx_halls_photo_hash" ||
        key === "index idx_support_grants_target" ||
        key === "index idx_hall_event_keys_owner" ||
        key === "index idx_auth_verifications_expires" ||
        key === "index idx_guests_event_section" ||
        key === "index idx_tables_event_section" ||
        // 044 adds the agent durable-store tables + indexes.
        key === "table agent_tasks" ||
        key === "table agent_approvals" ||
        key === "table agent_audit_log" ||
        key === "index idx_agent_tasks_tenant_status" ||
        key === "index idx_agent_tasks_status" ||
        key === "index idx_agent_approvals_tenant_task" ||
        key === "index idx_agent_approvals_pending" ||
        key === "index idx_agent_audit_tenant_task" ||
        key === "index idx_agent_audit_tenant_created" ||
        // 045 adds the automation outbox tables + indexes.
        key === "table automation_rules" ||
        key === "table automation_outbox" ||
        key === "table automation_runs" ||
        key === "table automation_audit_log" ||
        // 049 adds the automation inbox table + indexes.
        key === "table automation_inbox" ||
        key === "index idx_automation_inbox_tenant_status" ||
        key === "index idx_automation_inbox_occasion" ||
        key === "index idx_automation_rules_tenant_trigger" ||
        key === "index idx_automation_outbox_due" ||
        key === "index idx_automation_outbox_tenant_status" ||
        key === "index idx_automation_runs_due" ||
        key === "index idx_automation_runs_tenant_status" ||
        key === "index idx_automation_audit_tenant_subject" ||
        key === "index idx_automation_audit_tenant_created" ||
        // 050 adds the webhook delivery tables + indexes (S5b).
        key === "table webhook_endpoints" ||
        key === "table webhook_deliveries" ||
        key === "table webhook_audit_log" ||
        key === "index idx_webhook_endpoints_tenant" ||
        key === "index idx_webhook_deliveries_tenant_status" ||
        key === "index idx_webhook_deliveries_occasion" ||
        key === "index idx_webhook_audit_tenant_subject" ||
        key === "index idx_webhook_audit_tenant_created" ||
        // 047 adds scale indexes (SaaS engineering slice).
        key === "index idx_erasure_status_requested" ||
        key === "index idx_event_passes_granted" ||
        key === "index idx_events_workspace_date" ||
        key === "index idx_host_sessions_account_expiry" ||
        key === "index idx_event_templates_owner_created" ||
        // 048 adds the InvitationDesign revision history.
        key === "table event_design_revisions" ||
        key === "index idx_event_design_revisions_actor" ||
        // 052 adds derived-credential lookup indexes.
        key === "index uq_guests_token_hash" ||
        key === "index uq_guests_entry_code_hash" ||
        // 053 adds the guest-import operation key index.
        key === "index idx_guests_import_op" ||
        // 054 adds the studio-create operation key index.
        key === "index idx_events_studio_op" ||
        // 055 adds tombstone event indexes.
        key === "index idx_deleted_guests_event" ||
        key === "index idx_deleted_invites_event"
      )
        continue;
      expect(expected.objects.has(key), `unexpected table/index ${key}`).toBe(true);
    }
    // Columns: exact order, type, NOT NULL, default, PK. The 001
    // column is appended to events (ALTER order) — the fixture line
    // plus that one column. Same for the 007 column on guests.
    // 010 appends event_id to bookings (its rebuild adds the column
    // last, after created_at).
    for (const [table, line] of expected.columns) {
      // 006 drops rate_limit_hits (see above).
      if (table === "rate_limit_hits") continue;
      if (table === "events") {
        // 016 makes venue_id nullable (the fixture line still says
        // NOT NULL) and appends event_type last.
        expect(actual.columns.get(table), `columns differ for ${table}`).toBe(
          line.replace("venue_id TEXT NOT NULL", "venue_id TEXT") +
            " | owner_account_id TEXT | door_mode TEXT NOT NULL DEFAULT \"'qr'\" | deadline_disposition TEXT NOT NULL DEFAULT \"'decline'\" | event_type TEXT | published_at TEXT | cancelled_at TEXT | hall_id TEXT | hall_setup_version_id TEXT | walkin_policy TEXT NOT NULL DEFAULT \"'host-decides'\" | workspace_id TEXT | door_credential_hash TEXT | link_lifetime_grandfathered INTEGER NOT NULL DEFAULT \"1\" | hall_sections TEXT | studio_operation_key TEXT",
        );
        continue;
      }
      if (table === "checkin_events") {
        expect(actual.columns.get(table), `columns differ for ${table}`).toBe(
          line + " | method TEXT",
        );
        continue;
      }
      if (table === "audit_log") {
        // 038 appends account_id (account-level audit rows).
        expect(actual.columns.get(table), `columns differ for ${table}`).toBe(
          line + " | account_id TEXT",
        );
        continue;
      }
      if (table === "guests") {
        expect(actual.columns.get(table), `columns differ for ${table}`).toBe(
          line + ' | is_vip INTEGER NOT NULL DEFAULT "0" | is_sample INTEGER NOT NULL DEFAULT "0" | is_walkin INTEGER NOT NULL DEFAULT "0" | walkin_operation_id TEXT | waitlist_at TEXT | invite_sent_at TEXT | link_opened_at TEXT | link_last_opened_at TEXT | link_open_count INTEGER NOT NULL DEFAULT "0" | reminder_count INTEGER NOT NULL DEFAULT "0" | section_id TEXT | token_hash TEXT | entry_code_hash TEXT | token_version INTEGER NOT NULL DEFAULT "0" | code_version INTEGER NOT NULL DEFAULT "0" | pepper_id TEXT | entry_code_prefix TEXT | import_operation_key TEXT',
        );
        continue;
      }
      if (table === "tables") {
        // 043 appends section_id (E11 separated halls); 046
        // appends straight (venue geometry coherence).
        expect(actual.columns.get(table), `columns differ for ${table}`).toBe(line + " | section_id TEXT | straight INTEGER");
        continue;
      }
      if (table === "bookings") {
        expect(actual.columns.get(table), `columns differ for ${table}`).toBe(
          line + " | event_id TEXT",
        );
        continue;
      }
      expect(actual.columns.get(table), `columns differ for ${table}`).toBe(line);
    }
    // Named indexes (autoindex entries are PK/UNIQUE artefacts).
    for (const [name, line] of expected.indexes) {
      if (name.startsWith("sqlite_autoindex")) continue;
      // 006 drops rate_limit_hits (see above).
      if (name === "idx_rate_limit_hits_key_ts") continue;
      expect(actual.indexes.get(name), `index differs for ${name}`).toBe(line);
    }
    // The runner's own verification agrees.
    await switchDb(file);
    expect((await verifyBaselineSchema(await getDb())).ok).toBe(true);
  });

  it("is idempotent: a second run applies nothing", async () => {
    const file = tempFile("idem");
    await switchDb(file);
    const first = await migrateDatabase();
    expect(first.applied).toContain("000");
    const before = await dumpSchema(file);
    const beforeRows = rows<{ version: string }>(
      await (await getDb()).prepare(`SELECT version FROM schema_migrations ORDER BY version`).all(),
    ).map((r) => r.version);
    await closeDb();

    await switchDb(file);
    const second = await migrateDatabase();
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual([]);
    expect(second.alreadyApplied).toEqual(expect.arrayContaining(["000", "003"]));
    const afterRows = rows<{ version: string }>(
      await (await getDb()).prepare(`SELECT version FROM schema_migrations ORDER BY version`).all(),
    ).map((r) => r.version);
    expect(afterRows).toEqual(beforeRows);
    await closeDb();
    expect(await dumpSchema(file)).toBe(before);
  });

  it("getDb fails fast on an unmigrated database, then works after migrate", async () => {
    const file = tempFile("failfast");
    // An empty file: no schema at all.
    new DatabaseSync(file).close();
    await switchDb(file);
    await expect(getDb()).rejects.toThrow(/db:migrate/);
    await expect(getDb()).rejects.toThrow(/schema_migrations/);
    const report = await migrateDatabase();
    expect(report.applied).toContain("000");
    await getDb();
    expect(await (await getDb()).prepare(`SELECT COUNT(*) AS c FROM events`).get()).toBeTruthy();
  });
});

describe("migrations: upgrade from a pre-migration v2.8 database", () => {
  it("records 000 with zero DDL, keeps all data, and applies 003", async () => {
    const file = tempFile("upgrade");
    // 1. Build a genuine pre-migration v2.8 database: migrate with
    // ONLY 000 (as the old code would have built it), then seed data.
    const only000 = tempMigrationsDir(["000-baseline.sql"]);
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: only000 });
    expect(first.applied).toEqual(["000"]);

    await ensureVenues();
    const seeded = await ensureDemoSeeded();
    expect(seeded).not.toBeNull();
    const real = await createEvent({ name: "Real Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guest] = await saveGuests(real.id, [{ name: "Sara", partySize: 2 }]);
    const freeSeats = (await listSeats(real.id)).filter((s) => s.status === "FREE");
    const seat = freeSeats[0]!;
    await holdSeat(guest.id, seat.id);
    await holdSeat(guest.id, freeSeats[1].id);
    await confirmBooking(guest.id, "Meat", null);
    // Scratch orphans, as the live v2.8 database held them: one by
    // exact id, one by name + old creation date, one scratch venue.
    const orphanById = (await createEventWithHostSecret({
      id: SCRATCH_CLEANUP_IDS[0].id,
      name: "QA zz dup",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "private",
      mealOptions: ["Meat", "Vegetarian"],
      mealOptionsAr: ["لحوم", "نباتي"],
    })).event;
    const orphanByName = await createEvent({ name: "V25 Live Proof", date: "2027-06-25T19:00", venueId: "grand-hall" });
    await (await getDb()).prepare(`UPDATE events SET created_at = ? WHERE id = ?`)
      .run("2026-12-02T18:07:18.944Z", orphanByName.id);
    await (await getDb()).prepare(
        `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, layout_json, is_custom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run("scratch-arabic-hall", "Arabic Hall", "Cairo", 80, "", "", "{}", "round", null, 1);
    const before = await dumpSchema(file);
    await closeDb();

    // 2. Simulate the pre-migration state: the version record never
    // existed. (Schema + data are exactly as a v2.8 database holds.)
    await switchDb(file);
    (await getDb()).exec(`DROP TABLE schema_migrations`);
    await closeDb();

    // 3. Migrate with the real directory.
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.skipped).toContain("000");
    expect(report.applied).toContain("001");
    expect(report.applied).toContain("003");
    expect(report.applied).not.toContain("000");

    // Zero DDL for the baseline: stored schema identical, except the
    // runner's own table (and 002's table, if the parallel agent's
    // file is present in the real directory) and 001's tables +
    // column (the upgrade ADDS those — that is the migration doing
    // its job, not baseline drift).
    const after = await dumpSchema(file);
    const stripExtras = async (text: string): Promise<string> => {
      const parsed = await parseFixture(text);
      for (const key of [...parsed.objects.keys()]) {
        if (
          key === "table schema_migrations" ||
          key === "table rate_limit_counters" ||
          key === "table host_accounts" ||
          key === "table host_sessions" ||
          key === "index idx_host_sessions_account" ||
          key === "index uq_guests_id_event" ||
          key === "index uq_tables_id_event" ||
          // 012 adds one index, no table: strip it from the
          // comparison (its own tests prove the index, not this
          // zero-DDL-for-the-baseline comparison).
          key === "index idx_checkin_events_guest" ||
          // 006 drops rate_limit_hits: the before-dump has the
          // table + index, the after-dump does not — strip both
          // sides so the comparison is about the baseline, not
          // the drop.
          key === "table rate_limit_hits" ||
          key === "index idx_rate_limit_hits_key_ts" ||
          // 015 adds the event_templates table + its two indexes.
          key === "table event_templates" ||
          key === "index idx_event_templates_owner" ||
          key === "index idx_event_templates_source" ||
          // 017 adds the organizer_profiles table (no indexes).
          key === "table organizer_profiles" ||
          // 019 adds the event_identity_overrides table (no indexes).
          key === "table event_identity_overrides" ||
          // 021 adds the ai_requests table + its two indexes.
          key === "table ai_requests" ||
          key === "index idx_ai_requests_scope" ||
          key === "index idx_ai_requests_created" ||
          // 022 adds the ai_create_keys table + its index.
          key === "table ai_create_keys" ||
          key === "index idx_ai_create_keys_event" ||
          // 023 adds event_passes + access_audit_log + indexes.
          key === "table event_passes" ||
          key === "table access_audit_log" ||
          // 027 adds activation_requests + activation_codes.
          key === "table activation_requests" ||
          key === "table activation_codes" ||
          // 028 adds the my-halls asset tables (Wave 3 Slice 3).
          key === "table hall_photos" ||
          key === "table halls" ||
          key === "table hall_setups" ||
          key === "table hall_setup_versions" ||
          key === "table hall_event_keys" ||
          key === "index idx_event_passes_account" ||
          key === "index idx_access_audit_created" ||
          key === "index idx_access_audit_event" ||
          // 025 adds operator step-up columns + ledger/audit
          // indexes (access-control slice 4).
          key === "index idx_event_passes_status_source" ||
          key === "index idx_access_audit_pass" ||
          key === "index idx_access_audit_target" ||
          // 027 activation indexes (access-control slice 6).
          key === "index idx_activation_requests_event" ||
          key === "index idx_activation_requests_status" ||
          key === "index idx_activation_codes_event" ||
          key === "index idx_activation_codes_account" ||
          key === "index idx_halls_owner" ||
          key === "index idx_hall_setups_hall" ||
          key === "index idx_hall_setup_versions_setup" ||
          key === "index idx_events_hall_date" ||
          // 029 adds event_client_labels + its index (Wave 3 Slice 4).
          key === "table event_client_labels" ||
          key === "table event_wedding_film" ||
        key === "table event_catering_freeze" ||
        key === "table event_print_runs" ||
          key === "index idx_event_client_labels_owner" ||
        key === "index idx_print_runs_event" ||
        key === "index idx_guests_walkin_op" ||
          // 034 adds Better Auth staged tables + indexes.
          key === "table account_identities" ||
          key === "table auth_sessions" ||
          key === "table auth_verifications" ||
          key === "table auth_passkeys" ||
          key === "index idx_account_identities_account" ||
          key === "index idx_auth_sessions_account" ||
          key === "index idx_auth_verifications_identifier" ||
          key === "index idx_auth_passkeys_account" ||
          // 035 adds team workspace tables + indexes (slice 3).
          key === "table workspaces" ||
          key === "table workspace_members" ||
          key === "table workspace_invites" ||
          key === "table workspace_audit_log" ||
          key === "index idx_workspace_members_account" ||
          key === "index idx_workspace_invites_workspace" ||
          key === "index idx_workspace_audit_workspace" ||
          key === "index idx_events_workspace" ||
          // 038 adds erasure_requests + audit account index (9.10).
          key === "table erasure_requests" ||
          key === "index idx_audit_log_account" ||
          key === "index idx_erasure_one_pending" ||
          key === "index idx_erasure_account" ||
          // 039 adds support break-glass grants (slice B).
          key === "table support_access_grants" ||
          key === "index idx_support_grants_operator" ||
          key === "index idx_support_grants_event" ||
          // 040 hot-path indexes (slice H).
          key === "index idx_tables_event" ||
          key === "index idx_events_owner_created" ||
          key === "index idx_guests_event_status_approved" ||
          key === "index idx_hold_requests_guest" ||
          key === "index idx_checkin_events_scanned" ||
          // 041 FK hot-path indexes (DB slice C).
          key === "index idx_seats_table" ||
          key === "index idx_seats_booked_by" ||
          key === "index idx_bookings_event" ||
          key === "index idx_events_venue" ||
          key === "index idx_resends_guest" ||
          key === "index idx_hold_requests_seat" ||
          key === "index idx_keep_apart_guest_a" ||
          key === "index idx_keep_apart_guest_b" ||
          key === "index idx_seating_rules_guest_a" ||
          key === "index idx_seating_rules_guest_b" ||
          key === "index idx_activation_requests_account" ||
          key === "index idx_activation_codes_request" ||
          key === "index idx_activation_codes_redeemed_pass" ||
          key === "index idx_workspace_invites_invited_by" ||
          key === "index idx_workspace_invites_accepted_by" ||
          key === "index idx_workspaces_created_by" ||
          key === "index idx_halls_photo_hash" ||
          key === "index idx_support_grants_target" ||
          key === "index idx_hall_event_keys_owner" ||
          key === "index idx_auth_verifications_expires" ||
        key === "index idx_guests_event_section" ||
        key === "index idx_tables_event_section" ||
        // 044 adds the agent durable-store tables + indexes.
        key === "table agent_tasks" ||
        key === "table agent_approvals" ||
        key === "table agent_audit_log" ||
        key === "index idx_agent_tasks_tenant_status" ||
        key === "index idx_agent_tasks_status" ||
        key === "index idx_agent_approvals_tenant_task" ||
        key === "index idx_agent_approvals_pending" ||
        key === "index idx_agent_audit_tenant_task" ||
        key === "index idx_agent_audit_tenant_created" ||
        // 045 adds the automation outbox tables + indexes.
        key === "table automation_rules" ||
        key === "table automation_outbox" ||
        key === "table automation_runs" ||
        key === "table automation_audit_log" ||
        // 049 adds the automation inbox table + indexes.
        key === "table automation_inbox" ||
        key === "index idx_automation_inbox_tenant_status" ||
        key === "index idx_automation_inbox_occasion" ||
        key === "index idx_automation_rules_tenant_trigger" ||
        key === "index idx_automation_outbox_due" ||
        key === "index idx_automation_outbox_tenant_status" ||
        key === "index idx_automation_runs_due" ||
        key === "index idx_automation_runs_tenant_status" ||
        key === "index idx_automation_audit_tenant_subject" ||
        key === "index idx_automation_audit_tenant_created" ||
        // 050 adds the webhook delivery tables + indexes (S5b).
        key === "table webhook_endpoints" ||
        key === "table webhook_deliveries" ||
        key === "table webhook_audit_log" ||
        key === "index idx_webhook_endpoints_tenant" ||
        key === "index idx_webhook_deliveries_tenant_status" ||
        key === "index idx_webhook_deliveries_occasion" ||
        key === "index idx_webhook_audit_tenant_subject" ||
        key === "index idx_webhook_audit_tenant_created" ||
        // 047 adds scale indexes (SaaS engineering slice).
        key === "index idx_erasure_status_requested" ||
        key === "index idx_event_passes_granted" ||
        key === "index idx_events_workspace_date" ||
        key === "index idx_host_sessions_account_expiry" ||
        key === "index idx_event_templates_owner_created" ||
        // 048 adds the InvitationDesign revision history.
        key === "table event_design_revisions" ||
        key === "index idx_event_design_revisions_actor" ||
        // 052 adds derived-credential lookup indexes.
        key === "index uq_guests_token_hash" ||
        key === "index uq_guests_entry_code_hash" ||
        // 053 adds the guest-import operation key index.
        key === "index idx_guests_import_op" ||
        // 054 adds the studio-create operation key index.
        key === "index idx_events_studio_op" ||
        // 055 adds tombstone event indexes.
        key === "index idx_deleted_guests_event" ||
        key === "index idx_deleted_invites_event"
        ) {
          parsed.objects.delete(key);
        }
        // 010 rebuilds six tables (same columns, plus composite
        // FKs — and bookings.event_id). Their stored CREATE text is
        // therefore different before/after by design; the columns
        // and indexes below still compare exactly, and the rebuilt
        // definitions themselves are proved by the dedicated 010
        // tests (tests/cross-event-fk.test.ts), not by this
        // zero-DDL-for-the-baseline comparison.
        // 016 rebuilds four more tables the same way (events,
        // guests, tables, checkin_events — venue_id nullable,
        // event_type, the UNIQUE (id, event_id) targets, clean
        // formatting); proved by the dedicated 016 tests
        // (tests/migration-016-event-modularity.test.ts).
        if (
          key === "table seats" ||
          key === "table bookings" ||
          key === "table keep_apart" ||
          key === "table seating_rules" ||
          key === "table guest_link_resends" ||
          key === "table seat_hold_requests" ||
          key === "table events" ||
          key === "table guests" ||
          key === "table tables" ||
          key === "table checkin_events"
        ) {
          parsed.objects.delete(key);
        }
      }
      // 001's ALTER also rewrites the stored CREATE text of events
      // (SQLite appends the column to it) — strip that tail too.
      // Same for 007's ALTER on guests, 013's door_mode + 014's
      // deadline_disposition on events, and 013's method on
      // checkin_events.
      const eventsSql = parsed.objects.get("table events");
      if (eventsSql) {
        parsed.objects.set(
          "table events",
          eventsSql
            .replace(", owner_account_id TEXT REFERENCES host_accounts(id)", "")
            .replace(", door_mode TEXT NOT NULL DEFAULT 'qr'", "")
            .replace(", deadline_disposition TEXT NOT NULL DEFAULT 'decline'", "")
            .replace(", published_at TEXT, cancelled_at TEXT, hall_id TEXT, hall_setup_version_id TEXT", "")
            .replace(", walkin_policy TEXT NOT NULL DEFAULT 'host-decides'", "")
            .replace(", workspace_id TEXT REFERENCES workspaces(id)", "")
            .replace(", door_credential_hash TEXT", "")
            .replace(", link_lifetime_grandfathered INTEGER NOT NULL DEFAULT 1", "")
            .replace(", hall_sections TEXT", "")
            .replace(", studio_operation_key TEXT", ""),
        );
      }
      const auditSql = parsed.objects.get("table audit_log");
      if (auditSql) {
        // 038's ALTER appends account_id to the stored CREATE text.
        parsed.objects.set("table audit_log", auditSql.replace(", account_id TEXT", ""));
      }
      const checkinSql = parsed.objects.get("table checkin_events");
      if (checkinSql) {
        parsed.objects.set("table checkin_events", checkinSql.replace(", method TEXT", ""));
      }
      const guestsSql = parsed.objects.get("table guests");
      if (guestsSql) {
        parsed.objects.set(
          "table guests",
          guestsSql
            .replace(", is_vip INTEGER NOT NULL DEFAULT 0", "")
            .replace(", is_sample INTEGER NOT NULL DEFAULT 0", "")
            .replace(", is_walkin INTEGER NOT NULL DEFAULT 0, walkin_operation_id TEXT, waitlist_at TEXT, invite_sent_at TEXT, link_opened_at TEXT, link_last_opened_at TEXT, link_open_count INTEGER NOT NULL DEFAULT 0, reminder_count INTEGER NOT NULL DEFAULT 0", "")
            .replace(", section_id TEXT", ""),
        );
      }
      for (const name of [...parsed.indexes.keys()]) {
        if (
          name.startsWith("sqlite_autoindex_rate_limit_counters") ||
          name.startsWith("sqlite_autoindex_schema_migrations") ||
          name.startsWith("sqlite_autoindex_host_accounts") ||
          name.startsWith("sqlite_autoindex_host_sessions") ||
          name === "idx_host_sessions_account" ||
          // 010's new indexes (see the objects deletions above):
          // the two named UNIQUE (id, event_id) targets, and the
          // autoindex for seats' UNIQUE (id, event_id) constraint.
          name === "uq_guests_id_event" ||
          name === "uq_tables_id_event" ||
          name === "sqlite_autoindex_seats_2" ||
          // 016's UNIQUE (id, event_id) table constraints on guests
          // and tables (see the objects deletions above): their
          // autoindexes, named by SQLite after the rebuild.
          name === "sqlite_autoindex_guests_4" ||
          name === "sqlite_autoindex_tables_2" ||
          // 012's index (see the objects deletions above).
          name === "idx_checkin_events_guest" ||
          // 006 drops rate_limit_hits (see above).
          name === "idx_rate_limit_hits_key_ts" ||
          // 015's indexes (see the objects deletions above).
          name === "idx_event_templates_owner" ||
          name === "idx_event_templates_source" ||
          name.startsWith("sqlite_autoindex_event_templates") ||
          // 021's PK autoindex (see the objects deletions above).
          name.startsWith("sqlite_autoindex_ai_requests") ||
          // 017's PK autoindex (see the objects deletions above).
          name.startsWith("sqlite_autoindex_organizer_profiles") ||
          // 019's PK autoindex (see the objects deletions above).
          name.startsWith("sqlite_autoindex_event_identity_overrides") ||
          // 021's indexes (see the objects deletions above).
          name === "idx_ai_requests_scope" ||
          name === "idx_ai_requests_created" ||
          // 022's PK autoindex (see the objects deletions above).
          name.startsWith("sqlite_autoindex_ai_create_keys") ||
          // 022's index (see the objects deletions above).
          name === "idx_ai_create_keys_event" ||
          // 023's PK/UNIQUE autoindexes + named indexes (see above).
          name.startsWith("sqlite_autoindex_event_passes") ||
          name.startsWith("sqlite_autoindex_access_audit_log") ||
          name === "idx_event_passes_account" ||
          name === "idx_access_audit_created" ||
          name === "idx_access_audit_event" ||
          // 025's ledger/audit indexes (access-control slice 4).
          name === "idx_event_passes_status_source" ||
          name === "idx_access_audit_pass" ||
          name === "idx_access_audit_target" ||
          // 027's activation tables/indexes (access slice 6).
          name.startsWith("sqlite_autoindex_activation_requests") ||
          name.startsWith("sqlite_autoindex_activation_codes") ||
          name === "idx_activation_requests_event" ||
          name === "idx_activation_requests_status" ||
          name === "idx_activation_codes_event" ||
          name === "idx_activation_codes_account" ||
          // 028's my-halls tables/indexes (Wave 3 Slice 3).
          name.startsWith("sqlite_autoindex_hall_photos") ||
          name.startsWith("sqlite_autoindex_halls") ||
          name.startsWith("sqlite_autoindex_hall_setups") ||
          name.startsWith("sqlite_autoindex_hall_setup_versions") ||
          name.startsWith("sqlite_autoindex_hall_event_keys") ||
          name === "idx_halls_owner" ||
          name === "idx_hall_setups_hall" ||
          name === "idx_hall_setup_versions_setup" ||
          name === "idx_events_hall_date" ||
          // 029's client-label table/index (Wave 3 Slice 4).
          name.startsWith("sqlite_autoindex_event_client_labels") ||
          name.startsWith("sqlite_autoindex_event_wedding_film") ||
          name.startsWith("sqlite_autoindex_event_catering_freeze") ||
          name.startsWith("sqlite_autoindex_event_print_runs") ||
          name === "idx_print_runs_event" ||
          name === "idx_guests_walkin_op" ||
          name === "idx_event_client_labels_owner" ||
          name === "idx_event_client_labels_owner" ||
          // 034's Better Auth tables/indexes (Track B slice 4).
          name.startsWith("sqlite_autoindex_account_identities") ||
          name.startsWith("sqlite_autoindex_auth_sessions") ||
          name.startsWith("sqlite_autoindex_auth_verifications") ||
          name.startsWith("sqlite_autoindex_auth_passkeys") ||
          name === "idx_account_identities_account" ||
          name === "idx_auth_sessions_account" ||
          name === "idx_auth_verifications_identifier" ||
          name === "idx_auth_passkeys_account" ||
          // 035's team workspace tables/indexes (slice 3).
          name.startsWith("sqlite_autoindex_workspaces") ||
          name.startsWith("sqlite_autoindex_workspace_members") ||
          name.startsWith("sqlite_autoindex_workspace_invites") ||
          name.startsWith("sqlite_autoindex_workspace_audit_log") ||
          name === "idx_workspace_members_account" ||
          name === "idx_workspace_invites_workspace" ||
          name === "idx_workspace_audit_workspace" ||
          name === "idx_events_workspace" ||
          // 038's erasure/audit indexes (9.10).
          name.startsWith("sqlite_autoindex_erasure_requests") ||
          name === "idx_audit_log_account" ||
          name === "idx_erasure_one_pending" ||
          name === "idx_erasure_account" ||
          // 039's support grant indexes (slice B).
          name.startsWith("sqlite_autoindex_support_access_grants") ||
          name === "idx_support_grants_operator" ||
          name === "idx_support_grants_event" ||
          // 040 hot-path indexes (slice H).
          name === "idx_tables_event" ||
          name === "idx_events_owner_created" ||
          name === "idx_guests_event_status_approved" ||
          name === "idx_hold_requests_guest" ||
          name === "idx_checkin_events_scanned" ||
          // 041 FK hot-path indexes (DB slice C).
          name === "idx_seats_table" ||
          name === "idx_seats_booked_by" ||
          name === "idx_bookings_event" ||
          name === "idx_events_venue" ||
          name === "idx_resends_guest" ||
          name === "idx_hold_requests_seat" ||
          name === "idx_keep_apart_guest_a" ||
          name === "idx_keep_apart_guest_b" ||
          name === "idx_seating_rules_guest_a" ||
          name === "idx_seating_rules_guest_b" ||
          name === "idx_activation_requests_account" ||
          name === "idx_activation_codes_request" ||
          name === "idx_activation_codes_redeemed_pass" ||
          name === "idx_workspace_invites_invited_by" ||
          name === "idx_workspace_invites_accepted_by" ||
          name === "idx_workspaces_created_by" ||
          name === "idx_halls_photo_hash" ||
          name === "idx_support_grants_target" ||
          name === "idx_hall_event_keys_owner" ||
          name === "idx_auth_verifications_expires" ||
          name === "idx_guests_event_section" ||
          name === "idx_tables_event_section" ||
          // 044's agent durable-store indexes.
          name.startsWith("sqlite_autoindex_agent_tasks") ||
          name.startsWith("sqlite_autoindex_agent_approvals") ||
          name.startsWith("sqlite_autoindex_agent_audit_log") ||
          name === "idx_agent_tasks_tenant_status" ||
          name === "idx_agent_tasks_status" ||
          name === "idx_agent_approvals_tenant_task" ||
          name === "idx_agent_approvals_pending" ||
          name === "idx_agent_audit_tenant_task" ||
          name === "idx_agent_audit_tenant_created" ||
          // 045's automation outbox indexes.
          name.startsWith("sqlite_autoindex_automation_rules") ||
          name.startsWith("sqlite_autoindex_automation_outbox") ||
          name.startsWith("sqlite_autoindex_automation_runs") ||
          name.startsWith("sqlite_autoindex_automation_audit_log") ||
          name === "idx_automation_rules_tenant_trigger" ||
          name === "idx_automation_outbox_due" ||
          name === "idx_automation_outbox_tenant_status" ||
          name === "idx_automation_runs_due" ||
          name === "idx_automation_runs_tenant_status" ||
          name === "idx_automation_audit_tenant_subject" ||
          name === "idx_automation_audit_tenant_created" ||
          name.startsWith("sqlite_autoindex_automation_inbox") ||
          name === "idx_automation_inbox_tenant_status" ||
          name === "idx_automation_inbox_occasion" ||
          // 050's webhook delivery indexes (S5b).
          name.startsWith("sqlite_autoindex_webhook_endpoints") ||
          name.startsWith("sqlite_autoindex_webhook_deliveries") ||
          name.startsWith("sqlite_autoindex_webhook_audit_log") ||
          name === "idx_webhook_endpoints_tenant" ||
          name === "idx_webhook_deliveries_tenant_status" ||
          name === "idx_webhook_deliveries_occasion" ||
          name === "idx_webhook_audit_tenant_subject" ||
          name === "idx_webhook_audit_tenant_created" ||
          // 047 scale indexes.
          name === "idx_erasure_status_requested" ||
          name === "idx_event_passes_granted" ||
          name === "idx_events_workspace_date" ||
          name === "idx_host_sessions_account_expiry" ||
          name === "idx_event_templates_owner_created" ||
          // 048's design-revision indexes.
          name.startsWith("sqlite_autoindex_event_design_revisions") ||
          name === "idx_event_design_revisions_actor" ||
          // 052's derived-credential lookup indexes.
          name === "uq_guests_token_hash" ||
          name === "uq_guests_entry_code_hash" ||
          // 053's guest-import operation key index.
          name === "idx_guests_import_op" ||
          // 054's studio-create operation key index.
          name === "idx_events_studio_op" ||
          // 055's tombstone event indexes.
          name === "idx_deleted_guests_event" ||
          name === "idx_deleted_invites_event"
        ) {
          parsed.indexes.delete(name);
        }
      }
      parsed.columns.delete("schema_migrations");
      parsed.columns.delete("rate_limit_counters");
      parsed.columns.delete("host_accounts");
      parsed.columns.delete("host_sessions");
      // 006 drops rate_limit_hits (see above).
      parsed.columns.delete("rate_limit_hits");
      // 015 adds event_templates (see above).
      parsed.columns.delete("event_templates");
      // 017 adds organizer_profiles (see above).
      parsed.columns.delete("organizer_profiles");
      // 019 adds event_identity_overrides (see above).
      parsed.columns.delete("event_identity_overrides");
      // 021 adds ai_requests (see above).
      parsed.columns.delete("ai_requests");
      // 022 adds ai_create_keys (see above).
      parsed.columns.delete("ai_create_keys");
      // 023 adds event_passes + access_audit_log (see above).
      parsed.columns.delete("event_passes");
      parsed.columns.delete("access_audit_log");
      // 027 adds activation_requests + activation_codes.
      parsed.columns.delete("activation_requests");
      parsed.columns.delete("activation_codes");
      // 028 adds the my-halls asset tables.
      parsed.columns.delete("hall_photos");
      parsed.columns.delete("halls");
      parsed.columns.delete("hall_setups");
      parsed.columns.delete("hall_setup_versions");
      parsed.columns.delete("hall_event_keys");
      // 029 adds event_client_labels (Wave 3 Slice 4).
      parsed.columns.delete("event_client_labels");
      // 030 adds event_wedding_film (Wave 4 Slice 2).
      parsed.columns.delete("event_wedding_film");
      // 031 adds event_catering_freeze + event_print_runs (Wave 4 Slice 3).
      parsed.columns.delete("event_catering_freeze");
      parsed.columns.delete("event_print_runs");
      // 034 adds Better Auth staged tables (Track B slice 4).
      parsed.columns.delete("account_identities");
      parsed.columns.delete("auth_sessions");
      parsed.columns.delete("auth_verifications");
      parsed.columns.delete("auth_passkeys");
      // 035 adds team workspace tables (slice 3).
      parsed.columns.delete("workspaces");
      parsed.columns.delete("workspace_members");
      parsed.columns.delete("workspace_invites");
      parsed.columns.delete("workspace_audit_log");
      // 038 adds erasure_requests (9.10).
      parsed.columns.delete("erasure_requests");
      // 039 adds support_access_grants (slice B).
      parsed.columns.delete("support_access_grants");
      // 044 adds the agent durable-store tables.
      parsed.columns.delete("agent_tasks");
      parsed.columns.delete("agent_approvals");
      parsed.columns.delete("agent_audit_log");
      // 048 adds event_design_revisions (S3 persistence).
      parsed.columns.delete("event_design_revisions");
      // 045 adds the automation outbox tables.
      parsed.columns.delete("automation_rules");
      parsed.columns.delete("automation_outbox");
      parsed.columns.delete("automation_runs");
      parsed.columns.delete("automation_audit_log");
      parsed.columns.delete("automation_inbox"); // 049
      // 050 adds the webhook delivery tables (S5b).
      parsed.columns.delete("webhook_endpoints");
      parsed.columns.delete("webhook_deliveries");
      parsed.columns.delete("webhook_audit_log");
      // 001 appends owner_account_id to the events columns line.
      // 013 appends door_mode, 014 deadline_disposition.
      // 016 makes venue_id nullable and appends event_type: both
      // sides are normalised to the post-016 form so the comparison
      // is about the baseline, not the migration (the 016 tests
      // prove the nullability and the new column directly).
      const eventsLine = parsed.columns.get("events");
      if (eventsLine) {
        parsed.columns.set(
          "events",
          eventsLine
            .replace(" | owner_account_id TEXT", "")
            .replace(" | door_mode TEXT NOT NULL DEFAULT \"'qr'\"", "")
            .replace(" | deadline_disposition TEXT NOT NULL DEFAULT \"'decline'\"", "")
            .replace("venue_id TEXT NOT NULL", "venue_id TEXT")
            .replace(" | event_type TEXT", "")
            .replace(" | published_at TEXT | cancelled_at TEXT | hall_id TEXT | hall_setup_version_id TEXT | walkin_policy TEXT NOT NULL DEFAULT \"'host-decides'\"", "")
            .replace(" | walkin_policy TEXT NOT NULL DEFAULT \"'host-decides'\"", "")
            .replace(" | workspace_id TEXT | door_credential_hash TEXT | link_lifetime_grandfathered INTEGER NOT NULL DEFAULT \"1\"", "")
            .replace(" | hall_sections TEXT", "")
            .replace(" | studio_operation_key TEXT", ""),
        );
      }
      // 013 appends method to the checkin_events columns line.
      const checkinLine = parsed.columns.get("checkin_events");
      if (checkinLine) {
        parsed.columns.set("checkin_events", checkinLine.replace(" | method TEXT", ""));
      }
      // 007 appends is_vip to the guests columns line; 020 appends
      // is_sample the same way.
      const guestsLine = parsed.columns.get("guests");
      if (guestsLine) {
        parsed.columns.set(
          "guests",
          guestsLine
            .replace(' | is_vip INTEGER NOT NULL DEFAULT "0"', "")
            .replace(' | is_sample INTEGER NOT NULL DEFAULT "0"', "")
            .replace(' | is_walkin INTEGER NOT NULL DEFAULT "0" | walkin_operation_id TEXT | waitlist_at TEXT', "")
            // 033 appends the HN1 chase columns the same way.
            .replace(" | invite_sent_at TEXT | link_opened_at TEXT | link_last_opened_at TEXT | link_open_count INTEGER NOT NULL DEFAULT \"0\" | reminder_count INTEGER NOT NULL DEFAULT \"0\"", "")
            .replace(" | section_id TEXT", "")
            // 052 appends the derived-credential columns.
            .replace(' | token_hash TEXT | entry_code_hash TEXT | token_version INTEGER NOT NULL DEFAULT "0" | code_version INTEGER NOT NULL DEFAULT "0" | pepper_id TEXT | entry_code_prefix TEXT', "")
            // 053 appends the import operation key.
            .replace(" | import_operation_key TEXT", ""),
        );
      }
      // 038 appends account_id to the audit_log columns line.
      const auditLine = parsed.columns.get("audit_log");
      if (auditLine) {
        parsed.columns.set("audit_log", auditLine.replace(" | account_id TEXT", ""));
      }
      // 010 appends event_id to the bookings columns line.
      const bookingsLine = parsed.columns.get("bookings");
      if (bookingsLine) {
        parsed.columns.set("bookings", bookingsLine.replace(" | event_id TEXT", ""));
      }
      // 043 appends section_id to the tables columns line; 046
      // appends straight the same way.
      const tablesLine = parsed.columns.get("tables");
      if (tablesLine) {
        parsed.columns.set(
          "tables",
          tablesLine.replace(" | section_id TEXT", "").replace(" | straight INTEGER", ""),
        );
      }
      return JSON.stringify([...parsed.objects.entries(), ...parsed.columns.entries(), ...parsed.indexes.entries()]);
    };
    expect(await stripExtras(after)).toBe(await stripExtras(before));

    // All data intact.
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    expect((await getEvent(real.id))?.name).toBe("Real Dinner");
    const booking = row<{ seat_id: string }>(
      await (await getDb()).prepare(`SELECT seat_id FROM bookings WHERE guest_id = ?`).get(guest.id),
    );
    expect(booking?.seat_id).toBe(seat.id);
    // Scratch orphans gone, with tombstones (old links still answer
    // "deleted by the host"); the demo and real events untouched.
    expect(await getEvent(orphanById.id)).toBeUndefined();
    expect(await getEvent(orphanByName.id)).toBeUndefined();
    expect(
      row<{ event_id: string }>(
        await (await getDb()).prepare(`SELECT event_id FROM deleted_events WHERE event_id = ?`).get(orphanById.id),
      ),
    ).toBeTruthy();
    expect(
      row<{ id: string }>(
        await (await getDb()).prepare(`SELECT id FROM venues WHERE id = ?`).get("scratch-arabic-hall"),
      ),
    ).toBeUndefined();
    expect(
      row<{ id: string }>(await (await getDb()).prepare(`SELECT id FROM venues WHERE id = ?`).get("grand-hall")),
    ).toBeTruthy();
  });
});

describe("migrations: failure modes", () => {
  it("a broken migration stops the run, rolls back, and records nothing", async () => {
    const dir = tempMigrationsDir(["000-baseline.sql"]);
    fs.writeFileSync(path.join(dir, "900-broken.sql"), "CREATE TABLE broken (id TEXT;\n");
    const file = tempFile("broken");
    await switchDb(file);
    let caught: unknown;
    try {
      await applyMigrations(await openDb(), { migrationsDir: dir });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(MigrationError);
    expect((caught as MigrationError).version).toBe("900");
    expect((caught as Error).message).toMatch(/900/);
    // 000 applied, 900 not recorded, no half-created table, and the
    // database still serves reads.
    const applied = rows<{ version: string }>(
      await (await getDb()).prepare(`SELECT version FROM schema_migrations ORDER BY version`).all(),
    ).map((r) => r.version);
    expect(applied).toEqual(["000"]);
    expect(await (await getDb()).prepare(`SELECT COUNT(*) AS c FROM events`).get()).toBeTruthy();
    const objects = rows<{ name: string }>(
      await (await getDb()).prepare(`SELECT name FROM sqlite_master WHERE name = 'broken'`).all(),
    );
    expect(objects).toEqual([]);
  });

  it("a changed migration file stops the run with a checksum mismatch", async () => {
    const dir = tempMigrationsDir(["000-baseline.sql", "003-scratch-cleanup.sql"]);
    const file = tempFile("drift");
    await switchDb(file);
    await applyMigrations(await openDb(), { migrationsDir: dir });
    fs.appendFileSync(
      path.join(dir, "003-scratch-cleanup.sql"),
      "\n-- a comment added after shipping\n",
    );
    let caught: unknown;
    try {
      await applyMigrations(await openDb(), { migrationsDir: dir });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(MigrationError);
    expect((caught as MigrationError).version).toBe("003");
    expect((caught as Error).message).toMatch(/checksum mismatch/);
  });

  it("038 re-runs idempotently when account_id already exists (partial apply)", async () => {
    const dir000 = tempMigrationsDir(["000-baseline.sql"]);
    const file = tempFile("partial038");
    await switchDb(file);
    await applyMigrations(await openDb(), { migrationsDir: dir000 });
    // Simulate a run that added the column but died before recording 038.
    await (await getDb()).exec(`ALTER TABLE audit_log ADD COLUMN account_id TEXT`);
    const dir038 = tempMigrationsDir(["000-baseline.sql", "038-account-data-erasure.sql"]);
    const report = await applyMigrations(await openDb(), { migrationsDir: dir038 });
    expect(report.applied).toEqual(["038"]);
    const cols = await getTableColumns(await getDb(), "audit_log");
    expect(cols.filter((c) => c === "account_id")).toHaveLength(1);
    expect(await getTableColumns(await getDb(), "erasure_requests")).toContain("account_id");
  });
});

describe("migrations: Postgres path (pg-mem)", () => {
  it("fresh install applies 000 + 003, with the full v2.8 columns", async () => {
    await __setDbForTests(await createPgMemAdapter());
    const db = await getDb();
    const applied = rows<{ version: string }>(
      await db.prepare(`SELECT version FROM schema_migrations ORDER BY version`).all(),
    ).map((r) => r.version);
    expect(applied).toContain("000");
    expect(applied).toContain("001");
    expect(applied).toContain("003");
    // Spot-check the columns the old migrateColumns added: they must
    // exist on Postgres too (information_schema, not PRAGMA). 001
    // appends owner_account_id to events and adds the two account
    // tables — the ALTER … REFERENCES form must work on the pg path
    // too, not just SQLite.
    const expectedColumns: Record<string, string[]> = {
      ...BASELINE_TABLE_COLUMNS,
      // 013 appends door_mode to events; 014 appends
      // deadline_disposition (same list as POST_BASELINE_COLUMNS).
      events: [...BASELINE_TABLE_COLUMNS.events, "owner_account_id", "door_mode", "deadline_disposition", "event_type", "published_at", "cancelled_at", "hall_id", "hall_setup_version_id", "walkin_policy", "workspace_id", "door_credential_hash", "link_lifetime_grandfathered", "hall_sections", "studio_operation_key"],
      // 007 appends is_vip to guests; 020 appends is_sample.
      guests: [...BASELINE_TABLE_COLUMNS.guests, "is_vip", "is_sample", "is_walkin", "walkin_operation_id", "waitlist_at", "invite_sent_at", "link_opened_at", "link_last_opened_at", "link_open_count", "reminder_count", "section_id", "token_hash", "entry_code_hash", "token_version", "code_version", "pepper_id", "entry_code_prefix", "import_operation_key"],
      // 010 appends event_id to bookings.
      bookings: [...BASELINE_TABLE_COLUMNS.bookings, "event_id"],
      // 043 appends section_id to tables; 046 appends straight.
      tables: [...BASELINE_TABLE_COLUMNS.tables, "section_id", "straight"],
      // 013 appends method to checkin_events.
      checkin_events: [...BASELINE_TABLE_COLUMNS.checkin_events, "method"],
      // 038 appends account_id to audit_log + erasure_requests (9.10).
      audit_log: [...BASELINE_TABLE_COLUMNS.audit_log, "account_id"],
      erasure_requests: [
        "id", "account_id", "status", "preview_json", "requested_at",
        "cancelled_at", "resolved_at",
        // 039 appends review/execution trail (slice B).
        "reviewed_at", "reviewed_by_account_id", "review_reason",
        "executed_at", "executed_by_account_id", "execution_json",
      ],
      // 039 adds support break-glass grants (slice B).
      support_access_grants: [
        "id", "operator_account_id", "target_account_id", "event_id",
        "scope", "reason", "granted_at", "expires_at", "revoked_at",
        "revoked_by_account_id", "revoke_reason", "last_used_at", "use_count",
      ],
      host_accounts: ["id", "email", "password_hash", "reset_code_hash", "created_at", "is_operator", "display_name", "image_url", "email_verified", "email_verified_at", "email_verified_via", "updated_at", "erased_at"],
      host_sessions: [
        "id",
        "account_id",
        "token_hash",
        "csrf_hash",
        "expires_at",
        "created_at",
        "last_seen_at",
        "device_label",
        // 025 appends the operator step-up stamp (slice 4).
        "step_up_at",
        "step_up_method",
      ],
      // 017 adds organizer_profiles (1:1 with host_accounts).
      // 018 adds the O4 profile fields (contact split, show switch,
      // event defaults) to the same table.
      organizer_profiles: [
        "account_id",
        "display_name",
        "display_name_ar",
        "organization_name",
        "organization_name_ar",
        "logo",
        "colours_json",
        "contact",
        "created_at",
        "updated_at",
        "contact_whatsapp",
        "contact_email",
        "show_on_invitations",
        "default_venue_id",
        "default_meal_options_json",
        "default_meal_options_ar_json",
        "default_door_mode",
        "default_language",
      ],
      // 019 adds event_identity_overrides (1:1 with events — one
      // row per event that overrides any part of its identity).
      event_identity_overrides: [
        "event_id",
        "show_on_invitations",
        "display_name",
        "display_name_ar",
        "mark_mode",
        "created_at",
        "updated_at",
      ],
      // 021 adds ai_requests (Direction 3, stage 1 telemetry —
      // metadata only; the column list is the §6b allow-list).
      ai_requests: [
        "id",
        "stage",
        "scope_kind",
        "scope_hash",
        "event_id",
        "action",
        "refusal_code",
        "model",
        "prompt_version",
        "input_chars",
        "output_chars",
        "sources_count",
        "latency_ms",
        "created_at",
      ],
      // 022 adds ai_create_keys (event-creation idempotency —
      // account_id + idempotency_key PK, event_id stamped on
      // create, created_at).
      ai_create_keys: ["account_id", "idempotency_key", "event_id", "created_at"],
      // 023 adds event_passes + access_audit_log (access-control
      // slice 0 — entitlement rows + append-only money trail).
      event_passes: [
        "id", "account_id", "attached_event_id", "kind",
        "subscription_ref", "status", "guest_cap", "source",
        "source_ref", "price_minor", "currency", "granted_by",
        "note", "granted_at", "expires_at", "activated_at",
        "consumed_at",
      ],
      access_audit_log: [
        "id", "actor_account_id", "actor_kind", "action", "pass_id",
        "event_id", "target_account_id", "before_json", "after_json",
        "reason", "created_at",
      ],
      // 027 adds activation_requests + activation_codes (access
      // slice 6 — awaiting state + hashed one-time codes).
      activation_requests: [
        "id", "account_id", "event_id", "channel", "note", "status",
        "created_at", "updated_at",
      ],
      activation_codes: [
        "id", "code_hash", "account_id", "event_id", "request_id",
        "guest_cap", "channel", "price_minor", "currency", "status",
        "issued_by", "issued_at", "expires_at", "redeemed_at",
        "redeemed_pass_id",
      ],
      // 028 adds the my-halls asset (Wave 3 Slice 3): hall ->
      // setups -> append-only versions, photo by hash, tap keys.
      hall_photos: ["hash", "data_url", "created_at"],
      halls: [
        "id", "owner_account_id", "name", "name_ar", "city",
        "photo_hash", "defaults_json", "group_label", "archived",
        "created_at", "updated_at",
      ],
      hall_setups: ["id", "hall_id", "name", "is_default", "created_at"],
      hall_setup_versions: [
        "id", "setup_id", "version_no", "layout_json", "features_json",
        "theme_json", "capacity", "created_at",
      ],
      hall_event_keys: [
        "idempotency_key", "owner_account_id", "hall_id", "event_id",
        "created_at",
      ],
      // 029 adds event_client_labels (Wave 3 Slice 4).
      event_client_labels: [
        "event_id", "owner_account_id", "label", "updated_at",
      ],
      // 034 adds Better Auth staged tables (Track B slice 4).
      account_identities: [
        "id", "account_id", "provider", "provider_subject",
        "email_at_link", "email_verified_at_link", "access_token",
        "refresh_token", "id_token", "access_token_expires_at",
        "refresh_token_expires_at", "scope", "password_hash",
        "created_at", "updated_at", "last_used_at",
      ],
      auth_sessions: [
        "id", "account_id", "token", "expires_at", "ip_address",
        "user_agent", "created_at", "updated_at",
      ],
      auth_verifications: [
        "id", "identifier", "value", "expires_at", "created_at", "updated_at",
      ],
      auth_passkeys: [
        "id", "account_id", "credential_id", "public_key", "counter",
        "transports", "device_label", "created_at", "last_used_at",
      ],
    };
    for (const [table, expected] of Object.entries(expectedColumns)) {
      const cols = rows<{ column_name: string }>(
        await db
          .prepare(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? ORDER BY ordinal_position`,
          )
          .all(table),
      ).map((r) => r.column_name);
      expect(cols, `pg columns differ for ${table}`).toEqual(expected);
    }
    // The demo seed works on the migrated pg database.
    expect(await ensureDemoSeeded()).not.toBeNull();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
  });

  it("003's SQL deletes scratch orphans on Postgres too", async () => {
    await __setDbForTests(await createPgMemAdapter());
    const db = await getDb();
    await ensureVenues();
    await ensureDemoSeeded();
    const orphan = await createEvent({ name: "V25 Live Proof", date: "2027-06-25T19:00", venueId: "grand-hall" });
    await db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run(
      "2026-12-02T18:07:18.944Z",
      orphan.id,
    );
    // 003 is already recorded: drop its record and re-apply it alone
    // from a directory holding only 003, to exercise its SQL on pg.
    await db.exec(`DELETE FROM schema_migrations WHERE version = '003'`);
    const only003 = tempMigrationsDir(["003-scratch-cleanup.sql"]);
    const report = await applyMigrations(db, { migrationsDir: only003 });
    expect(report.applied).toEqual(["003"]);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM deleted_events WHERE event_id = ?`).get(orphan.id),
      ),
    ).toBeTruthy();
  });

  it("the runner only looks at numbered files, in order", async () => {
    const dir = tempMigrationsDir(["000-baseline.sql", "003-scratch-cleanup.sql"]);
    expect(listMigrationFiles(dir).map((f) => f.version)).toEqual(["000", "003"]);
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("000");
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("003");
    // 001 is host accounts (Phase 3) — shipped in this round.
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("001");
    // 005 is the v2.11 live-proof orphan cleanup — one exact id.
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("005");
    // 007 is the guest VIP flag (Worker C) — a real column, not a cleanup.
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("007");
    // 008 is the W4D deputy re-probe orphan cleanup — one exact id.
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("008");
    // 009 is the Wave 3 coordinator's live-proof orphan cleanup — one exact id.
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("009");
    // 010 is the Wave 5 cross-event FK constraints migration (Worker C).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("010");
    // 017 is the organizer-profiles table (Phase 4, Direction 1+2, step O1).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("017");
    // 018 adds the O4 profile fields (Phase 4, step O4).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("018");
    // 021 adds the ai_requests telemetry table (Direction 3, stage 1).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("021");
    // 022 adds the ai_create_keys idempotency table (event creation).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("022");
    // 023 adds event_passes + access_audit_log (access-control slice 0).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("023");
    // 024 adds cancelled_at (access slice 3); 025 operator step-up
    // (slice 4); 026 is the W2-04 orphan DF-88 cleanup (renumbered
    // from 024 at merge); 027 activation codes (slice 6).
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("024");
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("025");
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("026");
    expect(listMigrationFiles(MIGRATIONS_DIR).map((f) => f.version)).toContain("027");
  });
});

describe("migrations: 005 orphan v211 live proof", () => {
  // One orphaned scratch event from the v2.11 live-auth verification
  // (round 1 claim used the wrong body field, so the event was never
  // owned and its host secret was lost — unrecoverable via the API).
  // 005 deletes it by exact id, tombstone-first, demo untouched.
  const ORPHAN_ID = "15f84e25-74a2-45b8-a4f9-9f12524316ff";

  it("005 deletes the orphan by exact id and tombstones it (Postgres / pg-mem)", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    await ensureDemoSeeded();
    const orphan = await createEvent({ id: ORPHAN_ID, name: "V211 Live Proof 1796305765034", date: "2027-06-25T19:00", venueId: "grand-hall" });
    // 005 is already recorded: drop its record and re-apply it alone
    // from a directory holding only 005, to exercise its SQL on pg.
    await db.exec(`DELETE FROM schema_migrations WHERE version = '005'`);
    const only005 = tempMigrationsDir(["005-orphan-v211-live-proof.sql"]);
    const report = await applyMigrations(db, { migrationsDir: only005 });
    expect(report.applied).toEqual(["005"]);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM deleted_events WHERE event_id = ?`).get(orphan.id),
      ),
    ).toBeTruthy();
  });

  it("005 deletes the orphan by exact id and tombstones it (SQLite)", async () => {
    const file = tempFile("005-sqlite");
    await switchDb(file);
    await migrateDatabase();
    await ensureVenues();
    await ensureDemoSeeded();
    const orphan = await createEvent({ id: ORPHAN_ID, name: "V211 Live Proof 1796305765034", date: "2027-06-25T19:00", venueId: "grand-hall" });
    await (await getDb()).exec(`DELETE FROM schema_migrations WHERE version = '005'`);
    const only005 = tempMigrationsDir(["005-orphan-v211-live-proof.sql"]);
    const report = await applyMigrations(await openDb(), { migrationsDir: only005 });
    expect(report.applied).toEqual(["005"]);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    const db = await getDb();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM deleted_events WHERE event_id = ?`).get(orphan.id),
      ),
    ).toBeTruthy();
  });
});

describe("migrations: 008 orphan w4d deputy reprobe", () => {
  // One orphaned scratch event from Worker D's deputy re-probe
  // (the claim step failed — deputy named before claiming — so the
  // event was never owned and its host secret was lost, same shape
  // as the v2.11 round-1 orphan). 008 deletes it by exact id,
  // tombstone-first, demo untouched.
  const ORPHAN_ID = "11d815be-cf8a-4ab5-89a8-b87a47168cac";

  it("008 deletes the orphan by exact id and tombstones it (Postgres / pg-mem)", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    await ensureDemoSeeded();
    const orphan = await createEvent({ id: ORPHAN_ID, name: "W4D Deputy Re-probe", date: "2027-03-12T19:00", venueId: "grand-hall" });
    // 008 is already recorded: drop its record and re-apply it alone
    // from a directory holding only 008, to exercise its SQL on pg.
    await db.exec(`DELETE FROM schema_migrations WHERE version = '008'`);
    const only008 = tempMigrationsDir(["008-orphan-w4d-deputy-reprobe.sql"]);
    const report = await applyMigrations(db, { migrationsDir: only008 });
    expect(report.applied).toEqual(["008"]);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM deleted_events WHERE event_id = ?`).get(orphan.id),
      ),
    ).toBeTruthy();
  });

  it("008 deletes the orphan by exact id and tombstones it (SQLite)", async () => {
    const file = tempFile("008-sqlite");
    await switchDb(file);
    await migrateDatabase();
    await ensureVenues();
    await ensureDemoSeeded();
    const orphan = await createEvent({ id: ORPHAN_ID, name: "W4D Deputy Re-probe", date: "2027-03-12T19:00", venueId: "grand-hall" });
    await (await getDb()).exec(`DELETE FROM schema_migrations WHERE version = '008'`);
    const only008 = tempMigrationsDir(["008-orphan-w4d-deputy-reprobe.sql"]);
    const report = await applyMigrations(await openDb(), { migrationsDir: only008 });
    expect(report.applied).toEqual(["008"]);
    expect(await getEvent(orphan.id)).toBeUndefined();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    const db = await getDb();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM deleted_events WHERE event_id = ?`).get(orphan.id),
      ),
    ).toBeTruthy();
  });
});

describe("migrations: 004 rate-limit window_start BIGINT", () => {
  // 002 created rate_limit_counters with window_start INTEGER, but the
  // counter stores epoch MILLISECONDS (~1.8e12, far past the 32-bit
  // ceiling). SQLite (64-bit ints) and pg-mem (no range enforcement)
  // accept it, so every test passed — but real Postgres rejects the
  // upsert with "value out of range", and the fail-closed limiter
  // turned every live booking/check-in/auth request into a 429.
  // 004 rebuilds the table with BIGINT. These tests pin the type on
  // both stores, which is the assertion that would have caught it.
  async function windowStartType(db: DbAdapter): Promise<string> {
    if (db.kind === "sqlite") {
      const cols = rows<{ name: string; type: string }>(
        await db.prepare(`PRAGMA table_info(rate_limit_counters)`).all(),
      );
      return cols.find((c) => c.name === "window_start")?.type ?? "";
    }
    const r = row<{ data_type: string }>(
      await db
        .prepare(
          `SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rate_limit_counters' AND column_name = 'window_start'`,
        )
        .get(),
    );
    return r?.data_type ?? "";
  }

  function add004(dir: string): void {
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "004-rate-limit-window-bigint.sql"),
      path.join(dir, "004-rate-limit-window-bigint.sql"),
    );
  }

  it("002 creates INTEGER, 004 widens to BIGINT and preserves rows (SQLite)", async () => {
    const dir = tempMigrationsDir(["000-baseline.sql", "002-rate-limit-counters.sql"]);
    const file = tempFile("004-sqlite");
    await switchDb(file);
    await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(await windowStartType(await getDb())).toBe("INTEGER");
    // A real ms window_start, as checkRateLimit stores it.
    expect((await checkRateLimit("test:004", 100, 60_000)).allowed).toBe(true);
    const before = row<{ window_start: number; count: number }>(
      await (await getDb()).prepare(`SELECT window_start, count FROM rate_limit_counters WHERE key = ?`).get("test:004"),
    );
    expect(before?.window_start).toBeGreaterThan(2 ** 31);
    add004(dir);
    const report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["004"]);
    expect(await windowStartType(await getDb())).toBe("BIGINT");
    const after = row<{ window_start: number; count: number }>(
      await (await getDb()).prepare(`SELECT window_start, count FROM rate_limit_counters WHERE key = ?`).get("test:004"),
    );
    expect(after).toEqual(before);
    expect((await checkRateLimit("test:004", 100, 60_000)).allowed).toBe(true);
  });

  it("004 leaves a working BIGINT counter table on Postgres (pg-mem)", async () => {
    // 004 is single-run by design: its rebuild renames the table,
    // and the renamed table keeps the _new table's PK name, so a
    // literal second run would collide on that constraint name. The
    // runner guards this with the version record + one transaction
    // per migration, so a second run cannot happen in production.
    // This test proves the end state on the pg dialect: 004 is
    // recorded, and the upsert stores real ms windows (the exact
    // production failure mode — INTEGER overflowed on Neon). The
    // 002→004 transition itself is pinned on SQLite (above); 004's
    // pg-dialect validity is proven by every pg test's eager full
    // migration succeeding.
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '004'`).get(),
    );
    expect(recorded?.n).toBe(1);
    expect((await checkRateLimit("test:004-pg", 2, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("test:004-pg", 2, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("test:004-pg", 2, 60_000)).allowed).toBe(false);
    const saved = row<{ window_start: number; count: number }>(
      await db.prepare(`SELECT window_start, count FROM rate_limit_counters WHERE key = ?`).get("test:004-pg"),
    );
    expect(saved?.count).toBe(3);
    expect(saved?.window_start).toBeGreaterThan(2_147_483_647);
  });

  it("a fresh full migration leaves window_start BIGINT", async () => {
    const file = tempFile("004-fresh");
    await switchDb(file);
    await migrateDatabase();
    expect(await windowStartType(await getDb())).toBe("BIGINT");
  });
});

describe("migrations: 001 host accounts", () => {
  it("fresh install creates the account tables and the owner column, and records 001", async () => {
    const file = tempFile("001-fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("001");
    const db = await getDb();
    const tables = rows<{ name: string }>(
      await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'host_%'`).all(),
    ).map((r) => r.name);
    expect(tables).toEqual(expect.arrayContaining(["host_accounts", "host_sessions"]));
    // 023 appends is_operator (access-control slice 0; DB-set only).
    expect(await getTableColumns(db, "host_accounts")).toEqual([
      "id",
      "email",
      "password_hash",
      "reset_code_hash",
      "created_at",
      "is_operator",
      // 034 appends Better Auth profile/verification columns.
      "display_name",
      "image_url",
      "email_verified",
      "email_verified_at",
      "email_verified_via",
      "updated_at",
      // 039 appends erased_at (erasure tombstone, slice B).
      "erased_at",
    ]);
    expect(await getTableColumns(db, "host_sessions")).toEqual([
      "id",
      "account_id",
      "token_hash",
      "csrf_hash",
      "expires_at",
      "created_at",
      "last_seen_at",
      "device_label",
      // 025 appends the operator step-up stamp (slice 4).
      "step_up_at",
      "step_up_method",
    ]);
    expect((await getTableColumns(db, "events")).includes("owner_account_id")).toBe(true);
    // A fresh event is unowned (NULL = secret-link owned, never public).
    await ensureVenues();
    const event = await createEvent({ name: "Unowned", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(event.ownerAccountId).toBeNull();
  });

  it("upgrade: a pre-001 event keeps its secret + recovery and can be claimed after", async () => {
    // Build a 000-only database (as a pre-Phase-3 database holds),
    // create an event with its secret + recovery code, then migrate
    // with the real directory: nothing about the event may change
    // except the new NULL owner column.
    const only000 = tempMigrationsDir(["000-baseline.sql"]);
    const file = tempFile("001-upgrade");
    await switchDb(file);
    await applyMigrations(await openDb(), { migrationsDir: only000 });
    await ensureVenues();
    const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
      name: "Legacy Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    await closeDb();

    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("001");
    expect((await getEvent(event.id))?.ownerAccountId).toBeNull();
    expect(await verifyHostSecret(event.id, hostSecret)).toBe(true);
    expect(await verifyRecoveryCode(event.id, recoveryCode)).toBe(true);
    // And the claim works on the upgraded database.
    const { createAccount } = await import("@/lib/host-accounts");
    const { account } = await createAccount("legacy-host@example.com", "correct-horse-battery");
    const { claimEvent } = await import("@/lib/host-accounts");
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    expect((await getEvent(event.id))?.ownerAccountId).toBe(account.id);
    // Claiming retired nothing: the secret and the code still work.
    expect(await verifyHostSecret(event.id, hostSecret)).toBe(true);
    expect(await verifyRecoveryCode(event.id, recoveryCode)).toBe(true);
  });

  it("001 applies on Postgres (pg-mem): ALTER … REFERENCES works on the pg path too", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '001'`).get(),
    );
    expect(recorded?.n).toBe(1);
    const owner = row<{ column_name: string }>(
      await db
        .prepare(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'events' AND column_name = 'owner_account_id'`,
        )
        .get(),
    );
    expect(owner?.column_name).toBe("owner_account_id");
  });
});
