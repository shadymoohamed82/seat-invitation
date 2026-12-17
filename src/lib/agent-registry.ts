/**
 * Agent tools registry — deny by default. Only the exact string
 * "on" engages AGENT_TOOLS (the team-mode precedent): unset, typo,
 * or wrong case = off, so a mis-set environment fails toward
 * today's product and no route may call the runtime while off.
 */
import { AgentError, type AgentRisk, type AgentToolDefinition } from "./agent-types";

export interface AgentActivation { ready: boolean; blockers: string[] }

/** Activation conditions, checked in code not memory. The flag
 *  alone never suffices: ack + daily budget cap + model gate.
 *  Every entry point (routes, proposer, approvals, analytics,
 *  runtime) goes through agentToolsEnabled, so there is no
 *  half-on state where AGENT_TOOLS=on exposes a surface before
 *  activation is complete (market round, 2026-12-17). */
export function agentActivation(
  env: Record<string, string | undefined> = process.env,
): AgentActivation {
  const blockers: string[] = [];
  if (env.AGENT_TOOLS !== "on") blockers.push("AGENT_TOOLS is not on");
  if (env.AGENT_ACTIVATION_ACK !== "approvals-budget-audit-reviewed") {
    blockers.push("activation acknowledgement missing");
  }
  const cap = Number(env.AGENT_DAILY_BUDGET_USD ?? "");
  if (!Number.isFinite(cap) || cap <= 0 || cap > 5) {
    blockers.push("AGENT_DAILY_BUDGET_USD must be >0 and <=5");
  }
  if (env.AGENT_MODEL === "on" && !env.GEMINI_API_KEY?.trim()) {
    blockers.push("AGENT_MODEL on without GEMINI_API_KEY");
  }
  return { ready: blockers.length === 0, blockers };
}

export function agentToolsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return agentActivation(env).ready;
}

/**
 * Capabilities that are sensitive by nature. A tool declaring one
 * cannot register as read/write: classification cannot be talked
 * down. Sending is here because no automatic sending, ever.
 */
export const SENSITIVE_CAPABILITIES: ReadonlySet<string> = new Set([
  "send", "delete", "export", "credential", "payment", "door",
  "permission", "secret", "bulk",
]);

const NAME_RE = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/;

export function effectiveRisk(tool: AgentToolDefinition): AgentRisk {
  if (tool.capabilities.some((c) => SENSITIVE_CAPABILITIES.has(c))) {
    return "sensitive";
  }
  return tool.risk;
}

/** Sensitive always needs a human; write unless explicitly opted out. */
export function requiresApproval(tool: AgentToolDefinition): boolean {
  const risk = effectiveRisk(tool);
  if (risk === "sensitive") return true;
  if (risk === "write") return tool.autoApproveWrite !== true;
  return false;
}

export class AgentToolRegistry {
  private tools = new Map<string, AgentToolDefinition>();

  register<I, O>(tool: AgentToolDefinition<I, O>): this {
    if (!NAME_RE.test(tool.name) || !tool.description.trim()) {
      throw new AgentError("TOOL_INVALID", `invalid tool name/description: ${tool.name}`);
    }
    if (typeof tool.validate !== "function" || typeof tool.handler !== "function") {
      throw new AgentError("TOOL_INVALID", `tool ${tool.name} needs validate + handler`);
    }
    if (this.tools.has(tool.name)) {
      throw new AgentError("TOOL_DUPLICATE", `tool already registered: ${tool.name}`);
    }
    // Store the effective risk so no later reader sees a downgrade.
    this.tools.set(tool.name, {
      ...(tool as AgentToolDefinition),
      risk: effectiveRisk(tool as AgentToolDefinition),
    });
    return this;
  }

  get(name: string): AgentToolDefinition | undefined {
    return this.tools.get(name);
  }

  /** Names + risk only — safe to show an agent or a settings page. */
  list(): { name: string; description: string; risk: AgentRisk }[] {
    return [...this.tools.values()]
      .map((t) => ({ name: t.name, description: t.description, risk: t.risk }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
