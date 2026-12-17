# Privacy minimisation — logs, analytics, AI context, audit detail

Shady's rule: **we must not know or keep guests'/clients' data beyond
the purpose it was given for.** A name/phone/code that exists in the
guest row for the host's own work must not be copied into logs,
analytics, model prompts or the never-deleted audit trail "just in
case". Best practice (OWASP Logging Cheat Sheet / ASVS logging
requirements): allow-list fields at the source, omit or mask personal
data, treat prompts as user content, and keep central redaction as a
backstop — never as the only control.

## The funnels (one place each, defence in depth)

| Surface | Funnel | What may pass |
|---|---|---|
| Server logs | `logEvent` in `src/lib/logger.ts` | event/route pattern/code/latency; message + meta redacted (tokens, sensitive params, emails, entry codes, phones; personal-data meta keys redacted by key; caller-supplied requestId kept only in opaque-id shape) |
| Sentry (flag/env-gated, off without DSN) | `scrubForSentry` in `src/lib/sentry.ts` | event/route pattern/code + scrubbed capped message; never bodies/headers/cookies/identity/meta |
| Audit trail | `recordAudit` in `src/lib/audit.ts` | actor role + action + scrubbed detail; producers store ids/counts, not name copies (bulk detail is ids + previous group/meal; names join from current guest rows at read time) |
| Web analytics (Vercel, cookieless) | `redactAnalyticsUrl` in `src/lib/shared/analytics-url.ts` | route template only (+ bucketed growth attribution on entry routes); query/hash dropped, unknown routes collapse to `/[other]`, unparseable drops the event |
| AI prompts | `stripPII` (`src/lib/ai-strip.ts`) at each prompt builder | scoped facts only; no guest rows, phones, emails, codes, tokens; guest Q&A sends party size + status, never the guest's name; write prompt strips every host-typed fact field |
| AI telemetry | `writeAiTelemetry` | metadata only (stage/action/model/counts/latency, scope hash) — never prompt/draft/response text or identifiers in the clear |
| Agent tools/audit | `src/lib/agent-tools.ts`, `agent-runtime.ts` | counts/ids only; audit detail is hashes/codes; task input is the approved operation's own payload (e.g. a rename's new name), flag OFF |
| Automation events | catalog validation in `src/lib/automation/` | ids/counts only, PII refused at ingest, flag OFF |

## Rules for new code

1. **Never log a whole object, request, or error.** Log named fields;
   an error contributes its class (`errorName`) and a message that
   passes the funnel — a provider/DB error can embed guest data.
   Raw `console.*` outside `logger.ts` bypasses redaction: don't.
2. **Names have no regex shape.** Redaction cannot catch a guest name
   in free text. The control is not putting it there: ids + counts in
   logs/audit/analytics, join display names from current rows at read
   time (so removal/erasure actually removes).
3. **Audit detail is forever** (rows are never deleted; erasure
   scrubs detail for the erased account's events). Store the minimum
   that proves the action happened: who (role), what, which ids,
   counts. Undo payloads keep only what undo needs.
4. **Prompts are disclosures to a third party.** Every host/guest-typed
   field that enters a prompt passes `stripPII` at the builder, and a
   field the model does not need (the guest's name in Q&A) is omitted,
   not stripped.
5. **Analytics URLs are allow-listed**, never denylisted: a new page
   route adds its template to `analytics-url.ts` (drift-guard test
   enforces it) and inherits query/hash dropping.

## Known residuals (named, not hidden)

- Host-visible audit details that still name a person by design of
  their producers (`guest_link_revoked`, `walkin_admitted/declined`,
  `deputy_created`): the host is reading their own event's history,
  and account erasure scrubs detail — but a guest removed without
  account erasure leaves their name in those rows. Follow-up: move
  these producers to ids + read-time join like bulk did (door and
  host-account files were outside privacy slice A's ownership).
- Rate-limit counter keys contain the client IP (pruned with the
  longest window, ≤24 h). Hashing the IP in `clientIdentity` is a
  named follow-up; it changes bucket keys, so it wants its own round
  with the rate-limit tests.
- Legacy bulk audit rows written before slice A still carry guest
  names in detail; they are ignored on read and scrubbed on erasure,
  but not rewritten in place (audit rows are the record).
