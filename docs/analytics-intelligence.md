# Analytics intelligence — deterministic event analytics

Status: implemented behind `AGENT_TOOLS`, **off by default** (the
agentic-tools flag; only the exact string `on` engages it). Nothing
here is reachable in product while the flag is off, and flipping it
stays gated on the operating requirements in `docs/agentic-tools.md`.

## What exists

- `src/lib/shared/analytics-intelligence.ts` — pure, client-safe
  analysis (`analyzeEvent`). No database, model, clock or random:
  the caller supplies `asOf`, and the same snapshot always yields
  the same analysis in the same order. It reads a counts-only
  snapshot and returns counts, percentages, risks and suggestions.
- `events.analyze` (read) in `src/lib/agent-tools.ts` — the agent
  tool over that library, registered by
  `createDefaultAgentRegistry()` beside `events.list`,
  `events.stats`, `events.rename` and `seating.analyze`. Tenant =
  the owning account id; the handler re-checks event ownership and
  a foreign or missing event reads identically as not found.
  Strict input shape: exactly `{ eventId }`, no extra fields.

## What it computes

- **Funnel / response** — invited → responded → confirmed →
  arrived in people (party sizes), with party counts beside them;
  response, confirmation, acceptance and decline rates. Only
  approved guests enter the funnel; general-link requests still
  waiting are `pendingApproval` (unapproved INVITED/CONFIRMED, the
  `eventStats` rule) and never inflate it.
- **Arrival** — arrived people/parties, confirmed-not-arrived,
  arrival rate of confirmed, and attendance
  `arrived / (invited - declined)` (the `eventStats` denominator).
- **Engagement** — recorded invite sends, link opens and open rate,
  recorded reminders, pending parties with no recorded send or an
  opened-but-unanswered invitation, general-link opens (browsers,
  not people), and a private/general/walk-in source breakdown.
  "No recorded send" is stated as exactly that — the organizer may
  have reached the guest another way.
- **Capacity** — seat cap, physical seats, and effective capacity
  (the smaller positive bound of the two; null when neither is
  known, with no invented verdict — a seatless event with a cap
  still gets capacity). Confirmed and projected (confirmed +
  pending) people, headroom, over-capacity amounts and utilization.
- **Meals** — people per opaque meal key with share, chosen and
  missing people/parties, and coverage of confirmed people.
  Zero-choice options stay visible. Meal counts are people
  (catering covers); `eventStats` counts meals per booked seat on
  seated events, so the two can differ while a party is
  part-seated.
- **Seating utilization** — tables, free/held/booked seats and
  percentages, fully-booked/empty/partial tables, confirmed
  parties with no seat, missing seats and shortfall beyond free
  seats. Separated halls also get a per-section view (men /
  women / unassigned); one hall's free seats never cover the
  other's guests in that view.
- **Risks + suggestions** — explainable findings, each with the
  counts behind its message and one suggestion marked
  `requiresHumanAction: true, autoApply: false`.

## Risk rules (thresholds in `ANALYTICS_THRESHOLDS`)

| Risk | Fires when | Severity |
| --- | --- | --- |
| `no_guests` | no approved guests and none waiting | info |
| `no_responses` | invited > 0, nobody responded, event within 14 days | soft |
| `low_response_rate` | ≥5 invited, response < 50%, within 14 days | hard within 3 days, else soft |
| `high_decline_rate` | ≥10 responded, declines ≥ 40% of responded | info |
| `pending_approvals_waiting` | anyone waiting for approval | soft within 7 days or 72h of the numbers deadline, else info |
| `invite_send_not_recorded` | pending parties with no recorded send, within 14 days | info |
| `opened_not_responded` | pending parties opened but silent, within 7 days | info |
| `general_link_opens_without_requests` | ≥10 general-link opens, no general guests | info |
| `over_capacity` | confirmed people above effective capacity | hard |
| `projected_over_capacity` | confirmed + pending above effective capacity | soft |
| `capacity_near_full` | confirmed at ≥90% of effective capacity | soft |
| `meal_choices_missing` | confirmed people without a meal choice | soft within 7 days or 72h of the deadline, else info |
| `seating_shortfall` | missing seats beyond free seats | hard |
| `unassigned_confirmed_guests` | confirmed parties seatless while seats are free | soft |
| `held_seats_blocking` | held seats would cover the missing seats | info |
| `arrival_gap` | event started, confirmed people not checked in | hard more than a day after, else soft |

Time-based risks need parseable `asOf`/event dates; with unknown
dates the phase is `unknown` and no time verdict is invented.

## Safety properties

- **Counts only, no PII**: the input shape has nowhere to put a
  name, phone, entry code, token, note or answer. The tool maps
  host-typed meal labels to opaque `Meal N` keys in organizer
  order (a stored choice outside the options is `Meal other`), so
  labels cannot ride out in a message. Unlike `seating.analyze`,
  not even guest ids are returned.
- **No automatic sending, ever**: reminder-shaped suggestions say
  "yourself" and require a human action; the tool sends nothing,
  approves nobody, changes no cap and moves no seat. Applying a
  suggestion stays with the organizer and the existing paths,
  whose rules remain final.
- **Tenant isolation**: ownership is re-checked in the handler;
  cross-tenant and missing events are indistinguishable.
- **Flag off = today's product**: registration exposes nothing;
  the runtime refuses before any analysis while `AGENT_TOOLS` is
  not exactly `on`.

The HTTP read and panel wiring are proven in
`tests/agentic6-c-analytics-read.test.ts`: flag-off 404 (GET and
POST), anonymous 401, foreign ≡ missing 404, counts-only payload
with no PII/labels/messages, no agent task created by reading,
loader/panel/page wiring guards, existing i18n keys only.

Proven in `tests/agentic4-b-analytics.test.ts`: funnel/rate math,
pending-approval exclusion, capacity bounds and projection, meal
coverage, seating shortfall and held seats, per-section separated
halls, time-aware severities, arrival gap, empty/dateless honesty,
input-order determinism, strict input, flag-off refusal,
owner-only counts with no PII in the serialized result, and
cross-tenant not-found.

## Not done — named, not forgotten

1. ~~No organizer-facing panel yet.~~ Closed in agentic5 (panel,
   EN/AR copy) + agentic6 slice C (owner-scoped
   `GET /api/agent/analytics/[eventId]` read wired into it via
   `AnalyticsLoader`; flag off = page and route 404, no ghost
   section). See `docs/agentic-tools.md`.
2. **Registry pin**: `tests/agentic-b-durable.test.ts` now pins
   exactly five registered tools; a parallel slice registering
   another tool must extend that pin when the slices merge.
3. **History/trends**: one snapshot only — no time series, no
   cross-event benchmarking, no forecast beyond the stated
   confirmed + pending projection. Each needs stored snapshots
   and its own privacy review.
4. MCP exposure, if ever, goes through the same runtime and
   tenant gate — never around it (`docs/mcp-server.md`).
