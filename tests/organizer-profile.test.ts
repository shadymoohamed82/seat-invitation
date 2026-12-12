/**
 * Organizer profiles (Phase 4, Direction 1+2, step O1 — migration 017).
 *
 * Proves, on both stores where it matters:
 * - Migration: fresh install creates organizer_profiles with the
 *   exact columns and zero rows; upgrade from a pre-017 database
 *   (seeded seated + claimed + unclaimed events + demo) applies
 *   017 alone and leaves every event read byte-identical, creates
 *   no profile row, and leaves the demo untouched; the profile
 *   resolves only for claimed events, and deleting an account
 *   cascade-deletes its profile.
 * - Library: upsert/get round-trip, PUT-replaces semantics,
 *   validation (logo cap + data-URL gate, single strict accent
 *   colour, EN/AR script guards, empty → NULL), corrupt
 *   colours_json fails soft to NULL, audit rows carry event_id
 *   NULL and no PII, the guest-safe shape carries the logo bytes
 *   (decision (b), O5 amendment — the public mark) but never
 *   contact or email.
 * - Route: GET/PUT over real NextRequest objects — 401 anonymous,
 *   CSRF required on PUT, tenant isolation between accounts,
 *   400 on bad input, 405 on POST, email never in the response.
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
  organizerProfileSummary,
  publicOrganizerProfile,
  resolveOrganizerProfileForEvent,
  upsertOrganizerProfile,
  ORGANIZER_LOGO_MAX_CHARS,
} from "@/features/organizer";
import { GET as getProfileRoute, PUT as putProfileRoute, POST as postProfileRoute } from "@/app/api/organizer/profile/route";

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-o1-${name}-`));
  return path.join(dir, "test.db");
}

/** A fresh, fully migrated (000–017) SQLite database. */
async function freshDb(name: string): Promise<string> {
  const file = tempFile(name);
  await switchDb(file);
  await migrateDatabase();
  return file;
}

const PRE_017_FILES = [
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
];

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-o1-dir-"));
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

const FULL_PROFILE = {
  displayName: "Meridian Labs",
  displayNameAr: "ميريديان لابز",
  organizationName: "Meridian Labs Ltd",
  organizationNameAr: "شركة ميريديان لابز",
  logo: VALID_LOGO,
  colours: { accent: "#C9A227" },
  contact: "+20 100 000 0000",
};

describe("017 organizer profiles: migration (SQLite fresh install)", () => {
  it("fresh install records 017 with the exact columns and zero rows", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("017");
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
      // O4 (018): contact split, show switch, event defaults.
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
    // The FK is real: account_id references host_accounts(id) with
    // ON DELETE CASCADE (proved by the cascade test below, and by
    // the stored foreign-key list here).
    const fks = rows<{ table: string; from: string; to: string; on_delete: string }>(
      await db.prepare(`PRAGMA foreign_key_list(organizer_profiles)`).all(),
    ).map((r) => ({ table: r.table, from: r.from, to: r.to, on_delete: r.on_delete }));
    expect(fks).toEqual([
      { table: "host_accounts", from: "account_id", to: "id", on_delete: "CASCADE" },
    ]);
    // Existing events keep working unchanged on the fresh schema.
    await ensureVenues();
    const event = await createEvent({ name: "Fresh Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(event.ownerAccountId).toBeNull();
    expect(await resolveOrganizerProfileForEvent(event.id)).toBeNull();
  });

  it("is idempotent: a second run applies nothing", async () => {
    const file = tempFile("idem");
    await switchDb(file);
    await migrateDatabase();
    const second = await migrateDatabase();
    expect(second.applied).toEqual([]);
    expect(second.alreadyApplied).toContain("017");
  });
});

describe("017: upgrade from a pre-017 database with seeded events", () => {
  it("applies 017 alone, leaves every event read byte-identical, creates no profile row, demo untouched", async () => {
    const dir = tempMigrationsDir(PRE_017_FILES);
    const file = tempFile("upgrade");
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(first.applied).toContain("016");
    expect(first.applied).not.toContain("017");

    await ensureVenues();
    const demo = await ensureDemoSeeded();
    expect(demo).not.toBeNull();
    // Seated event, claimed by account A.
    const { account: accountA } = await createAccount(uniq("o1-a"), PASSWORD);
    const claimedA = await createEvent({ name: "Claimed Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(claimedA.id, accountA.id)).toEqual({ outcome: "claimed" });
    // Seated event, claimed by account B (isolation: A's profile
    // must never resolve for B's event).
    const { account: accountB } = await createAccount(uniq("o1-b"), PASSWORD);
    const claimedB = await createEvent({ name: "Other Dinner", date: "2027-04-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(claimedB.id, accountB.id)).toEqual({ outcome: "claimed" });
    // Unclaimed (secret-link) event — no owner, no profile ever.
    const { event: unclaimed } = await createEventWithHostSecret({
      name: "Secret Dinner",
      date: "2027-05-12T19:00:00",
      venueId: "grand-hall",
    });

    const ids = [DEMO_EVENT_ID, claimedA.id, claimedB.id, unclaimed.id];
    const snapshotEvents = async (): Promise<Record<string, string>> => {
      const out: Record<string, string> = {};
      for (const id of ids) {
        const e = await getEvent(id);
        out[id] = JSON.stringify(e ? publicEvent(e) : null);
      }
      return out;
    };
    const dumpTable = async (table: string): Promise<string> => {
      const db = await getDb();
      return JSON.stringify(
        rows(await db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()),
      );
    };
    const beforeEvents = await snapshotEvents();
    const beforeGuests = await dumpTable("guests");
    const beforeSeats = await dumpTable("seats");
    const beforeBookings = await dumpTable("bookings");
    await closeDb();

    // 017 lands alone.
    await switchDb(file);
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "017-organizer-profiles.sql"),
      path.join(dir, "017-organizer-profiles.sql"),
    );
    const report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["017"]);

    // Byte-identical event reads; guests, seats and bookings untouched.
    expect(await snapshotEvents()).toEqual(beforeEvents);
    expect(await dumpTable("guests")).toBe(beforeGuests);
    expect(await dumpTable("seats")).toBe(beforeSeats);
    expect(await dumpTable("bookings")).toBe(beforeBookings);
    // No profile row auto-created for any account.
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM organizer_profiles`).get(),
      )?.n,
    ).toBe(0);
    // Demo untouched: still there, still unowned.
    expect((await getEvent(DEMO_EVENT_ID))?.ownerAccountId).toBeNull();
    // No profile resolves anywhere yet — not even for claimed events.
    for (const id of ids) {
      expect(await resolveOrganizerProfileForEvent(id)).toBeNull();
    }

    // O4: the upsert below writes the 018 columns, so 018 lands
    // here — after every 017-only assertion above. The 017 proof
    // (byte-identical reads, no row auto-created, demo untouched)
    // already ran on the 017-only database.
    await closeDb();
    await switchDb(file);
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "018-organizer-profile-fields.sql"),
      path.join(dir, "018-organizer-profile-fields.sql"),
    );
    const o4report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(o4report.applied).toEqual(["018"]);

    // A fills a profile in: it resolves for A's claimed event only.
    const { profile } = await upsertOrganizerProfile(accountA.id, FULL_PROFILE);
    expect(profile.accountId).toBe(accountA.id);
    const resolvedA = await resolveOrganizerProfileForEvent(claimedA.id);
    expect(resolvedA).toEqual({
      displayName: "Meridian Labs",
      displayNameAr: "ميريديان لابز",
      organizationName: "Meridian Labs Ltd",
      organizationNameAr: "شركة ميريديان لابز",
      colours: { accent: "#C9A227" },
      // O5 amendment (decision (b)): the guest-safe shape DOES
      // carry the logo bytes — the public mark renders small on
      // the guest surfaces, so the bytes have to reach the guest.
      logo: VALID_LOGO,
      hasLogo: true,
      // O4: the show switch reads in the guest-safe shape (shown by default).
      showOnInvitations: true,
    });
    // The guest-safe shape never carries the contact or anything
    // identifying the account — but it DOES carry the logo bytes
    // (decision (b): the public mark, meant to be seen by guests).
    const resolvedJson = JSON.stringify(resolvedA);
    expect(resolvedJson).toContain("data:image");
    expect(resolvedJson).toContain(VALID_LOGO);
    expect(resolvedJson).not.toContain("+20 100");
    expect(resolvedJson).not.toContain(accountA.id);
    expect(resolvedJson).not.toContain(accountA.email);
    expect(resolvedJson).not.toContain("contact");
    // B's event, the unclaimed event and the demo still resolve to null.
    expect(await resolveOrganizerProfileForEvent(claimedB.id)).toBeNull();
    expect(await resolveOrganizerProfileForEvent(unclaimed.id)).toBeNull();
    expect(await resolveOrganizerProfileForEvent(DEMO_EVENT_ID)).toBeNull();
    // B fills a profile in: it resolves for B's event, and A's event
    // still shows A's profile (never B's).
    await upsertOrganizerProfile(accountB.id, {
      displayName: "Other Org",
      displayNameAr: null,
      organizationName: null,
      organizationNameAr: null,
      logo: null,
      colours: null,
      contact: null,
    });
    expect((await resolveOrganizerProfileForEvent(claimedB.id))?.displayName).toBe("Other Org");
    expect((await resolveOrganizerProfileForEvent(claimedA.id))?.displayName).toBe("Meridian Labs");
    // The claimed events themselves are unchanged by the profiles.
    expect(await snapshotEvents()).toEqual(beforeEvents);
  });

  it("deleting an account cascade-deletes its profile", async () => {
    await freshDb("cascade");
    const { account } = await createAccount(uniq("o1-c"), PASSWORD);
    await upsertOrganizerProfile(account.id, FULL_PROFILE);
    expect(await getOrganizerProfile(account.id)).not.toBeNull();
    await (await getDb()).prepare(`DELETE FROM host_accounts WHERE id = ?`).run(account.id);
    expect(await getOrganizerProfile(account.id)).toBeNull();
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM organizer_profiles`).get(),
      )?.n,
    ).toBe(0);
  });
});

describe("017: Postgres (pg-mem)", () => {
  it("fresh install records 017 with the exact columns", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '017'`).get(),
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
      // O4 (018): contact split, show switch, event defaults.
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

  it("upsert + resolve + cascade work on the pg path", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    await ensureDemoSeeded();
    const { account } = await createAccount(uniq("o1-pg"), PASSWORD);
    const event = await createEvent({ name: "PG Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    expect(await resolveOrganizerProfileForEvent(event.id)).toBeNull();
    const { profile, created } = await upsertOrganizerProfile(account.id, FULL_PROFILE);
    expect(created).toBe(true);
    expect(profile.logo).toBe(VALID_LOGO);
    expect(profile.colours).toEqual({ accent: "#C9A227" });
    const resolved = await resolveOrganizerProfileForEvent(event.id);
    expect(resolved?.displayName).toBe("Meridian Labs");
    expect(resolved?.hasLogo).toBe(true);
    expect(await resolveOrganizerProfileForEvent(DEMO_EVENT_ID)).toBeNull();
    // Cascade: an account with no events (the owner above cannot be
    // deleted — events.owner_account_id references it, migration 001).
    const { account: spare } = await createAccount(uniq("o1-pg-spare"), PASSWORD);
    await upsertOrganizerProfile(spare.id, FULL_PROFILE);
    await db.prepare(`DELETE FROM host_accounts WHERE id = ?`).run(spare.id);
    expect(await getOrganizerProfile(spare.id)).toBeNull();
  });
});

describe("organizer profile lib: validation + upsert", () => {
  it("get returns null when no row exists", async () => {
    await freshDb("lib-null");
    const { account } = await createAccount(uniq("o1-n"), PASSWORD);
    expect(await getOrganizerProfile(account.id)).toBeNull();
  });

  it("round-trips every field; a second PUT replaces, keeps createdAt, and reports updated", async () => {
    await freshDb("lib-roundtrip");
    const { account } = await createAccount(uniq("o1-r"), PASSWORD);
    const first = await upsertOrganizerProfile(account.id, FULL_PROFILE);
    expect(first.created).toBe(true);
    expect(first.profile.displayName).toBe("Meridian Labs");
    expect(first.profile.displayNameAr).toBe("ميريديان لابز");
    expect(first.profile.organizationName).toBe("Meridian Labs Ltd");
    expect(first.profile.organizationNameAr).toBe("شركة ميريديان لابز");
    expect(first.profile.logo).toBe(VALID_LOGO);
    expect(first.profile.colours).toEqual({ accent: "#C9A227" });
    expect(first.profile.contact).toBe("+20 100 000 0000");
    expect(first.profile.createdAt).toBe(first.profile.updatedAt);

    // A PUT replaces the whole profile: omitted fields read as NULL.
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
    expect(second.profile.displayName).toBe("New Name");
    expect(second.profile.displayNameAr).toBeNull();
    expect(second.profile.logo).toBeNull();
    expect(second.profile.colours).toBeNull();
    expect(second.profile.contact).toBeNull();
    expect(second.profile.createdAt).toBe(first.profile.createdAt);
    expect(second.profile.updatedAt >= first.profile.updatedAt).toBe(true);
    // The stored read agrees with the returned profile.
    expect(await getOrganizerProfile(account.id)).toEqual(second.profile);
  });

  it("rejects a logo over the cap, a non-data-URL logo, and a bad or extra colour", async () => {
    await freshDb("lib-logo");
    const base = { ...FULL_PROFILE };
    expect(
      organizerProfileInputSchema.safeParse({ ...base, logo: `data:image/png;base64,${"A".repeat(ORGANIZER_LOGO_MAX_CHARS)}` }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ ...base, logo: "https://example.com/logo.png" }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ ...base, colours: { accent: "C9A227" } }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ ...base, colours: { accent: "#GGGGGG" } }).success,
    ).toBe(false);
    // One colour only: a second key is refused (strict).
    expect(
      organizerProfileInputSchema.safeParse({ ...base, colours: { accent: "#C9A227", background: "#000000" } }).success,
    ).toBe(false);
    // At the cap, a data URL passes.
    expect(
      organizerProfileInputSchema.safeParse({ ...base, logo: `data:image/png;base64,${"A".repeat(ORGANIZER_LOGO_MAX_CHARS - "data:image/png;base64,".length)}` }).success,
    ).toBe(true);
  });

  it("rejects the wrong script in a name field and over-long text; empty normalises to NULL", async () => {
    const parsedEmpty = organizerProfileInputSchema.safeParse({
      displayName: "",
      displayNameAr: "   ",
      organizationName: "",
      organizationNameAr: "",
      logo: "",
      colours: null,
      contact: "",
    });
    expect(parsedEmpty.success).toBe(true);
    if (parsedEmpty.success) {
      expect(parsedEmpty.data.displayName).toBeNull();
      expect(parsedEmpty.data.displayNameAr).toBeNull();
      expect(parsedEmpty.data.logo).toBeNull();
      expect(parsedEmpty.data.contact).toBeNull();
    }
    // Arabic script in the English name, Latin letters in the Arabic name.
    expect(
      organizerProfileInputSchema.safeParse({ displayName: "ميريديان" }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ displayNameAr: "Meridian" }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ organizationName: "x".repeat(121) }).success,
    ).toBe(false);
    expect(
      organizerProfileInputSchema.safeParse({ contact: "x".repeat(121) }).success,
    ).toBe(false);
    // Digits and punctuation are script-neutral and pass in either field.
    expect(organizerProfileInputSchema.safeParse({ displayName: "Meridian 2026!" }).success).toBe(true);
    expect(organizerProfileInputSchema.safeParse({ displayNameAr: "ميريديان 2026!" }).success).toBe(true);
  });

  it("a corrupt stored colours_json reads as NULL, not a throw", async () => {
    await freshDb("lib-corrupt");
    const { account } = await createAccount(uniq("o1-x"), PASSWORD);
    await upsertOrganizerProfile(account.id, FULL_PROFILE);
    await (await getDb())
      .prepare(`UPDATE organizer_profiles SET colours_json = ? WHERE account_id = ?`)
      .run("{not json", account.id);
    const read = await getOrganizerProfile(account.id);
    expect(read?.colours).toBeNull();
    expect(read?.displayName).toBe("Meridian Labs");
    await (await getDb())
      .prepare(`UPDATE organizer_profiles SET colours_json = ? WHERE account_id = ?`)
      .run(JSON.stringify({ accent: "#C9A227", extra: "#000000" }), account.id);
    expect((await getOrganizerProfile(account.id))?.colours).toBeNull();
  });

  it("audits profile changes with event_id NULL and no values in the detail", async () => {
    await freshDb("lib-audit");
    const { account } = await createAccount(uniq("o1-au"), PASSWORD);
    await upsertOrganizerProfile(account.id, FULL_PROFILE);
    await upsertOrganizerProfile(account.id, { ...FULL_PROFILE, displayName: "Renamed" });
    const entries = rows<{ event_id: string | null; action: string; actor: string; detail: string | null }>(
      await (await getDb())
        .prepare(`SELECT event_id, action, actor, detail FROM audit_log WHERE action = 'organizer_profile_changed' ORDER BY created_at`)
        .all(),
    );
    expect(entries).toHaveLength(2);
    for (const e of entries) {
      expect(e.event_id).toBeNull();
      expect(e.actor).toBe("host");
      expect(e.detail ?? "").not.toContain("Meridian");
      expect(e.detail ?? "").not.toContain("+20");
      expect(e.detail ?? "").not.toContain("data:image");
      expect(e.detail ?? "").not.toContain(account.email);
    }
    expect(entries[0]?.detail).toBe("Organizer profile created");
    expect(entries[1]?.detail).toBe("Organizer profile updated");
  });

  it("the list shape excludes the logo bytes (TemplateSummary precedent)", async () => {
    await freshDb("lib-summary");
    const { account } = await createAccount(uniq("o1-s"), PASSWORD);
    const { profile } = await upsertOrganizerProfile(account.id, FULL_PROFILE);
    const summary = organizerProfileSummary(profile);
    expect("logo" in summary).toBe(false);
    expect(summary.hasLogo).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("data:image");
    // The LIST shape still excludes the bytes — but the PUBLIC
    // shape now carries them (decision (b), O5 amendment: the
    // public mark renders small on the guest surfaces).
    expect(publicOrganizerProfile(profile).logo).toBe(VALID_LOGO);
  });
});

describe("organizer profile API route", () => {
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

  it("GET anonymous is 401; GET signed-in with no profile is 200 { profile: null }", async () => {
    await freshDb("route-get");
    const anon = await getProfileRoute(req("GET", PROFILE_URL));
    expect(anon.status).toBe(401);
    expect(((await anon.json()) as Record<string, unknown>).code).toBe("UNAUTHORIZED");

    const me = await makeSession(uniq("o1-g"));
    const res = await getProfileRoute(req("GET", PROFILE_URL, { session: me.session }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profile: null });
  });

  it("PUT anonymous is 401; PUT without CSRF is 403 CSRF_FAILED", async () => {
    await freshDb("route-csrf");
    const anon = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_PROFILE }));
    expect(anon.status).toBe(401);
    const me = await makeSession(uniq("o1-csrf"));
    const noCsrf = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_PROFILE, session: me.session, csrf: false }));
    expect(noCsrf.status).toBe(403);
    expect(((await noCsrf.json()) as Record<string, unknown>).code).toBe("CSRF_FAILED");
    const badCsrf = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_PROFILE, session: me.session, csrf: "wrong" }));
    expect(badCsrf.status).toBe(403);
    expect(((await badCsrf.json()) as Record<string, unknown>).code).toBe("CSRF_FAILED");
  });

  it("PUT creates (201) then updates (200); GET returns the profile, never the email", async () => {
    await freshDb("route-put");
    const email = uniq("o1-p");
    const me = await makeSession(email);
    const created = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_PROFILE, session: me.session }));
    expect(created.status).toBe(201);
    const createdData = (await created.json()) as { profile: Record<string, unknown> };
    expect(createdData.profile.displayName).toBe("Meridian Labs");
    expect(createdData.profile.logo).toBe(VALID_LOGO);
    expect(JSON.stringify(createdData)).not.toContain(email);

    const updated = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { ...FULL_PROFILE, displayName: "Renamed Org" }, session: me.session }),
    );
    expect(updated.status).toBe(200);
    const updatedData = (await updated.json()) as { profile: Record<string, unknown> };
    expect(updatedData.profile.displayName).toBe("Renamed Org");
    expect(updatedData.profile.contact).toBe("+20 100 000 0000");

    const got = await getProfileRoute(req("GET", PROFILE_URL, { session: me.session }));
    expect(got.status).toBe(200);
    const gotData = (await got.json()) as { profile: Record<string, unknown> };
    expect(gotData.profile.displayName).toBe("Renamed Org");
    expect(JSON.stringify(gotData)).not.toContain(email);
  });

  it("tenant isolation: B sees null, never A's profile; B's PUT does not touch A's", async () => {
    await freshDb("route-iso");
    const emailA = uniq("o1-ia");
    const emailB = uniq("o1-ib");
    const a = await makeSession(emailA);
    const b = await makeSession(emailB);
    const putA = await putProfileRoute(req("PUT", PROFILE_URL, { body: FULL_PROFILE, session: a.session }));
    expect(putA.status).toBe(201);
    const getB = await getProfileRoute(req("GET", PROFILE_URL, { session: b.session }));
    expect(await getB.json()).toEqual({ profile: null });
    const putB = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { displayName: "B Org" }, session: b.session }),
    );
    expect(putB.status).toBe(201);
    const getA = await getProfileRoute(req("GET", PROFILE_URL, { session: a.session }));
    const dataA = (await getA.json()) as { profile: Record<string, unknown> };
    expect(dataA.profile.displayName).toBe("Meridian Labs");
    expect(JSON.stringify(dataA)).not.toContain("B Org");
  });

  it("PUT with a bad accent or a non-data-URL logo is 400 VALIDATION_FAILED", async () => {
    await freshDb("route-400");
    const me = await makeSession(uniq("o1-400"));
    const badAccent = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { colours: { accent: "red" } }, session: me.session }),
    );
    expect(badAccent.status).toBe(400);
    expect(((await badAccent.json()) as Record<string, unknown>).code).toBe("VALIDATION_FAILED");
    const badLogo = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { logo: "https://example.com/logo.png" }, session: me.session }),
    );
    expect(badLogo.status).toBe(400);
    expect(((await badLogo.json()) as Record<string, unknown>).code).toBe("VALIDATION_FAILED");
    // Nothing was stored by either refused PUT.
    expect(await getOrganizerProfile(me.id)).toBeNull();
  });

  it("POST answers 405 with the unified JSON shape (S-25)", async () => {
    await freshDb("route-405");
    const res = await postProfileRoute();
    expect(res.status).toBe(405);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.code).toBe("METHOD_NOT_ALLOWED");
    expect(typeof data.error).toBe("string");
  });
});
