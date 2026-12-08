-- 018-organizer-profile-fields.sql — organizer identity, step O4
-- (Phase 4, Direction 1+2).
--
-- WHAT IT DOES (additive only — new columns on organizer_profiles,
-- no row rewritten, no backfill):
--   * contact_whatsapp / contact_email — the contact split: O1
--     stored one free-text `contact`; O4 lets the host enter a
--     WhatsApp number AND/OR an email, each labelled. The old
--     `contact` column stays (a profile saved by O1 keeps its value;
--     the O4 editor passes it through unchanged and invites the host
--     to move it into the new fields).
--   * show_on_invitations — the organizer-level "show on
--     invitations" switch (per-event hide comes in O5). DEFAULT 1:
--     an organizer who filled in a profile wants it shown unless
--     they say otherwise; existing rows read as shown.
--   * default_venue_id / default_meal_options_json /
--     default_meal_options_ar_json / default_door_mode /
--     default_language — event defaults (starting values for new
--     events, NOT branding). NULL = "no default". The meal pair
--     mirrors events.meal_options / meal_options_ar (parallel
--     arrays, same order, "" = no Arabic name). No FK on
--     default_venue_id: a default that pointed at a deleted hall
--     must read as "no default", never fail the profile read — the
--     API validates the venue exists on write instead.
--
-- WIRING (not this step): these defaults are STORED here only. The
-- event-creation flow does not read them yet — see BUILD-NOTES.md
-- for the exact file/function where the wiring goes.
--
-- Same statement on both stores (SQLite + Postgres 16). ALTER TABLE
-- ADD COLUMN is valid on both; the runner executes one file on both
-- stores (the 016 rule — no per-store branching).
ALTER TABLE organizer_profiles ADD COLUMN contact_whatsapp TEXT;
ALTER TABLE organizer_profiles ADD COLUMN contact_email TEXT;
ALTER TABLE organizer_profiles ADD COLUMN show_on_invitations INTEGER NOT NULL DEFAULT 1;
ALTER TABLE organizer_profiles ADD COLUMN default_venue_id TEXT;
ALTER TABLE organizer_profiles ADD COLUMN default_meal_options_json TEXT;
ALTER TABLE organizer_profiles ADD COLUMN default_meal_options_ar_json TEXT;
ALTER TABLE organizer_profiles ADD COLUMN default_door_mode TEXT;
ALTER TABLE organizer_profiles ADD COLUMN default_language TEXT;
