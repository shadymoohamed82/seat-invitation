/**
 * Proposal agent tools — design, venue layout, seating.
 *
 * Each is a write-risk tool whose handler only *computes* a
 * proposal: approval (sha256-bound to the exact input, owner
 * only, never the proposer) authorizes generating it, and
 * applying it stays with the organizer's own existing paths —
 * Settings theme/design choice, the hall builder, the seating
 * assign flow — whose business rules remain final. Nothing here
 * applies, publishes or sends; there is no send-shaped tool.
 *
 * Tenant isolation matches the read tools: the event must belong
 * to the tenant account, and a foreign or missing event reads
 * identically as "event not found". No guest names, phones or
 * codes enter any proposal (ids, counts, table labels and opaque
 * group keys only), and no model is called: design composition,
 * venue parsing/layout generation and seating placement are the
 * existing deterministic engines, called — not edited — here.
 * Server-only, like agent-tools.ts.
 */
import { getEvent } from "./events";
import { listGuests } from "./guests";
import { listKeepApart } from "./keep-apart";
import { listSeatingRules } from "./seating-rules";
import { listTablesWithSeats } from "./venues";
import {
  proposeDesigns, reviewDesignSet,
} from "./agent-design";
import {
  designOccasionForEventType, validateDesignProposalInput,
  validateSeatingProposalInput, validateVenueLayoutProposalInput,
  type DesignProposalInput, type SeatingProposalInput,
  type VenueLayoutProposalInput,
} from "./agent-proposal-contracts";
import { generateLayout } from "./shared/layout-generation";
import { proposeSeating } from "./shared/seating-proposal";
import {
  assumedFields, capacityNoteFor, hallSpecSeatTotal,
  parseVenueDescription, type HallSpec,
} from "./shared/venue-parsing";
import type { AgentToolRegistry } from "./agent-registry";
import { AgentError, type AgentTenantContext } from "./agent-types";

export interface ProposalToolDeps {
  mustOwnEvent: (
    ctx: AgentTenantContext, eventId: string,
  ) => Promise<void>;
}

async function ownedEvent(
  deps: ProposalToolDeps, ctx: AgentTenantContext, eventId: string,
) {
  await deps.mustOwnEvent(ctx, eventId);
  const event = await getEvent(eventId);
  if (!event) throw new AgentError("TENANT_MISMATCH", "event not found");
  return event;
}

export function registerProposalAgentTools(
  registry: AgentToolRegistry, deps: ProposalToolDeps,
): void {
  registry.register({
    name: "invitation.design-propose",
    description:
      "Propose 2-3 genuinely different invitation designs for one " +
      "owned event, from the design studio patterns. A write: a " +
      "human must approve the exact request first. The proposals " +
      "are inert — applying one stays with the organizer in " +
      "Settings; nothing is published or sent.",
    risk: "write",
    capabilities: [],
    validate: validateDesignProposalInput,
    handler: async (
      ctx: AgentTenantContext, input: DesignProposalInput,
    ) => {
      const event = await ownedEvent(deps, ctx, input.eventId);
      const occasion = input.occasion
        ?? designOccasionForEventType(event.eventType);
      const proposals = proposeDesigns({
        occasion,
        mood: input.mood, formality: input.formality,
        motif: input.motif, currentDesignId: input.currentDesignId,
        count: input.count,
      });
      const review = reviewDesignSet(proposals, input.currentDesignId);
      if (!review.ok) {
        throw new AgentError(
          "HANDLER_FAILED",
          `design proposals failed review: ${review.issues[0]}`);
      }
      return {
        eventId: input.eventId, occasion, proposals,
        requiresHumanAction: true as const, autoApply: false as const,
        applyVia: "organizer-approval-settings" as const,
      };
    },
  });

  registry.register({
    name: "venue.layout-propose",
    description:
      "Understand a hall description (or structured table counts) " +
      "for one owned event and propose a drawn layout: tables, " +
      "capacity, features, and what was understood vs assumed. " +
      "A write: a human must approve the exact request first. " +
      "The layout is inert — saving it stays with the organizer " +
      "in the hall builder; no hall is created or changed.",
    risk: "write",
    capabilities: [],
    validate: validateVenueLayoutProposalInput,
    handler: async (
      ctx: AgentTenantContext, input: VenueLayoutProposalInput,
    ) => {
      await ownedEvent(deps, ctx, input.eventId);
      let spec: HallSpec;
      let understanding: Record<string, unknown> | null = null;
      if (input.description !== undefined) {
        const parsed = parseVenueDescription(input.description);
        spec = parsed.spec;
        understanding = {
          understood: parsed.understood,
          assumed: assumedFields(parsed),
          unparsed: parsed.unparsed,
          unsupported: parsed.unsupported,
          contradictions: parsed.contradictions,
          guestCountMentioned: parsed.guestCount,
          capacityNote: capacityNoteFor(parsed.spec, parsed.guestCount),
        };
      } else {
        spec = { ...input.spec! };
      }
      let layout;
      try {
        layout = generateLayout(spec);
      } catch (err) {
        throw new AgentError(
          "INPUT_INVALID",
          err instanceof Error ? err.message : "layout does not fit");
      }
      return {
        eventId: input.eventId,
        spec,
        understanding,
        tables: layout.tables.map((t) => ({
          label: t.label, kind: t.kind, x: t.x, y: t.y,
          seats: t.seats, vip: t.vip,
        })),
        features: layout.features.map((f) => f.label),
        danceFloor: layout.danceFloor,
        capacity: hallSpecSeatTotal(spec),
        notes: layout.notes,
        requiresHumanAction: true as const, autoApply: false as const,
        applyVia: "organizer-hall-builder" as const,
      };
    },
  });

  registry.register({
    name: "seating.propose",
    description:
      "Propose table placements for unassigned confirmed parties " +
      "of one owned event, respecting hall sections and " +
      "keep-apart pairs; parties are never split and seated " +
      "guests never move. A write: a human must approve the " +
      "exact request first. The proposal is inert — applying " +
      "it stays with the organizer's seating flow. Guest ids, " +
      "counts and table labels only — no names or phones.",
    risk: "write",
    capabilities: [],
    validate: validateSeatingProposalInput,
    handler: async (
      ctx: AgentTenantContext, input: SeatingProposalInput,
    ) => {
      const event = await ownedEvent(deps, ctx, input.eventId);
      const [guests, tables, keepApart, rules] = await Promise.all([
        listGuests(input.eventId),
        listTablesWithSeats(input.eventId),
        listKeepApart(input.eventId),
        listSeatingRules(input.eventId),
      ]);
      // Same minimisation as seating.analyze: host-typed group
      // labels become opaque "Group N" keys before placement.
      const groupKeys = [...new Set(guests
        .map((g) => g.group?.trim()).filter(Boolean) as string[])]
        .sort();
      const proposal = proposeSeating({
        separatedHalls: event.hallSections != null,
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
      if (proposal.counts.hardConflictsAfter
        > proposal.counts.hardConflictsBefore) {
        throw new AgentError(
          "HANDLER_FAILED", "seating proposal failed its own review");
      }
      return { eventId: input.eventId, ...proposal };
    },
  });
}
