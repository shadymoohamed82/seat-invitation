# Activation Journeys — E2E with core flags ON (slice C)

Scratch-only proof that the activation configuration works end to
end through the real route handlers, before any live flip. Base:
saas-a0f1848 tree + ux-merged overlay (= head 25f6181). No clients,
no live data, nothing sent automatically. Product code untouched by
this slice — tests + this doc only.

Run: `npx vitest run tests/activate-journeys.test.ts`
(9 tests; the file sets the flags itself per test and restores the
environment after, so it is safe inside the full suite).

## Flag configuration exercised

| Flag | Value | Why safe / why engaged |
|---|---|---|
| `ORGANIZER_ACCOUNT_AUTHORITY` | `on` | Subject of the slice: account + team roles are the only organizer authority; no host secret/recovery issued at creation; anonymous creation refused `ACCOUNT_REQUIRED`. |
| `TEAM_WORKSPACES` | `on` | Subject of the slice: workspace roles, deny-by-default matrix, viewer redaction, invite lifecycle. |
| `ACCESS_LOCK_MODE` | `shadow` | Evaluate + log would-blocks, block nothing (`src/lib/shared/access-mode.ts`). Shadow logs during the run (`access.shadow_would_block`, `ENTITLEMENT_REQUIRED` on guest/door, `DRAFT_LIMIT` on a second create) confirm the lock is observing — and that enforcing stages must NOT flip before passes/backfill exist, or guests/door would be refused by design. |
| `LINK_LIFETIME_MODE` | `shadow` | Same contract: observe, close nothing. |

Deliberately not engaged: `AUTH_BETTER_ENABLED` (external provider
setup), `PHOTO_OBJECT_STORAGE` (external R2 + payment method),
`AI_ORG_QUERY_PHRASING` / `AGENT_MODEL` (provider key + cost),
`AGENT_TOOLS` / `AGENT_AUTOMATION` (manual gate, own slices). MCP
has no flag. Canonical registry: `src/lib/shared/flag-registry.ts`.

## Journeys proven (route level, scratch SQLite)

1. **Register / login** — register signs in (`/api/auth/me`), logout,
   wrong password and unknown email both flat 401 (no enumeration),
   login returns with a fresh session.
2. **Wedding confirmation-only** — one general link, no hall, no
   meals, no QR; event born owned (`owner_account_id` set,
   `host_secret_hash`/`recovery_hash` NULL, `hostSecret`/
   `recoveryCode` null in the create response); guest RSVP →
   approval waiting state → host approves → simple-confirmation end;
   counts honest (3 confirmed people, 0 pending).
3. **Company flagship** — hall + meals + private links + QR door;
   guest import with phones; hold → confirm with meal; door
   credential minted by the owning account (fragment link, never
   query); wrong PIN refused `WRONG_PIN` before the code is judged;
   a real entry code scoped to a *different* event never enters
   there; QR scan enters once, duplicate scan returns the original
   `enteredAt`; forged door credential sync accepts nothing, real
   credential sync accepts the good scan and rejects the bogus code
   by name.
4. **Offline queue basics** — the real device outbox
   (`src/lib/checkin-queue.ts`) queues two scans offline, then
   `drainOutbox()` posts to the real `/api/checkin/sync` handler
   (fetch stubbed onto the route, no fake server): good scan acked
   and deleted, bogus code kept on device as `rejected` until the
   operator dismisses it — never silently dropped.
5. **Team** — workspace create, assign own event, email-bound viewer
   invite, accept (after the gap workaround below), replay refused
   404 (single-use), viewer payload redacted (guest `token`,
   `entryCode`, `phone`, `note`, `answers` all null; `deputy` null;
   `resends` empty), viewer export/manage/settings/door-credential
   all 403, pending invite revoke kills its token, member removal
   ends access on the very next request (event GET falls back to the
   public shape: no guests, no stats).
6. **Cross-account / cross-event denial** — outsider's list never
   contains the event; event GET is public-shape only; junk legacy
   `?host=` secret grants nothing under account authority; PATCH /
   door-credential / export / guest-import all 403; outsider cannot
   pull the event into their own workspace (flat 404).
7. **Guest/door never see price/lock** — invite payloads, RSVP,
   scan, wrong-PIN and sync responses all asserted free of
   price/entitlement/subscription/paywall/locked/activation-code
   language, with the lock in shadow.

## Gap found and fixed in the activation round

Team invites were un-acceptable by password-registered accounts
(`email_verified` gate, nothing set it). Fixed: the bound invite
token plus a signed-in account with the matching email proves
control for that invite; acceptance does not mark the mailbox
verified, wrong bound email is a flat 404 and does not consume
the invite. The journey tests now accept directly, no DB surgery.

## Not proven here

- Enforcing lock stages (`enforce-publish`/`enforce`) and link
  lifetime enforce — later flips, need passes/backfill first;
  shadow would-block logs above show what they would refuse.
- Provider sign-in (Google/Microsoft), passkeys, R2 photos, agent
  tools/automation/model — external/manual gates, own slices.
- Real-device door (dead Wi-Fi radio, camera) and live-site
  behaviour — scratch route-level proof only; live verification
  stays with the coordinator at flip time.
- Email delivery of anything — nothing is sent automatically, ever;
  invites remain links the organizer sends themselves.
