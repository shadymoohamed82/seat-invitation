# Cost engineering — build internal, buy only what we cannot

Status: audit + decision record, checked against the code at this
revision. No flag flipped, no paid service adopted, no price invented:
every money figure below is quoted from `docs/agent-model-costs.md`,
`docs/object-storage-r2.md`, `docs/cloudflare-decision.md`, or
`docs/connection-budget.md`, and those docs carry their own sources
and re-verify dates. Where a cost is not measured yet, this doc says
so instead of estimating it into existence.

Update 2026-12-23 (delete-first audit): **model-routing** and
**result-cache** had zero production callers and were deleted, not
wired — one model var serves all text stages, deterministic
proposals are already ~free, and no measured repeat rate justified
a cache. References below are historical decision record, not live
slices. **cost-ledger** (per-function spend accounting) remains.

Constants that bound every decision here: no paid service is assumed;
feature flags stay OFF until their operating requirements are
verified; nothing is ever sent automatically; guests are the
organizer's people, so guest data is minimised before it leaves the
process and never sold, shared, or used to train anything; EN copy is
English only and AR copy Arabic only; guests and the door team never
see price, lock, or registration state. Competitors and references
are studied, never copied.

## 1. What is already internal (zero marginal external cost)

These engines are ours, deterministic, and pure or client-side: same
input, same output, no model call, no per-use vendor charge. Their
cost is the function invocation and database work already counted in
section 3 — nothing else.

| Capability | Evidence in code | External cost |
|---|---|---|
| Invitation design proposals (agent-design) | `src/lib/agent-design.ts` — composes proposals from named patterns inside identity guardrails; inert data, `requiresHumanAction` always true, never auto-applies | none; no DB, model, clock, or random |
| Hall geometry (twin plan) | `src/lib/shared/hall-geometry.ts` — single source of truth for plan geometry shared by map, 3D, editor, and booking | none; client + server pure geometry |
| Layout generation | `src/lib/shared/layout-generation.ts`, `src/lib/shared/layout-generation-geometry.ts` — deterministic HallSpec → twin map, refuses a failing layout instead of drawing a broken one | none |
| Seating intelligence | `src/lib/shared/seating-intelligence.ts` — deterministic conflict detection over a snapshot (ids/counts/labels only, no names/phones/codes); `src/features/seating/seating-engine.ts` owns booking truth | none; suggestions only, applying stays with existing assign/swap paths |
| Venue description parsing | `src/lib/shared/venue-parsing.ts` — EN/AR regex parsing into a HallSpec, UNDERSTOOD vs ASSUMED per field, unparsed text returned, never invents tables | none |
| Photo pipeline | `src/lib/photo.ts`, `src/lib/shared/photo-compress.ts` — on-device sniff/decode/downscale/re-encode (EXIF/GPS stripped on device); `src/lib/photo-storage.ts` — server byte hygiene, data-URL storage today | none per photo; storage counted in section 3 |
| Deterministic brain + planner | `src/lib/agent-brain.ts` — keyword planner maps structured intents to an allowlisted tool proposal, EN/AR; `src/lib/agent-plan.ts` — goal decomposition into plan steps that never execute by themselves | none; model is fallback only (section 2) |
| Guest-list / Excel parsing | `src/lib/shared/parse-guest-list.ts` — CSV/TSV/text parsed in code; workbooks (.xlsx/.xlsb/.ods/.xls) via the vendored `xlsx` tarball in `vendor/` (see `package.json`), dynamically imported, with row/column/cell caps | none; no parsing API, file never leaves for a vendor |
| Paste-and-organize (deterministic half) | `src/lib/shared/paste-organize.ts` — browser parser builds the review card; redaction before any optional model tidy-up | none until the organizer taps the optional tidy action |
| Guest Q&A (deterministic half) | `src/lib/shared/guest-qa.ts` — chips and classified questions answer from the guest's own record at zero model calls | none for classified questions |
| Event analytics intelligence | `src/lib/shared/analytics-intelligence.ts` — counts-only risks/suggestions computed from our own data | none |
| Growth funnel measurement | `src/lib/shared/growth-funnel.ts` — first-party, privacy-safe measurement in our own store | none; no third-party product-analytics vendor |

Client libraries in `package.json` (three.js for the hall twin, jsQR
for door scanning, qrcode, self-hosted @fontsource fonts, better-auth
as a library) are code we ship, not services we call: no per-event,
per-guest, or per-scan charge, and no guest data leaves the device
or our server because of them. Calendar, Maps-directions, and
WhatsApp share links (`src/lib/calendar.ts`) are URLs the person
taps; we make no server call to Google or WhatsApp and send nothing
automatically — the organizer's own tap is the send.

## 2. Every external dependency and call

| Dependency | Evidence | When it is called | Cost shape / gate |
|---|---|---|---|
| Gemini vision (hall photo → layout) | `src/lib/shared/vision-gemini.ts`, route `src/app/api/venues/vision/route.ts` | Only when the organizer asks to read a hall photo; describing the hall in words (venue parsing, section 1) is the free path | One photo is well under $0.001 at the cited model price (section 3); no key → honest 503 with instructions, feature degrades to describe-it-yourself |
| Gemini writing / text | `src/features/ai/text-provider.ts` | Organizer-requested drafting and the optional guest-list tidy-up (`src/app/api/ai/organize-guests/route.ts`, redacted rows only, suggestions never written) | Per-token at the cited price; retries only on rate-limit 429 (never a daily-quota 429), so a retry storm cannot multiply spend silently |
| Gemini chat (assistant panel, streaming) | `src/features/ai/chat.ts`, route `src/app/api/ai/chat/route.ts` | Organizer chat; deterministic branches (creation questions, classified queries) answer without the model where they can | Per-token, streamed; telemetry records chars/latency, not tokens — token cost recorded per call by cost-ledger via src/lib/ai-cost.ts (usageMetadata) |
| Gemini guest Q&A fallback | `src/app/api/invite/[token]/ask/route.ts` | Only an unmatched free-text guest question; chips/classified/refusals never reach the model | Capped 20/min and 20/day per guest token, plus the budget guard below; prompt carries named fields of the guest's own record only |
| Gemini agent-model fallback | `src/lib/agent-brain.ts`, conditions in `docs/agent-model-costs.md` | Only unmatched organizer text, only with the agent flags on (they are OFF), model can only propose from the allowlist | Daily budget hard ceiling in `docs/agent-model-costs.md`; human approval + business rules stay final; ids/counts only, no guest PII |
| AI budget guard + telemetry | `src/features/ai/telemetry.ts` | Every model stage | Guard trips at 90% of the configured daily request budget (450 at the default 500) and sheds guest questions first while deterministic chips keep working; telemetry is metadata only (stage, model, chars, latency), never prompt/response text |
| Vercel (hosting, functions, cron) | `vercel.json` (build + daily demo-reset cron), `docs/connection-budget.md` | Every request; the pollers are the sustained load (section 3) | Invocation/transfer cost scales with open invitations, not with registered guests; no paid tier is assumed by any code path |
| Vercel Web Analytics | `src/components/SiteAnalytics.tsx` | Page views, cookieless, URLs redacted before anything leaves the browser (guest tokens never ride along); no custom events | Free tier per the file header; operator counts only, no guest profiling |
| Neon Postgres (production DB) | `src/lib/db.ts` (pg when `DATABASE_URL` set, local SQLite otherwise), `src/lib/pg-pool.ts` (shared pool, max 2 per instance) | Every API request; poll statements are the hot path | Free-tier shape and overage quoted in `docs/object-storage-r2.md`; pooled endpoint mandatory per `docs/connection-budget.md` |
| Cloudflare R2 (photo storage) | `src/lib/object-storage.ts`, `docs/object-storage-r2.md`, `docs/cloudflare-decision.md` | **Prepared, OFF.** Flag off or config missing → data URLs exactly as today; any adapter failure falls back to the data URL | Adopt-later verdict with named triggers (first paying organizer, quota warning, pre-marketing push); payment method required even inside the free tier, so enabling it is the owner's explicit call with a billing alert |
| Sentry (error reporting) | `src/lib/sentry.ts` | **OFF by default** — no DSN in env means complete no-op; server errors only, scrubbed, fire-and-forget | Free-tier quota protected by forwarding only logError; no bodies, headers, cookies, or identity ever sent |

That is the whole list. There is no email/SMS/WhatsApp sending
service, no maps API key, no search or embeddings vendor, no
third-party auth provider in the call path, and no analytics vendor
beyond the redacted page-view counts above. Adding any row to this
table is a decision that needs its own written case (section 5).

## 3. Cost drivers per event

### Polling (the sustained driver)

From `docs/connection-budget.md`, re-derived there from the code:
three 3 s pollers, pausing while the tab is hidden, fingerprint-first
(full payload only on change), jittered, backing off on failure
(`src/lib/shared/poll-schedule.ts`).

- Invite version: 1 statement per tick (flags OFF).
- Dashboard version: 1 statement per tick.
- Door still-outside: 4 statements per tick, about 1.3 statements/s
  for one door tablet — negligible beside the guest poll.
- Worked example from that doc: 300 guests with the invitation open
  = 100 version requests/s = 100 statements/s of indexed reads plus
  about 100 function invocations/s. That invocation + compute rate,
  not connection count, is the number to watch on the night.
- Per event, the driver is therefore *concurrently open invitations
  × minutes open*, not total guests invited. A 300-guest event where
  guests glance and close costs a fraction of one where 300 tabs sit
  open all evening; hidden tabs pause, which is the single biggest
  saving already shipped.
- Phase-aware invite cadence (cost card 3, `phasePollBaseMs` in
  `src/lib/shared/poll-schedule.ts`, wired in `useInviteFlow`):
  >24 h before start the guest version poll runs at 30 s instead
  of 3 s; inside 24 h, during the event, while waiting on host
  approval, and while picking seats it stays 3 s; 12 h after
  start it stops (initial load still renders). Unknown date fails
  fast at 3 s. Dashboard and door pollers are unchanged at 3 s
  (live/approval surfaces, sibling-pinned in tests). Recomputed
  saving, far phase only: 300 open invitations 100 -> 10
  requests/s; per open tab-hour 1200 -> 120 version requests
  (-90%). Day-of/live saving is 0 by design, and no money figure
  is claimed: invocation pricing is not measured here, pricing
  stays deferred until the platform is finished.
- Before any access/lifetime flag flips ON, that doc requires
  re-budgeting the poll rows with the gates' queries included
  (+2–3 statements/tick). Cost review is part of flag-on, not after.

### Photo storage (the accumulating driver)

From `docs/object-storage-r2.md`: a ~200 KB JPEG stores as ~270 KB
of base64 data URL (+33% tax) inside Neon's shared free project
storage today; venue photos already serve immutable-cached, so the
cost is database space, backup size, and cache-miss egress — not
guest bandwidth. Caps in `src/lib/storage-quota.ts` bound the blast
radius: 25 MiB per account, 6 MiB per event, operator alerts at
700/900 MiB of database photo bytes.

- Worked scale from that doc: 1,000 events × 1 venue photo = 200 MB
  of photo bytes, 270 MB of the shared database budget; in R2 the
  same bytes are 2% of its free tier with free egress. At 10,000
  events R2 is still inside free storage while the database free
  tier is long exhausted — the cliff (suspended compute), not the
  $0.95-scale paid-storage figure quoted there, is the real risk.
- R2 overage, quoted in `docs/cloudflare-decision.md`: $4.50 per
  million writes, $0.36 per million reads, storage $0.015 per
  GB-month rising to $0.0185 on the schedule stated there; 20 GB
  over the free tier is about $0.37/month. Honest scope: R2 does
  not reduce Vercel transfer, because the photo route still proxies
  bytes under immutable cache headers and the bucket stays private.
- Per event, the driver is *photos kept × months kept*, bounded by
  the 6 MiB event cap. Deleting/replacing a photo credits quota;
  nothing accumulates silently past the caps.

### AI per function (the spiky driver)

Model prices quoted in `docs/agent-model-costs.md` (checked there,
2026-12-17): the current `GEMINI_MODEL` Flash-Lite is 0.30 input /
2.50 output USD per 1M tokens, with a free tier; cheaper list prices
elsewhere were weighed there and rejected for now because a new
provider, billing, and data review buy fractions of a cent per call.
Free-tier content may be used by the provider to improve products,
so no guest data rides the free tier — prompts carry none by
construction (ids/counts/redacted rows/own-record fields only).

| Function | Model calls per use | Quoted unit cost | Bound |
|---|---|---|---|
| Hall photo vision | 1 per photo read | well under $0.001 per photo | organizer-triggered; describe-in-words path is free; output capped at 8,192 tokens (sized for ~150 tables, 2026-12-23) |
| Writing draft | 1 per draft (retries only on rate-limit 429) | per-token at the price above | organizer-triggered; budget guard |
| Assistant chat | 1 streamed call per unmatched turn | per-token; recorded in cost-ledger (ai-cost wiring) | organizer-only; deterministic branches first |
| Guest Q&A | 0 for chips/classified/refusals; 1 for unmatched free text | per-token at the price above | 20/min + 20/day per guest token; shed first at the budget guard; output capped at 512 tokens (prompt asks ≤60 words, answer sliced to 600 chars) |
| Guest-list tidy-up | 1 per explicit tap, redacted rows only | per-token at the price above | never automatic; deterministic card is the fallback; output cap scales with rows sent (128 + 64/row, ≤3,968 at the 60-row schema max) |
| Organizer-query phrasing | 1 per phrased answer, deterministic body only | per-token at the price above | cosmetic reword only; output cap scales with body length (384–1,536); input ceiling 4,000 chars — a longer body is never sent (it cannot fit the output cap, so the call would be certain waste) and the deterministic answer stands; name/shortfall lists feeding it cap at 20 + and-more with the total stated (2026-12-23) |
| Any text call (provider bound) | — | output is the expensive side (2.50 vs 0.30 USD per 1M tokens, `docs/agent-model-costs.md`) | `GeminiTextProvider` always sends `maxOutputTokens`: caller-sized, default 1,024, clamped to [64, 4,096] — no unbounded generation (2026-12-23) |
| Agent proposal (flags OFF) | 0 deterministic; 1 for unmatched text | about $0.001 for a ~2k-in/200-out proposal, $0 on free tier, per `docs/agent-model-costs.md` | daily budget hard ceiling; approval before any write |

Per event, AI cost is therefore *organizer actions + unmatched guest
questions*, each individually capped — never a per-guest or
per-invitation charge, and never incurred by a guest merely opening
the invitation.

## 4. Build internal vs buy, per capability

Implementation cost is our engineering time; operating cost is what
runs per event; both are judged with performance, maintenance, and
scale. "Build" below mostly means *keep and extend what exists* —
rebuilding a working internal engine to buy the same capability is
the most expensive option on the table.

| Capability | Verdict | Implementation | Operating | Performance | Maintenance | Scale |
|---|---|---|---|---|---|---|
| Invitation design | Build (exists: agent-design) | Done; patterns added as data | Zero marginal | Instant, deterministic, testable | Ours; identity guardrails in code | Unlimited proposals, no quota |
| Hall geometry + layout generation | Build (exists) | Done | Zero marginal | Client-side, same data as booking truth | Ours; one geometry source | Any hall size the generator validates |
| Seating intelligence | Build (exists) | Done | Zero marginal | Pure function over a snapshot | Ours; rules explainable from numbers | Linear in guests/tables; no vendor cap |
| Venue text parsing EN/AR | Build (exists) | Done | Zero marginal | Instant in browser | Ours; regexes pinned by tests | Unlimited; unparsed text surfaced, never guessed |
| Hall photo reading | Buy (Gemini vision), internal fallback | Provider leaf exists; strict-JSON validate-in-code | Well under $0.001/photo, free tier first | Seconds; 30 s timeout bound | Provider model retirements are an env-var change | Per-photo; organizer-triggered only |
| Writing / chat / guest Q&A language | Buy (one Gemini model), deterministic first | Provider + classifier + validator exist | Per-token, capped, shed order defined | Streamed chat; classified answers instant | One model var for all text stages | Budget guard is the ceiling, not guest count |
| Photo processing | Build (exists, on-device) | Done | Zero marginal; saves upload bytes | Device CPU, not our functions | Ours; format sniffing pinned by tests | Every guest device is free compute |
| Photo storage | Buy later (R2), internal today | Adapter built flag-OFF with fallback | Free tier, then quoted overage | Immutable cache serving either way | Lifecycle (quota/backup/erasure/orphan) already coded | Removes photos from the database cliff |
| Excel / guest-list parsing | Build on vendored library | Done; caps + redaction ours | Zero marginal | Client-side parse, review card before save | Vendored tarball, upgrade deliberately | File-size and row caps bound abuse |
| Analytics | Build first-party + free page counts | Done | Zero marginal | Counts computed from own data | Ours; no vendor schema drift | Bounded by our own retention |
| Hosting + database | Buy (Vercel + Neon), portable code | Done; SQLite locally, pg in production | Free tiers today; invocation/compute is the driver | Poll math measured in `docs/connection-budget.md` | Pool budget + pooled endpoint discipline | Instances scale; per-instance pool stays 2 |
| Error monitoring | Buy free tier later, OFF today | Envelope poster exists, no SDK weight | Zero until a DSN is set | Fire-and-forget, never blocks a request | Scrubbing rules ours | Quota protected by forwarding errors only |
| Messaging guests | Neither build nor buy — organizer taps share links | Done | Zero | Instant, in the organizer's own app | Nothing to maintain | No sending quota, no spam risk, no auto-send ever |

## 5. Rules

1. **Deterministic before model.** If a classifier, parser, planner,
   or pure function can answer, it answers — chips before Q&A model
   calls, keyword brain before agent model, venue words before venue
   photo, paste parser before tidy-up. A model call must name what
   determinism could not do.
2. **Cheapest suitable model.** One model var for all text stages;
   routing to a cheaper tier only where evals
   show quality holds, EN and AR both. A cheaper provider that adds
   billing, data review, and a second failure mode for fractions of
   a cent is not cheaper — see `docs/agent-model-costs.md`.
3. **Cache before recompute.** Fingerprint-first polling, immutable
   photo URLs, and caching only where a measured repeat rate
   proves it (the unwired result-cache slice was deleted 2026-12-23). Cache keys must never mix guests, events,
   or accounts; a cached answer is still the organizer's data.
4. **Background only where safe.** Scheduled/background work is for
   demo reset, pruning, sweeps, and other idempotent housekeeping —
   never for booking, door, approval, or sending decisions, which
   stay synchronous, human-approved where required, and explainable
   on the night.
5. **Measure before optimizing.** Poll statements, photo bytes,
   telemetry chars/latency, and (once it lands) cost-ledger per
   function are the evidence. No optimization, provider switch, or
   paid tier without a measured driver naming the saving; local
   numbers are labelled local, never quoted as the night's numbers.
6. **Every external call is gated and degradable.** Rate limit,
   timeout, budget guard, and an honest fallback that keeps the
   deterministic product working (describe the hall, write it
   yourself, chips keep answering). No key, no quota, no provider —
   the event still runs.
7. **Flags OFF until operating requirements are verified.** R2,
   agent tools, Sentry DSN, and any future paid dependency flip
   only with quota, billing alert, erasure/backup semantics, and a
   live round-trip proven — flipping is the owner's word.

## 6. What NOT to build (complexity guard)

- **Our own LLM or fine-tune.** Training/serving cost and data risk
  dwarf per-token prices at our volume; deterministic engines plus
  one bought model cover the named needs.
- **Vector database / RAG stack** until a real retrieval need is
  measured; event facts are structured rows, not a corpus.
- **A queue/worker fleet or second backend** (Workers/Pages/D1/KV
  verdicts in `docs/cloudflare-decision.md`): a platform migration
  for zero named problem. Vercel + Neon stay.
- **Multi-provider model abstraction** beyond a measured need; each provider is billing, data review,
  failure modes, and eval surface.
- **Image-transformation or CDN-proxy services** in front of what
  already works (verdicts and failure modes in
  `docs/cloudflare-decision.md`).
- **Automatic sending infrastructure** (email/SMS/WhatsApp APIs):
  forbidden by constant, and the organizer-tap share link is both
  free and trusted.
- **Per-guest pricing/lock/registration surfaces**: guests and door
  never see them; cost accounting is operator-side only
  (cost-ledger), never guest-facing copy.
- **Premature optimization machinery**: no cache tier, read replica,
  or sharding before a measured driver in section 3 demands it.

## 7. Open measurement gaps (honest NOT-done)

- Per-chat, per-draft and per-vision token counts are recorded in
  cost-ledger via src/lib/ai-cost.ts (provider usageMetadata /
  stream usage); the ledger is per-instance, so totals reset on
  deploy and are a smoke signal, never billing.
- No live R2 round-trip has run; adapter proof is injected-fetch
  tests only (`docs/object-storage-r2.md`).
- Production-shaped poll p95 still needs the preview-deployment run
  named in `docs/connection-budget.md`; local numbers there are not
  quoted here as live numbers.
- Vercel/Neon paid-tier figures beyond the cited docs are not
  quoted at all; re-verify on the day a paid tier is actually
  considered, with the measured driver in hand.
