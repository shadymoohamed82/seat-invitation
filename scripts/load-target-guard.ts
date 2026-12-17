/**
 * Load-test target guard (hardening slice A).
 *
 * scripts/load-test.ts and scripts/k6/night-300.js CREATE an event
 * and guests, hammer booking/check-in, then delete the event.
 * Their headers always said "never against the live site" — but
 * nothing in code enforced it: one mistyped BASE_URL (or a copied
 * command with the production URL) would load-test production
 * data with real users on it. The guard makes the rule code:
 * only loopback targets run. There is deliberately NO override
 * env var — a staging load test, when staging exists, changes
 * this file in review, not a shell variable at 2 a.m.
 */

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function assertLoopbackTarget(baseUrl: string, purpose = "load-test"): void {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(
      `Target ${JSON.stringify(baseUrl)} is not a valid URL. ` +
        `This check runs against a local build only, e.g. BASE_URL=http://localhost:3000.`,
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(
      `Target protocol ${url.protocol} is not http(s). ` +
        `This check runs against a local build only.`,
    );
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(
      `Refusing to ${purpose} non-loopback target ${url.hostname}. ` +
        `This script creates test data; it must never run ` +
        `against the live site or any remote deployment. ` +
        `Use BASE_URL=http://localhost:3000 against a local build.`,
    );
  }
}

/** Back-compat name for the load scripts (message pinned by tests). */
export function assertLoopbackLoadTarget(baseUrl: string): void {
  assertLoopbackTarget(baseUrl, "load-test");
}

/**
 * Legacy live-probe scripts (verify-v251*) defaulted to the live
 * site and create probe events there — one bare invocation wrote
 * test data to production. Loopback always runs; a non-loopback
 * target now needs the operator's explicit ALLOW_LIVE_PROBE=1.
 */
export function assertScratchOrExplicitLiveProbe(
  baseUrl: string,
  env: Record<string, string | undefined> = process.env,
): void {
  try {
    assertLoopbackTarget(baseUrl, "probe");
    return;
  } catch {
    if (env.ALLOW_LIVE_PROBE === "1") return;
    throw new Error(
      `Refusing to probe non-loopback target ${baseUrl}: this script ` +
        `creates probe events. Run it against a scratch server, or set ` +
        `ALLOW_LIVE_PROBE=1 as a deliberate operator act.`,
    );
  }
}
