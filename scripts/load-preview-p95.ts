/**
 * Load p95 PREVIEW — read-only latency smoke on public surfaces
 * (check12 slice C, docs/comprehensive-testing.md gate 4).
 *
 * The cheap first signal before the real load proofs: N sequential
 * GETs per public path against a LOCAL production build, reporting
 * p50/p95/p99/max + error count per path. It writes nothing, needs
 * no credentials, and creates no data — but it is still guarded
 * in code (scripts/load-target-guard.ts): loopback, or a Vercel
 * PREVIEW deployment with LOAD_PREVIEW_CONFIRM=<exact hostname>
 * (maturity B — the production-shaped read numbers). The
 * production hostname is refused even with confirmation: a
 * latency preview against the live site would measure production
 * under real users and teach nothing honest about a scratch night.
 * Preview numbers measure that deployment + its database branch;
 * say which in the report, never quote them as live p95.
 *
 *   npm run build && DATABASE_PATH=$TMPDIR/scratch.db npm run start &
 *   npx tsx scripts/load-preview-p95.ts
 *   PREVIEW_SAMPLES=50 PREVIEW_P95_BUDGET_MS=800 npx tsx scripts/load-preview-p95.ts
 *
 * Exit 1 when any path errors or its p95 exceeds the budget
 * (default 1000 ms — a smoke budget, deliberately loose; the binding
 * thresholds are k6 night-300's p95<500 ms under arrival-rate load).
 * A green preview is NOT capacity evidence. Sequential by design:
 * concurrency belongs to load:test / k6, not to this preview.
 */
import { assertPreviewOrLoopbackTarget } from "./load-target-guard";
import { summarize, type LatencySummary } from "./premarketing/plan";

export const PREVIEW_PATHS = ["/", "/templates", "/templates/sample/wedding", "/api/health"] as const;

export function previewVerdict(
  results: Record<string, LatencySummary>,
  budgetMs: number,
): { ok: boolean; failures: string[] } {
  const failures: string[] = [];
  for (const [p, s] of Object.entries(results)) {
    if (s.count === 0) failures.push(`${p}: no samples`);
    if (s.errors > 0) failures.push(`${p}: ${s.errors} error(s)`);
    if (s.p95 > budgetMs) failures.push(`${p}: p95 ${Math.round(s.p95)}ms > budget ${budgetMs}ms`);
  }
  return { ok: failures.length === 0, failures };
}

async function main(): Promise<void> {
  const base = process.env.BASE_URL ?? "http://localhost:3000";
  assertPreviewOrLoopbackTarget(base); // refuses before any request
  const samples = Math.max(1, Number(process.env.PREVIEW_SAMPLES ?? 20));
  const budget = Math.max(1, Number(process.env.PREVIEW_P95_BUDGET_MS ?? 1000));
  console.log(`Load preview (read-only GET): ${base} — ${samples} samples/path, p95 budget ${budget}ms`);
  const results: Record<string, LatencySummary> = {};
  for (const p of PREVIEW_PATHS) {
    const lat: number[] = [];
    let errors = 0;
    for (let i = 0; i < samples; i++) {
      const t0 = performance.now();
      try {
        const res = await fetch(`${base}${p}`, { method: "GET" });
        await res.text();
        if (!res.ok) errors++;
        else lat.push(performance.now() - t0);
      } catch {
        errors++;
      }
    }
    results[p] = summarize(lat, errors);
    const s = results[p];
    console.log(
      `${p.padEnd(28)} n=${s.count} err=${s.errors} p50=${Math.round(s.p50)}ms ` +
        `p95=${Math.round(s.p95)}ms p99=${Math.round(s.p99)}ms max=${Math.round(s.max)}ms`,
    );
  }
  const verdict = previewVerdict(results, budget);
  console.log(
    verdict.ok
      ? "LOAD PREVIEW: PASS (smoke only — capacity proof is load:test + k6 night-300)"
      : `LOAD PREVIEW: FAIL — ${verdict.failures.join("; ")}`,
  );
  process.exit(verdict.ok ? 0 : 1);
}

if (process.argv[1]?.endsWith("load-preview-p95.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
