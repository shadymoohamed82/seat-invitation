/**
 * Agentic6 slice C — owner-scoped analytics HTTP read + panel
 * wiring (AGENT_TOOLS flag OFF by default). Checks first:
 * - Flag off (unset / typo / wrong case): GET answers 404
 *   NOT_FOUND exactly like a route that does not exist, even
 *   signed in; POST too. Today's product, byte for byte.
 * - Flag on: only the signed-in account owner reads their own
 *   event (session, read-preset rate limit, no account-id
 *   parameter). Anonymous is 401.
 * - Foreign and missing events answer the identical 404.
 * - Counts only: no guest names, phones, groups, host-typed
 *   meal labels, entry codes, tokens — and no English
 *   agent-facing risk/suggestion messages either.
 * - Reading creates no agent task and changes nothing.
 * - Panel wiring: the loader reads the analytics route for the
 *   parent's shared occasion selection (Lane C: the room owns
 *   the one /api/auth/me load), the panel stays presentational,
 *   the page stays
 *   flag-gated (no ghost section while off), and only existing
 *   i18n keys are used.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { DbAgentStore } from "@/lib/agent";
import { getDb } from "@/lib/db";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { saveGuests } from "@/features/guests";
import { GET, POST } from "@/app/api/agent/analytics/[eventId]/route";
import {
  ownedEvents, parseEventAnalytics,
} from "@/app/agent/approvals/agent-panel-view";
import { makeEvent, useTempDb } from "./setup";

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), "utf8");
let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

interface Host { accountId: string; cookie: string }
async function host(): Promise<Host> {
  const { account } = await createAccount(
    `${randomUUID()}@example.com`, "correct-horse-battery");
  const { token } = await createSession(account.id, "test device");
  return { accountId: account.id, cookie: `si_session=${token}` };
}

function req(eventId: string, h?: Host) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (h) headers.Cookie = h.cookie;
  return new NextRequest(
    `http://localhost/api/agent/analytics/${eventId}`, { headers });
}
const get = (eventId: string, h?: Host) =>
  GET(req(eventId, h), { params: Promise.resolve({ eventId }) });

async function ownedEvent(h: Host, name = "Analytics Night") {
  const event = await makeEvent(name);
  expect(await claimEvent(event.id, h.accountId))
    .toEqual({ outcome: "claimed" });
  return event.id;
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.AGENT_TOOLS;
});
afterEach(() => {
  delete process.env.AGENT_TOOLS;
});

describe("flag off: the analytics read does not exist", () => {
  it.each(["off", "ON", "true", "1", ""])(
    "AGENT_TOOLS=%s answers 404 even signed in, POST too",
    async (value) => {
      if (value === undefined) delete process.env.AGENT_TOOLS;
      else process.env.AGENT_TOOLS = value;
      const h = await host();
      const eventId = await ownedEvent(h);
      const res = await get(eventId, h);
      expect(res.status).toBe(404);
      expect((await res.json()).code).toBe("NOT_FOUND");
      expect((await POST()).status).toBe(404);
    },
  );
});

describe("flag on: owner reads own counts, nobody else reads anything", () => {
  beforeEach(() => {
    process.env.AGENT_TOOLS = "on"; process.env.AGENT_ACTIVATION_ACK = "approvals-budget-audit-reviewed"; process.env.AGENT_DAILY_BUDGET_USD = "1";
  });

  it("anonymous is 401; POST is 405", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    expect((await get(eventId)).status).toBe(401);
    expect((await POST()).status).toBe(405);
  });

  it("foreign and missing events answer the identical 404", async () => {
    const a = await host();
    const b = await host();
    const eventB = await ownedEvent(b, "Someone Else's Night");
    const foreign = await get(eventB, a);
    const missing = await get("no-such-event", a);
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());
    expect((await get("x".repeat(129), a)).status).toBe(404);
  });

  it("owner gets counts only — no PII, no labels, no messages, no task", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    await saveGuests(eventId, [
      { name: "Secret Name One", partySize: 2, phone: "+201000000001", group: "Hidden Family" },
      { name: "Secret Name Two", partySize: 1, phone: "+201000000002", group: "Hidden Family" },
      { name: "Secret Name Three", partySize: 1, phone: "+201000000003" },
    ]);
    const db = await getDb();
    await db.prepare(
      `UPDATE guests SET status = 'CONFIRMED', meal = 'Secret Meal Label'
       WHERE event_id = ? AND party_size = 2`).run(eventId);
    await db.prepare(
      `UPDATE guests SET status = 'DECLINED'
       WHERE event_id = ? AND name = 'Secret Name Two'`).run(eventId);

    const res = await get(eventId, h);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.analysis.eventId).toBe(eventId);
    expect(body.analysis.response).toMatchObject({
      invitedPeople: 4, confirmedPeople: 2,
      declinedPeople: 1, pendingPeople: 1,
    });
    expect(body.analysis.meals.options).toContainEqual(
      expect.objectContaining({ mealKey: "Meal other", people: 2 }));
    for (const risk of body.analysis.risks) {
      expect(risk).not.toHaveProperty("message");
    }
    for (const suggestion of body.analysis.suggestions) {
      expect(suggestion).not.toHaveProperty("message");
      expect(suggestion.requiresHumanAction).toBe(true);
      expect(suggestion.autoApply).toBe(false);
    }
    const json = JSON.stringify(body);
    for (const secret of [
      "Secret Name", "+201000000001", "Hidden Family",
      "Secret Meal Label", "entryCode", "token", "message",
    ]) {
      expect(json).not.toContain(secret);
    }
    // A read is not an agent execution: no task was created.
    expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(0);
    // And the payload shape-checks into the panel's analysis.
    const parsed = parseEventAnalytics(body);
    expect(parsed?.funnel.map((stage) => stage.stage)).toEqual(
      ["invited", "responded", "confirmed", "arrived"]);
    expect(parsed?.risks.every((risk) => risk.message === "")).toBe(true);
  });
});

describe("panel wiring (existing keys only, no ghost while off)", () => {
  const loader = read("src/app/agent/approvals/AnalyticsLoader.tsx");
  const panel = read("src/app/agent/approvals/AnalyticsPanel.tsx");
  const wrapper = read("src/app/prepared/PreparedRoom.tsx"); // S6 room
  const page = read("src/app/prepared/page.tsx"); // S6 room
  const route = read("src/app/api/agent/analytics/[eventId]/route.ts");

  it("loader reads the shared occasion's analytics route, sends no account id", () => {
    // Lane C: no per-region /api/auth/me re-fetch; the room's
    // one load + selection arrive as props (behavioural proof:
    // prepared-room-children-siblings).
    expect(loader).not.toContain('fetch("/api/auth/me"');
    expect(loader).toContain("selection: OwnedEventSelection");
    expect(wrapper).toContain('fetch("/api/auth/me"');
    expect(loader).toContain("/api/agent/analytics/");
    expect(loader).toContain("csrfHeaders()");
    expect(loader).not.toContain("accountId");
    expect(loader).toContain("events.length === 0) return null");
    expect(wrapper).toContain('part="done"'); // analytics inside Done
    expect(read("src/app/agent/AgentSurface.tsx")).toContain("<AnalyticsLoader");
    // S6 zones: Waiting approvals before Done checks/analytics.
    expect(wrapper.indexOf("<ApprovalsPanel"))
      .toBeLessThan(wrapper.indexOf('part="done"'));
  });

  it("panel stays presentational; page stays flag-gated", () => {
    expect(panel).not.toContain("fetch(");
    expect(panel).not.toContain(".message");
    expect(page).toContain("agentToolsEnabled()");
    expect(page).toContain("notFound()");
  });

  it("route is flag-first, session-scoped and read-rate-limited", () => {
    expect(route.indexOf("const off = agentDisabledResponse()"))
      .toBeLessThan(route.indexOf("await requireAccount"));
    expect(route).toContain('enforceRateLimit(req, "read", "agent-analytics")');
    expect(route).toContain("auth.account.id");
  });

  it("parsers refuse malformed payloads instead of rendering shells", () => {
    expect(parseEventAnalytics(null)).toBeNull();
    expect(parseEventAnalytics({ analysis: { funnel: [] } })).toBeNull();
    expect(parseEventAnalytics({
      analysis: {
        funnel: [{ stage: "bogus", people: 1, pctOfInvited: 1 }],
        response: {}, capacity: {}, meals: { options: [] },
        seating: {}, sections: [], risks: [], suggestions: [],
      },
    })).toBeNull();
    expect(ownedEvents({ events: [{ id: "e1", name: "Night" }, { id: 2 }] }))
      .toEqual([{ id: "e1", name: "Night" }]);
    // Sweep contract: malformed 200 is null (failed load, never
    // "no events"); signed-out is the real empty list.
    expect(ownedEvents(null)).toBeNull();
    expect(ownedEvents({ signedIn: false })).toEqual([]);
    expect(ownedEvents({ events: "nope" })).toBeNull();
  });

  it("no new i18n keys: dict line caps stay exact", () => {
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(loader).toContain("dict.agentProposeEvent");
    expect(loader).toContain("dict.loading");
  });
});
