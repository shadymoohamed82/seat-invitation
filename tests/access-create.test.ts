/**
 * Access-control slice 2 — account-to-create + one-draft limit.
 *
 * Checks first (slice A §6.2 row 2): anonymous creation is refused
 * with a named reason under ACCESS_LOCK_MODE=enforce, a signed-in
 * host holds ONE unpublished draft (second refused, named), a
 * grandfathered secret-only host's existing night is untouched,
 * demo rules are unchanged, and off/shadow change no behaviour.
 * Every create path is gated: form, duplicate, AI confirm.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { provisionHostSecret, DEMO_EVENT_ID } from "@/lib/host-auth";
import { evaluateAccess, getDraftHooks } from "@/features/access";
import { POST as createRoute } from "@/app/api/events/route";
import { POST as duplicateRoute } from "@/app/api/events/[id]/duplicate/route";
import { POST as aiCreateRoute } from "@/app/api/ai/create/route";
import { makeEvent, useTempDb } from "./setup";

const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
let ip = 1;
const nextIp = () => `198.51.101.${(ip++ % 250) + 1}`;

function req(url: string, opts: { body?: unknown; cookie?: string; csrf?: string } = {}) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method: "POST",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

interface Host { accountId: string; cookie: string; csrf: string }
async function host(): Promise<Host> {
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  const { token, csrfToken } = await createSession(account.id, "test device");
  return { accountId: account.id, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}

const createBody = (name = "Draft Dinner") => ({ name, date: FUTURE });
const postCreate = (h?: Host, name?: string) =>
  createRoute(req("http://localhost/api/events", {
    body: createBody(name), cookie: h?.cookie, csrf: h?.csrf,
  }));

async function eventCount(): Promise<number> {
  const r = await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM events`).get();
  return Number(r?.n ?? 0);
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
  // ACCESS_LOCK enforcing stages do NOT flip with activation;
  // authority rollback is the suite baseline (vitest.setup.ts),
  // so lock stages are the only thing varying here.
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.restoreAllMocks();
});

describe("account-to-create (form route)", () => {
  it("off: anonymous creation works exactly as today", async () => {
    const res = await postCreate();
    expect(res.status).toBe(201);
  });

  it("shadow: anonymous creation still works (log only)", async () => {
    process.env.ACCESS_LOCK_MODE = "shadow";
    const res = await postCreate();
    expect(res.status).toBe(201);
  });

  it("enforce: anonymous creation refused ACCOUNT_REQUIRED, nothing created", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const before = await eventCount();
    const res = await postCreate();
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("ACCOUNT_REQUIRED");
    expect(await eventCount()).toBe(before);
  });

  it("enforce: signed-in host creates one draft, owned by the account", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const h = await host();
    const res = await postCreate(h);
    expect(res.status).toBe(201);
    const body = await res.json();
    const row = await (await getDb())
      .prepare(`SELECT owner_account_id, published_at FROM events WHERE id = ?`)
      .get(body.event.id);
    expect(row?.owner_account_id).toBe(h.accountId);
    expect(row?.published_at).toBeNull();
  });

  it("enforce: second unpublished draft refused DRAFT_LIMIT; publishing frees the slot", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const h = await host();
    const first = await postCreate(h, "First Draft");
    expect(first.status).toBe(201);
    const second = await postCreate(h, "Second Draft");
    expect(second.status).toBe(403);
    expect((await second.json()).code).toBe("DRAFT_LIMIT");
    // Publish the first (slice 1 stamps published_at): slot frees.
    const firstId = (await first.json()).event.id;
    await (await getDb())
      .prepare(`UPDATE events SET published_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), firstId);
    const third = await postCreate(h, "Next Night");
    expect(third.status).toBe(201);
  });

  it("enforce: concurrent creates for one account — exactly one draft wins", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const h = await host();
    const [a, b] = await Promise.all([postCreate(h, "Race A"), postCreate(h, "Race B")]);
    expect([a.status, b.status].sort()).toEqual([201, 403]);
    const drafts = await (await getDb())
      .prepare(`SELECT COUNT(*) AS n FROM events WHERE owner_account_id = ? AND published_at IS NULL`)
      .get(h.accountId);
    expect(Number(drafts?.n)).toBe(1);
  });

  it("enforce: another account's draft never blocks this host", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const a = await host();
    const b = await host();
    expect((await postCreate(a)).status).toBe(201);
    expect((await postCreate(b)).status).toBe(201);
  });
});

describe("duplicate is a create (new draft, own pass later)", () => {
  async function grandfathered() {
    const event = await makeEvent("Grandfathered Night");
    await (await getDb())
      .prepare(`UPDATE events SET published_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), event.id);
    const secret = (await provisionHostSecret(event.id)) as string;
    return { eventId: event.id, secret };
  }
  const dup = (id: string, h?: Host, secret?: string) =>
    duplicateRoute(
      req(`http://localhost/api/events/${id}/duplicate${secret ? `?host=${secret}` : ""}`, {
        body: { name: "Next Year", date: FUTURE }, cookie: h?.cookie, csrf: h?.csrf,
      }),
      { params: Promise.resolve({ id }) },
    );

  it("enforce: secret-only host cannot duplicate into a new event; source untouched", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const g = await grandfathered();
    const before = await eventCount();
    const res = await dup(g.eventId, undefined, g.secret);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("ACCOUNT_REQUIRED");
    expect(await eventCount()).toBe(before);
  });

  it("enforce: signed-in host duplicates into an owned draft; second duplicate refused", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const g = await grandfathered();
    const h = await host();
    await (await getDb())
      .prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(h.accountId, g.eventId);
    const first = await dup(g.eventId, h);
    expect(first.status).toBe(201);
    const copyId = (await first.json()).event.id;
    const row = await (await getDb())
      .prepare(`SELECT owner_account_id, published_at FROM events WHERE id = ?`)
      .get(copyId);
    expect(row?.owner_account_id).toBe(h.accountId);
    expect(row?.published_at).toBeNull();
    const second = await dup(g.eventId, h);
    expect(second.status).toBe(403);
    expect((await second.json()).code).toBe("DRAFT_LIMIT");
  });

  it("off: secret-only duplicate works exactly as today", async () => {
    const g = await grandfathered();
    const res = await dup(g.eventId, undefined, g.secret);
    expect(res.status).toBe(201);
  });
});

describe("AI confirm is a create (one-draft applies, replay does not)", () => {
  async function aiCreate(h: Host) {
    const key = randomUUID();
    await (await getDb())
      .prepare(`INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at) VALUES (?, ?, NULL, ?)`)
      .run(h.accountId, key, new Date().toISOString());
    const proposal = {
      name: "AI Draft", nameAssumed: false, date: FUTURE, timeAssumed: false,
      venueId: null, venueName: null, venueAssumed: false, seating: null,
      guestCount: 50, countExact: true, meals: "none", mealNames: [],
      mealNamesAr: [], mealsAssumed: false, linkMode: "private",
      doorMode: "qr", eventType: "custom", typeAssumed: false,
      templateId: null, seatingOff: true, idempotencyKey: key,
    };
    const call = () => aiCreateRoute(req("http://localhost/api/ai/create", {
      body: { proposal, idempotencyKey: key }, cookie: h.cookie, csrf: h.csrf,
    }));
    return { call };
  }

  it("enforce: AI create refused DRAFT_LIMIT when a draft exists; replay still answers", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const h = await host();
    const first = await aiCreate(h);
    expect((await first.call()).status).toBe(201);
    // Idempotent replay of the SAME proposal: the draft it made is
    // the answer, never a draft-limit refusal.
    expect((await first.call()).status).toBe(200);
    const second = await aiCreate(h);
    const res = await second.call();
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("DRAFT_LIMIT");
  });
});

describe("draft hooks for the screens slice (data only)", () => {
  it("draft event: watermark on, hard cap and fitting pass cap named", async () => {
    const h = await host();
    process.env.ACCESS_LOCK_MODE = "enforce";
    const res = await postCreate(h);
    const id = (await res.json()).event.id;
    const hooks = await getDraftHooks(id);
    expect(hooks).toMatchObject({
      isDraft: true, watermark: true, draftGuestHardCap: 600,
      billableGuests: 0, fittingPassCap: 120,
    });
  });

  it("published and demo events: no watermark", async () => {
    const event = await makeEvent("Live Night");
    await (await getDb())
      .prepare(`UPDATE events SET published_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), event.id);
    expect(await getDraftHooks(event.id)).toMatchObject({ isDraft: false, watermark: false });
    expect(await getDraftHooks(DEMO_EVENT_ID)).toMatchObject({ isDraft: false, watermark: false });
  });

  it("evaluateAccess names DRAFT_LIMIT for a second draft", async () => {
    const h = await host();
    process.env.ACCESS_LOCK_MODE = "enforce";
    expect((await postCreate(h)).status).toBe(201);
    const decision = await evaluateAccess({ action: "create_event", accountId: h.accountId });
    expect(decision).toMatchObject({ allowed: false, reasonCode: "DRAFT_LIMIT" });
    const anon = await evaluateAccess({ action: "create_event", accountId: null });
    expect(anon).toMatchObject({ allowed: false, reasonCode: "ACCOUNT_REQUIRED" });
  });
});
