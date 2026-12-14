/**
 * GET /api/checkin/events privacy (P0-2 follow-up, Wave 5 Worker A2).
 *
 * REGRESSION: the door-picker list returned EVERY upcoming event to
 * anyone — the same exposure class Worker A fixed in GET /api/events
 * (P0-1), in the second route that lists events. A bare /checkin or
 * /door page offered a stranger the names, dates and guest counts of
 * other people's dinners to pick from.
 *
 * The rule this file pins (same principle as P0-1, via the same
 * listVisibleEvents source of truth):
 *
 *   - anonymous bare request (no session): the DEMO event only
 *     (when upcoming). The demo is the product's public front door.
 *   - a signed-in account: the demo + the events IT owns — never
 *     anyone else's, never an unowned secret-link event.
 *   - a host secret (?host=) never expands the list.
 *   - a dead / garbage session cookie is treated as anonymous.
 *   - ?event=<id> returns that ONE event only with its door
 *     credential or the owner session (security A: the id travels
 *     in public guest links and is NOT a credential). Id alone,
 *     unknown, or past: empty list (200), never confirm or deny.
 *   - past events are never listed, in either mode.
 *
 * Runs on pg-mem (the Postgres path production uses on Vercel/Neon),
 * through the real route handler with real NextRequest objects.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { __setDbForTests, closeDb } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { createEventWithHostSecret } from "@/features/events";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/features/events";
import { GET as listCheckinEventsRoute } from "@/app/api/checkin/events/route";
import { rotateDoorCredential } from "@/lib/door-credential";

const PASSWORD = "correct-horse-battery-staple";

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

async function listAs(
  sessionToken?: string,
  extraQuery = "",
  doorCredential?: string,
): Promise<{ status: number; ids: string[] }> {
  const headers: Record<string, string> = { "x-forwarded-for": nextIp() };
  if (doorCredential) headers["x-door-credential"] = doorCredential;
  if (sessionToken) headers.Cookie = `si_session=${sessionToken}`;
  const res = await listCheckinEventsRoute(
    new NextRequest(new URL(`http://localhost/api/checkin/events${extraQuery}`), {
      method: "GET",
      headers,
    }),
  );
  const body = await res.json();
  return { status: res.status, ids: (body.events ?? []).map((e: { id: string }) => e.id) };
}

describe("GET /api/checkin/events — scoped listing (P0-2 follow-up)", () => {
  let tokenA: string;
  let tokenB: string;
  let eventAId: string;
  let eventBId: string;
  let unownedId: string;
  let unownedSecret: string;
  let pastId: string;

  // Hook timeout: the setup does real work (pg-mem adapter, demo
  // seed, two scrypt password hashes) that legitimately exceeds
  // vitest's 10 s default hook timeout when the full suite runs two
  // workers in parallel on a small machine — the same starvation
  // that times out event-list-privacy.test.ts under full-suite load.
  // 60 s is a ceiling, not a target: standalone it finishes in ~4 s.
  beforeAll(async () => {
    await __setDbForTests(await createPgMemAdapter());
    await ensureDemoSeeded();
    const { account: accountA } = await createAccount("checkin-a@example.com", PASSWORD);
    const { account: accountB } = await createAccount("checkin-b@example.com", PASSWORD);
    tokenA = (await createSession(accountA.id)).token;
    tokenB = (await createSession(accountB.id)).token;

    const evA = await createEventWithHostSecret({
      name: "Checkin privacy — owned by A",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventAId = evA.event.id;
    expect(await claimEvent(eventAId, accountA.id)).toEqual({ outcome: "claimed" });

    const evB = await createEventWithHostSecret({
      name: "Checkin privacy — owned by B",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventBId = evB.event.id;
    expect(await claimEvent(eventBId, accountB.id)).toEqual({ outcome: "claimed" });

    const evU = await createEventWithHostSecret({
      name: "Checkin privacy — unowned secret-link event",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    unownedId = evU.event.id;
    unownedSecret = evU.hostSecret;

    // Past event (owned by A): the upcoming filter must keep it out
    // of the door picker in every mode.
    const evP = await createEventWithHostSecret({
      name: "Checkin privacy — past event",
      date: "2020-01-10T19:00:00",
      venueId: "grand-hall",
    });
    pastId = evP.event.id;
    expect(await claimEvent(pastId, accountA.id)).toEqual({ outcome: "claimed" });
  }, 60_000);

  afterAll(async () => {
    await closeDb();
  });

  it("anonymous bare request sees the demo only — never other people's events", async () => {
    const { status, ids } = await listAs();
    expect(status).toBe(200);
    expect(ids).toEqual([DEMO_EVENT_ID]);
  });

  it("account A sees A-owned + demo, never B's, the unowned event, or the past event", async () => {
    const { status, ids } = await listAs(tokenA);
    expect(status).toBe(200);
    expect(ids).toContain(DEMO_EVENT_ID);
    expect(ids).toContain(eventAId);
    expect(ids).not.toContain(eventBId);
    expect(ids).not.toContain(unownedId);
    expect(ids).not.toContain(pastId);
  });

  it("account B sees B-owned + demo, never A's, the unowned event, or the past event", async () => {
    const { status, ids } = await listAs(tokenB);
    expect(status).toBe(200);
    expect(ids).toContain(DEMO_EVENT_ID);
    expect(ids).toContain(eventBId);
    expect(ids).not.toContain(eventAId);
    expect(ids).not.toContain(unownedId);
    expect(ids).not.toContain(pastId);
  });

  it("a host secret (?host=) never expands the list", async () => {
    const { status, ids } = await listAs(undefined, `?host=${encodeURIComponent(unownedSecret)}`);
    expect(status).toBe(200);
    expect(ids).toEqual([DEMO_EVENT_ID]);
  });

  it("a dead session cookie is anonymous — demo only, no error", async () => {
    const { status, ids } = await listAs("dead-session-token");
    expect(status).toBe(200);
    expect(ids).toEqual([DEMO_EVENT_ID]);
  });

  it("?event=<unowned id> alone returns nothing — the id is not a credential (security A)", async () => {
    const { status, ids } = await listAs(undefined, `?event=${encodeURIComponent(unownedId)}`);
    expect(status).toBe(200);
    expect(ids).toEqual([]);
  });

  it("?event=<unowned id> with its door credential returns that one event", async () => {
    const cred = (await rotateDoorCredential(unownedId))!;
    const { status, ids } = await listAs(undefined, `?event=${encodeURIComponent(unownedId)}`, cred);
    expect(status).toBe(200);
    expect(ids).toEqual([unownedId]);
  });

  it("?event=<foreign owned id> alone returns nothing; owner session returns it", async () => {
    const anon = await listAs(undefined, `?event=${encodeURIComponent(eventBId)}`);
    expect(anon.status).toBe(200);
    expect(anon.ids).toEqual([]);
    const owner = await listAs(tokenB, `?event=${encodeURIComponent(eventBId)}`);
    expect(owner.ids).toEqual([eventBId]);
  });

  it("?event=<unknown id> returns an empty list, not an error", async () => {
    const { status, ids } = await listAs(undefined, "?event=00000000-0000-0000-0000-000000000000");
    expect(status).toBe(200);
    expect(ids).toEqual([]);
  });

  it("?event=<past id> returns an empty list — the door is for tonight, not last year", async () => {
    const { status, ids } = await listAs(tokenA, `?event=${encodeURIComponent(pastId)}`);
    expect(status).toBe(200);
    expect(ids).toEqual([]);
  });
});
