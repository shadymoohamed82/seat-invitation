-- 016-event-modularity.sql — event_type label + nullable venue_id
-- (Phase 3, Event Modularity, step M1).
--
-- WHAT IT DOES (additive except for one nullability change):
--   1. events gains `event_type TEXT` (nullable). The preset label
--      an event was created as (§3.3 of the proposal); NULL for every
--      existing event — honest, their type was never recorded.
--      Readers never branch on it.
--   2. events.venue_id becomes nullable: NULL *is* the "no hall"
--      flag (no separate has_hall column — a flag that can disagree
--      with the data is a bug waiting to happen). No row is
--      rewritten, no backfill: every existing event keeps its venue.
--
-- WHY A REBUILD, NOT ALTER (read before changing this file):
-- - SQLite cannot drop a NOT NULL constraint in place; the only way
--   is the 010-style rebuild (CREATE new table, copy, drop old,
--   rename). Postgres *could* do it in place (ALTER COLUMN DROP NOT
--   NULL), but the runner executes ONE file on BOTH stores and the
--   pg adapter rejects PRAGMA, so there is no per-store branching
--   in the runner to hang the two spellings on. The uniform rebuild
--   below is valid Postgres too (010/011 prove rebuilds run there),
--   so one file serves both stores — the codebase's standing rule.
-- - DROP TABLE events is DANGEROUS on SQLite: proven by hand
--   (node:sqlite, FK enforcement ON) that dropping a parent table
--   whose children all carry ON DELETE CASCADE *succeeds* and
--   silently cascade-deletes every child row. On Postgres the same
--   DROP fails loudly. Either way, the children MUST be dropped
--   first — never drop events while a table still references it.
--   The drop order below is children-first (leaves before parents),
--   verified against PRAGMA foreign_key_list on a migrated database.
-- - Ten tables are rebuilt: events + every table that references
--   events(id) or that references a rebuilt table (guests, tables,
--   seats, bookings, checkin_events, keep_apart, seating_rules,
--   guest_link_resends, seat_hold_requests). Their definitions are
--   byte-identical to the current stored schema (verified against a
--   fresh 000–015 migration dump), EXCEPT:
--     * events_016: venue_id without NOT NULL; event_type appended
--       last (so column order is unchanged apart from the addition).
--     * guests_016 / tables_016: gain a UNIQUE (id, event_id) table
--       constraint — the composite-FK target the rebuilt children
--       need at CREATE time, in the same shape seats already uses.
--       The named unique indexes uq_guests_id_event /
--       uq_tables_id_event live on the OLD tables and die with them,
--       so they are recreated after the renames (same names, same
--       definitions; tests/cross-event-fk.test.ts asserts they
--       exist). The tables therefore carry one redundant unique
--       index each (constraint autoindex + named index) — the price
--       of keeping the FK target available while the rebuild runs.
--       Do NOT "optimise" either one away without re-proving the
--       composite FKs on both stores.
-- - Temp tables are named *_016, NOT *_new: 010's rebuild left its
--   PK indexes behind under the *_new names (a rename does NOT
--   rename indexes — the seats table's PK index is still
--   seats_new_pkey after 010), so a second *_new rebuild would fail
--   on BOTH stores with 'relation "seats_new_pkey" already exists'
--   (011's header; same rule here).
-- - Indexes are recreated after the renames, with their original
--   names and definitions. Order matters: the *_016 tables are
--   created parents-first (events, guests, tables, seats, ...) and
--   reference the *_016 names; after each rename the FK follows the
--   rename on both stores (Postgres tracks the table by OID, SQLite
--   rewrites the stored FK on RENAME), so the final schema
--   references the final names.
--
-- FAIL-SAFE: the runner applies this file in ONE transaction with FK
-- enforcement ON, so a violating row fails the INSERT ... SELECT and
-- the whole migration rolls back — the database is unchanged and the
-- deploy stops loudly instead of shipping a half-rebuilt schema.
-- The copy is INSERT ... SELECT with explicit column lists; no row
-- is transformed (event_type is simply absent from the events copy,
-- so it reads NULL for every existing event).
--
-- SINGLE-RUN BY DESIGN (same as migration 004): a table rename does
-- NOT rename its indexes, so after this migration the events table's
-- PK index is still called events_016_pkey (and likewise for the
-- other nine tables). A literal second run would collide creating
-- the new *_016 tables ('relation "events_016_pkey" already
-- exists'). That cannot happen in production — the runner records
-- the version and never re-runs a recorded migration, and a failed
-- run rolls its transaction back, leaving no *_016 tables behind.
-- Do NOT "fix" this by renaming indexes after the rebuild: SQLite
-- has no ALTER INDEX RENAME, so there is no uniform spelling.
--
-- PRE-FLIGHT (run read-only against a data copy BEFORE deploying;
-- every query must return 0 — the app never writes such rows):
--     events naming no venue:
--       SELECT COUNT(*) FROM events WHERE venue_id IS NULL;
--     (after the migration this count is still 0 — the migration
--      makes the column nullable, it does not null any row.)
-- POST-MIGRATION check (the 016 tests prove this on both stores):
--     SELECT COUNT(*) FROM events WHERE event_type IS NOT NULL;
--     must be 0; every event keeps its venue_id, tables, seats,
--     guests, bookings and check-ins byte-identical.
--
-- SQLite dialect, executed verbatim on Postgres too (the runner
-- translates `?` -> `$n` only; this file has no parameters).

-- events: the current stored definition (000 + the ALTER-appended
-- columns through 014), with venue_id nullable and event_type
-- appended last. Column order is otherwise unchanged.
CREATE TABLE events_016 (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  date TEXT NOT NULL,
  venue_id TEXT REFERENCES venues(id),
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
  created_at TEXT NOT NULL,
  door_pin TEXT,
  recovery_hash TEXT,
  deputy_name TEXT,
  deputy_secret_hash TEXT,
  numbers_deadline TEXT,
  pick_mode TEXT NOT NULL DEFAULT 'instant',
  approval_expectation TEXT,
  general_link_opens INTEGER NOT NULL DEFAULT 0,
  auto_approve_clean INTEGER NOT NULL DEFAULT 0,
  owner_account_id TEXT REFERENCES host_accounts(id),
  door_mode TEXT NOT NULL DEFAULT 'qr',
  deadline_disposition TEXT NOT NULL DEFAULT 'decline',
  event_type TEXT
);
INSERT INTO events_016 (id, name, date, venue_id, link_mode, general_open, seat_cap, meal_options, meal_options_ar, invite_text, theme_override, host_secret_hash, custom_questions, status, created_at, door_pin, recovery_hash, deputy_name, deputy_secret_hash, numbers_deadline, pick_mode, approval_expectation, general_link_opens, auto_approve_clean, owner_account_id, door_mode, deadline_disposition)
  SELECT id, name, date, venue_id, link_mode, general_open, seat_cap, meal_options, meal_options_ar, invite_text, theme_override, host_secret_hash, custom_questions, status, created_at, door_pin, recovery_hash, deputy_name, deputy_secret_hash, numbers_deadline, pick_mode, approval_expectation, general_link_opens, auto_approve_clean, owner_account_id, door_mode, deadline_disposition FROM events;

-- guests: current stored definition (000 + access_request +
-- is_vip), plus the UNIQUE (id, event_id) target the rebuilt
-- children reference below (see header). References events_016.
CREATE TABLE guests_016 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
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
  created_at TEXT NOT NULL,
  access_request TEXT,
  is_vip INTEGER NOT NULL DEFAULT 0,
  UNIQUE (id, event_id)
);
INSERT INTO guests_016 (id, event_id, name, party_size, token, entry_code, status, meal, note, mode, source, approved, reminder_sent_at, checked_in_at, phone, group_name, answers, created_at, access_request, is_vip)
  SELECT id, event_id, name, party_size, token, entry_code, status, meal, note, mode, source, approved, reminder_sent_at, checked_in_at, phone, group_name, answers, created_at, access_request, is_vip FROM guests;

-- tables: current stored definition (000 + accessible +
-- display_name), plus the UNIQUE (id, event_id) target the rebuilt
-- seats reference below (see header). References events_016.
CREATE TABLE tables_016 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  vip INTEGER NOT NULL DEFAULT 0,
  scale REAL,
  h_pct REAL,
  orient TEXT,
  accessible INTEGER NOT NULL DEFAULT 0,
  display_name TEXT,
  UNIQUE (id, event_id)
);
INSERT INTO tables_016 (id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name)
  SELECT id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name FROM tables;

-- seats: 011's definition verbatim (010's + the two seat-owner
-- composite FKs), pointed at the *_016 tables.
CREATE TABLE seats_016 (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES tables_016(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'FREE',
  held_by_guest_id TEXT,
  hold_expires_at TEXT,
  booked_by_guest_id TEXT,
  UNIQUE (id, event_id),
  FOREIGN KEY (table_id, event_id) REFERENCES tables_016 (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (booked_by_guest_id, event_id) REFERENCES guests_016 (id, event_id),
  FOREIGN KEY (held_by_guest_id, event_id) REFERENCES guests_016 (id, event_id)
);
INSERT INTO seats_016 (id, table_id, event_id, label, status, held_by_guest_id, hold_expires_at, booked_by_guest_id)
  SELECT id, table_id, event_id, label, status, held_by_guest_id, hold_expires_at, booked_by_guest_id FROM seats;

-- bookings: 010's definition verbatim (same columns, same FKs).
-- References seats_016 / guests_016 — the FKs follow the renames.
CREATE TABLE bookings_016 (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests_016(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL UNIQUE REFERENCES seats_016(id),
  meal TEXT,
  created_at TEXT NOT NULL,
  event_id TEXT,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (seat_id, event_id) REFERENCES seats_016 (id, event_id)
);
INSERT INTO bookings_016 (id, guest_id, seat_id, meal, created_at, event_id)
  SELECT id, guest_id, seat_id, meal, created_at, event_id FROM bookings;

-- checkin_events: current stored definition (000 + method).
-- References guests_016.
CREATE TABLE checkin_events_016 (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests_016(id),
  operation_id TEXT NOT NULL UNIQUE,
  scanned_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  device_label TEXT,
  method TEXT
);
INSERT INTO checkin_events_016 (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
  SELECT id, guest_id, operation_id, scanned_at, received_at, device_label, method FROM checkin_events;

-- keep_apart: 010's definition verbatim. References events_016 / guests_016.
CREATE TABLE keep_apart_016 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
  guest_a_id TEXT NOT NULL,
  guest_b_id TEXT NOT NULL,
  FOREIGN KEY (guest_a_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (guest_b_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE
);
INSERT INTO keep_apart_016 (id, event_id, guest_a_id, guest_b_id)
  SELECT id, event_id, guest_a_id, guest_b_id FROM keep_apart;

-- seating_rules: 010's definition verbatim. References events_016 / guests_016.
CREATE TABLE seating_rules_016 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  guest_a_id TEXT NOT NULL,
  guest_b_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (guest_a_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (guest_b_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE
);
INSERT INTO seating_rules_016 (id, event_id, kind, guest_a_id, guest_b_id, note, created_at)
  SELECT id, event_id, kind, guest_a_id, guest_b_id, note, created_at FROM seating_rules;

-- guest_link_resends: 010's definition verbatim. References events_016 / guests_016.
CREATE TABLE guest_link_resends_016 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  method TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE
);
INSERT INTO guest_link_resends_016 (id, event_id, guest_id, method, requested_at)
  SELECT id, event_id, guest_id, method, requested_at FROM guest_link_resends;

-- seat_hold_requests: 010's definition verbatim. References
-- events_016 / guests_016 / seats_016.
CREATE TABLE seat_hold_requests_016 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events_016(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decision_reason TEXT,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests_016 (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (seat_id, event_id) REFERENCES seats_016 (id, event_id) ON DELETE CASCADE
);
INSERT INTO seat_hold_requests_016 (id, event_id, guest_id, seat_id, status, created_at, decided_at, decision_reason)
  SELECT id, event_id, guest_id, seat_id, status, created_at, decided_at, decision_reason FROM seat_hold_requests;

-- Drop the old tables, children first (see header: dropping events
-- while a child still references it silently cascade-deletes the
-- child's rows on SQLite and fails loudly on Postgres).
DROP TABLE seat_hold_requests;
DROP TABLE guest_link_resends;
DROP TABLE seating_rules;
DROP TABLE keep_apart;
DROP TABLE checkin_events;
DROP TABLE bookings;
DROP TABLE seats;
DROP TABLE tables;
DROP TABLE guests;
DROP TABLE events;

-- Rename the rebuilt tables into place, parents first.
ALTER TABLE events_016 RENAME TO events;
ALTER TABLE guests_016 RENAME TO guests;
ALTER TABLE tables_016 RENAME TO tables;
ALTER TABLE seats_016 RENAME TO seats;
ALTER TABLE bookings_016 RENAME TO bookings;
ALTER TABLE checkin_events_016 RENAME TO checkin_events;
ALTER TABLE keep_apart_016 RENAME TO keep_apart;
ALTER TABLE seating_rules_016 RENAME TO seating_rules;
ALTER TABLE guest_link_resends_016 RENAME TO guest_link_resends;
ALTER TABLE seat_hold_requests_016 RENAME TO seat_hold_requests;

-- Indexes, recreated after the renames with their original names
-- and definitions (the old ones died with the old tables).
CREATE INDEX IF NOT EXISTS idx_seats_event_status ON seats(event_id, status);
CREATE INDEX IF NOT EXISTS idx_seats_held_by ON seats(held_by_guest_id);
CREATE INDEX IF NOT EXISTS idx_guests_event ON guests(event_id);
CREATE INDEX IF NOT EXISTS idx_guests_token ON guests(token);
CREATE INDEX IF NOT EXISTS idx_bookings_guest ON bookings(guest_id);
CREATE INDEX IF NOT EXISTS idx_keep_apart_event ON keep_apart(event_id);
CREATE INDEX IF NOT EXISTS idx_seating_rules_event ON seating_rules(event_id);
CREATE INDEX IF NOT EXISTS idx_resends_event ON guest_link_resends(event_id);
CREATE INDEX IF NOT EXISTS idx_hold_requests_event ON seat_hold_requests(event_id, status);
CREATE INDEX IF NOT EXISTS idx_checkin_events_guest ON checkin_events(guest_id);
-- The composite-FK targets, under their original names (see header:
-- the UNIQUE constraints above are the CREATE-time targets; these
-- named indexes are the ones the codebase asserts by name).
CREATE UNIQUE INDEX IF NOT EXISTS uq_guests_id_event ON guests (id, event_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tables_id_event ON tables (id, event_id);
