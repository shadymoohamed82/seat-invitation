/**
 * Workflow rules — declarative and deterministic. A rule is data
 * a human wrote (trigger + AND conditions over allowlisted payload
 * fields + one action template); there is no code, no model, and
 * no clock or random in evaluation, so the same event against the
 * same rules always creates the same runs in the same order.
 */
import { SENSITIVE_CAPABILITIES } from "../agent-registry";
import {
  DOMAIN_EVENT_CATALOG, SLUG_RE, isDomainEventType, validateAction,
} from "./agent-events-catalog";
import {
  AutomationError, type AutomationCondition, type AutomationRule,
  type AutomationRuleInput, type DomainEventPayload,
} from "./agent-events-types";

const bad = (msg: string): never => {
  throw new AutomationError("RULE_INVALID", msg);
};

function validateCondition(trigger: AutomationRuleInput["trigger"], c: AutomationCondition): void {
  const spec = DOMAIN_EVENT_CATALOG[trigger][c?.field];
  if (!spec) bad(`condition field ${String(c?.field)} is not allowed for ${trigger}`);
  if (!["eq", "neq", "gt", "gte", "lt", "lte", "exists"].includes(c.op)) {
    bad(`condition op ${String(c.op)} is invalid`);
  }
  if (c.op === "exists") {
    if (c.value !== undefined) bad("exists condition takes no value");
    return;
  }
  if (spec.kind === "id") {
    if (c.op !== "eq" && c.op !== "neq") bad("id fields compare with eq/neq only");
    if (typeof c.value !== "string" || !c.value) bad("id condition needs a string value");
    return;
  }
  if (typeof c.value !== "number" || !Number.isFinite(c.value)) {
    bad("count condition needs a numeric value");
  }
}

export function validateRule(input: AutomationRuleInput): AutomationRuleInput {
  if (!input || typeof input !== "object") bad("rule is required");
  if (!SLUG_RE.test(input.id ?? "")) bad("rule id must be a slug");
  if (!input.tenantId?.trim() || input.tenantId.length > 128) bad("tenantId is required");
  if (!input.name?.trim() || input.name.length > 80) bad("name is required (max 80)");
  if (typeof input.enabled !== "boolean") bad("enabled must be explicit true/false");
  if (!isDomainEventType(input.trigger)) bad(`unknown trigger: ${String(input.trigger)}`);
  if (!Array.isArray(input.conditions) || input.conditions.length > 8) {
    bad("conditions must be an array of at most 8");
  }
  input.conditions.forEach((c) => validateCondition(input.trigger, c));
  if (!Array.isArray(input.capabilities)
    || input.capabilities.some((c) => typeof c !== "string" || !SLUG_RE.test(c))) {
    bad("capabilities must be slugs");
  }
  if (!Number.isInteger(input.priority) || input.priority < -100 || input.priority > 100) {
    bad("priority must be an integer in [-100, 100]");
  }
  if (!Number.isInteger(input.maxAttempts) || input.maxAttempts < 1 || input.maxAttempts > 5) {
    bad("maxAttempts must be an integer in [1, 5]");
  }
  if (!Number.isInteger(input.backoffBaseMs)
    || input.backoffBaseMs < 1_000 || input.backoffBaseMs > 3_600_000) {
    bad("backoffBaseMs must be an integer in [1000, 3600000]");
  }
  return {
    ...input,
    name: input.name.trim(),
    conditions: input.conditions.map((c) => ({ ...c })),
    capabilities: [...input.capabilities],
    action: validateAction(input.action),
  };
}

/** Pure AND evaluation; a missing field matches nothing but exists=false. */
export function conditionsMatch(
  conditions: AutomationCondition[], payload: DomainEventPayload,
): boolean {
  return conditions.every((c) => {
    const actual = payload[c.field];
    if (c.op === "exists") return actual !== undefined;
    if (actual === undefined) return false;
    switch (c.op) {
      case "eq": return actual === c.value;
      case "neq": return actual !== c.value;
      case "gt": return typeof actual === "number" && actual > (c.value as number);
      case "gte": return typeof actual === "number" && actual >= (c.value as number);
      case "lt": return typeof actual === "number" && actual < (c.value as number);
      case "lte": return typeof actual === "number" && actual <= (c.value as number);
    }
  });
}

/**
 * Human approval gate. Sensitive capabilities (the agent registry
 * set: send/delete/export/credential/payment/door/permission/
 * secret/bulk) force approval and cannot be classified down.
 * `propose_tool` always waits too — automation may ask, a human
 * decides, and the agent runtime then applies its own gate.
 * Internal organizer tasks and recipient-less drafts may be
 * created unattended; sending a draft stays a manual human act.
 * The human-chosen "approval" capability ("ask me first" on
 * /automation) also forces the gate for any action kind.
 */
export function ruleRequiresApproval(rule: AutomationRuleInput): boolean {
  if (rule.action.kind === "propose_tool") return true;
  // A webhook is a send: every delivery waits for a human to
  // approve that exact body, whatever capabilities were declared.
  if (rule.action.kind === "webhook_delivery") return true;
  return rule.capabilities.some(
    (c) => c === "approval" || SENSITIVE_CAPABILITIES.has(c));
}

/** Deterministic exponential backoff, capped at one hour. No jitter. */
export function backoffMs(baseMs: number, attempt: number): number {
  return Math.min(3_600_000, baseMs * 2 ** Math.max(0, attempt - 1));
}

/** Evaluation order: priority, then rule id. Never insertion order. */
export function sortRules(rules: AutomationRule[]): AutomationRule[] {
  return [...rules].sort(
    (a, b) => a.priority - b.priority || a.id.localeCompare(b.id),
  );
}
