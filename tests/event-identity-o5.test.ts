/**
 * Per-event organizer-identity overrides (Phase 4, Direction 1+2,
 * step O5 — migration 019).
 *
 * Proves, on both stores where it matters:
 * - Migration: fresh install creates event_identity_overrides with
 *   the exact columns and zero rows; upgrade from a pre-019
 *   database (seeded seated + claimed + unclaimed events) applies
 *   019 alone and leaves every event read byte-identical.
 * - Resolver (pure): precedence override > organizer default >
 *   venue theme > built-in gold, for host line, name, mark and
 *   accent; the per-event hide; the name-pair rule (a custom
 *   English name with no custom Arabic name shows the English name
 *   in Arabic, as typed — the profile's Arabic name never mixes
 *   in); demo inert; no profile → null; profile switch off → null.
 * - effectiveTheme accent: the brand accent takes gold's place
 *   only when the event has no theme_override; the override wins
 *   outright; no accent → unchanged.
 * - Library: upsert/get round-trip, PUT-replaces, an all-NULL PUT
 *   deletes the row, validation (wrong-script / too-long names,
 *   bad markMode), D7 (an override affects ONE event only; a
 *   profile change does not retro-change an overridden event, but
 *   DOES reach an event without overrides).
 * - Invite payload: loadInvitePayload carries the effective
 *   identity — claimed + profile → the line, override hide →
 *   null, demo → null, unclaimed → null, and a profile edit
 *   propagates to a live link on the next load (no re-send).
 * - O5 AMENDMENT (decision (b), locked 2026-12-08): the mark
 *   renders SMALL on the guest surfaces — the resolver carries
 *   the logo bytes only when the mark IS the logo; InviteScreen +
 *   EntryCard render it at h-5 w-5 beside the host line (logo vs
 *   monogram, override precedence, none/off/hide → no mark, demo
 *   inert, never a broken image); the invite payload carries the
 *   bytes to the guest.
 * - Route: GET/PUT over real NextRequest objects — claimed event
 *   round-trips, demo answers isDemo, unclaimed answers
 *   claimed:false, anonymous gets 403, PUT on demo/unclaimed is
 *   403, tenant isolation (B cannot read or write A's event), 400
 *   on a wrong-script name.
 *
 * Rate-limit hygiene (auth-matrix precedent): every request
 * carries a fresh `x-vercel-forwarded-for` IP, so route calls
 * never trip a bucket by accident.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { LanguageProvider } from "@/components/LanguageProvider";
import InviteScreen from "@/components/invite/InviteScreen";
import EntryCard from "@/components/invite/EntryCard";

// LanguageProvider calls useRouter, so the router is mocked;
// renderToStaticMarkup runs no effects, so no document/cookie
// access happens (the door-mode-settings.test.ts precedent).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => "/",
}));

// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement), so rendering them needs React on
// the global object — same as tests/checkin-camera.test.ts does.
(globalThis as unknown as { React: typeof React }).React = React;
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
import { ensureVenues, getVenue } from "@/features/seating";
import { createEvent, createEventWithHostSecret, getEvent } from "@/features/events";
import { publicEvent } from "@/lib/shared/event-row";
import { saveGuests } from "@/features/guests";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import {
  eventIdentityOverrideInputSchema,
  getEventIdentityOverrides,
  getOrganizerProfile,
  resolveEffectiveIdentity,
  resolveEffectiveIdentityForEvent,
  upsertEventIdentityOverrides,
  upsertOrganizerProfile,
  type EffectiveOrganizerIdentity,
  type EventIdentityOverride,
  type PublicOrganizerProfile,
} from "@/features/organizer";

import {
  accentPassesContrast,
  resolveDisplayName,
} from "@/features/organizer";
import { DEFAULT_EVENT_THEME, effectiveTheme, mixHex, type VenueTheme } from "@/lib/types";
import type { Event, Guest } from "@/lib/types";
import { loadInvitePayload } from "@/features/guests";
import {
  dumpDatabase,
  readBackup,
  restoreDatabase,
  writeBackup,
} from "@/lib/backup";
import { dicts } from "@/lib/i18n";
import { GET as getIdentityRoute, PUT as putIdentityRoute } from "@/app/api/events/[id]/identity/route";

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-o5-${name}-`));
  return path.join(dir, "test.db");
}

/** A fresh, fully migrated (000–019) SQLite database. */
async function freshDb(name: string): Promise<string> {
  const file = tempFile(name);
  await switchDb(file);
  await migrateDatabase();
  return file;
}

const PRE_019_FILES = [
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
];

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-o5-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

const PASSWORD = "correct-horse-battery-staple";

function uniq(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/** A brand accent that passes the 4.5:1 gate on black (proved below, not assumed). */
const BRAND_ACCENT = "#2E8B8B";

const FULL_PROFILE: {
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  logo: string | null;
  colours: { accent: string } | null;
  contact: string | null;
  showOnInvitations: boolean;
} = {
  displayName: "Meridian Labs",
  displayNameAr: "ميريديان لابز",
  organizationName: "Meridian Labs Ltd",
  organizationNameAr: "شركة ميريديان لابز",
  logo: null,
  colours: { accent: BRAND_ACCENT },
  contact: null,
  showOnInvitations: true,
};

function publicProfile(over: Partial<typeof FULL_PROFILE> = {}): PublicOrganizerProfile {
  const p = { ...FULL_PROFILE, ...over };
  return {
    displayName: p.displayName,
    displayNameAr: p.displayNameAr,
    organizationName: p.organizationName,
    organizationNameAr: p.organizationNameAr,
    colours: p.colours,
    logo: p.logo,
    hasLogo: p.logo !== null,
    showOnInvitations: p.showOnInvitations,
  };
}

describe("019 event identity overrides: migration (SQLite fresh install)", () => {
  it("fresh install records 019 with the exact columns and zero rows", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("019");
    const db = await getDb();
    expect(await getTableColumns(db, "event_identity_overrides")).toEqual([
      "event_id",
      "show_on_invitations",
      "display_name",
      "display_name_ar",
      "mark_mode",
      "created_at",
      "updated_at",
    ]);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM event_identity_overrides`).get(),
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
    expect(second.alreadyApplied).toContain("019");
  });
});

describe("019: upgrade from a pre-019 database", () => {
  it("applies 019 alone, leaves every event read byte-identical, zero override rows", async () => {
    const dir = tempMigrationsDir(PRE_019_FILES);
    const file = tempFile("upgrade");
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(first.applied).toContain("018");
    expect(first.applied).not.toContain("019");

    await ensureVenues();
    const demo = await ensureDemoSeeded();
    expect(demo).not.toBeNull();
    const { account: accountA } = await createAccount(uniq("o5-a"), PASSWORD);
    const claimedA = await createEvent({ name: "Claimed Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(claimedA.id, accountA.id)).toEqual({ outcome: "claimed" });
    const { event: unclaimed } = await createEventWithHostSecret({
      name: "Secret Dinner",
      date: "2027-05-12T19:00:00",
      venueId: "grand-hall",
    });
    await upsertOrganizerProfile(accountA.id, FULL_PROFILE);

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
    const beforeProfile = await getOrganizerProfile(accountA.id);
    await closeDb();

    // 019 lands alone.
    await switchDb(file);
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "019-event-identity-overrides.sql"),
      path.join(dir, "019-event-identity-overrides.sql"),
    );
    const report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["019"]);

    expect(await snapshotEvents()).toEqual(beforeEvents);
    expect(await getOrganizerProfile(accountA.id)).toEqual(beforeProfile);
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM event_identity_overrides`).get(),
      )?.n,
    ).toBe(0);
    expect((await getEvent(DEMO_EVENT_ID))?.ownerAccountId).toBeNull();
  });
});

describe("019: Postgres (pg-mem)", () => {
  it("fresh install records 019 with the exact columns", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '019'`).get(),
    );
    expect(recorded?.n).toBe(1);
    const cols = rows<{ column_name: string }>(
      await db
        .prepare(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'event_identity_overrides' ORDER BY ordinal_position`,
        )
        .all(),
    ).map((r) => r.column_name);
    expect(cols).toEqual([
      "event_id",
      "show_on_invitations",
      "display_name",
      "display_name_ar",
      "mark_mode",
      "created_at",
      "updated_at",
    ]);
  });

  it("upsert + read of the overrides work on the pg path", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    await ensureDemoSeeded();
    const { account } = await createAccount(uniq("o5-pg"), PASSWORD);
    const event = await createEvent({ name: "Pg Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const { overrides, cleared } = await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: false,
      displayName: "Pg Nights",
      displayNameAr: null,
      markMode: "monogram",
    });
    expect(cleared).toBe(false);
    expect(overrides).toEqual({
      showOnInvitations: false,
      displayName: "Pg Nights",
      displayNameAr: null,
      markMode: "monogram",
    });
    expect(await getEventIdentityOverrides(event.id)).toEqual(overrides);
  });
});

describe("effective identity resolver: precedence", () => {
  const OVERRIDE_NONE: EventIdentityOverride = {
    showOnInvitations: null,
    displayName: null,
    displayNameAr: null,
    markMode: null,
  };

  it("the brand accent passes the gate (proved, not assumed)", () => {
    expect(accentPassesContrast(BRAND_ACCENT)).toBe(true);
  });

  it("no profile → null", () => {
    expect(resolveEffectiveIdentity(null, null)).toBeNull();
    expect(resolveEffectiveIdentity(null, OVERRIDE_NONE)).toBeNull();
  });

  it("profile switch OFF → null; per-event hide → null; per-event show revives a hidden profile", () => {
    expect(resolveEffectiveIdentity(publicProfile({ showOnInvitations: false }), null)).toBeNull();
    expect(
      resolveEffectiveIdentity(publicProfile(), { ...OVERRIDE_NONE, showOnInvitations: false }),
    ).toBeNull();
    const revived = resolveEffectiveIdentity(publicProfile({ showOnInvitations: false }), {
      ...OVERRIDE_NONE,
      showOnInvitations: true,
    });
    expect(revived?.showLine).toBe(true);
    expect(revived?.accent).toBe(BRAND_ACCENT);
  });

  it("no name anywhere → null (a 'Hosted by' with no name is worse than no line)", () => {
    expect(
      resolveEffectiveIdentity(
        publicProfile({
          displayName: null,
          displayNameAr: null,
          organizationName: null,
          organizationNameAr: null,
        }),
        null,
      ),
    ).toBeNull();
  });

  it("names: the profile pair answers when there is no override; the organization is the fallback", () => {
    const eff = resolveEffectiveIdentity(publicProfile(), null);
    expect(eff?.displayName).toBe("Meridian Labs");
    expect(eff?.displayNameAr).toBe("ميريديان لابز");
    expect(eff?.organizationName).toBe("Meridian Labs Ltd");
    expect(eff?.accent).toBe(BRAND_ACCENT);
    expect(eff?.mark).toBe("monogram");
    expect(eff?.hasLogo).toBe(false);
    // The display name wins per language; the organization answers
    // only when the display name is missing in both scripts.
    const orgOnly = resolveEffectiveIdentity(
      publicProfile({ displayName: null, displayNameAr: null }),
      null,
    );
    expect(resolveDisplayName(orgOnly!, "en").value).toBe("Meridian Labs Ltd");
    expect(resolveDisplayName(orgOnly!, "ar").value).toBe("شركة ميريديان لابز");
  });

  it("name override: the pair wins WHOLE — the profile's other script never mixes in", () => {
    // Custom English name only: Arabic guests see the English name
    // AS TYPED (fallback: true), never the profile's Arabic name.
    const eff = resolveEffectiveIdentity(publicProfile(), {
      ...OVERRIDE_NONE,
      displayName: "Acme Nights",
    });
    expect(eff?.displayName).toBe("Acme Nights");
    expect(eff?.displayNameAr).toBeNull();
    expect(resolveDisplayName(eff!, "ar")).toEqual({ value: "Acme Nights", fallback: true });
    expect(resolveDisplayName(eff!, "en")).toEqual({ value: "Acme Nights", fallback: false });
    // Both scripts overridden: the profile pair is fully replaced.
    const both = resolveEffectiveIdentity(publicProfile(), {
      ...OVERRIDE_NONE,
      displayName: "Acme Nights",
      displayNameAr: "ليالي أكمي",
    });
    expect(resolveDisplayName(both!, "en")).toEqual({ value: "Acme Nights", fallback: false });
    expect(resolveDisplayName(both!, "ar")).toEqual({ value: "ليالي أكمي", fallback: false });
    // The organization does NOT answer for an overridden name: a
    // custom name is the event's name, full stop.
    expect(both?.organizationName).toBeNull();
  });

  it("mark: default is logo when one exists else monogram; monogram only; none hides", () => {
    expect(resolveEffectiveIdentity(publicProfile(), null)?.mark).toBe("monogram");
    expect(
      resolveEffectiveIdentity(publicProfile({ logo: "data:image/png;base64,AAAA" }), null)?.mark,
    ).toBe("logo");
    expect(
      resolveEffectiveIdentity(publicProfile({ logo: "data:image/png;base64,AAAA" }), {
        ...OVERRIDE_NONE,
        markMode: "monogram",
      })?.mark,
    ).toBe("monogram");
    expect(
      resolveEffectiveIdentity(publicProfile(), { ...OVERRIDE_NONE, markMode: "none" })?.mark,
    ).toBe("none");
    // 'monogram' with no name cannot happen (no-name returns null)
    // — the degradation is proved by the logo case above instead.
  });

  it("accent: the profile accent rides through; no colours → null (gold)", () => {
    expect(resolveEffectiveIdentity(publicProfile(), null)?.accent).toBe(BRAND_ACCENT);
    expect(resolveEffectiveIdentity(publicProfile({ colours: null }), null)?.accent).toBeNull();
  });
});

describe("effectiveTheme: accent precedence", () => {
  it("no accent → unchanged (gold stays gold)", async () => {
    await freshDb("theme-no-accent");
    const venue = await getVenue("grand-hall");
    expect(venue).not.toBeNull();
    expect(effectiveTheme({ themeOverride: null }, venue)).toEqual(venue!.theme);
  });

  it("accent replaces gold + goldDeep when there is no theme override", async () => {
    await freshDb("theme-accent");
    const venue = await getVenue("grand-hall");
    expect(venue).not.toBeNull();
    const themed = effectiveTheme({ themeOverride: null }, venue, false, BRAND_ACCENT);
    expect(themed.gold).toBe(BRAND_ACCENT);
    expect(themed.goldDeep).toBe(BRAND_ACCENT);
    // Everything else is the venue theme, untouched.
    expect(themed.bg).toBe(venue!.theme.bg);
    expect(themed.burgundy).toBe(venue!.theme.burgundy);
  });

  it("a theme override wins outright over the accent", async () => {
    await freshDb("theme-override-wins");
    const venue = await getVenue("grand-hall");
    expect(venue).not.toBeNull();
    const overrideTheme: VenueTheme = {
      ...venue!.theme,
      gold: "#D4AF37",
      goldDeep: "#C09A2E",
    };
    const themed = effectiveTheme({ themeOverride: overrideTheme }, venue, false, BRAND_ACCENT);
    expect(themed.gold).toBe("#D4AF37");
    expect(themed.goldDeep).toBe("#C09A2E");
  });

  it("no venue, no override: the accent replaces gold on the product default", () => {
    const themed = effectiveTheme({ themeOverride: null }, null, false, BRAND_ACCENT);
    expect(themed.bg).toBe(DEFAULT_EVENT_THEME.bg);
    expect(themed.gold).toBe(BRAND_ACCENT);
  });

  it("dark mode lightens the accent the same way it lightens gold", async () => {
    await freshDb("theme-dark");
    const venue = await getVenue("grand-hall");
    expect(venue).not.toBeNull();
    const themed = effectiveTheme({ themeOverride: null }, venue, true, BRAND_ACCENT);
    expect(themed.gold).toBe(mixHex(BRAND_ACCENT, "#FFFFFF", 0.12));
  });
});

describe("overrides lib: round-trip, replace, clear, validation", () => {
  it("round-trips every field; a second PUT replaces and clears them", async () => {
    await freshDb("lib-roundtrip");
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-r"), PASSWORD);
    const event = await createEvent({ name: "Lib Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const first = await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: false,
      displayName: "Acme Nights",
      displayNameAr: "ليالي أكمي",
      markMode: "monogram",
    });
    expect(first.cleared).toBe(false);
    expect(first.overrides).toEqual({
      showOnInvitations: false,
      displayName: "Acme Nights",
      displayNameAr: "ليالي أكمي",
      markMode: "monogram",
    });
    expect(await getEventIdentityOverrides(event.id)).toEqual(first.overrides);

    // A PUT replaces the whole override: omitted fields read as NULL.
    const second = await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: null,
      displayName: "New Name",
      displayNameAr: null,
      markMode: null,
    });
    expect(second.cleared).toBe(false);
    expect(second.overrides).toEqual({
      showOnInvitations: null,
      displayName: "New Name",
      displayNameAr: null,
      markMode: null,
    });
  });

  it("an all-NULL PUT deletes the row — 'no row' always means 'no overrides'", async () => {
    await freshDb("lib-clear");
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-c"), PASSWORD);
    const event = await createEvent({ name: "Clear Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: false,
      displayName: "Acme Nights",
      displayNameAr: null,
      markMode: "none",
    });
    expect(await getEventIdentityOverrides(event.id)).not.toBeNull();
    const cleared = await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: null,
      displayName: null,
      displayNameAr: null,
      markMode: null,
    });
    expect(cleared).toEqual({ overrides: null, cleared: true });
    expect(await getEventIdentityOverrides(event.id)).toBeNull();
    // Clearing again is a no-op, not an error.
    const again = await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: null,
      displayName: null,
      displayNameAr: null,
      markMode: null,
    });
    expect(again).toEqual({ overrides: null, cleared: true });
  });

  it("rejects wrong-script / too-long names and a bad mark mode", async () => {
    expect(
      eventIdentityOverrideInputSchema.safeParse({ displayName: "ليالي أكمي" }).success,
    ).toBe(false);
    expect(
      eventIdentityOverrideInputSchema.safeParse({ displayNameAr: "Acme Nights" }).success,
    ).toBe(false);
    expect(
      eventIdentityOverrideInputSchema.safeParse({ displayName: "x".repeat(121) }).success,
    ).toBe(false);
    expect(
      eventIdentityOverrideInputSchema.safeParse({ markMode: "logo" }).success,
    ).toBe(false);
    // At the limits, all pass — and empty strings normalise to NULL.
    const ok = eventIdentityOverrideInputSchema.safeParse({
      displayName: "Acme Nights",
      displayNameAr: "ليالي أكمي",
      markMode: "monogram",
      showOnInvitations: false,
    });
    expect(ok.success).toBe(true);
    const empty = eventIdentityOverrideInputSchema.safeParse({
      displayName: "",
      displayNameAr: "",
    });
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.data.displayName).toBeNull();
      expect(empty.data.displayNameAr).toBeNull();
    }
  });
});

describe("D7: an override affects ONE event only", () => {
  it("a profile change reaches the events without overrides, never the overridden fields", async () => {
    await freshDb("d7");
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-d7"), PASSWORD);
    const eventA = await createEvent({ name: "Dinner A", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const eventB = await createEvent({ name: "Dinner B", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const eventC = await createEvent({ name: "Dinner C", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(eventA.id, account.id)).toEqual({ outcome: "claimed" });
    expect(await claimEvent(eventB.id, account.id)).toEqual({ outcome: "claimed" });
    expect(await claimEvent(eventC.id, account.id)).toEqual({ outcome: "claimed" });
    await upsertOrganizerProfile(account.id, FULL_PROFILE);
    // A overrides only its NAME; B has no overrides at all; C
    // overrides only its SHOW switch (on).
    await upsertEventIdentityOverrides(eventA.id, {
      showOnInvitations: null,
      displayName: "Acme Nights",
      displayNameAr: null,
      markMode: null,
    });
    await upsertEventIdentityOverrides(eventC.id, {
      showOnInvitations: true,
      displayName: null,
      displayNameAr: null,
      markMode: null,
    });

    // Before any profile change: A shows its custom name, B and C
    // the profile's.
    expect((await resolveEffectiveIdentityForEvent(eventA.id))?.displayName).toBe("Acme Nights");
    expect((await resolveEffectiveIdentityForEvent(eventB.id))?.displayName).toBe("Meridian Labs");
    expect((await resolveEffectiveIdentityForEvent(eventC.id))?.displayName).toBe("Meridian Labs");

    // Profile change 1 — a new name. A keeps its custom name; B
    // and C follow live.
    await upsertOrganizerProfile(account.id, {
      ...FULL_PROFILE,
      displayName: "Meridian Events",
      displayNameAr: "فعاليات ميريديان",
    });
    expect((await resolveEffectiveIdentityForEvent(eventA.id))?.displayName).toBe("Acme Nights");
    expect((await resolveEffectiveIdentityForEvent(eventB.id))?.displayName).toBe("Meridian Events");
    expect((await resolveEffectiveIdentityForEvent(eventC.id))?.displayName).toBe("Meridian Events");

    // Profile change 2 — the switch goes OFF. A and B follow it
    // (neither overrode the switch); C keeps showing, because its
    // show override is explicit — and it shows the NEW profile
    // name, because it never overrode the name.
    await upsertOrganizerProfile(account.id, {
      ...FULL_PROFILE,
      displayName: "Meridian Events",
      displayNameAr: "فعاليات ميريديان",
      showOnInvitations: false,
    });
    expect(await resolveEffectiveIdentityForEvent(eventA.id)).toBeNull();
    expect(await resolveEffectiveIdentityForEvent(eventB.id)).toBeNull();
    const afterC = await resolveEffectiveIdentityForEvent(eventC.id);
    expect(afterC?.showLine).toBe(true);
    expect(afterC?.displayName).toBe("Meridian Events");
    // The accent is profile-level (no per-event accent override):
    // C follows the profile accent live.
    expect(afterC?.accent).toBe(BRAND_ACCENT);
  });

  it("a second event without overrides still follows the profile live", async () => {
    await freshDb("d7-live");
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-d7b"), PASSWORD);
    const eventA = await createEvent({ name: "Dinner A", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const eventB = await createEvent({ name: "Dinner B", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(eventA.id, account.id)).toEqual({ outcome: "claimed" });
    expect(await claimEvent(eventB.id, account.id)).toEqual({ outcome: "claimed" });
    await upsertOrganizerProfile(account.id, FULL_PROFILE);
    await upsertEventIdentityOverrides(eventA.id, {
      showOnInvitations: false,
      displayName: null,
      displayNameAr: null,
      markMode: null,
    });
    expect(await resolveEffectiveIdentityForEvent(eventA.id)).toBeNull();
    expect((await resolveEffectiveIdentityForEvent(eventB.id))?.displayName).toBe("Meridian Labs");
  });
});

describe("invite payload carries the effective identity", () => {
  async function claimedEventWithGuest(name: string): Promise<{
    eventId: string;
    token: string;
    accountId: string;
  }> {
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-p"), PASSWORD);
    const event = await createEvent({ name, date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    return { eventId: event.id, token: guest.token as string, accountId: account.id };
  }

  it("claimed + profile → the line; override hide → null; profile edit propagates live", async () => {
    await freshDb("payload-live");
    const { eventId, token, accountId } = await claimedEventWithGuest("Payload Dinner");
    await upsertOrganizerProfile(accountId, FULL_PROFILE);

    const first = await loadInvitePayload(token);
    expect(first.kind).toBe("ok");
    if (first.kind !== "ok") return;
    expect(first.payload.organizer?.displayName).toBe("Meridian Labs");
    expect(first.payload.organizer?.accent).toBe(BRAND_ACCENT);
    expect(first.payload.organizer?.showLine).toBe(true);

    // The per-event hide removes the line from the live link.
    await upsertEventIdentityOverrides(eventId, {
      showOnInvitations: false,
      displayName: null,
      displayNameAr: null,
      markMode: null,
    });
    const hidden = await loadInvitePayload(token);
    expect(hidden.kind).toBe("ok");
    if (hidden.kind !== "ok") return;
    expect(hidden.payload.organizer).toBeNull();

    // Clearing the override brings the line back — and a profile
    // edit afterwards propagates WITHOUT re-sending the link.
    await upsertEventIdentityOverrides(eventId, {
      showOnInvitations: null,
      displayName: null,
      displayNameAr: null,
      markMode: null,
    });
    await upsertOrganizerProfile(accountId, {
      ...FULL_PROFILE,
      displayName: "Meridian Events",
      displayNameAr: "فعاليات ميريديان",
    });
    const edited = await loadInvitePayload(token);
    expect(edited.kind).toBe("ok");
    if (edited.kind !== "ok") return;
    expect(edited.payload.organizer?.displayName).toBe("Meridian Events");
    // The guest-safe shape never carries contact or defaults —
    // and this profile has no logo, so no logo bytes either (the
    // logo case is proved in the amendment describe below).
    const orgJson = JSON.stringify(edited.payload.organizer);
    expect(orgJson).not.toContain("contact");
    expect(orgJson).not.toContain("default");
    expect(orgJson).not.toContain("data:image");
  });

  it("demo → null; unclaimed → null; claimed without a profile → null", async () => {
    await freshDb("payload-nulls");
    await ensureVenues();
    const demo = await ensureDemoSeeded();
    expect(demo).not.toBeNull();
    const [demoGuest] = await saveGuests(DEMO_EVENT_ID, [{ name: "Demo Guest", partySize: 1 }]);
    const demoPayload = await loadInvitePayload(demoGuest.token as string);
    expect(demoPayload.kind).toBe("ok");
    if (demoPayload.kind === "ok") expect(demoPayload.payload.organizer).toBeNull();

    const { event: unclaimed } = await createEventWithHostSecret({
      name: "Secret Dinner",
      date: "2027-05-12T19:00:00",
      venueId: "grand-hall",
    });
    const [secretGuest] = await saveGuests(unclaimed.id, [{ name: "Secret Guest", partySize: 1 }]);
    const secretPayload = await loadInvitePayload(secretGuest.token as string);
    expect(secretPayload.kind).toBe("ok");
    if (secretPayload.kind === "ok") expect(secretPayload.payload.organizer).toBeNull();

    const { account } = await createAccount(uniq("o5-pn"), PASSWORD);
    const claimed = await createEvent({ name: "No Profile Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(claimed.id, account.id)).toEqual({ outcome: "claimed" });
    const [claimedGuest] = await saveGuests(claimed.id, [{ name: "Claimed Guest", partySize: 1 }]);
    const claimedPayload = await loadInvitePayload(claimedGuest.token as string);
    expect(claimedPayload.kind).toBe("ok");
    if (claimedPayload.kind === "ok") expect(claimedPayload.payload.organizer).toBeNull();
  });
});

describe("identity API route: overrides", () => {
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
      hostSecret?: string;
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
    const withSecret =
      opts.hostSecret !== undefined
        ? `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(opts.hostSecret)}`
        : url;
    return new NextRequest(new URL(withSecret), {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  }

  async function makeSession(email: string): Promise<{ id: string; session: SessionCreds }> {
    const { account } = await createAccount(email, PASSWORD);
    const { token, csrfToken } = await createSession(account.id, "O5 device");
    return { id: account.id, session: { token, csrf: csrfToken } };
  }

  function identityUrl(eventId: string): string {
    return `http://localhost/api/events/${encodeURIComponent(eventId)}/identity`;
  }

  function routeParams(eventId: string): { params: Promise<{ id: string }> } {
    return { params: Promise.resolve({ id: eventId }) };
  }

  async function makeClaimed(email: string, name: string): Promise<{
    eventId: string;
    owner: { id: string; session: SessionCreds };
  }> {
    const owner = await makeSession(email);
    await ensureVenues();
    const event = await createEvent({ name, date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    expect(await claimEvent(event.id, owner.id)).toEqual({ outcome: "claimed" });
    return { eventId: event.id, owner };
  }

  it("GET round-trips the override + effective identity; PUT replaces; all-NULL PUT clears", async () => {
    await freshDb("route-roundtrip");
    const { eventId, owner } = await makeClaimed(uniq("o5-r"), "Route Dinner");
    await upsertOrganizerProfile(owner.id, FULL_PROFILE);

    const before = await getIdentityRoute(req("GET", identityUrl(eventId), { session: owner.session }), routeParams(eventId));
    expect(before.status).toBe(200);
    const beforeData = (await before.json()) as Record<string, unknown>;
    expect(beforeData).toMatchObject({ isDemo: false, claimed: true, overrides: null });
    expect((beforeData.effective as Record<string, unknown>).displayName).toBe("Meridian Labs");

    const put = await putIdentityRoute(
      req("PUT", identityUrl(eventId), {
        body: {
          showOnInvitations: false,
          displayName: "Acme Nights",
          displayNameAr: "ليالي أكمي",
          markMode: "monogram",
        },
        session: owner.session,
      }),
      routeParams(eventId),
    );
    expect(put.status).toBe(200);
    const putData = (await put.json()) as Record<string, unknown>;
    expect(putData.overrides).toEqual({
      showOnInvitations: false,
      displayName: "Acme Nights",
      displayNameAr: "ليالي أكمي",
      markMode: "monogram",
    });
    // The hide wins: the effective identity is null.
    expect(putData.effective).toBeNull();

    const after = await getIdentityRoute(req("GET", identityUrl(eventId), { session: owner.session }), routeParams(eventId));
    const afterData = (await after.json()) as Record<string, unknown>;
    expect(afterData.overrides).toEqual(putData.overrides);
    expect(afterData.effective).toBeNull();

    const cleared = await putIdentityRoute(
      req("PUT", identityUrl(eventId), {
        body: {
          showOnInvitations: null,
          displayName: null,
          displayNameAr: null,
          markMode: null,
        },
        session: owner.session,
      }),
      routeParams(eventId),
    );
    expect(cleared.status).toBe(200);
    const clearedData = (await cleared.json()) as Record<string, unknown>;
    expect(clearedData.overrides).toBeNull();
    expect((clearedData.effective as Record<string, unknown>).displayName).toBe("Meridian Labs");
  });

  it("GET on the demo answers isDemo with everything else null — anonymous, no secret", async () => {
    await freshDb("route-demo");
    await ensureVenues();
    await ensureDemoSeeded();
    const res = await getIdentityRoute(req("GET", identityUrl(DEMO_EVENT_ID)), routeParams(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      isDemo: true,
      claimed: false,
      profile: null,
      overrides: null,
      effective: null,
    });
  });

  it("GET on an unclaimed event answers claimed:false to its secret-link host; PUT refuses 403", async () => {
    await freshDb("route-unclaimed");
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Secret Dinner",
      date: "2027-05-12T19:00:00",
      venueId: "grand-hall",
    });
    const got = await getIdentityRoute(
      req("GET", identityUrl(event.id), { hostSecret }),
      routeParams(event.id),
    );
    expect(got.status).toBe(200);
    expect(await got.json()).toEqual({
      isDemo: false,
      claimed: false,
      profile: null,
      overrides: null,
      effective: null,
    });
    const put = await putIdentityRoute(
      req("PUT", identityUrl(event.id), {
        body: { showOnInvitations: false },
        hostSecret,
      }),
      routeParams(event.id),
    );
    expect(put.status).toBe(403);
  });

  it("PUT on the demo refuses 403", async () => {
    await freshDb("route-demo-put");
    await ensureVenues();
    await ensureDemoSeeded();
    const put = await putIdentityRoute(
      req("PUT", identityUrl(DEMO_EVENT_ID), { body: { showOnInvitations: false } }),
      routeParams(DEMO_EVENT_ID),
    );
    expect(put.status).toBe(403);
  });

  it("anonymous GET on a claimed event is 403; a wrong-script name is 400 and stores nothing", async () => {
    await freshDb("route-403-400");
    const { eventId, owner } = await makeClaimed(uniq("o5-f"), "Forbidden Dinner");
    await upsertOrganizerProfile(owner.id, FULL_PROFILE);
    const anon = await getIdentityRoute(req("GET", identityUrl(eventId)), routeParams(eventId));
    expect(anon.status).toBe(403);
    const badName = await putIdentityRoute(
      req("PUT", identityUrl(eventId), {
        body: { displayName: "ليالي أكمي" },
        session: owner.session,
      }),
      routeParams(eventId),
    );
    expect(badName.status).toBe(400);
    expect(((await badName.json()) as Record<string, unknown>).code).toBe("VALIDATION_FAILED");
    expect(await getEventIdentityOverrides(eventId)).toBeNull();
  });

  it("tenant isolation: B cannot read or write A's event", async () => {
    await freshDb("route-iso");
    const { eventId, owner } = await makeClaimed(uniq("o5-ia"), "Isolation Dinner");
    await upsertOrganizerProfile(owner.id, FULL_PROFILE);
    const b = await makeSession(uniq("o5-ib"));
    const getB = await getIdentityRoute(req("GET", identityUrl(eventId), { session: b.session }), routeParams(eventId));
    expect(getB.status).toBe(403);
    const putB = await putIdentityRoute(
      req("PUT", identityUrl(eventId), {
        body: { showOnInvitations: false },
        session: b.session,
      }),
      routeParams(eventId),
    );
    expect(putB.status).toBe(403);
    expect(await getEventIdentityOverrides(eventId)).toBeNull();
  });
});

describe("O5 copy: the effective host line reads pure in both languages", () => {
  const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
  const LATIN = /[A-Za-z]/;

  it("the new identity* keys exist in both dictionaries", () => {
    const enKeys = Object.keys(dicts.en).filter((k) => k.startsWith("identity"));
    const arKeys = Object.keys(dicts.ar).filter((k) => k.startsWith("identity"));
    expect(enKeys.length).toBeGreaterThan(0);
    expect(arKeys.sort()).toEqual(enKeys.sort());
  });

  it("the composed host line is pure English in EN and pure Arabic in AR (names are host data)", () => {
    const eff: EffectiveOrganizerIdentity = {
      displayName: "Meridian Labs",
      displayNameAr: "ميريديان لابز",
      organizationName: null,
      organizationNameAr: null,
      showLine: true,
      accent: null,
      mark: "monogram",
      hasLogo: false,
      // A monogram mark carries no bytes.
      logo: null,
    };
    const enLine = `${dicts.en.profileHostedBy} ${resolveDisplayName(eff, "en").value}`;
    const arLine = `${dicts.ar.profileHostedBy} ${resolveDisplayName(eff, "ar").value}`;
    expect(enLine).toBe("Hosted by Meridian Labs");
    expect(arLine).toBe("باستضافة ميريديان لابز");
    expect(enLine).not.toMatch(ARABIC);
    // The Arabic line's words are Arabic; the name is host-typed
    // data shown as typed, isolated in <bdi> at render.
    expect(arLine.replace("ميريديان لابز", "")).not.toMatch(LATIN);
    // Fallback as typed: an Arabic guest sees the English name,
    // and the line still carries no translated words.
    const fallback = resolveDisplayName({ ...eff, displayNameAr: null }, "ar");
    expect(fallback).toEqual({ value: "Meridian Labs", fallback: true });
  });
});

describe("backup: an identity override survives dump + restore", () => {
  it("round-trips the override row into a fresh database (migration 019 is in BACKUP_TABLES)", async () => {
    const mainFile = await freshDb("backup");
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-backup"), PASSWORD);
    const event = await createEvent({
      name: "Backup Identity",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    await claimEvent(event.id, account.id);
    await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: false,
      displayName: "Apex Events",
      displayNameAr: "أبيكس إيفنتس",
      markMode: "monogram",
    });
    const file = await dumpDatabase();
    expect(file.counts.event_identity_overrides).toBe(1);
    expect(file.tables.event_identity_overrides).toHaveLength(1);

    // Restore into a FRESH scratch database (backup-wave5 pattern).
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-o5-backup-"));
    const backupPath = path.join(tmp, "backup.json");
    writeBackup(file, backupPath);
    const read = readBackup(backupPath);
    const scratch = path.join(tmp, "scratch.db");
    await switchDb(scratch);
    const report = await restoreDatabase(read);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);

    // The restored database really holds the override — and the
    // event it hangs off, so the resolver still sees it.
    const restored = await getEventIdentityOverrides(event.id);
    expect(restored).toMatchObject({
      showOnInvitations: false,
      displayName: "Apex Events",
      displayNameAr: "أبيكس إيفنتس",
      markMode: "monogram",
    });
    expect((await dumpDatabase()).checksum).toBe(file.checksum);
    await switchDb(mainFile);
  });
});

describe("O5 amendment (decision (b)): the mark renders SMALL on guest surfaces", () => {
  /** A real 256x256 PNG data URL: the server-side logo gate (Step 4) refuses
   *  a 1x1 logo as too small, so payload fixtures must carry a valid logo. */
  const VALID_LOGO =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAAADIElEQVR4nO3UIQEAIBDAwG9Db9qQCmIgduL81ObsdYGm+R0A/GMAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEGYAEPYAQ9omgP8O/XQAAAAASUVORK5CYII=";

  const NO_OVERRIDE: EventIdentityOverride = {
    showOnInvitations: null,
    displayName: null,
    displayNameAr: null,
    markMode: null,
  };

  /** Effective identities, resolved honestly through the resolver — never hand-built. */
  const logoIdentity = () =>
    resolveEffectiveIdentity(publicProfile({ logo: VALID_LOGO }), null)!;
  const monogramIdentity = () =>
    resolveEffectiveIdentity(publicProfile(), null)!;
  const noneIdentity = () =>
    resolveEffectiveIdentity(publicProfile({ logo: VALID_LOGO }), {
      ...NO_OVERRIDE,
      markMode: "none",
    })!;

  function renderInvite(
    organizer: EffectiveOrganizerIdentity | null,
    lang: "en" | "ar" = "en",
  ): string {
    const event = {
      name: "Meridian Annual Dinner",
      date: "2027-03-12T19:00:00",
      inviteText: null,
    } as unknown as Event;
    const guest = { name: "Sara Ahmed", mode: "invited" } as unknown as Guest;
    return renderToStaticMarkup(
      createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: dicts[lang],
        children: createElement(InviteScreen, {
          event,
          venue: null,
          guest,
          seatsSummary: "",
          theme: DEFAULT_EVENT_THEME,
          busy: false,
          declineArmed: false,
          notice: null,
          onCancelDecline: () => {},
          onChooseSeat: () => {},
          onDecline: () => {},
          onDismissNotice: () => {},
          hasSeating: true,
          organizer,
        }),
      }),
    );
  }

  function renderCard(
    organizer: EffectiveOrganizerIdentity | null,
    lang: "en" | "ar" = "en",
  ): string {
    const event = {
      name: "Meridian Annual Dinner",
      date: "2027-03-12T19:00:00",
      mealOptions: [],
      mealOptionsAr: [],
      doorMode: "qr",
    } as unknown as Event;
    const guest = {
      name: "Omar Khalil",
      meal: null,
      partySize: 1,
      accessRequest: null,
      isVip: false,
      entryCode: "MA-3VM8-8J",
    } as unknown as Guest;
    return renderToStaticMarkup(
      createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: dicts[lang],
        children: createElement(EntryCard, {
          guest,
          event,
          venue: null,
          theme: DEFAULT_EVENT_THEME,
          seatsSummary: "T-01 · Seat 1",
          qrUrl: "data:image/png;base64,iVBORw0KGgo=",
          token: "test-token",
          tableLabel: "T-01",
          seatLabel: "Seat 1",
          hasSeating: true,
          organizer,
        }),
      }),
    );
  }

  /** The mark element's own tag, so size/colour assertions cannot match the seal or the card. */
  function markTag(html: string, kind: "logo" | "monogram"): string {
    const m = html.match(new RegExp(`<(?:img|span)[^>]*data-mark-kind="${kind}"[^>]*>`));
    return m ? m[0] : "";
  }

  it("resolver: the logo bytes ride ONLY when the mark IS the logo", () => {
    const logo = logoIdentity();
    expect(logo.mark).toBe("logo");
    expect(logo.logo).toBe(VALID_LOGO);
    const mono = monogramIdentity();
    expect(mono.mark).toBe("monogram");
    expect(mono.logo).toBeNull();
    const none = noneIdentity();
    expect(none.mark).toBe("none");
    expect(none.logo).toBeNull();
    // The host LINE still resolves under mark "none" — "none"
    // hides the mark, not the line (hiding the line is the show
    // switch / per-event hide, proved by the render tests below).
    expect(none.showLine).toBe(true);
  });

  it("resolver: a per-event monogram override keeps the logo bytes off the guest surface", () => {
    const eff = resolveEffectiveIdentity(publicProfile({ logo: VALID_LOGO }), {
      ...NO_OVERRIDE,
      markMode: "monogram",
    })!;
    expect(eff.mark).toBe("monogram");
    expect(eff.logo).toBeNull();
  });

  it("resolver: hasLogo with no bytes degrades to the monogram, never a logo with nothing to render", () => {
    const eff = resolveEffectiveIdentity(
      { ...publicProfile(), hasLogo: true, logo: null },
      null,
    )!;
    expect(eff.mark).toBe("monogram");
    expect(eff.logo).toBeNull();
  });

  it("payload: a logo profile reaches the guest; a monogram override strips the bytes", async () => {
    await freshDb("payload-logo");
    await ensureVenues();
    const { account } = await createAccount(uniq("o5-amend"), PASSWORD);
    const event = await createEvent({
      name: "Logo Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    await upsertOrganizerProfile(account.id, { ...FULL_PROFILE, logo: VALID_LOGO });

    const first = await loadInvitePayload(guest.token as string);
    expect(first.kind).toBe("ok");
    if (first.kind !== "ok") return;
    expect(first.payload.organizer?.mark).toBe("logo");
    expect(first.payload.organizer?.logo).toBe(VALID_LOGO);

    await upsertEventIdentityOverrides(event.id, {
      showOnInvitations: null,
      displayName: null,
      displayNameAr: null,
      markMode: "monogram",
    });
    const overridden = await loadInvitePayload(guest.token as string);
    expect(overridden.kind).toBe("ok");
    if (overridden.kind !== "ok") return;
    expect(overridden.payload.organizer?.mark).toBe("monogram");
    expect(overridden.payload.organizer?.logo).toBeNull();
  });

  it("invitation: the logo renders SMALL beside the host line (seal removed 2026-12-13)", () => {
    const html = renderInvite(logoIdentity());
    expect(html).toContain("Hosted by");
    expect(html).toContain("Meridian Labs");
    expect(html).toContain(`src="${VALID_LOGO}"`);
    const tag = markTag(html, "logo");
    expect(tag).not.toBe("");
    // Small: h-5 w-5 (20 px). Never seal scale (the seal is h-20
    // w-20, and it is still on the page, bigger, first).
    expect(tag).toContain("h-5 w-5");
    expect(tag).not.toContain("h-20");
    expect(html).not.toContain("night-seal");
    expect(html).not.toContain('data-mark-kind="monogram"');
  });

  it("invitation: the monogram fallback renders SMALL in the accent, no image", () => {
    const html = renderInvite(monogramIdentity());
    expect(html).toContain("Hosted by");
    expect(html).toContain("Meridian Labs");
    expect(html).not.toContain(VALID_LOGO);
    expect(html).not.toContain('data-mark-kind="logo"');
    const tag = markTag(html, "monogram");
    expect(tag).not.toBe("");
    expect(tag).toContain("h-5 w-5");
    expect(tag).not.toContain("h-20");
    expect(tag).toContain(DEFAULT_EVENT_THEME.gold);
    // The letter itself, in the mark span.
    expect(html).toMatch(/data-mark-kind="monogram"[^>]*>M</);
  });

  it("invitation (AR): the monogram is the Arabic letter, the line stays Arabic-only", () => {
    const html = renderInvite(monogramIdentity(), "ar");
    expect(html).toContain("باستضافة");
    expect(html).toContain("ميريديان لابز");
    expect(html).not.toContain("Hosted by");
    expect(html).toMatch(/data-mark-kind="monogram"[^>]*>م</);
  });

  it("invitation: mark 'none' hides the mark but keeps the host line", () => {
    const html = renderInvite(noneIdentity());
    expect(html).toContain("Hosted by");
    expect(html).toContain("Meridian Labs");
    expect(html).not.toContain("data-mark-kind=");
  });

  it("invitation: organizer null (the demo's payload) renders no line and no mark", () => {
    const html = renderInvite(null);
    expect(html).not.toContain("Hosted by");
    expect(html).not.toContain("باستضافة");
    expect(html).not.toContain("data-mark-kind=");
  });

  it("entry card: the logo renders SMALL; the monogram renders in dark ink, not gold", () => {
    const logoHtml = renderCard(logoIdentity());
    expect(logoHtml).toContain("Hosted by");
    expect(logoHtml).toContain("Meridian Labs");
    expect(logoHtml).toContain(`src="${VALID_LOGO}"`);
    const logoTag = markTag(logoHtml, "logo");
    expect(logoTag).toContain("h-5 w-5");
    expect(logoTag).not.toContain("h-20");
    expect(logoHtml).toContain("MA-3VM8-8J");
    // The hero table/seat hierarchy is untouched by the mark.
    expect(logoHtml).toContain("T-01");

    const monoHtml = renderCard(monogramIdentity());
    expect(monoHtml).toContain("Hosted by");
    expect(monoHtml).toContain("Meridian Labs");
    expect(monoHtml).not.toContain('data-mark-kind="logo"');
    const monoTag = markTag(monoHtml, "monogram");
    expect(monoTag).not.toBe("");
    expect(monoTag).toContain("h-5 w-5");
    // Dark ink on the paper-white ticket — gold on white is
    // ~2.9:1, the host line's own reason for dark ink there.
    expect(monoTag).toContain("#2A1D13");
    expect(monoTag).not.toContain("#C9A227");
  });

  it("entry card: mark 'none' and organizer null render no mark", () => {
    const noneHtml = renderCard(noneIdentity());
    expect(noneHtml).toContain("Hosted by");
    expect(noneHtml).toContain("Meridian Labs");
    expect(noneHtml).not.toContain("data-mark-kind=");
    const nullHtml = renderCard(null);
    expect(nullHtml).not.toContain("Hosted by");
    expect(nullHtml).not.toContain("data-mark-kind=");
  });

  it("D9 — entry card: a logo rides on a dark chip so a light logo stays visible; the invitation does not chip it", () => {
    const cardHtml = renderCard(logoIdentity());
    // The chip wraps the logo img on the paper-white ticket.
    expect(cardHtml).toContain('data-mark-kind="logo-chip"');
    const chip = cardHtml.match(/<span[^>]*data-mark-kind="logo-chip"[^>]*>/);
    expect(chip).not.toBeNull();
    expect(chip![0]).toContain("#2A1D13");
    expect(chip![0]).toContain("rounded-full");
    // The logo itself is still there, unchanged, inside the chip.
    expect(cardHtml).toContain(`src="${VALID_LOGO}"`);
    // The black invitation needs no chip — the logo already sits
    // on black there.
    const inviteHtml = renderInvite(logoIdentity());
    expect(inviteHtml).toContain(`src="${VALID_LOGO}"`);
    expect(inviteHtml).not.toContain('data-mark-kind="logo-chip"');
    // A monogram on the entry card is never chipped — the dark ring
    // already reads on white.
    const monoHtml = renderCard(monogramIdentity());
    expect(monoHtml).not.toContain('data-mark-kind="logo-chip"');
  });
});
