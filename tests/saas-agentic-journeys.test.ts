/**
 * SaaS agentic journeys per segment — realistic end-to-end paths
 * through the EXISTING domain functions, with the agent reads
 * (guests.quality / ops.readiness) exercised at the moment each
 * persona would ask. No parallel system: creation, guest save,
 * general-link registration, confirmation and halls are the
 * product's own functions; the agent only reads counts.
 *
 * Segments: individual wedding (confirmation-only), company
 * dinner (flagship seated), conference (QR, no seating), venue
 * owner (hall asset reused across events), guest (general link
 * + private invitation). Tenant isolation: cross-tenant agent
 * reads fail as not found. Flags OFF in product; runtimes here
 * are constructed explicitly, as a future route must.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AgentRuntime, MemoryAgentStore, createDefaultAgentRegistry,
  type AgentTenantContext,
} from "@/lib/agent";
import { closeDb, __setDbForTests } from "@/lib/db";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { createEvent } from "@/features/events";
import { registerGeneralGuest, saveGuests } from "@/features/guests";
import { confirmBooking, ensureVenues } from "@/features/seating";
import { createHall, getHall, listHalls } from "@/features/halls";
import { generateLayout } from "@/lib/shared/layout-generation";
import { DEFAULT_HALL_SPEC } from "@/lib/shared/venue-parsing";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { makeEvent, useTempDb } from "./setup";

const ON = {
  AGENT_TOOLS: "on",
  AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed",
  AGENT_DAILY_BUDGET_USD: "1",
};
const runtime = () => new AgentRuntime({
  registry: createDefaultAgentRegistry(),
  store: new MemoryAgentStore(), env: ON,
});
const asAgent = (tenantId: string): AgentTenantContext => ({
  tenantId, eventId: null, actorId: "agent-1", actorKind: "agent",
});
const future = (days: number) =>
  new Date(Date.now() + days * 86400_000).toISOString();

let couple = "";
let company = "";
let venueOwner = "";
let stranger = "";

beforeAll(async () => {
  await useTempDb();
  await ensureVenues();
  couple = (await createAccount("couple@example.com", "correct-horse-1"))
    .account.id;
  company = (await createAccount("company@example.com", "correct-horse-2"))
    .account.id;
  venueOwner = (await createAccount("venue@example.com", "correct-horse-3"))
    .account.id;
  stranger = (await createAccount("stranger@example.com", "correct-horse-4"))
    .account.id;
});
afterAll(async () => {
  await __setDbForTests(null);
  await closeDb();
});

describe("individual wedding — confirmation-only, one link for all", () => {
  it("couple creates, families reply, agent says ready (no hall forced)", async () => {
    const event = await createEvent({
      name: "Layla and Omar", date: future(60), venueId: null,
      eventType: "wedding", linkMode: "general", generalOpen: true,
      doorMode: "name-list", mealOptions: [],
    });
    expect(await claimEvent(event.id, couple))
      .toEqual({ outcome: "claimed" });
    expect(isSimpleConfirmation({
      eventType: event.eventType, doorMode: event.doorMode,
      hasSeating: false, mealCount: 0,
    })).toBe(true);

    // Guests: households reply on the one link, one declines.
    const family = await registerGeneralGuest(event.id, "The Haddad Family",
      { partySize: 4, attending: true });
    await registerGeneralGuest(event.id, "Uncle Samir",
      { partySize: 2, attending: false });
    expect(family.status).toBe("INVITED"); // general-open: no approval queue

    const quality = await runtime().propose(
      asAgent(couple), "guests.quality", { eventId: event.id }, "w-q1");
    expect(quality.status).toBe("succeeded");
    const q = quality.result as {
      summary: { grade: string };
      totals: { generalLinkMissingPhoneParties: number };
    };
    // No phones on a general link is normal, not a defect.
    expect(q.summary.grade).toBe("clean");
    expect(q.totals.generalLinkMissingPhoneParties).toBeGreaterThan(0);

    const readiness = await runtime().propose(
      asAgent(couple), "ops.readiness", { eventId: event.id }, "w-r1");
    expect(readiness.status).toBe("succeeded");
    const r = readiness.result as {
      verdict: string; shape: string;
      checks: { kind: string; status: string }[];
    };
    expect(r.shape).toBe("confirmation-only");
    expect(r.checks.find((c) => c.kind === "seating")?.status).toBe("info");
    expect(r.verdict).not.toBe("blocked");
  });
});

describe("company dinner — flagship seated, dirty import caught", () => {
  it("duplicates/missing phones surface as counts, never PII", async () => {
    const event = await makeEvent("Acme Annual Dinner");
    expect(await claimEvent(event.id, company))
      .toEqual({ outcome: "claimed" });
    await saveGuests(event.id, [
      { name: "Mona Adel", partySize: 2, phone: "+201001234567" },
      // Same person imported twice, phone typed in local format.
      { name: "mona  adel", partySize: 2, phone: "01001234567" },
      { name: "Karim Nasser", partySize: 1 },
      { name: "Big Table Typo", partySize: 40, phone: "+201112345678" },
      { name: "Sara Fathy", partySize: 2, phone: "123" },
    ]);

    const quality = await runtime().propose(
      asAgent(company), "guests.quality", { eventId: event.id }, "c-q1");
    expect(quality.status).toBe("succeeded");
    const serialized = JSON.stringify(quality.result);
    for (const pii of ["Mona", "Adel", "Karim", "01001234567",
      "201001234567", "Sara"]) {
      expect(serialized).not.toContain(pii);
    }
    const q = quality.result as {
      summary: { grade: string };
      issues: { kind: string; parties: number }[];
    };
    expect(q.summary.grade).toBe("needs-review");
    const kinds = Object.fromEntries(
      q.issues.map((i) => [i.kind, i.parties]));
    expect(kinds.duplicate_exact).toBe(2);
    expect(kinds.missing_phone).toBe(1);
    expect(kinds.invalid_phone).toBe(1);
    expect(kinds.party_size_large).toBe(1);

    const readiness = await runtime().propose(
      asAgent(company), "ops.readiness", { eventId: event.id }, "c-r1");
    const r = readiness.result as {
      verdict: string; shape: string; tasks: { action: string }[];
    };
    expect(r.shape).toBe("seated");
    expect(r.verdict).toBe("blocked");
    expect(r.tasks.map((t) => t.action))
      .toContain("merge_or_remove_duplicate_rows_yourself");

    // Tenant isolation: a stranger's agent learns nothing —
    // foreign and missing events read identically as not found.
    for (const tool of ["guests.quality", "ops.readiness"]) {
      const foreign = await runtime().propose(
        asAgent(stranger), tool, { eventId: event.id }, `x-${tool}`);
      expect(foreign.status).toBe("failed");
      expect(foreign.errorCode).toBe("TENANT_MISMATCH");
      expect(foreign.result).toBeNull();
      const missing = await runtime().propose(
        asAgent(stranger), tool, { eventId: "no-such-event" }, `y-${tool}`);
      expect(missing.errorCode).toBe(foreign.errorCode);
    }
    // Strict input shape: no mass assignment by agent.
    await expect(runtime().propose(asAgent(company), "guests.quality",
      { eventId: event.id, send: true }, "c-bad"))
      .rejects.toMatchObject({ code: "INPUT_INVALID" });
  });
});

describe("conference — QR door, no seating, private invitations", () => {
  it("confirmed guests hold codes; readiness door check passes", async () => {
    const event = await createEvent({
      name: "DevConf Cairo", date: future(30), venueId: null,
      eventType: "conference", linkMode: "private",
      doorMode: "qr", mealOptions: [],
    });
    expect(await claimEvent(event.id, company))
      .toEqual({ outcome: "claimed" });
    const [speaker, attendee] = await saveGuests(event.id, [
      { name: "Speaker One", partySize: 1, phone: "+201221234567" },
      { name: "Attendee Two", partySize: 1, phone: "+201231234567" },
    ]);
    await confirmBooking(speaker.id, null, null);
    await confirmBooking(attendee.id, null, null);

    const readiness = await runtime().propose(
      asAgent(company), "ops.readiness", { eventId: event.id }, "conf-r1");
    const r = readiness.result as {
      shape: string;
      checks: { kind: string; status: string; count: number }[];
    };
    expect(r.shape).toBe("confirmation-only");
    expect(r.checks.find((c) => c.kind === "door_credentials"))
      .toMatchObject({ status: "ok", count: 0 });

    const stats = await runtime().propose(
      asAgent(company), "events.stats", { eventId: event.id }, "conf-s1");
    expect(stats.result).toMatchObject({ confirmed: 2 });
  });
});

describe("venue owner — hall asset reused, isolation holds", () => {
  it("creates a hall once; another account cannot see it", async () => {
    const layout = generateLayout({
      ...DEFAULT_HALL_SPEC, roundTables: 4, longTables: 0, vipTables: 1,
    }).tables;
    const theme = {
      bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
      gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
    };
    const hall = await createHall(venueOwner, {
      name: "Nile Hall", city: "Cairo", layout, theme,
      setupName: "Dinner",
    });
    expect(hall.capacity).toBe(layout.reduce((n, t) => n + t.seats, 0));
    expect(await listHalls(venueOwner)).toHaveLength(1);
    expect(await listHalls(stranger)).toEqual([]);
    expect(await getHall(stranger, hall.id)).toBeNull();
  });
});

describe("guest — private invitation end to end", () => {
  it("invited guest confirms seatless; counts move, names stay put", async () => {
    const event = await createEvent({
      name: "Family Gathering", date: future(14), venueId: null,
      eventType: "birthday", linkMode: "private",
      doorMode: "name-list", mealOptions: [],
    });
    expect(await claimEvent(event.id, couple))
      .toEqual({ outcome: "claimed" });
    const [guest] = await saveGuests(event.id, [
      { name: "Aunt Hoda", partySize: 3, phone: "+201001112222" },
    ]);
    await confirmBooking(guest.id, null, null);

    const readiness = await runtime().propose(
      asAgent(couple), "ops.readiness", { eventId: event.id }, "g-r1");
    expect(readiness.status).toBe("succeeded");
    expect(JSON.stringify(readiness.result)).not.toContain("Hoda");
    const stats = await runtime().propose(
      asAgent(couple), "events.stats", { eventId: event.id }, "g-s1");
    expect(stats.result).toMatchObject({ confirmed: 3 });
  });
});
