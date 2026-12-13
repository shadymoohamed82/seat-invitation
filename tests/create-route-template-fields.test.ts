/**
 * Create-route template fields (full-team round, Phase 2 — DOOR
 * add-on, coordinator option b).
 *
 * A template applied through the picker + create form carries four
 * OPTIONAL fields through POST /api/events instead of falling back
 * to creation defaults: seatCap, generalOpen, autoApproveClean,
 * approvalExpectation. The route is the only side this worker owns
 * (TPL wires the picker side to pass them).
 *
 * - seatCap + generalOpen land in the creation itself
 *   (createEventWithHostSecret already takes them).
 * - autoApproveClean + approvalExpectation are settings, not
 *   creation fields: they land with updateEventSettings right after
 *   creation, inside the same transaction (the duplicate path in
 *   duplicate.ts does the same call after creation, with a
 *   delete-the-event fallback; here a failed patch rolls the whole
 *   creation back instead).
 * - Absent = creation defaults (seatCap null, generalOpen by the
 *   F-1 pass-through, autoApproveClean false, approvalExpectation
 *   unset). Invalid values are 400s, never stored.
 *
 * Teardown deletes scratch events by exact ID (never a time cutoff).
 * No test data touches the live DB (temp DB via setup.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { deleteEvent, getEvent } from "@/features/events";
import { getDb } from "@/lib/db";
import { POST as createRoute } from "@/app/api/events/route";

await useTempDb();

function futureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString();
}

function postCreate(body: Record<string, unknown>) {
  return createRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("create route — template-carried fields", () => {
  it("carries seatCap through creation, in the stored row and the 201 body", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Capped Dinner",
      date: futureDate(),
      venueId: venue,
      seatCap: 150,
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.event.seatCap).toBe(150);
    expect((await getEvent(body.event.id))?.seatCap).toBe(150);
    await deleteEvent(body.event.id);
  });

  it("carries autoApproveClean + approvalExpectation through creation, in the stored row and the 201 body", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Template Dinner",
      date: futureDate(),
      venueId: venue,
      autoApproveClean: true,
      approvalExpectation: "We review picks within a day.",
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.event.autoApproveClean).toBe(true);
    expect(body.event.approvalExpectation).toBe("We review picks within a day.");
    const stored = await getEvent(body.event.id);
    expect(stored?.autoApproveClean).toBe(true);
    expect(stored?.approvalExpectation).toBe("We review picks within a day.");
    await deleteEvent(body.event.id);
  });

  it("carries all four fields together — the template-applied shape", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Full Template Dinner",
      date: futureDate(),
      venueId: venue,
      linkMode: "general",
      generalOpen: false,
      seatCap: 200,
      autoApproveClean: true,
      approvalExpectation: "Picks are approved nightly.",
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    // An EXPLICIT generalOpen:false for a general link stays closed
    // — the F-1 born-open fill-in only applies when generalOpen is
    // unstated.
    expect(body.event.generalOpen).toBe(false);
    expect(body.event.seatCap).toBe(200);
    expect(body.event.autoApproveClean).toBe(true);
    expect(body.event.approvalExpectation).toBe("Picks are approved nightly.");
    await deleteEvent(body.event.id);
  });

  it("F-1 positive direction: unstated generalOpen on a general link is born open", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "General Link Dinner",
      date: futureDate(),
      venueId: venue,
      linkMode: "general",
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    // The F-1 fill-in at the API boundary (route.ts): an UNSTATED
    // generalOpen on a general link resolves to true — the link
    // guests open is open. (The explicit-false test above pins the
    // other direction: an explicit false still wins.)
    expect(body.event.generalOpen).toBe(true);
    expect((await getEvent(body.event.id))?.generalOpen).toBe(true);
    await deleteEvent(body.event.id);
  });

  it("absent fields keep creation defaults", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Plain Dinner",
      date: futureDate(),
      venueId: venue,
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.event.seatCap).toBeNull();
    expect(body.event.autoApproveClean).toBe(false);
    expect(body.event.approvalExpectation).toBeNull();
    await deleteEvent(body.event.id);
  });

  it("refuses an invalid seatCap (negative, fractional, over 1000) with 400 and creates nothing", async () => {
    const venue = (await makeEvent()).venueId;
    for (const seatCap of [-1, 1.5, 1001]) {
      const res = await postCreate({
        name: "Bad Cap Dinner",
        date: futureDate(),
        venueId: venue,
        seatCap,
      });
      expect(res.status).toBe(400);
    }
    // ATLAS W2-04: scoped count by exact name — the unscoped
    // listing no longer exists to scan.
    const badCap = (await (await getDb())
      .prepare(`SELECT COUNT(*) AS c FROM events WHERE name = ?`)
      .get("Bad Cap Dinner")) as { c: number };
    expect(Number(badCap.c)).toBe(0);
  });

  it("refuses an approvalExpectation over 200 chars with 400 — the same cap as PATCH settings", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Long Expectation Dinner",
      date: futureDate(),
      venueId: venue,
      approvalExpectation: "x".repeat(201),
    });
    expect(res.status).toBe(400);
  });

  it("refuses a non-boolean autoApproveClean with 400", async () => {
    const venue = (await makeEvent()).venueId;
    const res = await postCreate({
      name: "Bad Flag Dinner",
      date: futureDate(),
      venueId: venue,
      autoApproveClean: "yes",
    });
    expect(res.status).toBe(400);
  });
});
