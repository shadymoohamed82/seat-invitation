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
