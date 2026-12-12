/**
 * GET /api/events privacy (P0-1, Wave 5 Worker A).
 *
 * REGRESSION: the list endpoint returned EVERY event to anyone —
 * live /api/events showed the demo + Shady's event + 2 foreign
 * events (other people's). The rule this file pins:
 *
 *   - anonymous (no session): the DEMO event only.
 *   - a signed-in account: the demo + the events IT owns
 *     (events.owner_account_id = account id) — never anyone else's.
 *   - a secret-link event owned by nobody is visible to NO ONE in
 *     this list — not even to a caller holding its host secret
 *     (?host= never expands the list; the secret link opens its own
 *     event through its own route, not this list).
 *   - a dead / garbage session cookie is treated as anonymous, not
 *     as an error and never as access.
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
import { GET as listEventsRoute } from "@/app/api/events/route";

const PASSWORD = "correct-horse-battery-staple";

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

async function listAs(sessionToken?: string, extraQuery = ""): Promise<{ status: number; ids: string[] }> {
  const headers: Record<string, string> = { "x-forwarded-for": nextIp() };
  if (sessionToken) headers.Cookie = `si_session=${sessionToken}`;
  const res = await listEventsRoute(
    new NextRequest(new URL(`http://localhost/api/events${extraQuery}`), {
      method: "GET",
      headers,
    }),
  );
  const body = await res.json();
  return { status: res.status, ids: (body.events ?? []).map((e: { id: string }) => e.id) };
}

describe("GET /api/events — scoped listing (P0-1)", () => {
  let tokenA: string;
  let tokenB: string;
  let eventAId: string;
  let eventBId: string;
  let unownedId: string;
  let unownedSecret: string;

  beforeAll(async () => {
    await __setDbForTests(await createPgMemAdapter());
    await ensureDemoSeeded();
    const { account: accountA } = await createAccount("list-a@example.com", PASSWORD);
    const { account: accountB } = await createAccount("list-b@example.com", PASSWORD);
    tokenA = (await createSession(accountA.id)).token;
    tokenB = (await createSession(accountB.id)).token;

    const evA = await createEventWithHostSecret({
      name: "List privacy — owned by A",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventAId = evA.event.id;
    expect(await claimEvent(eventAId, accountA.id)).toEqual({ outcome: "claimed" });

    const evB = await createEventWithHostSecret({
      name: "List privacy — owned by B",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventBId = evB.event.id;
    expect(await claimEvent(eventBId, accountB.id)).toEqual({ outcome: "claimed" });

    const evU = await createEventWithHostSecret({
      name: "List privacy — unowned secret-link event",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    unownedId = evU.event.id;
    unownedSecret = evU.hostSecret;
  });

  afterAll(async () => {
    await closeDb();
  });

  it("anonymous sees the demo only — never other people's events", async () => {
    const { status, ids } = await listAs();
    expect(status).toBe(200);
    expect(ids).toEqual([DEMO_EVENT_ID]);
  });

  it("account A sees A-owned + demo, never B's or the unowned event", async () => {
    const { status, ids } = await listAs(tokenA);
    expect(status).toBe(200);
    expect(ids).toContain(DEMO_EVENT_ID);
    expect(ids).toContain(eventAId);
    expect(ids).not.toContain(eventBId);
    expect(ids).not.toContain(unownedId);
  });

  it("account B sees B-owned + demo, never A's or the unowned event", async () => {
    const { status, ids } = await listAs(tokenB);
    expect(status).toBe(200);
    expect(ids).toContain(DEMO_EVENT_ID);
    expect(ids).toContain(eventBId);
    expect(ids).not.toContain(eventAId);
    expect(ids).not.toContain(unownedId);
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
});
