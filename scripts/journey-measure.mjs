/**
 * Rebuild38 Lane E — journey time/steps/error measurement harness.
 * Pure scoring is unit-tested; live mode (BASE_URL set) uses the
 * already-installed Playwright to walk named journeys and report
 * steps, wall time, console/page errors and horizontal overflow.
 * It never sends, submits a real RSVP, or touches live data: steps
 * are navigation + read-only assertions only. Budgets are gates for
 * discussion, not a PASS claim — Shady's eyes/phone remain the PASS.
 */
export const JOURNEYS = [
  { id: "stranger-to-template", persona: "stranger", budgetSteps: 3, budgetMs: 8000, paths: ["/", "/templates"] },
  { id: "stranger-to-sample", persona: "stranger", budgetSteps: 3, budgetMs: 8000, paths: ["/templates"] },
  { id: "guest-recover", persona: "guest", budgetSteps: 2, budgetMs: 6000, paths: ["/invite/recover"] },
  { id: "organizer-home", persona: "organizer", budgetSteps: 2, budgetMs: 8000, paths: ["/home"] },
  { id: "door-entry", persona: "door", budgetSteps: 2, budgetMs: 6000, paths: ["/door"] },
  { id: "pricing-truth", persona: "stranger", budgetSteps: 2, budgetMs: 6000, paths: ["/pricing"] },
];

export function scoreJourney(journey, observed) {
  const failures = [];
  if (observed.steps > journey.budgetSteps) failures.push(`steps ${observed.steps}>${journey.budgetSteps}`);
  if (observed.ms > journey.budgetMs) failures.push(`ms ${observed.ms}>${journey.budgetMs}`);
  if (observed.errors > 0) failures.push(`errors ${observed.errors}>0`);
  if (observed.overflowPx > 0) failures.push(`overflow ${observed.overflowPx}px>0`);
  return { id: journey.id, persona: journey.persona, ...observed, ok: failures.length === 0, failures };
}

export function summarise(results) {
  return {
    journeys: results.length,
    ok: results.filter((r) => r.ok).length,
    totalErrors: results.reduce((n, r) => n + r.errors, 0),
    slowestMs: results.reduce((n, r) => Math.max(n, r.ms), 0),
    maxSteps: results.reduce((n, r) => Math.max(n, r.steps), 0),
  };
}

async function live() {
  const base = process.env.BASE_URL;
  if (!base) {
    console.log(JSON.stringify({ mode: "plan-only", journeys: JOURNEYS }, null, 2));
    return;
  }
  const { chromium } = await import("playwright-core").catch(() => import("@playwright/test"));
  const browser = await chromium.launch();
  const results = [];
  for (const journey of JOURNEYS) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let errors = 0;
    page.on("console", (m) => { if (m.type() === "error") errors += 1; });
    page.on("pageerror", () => { errors += 1; });
    const started = Date.now();
    let overflowPx = 0;
    for (const path of journey.paths) {
      await page.goto(new URL(path, base).toString(), { waitUntil: "domcontentloaded" });
      overflowPx = Math.max(overflowPx, await page.evaluate(() =>
        Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)));
    }
    results.push(scoreJourney(journey, {
      steps: journey.paths.length, ms: Date.now() - started, errors, overflowPx,
    }));
    await page.close();
  }
  await browser.close();
  console.log(JSON.stringify({ mode: "live-readonly", base, results, summary: summarise(results) }, null, 2));
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await live();
