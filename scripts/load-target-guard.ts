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

export function assertLoopbackLoadTarget(baseUrl: string): void {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(
      `Load target ${JSON.stringify(baseUrl)} is not a valid URL. ` +
        `Load tests run against a local build only, e.g. BASE_URL=http://localhost:3000.`,
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(
      `Load target protocol ${url.protocol} is not http(s). ` +
        `Load tests run against a local build only.`,
    );
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(
      `Refusing to load-test non-loopback target ${url.hostname}. ` +
        `This script creates and deletes events; it must never run ` +
        `against the live site or any remote deployment. ` +
        `Use BASE_URL=http://localhost:3000 against a local build.`,
    );
  }
}
