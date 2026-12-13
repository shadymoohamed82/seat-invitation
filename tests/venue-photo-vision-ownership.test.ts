/**
 * ATLAS W2-05 / D-OA2 — photo + Vision ownership.
 *
 * Before this slice both routes were anonymous: anyone who knew a
 * venue id (the built-ins are public: "grand-hall", also the demo's
 * venue) could overwrite or delete its photo for EVERY event on that
 * hall, and anyone could spend the shared Gemini quota through
 * POST /api/venues/vision. These tests pin the host gate:
 *
 * Vision (spends AI budget — host only, D-AI7):
 *   anonymous / demo / deputy / other-host-with-eventId → 403
 *   VISION_HOST_REQUIRED; signed-in account (CSRF) or the event's
 *   host secret passes the gate (503 NO_KEY here proves it passed —
 *   no key is configured in the test env).
 *
 * Venue photo upload/delete:
 *   anonymous / demo / other-host → 403 VENUE_PHOTO_HOST_REQUIRED
 *   and the stored photo is untouched.
 *   Event context (?eventId=&host=, host or deputy, or the owning
 *   account): a built-in/shared hall is copy-on-write cloned and
 *   only this event is repointed — other events and the demo keep
 *   the shared row byte-identical.
 *   No event context: only the owning account of a sole-event
 *   custom hall; a shared/built-in hall answers 403
 *   VENUE_PHOTO_SHARED (add the photo from the event's settings,
 *   where the clone can be attached to the event).
 *   Bytes are sniffed (declared type is not trusted) and EXIF is
 *   stripped before storage — the photo is served publicly.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEventWithHostSecret, ensureDemoSeeded, getEvent } from "@/features/events";
import { createCustomVenue, generateLayout, DEFAULT_HALL_SPEC, getVenue } from "@/features/seating";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { provisionDeputy } from "@/lib/host-recovery";
import { POST as postVision } from "@/app/api/venues/vision/route";
import {
  DELETE as deletePhoto,
  GET as getPhoto,
  POST as postPhoto,
} from "@/app/api/venues/[id]/photo/route";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";
let ipCounter = 1;
const nextIp = () => `203.0.113.${(ipCounter++ % 250) + 1}`;

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

/** Minimal JPEG: SOI, APP1 EXIF segment, SOS + scan bytes, EOI. */
function jpegWithExif(): Uint8Array {
  const exif = new TextEncoder().encode("Exif\0\0GPS-LAT-LONG-SECRET");
  const app1Len = exif.length + 2;
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exif,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x11, 0x22, 0xff, 0xd9,
  ]);
}

interface Creds { token: string; csrf: string }
async function makeAccount(email: string): Promise<{ id: string; creds: Creds }> {
  const { account } = await createAccount(email, PASSWORD);
  const s = await createSession(account.id);
  return { id: account.id, creds: { token: s.token, csrf: s.csrfToken } };
}

function headers(creds?: Creds, csrf = true): Record<string, string> {
  const ip = nextIp();
  const h: Record<string, string> = {
    "x-vercel-forwarded-for": ip,
    "x-forwarded-for": ip,
  };
  if (creds) {
    h.Cookie = `si_session=${creds.token}; si_csrf=${creds.csrf}`;
    if (csrf) h["x-csrf-token"] = creds.csrf;
  }
  return h;
}

async function vision(opts: { creds?: Creds; csrf?: boolean; eventId?: string; host?: string }) {
  const q = new URLSearchParams();
  if (opts.eventId) q.set("eventId", opts.eventId);
  if (opts.host) q.set("host", opts.host);
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    return await postVision(
      new NextRequest(`http://localhost/api/venues/vision?${q}`, {
        method: "POST",
        headers: { ...headers(opts.creds, opts.csrf), "Content-Type": "application/json" },
        body: JSON.stringify({ photo: "data:image/jpeg;base64,/9j/4AAQ" }),
      }),
    );
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
  }
}

async function upload(
  venueId: string,
  opts: {
    creds?: Creds; csrf?: boolean; eventId?: string; host?: string;
    bytes?: Uint8Array; type?: string;
  } = {},
) {
  const q = new URLSearchParams();
  if (opts.eventId) q.set("eventId", opts.eventId);
  if (opts.host) q.set("host", opts.host);
  const form = new FormData();
  form.append(
    "photo",
    new File([(opts.bytes ?? PNG) as Uint8Array<ArrayBuffer>], "hall.png", { type: opts.type ?? "image/png" }),
  );
  return postPhoto(
    new NextRequest(`http://localhost/api/venues/${venueId}/photo?${q}`, {
      method: "POST",
      headers: headers(opts.creds, opts.csrf),
      body: form,
    }),
    { params: Promise.resolve({ id: venueId }) },
  );
}

async function remove(
  venueId: string,
  opts: { creds?: Creds; csrf?: boolean; eventId?: string; host?: string } = {},
) {
  const q = new URLSearchParams();
  if (opts.eventId) q.set("eventId", opts.eventId);
  if (opts.host) q.set("host", opts.host);
  return deletePhoto(
    new NextRequest(`http://localhost/api/venues/${venueId}/photo?${q}`, {
      method: "DELETE",
      headers: headers(opts.creds, opts.csrf),
    }),
    { params: Promise.resolve({ id: venueId }) },
  );
}

async function storedPhoto(venueId: string): Promise<string> {
  const db = await getDb();
  const found = (await db
    .prepare(`SELECT photo FROM venues WHERE id = ?`)
    .get(venueId)) as { photo: string } | undefined;
  return found?.photo ?? "<missing>";
}

describe("W2-05 photo/vision ownership", () => {
  let owner: { id: string; creds: Creds };
  let stranger: { id: string; creds: Creds };
  let evA: { id: string; secret: string };
  let evB: { id: string; secret: string };
  let deputySecret: string;

  beforeAll(async () => {
    owner = await makeAccount("w205-owner@example.com");
    stranger = await makeAccount("w205-stranger@example.com");
    const a = await createEventWithHostSecret({
      name: "W2-05 A", date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    evA = { id: a.event.id, secret: a.hostSecret };
    await claimEvent(evA.id, owner.id);
    const b = await createEventWithHostSecret({
      name: "W2-05 B", date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    evB = { id: b.event.id, secret: b.hostSecret };
    deputySecret = (await provisionDeputy(evA.id, "Dana")).deputySecret;
    await ensureDemoSeeded();
  });

  it("vision: anonymous, demo, deputy and other-host are refused 403 VISION_HOST_REQUIRED", async () => {
    for (const opts of [
      {},
      { eventId: "demo-meridian-labs-annual-dinner" },
      { eventId: evA.id, host: deputySecret },
      { eventId: evA.id, creds: stranger.creds },
      { creds: owner.creds, csrf: false },
    ]) {
      const res = await vision(opts);
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("VISION_HOST_REQUIRED");
    }
  });

  it("vision: signed-in account and event host secret pass the gate", async () => {
    // No GEMINI_API_KEY in test env → 503 NO_KEY proves the gate passed.
    for (const opts of [
      { creds: owner.creds },
      { eventId: evA.id, host: evA.secret },
      { eventId: evA.id, creds: owner.creds },
    ]) {
      const res = await vision(opts);
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("NO_KEY");
    }
  });

  it("photo: anonymous/demo/other-host upload+delete refused, shared photo untouched", async () => {
    const before = await storedPhoto("grand-hall");
    for (const opts of [
      {},
      { eventId: "demo-meridian-labs-annual-dinner" },
      { eventId: evA.id, creds: stranger.creds },
      { eventId: evB.id, host: evA.secret },
    ]) {
      const up = await upload("grand-hall", opts);
      expect(up.status).toBe(403);
      expect((await up.json()).code).toBe("VENUE_PHOTO_HOST_REQUIRED");
      const del = await remove("grand-hall", opts);
      expect(del.status).toBe(403);
      expect((await del.json()).code).toBe("VENUE_PHOTO_HOST_REQUIRED");
    }
    expect(await storedPhoto("grand-hall")).toBe(before);
  });

  it("photo: host of a built-in hall gets a copy-on-write clone; shared row and other events untouched", async () => {
    const before = await storedPhoto("grand-hall");
    const res = await upload("grand-hall", { eventId: evA.id, host: evA.secret });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(typeof data.photo).toBe("string");
    expect(data.venueId).toBeTruthy();
    expect(data.venueId).not.toBe("grand-hall");
    // Only evA moved; the shared row and evB/demo are byte-identical.
    expect((await getEvent(evA.id))?.venueId).toBe(data.venueId);
    expect((await getEvent(evB.id))?.venueId).toBe("grand-hall");
    expect(await storedPhoto("grand-hall")).toBe(before);
    expect((await getVenue(data.venueId))?.isCustom).toBe(true);
    // The clone's photo serves publicly (guest invitation asset).
    const served = await getPhoto(
      new NextRequest(`http://localhost/api/venues/${data.venueId}/photo`),
      { params: Promise.resolve({ id: data.venueId }) },
    );
    expect(served.status).toBe(200);
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("photo: deputy may manage the event hall photo; delete clears only the clone", async () => {
    const venueId = (await getEvent(evA.id))!.venueId!;
    const res = await remove(venueId, { eventId: evA.id, host: deputySecret });
    expect(res.status).toBe(200);
    expect(await storedPhoto(venueId)).toBe("");
    // Re-upload as deputy works too (settings/manage role).
    const up = await upload(venueId, { eventId: evA.id, host: deputySecret });
    expect(up.status).toBe(201);
    expect((await up.json()).venueId).toBe(venueId);
  });

  it("photo: no event context — shared hall refused VENUE_PHOTO_SHARED, sole-owned custom hall allowed", async () => {
    const shared = await upload("grand-hall", { creds: owner.creds });
    expect(shared.status).toBe(403);
    expect((await shared.json()).code).toBe("VENUE_PHOTO_SHARED");

    const layout = generateLayout(DEFAULT_HALL_SPEC).tables;
    const custom = await createCustomVenue({
      name: "W2-05 Custom",
      layout,
      theme: (await getVenue("grand-hall"))!.theme,
      photo: null,
    });
    const ev = await createEventWithHostSecret({
      name: "W2-05 C", date: "2027-03-12T19:00:00", venueId: custom.id,
    });
    await claimEvent(ev.event.id, owner.id);
    const strangerUp = await upload(custom.id, { creds: stranger.creds });
    expect(strangerUp.status).toBe(403);
    const ok = await upload(custom.id, { creds: owner.creds });
    expect(ok.status).toBe(201);
    expect((await ok.json()).venueId).toBe(custom.id);
  });

  it("photo: declared type is not trusted and EXIF is stripped before storage", async () => {
    const venueId = (await getEvent(evA.id))!.venueId!;
    const lying = await upload(venueId, {
      eventId: evA.id,
      host: evA.secret,
      bytes: new TextEncoder().encode("<html>not a photo</html>"),
      type: "image/png",
    });
    expect(lying.status).toBe(400);

    const res = await upload(venueId, {
      eventId: evA.id,
      host: evA.secret,
      bytes: jpegWithExif(),
      type: "image/jpeg",
    });
    expect(res.status).toBe(201);
    const stored = await storedPhoto(venueId);
    const decoded = Buffer.from(stored.split(",")[1], "base64").toString("latin1");
    expect(decoded).not.toContain("Exif");
    expect(decoded).not.toContain("GPS-LAT-LONG-SECRET");
    expect(decoded.charCodeAt(0)).toBe(0xff);
    expect(decoded.charCodeAt(1)).toBe(0xd8);
  });
});
