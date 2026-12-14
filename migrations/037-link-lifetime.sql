-- 037-link-lifetime.sql — market2 slice A.
-- Grandfather marker for link-lifetime enforcement: every event
-- that exists when this migration runs keeps its links exactly
-- as they are (DEFAULT 1 — no sudden lockout of a live night).
-- Events created after this code ships are written 0 by the
-- creation path and follow the persona-true lifetime policy
-- once LINK_LIFETIME_MODE=enforce. Any insert path that does
-- not name the column inherits 1, so an un-updated writer can
-- never accidentally subject an event to enforcement.
ALTER TABLE events ADD COLUMN link_lifetime_grandfathered INTEGER NOT NULL DEFAULT 1;
