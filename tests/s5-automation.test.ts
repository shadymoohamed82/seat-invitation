/**
 * S5 automation foundation — activation, port, scheduling, surface.
 *
 * Proves the operating requirements that let AGENT_AUTOMATION turn
 * on by default: rule-gated emit (no rule = nothing recorded),
 * the inbox action port (idempotent, ownership re-verified, no
 * recipient/body anywhere), propose_tool through the approval-
 * gated proposer allowlist only, tenant-scoped worker sweeps,
 * retries/backoff/dead-letter through the real worker, and the
 * organizer service (preset rules, ask-first approval, triage).
 * No automatic sending anywhere in this file's paths.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AutomationEngine, DbAutomationStore, MemoryAutomationStore,
  agentAutomationEnabled, automationIdempotencyKey,
  createAutomationPort, emitDomainEvent, listAutomationInbox,
  runAutomationWorkerOnce,
  type AutomationActor, type DomainEventInput,
} from "@/lib/automation";
import {
  automationOverview, createAutomationRule, decideAutomationRun,
  setAutomationRuleEnabled, sweepMyAutomation, triageAutomationInbox,
} from "@/lib/automation/automation-service";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { makeEvent, useTempDb } from "./setup";
import { createAccount } from "@/lib/host-accounts";

const system = (tenantId: string): AutomationActor =>
  ({ tenantId, actorId: "domain", actorKind: "system" });
const human = (tenantId: string): AutomationActor =>
  ({ tenantId, actorId: tenantId, actorKind: "human" });

const confirmed = (
  tenantId: string, occasionId: string, guestId: string,
): DomainEventInput => ({
  type: "guest.rsvp_confirmed", version: 1, tenantId, occasionId,
  idempotencyKey: automationIdempotencyKey(
    "guest.rsvp_confirmed", occasionId, guestId),
  occurredAt: new Date().toISOString(),
  payload: { guestId, confirmedCount: 1 },
});

const accountIds = new Map<string, string>();
/** Tenant label -> real account id (owner_account_id is an FK). */
async function tenantId(label: string): Promise<string> {
  const existing = accountIds.get(label);
  if (existing) return existing;
  const { account } = await createAccount(
    `${label}@example.test`, "correct-horse-battery");
  accountIds.set(label, account.id);
  return account.id;
}

async function ownEvent(accountId: string): Promise<string> {
  const event = await makeEvent();
  await (await getDb())
    .prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(accountId, event.id);
  return event.id;
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("flag semantics (AGENT_TOOLS precedent)", () => {
  it("unset or exact on engages; explicit off rolls back; typo reads off", () => {
    expect(agentAutomationEnabled({})).toBe(true);
    expect(agentAutomationEnabled({ AGENT_AUTOMATION: "on" })).toBe(true);
    for (const v of ["off", "0", "false", "ON", "yes", ""]) {
      expect(agentAutomationEnabled({ AGENT_AUTOMATION: v })).toBe(false);
    }
  });
});

describe("rule-gated emit", () => {
  it("no enabled rule = nothing recorded; rule created = ingest; replay dedupes", async () => {
    const tenant = await tenantId("s5-tenant-emit");
    const eventId = await ownEvent(tenant);
    const skipped = await emitDomainEvent(
      system(tenant), confirmed(tenant, eventId, "guest-1"));
    expect(skipped).toEqual({ emitted: false, reason: "no_rule" });
    const store = new DbAutomationStore();
    expect(await store.listOutbox(tenant)).toEqual([]);

    await createAutomationRule(tenant, {
      name: "Tell me", trigger: "guest.rsvp_confirmed",
      actionKind: "organizer_task", askFirst: false,
    });
    const first = await emitDomainEvent(
      system(tenant), confirmed(tenant, eventId, "guest-1"));
    expect(first.emitted).toBe(true);
    const replay = await emitDomainEvent(
      system(tenant), confirmed(tenant, eventId, "guest-1"));
    expect(replay.emitted && replay.replayed).toBe(true);
    expect(await store.listOutbox(tenant)).toHaveLength(1);

    // Explicit rollback: disabled before any database touch.
    const off = await emitDomainEvent(
      system(tenant), confirmed(tenant, eventId, "guest-2"),
      { env: { AGENT_AUTOMATION: "off" } });
    expect(off).toEqual({ emitted: false, reason: "disabled" });
  });

  it("a disabled rule records nothing (kill switch at emit too)", async () => {
    const tenant = await tenantId("s5-tenant-paused");
    const eventId = await ownEvent(tenant);
    const rule = await createAutomationRule(tenant, {
      name: "Paused", trigger: "guest.rsvp_confirmed",
      actionKind: "organizer_task", askFirst: false,
    });
    await setAutomationRuleEnabled(tenant, rule.id, false);
    const out = await emitDomainEvent(
      system(tenant), confirmed(tenant, eventId, "guest-1"));
    expect(out).toEqual({ emitted: false, reason: "no_rule" });
  });
});

describe("action port inbox", () => {
  it("sweep creates exactly one inbox task; replayed sweep creates none", async () => {
    const tenant = await tenantId("s5-tenant-inbox");
    const eventId = await ownEvent(tenant);
    await createAutomationRule(tenant, {
      name: "Remind me", trigger: "guest.rsvp_confirmed",
      actionKind: "organizer_task", askFirst: false,
    });
    await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g1"));
    const summary = await sweepMyAutomation(tenant);
    expect(summary).toMatchObject({ status: "ran", dispatched: 1, executed: 1 });
    const inbox = await listAutomationInbox(tenant);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      kind: "organizer_task", status: "open", occasionId: eventId,
    });
    // Idempotent replay: second sweep + direct port replay.
    await sweepMyAutomation(tenant);
    const port = createAutomationPort();
    const runs = await new DbAutomationStore().listRuns(tenant);
    const again = await port.execute(
      {
        tenantId: tenant, occasionId: eventId, runId: runs[0].id,
        idempotencyKey: runs[0].idempotencyKey,
        eventType: "guest.rsvp_confirmed",
      },
      { kind: "organizer_task", taskKind: "organizer-follow-up", priority: "normal" },
    );
    expect(again.ref).toBe(`inbox:${inbox[0].id}`);
    expect(await listAutomationInbox(tenant)).toHaveLength(1);
  });

  it("draft lands as a recipient-less draft item; triage is tenant-scoped", async () => {
    const tenant = await tenantId("s5-tenant-draft");
    const eventId = await ownEvent(tenant);
    await createAutomationRule(tenant, {
      name: "Draft it", trigger: "guest.rsvp_confirmed",
      actionKind: "draft_message", askFirst: false, channel: "email",
    });
    await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g1"));
    await sweepMyAutomation(tenant);
    const [item] = await listAutomationInbox(tenant);
    expect(item).toMatchObject({ kind: "draft_message", channel: "email" });
    await expect(triageAutomationInbox("someone-else", item.id, "done"))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    const done = await triageAutomationInbox(tenant, item.id, "done");
    expect(done.status).toBe("done");
  });

  it("unowned occasion dead-letters permanently, never acts", async () => {
    const tenant = await tenantId("s5-tenant-unowned");
    const eventId = await ownEvent(await tenantId("s5-other-account"));
    await createAutomationRule(tenant, {
      name: "Never", trigger: "guest.rsvp_confirmed",
      actionKind: "organizer_task", askFirst: false,
    });
    await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g1"));
    const summary = await sweepMyAutomation(tenant);
    expect(summary.deadLetters).toBe(1);
    expect(await listAutomationInbox(tenant)).toEqual([]);
    const runs = await new DbAutomationStore().listRuns(tenant);
    expect(runs[0]).toMatchObject({
      status: "dead_letter", errorCode: "ACTION_PERMANENT", attempts: 1,
    });
  });

  it("propose_tool refuses non-allowlisted tools permanently", async () => {
    const tenant = await tenantId("s5-tenant-propose");
    const eventId = await ownEvent(tenant);
    const store = new DbAutomationStore();
    const engine = new AutomationEngine({
      store, port: createAutomationPort(),
    });
    await engine.registerRule(human(tenant), {
      id: "propose-rename", tenantId: tenant, name: "Propose",
      enabled: true, trigger: "guest.rsvp_confirmed", conditions: [],
      action: {
        kind: "propose_tool", toolName: "guests.send-message",
        input: { eventId },
      },
      capabilities: [], priority: 0, maxAttempts: 3, backoffBaseMs: 1_000,
    });
    await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g1"));
    // propose_tool always waits for approval first.
    let runs = await store.listRuns(tenant);
    // Not dispatched yet: sweep dispatches, holds for approval.
    await sweepMyAutomation(tenant);
    runs = await store.listRuns(tenant);
    expect(runs[0].status).toBe("pending_approval");
    await decideAutomationRun(tenant, runs[0].id, true, runs[0].bindingHash);
    runs = await store.listRuns(tenant);
    // Approved, executed, refused by the proposer allowlist: dead.
    expect(runs[0]).toMatchObject({
      status: "dead_letter", errorCode: "ACTION_PERMANENT",
    });
  });
});

describe("tenant-scoped sweep + overview", () => {
  it("one tenant's sweep never processes another tenant's work", async () => {
    const a = await tenantId("s5-tenant-a");
    const b = await tenantId("s5-tenant-b");
    for (const tenant of [a, b]) {
      const eventId = await ownEvent(tenant);
      await createAutomationRule(tenant, {
        name: "Mine", trigger: "guest.rsvp_confirmed",
        actionKind: "organizer_task", askFirst: false,
      });
      await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g1"));
    }
    await sweepMyAutomation(a);
    expect(await listAutomationInbox(a)).toHaveLength(1);
    expect(await listAutomationInbox(b)).toEqual([]);
    const overviewB = await automationOverview(b);
    // Overview sweeps B's own work, then reports it.
    expect(overviewB.counts.openInbox).toBe(1);
    // 1 authored rule + the 5 proactive defaults seeded by the sweep.
    expect(overviewB.rules).toHaveLength(6);
    expect(overviewB.runs.every((r) => r.tenantId === b)).toBe(true);
  });

  it("ask-first runs wait, approve executes, reject runs nothing", async () => {
    const tenant = await tenantId("s5-tenant-ask");
    const eventId = await ownEvent(tenant);
    await createAutomationRule(tenant, {
      name: "Ask me", trigger: "guest.rsvp_confirmed",
      actionKind: "organizer_task", askFirst: true,
    });
    await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g1"));
    await emitDomainEvent(system(tenant), confirmed(tenant, eventId, "g2"));
    const overview = await automationOverview(tenant);
    expect(overview.counts.waitingApproval).toBe(2);
    expect(await listAutomationInbox(tenant)).toEqual([]);
    const [first, second] = overview.runs
      .filter((r) => r.status === "pending_approval");
    // Wrong binding hash cannot approve.
    await expect(decideAutomationRun(tenant, first.id, true, "0".repeat(64)))
      .rejects.toMatchObject({ code: "APPROVAL_INVALID" });
    await decideAutomationRun(tenant, first.id, true, first.bindingHash);
    await decideAutomationRun(tenant, second.id, false, second.bindingHash);
    const inbox = await listAutomationInbox(tenant);
    expect(inbox).toHaveLength(1);
    const runs = await new DbAutomationStore().listRuns(tenant);
    expect(runs.map((r) => r.status).sort())
      .toEqual(["rejected", "succeeded"]);
  });
});

describe("worker retry / backoff / dead-letter (real worker, fake port)", () => {
  it("retryable failure backs off, then dead-letters at maxAttempts", async () => {
    const store = new MemoryAutomationStore();
    let clock = Date.parse("2026-12-18T00:00:00.000Z");
    const now = () => new Date(clock);
    const tenant = await tenantId("s5-tenant-retry");
    const engine = new AutomationEngine({
      store, now,
      port: { execute: async () => { throw new Error("boom"); } },
    });
    await engine.registerRule(human(tenant), {
      id: "flaky", tenantId: tenant, name: "Flaky", enabled: true,
      trigger: "guest.rsvp_confirmed", conditions: [],
      action: { kind: "organizer_task", taskKind: "follow-up", priority: "low" },
      capabilities: [], priority: 0, maxAttempts: 2, backoffBaseMs: 1_000,
    });
    await engine.ingest(system(tenant), {
      ...confirmed(tenant, "occ-1", "g1"),
      occurredAt: now().toISOString(),
    });
    const failing = {
      execute: async () => { throw new Error("boom"); },
    };
    let summary = await runAutomationWorkerOnce({
      store, port: failing, now, tenantId: tenant,
    });
    expect(summary.executed).toBe(1);
    let [run] = await store.listRuns(tenant);
    expect(run.status).toBe("failed_retry");
    expect(Date.parse(run.nextAttemptAt)).toBe(clock + 1_000);
    // Not due yet: sweep does nothing.
    summary = await runAutomationWorkerOnce({
      store, port: failing, now, tenantId: tenant,
    });
    expect(summary.executed).toBe(0);
    clock += 1_001;
    summary = await runAutomationWorkerOnce({
      store, port: failing, now, tenantId: tenant,
    });
    [run] = await store.listRuns(tenant);
    expect(run).toMatchObject({ status: "dead_letter", attempts: 2 });
    expect(summary.deadLetters).toBe(1);
  });
});
