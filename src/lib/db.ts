/**
 * Data layer — Node's built-in SQLite (`node:sqlite`).
 *
 * STACK NOTE (read before changing this file):
 * The preferred stack was Next.js + Prisma + SQLite. Prisma could not be
 * used in this environment: its `@prisma/engines` postinstall downloads
 * native engine binaries, and that download is reset by the egress proxy
 * (ECONNRESET on every attempt, while curl to the same host works). The
 * engine package also failed an execution-risk check, so it must not be
 * run, imported, or pointed at. Rather than silently downgrade, the data
 * layer is written directly on Node 24's built-in `node:sqlite`
 * (DatabaseSync) — zero native downloads, zero postinstall code.
 *
 * The service layer (src/lib/booking.ts, events.ts, guests.ts) depends only
 * on the small repository functions in this file, so swapping the store for
 * Prisma/Postgres (Supabase) later is a contained change: re-implement these
 * functions against Prisma and keep every service and route untouched.
 * The concurrency guarantees are identical in both worlds — see the comment
 * on `withTransaction` below and docs in README.md.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export type Db = DatabaseSync;

let db: DatabaseSync | null = null;

function resolvePath(): string {
  const configured = process.env.DATABASE_PATH;
  const file = configured
    ? path.resolve(configured)
    : path.join(process.cwd(), "data", "seat-invitation.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

/** DDL — single source of truth for the schema. Idempotent. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  photo TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL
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
  vip INTEGER NOT NULL DEFAULT 0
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
`;

/** Lazily open (and migrate) the database. Reads DATABASE_PATH on first use. */
export function getDb(): DatabaseSync {
  if (db) return db;
  const file = resolvePath();
  const instance = new DatabaseSync(file);
  // WAL lets readers proceed while one writer holds the lock; busy_timeout
  // makes concurrent writers queue instead of failing with SQLITE_BUSY.
  instance.exec("PRAGMA journal_mode = WAL;");
  instance.exec("PRAGMA foreign_keys = ON;");
  instance.exec("PRAGMA busy_timeout = 5000;");
  instance.exec(SCHEMA);
  db = instance;
  return db;
}

/** Close the shared connection (tests / scripts). */
export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

/**
 * Run `fn` inside a single database transaction.
 *
 * BEST PRACTICE (atomic booking): SQLite is single-writer. `BEGIN
 * IMMEDIATE` takes the write lock up front, so the whole read-check-write
 * sequence inside `fn` is serialised — no other writer can interleave.
 * Combined with conditional UPDATEs (the WHERE clause re-checks the state
 * in the same statement) and the UNIQUE constraint on bookings.seat_id,
 * two concurrent attempts on one seat can never both succeed — even across
 * separate processes. This is the same guarantee the Prisma pattern gives
 * on Postgres (`$transaction` + conditional `updateMany` + unique
 * constraint); see README.md "Why a seat can never be double-booked".
 */
export function withTransaction<T>(fn: (tx: DatabaseSync) => T): T {
  const conn = getDb();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(conn);
    conn.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      conn.exec("ROLLBACK");
    } catch {
      /* already rolled back */
    }
    throw err;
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
