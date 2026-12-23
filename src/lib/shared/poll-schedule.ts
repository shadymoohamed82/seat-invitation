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
  /**
   * Healthy cadence in ms (the product's 3 s poll), or a resolver
   * re-read before every cycle (phase-aware polling). A resolver
   * returning null stops scheduling — no further ticks.
   */
  baseMs: number | (() => number | null);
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
    const baseMs = typeof opts.baseMs === "function" ? opts.baseMs() : opts.baseMs;
    if (baseMs === null) return; // phase over: stop, do not tick again
    // Backoff ceiling follows a slow phase base (30 s far-phase must
    // still back off to 60 s on failure, not cap back to itself).
    const capMs = Math.max(maxMs, baseMs * 2);
    timer = setTimeout(run, nextPollDelayMs(baseMs, failures, capMs, random));
  };
  const run = async () => {
    // Phase may have ended while this tick was waiting: do not
    // spend one last request on a finished event.
    if (typeof opts.baseMs === "function" && opts.baseMs() === null) return;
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

/**
 * Phase-aware invite cadence (cost card 3). The version poll is the
 * sustained cost driver (open invitations x minutes open), but a
 * guest glancing at an invitation days ahead does not need 3 s
 * freshness: >24 h before start polls at 30 s (300 open tabs:
 * 100 -> 10 req/s; per tab-hour 1200 -> 120 requests). Inside
 * 24 h and through the event it stays 3 s, and 12 h after start
 * it stops (null) — the initial load still renders the page.
 * `urgent` (waiting on host approval, or actively picking seats)
 * keeps 3 s in the far phase; it never resurrects a finished
 * event. Unknown/unparseable date fails fast at 3 s: a data
 * problem must never silently slow live updates.
 */
export function phasePollBaseMs(
  eventDateIso: string | null | undefined,
  nowMs: number,
  urgent = false,
): number | null {
  const startMs = eventDateIso ? Date.parse(eventDateIso) : NaN;
  if (!Number.isFinite(startMs)) return 3_000;
  if (nowMs > startMs + 12 * 3_600_000) return null;
  if (urgent) return 3_000;
  return startMs - nowMs > 24 * 3_600_000 ? 30_000 : 3_000;
}
