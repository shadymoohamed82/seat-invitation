/**
 * Well-Architected slice C — load + failure numbers (scratch only).
 *
 * What this measures, against the REAL service layer (not a mock of
 * it) on a throwaway SQLite file in the OS temp dir:
 *
 *   A. Concurrent users — invite-version poll (the 3 s night read),
 *      hold→confirm booking, and door check-in, each swept over
 *      concurrency levels; reports ops/s + p50/p95/p99/max and the
 *      "knee" (first level over the p95 budget, or where throughput
 *      stops growing while latency keeps climbing).
 *   B. Network drop / reconnect idempotency — a door outbox batch
 *      whose response is "lost" is resent verbatim (twice, racing);
 *      a same-operationId storm and a same-guest duplicate storm
 *      must each produce exactly one check-in row / one first entry.
 *   C. Slow DB / DB failure / external failure recovery — a fault
 *      wrapper around the real DbAdapter injects per-statement
 *      delay, then hard failure, then clears; a loopback stub
 *      external service returns 503s, then hangs, then recovers,
 *      while the client retries on the product poll backoff
 *      schedule (src/lib/shared/poll-schedule.ts, time-scaled and
 *      labelled). Recovery time and post-recovery p95 are measured;
 *      data integrity is re-checked after every fault.
 *
 * Honest scope (read before quoting any number):
 * - SQLite in-process on this machine is NOT Vercel + Neon. It is a
 *   single-writer store with no network hop; absolute latencies do
 *   not transfer. What transfers: correctness invariants under
 *   concurrency/replay/failure, the shape of saturation (where
 *   throughput plateaus and latency queues), and relative cost of
 *   paths (poll vs booking vs check-in). Production-shaped numbers
 *   still need load:poll / load:pg / load-preview on a preview
 *   deployment + scratch Neon branch (docs/connection-budget.md).
 * - The external stub models a dependency's failure modes; it does
 *   not prove any real provider's behaviour. The product has no
 *   generic external-retry wrapper — AI calls carry their own
 *   timeouts (src/features/ai/text-provider.ts); the retry loop
 *   here is the poll schedule applied to a stub, labelled as such.
 *
 * Safety: refuses if DATABASE_URL is set (a live connection string
 * in the shell can never be picked up); DATABASE_PATH, if set, must
 * look scratch/test and live under the temp dir, else a fresh temp
 * file is created and deleted. The only socket opened is a
 * loopback stub on an ephemeral port. Nothing leaves the machine.
 *
 *   npx tsx scripts/wellarch-load-failure.ts           # human table
 *   npx tsx scripts/wellarch-load-failure.ts --json    # machine JSON
 *   WELLARCH_GUESTS=300 WELLARCH_OPS=200 npx tsx scripts/wellarch-load-failure.ts
 *
 * Exit 1 if any correctness invariant fails (latency over budget is
 * reported, not fatal — the knee is a finding, not a gate, until a
 * production-shaped baseline exists).
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { __setDbForTests, closeDb, getDb, rows } from "../src/lib/db";
import {
  FaultAdapter,
  assertScratchEnv,
  findKnee,
  retryWithBackoff,
  runConcurrent,
  type LevelResult,
} from "./wellarch-helpers";
import { migrateDatabase } from "../src/lib/migrations";
import { newOperationId } from "../src/lib/tokens";
import { checkIn, syncCheckIns } from "../src/features/checkin";
import {
  createEvent,
  deleteEvent,
  inviteVersionByToken,
} from "../src/features/events";
import { saveGuests } from "../src/features/guests";
import {
  confirmBooking,
  ensureVenues,
  holdSeat,
  listSeats,
} from "../src/features/seating";

/* ------------------------------------------------------------------ */
/* Harness phases                                                      */
/* ------------------------------------------------------------------ */

const SCAN_AT = "2027-03-12T19:02:00.000Z";
const P95_BUDGET_MS = 500; // k6 night-300 / load:poll threshold

interface Report {
  stack: string;
  guests: number;
  poll: LevelResult[];
  pollKnee: ReturnType<typeof findKnee>;
  booking: LevelResult[];
  checkinConcurrent: LevelResult;
  idempotency: Record<string, number | boolean>;
  slowDb: { delayMs: number; result: LevelResult }[];
  dbFailure: { attempts: number; errors: number; recoveryMs: number; after: LevelResult };
  external: { scenario: string; attempts: number; totalMs: number; delaysMs: number[] }[];
  rssMb: { start: number; end: number };
  invariants: { name: string; ok: boolean; detail: string }[];
}

async function seedEvent(name: string, guestCount: number) {
  const event = await createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const guests = await saveGuests(
    event.id,
    Array.from({ length: guestCount }, (_, i) => ({
      name: `WellArch Guest ${i + 1}`,
      partySize: 1,
    })),
  );
  return { event, guests };
}

async function confirmGuests(eventId: string, guests: { id: string }[]) {
  const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
  for (let i = 0; i < guests.length; i++) {
    await holdSeat(guests[i]!.id, seats[i]!.id);
    await confirmBooking(guests[i]!.id, "Meat", null);
  }
}

async function checkinRowCount(operationId?: string): Promise<number> {
  const db = await getDb();
  const sql = operationId
    ? "SELECT COUNT(*) AS n FROM checkin_events WHERE operation_id = ?"
    : "SELECT COUNT(*) AS n FROM checkin_events";
  const params = operationId ? [operationId] : [];
  return rows<{ n: number }>(await db.prepare(sql).all(...params))[0]!.n;
}

async function main(): Promise<void> {
  const asJson = process.argv.includes("--json");
  assertScratchEnv(process.env);
  const guestCount = Math.max(50, Number(process.env.WELLARCH_GUESTS ?? 300));
  const ops = Math.max(20, Number(process.env.WELLARCH_OPS ?? 400));

  // Preflight: a full temp filesystem otherwise surfaces mid-run
  // as a bare "database or disk is full" from SQLite. Fail early,
  // naming the fix (TMPDIR is honoured via os.tmpdir()).
  try {
    const st = fs.statfsSync(os.tmpdir());
    const freeMb = (st.bavail * st.bsize) / 1e6;
    if (freeMb < 50) {
      throw new Error(
        `Only ${Math.round(freeMb)}MB free on ${os.tmpdir()} — ` +
          "free space or point TMPDIR at a roomier scratch directory.",
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Only ")) throw err;
    /* statfs unavailable: proceed, SQLite will report honestly */
  }

  let scratchDir: string | null = null;
  if (!process.env.DATABASE_PATH) {
    scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "wellarch-scratch-"));
    process.env.DATABASE_PATH = path.join(scratchDir, "wellarch-scratch.db");
  }
  const invariants: Report["invariants"] = [];
  const check = (name: string, ok: boolean, detail: string) =>
    invariants.push({ name, ok, detail });
  const rssStart = process.memoryUsage().rss / 1e6;

  try {
    await migrateDatabase();
    await ensureVenues();
    const { event, guests } = await seedEvent("WellArch Night", guestCount);
    const tokens = guests.map((g) => g.token!).filter(Boolean);

    /* Warmup (discarded): first-touch JIT/migration-probe/WAL costs
       otherwise land in the c=1..10 levels and fake a knee. */
    await runConcurrent(10, 100, async (i) => {
      await inviteVersionByToken(tokens[i % tokens.length]!);
    });

    /* A1 — concurrent pollers (the night read shape). */
    const poll: LevelResult[] = [];
    for (const c of [1, 5, 10, 25, 50, 100, 200]) {
      poll.push(
        await runConcurrent(c, ops, async (i) => {
          const r = await inviteVersionByToken(tokens[i % tokens.length]!);
          if (!r) throw new Error("poll returned null for a real token");
        }),
      );
    }
    const pollKnee = findKnee(poll, P95_BUDGET_MS);
    check(
      "poll: zero errors at every level",
      poll.every((l) => l.errors === 0),
      poll.map((l) => `c${l.concurrency}:${l.errors}`).join(" "),
    );

    /* A2 — concurrent booking (hold→confirm, distinct seats). */
    const booking: LevelResult[] = [];
    for (const c of [5, 10, 25, 50]) {
      const seeded = await seedEvent(`WellArch Booking c${c}`, c);
      const seats = (await listSeats(seeded.event.id)).filter(
        (s) => s.status === "FREE",
      );
      booking.push(
        await runConcurrent(c, c, async (i) => {
          await holdSeat(seeded.guests[i]!.id, seats[i]!.id);
          await confirmBooking(seeded.guests[i]!.id, "Meat", null);
        }),
      );
      await deleteEvent(seeded.event.id);
    }
    check(
      "booking: every concurrent hold→confirm succeeded",
      booking.every((l) => l.errors === 0),
      booking.map((l) => `c${l.concurrency}:${l.errors}err`).join(" "),
    );

    /* A3 + B — door: concurrent check-in, then replay storms. */
    const door = await seedEvent("WellArch Door", 120);
    await confirmGuests(door.event.id, door.guests.slice(0, 100));
    const checkinConcurrent = await runConcurrent(50, 50, async (i) => {
      const r = await checkIn({
        operationId: newOperationId(),
        code: door.guests[i]!.entryCode!,
        scannedAt: SCAN_AT,
        eventId: door.event.id,
      });
      if (!r.ok) throw new Error(`check-in failed: ${r.error}`);
    });
    check(
      "check-in: 50 concurrent distinct guests all entered",
      checkinConcurrent.errors === 0,
      `${checkinConcurrent.count - checkinConcurrent.errors}/50 ok`,
    );

    // B1: lost-response batch resend — sync 30, discard the ack,
    // resend the identical batch twice racing (reconnect storm).
    const batch = door.guests.slice(50, 80).map((g) => ({
      operationId: newOperationId(),
      code: g.entryCode!,
      scannedAt: SCAN_AT,
      eventId: door.event.id,
    }));
    const firstSync = await syncCheckIns(batch); // ack "lost" below
    const rowsBeforeResend = await checkinRowCount();
    const [resendA, resendB] = await Promise.all([
      syncCheckIns(batch),
      syncCheckIns(batch),
    ]);
    const rowsAfterResend = await checkinRowCount();
    const replayedAlready = [...resendA.accepted, ...resendB.accepted].filter(
      (a) => a.result.ok && a.result.alreadyEntered,
    ).length;
    check(
      "reconnect: resent batch creates zero new rows",
      rowsAfterResend === rowsBeforeResend &&
        firstSync.accepted.length === 30,
      `rows ${rowsBeforeResend}→${rowsAfterResend}, first accepted ${firstSync.accepted.length}/30`,
    );
    check(
      "reconnect: every replay answers alreadyEntered",
      replayedAlready === 60,
      `${replayedAlready}/60 replays alreadyEntered`,
    );

    // B2: same operationId storm (one scan, 20 racing retries).
    const stormOp = newOperationId();
    const stormGuest = door.guests[80]!;
    const storm = await Promise.all(
      Array.from({ length: 20 }, () =>
        checkIn({
          operationId: stormOp,
          code: stormGuest.entryCode!,
          scannedAt: SCAN_AT,
          eventId: door.event.id,
        }),
      ),
    );
    const stormRows = await checkinRowCount(stormOp);
    check(
      "idempotency: 20 racing retries of one operationId = 1 row",
      stormRows === 1 && storm.every((r) => r.ok),
      `rows=${stormRows}, ok=${storm.filter((r) => r.ok).length}/20, firstEntries=${storm.filter((r) => r.ok && !r.alreadyEntered).length}`,
    );

    // B3: same guest, 20 distinct operationIds (two door tablets).
    const dupGuest = door.guests[81]!;
    const dup = await Promise.all(
      Array.from({ length: 20 }, () =>
        checkIn({
          operationId: newOperationId(),
          code: dupGuest.entryCode!,
          scannedAt: SCAN_AT,
          eventId: door.event.id,
        }),
      ),
    );
    const firstEntries = dup.filter((r) => r.ok && !r.alreadyEntered).length;
    check(
      "idempotency: 20 scans of one guest = exactly 1 first entry",
      firstEntries === 1 && dup.every((r) => r.ok),
      `firstEntries=${firstEntries}, ok=${dup.filter((r) => r.ok).length}/20`,
    );

    /* C1/C2 — slow DB, DB down, recovery (fault wrapper). */
    const inner = await getDb();
    const fault = new FaultAdapter(inner);
    await __setDbForTests(fault); // fault off: migrations probe passes
    const slowDb: Report["slowDb"] = [];
    let dbFailure: Report["dbFailure"];
    try {
      for (const delayMs of [25, 100]) {
        fault.delayMs = delayMs;
        const result = await runConcurrent(10, 50, async (i) => {
          const r = await inviteVersionByToken(tokens[i % tokens.length]!);
          if (!r) throw new Error("null poll under slow DB");
        });
        slowDb.push({ delayMs, result });
      }
      fault.delayMs = 0;
      fault.failWith = new Error("wellarch injected DB failure");
      const down = await runConcurrent(5, 20, async (i) => {
        await inviteVersionByToken(tokens[i % tokens.length]!);
      });
      fault.failWith = null;
      const t0 = performance.now();
      const recovered = await inviteVersionByToken(tokens[0]!);
      const recoveryMs = performance.now() - t0;
      const after = await runConcurrent(10, 50, async (i) => {
        const r = await inviteVersionByToken(tokens[i % tokens.length]!);
        if (!r) throw new Error("null poll after recovery");
      });
      dbFailure = {
        attempts: down.count,
        errors: down.errors,
        recoveryMs,
        after,
      };
      check(
        "db failure: every poll during outage errors (none hang/fake-ok)",
        down.errors === down.count,
        `${down.errors}/${down.count} errored, max ${Math.round(down.max)}ms`,
      );
      check(
        "db recovery: first poll after fault clears succeeds",
        recovered !== null && after.errors === 0,
        `recovery ${recoveryMs.toFixed(1)}ms, after p95 ${Math.round(after.p95)}ms, ${after.errors} errors`,
      );
    } finally {
      fault.delayMs = 0;
      fault.failWith = null;
      await __setDbForTests(null);
    }
    // Integrity after faults: guest count untouched.
    const db = await getDb();
    const guestRows = rows<{ n: number }>(
      await db
        .prepare("SELECT COUNT(*) AS n FROM guests WHERE event_id = ?")
        .all(event.id),
    )[0]!.n;
    check(
      "integrity: guest rows intact after slow/down/recovery",
      guestRows === guestCount,
      `${guestRows}/${guestCount} guests`,
    );

    /* C3 — external dependency failure (loopback stub). */
    const external = await externalFailurePhase();
    check(
      "external: 503s and a hang both recover via backoff retry",
      external.every((e) => e.attempts > 1),
      external.map((e) => `${e.scenario}: ${e.attempts} attempts`).join("; "),
    );

    const report: Report = {
      stack:
        `in-process service layer, scratch SQLite (temp file), ` +
        `node ${process.version}, ${os.cpus().length} cpus reported`,
      guests: guestCount,
      poll,
      pollKnee,
      booking,
      checkinConcurrent,
      idempotency: {
        batchResendNewRows: rowsAfterResend - rowsBeforeResend,
        replayedAlreadyEntered: replayedAlready,
        sameOperationIdRows: stormRows,
        sameGuestFirstEntries: firstEntries,
      },
      slowDb,
      dbFailure: dbFailure!,
      external,
      rssMb: { start: Math.round(rssStart), end: Math.round(process.memoryUsage().rss / 1e6) },
      invariants,
    };
    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printReport(report);
    }
    await deleteEvent(door.event.id);
    await deleteEvent(event.id);
    if (invariants.some((i) => !i.ok)) process.exitCode = 1;
  } finally {
    await closeDb().catch(() => undefined);
    if (scratchDir) fs.rmSync(scratchDir, { recursive: true, force: true });
  }
}

/**
 * Loopback stub external service: scenario 1 answers 503 three
 * times then 200; scenario 2 hangs past the client timeout once,
 * then answers fast. Client retries on the product poll schedule
 * with base 40ms (product poll base is 3000ms — scaled ×1/75 so
 * the harness runs in seconds; attempt counts and schedule shape
 * are the transferable part, wall times are not).
 */
async function externalFailurePhase(): Promise<Report["external"]> {
  let mode: "503" | "hang" | "ok" = "503";
  let hits = 0;
  const server = http.createServer((_req, res) => {
    hits++;
    if (mode === "503" && hits <= 3) {
      res.writeHead(503).end("unavailable");
    } else if (mode === "hang" && hits === 1) {
      setTimeout(() => res.writeHead(200).end("late"), 2_000).unref();
    } else {
      res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const url = `http://127.0.0.1:${port}/external`;
  const call = async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(150) });
    if (!res.ok) throw new Error(`external ${res.status}`);
    return res.json();
  };
  try {
    const results: Report["external"] = [];
    mode = "503";
    hits = 0;
    const a = await retryWithBackoff(call, { baseMs: 40, maxAttempts: 8 });
    results.push({
      scenario: "503 ×3 then 200 (backoff base 40ms, product poll base 3000ms)",
      attempts: a.attempts,
      totalMs: Math.round(a.totalMs),
      delaysMs: a.delaysMs,
    });
    mode = "hang";
    hits = 0;
    const b = await retryWithBackoff(call, { baseMs: 40, maxAttempts: 8 });
    results.push({
      scenario: "hang >150ms client timeout once, then fast 200",
      attempts: b.attempts,
      totalMs: Math.round(b.totalMs),
      delaysMs: b.delaysMs,
    });
    return results;
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }
}

function fmtLevel(label: string, l: LevelResult): string {
  return (
    `${label} c=${String(l.concurrency).padStart(3)} ` +
    `${String(Math.round(l.opsPerSec)).padStart(6)} ops/s ` +
    `p50 ${Math.round(l.p50)}ms p95 ${Math.round(l.p95)}ms ` +
    `p99 ${Math.round(l.p99)}ms max ${Math.round(l.max)}ms errors ${l.errors}`
  );
}

function printReport(r: Report): void {
  console.log(`WellArch load/failure — ${r.stack}`);
  console.log(`Guests on poll event: ${r.guests}; RSS ${r.rssMb.start}→${r.rssMb.end} MB`);
  console.log("\n[A] Concurrent users");
  for (const l of r.poll) console.log("  " + fmtLevel("poll   ", l));
  console.log(
    `  poll knee: ${r.pollKnee ? `c=${r.pollKnee.concurrency} (${r.pollKnee.reason})` : `none in range (p95 budget ${P95_BUDGET_MS}ms) — raise the sweep, not a claim of headroom`}`,
  );
  for (const l of r.booking) console.log("  " + fmtLevel("booking", l));
  console.log("  " + fmtLevel("checkin", r.checkinConcurrent));
  console.log("\n[B] Network drop / reconnect idempotency");
  console.log(`  ${JSON.stringify(r.idempotency)}`);
  console.log("\n[C] Slow DB / DB failure / external failure");
  for (const s of r.slowDb) {
    console.log("  " + fmtLevel(`slowDB+${s.delayMs}ms/stmt`, s.result));
  }
  console.log(
    `  db down: ${r.dbFailure.errors}/${r.dbFailure.attempts} errored; ` +
      `recovery first-success ${r.dbFailure.recoveryMs.toFixed(1)}ms; ` +
      fmtLevel("after", r.dbFailure.after),
  );
  for (const e of r.external) {
    console.log(
      `  external ${e.scenario}: ${e.attempts} attempts, ${e.totalMs}ms total, delays [${e.delaysMs.join(", ")}]ms`,
    );
  }
  console.log("\nInvariants");
  for (const i of r.invariants) {
    console.log(`  ${i.ok ? "PASS" : "FAIL"} ${i.name} — ${i.detail}`);
  }
  console.log(
    "\nHonest scope: scratch SQLite in-process; shapes/invariants transfer, " +
      "absolute latencies do not. See docs/well-architected.md.",
  );
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
