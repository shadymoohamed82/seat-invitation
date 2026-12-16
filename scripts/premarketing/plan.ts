/**
 * Pre-marketing comprehensive test plan as data (check12 slice C).
 *
 * One source of truth for docs/comprehensive-testing.md: every gate
 * names the evidence files that must exist in the tree, so a renamed
 * test/script/doc fails scripts/premarketing-check.ts instead of
 * silently rotting the plan. Pure data + pure functions — no I/O, no
 * DB, no network — so tests import it directly.
 *
 * Safety shape (constants): every write gate runs scratch-only
 * (loopback / temp DB / refuses DATABASE_URL where the underlying
 * script does); nothing here flips a flag, sends anything, or
 * touches production. Flag-on stays a gated operator sequence.
 */

export interface Gate {
  id: string;
  title: string;
  /** Exact command an operator runs (scratch/local unless read-only). */
  command: string;
  /** Files that must exist for this gate to be runnable at all. */
  evidence: string[];
  /** What a green run proves — and, where load-bearing, what it does not. */
  proves: string;
}

export const GATES: Gate[] = [
  {
    id: "journeys",
    title: "Persona journeys: organizer / guest / door, end to end",
    command:
      "npx vitest run tests/journey-full-flows.test.ts tests/market-journey.test.ts tests/self-serve-journey.test.ts tests/stranger-alone-journey.test.ts",
    evidence: [
      "tests/journey-full-flows.test.ts",
      "tests/market-journey.test.ts",
      "tests/self-serve-journey.test.ts",
      "tests/stranger-alone-journey.test.ts",
      "tests/door-offline-df78.test.ts",
    ],
    proves:
      "Flagship + confirmation-only + hall-view-no-QR + returning-organizer journeys through real route handlers on a scratch DB, incl. door scan, duplicate scan, walk-in and offline outbox sync. Route-handler proof, not a real-phone proof.",
  },
  {
    id: "concurrency",
    title: "Concurrency: exactly-one-winner under races",
    command: "npm run test:concurrency && npm run test:pg-race",
    evidence: [
      "scripts/concurrency-test.ts",
      "scripts/pg-race-booking.ts",
      "scripts/pg-race-door.ts",
      "tests/journey-concurrency-flow.test.ts",
    ],
    proves:
      "24 processes racing one seat yield exactly one booking (SQLite scratch); real-Postgres booking + door races (concurrent check-in, walk-in capacity, first-decision) in CI's scratch PG. pg-race refuses non-localhost DATABASE_URL.",
  },
  {
    id: "backup-restore",
    title: "Backup / restore drill (scratch only)",
    command: "npm run db:backup-drill -- --guests=10000 && npm run db:backup-check -- backups/<file>.json",
    evidence: [
      "scripts/backup-drill.ts",
      "scripts/backup-check.ts",
      "docs/backup-drill.md",
      "tests/backup-wave5.test.ts",
    ],
    proves:
      "Seed -> dump (counts + SHA-256) -> restore into a second scratch DB -> verify, at stated scale; backup-check re-verifies a file and reports age vs RPO budget. Drill refuses when DATABASE_URL is set. Neon PITR is NOT claimed until drilled on a scratch Neon project.",
  },
  {
    id: "load-p95",
    title: "Load p95 preview (scratch loopback only)",
    command:
      "npx tsx scripts/load-preview-p95.ts && npm run load:test && k6 run --env BASE_URL=http://localhost:3000 scripts/k6/night-300.js",
    evidence: [
      "scripts/load-preview-p95.ts",
      "scripts/load-test.ts",
      "scripts/load-target-guard.ts",
      "scripts/k6/night-300.js",
      "tests/hard-a-load-connections.test.ts",
    ],
    proves:
      "Read-only preview p50/p95/p99 on public surfaces, then booking-path load, then the 300-guest night (k6 thresholds p95<500ms, errors<1%). All loopback-guarded in code; a preview number is a smoke signal, never capacity evidence for a real night.",
  },
  {
    id: "lighthouse",
    title: "Lighthouse baseline (lab, not load)",
    command: "CI lighthouse job (.lighthouserc.json) on push/PR; reports as artifacts",
    evidence: [".lighthouserc.json", "docs/lighthouse.md", "tests/lighthouse-maps.test.ts"],
    proves:
      "Accessibility + best-practices are error gates; performance/SEO warn until a stable baseline tightens them. One lab page load per public surface — never quoted as load/capacity proof.",
  },
  {
    id: "screens-matrix",
    title: "Screens matrix EN/AR x 390/1280 x light/dark",
    command:
      "DATABASE_PATH=$TMPDIR/scratch.db npm run start  # terminal 1\nnpm run verify:screens -- --guest && DARK=1 npm run verify:screens -- --guest",
    evidence: ["scripts/verify-screens.ts", "tests/visual/money-screens.spec.ts"],
    proves:
      "Screenshots + in-browser map-geometry/serif-digit/language-flip checks on a scratch server. The matrix below is the coverage contract; a cell with no screenshot is an unrun cell, not a pass. --guest writes: scratch DB only, never demo/prod.",
  },
  {
    id: "flag-on",
    title: "Flag-on readiness (all flags stay OFF until their gate)",
    command: "npm run flag-on:readiness -- --check",
    evidence: [
      "scripts/flag-on-readiness.ts",
      "docs/flag-on-final-checklist.md",
      "docs/flag-on-readiness.md",
      "tests/flag-on-readiness.test.ts",
    ],
    proves:
      "Read-only verdict over every staged flag (codes/counts, never secret values); flips nothing. Enforcing stages/auth/team/account-authority each flip alone, in order, only after their named gates (provider setup, backfill, >=2 operator passkeys, shadow review).",
  },
];

/** Screens in the visual matrix: persona surface -> path shape. */
export const SCREENS = [
  { id: "landing", persona: "stranger", path: "/" },
  { id: "templates", persona: "stranger", path: "/templates" },
  { id: "wedding-sample", persona: "stranger", path: "/templates/sample/wedding" },
  { id: "home", persona: "organizer", path: "/home" },
  { id: "new-event", persona: "organizer", path: "/events/new" },
  { id: "dashboard", persona: "organizer", path: "/events/<id>" },
  { id: "settings", persona: "organizer", path: "/events/<id>/settings" },
  { id: "invite", persona: "guest", path: "/invite/<token>" },
  { id: "door", persona: "door", path: "/door" },
] as const;

export const LANGS = ["en", "ar"] as const;
export const WIDTHS = [390, 1280] as const;
export const THEMES = ["light", "dark"] as const;

export interface MatrixCell {
  screen: string;
  persona: string;
  lang: (typeof LANGS)[number];
  width: (typeof WIDTHS)[number];
  theme: (typeof THEMES)[number];
  /** Expected screenshot filename stem, e.g. invite-ar-390-dark. */
  shot: string;
}

/** Full cross product: every screen in every lang/width/theme. */
export function screensMatrix(): MatrixCell[] {
  const cells: MatrixCell[] = [];
  for (const s of SCREENS)
    for (const lang of LANGS)
      for (const width of WIDTHS)
        for (const theme of THEMES)
          cells.push({
            screen: s.id,
            persona: s.persona,
            lang,
            width,
            theme,
            shot: `${s.id}-${lang}-${width}${theme === "dark" ? "-dark" : ""}`,
          });
  return cells;
}

/** Nearest-rank percentile of an unsorted sample; 0 for empty. */
export function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

export interface LatencySummary {
  count: number;
  errors: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export function summarize(samples: number[], errors: number): LatencySummary {
  return {
    count: samples.length,
    errors,
    p50: percentile(samples, 50),
    p95: percentile(samples, 95),
    p99: percentile(samples, 99),
    max: samples.length ? Math.max(...samples) : 0,
  };
}

/** Every evidence path referenced by any gate, de-duplicated, sorted. */
export function allEvidence(): string[] {
  return [...new Set(GATES.flatMap((g) => g.evidence))].sort();
}
