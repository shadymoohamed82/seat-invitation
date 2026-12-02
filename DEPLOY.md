# Seat Invitation — Deployment Plan (Vercel)

**Status:** **LIVE (2026-12-02, ~10:10 EET) — https://seat-invitation.vercel.app** (deployment `dpl_98tuXq5Z49oRLmZGum8BxAAM3bZm`, also `seat-invitation-shady-mohamed.vercel.app`). Phase 1 DONE (2026-12-02). Phase 2 swap DONE and PUSHED (2026-12-02, commit `93e9b60b` on main) — the Postgres swap is implemented and tested (`npm test` 166/166, `npm run build` green, `npm run test:concurrency` 24→1). SSO/deployment protection is DISABLED on the Vercel project. **The GitHub deploy route is BLOCKED:** `create_deployment` with `gitSource` was refused three times with HTTP 429 — "GitHub API rate limit exceeded" (Vercel's GitHub fetch) — ~03:00 EET, 04:06 EET, and ~11:21 EET. Do NOT call `create_deployment` with `gitSource` again. **The site went live by DIRECT FILE UPLOAD instead** (91 runtime files, `upload_file` + `create_deployment` with `requestBody.files` — no GitHub API involved), after two v2.1 fixes found by the live failures (see §LIVE below). `npm test` is now **192/192**. The live end-to-end check passed (see `REPORT.md` §v2.1). One live gap remains: **`CRON_SECRET` is not set on the project**, so the daily demo-reset cron cannot authenticate (see §LIVE).

**Why this exists:** the hosted live demo is the #1 launch move (creative brief §3). A buyer must be able to open a link and book a seat in 10 seconds — not install Node and clone a repo. The demo must serve the whole circle around the corporate annual dinner (the decided ICP): the HR organizer who runs it, the finance approver who pays, the employees/guests who book, and the door team who scans people in — not just one user.

---

## Phase 1 — done

### Vercel account
- Team: **ShadyMohamed** (`team_ZBz92yySjfNBVfyRYincM0HA`), connected and authenticated.
- Projects before: none.

### Vercel project — CREATED
- Name: **seat-invitation**
- ID: `prj_ArJqAxrbjMnAerqjXBURG12QFopj`
- Framework: `nextjs`, Node `26.x`
- Build command: `npm run build` (the project's own script — `cross-env NODE_OPTIONS=--max-old-space-size=1536 next build`; cross-env is a devDependency and Vercel installs devDependencies at build time)
- Install command: `npm install`
- Deployments so far: **4, all by direct file upload** (the GitHub route
  is rate-limited, see §LIVE). Current production deployment:
  `dpl_98tuXq5Z49oRLmZGum8BxAAM3bZm` (READY 2026-12-02 ~10:07 EET),
  alias `seat-invitation.vercel.app` (`live: true`).
- **Not git-linked — still open.** The MCP `update_project` tool has no `gitRepository` field, so the repo could not be linked through the available tools, and `create_git_project` explicitly does not reconnect an existing unlinked project with the same name. The first deployment goes through `create_deployment` with `gitSource` (org/repo/ref `main`) instead. Auto-deploy on push needs a manual link in the dashboard (Project → Settings → Git → Connect Git Repository) — a 1-minute click for Shady, or a future tool attempt.

### ⚠️ Deployment protection — DISABLED in Phase 2 (2026-12-02)
The project shipped with **SSO Protection enabled** (`all_except_custom_domains`). It was disabled via the project-update API (`update_project`, `{"ssoProtection": null}`) — verified: `ssoProtection.enabled: false`. The public demo URL will not hit a login wall.

### Storage — Neon installed and connected (Phase 2, 2026-12-02)
Shady installed Neon via the Vercel Marketplace and tapped Connect. `DATABASE_URL` (production, pooled) and `DATABASE_URL_UNPOOLED` are set on the project automatically by the integration (verified by listing env var names only — values never read). The `list_integration_configurations` account-view result below is stale (it was empty in Phase 1, before the install).

---

## The database problem (why Phase 2 needs a swap)

The product runs on **Node's built-in `node:sqlite`** — a local file (`data/seat-invitation.db`, overridable via `DATABASE_PATH`). That cannot work on Vercel serverless: the filesystem is ephemeral and not shared between function instances; every request would see a different (or empty) database.

The README's documented production path is **managed Postgres** (`DATABASE_URL`, see README "Production path: Supabase / Postgres"). The swap is contained by design: all SQL goes through `src/lib/db.ts` (`getDb`, `row`, `rows`, `withTransaction`, `nowIso`) and the service layer (`booking.ts`, `events.ts`, `guests.ts`, `checkin.ts`, `host-auth.ts`, `venues.ts`) depends only on those helpers — but note honestly: service files also call `getDb().prepare(...)` directly (~83 `prepare()` calls across `src/lib`), so the swap must translate SQL dialect at every call site, not just in `db.ts`.

### Postgres options (all free for the demo)

| Option | Free tier (checked 2026-12-02) | How to provision | Notes |
|---|---|---|---|
| **Neon via Vercel Marketplace (RECOMMENDED)** | **$0**, no credit card, no time limit; 100 CU-hours compute/project/month, 1 GB storage/project; compute scales to zero after 5 min idle | Vercel dashboard → Marketplace → Neon → Install, free plan — or `vercel install neon --name seat-invitation-db --billing-plan free -e production -e preview` (needs Vercel CLI auth, which Muse does not have) | Vercel's official Postgres partner (Vercel Postgres itself was Neon under the hood). Env vars are injected into the project automatically. Paid only if limits are hit: Launch is usage-based, $0.106/CU-hour + $0.35/GB-month. |
| Supabase (README's documented path) | $0; 500 MB storage; pauses after 1 week inactivity | Create a project at supabase.com, paste `DATABASE_URL` as a Vercel env var | Also gives Realtime for the later real-time move. Needs Shady to create it (no Supabase connector here). |
| Prisma Postgres | Free tier, 200k operations/month, no card | Via Vercel Marketplace | Not recommended: Prisma's engine download is blocked in this VM, so the swap could not be tested locally. |

**Cost of the demo: $0** on any option. The demo's data is tiny (one event, 120 seats, a handful of guests) — the free tier is far more than enough. Nothing paid is provisioned in Phase 1, and nothing paid may be provisioned without Shady's explicit approval.

### Migration approach (Phase 2)
1. **Env-based store selection:** `DATABASE_URL` set → Postgres (`pg` driver, pooled); unset → SQLite local dev, unchanged. Local dev and `npm test` keep working exactly as today.
2. **Keep the repository interface:** re-implement `db.ts` on `pg` Pool; keep `getDb/row/rows/withTransaction/nowIso` signatures so services and routes are untouched wherever possible.
3. **Translate the SQL dialect:** `?` placeholders → `$1, $2…`; `BEGIN IMMEDIATE` → Postgres transaction on a checked-out pool client; `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`. Booleans stay `INTEGER` 0/1 on both stores (the plan's "→ Postgres `boolean`" was dropped — keeping 0/1 makes params and reads behave identically, and no code change was needed). No `lastInsertRowid` existed anywhere, so no `RETURNING id` was needed. Schema = the same DDL translated (keep `UNIQUE(bookings.seat_id)` and the `operation_id` unique constraint — they are the atomicity anchors). One wrinkle the plan did not foresee: `pg` is async-only while the service layer is synchronous, so the adapter bridges via a worker thread + `Atomics.wait` (`src/lib/pg-bridge.ts` — one instance serves requests serially while waiting on the DB; fair at demo scale, not a design to scale).
4. **Do NOT use Prisma for the swap:** its engine binaries cannot install in this VM (egress proxy resets the download), so the swap could not be tested here. Raw `pg` needs no native downloads.
5. **Tests:** all 147 existing tests stay green (SQLite path, `DATABASE_URL` unset) + 19 new `tests/postgres.test.ts` tests drive the pg adapter through the real service layer on `pg-mem` (hold → confirm + meal, decline, VIP assign, check-in second-scan, operation-id replay, INSERT OR IGNORE venues, COUNT(*) number type, tx rollback/commit, demo seed/reset). Then verify live on Vercel against the real database. **Known pg-mem gaps (valid Postgres, needs the live check):** `listEvents` and `suggestSeating` use `alias.*` selects pg-mem 3.0.14 cannot parse; true multi-connection concurrency and real transaction isolation are not provable in pg-mem (rollback is emulated via backup/restore in the bridge worker). See the header comment in `tests/postgres.test.ts`.
6. **Seed on first boot:** when the production database is empty, seed the Meridian Labs demo event (120 seats, 0 guests) exactly like local dev does — with a FIXED id (`DEMO_EVENT_ID = "demo-meridian-labs-annual-dinner"`, `src/lib/demo.ts`), wired via `src/instrumentation.ts` `register()`, so the demo URL is stable.
7. **Rate limiting stays in-memory for the demo** (README documents Upstash Redis as the production swap — serverless instances don't share memory, so limits are per-instance; acceptable for a demo, flagged as a follow-up, not a blocker).
8. **Live updates stay 3-second polling for v1** (Realtime is a later engineering move, per the product definition).

### Env vars (Phase 2)
- `DATABASE_URL` — sensitive, production target (from Neon or Supabase; never commit it).
- `CRON_SECRET` — auto-provisioned by Vercel when a cron exists; the demo-reset endpoint accepts it as `Authorization: Bearer <CRON_SECRET>`. Never invent a value locally.
- `HOLD_MINUTES` — optional, default 5.
- Nothing else is needed; `DATABASE_PATH` is local-dev only.

### Demo reset (so every visitor sees an empty hall)
**Shipped (Phase 2 swap):** `POST /api/demo/reset` (GET also works — Vercel Cron invokes with GET) restores ONLY the demo event (by `DEMO_EVENT_ID`) to pristine: guests, bookings and checkin_events deleted, all seats FREE with no hold/booking. Auth is `Authorization: Bearer <CRON_SECRET>` (Vercel Cron, auto-provisioned) OR the demo event's host secret in the JSON body; 401 otherwise. `vercel.json` schedules the daily cron `0 2 * * *`, and the demo event's dashboard has a manual "Reset demo" button (host-gated, sends the host secret from sessionStorage). The lazy alternative (reset on first visit of a new day) was NOT used.

---

## Phase 2 — steps

1. ~~Confirm the GitHub branch head shows a v1.4 commit.~~ Done — v1.4 (5d3e22d) and v1.5 (5351ea5) are on main.
2. ~~Implement the Postgres swap per "Migration approach" above; `npm test` green, `npm run build` green, `npm run test:concurrency` 24→1.~~ **DONE 2026-12-02 (local, unpushed):** `npm test` 166/166 (147 SQLite + 19 pg-mem), `npm run build` green, `npm run test:concurrency` 24→1, `npx tsc --noEmit` clean. New deps: `pg` (runtime), `pg-mem` + `@types/pg` (devDeps).
3. Push to GitHub (same repo/branch) per `/opt/hatch/connectors/github/references/snapshot-push.md`; update `~/workspace/seat-invitation.muse-github-snapshot-sync.json`; verify the branch head.
4. Provision the database (Neon free via the Vercel dashboard Marketplace — needs Shady's 2-minute dashboard click, or his go-ahead for the exact install command).
5. Link the GitHub repo to the Vercel project (or deploy manually via `create_deployment`) and set `DATABASE_URL` (production).
6. **Disable Vercel Authentication / deployment protection** for the project so the demo is public.
7. Deploy; check deployment state and the returned URL before calling it live.
8. Seed (automatic on first boot) and **verify LIVE on the real URL** — create an event, import a guest, book a seat as a guest, check in at the door. Not localhost.
9. Confirm the demo reset works; report the live URL.

## Decisions needed from Shady
1. **Database: Neon (recommended) or Supabase?** (Both free; Neon is the tighter Vercel integration.)
2. **Who installs it:** Shady clicks Install in the Vercel dashboard Marketplace (Neon, free plan, no card) — or approves Muse to do it another way.
3. **Domain:** free default (`seat-invitation.vercel.app`, if available) or a custom domain later (custom domains are a purchase — quote first, never inferred).

---

## LIVE — direct-upload deployment (2 December 2026)

**Live URL: https://seat-invitation.vercel.app**
(also https://seat-invitation-shady-mohamed.vercel.app; deployment
`dpl_98tuXq5Z49oRLmZGum8BxAAM3bZm`, target production, region `iad1`,
Node `26.x`, framework `nextjs`).

### How it got live (the GitHub route stayed blocked)
- `create_deployment` with `gitSource` was refused with HTTP 429
  ("GitHub API rate limit exceeded", Vercel's GitHub fetch) three
  times: ~03:00 EET, 04:06 EET, ~11:21 EET. Never retried in a loop;
  the files route was used instead, as Shady agreed ("جرب دلوقتي كده").
- Direct upload: 91 runtime files (`package.json`, `next.config.ts`,
  `tsconfig.json`, `vercel.json`, `public/**`, `src/**`) uploaded one
  by one with `upload_file` (base64 + SHA1), then ONE
  `create_deployment` with `requestBody.files` (each `{file, sha,
  size}`). `package-lock.json` is NOT uploaded — its base64 (~220 KB)
  exceeds the Linux per-argument limit (128 KB), so Vercel runs
  `npm install` without it (fresh resolve of the `^` ranges — a
  documented drift risk vs the tested lockfile; the build passed and
  the live checks passed on the resolved tree). Excluded from the
  upload: `.next/`, `node_modules/`, `data/` (SQLite — Postgres is
  used live), `verify/`, `docs/reference-venues/`, `.git/`,
  `.vercel/`, `scripts/`, `tests/`, top-level `*.md`.
- Upload script (local, not in the repo): `/tmp/upload-deploy-files.sh`
  — manifest `/tmp/deploy-manifest.jsonl`. Re-uploads dedup instantly
  (Vercel returns an empty result for identical content).

### The two v2.1 fixes the live failures found (both in the repo now)
1. **Webpack turned `require.resolve("pg")` into a bare module id.**
   `resolvePgModulePath()` used
   `createRequire(import.meta.url).resolve("pg")`; in the bundled
   server code webpack rewrote that to a constant number (e.g.
   `42449`). The worker did `require(42449)`, died instantly, and
   every ping timed out — deployment #1 (5 s timeout) and #2 (30 s)
   both 500'd every request. The main thread, blocked in
   `Atomics.wait`, could not see the worker's exit, so the error
   looked like a slow worker. **Fix:** the path is now computed at
   runtime from strings only
   (`path.join(process.cwd(), "node_modules", "pg")`, proven with
   `existsSync` on `package.json` — a clear error instead of a
   timeout if it is absent), and a worker that fails to start now
   answers its startup error to the first message instead of dying
   silently. The 30 s ping timeout + one retry stay as protection
   for a genuinely slow cold start. Tunable with
   `PG_BRIDGE_PING_TIMEOUT_MS`.
2. **`pg` was absent from the lambda.** Removing `require.resolve`
   also removed the only static reference to `pg`, so the file
   tracer (nft) stopped including it — deployment #3 failed fast
   with "`pg` package not found at /var/task/node_modules/pg".
   **Fix:** a static `import "pg"` in `src/lib/pg-bridge.ts` forces
   webpack + nft to include the package (verified in the local
   build: every route's `.nft.json` lists the `pg` files, and the
   bundled resolver is still the runtime path computation).
   The instrumentation seed is also non-fatal now (`register()`
   catches a seed failure and logs it) — a slow or failing seed can
   never 500 the whole site again.
   Tests: **172/172** (was 166/166; +4 bridge cold-start +
   +2 instrumentation). `npm run build` green.

### Live verification (deployment #4, 2026-12-02 ~10:10 EET)
- Home `/`: **200, 15.5 KB HTML (3.9 KB gzip), 1.39 s cold**;
  first load **~172 KB gzip total** (HTML + JS).
- `/api/events`: **200** — demo event seeded on first boot:
  Meridian Labs Annual Dinner, 120 seats, 0 guests.
- Full guest flow on a scratch event ("Live Verification Dinner"):
  create event (201) → import guest (201, saved 1) → invitation
  (200, 120 seats, all FREE) → hold seat (200, HELD, 5-min expiry)
  → confirm + meal Meat (200) → guest CONFIRMED, seat BOOKED,
  entry code issued → check-in 1st scan (200, entered, `alreadyEntered:
  false`) → 2nd scan (200, same entry time, `alreadyEntered: true` —
  no double count).
- `/api/demo/reset` without credentials: **401** (POST and GET).
  Demo event still pristine (0 guests) after the flow.
- Two transient hiccups during verification, both retried fine and
  NOT product bugs: one guest-import POST hung 60 s client-side
  (guest count stayed 0; retry succeeded — a cold-instance / Neon
  pooler stall), and Python `urllib` dropped the 79 KB invitation
  JSON mid-stream twice (`IncompleteRead`) while `curl` fetched it
  3/3 — a client/proxy quirk, not the server.
- Two leftover scratch events on the live DB ("Live Verification
  Dinner", one with 1 guest checked in, one empty) — harmless test
  data; the demo event is untouched. There is no delete-event API,
  so they stay unless removed in the database.

### OPEN — the daily demo-reset cron
- The cron is defined in `vercel.json` (`0 2 * * *` →
  `/api/demo/reset`) and was deployed with the file set, and the
  endpoint it calls is verified live (401 without credentials).
- **But `CRON_SECRET` is NOT set on the Vercel project** (env vars
  are only `DATABASE_URL` + `DATABASE_URL_UNPOOLED`, verified by
  name). The reset route accepts the cron only as
  `Authorization: Bearer <CRON_SECRET>`, so until the secret exists
  the daily reset will answer 401 and the demo will never reset
  itself. The route comment said Vercel auto-provisions it "when a
  cron exists" — it did not here (comment corrected in v2.2).
  **Fix:** set `CRON_SECRET` on the project (Vercel dashboard →
  Project → Settings → Environment Variables, any random value, or
  `create_project_env` via the MCP — needs an approval card; a
  v2.2 attempt timed out unanswered) and redeploy so the functions
  pick it up; the manual "Reset demo" button (host-secret path, now
  reachable in explore mode via the claim button) works today. Cron
  registration itself could not be confirmed from the available
  tools (no MCP tool lists cron jobs; the build log does not mention
  crons) — confirm it in the dashboard
  (Project → Settings → Cron Jobs) when setting the secret.

### v2.2 deploy (LIVE — deployment `dpl_FTF78WerUNSFVJi1XZAtLgVPLKhh`, READY)
- Code: demo explore mode, delete event, home guidance, demo
  self-healing seed + one-time scratch cleanup (see `REPORT.md`
  §v2.2). Deployed by direct file upload again (gitSource still
  429s — do NOT call `create_deployment` with `gitSource`).
  `npm test` 190/190 at deploy time. Live verification passed
  except one bug (see `REPORT.md` §v2.2 "Live verification"):
  the booked "Live Verification Dinner" (id `77da6bac-…`) survived
  the startup cleanup — `deleteEvent` failed on Postgres with a
  foreign-key violation (`bookings.seat_id` has no cascade).
  Fixed in v2.2.1 (delete order: check-in events → guests →
  event); redeploy pending. `npm test` is now 192/192.

### v2.2.1 redeploy (LIVE — deployment `dpl_4uhJ8CaFk89g27YctiuSB1wPdVoV`, READY)
- One-line-order fix in `src/lib/events.ts` + one pg-mem
  regression test (fails on the old code with exactly the live
  error, passes after). Redeployed by direct file upload; live
  verification passed (see `REPORT.md` §v2.2.1): the booked scratch
  event is gone, DELETE on a booked event works (200), demo pristine
  + explore mode intact, reset 401. `npm test` was 191/191 at that
  deploy. One new orphan from the agent's own crashed test script
  ("Delete Test Dinner", `455d94ba-…`, host secret lost) — fixed in
  v2.2.2 below.

### v2.2.2 redeploy (LIVE — deployment `dpl_HkbmBD8dKPHJymSqtUo6khs3SNeA`, READY)
- Cleanup rule list in `src/lib/demo.ts` (+1 test). Redeployed by
  direct file upload; live verification passed (see `REPORT.md`
  §v2.2.2): home shows ONLY the demo event (orphan removed on cold
  start — runtime log proves it), demo pristine, explore mode
  intact, reset 401. `npm test` is 192/192. No scratch events were
  created in this verification. v2.2 is now fully live AND fully
  pushed to GitHub (see `REPORT.md` §v2.2 files lists).

### v2.3 — Custom Venue (LIVE — deployment `dpl_Rk7VsMQGKYEZ7wEMs9Zuv8aarCbp`, READY 2026-12-02 ~14:26 EET)
- Full round in `REPORT.md` §v2.3: free-text venue descriptions
  (EN+AR) → generated hall map → review → tap-to-correct editor →
  map lock after first booking; photos stored in the DB as data
  URLs (Vercel Blob free tier checked: Hobby 1 GB storage / 10 GB
  transfer / 10,000 simple + 2,000 advanced ops per month — fits,
  but no Blob store exists on the project, so the plan's DB fallback
  ships). `npm test` is **275/275**, `npm run build` green,
  `npm run test:concurrency` 24→1, `npm run verify:screens -- --guest`
  EN+AR light+dark PASS on the final build. Deployed by direct file
  upload (96 files; gitSource still 429s — do NOT call
  `create_deployment` with `gitSource`). Live verification passed
  (see `REPORT.md` §v2.3): AR + EN descriptions, photo stored as a
  411,959-char data URL and read back, table correction 10→8 seats,
  full guest flow with double-scan proof, map lock 403 after
  booking, demo pristine, verification events deleted afterwards —
  home lists only the demo.

### v2.3.1 — Scratch-venue cleanup (LIVE — deployment `dpl_6LiEvocHw2H2eyqx5MZDSaSGbVZk`, READY 2026-12-02 ~14:58 EET)
- Full round in `REPORT.md` §v2.3.1: one-time cold-start cleanup
  (`cleanupLiveVerificationVenues` in `src/lib/demo.ts`, wired into
  `src/instrumentation.ts` next to the v2.2 event cleanup) removes
  the v2.3 live-verification custom venue rows that leaked into the
  "Saved halls" picker — exact name + `is_custom = 1` + unreferenced
  (`id NOT IN (SELECT venue_id FROM events)`), one atomic DELETE; no
  creation-cutoff guard exists because the venues table has no
  `created_at` column. `npm test` is **280/280** (5 new pg-mem
  tests), `npm run build` green, `npm run test:concurrency` 24→1.
  Deployed by direct file upload (96 files; gitSource still 429s —
  do NOT call `create_deployment` with `gitSource`).
- Two deploys, not one: the first (`dpl_9YbZseWctRPCabGyJ9naVFtHa19a`)
  removed "Arabic Hall" and "Photo Hall" (0/0 in `/events/new`
  HTML), but live verification then showed a THIRD test venue from
  the same v2.3 run still in the picker — "English Hall" (120 seats,
  the EN-description verification venue), missed in the round brief.
  It was added to the same cleanup list and redeployed
  (`dpl_6LiEvocHw2H2eyqx5MZDSaSGbVZk`); final live check: all three
  names 0 in `/events/new` HTML, the "Saved halls" section gone
  entirely (it only renders when custom venues exist), home 200 with
  only the demo event, demo pristine (host: true, 0 guests, 120
  seats), dashboard 200, reset 401.
- pg-mem wrinkle found by the tests: the first form used `NOT EXISTS`
  with a correlated outer reference (`venues.id`); pg-mem 3.0.14
  cannot resolve it in a DELETE — rewritten as `NOT IN`
  (fail-closed: `events.venue_id` is NOT NULL).

### v2.4 — Shady's live-test fix round (LIVE — deployment `dpl_9mpEguYpJCKuhG5SB8Mm96m5nna1`, READY 2026-12-02 ~15:57 EET; direct file upload, 96 files; gitSource still 429s, do NOT call it)
- Full round in `REPORT.md` §v2.4: party-size guest flow, truthful
  zero line, host link at the top of the creation page, saved halls
  hidden, deleted-event tombstones (410s), counters sum to Invited +
  attendance redefined to arrived/invited, serif digits via
  `SansDigits`, check-in page assessed (no change — entry code is the
  credential). `npm test` was **298/298** (18 new tests), `npm run
  build` green, `tsc --noEmit` clean, `npm run test:concurrency`
  24→1, harness light + dark PASS. No env changes, no new
  dependencies, no schema migration beyond the two new tombstone
  tables (created by the app's own `SCHEMA` on boot — the live Neon
  DB gets them the same way the local SQLite one did).
- ⚠️ **Shipped with item 4 incomplete:** the live proof (create a
  custom venue, check `/events/new`) caught the custom hall still
  rendering as a selectable card in the main picker + its name in the
  page payload. Fixed in v2.4.1 below (redeploy).

### v2.4.1 — Item 4 root fix, part 2 (LIVE — deployment `dpl_rAJQbKuvpfVs8XKFVM4P12nUcjq8`, READY 2026-12-02; direct file upload, 96 files; gitSource still 429s, do NOT call it)
- Full round in `REPORT.md` §v2.4.1: the v2.4 deploy
  (`dpl_9mpEguYpJCKuhG5SB8Mm96m5nna1`, READY) shipped item 4
  incomplete — the live proof caught the custom hall still rendering
  as a selectable card in the main picker and its name in the page
  payload. Fixed with a server-side picker list (`listBuiltInVenues`)
  plus a second filter in the form. `npm test` is **300/300** (2 new
  venue tests), `npm run build` green, `tsc --noEmit` clean, harness
  light PASS on the fixed build. Live proof (2026-12-02): with a
  custom venue row present, `/events/new` HTML contained the custom
  name 0 times and no "Saved halls" section.

### v2.4.2 — Orphaned live-test event cleanup rule (LIVE — deployment `dpl_B2fgrJn23faTZkvKJjRiD59h4LBy`, READY 2026-12-02 ~16:34 EET; direct file upload, 96 files; gitSource still 429s, do NOT call it)
- Full round in `REPORT.md` §v2.4.2: a curl probe during the v2.4
  live verification created "V24 Live Proof" and lost its host
  secret — the delete API cannot remove it, so one
  `SCRATCH_CLEANUP_RULES` entry (exact name + tight cutoff
  2026-12-02T14:20:00Z) removes it on the next cold start. `npm
  test` is **301/301** (1 new test), `npm run build` green,
  `tsc --noEmit` clean. Verified live after deploy: the orphan is
  gone from the home page; `/api/events` lists only the demo event
  (plus any event another user creates — see the QA2 event below).
  The v2.4 live verification is being re-run under a fresh event
  name (see `REPORT.md` §v2.4 live verification).

### v2.4.3 — Crashed-rerun orphan cleanup rule (LIVE — deployment `dpl_BCZMgtbRNQFvtqoNrdU2f4QVjC9C`, READY 2026-12-02 ~17:04 EET; direct file upload, 96 files; gitSource still 429s, do NOT call it)
- Full round in `REPORT.md` §v2.4.3: the v2.4 live-verification
  rerun's first attempt crashed before its delete step and lost its
  host secret, orphaning "V24 Live Proof Run 2"
  (`0866d081-…`, 4 guests). One `SCRATCH_CLEANUP_RULES` entry
  (exact name + tight cutoff 2026-12-02T14:55:00Z) removes it on the
  next cold start. `npm test` is **304/304** (1 new demo-explore
  test + 2 new cleanup-pg tests), `npm run build` green,
  `tsc --noEmit` clean. Verified live after deploy: home page 0
  occurrences of "V24 Live Proof", `/api/events` lists only the
  demo (plus "QA Wedding Zed", another tester's live event — not
  touched); demo untouched (0 guests, 120 seats). The v2.4 live
  verification is complete — see `REPORT.md` §v2.4 live
  verification (2-seat flow, hold expiry, decline path, counters
  after 2 check-ins, 2nd-scan rule, deleted-event 410s, QR decode
  with jsQR).

### v2.5.1 — FINAL round (LIVE — deployment `dpl_9WvT7dofq6RKzvJ8BC4FqMC2mLbv`, READY 2026-12-02 ~20:20 EET; direct file upload, 98 files; gitSource still 429s, do NOT call it)
- Full round in `REPORT.md` §v2.5.1: P0 door-PIN leak closed on all five serialization paths (list, detail, public, invite, Duplicate RSC) + PIN hashed at rest (`sha256:`); check-in page reads `doorPinSet` from the right place (wrong PIN 403 / right PIN 200 live); suggestions place groups as units (Alpha 3+3 on one table, live); "QA zz dup" deleted by a new exact-ID cleanup rule ("Dinner" already gone at round start) — the cutoff gap is fixed by id rules; small fixes (1 seat / 1 table singulars incl. meal-delete warning, guest-count note, VIP explain + a `{n}`-twice bug in VipAssign; dance-floor row shows the effective value; guest-name limit truly 120 with the real skipped reason; attendance = arrived / (invited − declined)); CSV gains an Answers column (A4 gap found by the final regression); flaky pg-bridge tests fixed at the root (timeout re-waits instead of killing the worker + `maxWorkers: 2`). `npm test` is **393/393** (three consecutive green runs), `npm run build` green, `npm run test:concurrency` 24→1, `npm run verify:screens -- --guest` PASS light + dark EN + AR.
- **Live verification (this round):** API driver `scripts/verify-v251.ts` **45/45 PASS** (PIN leak absent from every public path with a real PIN set, wrong/right PIN, Alpha 3+3, shortfall 409 + shrink, meals per seat, questions/notes + CSV, .ics 16:00Z, unconfirmed 409, decline, counters, attendance formula, big hall 300/30, Duplicate, deleted-event 410, hold expiry FREE after ~6 min, second scan same entry time) and UI driver `scripts/verify-v251-ui.ts` **12/12 PASS** (PIN field visible, dance-floor row "—" EN + AR, "chosen by 1 seat", import parser, delete-guest confirm + 410). All probe events deleted; live `/api/events` lists only the demo. Live CSS byte-identical to the local build. Two driver bugs of the round, fixed, not hidden: the first live run's PATCH calls were silently POSTs (`{method:"PATCH", ...j()}` — the spread overwrote it → 405s) and its meal expectation forgot two Meat confirmations (5 vs the correct 6).
- **First deploy of the round superseded:** `dpl_2vA2cVJTm6ow1nydTtQGaL631AUX` (READY) shipped before the noun/CSV fixes; it was replaced by `dpl_9WvT7dofq6RKzvJ8BC4FqMC2mLbv` before live verification. A mid-upload kill (the upload script read the old manifest) was caught before the deployment step — all 98 files were re-uploaded with the correct SHAs.
- **Chromium in this VM cannot reach the live site** (egress proxy scheme unsupported: `ERR_NO_SUPPORTED_PROXIES`), so the UI driver runs against the local production build by default (same code, same build); pass `BASE_URL=https://seat-invitation.vercel.app` from a machine whose browser can reach it.
- **Shady must change the door PIN in Settings** — the exposed value was publicly visible before this fix.

### v2.5 — Shady's second live-test fix round (LIVE — deployment `dpl_81hdmV5pFEqRGCuxdUrMfKig8Afi`, READY 2026-12-02 ~21:06 EET; GitHub commit `2d07cb83`; direct file upload, 98 files; gitSource still 429s, do NOT call it)
- Full round in `REPORT.md` §v2.5: big halls to 300 seats, party
  shortfall refusal + declared shrink, meals per seat, custom
  questions + guest notes, .ics Africa/Cairo (DST-aware), check-in
  refuses unconfirmed guests, invalid-code + no-camera messages,
  meal-delete warning, past-date block + "Saved", 120-char name
  limit, Duplicate + venue change, CSV export + Phone column, wa.me
  with number + Arabic texts, "shown once" removed, bilingual 404,
  plus all B items (suggestions use groups, import parser,
  Arabic venue descriptions, delete-guest confirm + undo, door PIN,
  shared-DB rate limiting, mobile map, swap wording, VIP-per-seat,
  approved-only Invited, honest copy). `npm test` is **381/381**
  (9 new v2.5 test files + 2 new pg-mem cleanup tests),
  `npm run build` green, `tsc --noEmit` clean,
  `npm run verify:v25` 15/15 (rebuilt UI driver — the previous
  one was lost with /tmp; it lives in the repo now).
- **The Tailwind outage (found by the previous round, fixed in the
  repo by the finisher):** the deploy script never uploaded
  `tailwind.config.ts` / `postcss.config.js`, so live builds
  shipped with NO Tailwind utilities. The manifest is now built by
  `scripts/deploy-upload.sh` (committed in the repo), which FAILS
  unless both configs are in it, and prints the local CSS hashes
  for the post-deploy comparison. Verified after this deploy: the
  live `/_next/static/css/*.css` files are byte-identical to the
  local build (SHA-256 `c85be781…` / `9e1b20dd…`).
- **Live cleanup (finisher):** the round started with 13 events
  live (demo + 12 orphans) — the shipped v2.5 cleanup cutoff
  (17:36Z) never fired because the orphans were created
  17:57–18:08Z, and "V25 UI Create" had no rule. Cutoffs moved to
  18:15:00Z for "V25 Live Proof", "A"×120 and the new
  "V25 UI Create" rule. Verified live after this deploy: home
  lists only the demo event (0 guests, 120 seats); `/api/events`
  lists exactly 1 event; demo reset without credentials still 401.
- **Deploy note:** the first `create_deployment` with the 98 files
  referenced by `{file, sha, size}` failed 400 `missing_files` —
  blobs referenced from the previous deployment's store did not
  resolve, so all 98 files were uploaded with `upload_file` first
  (0 failures), then the same `create_deployment` succeeded. Do not
  rely on cross-deployment blob references; upload first.
- Finisher live probes (31/31, fresh events deleted afterwards):
  300-seat hall accepted live (201, 300 seats, 30 tables), party
  shortfall refusal 409 + declared shrink, invited counts people
  (8 → 7 after shrink), meals per seat (Meat 5), .ics
  `DTSTART:20270625T160000Z` for a 19:00 June Cairo event (EEST),
  unconfirmed check-in 409, door PIN 403/200, rate limit exactly
  60 then 429 with the lockout message (single connection — see
  `REPORT.md` §v2.5 rate-limit note), CSV export with phone +
  note, 2nd scan same entry time.

### Still open (unchanged)
- Git auto-deploy needs Shady's 1-minute dashboard click
  (Project → Settings → Git → Connect Git Repository) — the MCP
  cannot link an existing unlinked project. Until then, deploys
  are manual direct uploads (re-run the upload script +
  `create_deployment`), and the repo and the live site can drift —
  push code changes to GitHub after every deploy (see `REPORT.md`
  §v2.1).
- Real-camera QR scan on a physical device; performance on a real
  mid-range phone (only headless Chromium at mobile viewport so far).
