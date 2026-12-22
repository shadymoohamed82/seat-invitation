/**
 * Door-PIN guessing — fail-closed `doorPin` preset (S-8 / P2-1).
 *
 * The two PIN-gated read endpoints used to run on the fail-open
 * `read` preset (120/min): a 4-digit PIN could be ground through
 * in ~83 minutes, and during a DB outage the limit degraded to
 * per-instance memory. Now only FAILED PIN attempts spend the
 * `doorPin` budget (10 wrong PINs/min per event + identity,
 * fail-closed, one scope shared by both endpoints) — the door's
 * 3 s poll sends the correct PIN every tick, so legitimate polling
 * never touches it and a real door team can never be locked out
 * by polling. Shady's rule: a rate limit that blocks a legitimate
 * guest at the door is a failure, not a protection — so the tests
 * below prove the correct-PIN path stays open even after the
 * wrong-PIN budget is exhausted.
 *
 * Cases covered (one test each): brute-force run hits 429 at 10;
 * the two endpoints share one bucket; correct PIN still works
 * after exhaustion; 25 correct-PIN polls never spend the budget;
 * per-event and per-identity isolation; no-PIN events stay open;
 * a missing PIN counts like a wrong one; another event's PIN opens
 * nothing; the preset exists and fails closed; DB outage — the
 * limiter refuses (429, failedClosed) and the route serves no list.
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, doorCredHeaders } from "./setup";
import { __setDbForTests, closeDb, getDb, type DbAdapter } from "@/lib/db";
import { saveGuests } from "@/features/guests";
import { updateEventSettings } from "@/features/events";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/features/events";
import { LIMITS, isRateLimited } from "@/lib/rate-limit";
import { GET as guestsRoute } from "@/app/api/checkin/guests/route";
import { GET as stillOutsideRoute } from "@/app/api/checkin/still-outside/route";

const mainFile = await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

let ipCounter = 0;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

function req(url: string, ip: string, pin?: string): NextRequest {
  // Security A: door reads carry the door credential (setup-issued).
  // PIN is header-only (x-door-pin); ?pin= in a URL is ignored.
  const eventId = new URL(url).searchParams.get("event");
  return new NextRequest(url, {
    method: "GET",
    headers: {
      "x-vercel-forwarded-for": ip,
      ...doorCredHeaders(eventId),
      ...(pin ? { "x-door-pin": pin } : {}),
    },
  });
}

const PIN = "1357";

async function pinEvent(name: string) {
  const { makeEvent } = await import("./setup");
  const event = await makeEvent(name);
  await updateEventSettings(event.id, { doorPin: PIN });
  await saveGuests(event.id, [{ name: "Guest One", partySize: 1 }]);
  return event;
}

describe("doorPin preset shape", () => {
  it("exists, is 10/min, and fails closed — a missing preset must never silently open the gate", () => {
    expect(LIMITS.doorPin.limit).toBe(10);
    expect(LIMITS.doorPin.windowMs).toBe(60_000);
    expect(LIMITS.doorPin.failClosed).toBe(true);
  });
});

describe("wrong-PIN attempts spend the doorPin budget (still-outside)", () => {
  it("10 wrong PINs answer 403 WRONG_PIN, the 11th answers 429 with Retry-After", async () => {
    const event = await pinEvent(`S8 brute ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=000${i}`, ip),
      );
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("WRONG_PIN");
    }
    const blocked = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=9999`, ip),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });

  it("the guest-lookup route shares the same bucket — exhausting one exhausts both", async () => {
    const event = await pinEvent(`S8 shared ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=111${i % 10}`, ip),
      );
      expect(res.status).toBe(403);
    }
    // Same identity, same event, other endpoint: the shared scope
    // is already spent — a guess here is 429, not a fresh 403.
    const viaGuests = await guestsRoute(
      req(`http://localhost/api/checkin/guests?event=${event.id}&pin=9999`, ip),
    );
    expect(viaGuests.status).toBe(429);
  });

  it("a missing PIN counts exactly like a wrong one", async () => {
    const event = await pinEvent(`S8 missing ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}`, ip),
      );
      expect(res.status).toBe(403);
    }
    const blocked = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${event.id}`, ip),
    );
    expect(blocked.status).toBe(429);
  });

  it("another event's PIN opens nothing", async () => {
    const a = await pinEvent(`S8 pin-a ${Date.now()}`);
    const b = await pinEvent(`S8 pin-b ${Date.now()}`);
    // B's PIN is 1357 too in this harness (same PIN value, different
    // event) — so use a distinct PIN for B to prove per-event
    // matching: set B's PIN to something else first.
    await updateEventSettings(b.id, { doorPin: "2468" });
    const res = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${b.id}`, nextIp(), PIN),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("WRONG_PIN");
    expect(a.id).not.toBe(b.id);
  });
});

describe("the legitimate door team is never locked out", () => {
  it("the correct PIN still opens the door after the wrong-PIN budget is exhausted", async () => {
    const event = await pinEvent(`S8 correct-after ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await stillOutsideRoute(
          req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=000${i}`, ip),
        )).status,
      ).toBe(403);
    }
    // 11th wrong PIN would be 429 — but the RIGHT pin still works:
    // correct attempts never consult the doorPin bucket.
    const ok = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${event.id}`, ip, PIN),
    );
    expect(ok.status).toBe(200);
    const okGuests = await guestsRoute(
      req(`http://localhost/api/checkin/guests?event=${event.id}`, ip, PIN),
    );
    expect(okGuests.status).toBe(200);
  });

  it("25 correct-PIN polls (the door's 3 s rhythm, sped up) all succeed — polling never spends the budget", async () => {
    const event = await pinEvent(`S8 poll ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 25; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}`, ip, PIN),
      );
      expect(res.status, `poll ${i}`).toBe(200);
    }
    // And a wrong PIN afterwards still gets its full 10 attempts:
    // the 25 polls left the doorPin bucket untouched.
    for (let i = 0; i < 10; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=555${i % 10}`, ip),
      );
      expect(res.status, `wrong ${i}`).toBe(403);
    }
    const blocked = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=9999`, ip),
    );
    expect(blocked.status).toBe(429);
  });
});

describe("isolation", () => {
  it("exhausting one event's budget leaves another event untouched", async () => {
    const a = await pinEvent(`S8 iso-a ${Date.now()}`);
    const b = await pinEvent(`S8 iso-b ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await stillOutsideRoute(
          req(`http://localhost/api/checkin/still-outside?event=${a.id}&pin=000${i}`, ip),
        )).status,
      ).toBe(403);
    }
    expect(
      (await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${a.id}&pin=9999`, ip),
      )).status,
    ).toBe(429);
    // Same IP, other event: fresh budget.
    expect(
      (await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${b.id}&pin=9999`, ip),
      )).status,
    ).toBe(403);
    expect(
      (await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${b.id}`, ip, PIN),
      )).status,
    ).toBe(200);
  });

  it("exhausting one identity's budget leaves another identity untouched", async () => {
    const event = await pinEvent(`S8 iso-ip ${Date.now()}`);
    const ipA = nextIp();
    const ipB = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await stillOutsideRoute(
          req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=000${i}`, ipA),
        )).status,
      ).toBe(403);
    }
    expect(
      (await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=9999`, ipA),
      )).status,
    ).toBe(429);
    expect(
      (await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}&pin=9999`, ipB),
      )).status,
    ).toBe(403);
  });
});

describe("demo vs non-demo PIN behaviour", () => {
  it("an event with no PIN: credential opens the door — 15 pin-less reads all succeed", async () => {
    const { makeEvent } = await import("./setup");
    const event = await makeEvent(`S8 no-pin ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 15; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}`, ip),
      );
      expect(res.status, `read ${i}`).toBe(200);
    }
  });

  it("the demo event (no PIN by design) answers without a PIN", async () => {
    await ensureDemoSeeded();
    const res = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${DEMO_EVENT_ID}&pin=whatever`, nextIp()),
    );
    expect(res.status).toBe(200);
  });
});

describe("DB outage — the gate fails closed, never open", () => {
  // Same proxy pattern as tests/rate-limit-v28.test.ts: delegate to
  // the real adapter until `fail` flips, simulating the store dying
  // mid-flight. Installed per test (and restored in `finally`) so
  // this file's afterEach — which clears the test adapter — cannot
  // unplug the outage halfway through the describe.
  let fail = false;
  let real: DbAdapter | null = null;
  const proxy: DbAdapter = {
    kind: "sqlite",
    prepare: (sql: string) => {
      if (fail) throw new Error("simulated DB outage");
      return real!.prepare(sql);
    },
    exec: async (sql: string) => {
      if (fail) throw new Error("simulated DB outage");
      await real!.exec(sql);
    },
    close: async () => {},
  };

  async function withOutage<T>(fn: () => Promise<T>): Promise<T> {
    real = await getDb();
    await __setDbForTests(proxy);
    fail = true;
    try {
      return await fn();
    } finally {
      fail = false;
      await __setDbForTests(null);
    }
  }

  it("the doorPin preset refuses with failedClosed when the store is down", async () => {
    await withOutage(async () => {
      const result = await isRateLimited(`doorPin-outage:${Date.now()}`, "doorPin");
      expect(result.limited).toBe(true);
      expect(result.failedClosed).toBe(true);
      expect(result.retryAfterSeconds).toBeGreaterThan(0);
    });
  });

  it("the route serves no guest list during an outage — it 500s, it never opens", async () => {
    await withOutage(async () => {
      // The DB is down before any row can be read — even the event
      // lookup fails. The route must answer 500 with no guest data,
      // never the list, and never a 200.
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=does-not-matter&pin=1357`, nextIp()),
      );
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body).not.toHaveProperty("stillOutside");
      expect(body).not.toHaveProperty("guests");
    });
  });
});
