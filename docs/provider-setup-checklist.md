# Provider Setup Checklist — for Shady (Google / Microsoft / Resend)

Status verified 2026-12-14 at base `cf0ad62` (CI #220): (flags remain OFF by default at base `36d19ca`, CI #319 green, head given in brief; flip order unchanged)
`AUTH_BETTER_ENABLED` is **OFF** in shipped code, no provider is
configured live, and nothing sends email. This checklist is the
exact console work only Shady can do, in order (the one-page gate
list is `docs/flag-on-final-checklist.md`). It changes no code and
flips no flag — the coordinator flips flags only after the
readiness gates in `docs/flag-on-readiness.md` pass, and
`npm run flag-on:readiness` prints the provider verdict (codes
only) at any moment. Why these providers, why passkeys wait for
the custom domain, plain AR+EN: `docs/auth-passkeys-providers.md`.

## The one rule for every secret below

Secrets go **straight from the provider console into Vercel**
(Project → Settings → Environment Variables, Production), never into
chat, never into a file, never into a screenshot. When a step is done,
reply only: **"done" + the secret's expiry date if the console shows
one** (or "no expiry shown"). Never paste the secret itself. If a
secret ever lands in chat by accident, rotate it in the console and
re-enter it in Vercel — do not reuse it.

Env var names the code already reads (exact spelling):
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID`,
`MICROSOFT_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`.
A provider button appears only when it is **flag-on ready**
(`providerReadiness()` in `src/features/auth/auth.ts`): both of its
vars present **and** the core pair sound — `BETTER_AUTH_SECRET`
≥32 chars and `BETTER_AUTH_URL` a valid HTTPS URL (http allowed
only for localhost scratch runs). A pair without the core, a short
secret, a wrong URL, or a half-configured pair (exactly one var
set) hides every affected button instead of breaking sign-in
mid-round-trip; blockers are named by code
(`BETTER_AUTH_SECRET_MISSING_OR_SHORT`,
`BETTER_AUTH_URL_MISSING_OR_INVALID`, `PROVIDER_HALF_CONFIGURED`,
`NO_PROVIDER_CONFIGURED`, `BETTER_AUTH_URL_NOT_ORIGIN`,
`BETTER_AUTH_URL_LOOPBACK_IN_PRODUCTION`), never by value. A
`BETTER_AUTH_URL` origin that differs from the canonical site
origin warns by name (`BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL`,
plus `BETTER_AUTH_URL_PREVIEW_HOST` for per-deployment
`*.vercel.app` hosts) without blocking — during the custom-domain
move, move `BETTER_AUTH_URL`, `NEXT_PUBLIC_SITE_URL` and the
console redirect URIs together and the warning clears. `RESEND_API_KEY` is named here
for the future email step (§4) — no code reads it yet.

## 1. BETTER_AUTH_SECRET + BETTER_AUTH_URL (do first, 2 minutes)

1. Generate a long random secret in a password manager (≥32 chars).
   It is not shown to anyone and never typed into chat.
2. Vercel → Environment Variables (Production):
   - `BETTER_AUTH_SECRET` = that value.
   - `BETTER_AUTH_URL` = `https://seat-invitation.vercel.app`
     (the custom domain replaces this later, in the same step that
     moves the OAuth redirect URIs and passkey RP ID — see
     `docs/operator-passkey-design.md`; do not change it alone).
3. Reply: "done, no expiry" (this secret has no console expiry;
   rotating it signs out Better Auth sessions only).

## 2. Google sign-in (Google Cloud Console)

1. console.cloud.google.com → create/select a project for the product.
2. APIs & Services → OAuth consent screen: External, app name as the
   product's public name, support email = Shady's. Scopes: only
   `openid`, `email`, `profile` (the code asks for exactly these).
   Publish the consent screen (Testing mode would block real hosts).
3. APIs & Services → Credentials → Create credentials → OAuth client
   ID → Web application.
   - Authorized JavaScript origin: `https://seat-invitation.vercel.app`
   - Authorized redirect URI (exact):
     `https://seat-invitation.vercel.app/api/auth/better/callback/google`
4. Copy Client ID → Vercel `GOOGLE_CLIENT_ID`; Client secret → Vercel
   `GOOGLE_CLIENT_SECRET` (Production). Straight console → Vercel.
5. Reply: "done" + any expiry the console shows (Google client
   secrets normally show none).

## 3. Microsoft sign-in (Microsoft Entra admin center)

1. entra.microsoft.com → App registrations → New registration.
   - Supported account types: **Accounts in any organizational
     directory and personal Microsoft accounts** (the code uses
     tenant `common`; a single-tenant registration would refuse
     personal Outlook hosts).
   - Redirect URI: platform **Web**, exact:
     `https://seat-invitation.vercel.app/api/auth/better/callback/microsoft`
2. Certificates & secrets → New client secret. Pick the longest
   expiry offered and **note the expiry date** — this one really
   expires, and sign-in breaks the day it does.
3. API permissions: Microsoft Graph delegated `openid`, `email`,
   `profile` (usually present by default; add if missing, grant
   admin consent if the portal asks).
4. Copy Application (client) ID → Vercel `MICROSOFT_CLIENT_ID`;
   the secret **Value** (not Secret ID) → Vercel
   `MICROSOFT_CLIENT_SECRET` (Production).
5. Reply: "done, expires YYYY-MM-DD" so the date is recorded and a
   renewal reminder can be set before it bites.

## 4. Resend (email) — prepare only, NOT wired yet

No code sends email today and the no-automatic-sending constant
stands: when email lands it will be host-tapped only (magic link /
verification the host explicitly requests), never automatic. Prepare
the account now so the domain can warm up; do not expect any mail.

1. resend.com → create account (free tier). Add the sending domain
   (the future custom domain; until it exists, stop here — a
   vercel.app subdomain cannot carry SPF/DKIM).
2. Add the DNS records Resend shows (SPF + DKIM, DMARC if offered)
   at the domain registrar; wait for Resend to show **Verified**.
3. API Keys → create a key scoped to **Sending access** only, named
   for this product. Copy it straight into Vercel as
   `RESEND_API_KEY` (Production) — never into chat.
4. Reply: "done" + domain verified yes/no + any expiry shown.

## 5. After Shady replies done (coordinator, not Shady)

1. Redeploy (env changes need a deploy to take effect).
2. Verify in scratch first (scratch env pairs + localhost
   `BETTER_AUTH_URL`): status offers exactly the configured
   providers, a deliberately half-configured pair offers none,
   and removing `BETTER_AUTH_SECRET` hides all buttons. Then
   live with flag still OFF: provider buttons stay hidden while
   `AUTH_BETTER_ENABLED` is off, and `/api/auth/better/status`
   answers 404.
3. Flip `AUTH_BETTER_ENABLED=on` only as its own step (independent
   of the access lock), verify Google + Microsoft sign-in, the
   email-match password challenge, and that guest/door pages show
   no sign-in, price, or lock copy. Rollback = flag off.
4. Record secret expiry dates (Microsoft especially) with a renewal
   reminder ≥2 weeks before expiry. Rotation is console → Vercel
   → redeploy → verify sign-in, flag untouched; rotating
   `BETTER_AUTH_SECRET` signs out Better Auth sessions only,
   legacy password/secret/helper/PIN flows are unaffected.

## NOT done by this checklist

Custom domain purchase/DNS, passkey enrolment (needs the domain —
`docs/operator-passkey-design.md`), Resend code wiring, Facebook
(later), and every flag flip. Each is its own gated step.
