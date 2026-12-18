/**
 * Agent tools — read-only / low-risk wrappers over
 * existing domain functions. Registration alone exposes nothing:
 * the AGENT_TOOLS deterministic core is on by default, the only routes into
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
import { normalizeSearchText } from "./shared/guest-filter";
import {
  analyzeEvent, type EventAnalytics,
} from "./shared/analytics-intelligence";
import { getEventOwnerAccountId, listOwnedEvents } from "./host-accounts";
import { AgentToolRegistry } from "./agent-registry";
import { AgentError, type AgentTenantContext } from "./agent-types";
import { registerProposalAgentTools } from "./agent-proposal-tools";
import {
  analyzeGuestListQuality, type GuestQualityFact,
  type GuestQualityReport,
} from "./agent-guest-quality";
import {
  assessReadiness, type ReadinessReport,
} from "./agent-readiness";
import type { Event, GuestView, TableWithSeats } from "./types";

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
  return { eventId, ...analyzeEventSnapshot(event, guests, tables) };
}

/**
 * The counts-only analytics mapping, once. Minimisation at the
 * mapping: names/phones/codes/tokens/notes/answers never enter
 * the analysis shape. Host-typed meal labels become opaque
 * "Meal N" keys in organizer order; a stored choice outside
 * the options is "Meal other", so its label cannot ride out.
 */
function analyzeEventSnapshot(
  event: Event, guests: GuestView[], tables: TableWithSeats[],
): EventAnalytics {
  const mealKeyOf = (meal: string | null): string | null => {
    if (!meal) return null;
    const index = event.mealOptions.indexOf(meal);
    return index >= 0 ? `Meal ${index + 1}` : "Meal other";
  };
  return analyzeEvent({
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
}

/**
 * Guest-list quality mapping. Names/phones are normalized and
 * compared HERE, in server scope, and only opaque duplicate-
 * group ids cross into the analyzer — the PII itself never
 * enters a result, log or prompt. A group id exists solely
 * when 2+ rows collide, so even the grouping of unique guests
 * is not revealed.
 */
function normalizeName(name: string): string {
  // The ONE folding (guest-filter): ة/ه and ي/ى variants are the
  // same name for duplicate detection, exactly as search sees them.
  return normalizeSearchText(name);
}

function phoneDigits(phone: string | null): string {
  return (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
}

/** Comparison key: last 9 digits, so +20 / 0 prefixes still match. */
function phoneKey(phone: string | null): string | null {
  const digits = phoneDigits(phone);
  return digits.length >= 7 ? digits.slice(-9) : null;
}

function groupIds(keys: (string | null)[]): (number | null)[] {
  const counts = new Map<string, number>();
  for (const key of keys) {
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ids = new Map<string, number>();
  return keys.map((key) => {
    if (!key || (counts.get(key) ?? 0) < 2) return null;
    if (!ids.has(key)) ids.set(key, ids.size + 1);
    return ids.get(key)!;
  });
}

function guestQualityReport(
  event: Event, guests: GuestView[],
): GuestQualityReport {
  const names = guests.map((g) => normalizeName(g.name) || null);
  const phones = guests.map((g) => phoneKey(g.phone));
  const exact = guests.map((g, i) =>
    names[i] && phones[i] ? `${names[i]}\u0000${phones[i]}` : null);
  const nameGroups = groupIds(names);
  const phoneGroups = groupIds(phones);
  const exactGroups = groupIds(exact);
  const facts: GuestQualityFact[] = guests.map((g, i) => {
    const digits = phoneDigits(g.phone);
    return {
      status: g.status, partySize: g.partySize,
      approved: g.approved, sectionId: g.sectionId, source: g.source,
      nameBlank: names[i] === null,
      nameGroup: nameGroups[i], phoneGroup: phoneGroups[i],
      exactGroup: exactGroups[i],
      phoneState: !g.phone?.trim() ? "missing"
        : digits.length < 7 || digits.length > 15 ? "invalid" : "ok",
      mealChosen: g.meal != null && g.meal.trim() !== "",
      bookedSeats: g.seats.length,
    };
  });
  return analyzeGuestListQuality({
    guests: facts,
    separatedHalls: event.hallSections != null,
    mealOptionsCount: event.mealOptions.length,
    seatCap: event.seatCap,
  });
}

async function loadOwnedEventData(
  ctx: AgentTenantContext, eventId: string,
): Promise<{ event: Event; guests: GuestView[]; tables: TableWithSeats[] }> {
  await mustOwnEvent(ctx, eventId);
  const [event, guests, tables] = await Promise.all([
    getEvent(eventId), listGuests(eventId), listTablesWithSeats(eventId),
  ]);
  if (!event) throw new AgentError("TENANT_MISMATCH", "event not found");
  return { event, guests, tables };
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

  registry.register({
    name: "guests.quality",
    description:
      "Deterministic guest-list data-quality check for one owned " +
      "event: exact/name/phone duplicates, missing or invalid " +
      "phones, blank names, party-size anomalies, confirmed " +
      "without a meal, declined parties still holding seats, " +
      "unassigned halls. Read-only: it never merges, edits or " +
      "sends. Counts only — no names, phones or codes; the " +
      "named rows stay on the host dashboard.",
    risk: "read",
    capabilities: [],
    validate: (input: unknown) => {
      const obj = exactKeys(input, ["eventId"]);
      if (typeof obj === "string") return obj;
      return validId(obj.eventId) ? null : "eventId is required";
    },
    handler: async (ctx: AgentTenantContext, input: { eventId: string }) => {
      const { event, guests } = await loadOwnedEventData(ctx, input.eventId);
      return { eventId: input.eventId, ...guestQualityReport(event, guests) };
    },
  });

  registry.register({
    name: "ops.readiness",
    description:
      "Deterministic ops-readiness verdict for one owned event: " +
      "composes analytics risks, guest-list quality and event " +
      "configuration (date, capacity, responses, approvals, " +
      "meals, seating, door credentials) into ready / attention " +
      "/ blocked with one ordered human task list. A " +
      "confirmation-only shape is valid, never a defect. " +
      "Read-only: it never sends, approves or changes anything. " +
      "Counts only — no guest names, phones or codes.",
    risk: "read",
    capabilities: [],
    validate: (input: unknown) => {
      const obj = exactKeys(input, ["eventId"]);
      if (typeof obj === "string") return obj;
      return validId(obj.eventId) ? null : "eventId is required";
    },
    handler: async (
      ctx: AgentTenantContext, input: { eventId: string },
    ): Promise<{ eventId: string } & ReadinessReport> => {
      const { event, guests, tables } =
        await loadOwnedEventData(ctx, input.eventId);
      const report = assessReadiness({
        asOf: new Date().toISOString(),
        eventDate: event.date,
        numbersDeadline: event.numbersDeadline,
        hasVenue: event.venueId != null,
        tableCount: tables.length,
        doorMode: event.doorMode,
        linkMode: event.linkMode,
        mealOptionsCount: event.mealOptions.length,
        confirmedMissingEntryCodeParties: guests.filter(
          (g) => (g.status === "CONFIRMED" || g.status === "ARRIVED")
            && !g.entryCode).length,
        analytics: analyzeEventSnapshot(event, guests, tables),
        quality: guestQualityReport(event, guests),
      });
      return { eventId: input.eventId, ...report };
    },
  });

  registerProposalAgentTools(registry, { mustOwnEvent });
  return registry;
}

/** A registry holding exactly the catalog tools, nothing else. */
export function createDefaultAgentRegistry(): AgentToolRegistry {
  return registerDefaultAgentTools(new AgentToolRegistry());
}
