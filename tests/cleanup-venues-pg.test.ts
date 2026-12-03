/**
 * One-time scratch-venue cleanup (v2.3.1) on the Postgres path —
 * pg-mem through the same sync bridge production uses.
 *
 * The v2.2.1 lesson: SQLite never enforces foreign keys, so a
 * delete path that passes on SQLite can fail on live Neon. The guard
 * that matters here — never delete a venue an event references — is
 * proven on pg-mem, which DOES enforce FKs: on Postgres the DELETE
 * of a referenced venue would fail outright, and the NOT IN guard
 * in the SQL is what keeps it from ever being attempted.
 * (The venues table has no created_at column, so there is no
 * creation-cutoff guard to test — the exact name + is_custom +
 * unreferenced guards are the whole protection; see demo.ts.)
 */
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { createEvent } from "@/lib/events";
import {
  createCustomVenue,
  getVenue,
  listVenues,
  DEFAULT_VENUES,
} from "@/lib/venues";
import {
  cleanupLiveVerificationVenues,
  SCRATCH_VENUE_NAMES,
} from "@/lib/demo";
import { generateLayout } from "@/lib/custom-venue";
import { DEFAULT_HALL_SPEC } from "@/lib/parse-venue";

const require = createRequire(import.meta.url);

beforeAll(async () => {
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

describe("cleanupLiveVerificationVenues on the Postgres path", () => {
  it("targets exactly the three v2.3 live-verification venue names", async () => {
    expect(SCRATCH_VENUE_NAMES).toEqual([
      "Arabic Hall",
      "English Hall",
      "Photo Hall",
    ]);
  });

  it("deletes the three unreferenced test venue rows, and is idempotent", async () => {
    const arabic = await createCustomVenue({
      name: "Arabic Hall",
      layout: LAYOUT,
      theme: THEME,
    });
    const english = await createCustomVenue({
      name: "English Hall",
      layout: LAYOUT,
      theme: THEME,
    });
    const photo = await createCustomVenue({
      name: "Photo Hall",
      layout: LAYOUT,
      theme: THEME,
    });
    expect(await cleanupLiveVerificationVenues()).toBe(3);
    expect(await getVenue(arabic.id)).toBeUndefined();
    expect(await getVenue(english.id)).toBeUndefined();
    expect(await getVenue(photo.id)).toBeUndefined();
    // Second run: nothing left to delete.
    expect(await cleanupLiveVerificationVenues()).toBe(0);
  });

  it("leaves the nine built-in venues untouched, including the demo's", async () => {
    await cleanupLiveVerificationVenues();
    const builtins = (await listVenues()).filter((v) => !v.isCustom);
    expect(builtins.map((v) => v.id).sort()).toEqual([
      "banquet-hall",
      "cabaret-hall",
      "gala-hall",
      "garden-hall",
      "garden-terrace",
      "grand-hall",
      "metropolitan-ballroom",
      "summit-hall",
      "theatre-hall",
    ]);
    expect((await getVenue("grand-hall"))?.name).toBe("The Grand Hall");
  });

  it("leaves a same-named custom venue WITH an event referencing it untouched", async () => {
    const venue = await createCustomVenue({
      name: "Arabic Hall",
      layout: LAYOUT,
      theme: THEME,
    });
    await createEvent({
      name: "Keeps Its Hall",
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    expect(await cleanupLiveVerificationVenues()).toBe(0);
    expect((await getVenue(venue.id))?.name).toBe("Arabic Hall");
    expect((await getVenue(venue.id))?.isCustom).toBe(true);
  });

  it("leaves other custom venues untouched, even unreferenced ones", async () => {
    const venue = await createCustomVenue({
      name: "My Real Hall",
      layout: LAYOUT,
      theme: THEME,
    });
    expect(await cleanupLiveVerificationVenues()).toBe(0);
    expect((await getVenue(venue.id))?.name).toBe("My Real Hall");
  });
});
