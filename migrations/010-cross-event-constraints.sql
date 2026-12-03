-- 010-cross-event-constraints.sql — composite FKs so a row can only
-- reference rows of its OWN event (Wave 5, Worker C, P1-9).
--
-- PROBLEM: several relations relied on app logic, not the database.
-- A seat could point at a table of another event (seat.table_id and
-- seat.event_id each have a single-column FK, but nothing ties them
-- together), and guest/seat references on keep_apart, seating_rules,
-- guest_link_resends, seat_hold_requests and bookings had NO FK at
-- all. One wrong id in any of those columns silently creates
-- cross-event data (a guest booked into another dinner's seat, a
-- keep-apart rule spanning two events, a hold request for a foreign
-- seat). This migration makes the database refuse it.
--
-- INVENTORY (every event-scoped relation; "before" = 000–009):
--   events.venue_id -> venues(id)                    FK already, OK
--   events.owner_account_id -> host_accounts(id)     FK already, OK
--   tables.event_id -> events(id)                    FK already, OK
--   seats.event_id -> events(id)                     FK already, OK
--   seats.table_id -> tables(id)                     FK already, but
--     NOT same-event: FIXED here, composite FK below.
--   seats.booked_by_guest_id / held_by_guest_id -> guests
--     NO FK before, and NOT FIXED here — see "NOT DONE" below.
--   guests.event_id -> events(id)                    FK already, OK
--   bookings.guest_id -> guests(id)                  FK already, but
--     NOT same-event as the seat: FIXED here (needs bookings.event_id).
--   bookings.seat_id -> seats(id)                    FK already, but
--     NOT same-event as the guest: FIXED here.
--   checkin_events.guest_id -> guests(id)            FK already, OK.
--     A check-in names one guest only; the guest's event is implied,
--     so no cross-event shape exists. No change.
--   keep_apart.guest_a_id / guest_b_id               NO FK before:
--     FIXED here, composite FKs to guests.
--   seating_rules.guest_a_id / guest_b_id            NO FK before:
--     FIXED here, composite FKs to guests.
--   guest_link_resends.guest_id                      NO FK before:
--     FIXED here, composite FK to guests.
--   seat_hold_requests.guest_id / seat_id            NO FK before:
--     FIXED here, composite FKs to guests / seats.
--   audit_log.event_id                               NO FK, DELIBERATE:
--     the audit trail must survive an event's deletion.
--   deleted_events / deleted_event_invites /
--   deleted_guests                                   NO FK, DELIBERATE:
--     tombstones reference rows that are already gone.
--   host_sessions.account_id -> host_accounts(id)    FK already, OK
--
-- MECHANISM (one uniform SQL path for SQLite AND Postgres — no
-- dialect branching in the runner):
-- - The composite FKs need a UNIQUE (id, event_id) target on
--   guests / tables / seats. guests and tables gain it as a plain
--   CREATE UNIQUE INDEX (proven on both stores: Postgres 16 accepts
--   a FK referencing unique-index columns, and so does SQLite —
--   verified by hand before writing this file). seats gains it as a
--   table constraint in its rebuild.
-- - Tables that gain an FK are REBUILT: CREATE TABLE <name>_new with
--   the new definition, INSERT ... SELECT the old rows, DROP the old
--   table, RENAME the new one. The *_new shape (instead of renaming
--   the old table aside) avoids the index-name collision a rename
--   causes: the old table's PK index keeps the <table>_pkey name, so
--   a new table of the same name cannot be created until the old one
--   is gone. Indexes are recreated after the renames, with their
--   original names and definitions.
-- - Order matters: seats_new is created BEFORE bookings_new, and
--   bookings_new references seats_new (not seats) — after the
--   seats_new -> seats rename the FK follows the rename on both
--   stores (Postgres tracks the table by OID, SQLite rewrites the
--   stored FK on RENAME), so the final schema references seats.
--
-- BOOKINGS gains an event_id column (NULLABLE, backfilled from the
-- seat's event, falling back to the guest's event when the seat is
-- missing; a booking whose seat AND guest are both gone keeps NULL).
-- It is nullable on purpose: booking.ts / events.ts insert bookings
-- WITHOUT event_id today, and this migration must not break those
-- writers (they are owned by other workers). A NULL event_id means
-- "unchecked" (MATCH SIMPLE: a NULL in any FK column skips the
-- check), exactly like the pre-010 state for that row. FOLLOW-UP
-- (not this migration): booking.ts and events.ts should set
-- event_id on every booking INSERT; a later migration can then make
-- it NOT NULL. Until then, every NEW booking that sets event_id is
-- checked, and the backfill checks every OLD one.
--
-- BEHAVIOUR CHANGES (all inside delete flows that already delete
-- the whole event or the one guest — nothing a host can do changes):
-- - Deleting a guest now CASCADE-deletes their keep_apart rules,
--   seating rules, link resends and hold requests (before: those
--   rows survived as orphans pointing at a deleted guest).
-- - Changing a hall layout (which deletes + recreates seats) now
--   CASCADE-deletes pending hold requests for the old seats (before:
--   they survived pointing at seats that no longer exist).
-- - deleteEvent / resetDemoEvent keep working unchanged: bookings
--   still cascade off guests, seats/tables off the event, and the
--   check-in rows are still deleted explicitly first.
--
-- NOT DONE — seats.booked_by_guest_id / held_by_guest_id (deliberate):
-- A composite FK (booked_by, event_id) -> guests (id, event_id) with
-- the default IMMEDIATE timing would break deleteEvent and
-- resetDemoEvent: both delete the guests BEFORE the seats are
-- released/deleted (events.ts deleteEvent, demo.ts resetDemoEvent —
-- neither file is owned by this worker), so the guest delete would
-- hit the FK while seats still reference them. ON DELETE SET NULL
-- cannot help: it would null event_id too (NOT NULL). ON DELETE
-- CASCADE cannot help: it would delete booked seats instead of
-- freeing them. The correct timing is DEFERRABLE INITIALLY
-- DEFERRED (checked at COMMIT, after the seats are gone) — proven
-- working on SQLite and real Postgres 16 — but pg-mem, which the
-- whole test suite uses for the Postgres path, cannot even PARSE
-- DEFERRABLE, so a deferred FK cannot ship in this shared migration
-- file without breaking every pg-mem test. FOLLOW-UP: reorder the
-- deletes in events.ts / demo.ts (release seats before deleting
-- guests), then a later migration can add the two composite FKs
-- with IMMEDIATE timing. Until then, booked_by / held_by same-event
-- is still app-logic-only, and it is the one known gap left here.
--
-- MIGRATION PLAN FOR EXISTING DATA (checked before shipping):
-- - The local dev database copy was checked with the pre-flight
--   queries below: 0 cross-event rows and 0 dangling references in
--   every relation (7 events, 896 seats, 5 bookings). The app does
--   not produce such rows in normal use.
-- - The migration itself is FAIL-SAFE: it runs in the runner's one
--   transaction, with FK enforcement ON, so a violating row fails
--   the INSERT ... SELECT and the whole migration rolls back —
--   the database is unchanged and the deploy stops loudly instead
--   of shipping a half-constrained schema.
-- - PRE-FLIGHT (run read-only against live Neon BEFORE deploying
--   this migration; every query must return 0):
--     seats whose table is in another event:
--       SELECT COUNT(*) FROM seats s JOIN tables t ON t.id = s.table_id
--         WHERE t.event_id <> s.event_id;
--     bookings whose guest and seat disagree on the event:
--       SELECT COUNT(*) FROM bookings b
--         JOIN guests g ON g.id = b.guest_id
--         JOIN seats s ON s.id = b.seat_id
--         WHERE g.event_id <> s.event_id;
--     keep_apart / seating_rules / resends / hold_requests mismatches:
--       SELECT COUNT(*) FROM keep_apart k JOIN guests g ON g.id = k.guest_a_id
--         WHERE g.event_id <> k.event_id;   (and guest_b_id likewise)
--       SELECT COUNT(*) FROM seating_rules r JOIN guests g ON g.id = r.guest_a_id
--         WHERE g.event_id <> r.event_id;   (and guest_b_id likewise)
--       SELECT COUNT(*) FROM guest_link_resends r JOIN guests g ON g.id = r.guest_id
--         WHERE g.event_id <> r.event_id;
--       SELECT COUNT(*) FROM seat_hold_requests r JOIN guests g ON g.id = r.guest_id
--         WHERE g.event_id <> r.event_id;
--       SELECT COUNT(*) FROM seat_hold_requests r JOIN seats s ON s.id = r.seat_id
--         WHERE s.event_id <> r.event_id;
--     orphans (no matching guest/seat at all):
--       SELECT COUNT(*) FROM keep_apart k
--         WHERE NOT EXISTS (SELECT 1 FROM guests g WHERE g.id = k.guest_a_id)
--            OR NOT EXISTS (SELECT 1 FROM guests g WHERE g.id = k.guest_b_id);
--       (same shape for seating_rules, guest_link_resends,
--        seat_hold_requests, and bookings vs seats/guests.)
-- - POST-MIGRATION check: bookings whose event_id stayed NULL
--   (seat AND guest both gone — fully orphaned rows the backfill
--   could not place) must be 0; if not, they are listed by
--     SELECT id, guest_id, seat_id FROM bookings WHERE event_id IS NULL;
--   and need a host decision (delete, or re-point by hand).
--
-- SQLite dialect, executed verbatim on Postgres too (the runner
-- translates `?` -> `$n` only; this file has no parameters).

-- Unique (id, event_id) targets for the composite FKs below.
-- IF NOT EXISTS: 010 is re-runnable when its version record is
-- removed by hand (the same re-apply maneuver the 003/005/008
-- tests use); the indexes are the only statements that would
-- collide with themselves on a re-run.
CREATE UNIQUE INDEX IF NOT EXISTS uq_guests_id_event ON guests (id, event_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tables_id_event ON tables (id, event_id);

-- seats: same columns, plus UNIQUE (id, event_id) and the composite
-- FK that ties a seat's table to its own event. booked_by /
-- held_by intentionally have NO FK here (see header: NOT DONE).
CREATE TABLE seats_new (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'FREE',
  held_by_guest_id TEXT,
  hold_expires_at TEXT,
  booked_by_guest_id TEXT,
  UNIQUE (id, event_id),
  FOREIGN KEY (table_id, event_id) REFERENCES tables (id, event_id) ON DELETE CASCADE
);
INSERT INTO seats_new (id, table_id, event_id, label, status, held_by_guest_id, hold_expires_at, booked_by_guest_id)
  SELECT id, table_id, event_id, label, status, held_by_guest_id, hold_expires_at, booked_by_guest_id FROM seats;

-- bookings: same columns + event_id (backfilled from the seat's
-- event, falling back to the guest's event), plus the two composite
-- FKs. References seats_new here — the FK follows the rename below.
CREATE TABLE bookings_new (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL UNIQUE REFERENCES seats_new(id),
  meal TEXT,
  created_at TEXT NOT NULL,
  event_id TEXT,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (seat_id, event_id) REFERENCES seats_new (id, event_id)
);
INSERT INTO bookings_new (id, guest_id, seat_id, meal, created_at, event_id)
  SELECT b.id, b.guest_id, b.seat_id, b.meal, b.created_at, COALESCE(s.event_id, g.event_id)
  FROM bookings b
  LEFT JOIN seats_new s ON s.id = b.seat_id
  LEFT JOIN guests g ON g.id = b.guest_id;
DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;
DROP TABLE seats;
ALTER TABLE seats_new RENAME TO seats;
CREATE INDEX IF NOT EXISTS idx_seats_event_status ON seats(event_id, status);
CREATE INDEX IF NOT EXISTS idx_seats_held_by ON seats(held_by_guest_id);
CREATE INDEX IF NOT EXISTS idx_bookings_guest ON bookings(guest_id);

-- keep_apart: same columns, plus composite FKs to guests (CASCADE:
-- deleting a guest deletes rules naming them; see header).
CREATE TABLE keep_apart_new (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_a_id TEXT NOT NULL,
  guest_b_id TEXT NOT NULL,
  FOREIGN KEY (guest_a_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (guest_b_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE
);
INSERT INTO keep_apart_new (id, event_id, guest_a_id, guest_b_id)
  SELECT id, event_id, guest_a_id, guest_b_id FROM keep_apart;
DROP TABLE keep_apart;
ALTER TABLE keep_apart_new RENAME TO keep_apart;
CREATE INDEX IF NOT EXISTS idx_keep_apart_event ON keep_apart(event_id);

-- seating_rules: same columns, plus composite FKs to guests (CASCADE).
-- guest_b_id is NULL for vip_near_stage; a NULL FK column skips the
-- check (MATCH SIMPLE), which is exactly the intended semantics.
CREATE TABLE seating_rules_new (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  guest_a_id TEXT NOT NULL,
  guest_b_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (guest_a_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (guest_b_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE
);
INSERT INTO seating_rules_new (id, event_id, kind, guest_a_id, guest_b_id, note, created_at)
  SELECT id, event_id, kind, guest_a_id, guest_b_id, note, created_at FROM seating_rules;
DROP TABLE seating_rules;
ALTER TABLE seating_rules_new RENAME TO seating_rules;
CREATE INDEX IF NOT EXISTS idx_seating_rules_event ON seating_rules(event_id);

-- guest_link_resends: same columns, plus composite FK to guests (CASCADE).
CREATE TABLE guest_link_resends_new (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  method TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE
);
INSERT INTO guest_link_resends_new (id, event_id, guest_id, method, requested_at)
  SELECT id, event_id, guest_id, method, requested_at FROM guest_link_resends;
DROP TABLE guest_link_resends;
ALTER TABLE guest_link_resends_new RENAME TO guest_link_resends;
CREATE INDEX IF NOT EXISTS idx_resends_event ON guest_link_resends(event_id);

-- seat_hold_requests: same columns, plus composite FKs to guests and
-- seats (CASCADE both ways: a request dies with its guest or seat).
CREATE TABLE seat_hold_requests_new (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decision_reason TEXT,
  FOREIGN KEY (guest_id, event_id) REFERENCES guests (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (seat_id, event_id) REFERENCES seats (id, event_id) ON DELETE CASCADE
);
INSERT INTO seat_hold_requests_new (id, event_id, guest_id, seat_id, status, created_at, decided_at, decision_reason)
  SELECT id, event_id, guest_id, seat_id, status, created_at, decided_at, decision_reason FROM seat_hold_requests;
DROP TABLE seat_hold_requests;
ALTER TABLE seat_hold_requests_new RENAME TO seat_hold_requests;
CREATE INDEX IF NOT EXISTS idx_hold_requests_event ON seat_hold_requests(event_id, status);
