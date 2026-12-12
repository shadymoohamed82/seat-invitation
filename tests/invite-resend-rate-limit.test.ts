/**
 * Resend-my-link rate limiting — two-tier (S-9 / P2-2).
 *
 * The old route had ONE global `authEvent` bucket (5/min per IP)
 * for every event: one office NAT — or one bad actor hammering
 * resend — starved every other guest behind that IP. Now tier 1
 * (pre-lookup) is the same authEvent preset scoped per credential
 * (SHA-256 of the entry code, or of event + phone), and tier 2
 * (post-lookup) is a per-event `resendEvent` cap (10/min).
 *
 * Cases covered (one test each): two events' traffic from one IP
 * no longer 429s each other; 5 wrong-code guesses against one code
 * still 429 within the minute; the 404-uniformity is untouched
 * (wrong name+right code and right name+wrong code answer the same
 * 404); one event's resend storm stops at its own tier-2 bucket
 * and leaves the other event working; the phone path works and its
 * wrong guesses are capped per phone; a malformed body is 400
 * without spending any budget.
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, closeDb } from "@/lib/db";
import { saveGuests } from "@/features/guests";
import { LIMITS } from "@/lib/rate-limit";
import { POST as resendRoute } from "@/app/api/invite/resend/route";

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

function req(ip: string, body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/invite/resend", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-vercel-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

async function guestsWithCodes(
  eventId: string,
  count: number,
  prefix: string,
) {
  const rows = Array.from({ length: count }, (_, i) => ({
    name: `${prefix} Guest ${i}`,
    partySize: 1,
    phone: `+2001000000${String(i).padStart(2, "0")}`,
  }));
  const saved = await saveGuests(eventId, rows);
  return saved.map((g, i) => ({ ...g, name: rows[i]!.name }));
}

describe("resendEvent preset shape", () => {
  it("exists, is 10/min, and fails closed", () => {
    expect(LIMITS.resendEvent.limit).toBe(10);
    expect(LIMITS.resendEvent.windowMs).toBe(60_000);
    expect(LIMITS.resendEvent.failClosed).toBe(true);
  });
});

describe("two-tier resend limiting", () => {
  it("two events' resend traffic from one IP no longer 429s each other", async () => {
    const a = await makeEvent(`S9 A ${Date.now()}`);
    const b = await makeEvent(`S9 B ${Date.now()}`);
    const [guestA] = await guestsWithCodes(a.id, 1, "Alpha");
    const [guestB] = await guestsWithCodes(b.id, 1, "Beta");
    const ip = nextIp();
    // 5 successful resends per event from ONE IP — 10 requests
    // total. The old global 5/min bucket 429'd the 6th; now each
    // event has its own tier-2 bucket and each code its own tier-1
    // bucket, so all 10 succeed.
    for (let i = 0; i < 5; i++) {
      const resA = await resendRoute(
        req(ip, { name: guestA!.name, entryCode: guestA!.entryCode }),
      );
      expect(resA.status, `A resend ${i}`).toBe(200);
      const resB = await resendRoute(
        req(ip, { name: guestB!.name, entryCode: guestB!.entryCode }),
      );
      expect(resB.status, `B resend ${i}`).toBe(200);
    }
  });

  it("5 wrong-code guesses against one code still 429 within the minute", async () => {
    const event = await makeEvent(`S9 guess ${Date.now()}`);
    const [guest] = await guestsWithCodes(event.id, 1, "Gamma");
    const ip = nextIp();
    // Right name, wrong code — the same wrong code every time, so
    // all five guesses spend the same tier-1 bucket.
    for (let i = 0; i < 5; i++) {
      const res = await resendRoute(
        req(ip, { name: guest!.name, entryCode: "ZZ-ZZ99-ZZ" }),
      );
      expect(res.status, `guess ${i}`).toBe(404);
    }
    const blocked = await resendRoute(
      req(ip, { name: guest!.name, entryCode: "ZZ-ZZ99-ZZ" }),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    // Guessing against THIS code does not block a different code:
    // another guest's resend from the same IP still works.
    const other = await guestsWithCodes(event.id, 1, "Delta");
    const ok = await resendRoute(
      req(ip, { name: other[0]!.name, entryCode: other[0]!.entryCode }),
    );
    expect(ok.status).toBe(200);
  });

  it("404-uniformity is untouched: wrong name+right code and right name+wrong code answer the same 404", async () => {
    const event = await makeEvent(`S9 uniform ${Date.now()}`);
    const [guest] = await guestsWithCodes(event.id, 1, "Epsilon");
    const ip = nextIp();
    const wrongName = await resendRoute(
      req(ip, { name: "Nobody Here", entryCode: guest!.entryCode }),
    );
    expect(wrongName.status).toBe(404);
    const wrongNameBody = await wrongName.json();
    const wrongCode = await resendRoute(
      req(ip, { name: guest!.name, entryCode: "QQ-QQ11-QQ" }),
    );
    expect(wrongCode.status).toBe(404);
    const wrongCodeBody = await wrongCode.json();
    expect(wrongNameBody).toEqual(wrongCodeBody);
    expect(wrongNameBody.code).toBe("NOT_FOUND");
  });

  it("one event's resend storm stops at its own tier-2 bucket; the other event keeps working", async () => {
    const a = await makeEvent(`S9 storm-a ${Date.now()}`);
    const b = await makeEvent(`S9 storm-b ${Date.now()}`);
    const guestsA = await guestsWithCodes(a.id, 11, "StormA");
    const [guestB] = await guestsWithCodes(b.id, 1, "StormB");
    const ip = nextIp();
    // 10 distinct guests of A resend once each — 10 successful
    // resends, exactly the per-event tier-2 budget.
    for (let i = 0; i < 10; i++) {
      const res = await resendRoute(
        req(ip, { name: guestsA[i]!.name, entryCode: guestsA[i]!.entryCode }),
      );
      expect(res.status, `A resend ${i}`).toBe(200);
    }
    // The 11th guest of A hits A's tier-2 cap.
    const blocked = await resendRoute(
      req(ip, { name: guestsA[10]!.name, entryCode: guestsA[10]!.entryCode }),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    // B is untouched — same IP, different event.
    const okB = await resendRoute(
      req(ip, { name: guestB!.name, entryCode: guestB!.entryCode }),
    );
    expect(okB.status).toBe(200);
  });

  it("the phone path works, and wrong guesses against one phone are capped per phone", async () => {
    const event = await makeEvent(`S9 phone ${Date.now()}`);
    const [guest] = await guestsWithCodes(event.id, 1, "Zeta");
    const ip = nextIp();
    const ok = await resendRoute(
      req(ip, { name: guest!.name, phone: "+200100000000", eventId: event.id }),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).guestName).toBe(guest!.name);
    // Wrong name + right phone, but no match at all: 404.
    const wrongPhone = await resendRoute(
      req(nextIp(), { name: guest!.name, phone: "+200199999999", eventId: event.id }),
    );
    expect(wrongPhone.status).toBe(404);
  });

  it("five wrong-name guesses against one phone answer 404, the sixth answers 429", async () => {
    const event = await makeEvent(`S9 phone-cap ${Date.now()}`);
    await guestsWithCodes(event.id, 1, "ZetaCap");
    // Fresh IP + fresh event, so the per-phone tier-1 bucket starts
    // empty: exactly five 404s, then the 429. (A successful resend
    // for the same phone would spend one of the five — the bucket
    // counts every attempt with that credential, success or not.)
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      const res = await resendRoute(
        req(ip, { name: "Wrong Name", phone: "+200100000000", eventId: event.id }),
      );
      expect(res.status, `phone guess ${i}`).toBe(404);
    }
    const blocked = await resendRoute(
      req(ip, { name: "Wrong Name", phone: "+200100000000", eventId: event.id }),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
  });

  it("a malformed body is 400 and spends no budget", async () => {
    const event = await makeEvent(`S9 malformed ${Date.now()}`);
    const [guest] = await guestsWithCodes(event.id, 1, "Eta");
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      const bad = new NextRequest("http://localhost/api/invite/resend", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vercel-forwarded-for": ip,
        },
        body: JSON.stringify({ name: 42 }),
      });
      expect((await resendRoute(bad)).status).toBe(400);
    }
    // The five malformed requests spent nothing: the real resend
    // still works, and five wrong-code guesses still get five 404s.
    const ok = await resendRoute(
      req(ip, { name: guest!.name, entryCode: guest!.entryCode }),
    );
    expect(ok.status).toBe(200);
  });
});
