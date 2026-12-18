/**
 * Emit points — the minimal safe way domain code records a domain
 * event. Domain mutations call the typed helpers in
 * agent-events-domain.ts (wired: create / publish /
 * confirm / decline / general-link decline / check-in / walk-in
 * admit+decline), which funnel into this function inside the
 * caller's existing transaction.
 *
 * Safety contract:
 * - Flag explicitly OFF (rollback): returns
 *   `{ emitted: false, reason: "disabled" }` BEFORE validating or
 *   touching the database — zero behaviour change, and a
 *   malformed event can never break a guest-facing flow that
 *   automation is not even running for.
 * - Enabled (the default) but no enabled rule for this trigger:
 *   `{ emitted: false, reason: "no_rule" }` after catalog
 *   validation and one indexed rule read. Automation is opt-in
 *   per organizer: a tenant who never wrote a rule records
 *   nothing — no outbox row, no guest id stored, no write cost
 *   in the guest-facing transaction (S5 activation condition).
 * - Enabled with a matching rule: the event is validated against the catalog
 *   (ids/counts only — PII is refused) and written through the
 *   engine's idempotent ingest on the durable store. Called
 *   inside withTransaction, the outbox row + audit commit or roll
 *   back with the business change (the store resolves the ambient
 *   transaction adapter); called outside, it is its own write.
 *   An invalid event THROWS in this mode on purpose: with
 *   automation live, silently dropping an event would lose work
 *   the organizer's rules were promised — a producer bug must
 *   fail the transaction loudly, not vanish.
 * - Emit never evaluates rules, never executes an action, and
 *   never sends anything. Dispatch is the worker's job, later.
 * - Agents cannot emit (engine-enforced); the producer is the
 *   domain (system) or a human, always under the owning tenant.
 */
import {
  agentAutomationEnabled, validateDomainEvent,
} from "./agent-events-catalog";
import { AutomationEngine } from "./agent-events-engine";
import { DbAutomationStore } from "./agent-events-store-db";
import type { AutomationStore } from "./agent-events-store";
import {
  AutomationError, type AutomationActor, type DomainEventInput,
  type OutboxRecord,
} from "./agent-events-types";

export type EmitResult =
  | { emitted: false; reason: "disabled" | "no_rule" }
  | { emitted: true; record: OutboxRecord; replayed: boolean };

export interface EmitOptions {
  env?: Record<string, string | undefined>;
  /** Tests / explicit adapter; default is the durable DB store. */
  store?: AutomationStore;
  now?: () => Date;
}

/**
 * Deterministic idempotency key from stable producer facts, e.g.
 * automationIdempotencyKey("guest.rsvp_confirmed", eventId, guestId).
 * Same facts = same key = replay, never a duplicate; producers
 * must not use random keys or clocks for one logical event.
 */
export function automationIdempotencyKey(
  ...parts: readonly (string | number)[]
): string {
  const key = parts.map((p) => String(p).trim()).join(":");
  if (!key || key.length > 200 || parts.some((p) => !String(p).trim())) {
    throw new AutomationError(
      "EVENT_INVALID", "idempotency key parts must be non-empty (max 200)");
  }
  return key;
}

export async function emitDomainEvent(
  actor: AutomationActor, input: DomainEventInput, opts: EmitOptions = {},
): Promise<EmitResult> {
  if (!agentAutomationEnabled(opts.env)) {
    return { emitted: false, reason: "disabled" };
  }
  // Catalog validation stays loud (a producer bug must fail, not
  // vanish), then the opt-in gate: no enabled rule, no recording.
  validateDomainEvent(input);
  const store = opts.store ?? new DbAutomationStore();
  let rules;
  try {
    rules = await store.listRules(input.tenantId);
  } catch (err) {
    // Pre-migration database (automation tables not created yet):
    // no rules can exist, so record nothing and never break the
    // caller's transaction (S-10 tolerance precedent).
    if (/no such table|does not exist/i.test(String(err))) {
      return { emitted: false, reason: "no_rule" };
    }
    throw err;
  }
  if (!rules.some((r) => r.enabled && r.trigger === input.type)) {
    return { emitted: false, reason: "no_rule" };
  }
  const engine = new AutomationEngine({
    store,
    env: opts.env, now: opts.now,
    // Ingest never reaches the port; if a future refactor ever
    // routed emit into execution, this refuses instead of acting.
    port: {
      execute: async () => {
        throw new AutomationError(
          "ACTION_PERMANENT", "emit never executes actions", false);
      },
    },
  });
  const { record, replayed } = await engine.ingest(actor, input);
  return { emitted: true, record, replayed };
}
