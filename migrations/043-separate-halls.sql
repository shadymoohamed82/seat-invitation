-- 043-separate-halls.sql — E11 men/women separated halls.
--
-- ADDITIVE ONLY, three nullable columns + two indexes, no row
-- modified: every existing event reads hall_sections NULL = one
-- hall, exactly today's behaviour; every existing guest/table
-- reads section_id NULL = unassigned, which only matters once the
-- host opts an event into separated halls.
--
--   events.hall_sections TEXT — JSON pair [{id:'men',...},
--     {id:'women',...}] with each hall's own name (EN/AR), reception
--     time, gate and note (src/lib/shared/hall-sections.ts owns the
--     shape and validation; the column stores only validated JSON).
--   guests.section_id / tables.section_id — the one hall that
--     guest/table belongs to ('men' | 'women' | NULL unassigned).
--     No CHECK: pg-mem (the test Postgres) cannot parse CHECK in
--     ADD COLUMN, and one file must serve both stores — the app
--     validates every write (isHallSectionId) and readers treat an
--     unknown value as unassigned, never as a third hall.
--
-- Same statements on both stores (SQLite + Postgres); the runner
-- translates `?` -> `$n` for Postgres, these carry no parameters,
-- and its idempotent ADD COLUMN guard makes a re-run safe.
ALTER TABLE events ADD COLUMN hall_sections TEXT;
ALTER TABLE guests ADD COLUMN section_id TEXT;
ALTER TABLE tables ADD COLUMN section_id TEXT;
CREATE INDEX IF NOT EXISTS idx_guests_event_section ON guests(event_id, section_id);
CREATE INDEX IF NOT EXISTS idx_tables_event_section ON tables(event_id, section_id);
