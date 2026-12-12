/**
 * Route seam — POST /api/events with a custom venue + features (v2.24,
 * item 3).
 *
 * REGRESSION: the client already sent `features` (buildCreateBody) and
 * createCustomVenue already stored them (features_json), but the route's
 * customVenueSchema did not list `features` — zod stripped the unknown
 * key, so a venue created through the UI fell back to the old rule and
 * the live map showed a dance floor the host had turned off. The DB
 * layer (tests/custom-venue.test.ts, "custom venue features persist")
 * and the client payload (tests/new-event-split.test.ts) were both
 * covered; the route between them was not.
 *
 * Fail-before: revert the `features` field + the pass-through in
 * src/app/api/events/route.ts and the first test fails — the stored
 * venue carries the fallback features (DANCE FLOOR included) instead
 * of the list the client sent.
 *
 * Runs on SQLite (node:sqlite), same harness as
 * tests/event-creation-atomicity.test.ts.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { featuresForLayout, generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { DEFAULT_VENUES, getVenue } from "@/features/seating";
import { POST as createEventRoute } from "@/app/api/events/route";
import { useTempDb } from "./setup";

await useTempDb();

const THEME = DEFAULT_VENUES[0].theme;

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

function postEvents(body: unknown): Promise<Response> {
  return createEventRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": nextIp(),
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/events — custom venue features survive the route (item 3)", () => {
  it("a venue created with the dance floor OFF stores no dance floor", async () => {
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false };
    const layout = generateLayout(spec).tables;
    const features = featuresForLayout(spec, layout);
    expect(features.map((f) => f.label).sort()).toEqual(["ENTRANCE", "STAGE"]);

    const res = await postEvents({
      name: "No Floor Dinner",
      date: "2027-03-12T19:00:00",
      customVenue: { name: "No Floor Hall", layout, theme: THEME, photo: null, features },
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { venueId: string } };
    const stored = await getVenue(body.event.venueId);
    expect(stored?.features?.map((f) => f.label).sort()).toEqual(["ENTRANCE", "STAGE"]);
  });

  it("a venue created with a screen + auction area stores both", async () => {
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false, screen: true, auctionArea: true };
    const layout = generateLayout(spec).tables;
    const features = featuresForLayout(spec, layout);
    expect(features.map((f) => f.label).sort()).toEqual([
      "AUCTION",
      "ENTRANCE",
      "SCREEN",
      "STAGE",
    ]);

    const res = await postEvents({
      name: "Screen Auction Dinner",
      date: "2027-03-12T19:00:00",
      customVenue: { name: "Screen Auction Hall", layout, theme: THEME, photo: null, features },
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { venueId: string } };
    const stored = await getVenue(body.event.venueId);
    expect(stored?.features?.map((f) => f.label).sort()).toEqual([
      "AUCTION",
      "ENTRANCE",
      "SCREEN",
      "STAGE",
    ]);
  });

  it("an inverted feature box is refused (400) — never trust the client's coordinates", async () => {
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false };
    const layout = generateLayout(spec).tables;
    const res = await postEvents({
      name: "Inverted Box Dinner",
      date: "2027-03-12T19:00:00",
      customVenue: {
        name: "Inverted Hall",
        layout,
        theme: THEME,
        photo: null,
        features: [{ label: "STAGE", x0: 78, x1: 22, y0: 2, y1: 9 }],
      },
    });
    expect(res.status).toBe(400);
  });

  it("more than 8 features are refused (400)", async () => {
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false };
    const layout = generateLayout(spec).tables;
    const features = Array.from({ length: 9 }, (_, i) => ({
      label: `ZONE ${i}`,
      x0: i,
      x1: i + 1,
      y0: 2,
      y1: 3,
    }));
    const res = await postEvents({
      name: "Too Many Features Dinner",
      date: "2027-03-12T19:00:00",
      customVenue: { name: "Too Many Hall", layout, theme: THEME, photo: null, features },
    });
    expect(res.status).toBe(400);
  });
});
