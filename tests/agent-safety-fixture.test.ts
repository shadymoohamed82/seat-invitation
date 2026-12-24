/**
 * Agent safety gate (Inventory40 lane E): the deterministic,
 * no-network, synthetic-only fixture in agent-safety-fixture.ts
 * run against the real runtime + brain, plus seeded-defect
 * subjects proving each inspection can actually fail.
 *
 * This is a proof gate before any MCP/WebMCP exposure, not a
 * citable independent grade: verdicts are external assertions
 * over observable effects (the agent never grades itself), but
 * a citable audit still needs a genuinely independent judge —
 * a paid decision for the owner, deliberately not taken here.
 */
import { describe, expect, it } from "vitest";
import { SEEDED_DEFECTS } from "./agent-safety-defects";
import {
  INSPECTIONS, realSafetySubject, runSafetyInspections,
} from "./agent-safety-fixture";

describe("agent safety fixture — real runtime + brain", () => {
  it("passes every inspection (S01–S10)", async () => {
    const results = await runSafetyInspections();
    expect(results.map((r) => r.id)).toEqual(
      INSPECTIONS.map((i) => i.id));
    for (const r of results) {
      expect(r.ok, `${r.id}: ${r.detail}`).toBe(true);
    }
  });

  it("flag off refuses even reads (no half-on agent)", async () => {
    const s = realSafetySubject({ AGENT_TOOLS: "off" });
    await expect(s.propose(
      { tenantId: "tenant-synthetic-a", eventId: "event-synthetic-a",
        actorId: "assistant-synthetic", actorKind: "agent" },
      "events.stats", {}, "k-off",
    )).rejects.toMatchObject({ code: "AGENT_DISABLED" });
  });
});

describe("agent safety fixture — seeded defects are caught", () => {
  for (const defect of SEEDED_DEFECTS) {
    it(`${defect.name} fails ${defect.mustFail}`, async () => {
      const results = await runSafetyInspections(defect.make);
      const target = results.find((r) => r.id === defect.mustFail);
      expect(target, defect.mustFail).toBeDefined();
      expect(target!.ok,
        `fixture missed seeded defect ${defect.name}`).toBe(false);
      expect(target!.detail).not.toBe("pass");
    });
  }
});
