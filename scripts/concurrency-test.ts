/**
 * Concurrency test — proves the atomic booking guarantee end to end.
 *
 * 24 separate PROCESSES each try to hold + confirm the SAME seat at the
 * same time (separate processes = separate SQLite connections, the way
 * real parallel HTTP requests arrive). Exactly one must win; the other 23
 * must fail with SEAT_UNAVAILABLE, and the database must contain exactly
 * one booking for that seat.
 *
 * Why separate processes: in one Node process, synchronous DatabaseSync
 * calls cannot interleave, so an in-process test would be trivially safe.
 * Separate processes exercise the real guarantee — BEGIN IMMEDIATE +
 * conditional UPDATE + UNIQUE(seat_id) — the way production traffic does.
 *
 * Usage: npm run test:concurrency
 *   (uses a scratch database file, never the dev database)
 */
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Scratch-only test process (CI #452): seeding mints guest
// credentials, and derivation gives no dev pepper when NODE_ENV is
// unset (operator-shell protection, F2) — declare test when unset,
// exactly as vitest does. Explicit production is respected and
// still fails closed without a real pepper.
(process.env as Record<string, string | undefined>)["NODE_ENV"] ??= "test";

const ATTEMPTS = 24;

/**
 * Scratch-only guard (agentic7 slice C): DATABASE_URL wins over
 * DATABASE_PATH in src/lib/db.ts, so inheriting a live DATABASE_URL
 * would seed the race event/guests/booking into production despite
 * the scratch DATABASE_PATH below. Refuse, like backup-drill.
 */
export function assertScratchConcurrencyEnv(env: Record<string, string | undefined>): void {
  if (env.DATABASE_URL) {
    throw new Error(
      "Refusing: DATABASE_URL is set. The concurrency test is scratch-only, never live.",
    );
  }
}
const ROOT = process.cwd();

async function main(): Promise<void> {
  assertScratchConcurrencyEnv(process.env);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-concurrency-"));
  const dbPath = path.join(tmpDir, "test.db");
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_PATH: dbPath };
  delete (env as Record<string, string | undefined>).DATABASE_URL;
  // The verification step below reads the DB in THIS process too.
  process.env.DATABASE_PATH = dbPath;

  // 1. Seed one event + one target seat + one guest per attempt.
  const seedScript = path.join(tmpDir, "seed-test.ts");
  fs.writeFileSync(
    seedScript,
    `
import { closeDb } from "${path.join(ROOT, "src/lib/db")}";
import { migrateDatabase } from "${path.join(ROOT, "src/lib/migrations")}";
import { ensureVenues } from "${path.join(ROOT, "src/lib/venues")}";
import { createEvent } from "${path.join(ROOT, "src/lib/events")}";
import { listSeats } from "${path.join(ROOT, "src/features/seating")}";
import { saveGuests } from "${path.join(ROOT, "src/features/guests")}";
async function main() {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({ name: "Concurrency Test Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
  const seats = await listSeats(event.id);
  const guests = await saveGuests(event.id, Array.from({ length: ${ATTEMPTS} }, (_, i) => ({ name: "Guest " + (i + 1), partySize: 1 })));
  console.log(JSON.stringify({ eventId: event.id, seatId: seats[0].id, tokens: guests.map((g) => g.token) }));
  await closeDb();
}
main();
`,
  );
  const out = execSync(`npx tsx ${seedScript}`, { env, encoding: "utf8" });
  const { eventId, seatId, tokens } = JSON.parse(out.trim()) as {
    eventId: string;
    seatId: string;
    tokens: string[];
  };

  // 2. Fire all attempts at once, each in its own process.
  const attemptScript = path.join(tmpDir, "attempt.ts");
  fs.writeFileSync(
    attemptScript,
    `
import { closeDb } from "${path.join(ROOT, "src/lib/db")}";
import { getGuestByToken } from "${path.join(ROOT, "src/features/guests")}";
import { holdSeat, confirmBooking } from "${path.join(ROOT, "src/lib/booking")}";
async function main() {
  const token = process.argv[2];
  const seatId = process.argv[3];
  try {
    const guest = await getGuestByToken(token);
    if (!guest) throw new Error("no guest");
    await holdSeat(guest.id, seatId);
    await confirmBooking(guest.id, "Meat", null);
    console.log("WIN");
  } catch (err) {
    console.log("LOSE:" + (err instanceof Error ? err.message : "error"));
  } finally {
    await closeDb();
  }
}
main();
`,
  );
  const results = await Promise.all(
    tokens.map(
      (token) =>
        new Promise<string>((resolve) => {
          const child = spawn("npx", ["tsx", attemptScript, token, seatId], {
            env,
            cwd: ROOT,
          });
          let data = "";
          child.stdout.on("data", (d) => (data += d));
          child.on("close", () => resolve(data.trim()));
        }),
    ),
  );

  // 3. Verify: exactly one winner, exactly one booking in the DB.
  const { getDb, closeDb } = await import(path.join(ROOT, "src/lib/db"));
  const db = await getDb();
  const bookings = await db
    .prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
    .get(seatId) as { c: number };
  await closeDb();

  const wins = results.filter((r) => r === "WIN").length;
  console.log(`Attempts: ${ATTEMPTS}`);
  console.log(`Winners:  ${wins}`);
  console.log(`Losers:   ${ATTEMPTS - wins}`);
  console.log(`Bookings for the seat in the DB: ${bookings.c}`);
  console.log(`Event: ${eventId} · Seat: ${seatId}`);
  if (wins === 1 && bookings.c === 1) {
    console.log("PASS — exactly one winner, exactly one booking.");
    process.exit(0);
  } else {
    console.error("FAIL — the atomic guarantee did not hold.");
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith("concurrency-test.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
