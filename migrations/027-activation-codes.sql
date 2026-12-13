-- 027-activation-codes.sql — access-control slice 6: manual
-- activation one-time codes + payment-confirmation requests.
--
-- NUMBERING: 026 is reserved for atlas W2-04 (slice 5 manifest);
-- this slice takes 027. Renumber reconciliation is the
-- coordinator's at push time (push order slice 0 → … → 5 → 6).
--
-- v1 payment reality (slice B): money arrives by InstaPay, bank
-- transfer, Fiverr or PayPal and a HUMAN confirms it — never a
-- screenshot as proof, no provider integration, nothing sent
-- automatically. The operator then generates a one-time code
-- bound to one account + one event (step-up + typed reason +
-- audit, slice 4 surface); the host redeems it and exactly that
-- event opens.
--
-- activation_codes: code_hash is SHA-256 of the normalised code —
-- the plaintext exists once, in the operator's response, and is
-- never stored, logged or audited. The code carries enough
-- entropy (16 chars, unambiguous alphabet) that a fast hash is
-- the right tool; guessing is rate-limited at the route and a
-- wrong binding answers generically. status: issued | redeemed |
-- revoked (expiry is expires_at, derived — never a stored state
-- that can disagree with the clock). One live code per event is
-- enforced in the issue transaction (a re-issue revokes the
-- previous issued code), not by a partial unique index, so the
-- SQLite/Postgres dialect stays identical.
--
-- activation_requests: the host's "I have paid — please confirm"
-- signal. A channel + optional note (a transfer reference the
-- host types), NEVER an uploaded screenshot: proof is money
-- arriving, checked by a person. status: awaiting | code_issued
-- | redeemed | cancelled. The awaiting state is what the funnel
-- screen renders; it blocks nothing — the draft stays editable.
--
-- Both tables are money-trail: they join BACKUP_TABLES. Additive
-- only; flag off = routes refuse, rows stay harmless.
CREATE TABLE IF NOT EXISTS activation_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES host_accounts(id),
  event_id TEXT NOT NULL REFERENCES events(id),
  channel TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activation_requests_event ON activation_requests(event_id, status);
CREATE INDEX IF NOT EXISTS idx_activation_requests_status ON activation_requests(status, created_at);
CREATE TABLE IF NOT EXISTS activation_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES host_accounts(id),
  event_id TEXT NOT NULL REFERENCES events(id),
  request_id TEXT REFERENCES activation_requests(id),
  guest_cap INTEGER NOT NULL,
  channel TEXT NOT NULL,
  price_minor INTEGER,
  currency TEXT,
  status TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  redeemed_at TEXT,
  redeemed_pass_id TEXT REFERENCES event_passes(id)
);
CREATE INDEX IF NOT EXISTS idx_activation_codes_event ON activation_codes(event_id, status);
CREATE INDEX IF NOT EXISTS idx_activation_codes_account ON activation_codes(account_id, status);
