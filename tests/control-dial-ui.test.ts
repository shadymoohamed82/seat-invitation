/**
 * v2.8 Wave 2 — control dial UI (§c.6 proof test, API level).
 *
 * The proof, end to end: switch an event to Approval → a guest
 * requests a seat → a second guest cannot take it (soft-held: the
 * second request for the same seat is refused) → the host
 * bulk-approves clean → the first guest's hold exists, a request
 * whose seat was taken meanwhile is declined WITH a reason → the
 * guest sees the denial through the requests fingerprint (the seat
 * never changed, so the hall version does not move) → the guest
 * picks another seat. Then switch back to Instant with a pending
 * queue → the host picks a disposition and the queue empties.
 *
 * Plus: the 202 HOLD_PENDING shape, the soft-held seat showing as
 * held in the guest view, auto-approve-clean, bulk approve-all vs
 * approve-clean on flagged requests, and the deadline sweep.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getEvent, listSeats, updateEventSettings } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import { BookingError, assignSeatToGuest } from "@/lib/booking";
import { addKeepApart } from "@/lib/keep-apart";
import { addSeatingRule } from "@/lib/seating-rules";
import { provisionHostSecret } from "@/lib/host-auth";
import {
  createHoldRequest,
  decideBulk,
  decideHoldRequest,
  flagHoldRequest,
  getHoldRequest,
  listHoldRequests,
  listHoldRequestsForGuest,
  requestsVersion,
  sweepDeadlineRequests,
} from "@/lib/hold-requests";
import { POST as holdRoute } from "@/app/api/invite/[token]/hold/route";
import { GET as inviteGet } from "@/app/api/invite/[token]/route";
import { GET as inviteVersionGet } from "@/app/api/invite/[token]/version/route";
import {
  GET as approvalsGet,
  POST as approvalsPost,
} from "@/app/api/events/[id]/approvals/route";

useTempDb();

function approvalEvent(name: string) {
  const event = makeEvent(`${name} ${Date.now()}-${Math.random()}`);
  updateEventSettings(event.id, { pickMode: "approval" });
  expect(getEvent(event.id)?.pickMode).toBe("approval");
  return event;
}

/** Seats grouped by table label, so tests can pick two tables. */
function seatsByTable(eventId: string) {
  const byTable = new Map<string, ReturnType<typeof listSeats>>();
  for (const s of listSeats(eventId)) {
    const arr = byTable.get(s.tableLabel) ?? [];
    arr.push(s);
    byTable.set(s.tableLabel, arr);
  }
  return [...byTable.entries()];
}

function holdReq(method: string, token: string, body?: unknown) {
  return new NextRequest(new URL(`http://localhost/api/invite/${token}/hold`), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function approvalsReq(
  method: string,
  eventId: string,
  secret: string | null,
  body?: unknown,
) {
  const url = `http://localhost/api/events/${eventId}/approvals${secret ? `?host=${secret}` : ""}`;
  return new NextRequest(new URL(url), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("control dial UI proof (§c.6)", () => {
  it("approval → request → second guest refused (soft-held) → bulk approve-clean → first guest holds it", () => {
    const event = approvalEvent("Proof");
    const [dana, omar] = saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seat = listSeats(event.id)[0];
    const req = createHoldRequest(dana.id, seat.id);
    expect(req.status).toBe("pending");
    // The seat is soft-held while it waits: the second guest cannot
    // take it — their request for the same seat is refused at once.
    expect(() => createHoldRequest(omar.id, seat.id)).toThrow(BookingError);
    try {
      createHoldRequest(omar.id, seat.id);
      expect.unreachable();
    } catch (err) {
      expect((err as BookingError).code).toBe("SEAT_HELD");
    }
    const bulk = decideBulk(event.id, "approve-clean");
    expect(bulk).toEqual({ approved: 1, declined: 0, blocked: 0, leftPending: 0 });
    const held = listSeats(event.id).find((s) => s.id === seat.id)!;
    expect(held.status).toBe("HELD");
    expect(held.heldByGuestId).toBe(dana.id);
    expect(getHoldRequest(event.id, req.id)?.status).toBe("approved");
    expect(listHoldRequests(event.id, "pending")).toHaveLength(0);
  });

  it("a request whose seat was taken meanwhile is declined with a reason, visible via the requests fingerprint", () => {
    const event = approvalEvent("Taken");
    const [dana, omar, sara] = saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = seatsByTable(event.id);
    const req = createHoldRequest(dana.id, tableA[0].id);
    // The host seats someone else at that seat before deciding.
    assignSeatToGuest(event.id, omar.id, tableA[0].id);
    const before = requestsVersion(event.id);
    const bulk = decideBulk(event.id, "approve-clean");
    expect(bulk.approved).toBe(0);
    expect(bulk.declined).toBe(1);
    const decided = getHoldRequest(event.id, req.id)!;
    expect(decided.status).toBe("denied");
    expect(decided.reason).toMatch(/taken|Seat/i);
    // The denial changed NO seat, so the hall version does not move —
    // but the requests fingerprint does, so the waiting guest's 3s
    // poller re-fetches and learns of the denial within one cycle.
    expect(requestsVersion(event.id)).not.toBe(before);
    // The guest's own view carries the denial + reason, and nothing
    // of anyone else's.
    const own = listHoldRequestsForGuest(event.id, dana.id);
    expect(own).toHaveLength(1);
    expect(own[0].status).toBe("denied");
    expect(own[0].reason).toBe(decided.reason);
    expect(listHoldRequestsForGuest(event.id, sara.id)).toHaveLength(0);
    // A single decline with a host-written reason stores it too.
    const req2 = createHoldRequest(sara.id, tableB[0].id);
    const declined = decideHoldRequest(event.id, req2.id, false, "That table is reserved for another group");
    expect(declined.request.status).toBe("denied");
    expect(declined.request.reason).toBe("That table is reserved for another group");
    // The declined guest picks another seat — their invitation is
    // still open.
    const req3 = createHoldRequest(sara.id, tableB[1].id);
    expect(req3.status).toBe("pending");
  });

  it("switch back to Instant with a pending queue → disposition empties the queue", () => {
    const event = approvalEvent("SwitchBack");
    const [dana, omar] = saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seats = listSeats(event.id);
    createHoldRequest(dana.id, seats[0].id);
    createHoldRequest(omar.id, seats[1].id);
    expect(listHoldRequests(event.id, "pending")).toHaveLength(2);
    updateEventSettings(event.id, { pickMode: "instant" });
    expect(getEvent(event.id)?.pickMode).toBe("instant");
    // The Settings disposition for "approve the clean ones now,
    // decline the rest": approve-clean, then decline-all the rest.
    const clean = decideBulk(event.id, "approve-clean");
    expect(clean.approved).toBe(2);
    expect(clean.leftPending).toBe(0);
    // And a queue with flagged leftovers empties the same way:
    const [sara] = saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    updateEventSettings(event.id, { pickMode: "approval" });
    createHoldRequest(sara.id, seats[2].id);
    updateEventSettings(event.id, { pickMode: "instant" });
    const declined = decideBulk(event.id, "decline-all", "The dinner is now instant — please pick your seat again");
    expect(declined.declined).toBe(1);
    expect(listHoldRequests(event.id, "pending")).toHaveLength(0);
  });

  it("hold route answers 202 HOLD_PENDING; invite GET shows the soft-held seat and the guest's own request; version carries the fingerprint", async () => {
    const event = approvalEvent("Route202");
    const [dana] = saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    const res = await holdRoute(
      holdReq("POST", dana.token!, { seatId: seat.id }),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.code).toBe("HOLD_PENDING");
    expect(body.requestId).toBeTruthy();
    expect(body.request.tableLabel).toBe(seat.tableLabel);
    expect(body.request.seatLabel).toBe(seat.label);
    // The guest view shows the requested seat as held (presentation
    // overlay — the row itself stays FREE) and the guest's own
    // pending request, and nothing else's.
    const invite = await inviteGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    expect(invite.status).toBe(200);
    const payload = await invite.json();
    const shown = payload.seats.find((s: { id: string }) => s.id === seat.id);
    expect(shown.status).toBe("HELD");
    expect(payload.holdRequests).toHaveLength(1);
    expect(payload.holdRequests[0].status).toBe("pending");
    // The version fingerprint is present, and it moves on decision.
    const v1 = await inviteVersionGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}/version`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    const v1body = await v1.json();
    expect(typeof v1body.requestsVersion).toBe("string");
    decideHoldRequest(event.id, body.requestId, false, "No longer available");
    const v2 = await inviteVersionGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}/version`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    const v2body = await v2.json();
    expect(v2body.requestsVersion).not.toBe(v1body.requestsVersion);
    // After the denial the invite GET carries the denied request, so
    // the waiting screen can show the decline copy + reason.
    const invite2 = await inviteGet(
      new NextRequest(new URL(`http://localhost/api/invite/${dana.token}`)),
      { params: Promise.resolve({ token: dana.token! }) },
    );
    const payload2 = await invite2.json();
    expect(payload2.holdRequests[0].status).toBe("denied");
    expect(payload2.holdRequests[0].reason).toBe("No longer available");
  });

  it("deadline sweep denies pending requests after the numbers deadline", () => {
    const event = approvalEvent("Sweep");
    const [dana] = saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    const req = createHoldRequest(dana.id, seat.id);
    expect(sweepDeadlineRequests(event.id)).toBe(0);
    updateEventSettings(event.id, {
      numbersDeadline: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(sweepDeadlineRequests(event.id)).toBe(1);
    const decided = getHoldRequest(event.id, req.id)!;
    expect(decided.status).toBe("denied");
    expect(decided.reason).toBe("numbers deadline passed");
    expect(listHoldRequests(event.id, "pending")).toHaveLength(0);
    expect(sweepDeadlineRequests(event.id)).toBe(0);
  });

  it("auto-approve-clean approves a clean pick at once and leaves a flagged pick waiting", () => {
    const event = approvalEvent("AutoClean");
    updateEventSettings(event.id, { autoApproveClean: true });
    expect(getEvent(event.id)?.autoApproveClean).toBe(true);
    const [dana, omar, sara] = saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = seatsByTable(event.id);
    // A clean pick is approved at creation — the guest never waits.
    const clean = createHoldRequest(dana.id, tableA[0].id);
    expect(clean.status).toBe("approved");
    expect(clean.holdExpiresAt).toBeTruthy();
    expect(listSeats(event.id).find((s) => s.id === tableA[0].id)?.status).toBe("HELD");
    // A soft-flagged pick waits: Omar must sit with Sara, who is
    // booked at table A, so Omar's pick at table B bends the rule.
    assignSeatToGuest(event.id, sara.id, tableA[1].id);
    addSeatingRule(event.id, "must_together", omar.id, sara.id);
    const flagged = createHoldRequest(omar.id, tableB[0].id);
    expect(flagged.status).toBe("pending");
    expect(flagHoldRequest(event.id, omar.id, tableB[0].id).soft).toBe(true);
    expect(listHoldRequests(event.id, "pending")).toHaveLength(1);
  });

  it("bulk approve-clean leaves flagged requests; approve-all approves soft ones but declines hard-blocked ones", () => {
    const event = approvalEvent("BulkFlags");
    const [dana, omar, sara, layla] = saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
      { name: "Sara", partySize: 1 },
      { name: "Layla", partySize: 1 },
    ]);
    const [[, tableA], [, tableB]] = seatsByTable(event.id);
    // Dana requests table A; then Omar — kept apart from Dana — is
    // booked at table A by the host, so Dana's request is hard-blocked.
    const danaReq = createHoldRequest(dana.id, tableA[0].id);
    addKeepApart(event.id, dana.id, omar.id);
    assignSeatToGuest(event.id, omar.id, tableA[1].id);
    expect(flagHoldRequest(event.id, dana.id, tableA[0].id).hard).toBe(true);
    // Sara's pick at table B is soft-flagged (must sit with Layla,
    // booked at table A).
    assignSeatToGuest(event.id, layla.id, tableA[2].id);
    addSeatingRule(event.id, "must_together", sara.id, layla.id);
    const saraReq = createHoldRequest(sara.id, tableB[0].id);
    expect(flagHoldRequest(event.id, sara.id, tableB[0].id).soft).toBe(true);
    const clean = decideBulk(event.id, "approve-clean");
    expect(clean.approved).toBe(0);
    expect(clean.leftPending).toBe(2);
    const all = decideBulk(event.id, "approve-all");
    expect(all.approved).toBe(1);
    expect(all.declined).toBe(1);
    expect(all.blocked).toBe(1);
    expect(all.leftPending).toBe(0);
    expect(getHoldRequest(event.id, saraReq.id)?.status).toBe("approved");
    expect(getHoldRequest(event.id, danaReq.id)?.status).toBe("denied");
    expect(getHoldRequest(event.id, danaReq.id)?.reason).toMatch(/apart/i);
  });

  it("approvals route: bulk decide is host-gated and reports counts; single decide stores the reason", async () => {
    const event = approvalEvent("RouteBulk");
    const secret = provisionHostSecret(event.id)!;
    const [dana, omar] = saveGuests(event.id, [
      { name: "Dana", partySize: 1 },
      { name: "Omar", partySize: 1 },
    ]);
    const seats = listSeats(event.id);
    const req1 = createHoldRequest(dana.id, seats[0].id);
    createHoldRequest(omar.id, seats[1].id);
    // No host secret → 403, on both shapes.
    const noHost = await approvalsPost(
      approvalsReq("POST", event.id, null, { bulk: "approve-clean" }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(noHost.status).toBe(403);
    // Bulk approve-clean with the host secret.
    const bulkRes = await approvalsPost(
      approvalsReq("POST", event.id, secret, { bulk: "approve-clean" }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(bulkRes.status).toBe(200);
    const bulkBody = await bulkRes.json();
    expect(bulkBody.approved).toBe(2);
    expect(bulkBody.leftPending).toBe(0);
    // The GET carries the flags shape the queue renders.
    const getRes = await approvalsGet(
      approvalsReq("GET", event.id, secret),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.pickMode).toBe("approval");
    expect(getBody.holdRequests).toHaveLength(0);
    // Single decide with a reason stores it on the request.
    const [sara] = saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const req2 = createHoldRequest(sara.id, seats[2].id);
    const single = await approvalsPost(
      approvalsReq("POST", event.id, secret, {
        requestId: req2.id,
        approve: false,
        reason: "That table is reserved for another group",
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(single.status).toBe(200);
    expect(getHoldRequest(event.id, req2.id)?.reason).toBe(
      "That table is reserved for another group",
    );
    expect(req1.id).toBeTruthy();
  });
});
