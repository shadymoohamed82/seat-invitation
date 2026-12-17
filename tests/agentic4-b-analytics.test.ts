/**
 * Agentic4 slice B (analytics intelligence): deterministic pure
 * event analytics + events.analyze as a read-only agent tool
 * (flag OFF in product; runtimes here opt in explicitly).
 * Counts only, no auto-apply, no automatic sending.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  analyzeEvent, type AnalyticsGuestFact, type AnalyticsSnapshot,
} from "@/lib/shared/analytics-intelligence";
import {
  AgentRuntime, MemoryAgentStore, createDefaultAgentRegistry,
  requiresApproval, type AgentTenantContext,
} from "@/lib/agent";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { saveGuests } from "@/features/guests";
import { makeEvent, useTempDb } from "./setup";

const guest = (over: Partial<AnalyticsGuestFact> = {}): AnalyticsGuestFact => ({
  status: "INVITED", partySize: 1, approved: true, ...over,
});
const snap = (over: Partial<AnalyticsSnapshot> = {}): AnalyticsSnapshot => ({
  asOf: "2027-03-01T12:00:00.000Z",
  eventDate: "2027-03-12T19:00:00.000Z",
  numbersDeadline: null,
  separatedHalls: false,
  seatCap: null,
  generalLinkOpens: 0,
  mealOptionKeys: [],
  guests: [],
  tables: [],
  ...over,
});
const kinds = (s: AnalyticsSnapshot) =>
  analyzeEvent(s).risks.map((r) => r.kind);

describe("pure analytics", () => {
  it("funnel counts people, pending approvals stay outside it", () => {
    const a = analyzeEvent(snap({
      guests: [
        guest({ partySize: 4, inviteSent: true, linkOpened: true }),
        guest({ status: "CONFIRMED", partySize: 2, bookedSeats: 2 }),
        guest({ status: "ARRIVED", partySize: 2, bookedSeats: 2 }),
        guest({ status: "DECLINED", partySize: 2 }),
        guest({ approved: false, partySize: 3, source: "general" }),
        guest({ approved: false, status: "DECLINED", partySize: 5 }),
      ],
    }));
    expect(a.response).toMatchObject({
      invitedPeople: 10, invitedParties: 4, pendingPeople: 4,
      respondedPeople: 6, confirmedPeople: 4, declinedPeople: 2,
      pendingApprovalPeople: 3, pendingApprovalParties: 1,
      responseRatePct: 60, confirmationRatePct: 40,
      acceptanceRatePct: 66.7, declineRatePct: 33.3,
    });
    expect(a.funnel.map((f) => [f.stage, f.people])).toEqual([
      ["invited", 10], ["responded", 6], ["confirmed", 4], ["arrived", 2],
    ]);
    expect(a.arrival).toMatchObject({
      arrivedPeople: 2, confirmedNotArrivedPeople: 2,
      arrivalRateOfConfirmedPct: 50, attendancePct: 25,
    });
    expect(a.engagement).toMatchObject({
      inviteSentParties: 1, linkOpenedParties: 1,
      linkOpenRateOfSentPct: 100,
    });
  });

  it("capacity uses the smaller bound and projects pending", () => {
    const tables = [{ seatStatuses: Array(10).fill("FREE") }];
    const projected = analyzeEvent(snap({
      seatCap: 8, tables,
      guests: [
        guest({ status: "CONFIRMED", partySize: 6 }),
        guest({ partySize: 4 }),
      ],
    }));
    expect(projected.capacity).toMatchObject({
      seatCap: 8, physicalSeats: 10, effectiveCapacity: 8,
      confirmedPeople: 6, projectedPeople: 10, headroomPeople: 2,
      overCapacityBy: 0, projectedOverBy: 2,
      utilizationPct: 75, projectedUtilizationPct: 125,
    });
    expect(kinds(snap({
      seatCap: 8, tables,
      guests: [guest({ status: "CONFIRMED", partySize: 6 }),
        guest({ partySize: 4 })],
    }))).toContain("projected_over_capacity");

    const over = analyzeEvent(snap({
      seatCap: 5,
      guests: [guest({ status: "CONFIRMED", partySize: 6 })],
    }));
    expect(over.capacity.effectiveCapacity).toBe(5); // seatless cap works
    expect(over.risks.find((r) => r.kind === "over_capacity"))
      .toMatchObject({ severity: "hard" });

    const unknown = analyzeEvent(snap({
      guests: [guest({ status: "CONFIRMED", partySize: 6 })],
    }));
    expect(unknown.capacity.effectiveCapacity).toBeNull();
    expect(unknown.capacity.utilizationPct).toBeNull();
    expect(unknown.risks.map((r) => r.kind))
      .not.toContain("over_capacity");
  });

  it("meal coverage by people, zero-choice options stay visible", () => {
    const a = analyzeEvent(snap({
      mealOptionKeys: ["Meal 1", "Meal 2", "Meal 3"],
      guests: [
        guest({ status: "CONFIRMED", partySize: 3, mealKey: "Meal 1" }),
        guest({ status: "ARRIVED", partySize: 1, mealKey: "Meal 2" }),
        guest({ status: "CONFIRMED", partySize: 2 }),
        guest({ partySize: 9, mealKey: "Meal 1" }), // pending: not covers
      ],
    }));
    expect(a.meals.options).toEqual([
      { mealKey: "Meal 1", people: 3, sharePct: 75 },
      { mealKey: "Meal 2", people: 1, sharePct: 25 },
      { mealKey: "Meal 3", people: 0, sharePct: 0 },
    ]);
    expect(a.meals).toMatchObject({
      chosenPeople: 4, missingPeople: 2, missingParties: 1,
      coveragePct: 66.7,
    });
    expect(a.risks.map((r) => r.kind)).toContain("meal_choices_missing");
  });

  it("seating utilization, shortfall and held-seat explanation", () => {
    const a = analyzeEvent(snap({
      guests: [
        guest({ status: "CONFIRMED", partySize: 4, bookedSeats: 1 }),
        guest({ status: "CONFIRMED", partySize: 2, bookedSeats: 2 }),
      ],
      tables: [
        { seatStatuses: ["BOOKED", "BOOKED", "HELD", "FREE"] },
        { seatStatuses: ["BOOKED", "FREE", "FREE", "FREE"] },
      ],
    }));
    expect(a.seating).toMatchObject({
      hasSeating: true, tables: 2, seats: 8, freeSeats: 4,
      heldSeats: 1, bookedSeats: 3, bookedPct: 37.5,
      tablesFullyBooked: 0, tablesEmpty: 0, tablesPartial: 2,
      unassignedConfirmedParties: 0, missingSeats: 3,
      shortfallSeats: 0,
    });
    const short = analyzeEvent(snap({
      guests: [guest({ status: "CONFIRMED", partySize: 5, bookedSeats: 0 })],
      tables: [{ seatStatuses: ["FREE", "FREE", "HELD", "HELD", "HELD"] }],
    }));
    expect(short.seating.shortfallSeats).toBe(3);
    expect(short.risks.map((r) => r.kind)).toEqual(
      expect.arrayContaining(["seating_shortfall", "held_seats_blocking"]));
  });

  it("separated halls are reported per section, never folded", () => {
    const a = analyzeEvent(snap({
      separatedHalls: true,
      guests: [
        guest({ status: "CONFIRMED", partySize: 2, sectionId: "men" }),
        guest({ partySize: 3, sectionId: "women" }),
        guest({ status: "ARRIVED", partySize: 1 }),
      ],
      tables: [
        { sectionId: "men", seatStatuses: ["BOOKED", "BOOKED", "FREE"] },
        { sectionId: "women", seatStatuses: ["FREE", "FREE"] },
      ],
    }));
    expect(a.sections.map((s) => s.sectionId))
      .toEqual(["men", "women", "unassigned"]);
    expect(a.sections[0]).toMatchObject({
      confirmedPeople: 2, seats: 3, bookedSeats: 2, bookedPct: 66.7,
    });
    expect(a.sections[1]).toMatchObject({
      pendingPeople: 3, seats: 2, freeSeats: 2,
    });
    expect(a.sections[2]).toMatchObject({ arrivedPeople: 1, seats: 0 });
  });

  it("time-aware risks: low response, approvals, deadline meals", () => {
    const soon = snap({
      asOf: "2027-03-10T12:00:00.000Z", // 2.3 days before
      numbersDeadline: "2027-03-11T12:00:00.000Z",
      mealOptionKeys: ["Meal 1"],
      guests: [
        guest({ partySize: 8, inviteSent: true, linkOpened: true }),
        guest({ status: "CONFIRMED", partySize: 2 }),
        guest({ approved: false, partySize: 2, source: "general" }),
      ],
    });
    const a = analyzeEvent(soon);
    expect(a.phase).toBe("upcoming");
    expect(a.hoursUntilNumbersDeadline).toBe(24);
    expect(a.numbersDeadlinePassed).toBe(false);
    const byKind = new Map(a.risks.map((r) => [r.kind, r.severity]));
    expect(byKind.get("low_response_rate")).toBe("hard");
    expect(byKind.get("pending_approvals_waiting")).toBe("soft");
    expect(byKind.get("meal_choices_missing")).toBe("soft");
    expect(byKind.get("opened_not_responded")).toBe("info");
    for (const s of a.suggestions) {
      expect(s.requiresHumanAction).toBe(true);
      expect(s.autoApply).toBe(false);
    }
    // Far from the event the same funnel raises no response alarm.
    expect(kinds(snap({
      asOf: "2027-01-01T12:00:00.000Z",
      guests: [guest({ partySize: 8 }),
        guest({ status: "CONFIRMED", partySize: 2 })],
    }))).not.toContain("low_response_rate");
  });

  it("arrival gap after the start; empty and dateless stay honest", () => {
    const started = analyzeEvent(snap({
      asOf: "2027-03-14T12:00:00.000Z",
      guests: [
        guest({ status: "ARRIVED", partySize: 3 }),
        guest({ status: "CONFIRMED", partySize: 1 }),
      ],
    }));
    expect(started.phase).toBe("started");
    expect(started.risks.find((r) => r.kind === "arrival_gap"))
      .toMatchObject({ severity: "hard" });

    const empty = analyzeEvent(snap());
    expect(empty.response.invitedPeople).toBe(0);
    expect(empty.risks.map((r) => r.kind)).toEqual(["no_guests"]);
    expect(empty.funnel.every((f) => f.people === 0)).toBe(true);

    const dateless = analyzeEvent(snap({
      asOf: "not-a-date", eventDate: "also-not",
      guests: [guest({ partySize: 9 })],
    }));
    expect(dateless.phase).toBe("unknown");
    expect(dateless.daysUntilEvent).toBeNull();
    expect(dateless.risks.map((r) => r.kind))
      .not.toContain("low_response_rate");
  });

  it("deterministic: input order does not change the output", () => {
    const base = snap({
      mealOptionKeys: ["Meal 2", "Meal 1"],
      guests: [
        guest({ status: "CONFIRMED", partySize: 2, mealKey: "Meal 1" }),
        guest({ partySize: 3, source: "general" }),
        guest({ status: "DECLINED", partySize: 1 }),
      ],
      tables: [
        { seatStatuses: ["BOOKED", "FREE"] },
        { seatStatuses: ["HELD", "FREE", "FREE"] },
      ],
    });
    const shuffled = snap({
      ...base,
      guests: [...base.guests].reverse(),
      tables: [...base.tables].reverse(),
    });
    expect(analyzeEvent(shuffled)).toEqual(analyzeEvent(base));
    expect(analyzeEvent(base)).toEqual(analyzeEvent(base));
  });
});

describe("events.analyze agent tool", () => {
  let accountA = ""; let accountB = ""; let eventA = ""; let eventB = "";
  const ctx = (tenantId: string): AgentTenantContext => ({
    tenantId, eventId: null, actorId: "agent-1", actorKind: "agent",
  });
  const runtime = (env: Record<string, string | undefined> = { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" }) =>
    new AgentRuntime({
      registry: createDefaultAgentRegistry(),
      store: new MemoryAgentStore(), env,
    });

  beforeAll(async () => {
    await useTempDb();
    accountA = (await createAccount("analytics-a@example.com", "correct-horse-battery")).account.id;
    accountB = (await createAccount("analytics-b@example.com", "correct-horse-battery")).account.id;
    eventA = (await makeEvent("Analytics A Night")).id;
    eventB = (await makeEvent("Analytics B Night")).id;
    await claimEvent(eventA, accountA);
    await claimEvent(eventB, accountB);
    await saveGuests(eventA, [
      { name: "Secret Name One", partySize: 2, phone: "+201000000001", group: "Hidden Family" },
      { name: "Secret Name Two", partySize: 1, phone: "+201000000002", group: "Hidden Family" },
      { name: "Secret Name Three", partySize: 1, phone: "+201000000003" },
    ]);
    const db = await getDb();
    // One confirmed party of two with a host-typed meal label, one
    // declined, one still pending. The label must not ride out.
    await db.prepare(
      `UPDATE guests SET status = 'CONFIRMED', meal = 'Secret Meal Label'
       WHERE event_id = ? AND party_size = 2`).run(eventA);
    await db.prepare(
      `UPDATE guests SET status = 'DECLINED'
       WHERE event_id = ? AND name = 'Secret Name Two'`).run(eventA);
  });

  afterAll(async () => {
    await __setDbForTests(null);
    await closeDb();
  });

  it("registered read-only, no approval needed, strict input", async () => {
    const registry = createDefaultAgentRegistry();
    expect(registry.get("events.analyze")?.risk).toBe("read");
    expect(requiresApproval(registry.get("events.analyze")!)).toBe(false);
    await expect(runtime().propose(
      ctx(accountA), "events.analyze", { eventId: eventA, phone: "x" }, "bad-1",
    )).rejects.toMatchObject({ code: "INPUT_INVALID" });
    await expect(runtime().propose(
      ctx(accountA), "events.analyze", {}, "bad-2",
    )).rejects.toMatchObject({ code: "INPUT_INVALID" });
  });

  it("flag off refuses before any analysis", async () => {
    await expect(runtime({ AGENT_TOOLS: "off" }).propose(
      ctx(accountA), "events.analyze", { eventId: eventA }, "off-1",
    )).rejects.toMatchObject({ code: "AGENT_DISABLED" });
  });

  it("owner gets funnel/capacity/meals/seating, with no PII anywhere", async () => {
    const task = await runtime().propose(
      ctx(accountA), "events.analyze", { eventId: eventA }, "analyze-1");
    expect(task.status).toBe("succeeded");
    const result = task.result as {
      response: { invitedPeople: number; confirmedPeople: number;
        declinedPeople: number; pendingPeople: number };
      meals: { options: { mealKey: string; people: number }[] };
      seating: { hasSeating: boolean; seats: number };
      capacity: { physicalSeats: number };
      suggestions: { requiresHumanAction: boolean; autoApply: boolean }[];
    };
    expect(result.response).toMatchObject({
      invitedPeople: 4, confirmedPeople: 2,
      declinedPeople: 1, pendingPeople: 1,
    });
    // The stored label is outside the event options: opaque bucket.
    expect(result.meals.options).toContainEqual(
      expect.objectContaining({ mealKey: "Meal other", people: 2 }));
    expect(result.seating.hasSeating).toBe(true);
    expect(result.capacity.physicalSeats).toBe(result.seating.seats);
    expect(result.seating.seats).toBeGreaterThan(0);
    for (const s of result.suggestions) {
      expect(s.requiresHumanAction).toBe(true);
      expect(s.autoApply).toBe(false);
    }
    const json = JSON.stringify(task.result);
    for (const secret of [
      "Secret Name", "+201000000001", "Hidden Family",
      "Secret Meal Label", "entryCode", "token",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it("cross-tenant event reads as not found, identical to missing", async () => {
    const foreign = await runtime().propose(
      ctx(accountA), "events.analyze", { eventId: eventB }, "analyze-x");
    expect(foreign.status).toBe("failed");
    expect(foreign.errorCode).toBe("TENANT_MISMATCH");
    expect(foreign.result).toBeNull();
    const missing = await runtime().propose(
      ctx(accountB), "events.analyze", { eventId: "no-such-event" }, "analyze-y");
    expect(missing.errorCode).toBe("TENANT_MISMATCH");
  });
});
