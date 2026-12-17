import { agentToolsEnabled } from "@/lib/agent-registry";
import { describe, expect, it } from "vitest";
import {
  agentActivation, estimateCostUsd, planDeterministic,
  sanitizeModelProposal,
} from "@/lib/agent-brain";

describe("own agent brain", () => {
  it("deterministic EN/AR intents, zero model cost", () => {
    expect(planDeterministic("how many confirmed?", "e1"))
      .toMatchObject({ kind: "proposal", proposal: { tool: "events.stats" } });
    expect(planDeterministic("حلل التوزيع والكراسي", "e1"))
      .toMatchObject({ proposal: { tool: "seating.analyze" } });
    expect(planDeterministic("my events"))
      .toMatchObject({ proposal: { tool: "events.list" } });
  });
  it("rename needs event + name, always approval", () => {
    expect(planDeterministic("rename it")).toEqual(
      { kind: "clarify", question: "which-event" });
    expect(planDeterministic("rename", "e1", "New"))
      .toMatchObject({ proposal: { needsApproval: true } });
  });
  it("model output sanitized to allowlist", () => {
    expect(sanitizeModelProposal({ tool: "guests.export" }, "e1"))
      .toEqual({ kind: "clarify", question: "unknown" });
    expect(sanitizeModelProposal({ tool: "events.stats", eventId: "x" }, "e1"))
      .toMatchObject({ proposal: { input: { eventId: "e1" } } });
  });
  it("cost estimate cheapest table", () => {
    expect(estimateCostUsd("gemini-2.5-flash-lite", 1e6, 1e6)).toBeCloseTo(0.5);
    expect(estimateCostUsd("unknown", 1, 1)).toBeNull();
  });
  it("deterministic core default-on; ack gates only the model path", () => {
    expect(agentActivation({}).ready).toBe(true);
    expect(agentActivation({ AGENT_TOOLS: "off" }).ready).toBe(false);
    expect(agentActivation({ AGENT_MODEL: "on" }).ready).toBe(false);
    expect(agentActivation({
      AGENT_TOOLS: "on",
      AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed",
      AGENT_DAILY_BUDGET_USD: "1",
    }).ready).toBe(true);
    expect(agentActivation({
      AGENT_TOOLS: "on",
      AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed",
      AGENT_DAILY_BUDGET_USD: "99",
    }).ready).toBe(false);
  });
  it("AGENT_TOOLS on (or unset) enables the deterministic core", () => {
    expect(agentToolsEnabled({ AGENT_TOOLS: "on" })).toBe(true);
    expect(agentToolsEnabled({})).toBe(true);
    expect(agentToolsEnabled({ AGENT_TOOLS: "ON" })).toBe(false);
    expect(agentToolsEnabled({
      AGENT_TOOLS: "on",
      AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed",
      AGENT_DAILY_BUDGET_USD: "1",
    })).toBe(true);
  });
});
