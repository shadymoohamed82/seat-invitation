/**
 * Event-creation atomicity (P1-8, Wave 5 Worker E) — Postgres path.
 *
 * The same creation flow as tests/event-creation-atomicity.test.ts,
 * through the real POST route on pg-mem — the Postgres adapter
 * production uses on Vercel/Neon. This file proves the new single
 * transaction (custom venue + event + host secret + recovery code,
 * with the account claim after commit) works on the pg path,
 * including the two pg-specific risks: the venue catalogue seed
 * (ensureVenues) now runs inside the creation transaction, and the
 * secret/recovery writes join it through getDb()'s transaction
 * binding.
 *
 * pg-mem is an EMULATION of Postgres, not real Postgres: it ignores
 * BEGIN/COMMIT/ROLLBACK (the adapter emulates rollback with a
 * backup/restore snapshot — see tests/pgmem.ts), and it does not run
 * the statement-level failure-injection triggers the SQLite file
 * uses. So this file covers the happy path + validation-failure
 * guards only; the per-stage failure injections live in the SQLite
 * file. A real-Neon check is still owed before promoting (same
 * caveat as the other pg-mem files).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { __setDbForTests, closeDb, getDb, row } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { verifyHostSecret } from "@/lib/host-auth";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import {
  createAccount,
  createSession,
  getEventOwnerAccountId,
} from "@/lib/host-accounts";
import { listSeats } from "@/features/seating";
import { DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { POST as createEventRoute } from "@/app/api/events/route";

const PASSWORD = "correct-horse-battery-staple";
const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

let tagCounter = 0;
function tag(stage: string): string {
  return `P1-8 pg ${stage} ${++tagCounter}`;
}

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

async function countRows(sql: string, ...params: unknown[]): Promise<number> {
  const r = row<{ n: number }>(
    await (await getDb()).prepare(sql).get(...params),
  );
  return r?.n ?? 0;
}

function postEvents(
  body: unknown,
  session?: { token: string; csrfToken: string },
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-forwarded-for": nextIp(),
  };
  if (session) {
    headers.Cookie = `si_session=${session.token}; si_csrf=${session.csrfToken}`;
    headers["x-csrf-token"] = session.csrfToken;
  }
  return createEventRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/events — creation atomicity on the Postgres path (pg-mem)", () => {
  beforeAll(async () => {
    await __setDbForTests(await createPgMemAdapter());
  });

  afterAll(async () => {
    await closeDb();
  });

  it("custom venue + event + claim in one POST -> 201, claimed:true, working secret", async () => {
    const eventName = tag("claim-ok");
    const venueName = `${eventName} hall`;
    const { account } = await createAccount(`p18-pg-${tagCounter}@example.com`, PASSWORD);
    const { token, csrfToken } = await createSession(account.id);
    const res = await postEvents(
      {
        name: eventName,
        date: "2027-03-12T19:00:00",
        customVenue: { name: venueName, layout: LAYOUT, theme: THEME, photo: null },
        saveToAccount: true,
      },
      { token, csrfToken },
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.claimed).toBe(true);
    expect(data.warning).toBeUndefined();
    expect(await verifyHostSecret(data.event.id, data.hostSecret)).toBe(true);
    expect(await verifyRecoveryCode(data.event.id, data.recoveryCode)).toBe(true);
    expect(await getEventOwnerAccountId(data.event.id)).toBe(account.id);
    expect(await listSeats(data.event.id)).toHaveLength(120);
  });

  it("invalid custom layout -> 400, no venue row, no event row", async () => {
    const eventName = tag("bad-layout");
    const venueName = `${eventName} hall`;
    const res = await postEvents({
      name: eventName,
      date: "2027-03-12T19:00:00",
      customVenue: {
        name: venueName,
        layout: [
          { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
          { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
        ],
        theme: THEME,
        photo: null,
      },
    });
    expect(res.status).toBe(400);
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
    expect(await countRows(`SELECT COUNT(*) AS n FROM venues WHERE name = ?`, venueName)).toBe(0);
  });

  it("anonymous creation -> 201, claimed:false, NO warning", async () => {
    const eventName = tag("anon");
    const venueName = `${eventName} hall`;
    const res = await postEvents({
      name: eventName,
      date: "2027-03-12T19:00:00",
      customVenue: { name: venueName, layout: LAYOUT, theme: THEME, photo: null },
    });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.claimed).toBe(false);
    expect(data.warning).toBeUndefined();
    expect(await verifyHostSecret(data.event.id, data.hostSecret)).toBe(true);
  });
});
