/**
 * Agentic5 slice A — organizer UI panels for agent proposals /
 * approvals + analytics intelligence (AGENT_TOOLS flag OFF).
 * Checks first; the contract pinned here:
 * - Preparing a proposal validates like the rename tool, never
 *   executes or sends, and one intent reuses one idempotency key.
 * - Analytics renders from kind + counts through the dictionary:
 *   the library's English agent message never reaches the page,
 *   Arabic stays Arabic-only, and OFF capabilities (no meals, no
 *   seating, no capacity bound, no separated halls) leave no
 *   ghost section. No analysis = no panel at all.
 * - The propose panel talks only to the existing account-events
 *   read and the propose API; approval stays a human tap on the
 *   existing approvals surface. Guest/door files are untouched.
 * - i18n line caps stay exact (keys joined onto existing lines).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AnalyticsPanel from "@/app/agent/approvals/AnalyticsPanel";
import {
  ACTION_DICT_KEY, RISK_DICT_KEY, analyticsView,
  checkRenameProposal, mealOptionLine, proposalIdempotencyKey,
} from "@/app/agent/approvals/agent-panel-view";
import { getDict } from "@/lib/i18n";
import {
  analyzeEvent, type AnalyticsSnapshot,
} from "@/lib/shared/analytics-intelligence";

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), "utf8");
const en = getDict("en");
const ar = getDict("ar");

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
const guest = (over: Record<string, unknown> = {}) => ({
  status: "INVITED", partySize: 1, approved: true, ...over,
});

describe("prepare-a-proposal validation (never executes)", () => {
  it("accepts a trimmed rename for a chosen event", () => {
    expect(checkRenameProposal({
      eventId: " evt-1 ", newName: "  Spring Night  ",
      currentName: "Old Night",
    })).toEqual({ ok: true, eventId: "evt-1", name: "Spring Night" });
  });

  it("refuses no event, empty/overlong/control names, same name", () => {
    expect(checkRenameProposal({ eventId: " ", newName: "New" }))
      .toEqual({ ok: false, reason: "event" });
    for (const newName of ["", "   ", "x".repeat(121), "Bad\u0007Name"]) {
      expect(checkRenameProposal({ eventId: "e", newName }))
        .toEqual({ ok: false, reason: "name" });
    }
    expect(checkRenameProposal({
      eventId: "e", newName: " Same ", currentName: "Same",
    })).toEqual({ ok: false, reason: "same" });
  });

  it("idempotency key is stable per intent and route-safe", () => {
    const key = proposalIdempotencyKey("abc-123");
    expect(key).toBe("panel-rename-abc-123");
    expect(key).toMatch(/^[A-Za-z0-9._:-]{1,128}$/);
    expect(proposalIdempotencyKey("a b/c!")).toBe("panel-rename-abc");
    expect(proposalIdempotencyKey("")).toBe("panel-rename-intent");
    expect(proposalIdempotencyKey("x".repeat(300)).length)
      .toBeLessThanOrEqual(128);
  });
});

describe("analytics view: localized, persona-true, no ghosts", () => {
  const confirmationOnly = analyzeEvent(snap({
    guests: [
      guest({ partySize: 4 }),
      guest({ status: "CONFIRMED", partySize: 2 }),
      guest({ status: "DECLINED", partySize: 1 }),
    ],
  }));

  it("confirmation-only event: funnel only, no capacity/meal/seat shells", () => {
    const view = analyticsView(en, "en", confirmationOnly);
    expect(view.funnel.map((f) => [f.stage, f.people])).toEqual([
      ["invited", "7"], ["responded", "3"],
      ["confirmed", "2"], ["arrived", "0"],
    ]);
    expect(view.capacityLine).toBeNull();
    expect(view.mealLine).toBeNull();
    expect(view.mealOptions).toEqual([]);
    expect(view.seatingLine).toBeNull();
    expect(view.sectionLines).toEqual([]);
  });

  it("full event: capacity, meals, seating and sections all read", () => {
    const analysis = analyzeEvent(snap({
      separatedHalls: true,
      seatCap: 10,
      mealOptionKeys: ["Meal 1", "Meal 2"],
      guests: [
        guest({
          status: "CONFIRMED", partySize: 3, mealKey: "Meal 1",
          sectionId: "men", bookedSeats: 3,
        }),
        guest({
          status: "CONFIRMED", partySize: 2, sectionId: "women",
          bookedSeats: 1,
        }),
        guest({ partySize: 2, sectionId: "women" }),
      ],
      tables: [
        { sectionId: "men", seatStatuses: ["BOOKED", "BOOKED", "FREE"] },
        { sectionId: "women", seatStatuses: ["BOOKED", "HELD", "FREE"] },
      ],
    }));
    const view = analyticsView(en, "en", analysis);
    expect(view.capacityLine).toContain("5 confirmed people");
    expect(view.capacityLine).toContain("6 places");
    expect(view.mealLine).toContain("3 confirmed people chose a meal");
    expect(view.mealOptions).toContain("Meal 1: 3 people");
    expect(view.seatingLine).toContain("3 of 6 seats are booked");
    expect(view.sectionLines).toHaveLength(3);
    expect(view.sectionLines[0]).toContain("Men:");
    expect(view.sectionLines[1]).toContain("Women:");
  });

  it("every risk kind and suggestion action has EN + AR copy", () => {
    for (const key of Object.values(RISK_DICT_KEY)) {
      expect(en[key].length, key).toBeGreaterThan(0);
      expect(ar[key].length, key).toBeGreaterThan(0);
      expect(ar[key].replace(/\{\w+\}/g, ""), key)
        .not.toMatch(/[A-Za-z]/);
    }
    for (const key of Object.values(ACTION_DICT_KEY)) {
      expect(en[key].length, key).toBeGreaterThan(0);
      expect(ar[key].replace(/\{\w+\}/g, ""), key)
        .not.toMatch(/[A-Za-z]/);
    }
    expect(Object.keys(RISK_DICT_KEY)).toHaveLength(16);
    expect(Object.keys(ACTION_DICT_KEY)).toHaveLength(15);
  });

  it("risk lines carry counts and the human next step, both languages", () => {
    const analysis = analyzeEvent(snap({
      guests: Array.from({ length: 10 }, () => guest()),
    }));
    expect(analysis.risks.map((r) => r.kind)).toContain("no_responses");
    const enView = analyticsView(en, "en", analysis);
    const line = enView.risks.find((r) => r.kind === "no_responses")!;
    expect(line.text).toContain("10 invited people");
    expect(line.actionText).toBe(en.agentActionRemindPending);
    const arView = analyticsView(ar, "ar", analysis);
    const arLine = arView.risks.find((r) => r.kind === "no_responses")!;
    expect(arLine.text).not.toMatch(/[A-Za-z]/);
    expect(arLine.actionText).toBe(ar.agentActionRemindPending);
    // The library's English agent message is never the rendered text.
    for (const risk of analysis.risks) {
      expect(enView.risks.map((r) => r.text)).not.toContain(risk.message);
    }
  });

  it("meal keys read as numbers in the organizer's language", () => {
    expect(mealOptionLine(en, "en", "Meal 2", 5)).toBe("Meal 2: 5 people");
    expect(mealOptionLine(ar, "ar", "Meal 2", 5)).not.toMatch(/[A-Za-z]/);
    expect(mealOptionLine(en, "en", "Meal other", 1))
      .toBe("Another meal: 1 people");
  });
});

describe("analytics panel rendering", () => {
  const analysis = analyzeEvent(snap({
    guests: [
      guest({ status: "CONFIRMED", partySize: 2 }),
      guest({ partySize: 3 }),
    ],
  }));

  it("no analysis = no panel (absence, not a ghost)", () => {
    const html = renderToStaticMarkup(React.createElement(
      AnalyticsPanel, { dict: en, lang: "en", analysis: null }));
    expect(html).toBe("");
  });

  it("EN panel: funnel, attention, human-action note, no auto copy", () => {
    const html = renderToStaticMarkup(React.createElement(
      AnalyticsPanel, { dict: en, lang: "en", analysis }));
    expect(html).toContain(en.agentAnalyticsTitle);
    expect(html).toContain(en.agentAnalyticsInvited);
    expect(html).toContain(en.agentAnalyticsHumanNote);
    expect(html).not.toContain("Meal");
    expect(html.toLowerCase()).not.toContain("automatically sent");
  });

  it("AR panel: no Latin words leak from the analysis", () => {
    const html = renderToStaticMarkup(React.createElement(
      AnalyticsPanel, { dict: ar, lang: "ar", analysis }));
    const text = html.replace(/<[^>]+>/g, " ")
      .replace(/&[a-z]+;/g, " ");
    expect(text).not.toMatch(/[A-Za-z]/);
    expect(html).toContain(ar.agentAnalyticsTitle);
  });
});

describe("panel wiring guards (existing APIs only, human decides)", () => {
  const propose = read("src/app/agent/approvals/ProposePanel.tsx");
  const analytics = read("src/app/agent/approvals/AnalyticsPanel.tsx");
  const wrapper = read("src/app/prepared/PreparedRoom.tsx"); // S6 room
  const approvals = read("src/app/agent/approvals/ApprovalsPanel.tsx");
  const page = read("src/app/prepared/page.tsx"); // S6 room

  it("propose posts only events.rename to the existing propose API", () => {
    expect(propose).toContain('fetch("/api/agent/propose"');
    expect(propose).toContain('toolName: "events.rename"');
    // Lane C: the room owns the one /api/auth/me load + occasion
    // selection and passes it down; the panel never re-fetches it
    // (behavioural proof: prepared-room-children-siblings).
    expect(propose).not.toContain('fetch("/api/auth/me"');
    expect(propose).toContain("selection: OwnedEventSelection");
    expect(wrapper).toContain('fetch("/api/auth/me"');
    expect(propose).toContain("csrfHeaders()");
    // No execution, sending or approval from the propose panel.
    expect(propose).not.toContain("/api/agent/approvals/");
    expect(propose).not.toMatch(/decision:\s*"approve"/);
  });

  it("analytics panel fetches and sends nothing", () => {
    expect(analytics).not.toContain("fetch(");
    expect(analytics).not.toContain(".message");
  });

  it("page stays flag-gated and session-gated, panels in order", () => {
    expect(page).toContain("agentToolsEnabled()");
    expect(page).toContain("notFound()");
    expect(page).toContain("verifySessionToken");
    // S6 zones: approvals wait first, asking lives in Watching.
    expect(wrapper.indexOf("<ApprovalsPanel"))
      .toBeLessThan(wrapper.indexOf('part="watching"'));
    expect(wrapper).toContain("onProposed");
    expect(approvals).toContain("refreshKey");
    expect(approvals).toContain("bindingHash: item.bindingHash");
  });

  it("i18n caps exact and new keys present in both languages", () => {
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    for (const key of [
      "agentProposeTitle", "agentAnalyticsTitle", "agentRiskNoGuests",
      "agentActionRemindPending",
    ] as const) {
      expect(en[key].length, key).toBeGreaterThan(0);
      expect(ar[key].replace(/\{\w+\}/g, ""), key)
        .not.toMatch(/[A-Za-z]/);
    }
  });
});
