/**
 * Playwright global setup for the visual baselines — runs ONCE per
 * `npx playwright test` invocation, in the main process, before any
 * worker starts.
 *
 * Why global setup and not beforeAll: a FAILED test restarts the
 * worker, and a restarted worker re-runs beforeAll/afterAll in a
 * fresh module instance (proven by probe: a deliberate failure split
 * one file's hooks into two runs, counter reset). Every re-run created
 * another baseline event until the 10/min `import` bucket 429'd and
 * killed the run. Global setup cannot re-run that way — there is
 * exactly one create per run, and exactly one delete (teardown).
 *
 * How the tests get the state: process.env. Workers are forked after
 * global setup completes, so the variables set here are visible to
 * them (verified by probe). NO secret is ever written to a file: the
 * host secret lives only in memory (global setup → env → tests →
 * teardown). If env propagation ever breaks on a Playwright upgrade,
 * the spec's beforeAll fails fast with a clear error instead of
 * silently testing the wrong event.
 *
 * The server must already be running (scratch, demo seeded); BASE_URL
 * points at it. The event date is today + 92 days, 19:00, so the
 * dashboard headline reads "The night begins in 92 days" at any hour
 * of any day (start-of-day counting — see the spec header).
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DAYS_AHEAD = 92;

export default async function globalSetup() {
  const health = await fetch(`${BASE}/api/events`);
  if (!health.ok) {
    throw new Error(
      `visual baselines need a scratch server at ${BASE} (got ${health.status}) — start one with DATABASE_PATH=$TMPDIR/screens.db npm run start, demo seeded, and pass its URL as BASE_URL.`,
    );
  }
  // Account-based creation (settled 2026-12-14, no secret host
  // link): anonymous event create now answers 403
  // ACCOUNT_REQUIRED, which broke this harness silently while it
  // stayed manual-local. Register one throwaway account on the
  // SCRATCH server per run (unique email, random password, never
  // written anywhere) and carry its session + CSRF cookies on
  // every mutation, exactly as a browser would.
  const registered = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify({
      email: `baseline-${Date.now()}@scratch.invalid`,
      password: `Scratch-${Math.random().toString(36).slice(2)}-${Date.now()}!`,
    }),
  });
  if (registered.status !== 201) {
    throw new Error(
      `baseline account register failed: ${registered.status} ${(await registered.text()).slice(0, 200)}`,
    );
  }
  const setCookies = registered.headers.getSetCookie();
  const pick = (name: string) =>
    setCookies
      .find((c) => c.startsWith(`${name}=`))
      ?.split(";")[0]
      .slice(name.length + 1) ?? "";
  const session = pick("si_session");
  const csrf = pick("si_csrf");
  if (!session || !csrf) {
    throw new Error("baseline register issued no session/CSRF cookies");
  }
  const authHeaders = {
    "Content-Type": "application/json",
    Origin: BASE,
    Cookie: `si_session=${session}; si_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
  const date = new Date(Date.now() + DAYS_AHEAD * 86400_000);
  date.setHours(19, 0, 0, 0);
  const created = await fetch(`${BASE}/api/events`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      name: "Baseline Night",
      date: date.toISOString(),
      venueId: "grand-hall",
    }),
  });
  if (created.status === 429) {
    throw new Error(
      `baseline event create hit the 10/min import limit (429) — the scratch server's import bucket is spent; wait 60 s and rerun.`,
    );
  }
  if (created.status !== 201) {
    throw new Error(
      `baseline event create failed: ${created.status} ${(await created.text()).slice(0, 200)}`,
    );
  }
  const createdBody = (await created.json()) as {
    event: { id: string };
    hostSecret: string;
  };
  const imported = await fetch(
    `${BASE}/api/events/${createdBody.event.id}/guests?host=${createdBody.hostSecret}`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ rows: [{ name: "Baseline Guest", partySize: 1 }] }),
    },
  );
  if (imported.status !== 201) {
    throw new Error(
      `baseline guest import failed: ${imported.status} ${(await imported.text()).slice(0, 200)}`,
    );
  }
  const guests = ((await imported.json()) as { guests: { token: string }[] })
    .guests;
  // Door runtime needs its credential link (fragment, never query):
  // mint it as the owning account so axe/screenshots scan the real
  // door, not the door-link gate. In-memory only, like the rest.
  const door = await fetch(
    `${BASE}/api/events/${createdBody.event.id}/door-credential`,
    { method: "POST", headers: authHeaders },
  );
  if (door.status !== 201) {
    throw new Error(
      `baseline door credential failed: ${door.status} ${(await door.text()).slice(0, 200)}`,
    );
  }
  const doorBody = (await door.json()) as { doorLink: string };
  process.env.BASELINE_DOOR_LINK = doorBody.doorLink;
  process.env.BASELINE_EVENT_ID = createdBody.event.id;
  process.env.BASELINE_HOST_SECRET = createdBody.hostSecret;
  process.env.BASELINE_GUEST_TOKEN = guests[0].token;
  // Teardown deletes as the owning account; same in-memory-only
  // rule as the host secret above.
  process.env.BASELINE_COOKIE = authHeaders.Cookie;
  process.env.BASELINE_CSRF = csrf;
}
