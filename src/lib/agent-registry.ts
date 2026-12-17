/**
 * Agent tools registry — deterministic core ON by default
 * (activation round, 2026-12-17): unset or exact "on" engages
 * AGENT_TOOLS; explicit off/0/false is the rollback; a typo'd
 * value reads off and is named ignored by the flag registry.
 * Why safe as a default: account-owner-only surfaces, tenant =
 * session account, writes/sensitive always human-approved,
 * proposer never executes, no sending, audit hashes only, and
 * task rows joined account erasure. The model path is NOT part
 * of this default — AGENT_MODEL stays off (no wired model call,
 * budget cap not yet spend-enforced) and turning it on still
 * requires the activation ack + provider key below.
 */
import { AgentError, type AgentRisk, type AgentToolDefinition } from "./agent-types";

export interface AgentActivation { ready: boolean; blockers: string[] }

/** Activation conditions, checked in code not memory. The
 *  deterministic core needs no ack (its approvals/budget/audit
 *  substance is in code and tests; an env attestation for it
 *  would be theatre) and carries a safe default budget cap.
 *  The ack is re-scoped to where it means something: enabling
 *  the MODEL path (spend + provider data terms). Every entry
 *  point (routes, proposer, approvals, analytics, runtime) goes
 *  through agentToolsEnabled, so there is no half-on state. */
export function agentActivation(
  env: Record<string, string | undefined> = process.env,
): AgentActivation {
  const blockers: string[] = [];
  const tools = env.AGENT_TOOLS;
  if (tools !== undefined && tools !== "on") {
    blockers.push(
      ["off", "0", "false"].includes(tools)
        ? "AGENT_TOOLS is off"
        : "AGENT_TOOLS value ignored (exact on/off only)",
    );
  }
  // Safe default cap; an explicitly set cap must still be sane.
  const cap = env.AGENT_DAILY_BUDGET_USD === undefined
    ? 1
    : Number(env.AGENT_DAILY_BUDGET_USD);
  if (!Number.isFinite(cap) || cap <= 0 || cap > 5) {
    blockers.push("AGENT_DAILY_BUDGET_USD must be >0 and <=5");
  }
  if (env.AGENT_MODEL === "on") {
    if (env.AGENT_ACTIVATION_ACK !== "approvals-budget-audit-reviewed") {
      blockers.push("activation acknowledgement missing (AGENT_MODEL)");
    }
    if (!env.GEMINI_API_KEY?.trim()) {
      blockers.push("AGENT_MODEL on without GEMINI_API_KEY");
    }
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
