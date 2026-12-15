/**
 * Next.js instrumentation — runs once when the server starts.
 *
 * Since the migrations round (2026-12-03) it does NOTHING to the
 * database, by design:
 * - Schema comes from `npm run db:migrate` (deploy step / CI), never
 *   from first database open — getDb() fails fast on an unmigrated
 *   database instead of creating schema inside the request path.
 * - The demo seed comes from `npm run db:seed-demo` (deploy step).
 * - The one-time scratch cleanup lives in
 *   migrations/003-scratch-cleanup.sql (recorded once, never re-run).
 *
 * The demo's self-healing survives without startup work: the demo
 * reset route (GET/POST /api/demo/reset) re-seeds ONLY the fixed
 * demo id when it is missing (see ensureDemoSeeded in
 * src/features/events/demo.ts) — one id, one insert, PK-guarded. That route is
 * the only DB write left in the request path that creates the demo.
 *
 * register() stays as a no-op so a future startup step has a home —
 * and so a slow or unreachable database can never 500 the site on a
 * cold start (first live deploy, 2026-12-02: a 5s bridge ping timeout
 * in the old seed threw here and made EVERY request 500).
 */
export async function register(): Promise<void> {
  return;
}

import { logError } from "./lib/logger";

/**
 * Next.js request-error hook: unhandled server errors funnel into
 * the same structured log + Sentry path as api.error. Only the
 * route pattern and digest are logged — never the raw URL (guest
 * tokens live in paths), headers or bodies.
 */
export async function onRequestError(
  error: unknown,
  _request: unknown,
  context: { routePath?: string; routeType?: string },
): Promise<void> {
  const digest =
    error && typeof error === "object" && "digest" in error
      ? String((error as { digest: unknown }).digest).slice(0, 64)
      : undefined;
  logError("request.error", {
    route: context?.routePath,
    code: digest,
    message: error instanceof Error ? error.message : "Unknown request error",
  });
}
