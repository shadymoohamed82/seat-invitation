/**
 * Guest import idempotency (Design46 lane B).
 *
 * Defect: save() treated a malformed 201 as failure (Design45) and
 * offered Try again — but the retry re-POSTed the same rows with no
 * operation id, so when the first request had actually committed
 * server-side and only the transport/response was malformed, the
 * retry duplicated every guest.
 *
 * Pins: one operationId per submitted payload; a retry with the same
 * operationId + same rows replays the server's original outcome
 * (same guest ids, counts from server truth, skipped named with
 * their submitted index) and creates nobody new; the same
 * operationId with different rows is a named 409 conflict, never a
 * silent second import; the key is scoped event+account, so the
 * same operationId on another event/account is its own operation
 * and a non-owner gets 403, never another tenant's replay.
 * No operationId = today's behaviour (opt-in, old clients keep working).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { provisionHostSecret } from "@/lib/host-auth";
import { POST as guestsRoute } from "@/app/api/events/[id]/guests/route";
import { makeEvent, useTempDb } from "./setup";

let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

interface Owned { eventId: string; accountId: string; cookie: string; csrf: string; secret: string }
async function ownedEvent(name = "Idempotency Dinner"): Promise<Owned> {
  const event = await makeEvent(name);
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  await (await getDb()).prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`).run(account.id, event.id);
  const { token, csrfToken } = await createSession(account.id, "test device");
  const secret = (await provisionHostSecret(event.id)) as string;
  return { eventId: event.id, accountId: account.id, secret, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}

function post(o: Owned, body: unknown, auth: "account" | "secret" | "none" = "account") {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (auth === "account") { headers.Cookie = o.cookie; headers["x-csrf-token"] = o.csrf; }
  const url = `http://localhost/api/events/${o.eventId}/guests${auth === "secret" ? `?host=${encodeURIComponent(o.secret)}` : ""}`;
  return guestsRoute(
    new NextRequest(url, { method: "POST", headers, body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: o.eventId }) },
  );
}

async function guestCount(eventId: string): Promise<number> {
  const db = await getDb();
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(eventId) as { n: number };
  return Number(r.n);
}

const ROWS = [
  { name: "Sara Adel", partySize: 2, group: null, phone: "+20 100 123 4567", meal: null },
  { name: "x".repeat(121), partySize: 1, group: null, phone: null, meal: null },
  { name: "Omar Adel", partySize: 1, group: "Family", phone: null, meal: null },
];

beforeEach(async () => { await useTempDb(); });

describe("guest import operation id", () => {
  it("retry with same operationId + same rows replays: same ids, nobody duplicated, skipped indexed", async () => {
    const o = await ownedEvent();
    const operationId = randomUUID();
    const first = await post(o, { rows: ROWS, operationId });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.saved).toBe(2);
    expect(firstBody.guests.map((g: { name: string }) => g.name)).toEqual(["Sara Adel", "Omar Adel"]);
    expect(firstBody.skipped).toHaveLength(1);
    expect(firstBody.skipped[0].index).toBe(1);
    expect(firstBody.skipped[0].reason).toMatch(/too long/);
    expect(await guestCount(o.eventId)).toBe(2);

    // The malformed-success retry: identical payload, same operation.
    const retry = await post(o, { rows: ROWS, operationId });
    expect(retry.status).toBe(201);
    const retryBody = await retry.json();
    expect(retryBody.saved).toBe(2);
    expect(retryBody.guests.map((g: { id: string }) => g.id))
      .toEqual(firstBody.guests.map((g: { id: string }) => g.id));
    expect(retryBody.skipped[0].index).toBe(1);
    expect(await guestCount(o.eventId)).toBe(2);
  });

  it("concurrent double-submit with one operationId creates one set", async () => {
    const o = await ownedEvent();
    const operationId = randomUUID();
    const [a, b] = await Promise.all([
      post(o, { rows: ROWS, operationId }),
      post(o, { rows: ROWS, operationId }),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const [ab, bb] = [await a.json(), await b.json()];
    expect(bb.guests.map((g: { id: string }) => g.id).sort())
      .toEqual(ab.guests.map((g: { id: string }) => g.id).sort());
    expect(await guestCount(o.eventId)).toBe(2);
  });

  it("same operationId with different rows is a named 409, creates nobody", async () => {
    const o = await ownedEvent();
    const operationId = randomUUID();
    expect((await post(o, { rows: ROWS, operationId })).status).toBe(201);
    const conflict = await post(o, {
      rows: [{ name: "Someone Else", partySize: 1, group: null, phone: null, meal: null }],
      operationId,
    });
    expect(conflict.status).toBe(409);
    const body = await conflict.json();
    expect(body.code).toBe("CONFLICT");
    expect(await guestCount(o.eventId)).toBe(2);
  });

  it("scoped event+account: same operationId on another event is its own import; non-owner gets no replay", async () => {
    const a = await ownedEvent("Event A");
    const b = await ownedEvent("Event B");
    const operationId = randomUUID();
    expect((await post(a, { rows: ROWS, operationId })).status).toBe(201);
    // Another tenant reusing the id on THEIR event imports their own guests.
    const other = await post(b, { rows: ROWS, operationId });
    expect(other.status).toBe(201);
    expect((await other.json()).saved).toBe(2);
    expect(await guestCount(b.eventId)).toBe(2);
    // A non-owner aiming the id at A's event is refused, replay never leaks.
    const intruder: Owned = { ...b, eventId: a.eventId };
    const refused = await post(intruder, { rows: ROWS, operationId });
    expect(refused.status).toBe(403);
    expect(await guestCount(a.eventId)).toBe(2);
  });

  it("secret-link caller retries dedupe under their own scope", async () => {
    const o = await ownedEvent();
    const operationId = randomUUID();
    const first = await post(o, { rows: ROWS, operationId }, "secret");
    expect(first.status).toBe(201);
    const retry = await post(o, { rows: ROWS, operationId }, "secret");
    expect(retry.status).toBe(201);
    expect((await retry.json()).guests.map((g: { id: string }) => g.id))
      .toEqual((await first.json()).guests.map((g: { id: string }) => g.id));
    expect(await guestCount(o.eventId)).toBe(2);
  });

  it("no operationId keeps today's behaviour; a malformed operationId is refused, not ignored", async () => {
    const o = await ownedEvent();
    expect((await post(o, { rows: ROWS })).status).toBe(201);
    expect(await guestCount(o.eventId)).toBe(2);
    const bad = await post(o, { rows: ROWS, operationId: "not a key!!" });
    expect(bad.status).toBe(400);
    expect(await guestCount(o.eventId)).toBe(2);
  });
});
