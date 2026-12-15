# Observability setup — Sentry + uptime (free tiers, Shady's 10 minutes)

Status: code hooks are in the repo and **OFF by default**. Nothing is
sent anywhere until Shady completes the two console setups below and
replies **done**. No paid services; both free tiers are enough at
launch scale, and events past quota are dropped, never billed.

## 1. Sentry (server error alerts) — free Developer plan

What it gives: an email when the server logs an error (`api.error`,
unhandled request errors), with route pattern, error code, scrubbed
message and deployed commit. Guest tokens, host secrets, PINs, phone
numbers and emails are redacted in code before sending
(`src/lib/sentry.ts`, tested); request bodies/headers/cookies are
never sent. Server errors only in v1 — no browser errors, no source
maps, no traces (that would need the `@sentry/nextjs` SDK, a separate
decision).

Steps (Shady, console only):

1. sentry.io → sign up (free **Developer** plan: 1 user, 5,000
   errors/month) → create project → platform **Node.js** (any name,
   e.g. `seat-invitation`).
2. Copy the **DSN** shown for the project
   (`https://<key>@o<org>.ingest.<region>.sentry.io/<project>`).
3. Vercel → project `seat-invitation` → Settings → Environment
   Variables → add `SENTRY_DSN` = the DSN, Production only.
   Optional: `SENTRY_ENVIRONMENT=production` (default already).
4. Redeploy (Deployments → ⋯ → Redeploy) so the variable is picked up.
5. Reply **done** — the team then verifies one deliberate test error
   arrives scrubbed, and confirms the quota/alert email settings
   (Sentry → Alerts → email on new issue).

To turn it off: delete `SENTRY_DSN` in Vercel and redeploy. The DSN
is a write-only ingest key, but treat it like a config secret anyway:
it lives only in Vercel, never in the repo or chat.

## 2. Uptime monitor (is the site up?) — free tier

`GET /api/health` already exists: `200 {"status":"ok","db":true,
"commit":"…"}` when the database answers, `503` degraded when it
does not, no counts/secrets, never cached, rate-limited.

Steps (Shady, console only) — UptimeRobot free (50 monitors,
5-minute checks) or any equivalent free monitor:

1. uptimerobot.com → sign up free → Add New Monitor → type **HTTP(s)**.
2. URL: `https://seat-invitation.vercel.app/api/health`
   (swap in the custom domain when it exists).
3. Interval: 5 minutes. Alert contact: Shady's email.
4. Optional keyword check: alert if the response does **not** contain
   `"status":"ok"` — this catches the degraded-database 503 body too.
5. Reply **done** — the team verifies the monitor sees 200 and the
   alert path with a paused-monitor test.

A 5-minute free check means worst-case detection ≈ 5 minutes after an
outage starts. That is the honest free-tier limit; paid 1-minute
checks are not needed pre-launch.

## What stays true either way

- Structured JSON logs (`src/lib/logger.ts`) remain the diagnostic
  record in Vercel logs, with the same redaction.
- No automatic sending to guests/hosts is involved anywhere here —
  alerts go to Shady/operator only.
