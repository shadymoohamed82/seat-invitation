/**
 * Leap slice C — visible organizer agent surface (/agent).
 * Checks first; the contract pinned here:
 * - Every catalog tool is represented on the surface exactly
 *   once (grouped where one card covers a read + its proposal),
 *   so the page can never promise a tool that does not exist
 *   or hide one that does.
 * - Requesting a proposal builds exact-keys input for the
 *   existing propose API only: no apply/send/publish field can
 *   ride along, and bad input is refused in plain words first.
 * - Guest-quality / readiness checks render from kind + counts
 *   through local EN/AR copy; malformed payloads render nothing.
 * - Copy purity: English has no Arabic, Arabic has no English
 *   words; the teddy is never named.
 * - The page is owner-gated like its siblings (flag off = 404,
 *   tenant = session) and the checks read runs the existing
 *   registry handlers under the session tenant — no parallel
 *   computation, no account-id parameter.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_TOOL_CATALOG } from "@/lib/agent-catalog";
import { agentCopy } from "@/app/agent/agent-copy";
import {
  AGENT_CAPABILITIES, buildProposalRequest, checksView,
  parseEventChecks,
} from "@/app/agent/agent-surface-view";
import { readOwnedEventChecks } from "@/lib/agent-checks";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDict } from "@/lib/i18n";
import AgentSurface from "@/app/agent/AgentSurface";

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), "utf8");

describe("capability cards cover the real catalog", () => {
  it("every catalog tool appears exactly once across the cards", () => {
    const shown = AGENT_CAPABILITIES.flatMap((c) => c.tools).sort();
    const catalog = AGENT_TOOL_CATALOG.map((t) => t.name).sort();
    expect(shown).toEqual(catalog);
  });

  it("proposal cards are approval-gated writes, check cards reads", () => {
    const byName = new Map(AGENT_TOOL_CATALOG.map((t) => [t.name, t]));
    for (const card of AGENT_CAPABILITIES) {
      if (card.kind === "proposal") {
        const tool = byName.get(card.tools[0])!;
        expect(tool.proposable).toBe(true);
        expect(tool.needsApproval).toBe(true);
      } else {
        for (const name of card.tools) {
          expect(byName.get(name)!.risk).toBe("read");
        }
      }
    }
  });

  it("each card has plain copy and one next step in both languages", () => {
    for (const card of AGENT_CAPABILITIES) {
      for (const lang of ["en", "ar"] as const) {
        const copy = agentCopy[lang].capabilities[card.id];
        expect(copy.title.length).toBeGreaterThan(3);
        expect(copy.what.length).toBeGreaterThan(20);
        expect(copy.never.length).toBeGreaterThan(10);
        expect(copy.action.length).toBeGreaterThan(3);
      }
      expect(card.anchor).toMatch(/^agent-[a-z-]+$/);
    }
  });
});

describe("proposal requests: exact keys, nothing applied or sent", () => {
  it("design proposal carries only event + chosen mood", () => {
    const built = buildProposalRequest({
      kind: "design", eventId: "ev-1", mood: "garden",
    });
    expect(built).toEqual({
      ok: true,
      toolName: "invitation.design-propose",
      input: { eventId: "ev-1", mood: "garden", count: 3 },
    });
  });

  it("design proposal without a mood omits it, never invents one", () => {
    const built = buildProposalRequest({ kind: "design", eventId: "ev-1" });
    expect(built.ok && built.input).toEqual({ eventId: "ev-1", count: 3 });
  });

  it("venue proposal carries the organizer's own words, trimmed", () => {
    const built = buildProposalRequest({
      kind: "venue", eventId: "ev-1",
      description: "  10 round tables of 8, a dance floor  ",
    });
    expect(built).toEqual({
      ok: true,
      toolName: "venue.layout-propose",
      input: {
        eventId: "ev-1",
        description: "10 round tables of 8, a dance floor",
      },
    });
  });

  it("seating proposal is the event alone", () => {
    expect(buildProposalRequest({ kind: "seating", eventId: "ev-1" }))
      .toEqual({
        ok: true, toolName: "seating.propose", input: { eventId: "ev-1" },
      });
  });

  it("refuses missing event, unknown mood, empty/overlong venue words", () => {
    expect(buildProposalRequest({ kind: "seating", eventId: " " }))
      .toEqual({ ok: false, reason: "event" });
    expect(buildProposalRequest({
      kind: "design", eventId: "ev-1", mood: "neon" as never,
    })).toEqual({ ok: false, reason: "mood" });
    expect(buildProposalRequest({
      kind: "venue", eventId: "ev-1", description: "   ",
    })).toEqual({ ok: false, reason: "description" });
    expect(buildProposalRequest({
      kind: "venue", eventId: "ev-1", description: "x".repeat(501),
    })).toEqual({ ok: false, reason: "description" });
  });

  it("no builder output can carry an apply/send/publish field", () => {
    for (const request of [
      { kind: "design", eventId: "ev-1", mood: "warm" },
      { kind: "venue", eventId: "ev-1", description: "5 tables" },
      { kind: "seating", eventId: "ev-1" },
    ] as const) {
      const built = buildProposalRequest(request);
      if (!built.ok) throw new Error("expected ok");
      for (const key of Object.keys(built.input)) {
        expect(key).not.toMatch(/apply|send|publish|guest|phone/i);
      }
    }
  });
});

const CHECKS = {
  quality: {
    totals: {
      parties: 40, people: 96, activeParties: 38, activePeople: 90,
      generalLinkMissingPhoneParties: 2,
    },
    issues: [
      {
        kind: "duplicate_exact", severity: "hard", parties: 4,
        people: 10, groups: 2, extraRows: 2,
        action: "merge_or_remove_duplicate_rows_yourself",
        requiresHumanAction: true, autoApply: false,
      },
      {
        kind: "missing_phone", severity: "soft", parties: 6, people: 6,
        action: "add_missing_phones_yourself",
        requiresHumanAction: true, autoApply: false,
      },
    ],
    summary: {
      hardIssues: 1, softIssues: 1, infoIssues: 0,
      partiesNeedingReview: 10, grade: "needs-review",
    },
    requiresHumanAction: true, autoApply: false,
  },
  readiness: {
    verdict: "attention", shape: "seated", daysUntilEvent: 12,
    checks: [
      { kind: "event_date", status: "ok", count: 0 },
      { kind: "guest_list_quality", status: "warn", count: 10 },
      { kind: "seating", status: "info", count: 0 },
    ],
    tasks: [
      {
        action: "merge_or_remove_duplicate_rows_yourself",
        severity: "hard", count: 4,
        requiresHumanAction: true, autoApply: false,
      },
    ],
    summary: { blocks: 0, warnings: 1, tasks: 1 },
    requiresHumanAction: true, autoApply: false,
  },
};

describe("checks view: kind + counts, localized, nothing invented", () => {
  it("parses a well-formed payload and refuses malformed ones", () => {
    expect(parseEventChecks({ checks: CHECKS })).not.toBeNull();
    expect(parseEventChecks(null)).toBeNull();
    expect(parseEventChecks({ checks: { quality: {} } })).toBeNull();
    expect(parseEventChecks({
      checks: {
        ...CHECKS,
        quality: {
          ...CHECKS.quality,
          issues: [{ kind: "surprise", severity: "hard", parties: 1 }],
        },
      },
    })).toBeNull();
  });

  it("words every issue and the verdict in the reader's language", () => {
    const parsed = parseEventChecks({ checks: CHECKS })!;
    const en = checksView("en", parsed);
    expect(en.verdictLine).toContain("attention");
    expect(en.issueLines[0]).toContain("4");
    expect(en.issueLines[0].toLowerCase()).toContain("duplicate");
    const ar = checksView("ar", parsed);
    expect(ar.verdictLine).not.toMatch(/[A-Za-z]/);
    for (const line of ar.issueLines) expect(line).not.toMatch(/[A-Za-z]/);
    expect(ar.daysLine).toContain("١٢");
  });

  it("a clean list says so plainly instead of an empty shell", () => {
    const clean = parseEventChecks({
      checks: {
        quality: {
          ...CHECKS.quality, issues: [],
          summary: {
            hardIssues: 0, softIssues: 0, infoIssues: 0,
            partiesNeedingReview: 0, grade: "clean",
          },
        },
        readiness: {
          ...CHECKS.readiness, verdict: "ready", tasks: [],
          summary: { blocks: 0, warnings: 0, tasks: 0 },
        },
      },
    })!;
    const view = checksView("en", clean);
    expect(view.issueLines).toEqual([]);
    expect(view.cleanLine).toBeTruthy();
    expect(view.verdictLine.toLowerCase()).toContain("ready");
  });
});

describe("copy purity and the unnamed teddy", () => {
  const strings = (value: unknown): string[] =>
    typeof value === "string" ? [value]
      : value && typeof value === "object"
        ? Object.values(value).flatMap(strings) : [];

  it("English copy has no Arabic; Arabic copy has no English words", () => {
    for (const text of strings(agentCopy.en)) {
      expect(text).not.toMatch(/[\u0600-\u06ff]/);
    }
    for (const text of strings(agentCopy.ar)) {
      // {placeholder} names are code, not words the reader sees.
      expect(text.replace(/\{\w+\}/g, "")).not.toMatch(/[A-Za-z]/);
    }
  });

  it("never names the teddy and never promises sending or applying", () => {
    const all = strings(agentCopy).join(" ").toLowerCase();
    expect(all).not.toMatch(/qaws|قوسي|اسمه|his name is/);
    expect(agentCopy.en.heroNever.toLowerCase()).toContain("never sends");
    expect(agentCopy.en.heroNever.toLowerCase()).toContain("never applies");
  });
});

describe("render smoke: the surface a person actually sees", () => {
  // Vitest transforms JSX to React.createElement (Next uses the
  // automatic runtime); the panels resolve React from the global.
  (globalThis as { React?: typeof React }).React = React;
  it("English surface names every capability and the next steps", () => {
    const html = renderToStaticMarkup(
      React.createElement(AgentSurface, { dict: getDict("en"), lang: "en" }));
    for (const card of Object.values(agentCopy.en.capabilities)) {
      expect(html).toContain(card.title);
    }
    expect(html).toContain("Ask for a proposal");
    expect(html).toContain("Guest list and readiness");
    expect(html).not.toMatch(/[\u0600-\u06ff]/);
  });

  it("Arabic surface is Arabic-only in its own copy", () => {
    const html = renderToStaticMarkup(
      React.createElement(AgentSurface, { dict: getDict("ar"), lang: "ar" }));
    expect(html).toContain(agentCopy.ar.capabilitiesTitle);
    expect(html).toContain(agentCopy.ar.requestTitle);
    for (const card of Object.values(agentCopy.ar.capabilities)) {
      expect(html).toContain(card.title);
    }
  });
});

describe("gates: owner-only, existing runtime, no parallel system", () => {
  it("checks read refuses while the core is explicitly off", async () => {
    await expect(readOwnedEventChecks("acct-1", "ev-1", {
      AGENT_TOOLS: "off",
    })).rejects.toMatchObject({ code: "AGENT_DISABLED" });
    await expect(readOwnedEventChecks("", "ev-1", {}))
      .rejects.toMatchObject({ code: "TENANT_REQUIRED" });
  });

  it("checks read runs the registry handlers under the session tenant", () => {
    const lib = read("src/lib/agent-checks.ts");
    expect(lib).toContain("createDefaultAgentRegistry");
    expect(lib).toContain('"guests.quality"');
    expect(lib).toContain('"ops.readiness"');
    expect(lib).toContain("tenantId: accountId");
    // No second computation of quality/readiness lives here.
    expect(lib).not.toContain("analyzeGuestListQuality");
    expect(lib).not.toContain("assessReadiness");
  });

  it("page 404s while off and never renders tenant data signed out", () => {
    const page = read("src/app/prepared/page.tsx"); // S6 room
    expect(page).toContain("agentToolsEnabled()");
    expect(page).toContain("notFound()");
    expect(page).toContain("verifySessionToken");
    expect(page).toContain("SeatMascot");
  });

  it("surface talks only to existing owner-scoped agent routes", () => {
    const surface = read("src/app/agent/AgentSurface.tsx");
    expect(surface).toContain("/api/agent/propose");
    expect(surface).toContain("/api/agent/checks/");
    expect(surface).not.toMatch(/accountId\s*:/);
    // Approvals stay the existing panel: decide = owner tap there.
    expect(surface).toContain("ApprovalsPanel");
  });

  it("entry card is self-gating and points at the room", () => {
    const card = read("src/app/agent/AgentEntryCard.tsx");
    expect(card).toContain("agentToolsEnabled()");
    expect(card).toContain('href="/prepared#waiting"');
  });
});
