/**
 * v2.8 Wave 2 — control dial at creation (§c.1, coordinator integration).
 *
 * The dial belongs at creation (Step 3, next to the link-mode choice),
 * not only in Settings: an event created with pickMode "approval"
 * stores it, the default is "instant", and an invalid value is refused
 * by the route schema.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { createEventWithHostSecret, getEvent } from "@/features/events";
import { POST as createRoute } from "@/app/api/events/route";

await useTempDb();

function futureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString();
}

describe("creation dial", () => {
  it("stores pickMode approval at creation", async () => {
    const venue = (await makeEvent()).venueId;
    const { event } = await createEventWithHostSecret({
      name: "Approval Dinner",
      date: await futureDate(),
      venueId: venue,
      pickMode: "approval",
    });
    expect((await getEvent(event.id))?.pickMode).toBe("approval");
  });

  it("defaults to instant when pickMode is not given", async () => {
    const venue = (await makeEvent()).venueId;
    const { event } = await createEventWithHostSecret({
      name: "Instant Dinner",
      date: await futureDate(),
      venueId: venue,
    });
    expect((await getEvent(event.id))?.pickMode).toBe("instant");
  });

  it("accepts pickMode through POST /api/events and refuses an invalid one", async () => {
    const venue = (await makeEvent()).venueId;
    const ok = await createRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Route Dinner",
          date: await futureDate(),
          venueId: venue,
          pickMode: "approval",
        }),
      }),
    );
    expect(ok.status).toBe(201);
    const body = await ok.json();
    expect((await getEvent(body.event.id))?.pickMode).toBe("approval");

    const bad = await createRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Bad Dinner",
          date: await futureDate(),
          venueId: venue,
          pickMode: "sometimes",
        }),
      }),
    );
    expect(bad.status).toBe(400);
  });
});
