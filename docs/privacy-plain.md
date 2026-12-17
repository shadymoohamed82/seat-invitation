# Privacy, plainly — the promise and its audit

Slice C of the privacy round. Shady's rule, in his words' meaning:
we must not know the guests or the clients, or keep their data as
if it were ours — that would be very wrong. `/privacy` now leads
with that promise. This file is the audit behind it: every public
sentence mapped to the code that makes it true, the false or
half-true claims the old page carried, and the gaps the page
deliberately does not paper over.

## The promise (what the page says)

1. **Your guests are yours. We don't know them.** Guest data
   exists because the organizer added it, for their occasion.
2. **Never list:** never sell/rent guest or client data (no
   advertiser exists); never message guests; never browse a guest
   list (operator screens show counts); guests never need an
   account and never see prices.
3. **What exists and why** — account email + protected password
   form; guests/seats/meals/notes/photos the organizer adds, plus
   what a guest types in their reply. Nothing collected just in
   case.
4. **Who can see what** — organizer + permitted team; another
   organizer never; operator sees totals and can find an account
   by email / occasion by name for support; a closer support look
   is counts-only, ≤1 hour, logged where the host can see it.
5. **AI only when asked** — writing help gets occasion facts +
   host words, never guest name/phone/code/reply; a hall photo
   goes to Google's AI only when the host asks for photo reading.
6. **Cookies and counting** — sign-in, safety (CSRF), language;
   anonymous cookieless counting with invitation links stripped
   to a plain page name first.
7. **Machinery, not buyers** — hosting/database providers store
   data so the service works; Google AI only for tapped help.
8. **Controls and honest deletion** — export + erasure request
   from the profile; erasure human-reviewed before it runs;
   deleting an occasion deletes guests/seats/check-ins, a named
   marker stays for old links, removing a guest keeps an undo
   copy; backups age out on rotation, not instantly.

## Sentence → code audit

| Claim | Evidence |
|---|---|
| Password unreadable | scrypt hash only (`src/lib/host-passwords.ts`), never logged |
| Guest fields are organizer/guest-supplied | `guests` table (name, phone, meal, note, answers…) written by host flows + RSVP (`migrations/000-baseline.sql`) |
| No automatic sending | standing constant; invitations/reminders are host-sent from own apps |
| Operator overview counts-only | `src/features/access/operator-overview.ts` — COUNT/SUM/GROUP BY only, no per-person column selected |
| Operator search = email + event name/date + counts | `searchOperatorAccounts` in `src/features/access/operator.ts`; audit-logged by query length, not text |
| Support look counts-only, ≤60 min, host-visible log | `src/features/access/support-access.ts` (D8): one owned event, aggregate counts, reason + step-up, expiry/revoke at use, both audit trails |
| Erasure queue shows requester email, never a guest | `docs/account-data-erasure.md` |
| AI writing context excludes guest rows | `src/features/ai/prompt.ts` + `scope-context.ts`: event name/date/venue/meal names/organizer name/host text; "NEVER in context: any guest row… secret/hash/PIN/token/code" |
| Hall photo → Google only on host ask | `src/lib/shared/vision-gemini.ts`, server-side, host-triggered route |
| Analytics stripped before counting | `src/lib/shared/analytics-url.ts` allowlist route templates; `SiteAnalytics.tsx` beforeSend redaction, cookieless, no custom events |
| Cookies: session + CSRF + language | session/CSRF setters in auth code; `LANG_COOKIE` in i18n |
| Export + erasure request, human-reviewed execution | `docs/account-data-erasure.md`: request → operator review → execute with blockers (upcoming event etc.) |
| Delete occasion deletes guests/seats/check-ins; marker stays | `src/features/events/delete.ts`: one transaction; tombstone keeps event name + guest tokens for honest 410s |
| Removing a guest keeps undo copy | `src/features/guests/guest-removal.ts`: full snapshot in `deleted_guests` for dashboard Undo |
| Backups private, deletion reaches on rotation | `docs/backup-drill.md`: operator-held private storage; erasure doc: "Live-DB erasure does not reach backups; they age out on rotation" |

## False / half-true claims fixed from the old page

- **"Deleting an event removes it from your home"** understated
  and hid the tombstone. Now: guests/seats/check-ins deleted, a
  small named marker stays so old links answer honestly.
- **Cookies section omitted the CSRF safety cookie** and implied
  counting was ours alone; now names the safety cookie and that
  counting is anonymous/cookieless with links stripped first.
- **Operator visibility was unstated**, which reads as "we see
  nothing" — false. The operator can search account email and
  occasion name for support. The page now says exactly that, and
  where the wall is: no guest names/phones on any operator
  screen.
- **AI and processors were absent** from the old page although
  Gemini and hosting/database providers exist. Now named plainly,
  with the minimization rule.
- **Erasure read as a button** ("ask for your account data to be
  erased" with no shape). Now: human-reviewed before it runs, so
  an upcoming night is never wiped by accident.

## Gaps named, not promised away (other slices / decisions)

- **Removed-guest undo snapshot has no expiry**, and account
  erasure execution does not delete `deleted_guests` rows (checked
  `src/features/account-data/erasure-execution.ts` — it scrubs
  `deleted_events` name and drops invite tombstones, but the
  guest snapshot table is untouched). Until that is fixed, the
  page must not promise a removed guest is fully erased. Owner:
  account-data slice. This is the sharpest gap against Shady's
  rule and should be fixed, not worded around.
- **Deleted-occasion tombstone keeps the occasion name + guest
  tokens** until account erasure anonymises it. No standalone
  expiry. The page states the marker; a retention decision
  (e.g. marker expires after N days) is Shady's.
- **Backup retention cycle is unnamed** (cadence + private
  storage exist; the rotation window is a pending decision in
  `docs/account-data-erasure.md`). The page says "as they
  rotate — not instantly" and invents no number of days.
- **Audit-log details can carry guest names** (bulk-edit undo)
  until erasure scrubs them. Logs slice owns this; the page does
  not claim logs are name-free.
- **Error reporting (Sentry) is env-gated off** today. If it is
  ever switched on, this page needs a line about technical error
  reports before the flip, not after.
- **Rate-limit keys** can be IP-derived (hashed where the code
  says so, e.g. invite resend); short-lived counters, not
  profiles. Not on the page — naming every counter would break
  the plain promise — but recorded here so the audit is whole.

## Waheed gate

Emotion before features: the promise and the never list lead,
the inventory follows. One distinct element: the never list.
One next step: the profile link on the controls section (where
export/erasure actually live). Choice diet: seven short sections
in the existing trust shell, no new chrome, colours unchanged.
Copy is in-component, one language at a time (platform-map
pattern) because the dictionaries are capped; EN English only,
AR Arabic only — pinned by `tests/privacy-plain.test.ts`.
