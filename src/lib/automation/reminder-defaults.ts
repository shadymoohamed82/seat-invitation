/**
 * Proactive reminder defaults — the system reminds the organizer
 * from system state (Shady, 2026-12-18). The organizer does not
 * have to come and say "remind me"; authoring a rule by hand is
 * the special-case opt-in, not the starting point.
 *
 * Shape:
 * - Five default rules, seeded as real automation rules the
 *   organizer can see and pause in the Prepared-for-you room (pause = the kill
 *   switch; a paused default is never reseeded or re-enabled).
 *   Seeding happens at account event creation and on the
 *   organizer's sweep, so a tenant who never opens the page is
 *   still watched by the daily cron sweep.
 * - Four defaults watch the clock/state through reminder.* domain
 *   events derived by sweepProactiveReminders; one watches the
 *   existing seating.capacity_reached trigger. A per-decline
 *   default was rejected: inbox spam at scale, and the dashboard
 *   exception inbox already surfaces declines proactively.
 * - Persona branches on DATA, never the occasion label: unseated
 *   only when seat rows exist, door only when door_mode is qr.
 *   A confirmation-only wedding is never nagged about a door.
 * - The awaiting-reply default prepares a message DRAFT and waits
 *   for exact organizer approval (capability "approval"); the
 *   draft names a template + channel only. There is no recipient
 *   and no body anywhere in this path — nothing is ever sent to a
 *   guest, and the organizer sends personally from the send queue,
 *   targeted by guest id, so a misspelled name can never route a
 *   reminder to the wrong person.
 * - Reminder payloads are empty and idempotency keys are
 *   (type, occasion id, bucket): repeated sweeps dedupe, changing
 *   counts neither spam nor conflict, and no guest data is stored.
 * Server-only: imports the database.
 */
import { randomUUID } from "node:crypto";
import { getDb, row, rows } from "../db";
import { agentAutomationEnabled } from "./agent-events-catalog";
import { emitDomainEvent } from "./agent-events-emit";
import { DbAutomationStore } from "./agent-events-store-db";
import type { AutomationStore } from "./agent-events-store";
import type {
  AutomationRule, AutomationRuleInput, DomainEventType,
} from "./agent-events-types";

export const DEFAULT_REMINDER_CREATED_BY = "system-defaults";

const base = {
  enabled: true, conditions: [] as AutomationRuleInput["conditions"],
  priority: 0, maxAttempts: 3, backoffBaseMs: 60_000,
};

/** The default set. Names are stored labels; the room renders
 *  the localized dict label per rule id (EN/AR purity). */
export const DEFAULT_REMINDER_RULES: readonly Omit<
  AutomationRuleInput, "tenantId"
>[] = [
  {
    ...base, id: "default-awaiting-reply",
    name: "Guests still to reply, as the day nears",
    trigger: "reminder.awaiting_reply",
    action: {
      kind: "draft_message", templateId: "awaiting-reply-reminder",
      channel: "whatsapp",
    },
    capabilities: ["approval"],
  },
  {
    ...base, id: "default-approvals-waiting",
    name: "Guests waiting for my approval, as the day nears",
    trigger: "reminder.approvals_waiting",
    action: {
      kind: "organizer_task", taskKind: "review-approvals",
      priority: "high",
    },
    capabilities: [],
  },
  {
    ...base, id: "default-unseated-confirmed",
    name: "Confirmed guests without a seat, as the day nears",
    trigger: "reminder.unseated_confirmed",
    action: {
      kind: "organizer_task", taskKind: "seat-confirmed-guests",
      priority: "normal",
    },
    capabilities: [],
  },
  {
    ...base, id: "default-door-not-ready",
    name: "Door not ready, as the day nears",
    trigger: "reminder.door_not_ready",
    action: {
      kind: "organizer_task", taskKind: "prepare-door",
      priority: "high",
    },
    capabilities: [],
  },
  {
    ...base, id: "default-capacity-reached",
    name: "The places fill up",
    trigger: "seating.capacity_reached",
    action: {
      kind: "organizer_task", taskKind: "review-capacity",
      priority: "high",
    },
    capabilities: [],
  },
];

export const DEFAULT_REMINDER_RULE_IDS: readonly string[] =
  DEFAULT_REMINDER_RULES.map((r) => r.id);

export interface ReminderDefaultsOptions {
  env?: Record<string, string | undefined>;
  now?: () => Date;
  /** Tests / explicit adapter; default is the durable DB store. */
  store?: AutomationStore;
}

/**
 * Seed any missing defaults for one tenant; returns the ids
 * seeded. Insert-or-ignore on the durable store, so a concurrent
 * seed or an organizer's pause can never be overwritten — an
 * existing row (enabled or paused) is left exactly as it is.
 * Flag off: nothing. Pre-migration database: nothing (the emit
 * tolerance precedent — never break creation for automation).
 */
export async function ensureDefaultReminderRules(
  tenantId: string, opts: ReminderDefaultsOptions = {},
): Promise<string[]> {
  if (!agentAutomationEnabled(opts.env) || !tenantId) return [];
  const at = (opts.now ?? (() => new Date()))().toISOString();
  const seeded: string[] = [];
  try {
    for (const def of DEFAULT_REMINDER_RULES) {
      const rule: AutomationRule = {
        ...def, tenantId, conditions: [], capabilities: [...def.capabilities],
        createdBy: DEFAULT_REMINDER_CREATED_BY,
        createdAt: at, updatedAt: at,
      };
      if (opts.store) {
        // Insert-only, like the SQL path: a concurrent pause of
        // an existing default can never be overwritten enabled.
        if (!await opts.store.insertRule(rule)) continue;
      } else {
        const { changes } = await (await getDb()).prepare(
          `INSERT INTO automation_rules (
             tenant_id, id, name, enabled, trigger_type, conditions_json,
             action_json, capabilities_json, priority, max_attempts,
             backoff_base_ms, created_by, created_at, updated_at)
           VALUES (?, ?, ?, 1, ?, '[]', ?, ?, 0, 3, 60000, ?, ?, ?)
           ON CONFLICT(tenant_id, id) DO NOTHING`,
        ).run(tenantId, def.id, def.name, def.trigger,
          JSON.stringify(def.action), JSON.stringify(def.capabilities),
          DEFAULT_REMINDER_CREATED_BY, at, at);
        if (changes !== 1) continue;
      }
      seeded.push(def.id);
      const store = opts.store ?? new DbAutomationStore();
      await store.appendAudit({
        id: randomUUID(), tenantId, subjectKind: "rule",
        subjectId: def.id, action: "rule_registered",
        actorId: DEFAULT_REMINDER_CREATED_BY, actorKind: "system",
        detail: `trigger=${def.trigger} enabled=true default=true`,
        createdAt: at,
      });
    }
  } catch (err) {
    if (/no such table|does not exist/i.test(String(err))) return seeded;
    throw err;
  }
  return seeded;
}

/** State facts for one occasion; counts only, never guest data. */
export interface ReminderEventFacts {
  occasionId: string;
  tenantId: string;
  eventAt: string;
  numbersDeadline: string | null;
  doorMode: string;
  doorCredentialSet: boolean;
  awaiting: number;
  pendingApproval: number;
  confirmed: number;
  hasSeating: boolean;
  unseatedConfirmed: number;
}

export interface ReminderMoment {
  type: Extract<DomainEventType, `reminder.${string}`>;
  bucket: "early" | "final" | "near";
}

const HOUR_MS = 3600_000;

/**
 * Pure window evaluation. Early opens at the numbers deadline
 * minus 72h or the event minus 7 days, whichever the organizer
 * meets first; final is inside 48h. Each bucket fires once per
 * occasion (the sweep's idempotency key), so the calm maximum is
 * two awaiting-reply nudges, ever.
 */
export function evaluateReminderDefaults(
  facts: ReminderEventFacts, now: Date,
): ReminderMoment[] {
  const eventMs = Date.parse(facts.eventAt);
  if (!Number.isFinite(eventMs) || eventMs <= now.getTime()) return [];
  const hoursToEvent = (eventMs - now.getTime()) / HOUR_MS;
  const deadlineMs = facts.numbersDeadline
    ? Date.parse(facts.numbersDeadline) : Number.NaN;
  const deadlineNear = Number.isFinite(deadlineMs)
    && deadlineMs > now.getTime()
    && (deadlineMs - now.getTime()) / HOUR_MS <= 72;
  const bucket = hoursToEvent <= 48 ? "final" as const
    : hoursToEvent <= 24 * 7 || deadlineNear ? "early" as const
    : null;
  const moments: ReminderMoment[] = [];
  if (bucket && facts.awaiting > 0) {
    moments.push({ type: "reminder.awaiting_reply", bucket });
  }
  if (bucket && facts.pendingApproval > 0) {
    moments.push({ type: "reminder.approvals_waiting", bucket });
  }
  if (hoursToEvent <= 72 && facts.hasSeating
    && facts.unseatedConfirmed > 0) {
    moments.push({ type: "reminder.unseated_confirmed", bucket: "near" });
  }
  if (hoursToEvent <= 48 && facts.doorMode === "qr"
    && !facts.doorCredentialSet && facts.confirmed > 0) {
    moments.push({ type: "reminder.door_not_ready", bucket: "near" });
  }
  return moments;
}

interface CandidateRow {
  id: string; owner_account_id: string; date: string;
  numbers_deadline: string | null; door_mode: string | null;
  door_credential_hash: string | null;
}

async function factsFor(candidate: CandidateRow): Promise<ReminderEventFacts> {
  // Unseated binds the booking on both sides to the guest's event:
  // bookings.event_id is nullable (010), and a NULL stamp leaves the
  // composite FKs unchecked, so a corrupt booking into a foreign
  // seat is storable — guest_id alone would read that guest seated
  // and silence the reminder. The seat must belong to this event
  // and the stamp must not contradict it; a legacy NULL stamp on a
  // same-event seat still counts as seated (no false nag).
  const counts = row<Record<string, number | null>>(
    await (await getDb()).prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'INVITED' AND approved = 1
           THEN 1 ELSE 0 END), 0) AS awaiting,
         COALESCE(SUM(CASE WHEN status IN ('INVITED', 'CONFIRMED')
           AND approved = 0 THEN 1 ELSE 0 END), 0) AS pending,
         COALESCE(SUM(CASE WHEN status = 'CONFIRMED'
           THEN 1 ELSE 0 END), 0) AS confirmed,
         COALESCE(SUM(CASE WHEN status = 'CONFIRMED' AND approved = 1
           AND NOT EXISTS (SELECT 1 FROM bookings b
             JOIN seats bs ON bs.id = b.seat_id
             WHERE b.guest_id = guests.id
               AND bs.event_id = guests.event_id
               AND (b.event_id IS NULL OR b.event_id = guests.event_id))
           THEN 1 ELSE 0 END), 0) AS unseated,
         (SELECT COUNT(*) FROM seats s
           WHERE s.event_id = guests.event_id) AS seat_rows
       FROM guests
       WHERE event_id = ? AND COALESCE(is_sample, 0) = 0`,
    ).get(candidate.id),
  );
  // No guests at all: the aggregate still returns one row, but
  // seat_rows is then NULL — seating is checked directly.
  let seatRows = Number(counts?.seat_rows ?? 0);
  if (!counts || counts.seat_rows == null) {
    const seats = row<{ n: number }>(await (await getDb()).prepare(
      `SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`,
    ).get(candidate.id));
    seatRows = Number(seats?.n ?? 0);
  }
  return {
    occasionId: candidate.id,
    tenantId: candidate.owner_account_id,
    eventAt: candidate.date,
    numbersDeadline: candidate.numbers_deadline,
    doorMode: candidate.door_mode === "name-list" ? "name-list" : "qr",
    doorCredentialSet: candidate.door_credential_hash !== null,
    awaiting: Number(counts?.awaiting ?? 0),
    pendingApproval: Number(counts?.pending ?? 0),
    confirmed: Number(counts?.confirmed ?? 0),
    hasSeating: seatRows > 0,
    unseatedConfirmed: Number(counts?.unseated ?? 0),
  };
}

export interface ProactiveSweepSummary {
  evaluated: number;
  seeded: number;
  emitted: number;
  /** Occasions whose evaluation/emit failed this sweep; the
   *  rest still ran. Never silently folded into success. */
  failed: number;
}

/**
 * Bounded state sweep: candidate occasions are owned, upcoming
 * (date order, capped — 25 for one organizer, 100 for the cron
 * backstop), defaults are seeded for their owners, and each due
 * moment is emitted through the rule-gated emit path, so a paused
 * default records nothing. Unowned/demo occasions have no tenant
 * and are never evaluated. Dispatch/execution stays the worker's
 * job, immediately after this in the same sweep.
 */
export async function sweepProactiveReminders(
  opts: ReminderDefaultsOptions & { tenantId?: string; limit?: number } = {},
): Promise<ProactiveSweepSummary> {
  const summary: ProactiveSweepSummary =
    { evaluated: 0, seeded: 0, emitted: 0, failed: 0 };
  if (!agentAutomationEnabled(opts.env)) return summary;
  const now = (opts.now ?? (() => new Date()))();
  const limit = Math.max(0, Math.min(
    opts.limit ?? (opts.tenantId ? 25 : 100), 100));
  if (limit === 0) return summary;
  let candidates: CandidateRow[];
  try {
    candidates = rows<CandidateRow>(await (await getDb()).prepare(
      `SELECT id, owner_account_id, date, numbers_deadline,
              door_mode, door_credential_hash
       FROM events
       WHERE owner_account_id IS NOT NULL
         ${opts.tenantId ? "AND owner_account_id = ?" : ""}
         AND date >= ?
       ORDER BY date ASC, id ASC LIMIT ?`,
    ).all(...(opts.tenantId ? [opts.tenantId] : []),
      new Date(now.getTime() - 2 * 24 * HOUR_MS).toISOString(), limit));
  } catch (err) {
    if (/no such table|no such column|does not exist/i.test(String(err))) {
      return summary;
    }
    throw err;
  }
  const seededTenants = new Set<string>();
  if (opts.tenantId) {
    summary.seeded += (await ensureDefaultReminderRules(
      opts.tenantId, opts)).length;
    seededTenants.add(opts.tenantId);
  }
  for (const candidate of candidates) {
    // Poison isolation: one occasion (corrupt row, emit conflict)
    // must not block every other organizer's reminders or the
    // dispatch sweep that follows this one in the worker.
    try {
    if (!seededTenants.has(candidate.owner_account_id)) {
      summary.seeded += (await ensureDefaultReminderRules(
        candidate.owner_account_id, opts)).length;
      seededTenants.add(candidate.owner_account_id);
    }
    const facts = await factsFor(candidate);
    summary.evaluated += 1;
    for (const moment of evaluateReminderDefaults(facts, now)) {
      const result = await emitDomainEvent(
        { tenantId: facts.tenantId, actorId: "domain", actorKind: "system" },
        {
          type: moment.type, version: 1, tenantId: facts.tenantId,
          occasionId: facts.occasionId,
          idempotencyKey:
            `${moment.type}:${facts.occasionId}:${moment.bucket}`,
          occurredAt: now.toISOString(), payload: {},
        },
        { env: opts.env, store: opts.store, now: opts.now },
      );
      if (result.emitted && !result.replayed) summary.emitted += 1;
    }
    } catch {
      summary.failed += 1;
    }
  }
  return summary;
}
