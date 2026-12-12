/**
 * Organizer profile CRUD (Phase 4, Direction 1+2, step O4 — migration 018).
 *
 * Proves, on both stores where it matters:
 * - Migration: fresh install creates organizer_profiles with the
 *   018 columns and zero rows; upgrade from a pre-018 database
 *   (seeded seated + claimed events + an O1 profile row) applies
 *   018 alone, leaves every event read byte-identical, keeps the
 *   O1 profile's values, and fills the new columns with NULL
 *   (show_on_invitations defaults to shown).
 * - Library: upsert/get round-trip of the O4 fields (contact
 *   split, show switch, defaults — venue, meals EN+AR, door mode,
 *   language), PUT-replaces semantics for the new fields,
 *   showOnInvitations omitted reads as shown, validation (unknown
 *   default hall, bad door mode / language, too many or too long or
 *   wrong-script meals, over-long contact, low-contrast accent),
 *   corrupt meal JSON fails soft to [].
 * - Identity helpers: EN/AR name resolution with the fallback rule
 *   (other script as typed, never auto-transliterated), monogram
 *   letters, brand-accent contrast on black.
 * - Route: GET/PUT over real NextRequest objects — new fields
 *   round-trip, 400 on a bad venue / low-contrast accent, tenant
 *   isolation for the new fields, legacy `contact` still round-trips.
 *
 * The logo processor (src/lib/shared/organizer-logo.ts) needs a browser
 * (createImageBitmap + canvas) and is proved by the browser checks
 * instead — upload a real PNG, watch the preview, save, reload —
 * not by a unit test that would have to fake the canvas.
 *
 * Rate-limit hygiene (auth-matrix precedent): every request
 * carries a fresh `x-vercel-forwarded-for` IP, so route calls
 * never trip a bucket by accident.
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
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
} from "@/lib/db";
import {
  applyMigrations,
  getTableColumns,
  migrateDatabase,
  MIGRATIONS_DIR,
} from "@/lib/migrations";
import { createPgMemAdapter } from "./pgmem";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/features/events";
import { ensureVenues } from "@/features/seating";
import { createEvent, createEventWithHostSecret, getEvent } from "@/features/events";
import { publicEvent } from "@/lib/shared/event-row";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import {
  getOrganizerProfile,
  organizerProfileInputSchema,
  publicOrganizerProfile,
  upsertOrganizerProfile,
} from "@/features/organizer";
import {
  ACCENT_MIN_CONTRAST_ON_BLACK,
  accentContrastOnBlack,
  accentPassesContrast,
  organizerMonogram,
  resolveDisplayName,
  resolveOrganizationName,
} from "@/features/organizer";
import { GET as getProfileRoute, PUT as putProfileRoute } from "@/app/api/organizer/profile/route";

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
});

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-o4-${name}-`));
  return path.join(dir, "test.db");
}

/** A fresh, fully migrated (000–018) SQLite database. */
async function freshDb(name: string): Promise<string> {
  const file = tempFile(name);
  await switchDb(file);
  await migrateDatabase();
  return file;
}

const PRE_018_FILES = [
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
];

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-o4-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

const PASSWORD = "correct-horse-battery-staple";

function uniq(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

const VALID_LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAAADIElEQVR4nO3UIQEAIBDAwG9Db9qQCmIgduL81ObsdYGm+R0A/GMAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEPYAQ9omgP8O/XQAAAAASUVORK5CYII=";

const FULL_O4_PROFILE = {
  displayName: "Meridian Labs",
  displayNameAr: "ميريديان لابز",
  organizationName: "Meridian Labs Ltd",
  organizationNameAr: "شركة ميريديان لابز",
  logo: VALID_LOGO,
  colours: { accent: "#C9A227" },
  contact: "+20 100 000 0000",
  contactWhatsapp: "+20 100 000 0000",
  contactEmail: "events@meridian.example",
  showOnInvitations: true,
  defaultVenueId: "grand-hall",
  defaultMealOptions: ["Meat dish", "Vegetarian dish"],
  defaultMealOptionsAr: ["طبق لحم", "طبق نباتي"],
  defaultDoorMode: "qr" as const,
  defaultLanguage: "en" as const,
};

const O1_PROFILE = {
  displayName: "Meridian Labs",
  displayNameAr: "ميريديان لابز",
  organizationName: "Meridian Labs Ltd",
  organizationNameAr: "شركة ميريديان لابز",
  logo: VALID_LOGO,
  colours: { accent: "#C9A227" },
  contact: "+20 100 000 0000",
};

describe("018 organizer profile fields: migration (SQLite fresh install)", () => {
  it("fresh install records 018 with the exact columns and zero rows", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("018");
    const db = await getDb();
    expect(await getTableColumns(db, "organizer_profiles")).toEqual([
      "account_id",
      "display_name",
      "display_name_ar",
      "organization_name",
      "organization_name_ar",
      "logo",
      "colours_json",
      "contact",
      "created_at",
      "updated_at",
      "contact_whatsapp",
      "contact_email",
      "show_on_invitations",
      "default_venue_id",
      "default_meal_options_json",
      "default_meal_options_ar_json",
      "default_door_mode",
      "default_language",
    ]);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM organizer_profiles`).get(),
      )?.n,
    ).toBe(0);
    await ensureVenues();
    const event = await createEvent({ name: "Fresh Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(event.ownerAccountId).toBeNull();
  });

  it("is idempotent: a second run applies nothing", async () => {
    const file = tempFile("idem");
    await switchDb(file);
    await migrateDatabase();
    const second = await migrateDatabase();
    expect(second.applied).toEqual([]);
    expect(second.alreadyApplied).toContain("018");
  });
});

describe("018: upgrade from a pre-018 database with an O1 profile row", () => {
  it("applies 018 alone, keeps the O1 values, fills new columns with NULL / shown, event reads byte-identical", async () => {
    const dir = tempMigrationsDir(PRE_018_FILES);
    const file = tempFile("upgrade");
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(first.applied).toContain("017");
    expect(first.applied).not.toContain("018");

    await ensureVenues();
    const demo = await ensureDemoSeeded();
    expect(demo).not.toBeNull();
    const { account: accountA } = await createAccount(uniq("o4-a"), PASSWORD);
    const claimedA = await createEvent({ name: "Claimed Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(claimedA.id, accountA.id)).toEqual({ outcome: "claimed" });
    const { event: unclaimed } = await createEventWithHostSecret({
      name: "Secret Dinner",
      date: "2027-05-12T19:00:00",
      venueId: "grand-hall",
    });

    // An O1 profile (no O4 fields): its values must survive 018.
    // Written with raw 017-only SQL — O1's upsert cannot run on a
    // pre-018 database any more, because the O4 upsert writes the
    // 018 columns. The row below is exactly what O1's code stored.
    const now = new Date().toISOString();
    await (await getDb())
      .prepare(
        `INSERT INTO organizer_profiles (account_id, display_name, display_name_ar, organization_name, organization_name_ar, logo, colours_json, contact, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        accountA.id,
        O1_PROFILE.displayName,
        O1_PROFILE.displayNameAr,
        O1_PROFILE.organizationName,
        O1_PROFILE.organizationNameAr,
        O1_PROFILE.logo,
        JSON.stringify(O1_PROFILE.colours),
        O1_PROFILE.contact,
        now,
        now,
      );

    const ids = [DEMO_EVENT_ID, claimedA.id, unclaimed.id];
    const snapshotEvents = async (): Promise<Record<string, string>> => {
      const out: Record<string, string> = {};
      for (const id of ids) {
        const e = await getEvent(id);
        out[id] = JSON.stringify(e ? publicEvent(e) : null);
      }
      return out;
    };
    const beforeEvents = await snapshotEvents();
    await closeDb();

    // 018 lands alone.
    await switchDb(file);
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "018-organizer-profile-fields.sql"),
      path.join(dir, "018-organizer-profile-fields.sql"),
    );
    const report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["018"]);

    expect(await snapshotEvents()).toEqual(beforeEvents);
    const kept = await getOrganizerProfile(accountA.id);
    expect(kept?.displayName).toBe("Meridian Labs");
    expect(kept?.contact).toBe("+20 100 000 0000");
    expect(kept?.contactWhatsapp).toBeNull();
    expect(kept?.contactEmail).toBeNull();
    // Existing rows read as shown (the DEFAULT 1): an upgrade must
    // not silently hide an organizer who already filled a profile.
    expect(kept?.showOnInvitations).toBe(true);
    expect(kept?.defaultVenueId).toBeNull();
    // Step 2 (D2 sentinel): a legacy NULL meals list reads as NULL
    // ("no default"), not [] — [] now means an explicit "no meals"
    // default, and the two must stay distinguishable.
    expect(kept?.defaultMealOptions).toBeNull();
    expect(kept?.defaultMealOptionsAr).toBeNull();
    expect(kept?.defaultDoorMode).toBeNull();
    expect(kept?.defaultLanguage).toBeNull();
    expect((await getEvent(DEMO_EVENT_ID))?.ownerAccountId).toBeNull();
  });
});

describe("018: Postgres (pg-mem)", () => {
  it("fresh install records 018 with the exact columns", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '018'`).get(),
    );
    expect(recorded?.n).toBe(1);
    const cols = rows<{ column_name: string }>(
      await db
        .prepare(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'organizer_profiles' ORDER BY ordinal_position`,
        )
        .all(),
    ).map((r) => r.column_name);
    expect(cols).toEqual([
      "account_id",
      "display_name",
      "display_name_ar",
      "organization_name",
      "organization_name_ar",
      "logo",
      "colours_json",
      "contact",
      "created_at",
      "updated_at",
      "contact_whatsapp",
      "contact_email",
      "show_on_invitations",
      "default_venue_id",
      "default_meal_options_json",
      "default_meal_options_ar_json",
      "default_door_mode",
      "default_language",
    ]);
  });

  it("upsert + read of the O4 fields work on the pg path", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    await ensureDemoSeeded();
    const { account } = await createAccount(uniq("o4-pg"), PASSWORD);
    const { profile, created } = await upsertOrganizerProfile(account.id, FULL_O4_PROFILE);
    expect(created).toBe(true);
    expect(profile.defaultVenueId).toBe("grand-hall");
    expect(profile.defaultMealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(profile.defaultMealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
    expect(profile.defaultDoorMode).toBe("qr");
    expect(profile.defaultLanguage).toBe("en");
    expect(profile.contactWhatsapp).toBe("+20 100 000 0000");
    expect(profile.contactEmail).toBe("events@meridian.example");
    expect(profile.showOnInvitations).toBe(true);
    expect((await getOrganizerProfile(account.id))?.showOnInvitations).toBe(true);
  });
});

describe("organizer profile lib: O4 fields round-trip + PUT-replaces", () => {
  it("round-trips every O4 field; a second PUT replaces and clears them", async () => {
    await freshDb("lib-roundtrip");
    const { account } = await createAccount(uniq("o4-r"), PASSWORD);
    const first = await upsertOrganizerProfile(account.id, FULL_O4_PROFILE);
    expect(first.created).toBe(true);
    expect(first.profile.contactWhatsapp).toBe("+20 100 000 0000");
    expect(first.profile.contactEmail).toBe("events@meridian.example");
    expect(first.profile.showOnInvitations).toBe(true);
    expect(first.profile.defaultVenueId).toBe("grand-hall");
    expect(first.profile.defaultMealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(first.profile.defaultMealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
    expect(first.profile.defaultDoorMode).toBe("qr");
    expect(first.profile.defaultLanguage).toBe("en");
    expect(first.profile.contact).toBe("+20 100 000 0000");
    expect(await getOrganizerProfile(account.id)).toEqual(first.profile);

    // A PUT replaces the whole profile: omitted O4 fields read as
    // NULL — except the show switch, which reads as shown. (Step 2:
    // omitted meals read as NULL, "no default" — an explicit []
    // would read as [] instead.)
    const second = await upsertOrganizerProfile(account.id, {
      displayName: "New Name",
      displayNameAr: null,
      organizationName: null,
      organizationNameAr: null,
      logo: null,
      colours: null,
      contact: null,
    });
    expect(second.created).toBe(false);
    expect(second.profile.contactWhatsapp).toBeNull();
    expect(second.profile.contactEmail).toBeNull();
    expect(second.profile.showOnInvitations).toBe(true);
    expect(second.profile.defaultVenueId).toBeNull();
    expect(second.profile.defaultMealOptions).toBeNull();
    expect(second.profile.defaultMealOptionsAr).toBeNull();
    expect(second.profile.defaultDoorMode).toBeNull();
    expect(second.profile.defaultLanguage).toBeNull();
    expect(second.profile.createdAt).toBe(first.profile.createdAt);
  });

  it("showOnInvitations false round-trips and reads in the guest-safe shape", async () => {
    await freshDb("lib-show");
    const { account } = await createAccount(uniq("o4-s"), PASSWORD);
    const { profile } = await upsertOrganizerProfile(account.id, {
      ...FULL_O4_PROFILE,
      showOnInvitations: false,
    });
    expect(profile.showOnInvitations).toBe(false);
    expect(publicOrganizerProfile(profile).showOnInvitations).toBe(false);
    // The public shape still never carries contact or defaults.
    const pubJson = JSON.stringify(publicOrganizerProfile(profile));
    expect(pubJson).not.toContain("meridian.example");
    expect(pubJson).not.toContain("grand-hall");
    expect(pubJson).not.toContain("default");
    expect(pubJson).not.toContain("contact");
  });

  it("an AR meal list shorter than the EN list pads with empty strings", async () => {
    await freshDb("lib-meals-pad");
    const { account } = await createAccount(uniq("o4-m"), PASSWORD);
    const { profile } = await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultMealOptions: ["Meat dish", "Vegetarian dish"],
      defaultMealOptionsAr: ["طبق لحم"],
    });
    expect(profile.defaultMealOptionsAr).toEqual(["طبق لحم", ""]);
  });
});

describe("organizer profile lib: O4 validation", () => {
  it("rejects an unknown default hall at upsert time", async () => {
    await freshDb("lib-venue");
    const { account } = await createAccount(uniq("o4-v"), PASSWORD);
    await expect(
      upsertOrganizerProfile(account.id, { displayName: "Org", defaultVenueId: "no-such-hall" }),
    ).rejects.toThrow("That default hall could not be found — pick it from the list.");
    expect(await getOrganizerProfile(account.id)).toBeNull();
    // A real hall passes.
    const ok = await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultVenueId: "grand-hall",
    });
    expect(ok.profile.defaultVenueId).toBe("grand-hall");
  });

  it("rejects a bad door mode, a bad language, too many / too long / wrong-script meals, and over-long contact", async () => {
    expect(
      organizerProfileInputSchema.safeParse({ defaultDoorMode: "smoke-signal" }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ defaultLanguage: "fr" }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({
        defaultMealOptions: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
      }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({
        defaultMealOptions: ["x".repeat(41)],
      }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({
        defaultMealOptions: ["طبق لحم"],
      }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({
        defaultMealOptionsAr: ["Meat dish"],
      }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ contactWhatsapp: "x".repeat(121) }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ contactEmail: "x".repeat(121) }).success,
    ).toBe(false);
    // At the limits, all pass.
    expect(
      organizerProfileInputSchema.safeParse({
        defaultDoorMode: "name-list",
        defaultLanguage: "ar",
        defaultMealOptions: ["Meat dish"],
        defaultMealOptionsAr: ["طبق لحم"],
        contactWhatsapp: "+20 100 000 0000",
        contactEmail: "a@example.com",
      }).success,
    ).toBe(true);
  });

  it("rejects a low-contrast accent and accepts gold, white and a 4.6 grey", async () => {
    expect(
      organizerProfileInputSchema.safeParse({ colours: { accent: "#000000" } }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ colours: { accent: "#333333" } }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ colours: { accent: "#6E6E6E" } }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ colours: { accent: "#C9A227" } }).success,
    ).toBe(true);
    expect(
      organizerProfileInputSchema.safeParse({ colours: { accent: "#FFFFFF" } }).success,
    ).toBe(true);
    expect(
      organizerProfileInputSchema.safeParse({ colours: { accent: "#757575" } }).success,
    ).toBe(true);
  });

  it("a corrupt stored meal JSON reads as null (no default), not a throw", async () => {
    await freshDb("lib-corrupt-meals");
    const { account } = await createAccount(uniq("o4-x"), PASSWORD);
    await upsertOrganizerProfile(account.id, FULL_O4_PROFILE);
    await (await getDb())
      .prepare(`UPDATE organizer_profiles SET default_meal_options_json = ? WHERE account_id = ?`)
      .run("{not json", account.id);
    const read = await getOrganizerProfile(account.id);
    // Step 2 (D2): corrupt reads as "no default" (the colours
    // fail-soft precedent) — never as an explicit empty list.
    expect(read?.defaultMealOptions).toBeNull();
    expect(read?.defaultMealOptionsAr).toBeNull();
    expect(read?.displayName).toBe("Meridian Labs");
  });
});

describe("organizer identity helpers: names, monogram, contrast", () => {
  const NAMES = {
    displayName: "Meridian Labs",
    displayNameAr: "ميريديان لابز",
    organizationName: "Meridian Labs Ltd",
    organizationNameAr: "شركة ميريديان لابز",
  };

  it("resolves the matching script, and falls back to the other as typed", () => {
    expect(resolveDisplayName(NAMES, "en")).toEqual({ value: "Meridian Labs", fallback: false });
    expect(resolveDisplayName(NAMES, "ar")).toEqual({ value: "ميريديان لابز", fallback: false });
    expect(
      resolveDisplayName({ ...NAMES, displayNameAr: null }, "ar"),
    ).toEqual({ value: "Meridian Labs", fallback: true });
    expect(
      resolveDisplayName({ ...NAMES, displayName: null }, "en"),
    ).toEqual({ value: "ميريديان لابز", fallback: true });
    // No display name at all: the organization name answers, in-language first.
    expect(
      resolveDisplayName(
        { displayName: null, displayNameAr: null, organizationName: "Org Ltd", organizationNameAr: null },
        "en",
      ),
    ).toEqual({ value: "Org Ltd", fallback: false });
    expect(
      resolveDisplayName(
        { displayName: null, displayNameAr: null, organizationName: "Org Ltd", organizationNameAr: null },
        "ar",
      ),
    ).toEqual({ value: "Org Ltd", fallback: true });
    // Nothing anywhere: null, never a guess.
    expect(
      resolveDisplayName(
        { displayName: null, displayNameAr: null, organizationName: null, organizationNameAr: null },
        "en",
      ),
    ).toEqual({ value: null, fallback: false });
    expect(
      resolveOrganizationName({ ...NAMES, organizationNameAr: null }, "ar"),
    ).toEqual({ value: "Meridian Labs Ltd", fallback: true });
  });

  it("monogram is the first letter in the current language's script", () => {
    expect(organizerMonogram(NAMES, "en")).toBe("M");
    expect(organizerMonogram(NAMES, "ar")).toBe("م");
    expect(
      organizerMonogram(
        { displayName: "meridian", displayNameAr: null, organizationName: null, organizationNameAr: null },
        "en",
      ),
    ).toBe("M");
    expect(
      organizerMonogram(
        { displayName: null, displayNameAr: null, organizationName: null, organizationNameAr: null },
        "en",
      ),
    ).toBeNull();
  });

  it("contrast on black: black 1, white 21, gold ~8.7, bar at 4.5", () => {
    expect(ACCENT_MIN_CONTRAST_ON_BLACK).toBe(4.5);
    expect(accentContrastOnBlack("#000000")).toBe(1);
    expect(accentContrastOnBlack("#FFFFFF")).toBe(21);
    expect(accentContrastOnBlack("#C9A227")).toBe(8.7);
    expect(accentPassesContrast("#C9A227")).toBe(true);
    expect(accentPassesContrast("#757575")).toBe(true);
    expect(accentPassesContrast("#6E6E6E")).toBe(false);
    expect(accentPassesContrast("#333333")).toBe(false);
  });
});

describe("organizer profile API route: O4 fields", () => {
  let ipCounter = 1;
  function nextIp(): string {
    return `203.0.113.${(ipCounter++ % 250) + 1}`;
  }

  interface SessionCreds {
    token: string;
    csrf: string;
  }

  function req(
    method: string,
    url: string,
    opts: {
      body?: unknown;
      session?: SessionCreds | null;
      csrf?: boolean | string;
    } = {},
  ): NextRequest {
    const ip = nextIp();
    const headers: Record<string, string> = {
      "x-vercel-forwarded-for": ip,
      "x-forwarded-for": ip,
    };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.session) {
      headers.Cookie = `si_session=${opts.session.token}; si_csrf=${opts.session.csrf}`;
      if (opts.csrf !== false) {
        headers["x-csrf-token"] = typeof opts.csrf === "string" ? opts.csrf : opts.session.csrf;
      }
    }
    return new NextRequest(new URL(url), {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  }

  async function makeSession(email: string): Promise<{ id: string; session: SessionCreds }> {
    const { account } = await createAccount(email, PASSWORD);
    const { token, csrfToken } = await createSession(account.id, "O1 device");
    return { id: account.id, session: { token, csrf: csrfToken } };
  }

  const PROFILE_URL = "http://localhost/api/organizer/profile";

  it("PUT round-trips the O4 fields (201 then 200); GET returns them", async () => {
    await freshDb("route-o4-put");
    const me = await makeSession(uniq("o4-p"));
    const created = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_O4_PROFILE, session: me.session }));
    expect(created.status).toBe(201);
    const createdData = (await created.json()) as { profile: Record<string, unknown> };
    expect(createdData.profile.defaultVenueId).toBe("grand-hall");
    expect(createdData.profile.defaultMealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(createdData.profile.defaultMealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
    expect(createdData.profile.defaultDoorMode).toBe("qr");
    expect(createdData.profile.defaultLanguage).toBe("en");
    expect(createdData.profile.contactWhatsapp).toBe("+20 100 000 0000");
    expect(createdData.profile.contactEmail).toBe("events@meridian.example");
    expect(createdData.profile.showOnInvitations).toBe(true);

    const updated = await putProfileRoute(
      req("PUT", PROFILE_URL, {
        body: { ...FULL_O4_PROFILE, showOnInvitations: false, defaultDoorMode: "name-list" },
        session: me.session,
      }),
    );
    expect(updated.status).toBe(200);
    const updatedData = (await updated.json()) as { profile: Record<string, unknown> };
    expect(updatedData.profile.showOnInvitations).toBe(false);
    expect(updatedData.profile.defaultDoorMode).toBe("name-list");

    const got = await getProfileRoute(req("GET", PROFILE_URL, { session: me.session }));
    const gotData = (await got.json()) as { profile: Record<string, unknown> };
    expect(gotData.profile.showOnInvitations).toBe(false);
    expect(gotData.profile.defaultVenueId).toBe("grand-hall");
  });

  it("PUT with an unknown default hall or a low-contrast accent is 400 VALIDATION_FAILED and stores nothing", async () => {
    await freshDb("route-o4-400");
    const me = await makeSession(uniq("o4-400"));
    const badVenue = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { defaultVenueId: "no-such-hall" }, session: me.session }),
    );
    expect(badVenue.status).toBe(400);
    expect(((await badVenue.json()) as Record<string, unknown>).code).toBe("VALIDATION_FAILED");
    const darkAccent = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { colours: { accent: "#222222" } }, session: me.session }),
    );
    expect(darkAccent.status).toBe(400);
    expect(((await darkAccent.json()) as Record<string, unknown>).code).toBe("VALIDATION_FAILED");
    expect(await getOrganizerProfile(me.id)).toBeNull();
  });

  it("tenant isolation: B never sees A's defaults or contact", async () => {
    await freshDb("route-o4-iso");
    const a = await makeSession(uniq("o4-ia"));
    const b = await makeSession(uniq("o4-ib"));
    const putA = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_O4_PROFILE, session: a.session }));
    expect(putA.status).toBe(201);
    const getB = await getProfileRoute(req("GET", PROFILE_URL, { session: b.session }));
    expect(await getB.json()).toEqual({ profile: null });
    const putB = await putProfileRoute(
      req("PUT", PROFILE_URL, {
        body: { displayName: "B Org", defaultVenueId: "grand-hall", contactEmail: "b@example.com" },
        session: b.session,
      }),
    );
    expect(putB.status).toBe(201);
    const getA = await getProfileRoute(req("GET", PROFILE_URL, { session: a.session }));
    const dataA = (await getA.json()) as { profile: Record<string, unknown> };
    expect(dataA.profile.displayName).toBe("Meridian Labs");
    expect(dataA.profile.contactEmail).toBe("events@meridian.example");
    expect(JSON.stringify(dataA)).not.toContain("b@example.com");
  });

  it("legacy `contact` still round-trips alongside the split fields", async () => {
    await freshDb("route-o4-legacy");
    const me = await makeSession(uniq("o4-l"));
    const res = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: O1_PROFILE, session: me.session }),
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as { profile: Record<string, unknown> };
    expect(data.profile.contact).toBe("+20 100 000 0000");
    expect(data.profile.contactWhatsapp).toBeNull();
    expect(data.profile.contactEmail).toBeNull();
  });
});
