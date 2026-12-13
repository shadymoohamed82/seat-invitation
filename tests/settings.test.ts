/**
 * Settings + venue-layout tests (v1.2 — P0-2, P0-4, P1-3).
 *
 * - A retired cinema venue (a pre-retirement database row) still
 *   builds rows; a round venue builds tables (the venue changes
 *   the SHAPE, not just the theme).
 * - The host can change meal options (with Arabic names), invitation
 *   text, custom questions and the theme after creation — no code.
 * - Meal English/Arabic lists can never drift apart: a short Arabic
 *   list is padded, so index i always means the same meal.
 * - A database created before v1.2 (no new columns) gains them when
 *   it is migrated (`npm run db:migrate`), with its existing events
 *   intact. (Before the migrations round this happened on first open
 *   through getDb(); getDb() now fails fast on an unmigrated database
 *   instead — the runner is the only place columns are added.)
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { useTempDb, makeEvent } from "./setup";
import { getDb, closeDb } from "@/lib/db";
import { migrateDatabase } from "@/lib/migrations";
import {
  createEvent,
  getEvent,
  updateEventSettings,
} from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { listVenues } from "@/features/seating";

await useTempDb();

describe("venue layouts", () => {
  it("a retired cinema venue row still builds 8 rows of 16 (128 seats); a round venue builds 10 tables (120 seats)", async () => {
    // v2.23: summit-hall is no longer seeded or offered — but a
    // database created before the retirement still holds the row,
    // and an event on it must still build its rows.
    const db = await getDb();
    await db
      .prepare(
        `INSERT OR IGNORE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0)`,
      )
      .run(
        "summit-hall",
        "The Summit Hall",
        "Cairo",
        128,
        "cinema",
        "",
        "Cinema rows · Main screen · Keynotes",
        JSON.stringify({
          bg: "#12151F",
          surface: "#1A1E2A",
          ink: "#F2EBD8",
          muted: "#A8AFC4",
          gold: "#D4AF37",
          goldDeep: "#B08D3C",
          burgundy: "#8E2438",
        }),
      );
    const venues = await listVenues();
    expect(venues.find((v) => v.id === "summit-hall")?.layout).toBe("cinema");
    expect(venues.find((v) => v.id === "grand-hall")?.layout).toBe("round");

    const cinema = await createEvent({
      name: `Summit ${Date.now()}`,
      date: "2027-04-10T09:00:00",
      venueId: "summit-hall",
    });
    const cinemaTables = await listTablesWithSeats(cinema.id);
    expect(cinemaTables).toHaveLength(8);
    expect(cinemaTables.every((t) => t.kind === "row")).toBe(true);
    expect(cinemaTables.reduce((n, t) => n + t.seats.length, 0)).toBe(128);

    const round = await makeEvent(`Round ${Date.now()}-${Math.random()}`);
    const roundTables = await listTablesWithSeats(round.id);
    expect(roundTables).toHaveLength(10);
    expect(roundTables.reduce((n, t) => n + t.seats.length, 0)).toBe(120);
  });
});

describe("event settings", () => {
  it("stores meal options with their Arabic names, aligned by index", async () => {
    const event = await createEvent({
      name: `Meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Meat", "Vegan"],
      mealOptionsAr: ["لحم", "نباتي"],
    });
    const saved = (await getEvent(event.id))!;
    expect(saved.mealOptions).toEqual(["Meat", "Vegan"]);
    expect(saved.mealOptionsAr).toEqual(["لحم", "نباتي"]);
  });

  it("pads a short Arabic meal list so the two lists never drift apart", async () => {
    const event = await createEvent({
      name: `Meals pad ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Meat", "Vegan", "Kids"],
      mealOptionsAr: ["لحم"],
    });
    const saved = (await getEvent(event.id))!;
    expect(saved.mealOptionsAr).toEqual(["لحم", "", ""]);
  });

  it("lets the host change name, date, meals, invitation text, questions and theme after creation", async () => {
    const event = await makeEvent(`Settings ${Date.now()}-${Math.random()}`);
    const venues = await listVenues();
    const updated = await updateEventSettings(event.id, {
      name: "Renamed Dinner",
      date: "2027-05-01T20:00:00",
      mealOptions: ["Fish", "Vegan"],
      mealOptionsAr: ["سمك", "نباتي"],
      inviteText: "We can't wait to see you.",
      customQuestions: ["Any food allergies?"],
      themeOverride: venues.find((v) => v.id === "metropolitan-ballroom")!.theme,
    });
    expect(updated.name).toBe("Renamed Dinner");
    expect(updated.date).toBe("2027-05-01T20:00:00");
    expect(updated.mealOptions).toEqual(["Fish", "Vegan"]);
    expect(updated.mealOptionsAr).toEqual(["سمك", "نباتي"]);
    expect(updated.inviteText).toBe("We can't wait to see you.");
    expect(updated.customQuestions).toEqual(["Any food allergies?"]);
    expect(updated.themeOverride).toEqual(
      venues.find((v) => v.id === "metropolitan-ballroom")!.theme,
    );
  });

  it("leaves untouched fields alone when only some settings change", async () => {
    const event = await makeEvent(`Settings partial ${Date.now()}-${Math.random()}`);
    const before = (await getEvent(event.id))!;
    const updated = await updateEventSettings(event.id, { name: "Only the name" });
    expect(updated.name).toBe("Only the name");
    expect(updated.date).toBe(before.date);
    expect(updated.mealOptions).toEqual(before.mealOptions);
    expect(updated.inviteText).toBe(before.inviteText);
  });
});

describe("v1.2 column migration", () => {
  it("adds the new columns to a pre-v1.2 database and keeps its events", async () => {
    // Build a database with the OLD schema (no layout / meal_options_ar /
    // invite_text / theme_override / host_secret_hash columns), the way
    // Shady's laptop has one from v1.1 — then open it through getDb().
    const file = process.env.DATABASE_PATH!;
    // The shared getDb() instance from earlier tests in this file must
    // be closed first so the raw connection can write.
    await closeDb();
    const raw = new DatabaseSync(file);
    raw.exec("DROP TABLE IF EXISTS events");
    raw.exec("DROP TABLE IF EXISTS venues");
    raw.exec(`CREATE TABLE venues (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL,
      capacity INTEGER NOT NULL, photo TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '', theme TEXT NOT NULL
    )`);
    // Phase 3 (M1, migration 016): the old event below points at
    // 'grand-hall', so the venue row must exist — a real pre-v1.2
    // database always holds it (ensureVenues seeds the built-ins).
    // The synthetic rebuild left venues empty, which 000–015 never
    // noticed (nothing rebuilt events), but 016 copies events into
    // a table carrying the venue FK, and the copy refuses a venue
    // that does not exist. Seed the one row the event names.
    raw.exec(
      `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme) VALUES ('grand-hall', 'The Grand Hall', 'Cairo', 120, '', 'Round tables · Wooden dance floor · White drapery', '{"bg":"#FAF6EF","surface":"#FFFDF8","ink":"#3B2A1E","muted":"#6B543F","gold":"#C9A227","goldDeep":"#B08D3C","burgundy":"#6D1A2D"}')`,
    );
    raw.exec(`CREATE TABLE events (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, date TEXT NOT NULL,
      venue_id TEXT NOT NULL, link_mode TEXT NOT NULL DEFAULT 'private',
      general_open INTEGER NOT NULL DEFAULT 1, seat_cap INTEGER,
      meal_options TEXT NOT NULL DEFAULT '["Meat","Vegetarian"]',
      custom_questions TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL
    )`);
    raw.exec(
      `INSERT INTO events (id, name, date, venue_id, created_at) VALUES ('old-event', 'Old Dinner', '2027-03-12T19:00:00', 'grand-hall', '2026-12-01T00:00:00')`,
    );
    // Pre-migration state: the test setup already recorded 000 for
    // this file, but a real pre-migration database never had a
    // schema_migrations table — drop the record so the runner treats
    // this as an upgrade (000 unrecorded).
    raw.exec(`DROP TABLE IF EXISTS schema_migrations`);
    // v2.12 (Wave 3, Worker C): the same "old database" premise
    // applies to guests. A real pre-v1.2 database has no is_vip
    // column (migration 007 adds it), but the shared test setup
    // already migrated this file, so guests carries it. Without
    // dropping it the runner re-applies 007 on a table that already
    // has the column and fails "duplicate column name: is_vip" —
    // the same reason events/venues are recreated old-style above.
    // DROP COLUMN keeps the guest rows; only the 007 column goes.
    raw.exec(`ALTER TABLE guests DROP COLUMN is_vip`);
    // Full-team round, Phase 2 (door mode, migration 013): the same
    // "old database" premise applies to checkin_events. A real
    // pre-v1.2 database has no method column (013 adds it), but the
    // shared test setup already migrated this file, so
    // checkin_events carries it. Without dropping it the runner
    // re-applies 013 on a table that already has the column and
    // fails "duplicate column name: method" — the same failure the
    // is_vip drop above already fixes for 007. (events is recreated
    // old-style above, so its 013 column door_mode needs no drop;
    // 014's deadline_disposition is likewise absent from the
    // recreated events table.)
    raw.exec(`ALTER TABLE checkin_events DROP COLUMN method`);
    // Phase 4 (O4, migration 018): the same "old database" premise
    // applies to organizer_profiles. A real pre-v1.2 database has
    // none of the 018 columns (contact split, show switch, event
    // defaults), but the shared test setup already migrated this
    // file, so the table carries them. Without dropping them the
    // runner re-applies 018 on a table that already has the columns
    // and fails "duplicate column name: contact_whatsapp" — the same
    // failure the is_vip / method drops above already fix for 007
    // and 013.
    for (const col of [
      "contact_whatsapp",
      "contact_email",
      "show_on_invitations",
      "default_venue_id",
      "default_meal_options_json",
      "default_meal_options_ar_json",
      "default_door_mode",
      "default_language",
    ]) {
      raw.exec(`ALTER TABLE organizer_profiles DROP COLUMN ${col}`);
    }
    // Access-control slice 0 (migration 023): same premise for
    // host_accounts.is_operator — drop it so 023 re-adds it instead
    // of failing "duplicate column name: is_operator". (events is
    // recreated old-style above, so published_at is already absent;
    // event_passes/access_audit_log are CREATE IF NOT EXISTS.)
    raw.exec(`ALTER TABLE host_accounts DROP COLUMN is_operator`);
    // Access-control slice 4 (migration 025): same premise for the
    // operator step-up stamp on host_sessions.
    raw.exec(`ALTER TABLE host_sessions DROP COLUMN step_up_at`);
    raw.exec(`ALTER TABLE host_sessions DROP COLUMN step_up_method`);
    // Track B auth (migration 034): same premise for the Better Auth
    // profile/verification columns on host_accounts.
    for (const col of [
      "display_name",
      "image_url",
      "email_verified",
      "email_verified_at",
      "email_verified_via",
      "updated_at",
    ]) {
      raw.exec(`ALTER TABLE host_accounts DROP COLUMN ${col}`);
    }
    raw.close();

    // Migration step (not first open): 000's CREATEs are no-ops for
    // the tables that already exist, the missing columns are added,
    // and the event stays.
    const report = await migrateDatabase();
    expect(report.applied).toContain("000");
    const db = await getDb();
    const venueCols = await db
      .prepare("PRAGMA table_info(venues)")
      .all() as { name: string }[];
    const eventCols = await db
      .prepare("PRAGMA table_info(events)")
      .all() as { name: string }[];
    expect(venueCols.map((c) => c.name)).toContain("layout");
    for (const col of ["meal_options_ar", "invite_text", "theme_override", "host_secret_hash"]) {
      expect(eventCols.map((c) => c.name)).toContain(col);
    }
    expect((await getEvent("old-event"))?.name).toBe("Old Dinner");
    // And the migrated event is fully usable with the new fields.
    const updated = await updateEventSettings("old-event", {
      mealOptions: ["Meat", "Vegan"],
      mealOptionsAr: ["لحم", "نباتي"],
      inviteText: "Welcome!",
    });
    expect(updated.mealOptionsAr).toEqual(["لحم", "نباتي"]);
    expect(updated.inviteText).toBe("Welcome!");
  });
});
