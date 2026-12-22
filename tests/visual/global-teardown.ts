/**
 * Playwright global teardown for the visual baselines — runs ONCE
 * after the run (pass or fail), in the main process. Deletes the
 * baseline event global setup created, so nothing is left behind in
 * the scratch DB. The host secret comes from the same in-memory env
 * global setup set — it is never written to a file.
 *
 * If the run is killed hard (SIGKILL) teardown never runs and the
 * "Baseline Night" event stays in the SCRATCH db only; the db is
 * discarded with the round.
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

export default async function globalTeardown() {
  const eventId = process.env.BASELINE_EVENT_ID;
  const hostSecret = process.env.BASELINE_HOST_SECRET;
  if (!eventId || !hostSecret) return;
  const headers: Record<string, string> = { Origin: BASE };
  if (process.env.BASELINE_COOKIE) headers.Cookie = process.env.BASELINE_COOKIE;
  if (process.env.BASELINE_CSRF) {
    headers["x-csrf-token"] = process.env.BASELINE_CSRF;
  }
  const res = await fetch(`${BASE}/api/events/${eventId}?host=${hostSecret}`, {
    method: "DELETE",
    headers,
  });
  if (res.status !== 200) {
    // eslint-disable-next-line no-console
    console.error(
      `visual baselines: teardown DELETE failed (${res.status}) — scratch event ${eventId} left in the scratch DB; delete it by hand.`,
    );
  }
}
