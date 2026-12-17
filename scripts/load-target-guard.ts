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

/**
 * Read-only preview guard (maturity slice B). The latency preview
 * (scripts/load-preview-p95.ts) writes nothing, so it may measure
 * a Vercel PREVIEW deployment — the production-shaped numbers the
 * local SQLite preview cannot give — under three locks:
 * 1. https + a *.vercel.app hostname that is NOT the production
 *    hostname (seat-invitation.vercel.app is refused outright,
 *    confirmation or not: preview never measures live);
 * 2. the hostname must look like a preview (contains "-git-" or
 *    a deployment hash segment), not a bare project alias;
 * 3. LOAD_PREVIEW_CONFIRM must equal the exact hostname — typing
 *    the host is the deliberate act, a copied command cannot
 *    silently retarget. Mutating load (load-test, k6, poll-night)
 *    stays loopback-only via assertLoopbackLoadTarget above.
 */
const PRODUCTION_HOSTS = new Set(["seat-invitation.vercel.app"]);

export function assertPreviewOrLoopbackTarget(
  baseUrl: string,
  env: Record<string, string | undefined> = process.env,
): void {
  try {
    assertLoopbackTarget(baseUrl, "load-preview");
    return;
  } catch {
    // fall through to the preview checks
  }
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(`Target ${JSON.stringify(baseUrl)} is not a valid URL.`);
  }
  const host = url.hostname.toLowerCase();
  if (PRODUCTION_HOSTS.has(host)) {
    throw new Error(
      `Refusing to load-preview production host ${host}. ` +
        `Preview measurement targets a preview deployment or loopback, never live.`,
    );
  }
  const looksPreview =
    host.endsWith(".vercel.app") &&
    (host.includes("-git-") || /-[a-z0-9]{8,}\.vercel\.app$/.test(host));
  if (url.protocol !== "https:" || !looksPreview) {
    throw new Error(
      `Refusing to load-preview non-preview target ${baseUrl}. ` +
        `Use loopback, or an https Vercel preview URL ` +
        `(…-git-….vercel.app) with LOAD_PREVIEW_CONFIRM=<exact hostname>.`,
    );
  }
  if (env.LOAD_PREVIEW_CONFIRM !== host) {
    throw new Error(
      `Refusing to load-preview ${host} without confirmation: ` +
        `set LOAD_PREVIEW_CONFIRM=${host} as the deliberate act.`,
    );
  }
}
