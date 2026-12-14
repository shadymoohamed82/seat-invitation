-- 035-team-workspaces.sql — team/companies foundation (next round
-- slice 3; design: docs/team-workspaces-design.md).
--
-- ADDITIVE ONLY, flag OFF by default (TEAM_WORKSPACES=on engages;
-- src/lib/shared/team-mode.ts). A workspace is the OPTIONAL company/
-- team entity: events.workspace_id NULL = personal event, exactly
-- today's product. No existing event is migrated or re-owned;
-- owner_account_id stays the event owner forever. The client label
-- (029) is untouched: a label is a tag, a workspace has members.
-- Shape mirrors Better Auth's organization/member/invitation
-- (MIT; study, never copy) so a later auth-round mapping is a
-- rename, not a remodel. Rollback = flag off, tables dormant;
-- no down-migration drops membership data.
--
-- Isolation by shape: every read joins workspace_members on the
-- caller's account id; membership grants access only to events
-- whose workspace_id names that workspace. Invite tokens are
-- stored as SHA-256 hashes only (256-bit, shown once, host sends
-- the link themselves — no automatic sending, ever).
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES host_accounts(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  account_id TEXT NOT NULL REFERENCES host_accounts(id),
  role TEXT NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_workspace_members_account ON workspace_members(account_id);
CREATE TABLE IF NOT EXISTS workspace_invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  role TEXT NOT NULL CHECK (role IN ('admin','member','viewer')),
  token_hash TEXT NOT NULL UNIQUE,
  bound_email TEXT,
  invited_by_account_id TEXT NOT NULL REFERENCES host_accounts(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  accepted_by_account_id TEXT REFERENCES host_accounts(id),
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_workspace_invites_workspace ON workspace_invites(workspace_id);
CREATE TABLE IF NOT EXISTS workspace_audit_log (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  actor_account_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_account_id TEXT,
  event_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspace_audit_workspace ON workspace_audit_log(workspace_id, created_at);
ALTER TABLE events ADD COLUMN workspace_id TEXT REFERENCES workspaces(id);
CREATE INDEX IF NOT EXISTS idx_events_workspace ON events(workspace_id);
