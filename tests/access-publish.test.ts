/**
 * Access-control slice 1 — publish boundary proof.
 *
 * Checks first (slice A §6.2 row 1): a draft's guest links are
 * inert and show no event details, draft door/export refuse
 * server-side with named 403 codes, publish attaches a pass
 * atomically (owner account only — never the secret link, never a
 * deputy), double-publish is idempotent, concurrent publish has
 * exactly one winner, and a published night survives pass
 * revoke/refund (guest protection, slice A §2.4). Everything is
 * behind ACCESS_LOCK_MODE: off/shadow change no behaviour.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { provisionHostSecret } from "@/lib/host-auth";
import { saveGuests } from "@/features/guests";
import { publishEvent } from "@/features/access";
import { POST as publishRoute } from "@/app/api/events/[id]/publish/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";
import { POST as generalRoute } from "@/app/api/invite/general/[eventId]/route";
import { GET as publicRoute } from "@/app/api/events/[id]/public/route";
import { GET as exportRoute } from "@/app/api/events/[id]/export/route";
import { POST as checkinRoute } from "@/app/api/checkin/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";
import { GET as doorGuestsRoute } from "@/app/api/checkin/guests/route";
import { makeEvent, useTempDb, doorCredHeaders, withDoorCreds } from "./setup";

const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
const PAST = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

function req(
  method: string,
  url: string,
  opts: { body?: unknown; cookie?: string; csrf?: string } = {},
): NextRequest {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  // Security A: door calls carry the setup-issued credential.
  const body = opts.body as { eventId?: string; events?: Record<string, unknown>[] } | undefined;
  if (body?.events) withDoorCreds(body as { events: Record<string, unknown>[] });
  Object.assign(headers, doorCredHeaders(
    new URL(url).searchParams.get("event") ?? body?.eventId,
  ));
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

async function insertPass(partial: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  const row = {
    account_id: null, attached_event_id: null, kind: "event_pass",
    subscription_ref: null, status: "available", guest_cap: 120,
    source: "manual", source_ref: null,
    granted_at: new Date().toISOString(), expires_at: FUTURE, ...partial,
  };
  const cols = Object.keys(row);
  await (await getDb())
    .prepare(`INSERT INTO event_passes (id, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")})`)
    .run(id, ...Object.values(row));
  return id;
}

interface Owned { eventId: string; accountId: string; cookie: string; csrf: string; secret: string }
async function ownedEvent(name = "Draft Dinner"): Promise<Owned> {
  const event = await makeEvent(name);
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  await (await getDb())
    .prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(account.id, event.id);
  const { token, csrfToken } = await createSession(account.id, "test device");
  const secret = (await provisionHostSecret(event.id)) as string;
  return {
    eventId: event.id, accountId: account.id, secret,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken,
  };
}

async function addGuest(eventId: string, partySize = 2) {
  const [guest] = await saveGuests(eventId, [{ name: "Guest One", partySize }]);
  return { ...guest, token: guest.token as string, entryCode: guest.entryCode as string };
}

const publishParams = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.restoreAllMocks();
});

describe("publishEvent — atomic attach, owner only", () => {
  it("attaches the smallest covering pass, sets published_at, audits", async () => {
    const o = await ownedEvent();
    await addGuest(o.eventId, 4);
    const big = await insertPass({ account_id: o.accountId, guest_cap: 600 });
    const small = await insertPass({ account_id: o.accountId, guest_cap: 120 });
    const result = await publishEvent({ eventId: o.eventId, accountId: o.accountId });
    expect(result).toMatchObject({ ok: true, alreadyPublished: false, passId: small, guestCap: 120 });
    const db = await getDb();
    const ev = await db.prepare(`SELECT published_at FROM events WHERE id = ?`).get(o.eventId);
    expect(ev?.published_at).toBeTruthy();
    const pass = await db.prepare(`SELECT status, attached_event_id, activated_at FROM event_passes WHERE id = ?`).get(small);
    expect(pass).toMatchObject({ status: "active", attached_event_id: o.eventId });
    expect(pass?.activated_at).toBeTruthy();
    const untouched = await db.prepare(`SELECT status FROM event_passes WHERE id = ?`).get(big);
    expect(untouched?.status).toBe("available");
    const audit = await db.prepare(`SELECT actor_kind, action, pass_id, event_id FROM access_audit_log`).all();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor_kind: "owner", action: "publish_event", pass_id: small, event_id: o.eventId });
  });

  it("double-publish is an idempotent no-op (no second pass spent)", async () => {
    const o = await ownedEvent();
    await insertPass({ account_id: o.accountId });
    const spare = await insertPass({ account_id: o.accountId });
    const first = await publishEvent({ eventId: o.eventId, accountId: o.accountId });
    const second = await publishEvent({ eventId: o.eventId, accountId: o.accountId });
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.alreadyPublished).toBe(true);
      expect(second.passId).toBe(first.passId);
      expect(second.publishedAt).toBe(first.publishedAt);
    }
    const spareRow = await (await getDb()).prepare(`SELECT status FROM event_passes WHERE id = ?`).get(spare);
    expect(spareRow?.status).toBe("available");
  });

  it("refuses: no pass, cap too small, expired, other account's pass, non-owner", async () => {
    const o = await ownedEvent();
    // 200 billable seats (party size is capped per guest row).
    await saveGuests(o.eventId,
      Array.from({ length: 10 }, (_, i) => ({ name: `Guest ${i}`, partySize: 20 })));
    expect(await publishEvent({ eventId: o.eventId, accountId: o.accountId }))
      .toMatchObject({ ok: false, code: "ENTITLEMENT_REQUIRED" });
    await insertPass({ account_id: o.accountId, guest_cap: 120 });
    expect(await publishEvent({ eventId: o.eventId, accountId: o.accountId }))
      .toMatchObject({ ok: false, code: "GUEST_CAP_EXCEEDED" });
    await insertPass({ account_id: o.accountId, guest_cap: 600, expires_at: PAST });
    const { account: other } = await createAccount("other@example.com", "correct-horse-battery");
    await insertPass({ account_id: other.id, guest_cap: 600 });
    expect(await publishEvent({ eventId: o.eventId, accountId: o.accountId }))
      .toMatchObject({ ok: false, code: "GUEST_CAP_EXCEEDED" });
    expect(await publishEvent({ eventId: o.eventId, accountId: other.id }))
      .toMatchObject({ ok: false, code: "OWNER_ACCOUNT_REQUIRED" });
    expect(await publishEvent({ eventId: "no-such", accountId: o.accountId }))
      .toMatchObject({ ok: false, code: "EVENT_NOT_FOUND" });
    const ev = await (await getDb()).prepare(`SELECT published_at FROM events WHERE id = ?`).get(o.eventId);
    expect(ev?.published_at).toBeNull();
  });

  it("concurrent publish of one event: one winner, one pass spent", async () => {
    const o = await ownedEvent();
    await insertPass({ account_id: o.accountId });
    await insertPass({ account_id: o.accountId });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => publishEvent({ eventId: o.eventId, accountId: o.accountId })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const winners = results.filter((r) => r.ok && !r.alreadyPublished);
    expect(winners).toHaveLength(1);
    const spent = await (await getDb())
      .prepare(`SELECT COUNT(*) AS n FROM event_passes WHERE status = 'active'`).get();
    expect(Number(spent?.n)).toBe(1);
  });

  it("concurrent publish of two events on one pass: exactly one wins", async () => {
    const a = await ownedEvent("Event A");
    // Same owner, second event.
    const bEvent = await makeEvent("Event B");
    await (await getDb()).prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(a.accountId, bEvent.id);
    await insertPass({ account_id: a.accountId });
    const results = await Promise.all([
      publishEvent({ eventId: a.eventId, accountId: a.accountId }),
      publishEvent({ eventId: bEvent.id, accountId: a.accountId }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === "ENTITLEMENT_REQUIRED")).toHaveLength(1);
  });
});

describe("POST /api/events/[id]/publish — owner session only", () => {
  it("secret link and anonymous cannot publish; owner can", async () => {
    const o = await ownedEvent();
    await insertPass({ account_id: o.accountId });
    const url = `http://localhost/api/events/${o.eventId}/publish`;
    const anon = await publishRoute(req("POST", url, { body: {} }), publishParams(o.eventId));
    expect(anon.status).toBe(401);
    const secret = await publishRoute(
      req("POST", `${url}?host=${o.secret}`, { body: {} }), publishParams(o.eventId));
    expect(secret.status).toBe(401);
    const noCsrf = await publishRoute(
      req("POST", url, { body: {}, cookie: o.cookie }), publishParams(o.eventId));
    expect(noCsrf.status).toBe(403);
    const owner = await publishRoute(
      req("POST", url, { body: {}, cookie: o.cookie, csrf: o.csrf }), publishParams(o.eventId));
    expect(owner.status).toBe(200);
    const body = await owner.json();
    expect(body).toMatchObject({ published: true, alreadyPublished: false });
    const again = await publishRoute(
      req("POST", url, { body: {}, cookie: o.cookie, csrf: o.csrf }), publishParams(o.eventId));
    expect(again.status).toBe(200);
    expect((await again.json()).alreadyPublished).toBe(true);
  });

  it("owner without a pass gets 403 ENTITLEMENT_REQUIRED", async () => {
    const o = await ownedEvent();
    const res = await publishRoute(
      req("POST", `http://localhost/api/events/${o.eventId}/publish`,
        { body: {}, cookie: o.cookie, csrf: o.csrf }),
      publishParams(o.eventId));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("ENTITLEMENT_REQUIRED");
  });
});

describe("draft boundary under ACCESS_LOCK_MODE=enforce", () => {
  beforeEach(() => { process.env.ACCESS_LOCK_MODE = "enforce"; });

  it("draft guest link is inert: 403 EVENT_NOT_PUBLISHED, no event details", async () => {
    const o = await ownedEvent("Secret Draft Name");
    const guest = await addGuest(o.eventId);
    const res = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token }) });
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(JSON.parse(text).code).toBe("EVENT_NOT_PUBLISHED");
    expect(text).not.toContain("Secret Draft Name");
    expect(text.toLowerCase()).not.toMatch(/pay|price|pass|subscription/);
  });

  it("draft general link, public info and export refuse; door refuses", async () => {
    const o = await ownedEvent();
    const guest = await addGuest(o.eventId);
    const general = await generalRoute(
      req("POST", `http://localhost/api/invite/general/${o.eventId}`, { body: { name: "Walk In" } }),
      { params: Promise.resolve({ eventId: o.eventId }) });
    expect(general.status).toBe(403);
    expect((await general.json()).code).toBe("EVENT_NOT_PUBLISHED");
    const pub = await publicRoute(
      req("GET", `http://localhost/api/events/${o.eventId}/public`), publishParams(o.eventId));
    expect(pub.status).toBe(403);
    const exp = await exportRoute(
      req("GET", `http://localhost/api/events/${o.eventId}/export?host=${o.secret}`),
      publishParams(o.eventId));
    expect(exp.status).toBe(403);
    expect((await exp.json()).code).toBe("ENTITLEMENT_REQUIRED");
    const door = await doorGuestsRoute(
      req("GET", `http://localhost/api/checkin/guests?event=${o.eventId}`));
    expect(door.status).toBe(403);
    expect((await door.json()).code).toBe("EVENT_NOT_PUBLISHED");
    const scan = await checkinRoute(req("POST", "http://localhost/api/checkin", {
      body: {
        operationId: randomUUID(), code: guest.entryCode,
        scannedAt: new Date().toISOString(), eventId: o.eventId,
      },
    }));
    expect(scan.status).toBe(403);
    expect((await scan.json()).code).toBe("EVENT_NOT_PUBLISHED");
  });

  it("published event: guest link, export and door work; revoke never breaks guests", async () => {
    const o = await ownedEvent();
    const guest = await addGuest(o.eventId);
    await insertPass({ account_id: o.accountId });
    expect((await publishEvent({ eventId: o.eventId, accountId: o.accountId })).ok).toBe(true);
    const invite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token }) });
    expect(invite.status).toBe(200);
    const exp = await exportRoute(
      req("GET", `http://localhost/api/events/${o.eventId}/export?host=${o.secret}`),
      publishParams(o.eventId));
    expect(exp.status).toBe(200);
    // Revoke after publish: guest + door keep working, export stops.
    await (await getDb()).prepare(
      `UPDATE event_passes SET status = 'revoked' WHERE attached_event_id = ?`).run(o.eventId);
    const invite2 = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token }) });
    expect(invite2.status).toBe(200);
    const door = await doorGuestsRoute(
      req("GET", `http://localhost/api/checkin/guests?event=${o.eventId}`));
    expect(door.status).toBe(200);
    const exp2 = await exportRoute(
      req("GET", `http://localhost/api/events/${o.eventId}/export?host=${o.secret}`),
      publishParams(o.eventId));
    expect(exp2.status).toBe(403);
  });

  it("sync: draft entries rejected permanently, published entries accepted", async () => {
    const draft = await ownedEvent("Draft");
    const draftGuest = await addGuest(draft.eventId);
    const live = await ownedEvent("Live");
    const liveGuest = await addGuest(live.eventId);
    await (await getDb()).prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id IN (?, ?)`)
      .run(draftGuest.id, liveGuest.id);
    await insertPass({ account_id: live.accountId });
    await publishEvent({ eventId: live.eventId, accountId: live.accountId });
    const res = await syncRoute(req("POST", "http://localhost/api/checkin/sync", {
      body: { events: [
        { operationId: randomUUID(), code: draftGuest.entryCode, scannedAt: new Date().toISOString(), eventId: draft.eventId },
        { operationId: randomUUID(), code: liveGuest.entryCode, scannedAt: new Date().toISOString(), eventId: live.eventId },
      ] },
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.accepted).toHaveLength(1);
    expect(body.rejected).toHaveLength(1);
    expect(body.rejected[0]).toMatchObject({ error: "EVENT_NOT_PUBLISHED", permanent: true });
  });
});

describe("flag off / shadow — zero behaviour change", () => {
  it("flag off: draft guest link and export behave exactly as today", async () => {
    const o = await ownedEvent();
    const guest = await addGuest(o.eventId);
    const invite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token }) });
    expect(invite.status).toBe(200);
    const exp = await exportRoute(
      req("GET", `http://localhost/api/events/${o.eventId}/export?host=${o.secret}`),
      publishParams(o.eventId));
    expect(exp.status).toBe(200);
  });

  it("shadow: would-block logged, guest link still works", async () => {
    process.env.ACCESS_LOCK_MODE = "shadow";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const o = await ownedEvent();
    const guest = await addGuest(o.eventId);
    const invite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token }) });
    expect(invite.status).toBe(200);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes("access.shadow_would_block"))).toBe(true);
  });
});
