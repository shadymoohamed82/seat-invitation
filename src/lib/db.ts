/**
 * Data layer — TWO stores behind ONE synchronous repository interface.
 *
 * - Local dev (no DATABASE_URL): Node's built-in `node:sqlite`
 *   (`DatabaseSync`), exactly as before — a local file, WAL mode.
 * - Production (DATABASE_URL set): Postgres via the raw `pg` Pool,
 *   reached through the synchronous bridge in ./pg-bridge.ts
 *   (worker_threads + Atomics.wait). See that file for why a bridge
 *   exists at all and what it costs.
 *
 * STACK NOTE (read before changing this file):
 * The preferred stack was Next.js + Prisma + SQLite. Prisma could not be
 * used in this environment: its `@prisma/engines` postinstall downloads
 * native engine binaries, and that download is reset by the egress proxy
 * (ECONNRESET on every attempt, while curl to the same host works). The
 * engine package also failed an execution-risk check, so it must not be
 * run, imported, or pointed at. The production store is therefore raw
 * `pg` — no ORM, no native downloads — and the SQLite path stays for
 * local dev and tests.
 *
 * THE INTERFACE (what the ~80 call sites use — do not change it):
 * `getDb()` returns an adapter with `.prepare(sql)` returning
 * `{ run(...params) -> { changes }, get(...params) -> row|undefined,
 * all(...params) -> rows[] }`, plus `.exec(sql)`. All SQL in the
 * codebase is written once, in SQLite dialect; the pg adapter
 * translates it (see translateSqliteToPg). Services and routes never
 * see which store is behind them.
 *
 * DIALECT DIFFERENCES, and where each one is handled:
 * - `?` placeholders -> `$1, $2, ...` (translateSqliteToPg; verified:
 *   no `?` occurs inside a string literal in the codebase's SQL).
 * - `INSERT OR IGNORE INTO x ...` -> `INSERT INTO x ... ON CONFLICT
 *   DO NOTHING` (one call site, venues.ts). Same semantics: the PK
 *   conflict is ignored, everything else still errors.
 * - `BEGIN IMMEDIATE` -> `BEGIN` on a checked-out pool client
 *   (withTransaction, pg path). No nested withTransaction exists.
 * - Booleans stay INTEGER 0/1 columns (approved, general_open, vip)
 *   on BOTH stores, so params and reads behave identically.
 * - `COUNT(*)` returns int8 on pg: the bridge sets
 *   `pg.types.setTypeParser(20, parseInt)` so counts stay numbers.
 * - `PRAGMA table_info` does not exist on Postgres: migrateColumns
 *   queries information_schema.columns on the pg path instead.
 * - The DDL itself is shared verbatim: TEXT/INTEGER/REAL, REFERENCES,
 *   ON DELETE CASCADE, UNIQUE constraints are all valid Postgres.
 *   The atomicity anchors — UNIQUE(bookings.seat_id) and
 *   operation_id UNIQUE — are identical on both stores.
 *
 * CONCURRENCY (same guarantee, both stores):
 * - Conditional UPDATEs (the WHERE clause re-checks the state in the
 *   same statement) + the UNIQUE constraint on bookings.seat_id mean
 *   two concurrent attempts on one seat can never both succeed.
 * - On SQLite, `BEGIN IMMEDIATE` serialises writers. On Postgres the
 *   same code runs in a real transaction on one checked-out client;
 *   the conditional UPDATE is atomic there by itself.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { DEMO_LAYOUT, isLegacyLayout } from "./layout";
import {
  createSyncPgClient,
  resolvePgModulePath,
  type SyncPgClient,
} from "./pg-bridge";

/**
 * One prepared statement — the exact surface the call sites use.
 * Params are the values the codebase passes: strings, numbers, null.
 */
export interface Statement {
  run(...params: unknown[]): { changes: number };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
}

/** One connection (or one transaction): prepare + exec. */
export interface DbAdapter {
  readonly kind: "sqlite" | "pg";
  prepare(sql: string): Statement;
  exec(sql: string): void;
  close(): void;
}

export type Db = DbAdapter;

/** SQLite adapter: a thin wrapper over DatabaseSync, same behaviour. */
class SqliteAdapter implements DbAdapter {
  readonly kind = "sqlite" as const;
  constructor(private conn: DatabaseSync) {}

  prepare(sql: string): Statement {
    const stmt = this.conn.prepare(sql);
    const run = stmt.run.bind(stmt) as unknown as (
      ...p: unknown[]
    ) => { changes: number };
    const get = stmt.get.bind(stmt) as unknown as (
      ...p: unknown[]
    ) => unknown;
    const all = stmt.all.bind(stmt) as unknown as (
      ...p: unknown[]
    ) => unknown[];
    return {
      run: (...params: unknown[]) => ({ changes: run(...params).changes }),
      get: (...params: unknown[]) =>
        (get(...params) ?? undefined) as Record<string, unknown> | undefined,
      all: (...params: unknown[]) => all(...params) as Record<string, unknown>[],
    };
  }

  exec(sql: string): void {
    this.conn.exec(sql);
  }

  close(): void {
    this.conn.close();
  }
}

/**
 * Translate one SQLite-dialect statement to Postgres dialect.
 * Verified assumption: no `?` occurs inside a string literal in the
 * codebase's SQL (checked by grep), but the scanner skips single-quoted
 * literals anyway ('' is an escaped quote), so a literal 'what?' would
 * survive untouched.
 */
export function translateSqliteToPg(sql: string): string {
  let out = sql;
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(out)) {
    out =
      out.replace(/INSERT\s+OR\s+IGNORE\s+INTO/i, "INSERT INTO").trimEnd() +
      " ON CONFLICT DO NOTHING";
  }
  let result = "";
  let n = 0;
  let i = 0;
  while (i < out.length) {
    const ch = out[i];
    if (ch === "'") {
      result += ch;
      i++;
      while (i < out.length) {
        result += out[i];
        if (out[i] === "'") {
          if (out[i + 1] === "'") {
            result += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "?") {
      n++;
      result += `$${n}`;
      i++;
      continue;
    }
    result += ch;
    i++;
  }
  return result;
}

/** Postgres adapter: translates SQL, runs it through the sync bridge. */
class PgAdapter implements DbAdapter {
  readonly kind = "pg" as const;
  constructor(
    private client: SyncPgClient,
    private txId: string | null = null,
  ) {}

  private runQuery(
    sql: string,
    params: unknown[],
  ): { rows: Record<string, unknown>[]; rowCount: number } {
    const translated = translateSqliteToPg(sql);
    return this.txId
      ? this.client.txQuery(this.txId, translated, params)
      : this.client.query(translated, params);
  }

  prepare(sql: string): Statement {
    return {
      run: (...params: unknown[]) => ({
        changes: this.runQuery(sql, params).rowCount,
      }),
      get: (...params: unknown[]) =>
        this.runQuery(sql, params).rows[0] as
          | Record<string, unknown>
          | undefined,
      all: (...params: unknown[]) =>
        this.runQuery(sql, params).rows as Record<string, unknown>[],
    };
  }

  exec(sql: string): void {
    if (/^\s*PRAGMA\b/i.test(sql)) {
      throw new Error("PRAGMA is SQLite-only and must never reach Postgres");
    }
    this.runQuery(sql, []);
  }

  /** Check a client out and BEGIN on it; the returned adapter is the tx. */
  beginTx(): PgAdapter {
    if (this.txId) throw new Error("Nested transactions are not supported");
    return new PgAdapter(this.client, this.client.begin());
  }

  commit(): void {
    if (!this.txId) throw new Error("commit() called outside a transaction");
    this.client.commit(this.txId);
  }

  rollback(): void {
    if (!this.txId) throw new Error("rollback() called outside a transaction");
    this.client.rollback(this.txId);
  }

  close(): void {
    // Only the root adapter owns the bridge; a tx adapter never closes it.
    if (!this.txId) this.client.close();
  }
}

/** Build a pg adapter from a bridge client (tests inject pg-mem here). */
export function createPgAdapter(client: SyncPgClient): DbAdapter {
  return new PgAdapter(client);
}

let sqliteAdapter: SqliteAdapter | null = null;
let pgAdapter: PgAdapter | null = null;
/**
 * TEST-ONLY override (see __setDbForTests). Never used by production
 * code paths: it swaps the singleton the service layer reads, so a
 * test can drive the real services against pg-mem.
 */
let testAdapter: DbAdapter | null = null;
/** Whether the test adapter has had its schema + migrations run. */
let testAdapterInitialized = false;
/** The transaction adapter active inside withTransaction, if any. */
let currentTx: DbAdapter | null = null;

export function __setDbForTests(adapter: DbAdapter | null): void {
  testAdapter = adapter;
  // A fresh adapter needs its schema + migrations on first use.
  testAdapterInitialized = false;
}

function resolvePath(): string {
  const configured = process.env.DATABASE_PATH;
  const file = configured
    ? path.resolve(configured)
    : path.join(process.cwd(), "data", "seat-invitation.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

/** DDL — single source of truth for the schema. Idempotent. Shared by both stores. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  photo TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL,
  layout TEXT NOT NULL DEFAULT 'round'
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  date TEXT NOT NULL,
  venue_id TEXT NOT NULL REFERENCES venues(id),
  link_mode TEXT NOT NULL DEFAULT 'private',
  general_open INTEGER NOT NULL DEFAULT 1,
  seat_cap INTEGER,
  meal_options TEXT NOT NULL DEFAULT '["Meat","Vegetarian"]',
  meal_options_ar TEXT NOT NULL DEFAULT '[]',
  invite_text TEXT,
  theme_override TEXT,
  host_secret_hash TEXT,
  custom_questions TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tables (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  vip INTEGER NOT NULL DEFAULT 0,
  scale REAL,
  h_pct REAL,
  orient TEXT
);
CREATE TABLE IF NOT EXISTS seats (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'FREE',
  held_by_guest_id TEXT,
  hold_expires_at TEXT,
  booked_by_guest_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_seats_event_status ON seats(event_id, status);
CREATE INDEX IF NOT EXISTS idx_seats_held_by ON seats(held_by_guest_id);
CREATE TABLE IF NOT EXISTS guests (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  party_size INTEGER NOT NULL DEFAULT 1,
  token TEXT UNIQUE,
  entry_code TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'INVITED',
  meal TEXT,
  note TEXT,
  mode TEXT NOT NULL DEFAULT 'choose',
  source TEXT NOT NULL DEFAULT 'private',
  approved INTEGER NOT NULL DEFAULT 1,
  reminder_sent_at TEXT,
  checked_in_at TEXT,
  phone TEXT,
  group_name TEXT,
  answers TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guests_event ON guests(event_id);
CREATE INDEX IF NOT EXISTS idx_guests_token ON guests(token);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL UNIQUE REFERENCES seats(id),
  meal TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookings_guest ON bookings(guest_id);
CREATE TABLE IF NOT EXISTS checkin_events (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests(id),
  operation_id TEXT NOT NULL UNIQUE,
  scanned_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  device_label TEXT
);
CREATE TABLE IF NOT EXISTS keep_apart (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_a_id TEXT NOT NULL,
  guest_b_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_keep_apart_event ON keep_apart(event_id);
-- v2.6 (P0-3): guest-initiated "resend my link" requests. The guest
-- recovers their own link with name + entry code (or phone); the row
-- is the host-visible record — no background sender exists, so the
-- host sees every resend here. Rows are never deleted by the app.
CREATE TABLE IF NOT EXISTS guest_link_resends (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  method TEXT NOT NULL,
  requested_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resends_event ON guest_link_resends(event_id);
-- Deleted-event tombstones (v2.4, item 5): deleteEvent writes one row
-- per event and one per invitation token, in the same transaction that
-- deletes the event. A guest opening an old link then hears "This
-- event was deleted by the host" instead of a generic error. No FKs:
-- the event and its guests are already gone. Rows are never deleted
-- by the app — they are the only record that the event existed.
CREATE TABLE IF NOT EXISTS deleted_events (
  event_id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deleted_event_invites (
  token TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);
-- Deleted-GUEST tombstones (v2.5, B): removeGuest writes one row per
-- invitation token, in the same transaction that deletes the guest, so
-- a removed guest's link answers 410 "removed by the host" instead of
-- a generic error — and the row carries a snapshot so the host can
-- undo the removal from the dashboard (their seats stay released).
CREATE TABLE IF NOT EXISTS deleted_guests (
  token TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);

-- Rate-limit hits (v2.5, B): the shared sliding-window counter.
-- One row per allowed hit inside the window; pruned on each check.
-- ts is epoch milliseconds, so the window math needs no date parsing.
CREATE TABLE IF NOT EXISTS rate_limit_hits (
  key TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_hits_key_ts ON rate_limit_hits(key, ts);

-- Audit trail (v2.7): one row per sensitive operation. Rows are
-- never deleted by the app. See src/lib/audit.ts.
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  event_id TEXT,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_event ON audit_log(event_id, created_at);

-- Seating rules (v2.7, rules engine): graded proximity rules the
-- host sets; suggestions and evaluation read them. kind is one of
-- must_together | prefer_near | must_apart | vip_near_stage.
-- must_apart duplicates keep_apart (kept for compatibility); new
-- rules go here. guest_b_id is null for vip_near_stage (one guest).
CREATE TABLE IF NOT EXISTS seating_rules (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  guest_a_id TEXT NOT NULL,
  guest_b_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seating_rules_event ON seating_rules(event_id);

-- Seat-pick requests (v2.7, control dial): when an event's pick_mode
-- is 'approval', a guest's hold does not take the seat — it creates
-- a request the host approves or denies. Approved requests perform
-- the hold (if the seat is still free); denied ones die here.
CREATE TABLE IF NOT EXISTS seat_hold_requests (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decision_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_hold_requests_event ON seat_hold_requests(event_id, status);
`;

function initDb(adapter: DbAdapter): void {
  adapter.exec(SCHEMA);
  // CREATE TABLE IF NOT EXISTS never adds a column to an existing table,
  // so columns added after v1.1 are added here, idempotently, to every
  // database that already exists (Shady's laptop included).
  migrateColumns(adapter);
  // One-time repair for databases created by v1 (see below). Runs once
  // per process, on first open — a code-only fix cannot repair an event
  // whose tables already carry the old broken coordinates.
  repairLegacyHallLayouts();
}

/**
 * Lazily open (and migrate) the database. Reads DATABASE_URL /
 * DATABASE_PATH on first use. DATABASE_URL set -> Postgres; unset ->
 * local SQLite file, exactly as before.
 */
export function getDb(): DbAdapter {
  // Inside withTransaction, every nested service call must use the
  // transaction's connection — not the pool — or the atomicity is lost
  // (on SQLite this was invisible: one connection anyway).
  if (currentTx) return currentTx;
  if (testAdapter) {
    if (!testAdapterInitialized) {
      // Flag first: initDb's repair calls getDb() again, and must see
      // this adapter as already initializing — not re-enter initDb.
      testAdapterInitialized = true;
      try {
        initDb(testAdapter);
      } catch (err) {
        testAdapterInitialized = false;
        throw err;
      }
    }
    return testAdapter;
  }
  if (process.env.DATABASE_URL) {
    if (!pgAdapter) {
      // Ping timeout is tunable for slow cold starts (see the COLD
      // START note in pg-bridge.ts); an unset or invalid value keeps
      // the 30s default.
      const pingTimeoutMs = Number(process.env.PG_BRIDGE_PING_TIMEOUT_MS);
      const adapter = new PgAdapter(
        createSyncPgClient(
          {
            mode: "pg",
            connectionString: process.env.DATABASE_URL,
            pgModulePath: resolvePgModulePath(),
          },
          {
            pingTimeoutMs:
              Number.isFinite(pingTimeoutMs) && pingTimeoutMs > 0
                ? pingTimeoutMs
                : undefined,
          },
        ),
      );
      // Cache before initDb: the repair inside it calls getDb() again.
      pgAdapter = adapter;
      try {
        initDb(adapter);
      } catch (err) {
        try {
          adapter.close();
        } catch {
          /* already gone */
        }
        pgAdapter = null;
        throw err;
      }
    }
    return pgAdapter;
  }
  if (!sqliteAdapter) {
    const file = resolvePath();
    const instance = new DatabaseSync(file);
    // WAL lets readers proceed while one writer holds the lock; busy_timeout
    // makes concurrent writers queue instead of failing with SQLITE_BUSY.
    instance.exec("PRAGMA journal_mode = WAL;");
    instance.exec("PRAGMA foreign_keys = ON;");
    instance.exec("PRAGMA busy_timeout = 5000;");
    const adapter = new SqliteAdapter(instance);
    sqliteAdapter = adapter;
    try {
      initDb(adapter);
    } catch (err) {
      try {
        adapter.close();
      } catch {
        /* already gone */
      }
      sqliteAdapter = null;
      throw err;
    }
  }
  return sqliteAdapter;
}

/**
 * Add columns that were introduced after a database was first created.
 * Idempotent: each column is added only when it is missing, so running
 * it twice changes nothing. SQLite probes with PRAGMA table_info;
 * Postgres has no PRAGMA, so it probes information_schema instead.
 */
function migrateColumns(adapter: DbAdapter): void {
  const wanted: Array<{ table: string; column: string; ddl: string }> = [
    { table: "venues", column: "layout", ddl: "TEXT NOT NULL DEFAULT 'round'" },
    // v2.3 — custom venues: the generated twin map (JSON) + the
    // host-created flag. Additive only; built-in venues keep NULL/0.
    { table: "venues", column: "layout_json", ddl: "TEXT" },
    { table: "venues", column: "is_custom", ddl: "INTEGER NOT NULL DEFAULT 0" },
    { table: "events", column: "meal_options_ar", ddl: "TEXT NOT NULL DEFAULT '[]'" },
    { table: "events", column: "invite_text", ddl: "TEXT" },
    { table: "events", column: "theme_override", ddl: "TEXT" },
    { table: "events", column: "host_secret_hash", ddl: "TEXT" },
    // v2.5 (B): optional door PIN for the check-in page (default off).
    { table: "events", column: "door_pin", ddl: "TEXT" },
    // v2.6 (P0-1): host recovery code hash (shown once at creation) +
    // one named deputy with their own revocable secret hash. Hashes
    // only — the raw values never touch the database, same rule as
    // the host secret and the door PIN.
    { table: "events", column: "recovery_hash", ddl: "TEXT" },
    { table: "events", column: "deputy_name", ddl: "TEXT" },
    { table: "events", column: "deputy_secret_hash", ddl: "TEXT" },
    // v2.6 (P1-4): venue-numbers deadline (ISO date-time, null = none).
    // After it, meal options and guest seat/meal changes freeze.
    { table: "events", column: "numbers_deadline", ddl: "TEXT" },
    // v2.7 (control dial): how guests pick seats — 'instant' (default,
    // hold immediately) or 'approval' (the pick waits for the host).
    { table: "events", column: "pick_mode", ddl: "TEXT NOT NULL DEFAULT 'instant'" },
    // v2.7 (door tool): what the host tells a waiting guest to expect
    // ("We approve invitations every evening" — free text, shown in
    // the waiting room). Null = no expectation set.
    { table: "events", column: "approval_expectation", ddl: "TEXT" },
    // v2.7 (door tool): how many times the general link was opened.
    // Counts page loads (the beacon on the general-link page), not
    // unique visitors — the host sees the signal, not a false precision.
    { table: "events", column: "general_link_opens", ddl: "INTEGER NOT NULL DEFAULT 0" },
    // v2.8 Wave 2 (control dial): approve clean picks automatically
    // when ON (default OFF — the host opts in, in Settings).
    { table: "events", column: "auto_approve_clean", ddl: "INTEGER NOT NULL DEFAULT 0" },
    // v2.8 Wave 2 (control dial): the one-line reason a declined seat
    // request carries, shown to the waiting guest. Null = no reason given.
    { table: "seat_hold_requests", column: "decision_reason", ddl: "TEXT" },
    // v2.6 (P0-4): structured access request on the guest row —
    // 'entrance' (near the entrance) or 'step-free', null = none.
    // A free-text note is not a flag the host can act on; this is.
    { table: "guests", column: "access_request", ddl: "TEXT" },
    // v2.6 (P0-4): a table whose seats are step-free / near the
    // entrance. Suggestions and the hold-back rule read this flag.
    { table: "tables", column: "accessible", ddl: "INTEGER NOT NULL DEFAULT 0" },
    // v2.6 (P0-5): a named table's display name ("Sponsor Table 1",
    // "Head Table"). Null = the label is the name.
    { table: "tables", column: "display_name", ddl: "TEXT" },
    // v2.6 (P0-5): the hall type a venue row is ("gala", "cabaret",
    // "theatre", "garden", "banquet", null = one of the two original
    // shapes) + its first-class feature geometry (JSON, see
    // hall-types.ts). Additive only; built-ins keep null until seeded.
    { table: "venues", column: "hall_type", ddl: "TEXT" },
    { table: "venues", column: "features_json", ddl: "TEXT" },
    // v2.5 (A13/B): guest phone (from import or manual entry), group
    // (from "|" or the Excel group column), and the guest's answers
    // to the host's custom questions (JSON).
    { table: "guests", column: "phone", ddl: "TEXT" },
    { table: "guests", column: "group_name", ddl: "TEXT" },
    { table: "guests", column: "answers", ddl: "TEXT" },
    // v2.5 (A1): per-table geometry for dense custom halls — scale
    // (compact round tables), h_pct (long-table height by seats),
    // orient (vertical vs horizontal long table).
    { table: "tables", column: "scale", ddl: "REAL" },
    { table: "tables", column: "h_pct", ddl: "REAL" },
    { table: "tables", column: "orient", ddl: "TEXT" },
  ];
  for (const { table, column, ddl } of wanted) {
    let exists: boolean;
    if (adapter.kind === "sqlite") {
      const cols = adapter
        .prepare(`PRAGMA table_info(${table})`)
        .all() as Array<{ name: string }>;
      exists = cols.some((c) => c.name === column);
    } else {
      // Table/column names come from the fixed list above, never from
      // user input, so interpolating them is safe; the names are bound.
      const found = adapter
        .prepare(
          `SELECT 1 FROM information_schema.columns
           WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?`,
        )
        .get(table, column);
      exists = !!found;
    }
    if (!exists) {
      adapter.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
    }
  }
}

/**
 * Repair v1 hall layouts (v1.1 — the map-overlap fix).
 *
 * Shady's laptop already has an event whose tables carry v1's broken
 * coordinates (long tables at x=5 / x=95, overlapping the round columns).
 * Shipping new code alone would leave his hall broken, so the first
 * database open after the update re-applies the corrected DEMO_LAYOUT
 * coordinates — matched by table label, inside one transaction.
 *
 * SAFE BY DESIGN:
 * - Only events whose tables match the exact v1 signature are touched
 *   (`isLegacyLayout` in layout.ts: 10 tables, long T-09 at x=5 and
 *   long T-10 at x=95). Events with a custom layout are never changed.
 * - Only the tables' x/y change. Seats, guests, bookings and check-ins
 *   are attached to table ids, so nothing is lost — a guest who already
 *   booked keeps their exact seat; only where the table is DRAWN moves.
 * - Idempotent: after the repair the signature no longer matches, so
 *   running it again changes nothing.
 *
 * Returns the ids of the events that were repaired (empty = nothing to do).
 * The same function is exposed as `npm run db:repair` for a manual run.
 */
export function repairLegacyHallLayouts(): string[] {
  const conn = getDb();
  const eventIds = rows<{ id: string }>(
    conn.prepare("SELECT id FROM events").all(),
  ).map((e) => e.id);
  const repaired: string[] = [];
  for (const eventId of eventIds) {
    const tables = rows<{ label: string; kind: string; x: number; y: number }>(
      conn
        .prepare("SELECT label, kind, x, y FROM tables WHERE event_id = ?")
        .all(eventId),
    );
    if (!isLegacyLayout(tables)) continue;
    withTransaction((tx) => {
      const update = tx.prepare(
        "UPDATE tables SET x = ?, y = ? WHERE event_id = ? AND label = ?",
      );
      for (const spec of DEMO_LAYOUT) {
        update.run(spec.x, spec.y, eventId, spec.label);
      }
    });
    repaired.push(eventId);
  }
  return repaired;
}

/** Close the shared connection (tests / scripts). */
export function closeDb(): void {
  if (testAdapter) {
    try {
      testAdapter.close();
    } catch {
      /* already closed */
    }
    testAdapter = null;
    testAdapterInitialized = false;
  }
  if (pgAdapter) {
    try {
      pgAdapter.close();
    } catch {
      /* already closed */
    }
    pgAdapter = null;
  }
  if (sqliteAdapter) {
    try {
      sqliteAdapter.close();
    } catch {
      /* already closed */
    }
    sqliteAdapter = null;
  }
  currentTx = null;
}

/**
 * Run `fn` inside a single database transaction.
 *
 * BEST PRACTICE (atomic booking): a transaction ALONE does not prevent
 * the race — two requests can both read "free" before either writes.
 * The real guard is the conditional UPDATEs in booking.ts (the check
 * and the write are one statement) plus the UNIQUE constraint on
 * bookings.seat_id. The transaction's job is narrower: it makes the
 * whole hold->confirm sequence atomic (all seats book together, or
 * nothing does) and serialises writers.
 *
 * - SQLite: `BEGIN IMMEDIATE` takes the write lock up front, so the
 *   whole read-check-write sequence inside `fn` is serialised — no
 *   other writer can interleave, even across separate processes.
 * - Postgres: the worker checks a client out of the pool and runs
 *   BEGIN on it; every statement inside `fn` runs on that same
 *   client (getDb() returns the tx adapter while it is active — that
 *   is what makes the nested getGuestById() call in checkin.ts land
 *   inside the transaction instead of on a pool connection).
 *   COMMIT releases the client; any throw rolls back and releases.
 *
 * Nested withTransaction does not exist in the codebase and is refused
 * explicitly instead of failing with a cryptic driver error.
 */
export function withTransaction<T>(fn: (tx: DbAdapter) => T): T {
  if (currentTx) {
    throw new Error("Nested transactions are not supported");
  }
  const adapter = getDb();
  if (adapter.kind === "sqlite") {
    currentTx = adapter;
    adapter.exec("BEGIN IMMEDIATE");
    try {
      const result = fn(adapter);
      adapter.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        adapter.exec("ROLLBACK");
      } catch {
        /* already rolled back */
      }
      throw err;
    } finally {
      currentTx = null;
    }
  }
  const pg = adapter as PgAdapter;
  const tx = pg.beginTx();
  currentTx = tx;
  try {
    const result = fn(tx);
    tx.commit();
    return result;
  } catch (err) {
    try {
      tx.rollback();
    } catch {
      /* already rolled back */
    }
    throw err;
  } finally {
    currentTx = null;
  }
}

/** Row helpers — DatabaseSync returns `null prototype` objects; normalise them. */
export function row<T>(value: unknown): T | undefined {
  if (!value) return undefined;
  return { ...(value as Record<string, unknown>) } as T;
}

export function rows<T>(values: unknown[]): T[] {
  return values.map((v) => ({ ...(v as Record<string, unknown>) })) as T[];
}

/** ISO timestamp (UTC) for storage. */
export function nowIso(): string {
  return new Date().toISOString();
}
