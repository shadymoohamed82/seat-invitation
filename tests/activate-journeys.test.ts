/**
 * Slice C — E2E journeys with the core staged flags ON (scratch only).
 *
 * Base: saas-a0f1848 tree + ux-merged overlay (= head 25f6181).
 * Unlike tests/journey-full-flows.test.ts (flags OFF, today's shipped
 * product), every test here runs the activation configuration against
 * a scratch SQLite DB (tests/setup.ts useTempDb) through the REAL
 * route handlers — no clients, no live data, nothing sent.
 *
 * Flags engaged, and why each is safe to engage in scratch:
 * - ORGANIZER_ACCOUNT_AUTHORITY=on — the slice's subject: account +
 *   team roles are the only organizer authority, no host secret is
 *   issued at creation, anonymous creation is refused.
 * - TEAM_WORKSPACES=on — the slice's subject: workspace roles wired,
 *   deny-by-default matrix, viewer redaction.
 * - ACCESS_LOCK_MODE=shadow — evaluate + log would-blocks, block
 *   NOTHING (src/lib/shared/access-mode.ts). Proves the journeys
 *   survive the lock's observation stage; enforcing stages are a
 *   later flip and deliberately NOT engaged here (no pass exists in
 *   scratch, so enforce would refuse guests/door by design).
 * - LINK_LIFETIME_MODE=shadow — same contract: observe, close
 *   nothing. Enforce would close links by age; not this slice.
 * Deliberately NOT engaged: AUTH_BETTER_ENABLED (external provider
 * setup), PHOTO_OBJECT_STORAGE (external R2 + payment method),
 * AI_ORG_QUERY_PHRASING / AGENT_MODEL (provider key + cost),
 * AGENT_TOOLS / AGENT_AUTOMATION (manual gate, own slices). MCP has
 * no flag. Canonical list: src/lib/shared/flag-registry.ts.
 *
 * Team invite accept regression at the bottom (team invite
 * accept for a password-registered account) so the suite stays green
 * while the failing evidence stays executable — see
 * docs/activation-journeys.md. Fixing product code is out of scope
 * for this slice; the coordinator owns the fix.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { flagState } from "@/lib/shared/flag-registry";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { POST as createEventRoute, GET as listEventsRoute } from "@/app/api/events/route";
import { GET as eventRoute, PATCH as editEventRoute } from "@/app/api/events/[id]/route";
import { POST as guestsRoute } from "@/app/api/events/[id]/guests/route";
import { PATCH as guestActionRoute } from "@/app/api/events/[id]/guests/[guestId]/route";
import { GET as approvalsRoute } from "@/app/api/events/[id]/approvals/route";
import { GET as exportRoute } from "@/app/api/events/[id]/export/route";
import { POST as doorCredentialRoute } from "@/app/api/events/[id]/door-credential/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";
import { POST as holdRoute } from "@/app/api/invite/[token]/hold/route";
import { POST as confirmRoute } from "@/app/api/invite/[token]/confirm/route";
import { POST as generalRsvpRoute } from "@/app/api/invite/general/[eventId]/route";
import { POST as scanRoute } from "@/app/api/checkin/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";
import { GET as workspacesGetRoute, POST as workspacesPostRoute } from "@/app/api/team/workspaces/route";
import { POST as createInviteRoute } from "@/app/api/team/workspaces/[id]/invites/route";
import { DELETE as revokeInviteRoute } from "@/app/api/team/workspaces/[id]/invites/[inviteId]/route";
import { POST as acceptInviteRoute } from "@/app/api/team/invites/accept/route";
import { PUT as assignWorkspaceRoute } from "@/app/api/team/events/[eventId]/workspace/route";
import { DELETE as removeMemberRoute } from "@/app/api/team/workspaces/[id]/members/[accountId]/route";
import { deriveStepFromPayload } from "@/lib/shared/invite-flow-logic";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { newOperationId } from "@/lib/tokens";
import {
  dismissRejected, drainOutbox, loadOutbox, outboxState, queueCheckIn,
} from "@/lib/checkin-queue";
import { useTempDb } from "./setup";

const ON_FLAGS = {
  ORGANIZER_ACCOUNT_AUTHORITY: "on",
  TEAM_WORKSPACES: "on",
  ACCESS_LOCK_MODE: "shadow",
  LINK_LIFETIME_MODE: "shadow",
} as const;
const OFF_FLAGS = [
  "AUTH_BETTER_ENABLED", "PHOTO_OBJECT_STORAGE", "AI_ORG_QUERY_PHRASING",
  "AGENT_TOOLS", "AGENT_AUTOMATION", "AGENT_MODEL",
] as const;
const ALL_FLAGS = [...Object.keys(ON_FLAGS), ...OFF_FLAGS];

let ip = 1;
const nextIp = () => `203.0.113.${(ip++ % 250) + 1}`;
const future = (days: number) =>
  new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
const PASSWORD = "organizer-password-1";

/** Guest/door payloads must never carry commerce or lock language. */
const NO_PRICE_LOCK = /price|entitlement|subscription|paywall|locked|activation code/i;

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

function sessionFrom(res: Response) {
  const set = res.headers.getSetCookie();
  const pick = (name: string) =>
    set.find((c) => c.startsWith(`${name}=`))?.split(";")[0].slice(name.length + 1) ?? "";
  const csrf = pick("si_csrf");
  expect(pick("si_session")).toBeTruthy();
  expect(csrf).toBeTruthy();
  return { cookie: `si_session=${pick("si_session")}; si_csrf=${csrf}`, csrf };
}

async function registerOrganizer(email = `org-${randomUUID()}@example.com`) {
  const res = await registerRoute(req("http://localhost/api/auth/register", {
    body: { email, password: PASSWORD },
  }));
  expect(res.status, await res.clone().text()).toBe(201);
  const { account, resetCode } = await res.json();
  return { account, email, resetCode, ...sessionFrom(res) };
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

async function importGuests(org: Org, eventId: string, rows: Record<string, unknown>[]) {
  const res = await guestsRoute(
    req(`http://localhost/api/events/${eventId}/guests`, {
      cookie: org.cookie, csrf: org.csrf, body: { rows },
    }), params(eventId));
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json()).guests as Record<string, string>[];
}

async function getInvite(token: string) {
  const res = await inviteRoute(
    req(`http://localhost/api/invite/${token}`, { method: "GET" }),
    { params: Promise.resolve({ token }) });
  expect(res.status, await res.clone().text()).toBe(200);
  return res.json();
}

/** Company flagship fixture: hall + meals + private links + QR door. */
async function flagship(org: Org) {
  const created = await createEvent(org, {
    name: "Meridian Annual Dinner", date: future(60),
    eventType: "annual-dinner", venueId: "grand-hall",
    linkMode: "private", doorMode: "qr",
    mealOptions: ["Meat", "Fish"], inviteText: "Join us",
  });
  const eventId = created.event.id as string;
  const edit = await editEventRoute(
    req(`http://localhost/api/events/${eventId}`, {
      method: "PATCH", cookie: org.cookie, csrf: org.csrf,
      body: { doorPin: "2468" },
    }), params(eventId));
  expect(edit.status, await edit.clone().text()).toBe(200);
  const guests = await importGuests(org, eventId, [
    { name: "Guest A", partySize: 1, phone: "+201000000001" },
    { name: "Guest B", partySize: 1, phone: "+201000000002" },
  ]);
  return { created, eventId, guests };
}

async function confirmGuest(token: string, meal = "Meat") {
  const invite = await getInvite(token);
  const seat = invite.seats.find((s: { status: string }) => s.status === "FREE");
  expect(seat).toBeTruthy();
  const hold = await holdRoute(
    req(`http://localhost/api/invite/${token}/hold`, { body: { seatId: seat.id } }),
    { params: Promise.resolve({ token }) });
  expect(hold.status, await hold.clone().text()).toBe(200);
  const confirm = await confirmRoute(
    req(`http://localhost/api/invite/${token}/confirm`, { body: { meal } }),
    { params: Promise.resolve({ token }) });
  expect(confirm.status, await confirm.clone().text()).toBe(200);
  return confirm.json();
}

beforeEach(async () => {
  for (const [name, value] of Object.entries(ON_FLAGS)) process.env[name] = value;
  // Explicit off: AI phrasing/agent tools are default-on in the
  // activation round; these journeys isolate account/team.
  for (const name of OFF_FLAGS) process.env[name] = "off";
  await useTempDb();
});
afterEach(() => {
  for (const name of ALL_FLAGS) delete process.env[name];
  vi.unstubAllGlobals();
});

describe("activation configuration", () => {
  it("the four engaged flags read engaged; the rest stay off", () => {
    for (const name of Object.keys(ON_FLAGS)) expect(flagState(name)).toBe("engaged");
    for (const name of OFF_FLAGS) expect(flagState(name)).toBe("off");
  });

  it("anonymous creation is refused — the account is the front door", async () => {
    const res = await createEventRoute(req("http://localhost/api/events", {
      body: { name: "No Account Dinner", date: future(30), saveToAccount: false },
    }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("ACCOUNT_REQUIRED");
  });
});

describe("organizer register / login (flags on)", () => {
  it("register signs in, wrong password is a flat 401, login returns", async () => {
    const org = await registerOrganizer();
    const me = await meRoute(req("http://localhost/api/auth/me", {
      method: "GET", cookie: org.cookie,
    }));
    expect(me.status).toBe(200);
    expect((await me.json()).account.email).toBe(org.email);

    const out = await logoutRoute(req("http://localhost/api/auth/logout", {
      cookie: org.cookie, csrf: org.csrf, body: {},
    }));
    expect(out.status).toBeLessThan(300);

    const wrong = await loginRoute(req("http://localhost/api/auth/login", {
      body: { email: org.email, password: "wrong-password-1" },
    }));
    expect(wrong.status).toBe(401);
    const unknown = await loginRoute(req("http://localhost/api/auth/login", {
      body: { email: `nobody-${randomUUID()}@example.com`, password: PASSWORD },
    }));
    expect(unknown.status).toBe(401); // same shape: no enumeration

    const back = await loginRoute(req("http://localhost/api/auth/login", {
      body: { email: org.email, password: PASSWORD },
    }));
    expect(back.status, await back.clone().text()).toBe(200);
    const session = sessionFrom(back);
    const meAgain = await meRoute(req("http://localhost/api/auth/me", {
      method: "GET", cookie: session.cookie,
    }));
    expect((await meAgain.json()).account.id).toBe(org.account.id);
  });
});

describe("wedding confirmation-only (one link, no hall, no QR)", () => {
  it("born owned with no secret; waiting → approve → simple confirmation", async () => {
    const org = await registerOrganizer();
    const created = await createEvent(org, {
      name: "Layla and Omar", date: future(90), eventType: "wedding",
      linkMode: "general", doorMode: "name-list", mealOptions: [],
      // Couple-review opt-in: replies wait for the couple (instant is the default).
      pickMode: "approval",
      inviteText: "Together with their families",
    });
    const eventId = created.event.id as string;
    // Account authority: no losable secret/recovery is ever issued.
    expect(created.hostSecret).toBeNull();
    expect(created.recoveryCode).toBeNull();
    expect(created.claimed).toBe(true);
    const db = await getDb();
    const rowDb = await db.prepare(
      "SELECT owner_account_id, host_secret_hash, recovery_hash FROM events WHERE id = ?",
    ).get(eventId) as Record<string, unknown>;
    expect(rowDb.owner_account_id).toBe(org.account.id);
    expect(rowDb.host_secret_hash).toBeNull();
    expect(rowDb.recovery_hash).toBeNull();
    expect(created.event.venueId ?? null).toBeNull();

    // Guest RSVPs on the one general link; approval waiting state.
    const rsvp = await generalRsvpRoute(
      req(`http://localhost/api/invite/general/${eventId}`, {
        body: { name: "Aunt Salwa", partySize: 3, attending: true },
      }), { params: Promise.resolve({ eventId }) });
    expect(rsvp.status, await rsvp.clone().text()).toBe(201);
    const { guest, token } = await rsvp.json();
    expect(guest.approved).toBe(false);
    expect(deriveStepFromPayload(guest, "invite", false)).toBe("waiting");
    expect(JSON.stringify(guest)).not.toMatch(NO_PRICE_LOCK);

    const queue = await approvalsRoute(
      req(`http://localhost/api/events/${eventId}/approvals`, {
        method: "GET", cookie: org.cookie,
      }), params(eventId));
    expect(queue.status).toBe(200);
    expect((await queue.json()).pendingGuests.map((g: { id: string }) => g.id))
      .toContain(guest.id);

    const approve = await guestActionRoute(
      req(`http://localhost/api/events/${eventId}/guests/${guest.id}`, {
        method: "PATCH", cookie: org.cookie, csrf: org.csrf,
        body: { action: "approve" },
      }), { params: Promise.resolve({ id: eventId, guestId: guest.id }) });
    expect(approve.status, await approve.clone().text()).toBe(200);

    // Guest view: no hall, no seats, no QR shape, no price/lock words
    // — with the lock in shadow, nothing blocks or leaks.
    const invite = await getInvite(token);
    expect(invite.venue ?? null).toBeNull();
    expect(invite.tables).toHaveLength(0);
    expect(invite.seats).toHaveLength(0);
    expect(invite.event.doorMode).toBe("name-list");
    expect(JSON.stringify(invite)).not.toMatch(NO_PRICE_LOCK);
    expect(isSimpleConfirmation({
      eventType: invite.event.eventType, doorMode: invite.event.doorMode,
      hasSeating: false, mealCount: 0,
    })).toBe(true);

    const confirm = await confirmRoute(
      req(`http://localhost/api/invite/${token}/confirm`, { body: { meal: null } }),
      { params: Promise.resolve({ token }) });
    expect(confirm.status, await confirm.clone().text()).toBe(200);
    const confirmed = await confirm.json();
    expect(confirmed.invite.guest.status).toBe("CONFIRMED");
    expect(deriveStepFromPayload(confirmed.invite.guest, "waiting", false)).toBe("card");

    const manage = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: org.cookie }),
      params(eventId))).json();
    expect(manage.stats.confirmed).toBe(3);
    expect(manage.stats.pendingApproval).toBe(0);
    expect(manage.hasHostSecret).toBe(false);
  });
});

describe("company flagship → guest RSVP → door credential check-in", () => {
  it("the whole night works with authority + team + shadow lock on", async () => {
    const org = await registerOrganizer();
    const { created, eventId, guests } = await flagship(org);
    expect(created.hostSecret).toBeNull();
    expect(created.claimed).toBe(true);
    const [guestA, guestB] = guests;
    expect(guestA.token).toBeTruthy();
    expect(guestA.entryCode).toBeTruthy();

    // Guest seal payload: hall + seats, never price/lock/registration.
    const invite = await getInvite(guestA.token);
    expect(invite.event.doorMode).toBe("qr");
    expect(invite.venue).toBeTruthy();
    expect(invite.tables.length).toBeGreaterThan(0);
    expect(JSON.stringify(invite)).not.toMatch(NO_PRICE_LOCK);

    const confirmed = await confirmGuest(guestA.token);
    expect(confirmed.invite.guest.status).toBe("CONFIRMED");
    expect(deriveStepFromPayload(confirmed.invite.guest, "invite", false)).toBe("card");

    // Door credential minted by the owning account only.
    const credRes = await doorCredentialRoute(
      req(`http://localhost/api/events/${eventId}/door-credential`, {
        cookie: org.cookie, csrf: org.csrf, body: {},
      }), params(eventId));
    expect(credRes.status, await credRes.clone().text()).toBe(201);
    const { doorCredential, doorLink } = await credRes.json();
    expect(doorCredential).toBeTruthy();
    expect(doorLink).toContain("#"); // credential in fragment, never query

    // Wrong PIN refused before the code is judged; no lock language.
    const wrongPin = await scanRoute(req("http://localhost/api/checkin", {
      body: {
        operationId: newOperationId(), code: guestA.entryCode,
        eventId, pin: "0000", method: "qr", scannedAt: new Date().toISOString(),
      },
    }));
    expect(wrongPin.status).toBe(403);
    const wrongBody = await wrongPin.json();
    expect(wrongBody.code).toBe("WRONG_PIN");
    expect(JSON.stringify(wrongBody)).not.toMatch(NO_PRICE_LOCK);

    // Cross-event denial at the door: guest A's real code scoped to
    // a different event of the same organizer never enters there.
    const other = await createEvent(org, {
      name: "Other Dinner", date: future(61), eventType: "annual-dinner",
      venueId: "grand-hall", linkMode: "private", doorMode: "qr",
      mealOptions: [],
    });
    const cross = await scanRoute(req("http://localhost/api/checkin", {
      body: {
        operationId: newOperationId(), code: guestA.entryCode,
        eventId: other.event.id, method: "qr",
        scannedAt: new Date().toISOString(),
      },
    }));
    const crossBody = await cross.json();
    expect(crossBody.ok).not.toBe(true);

    // QR scan with the right PIN: first entry, then duplicate shows
    // the original entry time and never double-enters.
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
    expect(JSON.stringify(scanBody)).not.toMatch(NO_PRICE_LOCK);

    const dup = await scanRoute(req("http://localhost/api/checkin", {
      body: {
        operationId: newOperationId(), code: guestA.entryCode,
        eventId, pin: "2468", method: "qr",
        scannedAt: new Date(Date.now() + 60_000).toISOString(),
      },
    }));
    const dupBody = await dup.json();
    expect(dupBody.alreadyEntered).toBe(true);
    expect(dupBody.enteredAt).toBe(scanBody.enteredAt);

    // Guest B confirmed online; their scan rides the offline queue
    // (next test drains it). Here the sync route refuses a forged
    // door credential and accepts the real one.
    await confirmGuest(guestB.token);
    const forged = await syncRoute(req("http://localhost/api/checkin/sync", {
      body: { events: [{
        operationId: newOperationId(), code: guestB.entryCode, eventId,
        pin: "2468", doorCredential: "forged-credential", method: "qr",
        scannedAt: scanAt,
      }] },
    }));
    const forgedBody = await forged.json();
    expect(forgedBody.accepted ?? []).toHaveLength(0);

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
    expect(JSON.stringify(syncBody)).not.toMatch(NO_PRICE_LOCK);

    const manage = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: org.cookie }),
      params(eventId))).json();
    expect(manage.stats.arrived).toBeGreaterThanOrEqual(2);
    expect(manage.stats.confirmed).toBeGreaterThanOrEqual(2);
  });

  it("offline outbox: queued scan drains to the real sync route; bogus code is kept rejected, never dropped", async () => {
    const org = await registerOrganizer();
    const { eventId, guests } = await flagship(org);
    await confirmGuest(guests[0].token);
    const credRes = await doorCredentialRoute(
      req(`http://localhost/api/events/${eventId}/door-credential`, {
        cookie: org.cookie, csrf: org.csrf, body: {},
      }), params(eventId));
    const { doorCredential } = await credRes.json();

    // Device side (src/lib/checkin-queue.ts): queue while "offline".
    queueCheckIn(guests[0].entryCode, "door-phone", eventId, "2468", "qr", doorCredential);
    queueCheckIn("ZZ-ZZZZ-ZZ", "door-phone", eventId, "2468", "qr", doorCredential);
    expect(outboxState()).toMatchObject({ pending: 2, total: 2 });

    // Connectivity returns: drain posts to /api/checkin/sync — stub
    // fetch onto the real route handler, no network, no fake server.
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      expect(url).toBe("/api/checkin/sync");
      return syncRoute(req("http://localhost/api/checkin/sync", {
        body: JSON.parse(init.body),
      }));
    });
    const drained = await drainOutbox();
    expect(drained.accepted).toBe(1);
    // The bogus code stays on device as rejected until dismissed.
    const left = loadOutbox();
    expect(left).toHaveLength(1);
    expect(left[0].state).toBe("rejected");
    dismissRejected(left[0].operationId);
    expect(loadOutbox()).toHaveLength(0);

    const manage = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: org.cookie }),
      params(eventId))).json();
    expect(manage.stats.arrived).toBeGreaterThanOrEqual(1);
  });
});

describe("team journey: invite → accept → viewer redaction → revoke", () => {
  it("viewer observes redacted, cannot export/manage, removal ends access at once", async () => {
    const org = await registerOrganizer();
    const { eventId, guests } = await flagship(org);
    await confirmGuest(guests[0].token);

    const wsRes = await workspacesPostRoute(req("http://localhost/api/team/workspaces", {
      cookie: org.cookie, csrf: org.csrf, body: { name: "Meridian Events" },
    }));
    expect(wsRes.status, await wsRes.clone().text()).toBe(200);
    const wsId = (await wsRes.json()).workspace.id as string;

    const assign = await assignWorkspaceRoute(
      req(`http://localhost/api/team/events/${eventId}/workspace`, {
        method: "PUT", cookie: org.cookie, csrf: org.csrf,
        body: { workspaceId: wsId },
      }), { params: Promise.resolve({ eventId }) });
    expect(assign.status, await assign.clone().text()).toBe(200);

    const viewer = await registerOrganizer();
    const invRes = await createInviteRoute(
      req(`http://localhost/api/team/workspaces/${wsId}/invites`, {
        cookie: org.cookie, csrf: org.csrf,
        body: { role: "viewer", email: viewer.email },
      }), params(wsId));
    expect(invRes.status, await invRes.clone().text()).toBe(200);
    const invite = await invRes.json();
    expect(invite.token).toBeTruthy();
    expect(invite.invitePath).toContain("/team?invite=");

    // Bound token + matching signed-in email accepts directly;
    // no email_verified gate, no DB surgery (activate slice A).
    const accepted = await acceptInviteRoute(req("http://localhost/api/team/invites/accept", {
      cookie: viewer.cookie, csrf: viewer.csrf, body: { token: invite.token },
    }));
    expect(accepted.status, await accepted.clone().text()).toBe(200);
    expect(await accepted.json()).toMatchObject({ workspaceId: wsId, role: "viewer" });

    // Replay is single-use: the same token never joins twice.
    const replay = await acceptInviteRoute(req("http://localhost/api/team/invites/accept", {
      cookie: viewer.cookie, csrf: viewer.csrf, body: { token: invite.token },
    }));
    expect(replay.status).toBe(404);

    // Viewer payload: guests present but credentials/private fields
    // redacted; no deputy, no resends.
    const view = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: viewer.cookie }),
      params(eventId))).json();
    expect(view.host).toBe(true);
    expect(view.callerRole).toBe("team");
    expect(view.teamRole).toBe("viewer");
    expect(view.guests.length).toBeGreaterThan(0);
    for (const g of view.guests) {
      expect(g.token).toBeNull();
      expect(g.entryCode).toBeNull();
      expect(g.phone).toBeNull();
      expect(g.note).toBeNull();
      expect(g.answers).toBeNull();
    }
    expect(view.deputy).toBeNull();
    expect(view.resends).toEqual([]);

    // Viewer cannot export (phones + entry codes), manage guests,
    // change settings, or mint a door credential.
    const exp = await exportRoute(
      req(`http://localhost/api/events/${eventId}/export`, {
        method: "GET", cookie: viewer.cookie,
      }), params(eventId));
    expect(exp.status).toBe(403);
    const addGuest = await guestsRoute(
      req(`http://localhost/api/events/${eventId}/guests`, {
        cookie: viewer.cookie, csrf: viewer.csrf,
        body: { rows: [{ name: "Sneaky", partySize: 1 }] },
      }), params(eventId));
    expect(addGuest.status).toBe(403);
    const settings = await editEventRoute(
      req(`http://localhost/api/events/${eventId}`, {
        method: "PATCH", cookie: viewer.cookie, csrf: viewer.csrf,
        body: { inviteText: "viewer was here" },
      }), params(eventId));
    expect(settings.status).toBe(403);
    const cred = await doorCredentialRoute(
      req(`http://localhost/api/events/${eventId}/door-credential`, {
        cookie: viewer.cookie, csrf: viewer.csrf, body: {},
      }), params(eventId));
    expect(cred.status).toBe(403);

    // A second pending invite can be revoked; its token then dies.
    const inv2 = await (await createInviteRoute(
      req(`http://localhost/api/team/workspaces/${wsId}/invites`, {
        cookie: org.cookie, csrf: org.csrf, body: { role: "member" },
      }), params(wsId))).json();
    const revoke = await revokeInviteRoute(
      req(`http://localhost/api/team/workspaces/${wsId}/invites/${inv2.inviteId}`, {
        method: "DELETE", cookie: org.cookie, csrf: org.csrf,
      }), { params: Promise.resolve({ id: wsId, inviteId: inv2.inviteId }) });
    expect(revoke.status, await revoke.clone().text()).toBe(200);
    const third = await registerOrganizer();
    const deadAccept = await acceptInviteRoute(req("http://localhost/api/team/invites/accept", {
      cookie: third.cookie, csrf: third.csrf, body: { token: inv2.token },
    }));
    expect(deadAccept.status).toBe(404);

    // Removing the viewer ends access on the very next request:
    // the event GET falls back to the public shape (no guests).
    const remove = await removeMemberRoute(
      req(`http://localhost/api/team/workspaces/${wsId}/members/${viewer.account.id}`, {
        method: "DELETE", cookie: org.cookie, csrf: org.csrf,
      }), { params: Promise.resolve({ id: wsId, accountId: viewer.account.id }) });
    expect(remove.status, await remove.clone().text()).toBe(200);
    const after = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: viewer.cookie }),
      params(eventId))).json();
    expect(after.host).toBe(false);
    expect(after.guests).toEqual([]);
    expect(after.stats).toBeNull();
  });
});

describe("cross-account / cross-event denial (flags on)", () => {
  it("another organizer sees nothing, changes nothing, assigns nothing", async () => {
    const org = await registerOrganizer();
    const { eventId } = await flagship(org);
    const outsider = await registerOrganizer();

    // List: outsider's account list never contains org's event.
    const list = await (await listEventsRoute(
      req("http://localhost/api/events", { method: "GET", cookie: outsider.cookie }))).json();
    expect(list.events.map((e: { id: string }) => e.id)).not.toContain(eventId);

    // Event GET is the public shape only: no guests, no stats.
    const view = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie: outsider.cookie }),
      params(eventId))).json();
    expect(view.host).toBe(false);
    expect(view.guests).toEqual([]);
    expect(view.stats).toBeNull();

    // A junk legacy secret grants nothing under account authority.
    const junkSecret = await (await eventRoute(
      req(`http://localhost/api/events/${eventId}?host=junk-secret`, { method: "GET" }),
      params(eventId))).json();
    expect(junkSecret.host).toBe(false);
    expect(junkSecret.guests).toEqual([]);

    // Mutations + credential + export all refuse.
    const patch = await editEventRoute(
      req(`http://localhost/api/events/${eventId}`, {
        method: "PATCH", cookie: outsider.cookie, csrf: outsider.csrf,
        body: { inviteText: "outsider was here" },
      }), params(eventId));
    expect(patch.status).toBe(403);
    const cred = await doorCredentialRoute(
      req(`http://localhost/api/events/${eventId}/door-credential`, {
        cookie: outsider.cookie, csrf: outsider.csrf, body: {},
      }), params(eventId));
    expect(cred.status).toBe(403);
    const exp = await exportRoute(
      req(`http://localhost/api/events/${eventId}/export`, {
        method: "GET", cookie: outsider.cookie,
      }), params(eventId));
    expect(exp.status).toBe(403);
    const addGuest = await guestsRoute(
      req(`http://localhost/api/events/${eventId}/guests`, {
        cookie: outsider.cookie, csrf: outsider.csrf,
        body: { rows: [{ name: "Sneaky", partySize: 1 }] },
      }), params(eventId));
    expect(addGuest.status).toBe(403);

    // Team surface: outsider has no workspaces and cannot pull
    // org's event into a workspace of their own (flat 404).
    const mine = await (await workspacesGetRoute(
      req("http://localhost/api/team/workspaces", {
        method: "GET", cookie: outsider.cookie,
      }))).json();
    expect(mine.workspaces).toEqual([]);
    const wsRes = await workspacesPostRoute(req("http://localhost/api/team/workspaces", {
      cookie: outsider.cookie, csrf: outsider.csrf, body: { name: "Outsider Co" },
    }));
    const wsId = (await wsRes.json()).workspace.id as string;
    const steal = await assignWorkspaceRoute(
      req(`http://localhost/api/team/events/${eventId}/workspace`, {
        method: "PUT", cookie: outsider.cookie, csrf: outsider.csrf,
        body: { workspaceId: wsId },
      }), { params: Promise.resolve({ eventId }) });
    expect(steal.status).toBe(404);
  });
});

/**
 * Regression: owner invites a teammate by email; the teammate
 * registers with email+password and accepts with no DB surgery.
 * Bound token + matching signed-in email is the credential;
 * acceptance does not mark the mailbox verified.
 */
describe("team invite accept for a password account", () => {
  it("freshly registered teammate accepts without DB surgery", async () => {
    const org = await registerOrganizer();
    const wsRes = await workspacesPostRoute(req("http://localhost/api/team/workspaces", {
      cookie: org.cookie, csrf: org.csrf, body: { name: "Gap Co" },
    }));
    const wsId = (await wsRes.json()).workspace.id as string;
    const mate = await registerOrganizer();
    const invite = await (await createInviteRoute(
      req(`http://localhost/api/team/workspaces/${wsId}/invites`, {
        cookie: org.cookie, csrf: org.csrf,
        body: { role: "member", email: mate.email },
      }), params(wsId))).json();
    const accepted = await acceptInviteRoute(req("http://localhost/api/team/invites/accept", {
      cookie: mate.cookie, csrf: mate.csrf, body: { token: invite.token },
    }));
    expect(accepted.status, await accepted.clone().text()).toBe(200);
  });
});
