/**
 * Living demo — sample guests (D-LD1–D-LD6).
 *
 * The demo event (Meridian Labs, 120 seats) shows 12 clearly labelled
 * sample guests so visitors see the hall filling: 8 CONFIRMED with
 * real booked seats, 4 INVITED awaiting reply, 0 checked in, 0
 * declined. Reseeded by the daily cron (resetDemoEvent) and by the
 * fresh-create path (ensureDemoSeeded). Samples exist ONLY on the
 * demo event, ONLY from the seed paths — never from client input,
 * never copied to a duplicate, never counted in cross-event totals.
 */
import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  __setDbForTests,
  closeDb,
  getDb,
  openDb,
  row,
  rows,
  withTransaction,
} from "@/lib/db";
import {
  applyMigrations,
  getTableColumns,
  migrateDatabase,
  MIGRATIONS_DIR,
} from "@/lib/migrations";
import { createPgMemAdapter } from "./pgmem";
import { useTempDb, makeEvent } from "./setup";
import { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent } from "@/features/events";
import { ensureVenues } from "@/features/seating";
import { SAMPLE_GUESTS, seedDemoSamples } from "@/features/demo-samples";
import {
  eventStats,
  getEvent,
} from "@/features/events";
import { listVisibleEvents } from "@/features/events";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import {
  approveGuest,
  listGuests,
  registerGeneralGuest,
  saveGuests,
} from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import { checkIn, stillOutside } from "@/features/checkin";
import { duplicateEvent } from "@/features/events";
import { assembleOrganizerHome } from "@/app/home/organizer-home";
import { dicts } from "@/lib/i18n";

await useTempDb();

async function seedDemo(): Promise<void> {
  await resetDemoEvent((tx) => seedDemoSamples(tx, DEMO_EVENT_ID));
}

/** Name + table + seat + meal + status, in a stable order — the
 * determinism fingerprint: two reseeds must produce this exactly. */
async function sampleSnapshot(): Promise<string> {
  const guests = await listGuests(DEMO_EVENT_ID);
  return JSON.stringify(
    guests
      .filter((g) => g.isSample)
      .map((g) => ({
        name: g.name,
        table: g.seats[0]?.tableLabel ?? null,
        seat: g.seats[0]?.seatLabel ?? null,
        meal: g.meal,
        status: g.status,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
}

describe("living demo: seed data (D-LD1)", () => {
  it("is 12 guests: 8 confirmed with seats, 4 awaiting, 0 checked in, 0 declined", () => {
    expect(SAMPLE_GUESTS).toHaveLength(12);
    const confirmed = SAMPLE_GUESTS.filter((g) => g.status === "CONFIRMED");
    const awaiting = SAMPLE_GUESTS.filter((g) => g.status === "INVITED");
    expect(confirmed).toHaveLength(8);
    expect(awaiting).toHaveLength(4);
    expect(confirmed.every((g) => g.seat !== null && g.meal !== null)).toBe(true);
    expect(awaiting.every((g) => g.seat === null && g.meal === null)).toBe(true);
    expect(SAMPLE_GUESTS.every((g) => g.partySize === 1)).toBe(true);
  });

  it("seats the confirmed unevenly 3-2-2-1 across 4 non-VIP tables", () => {
    const byTable = new Map<string, number>();
    for (const g of SAMPLE_GUESTS.filter((g) => g.status === "CONFIRMED")) {
      byTable.set(g.table, (byTable.get(g.table) ?? 0) + 1);
    }
    expect([...byTable.values()].sort((a, b) => b - a)).toEqual([3, 2, 2, 1]);
    // T-01/T-02 are the VIP tables — no sample sits at one.
    expect([...byTable.keys()].some((t) => t === "T-01" || t === "T-02")).toBe(false);
  });

  it("splits meals 5 meat / 3 vegetarian among the confirmed", () => {
    const meals = SAMPLE_GUESTS.filter((g) => g.status === "CONFIRMED").map(
      (g) => g.meal,
    );
    expect(meals.filter((m) => m === "Meat dish")).toHaveLength(5);
    expect(meals.filter((m) => m === "Vegetarian dish")).toHaveLength(3);
  });
});

describe("living demo: seeding (D-LD4, D-LD5)", () => {
  it("ensureDemoSeeded seeds the 12 samples when the demo is created fresh", async () => {
    const seeded = await ensureDemoSeeded((tx) =>
      seedDemoSamples(tx, DEMO_EVENT_ID),
    );
    expect(seeded).not.toBeNull();
    const guests = await listGuests(DEMO_EVENT_ID);
    expect(guests).toHaveLength(12);
    expect(guests.every((g) => g.isSample)).toBe(true);
  });

  it("reset reseeds deterministically: same names, seats and meals every time", async () => {
    await seedDemo();
    const first = await sampleSnapshot();
    await seedDemo();
    const second = await sampleSnapshot();
    await seedDemo();
    const third = await sampleSnapshot();
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(JSON.parse(first)).toHaveLength(12);
  });

  it("confirmed samples hold REAL booked seats through the booking invariants", async () => {
    await seedDemo();
    const db = await getDb();
    const guests = await listGuests(DEMO_EVENT_ID);
    const confirmed = guests.filter((g) => g.status === "CONFIRMED");
    expect(confirmed).toHaveLength(8);
    for (const g of confirmed) {
      expect(g.mode).toBe("assigned");
      expect(g.meal).not.toBeNull();
      // Seat row: BOOKED, owned by this guest.
      const seat = row<{ status: string; booked_by_guest_id: string }>(
        await db
          .prepare(
            `SELECT status, booked_by_guest_id FROM seats WHERE booked_by_guest_id = ?`,
          )
          .get(g.id),
      );
      expect(seat?.status).toBe("BOOKED");
      // Booking row: the seat, the meal, the event.
      const booking = row<{ meal: string; event_id: string }>(
        await db
          .prepare(`SELECT meal, event_id FROM bookings WHERE guest_id = ?`)
          .get(g.id),
      );
      expect(booking?.meal).toBe(g.meal);
      expect(booking?.event_id).toBe(DEMO_EVENT_ID);
    }
    // Awaiting samples: guest rows only — no seat, no meal, no booking.
    const awaiting = guests.filter((g) => g.status === "INVITED");
    expect(awaiting).toHaveLength(4);
    for (const g of awaiting) {
      expect(g.meal).toBeNull();
      expect(g.seats).toHaveLength(0);
      const booking = row<{ id: string }>(
        await db
          .prepare(`SELECT id FROM bookings WHERE guest_id = ?`)
          .get(g.id),
      );
      expect(booking).toBeUndefined();
    }
  });

  it("refuses to seed any event that is not the demo", async () => {
    const other = await makeEvent("Real Dinner");
    await expect(
      withTransaction(async (tx) => {
        await seedDemoSamples(tx, other.id);
      }),
    ).rejects.toThrow(/demo/i);
    expect(await listGuests(other.id)).toHaveLength(0);
  });

  it("reset without a seeder leaves the demo empty (existing semantics unchanged)", async () => {
    await seedDemo();
    expect(await resetDemoEvent()).toBe(true);
    expect(await listGuests(DEMO_EVENT_ID)).toHaveLength(0);
    const stats = await eventStats(DEMO_EVENT_ID);
    expect(stats.invited).toBe(0);
    expect(stats.sampleGuests).toBe(0);
    // Re-seed for the tests below.
    await seedDemo();
  });

  it("the daily reset wipes visitor guests and reseeds the samples", async () => {
    await seedDemo();
    const visitor = await registerGeneralGuest(DEMO_EVENT_ID, "Visitor One");
    await approveGuest(visitor.id);
    expect((await listGuests(DEMO_EVENT_ID)).length).toBe(13);
    await seedDemo();
    const guests = await listGuests(DEMO_EVENT_ID);
    expect(guests).toHaveLength(12);
    expect(guests.every((g) => g.isSample)).toBe(true);
    expect(guests.some((g) => g.name === "Visitor One")).toBe(false);
  });
});

describe("living demo: counts (D-LD2, D-LD3)", () => {
  it("demo counts are alive: Invited 12 / Confirmed 8 / Awaiting 4, attendance 0%", async () => {
    await seedDemo();
    const stats = await eventStats(DEMO_EVENT_ID);
    expect(stats.invited).toBe(12);
    expect(stats.confirmed).toBe(8);
    expect(stats.pending).toBe(4);
    expect(stats.declined).toBe(0);
    expect(stats.arrived).toBe(0);
    expect(stats.attendancePct).toBe(0);
    expect(stats.sampleGuests).toBe(12);
  });

  it("a visitor joins as a real guest alongside the samples", async () => {
    await seedDemo();
    const visitor = await registerGeneralGuest(DEMO_EVENT_ID, "Visitor One");
    await approveGuest(visitor.id);
    // A free seat (not a sample's) holds and confirms through the
    // real booking path.
    const db = await getDb();
    const freeSeat = row<{ id: string }>(
      await db
        .prepare(
          `SELECT id FROM seats WHERE event_id = ? AND status = 'FREE' ORDER BY id LIMIT 1`,
        )
        .get(DEMO_EVENT_ID),
    );
    expect(freeSeat).toBeTruthy();
    await holdSeat(visitor.id, freeSeat!.id);
    await confirmBooking(visitor.id, "Meat dish", null);
    const stats = await eventStats(DEMO_EVENT_ID);
    expect(stats.invited).toBe(13);
    expect(stats.confirmed).toBe(9);
    expect(stats.sampleGuests).toBe(12);
    const guests = await listGuests(DEMO_EVENT_ID);
    expect(guests.find((g) => g.id === visitor.id)?.isSample).toBe(false);
  });

  it("a sample's seat rejects a second booking", async () => {
    await seedDemo();
    const db = await getDb();
    const sample = (await listGuests(DEMO_EVENT_ID)).find(
      (g) => g.status === "CONFIRMED",
    )!;
    const seat = row<{ id: string }>(
      await db
        .prepare(`SELECT id FROM seats WHERE booked_by_guest_id = ?`)
        .get(sample.id),
    );
    expect(seat).toBeTruthy();
    const visitor = await registerGeneralGuest(DEMO_EVENT_ID, "Visitor Two");
    await approveGuest(visitor.id);
    await expect(holdSeat(visitor.id, seat!.id)).rejects.toMatchObject({
      code: "SEAT_UNAVAILABLE",
    });
  });
});

describe("living demo: samples never leak (D-LD3, D-LD6)", () => {
  it("no API route accepts is_sample from client input", async () => {
    await seedDemo();
    // saveGuests ignores an isSample smuggled into the input.
    const [sneaky] = await saveGuests(DEMO_EVENT_ID, [
      { name: "Sneaky Guest", partySize: 1, isSample: true } as never,
    ]);
    expect(sneaky.isSample).toBe(false);
    const db = await getDb();
    expect(
      row<{ is_sample: number }>(
        await db.prepare(`SELECT is_sample FROM guests WHERE id = ?`).get(sneaky.id),
      )?.is_sample,
    ).toBe(0);
    // The general-link registration path cannot make a sample either.
    const general = await registerGeneralGuest(DEMO_EVENT_ID, "General Guest");
    expect(general.isSample).toBe(false);
    // And no route file even names the column: the flag is only ever
    // written by the seed paths (plus the reads that surface it).
    const appDir = path.join(process.cwd(), "src", "app");
    const routeFiles: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (full.endsWith(".ts") || full.endsWith(".tsx")) routeFiles.push(full);
      }
    };
    walk(appDir);
    const offenders = routeFiles.filter((f) =>
      fs.readFileSync(f, "utf8").includes("is_sample"),
    );
    expect(offenders).toEqual([]);
  });

  it("duplicating the demo copies no samples", async () => {
    await seedDemo();
    const copy = await duplicateEvent(DEMO_EVENT_ID, {
      name: "Copy Dinner",
      date: "2027-06-12T19:00:00",
      withGuests: true,
    });
    expect(await listGuests(copy.event.id)).toHaveLength(0);
  });

  it("cross-event totals exclude samples: the other event counts only its own guests, and the organizer home never sees the demo", async () => {
    await seedDemo();
    const real = await makeEvent("Real Dinner");
    await saveGuests(real.id, [
      { name: "Real One", partySize: 1 },
      { name: "Real Two", partySize: 1 },
    ]);
    // ATLAS W2-04: the scoped listing (demo + this account's own
    // event) replaces the deleted unscoped list.
    const { account } = await createAccount(
      `demo-samples-${Date.now()}@example.com`,
      "correct-horse-battery-staple",
    );
    expect(await claimEvent(real.id, account.id)).toEqual({ outcome: "claimed" });
    const listed = await listVisibleEvents(account.id);
    expect(listed.find((e) => e.id === real.id)?.guestCount).toBe(2);
    expect(listed.find((e) => e.id === DEMO_EVENT_ID)?.guestCount).toBe(12);
    const home = await assembleOrganizerHome(
      listed,
      new Map([["grand-hall", "The Grand Hall"]]),
      async (eventId: string) => {
        const s = await eventStats(eventId);
        return {
          confirmed: s.confirmed,
          arrived: s.arrived,
          pendingApproval: s.pendingApproval,
          pending: s.pending,
        };
      },
    );
    const allIds = [...home.upcoming, ...home.past].map((e) => e.id);
    expect(allIds).not.toContain(DEMO_EVENT_ID);
    expect(allIds).toContain(real.id);
    expect(home.needs.every((n) => n.eventId !== DEMO_EVENT_ID)).toBe(true);
  });

  it("real events have zero samples", async () => {
    const real = await makeEvent("Plain Dinner");
    await saveGuests(real.id, [{ name: "Plain Guest", partySize: 1 }]);
    expect((await eventStats(real.id)).sampleGuests).toBe(0);
    expect((await listGuests(real.id)).every((g) => !g.isSample)).toBe(true);
  });
});

describe("living demo: check-in carries the sample flag (D-LD2)", () => {
  it("still-outside rows carry isSample, and a sample check-in result says so", async () => {
    await seedDemo();
    const outside = await stillOutside(DEMO_EVENT_ID);
    expect(outside.stillOutside).toHaveLength(12);
    expect(outside.stillOutside.every((g) => g.isSample)).toBe(true);
    expect(outside.arrived).toBe(0);
    expect(outside.expected).toBe(12);
    const sample = (await listGuests(DEMO_EVENT_ID)).find(
      (g) => g.status === "CONFIRMED",
    )!;
    const first = await checkIn({
      operationId: "ld-checkin-1",
      code: sample.entryCode!,
      scannedAt: new Date().toISOString(),
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.isSample).toBe(true);
      expect(first.alreadyEntered).toBe(false);
    }
    // Second scan: the original entry time, still flagged.
    const second = await checkIn({
      operationId: "ld-checkin-2",
      code: sample.entryCode!,
      scannedAt: new Date().toISOString(),
    });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.isSample).toBe(true);
      expect(second.alreadyEntered).toBe(true);
    }
  });
});

describe("living demo: copy (D-LD2)", () => {
  it("badge, counts note and legend line exist in EN and AR", () => {
    expect(dicts.en.sampleGuest).toBe("Sample guest");
    expect(dicts.ar.sampleGuest).toBe("ضيف تجريبي");
    expect(
      dicts.en.demoSampleCountsNote.replace("{count}", "12"),
    ).toBe(
      "Includes 12 sample guests so you can see the hall fill — demo resets daily.",
    );
    expect(
      dicts.ar.demoSampleCountsNote.replace("{count}", "12"),
    ).toBe("منهم 12 ضيف تجريبي عشان تشوف القاعة وهي بتتملي — الديمو بيتجدد كل يوم.");
    // P1-E: the map legend already names gold/burgundy — the
    // demo line only counts taken seats, with their unit.
    expect(dicts.en.demoHallLegend.replace("{taken}", "8")).toBe(
      "8 seats taken so far.",
    );
    expect(dicts.ar.demoHallLegend.replace("{taken}", "8")).toBe(
      "8 مقعد اتحجزوا لحد دلوقتي.",
    );
  });

  it("reset copy says the 12 sample guests come back — never an empty hall (living-demo fix 2)", () => {
    // A reset reseeds the 12 sample guests, so the hall is no
    // longer empty after one: the copy must say so, in both
    // languages, and mean the same thing in each.
    expect(dicts.en.demoResetWhat).toBe(
      "Wipes every guest, booking and check-in on the demo event and frees all seats — then brings back the 12 sample guests, so visitors see the hall filling up.",
    );
    expect(dicts.en.demoResetDone).toBe(
      "Demo reset — the 12 sample guests are back in the hall.",
    );
    expect(dicts.ar.demoResetWhat).toBe(
      "بيمسح كل الضيوف والحجوزات وعمليات الدخول في الفعالية التجريبية وبيحرر كل المقاعد — وبعدين بيرجع الـ 12 ضيف التجريبيين، عشان الزوار يشوفوا القاعة وهي بتتملي.",
    );
    expect(dicts.ar.demoResetDone).toBe(
      "العرض اتعاد تعيينه — الـ 12 ضيف التجريبيين رجعوا القاعة تاني.",
    );
    for (const dict of [dicts.en, dicts.ar]) {
      expect(dict.demoResetWhat).not.toMatch(/empty hall|فاضية/);
      expect(dict.demoResetDone).not.toMatch(/empty|فاضية/);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Migration 020 — last, like the 019 describes: these switch the    */
/* database away from the shared temp DB, so nothing after them may   */
/* need it.                                                           */
/* ------------------------------------------------------------------ */

const PRE_020_FILES = [
  "000-baseline.sql",
  "001-host-accounts.sql",
  "002-rate-limit-counters.sql",
  "003-scratch-cleanup.sql",
  "004-rate-limit-window-bigint.sql",
  "005-orphan-v211-live-proof.sql",
  "006-drop-rate-limit-hits.sql",
  "007-guest-vip-flag.sql",
  "008-orphan-w4d-deputy-reprobe.sql",
  "009-orphan-w3-live-proof.sql",
  "010-cross-event-constraints.sql",
  "011-seat-owner-composite-fks.sql",
  "012-checkin-events-guest-index.sql",
  "013-door-mode.sql",
  "014-deadline-disposition.sql",
  "015-event-templates.sql",
  "016-event-modularity.sql",
  "017-organizer-profiles.sql",
  "018-organizer-profile-fields.sql",
  "019-event-identity-overrides.sql",
];

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-ld-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-ld-${name}-`));
  return path.join(dir, "test.db");
}

describe("020 demo sample guests: migration", () => {
  afterEach(async () => {
    await closeDb();
    await __setDbForTests(null);
  });

  it("fresh install records 020 with the is_sample column, default 0", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("020");
    const db = await getDb();
    const cols = await getTableColumns(db, "guests");
    expect(cols).toContain("is_sample");
    expect(cols).toContain("entry_code_prefix");
    expect(cols[cols.length - 1]).toBe("import_operation_key"); // 032 + 033 + 043 + 052 + 053 append after 020
    await ensureVenues();
    const event = await makeEvent("Fresh Dinner");
    const [guest] = await saveGuests(event.id, [
      { name: "Fresh Guest", partySize: 1 },
    ]);
    expect(guest.isSample).toBe(false);
  });

  it("upgrade from a pre-020 database applies 020 alone and backfills 0", async () => {
    const dir = tempMigrationsDir(PRE_020_FILES);
    const file = tempFile("upgrade");
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(first.applied).toContain("019");
    expect(first.applied).not.toContain("020");
    await ensureVenues();
    const event = await makeEvent("Old Dinner");
    const [guest] = await saveGuests(event.id, [
      { name: "Old Guest", partySize: 1 },
    ]);
    const before = row<Record<string, unknown>>(
      await (await getDb()).prepare(`SELECT * FROM guests WHERE id = ?`).get(guest.id),
    );
    expect(before).toBeTruthy();
    await closeDb();

    await switchDb(file);
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "020-demo-sample-guests.sql"),
      path.join(dir, "020-demo-sample-guests.sql"),
    );
    const report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["020"]);
    const db = await getDb();
    expect(await getTableColumns(db, "guests")).toContain("is_sample");
    const after = row<{ is_sample: number }>(
      await db.prepare(`SELECT is_sample FROM guests WHERE id = ?`).get(guest.id),
    );
    expect(after?.is_sample).toBe(0);
    // The old guest still reads as a real guest.
    expect((await getEvent(event.id))?.name).toBe("Old Dinner");
  });

  it("Postgres (pg-mem): fresh install records 020 with the column", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db
        .prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '020'`)
        .get(),
    );
    expect(recorded?.n).toBe(1);
    const cols = rows<{ column_name: string }>(
      await db
        .prepare(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'guests' ORDER BY ordinal_position`,
        )
        .all(),
    ).map((r) => r.column_name);
    expect(cols).toContain("is_sample");
    expect(cols).toContain("entry_code_prefix");
    expect(cols[cols.length - 1]).toBe("import_operation_key"); // 032 + 033 + 043 + 052 + 053 append after 020
  });
});
