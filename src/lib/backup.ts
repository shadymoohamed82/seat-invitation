/**
 * Backup + restore — a FREE, working procedure (v2.7, hardened Wave 5).
 *
 * Neon Free instant restore reaches back up to 6 hours (1 GB of
 * change history) + 1 manual snapshot — provider PITR we have NOT
 * drilled, so the product does not assume it (docs/backup-drill.md
 * PITR gap; this header previously claimed free tier had no PITR).
 * The procedure is a LOGICAL backup: every table dumped to one JSON
 * file (rows + a row count + a SHA-256 checksum), restorable into a
 * scratch database with `npm run db:restore`, verified by comparing
 * row counts and checksums table by table.
 *
 * Design (recorded tradeoff):
 * - Logical JSON, not pg_dump: one format for both stores (SQLite
 *   local dev + Postgres live), no native tool needed, human-readable,
 *   and the restore path is the same code the tests exercise.
 * - Cost: a full dump is one read per table; at this product's size
 *   (one dinner ≈ hundreds of rows) it is seconds. It is NOT a
 *   hot-backup story for millions of rows — if the product ever
 *   grows there, the answer is a Neon paid plan with PITR, which is
 *   a decision for Shady, not a silent assumption.
 * - What it does NOT do: point-in-time recovery, or backing up the
 *   uploaded venue photos separately — photos live IN the database
 *   (data URLs on the venue row), so they ride along in the dump.
 * - Cadence: run `npm run db:backup` before any migration and on a
 *   schedule the operator chooses (the Vercel Cron that resets the
 *   demo is the wrong place — a backup cron would need a storage
 *   target; until host accounts exist, backups are an operator
 *   action, run from a machine that can reach the database).
 * - Secrets: the dump contains hashes (host secret, recovery code,
 *   door PIN, deputy secret, and the door credential hash on the
 *   events row, migration 036) — never raw secrets. A pre-036
 *   backup restores with no door credential (fail-closed until
 *   the host creates a fresh door link). Treat a backup
 *   file like a database copy: do not post it anywhere.
 *
 * BACKUP POLICY (Wave 5, P1-5 — full inventory, 2026-12-03):
 * Every table the migrations create, and what happens to it:
 *
 *   BACKED UP (49 tables, BACKUP_TABLES, parents first so a restore
 *   inserts in FK order and deletes in reverse):
 *   - venues, events, tables, guests, seats, bookings,
 *     checkin_events, keep_apart, seating_rules, guest_link_resends,
 *     seat_hold_requests, deleted_events,
 *     deleted_event_invites, deleted_guests, audit_log — the product
 *     data + tombstones + audit trail, exactly as before.
 *   - event_identity_overrides (migration 019) — the per-event
 *     identity overrides. It references events, so it restores
 *     after it; a backup without it loses this event's custom
 *     host line / name / mark, not the event itself.
 *   - host_accounts, host_sessions (migration 001) — the account
 *     and its sessions. Only SHA-256 hashes of the session token
 *     and CSRF token are stored, never raw tokens — but a hash IS
 *     the credential for verifySessionToken, so a backup file is
 *     exactly as sensitive as the database itself.
 *   - organizer_profiles (migration 017) — the organizer's
 *     identity. It references host_accounts, so it restores after
 *     it; a backup without it loses the host's brand, not their
 *     events.
 *   - ai_requests (migration 021) — Direction 3, stage 1
 *     telemetry: metadata only (scope hash, action, refusal code,
 *     model, prompt version, char counts, latency) — no draft text,
 *     no prompt text, no PII. No FK, so it restores anywhere in
 *     the order; a backup without it loses the AI usage history,
 *     not any event data.
 *   - ai_create_keys (migration 022) — event-creation idempotency
 *     keys (account + key → event id). No FK, so it restores
 *     anywhere in the order; a backup without it loses the
 *     double-create guard — a replayed confirm after a restore
 *     would create a second event.
 *   - event_passes + access_audit_log (migration 023,
 *     access-control slice 0) — the entitlement rows and the
 *     append-only money trail. event_passes references
 *     host_accounts + events, so it restores after both; a
 *     backup without it loses who paid for which night.
 *     access_audit_log has no FK and restores anywhere.
 *   - rate_limit_counters (migrations 002+004) — the shared
 *     rate-limit windows. Restoring an old counter can briefly
 *     keep a key limited, but only until its window rolls over
 *     (the next check sees window_start in the past and resets
 *     the count to 1), so a stale counter is harmless.
 *   - workspaces + workspace_members/invites/audit_log (035),
 *     hall_photos/halls/hall_setups/hall_setup_versions/
 *     hall_event_keys (028), event_client_labels (029),
 *     event_wedding_film (030), event_catering_freeze +
 *     event_print_runs (031), event_templates (015),
 *     account_identities/auth_sessions/auth_verifications/
 *     auth_passkeys (034), activation_requests/codes (027),
 *     erasure_requests (038), support_access_grants (039) —
 *     added since the Wave 5 inventory; each carries its reason
 *     inline at BACKUP_TABLES below. The count is pinned by
 *     tests/ready-c-route-isolation.test.ts (header == list ==
 *     live schema minus schema_migrations), so it cannot drift
 *     silently again.
 *   - rate_limit_hits — DROPPED by migration 006 (S-11): the table
 *     was dead since v2.8 (nothing read it) and is no longer
 *     backed up. Old backup files keep restoring (unknown tables
 *     in a backup file are ignored by the restore below).
 *
 *   DELIBERATELY EXCLUDED:
 *   - schema_migrations — REGENERATED. The restore target is
 *     migrated to the CURRENT code first (restoreDatabase runs
 *     migrateDatabase before touching rows), so the version records
 *     must describe the target's code, not the backup's age.
 *     Restoring old version records could mark a migration applied
 *     that the target code never ran, or hide a pending one.
 *   - rate_limit_counters_new — TRANSIENT. It exists only inside
 *     migration 004 (the INTEGER -> BIGINT rebuild) and is renamed
 *     away by the same migration; it never persists on any database.
 *
 *   SESSION-RESTORE IMPACT (read this before restoring anywhere
 *   except a disaster recovery): restored sessions are VALID.
 *   A backup is a point-in-time copy of the database, and a
 *   restored host_sessions row verifies exactly like the original
 *   until its expires_at — verifySessionToken accepts the same raw
 *   token after a restore (proved by tests/backup-wave5.test.ts).
 *   Two consequences follow: (1) restoring into a SCRATCH or test
 *   database also restores working sessions there — revoke them
 *   (revokeAllSessions) or use a throwaway account if the scratch
 *   copy will be shared; (2) restoring an OLD backup re-activates
 *   sessions that were revoked AFTER the backup was taken (a
 *   revocation is a deleted row, and the old backup still has it).
 *   That is the correct disaster-recovery semantic — a restore
 *   rewinds the whole database, sessions included — but it is a
 *   reason to treat backup files like database copies, never to
 *   hand them out.
 *
 * CONSISTENCY (Wave 5, P1-6): dumpDatabase runs inside ONE
 * transaction, so the dump is a single moment, not 49 moments:
 * - SQLite: withTransaction takes BEGIN IMMEDIATE, which holds the
 *   write lock for the whole dump — writers queue behind it and the
 *   reads see one snapshot. The dump briefly blocks writers (at
 *   this size, milliseconds); that is the price of consistency.
 * - Postgres: the transaction is raised to REPEATABLE READ
 *   (SET TRANSACTION ..., first statement in the transaction), so
 *   concurrent writers on other connections cannot tear the dump
 *   even though they keep running. Plain BEGIN (READ COMMITTED)
 *   would NOT be enough: each SELECT would take a fresh snapshot.
 * - pg-mem (tests only) cannot parse SET TRANSACTION — the attempt
 *   is skipped there and only there (its error is a parse failure,
 *   which real Postgres never produces for this statement). pg-mem
 *   is a single in-memory database with no concurrent writers, so
 *   a dump there is trivially consistent without it.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { getDb, rows, withTransaction } from "./db";
import { migrateDatabase } from "./migrations";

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
] as const;

export interface BackupFile {
  /** "seat-invitation-backup" — the restore refuses anything else. */
  kind: string;
  version: 1;
  createdAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  counts: Record<string, number>;
  /** SHA-256 over the canonical JSON of `tables`. */
  checksum: string;
}

function canonical(value: unknown): string {
  return JSON.stringify(value);
}

/**
 * Dump every table as ONE consistent snapshot (P1-6). Never call
 * this inside another withTransaction — nested transactions are
 * refused by the data layer, and a dump must own its transaction
 * to own its snapshot.
 */
export async function dumpDatabase(): Promise<BackupFile> {
  return withTransaction(async () => {
    const db = await getDb();
    if (db.kind === "pg") {
      // REPEATABLE READ, first statement of the transaction: every
      // SELECT below reads the same snapshot even while concurrent
      // writers commit on other connections. pg-mem (tests) cannot
      // parse this — its parse failure is skipped and only that
      // (real Postgres always accepts it; any other error throws).
      try {
        await db.exec("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      } catch (err) {
        if (/failed to parse/i.test(err instanceof Error ? err.message : String(err))) {
          // Emulated store (pg-mem): no concurrent writers exist
          // there, so the dump is consistent without it.
        } else {
          throw err;
        }
      }
    }
    // SQLite needs nothing extra: BEGIN IMMEDIATE (taken by
    // withTransaction) already serialises writers and snapshots reads.
    const tables: Record<string, Record<string, unknown>[]> = {};
    const counts: Record<string, number> = {};
    for (const table of BACKUP_TABLES) {
      const found = rows<Record<string, unknown>>(
        await db.prepare(`SELECT * FROM ${table}`).all(),
      );
      // Sort by the first column for a stable checksum. Keys are
      // precomputed once (decorate-sort): a comparator recomputing
      // Object.values per comparison is O(n log n) allocations and
      // dominates dump/verify time at thousands of rows.
      const keyed = found.map((r) => ({ k: String(Object.values(r)[0] ?? ""), r }));
      keyed.sort((a, b) => a.k.localeCompare(b.k));
      found.length = 0;
      found.push(...keyed.map((x) => x.r));
      tables[table] = found;
      counts[table] = found.length;
    }
    const checksum = crypto.createHash("sha256").update(canonical(tables), "utf8").digest("hex");
    return { kind: "seat-invitation-backup", version: 1, createdAt: new Date().toISOString(), tables, counts, checksum };
  });
}

export { assessBackupFreshness, writeBackup, type BackupFreshness } from "./backup-io";

export function readBackup(path: string): BackupFile {
  const parsed = JSON.parse(fs.readFileSync(path, "utf8")) as BackupFile;
  if (parsed.kind !== "seat-invitation-backup" || parsed.version !== 1) {
    throw new Error("That file is not a seat-invitation backup (kind/version mismatch).");
  }
  if (!parsed.tables || typeof parsed.tables !== "object" || !parsed.counts) {
    throw new Error("Backup file is missing its tables/counts blocks. Refusing to restore.");
  }
  if (!Number.isFinite(Date.parse(parsed.createdAt))) {
    throw new Error("Backup createdAt is not a valid timestamp. Refusing to restore.");
  }
  const checksum = crypto.createHash("sha256").update(canonical(parsed.tables), "utf8").digest("hex");
  if (checksum !== parsed.checksum) {
    throw new Error("Backup checksum mismatch — the file is corrupt or was edited. Refusing to restore.");
  }
  // counts sit OUTSIDE the checksum (it covers tables only), so a
  // counts block that disagrees with the tables must refuse here —
  // otherwise db:backup-check / an operator reads a lying RPO file
  // as complete. Tables absent from counts are old-format files.
  for (const [table, n] of Object.entries(parsed.counts)) {
    const actual = parsed.tables[table]?.length;
    if (actual !== undefined && actual !== n) {
      throw new Error(
        `Backup counts mismatch for ${table}: counts say ${n}, tables hold ${actual}. Refusing to restore.`,
      );
    }
  }
  return parsed;
}

export interface RestoreReport {
  restored: Record<string, number>;
  verified: boolean;
  mismatches: string[];
  /**
   * Non-fatal adjustments made during the restore (see below):
   * an event whose owner account is not in the backup file has its
   * owner cleared instead of failing the restore.
   */
  notes: string[];
}

/**
 * Restore a backup into the CURRENT database (the caller points
 * DATABASE_PATH / DATABASE_URL at the scratch target first).
 * Deletes existing rows table by table (children first), inserts
 * the backup rows, then verifies counts + checksums. Refuses to
 * run when the target already holds events, unless `force` is set —
 * restoring over live data by accident is the failure this guards.
 *
 * OLD BACKUP FILES (written before a table was added, e.g. the
 * pre-010 files without host_accounts / host_sessions /
 * rate_limit_counters, or bookings rows without event_id): they
 * still restore. Tables missing from the file restore as empty,
 * and the verification projects the restored rows down to the
 * file's own columns before comparing — a row that gained a column
 * since the backup (bookings.event_id) compares equal when the
 * file's columns match. Tables present in the file but no longer
 * backed up (rate_limit_hits, dropped by migration 006) are
 * ignored. One reference needs a degradation, not an ignore: an
 * event whose owner_account_id names an account the file does not
 * contain (a 16-table file holding a claimed event) has its owner
 * cleared on restore, with a note in the report — the event falls
 * back to secret-link ownership and the host re-claims it. A file's
 * own checksum is still verified by readBackup, so an edited old
 * file is still refused.
 */
export async function restoreDatabase(file: BackupFile, opts?: { force?: boolean }): Promise<RestoreReport> {
  // A restore target is a scratch database: it may be a fresh empty
  // file, so migrate it first. This is an explicit operator path,
  // not the request path — getDb() fails fast on an unmigrated
  // database. On an already-migrated target this is a no-op.
  await migrateDatabase();
  const db = await getDb();
  if (!opts?.force) {
    const existing = rows<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM events`).all(),
    )[0]?.n ?? 0;
    if (existing > 0) {
      throw new Error(
        "Refusing to restore into a database that already holds events — point DATABASE_PATH at an empty scratch database, or pass force to overwrite it.",
      );
    }
  }
  const notes: string[] = [];
  const restoredCounts: Record<string, number> = {};
  await withTransaction(async (tx) => {
    for (const table of [...BACKUP_TABLES].reverse()) {
      await tx.prepare(`DELETE FROM ${table}`).run();
    }
    // OLD-FILE DEGRADATION: a backup written before host_accounts
    // joined BACKUP_TABLES (16-table files) can hold events whose
    // owner_account_id points at an account the file does not
    // contain. The FK would refuse the whole restore for that. The
    // event's secret link and recovery code ARE in the file, so the
    // host loses nothing that matters: clear the owner (the event
    // falls back to secret-link ownership) and note it, instead of
    // failing. The host re-claims with the secret link afterwards.
    // This is the only cross-table reference into a table old files
    // can lack; every other FK target is in every backup format.
    const accountIds = new Set(
      (file.tables.host_accounts ?? []).map((r) => r.id as string),
    );
    let clearedOwners = 0;
    let skippedAuthRows = 0;
    // 034 degradation, same shape: auth identity/session/passkey
    // rows whose account the file does not contain cannot restore
    // (FK) and must not fail the whole restore — skip + note. The
    // host re-links after re-claiming; no event data is lost.
    const AUTH_ACCOUNT_TABLES = new Set([
      "account_identities",
      "auth_sessions",
      "auth_passkeys",
    ]);
    for (const table of BACKUP_TABLES) {
      const found = file.tables[table] ?? [];
      restoredCounts[table] = 0;
      // Prepared rows first (degradations applied), then batched
      // multi-row INSERTs: one statement per row made restore time
      // linear in round-trips — the RTO cost at thousands of guests
      // on Postgres. Batches group CONSECUTIVE rows sharing a column
      // signature (old files can mix shapes) and cap bound params
      // at 900, under both SQLite's and Postgres' limits.
      const prepared: { cols: string[]; values: unknown[] }[] = [];
      for (const r of found) {
        if (
          AUTH_ACCOUNT_TABLES.has(table) &&
          r.account_id != null &&
          !accountIds.has(r.account_id as string)
        ) {
          skippedAuthRows++;
          continue;
        }
        const cols = Object.keys(r);
        if (cols.length === 0) continue;
        // Column names come from the backup file: allow only plain
        // identifiers, so a corrupt file can never inject SQL here
        // (the checksum check above already refuses edited files).
        for (const c of cols) {
          if (!/^[a-z_][a-z0-9_]*$/.test(c)) {
            throw new Error(`Backup column name refused: ${c}`);
          }
        }
        const values = cols.map((c) => r[c] as unknown);
        if (
          table === "events" &&
          r.owner_account_id != null &&
          !accountIds.has(r.owner_account_id as string)
        ) {
          values[cols.indexOf("owner_account_id")] = null;
          clearedOwners++;
        }
        prepared.push({ cols, values });
      }
      let i = 0;
      while (i < prepared.length) {
        const cols = prepared[i].cols;
        const sig = cols.join(",");
        const maxRows = Math.max(1, Math.floor(900 / cols.length));
        const batch: unknown[] = [];
        let n = 0;
        while (i < prepared.length && n < maxRows && prepared[i].cols.join(",") === sig) {
          batch.push(...prepared[i].values);
          i++; n++;
        }
        const tuple = `(${cols.map(() => "?").join(", ")})`;
        await tx.prepare(
          `INSERT INTO ${table} (${cols.join(", ")}) VALUES ${Array(n).fill(tuple).join(", ")}`,
        ).run(...batch);
        restoredCounts[table] += n;
      }
    }
    // Tables in the file that this build no longer backs up (e.g.
    // rate_limit_hits, dropped by migration 006) are ignored, never
    // recreated — but say so in the report instead of letting those
    // rows vanish silently. `restored` counts only rows actually
    // inserted, so an ignored table is absent from it by design.
    for (const [table, rowsInFile] of Object.entries(file.tables)) {
      if (!(BACKUP_TABLES as readonly string[]).includes(table)) {
        notes.push(
          `${rowsInFile.length} row(s) in table "${table}" were ignored — this build no longer has that table.`,
        );
      }
    }
    if (skippedAuthRows > 0) {
      notes.push(
        `${skippedAuthRows} sign-in identity/session row(s) belonged to accounts not in this backup file and were skipped — hosts re-link after re-claiming.`,
      );
    }
    if (clearedOwners > 0) {
      notes.push(
        `${clearedOwners} event(s) had an owner account that is not in this backup file; their owner was cleared (secret-link ownership kept — re-claim from the dashboard).`,
      );
    }
  });
  // Verify: re-dump the target and compare against the file.
  // Tables the file does not know (added since the backup was
  // taken) must be empty after the restore; tables it knows compare
  // by count AND by content, projected to the file's own columns
  // (so a column added since the backup does not fail the check).
  // The old-file owner clearing above is mirrored here: an event
  // whose owner is absent from the file is expected to come back
  // with owner_account_id NULL.
  const after = await dumpDatabase();
  const mismatches: string[] = [];
  const fileAccountIds = new Set(
    (file.tables.host_accounts ?? []).map((r) => r.id as string),
  );
  const expectRow = (table: string, row: Record<string, unknown>): Record<string, unknown> => {
    if (
      table === "events" &&
      row.owner_account_id != null &&
      !fileAccountIds.has(row.owner_account_id as string)
    ) {
      return { ...row, owner_account_id: null };
    }
    return row;
  };
  for (const table of BACKUP_TABLES) {
    const rawFileRows = file.tables[table];
    const fileRows =
      rawFileRows &&
      (table === "account_identities" || table === "auth_sessions" || table === "auth_passkeys")
        ? rawFileRows.filter(
            (r) => r.account_id == null || fileAccountIds.has(r.account_id as string),
          )
        : rawFileRows;
    const afterRows = after.tables[table] ?? [];
    if (fileRows === undefined) {
      if (afterRows.length !== 0) {
        mismatches.push(`${table}: backup predates this table, expected 0 rows, got ${afterRows.length}`);
      }
      continue;
    }
    if (afterRows.length !== fileRows.length) {
      mismatches.push(`${table}: expected ${fileRows.length} rows, got ${afterRows.length}`);
      continue;
    }
    const fileCols = fileRows.length > 0 ? Object.keys(fileRows[0]) : [];
    // Cross-store restore normalisation (DB slice C): a SQLite
    // dump carries BOOLEAN columns (034) as 0/1 and REAL as float8;
    // Postgres returns true/false and float4 (33.333333 comes back
    // 33.333332). Comparing raw values reported a good cross-store
    // restore as "row content differs". Normalise both sides:
    // booleans to 0/1, non-integer numbers to 7 significant digits
    // (float4 precision) — integers and text still compare exact.
    const normalise = (v: unknown): unknown => {
      if (typeof v === "boolean") return v ? 1 : 0;
      if (typeof v === "number" && !Number.isInteger(v)) return Number(v.toPrecision(7));
      return v ?? null;
    };
    const project = (row: Record<string, unknown>): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const c of fileCols) out[c] = normalise(row[c]);
      return out;
    };
    // Decorate-sort: project + canonicalise each row ONCE. The old
    // comparator re-projected and re-stringified both rows on every
    // comparison — O(n log n) stringify work that dominated
    // restore+verify time at scale (measured in the drill).
    const keyed = (list: Record<string, unknown>[]) =>
      list
        .map((r) => { const row = project(r); return { k: canonical(row), row }; })
        .sort((a, b) => a.k.localeCompare(b.k))
        .map((x) => x.row);
    const expected = keyed(fileRows.map((r) => expectRow(table, r)));
    const actual = keyed(afterRows);
    if (canonical(actual) !== canonical(expected)) {
      mismatches.push(`${table}: row content differs after restore`);
    }
  }
  return { restored: restoredCounts, verified: mismatches.length === 0, mismatches, notes };
}
