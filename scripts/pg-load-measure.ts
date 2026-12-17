/**
 * Postgres concurrency + perf measurement (maturity slice B) —
 * the DB-layer companion to load:poll (HTTP shape) and k6
 * night-300 (arrival-rate night).
 *
 * Workload = the three 3 s poll statements at night scale
 * (300 guests): inviteVersionByToken, eventVersionIfExists,
 * stillOutside, each driven at concurrency 1/2/4/8/16 through a
 * pool capped at the production budget (max 2 — queueing at the
 * pool is part of what is being measured, poolStats waiting is
 * sampled through the run).
 *
 * Modes, labelled in every output line:
 * - REAL: PG_LOAD_URL=postgres://…@localhost/seat_load_scratch
 *   (assertScratchPgUrl: loopback + scratch name, no override).
 *   Seeds its own event + guests in that database and deletes
 *   the event after. Numbers are that Postgres on that machine.
 * - PG-MEM (default, no PG_LOAD_URL): in-process dialect
 *   emulator. Proves the workload runs and the queueing shape;
 *   timings are NOT Postgres timings and must not be quoted as
 *   such. DATABASE_URL being set refuses the run entirely, so a
 *   live connection string in the shell can never be picked up
 *   by accident.
 *
 *   npm run load:pg
 *   PG_LOAD_URL=postgres://u:p@localhost:5432/seat_load_scratch npm run load:pg
 *   PG_LOAD_GUESTS=300 PG_LOAD_OPS=200 npm run load:pg
 */
import { createRequire } from "node:module";
import {
  __setDbForTests,
  closeDb,
  createPgAdapter,
  createPgPool,
  getDb,
  type DbAdapter,
} from "../src/lib/db";
import { poolStats } from "../src/lib/pg-pool";
import { assertScratchPgUrl } from "./scratch-pg-guard";
import { summarize } from "./premarketing/plan";
import { ensureVenues } from "../src/features/seating";
import {
  createEvent,
  deleteEvent,
  eventVersionIfExists,
  inviteVersionByToken,
} from "../src/features/events";
import { saveGuests } from "../src/features/guests";
import { stillOutside } from "../src/features/checkin";

const require = createRequire(import.meta.url);

interface Rig {
  adapter: DbAdapter;
  mode: string;
  stats: () => { total: number; idle: number; waiting: number };
}

async function buildRig(): Promise<Rig> {
  const url = process.env.PG_LOAD_URL;
  if (url) {
    const { database } = assertScratchPgUrl(url, "pg-load");
    const pool = createPgPool(url, { ssl: false });
    return {
      adapter: createPgAdapter(pool as never),
      mode: `REAL Postgres (loopback scratch db "${database}", pool max 2)`,
      stats: () => poolStats(pool),
    };
  }
  if (process.env.DATABASE_URL) {
    throw new Error(
      "Refusing: DATABASE_URL is set. Unset it, or point PG_LOAD_URL at a loopback scratch database.",
    );
  }
  const { newDb } = require("pg-mem") as typeof import("pg-mem");
  const memDb = newDb();
  const pool = new (memDb.adapters.createPg().Pool)({ max: 2 });
  return {
    adapter: createPgAdapter(pool as never, {
      txHooks: {
        backup: () => memDb.backup(),
        restore: (s: unknown) => (s as { restore: () => void }).restore(),
      },
    }),
    mode: "PG-MEM dialect emulator (timings are NOT Postgres timings)",
    stats: () => ({
      total: pool.totalCount ?? 0,
      idle: pool.idleCount ?? 0,
      waiting: pool.waitingCount ?? 0,
    }),
  };
}

async function measure(
  label: string,
  concurrency: number,
  ops: number,
  fn: (i: number) => Promise<unknown>,
  stats: Rig["stats"],
): Promise<void> {
  const latencies: number[] = [];
  let errors = 0;
  let maxWaiting = 0;
  let next = 0;
  const sampler = setInterval(() => {
    maxWaiting = Math.max(maxWaiting, stats().waiting);
  }, 5);
  const t0 = performance.now();
  try {
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        for (;;) {
          const i = next++;
          if (i >= ops) return;
          const start = performance.now();
          try {
            await fn(i);
            latencies.push(performance.now() - start);
          } catch {
            errors++;
          }
        }
      }),
    );
  } finally {
    clearInterval(sampler);
  }
  const elapsedS = (performance.now() - t0) / 1000;
  const s = summarize(latencies, errors);
  console.log(
    `${label.padEnd(24)} c=${String(concurrency).padStart(2)} ops=${ops} ` +
      `${(ops / elapsedS).toFixed(0).padStart(6)} ops/s p50=${Math.round(s.p50)}ms ` +
      `p95=${Math.round(s.p95)}ms max=${Math.round(s.max)}ms err=${errors} ` +
      `poolWaitingMax=${maxWaiting}`,
  );
  if (errors > 0) process.exitCode = 1;
}

async function main(): Promise<void> {
  const guests = Math.max(1, Number(process.env.PG_LOAD_GUESTS ?? 300));
  const ops = Math.max(10, Number(process.env.PG_LOAD_OPS ?? 200));
  const rig = await buildRig();
  console.log(`PG load measure — ${rig.mode}; ${guests} guests, ${ops} ops/level`);
  await __setDbForTests(rig.adapter);
  let eventId: string | null = null;
  try {
    await ensureVenues();
    const event = await createEvent({
      name: "PG Load Measure",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "general",
      generalOpen: true,
    });
    eventId = event.id;
    const saved = await saveGuests(
      eventId,
      Array.from({ length: guests }, (_, i) => ({
        name: `Load Guest ${i + 1}`,
        partySize: 1,
      })),
    );
    const tokens = saved.map((g) => g.token as string);
    await getDb(); // warm migrated probe outside the timings
    // Warm each workload once (JIT/planner/emulator caches) so the
    // c=1 row is not a cold-start measurement in disguise.
    for (let i = 0; i < 20; i++) {
      await inviteVersionByToken(tokens[i % tokens.length]);
      await eventVersionIfExists(eventId);
      await stillOutside(eventId);
    }
    for (const c of [1, 2, 4, 8, 16]) {
      await measure("inviteVersionByToken", c, ops,
        (i) => inviteVersionByToken(tokens[i % tokens.length]), rig.stats);
      await measure("eventVersionIfExists", c, ops,
        () => eventVersionIfExists(eventId as string), rig.stats);
      await measure("stillOutside", c, Math.min(ops, 100),
        () => stillOutside(eventId as string), rig.stats);
    }
    console.log(`PG LOAD MEASURE: done (${rig.mode})`);
  } finally {
    if (eventId) await deleteEvent(eventId).catch(() => undefined);
    await closeDb().catch(() => undefined);
  }
}

if (process.argv[1]?.endsWith("pg-load-measure.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
