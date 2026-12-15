-- 041-fk-hot-indexes.sql — DB slice C audit (2026-12-15).
-- Foreign-key columns on hot paths that had no leading index, so
-- every lookup scanned the whole table across ALL events (measured
-- on a scratch SQLite DB seeded with 50 events / 1,000 tables /
-- 10,000 seats / 10,000 guests: EXPLAIN QUERY PLAN said SCAN for
-- each query below; after this migration each is a SEARCH):
--
-- 1. seats(table_id): seat lists join/filter by table; the
--    composite FK (table_id, event_id) had no index at all.
-- 2. seats(booked_by_guest_id): booking reads count/list a guest's
--    booked seats (booking.ts) and guest deletion clears by owner;
--    only held_by_guest_id was indexed.
-- 3. bookings(event_id): account export and per-event booking
--    reads filter by event; only guest_id was indexed.
-- 4. events(venue_id): venue usage/deletion checks scan events.
-- 5. guest_link_resends(guest_id): per-guest resend history and
--    guest-delete cascade scan the table.
-- 6. seat_hold_requests(seat_id): per-seat request checks and
--    seat-delete cascade scan the table.
-- Additive only; IF NOT EXISTS keeps re-runs and partially
-- migrated databases safe on both stores. Deploy must run
-- db:migrate (the code works without these, just slower).
CREATE INDEX IF NOT EXISTS idx_seats_table ON seats(table_id);
CREATE INDEX IF NOT EXISTS idx_seats_booked_by ON seats(booked_by_guest_id);
CREATE INDEX IF NOT EXISTS idx_bookings_event ON bookings(event_id);
CREATE INDEX IF NOT EXISTS idx_events_venue ON events(venue_id);
CREATE INDEX IF NOT EXISTS idx_resends_guest ON guest_link_resends(guest_id);
CREATE INDEX IF NOT EXISTS idx_hold_requests_seat ON seat_hold_requests(seat_id);
