/**
 * Door PIN travels in the x-door-pin header ONLY — never the URL.
 * A PIN in a query string lands in server/proxy logs, browser
 * history and referers; the door client has sent the header since
 * the credential round (src/lib/shared/door-types.ts), so the
 * legacy ?pin= fallback on the two PIN-gated reads is removed.
 * A correct PIN presented only in the query must answer exactly
 * like a missing PIN (403 WRONG_PIN, spends the fail-closed
 * doorPin budget); the same PIN in the header still opens.
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, doorCredHeaders, makeEvent } from "./setup";
import { __setDbForTests, closeDb } from "@/lib/db";
import { saveGuests } from "@/features/guests";
import { updateEventSettings } from "@/features/events";
import { GET as guestsRoute } from "@/app/api/checkin/guests/route";
import { GET as stillOutsideRoute } from "@/app/api/checkin/still-outside/route";

const mainFile = await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

const PIN = "2468";
let ipCounter = 0;

async function pinEvent(name: string) {
  const event = await makeEvent(name);
  await updateEventSettings(event.id, { doorPin: PIN });
  await saveGuests(event.id, [{ name: "Guest One", partySize: 1 }]);
  return event;
}

function req(url: string, pinHeader?: string): NextRequest {
  const eventId = new URL(url).searchParams.get("event");
  return new NextRequest(url, {
    method: "GET",
    headers: {
      "x-vercel-forwarded-for": `203.0.113.${(ipCounter++ % 250) + 1}`,
      ...doorCredHeaders(eventId),
      ...(pinHeader ? { "x-door-pin": pinHeader } : {}),
    },
  });
}

describe("door PIN is header-only", () => {
  it("correct PIN in ?pin= query (no header) is refused on both reads", async () => {
    const event = await pinEvent(`pin-url ${Date.now()}`);
    for (const route of [guestsRoute, stillOutsideRoute]) {
      const path = route === guestsRoute ? "guests" : "still-outside";
      const res = await route(
        req(`http://localhost/api/checkin/${path}?event=${event.id}&pin=${PIN}`),
      );
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("WRONG_PIN");
    }
  });

  it("correct PIN in x-door-pin header still opens both reads", async () => {
    const event = await pinEvent(`pin-header ${Date.now()}`);
    for (const route of [guestsRoute, stillOutsideRoute]) {
      const path = route === guestsRoute ? "guests" : "still-outside";
      const res = await route(
        req(`http://localhost/api/checkin/${path}?event=${event.id}`, PIN),
      );
      expect(res.status).toBe(200);
    }
  });

  it("header wins over a wrong query PIN — query is ignored entirely", async () => {
    const event = await pinEvent(`pin-mixed ${Date.now()}`);
    const res = await stillOutsideRoute(
      req(
        `http://localhost/api/checkin/still-outside?event=${event.id}&pin=0000`,
        PIN,
      ),
    );
    expect(res.status).toBe(200);
  });
});
