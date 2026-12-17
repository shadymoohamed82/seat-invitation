-- 048-event-design-revisions.sql — S3 InvitationDesign persistence
-- (docs/invitation-design.md steps 1-2, 2026-12-17).
--
-- ADDITIVE ONLY: one new table, no existing row or column touched,
-- no backfill. An event with no rows here keeps reading its film
-- exactly as today; the guest renderer switch is a later slice.
-- Reversible: DROP TABLE event_design_revisions returns the schema
-- to 047 exactly (nothing else references it).
--
-- Append-only, hash-chained design history for one event. The
-- document (doc_json) is the InvitationDesignDoc the pure core
-- validates (src/lib/invitation-design.ts): allowlisted pattern +
-- exact shape/theme + film. Event content (names, date, invitation
-- text) is NOT in the document, so a design revision can never
-- rewrite the couple's words.
--
--   PRIMARY KEY (event_id, revision) — one row per version; a
--     concurrent append racing the same head loses on this key and
--     the store retries against the new head, never forks history.
--   UNIQUE (event_id, idempotency_key) — the durable replay anchor:
--     the same key can never write a second revision.
--   UNIQUE (event_id, hash) — the chain link is unique per event.
--   event_id FK ON DELETE CASCADE — deleting the event deletes its
--     design history (couple photos/story) with it; erasure also
--     deletes explicitly so its counts stay honest.
--   actor_account_id has NO foreign key on purpose: a team member
--     who authored a revision on another account's event may be
--     erased while the event lives; erasure anonymises the actor
--     to a constant instead of blocking or cascading.
--   source CHECK mirrors DesignRevisionSource in the pure core.
--
-- Same statements on both stores (SQLite + Postgres): TEXT/INTEGER/
-- CHECK/REFERENCES/UNIQUE are valid in both, IF NOT EXISTS keeps a
-- re-run after a partial failure safe, and the runner records this
-- file's sha256 checksum on apply. Deploy must run db:migrate
-- before the design API is used; until then only that new route
-- answers unavailable, nothing existing reads this table.
CREATE TABLE IF NOT EXISTS event_design_revisions (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  parent_hash TEXT,
  hash TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN (
    'human', 'agent-direction', 'example', 'restore')),
  actor_account_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  doc_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, revision),
  UNIQUE (event_id, idempotency_key),
  UNIQUE (event_id, hash)
);
CREATE INDEX IF NOT EXISTS idx_event_design_revisions_actor
  ON event_design_revisions(actor_account_id);
