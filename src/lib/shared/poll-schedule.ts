/**
 * Live-poll scheduling (hardening slice A, load/connections).
 *
 * The dashboard, invite and door pollers used bare
 * `setInterval(tick, 3000)` with an async tick. Two failure modes
 * under real load:
 *
 * 1. OVERLAP — setInterval does not wait for an async tick. On
 *    venue Wi-Fi a version fetch can take longer than 3 s, so one
 *    tab stacks concurrent polls (each a serverless invocation +
 *    database statements) exactly when the network/database is
 *    already struggling.
 * 2. NO BACKOFF — an offline tab, a 429, or a database outage kept
 *    every open tab hammering every 3 s forever: 300 guests with
 *    the invitation open = 100 requests/s sustained against a
 *    struggling backend, synchronised by the shared event start.
 *
 * startPoller schedules the NEXT tick only after the current one
 * settles (no overlap by construction), jitters every delay
 * ±15% (tabs that mounted together drift apart instead of
 * arriving as one wave), and backs off exponentially on failure
 * (3 s → 6 s → 12 s → 24 s → capped 30 s), resetting on the
 * first success. The success-path rhythm stays the product's
 * 3 s: a healthy poll still learns about a change within one
 * cycle. Client-safe: no imports, timers only.
 */

export interface PollerHandle {
  stop(): void;
}

export interface PollerOptions {
  /** Healthy cadence in ms (the product's 3 s poll). */
  baseMs: number;
  /** Backoff ceiling in ms. Default 30_000. */
  maxMs?: number;
  /** Jitter source in [0, 1). Injectable for tests. */
  random?: () => number;
}

/**
 * Delay before the next tick: base cadence after a success,
 * doubled per consecutive failure up to the ceiling, ±15% jitter
 * either way. Pure — the schedule is test-pinned without timers.
 */
export function nextPollDelayMs(
  baseMs: number,
  consecutiveFailures: number,
  maxMs = 30_000,
  random: () => number = Math.random,
): number {
  const grown =
    consecutiveFailures <= 0
      ? baseMs
      : Math.min(maxMs, baseMs * 2 ** consecutiveFailures);
  const jitterFactor = 0.85 + random() * 0.3;
  return Math.round(grown * jitterFactor);
}

/**
 * Run `tick` on the poll schedule until stop(). The first tick
 * fires after one base interval (callers load immediately
 * themselves, exactly as the old setInterval pollers did).
 * `tick` resolves true on success (including "tab hidden,
 * skipped"), false on failure; a throw counts as failure.
 */
export function startPoller(
  tick: () => Promise<boolean>,
  opts: PollerOptions,
): PollerHandle {
  const maxMs = opts.maxMs ?? 30_000;
  const random = opts.random ?? Math.random;
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(run, nextPollDelayMs(opts.baseMs, failures, maxMs, random));
  };
  const run = async () => {
    let ok = false;
    try {
      ok = await tick();
    } catch {
      ok = false;
    }
    failures = ok ? 0 : failures + 1;
    schedule();
  };
  schedule();
  return {
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
