/**
 * Custom venue ids are refused as a NEW choice at the three
 * user-supplied boundaries (tenant isolation).
 *
 * The rule everywhere a picker offers halls is built-in only:
 * the new-event form and the profile default picker offer
 * listBuiltInVenues(), the Settings hall picker offers built-ins
 * plus THIS event's own venue ("never another event's hall"),
 * and the AI create gate (create-composition isBuiltInVenueId)
 * states it outright — getVenue returns any row, including
 * another organizer's custom hall, whose name/layout/photo then
 * ride the guest payload. Venues carry no owner column, so a
 * raw custom venueId can never be proved "mine" at these
 * boundaries; an organizer's own custom hall legitimately
 * enters only as a customVenue snapshot at creation, through
 * the owner-scoped saved-halls route, or carried by Duplicate
 * of their own event.
 *
 * The refusal therefore lives at the boundary layer only —
 * POST /api/events, POST /api/events/[id]/venue-layout
 * (change-venue), and the profile-default write — exactly like
 * the retired-venue refusal. The service layer
 * (createEvent / changeEventVenue / duplicateEvent) must keep
 * building on custom venues: Duplicate and the customVenue
 * creation path depend on it. A refused custom id answers the
 * same 404 "Venue not found" as an unknown id, so the response
 * is no existence oracle for another organizer's hall.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import {
  createEventWithHostSecret,
  duplicateEvent,
  getEvent,
} from "@/features/events";
import {
  createCustomVenue,
  generateLayout,
  DEFAULT_HALL_SPEC,
  DEFAULT_VENUES,
} from "@/features/seating";
import { createAccount } from "@/lib/host-accounts";
import {
  getOrganizerProfile,
  upsertOrganizerProfile,
} from "@/features/organizer";
import { POST as createRoute } from "@/app/api/events/route";
import { POST as changeVenueRoute } from "@/app/api/events/[id]/venue-layout/route";

await useTempDb();

const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

function futureDate(days = 30): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

let ipSeq = 0;
function freshIp(): Record<string, string> {
  ipSeq += 1;
  return { "x-vercel-forwarded-for": `10.9.0.${ipSeq}` };
}

/** Another organizer's custom hall: a real custom row no picker
 * in this test's flows ever offered. */
async function makeForeignCustomVenue() {
  return createCustomVenue({
    name: `Foreign Hall ${Date.now()}-${Math.random()}`,
    layout: LAYOUT,
    theme: THEME,
    photo: null,
  });
}

async function postCreate(body: Record<string, unknown>) {
  const res = await createRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...freshIp() },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function postChangeVenue(eventId: string, hostSecret: string, venueId: string) {
  const res = await changeVenueRoute(
    new NextRequest(
      `http://localhost/api/events/${eventId}/venue-layout?host=${hostSecret}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...freshIp() },
        body: JSON.stringify({ venueId }),
      },
    ),
    { params: Promise.resolve({ id: eventId }) },
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function eventCountOnVenue(venueId: string): Promise<number> {
  const found = await (await getDb())
    .prepare(`SELECT COUNT(*) AS n FROM events WHERE venue_id = ?`)
    .get(venueId);
  return (found as { n: number }).n;
}

describe("create boundary: raw venueId must be built-in", () => {
  it("refuses another organizer's custom venue id — same 404 as an unknown id, no event created", async () => {
    const foreign = await makeForeignCustomVenue();
    const refused = await postCreate({
      name: "Attach Foreign Hall",
      date: futureDate(),
      venueId: foreign.id,
    });
    expect(refused.status).toBe(404);
    expect(refused.body.code).toBe("NOT_FOUND");
    expect(await eventCountOnVenue(foreign.id)).toBe(0);

    // No existence oracle: an id that never existed answers identically.
    const unknown = await postCreate({
      name: "Attach Unknown Hall",
      date: futureDate(),
      venueId: "custom-does-not-exist",
    });
    expect(unknown.status).toBe(refused.status);
    expect(unknown.body).toEqual(refused.body);
  });

  it("still creates on a built-in venue", async () => {
    const { status, body } = await postCreate({
      name: "Built-in Dinner",
      date: futureDate(),
      venueId: "grand-hall",
    });
    expect(status).toBe(201);
    const event = await getEvent((body.event as { id: string }).id);
    expect(event?.venueId).toBe("grand-hall");
  });

  it("still creates with an own customVenue snapshot (the legitimate custom path)", async () => {
    const { status, body } = await postCreate({
      name: "Own Hall Dinner",
      date: futureDate(),
      customVenue: {
        name: `Own Snapshot Hall ${Date.now()}`,
        layout: LAYOUT,
        theme: THEME,
        photo: null,
      },
    });
    expect(status).toBe(201);
    const event = await getEvent((body.event as { id: string }).id);
    expect(event?.venueId).toMatch(/^custom-/);
  });
});

describe("change-venue boundary: target must be built-in or the event's own current venue", () => {
  it("refuses changing onto another organizer's custom venue and keeps the old venue", async () => {
    const foreign = await makeForeignCustomVenue();
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Change To Foreign",
      date: futureDate(),
      venueId: "grand-hall",
    });
    const refused = await postChangeVenue(event.id, hostSecret, foreign.id);
    expect(refused.status).toBe(404);
    expect(refused.body.code).toBe("NOT_FOUND");
    expect((await getEvent(event.id))?.venueId).toBe("grand-hall");
  });

  it("still changes to a built-in venue", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Change To Built-in",
      date: futureDate(),
      venueId: "grand-hall",
    });
    const { status } = await postChangeVenue(event.id, hostSecret, "gala-hall");
    expect(status).toBe(200);
    expect((await getEvent(event.id))?.venueId).toBe("gala-hall");
  });

  it("re-selecting the event's own current custom venue stays a no-op (the picker offers it)", async () => {
    const own = await makeForeignCustomVenue();
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Keep Own Hall",
      date: futureDate(),
      venueId: own.id,
    });
    const { status } = await postChangeVenue(event.id, hostSecret, own.id);
    expect(status).toBe(200);
    expect((await getEvent(event.id))?.venueId).toBe(own.id);
  });
});

describe("profile-default boundary: default hall must be built-in", () => {
  it("refuses a custom venue as the default hall; a built-in still saves", async () => {
    const foreign = await makeForeignCustomVenue();
    const { account } = await createAccount(
      `venue-gate-${Date.now()}@example.com`,
      "correct-horse-battery-staple",
    );
    await expect(
      upsertOrganizerProfile(account.id, {
        displayName: "Org",
        defaultVenueId: foreign.id,
      }),
    ).rejects.toThrow(
      "That default hall could not be found — pick it from the list.",
    );
    expect(await getOrganizerProfile(account.id)).toBeNull();

    const ok = await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultVenueId: "grand-hall",
    });
    expect(ok.profile.defaultVenueId).toBe("grand-hall");
  });

  it("re-saving an already-stored legacy default unchanged still passes; switching to another custom id does not", async () => {
    const legacy = await makeForeignCustomVenue();
    const other = await makeForeignCustomVenue();
    const { account } = await createAccount(
      `venue-gate-legacy-${Date.now()}@example.com`,
      "correct-horse-battery-staple",
    );
    await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultVenueId: "grand-hall",
    });
    // A default stored before the gate (or before its hall
    // retired): written directly, as the old code allowed.
    await (await getDb())
      .prepare(`UPDATE organizer_profiles SET default_venue_id = ? WHERE account_id = ?`)
      .run(legacy.id, account.id);
    const resaved = await upsertOrganizerProfile(account.id, {
      displayName: "Org Renamed",
      defaultVenueId: legacy.id,
    });
    expect(resaved.profile.displayName).toBe("Org Renamed");
    expect(resaved.profile.defaultVenueId).toBe(legacy.id);
    await expect(
      upsertOrganizerProfile(account.id, {
        displayName: "Org Renamed",
        defaultVenueId: other.id,
      }),
    ).rejects.toThrow(
      "That default hall could not be found — pick it from the list.",
    );
  });
});

describe("legitimate own-custom-venue flows are untouched", () => {
  it("duplicating an event on a custom venue still preserves that venue", async () => {
    const own = await makeForeignCustomVenue();
    const { event: source } = await createEventWithHostSecret({
      name: "Duplicate Own Hall",
      date: futureDate(),
      venueId: own.id,
    });
    const { event: copy } = await duplicateEvent(source.id, {
      name: "Duplicate Own Hall Copy",
      date: futureDate(60),
    });
    expect(copy.venueId).toBe(own.id);
  });
});
