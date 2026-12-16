/**
 * First real agent tools — read-only / low-risk wrappers over
 * existing domain functions. Registration alone exposes nothing:
 * the AGENT_TOOLS flag is off by default, no route calls the
 * runtime yet, and every call still passes flag -> tenant ->
 * validate -> idempotency -> approval -> handler -> audit.
 *
 * Tenant = the owning account id. Every handler re-checks event
 * ownership against the tenant before touching the domain
 * function, and a foreign or missing event reads identically as
 * "event not found" — existence never leaks across tenants.
 * Approval authorizes asking the domain function; its rules
 * (validation, lifecycle, audit) remain final.
 *
 * Deliberately NOT registered (named, not forgotten): guest lists
 * or any guest PII, exports, sending, door/check-in, credentials,
 * permissions, deletion, bulk anything. Each needs its own risk
 * review and, for sensitive capabilities, the approval UI first.
 *
 * Server-only. eventStats/updateEventSettings come through the
 * retained src/lib/events.ts shim: shared code may not import a
 * feature index (feature-boundary rule), and the shim exists for
 * exactly the callers that cannot.
 */
import { eventStats, updateEventSettings } from "./events";
import { getEventOwnerAccountId, listOwnedEvents } from "./host-accounts";
import { AgentToolRegistry } from "./agent-registry";
import { AgentError, type AgentTenantContext } from "./agent-types";

const MAX_ID = 128;
const MAX_NAME = 120;

function plainObject(input: unknown): Record<string, unknown> | null {
  return input !== null && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown>
    : null;
}

/** Strict shape: exactly these keys, no mass assignment by agent. */
function exactKeys(
  input: unknown, keys: readonly string[],
): Record<string, unknown> | string {
  const obj = plainObject(input);
  if (!obj) return "input must be an object";
  const extra = Object.keys(obj).filter((k) => !keys.includes(k));
  if (extra.length > 0) return `unexpected field: ${extra[0]}`;
  const missing = keys.filter((k) => !(k in obj));
  if (missing.length > 0) return `missing field: ${missing[0]}`;
  return obj;
}

function validId(value: unknown): value is string {
  return typeof value === "string"
    && value.trim().length > 0 && value.length <= MAX_ID;
}

/** Ownership gate shared by the event-bound tools. */
async function mustOwnEvent(
  ctx: AgentTenantContext, eventId: string,
): Promise<void> {
  const owner = await getEventOwnerAccountId(eventId);
  if (owner === null || owner !== ctx.tenantId) {
    throw new AgentError("TENANT_MISMATCH", "event not found");
  }
}

export function registerDefaultAgentTools(
  registry: AgentToolRegistry,
): AgentToolRegistry {
  registry.register({
    name: "events.list",
    description:
      "List the events this account owns (id, name, date). " +
      "Never the demo, never anyone else's events.",
    risk: "read",
    capabilities: [],
    validate: (input: unknown) => {
      const obj = exactKeys(input, []);
      return typeof obj === "string" ? obj : null;
    },
    handler: async (ctx: AgentTenantContext) => ({
      events: await listOwnedEvents(ctx.tenantId),
    }),
  });

  registry.register({
    name: "events.stats",
    description:
      "Attendance counts for one owned event: invited, confirmed, " +
      "declined, pending, arrived, meals, pending approvals. " +
      "Counts only — no guest names or contact details.",
    risk: "read",
    capabilities: [],
    validate: (input: unknown) => {
      const obj = exactKeys(input, ["eventId"]);
      if (typeof obj === "string") return obj;
      return validId(obj.eventId) ? null : "eventId is required";
    },
    handler: async (ctx: AgentTenantContext, input: { eventId: string }) => {
      await mustOwnEvent(ctx, input.eventId);
      const stats = await eventStats(input.eventId);
      // Shortfalls name guests; an agent gets the counts, not the
      // people. The host dashboard keeps the named view.
      const { shortfalls, ...counts } = stats;
      return {
        eventId: input.eventId,
        ...counts,
        shortfallGuests: shortfalls.length,
        shortfallSeats: shortfalls.reduce((sum, s) => sum + s.missing, 0),
      };
    },
  });

  registry.register({
    name: "events.rename",
    description:
      "Rename one owned event. A write: a human must approve the " +
      "exact new name before anything changes.",
    risk: "write",
    capabilities: [],
    // No autoApproveWrite: writes wait for a human by default.
    validate: (input: unknown) => {
      const obj = exactKeys(input, ["eventId", "name"]);
      if (typeof obj === "string") return obj;
      if (!validId(obj.eventId)) return "eventId is required";
      if (typeof obj.name !== "string") return "name is required";
      const name = obj.name.trim();
      if (name.length === 0 || name.length > MAX_NAME) {
        return `name must be 1-${MAX_NAME} characters`;
      }
      // Control characters have no place in an event name and
      // would ride into invitations, audit and exports.
      if (/[\u0000-\u001f\u007f]/.test(name)) {
        return "name must not contain control characters";
      }
      return null;
    },
    handler: async (
      ctx: AgentTenantContext, input: { eventId: string; name: string },
    ) => {
      await mustOwnEvent(ctx, input.eventId);
      const updated = await updateEventSettings(input.eventId, {
        name: input.name.trim(),
      });
      return { eventId: updated.id, name: updated.name };
    },
  });

  return registry;
}

/** A registry holding exactly the first real tools, nothing else. */
export function createDefaultAgentRegistry(): AgentToolRegistry {
  return registerDefaultAgentTools(new AgentToolRegistry());
}
