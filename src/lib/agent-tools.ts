/**
 * Agent tools — read-only / low-risk wrappers over
 * existing domain functions. Registration alone exposes nothing:
 * the AGENT_TOOLS flag is off by default, the only routes into
 * the runtime are the proposer + owner approval surfaces (404 while off),
 * and every call still passes flag -> tenant ->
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
 * or any guest PII (seating.analyze returns ids + counts only,
 * events.analyze counts only), exports, sending, door/check-in, credentials,
 * permissions, deletion, bulk anything. Each needs its own risk
 * review and, for sensitive capabilities, the approval UI first.
 *
 * Server-only. eventStats/updateEventSettings come through the
 * retained src/lib/events.ts shim: shared code may not import a
 * feature index (feature-boundary rule), and the shim exists for
 * exactly the callers that cannot.
 */
import { eventStats, getEvent, updateEventSettings } from "./events";
import { listGuests } from "./guests";
import { listKeepApart } from "./keep-apart";
import { listSeatingRules } from "./seating-rules";
import { listTablesWithSeats } from "./venues";
import { analyzeSeating } from "./shared/seating-intelligence";
import {
  analyzeEvent, type EventAnalytics,
} from "./shared/analytics-intelligence";
import { getEventOwnerAccountId, listOwnedEvents } from "./host-accounts";
import { AgentToolRegistry } from "./agent-registry";
import { AgentError, type AgentTenantContext } from "./agent-types";
import { registerProposalAgentTools } from "./agent-proposal-tools";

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

/**
 * The events.analyze computation, shared by the agent tool and
 * the owner-session HTTP read (src/lib/agent-analytics.ts) so
 * ownership re-check and counts-only minimisation exist exactly
 * once. Foreign and missing events throw identically.
 */
export async function analyzeOwnedEvent(
  accountId: string, eventId: string,
): Promise<EventAnalytics & { eventId: string }> {
  await mustOwnEvent(
    { tenantId: accountId, eventId: null, actorId: accountId, actorKind: "human" },
    eventId,
  );
  const [event, guests, tables] = await Promise.all([
    getEvent(eventId),
    listGuests(eventId),
    listTablesWithSeats(eventId),
  ]);
  if (!event) throw new AgentError("TENANT_MISMATCH", "event not found");
  // Minimisation at the mapping: names/phones/codes/tokens/
  // notes/answers never enter the analysis shape. Host-typed
  // meal labels become opaque "Meal N" keys in organizer
  // order; a stored choice outside the options is "Meal
  // other", so its label cannot ride out either.
  const mealKeyOf = (meal: string | null): string | null => {
    if (!meal) return null;
    const index = event.mealOptions.indexOf(meal);
    return index >= 0 ? `Meal ${index + 1}` : "Meal other";
  };
  const analysis = analyzeEvent({
    asOf: new Date().toISOString(),
    eventDate: event.date,
    numbersDeadline: event.numbersDeadline,
    separatedHalls: event.hallSections != null,
    seatCap: event.seatCap,
    generalLinkOpens: event.generalLinkOpens,
    mealOptionKeys: event.mealOptions.map((_, i) => `Meal ${i + 1}`),
    guests: guests.map((g) => ({
      status: g.status, partySize: g.partySize,
      approved: g.approved, mealKey: mealKeyOf(g.meal),
      sectionId: g.sectionId, source: g.source,
      bookedSeats: g.seats.length,
      inviteSent: g.inviteSentAt != null,
      linkOpened: g.linkOpenedAt != null,
      reminderCount: g.reminderCount,
    })),
    tables: tables.map((t) => ({
      sectionId: t.sectionId,
      seatStatuses: t.seats.map((seat) => seat.status),
    })),
  });
  return { eventId, ...analysis };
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

  registry.register({
    name: "seating.analyze",
    description:
      "Deterministic seating analysis for one owned event: " +
      "keep-apart and rule breaches, group fragmentation, " +
      "unassigned confirmed guests vs free seats per hall, " +
      "capacity shortfall, wrong-hall seats, stranded single " +
      "seats — each with an explainable, human-applied " +
      "suggestion. Read-only: it never moves a guest. Counts, " +
      "table labels and guest ids only — no names, phones or codes.",
    risk: "read",
    capabilities: [],
    validate: (input: unknown) => {
      const obj = exactKeys(input, ["eventId"]);
      if (typeof obj === "string") return obj;
      return validId(obj.eventId) ? null : "eventId is required";
    },
    handler: async (ctx: AgentTenantContext, input: { eventId: string }) => {
      await mustOwnEvent(ctx, input.eventId);
      const [event, guests, tables, keepApart, rules] = await Promise.all([
        getEvent(input.eventId),
        listGuests(input.eventId),
        listTablesWithSeats(input.eventId),
        listKeepApart(input.eventId),
        listSeatingRules(input.eventId),
      ]);
      // Minimisation at the mapping: names/phones/codes/tokens
      // never enter the analysis shape, so they cannot ride out
      // in a message. Host-typed group labels become opaque
      // "Group N" keys (sorted, deterministic) — fragmentation is
      // still detected, the label itself stays with the host.
      const groupKeys = [...new Set(guests
        .map((g) => g.group?.trim()).filter(Boolean) as string[])].sort();
      const analysis = analyzeSeating({
        separatedHalls: event?.hallSections != null,
        guests: guests.map((g) => ({
          id: g.id, partySize: g.partySize, status: g.status,
          sectionId: g.sectionId,
          group: g.group?.trim()
            ? `Group ${groupKeys.indexOf(g.group.trim()) + 1}` : null,
        })),
        tables: tables.map((t) => ({
          id: t.id, label: t.label, sectionId: t.sectionId,
          seats: t.seats.map((seat) => ({
            id: seat.id, status: seat.status,
            bookedByGuestId: seat.bookedByGuestId,
          })),
        })),
        keepApart: keepApart.map((r) => ({
          guestAId: r.guestAId, guestBId: r.guestBId,
        })),
        rules: rules.map((r) => ({
          kind: r.kind, guestAId: r.guestAId, guestBId: r.guestBId,
        })),
      });
      return { eventId: input.eventId, ...analysis };
    },
  });

  registry.register({
    name: "events.analyze",
    description:
      "Deterministic analytics for one owned event: invitation " +
      "funnel, response and arrival rates, capacity use and " +
      "projection, meal-choice coverage, seating utilization, " +
      "plus explainable risks with human-applied suggestions. " +
      "Read-only: it never sends, approves or changes anything. " +
      "Counts and percentages only — no guest names, phones, " +
      "codes or host-typed meal labels.",
    risk: "read",
    capabilities: [],
    validate: (input: unknown) => {
      const obj = exactKeys(input, ["eventId"]);
      if (typeof obj === "string") return obj;
      return validId(obj.eventId) ? null : "eventId is required";
    },
    handler: async (ctx: AgentTenantContext, input: { eventId: string }) =>
      analyzeOwnedEvent(ctx.tenantId, input.eventId),
  });

  registerProposalAgentTools(registry, { mustOwnEvent });
  return registry;
}

/** A registry holding exactly the catalog tools, nothing else. */
export function createDefaultAgentRegistry(): AgentToolRegistry {
  return registerDefaultAgentTools(new AgentToolRegistry());
}
