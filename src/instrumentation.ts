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
  const { ensureDemoSeeded, cleanupLiveVerificationEvents, cleanupLiveVerificationVenues } = await import("./lib/demo");
  // The seed must never take the site down: if the database is slow
  // to answer on a cold start (Neon waking up, worker still starting),
  // log and continue — the next cold start retries the seed, and the
  // site serves pages meanwhile. (First live deploy, 2026-12-02: a
  // 5s bridge ping timeout threw here and made EVERY request 500.)
  try {
    ensureDemoSeeded();
  } catch (err) {
    console.error("[instrumentation] demo seed failed, continuing:", err);
  }
  // One-time test-data cleanup (v2.2): the two "Live Verification
  // Dinner" scratch events from the v2.1 live-verification run. Guarded
  // by exact name + creation cutoff inside the function; harmless to
  // run on every cold start — after the first run there is nothing left.
  try {
    const removed = cleanupLiveVerificationEvents();
    if (removed > 0) {
      console.log(`[instrumentation] removed ${removed} live-verification scratch event(s)`);
    }
  } catch (err) {
    console.error("[instrumentation] scratch cleanup failed, continuing:", err);
  }
  // One-time test-data cleanup (v2.3.1): the "Arabic Hall" /
  // "English Hall" / "Photo Hall" custom venue rows from the v2.3
  // live-verification run. Their events were deleted, but the venue
  // rows survived as "Saved halls". Same discipline as the event
  // cleanup above — guarded by exact name + is_custom + unreferenced
  // inside the function; harmless to run on every cold start —
  // after the first run there is nothing left.
  try {
    const removed = cleanupLiveVerificationVenues();
    if (removed > 0) {
      console.log(`[instrumentation] removed ${removed} live-verification scratch venue(s)`);
    }
  } catch (err) {
    console.error("[instrumentation] scratch venue cleanup failed, continuing:", err);
  }
}
