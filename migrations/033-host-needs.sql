-- 033-host-needs.sql — Track B Slice 3: HN1 chasing + HN3 night report.
-- Per-guest chase facts, host-only: when the host tapped WhatsApp to
-- send the invite (invite_sent_at), when the guest's own link was
-- first opened (link_opened_at + throttled count — "link opened",
-- never claimed as "read"), and how many reminders the host tapped
-- (reminder_count beside the existing reminder_sent_at). Nothing
-- here sends anything: every message is the host tapping WhatsApp.
-- Additive only, same statements on SQLite + Postgres.
ALTER TABLE guests ADD COLUMN invite_sent_at TEXT;
ALTER TABLE guests ADD COLUMN link_opened_at TEXT;
ALTER TABLE guests ADD COLUMN link_last_opened_at TEXT;
ALTER TABLE guests ADD COLUMN link_open_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE guests ADD COLUMN reminder_count INTEGER NOT NULL DEFAULT 0;
