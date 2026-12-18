# Agentic journeys — coherence audit and segment paths

Flag state at audit time: `AGENT_TOOLS` was off (since corrected:
on by default after the activation round). Nothing in this slice
sends, approves, edits or alerts on its own. Writes still wait
for a human approval bound to the exact input (sha256); reads
are tenant-scoped and a foreign event reads as not found.

## Audit: what a real agentic platform needs vs what existed

| Capability | Before this slice | Now |
| --- | --- | --- |
| Event creation from natural language | MCP `create_invitation_draft` (draft-only, unadvertised, refused at `tools/call`); brain has no create intent | unchanged (see NOT done) |
| Invitation design | `invitation.design-propose` proposal, approval-bound | unchanged |
| Venue / seating proposals | `venue.layout-propose`, `seating.propose`, approval-bound, never auto-apply | unchanged |
| Attendance / analytics | `events.stats`, `events.analyze` (counts only) | unchanged |
| **Guest-list data problems** | **nothing** — duplicates, missing phones and party-size typos surfaced at the door | **`guests.quality`** (below) |
| **Ops follow-up / problem detection** | scattered: analytics risks, seating analysis, no config checks, no single verdict | **`ops.readiness`** (below) |
| Brain / plan routing | 8 tools, one catalog | 10 tools, same catalog; EN + AR intents |
| MCP exposure | 4 draft-only write mirrors, refused | unchanged; new reads have `mcpName: null` |

The catalog (`src/lib/agent-catalog.ts`) remains the one
allowlist: brain, plan, proposer, approvals, registry and the
MCP manifest all derive from it, and tests pin them together.

## New tool: `guests.quality` (read, deterministic, counts only)

`src/lib/agent-guest-quality.ts` — pure analyzer. Names and
phones never enter it: the server handler normalizes and
compares them in its own scope and passes only opaque
duplicate-group ids (assigned solely when 2+ rows collide),
so a result, log or model prompt cannot contain guest PII.
The named rows stay on the host dashboard, where the organizer
fixes them; every issue is a human task (`autoApply: false`).

Checks: exact duplicates (same name + phone, hard), same-name
rows (soft — cousins share names), shared phone (soft),
missing phone on private rows only (general-link guests
legitimately have none — counted in totals, not flagged),
invalid phone, blank name, party size < 1 / > 10 / over the
seat cap, confirmed without a meal (only when meals exist),
declined parties still holding booked seats, unassigned hall
in separated-halls events. Grade: `clean` / `minor` /
`needs-review`.

Phone matching compares the last 9 digits, so `+20…` and
`010…` forms of the same number collide; name matching is
case/whitespace-insensitive and ignores Arabic vowel marks
and tatweel.

## New tool: `ops.readiness` (read, deterministic verdict)

`src/lib/agent-readiness.ts` — pure combiner, no parallel
system: the handler runs the existing `analyzeEvent` and the
new quality analyzer once over one fetch, and the combiner
merges their risks/issues with configuration checks only it
can see (past/invalid date, QR door whose confirmed guests
hold no entry code) into one verdict — `ready` / `attention`
/ `blocked` — plus one ordered, deduped human task list.

Persona-true: shape is read from data (`confirmation-only` /
`hall-view` / `seated`). A confirmation-only wedding is a
valid shape, reported as info — never flagged for missing
seating, meals or QR codes it never opted into. Only a seated
event can fall short on seating; only a QR door can fail the
credential check.

Brain intents (EN + AR) route "duplicates in the guest list /
أسماء مكررة في قائمة الضيوف" to `guests.quality` and "are we
ready / احنا جاهزين؟ في مشاكل؟" to `ops.readiness`, ahead of
their stats/seating cousins. Plans gain the same reads plus
`ops-check` and `guest-list-cleanup` playbooks; "check the
guest list" no longer also plans `events.list`.

## Segment journeys (tests/saas-agentic-journeys.test.ts)

Each journey runs the product's own domain functions end to
end; the agent only reads counts at the moment that persona
would ask.

1. **Individual wedding, confirmation-only** — couple creates
   a no-hall, general-link, name-list event; households reply
   on the one link (one declines); quality grades clean
   (missing phones on a general link are normal); readiness
   reports `confirmation-only`, seating check info, not blocked.
2. **Company dinner, flagship seated** — dirty import (exact
   duplicate in two phone formats, missing phone, invalid
   phone, party of 40) is caught as counts with zero PII in
   the serialized result; readiness is `blocked` with the
   merge-duplicates task; a stranger tenant's agent gets
   `TENANT_MISMATCH` for both tools, identical to a missing
   event; extra input fields are refused.
3. **Conference, QR + no seating** — private invitations,
   guests confirm seatless, door-credential check passes,
   stats count confirmed people.
4. **Venue owner** — hall created once as a versioned asset
   with computed capacity; another account lists nothing and
   reads null (isolation).
5. **Guest, private invitation** — invited guest confirms;
   counts move; the readiness result contains no guest name.

## NOT done (honest list)

- **No UI panel** for `guests.quality` / `ops.readiness`:
  tools + brain + plan only, behind the off flag. Wording the
  issue/task ids through the dictionary is the panel slice.
- **No MCP exposure** of the new reads (`mcpName: null`): the
  MCP contract stays draft-only writes, refused at call time.
  Read exposure needs its own scope/consent review.
- **No natural-language event creation in the brain**: the
  MCP draft contract exists; a brain create intent would be a
  write needing an approval summary + spec validation first.
- **No proactive alerts / scheduled follow-up**: readiness is
  pull-only. Pushing tasks to the organizer touches the
  no-automatic-sending constant and needs Shady's decision.
- **No auto-merge/fix**: quality issues are human tasks by
  design; an approval-bound merge proposal is a future slice.
- Existing pin updated: `tests/agentic-b-durable.test.ts`
  "exactly the eight catalog tools" → ten, with the two new
  reads named. That is the only pre-existing test touched.
