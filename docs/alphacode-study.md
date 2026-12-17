# AlphaCode study — what we adopted, what we did not

Checked 2026-12-17. Shady asked us to look at AlphaCode because
it is feature-rich. There are two things with this name: Google
DeepMind's AlphaCode (competitive-programming research, not a
product we can use) and **dragonked2/alphacode**, a free
open-source terminal AI coding agent in Rust, MIT licensed
(769 stars at check time), by a single maintainer. The second
is the one meant here.

## What it is

A terminal agent that reads a codebase, plans, edits files,
runs commands/tests, drives a real Firefox session, controls
desktop apps, and verifies its own work. 40+ built-in tools,
54+ model providers or a local model, swarm mode (parallel
sub-agents), resumable sessions, skills/MCP/hooks, safety
prompts before risky actions, self-review of its diff.
Honest note: its site still advertises a built-in free AI lane,
but the repository README now says that bundled free tier has
been retired — so "free with no key" is no longer a reason to
adopt it, and our own free Gemini lane stays cheaper.

## Adopted as patterns, implemented ourselves

Study, never copy — no AlphaCode code is in this repo; MIT
would allow it with attribution, but our agent is TypeScript
inside the product, theirs is a Rust terminal tool. The ideas
that genuinely fit an organizer agent, now in
`src/lib/agent-plan.ts` (planning only, flag-off surface,
execution still runtime + human approval + business rules):

- **Understand -> plan -> execute -> observe -> verify ->
  report.** A goal becomes checkable steps, each naming the
  evidence that proves it done; the outcome report states
  changed / checked / remains and can never say "complete"
  while work remains.
- **Swarm decomposition, safely.** One big goal ("how many
  confirmed, check seating, analyze risks, rename it") splits
  into parallel read steps with the single write last,
  approval-bound, depending on the reads. Parallelism never
  applies to writes.
- **Self-review before declaring done.** `reviewPlan` refuses
  empty/oversized plans, unknown or forbidden tools (send,
  delete, export, payment, door, permission, secret,
  credential), duplicates, missing event/name, a write without
  approval, or a write that is not last.
- **Resumable work.** `nextSteps` continues exactly the
  pending steps whose dependencies are done; finished steps
  are never silently re-run after an interruption.
- **Playbooks (their "skills").** Named, reviewed step sets —
  night-readiness, seating-check, event-overview,
  rename-safely — expanded deterministically at zero model
  cost, EN/AR goals alike.

Already ours before this study, so not claimed as new:
deny-by-default tool registry, sensitive-action approval bound
to exact input, tenant isolation, idempotency, audit hashes,
durable tasks with interrupted recovery, MCP preparation,
cheapest-model brain with a daily budget cap.

## Not adopted, and why

- **Desktop/browser control, shell, file editing** — a coding
  agent's powers; an organizer agent must never have them.
  Our allowlist stays five event tools.
- **54 providers / provider switching** — lock-in is already
  avoided by the deterministic-first brain; adding providers
  adds cost, keys and data reviews for no organizer benefit.
  Cheapest free model stays the rule.
- **Installing AlphaCode itself** — a single-maintainer Rust
  binary with a retired free lane; our engineering agents
  already cover this role, and product code must not depend
  on a terminal tool.
- **Scheduled tasks / hooks that act unattended** — our
  automation already refuses send-shaped actions and routes
  everything through approval; unattended action stays out.

## Limits, honestly

Planning is wired into the brain module and tested, but no
organizer surface calls it yet and `AGENT_TOOLS` stays OFF —
the flip still needs its operating requirements verified
(who may approve, retention/erasure join, OpenAPI entries).
Next step when the flag round comes: proposer accepts a goal,
returns the reviewed plan, reads run in parallel, the write
waits for the owner's approval.
