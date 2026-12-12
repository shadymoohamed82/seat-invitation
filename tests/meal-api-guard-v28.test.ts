/**
 * v2.28 (meal language) — the host-side meal NAME guard, proved over
 * HTTP (Engineer 2 built the schemas; this file wires them to the
 * routes and proves the 400).
 *
 * Arabic typed into the English meal-name field is refused at
 * creation (POST /api/events) and in Settings (PATCH
 * /api/events/[id]) with the plain reason; Latin typed into the
 * Arabic field is refused the same way. A legacy event whose stored
 * options already contain Arabic is NOT affected here — the guest
 * confirm/change routes keep the plain schema on purpose (see
 * sanitize.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { POST as createEvent } from "@/app/api/events/route";
import { PATCH as patchEvent } from "@/app/api/events/[id]/route";
import { createEventWithHostSecret } from "@/features/events";

await useTempDb();

let ipCounter = 1;
function req(method: string, url: string, body: unknown, hostSecret?: string): NextRequest {
  const ip = `203.0.113.${(ipCounter++ % 250) + 1}`;
  const fullUrl =
    hostSecret !== undefined ? `${url}?host=${encodeURIComponent(hostSecret)}` : url;
  return new NextRequest(new URL(fullUrl), {
    method,
    headers: {
      "x-vercel-forwarded-for": ip,
      "x-forwarded-for": ip,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function json(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("POST /api/events refuses Arabic in the English meal names", () => {
  const base = {
    name: "Meal Guard Dinner",
    date: "2999-01-01T19:00:00",
    venueId: "grand-hall",
  };

  it("Arabic in mealOptions is a 400 with the plain reason", async () => {
    const res = await createEvent(
      req("POST", "http://localhost/api/events", {
        ...base,
        mealOptions: ["لحوم"],
      }),
    );
    expect(res.status).toBe(400);
    const body = await json(res as unknown as Response);
    expect(String(body.error)).toMatch(/English letters/);
  });

  it("mixed Arabic inside an English name is a 400 too", async () => {
    const res = await createEvent(
      req("POST", "http://localhost/api/events", {
        ...base,
        mealOptions: ["Meat لحوم"],
      }),
    );
    expect(res.status).toBe(400);
  });

  it("Latin in the Arabic names is a 400 too", async () => {
    const res = await createEvent(
      req("POST", "http://localhost/api/events", {
        ...base,
        mealOptions: ["Meat dish"],
        mealOptionsAr: ["Chicken"],
      }),
    );
    expect(res.status).toBe(400);
    const body = await json(res as unknown as Response);
    expect(String(body.error)).toMatch(/Arabic letters/);
  });

  it("pure names still create the event (201)", async () => {
    const res = await createEvent(
      req("POST", "http://localhost/api/events", {
        ...base,
        mealOptions: ["Meat dish", "Vegetarian dish"],
        mealOptionsAr: ["طبق لحم", "طبق نباتي"],
      }),
    );
    expect(res.status).toBe(201);
  });
});

describe("PATCH /api/events/[id] refuses Arabic in the English meal names", () => {
  it("Arabic in mealOptions is a 400; pure names save (200)", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Meal Guard Settings",
      date: "2999-01-01T19:00:00",
      venueId: "grand-hall",
    });
    const params = { params: Promise.resolve({ id: event.id }) };

    const bad = await patchEvent(
      req("PATCH", `http://localhost/api/events/${event.id}`, { mealOptions: ["لحوم"] }, hostSecret),
      params,
    );
    expect(bad.status).toBe(400);
    expect(String((await json(bad as unknown as Response)).error)).toMatch(/English letters/);

    const good = await patchEvent(
      req(
        "PATCH",
        `http://localhost/api/events/${event.id}`,
        { mealOptions: ["Fish dish"], mealOptionsAr: ["طبق سمك"] },
        hostSecret,
      ),
      params,
    );
    expect(good.status).toBe(200);
  });
});
