/**
 * Agentic slice B (seating intelligence): deterministic conflict
 * detection as a pure library + seating.analyze as a read-only
 * agent tool (flag OFF in product; runtimes here opt in explicitly).
 * No auto-apply, no names/phones/codes in agent output.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  analyzeSeating, type SeatingSnapshot, type SeatingTableFact,
} from "@/lib/shared/seating-intelligence";
import {
  AgentRuntime, MemoryAgentStore, createDefaultAgentRegistry,
  requiresApproval, type AgentTenantContext,
} from "@/lib/agent";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { saveGuests } from "@/features/guests";
import { addKeepApart, assignSeatToGuest, listTablesWithSeats } from "@/features/seating";
import { makeEvent, useTempDb } from "./setup";

function table(
  label: string, capacity: number,
  bookedBy: (string | null)[] = [], sectionId: string | null = null,
): SeatingTableFact {
  return {
    id: `t-${label}`, label, sectionId,
    seats: Array.from({ length: capacity }, (_, i) => ({
      id: `${label}-s${i + 1}`,
      status: bookedBy[i] ? "BOOKED" : "FREE",
      bookedByGuestId: bookedBy[i] ?? null,
    })),
  };
}
const guest = (
  id: string, over: Partial<SeatingSnapshot["guests"][number]> = {},
) => ({ id, partySize: 1, status: "CONFIRMED", ...over });
const snap = (over: Partial<SeatingSnapshot>): SeatingSnapshot => ({
  separatedHalls: false, guests: [], tables: [], keepApart: [], rules: [],
  ...over,
});
const kinds = (s: SeatingSnapshot) =>
  analyzeSeating(s).conflicts.map((c) => c.kind);

describe("pure analysis", () => {
  it("clean hall: no conflicts, no suggestions", () => {
    const a = analyzeSeating(snap({
      guests: [guest("g1"), guest("g2"), guest("g3", { status: "INVITED" })],
      tables: [table("T-01", 2, ["g1", "g2"])],
    }));
    expect(a.conflicts).toEqual([]);
    expect(a.suggestions).toEqual([]);
    expect(a.summary).toMatchObject({
      bookedSeats: 2, freeSeats: 0, guestsNeedingSeats: 2,
      unassignedGuests: 0, hardConflicts: 0,
    });
  });

  it("keep-apart violation reported once even with a must_apart rule", () => {
    const a = analyzeSeating(snap({
      guests: [guest("g1"), guest("g2")],
      tables: [table("T-01", 4, ["g1", "g2"])],
      keepApart: [{ guestAId: "g1", guestBId: "g2" }],
      rules: [{ kind: "must_apart", guestAId: "g2", guestBId: "g1" }],
    }));
    const hits = a.conflicts.filter((c) => c.kind === "keep_apart_violation");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      severity: "hard", tableLabels: ["T-01"], guestIds: ["g1", "g2"],
    });
    expect(a.suggestions[0]).toMatchObject({
      action: "move_one_guest_apart",
      requiresHumanAction: true, autoApply: false,
    });
  });

  it("must_together split and prefer_near far are judged by table order", () => {
    const s = snap({
      guests: [guest("g1"), guest("g2"), guest("g3"), guest("g4")],
      tables: [
        table("T-01", 2, ["g1", "g3"]), table("T-02", 2, [null, null]),
        table("T-03", 2, ["g2", "g4"]),
      ],
      rules: [
        { kind: "must_together", guestAId: "g1", guestBId: "g2" },
        { kind: "prefer_near", guestAId: "g3", guestBId: "g4" },
      ],
    });
    expect(kinds(s)).toContain("must_together_split");
    const near = analyzeSeating(s).conflicts
      .find((c) => c.kind === "prefer_near_far");
    expect(near?.counts.tablesApart).toBe(2);
  });

  it("group fragmentation only when one table could hold the group", () => {
    const split = snap({
      guests: [
        guest("g1", { group: "Family" }), guest("g2", { group: "Family" }),
        guest("g3"), guest("g4"),
      ],
      tables: [table("T-01", 4, ["g1", "g3"]), table("T-02", 4, ["g2", "g4"])],
    });
    const hit = analyzeSeating(split).conflicts
      .find((c) => c.kind === "group_fragmentation");
    expect(hit?.counts).toEqual({ guests: 2, seats: 2, tables: 2 });

    // A group larger than every table is split by necessity.
    const big = snap({
      guests: [1, 2, 3, 4, 5].map((n) => guest(`g${n}`, { group: "Clan" })),
      tables: [
        table("T-01", 4, ["g1", "g2", "g3", "g4"]),
        table("T-02", 4, ["g5"]),
      ],
    });
    expect(kinds(big)).not.toContain("group_fragmentation");
  });

  it("capacity shortfall beats plain unassigned; invited guests never shortfall", () => {
    const a = analyzeSeating(snap({
      guests: [
        guest("g1", { partySize: 3 }), guest("g2", { status: "INVITED", partySize: 9 }),
      ],
      tables: [table("T-01", 2)],
    }));
    expect(kinds(snap({
      guests: [guest("g1", { partySize: 3 })], tables: [table("T-01", 2)],
    }))).toEqual(["capacity_shortfall", "empty_table_available"]);
    expect(a.summary).toMatchObject({ missingSeats: 3, shortfallSeats: 1 });
    const short = a.conflicts.find((c) => c.kind === "capacity_shortfall");
    expect(short?.counts).toMatchObject({ missingSeats: 3, freeSeats: 2, shortfallSeats: 1 });
  });

  it("separated halls: free seats in one hall never cover the other", () => {
    const a = analyzeSeating(snap({
      separatedHalls: true,
      guests: [
        guest("m1", { sectionId: "men", partySize: 2 }),
        guest("w1", { sectionId: "women" }),
        guest("x1", {}),
      ],
      tables: [
        table("T-01", 1, [null], "men"),
        table("T-02", 4, ["m1"], "women"), // wrong hall seat
      ],
    }));
    const men = a.buckets.find((b) => b.sectionId === "men")!;
    const women = a.buckets.find((b) => b.sectionId === "women")!;
    expect(men).toMatchObject({ missingSeats: 1, freeSeats: 1, shortfallSeats: 0 });
    expect(women.freeSeats).toBe(3);
    expect(a.conflicts.map((c) => c.kind)).toContain("wrong_hall_seat");
    expect(a.conflicts.map((c) => c.kind)).toContain("section_unassigned");
    // m1 is partially seated (1 of 2) — named, not hidden.
    expect(a.conflicts.map((c) => c.kind)).toContain("partial_party_seated");
  });

  it("section capacity: shortfall is per hall, not global", () => {
    const a = analyzeSeating(snap({
      separatedHalls: true,
      guests: [guest("m1", { sectionId: "men", partySize: 3 })],
      tables: [table("T-01", 1, [null], "men"), table("T-02", 8, [], "women")],
    }));
    const short = a.conflicts.find((c) => c.kind === "capacity_shortfall");
    expect(short).toMatchObject({ sectionId: "men" });
    expect(short?.counts.shortfallSeats).toBe(2);
    expect(a.summary.freeSeats).toBe(9); // global plenty, hall short
  });

  it("isolated single seat, declined seated, party split, extra seats", () => {
    const s = snap({
      guests: [
        guest("g1"), guest("g2"), guest("g3", { status: "DECLINED" }),
        guest("g4", { partySize: 2 }),
      ],
      tables: [
        table("T-01", 4, ["g1", "g2", "g3"]),
        table("T-02", 4, ["g4", "g4", "g4"]),
      ],
    });
    const found = kinds(s);
    expect(found).toContain("isolated_single_seat");
    expect(found).toContain("declined_still_seated");
    expect(found).toContain("extra_seats_booked");
    const splitParty = snap({
      guests: [guest("g1", { partySize: 2 })],
      tables: [table("T-01", 2, ["g1"]), table("T-02", 2, ["g1"])],
    });
    expect(kinds(splitParty)).toContain("party_split_across_tables");
  });

  it("deterministic: input order does not change the output", () => {
    const base = snap({
      guests: [guest("g2"), guest("g1"), guest("g3", { partySize: 2 })],
      tables: [table("T-02", 2, ["g2"]), table("T-01", 2, ["g1"])],
      keepApart: [{ guestAId: "g1", guestBId: "g2" }],
    });
    const shuffled = snap({
      ...base,
      guests: [...base.guests].reverse(),
      tables: [...base.tables].reverse(),
    });
    expect(analyzeSeating(shuffled)).toEqual(analyzeSeating(base));
    expect(analyzeSeating(base)).toEqual(analyzeSeating(base));
  });

  it("no seating at all: honest empty analysis, no invented conflicts", () => {
    const a = analyzeSeating(snap({ guests: [guest("g1")] }));
    expect(a.hasSeating).toBe(false);
    // Confirmed guest with zero tables is a real shortfall of 1.
    expect(a.conflicts.map((c) => c.kind)).toEqual(["capacity_shortfall"]);
  });
});

describe("seating.analyze agent tool", () => {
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
    accountA = (await createAccount("seat-a@example.com", "correct-horse-battery")).account.id;
    accountB = (await createAccount("seat-b@example.com", "correct-horse-battery")).account.id;
    eventA = (await makeEvent("Seating A Night")).id;
    eventB = (await makeEvent("Seating B Night")).id;
    await claimEvent(eventA, accountA);
    await claimEvent(eventB, accountB);
    const [g1, g2] = await saveGuests(eventA, [
      { name: "Secret Name One", partySize: 1, phone: "+201000000001", group: "Hidden Family" },
      { name: "Secret Name Two", partySize: 1, phone: "+201000000002", group: "Hidden Family" },
    ]);
    const db = await getDb();
    await db.prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE event_id = ?`)
      .run(eventA);
    const tables = await listTablesWithSeats(eventA);
    const first = tables.find((t) => t.seats.length >= 2)!;
    // Seat both at one table, then add the keep-apart rule: the
    // analysis must surface the breach the assign path would refuse.
    await assignSeatToGuest(eventA, g1.id, first.seats[0].id);
    await assignSeatToGuest(eventA, g2.id, first.seats[1].id);
    await addKeepApart(eventA, g1.id, g2.id);
  });

  afterAll(async () => {
    await __setDbForTests(null);
    await closeDb();
  });

  it("registered read-only, no approval needed, strict input", async () => {
    const registry = createDefaultAgentRegistry();
    expect(registry.get("seating.analyze")?.risk).toBe("read");
    expect(requiresApproval(registry.get("seating.analyze")!)).toBe(false);
    await expect(runtime().propose(
      ctx(accountA), "seating.analyze", { eventId: eventA, phone: "x" }, "bad-1",
    )).rejects.toMatchObject({ code: "INPUT_INVALID" });
  });

  it("flag off refuses before any analysis", async () => {
    await expect(runtime({ AGENT_TOOLS: "off" }).propose(
      ctx(accountA), "seating.analyze", { eventId: eventA }, "off-1",
    )).rejects.toMatchObject({ code: "AGENT_DISABLED" });
  });

  it("owner gets conflicts + suggestions, with no PII anywhere", async () => {
    const task = await runtime().propose(
      ctx(accountA), "seating.analyze", { eventId: eventA }, "analyze-1");
    expect(task.status).toBe("succeeded");
    const result = task.result as {
      conflicts: { kind: string }[];
      suggestions: { requiresHumanAction: boolean; autoApply: boolean }[];
      summary: { bookedSeats: number };
    };
    expect(result.conflicts.map((c) => c.kind)).toContain("keep_apart_violation");
    expect(result.summary.bookedSeats).toBe(2);
    for (const s of result.suggestions) {
      expect(s.requiresHumanAction).toBe(true);
      expect(s.autoApply).toBe(false);
    }
    const json = JSON.stringify(task.result);
    for (const secret of [
      "Secret Name", "+201000000001", "Hidden Family", "entryCode", "token",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it("cross-tenant event reads as not found, identical to missing", async () => {
    const foreign = await runtime().propose(
      ctx(accountA), "seating.analyze", { eventId: eventB }, "analyze-x");
    expect(foreign.status).toBe("failed");
    expect(foreign.errorCode).toBe("TENANT_MISMATCH");
    expect(foreign.result).toBeNull();
    const missing = await runtime().propose(
      ctx(accountB), "seating.analyze", { eventId: "no-such-event" }, "analyze-y");
    expect(missing.errorCode).toBe("TENANT_MISMATCH");
  });
});
