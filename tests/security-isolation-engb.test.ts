/**
 * Eng round slice B — cross-account isolation at the HANDLER level
 * (not middleware-only review) + regression tests for the holes
 * this audit found:
 *  1. Guest restore was not event-scoped: the host of event A (or
 *     anyone, via the open demo) could restore a deleted guest of
 *     event B by id and receive the full guest row — invite token,
 *     entry code and phone included.
 *  2. Invite tokens rode raw in rate-limit scopes, so the DB-backed
 *     `booking` preset stored live guest tokens in
 *     rate_limit_counters.key (and therefore in backups).
 *  3. publicEvent carried ownerAccountId to every guest/anonymous
 *     reader of the public event payload.
 *  4. POST /api/ai/organize-guests spent the AI budget on the
 *     "manage" action with mutating:false — a deputy/team member
 *     could spend it (D-AI7: host-only) and a cookie-auth call
 *     needed no CSRF token.
 * Scratch DB only (useTempDb). Flags stay OFF (team/account
 * authority/lock defaults) except where a test says otherwise.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb, rows } from "@/lib/db";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { provisionDeputy } from "@/lib/host-recovery";
import { getGuestById, removeGuest, saveGuests } from "@/features/guests";
import { createHall } from "@/features/halls";
import { createTemplateFromEvent } from "@/features/templates";
import { GET as getEventRoute, PATCH as patchEvent, DELETE as deleteEventRoute } from "@/app/api/events/[id]/route";
import { GET as getPublic } from "@/app/api/events/[id]/public/route";
import { GET as getExport } from "@/app/api/events/[id]/export/route";
import { GET as getAudit } from "@/app/api/events/[id]/audit/route";
import { POST as postGuests } from "@/app/api/events/[id]/guests/route";
import { PATCH as patchGuest } from "@/app/api/events/[id]/guests/[guestId]/route";
import { POST as postDoorCredential } from "@/app/api/events/[id]/door-credential/route";
import { GET as getHallRoute, PATCH as patchHall } from "@/app/api/halls/[id]/route";
import { GET as getTemplateRoute, DELETE as deleteTemplateRoute } from "@/app/api/templates/[id]/route";
import { POST as postConfirm } from "@/app/api/invite/[token]/confirm/route";
import { POST as postOrganize } from "@/app/api/ai/organize-guests/route";

await useTempDb();

let ipCounter = 1;
interface Actor { accountId: string; token: string; csrf: string }
async function actor(email: string): Promise<Actor> {
  const { account } = await createAccount(email, "correct-horse-battery-staple");
  const s = await createSession(account.id);
  return { accountId: account.id, token: s.token, csrf: s.csrfToken };
}
function req(method: string, url: string, opts: {
  actor?: Actor; body?: unknown; csrf?: boolean; hostSecret?: string;
} = {}): NextRequest {
  const ip = `203.0.113.${(ipCounter++ % 250) + 1}`;
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": ip, "x-forwarded-for": ip,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.actor) {
    headers.Cookie = `si_session=${opts.actor.token}; si_csrf=${opts.actor.csrf}`;
    if (opts.csrf !== false) headers["x-csrf-token"] = opts.actor.csrf;
  }
  const full = opts.hostSecret
    ? `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(opts.hostSecret)}`
    : url;
  return new NextRequest(new URL(full), {
    method, headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const p = (id: string) => ({ params: Promise.resolve({ id }) });

let A: Actor, B: Actor;
let eventA: string, eventB: string, guestB: string, guestBToken: string;
let hallA: string, templateA: string, deputySecretA: string;

beforeAll(async () => {
  A = await actor("a-engb@example.com");
  B = await actor("b-engb@example.com");
  const ea = await makeEvent("A Night");
  const eb = await makeEvent("B Night");
  eventA = ea.id; eventB = eb.id;
  await claimEvent(eventA, A.accountId);
  await claimEvent(eventB, B.accountId);
  const [g] = await saveGuests(eventB, [{ name: "Bee Guest", partySize: 1, phone: "+201000000000" }]);
  guestB = g.id; guestBToken = g.token!;
  deputySecretA = (await provisionDeputy(eventA, "Deputy A")).deputySecret;
  const hall = await createHall(A.accountId, {
    name: "A Hall",
    layout: [{ label: "T1", kind: "round", x: 50, y: 50, vip: false, seats: 8 }],
    theme: { bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F", gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D" },
  } as never);
  hallA = hall.id;
  templateA = (await createTemplateFromEvent(eventA, "A Template", A.accountId)).id;
});

describe("account B cannot read or mutate account A's event (handlers)", () => {
  it("dashboard payload hides guests/stats from B; export/audit refuse", async () => {
    const dash = await getEventRoute(req("GET", `http://x/api/events/${eventA}`, { actor: B }), p(eventA));
    const body = await dash.json();
    expect(body.host).toBe(false);
    expect(body.guests).toEqual([]);
    expect(body.stats).toBeNull();
    expect((await getExport(req("GET", `http://x/api/events/${eventA}/export`, { actor: B }), p(eventA))).status).toBe(403);
    expect((await getAudit(req("GET", `http://x/api/events/${eventA}/audit`, { actor: B }), p(eventA))).status).toBe(403);
  });
  it("PATCH, DELETE, guests POST and door-credential POST refuse B", async () => {
    expect((await patchEvent(req("PATCH", `http://x/api/events/${eventA}`, { actor: B, body: { name: "Hijacked" } }), p(eventA))).status).toBe(403);
    expect((await deleteEventRoute(req("DELETE", `http://x/api/events/${eventA}`, { actor: B }), p(eventA))).status).toBe(403);
    expect((await postGuests(req("POST", `http://x/api/events/${eventA}/guests`, { actor: B, body: { rows: [{ name: "Intruder", partySize: 1 }] } }), p(eventA))).status).toBe(403);
    expect((await postDoorCredential(req("POST", `http://x/api/events/${eventA}/door-credential`, { actor: B }), p(eventA))).status).toBe(403);
    const dash = await (await getEventRoute(req("GET", `http://x/api/events/${eventA}`, { actor: A }), p(eventA))).json();
    expect(dash.event.name).toBe("A Night");
    expect(dash.guests).toEqual([]);
  });
  it("B cannot read/patch A's hall or read/delete A's template (404, no existence leak)", async () => {
    expect((await getHallRoute(req("GET", `http://x/api/halls/${hallA}`, { actor: B }), p(hallA))).status).toBe(404);
    expect((await patchHall(req("PATCH", `http://x/api/halls/${hallA}`, { actor: B, body: { name: "Hijacked" } }), p(hallA))).status).toBe(404);
    expect((await getTemplateRoute(req("GET", `http://x/api/templates/${templateA}`, { actor: B }), p(templateA))).status).toBe(404);
    expect((await deleteTemplateRoute(req("DELETE", `http://x/api/templates/${templateA}`, { actor: B }), p(templateA))).status).toBe(404);
    expect((await getHallRoute(req("GET", `http://x/api/halls/${hallA}`, { actor: A }), p(hallA))).status).toBe(200);
  });
});

describe("hole 1: guest restore is event-scoped", () => {
  it("host of A cannot restore B's deleted guest through A's event id", async () => {
    await removeGuest(guestB);
    expect(await getGuestById(guestB)).toBeUndefined();
    const res = await patchGuest(
      req("PATCH", `http://x/api/events/${eventA}/guests/${guestB}`, { actor: A, body: { action: "restore" } }),
      { params: Promise.resolve({ id: eventA, guestId: guestB }) },
    );
    expect(res.status).toBe(404);
    const text = await res.text();
    expect(text).not.toContain(guestBToken);
    expect(await getGuestById(guestB)).toBeUndefined();
    // The rightful host still can.
    const ok = await patchGuest(
      req("PATCH", `http://x/api/events/${eventB}/guests/${guestB}`, { actor: B, body: { action: "restore" } }),
      { params: Promise.resolve({ id: eventB, guestId: guestB }) },
    );
    expect(ok.status).toBe(200);
    expect((await getGuestById(guestB))?.eventId).toBe(eventB);
  });
});

describe("hole 2: invite token never lands raw in rate-limit storage", () => {
  it("confirm writes a hashed scope key only", async () => {
    const res = await postConfirm(
      req("POST", `http://x/api/invite/${guestBToken}/confirm`, { body: {} }),
      { params: Promise.resolve({ token: guestBToken }) },
    );
    expect([200, 400, 409]).toContain(res.status);
    const db = await getDb();
    const keys = rows<{ key: string }>(
      await db.prepare(`SELECT key FROM rate_limit_counters`).all(),
    ).map((r) => r.key);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).not.toContain(guestBToken);
  });
});

describe("hole 3: public payload carries no owner account id", () => {
  it("GET /public and anonymous dashboard omit ownerAccountId", async () => {
    const pub = await (await getPublic(req("GET", `http://x/api/events/${eventB}/public`), p(eventB))).json();
    expect(pub.event).not.toHaveProperty("ownerAccountId");
    expect(JSON.stringify(pub)).not.toContain(B.accountId);
    const dash = await (await getEventRoute(req("GET", `http://x/api/events/${eventB}`), p(eventB))).json();
    expect(dash.event).not.toHaveProperty("ownerAccountId");
  });
});

describe("hole 4: AI organize is host-only + CSRF (D-AI7)", () => {
  const body = () => ({ eventId: eventA, lines: [{ index: 0, text: "Mona +2" }] });
  it("deputy cannot spend the AI budget", async () => {
    const res = await postOrganize(req("POST", "http://x/api/ai/organize-guests", { body: body(), hostSecret: deputySecretA }));
    expect(res.status).toBe(403);
  });
  it("owning account without CSRF token is refused before any model call", async () => {
    const res = await postOrganize(req("POST", "http://x/api/ai/organize-guests", { actor: A, body: body(), csrf: false }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF_FAILED");
  });
  it("stranger account is refused", async () => {
    const res = await postOrganize(req("POST", "http://x/api/ai/organize-guests", { actor: B, body: body() }));
    expect(res.status).toBe(403);
  });
});
