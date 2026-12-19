/**
 * Smart strip (Shady 2026-12-17: system not exploited, no
 * intelligence visible, clutter for nothing). Pins: ranking by
 * consequence, every suggestion explains why with the triggering
 * count and links one tap into an existing flow, persona-true
 * silence (no hall -> no seating nag), all-clear only when the
 * checks actually ran clean, EN/AR purity, and the home wiring
 * (one strip under Needs you; the two demoted generic assistant
 * cards gone from home).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  smartSuggestions, type SmartSignals,
} from "@/app/home/smart-strip-view";

const base: SmartSignals = {
  pendingProposals: 0,
  pendingEventName: null,
  nearest: {
    id: "ev1", name: "Layla Wedding", daysUntil: 20,
    invited: 80, confirmed: 40, hasVenue: true,
  },
  checks: {
    verdict: "ready", blocks: 0, warnings: 0,
    qualityIssues: 0, qualityParties: 0,
  },
  needs: [],
};

describe("smart strip ranking", () => {
  it("a waiting proposal outranks everything and links to approvals", () => {
    const out = smartSuggestions("en", {
      ...base, pendingProposals: 2, pendingEventName: "Layla Wedding",
      checks: { verdict: "blocked", blocks: 1, warnings: 0, qualityIssues: 3, qualityParties: 4 },
      needs: [{ kind: "approvals", eventId: "ev1", eventName: "Layla Wedding", count: 5 }],
    });
    expect(out[0].kind).toBe("proposal-waiting");
    expect(out[0].href).toBe("/agent#agent-approvals");
    expect(out[0].why).toContain("2");
    expect(out[0].why).toMatch(/Nothing is applied/);
    expect(out.map((s) => s.kind)).toEqual([
      "proposal-waiting", "readiness-blocked", "guest-quality",
      "guest-approvals", "seating-proposal",
    ]);
  });

  it("every suggestion carries a why, an action and an existing-flow href", () => {
    const out = smartSuggestions("en", {
      ...base,
      checks: { verdict: "attention", blocks: 0, warnings: 2, qualityIssues: 0, qualityParties: 0 },
      needs: [
        { kind: "deadline", eventId: "ev1", eventName: "Layla Wedding" },
        { kind: "nonResponders", eventId: "ev1", eventName: "Layla Wedding", count: 12 },
      ],
    });
    expect(out.length).toBeGreaterThan(2);
    for (const s of out) {
      expect(s.why.length).toBeGreaterThan(20);
      expect(s.action.length).toBeGreaterThan(2);
      expect(s.href).toMatch(/^\/(agent|events\/ev1)/);
      expect(s.id).toContain(s.kind);
    }
    // Nothing promises sending or applying.
    const all = out.map((s) => `${s.title} ${s.why} ${s.action}`).join(" ");
    expect(all).not.toMatch(/\bwe (will|have) (sent|applied)\b/i);
  });

  it("persona-true: no hall, no seating suggestion; no guests, design first", () => {
    const wedding = smartSuggestions("en", {
      ...base,
      nearest: { ...base.nearest!, hasVenue: false, confirmed: 90 },
    });
    expect(wedding.map((s) => s.kind)).not.toContain("seating-proposal");
    const fresh = smartSuggestions("en", {
      ...base,
      nearest: { ...base.nearest!, invited: 0, confirmed: 0 },
    });
    expect(fresh[0].kind).toBe("design-proposal");
    expect(fresh[0].why).toMatch(/nothing is applied or sent/i);
  });

  it("all-clear only when checks ran clean; no event, no strip", () => {
    expect(smartSuggestions("en", base).map((s) => s.kind))
      .toEqual(["seating-proposal"]);
    const calm = smartSuggestions("en", {
      ...base, nearest: { ...base.nearest!, hasVenue: false },
    });
    expect(calm.map((s) => s.kind)).toEqual(["all-clear"]);
    expect(smartSuggestions("en", {
      ...base, nearest: null, checks: null,
    })).toEqual([]);
    // Checks unavailable must never fabricate all-clear.
    expect(smartSuggestions("en", {
      ...base, checks: null,
      nearest: { ...base.nearest!, hasVenue: false },
    })).toEqual([]);
  });

  it("dismissal signature changes when the triggering count changes", () => {
    const a = smartSuggestions("en", {
      ...base, needs: [{ kind: "nonResponders", eventId: "ev1", eventName: "X", count: 3 }],
    }).find((s) => s.kind === "non-responders");
    const b = smartSuggestions("en", {
      ...base, needs: [{ kind: "nonResponders", eventId: "ev1", eventName: "X", count: 4 }],
    }).find((s) => s.kind === "non-responders");
    expect(a?.id).not.toBe(b?.id);
  });

  it("Arabic is Arabic-only and English is English-only", () => {
    const signals: SmartSignals = {
      ...base, pendingProposals: 1, pendingEventName: null,
      checks: { verdict: "blocked", blocks: 2, warnings: 1, qualityIssues: 1, qualityParties: 2 },
      needs: [{ kind: "approvals", eventId: "ev1", eventName: "مناسبة", count: 3 }],
    };
    for (const s of smartSuggestions("ar", signals)) {
      const text = `${s.title} ${s.why} ${s.action}`
        .replace(/مناسبة|Layla Wedding/g, "");
      expect(text).not.toMatch(/[A-Za-z]/);
    }
    for (const s of smartSuggestions("en", {
      ...signals, needs: [{ kind: "approvals", eventId: "ev1", eventName: "Party", count: 3 }],
    })) {
      expect(`${s.title} ${s.why} ${s.action}`).not.toMatch(/[؀-ۿ]/);
    }
  });
});

describe("smart strip home wiring", () => {
  const home = readFileSync("src/app/home/page.tsx", "utf8");
  const strip = readFileSync("src/app/home/SmartStrip.tsx", "utf8");

  it("one strip under Needs you, above the events", () => {
    expect(home.indexOf("<HomeNeedsYou"))
      .toBeLessThan(home.indexOf("<SmartStrip"));
    expect(home.indexOf("<SmartStrip"))
      .toBeLessThan(home.indexOf('id="events"'));
  });

  it("the two demoted generic assistant cards leave home", () => {
    expect(home).not.toContain("AiJourneyStrip");
    expect(home).not.toContain("AgentEntryCard");
  });

  it("signals come from existing owner-scoped reads, failure-safe", () => {
    // Loader extracted to smart-strip-data.ts (CI360 ratchet);
    // home feeds it the session account + nearest event + needs.
    expect(home).toContain("loadSmartSuggestions(accountId, lang, home.upcoming[0] ?? null, home.needs)");
    const data = readFileSync("src/app/home/smart-strip-data.ts", "utf8");
    expect(data).toContain("listPendingAgentApprovals(accountId)");
    expect(data).toContain("readOwnedEventChecks(accountId, nearest.id)");
    expect(data).toContain("agentToolsEnabled()");
    expect(data).toContain("catch");
  });

  it("dismissible by signature, remembered on device, one action", () => {
    expect(strip).toContain("localStorage");
    expect(strip).toContain("dismissed.includes(s.id)");
    expect(strip).not.toContain("btn-gold");
    expect(strip).toContain('href="/prepared#waiting"');
  });
});
