-- 036-door-credential.sql — close-round security A.
-- The event id is NOT a door credential: it travels in public/general
-- guest links. Door APIs now require an independent 256-bit door
-- credential; only its SHA-256 hash is stored (NULL = none issued =
-- door fail-closed until the host creates a door link in Settings).
-- The optional door PIN remains an additional factor, never a
-- substitute. Demo event is exempt in code (public explore front
-- door, sample data only).
ALTER TABLE events ADD COLUMN door_credential_hash TEXT;
