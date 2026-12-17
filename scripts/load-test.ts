/**
 * Load test — booking path, no new dependency (v2.7).
 *
 * Uses only the built-in fetch: N concurrent workers hammer the
 * guest booking path (hold → confirm) against a running production
 * build, and report p50/p95/p99 latency + success/failure counts.
 *
 * Usage (against the LOCAL production build only):
 *   npm run build && npm run start &   # localhost:3000
 *   BASE_URL=http://localhost:3000 npm run load:test
 *   # sustained load, one round per minute (stays under the
 *   # 20/min per-identity booking bucket):
 *   LOAD_ROUNDS=5 LOAD_DELAY_MS=65000 npm run load:test
 *
 * NEVER run this against the live site: the amendment binds load
 * tests to a safe isolated environment only. The live demo is
 * production data with real users on it. The local run is the
 * honest number for the bridge's ceiling; a staging run is the
 * follow-up once a staging deployment exists.
 *
 * The test creates its own scratch event + guests through the public
 * API, books seats, then DELETES the event — nothing is left behind
 * in the local database. It needs a host secret, which it reads from
 * the create response (never logged).
 */
import { assertLoopbackLoadTarget } from "./load-target-guard";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// Slice A: the "never live" rule is code, not a comment — a
// non-loopback BASE_URL refuses before any request is made.
assertLoopbackLoadTarget(BASE);
const USERS = Number(process.env.LOAD_USERS ?? 10);
// Default 1 round: the booking bucket is 20 mutations/min PER
// IDENTITY, and every request from this machine shares one IP —
// 10 users × 1 round is 10 holds + 10 confirms = exactly the 20
// the bucket allows. More rounds in one minute do not measure the
// booking path; they measure the rate limiter (429). Real traffic
// spreads across guest IPs, so the per-IP ceiling is not a
// per-event ceiling. To measure sustained load, run with
// LOAD_ROUNDS=5 LOAD_DELAY_MS=65000 (one round per minute).
const ROUNDS = Number(process.env.LOAD_ROUNDS ?? 1);
const DELAY_MS = Number(process.env.LOAD_DELAY_MS ?? 0);

interface Timed {
  ms: number;
  ok: boolean;
  status: number;
  /** First bytes of a failed body, for diagnosis (never a secret). */
  errorBody?: string;
}

async function timed(fn: () => Promise<Response>): Promise<Timed> {
  const start = performance.now();
  try {
    const res = await fn();
    const body = await res.text();
    return {
      ms: performance.now() - start,
      ok: res.ok,
      status: res.status,
      ...(res.ok ? {} : { errorBody: body.slice(0, 200) }),
    };
  } catch {
    return { ms: performance.now() - start, ok: false, status: 0 };
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main(): Promise<void> {
  console.log(`Load test: ${BASE} — ${USERS} users × ${ROUNDS} rounds (hold → confirm)`);
  // One scratch event via the public create API.
  const created = await fetch(`${BASE}/api/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Load Test Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    }),
  });
  if (!created.ok) {
    console.error(`Create event failed: ${created.status} ${(await created.text()).slice(0, 200)}`);
    process.exit(1);
  }
  const createdBody = (await created.json()) as { event: { id: string }; hostSecret: string };
  const eventId = createdBody.event.id;
  const hostSecret = createdBody.hostSecret;
  console.log(`Scratch event ${eventId} created (deleted at the end).`);

  // Import ALL guests in ONE call (the import bucket is 10/min per
  // identity — one call per guest would 429 the test itself).
  const totalGuests = USERS * ROUNDS;
  const importRes = await fetch(`${BASE}/api/events/${eventId}/guests?host=${hostSecret}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      rows: Array.from({ length: totalGuests }, (_, i) => ({
        name: `Load Guest ${i + 1}`,
        partySize: 1,
      })),
    }),
  });
  const importBody = (await importRes.json()) as { guests?: { token: string }[]; saved?: number };
  const tokens: string[] = (importBody.guests ?? []).map((g) => g.token);
  if (tokens.length < totalGuests) {
    console.error(`Guest import saved ${importBody.saved ?? 0} of ${totalGuests}: ${importRes.status}`);
    process.exit(1);
  }

  // Each worker: hold a distinct seat, then confirm it. Seats are
  // distinct per worker (seat ids are read once from the event).
  const eventRes = await fetch(`${BASE}/api/events/${eventId}`);
  const eventBody = (await eventRes.json()) as {
    seats: { id: string; status: string }[];
    event?: { mealOptions?: string[] };
  };
  // Confirm must send a meal the event actually offers — the old
  // hardcoded "Meat" drifted from the default options ("Meat dish")
  // and every confirm 400'd, so the load gate measured rejections.
  const meal = eventBody.event?.mealOptions?.[0] ?? "Meat dish";
  const freeSeats = eventBody.seats.filter((s) => s.status === "FREE").slice(0, USERS);
  if (freeSeats.length < USERS) {
    console.error("Not enough free seats for the load test.");
    process.exit(1);
  }

  const latencies: number[] = [];
  const byStatus = new Map<number, number>();
  let ok = 0;
  let failed = 0;
  let results0Error = "";
  for (let round = 0; round < ROUNDS; round++) {
    if (round > 0 && DELAY_MS > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
    // Fresh guests each round (a confirmed guest cannot book twice) —
    // taken from the bulk import above, USERS per round.
    const roundTokens: string[] = tokens.slice(round * USERS, (round + 1) * USERS);
    const results = await Promise.all(
      roundTokens.map(async (token, i) => {
        // Each round re-uses the same seat set after the previous
        // round's guests are removed below — seats free up because
        // the guests (and their bookings) are deleted per round.
        const seatId = freeSeats[i].id;
        const hold = await timed(() =>
          fetch(`${BASE}/api/invite/${token}/hold`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ seatId }),
          }),
        );
        if (!hold.ok) return hold;
        return timed(() =>
          fetch(`${BASE}/api/invite/${token}/confirm`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ meal }),
          }),
        );
      }),
    );
    for (const r of results) {
      latencies.push(r.ms);
      byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
      if (r.ok) ok++;
      else {
        failed++;
        if (!results0Error && r.errorBody) results0Error = r.errorBody;
      }
    }
    // Clean the round's guests so the seats free up for the next round.
    const guestsRes = await fetch(`${BASE}/api/events/${eventId}?host=${hostSecret}`);
    const guestsBody = (await guestsRes.json()) as { guests: { id: string; name: string }[] };
    const roundNames = new Set(
      Array.from({ length: USERS }, (_, i) => `Load Guest ${round * USERS + i + 1}`),
    );
    for (const g of guestsBody.guests.filter((x) => roundNames.has(x.name))) {
      // Guest removal is PATCH {action:"remove"} — there is no DELETE
      // on this route (it answers 405). A failed removal must fail
      // the run loudly: silently-ignored deletes once made every
      // later round 409 (seats stayed BOOKED).
      const rm = await fetch(`${BASE}/api/events/${eventId}/guests/${g.id}?host=${hostSecret}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "remove" }),
      });
      if (!rm.ok) {
        console.error(`Guest removal failed: ${rm.status} ${(await rm.text()).slice(0, 200)}`);
        process.exit(1);
      }
    }
  }

  latencies.sort((a, b) => a - b);
  console.log(`Requests: ${latencies.length} (ok ${ok}, failed ${failed})`);
  console.log(`By status: ${[...byStatus.entries()].map(([s, n]) => `${s}×${n}`).join(", ")}`);
  const firstError = results0Error;
  if (firstError) console.error(`First failure body: ${firstError}`);
  console.log(`Latency ms — p50 ${percentile(latencies, 50).toFixed(0)}, p95 ${percentile(latencies, 95).toFixed(0)}, p99 ${percentile(latencies, 99).toFixed(0)}, max ${latencies[latencies.length - 1]?.toFixed(0)}`);

  // Delete the scratch event — nothing is left behind.
  const del = await fetch(`${BASE}/api/events/${eventId}?host=${hostSecret}`, { method: "DELETE" });
  console.log(`Scratch event deleted: ${del.ok}`);
  if (!del.ok || failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
