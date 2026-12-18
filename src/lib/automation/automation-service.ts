/**
 * Organizer-facing automation service (S5) — the one path the
 * /automation page and /api/automation route use. Tenant is
 * always the signed-in account (the route takes it from the
 * session; there is no account-id parameter to forge), and every
 * operation is human-actor only through the engine, so agents
 * cannot author rules, approve runs, or triage the inbox.
 *
 * Plain-language contract for the surface:
 * - A rule is "when this happens, remind me / prepare a draft".
 *   Presets only (choice diet for newcomers): six triggers, two
 *   action kinds, optional "ask me first". propose_tool rules
 *   stay engine-level; they are not authored from this surface.
 * - Nothing is ever sent. Drafts land in the inbox naming a
 *   template + channel; the organizer writes and sends the real
 *   message themselves.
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
  listAutomationInbox, setAutomationInboxStatus,
  type AutomationInboxItem,
} from "./automation-port";
import {
  AutomationError, type AutomationActor, type AutomationRule,
  type AutomationRun, type DomainEventType,
} from "./agent-events-types";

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

export async function automationOverview(
  accountId: string,
): Promise<AutomationOverview> {
  if (!automationEnabled()) {
    return {
      enabled: false, rules: [], runs: [], inbox: [],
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
  const [rules, runs, inbox, dead] = await Promise.all([
    store.listRules(accountId),
    eng.listRuns(actor),
    listAutomationInbox(accountId),
    eng.listDeadLetters(actor),
  ]);
  const recentRuns = [...runs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
  return {
    enabled: true,
    rules: [...rules].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    runs: recentRuns,
    inbox,
    counts: {
      enabledRules: rules.filter((r) => r.enabled).length,
      waitingApproval: runs.filter((r) => r.status === "pending_approval").length,
      openInbox: inbox.filter((i) => i.status === "open").length,
      deadLetters: dead.outbox.length + dead.runs.length,
    },
  };
}

export interface CreateAutomationRuleInput {
  name: string;
  trigger: DomainEventType;
  actionKind: "organizer_task" | "draft_message";
  /** "Ask me first": every run waits for exact human approval. */
  askFirst: boolean;
  channel?: "whatsapp" | "email" | "sms";
}

export async function createAutomationRule(
  accountId: string, input: CreateAutomationRuleInput,
): Promise<AutomationRule> {
  if (!AUTOMATION_TRIGGERS.includes(input.trigger)) {
    throw new AutomationError("RULE_INVALID", "unknown trigger");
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
      : {
          kind: "draft_message", templateId: "guest-follow-up",
          channel: input.channel ?? "whatsapp",
        },
    capabilities: input.askFirst ? ["approval"] : [],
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
