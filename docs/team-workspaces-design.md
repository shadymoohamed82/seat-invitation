# Team / Companies Foundation — Design on Paper (Slice 3, next round)

Base: live head f6d5436 (tree c01499e), CI #201 green. Migrations 000–034 gapless; this slice adds 035.
Status: SHIPPED DEFAULT-ON (activate slice A, 2026-12-17): unset `TEAM_WORKSPACES` = on; explicit `off`/`0`/`false` rolls back (routes 404, tables dormant). Invite accept = bound token + matching signed-in email (no verified-email gate — no verification flow exists; nothing is sent automatically).
Flag off = zero behaviour change, proven by tests/team-wiring.test.ts: team routes and /team answer 404, no home entry, `authorizeEvent` never resolves a team caller. Flag on: routes/UI wired, team caller last in precedence behind owner/secret/helper, deny-by-default matrix, cookie-auth CSRF, door-PIN stays owner-only inside settings.

## 1. What exists today (verified in tree)
- Identity: `host_accounts` (email+password, per-device sessions); Better Auth staged, flag OFF, mapped onto our tables (034). `host_accounts.id` is identity forever.
- Per-event authority (`src/lib/auth-middleware.ts`, EVENT_PERMISSIONS): host (owner account / 256-bit management link / demo explore) = everything; helper (one per event, secret) = view/manage/settings, CANNOT delete event, name a helper, regenerate secret, use recovery, read audit, change door PIN (route-enforced), or use AI. Door = PIN, event-scoped, read-only check-in. Guest = token, own record only.
- Isolation: `events.owner_account_id`; a signed-in non-owner falls through to secret/helper checks and is otherwise nobody. Client label (029) = private tag, grants nothing, deliberately NOT a company entity.
- Operator (D8 partial): `is_operator` DB-only flag (Shady alone), step-up stamp (025), grant/revoke/refund with reason+audit, counts-only reads. Passkey mandatory before lock enforces; lock flag OFF.

## 2. Proven-pattern search (study, never copy)
- Better Auth organization plugin (MIT, already our staged auth lib): organization/member/invitation tables, owner/admin/member roles, invitation expiry, custom roles. NOT adopted now: auth flag is OFF, its 35 endpoints + `sendInvitationEmail` hook widen surface and fight the no-automatic-sending constant; adopting it is an auth-round decision. Our tables deliberately mirror its shape (workspace≈organization, member, invitation) so a later mapping is a rename, not a remodel.
- Casbin / OpenFGA (Apache-2.0): policy engines for cross-service authz. Overkill for one DB + a fixed role matrix; a deny-by-default pure matrix (the existing EVENT_PERMISSIONS pattern) is smaller, testable, and already the house style. Revisit only if per-resource custom roles are ever sold.
- DDIA (Kleppmann): single-writer-per-aggregate thinking — membership row is the source of truth, checked server-side per request; no cached role claims in tokens (revocation = row delete, effective immediately, same as sessions).

## 3. Entity decision: workspace (company) vs client label
- **Workspace** = the company/team entity: owns memberships, optionally groups events. OPTIONAL BY DATA (house rule): `events.workspace_id IS NULL` = personal event, exactly today's product. No existing event is migrated, forced, or re-owned; `owner_account_id` stays the event's owner forever.
- **Client label stays** what it is: a private tag for an organizer serving many clients. Label ≠ workspace: a label grants nothing and has no members; a workspace grants its members scoped access to events explicitly assigned to it. An organizer can use both (label = which client, workspace = my team).
- One account may belong to many workspaces; one event belongs to at most one workspace. Assigning an event requires BOTH: caller owns the event AND is workspace owner (v1; admin-assign is a later, separately-reviewed widening — an admin must never pull someone else's event into a team).
- Entitlement unchanged: pass attaches to the EVENT, not the workspace/person (access design). Team membership never proves paid; management link never proves paid; guest/door never see price/lock/team.

## 4. Roles & permissions matrix (deny-by-default)
Workspace roles: `owner` > `admin` > `member` > `viewer`. Existing helper/door/guest/operator are NOT workspace roles and are unchanged.

Event actions (existing EventAction set + doorPin/recovery named explicitly):

| Action | WS owner | WS admin | WS member | WS viewer | Helper (today) | Event owner acct |
|---|---|---|---|---|---|---|
| view | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| manage (guests/seating/duplicate) | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| settings | ✓ | ✓ | — | — | ✓ | ✓ |
| ai | ✓ | ✓ | — | — | — | ✓ |
| export (CSV: phones + entry codes) | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| deleteEvent | ✓ | — | — | — | — | ✓ |
| manageDeputy | ✓ | — | — | — | — | ✓ |
| regenerateSecret | ✓ | — | — | — | — | ✓ |
| viewAudit | ✓ | — | — | — | — | ✓ |
| door PIN change | ✓ | — | — | — | — | ✓ |
| recovery | ✓ | — | — | — | — | ✓ |

Rationale: member ≈ helper-minus-settings (a colleague helping on the night, not reconfiguring it); admin runs the event day-to-day incl. AI budget, but credential/destructive/audit actions stay owner-only — same tightening precedent as helper in v2.11. Viewer = read-only (finance/HR observer). Unknown role/action = denied.

RoundPerm hardening (handler-proven in tests/roundperm-matrix.test.ts): export is its own action, never view — a viewer observes and never takes phones/entry codes home; the dashboard payload redacts guest token/entry code/phone/note/answers (and helper/resends) for a team viewer. A helper (team member or helper-link holder) duplicating an owned event, saving a template, or saving a hall does the organizer's work into the ORGANIZER's ownership — no host secret/recovery code is handed over and nothing survives their removal in their own account; template/hall curation is settings-level (member manage cannot snapshot or delete the library). Revocation is complete: removing or downgrading a member revokes, in the same transaction, the pending invites they minted that they could no longer create; an admin cannot revoke an admin-role invite they did not create; a non-owner member may leave (owner self-removal refuses — transfer is its own unbuilt ceremony).

Workspace actions: create (any signed-in account), rename/delete/transfer (owner only; delete refused while events assigned — unassign first, never cascade-delete events), invite (owner/admin, invited role strictly below inviter's; admin cannot invite admin/owner), revoke invite (owner/admin), remove member / change role (owner; admin may remove member/viewer only), assign/unassign own event (event owner + WS owner, §3), list members (any member), list workspace events (any member — only events assigned to THIS workspace).

## 5. Isolation model (absolute)
- Every query is scoped by membership: workspace reads join `workspace_members` on the CALLER's account id (from session, never request body). Non-member read = not-found shape (no existence leak), same as client-labels precedent.
- Team access to an event requires BOTH `events.workspace_id = W` AND an active membership row in W. Membership in W grants nothing on personal events, other workspaces' events, or the demo (demo never assignable).
- Role is read from the DB per check, never trusted from client/token; removal/role-change effective next request.
- IDOR/BOLA: workspace id, event id, invite id from the client are only ever lookup keys inside caller-scoped queries (guardrails §3). Cross-account attempts are denial-tested in this slice.
- Audit: workspace mutations (create/invite/accept/revoke/remove/role/assign/unassign) append to `workspace_audit_log` (actor account, action, target; no secrets/tokens/PII beyond account ids).

## 6. Invite flow — manual only, NO automatic sending (constant)
1. Owner/admin creates invite: role (below inviter), optional bound email, expiry 7 days. Server stores SHA-256 hash of a 256-bit token, returns the raw link ONCE.
2. The HOST sends it themselves (WhatsApp/email of their choice). The product sends nothing, ever — no email hook, no queue.
3. Accept requires a signed-in account; if an email is bound, the account email must match (note: legacy emails are unverified — binding is a speed-bump, the token is the credential; revisit when Better Auth email verification is live). Single-use enforced by atomic UPDATE (accepted_at IS NULL AND not revoked AND not expired → exactly one winner). Already-member accept = named refusal, invite not consumed.
4. Revoke anytime before accept; expired/revoked/used = same flat refusal (no oracle).

## 7. Operator D8 design (Shady alone — design only, no new code this slice)
- Sole cross-client exception. `is_operator` set by direct DB action only, never UI/API. Operator is NOT a workspace role and gains no team/event access through this module.
- Reads: counts/ledger/search only, no guest data (existing). Mutations: fresh step-up required (password today; passkey mandatory before lock enforces — password refused in enforcing stages, existing gate), reason required, every action audited (existing access_audit_log).
- Future D8 completion (own slice): operator passkey enrolment proof, workspace-level counts (members/events per workspace, still no guest data), break-glass event view ONLY with reason + audit + time-box, if ever approved by Shady. Not built here.

## 8. Thin slice built now (flag OFF)
- Migration 035 (additive): `workspaces`, `workspace_members`, `workspace_invites`, `workspace_audit_log`, `events.workspace_id` nullable FK + indexes. Rollback = flag off; tables dormant; no down-migration drops data.
- `src/lib/shared/team-mode.ts`: flag leaf (access-mode precedent; lib can read it later without importing a feature).
- `src/features/team/`: pure deny-by-default matrix (`permissions.ts`), scoped store + invite lifecycle + event assignment + `resolveTeamEventRole(accountId, eventId)` (`workspaces.ts`), public `index.ts` only.
- Wiring (premium slice 3): resolver moved to shared leaf `src/lib/shared/team-event-role.ts` (lib never imports a feature); `authorizeEvent` resolves role "team" + teamRole last in precedence; `/api/team/*` routes (account + CSRF, 404 while off, OpenAPI-excluded until the flag flips — Better Auth precedent); `/team` UI + minimal signed-in home entry (both absent while off).
- Tests: matrix deny-by-default, flag-off refusal, cross-account IDOR (read/list/assign/invite-accept/remove), invite single-use/expiry/revoke/role-cap, demo/personal-event isolation, migration gapless on scratch (suite setup migrates every test DB).

## 9. NOT done / next slices
Workspace rename/delete/transfer endpoints; member role-change endpoint (removal is wired); admin-assign; Better Auth organization-plugin adoption decision (auth round); operator D8 completion (§7); OpenAPI documentation of /api/team/* when the flag flips; pricing per seat/workspace (pricing DEFERRED 2026-12-23 until finished — design stays neutral). Member display names: members list shows role only until an account-name surface is designed (emails are not exposed to teammates).
