/**
 * S-22 — shorten the hold → confirm path: response-carried state.
 *
 * The hold/confirm actions used to answer with a thimbleful of state
 * ({ seat, holdExpiresAt } / { seats }), so the client re-fetched the
 * whole invite GET after each one — 4 sequential round trips for
 * tap → entry card. Now each action attaches the fresh invite payload
 * (`invite`, same shape as GET /api/invite/[token]) and the client
 * applies it instead: 2 round trips.
 *
 * Also pinned here: the keep-alive loss-mode mitigations from the
 * S-22 design (DESIGN-S22.md) — an idempotent re-hold of the guest's
 * own seat (a lost hold response + a re-tap used to answer
 * PARTY_LIMIT), and a re-confirm after a committed confirm (a lost
 * confirm response must not strand the guest).
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, closeDb } from "@/lib/db";
import { updateEventSettings } from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { POST as holdRoute } from "@/app/api/invite/[token]/hold/route";
import { POST as confirmRoute } from "@/app/api/invite/[token]/confirm/route";
import { GET as inviteGet } from "@/app/api/invite/[token]/route";
import { GET as inviteVersionGet } from "@/app/api/invite/[token]/version/route";

const mainFile = await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

let ipCounter = 0;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

function req(token: string, action: "hold" | "confirm", body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/invite/${token}/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-vercel-forwarded-for": nextIp(),
    },
    body: JSON.stringify(body),
  });
}

function getReq(token: string): NextRequest {
  return new NextRequest(`http://localhost/api/invite/${token}`, {
    headers: { "x-vercel-forwarded-for": nextIp() },
  });
}

async function post(
  route: (req: NextRequest, ctx: { params: Promise<{ token: string }> }) => Promise<Response>,
  token: string,
  action: "hold" | "confirm",
  body: unknown,
) {
  const res = await route(req(token, action, body), {
    params: Promise.resolve({ token }),
  });
  return { res, body: (await res.json()) as Record<string, unknown> };
}

describe("S-22 response-carried invite payload", () => {
  it("POST /hold returns `invite` with the tapped seat HELD, matching the GET shape", async () => {
    const event = await makeEvent(`S22 hold ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Layla", partySize: 1 }]);
    const token = guest.token!;
    const seat = (await listSeats(event.id))[0];
    const { res, body } = await post(holdRoute, token, "hold", { seatId: seat.id });
    expect(res.status).toBe(200);
    // Old fields are kept.
    expect((body.seat as { id: string }).id).toBe(seat.id);
    expect(typeof body.holdExpiresAt).toBe("string");
    // New: the fresh invite payload rides the response.
    const invite = body.invite as Record<string, unknown>;
    expect(invite).toBeDefined();
    expect((invite.guest as { id: string }).id).toBe(guest.id);
    const heldSeat = (invite.seats as { id: string; status: string; heldByGuestId: string | null }[]).find(
      (s) => s.id === seat.id,
    );
    expect(heldSeat?.status).toBe("HELD");
    expect(heldSeat?.heldByGuestId).toBe(guest.id);
    expect(Array.isArray(invite.tables)).toBe(true);
    expect(Array.isArray(invite.holdRequests)).toBe(true);
    // Same shape the GET returns for the same guest, right now.
    const getRes = await inviteGet(getReq(token), {
      params: Promise.resolve({ token }),
    });
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as Record<string, unknown>;
    expect(Object.keys(invite).sort()).toEqual(Object.keys(getBody).sort());
    expect((getBody.guest as { status: string }).status).toBe("INVITED");
  });

  it("POST /confirm returns `invite` with the guest CONFIRMED and the seat BOOKED", async () => {
    const event = await makeEvent(`S22 confirm ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Omar", partySize: 1 }]);
    const token = guest.token!;
    const seat = (await listSeats(event.id))[0];
    await post(holdRoute, token, "hold", { seatId: seat.id });
    const { res, body } = await post(confirmRoute, token, "confirm", {
      meal: "Vegetarian dish",
      note: null,
    });
    expect(res.status).toBe(200);
    expect((body.seats as unknown[]).length).toBe(1);
    const invite = body.invite as Record<string, unknown>;
    expect((invite.guest as { status: string; meal: string }).status).toBe("CONFIRMED");
    expect((invite.guest as { status: string; meal: string }).meal).toBe("Vegetarian dish");
    const booked = (invite.seats as { id: string; status: string; bookedByGuestId: string | null }[]).find(
      (s) => s.id === seat.id,
    );
    expect(booked?.status).toBe("BOOKED");
    expect(booked?.bookedByGuestId).toBe(guest.id);
  });

  it("approval mode: 202 HOLD_PENDING carries `invite` with the pending request", async () => {
    const event = await makeEvent(`S22 approval ${Date.now()}`);
    await updateEventSettings(event.id, { pickMode: "approval" });
    const [guest] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const token = guest.token!;
    const seat = (await listSeats(event.id))[0];
    const { res, body } = await post(holdRoute, token, "hold", { seatId: seat.id });
    expect(res.status).toBe(202);
    expect(body.code).toBe("HOLD_PENDING");
    const invite = body.invite as Record<string, unknown>;
    const pending = (invite.holdRequests as { status: string; seatId: string }[]).find(
      (r) => r.status === "pending",
    );
    expect(pending?.seatId).toBe(seat.id);
    // The soft-held seat shows HELD in the guest view (no holder).
    const soft = (invite.seats as { id: string; status: string; heldByGuestId: string | null }[]).find(
      (s) => s.id === seat.id,
    );
    expect(soft?.status).toBe("HELD");
    expect(soft?.heldByGuestId).toBeNull();
  });

  it("re-holding the guest's own unexpired seat is idempotent (same expiry, no PARTY_LIMIT)", async () => {
    const event = await makeEvent(`S22 rehold ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const token = guest.token!;
    const seat = (await listSeats(event.id))[0];
    const first = await post(holdRoute, token, "hold", { seatId: seat.id });
    expect(first.res.status).toBe(200);
    const second = await post(holdRoute, token, "hold", { seatId: seat.id });
    expect(second.res.status).toBe(200);
    expect(second.body.holdExpiresAt).toBe(first.body.holdExpiresAt);
    expect(
      ((second.body.seat as { holdExpiresAt: string }).holdExpiresAt),
    ).toBe(first.body.holdExpiresAt);
  });

  it("re-confirm after a committed confirm returns 200 and the guest stays CONFIRMED", async () => {
    const event = await makeEvent(`S22 reconfirm ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Karim", partySize: 1 }]);
    const token = guest.token!;
    const seat = (await listSeats(event.id))[0];
    await post(holdRoute, token, "hold", { seatId: seat.id });
    const first = await post(confirmRoute, token, "confirm", {
      meal: "Vegetarian dish",
      note: null,
    });
    expect(first.res.status).toBe(200);
    // The response was "lost" — the guest confirms again with the
    // same meal. The second confirm must not fail with NO_VALID_HOLD.
    const second = await post(confirmRoute, token, "confirm", {
      meal: "Vegetarian dish",
      note: null,
    });
    expect(second.res.status).toBe(200);
    const invite = second.body.invite as Record<string, unknown>;
    expect((invite.guest as { status: string }).status).toBe("CONFIRMED");
    expect((second.body.seats as unknown[]).length).toBe(1);
  });

  it("the payload fingerprint matches the version route, so the poller skips the trailing GET", async () => {
    const event = await makeEvent(`S22 fingerprint ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Nour", partySize: 1 }]);
    const token = guest.token!;
    const seat = (await listSeats(event.id))[0];
    const { body } = await post(holdRoute, token, "hold", { seatId: seat.id });
    const invite = body.invite as Record<string, unknown>;
    const fp = invite.fingerprint as { version: string; guestStatus: string; requestsVersion: string };
    expect(typeof fp.version).toBe("string");
    expect(fp.guestStatus).toBe("INVITED");
    expect(typeof fp.requestsVersion).toBe("string");
    // The version route, asked right after, must agree exactly —
    // the client trusts this triple to skip its next re-fetch, so a
    // mismatch here would mean a missed live update.
    const versionRes = await inviteVersionGet(getReq(token), {
      params: Promise.resolve({ token }),
    });
    expect(versionRes.status).toBe(200);
    const versionBody = (await versionRes.json()) as {
      version: string;
      guestStatus: string;
      requestsVersion: string;
    };
    expect(fp.version).toBe(versionBody.version);
    expect(fp.guestStatus).toBe(versionBody.guestStatus);
    expect(fp.requestsVersion).toBe(versionBody.requestsVersion);
  });

  it("GET /invite/[token] is unchanged after the payload refactor", async () => {
    const event = await makeEvent(`S22 get ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Mona", partySize: 1 }]);
    const token = guest.token!;
    const res = await inviteGet(getReq(token), {
      params: Promise.resolve({ token }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    // O5 adds "organizer" (the effective organizer identity, null
    // when the event has no claimed organizer) — the payload
    // contract otherwise stays exactly as the refactor left it.
    expect(Object.keys(body).sort()).toEqual([
      "event",
      "fingerprint",
      "guest",
      "holdRequests",
      "organizer",
      "seats",
      "tables",
      "venue",
    ]);
    expect((body.guest as { id: string }).id).toBe(guest.id);
    expect((body.seats as unknown[]).length).toBeGreaterThan(0);
  });
});
