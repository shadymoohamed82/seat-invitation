/**
 * Multi-process seat race on REAL Postgres — v2.10 / Wave 4 QA.
 *
 * Ten separate processes race one seat (hold → confirm) against an
 * ISOLATED local Postgres 16 database — never production, never Neon.
 * Exactly one process may win; exactly one booking row may exist for
 * the seat. The v2.10 race script lived in /tmp and was wiped by a
 * reboot; this is the canonical copy, in scripts/, using the same
 * DATABASE_URL connection the rest of the proof scripts use.
 *
 * Usage:
 *   DATABASE_URL=postgres://postgres:<password>@localhost:5432/seat_invitation_pgrace \
 *     npx tsx scripts/pg-race.ts
 *
 * The script spawns itself in worker mode:
 *   npx tsx scripts/pg-race.ts attempt <guestToken> <seatId>
 * Each worker opens its own pg Pool (its own process, its own
 * connections) and tries holdSeat → confirmBooking, printing WIN or
 * LOSE:<message>. The parent counts winners and booking rows.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDb, closeDb } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "../src/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests, getGuestByToken } from "../src/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";

const ATTEMPTS = 10;

async function attempt(token: string, seatId: string): Promise<void> {
  try {
    const guest = await getGuestByToken(token);
    if (!guest) throw new Error("no guest");
    await holdSeat(guest.id, seatId);
    await confirmBooking(guest.id, "Meat", null);
    console.log("WIN");
  } catch (err) {
    console.log(`LOSE:${err instanceof Error ? err.message : "error"}`);
  } finally {
    await closeDb();
  }
}

async function main(): Promise<void> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  const guests = await saveGuests(
    event.id,
    Array.from({ length: ATTEMPTS }, (_, i) => ({
      name: `Racer ${i + 1}`,
      partySize: 1,
    })),
  );
  const seatId = seats[0].id;
  const self = fileURLToPath(import.meta.url);
  const script = path.relative(process.cwd(), self);
  const results = await Promise.all(
    guests.map(
      (g) =>
        new Promise<string>((resolve) => {
          const child = spawn("npx", ["tsx", script, "attempt", g.token!, seatId], {
            env: { ...process.env },
            cwd: process.cwd(),
          });
          let data = "";
          child.stdout.on("data", (d) => (data += d));
          child.stderr.on("data", () => {});
          child.on("close", () => resolve(data.trim().split("\n").pop() ?? ""));
        }),
    ),
  );
  const db = await getDb();
  const bookings = (await db
    .prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
    .get(seatId)) as { c: number };
  const seat = (await db
    .prepare(`SELECT status, booked_by_guest_id FROM seats WHERE id = ?`)
    .get(seatId)) as { status: string; booked_by_guest_id: string | null };
  await closeDb();
  const wins = results.filter((r) => r === "WIN").length;
  console.log(`Attempts: ${ATTEMPTS}, Winners: ${wins}, Bookings: ${bookings.c}`);
  console.log(`Seat status: ${seat.status}, booked_by: ${seat.booked_by_guest_id ?? "null"}`);
  console.log(`Losers: ${results.filter((r) => r !== "WIN").join(" | ")}`);
  const pass = wins === 1 && Number(bookings.c) === 1 && seat.status === "BOOKED";
  console.log(pass ? "PG RACE PASS — exactly one winner." : "PG RACE FAIL");
  process.exit(pass ? 0 : 1);
}

const mode = process.argv[2];
if (mode === "attempt") {
  attempt(process.argv[3], process.argv[4]).catch(async (e) => {
    console.error(e);
    await closeDb();
    process.exit(1);
  });
} else {
  main().catch(async (e) => {
    console.error(e);
    await closeDb();
    process.exit(1);
  });
}
