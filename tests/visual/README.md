# Visual baselines — money screens

Playwright `toHaveScreenshot` baselines for the six money screens
(open-source guide §5.1, takeaway 4). One runner, one baseline set:
no second visual tool lives in this repo.

## Axe accessibility gate — `axe-a11y.spec.ts`

Zero WCAG 2.0/2.1 A+AA violations (axe-core via
`@axe-core/playwright`, MPL-2.0, dev-only) on landing (`/en`,
`/ar`), templates, pricing, studio, the token guest invitation,
the door (`/door?event=…`) and the organizer room
(`/events/[id]?host=…`, baseline event from global setup),
EN + AR at 390px, plus landing dark. A seeded-violation test
(in-memory page, never shipped) proves the gate detects
image-alt/button-name/label/color-contrast. No rule is disabled;
wcag22aa and best-practice rules are explicitly out of scope in
the spec header. This spec is **manual-local, not CI-wired**:
run it beside the screens verification against a scratch server.
The intended CI screens-job step is held back — the push
credential lacks workflow permission (403 on
`.github/workflows/ci.yml`) — and lands only with a
workflow-scoped push; until then no CI claim is made.

```sh
BASE_URL=http://localhost:3100 npm run test:a11y
```

## The set — 48 baselines

6 screens × EN + AR × 390 + 1280 × light + dark:

| Screen | Page | Element screenshotted |
| --- | --- | --- |
| `home-hero` | `/` | `section[data-live-demo-artefact]` — the labelled live-demo artefact (R2-4; baselines regenerate on first run after merge) |
| `invitation` | `/invite/[token]` | `section.night-curtain` — the guest invitation |
| `hall-map` | `/events/[id]?host=…` | `section.card-live:has([data-table])` — live hall map, 3D pill, legend |
| `door` | `/door?event=…` | `main` |
| `dashboard-headline` | `/events/[id]?host=…` | `h2.font-serif.text-3xl` — the D7 state-aware night headline ("The night begins in 92 days"). The bare `h2.font-serif` is WRONG: it matches the "Needs you" strip title first (see `money-screens.spec.ts`). |
| `check-in` | `/checkin?event=…` | `main` |

Baselines live in `__snapshots__/` next to the tests and **are
committed** (48 PNGs, premium round), so a run DIFFS against them
and a diff is a real failure — it no longer writes on first run.
This suite is `partial` in `scripts/test-inventory.ts`: manual-
local only, never in CI. The landing and gallery changed after
these baselines were generated (two-doors reimagine), so the next
run must diff, eyeball every changed image, and regenerate
deliberately in a commit naming which screen changed and why.
`tests/test-inventory-gate.test.ts` fails if this paragraph and
the tree disagree in either direction.

## Running

Scratch server only — never live:

```sh
# from the repo root, with a scratch DB + the demo seeded:
DATABASE_PATH=$TMPDIR/screens.db npm run db:seed-demo
DATABASE_PATH=$TMPDIR/screens.db npm run start   # :3000 or :3100
BASE_URL=http://localhost:3100 npx playwright test
```

`@playwright/test` is a devDependency (see `package.json`).
The spec fails fast with a clear error when `BASE_URL` does not answer.

First run writes the baselines; later runs diff against them.
Regenerating a baseline is a deliberate act — update one only in a
commit that says which screen changed and why, after reading the new
image yourself.

## Why the baselines do not go stale overnight

- The baseline event is created fresh by `global-setup.ts` with its
  date at today + 92 days, 19:00, and deleted by `global-teardown.ts`.
  The headline counts whole days from start-of-day, so it reads
  "92 days" at any hour of any day. The home hero uses the seeded
  demo (fixed date 2027-03-12), so its big numeral never moves.
- The hall is empty (0 guests, 0 bookings): no live pulses, no counts
  that move, no QR card on the invitation (the guest has not confirmed
  yet — the QR only exists after confirm, and its pixels would differ
  on every run because the guest token is random).
- CSS animations are disabled for every screenshot, the caret is
  hidden, and each shot waits for `document.fonts.ready`.
- Setup lives in global setup (not per-test hooks) because a FAILED
  test restarts the Playwright worker and re-runs `beforeAll`/
  `afterAll` — per-test hooks created a new event per failure until
  the 10/min import bucket 429'd. State passes via `process.env`
  (`BASELINE_EVENT_ID`, `BASELINE_HOST_SECRET`, `BASELINE_GUEST_TOKEN`);
  no secret is ever written to a file.

## Masking

Nothing is masked in this set — every masked element would be a
blind spot, and the two date-dependent spots (the headline number,
the event date line) are made stable by the seeding rule above
instead of hidden. If a future screen grows a clock, a count or a
QR, mask THAT locator and say so in the commit message — do not mask
a whole screen to make it pass.
