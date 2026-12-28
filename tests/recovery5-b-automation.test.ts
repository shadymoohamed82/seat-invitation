/**
 * Recovery5 Lane B — automation core defects, fail-first.
 * No automatic sending; approval exactness; poison isolation;
 * deadline/count honesty. Memory store for engine races, real DB
 * for reminder sweep + overview counts.
 */
import {
  afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi,
} from "vitest";
import {
  AutomationEngine, DbAutomationStore, MemoryAutomationStore,
  type AutomationActor, type AutomationRuleInput,
  type AutomationRun, type DomainEventInput,
} from "@/lib/automation";
import { sweepProactiveReminders } from
  "@/lib/automation/reminder-defaults";
import { automationOverview, preparedWaitingCounts } from
  "@/lib/automation/automation-service";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { makeEvent, useTempDb } from "./setup";

const human: AutomationActor =
  { tenantId: "tenant-a", actorId: "owner-1", actorKind: "human" };
const system: AutomationActor =
  { tenantId: "tenant-a", actorId: "domain", actorKind: "system" };
const NOW = new Date("2026-12-28T12:00:00.000Z");
const H = 3600_000;

const rule = (over: Partial<AutomationRuleInput> = {}): AutomationRuleInput => ({
  id: "chase-pending", tenantId: "tenant-a", name: "Chase pending",
  enabled: true, trigger: "guest.rsvp_confirmed", conditions: [],
  action: { kind: "organizer_task", taskKind: "review-counts", priority: "normal" },
  capabilities: [], priority: 10, maxAttempts: 3, backoffBaseMs: 1_000,
  ...over,
});
const event = (over: Partial<DomainEventInput> = {}): DomainEventInput => ({
  type: "guest.rsvp_confirmed", version: 1, tenantId: "tenant-a",
  occasionId: "occ-1", idempotencyKey: "evt-1",
  occurredAt: NOW.toISOString(),
  payload: { guestId: "guest-9", confirmedCount: 42 },
  ...over,
});

/** Memory store whose first putRun waits for a manual release. */
class GatedStore extends MemoryAutomationStore {
  gate: Promise<void> | null = null;
  release: () => void = () => {};
  arm() {
    this.gate = new Promise<void>((r) => { this.release = r; });
  }
  async putRun(run: AutomationRun): Promise<void> {
    if (this.gate) {
      const g = this.gate; this.gate = null; await g;
    }
    return super.putRun(run);
  }
  async transitionRun(
    run: AutomationRun,
    expected: Parameters<MemoryAutomationStore["transitionRun"]>[1],
  ): Promise<boolean> {
    if (this.gate) {
      const g = this.gate; this.gate = null; await g;
    }
    return super.transitionRun(run, expected);
  }
}

function fixture(store = new MemoryAutomationStore()) {
  const calls: string[] = [];
  const engine = new AutomationEngine({
    store, env: { AGENT_AUTOMATION: "on" }, now: () => NOW,
    approvalTtlMs: 60_000,
    port: {
      execute: async (ctx) => {
        calls.push(ctx.idempotencyKey);
        return { ref: `ref-${calls.length}` };
      },
    },
  });
  return { store, engine, calls };
}

describe("run decision races (CAS, never unconditional overwrite)", () => {
  it("cancel racing execution never rewrites a succeeded run", async () => {
    const store = new GatedStore();
    const f = fixture(store);
    await f.engine.registerRule(human, rule());
    await f.engine.ingest(system, event());
    // Dispatch only: evaluate creates the queued run; execute in
    // the same sweep would finish it, so gate via a second event
    // is unnecessary — processDue creates + executes. Instead
    // create the run, then requeue it by hand for the race.
    await f.engine.processDue();
    const [done] = await store.listRuns("tenant-a");
    await store.putRun({ ...done, status: "queued", resultRef: null, attempts: 0 });
    f.calls.length = 0;
    store.arm();
    const cancel = f.engine.cancelRun(human, done.id)
      .then(() => "cancelled", () => "refused");
    await new Promise((r) => setTimeout(r, 10));
    const sweep = f.engine.processDue();
    await new Promise((r) => setTimeout(r, 10));
    store.release();
    const [cancelResult] = await Promise.all([cancel, sweep]);
    const [final] = await store.listRuns("tenant-a");
    // Invariant: state and side effect agree. A cancelled run
    // never executed; a succeeded run is never rewritten.
    if (final.status === "cancelled") {
      expect(f.calls).toEqual([]);
      expect(cancelResult).toBe("cancelled");
    } else {
      expect(final.status).toBe("succeeded");
      expect(f.calls).toHaveLength(1);
      expect(cancelResult).toBe("refused");
    }
  });

  it("approve racing cancel: exactly one decision wins", async () => {
    const store = new GatedStore();
    const f = fixture(store);
    await f.engine.registerRule(human, rule({ capabilities: ["approval"] }));
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    const [held] = await store.listRuns("tenant-a");
    expect(held.status).toBe("pending_approval");
    store.arm();
    const approve = f.engine.decideRun(human, held.id, true, held.bindingHash)
      .then(() => "approved", () => "refused");
    await new Promise((r) => setTimeout(r, 10));
    const cancel = f.engine.cancelRun(human, held.id)
      .then(() => "cancelled", () => "refused");
    await new Promise((r) => setTimeout(r, 10));
    store.release();
    const results = await Promise.all([approve, cancel]);
    expect(results.filter((r) => r !== "refused")).toHaveLength(1);
    const [final] = await store.listRuns("tenant-a");
    expect(final.status).toBe(
      results[0] === "approved" ? "queued" : "cancelled");
  });
});

describe("poison isolation", () => {
  it("one run whose rule read throws does not block the batch", async () => {
    class PoisonStore extends MemoryAutomationStore {
      async getRule(tenantId: string, ruleId: string) {
        if (ruleId === "poison-rule") throw new Error("corrupt rule row");
        return super.getRule(tenantId, ruleId);
      }
    }
    const store = new PoisonStore();
    const f = fixture(store);
    await f.engine.registerRule(human, rule({ id: "poison-rule", priority: 1 }));
    await f.engine.registerRule(human, rule({ id: "good-rule", priority: 2 }));
    await f.engine.ingest(system, event());
    const out = await f.engine.processDue();
    expect(out.executed).toBe(1);
    expect(f.calls).toHaveLength(1);
    const runs = await store.listRuns("tenant-a");
    const good = runs.find((r) => r.ruleId === "good-rule")!;
    const poison = runs.find((r) => r.ruleId === "poison-rule")!;
    expect(good.status).toBe("succeeded");
    // Bounded, honest: backed off for retry or dead-lettered,
    // never silently left due to block every future sweep head.
    expect(["failed_retry", "dead_letter"]).toContain(poison.status);
    expect(poison.errorCode).toBeTruthy();
  });
});

describe("kill switch at execution", () => {
  it("disabling after the first rule read still stops the port", async () => {
    class FlipStore extends MemoryAutomationStore {
      reads = 0;
      async getRule(tenantId: string, ruleId: string) {
        const r = await super.getRule(tenantId, ruleId);
        if (r && ruleId === "chase-pending") {
          this.reads += 1;
          // First read (pre-claim check) sees enabled; the rule
          // is disabled before execution actually starts.
          if (this.reads > 1) return { ...r, enabled: false };
        }
        return r;
      }
    }
    const store = new FlipStore();
    const f = fixture(store);
    await f.engine.registerRule(human, rule());
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    expect(f.calls).toEqual([]);
    const [run] = await store.listRuns("tenant-a");
    expect(run.status).toBe("cancelled");
  });
});

describe("approval deadline honesty", () => {
  it("a sweep expires a stale pending approval, audited", async () => {
    const store = new MemoryAutomationStore();
    let clock = NOW.getTime();
    const engine = new AutomationEngine({
      store, env: { AGENT_AUTOMATION: "on" },
      now: () => new Date(clock), approvalTtlMs: 60_000,
      port: { execute: async () => ({ ref: "x" }) },
    });
    await engine.registerRule(human, rule({ capabilities: ["approval"] }));
    await engine.ingest(system, event());
    await engine.processDue();
    clock += 61_000;
    await engine.processDue();
    const [run] = await store.listRuns("tenant-a");
    expect(run.status).toBe("expired");
    expect(run.approval?.decision).toBe("expired");
    const audit = await store.listAudit("tenant-a", run.id);
    expect(audit.map((a) => a.action)).toContain("approval_expired");
  });
});

// ---- DB-backed: reminder poison + overview counts ----
let seq = 0;
async function tenant(label: string): Promise<string> {
  const { account } = await createAccount(
    `${label}-${seq++}@example.test`, "correct-horse-battery");
  return account.id;
}
async function ownedEvent(accountId: string, date: string): Promise<string> {
  const ev = await makeEvent();
  await (await getDb()).prepare(
    `UPDATE events SET owner_account_id = ?, date = ?,
       door_mode = 'name-list' WHERE id = ?`,
  ).run(accountId, date, ev.id);
  await (await getDb()).prepare(
    `INSERT INTO guests (id, event_id, name, party_size, token,
       entry_code, status, mode, source, approved, created_at)
     VALUES (?, ?, 'Guest', 1, ?, ?, 'INVITED', 'private', 'host', 1, ?)`,
  ).run(`g-${seq}`, ev.id, `tok-${seq}`, `code-${seq}`, NOW.toISOString());
  seq += 1;
  return ev.id;
}

describe("reminder sweep + overview (DB)", () => {
  beforeAll(async () => { await useTempDb(); });
  afterAll(async () => { await __setDbForTests(null); await closeDb(); });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => { vi.useRealTimers(); });

  it("one poison occasion does not block other tenants' reminders", async () => {
    const poisonTenant = await tenant("poison");
    const goodTenant = await tenant("good");
    const soon = new Date(NOW.getTime() + 24 * H).toISOString();
    const poisonEvent = await ownedEvent(poisonTenant, soon);
    const goodEvent = await ownedEvent(goodTenant, soon);
    // Corrupt/legacy outbox row squatting on the reminder key with
    // a different payload hash: emit for that occasion conflicts.
    const store = new DbAutomationStore();
    await store.putOutbox({
      id: "poison-outbox", tenantId: poisonTenant,
      occasionId: poisonEvent, type: "reminder.awaiting_reply",
      version: 1,
      idempotencyKey: `reminder.awaiting_reply:${poisonEvent}:final`,
      occurredAt: NOW.toISOString(), payload: {}, payloadHash: "deadbeef",
      status: "dispatched", attempts: 1, nextAttemptAt: NOW.toISOString(),
      lastErrorCode: null, createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    const summary = await sweepProactiveReminders({ now: () => NOW });
    expect(summary.failed).toBe(1);
    const goodOutbox = await store.listOutbox(goodTenant);
    expect(goodOutbox.some(
      (r) => r.occasionId === goodEvent
        && r.type === "reminder.awaiting_reply")).toBe(true);
  });

  it("overview counts are true counts; waiting runs stay reachable", async () => {
    const account = await tenant("counts");
    const store = new DbAutomationStore();
    const db = await getDb();
    for (let i = 0; i < 55; i += 1) {
      await db.prepare(
        `INSERT INTO automation_inbox (id, tenant_id, occasion_id,
           run_id, event_type, kind, detail_slug, priority, channel,
           status, idempotency_key, created_at, updated_at)
         VALUES (?, ?, NULL, ?, 'guest.rsvp_confirmed',
           'organizer_task', 'review-counts', 'normal', NULL, 'open',
           ?, ?, ?)`,
      ).run(`inbox-${i}`, account, `run-x-${i}`, `key-${i}`,
        NOW.toISOString(), NOW.toISOString());
    }
    const baseRun = (over: Partial<AutomationRun>): AutomationRun => ({
      id: "run-base", tenantId: account, occasionId: null,
      outboxId: "out-x", ruleId: "rule-x",
      eventType: "guest.rsvp_confirmed",
      action: { kind: "organizer_task", taskKind: "review-counts", priority: "normal" },
      bindingHash: "a".repeat(64), status: "succeeded",
      requiresApproval: false, approval: null, attempts: 1,
      maxAttempts: 3, backoffBaseMs: 1000,
      nextAttemptAt: NOW.toISOString(), idempotencyKey: "k-base",
      resultRef: "inbox:1", errorCode: null,
      createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(),
      ...over,
    });
    // Oldest run waits for approval; 35 newer succeeded runs must
    // not push it out of the reachable waiting list.
    await store.putRun(baseRun({
      id: "run-waiting", idempotencyKey: "k-waiting",
      status: "pending_approval", requiresApproval: true,
      createdAt: new Date(NOW.getTime() - 10 * H).toISOString(),
      approval: {
        requestedAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + 10 * H).toISOString(),
        decidedBy: null, decision: "pending", decidedAt: null,
        consumedAt: null,
      },
    }));
    for (let i = 0; i < 35; i += 1) {
      await store.putRun(baseRun({
        id: `run-done-${i}`, idempotencyKey: `k-done-${i}`,
        createdAt: new Date(NOW.getTime() - i * 1000).toISOString(),
      }));
    }
    const overview = await automationOverview(account);
    expect(overview.counts.openInbox).toBe(55);
    expect(overview.counts.waitingApproval).toBe(1);
    expect(overview.runs.some((r) => r.id === "run-waiting")).toBe(true);
    const prepared = await preparedWaitingCounts(account);
    expect(prepared).toEqual({ waitingApproval: 1, openInbox: 55 });
  });

  it("prepared counts never count an expired approval as waiting", async () => {
    const account = await tenant("expired");
    const store = new DbAutomationStore();
    await store.putRun({
      id: "run-expired", tenantId: account, occasionId: null,
      outboxId: "out-y", ruleId: "rule-y",
      eventType: "guest.rsvp_confirmed",
      action: { kind: "organizer_task", taskKind: "review-counts", priority: "normal" },
      bindingHash: "b".repeat(64), status: "pending_approval",
      requiresApproval: true, attempts: 0, maxAttempts: 3,
      backoffBaseMs: 1000, nextAttemptAt: NOW.toISOString(),
      idempotencyKey: "k-expired", resultRef: null, errorCode: null,
      createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(),
      approval: {
        requestedAt: new Date(NOW.getTime() - 48 * H).toISOString(),
        expiresAt: new Date(NOW.getTime() - 24 * H).toISOString(),
        decidedBy: null, decision: "pending", decidedAt: null,
        consumedAt: null,
      },
    });
    expect(await preparedWaitingCounts(account))
      .toEqual({ waitingApproval: 0, openInbox: 0 });
  });
});
