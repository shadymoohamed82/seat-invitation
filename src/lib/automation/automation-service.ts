/**
 * Organizer-facing automation service (S5) — the one path the
 * Prepared-for-you room and /api/automation route use. Tenant is
 * always the signed-in account (the route takes it from the
 * session; there is no account-id parameter to forge), and every
 * operation is human-actor only through the engine, so agents
 * cannot author rules, approve runs, or triage the inbox.
 *
 * Plain-language contract for the surface:
 * - The system watches by default: five proactive default rules
 *   (reminder-defaults.ts) are seeded visible and pausable, and
 *   the sweep derives reminder moments from state. Authoring a
 *   rule by hand is the special-case opt-in: presets only (choice
 *   diet), six manual triggers, optional "ask me first".
 *   propose_tool rules stay engine-level, not authored here.
 * - Nothing is ever sent automatically. Drafts land in the inbox
 *   naming a template + channel; the organizer writes and sends
 *   the real message themselves. A webhook delivery leaves only
 *   after the organizer approves that exact body (S5b).
 * - Reading the overview first runs a bounded sweep of THIS
 *   tenant's due work (25), so opening the page is what makes
 *   queued work happen promptly; the daily cron is the backstop
 *   for organizers who never open it. The sweep is best-effort
 *   on read — a failure still shows rules/runs/dead letters,
 *   and the explicit run-now action surfaces its own result.
 *
 * Server-only: imports the database through the store/port.
 */
import { randomUUID } from "node:crypto";
import type { ErrorCode } from "../error-codes";
import { agentAutomationEnabled } from "./agent-events-catalog";
import { AutomationEngine } from "./agent-events-engine";
import { DbAutomationStore } from "./agent-events-store-db";
import { runAutomationWorkerOnce } from "./agent-events-worker";
import {
  countAutomationInboxOpen, listAutomationInbox,
  setAutomationInboxStatus, type AutomationInboxItem,
} from "./automation-port";
import {
  AutomationError, type AutomationActor, type AutomationRule,
  type AutomationRun, type DomainEventType,
} from "./agent-events-types";
import {
  getEndpoint, pinApprovedWebhookDelivery, webhookOverview,
  type WebhookDeps, type WebhookOverview,
} from "../webhooks";
import { webhookMasterKey } from "../webhooks/webhook-secret";

/** Manual (special-case) triggers only; reminder.* moments are
 *  system-derived and cannot be authored by hand. */
export const AUTOMATION_TRIGGERS: readonly DomainEventType[] = [
  "guest.rsvp_confirmed", "guest.rsvp_declined", "guest.checked_in",
  "seating.capacity_reached", "event.created", "event.published",
];

const SWEEP_BATCH = 25;

export interface AutomationOverview {
  enabled: boolean;
  rules: AutomationRule[];
  runs: AutomationRun[];
  inbox: AutomationInboxItem[];
  webhooks: WebhookOverview;
  counts: {
    enabledRules: number;
    waitingApproval: number;
    openInbox: number;
    deadLetters: number;
  };
}

const human = (accountId: string): AutomationActor => ({
  tenantId: accountId, actorId: accountId, actorKind: "human",
});

function engine(env?: Record<string, string | undefined>) {
  return new AutomationEngine({
    store: new DbAutomationStore(),
    env,
    // Rule/approval paths never reach the port; execution goes
    // through the worker sweep with the real port. Refuse here
    // so a future refactor cannot execute from a read path.
    port: {
      execute: async () => {
        throw new AutomationError(
          "ACTION_PERMANENT", "service path never executes", false);
      },
    },
  });
}

export function automationEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return agentAutomationEnabled(env);
}

/** Bounded sweep of this tenant's due work only. */
export async function sweepMyAutomation(accountId: string) {
  return runAutomationWorkerOnce({
    tenantId: accountId, batchLimit: SWEEP_BATCH,
  });
}

const EMPTY_WEBHOOKS: WebhookOverview = {
  configured: false, endpoints: [], deliveries: [], deadLetters: 0,
};

/** A run the organizer can still decide: pending and in-window. */
function isWaitingApproval(run: AutomationRun): boolean {
  return run.status === "pending_approval" && !!run.approval
    && Date.parse(run.approval.expiresAt) >= Date.now();
}

export async function automationOverview(
  accountId: string, deps: WebhookDeps = {},
): Promise<AutomationOverview> {
  if (!automationEnabled()) {
    return {
      enabled: false, rules: [], runs: [], inbox: [],
      webhooks: EMPTY_WEBHOOKS,
      counts: { enabledRules: 0, waitingApproval: 0, openInbox: 0, deadLetters: 0 },
    };
  }
  try {
    await sweepMyAutomation(accountId);
  } catch {
    // Best-effort on read (see header): the state below, dead
    // letters included, is still the truth the organizer needs.
  }
  const store = new DbAutomationStore();
  const actor = human(accountId);
  const eng = engine();
  const [rules, runs, inbox, openInbox, dead, webhooks] =
    await Promise.all([
      store.listRules(accountId),
      eng.listRuns(actor),
      listAutomationInbox(accountId),
      countAutomationInboxOpen(accountId),
      eng.listDeadLetters(actor),
      webhookOverview(accountId, deps),
    ]);
  // Waiting approvals stay reachable however many newer runs
  // exist: the recent-30 window is for history, never a gate on
  // a decision only the organizer can make. An approval past
  // its window is not waiting (the sweep above materializes
  // expiry; this filter keeps the count honest even if that
  // best-effort sweep failed).
  const waiting = runs.filter((r) => isWaitingApproval(r));
  const recentRuns = [...runs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
  const shownRuns = [...new Map(
    [...waiting, ...recentRuns].map((r) => [r.id, r]),
  ).values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    enabled: true,
    rules: [...rules].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    runs: shownRuns,
    inbox,
    webhooks,
    counts: {
      enabledRules: rules.filter((r) => r.enabled).length,
      waitingApproval: waiting.length,
      openInbox,
      deadLetters: dead.outbox.length + dead.runs.length,
    },
  };
}

/**
 * Shape S5 — prepared-and-waiting counts for the Today home.
 * Read-only and sweep-free: opening Today must never run queued
 * work (the /automation room owns the sweep-on-read). Tenant is
 * the signed-in account; disabled reads as honest zeros, and a
 * failed read throws so the caller can show absence, not zero.
 */
export async function preparedWaitingCounts(
  accountId: string,
): Promise<{ waitingApproval: number; openInbox: number }> {
  if (!automationEnabled()) return { waitingApproval: 0, openInbox: 0 };
  const store = new DbAutomationStore();
  const [runs, openInbox] = await Promise.all([
    store.listRuns(accountId),
    countAutomationInboxOpen(accountId),
  ]);
  return {
    waitingApproval: runs.filter((r) => isWaitingApproval(r)).length,
    openInbox,
  };
}

export interface CreateAutomationRuleInput {
  name: string;
  trigger: DomainEventType;
  actionKind: "organizer_task" | "draft_message" | "webhook_delivery";
  /** "Ask me first": every run waits for exact human approval.
   *  Webhook delivery always asks, whatever this says. */
  askFirst: boolean;
  channel?: "whatsapp" | "email" | "sms";
  endpointId?: string;
}

export async function createAutomationRule(
  accountId: string, input: CreateAutomationRuleInput,
  deps: WebhookDeps = {},
): Promise<AutomationRule> {
  if (!AUTOMATION_TRIGGERS.includes(input.trigger)) {
    throw new AutomationError("RULE_INVALID", "unknown trigger");
  }
  if (input.actionKind === "webhook_delivery") {
    // The endpoint must be this account's own, switched on, and
    // the server must be configured to sign — fail closed here
    // rather than queueing deliveries that can never leave.
    if (!webhookMasterKey(deps.env ?? process.env)) {
      throw new AutomationError(
        "ACTION_FORBIDDEN",
        "webhook delivery is not configured on this server", false);
    }
    const endpoint = input.endpointId
      ? await getEndpoint(accountId, input.endpointId) : null;
    if (!endpoint) {
      throw new AutomationError("RUN_NOT_FOUND", "endpoint not found");
    }
    if (!endpoint.enabled) {
      throw new AutomationError("RULE_INVALID", "endpoint is switched off");
    }
  }
  return engine().registerRule(human(accountId), {
    id: `rule-${randomUUID().slice(0, 8)}`,
    tenantId: accountId,
    name: input.name,
    enabled: true,
    trigger: input.trigger,
    conditions: [],
    action: input.actionKind === "organizer_task"
      ? { kind: "organizer_task", taskKind: "organizer-follow-up", priority: "normal" }
      : input.actionKind === "webhook_delivery"
        ? { kind: "webhook_delivery", endpointId: input.endpointId! }
        : {
            kind: "draft_message", templateId: "guest-follow-up",
            channel: input.channel ?? "whatsapp",
          },
    capabilities: input.actionKind === "webhook_delivery"
      ? ["send", "approval"]
      : input.askFirst ? ["approval"] : [],
    priority: 0,
    maxAttempts: 3,
    backoffBaseMs: 60_000,
  });
}

export async function setAutomationRuleEnabled(
  accountId: string, ruleId: string, enabled: boolean,
): Promise<AutomationRule> {
  const rule = await engine().setRuleEnabled(human(accountId), ruleId, enabled);
  if (enabled) {
    try { await sweepMyAutomation(accountId); } catch { /* read path shows state */ }
  }
  return rule;
}

export async function decideAutomationRun(
  accountId: string, runId: string, approve: boolean, bindingHash: string,
): Promise<AutomationRun> {
  const run = await engine().decideRun(
    human(accountId), runId, approve, bindingHash);
  if (approve && run.action.kind === "webhook_delivery") {
    // Pin the exact approved body hash before any attempt; a
    // pin failure (payload may not leave) still dead-letters
    // visibly in the sweep's refusal path, never sends.
    try { await pinApprovedWebhookDelivery(accountId, runId); } catch { /* sweep refuses */ }
  }
  if (approve) {
    // Execute the approved run promptly; the sweep is claim-
    // guarded and tenant-scoped, and a failure here leaves the
    // run queued for the next sweep/cron, never lost.
    try { await sweepMyAutomation(accountId); } catch { /* queued remains */ }
  }
  return run;
}

export async function triageAutomationInbox(
  accountId: string, itemId: string,
  status: "open" | "done" | "dismissed",
): Promise<AutomationInboxItem> {
  return setAutomationInboxStatus(accountId, itemId, status);
}

/**
 * Map automation errors to the existing API error registry —
 * no new error code (oasdiff closed-enum safety). Cross-tenant
 * and unknown ids read identically as NOT_FOUND.
 */
export function automationErrorHttp(
  err: unknown,
): { status: number; code: ErrorCode; message: string } | null {
  if (!(err instanceof AutomationError)) return null;
  switch (err.code) {
    case "AUTOMATION_DISABLED":
    case "RULE_NOT_FOUND":
    case "RUN_NOT_FOUND":
      return { status: 404, code: "NOT_FOUND", message: "Not found." };
    case "RULE_DUPLICATE":
    case "RUN_STATE":
    case "APPROVAL_EXPIRED":
    case "IDEMPOTENCY_CONFLICT":
      return { status: 409, code: "RULE_CONFLICT", message: "That changed since you loaded it. Reload and try again." };
    case "APPROVAL_INVALID":
    case "RULE_INVALID":
    case "EVENT_INVALID":
    case "ACTION_FORBIDDEN":
      return { status: 400, code: "VALIDATION_FAILED", message: "The request was not valid." };
    default:
      return { status: 403, code: "FORBIDDEN", message: "This is not allowed for your account." };
  }
}
