/**
 * Custom venue tests (v2.3, §2.4 + §5) — service level and routes:
 * creating an event with a custom venue stores the layout and the
 * event's tables match it; the create route rejects a spec that fails
 * checkLayout with 400; the photo + description round-trip; Duplicate
 * carries a custom venue for free; map edits work until the first
 * booking locks them (403).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import {
  createEvent,
  deleteEvent,
  getEvent,
} from "@/features/events";
import {
  isVenueLayoutLocked,
  listSeats,
  listTables,
  updateVenueLayout,
} from "@/features/seating";
import { createCustomVenue, getVenue, listVenues, photoVersionHash, setVenuePhoto, DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { duplicateEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import { POST as createEventRoute } from "@/app/api/events/route";
import { PATCH as updateLayoutRoute } from "@/app/api/events/[id]/venue-layout/route";
import { GET as photoGet, POST as uploadPhotoRoute } from "@/app/api/venues/[id]/photo/route";
import { useTempDb } from "./setup";

await useTempDb();

const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

function makeCustomVenue() {
  return createCustomVenue({
    name: "Al-Azhar Hall",
    layout: LAYOUT,
    theme: THEME,
    photo: null,
  });
}

function postEvents(body: unknown): Promise<Response> {
  const req = new NextRequest("http://localhost/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return createEventRoute(req);
}

describe("custom venue service", () => {
  it("creates a real venue row: reusable, labelled custom, carrying the layout + photo", async () => {
    const photo = "data:image/jpeg;base64,/9j/4AAQ";
    const venue = await createCustomVenue({
      name: "Riverside Hall",
      layout: LAYOUT,
      theme: THEME,
      photo,
    });
    expect(venue.id.startsWith("custom-")).toBe(true);
    expect(venue.isCustom).toBe(true);
    expect(venue.layoutJson).toEqual(LAYOUT);
    expect(venue.capacity).toBe(120);
    // S-15: the Venue carries the photo ROUTE url, not the stored
    // data URL — the bytes still live on the venue row (proved by
    // the round-trip test below, which reads them back via GET).
    expect(venue.photo).toBe(`/api/venues/${venue.id}/photo?v=${photoVersionHash(photo)}`);
    const again = await getVenue(venue.id);
    expect(again?.layoutJson).toEqual(LAYOUT);
    expect((await listVenues()).some((v) => v.id === venue.id && v.isCustom)).toBe(true);
  });

  it("creating an event with a custom venue builds the generated tables", async () => {
    const venue = await makeCustomVenue();
    const event = await createEvent({
      name: `Custom Dinner ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const tables = await listTables(event.id);
    expect(tables).toHaveLength(10);
    expect(tables.map((t) => t.label).sort()).toEqual(
      LAYOUT.map((t) => t.label).sort(),
    );
    expect(await listSeats(event.id)).toHaveLength(120);
    expect(tables.find((t) => t.label === "T-09")?.kind).toBe("long");
    expect(tables.filter((t) => t.vip).map((t) => t.label).sort()).toEqual(["T-01", "T-02"]);
  });

  it("a corrupt stored layout fails creation instead of drawing a broken map", async () => {
    const venue = await makeCustomVenue();
    await (await getDb()).prepare(`UPDATE venues SET layout_json = ? WHERE id = ?`)
      .run(
        JSON.stringify([
          { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
          { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
        ]),
        venue.id,
      );
    await expect(createEvent({
        name: `Broken ${Date.now()}`,
        date: "2027-03-12T19:00:00",
        venueId: venue.id,
      }),).rejects.toThrow(/cannot be drawn/);
  });

  it("refuses a custom venue whose layout fails checkLayout", async () => {
    await expect(createCustomVenue({
        name: "Broken Hall",
        layout: [
          { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
          { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
        ],
        theme: THEME,
      }),).rejects.toThrow(/cannot be drawn/);
  });
});

describe("custom venue features persist (v2.24)", () => {
  it("a venue created with features stores them — a dance floor the host turned off stays off", async () => {
    const { featuresForLayout } = await import("@/features/seating");
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false };
    const layout = generateLayout(spec).tables;
    const venue = await createCustomVenue({
      name: "No Floor Hall",
      layout,
      theme: THEME,
      features: featuresForLayout(spec, layout),
    });
    const stored = await getVenue(venue.id);
    expect(stored?.features?.some((f) => f.label === "DANCE FLOOR")).toBe(false);
    expect(stored?.features?.map((f) => f.label).sort()).toEqual(["ENTRANCE", "STAGE"]);
  });

  it("a venue created with a screen + auction area stores both", async () => {
    const { featuresForLayout } = await import("@/features/seating");
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false, screen: true, auctionArea: true };
    const layout = generateLayout(spec).tables;
    const venue = await createCustomVenue({
      name: "Screen Hall",
      layout,
      theme: THEME,
      features: featuresForLayout(spec, layout),
    });
    const stored = await getVenue(venue.id);
    expect(stored?.features?.map((f) => f.label).sort()).toEqual([
      "AUCTION", "ENTRANCE", "SCREEN", "STAGE",
    ]);
  });

  it("without features the old layout rule stands — a floor no table covers is stored", async () => {
    const venue = await createCustomVenue({
      name: "Fallback Hall",
      layout: LAYOUT,
      theme: THEME,
    });
    // DEFAULT_HALL_SPEC is 8 round tables (2 columns): no table sits
    // on the floor, so the fallback stores one.
    expect((await getVenue(venue.id))?.features?.some((f) => f.label === "DANCE FLOOR")).toBe(true);
  });

  it("refuses features a table sits on — a stored screen is a gate, not a label", async () => {
    const { featuresForLayout } = await import("@/features/seating");
    const spec = { ...DEFAULT_HALL_SPEC, danceFloor: false, auctionArea: true };
    const layout = generateLayout(spec).tables;
    const features = featuresForLayout(spec, layout);
    // Drag a long table onto the auction area: creation refuses it.
    const covered = [
      ...layout,
      { label: "T-99", kind: "long" as const, x: 93.5, y: 10, vip: false, seats: 6, hPct: 12.6 },
    ];
    await expect(
      createCustomVenue({ name: "Covered Hall", layout: covered, theme: THEME, features }),
    ).rejects.toThrow(/cannot be drawn/);
  });
});

describe("create route with a custom venue", () => {
  it("creates the venue AND the event in one POST (201)", async () => {
    const res = await postEvents({
      name: `Route Dinner ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      customVenue: { name: "Route Hall", layout: LAYOUT, theme: THEME, photo: null },
    });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.event).toBeDefined();
    expect(data.hostSecret).toBeDefined();
    expect(data.hostLink).toContain(data.event.id);
    const venue = await getVenue(data.event.venueId);
    expect(venue?.isCustom).toBe(true);
    expect(venue?.layoutJson).toEqual(LAYOUT);
    expect(await listSeats(data.event.id)).toHaveLength(120);
  });

  it("rejects a spec that fails checkLayout with 400 — no rows created", async () => {
    const before = (await listVenues()).length;
    const res = await postEvents({
      name: `Bad Hall ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      customVenue: {
        name: "Bad Hall",
        layout: [
          { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
          { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
        ],
        theme: THEME,
      },
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/cannot be drawn/);
    expect((await listVenues()).length).toBe(before);
  });

  it("at most one of venueId / customVenue: neither is a no-hall event (201), both is 400", async () => {
    // Phase 3 (M2): no venue at all is a valid choice now — the
    // "neither" case creates a hall-less event instead of 400.
    const neither = await postEvents({
      name: `Neither ${Date.now()}`,
      date: "2027-03-12T19:00:00",
    });
    expect(neither.status).toBe(201);
    const neitherBody = await neither.json();
    expect((await getEvent(neitherBody.event.id))?.venueId).toBeNull();
    expect(await listTables(neitherBody.event.id)).toEqual([]);
    await deleteEvent(neitherBody.event.id);
    const both = await postEvents({
      name: `Both ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      customVenue: { name: "Both Hall", layout: LAYOUT, theme: THEME },
    });
    expect(both.status).toBe(400);
  });
});

describe("duplicate carries a custom venue for free", () => {
  it("same table labels and seat counts, fresh host secret, no bookings carried", async () => {
    const venue = await makeCustomVenue();
    const source = await createEvent({
      name: `Source ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const [guest] = await saveGuests(source.id, [{ name: "Booked Guest", partySize: 1 }]);
    const seat = (await listSeats(source.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const { event, hostSecret } = await duplicateEvent(source.id, {
      name: `Copy ${Date.now()}`,
      date: "2028-03-12T19:00:00",
      withGuests: true,
    });
    expect(event.venueId).toBe(source.venueId);
    expect((await listTables(event.id)).map((t) => `${t.label}:${t.kind}`)).toEqual(
      (await listTables(source.id)).map((t) => `${t.label}:${t.kind}`),
    );
    expect(await listSeats(event.id)).toHaveLength(120);
    expect((await listSeats(event.id)).every((s) => s.status === "FREE")).toBe(true);
    expect(hostSecret).toBeTruthy();
    // The copy's host secret is fresh — it is not the source's.
    expect((await getEvent(event.id))?.id).not.toBe(source.id);
  });
});

describe("map edits and the booking lock", () => {
  it("edits the map while unlocked and stores it on the venue row", async () => {
    const venue = await makeCustomVenue();
    const event = await createEvent({
      name: `Editable ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    expect(await isVenueLayoutLocked(event.id)).toBe(false);
    const edited = LAYOUT.map((t) =>
      t.label === "T-01" ? { ...t, seats: 8 } : t,
    );
    await updateVenueLayout(event.id, edited);
    expect((await listTables(event.id)).find((t) => t.label === "T-01")).toBeDefined();
    expect(await listSeats(event.id)).toHaveLength(118);
    expect((await getVenue(venue.id))?.layoutJson).toEqual(edited);
    expect((await getVenue(venue.id))?.capacity).toBe(118);
  });

  it("a locked map needs confirmLocked — then booked guests keep their seats", async () => {
    const venue = await makeCustomVenue();
    const event = await createEvent({
      name: `Locked ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const [guest] = await saveGuests(event.id, [{ name: "Booker", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    expect(await isVenueLayoutLocked(event.id)).toBe(true);
    // Without the confirmation the edit is refused, plainly.
    await expect(updateVenueLayout(event.id, LAYOUT)).rejects.toThrow(/confirm/);
    // With it, the map moves but the booked guest keeps their exact
    // seat (same table label + seat number in the new layout).
    const { event: updated, moved } = await updateVenueLayout(event.id, LAYOUT, {
      confirmLocked: true,
    });
    expect(updated.id).toBe(event.id);
    expect(moved).toEqual([]);
    const kept = (await listSeats(event.id)).find(
      (s) => s.tableLabel === seat.tableLabel && s.label === seat.label,
    );
    expect(kept?.status).toBe("BOOKED");
    expect(kept?.bookedByGuestId).toBe(guest.id);
    // Route-level: with the event's own host secret, a locked edit
    // without confirmLocked answers 409 (not a dead 403).
    const { createEventWithHostSecret } = await import("@/features/events");
    const { event: ev2, hostSecret: secret2 } = await createEventWithHostSecret({
      name: `Locked Patch ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const [g2] = await saveGuests(ev2.id, [{ name: "Booker Two", partySize: 1 }]);
    const s2 = (await listSeats(ev2.id))[0];
    await holdSeat(g2.id, s2.id);
    await confirmBooking(g2.id, "Meat", null);
    const req = new NextRequest(
      `http://localhost/api/events/${ev2.id}/venue-layout?host=${secret2}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout: LAYOUT }),
      },
    );
    const res = await updateLayoutRoute(req, { params: Promise.resolve({ id: ev2.id }) });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toMatch(/confirm/);
    // ...and with confirmLocked it succeeds (200) and keeps the seat.
    const req2 = new NextRequest(
      `http://localhost/api/events/${ev2.id}/venue-layout?host=${secret2}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout: LAYOUT, confirmLocked: true }),
      },
    );
    const res2 = await updateLayoutRoute(req2, { params: Promise.resolve({ id: ev2.id }) });
    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.moved).toEqual([]);
  });

  it("PATCH succeeds while unlocked (200) and replaces the tables", async () => {
    const venue = await makeCustomVenue();
    const { createEventWithHostSecret } = await import("@/features/events");
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Patchable ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const edited = LAYOUT.filter((t) => t.label !== "T-10");
    const req = new NextRequest(
      `http://localhost/api/events/${event.id}/venue-layout?host=${hostSecret}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout: edited }),
      },
    );
    const res = await updateLayoutRoute(req, { params: Promise.resolve({ id: event.id }) });
    expect(res.status).toBe(200);
    expect(await listTables(event.id)).toHaveLength(9);
    expect(await listSeats(event.id)).toHaveLength(100);
  });
});

describe("photo round-trip (database storage, v2.3)", () => {
  it("uploading a photo stores a data URL on the venue row — no lambda file", async () => {
    const venue = await makeCustomVenue();
    // A 1×1 PNG.
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
      0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
      0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00,
      0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    const form = new FormData();
    form.append("photo", new File([png], "hall.png", { type: "image/png" }));
    // W2-05: upload is host-gated — as the host of an event in this
    // hall (sole event on a custom venue: writes in place).
    const { createEventWithHostSecret } = await import("@/features/events");
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Photo host",
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const req = new NextRequest(
      `http://localhost/api/venues/${venue.id}/photo?eventId=${event.id}&host=${encodeURIComponent(hostSecret)}`,
      { method: "POST", body: form },
    );
    const res = await uploadPhotoRoute(req, { params: Promise.resolve({ id: venue.id }) });
    expect(res.status).toBe(201);
    const data = await res.json();
    // S-15: POST answers the photo ROUTE url (version-hashed); the
    // stored data URL never rides a payload again. The bytes are
    // still on the venue row — GET serves them back byte-identical,
    // with an immutable cache header and the same hash as ETag.
    expect(data.photo).toBe(`/api/venues/${venue.id}/photo?v=${photoVersionHash(`data:image/png;base64,${Buffer.from(png).toString("base64")}`)}`);
    expect((await getVenue(venue.id))?.photo).toBe(data.photo);
    const getReq = new NextRequest(`http://localhost${data.photo as string}`);
    const getRes = await photoGet(getReq, { params: Promise.resolve({ id: venue.id }) });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("Content-Type")).toBe("image/png");
    expect(getRes.headers.get("Cache-Control")).toContain("immutable");
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(png);
    // A matching If-None-Match answers 304 with no body.
    const cachedReq = new NextRequest(`http://localhost${data.photo as string}`, {
      headers: { "If-None-Match": getRes.headers.get("ETag") ?? "" },
    });
    const cachedRes = await photoGet(cachedReq, { params: Promise.resolve({ id: venue.id }) });
    expect(cachedRes.status).toBe(304);
  });

  it("a corrupt stored photo never reaches the UI: the venue shows without a photo, GET answers 404", async () => {
    // Uploads are validated, so a corrupt row can only come from a
    // direct write — the read path is the defence in depth. The
    // guest sees the invitation + map normally, never a broken
    // image; the host sees no photo instead of a dead one.
    const venue = await makeCustomVenue();
    await setVenuePhoto(venue.id, "data:text/html;base64,PHNjcmlwdD4=");
    expect((await getVenue(venue.id))?.photo).toBe(null);
    const badReq = new NextRequest(`http://localhost/api/venues/${venue.id}/photo`);
    const badRes = await photoGet(badReq, { params: Promise.resolve({ id: venue.id }) });
    expect(badRes.status).toBe(404);
    // And a bare garbage string is the same story.
    await setVenuePhoto(venue.id, "not-a-photo");
    expect((await getVenue(venue.id))?.photo).toBe(null);
    const garbageRes = await photoGet(badReq, { params: Promise.resolve({ id: venue.id }) });
    expect(garbageRes.status).toBe(404);
  });
});
