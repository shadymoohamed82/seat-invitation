/**
 * Recovery Phase 4, card D (security, independent review):
 *
 * 1. PRESSURE — a verified door team polling still-outside every
 *    3 s is 20 req/min PER DEVICE, and every device behind the
 *    venue NAT shares one rate-limit identity. The anonymous
 *    `read` tier (120/min) therefore 429s a legitimate multi-lane
 *    door from the 7th device up, even though scans already earn
 *    the verified-door tier (checkinDoor 300/min) for exactly this
 *    NAT shape. A credential that verifies FOR THIS EVENT must
 *    earn the door read tier; absent/wrong/cross-event stays on
 *    the anonymous tier and is refused exactly as before.
 * 2. PIN HEADER-ONLY CONTRACT — the published OpenAPI told clients
 *    (and agents) to send the door PIN as ?pin= on the two reads.
 *    The server ignores query PINs (header-only, logs), so a
 *    contract-following client both leaks the PIN into URLs/logs
 *    and fails. The contract must name the x-door-pin header and
 *    never a pin query parameter.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, doorCredHeaders, doorCredentials, makeEvent } from "./setup";
import { __setDbForTests, closeDb } from "@/lib/db";
import { saveGuests } from "@/features/guests";
import { updateEventSettings } from "@/features/events";
import { GET as guestsRoute } from "@/app/api/checkin/guests/route";
import { GET as stillOutsideRoute } from "@/app/api/checkin/still-outside/route";
import { LIMITS } from "@/lib/rate-limit";

const mainFile = await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

const PIN = "9753";

async function pinEvent(name: string) {
  const event = await makeEvent(name);
  await updateEventSettings(event.id, { doorPin: PIN });
  await saveGuests(event.id, [{ name: "Guest One", partySize: 1 }]);
  return event;
}

function req(
  url: string,
  ip: string,
  headers: Record<string, string>,
): NextRequest {
  return new NextRequest(url, {
    method: "GET",
    headers: { "x-vercel-forwarded-for": ip, ...headers },
  });
}

describe("verified door reads earn the door tier (venue NAT pressure)", () => {
  it("doorRead preset is 300/min memory-first shape (failClosed false)", () => {
    expect(LIMITS.doorRead.limit).toBe(300);
    expect(LIMITS.doorRead.windowMs).toBe(60_000);
    expect(LIMITS.doorRead.failClosed).toBe(false);
  });

  it("150 verified still-outside polls from one NAT identity all succeed", async () => {
    const event = await pinEvent(`r4d pressure ${Date.now()}`);
    const ip = "198.51.100.41";
    const headers = { ...doorCredHeaders(event.id), "x-door-pin": PIN };
    // 8 lanes x 20 polls/min = 160/min at the 3 s cadence; the
    // anonymous 120/min tier binds first today (121st = 429).
    for (let i = 0; i < 150; i++) {
      const res = await stillOutsideRoute(
        req(`http://localhost/api/checkin/still-outside?event=${event.id}`, ip, headers),
      );
      expect(res.status).toBe(200);
    }
  });

  it("130 verified guest-lookup reads from one NAT identity all succeed", async () => {
    const event = await pinEvent(`r4d guests pressure ${Date.now()}`);
    const ip = "198.51.100.42";
    const headers = { ...doorCredHeaders(event.id), "x-door-pin": PIN };
    for (let i = 0; i < 130; i++) {
      const res = await guestsRoute(
        req(`http://localhost/api/checkin/guests?event=${event.id}`, ip, headers),
      );
      expect(res.status).toBe(200);
    }
  });

  it("another event's credential earns nothing and opens nothing", async () => {
    const event = await pinEvent(`r4d cross ${Date.now()}`);
    const other = await pinEvent(`r4d cross other ${Date.now()}`);
    const foreign = doorCredentials.get(other.id);
    expect(foreign).toBeTruthy();
    const res = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${event.id}`, "198.51.100.43", {
        "x-door-credential": foreign!,
        "x-door-pin": PIN,
      }),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("DOOR_CREDENTIAL_REQUIRED");
  });

  it("correct PIN in ?pin= (no header) is still refused; header PIN opens", async () => {
    const event = await pinEvent(`r4d pin url ${Date.now()}`);
    const viaQuery = await stillOutsideRoute(
      req(
        `http://localhost/api/checkin/still-outside?event=${event.id}&pin=${PIN}`,
        "198.51.100.44",
        doorCredHeaders(event.id),
      ),
    );
    expect(viaQuery.status).toBe(403);
    expect((await viaQuery.json()).code).toBe("WRONG_PIN");
    const viaHeader = await stillOutsideRoute(
      req(`http://localhost/api/checkin/still-outside?event=${event.id}`, "198.51.100.44", {
        ...doorCredHeaders(event.id),
        "x-door-pin": PIN,
      }),
    );
    expect(viaHeader.status).toBe(200);
  });
});

describe("OpenAPI contract: door PIN is header-only, never a query param", () => {
  const spec = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "docs/openapi.json"), "utf8"),
  );

  it("no DoorPinQuery scheme; DoorPinHeader names x-door-pin", () => {
    const schemes = spec.components.securitySchemes;
    expect(schemes.DoorPinQuery).toBeUndefined();
    expect(schemes.DoorPinHeader).toMatchObject({
      type: "apiKey",
      in: "header",
      name: "x-door-pin",
    });
  });

  it("guests + still-outside declare no pin query parameter", () => {
    for (const p of ["/api/checkin/guests", "/api/checkin/still-outside"]) {
      const params = spec.paths[p].get.parameters ?? [];
      const pinQuery = params.filter(
        (param: { name: string; in: string }) =>
          param.name === "pin" && param.in === "query",
      );
      expect(pinQuery).toEqual([]);
    }
  });

  it("no door operation description instructs ?pin=", () => {
    for (const [p, ops] of Object.entries(spec.paths)) {
      if (!p.startsWith("/api/checkin")) continue;
      for (const op of Object.values(ops as Record<string, { description?: string }>)) {
        expect(op.description ?? "").not.toContain("?pin=");
      }
    }
  });
});
