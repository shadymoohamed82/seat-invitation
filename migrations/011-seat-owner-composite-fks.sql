-- 011-seat-owner-composite-fks.sql — composite FKs for
-- seats.booked_by_guest_id / held_by_guest_id (full-team round,
-- Phase 2, S-10 / security P2-3).
--
-- RECONSTRUCTED: the staged copy of this migration
-- (/tmp/011-seat-owner-composite-fks.sql) was lost in the runtime
-- restart drain of 2026-12-05; this file is rebuilt from the S-10
-- design in the Phase 1 proposal + the 010 header's NOT DONE note.
-- No behaviour is invented here: the two FKs, the delete reorder
-- they depend on, and the proof tests are exactly the designed ones.
--
-- PROBLEM (010's NOT DONE): 010 deliberately left
-- seats.booked_by_guest_id / held_by_guest_id without a composite
-- FK, because an IMMEDIATE FK would break the delete order:
-- deleteEvent and resetDemoEvent deleted guests BEFORE the seats
-- that reference them were released. The follow-up (this
-- migration) is possible now that both flows release seats first:
-- events.ts deleteEvent and demo.ts resetDemoEvent UPDATE the seats
-- to FREE / NULL owner BEFORE deleting the guests (same round).
-- removeGuest (guests.ts) already released seats before deleting
-- the guest, so it needs no change. With IMMEDIATE timing the FK
-- is checked on every write — no DEFERRABLE timing is needed, so
-- pg-mem (which cannot parse DEFERRABLE) still runs this file.
--
-- WHAT IT ADDS (seats only; nothing else changes shape):
--   FOREIGN KEY (booked_by_guest_id, event_id)
--     REFERENCES guests (id, event_id)
--   FOREIGN KEY (held_by_guest_id, event_id)
--     REFERENCES guests (id, event_id)
-- A seat's booked/held owner must now be a guest of the SAME event.
-- NULL owners (a FREE seat) skip the check (MATCH SIMPLE), exactly
-- as before. bookings.event_id is NOT tightened to NOT NULL here:
-- the proposal defers that to a later migration, once every writer
-- has shipped a full cycle setting it (the events.ts map-edit
-- rebook sites only started setting it in this same round).
--
-- MECHANISM (same rebuild dance as 010 — one uniform SQL path for
-- SQLite AND Postgres, no dialect branching in the runner):
-- - seats is REBUILT: CREATE TABLE seats_011 with the new
--   definition, INSERT ... SELECT the old rows, DROP the old
--   table, RENAME the new one. The temp tables are named *_011,
--   NOT *_new: 010's rebuild left its PK indexes behind under the
--   *_new names (a table rename does NOT rename its indexes — the
--   seats table's PK index is still seats_new_pkey after 010), so
--   a second *_new rebuild would fail on BOTH stores with
--   'relation "seats_new_pkey" already exists' (caught by the
--   pg-mem tests before it could reach real Postgres).
-- - seats cannot simply be dropped: with FK enforcement ON
--   (SQLite PRAGMA foreign_keys = ON; Postgres likewise) DROP
--   TABLE seats FAILS while bookings or seat_hold_requests rows
--   reference it (proven by hand on SQLite: the drop fails with
--   "FOREIGN KEY constraint failed"). So bookings and
--   seat_hold_requests are rebuilt in the same migration, with
--   byte-identical definitions to 010's — drop the children first,
--   then seats, then rename in reverse. Their stored SQL is
--   unchanged by this migration (same columns, same FKs; the
--   seats_011 reference follows the rename to seats on both
--   stores, exactly as 010's bookings_new did).
-- - Indexes are recreated after the renames, with their original
--   names and definitions (idx_seats_event_status,
--   idx_seats_held_by, idx_bookings_guest, idx_hold_requests_event).
-- - Order matters: seats_011 is created BEFORE bookings_011 and
--   seat_hold_requests_011, and both reference seats_011 — after
--   the seats_011 -> seats rename the FK follows the rename on
--   both stores (Postgres tracks the table by OID, SQLite rewrites
--   the stored FK on RENAME), so the final schema references seats.
--
-- MIGRATION PLAN FOR EXISTING DATA (checked before shipping):
-- - The app never writes a cross-event owner: every writer of
--   booked_by / held_by is event-scoped (assignSeatToGuest checks
--   guest.eventId; the seat UPDATEs are event-scoped; swap
--   re-reads both guests' seats under the guest-row lock). The
--   Phase 1 audit verified all writers.
-- - The migration itself is FAIL-SAFE: it runs in the runner's one
--   transaction, with FK enforcement ON, so a violating row fails
--   the INSERT ... SELECT and the whole migration rolls back — the
--   database is unchanged and the deploy stops loudly instead of
--   shipping a half-constrained schema.
-- - PRE-FLIGHT (run read-only against a data copy BEFORE deploying
--   this migration; every query must return 0):
--     seats booked by a guest of another event:
--       SELECT COUNT(*) FROM seats s JOIN guests g ON g.id = s.booked_by_guest_id
--         WHERE g.event_id <> s.event_id;
--     seats held by a guest of another event:
--       SELECT COUNT(*) FROM seats s JOIN guests g ON g.id = s.held_by_guest_id
--         WHERE g.event_id <> s.event_id;
--     owners naming no guest at all:
--       SELECT COUNT(*) FROM seats s
--         WHERE (s.booked_by_guest_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guests g WHERE g.id = s.booked_by_guest_id))
--            OR (s.held_by_guest_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guests g WHERE g.id = s.held_by_guest_id));
--
-- SQLite dialect, executed verbatim on Postgres too (the runner
-- translates `?` -> `$n` only; this file has no parameters).

-- seats: 010's definition, plus the two composite FKs that tie a
-- seat's booked/held owner to its own event. booked_by / held_by
-- are NULL for a FREE seat, so the FKs skip those rows.
CREATE TABLE seats_011 (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'FREE',
  held_by_guest_id TEXT,
  hold_expires_at TEXT,
  booked_by_guest_id TEXT,
  UNIQUE (id, event_id),
  FOREIGN KEY (table_id, event_id) REFERENCES tables (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (booked_by_guest_id, event_id) REFERENCES guests (id, event_id),
  FOREIGN KEY (held_by_guest_id, event_id) REFERENCES guests (id, event_id)
);
INSERT INTO seats_011 (id, table_id, event_id, label, status, held_by_guest_id, hold_expires_at, booked_by_guest_id)
  SELECT id, table_id, event_id, label, status, held_by_guest_id, hold_expires_at, booked_by_guest_id FROM seats;

-- bookings: byte-identical to 010's definition (same columns, same
-- FKs). Rebuilt only because it references seats, so seats cannot
-- be dropped while it exists. References seats_011 here — the FK
-- follows the rename below.
CREATE TABLE bookings_011 (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL UNIQUE REFERENCES seats_011(id),
  meal TEXT,
  created_at TEXT NOT NULL,
  event_id TEXT,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (seat_id, event_id) REFERENCES seats_011 (id, event_id)
);
INSERT INTO bookings_011 (id, guest_id, seat_id, meal, created_at, event_id)
  SELECT id, guest_id, seat_id, meal, created_at, event_id FROM bookings;

-- seat_hold_requests: byte-identical to 010's definition (same
-- columns, same FKs). Rebuilt only because it references seats.
-- References seats_011 here — the FK follows the rename below.
CREATE TABLE seat_hold_requests_011 (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decision_reason TEXT,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (seat_id, event_id) REFERENCES seats_011 (id, event_id) ON DELETE CASCADE
);
INSERT INTO seat_hold_requests_011 (id, event_id, guest_id, seat_id, status, created_at, decided_at, decision_reason)
  SELECT id, event_id, guest_id, seat_id, status, created_at, decided_at, decision_reason FROM seat_hold_requests;

DROP TABLE bookings;
ALTER TABLE bookings_011 RENAME TO bookings;
DROP TABLE seat_hold_requests;
ALTER TABLE seat_hold_requests_011 RENAME TO seat_hold_requests;
DROP TABLE seats;
ALTER TABLE seats_011 RENAME TO seats;
CREATE INDEX IF NOT EXISTS idx_seats_event_status ON seats(event_id, status);
CREATE INDEX IF NOT EXISTS idx_seats_held_by ON seats(held_by_guest_id);
CREATE INDEX IF NOT EXISTS idx_bookings_guest ON bookings(guest_id);
CREATE INDEX IF NOT EXISTS idx_hold_requests_event ON seat_hold_requests(event_id, status);
