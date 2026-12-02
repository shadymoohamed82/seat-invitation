/**
 * Next.js instrumentation — runs once when the server starts.
 *
 * Its only job: seed the hosted demo event (see src/lib/demo.ts) when
 * the production database is empty. Guards:
 * - Never during `next build`: the build machine must not touch the
 *   production database (DATABASE_URL can be present in the build env
 *   on Vercel).
 * - Never without DATABASE_URL: local dev keeps its own seed script
 *   (`npm run db:setup`); the auto-seed is for the hosted demo only.
 * - The seed itself is idempotent and race-safe (fixed demo id +
 *   empty-table check), so a cold start costs one COUNT query.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.DATABASE_URL) return;
  const { ensureDemoSeeded } = await import("./lib/demo");
  ensureDemoSeeded();
}
