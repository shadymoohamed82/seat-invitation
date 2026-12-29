/**
 * Poll-night load (maturity slice B) — the realistic read load of
 * an event night, as opposed to the booking-path load:test and
 * the sequential load-preview.
 *
 * Shape: N guests with the invitation open, each polling
 * GET /api/invite/<own token>/version every ~3 s (the product
 * cadence, offsets spread across the interval the way jittered
 * real tabs drift), plus one dashboard polling
 * /api/events/<id>/version. That is the sustained load the
 * connection budget is built around: 300 guests ≈ 100 req/s.
 * Rate limits are per-token for invite-version, so distinct
 * guest tokens from one load-generator IP measure the poll path,
 * not the limiter (a 429 here is a finding, reported by status).
 *
 * Loopback ONLY (assertLoopbackLoadTarget, no override): this
 * script creates an event + guests and deletes the event after.
 * Preview deployments are for the read-only load-preview-p95.
 *
 *   npm run build && DATABASE_PATH=$TMPDIR/scratch.db npm run start &
 *   npm run load:poll                                  # 60 pollers, 15 s
 *   POLLERS=300 POLL_SECONDS=60 npm run load:poll      # the night shape
 *
 * Honest numbers: a local build on SQLite (or scratch PG via
 * DATABASE_URL on the server) measures that stack. Report the
 * stack with the p95; never quote it as the live night's p95.
 * Exit 1 on any error status or p95 over POLL_P95_BUDGET_MS
 * (default 500, the k6 night-300 threshold).
 */
import { assertLoopbackLoadTarget } from "./load-target-guard";
import { registerScratchOrganizer } from "./load-organizer";
import { summarize } from "./premarketing/plan";

/** Deterministic even spread of first-tick offsets in [0, interval). */
export function planPollerOffsets(pollers: number, intervalMs: number): number[] {
  if (pollers <= 0) return [];
  return Array.from({ length: pollers }, (_, i) =>
    Math.floor((i * intervalMs) / pollers),
  );
}

export function pollNightVerdict(
  result: { errors: number; p95Ms: number },
  budgetMs: number,
): { ok: boolean; failures: string[] } {
  const failures: string[] = [];
  if (result.errors > 0) failures.push(`${result.errors} error response(s)`);
  if (result.p95Ms > budgetMs) {
    failures.push(`p95 ${Math.round(result.p95Ms)}ms > budget ${budgetMs}ms`);
  }
  return { ok: failures.length === 0, failures };
}

interface Sample {
  ms: number;
  status: number;
}

async function pollOnce(url: string, samples: Sample[]): Promise<void> {
  const t0 = performance.now();
  try {
    const res = await fetch(url, { cache: "no-store" });
    await res.text();
    samples.push({ ms: performance.now() - t0, status: res.status });
  } catch {
    samples.push({ ms: performance.now() - t0, status: 0 });
  }
}

async function runPoller(
  url: string,
  offsetMs: number,
  intervalMs: number,
  deadline: number,
  samples: Sample[],
): Promise<void> {
  await new Promise((r) => setTimeout(r, offsetMs));
  while (Date.now() < deadline) {
    const tickStart = Date.now();
    await pollOnce(url, samples);
    // Healthy cadence with the client's ±15% jitter, next tick
    // only after this one settles (startPoller semantics).
    const jittered = intervalMs * (0.85 + Math.random() * 0.3);
    const wait = Math.max(0, tickStart + jittered - Date.now());
    if (Date.now() + wait >= deadline) break;
    await new Promise((r) => setTimeout(r, wait));
  }
}

async function main(): Promise<void> {
  const base = process.env.BASE_URL ?? "http://localhost:3000";
  assertLoopbackLoadTarget(base); // refuses before any request
  const pollers = Math.max(1, Number(process.env.POLLERS ?? 60));
  const seconds = Math.max(3, Number(process.env.POLL_SECONDS ?? 15));
  const intervalMs = Math.max(500, Number(process.env.POLL_INTERVAL_MS ?? 3000));
  const budget = Math.max(1, Number(process.env.POLL_P95_BUDGET_MS ?? 500));
  console.log(
    `Poll-night load: ${base} — ${pollers} invite pollers + 1 dashboard, ` +
      `${seconds}s, ~${intervalMs}ms cadence (expected ~${Math.round((pollers / intervalMs) * 1000)} req/s)`,
  );

  const organizer = await registerScratchOrganizer(base, "poll");
  const created = await fetch(`${base}/api/events`, {
    method: "POST",
    headers: organizer.headers,
    body: JSON.stringify({
      name: "Poll Night Load",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    }),
  });
  if (!created.ok) {
    console.error(`Create event failed: ${created.status}`);
    process.exit(1);
  }
  const { event } = (await created.json()) as { event: { id: string } };
  try {
    const importRes = await fetch(`${base}/api/events/${event.id}/guests`, {
      method: "POST",
      headers: organizer.headers,
      body: JSON.stringify({
        rows: Array.from({ length: pollers }, (_, i) => ({
          name: `Poll Guest ${i + 1}`,
          partySize: 1,
        })),
      }),
    });
    const importBody = (await importRes.json()) as {
      guests?: { token: string }[];
    };
    const tokens = (importBody.guests ?? []).map((g) => g.token);
    if (tokens.length < pollers) {
      console.error(`Guest import saved ${tokens.length} of ${pollers}`);
      process.exit(1);
    }

    const samples: Sample[] = [];
    const deadline = Date.now() + seconds * 1000;
    const offsets = planPollerOffsets(pollers, intervalMs);
    const started = Date.now();
    await Promise.all([
      ...tokens.map((token, i) =>
        runPoller(`${base}/api/invite/${token}/version`, offsets[i], intervalMs, deadline, samples),
      ),
      runPoller(`${base}/api/events/${event.id}/version`, 0, intervalMs, deadline, samples),
    ]);
    const elapsedS = (Date.now() - started) / 1000;
    const ok = samples.filter((s) => s.status >= 200 && s.status < 300);
    const errors = samples.length - ok.length;
    const byStatus = new Map<number, number>();
    for (const s of samples) byStatus.set(s.status, (byStatus.get(s.status) ?? 0) + 1);
    const summary = summarize(ok.map((s) => s.ms), errors);
    console.log(
      `Requests ${samples.length} in ${elapsedS.toFixed(1)}s ` +
        `(${(samples.length / elapsedS).toFixed(1)} req/s), ` +
        `by status ${[...byStatus.entries()].map(([s, n]) => `${s}×${n}`).join(", ")}`,
    );
    console.log(
      `Latency ms — p50 ${Math.round(summary.p50)}, p95 ${Math.round(summary.p95)}, ` +
        `p99 ${Math.round(summary.p99)}, max ${Math.round(summary.max)}`,
    );
    console.log(
      `POLL_NIGHT_JSON ${JSON.stringify({
        pollers, seconds, intervalMs, requests: samples.length,
        reqPerSec: Number((samples.length / elapsedS).toFixed(1)),
        errors, p50Ms: Math.round(summary.p50), p95Ms: Math.round(summary.p95),
        p99Ms: Math.round(summary.p99), maxMs: Math.round(summary.max),
      })}`,
    );
    const verdict = pollNightVerdict({ errors, p95Ms: summary.p95 }, budget);
    console.log(
      verdict.ok
        ? "POLL-NIGHT LOAD: PASS (this stack only — name it with the numbers)"
        : `POLL-NIGHT LOAD: FAIL — ${verdict.failures.join("; ")}`,
    );
    if (!verdict.ok) process.exitCode = 1;
  } finally {
    const del = await fetch(`${base}/api/events/${event.id}`, {
      method: "DELETE",
      headers: organizer.headers,
    });
    console.log(`Scratch event deleted: ${del.ok}`);
    if (!del.ok) process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith("load-poll-night.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
