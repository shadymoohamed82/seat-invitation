/**
 * Slice D — full journeys end-to-end (comprehensive engineering round).
 *
 * Not isolated units: each test walks a whole persona journey through
 * the REAL route handlers against a scratch DB, flags OFF (today's
 * shipped product):
 *  1. Organizer flagship + guest + door: register → create (hall,
 *     meals, private links, QR) → guests → settings edit + section
 *     editor (add/remove/reorder) → guest seal payload → hold →
 *     RSVP + meal → change booking → entry card → door credential +
 *     PIN → QR scan → duplicate scan (entry time, no double entry)
 *     → walk-in → offline outbox sync → attendance/manage counts.
 *  2. Confirmation-only wedding: one general link, no hall, no
 *     meals, no QR — approval waiting state, host approves, guest
 *     confirms to the simple-confirmation end.
 *  3. Hall view + 3D offer, no QR: venue set, seating off, name-list
 *     — guest sees the hall, picks nothing, confirms, no QR shape.
 *  4. Month later: returning organizer duplicates/repeats the night
 *     (copy in their own account list, ceremony sections carried,
 *     guests as names only); post-event guest thank-you/keepsake;
 *     late reply refused calmly.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as createEventRoute, GET as listEventsRoute } from "@/app/api/events/route";
import { GET as eventRoute, PATCH as editEventRoute } from "@/app/api/events/[id]/route";
import { POST as guestsRoute } from "@/app/api/events/[id]/guests/route";
import { PATCH as guestActionRoute } from "@/app/api/events/[id]/guests/[guestId]/route";
import { GET as approvalsRoute } from "@/app/api/events/[id]/approvals/route";
import { POST as seatingToggleRoute } from "@/app/api/events/[id]/seating-toggle/route";
import { GET as filmGetRoute, PUT as filmPutRoute } from "@/app/api/events/[id]/wedding-film/route";
import { POST as duplicateRoute } from "@/app/api/events/[id]/duplicate/route";
import { POST as doorCredentialRoute } from "@/app/api/events/[id]/door-credential/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";
import { POST as holdRoute } from "@/app/api/invite/[token]/hold/route";
import { POST as confirmRoute } from "@/app/api/invite/[token]/confirm/route";
import { POST as changeRoute } from "@/app/api/invite/[token]/change/route";
import { POST as generalRsvpRoute } from "@/app/api/invite/general/[eventId]/route";
import { POST as scanRoute } from "@/app/api/checkin/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";
import { POST as walkinRoute } from "@/app/api/checkin/walkin/route";
import { deriveStepFromPayload } from "@/lib/shared/invite-flow-logic";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { guestSections, moveSection, toggleSection } from "@/lib/shared/invitation-editor";
import { eventLifecycleState } from "@/lib/shared/event-lifecycle-state";
import { newOperationId } from "@/lib/tokens";
import { useTempDb } from "./setup";

const FLAGS = [
  "ACCESS_LOCK_MODE", "ORGANIZER_ACCOUNT_AUTHORITY", "AUTH_BETTER_ENABLED",
  "LINK_LIFETIME_MODE", "TEAM_WORKSPACES",
] as const;

let ip = 1;
const nextIp = () => `203.0.113.${(ip++ % 250) + 1}`;
const future = (days: number) =>
  new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();

function req(
  url: string,
  opts: {
    method?: string; body?: unknown; cookie?: string; csrf?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
    ...opts.headers,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method: opts.method ?? "POST",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

async function registerOrganizer() {
  const email = `org-${randomUUID()}@example.com`;
  const res = await registerRoute(req("http://localhost/api/auth/register", {
    body: { email, password: "organizer-password-1" },
  }));
  expect(res.status).toBe(201);
  const { account } = await res.json();
  const set = res.headers.getSetCookie();
  const pick = (name: string) =>
    set.find((c) => c.startsWith(`${name}=`))?.split(";")[0].slice(name.length + 1) ?? "";
  const csrf = pick("si_csrf");
  expect(pick("si_session")).toBeTruthy();
  expect(csrf).toBeTruthy();
  return { account, cookie: `si_session=${pick("si_session")}; si_csrf=${csrf}`, csrf };
}

type Org = Awaited<ReturnType<typeof registerOrganizer>>;
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function createEvent(org: Org, body: Record<string, unknown>) {
  const res = await createEventRoute(req("http://localhost/api/events", {
    cookie: org.cookie, csrf: org.csrf, body: { saveToAccount: true, ...body },
  }));
  expect(res.status, await res.clone().text()).toBe(201);
  return res.json();
}

const filmBody = (over: Record<string, unknown> = {}) => ({
  enabled: false, photos: [], musicTrackId: null,
  familiesEn: "", familiesAr: "", storyEn: "We met at work.", storyAr: "",
  doorsTime: "", locationNoteEn: "", locationNoteAr: "", mapsUrl: "",
  dressEn: "Evening dress", dressAr: "", parkingEn: "", parkingAr: "",
  childrenEn: "", childrenAr: "", giftsEn: "", giftsAr: "", giftLinks: [],
  phaseMode: "auto", saveTheDateUntil: null, thankYouEn: "", thankYouAr: "",
  program: [{ time: "19:00", labelEn: "Doors", labelAr: "" }],
  ...over,
});

beforeEach(async () => {
  for (const flag of FLAGS) delete process.env[flag];
  await useTempDb();
});
afterEach(() => {
  for (const flag of FLAGS) delete process.env[flag];
});

describe("journey 1: organizer flagship → guest → door → manage", () => {
  it("the whole night works end to end", async () => {
    const org = await registerOrganizer();

    // Create: hall + meals + private links + QR door (flagship).
    const created = await createEvent(org, {
      name: "Meridian Annual Dinner", date: future(60),
      eventType: "annual-dinner", venueId: "grand-hall",
      linkMode: "private", doorMode: "qr",
      mealOptions: ["Meat", "Fish"], inviteText: "Join us",
    });
    const eventId = created.event.id as string;
    expect(created.claimed).toBe(true);

    // Guests: private invitation links issued per guest.
    const importRes = await guestsRoute(
      req(`http://localhost/api/events/${eventId}/guests`, {
        cookie: org.cookie, csrf: org.csrf,
        body: { rows: [
          { name: "Guest A", partySize: 1 },
          { name: "Guest B", partySize: 1 },
        ] },
      }), params(eventId));
    expect(importRes.status).toBe(201);
    const { guests } = await importRes.json();
    expect(guests).toHaveLength(2);
    const [guestA, guestB] = guests;
    expect(guestA.token).toBeTruthy();
    expect(guestA.entryCode).toBeTruthy();

    // Settings edit: door PIN + a third meal, account auth.
    const edit = await editEventRoute(
      req(`http://localhost/api/events/${eventId}`, {
        method: "PATCH", cookie: org.cookie, csrf: org.csrf,
        body: { doorPin: "2468", mealOptions: ["Meat", "Fish", "Vegetarian"] },
      }), params(eventId));
    expect(edit.status, await edit.clone().text()).toBe(200);

    // Section editor: reorder + remove a whole section, autosave
    // through the wedding-film PUT; guest sections follow.
    const put = await filmPutRoute(
      req(`http://localhost/api/events/${eventId}/wedding-film`, {
        method: "PUT", cookie: org.cookie, csrf: org.csrf,
        body: filmBody({
          sectionOrder: ["programme", "countdown", "location", "hall",
            "story", "gallery", "music", "details", "gifts"],
          hiddenSections: ["gifts"],
        }),
      }), params(eventId));
    expect(put.status, await put.clone().text()).toBe(200);
    const filmRes = await filmGetRoute(
      req(`http://localhost/api/events/${eventId}/wedding-film`, {
        method: "GET", cookie: org.cookie,
      }), params(eventId));
    const { film } = await filmRes.json();
    expect(film.sectionOrder[0]).toBe("programme");
    expect(film.hiddenSections).toContain("gifts");
    const visible = guestSections(film, { hasVenue: true, countdownLive: true });
    expect(visible[0]).toBe("programme");
    expect(visible).not.toContain("gifts");
    // Editor verbs: move + toggle round-trip on the saved film.
    const moved = moveSection(film, "programme", 1);
    expect(moved.sectionOrder[1]).toBe("programme");
    expect(toggleSection(film, "gifts").hiddenSections).not.toContain("gifts");

    // Guest opens the invitation (seal ceremony payload): hall,
    // tables, seats — and never price/lock/registration words.
    const inviteRes = await inviteRoute(
      req(`http://localhost/api/invite/${guestA.token}`, { method: "GET" }),
      { params: Promise.resolve({ token: guestA.token }) });
    expect(inviteRes.status).toBe(200);
    const invite = await inviteRes.json();
    expect(invite.event.doorMode).toBe("qr");
    expect(invite.venue).toBeTruthy();
    expect(invite.tables.length).toBeGreaterThan(0);
    expect(JSON.stringify(invite)).not.toMatch(/price|entitlement|subscription/i);
    const freeSeats = invite.seats.filter((s: { status: string }) => s.status === "FREE");
    expect(freeSeats.length).toBeGreaterThan(2);

    // RSVP: hold a seat, confirm with a meal.
    const hold = await holdRoute(
      req(`http://localhost/api/invite/${guestA.token}/hold`, {
        body: { seatId: freeSeats[0].id },
      }), { params: Promise.resolve({ token: guestA.token }) });
    expect(hold.status, await hold.clone().text()).toBe(200);
    const confirm = await confirmRoute(
      req(`http://localhost/api/invite/${guestA.token}/confirm`, {
        body: { meal: "Meat" },
      }), { params: Promise.resolve({ token: guestA.token }) });
    expect(confirm.status, await confirm.clone().text()).toBe(200);
    const confirmed = await confirm.json();
    expect(confirmed.invite.guest.status).toBe("CONFIRMED");
    expect(confirmed.invite.guest.meal).toBe("Meat");
    expect(deriveStepFromPayload(confirmed.invite.guest, "invite", false)).toBe("card");

    // Change booking: new seat + new meal, still confirmed.
    const change = await changeRoute(
      req(`http://localhost/api/invite/${guestA.token}/change`, {
        body: { seatIds: [freeSeats[1].id], meal: "Fish" },
      }), { params: Promise.resolve({ token: guestA.token }) });
    expect(change.status, await change.clone().text()).toBe(200);
    const afterChange = await (await inviteRoute(
      req(`http://localhost/api/invite/${guestA.token}`, { method: "GET" }),
      { params: Promise.resolve({ token: guestA.token }) })).json();
    expect(afterChange.guest.status).toBe("CONFIRMED");
    expect(afterChange.guest.meal).toBe("Fish");
    const mySeat = afterChange.seats.find(
      (s: { bookedByGuestId?: string }) => s.bookedByGuestId === guestA.id);
    expect(mySeat?.id).toBe(freeSeats[1].id);

    // Door: credential minted by the host only.
    const credRes = await doorCredentialRoute(
      req(`http://localhost/api/events/${eventId}/door-credential`, {
        cookie: org.cookie, csrf: org.csrf, body: {},
      }), params(eventId));
    expect(credRes.status, await credRes.clone().text()).toBe(201);
    const { doorCredential } = await credRes.json();
    expect(doorCredential).toBeTruthy();

    // Wrong PIN refused before the code is judged.
    const wrongPin = await scanRoute(req("http://localhost/api/checkin", {
      body: {
        operationId: newOperationId(), code: guestA.entryCode,
        eventId, pin: "0000", method: "qr",
        scannedAt: new Date().toISOString(),
      },
    }));
    expect(wrongPin.status).toBe(403);
    expect((await wrongPin.json()).code).toBe("WRONG_PIN");

    // QR scan with the right PIN: first entry.
    const scanAt = new Date().toISOString();
    const scan = await scanRoute(req("http://localhost/api/checkin", {
      body: {
        operationId: newOperationId(), code: guestA.entryCode,
        eventId, pin: "2468", method: "qr", scannedAt: scanAt,
      },
    }));
    expect(scan.status, await scan.clone().text()).toBe(200);
    const scanBody = await scan.json();
    expect(scanBody.ok).toBe(true);
    expect(scanBody.alreadyEntered).toBeFalsy();
    expect(scanBody.enteredAt).toBeTruthy();

    // Duplicate scan: entry time shown, never a second entry.
    const dup = await scanRoute(req("http://localhost/api/checkin", {
      body: {
        operationId: newOperationId(), code: guestA.entryCode,
        eventId, pin: "2468", method: "qr",
        scannedAt: new Date(Date.now() + 60_000).toISOString(),
      },
    }));
    expect(dup.status).toBe(200);
    const dupBody = await dup.json();
    expect(dupBody.alreadyEntered).toBe(true);
    expect(dupBody.enteredAt).toBe(scanBody.enteredAt);

    // Walk-in at the door: credential + PIN; replay is idempotent.
    const walkOp = newOperationId();
    const walkBody = {
      operationId: walkOp, eventId, name: "Walk In One", partySize: 2,
      pin: "2468", doorCredential, scannedAt: scanAt,
    };
    const walk = await walkinRoute(req("http://localhost/api/checkin/walkin", { body: walkBody }));
    expect(walk.status, await walk.clone().text()).toBe(200);
    const walkReplay = await walkinRoute(req("http://localhost/api/checkin/walkin", { body: walkBody }));
    expect(walkReplay.status).toBe(200);
    const db = await getDb();
    const walkRows = await db.prepare(
      `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND name = 'Walk In One'`,
    ).get(eventId);
    expect(Number(walkRows?.n)).toBe(1);

    // Offline outbox sync: guest B confirmed online first, then the
    // queued scan drains; a bogus entry is rejected by name, the
    // good one is never silently dropped.
    const inviteB = await (await inviteRoute(
      req(`http://localhost/api/invite/${guestB.token}`, { method: "GET" }),
      { params: Promise.resolve({ token: guestB.token }) })).json();
    const seatB = inviteB.seats.find((s: { status: string }) => s.status === "FREE");
    await holdRoute(req(`http://localhost/api/invite/${guestB.token}/hold`, {
      body: { seatId: seatB.id },
    }), { params: Promise.resolve({ token: guestB.token }) });
    const confirmB = await confirmRoute(
      req(`http://localhost/api/invite/${guestB.token}/confirm`, { body: { meal: "Meat" } }),
      { params: Promise.resolve({ token: guestB.token }) });
    expect(confirmB.status).toBe(200);
    const sync = await syncRoute(req("http://localhost/api/checkin/sync", {
      body: { events: [
        {
          operationId: newOperationId(), code: guestB.entryCode, eventId,
          pin: "2468", doorCredential, method: "qr", scannedAt: scanAt,
        },
        {
          operationId: newOperationId(), code: "ZZ-ZZZZ-ZZ", eventId,
          pin: "2468", doorCredential, method: "qr", scannedAt: scanAt,
        },
      ] },
    }));
    expect(sync.status, await sync.clone().text()).toBe(200);
    const syncBody = await sync.json();
    expect(syncBody.accepted).toHaveLength(1);
    expect(syncBody.rejected).toHaveLength(1);

    // Manage: attendance + counts tell the night's truth.
    const manage = await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: org.cookie }),
      params(eventId));
    expect(manage.status).toBe(200);
    const manageBody = await manage.json();
    expect(manageBody.stats.arrived).toBeGreaterThanOrEqual(2);
    expect(manageBody.stats.confirmed).toBeGreaterThanOrEqual(2);
    const names = manageBody.guests.map((g: { name: string }) => g.name);
    expect(names).toContain("Walk In One");
  });
});

describe("journey 2: confirmation-only wedding (one link, no hall, no QR)", () => {
  it("waiting state → host approves → simple confirmation end", async () => {
    const org = await registerOrganizer();
    const created = await createEvent(org, {
      name: "Layla and Omar", date: future(90), eventType: "wedding",
      linkMode: "general", doorMode: "name-list", mealOptions: [],
      // Couple-review opt-in: replies wait for the couple (instant is the default).
      pickMode: "approval",
      inviteText: "Together with their families",
    });
    const eventId = created.event.id as string;
    expect(created.event.venueId ?? null).toBeNull();

    // Guest RSVPs on the one general link, household of three.
    const rsvp = await generalRsvpRoute(
      req(`http://localhost/api/invite/general/${eventId}`, {
        body: { name: "Aunt Salwa", partySize: 3, attending: true },
      }), { params: Promise.resolve({ eventId }) });
    expect(rsvp.status, await rsvp.clone().text()).toBe(201);
    const { guest, token } = await rsvp.json();
    // General-link approval waiting state — named, not a dead end.
    expect(guest.approved).toBe(false);
    expect(deriveStepFromPayload(guest, "invite", false)).toBe("waiting");

    // The couple sees exactly who is waiting.
    const queue = await approvalsRoute(
      req(`http://localhost/api/events/${eventId}/approvals`, {
        method: "GET", cookie: org.cookie,
      }), params(eventId));
    expect(queue.status).toBe(200);
    const queueBody = await queue.json();
    expect(queueBody.pendingGuests.map((g: { id: string }) => g.id)).toContain(guest.id);

    const approve = await guestActionRoute(
      req(`http://localhost/api/events/${eventId}/guests/${guest.id}`, {
        method: "PATCH", cookie: org.cookie, csrf: org.csrf,
        body: { action: "approve" },
      }), { params: Promise.resolve({ id: eventId, guestId: guest.id }) });
    expect(approve.status, await approve.clone().text()).toBe(200);

    // Guest returns: no hall step, no seats, no QR shape anywhere.
    const invite = await (await inviteRoute(
      req(`http://localhost/api/invite/${token}`, { method: "GET" }),
      { params: Promise.resolve({ token }) })).json();
    expect(invite.venue ?? null).toBeNull();
    expect(invite.tables).toHaveLength(0);
    expect(invite.seats).toHaveLength(0);
    expect(invite.event.doorMode).toBe("name-list");
    expect(invite.event.mealOptions).toEqual([]);
    expect(isSimpleConfirmation({
      eventType: invite.event.eventType, doorMode: invite.event.doorMode,
      hasSeating: false, mealCount: 0,
    })).toBe(true);

    // Simple confirmation end: confirm with no meal, no seat.
    const confirm = await confirmRoute(
      req(`http://localhost/api/invite/${token}/confirm`, { body: { meal: null } }),
      { params: Promise.resolve({ token }) });
    expect(confirm.status, await confirm.clone().text()).toBe(200);
    const confirmed = await confirm.json();
    expect(confirmed.invite.guest.status).toBe("CONFIRMED");
    expect(deriveStepFromPayload(confirmed.invite.guest, "waiting", false)).toBe("card");

    // Couple watches honest counts: 3 confirmed people.
    const manage = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: org.cookie }),
      params(eventId))).json();
    expect(manage.stats.confirmed).toBe(3);
    expect(manage.stats.pendingApproval).toBe(0);
  });
});

describe("journey 3: hall view + 3D offer, no seating, no QR", () => {
  it("guest sees the hall, picks nothing, confirms by name", async () => {
    const org = await registerOrganizer();
    const created = await createEvent(org, {
      name: "Nour and Karim", date: future(45), eventType: "wedding",
      venueId: "grand-hall", linkMode: "private", doorMode: "name-list",
      mealOptions: [],
    });
    const eventId = created.event.id as string;

    // Seating off: the hall stays as a view (twin + tap-for-3D).
    const toggle = await seatingToggleRoute(
      req(`http://localhost/api/events/${eventId}/seating-toggle`, {
        cookie: org.cookie, csrf: org.csrf, body: { seating: false },
      }), params(eventId));
    expect(toggle.status, await toggle.clone().text()).toBe(200);

    const importRes = await guestsRoute(
      req(`http://localhost/api/events/${eventId}/guests`, {
        cookie: org.cookie, csrf: org.csrf,
        body: { rows: [{ name: "Guest C", partySize: 2 }] },
      }), params(eventId));
    const { guests } = await importRes.json();

    const invite = await (await inviteRoute(
      req(`http://localhost/api/invite/${guests[0].token}`, { method: "GET" }),
      { params: Promise.resolve({ token: guests[0].token }) })).json();
    expect(invite.venue).toBeTruthy();
    expect(invite.tables).toHaveLength(0);
    expect(invite.seats).toHaveLength(0);
    expect(invite.event.doorMode).toBe("name-list");

    // Confirm asks attendance only — no seat hold exists to make.
    const confirm = await confirmRoute(
      req(`http://localhost/api/invite/${guests[0].token}/confirm`, { body: { meal: null } }),
      { params: Promise.resolve({ token: guests[0].token }) });
    expect(confirm.status, await confirm.clone().text()).toBe(200);
    expect((await confirm.json()).invite.guest.status).toBe("CONFIRMED");
  });
});

describe("journey 4: a month later — repeat the night, thank-you, late guest", () => {
  it("returning organizer duplicates; copy is theirs, sections carried", async () => {
    const org = await registerOrganizer();
    const created = await createEvent(org, {
      name: "Layla and Omar", date: future(30), eventType: "wedding",
      linkMode: "general", doorMode: "name-list", mealOptions: [],
    });
    const eventId = created.event.id as string;
    await filmPutRoute(
      req(`http://localhost/api/events/${eventId}/wedding-film`, {
        method: "PUT", cookie: org.cookie, csrf: org.csrf,
        body: filmBody({
          sectionOrder: ["story", "countdown", "programme", "location",
            "hall", "gallery", "music", "details", "gifts"],
          hiddenSections: ["music"],
        }),
      }), params(eventId));
    await generalRsvpRoute(
      req(`http://localhost/api/invite/general/${eventId}`, {
        body: { name: "Aunt Salwa", partySize: 2, attending: true },
      }), { params: Promise.resolve({ eventId }) });

    // A month later the organizer repeats the night.
    const dup = await duplicateRoute(
      req(`http://localhost/api/events/${eventId}/duplicate`, {
        cookie: org.cookie, csrf: org.csrf,
        body: { name: "Layla and Omar — next year", date: future(395), withGuests: true },
      }), params(eventId));
    expect(dup.status, await dup.clone().text()).toBe(201);
    const copy = await dup.json();
    const copyId = copy.event.id as string;
    expect(copyId).not.toBe(eventId);
    expect(copy.event.linkMode).toBe("general");
    expect(copy.event.doorMode).toBe("name-list");

    // The copy belongs to the returning organizer: it is in their
    // own account list, not stranded behind a losable secret.
    const list = await listEventsRoute(
      req("http://localhost/api/events", { method: "GET", cookie: org.cookie }));
    const listed = (await list.json()).events as { id: string }[];
    expect(listed.map((e) => e.id)).toContain(copyId);

    // Ceremony sections carried; guests as names only, nobody booked.
    const copyFilm = await (await filmGetRoute(
      req(`http://localhost/api/events/${copyId}/wedding-film`, {
        method: "GET", cookie: org.cookie,
      }), params(copyId))).json();
    expect(copyFilm.film?.sectionOrder?.[0]).toBe("story");
    expect(copyFilm.film?.hiddenSections).toContain("music");
    const copyManage = await (await eventRoute(
      req(`http://localhost/api/events/${copyId}`, { method: "GET", cookie: org.cookie }),
      params(copyId))).json();
    const copied = copyManage.guests.find((g: { name: string }) => g.name === "Aunt Salwa");
    expect(copied).toBeTruthy();
    expect(copied.status).toBe("INVITED");
    expect(copied.token).not.toBeUndefined();
  });

  it("post-event: thank-you phase, replies closed, keepsake a year on", async () => {
    const org = await registerOrganizer();
    const created = await createEvent(org, {
      name: "Layla and Omar", date: future(7), eventType: "wedding",
      linkMode: "general", doorMode: "name-list", mealOptions: [],
    });
    const eventId = created.event.id as string;
    await filmPutRoute(
      req(`http://localhost/api/events/${eventId}/wedding-film`, {
        method: "PUT", cookie: org.cookie, csrf: org.csrf,
        body: filmBody({ enabled: true, thankYouEn: "Thank you for celebrating with us." }),
      }), params(eventId));

    // Time passes (scratch DB only): the night was 10 days ago.
    const db = await getDb();
    const past = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString();
    await db.prepare(`UPDATE events SET date = ? WHERE id = ?`).run(past, eventId);

    // Guest reopening the same link lands on thank-you, no reply form.
    const filmRes = await filmGetRoute(
      req(`http://localhost/api/events/${eventId}/wedding-film`, { method: "GET" }),
      params(eventId));
    const filmBodyRes = await filmRes.json();
    expect(filmBodyRes.phase).toBe("thank-you");
    expect(filmBodyRes.ceremony).toBeNull();
    const state = eventLifecycleState({ date: past, eventType: "wedding" });
    expect(state.phase).toBe("thank-you");
    expect(state.repliesOpen).toBe(false);
    expect(state.viewOpen).toBe(true);

    // A late guest reply is refused calmly by name, never stored.
    const late = await generalRsvpRoute(
      req(`http://localhost/api/invite/general/${eventId}`, {
        body: { name: "Late Cousin", partySize: 1, attending: true },
      }), { params: Promise.resolve({ eventId }) });
    expect(late.status).toBe(409);
    const rows = await db.prepare(
      `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND name = 'Late Cousin'`,
    ).get(eventId);
    expect(Number(rows?.n)).toBe(0);

    // A year on, a wedding link is a keepsake: view open, replies closed.
    const yearAgo = new Date(Date.now() - 400 * 24 * 3600 * 1000).toISOString();
    const keepsake = eventLifecycleState({ date: yearAgo, eventType: "wedding" });
    expect(keepsake.phase).toBe("keepsake");
    expect(keepsake.viewOpen).toBe(true);
    expect(keepsake.repliesOpen).toBe(false);
  });
});
