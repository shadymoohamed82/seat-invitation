/**
 * Test inventory — what actually runs, where, and what is only
 * documented (quality-proof slice, 2026-12-17).
 *
 * Why this exists: thousands of green tests are not product
 * readiness. Before this file, the honest answer to "what runs on
 * every push, what runs weekly, what has never run, and what needs
 * a human/external console" lived scattered across ci.yml,
 * package.json, scripts/ and docs — and parts had already rotted
 * (docs pinned to an old head/CI run; visual-baseline README
 * claiming baselines that are not in the tree). A documented check
 * with no runnable command, or a CI job silently dropping a
 * required suite, must FAIL a test, not read green.
 *
 * Shape: pure data + a pure fs check (no DB, no network, runs no
 * gate itself), imported by tests/test-inventory-gate.test.ts and
 * scripts/premarketing-check.ts. Adding a package script or a
 * scripts/ entry point without classifying it here fails the gate;
 * removing/renaming a CI job or command fails the gate; a new
 * skipped/todo/only test fails the gate unless it is named in
 * ALLOWED_SKIPS with its reason.
 *
 * Status words are exact: "proven" = a runnable command exists AND
 * runs in CI on push/PR (or was executed with recorded numbers in
 * docs/comprehensive-testing.md); "partial" = runnable but manual,
 * weekly, local-only, emulator, or warn-level; "unproven" = no
 * runnable proof today (human, external console, missing baseline,
 * or tool not installed). Never upgrade a status in prose alone —
 * upgrade it here, with the command that earned it.
 */
export type InventoryWhere =
  | "ci-push-pr"
  | "ci-weekly-manual"
  | "manual-local"
  | "external-manual"
  | "documented-only";

export type InventoryStatus = "proven" | "partial" | "unproven";

export interface InventoryEntry {
  id: string;
  where: InventoryWhere;
  status: InventoryStatus;
  /** Exact runnable command, or the named human/external step. */
  command: string;
  /** What green proves — and what it does not. */
  note: string;
}

export const INVENTORY: InventoryEntry[] = [
  {
    id: "typecheck",
    where: "ci-push-pr",
    status: "proven",
    command: "npx tsc --noEmit",
    note: "CI typecheck job on every push/PR. A red typecheck hides nothing: jobs are independent.",
  },
  {
    id: "unit-suite",
    where: "ci-push-pr",
    status: "proven",
    command: "npm test",
    note: "Vitest suite (tests/visual excluded by config). Green here is necessary, never sufficient: no browser, no real Postgres, no phone.",
  },
  {
    id: "concurrency-sqlite",
    where: "ci-push-pr",
    status: "proven",
    command: "npm run test:concurrency",
    note: "24 processes, one seat, exactly one winner, scratch DB. SQLite serialises writers — the Postgres race proof is pg-race below.",
  },
  {
    id: "build-bundle",
    where: "ci-push-pr",
    status: "proven",
    command: "npm run build && npm run check:bundle",
    note: "Production build + first-load JS budget per money route (scripts/bundle-budgets.json).",
  },
  {
    id: "backup-smoke-drill",
    where: "ci-push-pr",
    status: "proven",
    command: "npm run db:backup-drill",
    note: "CI backup job: seed -> dump -> restore scratch -> verify counts/checksum; refuses DATABASE_URL. Proves the file-backup path, not Neon PITR, not cadence, not off-site storage.",
  },
  {
    id: "pg-race",
    where: "ci-push-pr",
    status: "proven",
    command: "npm run test:pg-race",
    note: "Real Postgres 16 (CI scratch, verified TLS): booking + door races. PG_RACE_REQUIRED=1 makes a missing DATABASE_URL a hard failure, never a green skip. Locally unproven without scratch PG.",
  },
  {
    id: "openapi-contract",
    where: "ci-push-pr",
    status: "proven",
    command: "npm run openapi:generate (CI openapi job: freshness, redocly lint/bundle, secret scan, oasdiff)",
    note: "Spec freshness/determinism + breaking-change gate vs base spec.",
  },
  {
    id: "lighthouse",
    where: "ci-push-pr",
    status: "partial",
    command: "CI lighthouse job (.lighthouserc.json, scratch build, desktop preset, 1 run/URL)",
    note: "Accessibility >=0.90 and best-practices >=0.85 are error gates; performance >=0.75 and SEO >=0.85 only WARN until a stable baseline is recorded and tightened deliberately. One lab page load — never load/capacity proof.",
  },
  {
    id: "screens-matrix",
    where: "ci-weekly-manual",
    status: "partial",
    command: "npm run verify:screens -- --guest && DARK=1 npm run verify:screens -- --guest (scratch server)",
    note: "72-cell contract (9 screens x EN/AR x 390/1280 x light/dark). CI runs it weekly (Sun 03:00 UTC) + workflow_dispatch only — deliberately off the PR gate (slow/flaky). CURRENTLY RED in CI: scheduled run 52090184075 (2026-12-27) failed at the seed step — the job sets no GUEST_TOKEN_PEPPER and seeding fails closed since migration 052; the exact pending ci.yml fix is docs/ci-workflow-pending.md, blocked on workflow-push permission. A cell with no screenshot is unrun, not passed; eyeballing is still human.",
  },
  {
    id: "visual-baselines",
    where: "manual-local",
    status: "partial",
    command: "BASE_URL=http://localhost:3100 npx playwright test (scratch server, demo seeded)",
    note: "48 baselines ARE committed in tests/visual/__snapshots__ (premium round), so a run DIFFS instead of writing. Partial, not proven: manual-local only, never in CI, and the landing/gallery changed after the baselines were generated, so the next run must diff, eyeball every changed image, and regenerate deliberately in a commit naming the screen and why — a green diff run recorded here is what would earn more.",
  },
  {
    id: "axe-a11y",
    where: "manual-local",
    status: "partial",
    command: "npm run test:a11y",
    note: "Axe-core WCAG 2.0/2.1 A+AA zero-violations gate (tests/visual/axe-a11y.spec.ts): landing/templates/pricing/studio/guest-invite/door/organizer EN+AR 390px + landing dark, seeded-violation fail-first proof. Manual-local beside the screens run against a scratch server — partial, not proven, and NOT CI-wired: the screens-job step in .github/workflows/ci.yml is held back because the push credential lacks workflow permission (403); it lands only with a workflow-scoped push. Local scratch run 17/17 green 2026-12-28 (REC-6E, incl. real door runtime + organizer room; gate-page scans refused in-spec). wcag22aa + best-practice rules out of scope by design (spec header).",
  },
  {
    id: "persona-journeys",
    where: "ci-push-pr",
    status: "proven",
    command:
      "npx vitest run tests/journey-full-flows.test.ts tests/market-journey.test.ts tests/self-serve-journey.test.ts tests/stranger-alone-journey.test.ts",
    note: "Route-handler journeys on scratch DB, flags OFF (also inside npm test). Not a real-phone, slow-network or Shady's-eyes proof.",
  },
  {
    id: "template-snapshot-golden",
    where: "ci-push-pr",
    status: "proven",
    command: "npx vitest run tests/template-snapshot-golden.test.ts",
    note: "Byte-identical template snapshot goldens (inside npm test). A golden update is only for an intended product change, pinned stronger — never to silence drift.",
  },
  {
    id: "design-checks",
    where: "ci-push-pr",
    status: "partial",
    command:
      "npx vitest run tests/design-tokens.test.ts tests/design-token-contrast.test.ts tests/language-purity.test.ts",
    note: "Token/contrast/language-purity pins run in the unit suite. They do not judge beauty, clutter or persona-world separation — that verdict is Shady's eyes on the live screens.",
  },
  {
    id: "load-preview-p95",
    where: "manual-local",
    status: "partial",
    command: "npx tsx scripts/load-preview-p95.ts (scratch loopback server)",
    note: "Read-only GET p50/p95/p99 smoke on public surfaces. Loopback-guarded in code. A smoke signal with recorded conditions, never capacity evidence.",
  },
  {
    id: "load-booking-path",
    where: "manual-local",
    status: "partial",
    command: "npm run load:test (scratch loopback server)",
    note: "Hold->confirm booking path, rate-limit-aware, loopback-guarded. Small-N smoke; the 300-guest night is k6 below.",
  },
  {
    id: "load-k6-night-300",
    where: "manual-local",
    status: "unproven",
    command: "k6 run --env BASE_URL=http://localhost:3000 scripts/k6/night-300.js",
    note: "Thresholds p95<500ms, errors<1%, checks>99% — never loosen to green a red run. k6 is a free OSS CLI but is NOT installed in this environment and NOT in CI, so night-300 has no current recorded run. Load-preview/load:test do not substitute.",
  },
  {
    id: "load-poll-pg",
    where: "manual-local",
    status: "partial",
    command: "npm run load:poll && npm run load:pg",
    note: "Poll-night and PG load measurement scripts exist and are loopback/scratch-guarded; manual only, numbers valid only with their recorded conditions.",
  },
  {
    id: "load-wellarch-failure",
    where: "manual-local",
    status: "partial",
    command: "npx tsx scripts/wellarch-load-failure.ts (scratch only; refuses DATABASE_URL)",
    note: "Concurrent sweeps, reconnect/idempotency storms, slow/down DB and external-failure harness on loopback scratch. Local numbers only with recorded conditions; not Neon/Vercel capacity proof, and not in CI.",
  },
  {
    id: "backup-scale-10k",
    where: "manual-local",
    status: "partial",
    command: "npm run db:backup-drill -- --guests=10000 && npm run db:pg-backup-drill -- --guests=10000",
    note: "SQLite drill at 10k guests is locally proven with recorded numbers; pg-mem mode is an emulator (not a Postgres RTO); real-PG mode needs loopback scratch PG. None of these is a Neon restore time.",
  },
  {
    id: "backup-cadence-offsite",
    where: "external-manual",
    status: "unproven",
    command: "npm run db:backup-check -- backups/<file>.json [--max-age-hours=168] (operator-held file)",
    note: "The freshness checker exists; the cadence itself (before schema deploys, weekly once paying events exist), a real backup file in operator-held private storage, and off-site storage are operator acts with no recorded evidence yet. A drill proves the path; cadence makes it real.",
  },
  {
    id: "neon-pitr-drill",
    where: "external-manual",
    status: "unproven",
    command: "Scratch Neon project instant-restore, timed (console/CLI, Shady's account)",
    note: "Neon free instant restore (6h window) + 1 manual snapshot are documented, never drilled. No PITR/RPO claim to customers until a scratch restore is timed end to end.",
  },
  {
    id: "alerting-sentry-uptime",
    where: "external-manual",
    status: "unproven",
    command: "docs/observability-setup.md (Sentry DSN in Vercel + uptime monitor on /api/health)",
    note: "Code hooks exist and are OFF by default; activation is Shady's console setup (deferred by him until development finishes). Nobody is paged today; thresholds in the doc are preparation, not alerting.",
  },
  {
    id: "flag-on-readiness",
    where: "manual-local",
    status: "partial",
    command: "npm run flag-on:readiness -- --check",
    note: "Read-only report; flips nothing. Exit 1 while no gate is ready is correct behaviour, not a failure of the shipped flags-OFF product. Each flag flips alone after its named operating requirements.",
  },
  {
    id: "journey-measurement",
    where: "manual-local",
    status: "partial",
    command:
      "node scripts/journey-measure.mjs (plan-only) / BASE_URL=<scratch> node scripts/journey-measure.mjs (read-only live walk); pure scoring pinned by tests/rebuild38-lane-e-system.test.ts inside npm test",
    note: "Steps/time/errors/overflow budgets for stranger/guest/organizer/door journeys. Scoring is unit-proven in CI; the browser walk is manual-local and read-only (navigation only, no RSVP/send/live-data writes), and a budget pass is never a product PASS — Shady's eyes/phone remain the gate.",
  },
  {
    id: "state-grammar-screens",
    where: "manual-local",
    status: "partial",
    command: "node scripts/lane-e-state-screens.mjs (local Chromium; writes docs/rebuild38-lane-e-screens/*.png)",
    note: "Renders only the shared CSS layers (tokens+globals+identity) with state notices incl. a long host-typed word, EN/AR light/dark. Local safeguard evidence for overflow/forced-colors/reduced-motion styling — not product screens, not the 72-cell matrix, not live proof.",
  },
  {
    id: "premarketing-plan-check",
    where: "manual-local",
    status: "partial",
    command: "npx tsx scripts/premarketing-check.ts",
    note: "Plan-rot check: evidence files exist, 72-cell matrix producible, Lighthouse floors intact, inventory classified. It runs no gate itself; PASS means the plan matches the tree, not that any gate passed.",
  },
  {
    id: "floating-promises",
    where: "manual-local",
    status: "partial",
    command: "npm run check:floating-promises",
    note: "Runnable and clean when run, but NOT wired into CI — a new floating promise would not fail a push today. Wiring it into ci.yml needs the browser upload (Workflows permission).",
  },
  {
    id: "deadcode-knip",
    where: "manual-local",
    status: "partial",
    command: "npm run check:deadcode",
    note: "Knip config is pinned by tests/deadcode-knip.test.ts inside npm test; the knip run itself is NOT in CI and needs the devDependency installed (npm ci). Report-only variant never gates.",
  },
  {
    id: "feature-boundaries",
    where: "ci-push-pr",
    status: "proven",
    command: "npx vitest run tests/feature-boundaries.test.ts",
    note: "AST boundary checker (scripts/check-feature-boundaries.mjs) exercised through the unit suite on every push.",
  },
  {
    id: "coverage",
    where: "documented-only",
    status: "unproven",
    command: "none — no coverage tool, config or threshold exists in the repo",
    note: "There is no line/branch coverage measurement or gate. Test count is not coverage; do not quote either as readiness. Adding coverage is a deliberate decision (tool + thresholds + baseline), recorded here when it happens.",
  },
  {
    id: "real-phone",
    where: "external-manual",
    status: "unproven",
    command: "Shady's phone: demo + wedding invitation + door camera scan + 3D, EN/AR, venue-like Wi-Fi",
    note: "Emulator/Chromium screenshots and route-handler journeys do not prove camera scan, touch drag, 3D FPS or slow-network behaviour. His eyes/phone are the design PASS.",
  },
  {
    id: "live-health-demo",
    where: "external-manual",
    status: "partial",
    command: "GET /api/health on the deployed head + demo walk (sample badged, resets daily)",
    note: "Entry criterion for marketing: final head pushed, CI green on that head, health ok on the same commit. A red CI head fails entry however green local runs look.",
  },
];

/**
 * Every package.json script, classified. A new script with no entry
 * here fails the gate — classify it (and say where it runs) instead
 * of letting it ride unnamed.
 *   ci       = runs in ci.yml on push/PR (or weekly, named in note)
 *   manual   = runnable proof/check, human-invoked, not in CI
 *   operator = changes/serves real state; never a test gate
 *   dev      = local development lifecycle (pre-hooks included)
 */
export const SCRIPT_CLASSES: Record<string, "ci" | "manual" | "operator" | "dev"> = {
  build: "ci",
  "db:setup": "operator",
  "db:migrate": "operator",
  "db:seed-demo": "operator",
  "db:repair": "operator",
  "db:backup": "operator",
  "db:restore": "operator",
  "load:test": "manual",
  dev: "dev",
  lint: "manual",
  start: "operator",
  test: "ci",
  pretest: "dev",
  "test:concurrency": "ci",
  "test:pg-race": "ci",
  "verify:screens": "ci",
  "test:a11y": "manual", // manual until ci.yml step lands (workflow permission); flip to "ci" in that same push
  "verify:v25": "manual",
  "check:floating-promises": "manual",
  "check:bundle": "ci",
  prebuild: "dev",
  predev: "dev",
  "access:backfill": "operator",
  "flag-on:readiness": "manual",
  "openapi:generate": "ci",
  "openapi:check": "manual",
  "test:pg-race-door": "manual",
  "db:backup-drill": "ci",
  "db:backup-check": "manual",
  "check:deadcode": "manual",
  "check:deadcode:report": "manual",
  "load:poll": "manual",
  "load:pg": "manual",
  "db:pg-backup-drill": "manual",
};

/**
 * Every script file under scripts/ (recursive), classified:
 *   entry    = invoked directly (package script, CI, or documented command)
 *   helper   = imported by an entry/test; never run alone
 *   operator = one-off/legacy operator tool; explicit invocation only
 */
export const SCRIPT_FILE_CLASSES: Record<string, "entry" | "helper" | "operator"> = {
  "access-backfill-rollback.ts": "operator",
  "access-backfill.ts": "operator",
  "audit-v1.2.ts": "operator",
  "backup-check.ts": "entry",
  "backup-drill.ts": "entry",
  "backfill-guest-credentials.ts": "operator",
  "backup.ts": "operator",
  "check-bundle-budget.mjs": "entry",
  "check-feature-boundaries.mjs": "helper",
  "check-floating-promises.ts": "entry",
  "concurrency-test.ts": "entry",
  "csp-hash-manifest.ts": "entry",
  "db-migrate.ts": "operator",
  "db-seed-demo.ts": "operator",
  "flag-on-readiness.ts": "entry",
  "generate-openapi.ts": "entry",
  "journey-measure.mjs": "entry",
  "lane-e-state-screens.mjs": "entry",
  "load-poll-night.ts": "entry",
  "load-preview-p95.ts": "entry",
  "load-organizer.ts": "helper",
  "load-target-guard.ts": "helper",
  "load-test.ts": "entry",
  "mcp-manifest.ts": "helper",
  "pg-backup-drill.ts": "entry",
  "pg-load-measure.ts": "entry",
  "pg-proof-001.ts": "operator",
  "pg-race-booking.ts": "entry",
  "pg-race-door.ts": "entry",
  "pg-race-gate.ts": "helper",
  "pg-race.ts": "helper",
  "pgmem-adapter.ts": "helper",
  "premarketing-check.ts": "entry",
  "render-og-seal.ts": "helper",
  "repair-layout.ts": "operator",
  "restore.ts": "operator",
  "wellarch-helpers.ts": "helper",
  "wellarch-load-failure.ts": "entry",
  "scratch-pg-guard.ts": "helper",
  "seed.ts": "operator",
  "test-inventory.ts": "helper",
  "test-inventory-check.ts": "helper",
  "verify-screens.ts": "entry",
  "verify-v25.ts": "entry",
  "verify-v251-ui.ts": "operator",
  "verify-v251.ts": "operator",
  "write-favicon-ico.ts": "helper",
  "write-og-seal.ts": "helper",
  "write-invite-fonts.ts": "helper",
  "deploy-upload.sh": "operator",
  "generate-wedding-music.py": "operator",
  "k6/night-300.js": "entry",
  "openapi/document.ts": "helper",
  "openapi/helpers.ts": "helper",
  "openapi/paths-auth-ai-door.ts": "helper",
  "openapi/paths-events.ts": "helper",
  "openapi/paths-guest-halls.ts": "helper",
  "premarketing/plan.ts": "helper",
};

/**
 * The only skipped tests allowed in the tree, each with its reason.
 * A new .skip/.todo/.only anywhere under tests/ fails the gate:
 * adjudicate it (real defect vs stale constraint), never park it.
 */
export const ALLOWED_SKIPS: { file: string; name: string; reason: string }[] = [
  {
    file: "tests/ai/shell-scope.test.ts",
    name: "T-SH.14 shell.scopeChangeClearsList",
    reason:
      "Client-state behaviour with no server surface; proven in browser verification, named in the test itself. Still counted as unproven by the unit suite.",
  },
];

/** CI jobs that must exist, with the command each must run. */
export const REQUIRED_CI_JOBS: { job: string; mustRun: string }[] = [
  { job: "typecheck", mustRun: "npx tsc --noEmit" },
  { job: "test", mustRun: "npm test" },
  { job: "concurrency", mustRun: "npm run test:concurrency" },
  { job: "build", mustRun: "npm run check:bundle" },
  { job: "backup", mustRun: "npm run db:backup-drill" },
  { job: "pg-race", mustRun: "npm run test:pg-race" },
  { job: "openapi", mustRun: "npm run openapi:generate" },
  { job: "screens", mustRun: "npm run verify:screens -- --guest" },
  { job: "lighthouse", mustRun: "treosh/lighthouse-ci-action" },
];
