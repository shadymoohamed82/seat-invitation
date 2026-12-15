/**
 * Venue-photo upload wipe (Phase 2 fix worker, 2026-12-05).
 *
 * Bug (proven by the SETTINGS worker): `ensureVenues()` ran
 * `UPDATE venues SET photo = '' WHERE id IN
 * ('grand-hall','metropolitan-ballroom','garden-terrace')` on EVERY
 * getVenue() call — including setVenuePhoto()'s own read-back — so
 * POST /api/venues/grand-hall/photo answered 201 with {photo:null}
 * and GET answered 404, while gala-hall (not in the list) worked.
 *
 * Fix: the wipe now only clears a legacy non-upload value
 * (photo NOT LIKE 'data:image/%'). A host upload is a data URL and
 * can never be wiped by a read; the old hardcoded demo photos were
 * legacy /venues/ paths / URLs, never data URLs, so the one-time
 * cleanup intent for a pre-clear database is preserved.
 *
 * Head-compatible by design: this file only uses APIs that exist on
 * the remote head (getVenue / setVenuePhoto / the photo POST route /
 * a direct DB read) — it does NOT import the S-15 photo-URL helpers
 * (photoVersionHash / getStoredVenuePhoto / the photo GET route),
 * which live in SPEED2's unpushed S-15 work in the same file. The
 * assertions are written to hold under both photo shapes: before
 * S-15 the POST answers the stored data URL itself, after S-15 it
 * answers the version-hashed photo-route URL — either way the value
 * must be a non-empty string, must match what getVenue() returns,
 * and must survive later reads. GET → 200 per venue was proven
 * separately on scratch against the local tree (which has S-15's
 * GET); this file pins the regression that actually bit — the
 * read-back wipe — without depending on S-15.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getVenue, setVenuePhoto, __resetVenueSeedForTests } from "@/features/seating";
import { POST as uploadPhotoRoute } from "@/app/api/venues/[id]/photo/route";
import { createEventWithHostSecret } from "@/features/events";
import { useTempDb } from "./setup";

await useTempDb();

// A 1×1 PNG, as in tests/custom-venue.test.ts.
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

async function uploadPhoto(id: string) {
  // W2-05: upload is host-gated and a built-in hall is copy-on-write
  // cloned for the caller's event — upload as that event's host and
  // read back through the returned venueId (the clone).
  const { event, hostSecret } = await createEventWithHostSecret({
    name: "Photo upload host",
    date: "2027-03-12T19:00:00",
    venueId: id,
  });
  const form = new FormData();
  form.append("photo", new File([PNG], "hall.png", { type: "image/png" }));
  const req = new NextRequest(
    `http://localhost/api/venues/${id}/photo?eventId=${event.id}&host=${encodeURIComponent(hostSecret)}`,
    { method: "POST", body: form },
  );
  return uploadPhotoRoute(req, { params: Promise.resolve({ id }) });
}

async function storedPhoto(id: string): Promise<string | null> {
  const db = await getDb();
  const found = (await db
    .prepare(`SELECT photo FROM venues WHERE id = ?`)
    .get(id)) as { photo: string | null } | undefined;
  return found?.photo ?? null;
}

describe("venue-photo upload is not wiped by a read", () => {
  it.each(["grand-hall", "metropolitan-ballroom", "garden-terrace", "gala-hall"])(
    "POST to %s → 201 with a photo, DB photo survives later reads",
    async (id) => {
      const res = await uploadPhoto(id);
      expect(res.status).toBe(201);
      const data = await res.json();
      // The bug answered 201 with {photo:null} here.
      expect(typeof data.photo).toBe("string");
      expect((data.photo as string).length).toBeGreaterThan(0);
      // The write landed on the event's clone, never the shared row.
      expect(data.venueId).toBeTruthy();
      expect(data.venueId).not.toBe(id);
      const stored = await storedPhoto(data.venueId);
      expect(stored).not.toBeNull();
      expect(stored!.length).toBeGreaterThan(0);
      // What getVenue() returns must be the uploaded photo — and a
      // second and third read must NOT clear it.
      expect((await getVenue(data.venueId))?.photo).toBe(data.photo);
      expect(await storedPhoto(data.venueId)).toBe(stored);
      expect((await getVenue(data.venueId))?.photo).toBe(data.photo);
      expect(await storedPhoto(data.venueId)).toBe(stored);
    },
  );

  it("the old hardcoded-photo cleanup still works: a legacy /venues/ path is cleared, a data URL is not", async () => {
    await setVenuePhoto("grand-hall", "/venues/grand-hall.jpg");
    __resetVenueSeedForTests(); // fresh deploy: one-time cleanup runs
    expect((await getVenue("grand-hall"))?.photo).toBeNull();
    // The clear writes '' (an empty photo reads as no photo).
    expect(await storedPhoto("grand-hall")).toBe("");
    const dataUrl = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
    await setVenuePhoto("grand-hall", dataUrl);
    expect((await getVenue("grand-hall"))?.photo).not.toBeNull();
    expect(await storedPhoto("grand-hall")).toBe(dataUrl);
    expect((await getVenue("grand-hall"))?.photo).not.toBeNull();
  });
});
