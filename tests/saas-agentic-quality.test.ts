/**
 * SaaS agentic coherence — guest-list quality + ops readiness.
 * Pure deterministic checks: duplicates, phones, party sizes,
 * verdict composition. Counts only; no PII exists in these
 * shapes by construction. Flags stay OFF; nothing sends.
 */
import { describe, expect, it } from "vitest";
import {
  analyzeGuestListQuality, type GuestQualityFact,
} from "@/lib/agent-guest-quality";
import { assessReadiness } from "@/lib/agent-readiness";
import { analyzeEvent } from "@/lib/shared/analytics-intelligence";
import {
  AGENT_TOOL_CATALOG, PROPOSABLE_AGENT_TOOLS,
} from "@/lib/agent-catalog";
import { planDeterministic, sanitizeModelProposal } from "@/lib/agent-brain";
import {
  decomposeGoal, expandPlaybook, reviewPlan,
} from "@/lib/agent-plan";

const fact = (over: Partial<GuestQualityFact> = {}): GuestQualityFact => ({
  status: "INVITED", partySize: 2, approved: true, sectionId: null,
  source: "private", nameBlank: false, nameGroup: null,
  phoneGroup: null, exactGroup: null, phoneState: "ok",
  mealChosen: true, bookedSeats: 0, ...over,
});
const quality = (guests: GuestQualityFact[], over = {}) =>
  analyzeGuestListQuality({
    guests, separatedHalls: false, mealOptionsCount: 2,
    seatCap: null, ...over,
  });

describe("guest-list quality analyzer", () => {
  it("clean list grades clean with no issues", () => {
    const r = quality([fact(), fact(), fact({ status: "CONFIRMED" })]);
    expect(r.summary.grade).toBe("clean");
    expect(r.issues).toEqual([]);
    expect(r.totals).toMatchObject({ parties: 3, people: 6 });
    expect(r.autoApply).toBe(false);
  });

  it("exact duplicates are hard; name/phone-only are soft", () => {
    const r = quality([
      fact({ nameGroup: 1, phoneGroup: 1, exactGroup: 1 }),
      fact({ nameGroup: 1, phoneGroup: 1, exactGroup: 1 }),
      fact({ nameGroup: 2 }), fact({ nameGroup: 2 }),
      fact({ phoneGroup: 3 }), fact({ phoneGroup: 3 }),
    ]);
    const byKind = Object.fromEntries(r.issues.map((i) => [i.kind, i]));
    expect(byKind.duplicate_exact).toMatchObject({
      severity: "hard", parties: 2, groups: 1, extraRows: 1,
    });
    expect(byKind.duplicate_name).toMatchObject({
      severity: "soft", parties: 2,
    });
    expect(byKind.duplicate_phone).toMatchObject({
      severity: "soft", parties: 2,
    });
    expect(r.summary.grade).toBe("needs-review");
    expect(r.summary.partiesNeedingReview).toBe(6);
    for (const issue of r.issues) {
      expect(issue.requiresHumanAction).toBe(true);
      expect(issue.autoApply).toBe(false);
    }
  });

  it("missing phone flags private rows only, not general-link", () => {
    const r = quality([
      fact({ phoneState: "missing" }),
      fact({ phoneState: "missing", source: "general" }),
      fact({ phoneState: "invalid" }),
      fact({ phoneState: "missing", status: "DECLINED" }),
    ]);
    const byKind = Object.fromEntries(r.issues.map((i) => [i.kind, i]));
    expect(byKind.missing_phone.parties).toBe(1);
    expect(byKind.invalid_phone.parties).toBe(1);
    expect(r.totals.generalLinkMissingPhoneParties).toBe(1);
  });

  it("party-size, meal, declined-seat and hall anomalies", () => {
    const r = quality([
      fact({ partySize: 0 }),
      fact({ partySize: 40 }),
      fact({ status: "CONFIRMED", mealChosen: false }),
      fact({ status: "DECLINED", bookedSeats: 2 }),
      fact({ sectionId: null }),
    ], { separatedHalls: true, seatCap: 30 });
    const kinds = r.issues.map((i) => i.kind);
    expect(kinds).toContain("party_size_invalid");
    expect(kinds).toContain("party_size_large");
    expect(kinds).toContain("party_over_seat_cap");
    expect(kinds).toContain("confirmed_without_meal");
    expect(kinds).toContain("declined_with_seats");
    expect(kinds).toContain("section_unassigned");
    // Hard issues sort before soft.
    expect(r.issues[0].severity).toBe("hard");
  });

  it("no meals configured means no meal issue (nothing forced)", () => {
    const r = quality(
      [fact({ status: "CONFIRMED", mealChosen: false })],
      { mealOptionsCount: 0 });
    expect(r.issues).toEqual([]);
  });
});

const analyticsFor = (over: {
  guests?: object[]; tables?: object[]; eventDate?: string;
} = {}) => analyzeEvent({
  asOf: "2027-03-01T12:00:00.000Z",
  eventDate: over.eventDate ?? "2027-03-12T19:00:00.000Z",
  numbersDeadline: null, separatedHalls: false, seatCap: null,
  generalLinkOpens: 0, mealOptionKeys: [],
  guests: (over.guests ?? []) as never[],
  tables: (over.tables ?? []) as never[],
});
const readiness = (over: Partial<Parameters<typeof assessReadiness>[0]> = {}) =>
  assessReadiness({
    asOf: "2027-03-01T12:00:00.000Z",
    eventDate: "2027-03-12T19:00:00.000Z",
    numbersDeadline: null, hasVenue: false, tableCount: 0,
    doorMode: "name-list", linkMode: "general", mealOptionsCount: 0,
    confirmedMissingEntryCodeParties: 0,
    analytics: analyticsFor({
      guests: [{ status: "CONFIRMED", partySize: 2, approved: true }],
    }),
    quality: quality([fact({ status: "CONFIRMED", source: "general",
      phoneState: "missing" })], { mealOptionsCount: 0 }),
    ...over,
  });

describe("ops readiness combiner", () => {
  it("confirmation-only wedding is ready, never a seating defect", () => {
    const r = readiness();
    expect(r.shape).toBe("confirmation-only");
    expect(r.verdict).toBe("ready");
    expect(r.checks.find((c) => c.kind === "seating")?.status).toBe("info");
    expect(r.checks.find((c) => c.kind === "door_credentials")?.status)
      .toBe("info");
    expect(r.autoApply).toBe(false);
  });

  it("QR door with codeless confirmed guests blocks", () => {
    const r = readiness({
      doorMode: "qr", confirmedMissingEntryCodeParties: 3,
    });
    expect(r.verdict).toBe("blocked");
    expect(r.tasks[0]).toMatchObject({
      action: "issue_missing_entry_codes_yourself",
      severity: "hard", count: 3, autoApply: false,
    });
  });

  it("past date with no arrivals blocks; quality hard issues block", () => {
    expect(readiness({ eventDate: "2027-02-01T19:00:00.000Z" }).verdict)
      .toBe("blocked");
    const dirty = quality([
      fact({ nameGroup: 1, phoneGroup: 1, exactGroup: 1 }),
      fact({ nameGroup: 1, phoneGroup: 1, exactGroup: 1 }),
    ]);
    const r = readiness({ quality: dirty });
    expect(r.verdict).toBe("blocked");
    expect(r.tasks.map((t) => t.action))
      .toContain("merge_or_remove_duplicate_rows_yourself");
  });

  it("tasks dedupe by action and order hard-first", () => {
    const r = readiness({
      doorMode: "qr", confirmedMissingEntryCodeParties: 1,
      quality: quality([fact({ phoneState: "missing" })]),
    });
    const actions = r.tasks.map((t) => t.action);
    expect(new Set(actions).size).toBe(actions.length);
    expect(r.tasks[0].severity).toBe("hard");
    for (const task of r.tasks) {
      expect(task.requiresHumanAction).toBe(true);
      expect(task.autoApply).toBe(false);
    }
  });
});

describe("catalog / brain / plan coherence for the new reads", () => {
  it("both tools are approval-free reads, never proposable writes", () => {
    for (const name of ["guests.quality", "ops.readiness"]) {
      const meta = AGENT_TOOL_CATALOG.find((t) => t.name === name)!;
      expect(meta).toMatchObject({
        risk: "read", needsApproval: false,
        proposable: false, mcpName: null,
      });
      expect(PROPOSABLE_AGENT_TOOLS.has(name)).toBe(false);
    }
    expect(AGENT_TOOL_CATALOG).toHaveLength(10);
  });

  it("brain routes EN + AR quality/readiness, not stats", () => {
    expect(planDeterministic(
      "how many duplicates in the guest list?", "e1"))
      .toMatchObject({ proposal: {
        tool: "guests.quality", needsApproval: false } });
    expect(planDeterministic("في أسماء مكررة في قائمة الضيوف؟", "e1"))
      .toMatchObject({ proposal: { tool: "guests.quality" } });
    expect(planDeterministic("are we ready? what's wrong?", "e1"))
      .toMatchObject({ proposal: {
        tool: "ops.readiness", needsApproval: false } });
    expect(planDeterministic("احنا جاهزين؟ في مشاكل؟", "e1"))
      .toMatchObject({ proposal: { tool: "ops.readiness" } });
    expect(planDeterministic("are we ready?"))
      .toEqual({ kind: "clarify", question: "which-event" });
    // Model proposals for the new reads stay reads; sends refuse.
    expect(sanitizeModelProposal({ tool: "ops.readiness" }, "e1"))
      .toMatchObject({ proposal: { needsApproval: false } });
    expect(sanitizeModelProposal({ tool: "guests.send" }, "e1"))
      .toEqual({ kind: "clarify", question: "unknown" });
  });

  it("plans and playbooks include the new reads, reviewed clean", () => {
    const r = decomposeGoal(
      "check the guest list for duplicates, are we ready?",
      "e1");
    expect(r.kind).toBe("plan");
    if (r.kind === "plan") {
      expect(r.steps.map((s) => s.tool))
        .toEqual(["guests.quality", "ops.readiness"]);
      expect(reviewPlan(r.steps)).toEqual({ ok: true, issues: [] });
    }
    for (const id of ["ops-check", "guest-list-cleanup"] as const) {
      const playbook = expandPlaybook(id, "e1");
      expect(playbook.kind).toBe("plan");
      if (playbook.kind === "plan") {
        expect(reviewPlan(playbook.steps).ok).toBe(true);
        expect(playbook.steps.every((s) => !s.needsApproval)).toBe(true);
      }
    }
  });
});
