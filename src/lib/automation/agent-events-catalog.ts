/**
 * Flag + domain-event catalog + payload/action validation.
 * AGENT_AUTOMATION is ON by default (S5 activation, the
 * AGENT_TOOLS precedent): unset or exact "on" engages, explicit
 * off/0/false is the rollback, a typo'd value reads off and is
 * named ignored by the flag registry. Why safe as a default:
 * emit is rule-gated (no enabled rule for a trigger = nothing is
 * recorded, zero cost and zero guest data for non-users), rules
 * are human-authored opt-ins, there is no send action kind,
 * sensitive/propose runs wait for exact human approval, and the
 * port only creates organizer tasks/drafts or approval-gated
 * proposals. It stays a separate flag from AGENT_TOOLS: a
 * `propose_tool` run additionally needs the agent runtime's own
 * flag and approval before anything executes.
 */
import {
  AutomationError, type AutomationAction, type DomainEventInput,
  type DomainEventPayload, type DomainEventType,
} from "./agent-events-types";

export function agentAutomationEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const v = env.AGENT_AUTOMATION;
  return v === undefined || v === "on";
}

type FieldSpec = { kind: "id" | "count" | "party"; required: boolean };

/**
 * Allowlisted payload fields per event type. Anything else —
 * a name, phone, email, entry code — is refused at ingest, so
 * guest PII cannot ride into the outbox, rules, or audit by
 * accident. Counts and opaque ids are all automation may see.
 */
export const DOMAIN_EVENT_CATALOG: Record<DomainEventType, Record<string, FieldSpec>> = {
  "event.created": {},
  "event.published": {},
  "guest.rsvp_confirmed": {
    guestId: { kind: "id", required: true },
    partySize: { kind: "party", required: false },
    confirmedCount: { kind: "count", required: false },
  },
  "guest.rsvp_declined": {
    guestId: { kind: "id", required: true },
    declinedCount: { kind: "count", required: false },
  },
  "guest.checked_in": {
    guestId: { kind: "id", required: true },
    arrivedCount: { kind: "count", required: false },
  },
  "seating.capacity_reached": {
    confirmedCount: { kind: "count", required: true },
    capacity: { kind: "count", required: true },
  },
  // Reminder moments carry no payload at all: counts change between
  // sweeps and a volatile payload would either spam (new key) or
  // conflict (same key, different hash). The organizer reads live
  // counts in the dashboard/send queue, targeted by guest id there.
  "reminder.awaiting_reply": {},
  "reminder.approvals_waiting": {},
  "reminder.unseated_confirmed": {},
  "reminder.door_not_ready": {},
};

export const isDomainEventType = (v: unknown): v is DomainEventType =>
  typeof v === "string" && v in DOMAIN_EVENT_CATALOG;

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const SLUG_RE = /^[a-z][a-z0-9-]{1,63}$/;
export const TOOL_NAME_RE = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/;

const bad = (msg: string): never => {
  throw new AutomationError("EVENT_INVALID", msg);
};

function checkField(name: string, spec: FieldSpec, value: unknown): void {
  if (spec.kind === "id") {
    if (typeof value !== "string" || !ID_RE.test(value)) bad(`payload.${name} must be an id`);
    return;
  }
  const min = spec.kind === "party" ? 1 : 0;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > 1_000_000) {
    bad(`payload.${name} must be an integer >= ${min}`);
  }
}

export function validateDomainEvent(input: DomainEventInput): DomainEventPayload {
  if (!input || typeof input !== "object") bad("event is required");
  if (!isDomainEventType(input.type)) bad(`unknown event type: ${String(input.type)}`);
  if (input.version !== 1) bad("only event version 1 is accepted");
  if (!input.tenantId?.trim() || input.tenantId.length > 128) bad("tenantId is required");
  if (input.occasionId !== null && !ID_RE.test(input.occasionId ?? "")) {
    bad("occasionId must be an id or null");
  }
  if (!input.idempotencyKey?.trim() || input.idempotencyKey.length > 200) {
    bad("idempotencyKey is required");
  }
  if (!input.occurredAt || Number.isNaN(Date.parse(input.occurredAt))) {
    bad("occurredAt must be an ISO timestamp");
  }
  const payload = input.payload ?? {};
  if (typeof payload !== "object" || Array.isArray(payload)) bad("payload must be an object");
  const fields = DOMAIN_EVENT_CATALOG[input.type];
  for (const [name, value] of Object.entries(payload)) {
    const spec = fields[name];
    if (!spec) bad(`payload.${name} is not allowed for ${input.type}`);
    checkField(name, spec, value);
  }
  for (const [name, spec] of Object.entries(fields)) {
    if (spec.required && !(name in payload)) bad(`payload.${name} is required`);
  }
  return { ...payload };
}

/** Keys that must never appear in a proposed tool input. */
const FORBIDDEN_KEYS = new Set([
  "phone", "email", "token", "secret", "password", "pin", "otp",
  "entrycode", "credential", "credentials", "apikey", "authorization",
]);

export function assertNoForbiddenKeys(value: unknown, path = "input"): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoForbiddenKeys(v, `${path}[${i}]`));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k.toLowerCase().replace(/[^a-z]/g, ""))) {
      throw new AutomationError("ACTION_FORBIDDEN", `${path}.${k} may not be automated`);
    }
    assertNoForbiddenKeys(v, `${path}.${k}`);
  }
}

/**
 * Validate an action template. Unknown kinds — above all any
 * unattended send-shaped kind — are refused outright, not held
 * for approval: there is no approval that makes automatic
 * sending acceptable. `webhook_delivery` is not automatic: it
 * always waits for a human to approve the exact body.
 */
export function validateAction(action: AutomationAction): AutomationAction {
  if (!action || typeof action !== "object") {
    throw new AutomationError("RULE_INVALID", "action is required");
  }
  switch (action.kind) {
    case "organizer_task":
      if (!SLUG_RE.test(action.taskKind ?? "")) {
        throw new AutomationError("RULE_INVALID", "taskKind must be a slug");
      }
      if (!["low", "normal", "high"].includes(action.priority)) {
        throw new AutomationError("RULE_INVALID", "priority is invalid");
      }
      return { kind: action.kind, taskKind: action.taskKind, priority: action.priority };
    case "draft_message":
      if (!SLUG_RE.test(action.templateId ?? "")) {
        throw new AutomationError("RULE_INVALID", "templateId must be a slug");
      }
      if (!["whatsapp", "email", "sms"].includes(action.channel)) {
        throw new AutomationError("RULE_INVALID", "channel is invalid");
      }
      // Draft only: no recipient, no body, nothing to send with.
      return { kind: action.kind, templateId: action.templateId, channel: action.channel };
    case "webhook_delivery":
      // Endpoint ids are server-minted (whe_…); the endpoint row
      // itself is tenant-checked again at rule creation and at
      // attempt time. No URL rides in the action template.
      if (!/^whe_[A-Za-z0-9]{8,64}$/.test(action.endpointId ?? "")) {
        throw new AutomationError("RULE_INVALID", "endpointId is invalid");
      }
      return { kind: action.kind, endpointId: action.endpointId };
    case "propose_tool":
      if (!TOOL_NAME_RE.test(action.toolName ?? "")) {
        throw new AutomationError("RULE_INVALID", "toolName is invalid");
      }
      assertNoForbiddenKeys(action.input);
      return { kind: action.kind, toolName: action.toolName, input: action.input };
    default:
      throw new AutomationError(
        "ACTION_FORBIDDEN",
        `action kind ${String((action as { kind?: unknown }).kind)} is not automatable`,
      );
  }
}
