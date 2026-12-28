/**
 * REC-3E — the seat races the pg-race CI job did NOT cover.
 *
 * Audit of base f887052 (2026-12-28): CI's pg-race job runs
 * `npm run test:pg-race` = scripts/pg-race-booking.ts (party-size
 * hold race, hold/confirm/change/swap/assign vs decline,
 * double-confirm, double-change) + scripts/pg-race-door.ts
 * (check-in, walk-in capacity, admit/decline, general-link cap).
 * The headline booking law — N guests racing for the SAME seat,
 * exactly one confirms it — was proven only on SQLite by
 * scripts/concurrency-test.ts (24 processes, CI `concurrency`
 * job). SQLite serialises writers, so that proof cannot speak
 * for Postgres row locking. Also uncovered on Postgres: hold
 * expiry racing a confirm/re-hold, and a cross-event (tenant)
 * hold racing the legitimate holder.
 *
 * This file adds those four scenarios against REAL Postgres,
 * in-process (Promise.allSettled over the pool — separate OS
 * processes add spawn jitter that hides the race window, the
 * lesson recorded in pg-race-booking.ts). It runs only when
 * PG_RACE_DATABASE_URL points at a localhost Postgres (checked
 * with the same pgRaceGate the scripts use, so fixtures can
 * never write to a remote database); otherwise every scenario
 * skips loudly — a skip here is NOT a pass. The vitest setup
 * drops DATABASE_URL by design, hence the separate variable:
 * the race itself runs in a child tsx process that receives it
 * as DATABASE_URL.
 *
 * CI wiring (reported, not edited — workflows are outside this
 * slice): the pg-race job should add, after `npm run
 * test:pg-race`, a step running this file with
 * PG_RACE_DATABASE_URL=$DATABASE_URL. Until then this proof
 * runs locally against scratch Postgres only, and the report
 * says so plainly.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pgRaceGate } from "../scripts/pg-race-gate";

const raceUrl = process.env.PG_RACE_DATABASE_URL;
const gate = pgRaceGate(raceUrl, process.env.PG_RACE_REQUIRED === "1");
const canRun = gate.action === "run";

const ROOT = process.cwd();

/** Child-process scenario runner; prints one JSON verdict line. */
function scenarioSource(): string {
  return `
import { getDb, closeDb, nowIso, row } from "${path.join(ROOT, "src/lib/db")}";
import { migrateDatabase } from "${path.join(ROOT, "src/lib/migrations")}";
import { ensureVenues, listSeats, holdSeat, confirmBooking, swapGuestSeats } from "${path.join(ROOT, "src/features/seating")}";
import { createEvent } from "${path.join(ROOT, "src/features/events")}";
import { saveGuests } from "${path.join(ROOT, "src/features/guests")}";

const verdicts = {};
async function attempt(fn) {
  try { await fn(); return "WIN"; }
  catch (e) { return "LOSE:" + (e && e.code ? e.code : e instanceof Error ? e.message : "error"); }
}
async function seatRow(seatId) {
  const db = await getDb();
  return row(await db.prepare("SELECT status, held_by_guest_id, booked_by_guest_id FROM seats WHERE id = ?").get(seatId));
}
async function bookingCount(seatId) {
  const db = await getDb();
  const r = row(await db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE seat_id = ?").get(seatId));
  return Number(r.n);
}
async function guestStatus(guestId) {
  const db = await getDb();
  const r = row(await db.prepare("SELECT status FROM guests WHERE id = ?").get(guestId));
  return r ? r.status : "MISSING";
}
async function freshEvent(name, guestCount) {
  const event = await createEvent({ name, date: "2027-03-12T19:00:00", venueId: "grand-hall" });
  const seats = await listSeats(event.id);
  const guests = await saveGuests(event.id,
    Array.from({ length: guestCount }, (_, i) => ({ name: name + " G" + i, partySize: 1 })));
  return { event, seats, guests };
}

async function sameSeatHold() {
  let bad = 0;
  for (let round = 0; round < 3; round++) {
    const { seats, guests } = await freshEvent("REC3E SameSeatHold " + round, 16);
    const seat = seats[0];
    const results = await Promise.all(guests.map((g) => attempt(() => holdSeat(g.id, seat.id))));
    const wins = results.filter((r) => r === "WIN").length;
    const final = await seatRow(seat.id);
    const ok = wins === 1 && final.status === "HELD" && final.held_by_guest_id !== null
      && (await bookingCount(seat.id)) === 0;
    if (!ok) { bad++; console.log("[same-seat-hold] round " + round + " FAIL wins=" + wins + " final=" + JSON.stringify(final)); }
  }
  verdicts["same-seat-hold"] = bad === 0;
}

async function sameSeatConfirm() {
  let bad = 0;
  for (let round = 0; round < 3; round++) {
    const { seats, guests } = await freshEvent("REC3E SameSeatConfirm " + round, 16);
    const seat = seats[0];
    const results = await Promise.all(guests.map((g) => attempt(async () => {
      await holdSeat(g.id, seat.id);
      await confirmBooking(g.id, null, null);
    })));
    const wins = results.filter((r) => r === "WIN").length;
    const final = await seatRow(seat.id);
    const confirmed = (await Promise.all(guests.map((g) => guestStatus(g.id))))
      .filter((s) => s === "CONFIRMED").length;
    const ok = wins === 1 && confirmed === 1 && final.status === "BOOKED"
      && (await bookingCount(seat.id)) === 1;
    if (!ok) { bad++; console.log("[same-seat-confirm] round " + round + " FAIL wins=" + wins + " confirmed=" + confirmed + " final=" + JSON.stringify(final)); }
  }
  verdicts["same-seat-confirm"] = bad === 0;
}

async function expiryRace() {
  // A's 5-minute hold has lapsed (forced past, no job runs): A racing
  // to confirm the dead hold against B holding+confirming the seat.
  // A must never confirm; at most one booking, and if B wins B owns it.
  let bad = 0;
  for (let round = 0; round < 15; round++) {
    const { seats, guests } = await freshEvent("REC3E Expiry " + round, 2);
    const [a, b] = guests;
    const seat = seats[0];
    await holdSeat(a.id, seat.id);
    const db = await getDb();
    await db.prepare("UPDATE seats SET hold_expires_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 60_000).toISOString(), seat.id);
    const [aRes, bRes] = await Promise.all([
      attempt(() => confirmBooking(a.id, null, null)),
      attempt(async () => { await holdSeat(b.id, seat.id); await confirmBooking(b.id, null, null); }),
    ]);
    const final = await seatRow(seat.id);
    const bookings = await bookingCount(seat.id);
    const aStatus = await guestStatus(a.id);
    const ok = aRes !== "WIN" && aStatus !== "CONFIRMED" && bookings <= 1
      && (bRes !== "WIN" || (final.status === "BOOKED" && final.booked_by_guest_id === b.id && bookings === 1));
    if (!ok) { bad++; console.log("[expiry-race] round " + round + " FAIL a=" + aRes + " b=" + bRes + " aStatus=" + aStatus + " bookings=" + bookings + " final=" + JSON.stringify(final)); }
  }
  verdicts["expiry-race"] = bad === 0;
}

async function tenantRace() {
  // Guests of event A race to hold a seat of event B while B's own
  // guest holds it legitimately. Every foreign hold must lose and
  // leave no trace; the legitimate hold is the only winner.
  let bad = 0;
  for (let round = 0; round < 5; round++) {
    const home = await freshEvent("REC3E TenantHome " + round, 1);
    const foreign = await freshEvent("REC3E TenantForeign " + round, 8);
    const seat = home.seats[0];
    const legit = home.guests[0];
    const results = await Promise.all([
      attempt(() => holdSeat(legit.id, seat.id)),
      ...foreign.guests.map((g) => attempt(() => holdSeat(g.id, seat.id))),
    ]);
    const foreignWins = results.slice(1).filter((r) => r === "WIN").length;
    const final = await seatRow(seat.id);
    const ok = results[0] === "WIN" && foreignWins === 0
      && final.status === "HELD" && final.held_by_guest_id === legit.id
      && (await bookingCount(seat.id)) === 0;
    if (!ok) { bad++; console.log("[tenant-race] round " + round + " FAIL results=" + results.join("|") + " final=" + JSON.stringify(final)); }
  }
  verdicts["tenant-race"] = bad === 0;
}

async function swapSwap() {
  // Two confirmed guests, both swap directions racing. No deadlock,
  // both stay CONFIRMED on exactly one seat each, bookings agree.
  let bad = 0;
  for (let round = 0; round < 15; round++) {
    const { event, seats, guests } = await freshEvent("REC3E SwapSwap " + round, 2);
    const [a, b] = guests;
    await holdSeat(a.id, seats[0].id); await confirmBooking(a.id, null, null);
    await holdSeat(b.id, seats[1].id); await confirmBooking(b.id, null, null);
    const results = await Promise.all([
      attempt(() => swapGuestSeats(event.id, a.id, b.id)),
      attempt(() => swapGuestSeats(event.id, b.id, a.id)),
    ]);
    const db = await getDb();
    const owned = row(await db.prepare(
      "SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status = 'BOOKED' AND booked_by_guest_id IN (?, ?)")
      .get(event.id, a.id, b.id));
    const bookingRows = row(await db.prepare(
      "SELECT COUNT(*) AS n FROM bookings WHERE guest_id IN (?, ?)").get(a.id, b.id));
    const ok = results.every((r) => r === "WIN")
      && (await guestStatus(a.id)) === "CONFIRMED"
      && (await guestStatus(b.id)) === "CONFIRMED"
      && Number(owned.n) === 2 && Number(bookingRows.n) === 2;
    if (!ok) { bad++; console.log("[swap-swap] round " + round + " FAIL results=" + results.join("|") + " owned=" + owned.n + " bookings=" + bookingRows.n); }
  }
  verdicts["swap-swap"] = bad === 0;
}

async function main() {
  await migrateDatabase();
  await ensureVenues();
  await sameSeatHold();
  await sameSeatConfirm();
  await expiryRace();
  await tenantRace();
  await swapSwap();
  console.log("VERDICTS " + JSON.stringify(verdicts));
  await closeDb();
  process.exit(Object.values(verdicts).every(Boolean) ? 0 : 1);
}
main().catch(async (e) => { console.error(e); try { await closeDb(); } catch {} process.exit(2); });
`;
}

describe.skipIf(!canRun)(
  "pg-race seat races (real Postgres; skip = NOT a pass)",
  () => {
    it(
      "same-seat hold/confirm, expiry, tenant and swap-swap invariants hold",
      () => {
        if (!canRun) throw new Error("unreachable: describe.skipIf guards this");
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rec3e-pg-race-"));
        const script = path.join(dir, "seat-races.ts");
        fs.writeFileSync(script, scenarioSource());
        let out = "";
        try {
          out = execFileSync("npx", ["tsx", script], {
            cwd: ROOT,
            encoding: "utf8",
            timeout: 240_000,
            env: {
              ...process.env,
              DATABASE_URL: raceUrl,
              NODE_ENV: "test",
            },
          });
        } catch (err) {
          const e = err as { stdout?: string; stderr?: string };
          throw new Error(
            `seat-race child failed:\n${e.stdout ?? ""}\n${e.stderr ?? ""}`,
          );
        } finally {
          fs.rmSync(dir, { recursive: true, force: true });
        }
        const line = out.split("\n").find((l) => l.startsWith("VERDICTS "));
        expect(line, out).toBeTruthy();
        const verdicts = JSON.parse(line!.slice("VERDICTS ".length)) as Record<
          string,
          boolean
        >;
        expect(verdicts).toEqual({
          "same-seat-hold": true,
          "same-seat-confirm": true,
          "expiry-race": true,
          "tenant-race": true,
          "swap-swap": true,
        });
      },
      300_000,
    );
  },
);

describe("pg-race seat races gate honesty", () => {
  it("a remote PG_RACE_DATABASE_URL can never run fixtures", () => {
    expect(
      pgRaceGate("postgres://user:pass@db.example.com:5432/prod", false).action,
    ).toBe("refuse");
    expect(pgRaceGate(undefined, true).action).toBe("refuse");
  });
});
