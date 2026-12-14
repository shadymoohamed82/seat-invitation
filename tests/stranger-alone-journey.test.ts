/**
 * Market gap 7.2 — stranger-alone self-serve proof.
 *
 * One automated journey on a scratch database, through the real
 * route handlers, with every flag OFF (today's shipped product):
 * a stranger registers, creates a confirmation-only wedding
 * occasion saved to their account, edits it, reaches the publish
 * entry, and a guest RSVPs on the one general link — with ZERO
 * operator intervention (no pass granted, no code issued, no row
 * touched by hand; the assertions below prove the operator tables
 * stayed empty).
 *
 * The one honest boundary this pins: the publish ENTRY exists and
 * answers by name (ENTITLEMENT_REQUIRED — a pass is bought/issued,
 * never self-minted), while flag-off the guest journey already
 * works, which is exactly today's product. Under a future lock
 * flip the stranger's remaining step is payment/activation, by
 * design; nothing else needs us.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { POST as createEventRoute, GET as listEventsRoute } from "@/app/api/events/route";
import { GET as eventRoute, PATCH as editEventRoute } from "@/app/api/events/[id]/route";
import { POST as publishRoute } from "@/app/api/events/[id]/publish/route";
import { POST as generalRsvpRoute } from "@/app/api/invite/general/[eventId]/route";
import { useTempDb } from "./setup";

const FLAGS = [
  "ACCESS_LOCK_MODE", "ORGANIZER_ACCOUNT_AUTHORITY", "AUTH_BETTER_ENABLED",
  "LINK_LIFETIME_MODE", "TEAM_WORKSPACES",
] as const;

let ip = 1;
const nextIp = () => `203.0.113.${(ip++ % 250) + 1}`;

function req(
  url: string,
  opts: { method?: string; body?: unknown; cookie?: string; csrf?: string } = {},
) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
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

function cookiesFrom(res: Response): { cookie: string; csrf: string } {
  const set = res.headers.getSetCookie();
  const pick = (name: string) =>
    set.find((c) => c.startsWith(`${name}=`))?.split(";")[0].slice(name.length + 1) ?? "";
  const session = pick("si_session");
  const csrf = pick("si_csrf");
  expect(session, "session cookie issued at register").toBeTruthy();
  expect(csrf, "csrf cookie issued at register").toBeTruthy();
  return { cookie: `si_session=${session}; si_csrf=${csrf}`, csrf };
}

beforeEach(async () => {
  for (const flag of FLAGS) delete process.env[flag];
  await useTempDb();
});
afterEach(() => {
  for (const flag of FLAGS) delete process.env[flag];
});

describe("stranger alone: register → create → edit → publish entry → guest RSVP", () => {
  it("the whole journey needs nobody but the stranger and their guest", async () => {
    // 1. Register — a brand-new email, no invite, no operator.
    const email = `stranger-${randomUUID()}@example.com`;
    const register = await registerRoute(req("http://localhost/api/auth/register", {
      body: { email, password: "stranger-password-1" },
    }));
    expect(register.status).toBe(201);
    const { account, resetCode } = await register.json();
    expect(account.email).toBe(email);
    expect(resetCode).toBeTruthy();
    const { cookie, csrf } = cookiesFrom(register);

    // The session from registration is live immediately.
    const me = await meRoute(req("http://localhost/api/auth/me", {
      method: "GET", cookie,
    }));
    expect(me.status).toBe(200);

    // 2. Create a confirmation-only wedding: one general link, no
    //    hall, no meals, name-list (no QR) — persona-true defaults,
    //    saved to the stranger's own account.
    const date = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
    const create = await createEventRoute(req("http://localhost/api/events", {
      cookie, csrf,
      body: {
        name: "Layla and Omar",
        date,
        eventType: "wedding",
        linkMode: "general",
        doorMode: "name-list",
        mealOptions: [],
        inviteText: "Together with their families",
        saveToAccount: true,
      },
    }));
    expect(create.status).toBe(201);
    const created = await create.json();
    const eventId = created.event.id as string;
    expect(created.claimed).toBe(true);

    // It is in the stranger's own list, owned by their account.
    const list = await listEventsRoute(req("http://localhost/api/events", {
      method: "GET", cookie,
    }));
    const listed = (await list.json()).events as { id: string }[];
    expect(listed.map((e) => e.id)).toContain(eventId);
    const ownerRow = await (await getDb()).prepare(
      `SELECT owner_account_id, venue_id, meal_options, link_mode, door_mode
       FROM events WHERE id = ?`,
    ).get(eventId);
    expect(ownerRow?.owner_account_id).toBe(account.id);
    expect(ownerRow?.venue_id).toBeNull();
    expect(ownerRow?.meal_options).toBe("[]");
    expect(ownerRow?.link_mode).toBe("general");
    expect(ownerRow?.door_mode).toBe("name-list");

    // 3. Edit it themselves — name + invitation words, account auth.
    const edit = await editEventRoute(
      req(`http://localhost/api/events/${eventId}`, {
        method: "PATCH", cookie, csrf,
        body: { name: "Layla and Omar — the wedding", inviteText: "Save the date" },
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(edit.status).toBe(200);
    expect((await edit.json()).event.name).toBe("Layla and Omar — the wedding");

    // 4. Publish entry: reachable by the owner, refused BY NAME
    //    without a pass — a stranger cannot mint entitlement, and
    //    nobody granted one behind the scenes.
    const publish = await publishRoute(
      req(`http://localhost/api/events/${eventId}/publish`, { cookie, csrf }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(publish.status).toBe(403);
    expect((await publish.json()).code).toBe("ENTITLEMENT_REQUIRED");

    // 5. Guest RSVP on the one general link, flag-off product:
    //    household of three confirms, no account, no code hero.
    const rsvp = await generalRsvpRoute(
      req(`http://localhost/api/invite/general/${eventId}`, {
        body: { name: "Aunt Salwa", partySize: 3, attending: true },
      }),
      { params: Promise.resolve({ eventId }) },
    );
    expect(rsvp.status).toBe(201);
    const { guest } = await rsvp.json();
    expect(guest.name).toBe("Aunt Salwa");
    expect(guest.partySize).toBe(3);

    // The stranger sees the reply in their own guest list.
    const guests = await eventRoute(
      req(`http://localhost/api/events/${eventId}`, { method: "GET", cookie }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(guests.status).toBe(200);
    const guestBody = JSON.stringify(await guests.json());
    expect(guestBody).toContain("Aunt Salwa");

    // Zero operator intervention, proven: no pass, no activation
    // code/request, no operator audit row exists in this database.
    const db = await getDb();
    for (const table of ["event_passes", "activation_codes", "activation_requests"]) {
      const count = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
      expect(Number(count?.n), table).toBe(0);
    }
    const operatorRows = await db.prepare(
      `SELECT COUNT(*) AS n FROM access_audit_log WHERE actor_kind = 'operator'`,
    ).get();
    expect(Number(operatorRows?.n)).toBe(0);
    const operators = await db.prepare(
      `SELECT COUNT(*) AS n FROM host_accounts WHERE is_operator = 1`,
    ).get();
    expect(Number(operators?.n)).toBe(0);
  });

  it("a second stranger sees none of the first stranger's occasion", async () => {
    const first = await registerRoute(req("http://localhost/api/auth/register", {
      body: { email: `one-${randomUUID()}@example.com`, password: "stranger-password-1" },
    }));
    const a = cookiesFrom(first);
    const date = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
    const create = await createEventRoute(req("http://localhost/api/events", {
      cookie: a.cookie, csrf: a.csrf,
      body: { name: "Private Night", date, saveToAccount: true },
    }));
    expect(create.status).toBe(201);
    const eventId = (await create.json()).event.id as string;

    const second = await registerRoute(req("http://localhost/api/auth/register", {
      body: { email: `two-${randomUUID()}@example.com`, password: "stranger-password-1" },
    }));
    const b = cookiesFrom(second);
    const list = await listEventsRoute(req("http://localhost/api/events", {
      method: "GET", cookie: b.cookie,
    }));
    const listed = (await list.json()).events as { id: string }[];
    expect(listed.map((e) => e.id)).not.toContain(eventId);
    // And editing it as the second stranger is refused.
    const edit = await editEventRoute(
      req(`http://localhost/api/events/${eventId}`, {
        method: "PATCH", cookie: b.cookie, csrf: b.csrf, body: { name: "Hijacked" },
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(edit.status).toBe(403);
  });
});
