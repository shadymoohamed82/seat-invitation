/**
 * Wave 6, Worker K — UI error behaviour.
 *
 * The dashboard used to fire mutations and ignore the response:
 * `applySuggestion` looped over a suggestion's seats, POSTing one
 * assign per seat and never checking `res.ok` — a seat taken a second
 * earlier left a partial result with no feedback at all. `guestAction`
 * (approve / remove / remind / …) did the same, and even ticked the
 * "reminded" checkmark when the remind call had failed. `confirmVipAssign`,
 * `doSwap`, `patchSettings` and `assignOne` crashed the tap with an
 * unhandled rejection when the request never reached the server
 * (offline) or the error body was not JSON.
 *
 * This file pins the fixed behaviour at the three levels the harness
 * allows (the repo has no DOM test setup — no jsdom, no
 * testing-library — so the rendered result is the coordinator's
 * verify:screens pass, as for every other UI test):
 *
 * 1. Pure: `applySuggestionNotice` — the per-seat result → notice
 *    mapping the hook now uses. All applied → no notice; none applied
 *    → the shared noticeForCode copy; some applied → a PARTIAL notice
 *    naming the seated seats and the failed seats, never a success
 *    and never "Nothing was saved" when seats were seated.
 * 2. Structural (regression — FAILS on the old code): the hook's
 *    `applySuggestion` and `guestAction` check every response and
 *    surface failures through the shared notice; the reminded tick
 *    only moves after a confirmed success.
 * 3. Route-level integration: the failure modes the UI must surface
 *    actually happen with the codes the UI maps — assign 409
 *    SEAT_UNAVAILABLE (the partial-apply trigger), host-gate 403s,
 *    guest-action 403/404, decline/rejoin/change-meal failures and
 *    successes, and a tripped rate-limit bucket answering 429
 *    RATE_LIMITED. Offline itself is a client-side fetch throw, so
 *    it is covered in (1) as status 0 and in (2) as the try/catch
 *    around every hostFetch in the hook.
 *
 * SCOPE NOTE — decline/rejoin: the guest-side `decline()` and
 * `rejoin()` in src/components/invite/useInviteFlow.ts still ignore
 * their responses and move the UI to the "declined" / "invite" step
 * even when the API fails. That file is NOT this worker's (only
 * useDashboard.ts / Dashboard.tsx are), so it is NOT fixed here —
 * but the routes below prove the API side is honest (a bad token
 * 400s, an unknown token 404s, a real decline 200s and is
 * idempotent), so the remaining work is purely the UI half and is
 * flagged to the coordinator for the worker that owns InviteFlow.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { dicts } from "@/lib/i18n";
import { noticeForCode } from "@/lib/error-ui";
import {
  applySuggestionNotice,
  type ApplySeatAttempt,
} from "@/components/dashboard/useDashboard";
import { listSeats } from "@/features/seating";
import { createEventWithHostSecret } from "@/features/events";
import { getGuestById, saveGuests } from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import { newToken } from "@/lib/tokens";
import {
  POST as postAssign,
  DELETE as deleteAssign,
} from "@/app/api/events/[id]/assign/route";
import { PATCH as patchGuest } from "@/app/api/events/[id]/guests/[guestId]/route";
import { POST as postDecline } from "@/app/api/invite/[token]/decline/route";
import { POST as postRejoin } from "@/app/api/invite/[token]/rejoin/route";
import { POST as postChange } from "@/app/api/invite/[token]/change/route";

await useTempDb();

// One IP per request (the Vercel edge headers — see auth-matrix.test.ts):
// fresh identities never trip a bucket by accident.
let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

function req(
  method: string,
  url: string,
  opts: { ip?: string; body?: unknown; hostSecret?: string | null } = {},
): NextRequest {
  const ip = opts.ip ?? nextIp();
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": ip,
    "x-forwarded-for": ip,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const fullUrl =
    opts.hostSecret !== undefined && opts.hostSecret !== null
      ? `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(opts.hostSecret)}`
      : url;
  return new NextRequest(new URL(fullUrl), {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

const eventParams = (id: string) => ({ params: Promise.resolve({ id }) });
const tokenParams = (token: string) => ({
  params: Promise.resolve({ token }),
});

async function makeHostEvent() {
  const { event, hostSecret } = await createEventWithHostSecret({
    name: `UI errors ${Date.now()}-${Math.random()}`,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  return { event, hostSecret };
}

async function confirmGuest(eventId: string, name: string, meal = "Meat dish") {
  const [g] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  const free = (await listSeats(eventId)).filter((s) => s.status === "FREE");
  await holdSeat(g.id, free[0].id);
  await confirmBooking(g.id, meal, null);
  return g;
}

// ---------------------------------------------------------------------------
// 1. Pure: applySuggestionNotice
// ---------------------------------------------------------------------------

describe("applySuggestionNotice — the suggestion result, honestly", () => {
  const ok = (label: string): ApplySeatAttempt => ({ label, ok: true });
  const fail = (
    label: string,
    code: string,
    status: number,
  ): ApplySeatAttempt => ({ label, ok: false, code, status });

  it("all seats applied → no notice at all (silent success, as before)", () => {
    expect(
      applySuggestionNotice(dicts.en, [ok("T-01 · 1"), ok("T-01 · 2")]),
    ).toBeNull();
    expect(applySuggestionNotice(dicts.en, [])).toBeNull();
  });

  it("partial 409: the shared seat-taken copy, naming the seated AND the failed seats", () => {
    const notice = applySuggestionNotice(dicts.en, [
      ok("T-01 · 1"),
      fail("T-01 · 2", "SEAT_UNAVAILABLE", 409),
    ]);
    expect(notice).not.toBeNull();
    // Title + action are the shared copy for the failure kind.
    expect(notice!.title).toBe(dicts.en.seatTakenTitle);
    expect(notice!.action).toBe(dicts.en.seatTakenNext);
    // The reason names both sides — the host never guesses which half
    // happened — and never claims nothing was saved.
    expect(notice!.reason).toContain("T-01 · 1");
    expect(notice!.reason).toContain("T-01 · 2");
    expect(notice!.reason).toContain(dicts.en.bulkApplied);
    expect(notice!.reason).not.toContain(dicts.en.errorWhy);
  });

  it("nothing applied → exactly the shared noticeForCode copy, unchanged", () => {
    const attempts = [fail("T-01 · 1", "SEAT_UNAVAILABLE", 409)];
    expect(applySuggestionNotice(dicts.en, attempts)).toEqual(
      noticeForCode(dicts.en, "SEAT_UNAVAILABLE", 409),
    );
  });

  it("partial 429: the rate-limit title, still naming which seats were seated", () => {
    const notice = applySuggestionNotice(dicts.en, [
      ok("T-01 · 1"),
      fail("T-01 · 2", "RATE_LIMITED", 429),
      fail("T-01 · 3", "RATE_LIMITED", 429),
    ]);
    expect(notice!.title).toBe(dicts.en.rateLimitedTitle);
    expect(notice!.action).toBe(dicts.en.rateLimitedNext);
    expect(notice!.reason).toContain("T-01 · 1");
    expect(notice!.reason).toContain("T-01 · 2");
    expect(notice!.reason).toContain("T-01 · 3");
  });

  it("partial offline (status 0): generic title, but the reason still says which seats were seated", () => {
    const notice = applySuggestionNotice(dicts.en, [
      ok("T-01 · 1"),
      ok("T-01 · 2"),
      { label: "T-01 · 3", ok: false, status: 0 },
    ]);
    expect(notice!.title).toBe(dicts.en.errorTitle);
    // "Nothing was saved" would be false — two seats WERE seated.
    expect(notice!.reason).not.toContain(dicts.en.errorWhy);
    expect(notice!.reason).toContain("T-01 · 1");
    expect(notice!.reason).toContain("T-01 · 3");
    expect(notice!.action).toBe(dicts.en.errorNext);
  });

  it("total offline (status 0, nothing applied) → the shared generic copy", () => {
    expect(
      applySuggestionNotice(dicts.en, [{ label: "T-01 · 1", ok: false, status: 0 }]),
    ).toEqual(noticeForCode(dicts.en, undefined, 0));
  });

  it("Arabic partial: Arabic words only — the seated line and the seat labels, no English", () => {
    const notice = applySuggestionNotice(dicts.ar, [
      ok("T-01 · 1"),
      fail("T-01 · 2", "SEAT_UNAVAILABLE", 409),
    ]);
    expect(notice!.title).toBe(dicts.ar.seatTakenTitle);
    expect(notice!.reason).toContain(dicts.ar.bulkApplied);
    expect(notice!.reason).not.toContain("Seated");
    expect(notice!.reason).toContain("T-01 · 1");
    expect(notice!.reason).toContain("T-01 · 2");
  });
});

// ---------------------------------------------------------------------------
// 2. Structural regression — FAILS on the old hook, PASSES after the fix
// ---------------------------------------------------------------------------

describe("useDashboard — every mutation checks its response (regression)", () => {
  const hook = fs.readFileSync(
    path.resolve("src/components/dashboard/useDashboard.ts"),
    "utf8",
  );
  const composer = fs.readFileSync(
    path.resolve("src/components/Dashboard.tsx"),
    "utf8",
  );

  /** The body of one hook function, from its declaration to the next. */
  function fnBody(startMarker: string, endMarker: string): string {
    const start = hook.indexOf(startMarker);
    expect(start, startMarker).toBeGreaterThanOrEqual(0);
    const end = hook.indexOf(endMarker, start);
    expect(end, endMarker).toBeGreaterThan(start);
    return hook.slice(start, end);
  }

  it("applySuggestion checks every assign response and surfaces failures through the shared notice", () => {
    const body = fnBody(
      "async function applySuggestion",
      "async function doSwap",
    );
    expect(body).toContain("res.ok");
    expect(body).toContain("setNotice(");
    expect(body).toContain("applySuggestionNotice(");
    // A rate limit stops the loop instead of hammering the bucket.
    expect(body).toContain("429");
    // An offline throw mid-loop is caught, not an unhandled rejection.
    expect(body).toContain("catch");
  });

  it("guestAction checks the PATCH response and only moves state on success", () => {
    const body = fnBody(
      "async function guestAction",
      "function onSeatClick",
    );
    expect(body).toContain("res.ok");
    expect(body).toContain("setNotice(");
    // The reminded tick must come AFTER the ok-check — on the old
    // code it moved unconditionally, even when the remind had failed.
    expect(body.indexOf("res.ok")).toBeLessThan(body.indexOf("setReminded"));
    expect(body).toContain("catch");
  });

  it("VIP assign, swap, settings patch and single assign never crash a tap offline or on a non-JSON error body", () => {
    for (const [start, end] of [
      ["async function confirmVipAssign", "async function assignOne"],
      ["async function doSwap", "const theme = data"],
      ["async function patchSettings", "async function guestAction"],
      ["async function assignOne", "function pickAssignGuest"],
    ] as const) {
      const body = fnBody(start, end);
      expect(body, start).toContain("catch");
    }
    // The two handlers that used to parse the error body unguarded
    // now tolerate a non-JSON body.
    expect(
      fnBody("async function confirmVipAssign", "async function assignOne"),
    ).toContain(".catch(() => ({}))");
    expect(fnBody("async function doSwap", "const theme = data")).toContain(
      ".catch(() => ({}))",
    );
  });

  it("the composer still renders the hook's notice, so a failure can actually reach the screen", () => {
    expect(composer).toContain("d.notice");
    expect(composer).toContain("ErrorNotice");
  });
});

// ---------------------------------------------------------------------------
// 3. Route-level integration — the failure modes the UI must surface
// ---------------------------------------------------------------------------

describe("assign — the partial-apply trigger and the host gate", () => {
  it("a seat taken a second earlier answers 409 SEAT_UNAVAILABLE (the failure applySuggestion used to swallow)", async () => {
    const { event, hostSecret } = await makeHostEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "First", partySize: 1 },
      { name: "Second", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    const first = await postAssign(
      req("POST", `http://localhost/api/events/${event.id}/assign`, {
        body: { guestId: a.id, seatId: seat.id },
        hostSecret,
      }),
      eventParams(event.id),
    );
    expect(first.status).toBe(200);
    const second = await postAssign(
      req("POST", `http://localhost/api/events/${event.id}/assign`, {
        body: { guestId: b.id, seatId: seat.id },
        hostSecret,
      }),
      eventParams(event.id),
    );
    expect(second.status).toBe(409);
    expect((await second.json()).code).toBe("SEAT_UNAVAILABLE");
  });

  it("assign without the host secret is 403 — never a silent success", async () => {
    const { event } = await makeHostEvent();
    const [g] = await saveGuests(event.id, [{ name: "NoLink", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    const res = await postAssign(
      req("POST", `http://localhost/api/events/${event.id}/assign`, {
        body: { guestId: g.id, seatId: seat.id },
      }),
      eventParams(event.id),
    );
    expect(res.status).toBe(403);
  });

  it("unassign without the host secret is 403; with it, 200 and the seat is free again", async () => {
    const { event, hostSecret } = await makeHostEvent();
    const [g] = await saveGuests(event.id, [{ name: "Seated", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    const assigned = await postAssign(
      req("POST", `http://localhost/api/events/${event.id}/assign`, {
        body: { guestId: g.id, seatId: seat.id },
        hostSecret,
      }),
      eventParams(event.id),
    );
    expect(assigned.status).toBe(200);
    const denied = await deleteAssign(
      req("DELETE", `http://localhost/api/events/${event.id}/assign`, {
        body: { seatId: seat.id },
      }),
      eventParams(event.id),
    );
    expect(denied.status).toBe(403);
    const freed = await deleteAssign(
      req("DELETE", `http://localhost/api/events/${event.id}/assign`, {
        body: { seatId: seat.id },
        hostSecret,
      }),
      eventParams(event.id),
    );
    expect(freed.status).toBe(200);
    expect(
      (await listSeats(event.id)).find((s) => s.id === seat.id)?.status,
    ).toBe("FREE");
  });

  it("the booking bucket trips: 21 assigns from one IP, the 21st is 429 RATE_LIMITED", async () => {
    const { event, hostSecret } = await makeHostEvent();
    const ip = nextIp();
    let lastStatus = 0;
    let lastBody: { code?: string } = {};
    for (let i = 0; i < 21; i++) {
      const res = await postAssign(
        req("POST", `http://localhost/api/events/${event.id}/assign`, {
          body: {},
          hostSecret,
          ip,
        }),
        eventParams(event.id),
      );
      lastStatus = res.status;
      lastBody = await res.json().catch(() => ({}));
    }
    // The first 20 are validation 400s (empty body); the 21st hits
    // the booking bucket — the 429 the dashboard's notice must show.
    expect(lastStatus).toBe(429);
    expect(lastBody.code).toBe("RATE_LIMITED");
  });
});

describe("guest actions — approve / remind / remove need the host link and a real guest", () => {
  it("approve without the host secret is 403; with it, 200", async () => {
    const { event, hostSecret } = await makeHostEvent();
    const [g] = await saveGuests(event.id, [{ name: "Waiting", partySize: 1 }]);
    const denied = await patchGuest(
      req("PATCH", `http://localhost/api/events/${event.id}/guests/${g.id}`, {
        body: { action: "approve" },
      }),
      { params: Promise.resolve({ id: event.id, guestId: g.id }) },
    );
    expect(denied.status).toBe(403);
    const ok = await patchGuest(
      req("PATCH", `http://localhost/api/events/${event.id}/guests/${g.id}`, {
        body: { action: "approve" },
        hostSecret,
      }),
      { params: Promise.resolve({ id: event.id, guestId: g.id }) },
    );
    expect(ok.status).toBe(200);
  });

  it("an unknown guest is 404, and remind with the host link is 200", async () => {
    const { event, hostSecret } = await makeHostEvent();
    const missing = await patchGuest(
      req("PATCH", `http://localhost/api/events/${event.id}/guests/no-such-guest`, {
        body: { action: "approve" },
        hostSecret,
      }),
      { params: Promise.resolve({ id: event.id, guestId: "no-such-guest" }) },
    );
    expect(missing.status).toBe(404);
    const [g] = await saveGuests(event.id, [{ name: "Quiet", partySize: 1 }]);
    const reminded = await patchGuest(
      req("PATCH", `http://localhost/api/events/${event.id}/guests/${g.id}`, {
        body: { action: "remind" },
        hostSecret,
      }),
      { params: Promise.resolve({ id: event.id, guestId: g.id }) },
    );
    expect(reminded.status).toBe(200);
    expect((await reminded.json()).reminded).toBe(true);
  });
});

describe("invite decline / rejoin — the API half is honest", () => {
  it("a malformed token 400s INVALID_TOKEN; an unknown well-formed token 404s", async () => {
    const bad = await postDecline(
      req("POST", "http://localhost/api/invite/!!!/decline"),
      tokenParams("!!!"),
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).code).toBe("INVALID_TOKEN");
    const unknownToken = newToken();
    const unknown = await postDecline(
      req("POST", `http://localhost/api/invite/${unknownToken}/decline`),
      tokenParams(unknownToken),
    );
    expect(unknown.status).toBe(404);
  });

  it("a real decline 200s and frees the guest; a repeat decline 200s too (idempotent — the step change is honest)", async () => {
    const event = await makeEvent(`Decline ${Date.now()}-${Math.random()}`);
    const [g] = await saveGuests(event.id, [{ name: "Leaver", partySize: 1 }]);
    const token = (await getGuestById(g.id))!.token!;
    const first = await postDecline(
      req("POST", `http://localhost/api/invite/${token}/decline`),
      tokenParams(token),
    );
    expect(first.status).toBe(200);
    expect((await first.json()).declined).toBe(true);
    expect((await getGuestById(g.id))?.status).toBe("DECLINED");
    const again = await postDecline(
      req("POST", `http://localhost/api/invite/${token}/decline`),
      tokenParams(token),
    );
    expect(again.status).toBe(200);
  });

  it("rejoin is a no-op 200 for a guest who never declined, and restores a declined guest to INVITED", async () => {
    const event = await makeEvent(`Rejoin ${Date.now()}-${Math.random()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Staying", partySize: 1 },
      { name: "Returning", partySize: 1 },
    ]);
    const tokenA = (await getGuestById(a.id))!.token!;
    const noop = await postRejoin(
      req("POST", `http://localhost/api/invite/${tokenA}/rejoin`),
      tokenParams(tokenA),
    );
    expect(noop.status).toBe(200);
    expect((await getGuestById(a.id))?.status).toBe("INVITED");
    const tokenB = (await getGuestById(b.id))!.token!;
    await postDecline(
      req("POST", `http://localhost/api/invite/${tokenB}/decline`),
      tokenParams(tokenB),
    );
    expect((await getGuestById(b.id))?.status).toBe("DECLINED");
    const back = await postRejoin(
      req("POST", `http://localhost/api/invite/${tokenB}/rejoin`),
      tokenParams(tokenB),
    );
    expect(back.status).toBe(200);
    expect((await getGuestById(b.id))?.status).toBe("INVITED");
  });
});

describe("invite change seat / meal — failures refuse with a code, successes land", () => {
  it("a meal that is not on the menu 400s; a meal-only change 200s and updates the meal", async () => {
    const event = await makeEvent(`Change meal ${Date.now()}-${Math.random()}`);
    const g = await confirmGuest(event.id, "Eater");
    const token = (await getGuestById(g.id))!.token!;
    const badMeal = await postChange(
      req("POST", `http://localhost/api/invite/${token}/change`, {
        body: { seatIds: [], meal: "Not on the menu" },
      }),
      tokenParams(token),
    );
    expect(badMeal.status).toBe(400);
    const ok = await postChange(
      req("POST", `http://localhost/api/invite/${token}/change`, {
        body: { seatIds: [], meal: "Vegetarian dish" },
      }),
      tokenParams(token),
    );
    expect(ok.status).toBe(200);
    expect((await getGuestById(g.id))?.meal).toBe("Vegetarian dish");
  });

  it("a change onto a taken seat 409s SEAT_UNAVAILABLE and the guest keeps their old seat", async () => {
    const event = await makeEvent(`Change seat ${Date.now()}-${Math.random()}`);
    const g = await confirmGuest(event.id, "Mover");
    const other = await confirmGuest(event.id, "Sitter");
    const token = (await getGuestById(g.id))!.token!;
    const before = (await listSeats(event.id)).find(
      (s) => s.bookedByGuestId === g.id,
    )!;
    const taken = (await listSeats(event.id)).find(
      (s) => s.bookedByGuestId === other.id,
    )!;
    const res = await postChange(
      req("POST", `http://localhost/api/invite/${token}/change`, {
        body: { seatIds: [taken.id], meal: "Meat dish" },
      }),
      tokenParams(token),
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("SEAT_UNAVAILABLE");
    expect(
      (await listSeats(event.id)).filter((s) => s.bookedByGuestId === g.id),
    ).toHaveLength(1);
    expect(
      (await listSeats(event.id)).find((s) => s.bookedByGuestId === g.id)?.id,
    ).toBe(before.id);
  });
});

describe("noticeForCode — the offline backstop", () => {
  it("a request that never reached the server (status 0) maps to the shared generic copy, never empty", () => {
    for (const lang of ["en", "ar"] as const) {
      const notice = noticeForCode(dicts[lang], undefined, 0);
      expect(notice.title).toBe(dicts[lang].errorTitle);
      expect(notice.action).toBe(dicts[lang].errorNext);
      expect(notice.reason).toBeTruthy();
    }
  });
});
