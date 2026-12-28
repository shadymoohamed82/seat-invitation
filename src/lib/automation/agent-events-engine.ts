/**
 * Automation engine — the one path from a domain event to an
 * action. Order is fixed: flag -> tenant/actor -> catalog ->
 * idempotent outbox -> deterministic rules -> approval (sensitive
 * / propose_tool) -> action port -> audit. The engine imports no
 * domain function and no database; the port is its only exit, so
 * automation cannot bypass business rules, permissions, or the
 * agent runtime's own approval.
 */
import { randomUUID } from "node:crypto";
import { hashBinding } from "../agent-runtime";
import { agentAutomationEnabled, validateDomainEvent } from "./agent-events-catalog";
import {
  backoffMs, conditionsMatch, ruleRequiresApproval, sortRules, validateRule,
} from "./agent-events-rules";
import type { AutomationStore } from "./agent-events-store";
import {
  AutomationError, type AutomationActionPort, type AutomationActor,
  type AutomationAuditEntry, type AutomationRule, type AutomationRuleInput,
  type AutomationRun, type DomainEventInput, type OutboxRecord,
} from "./agent-events-types";

export interface AutomationEngineOptions {
  store: AutomationStore;
  port: AutomationActionPort;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  approvalTtlMs?: number;
}

const systemActor = (tenantId: string): AutomationActor =>
  ({ tenantId, actorId: "automation-engine", actorKind: "system" });

/** Bounded dispatch: a poison record dead-letters, never blocks. */
export const OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_BACKOFF_BASE_MS = 30_000;
/** Default sweep bound; the worker contract may pass a smaller one. */
export const AUTOMATION_BATCH_LIMIT = 100;

export class AutomationEngine {
  private now: () => Date;
  private ttl: number;
  constructor(private opts: AutomationEngineOptions) {
    this.now = opts.now ?? (() => new Date());
    this.ttl = opts.approvalTtlMs ?? 24 * 60 * 60 * 1000;
  }

  private guard(actor: AutomationActor): void {
    if (!agentAutomationEnabled(this.opts.env)) {
      throw new AutomationError("AUTOMATION_DISABLED", "agent automation is off");
    }
    if (!actor.tenantId?.trim() || !actor.actorId?.trim()) {
      throw new AutomationError("TENANT_REQUIRED", "tenant and actor are required");
    }
  }

  private async audit(
    actor: AutomationActor, subjectKind: AutomationAuditEntry["subjectKind"],
    subjectId: string, action: AutomationAuditEntry["action"], detail: string,
  ): Promise<void> {
    await this.opts.store.appendAudit({
      id: randomUUID(), tenantId: actor.tenantId, subjectKind, subjectId,
      action, actorId: actor.actorId, actorKind: actor.actorKind,
      detail, createdAt: this.now().toISOString(),
    });
  }

  /** Only a human authors automation; agents/system cannot. */
  async registerRule(actor: AutomationActor, input: AutomationRuleInput): Promise<AutomationRule> {
    this.guard(actor);
    if (actor.actorKind !== "human") {
      throw new AutomationError("ACTOR_FORBIDDEN", "only a human can create a rule");
    }
    if (input.tenantId !== actor.tenantId) {
      throw new AutomationError("TENANT_MISMATCH", "rule tenant must be the actor tenant");
    }
    const clean = validateRule(input);
    const at = this.now().toISOString();
    const rule: AutomationRule = { ...clean, createdBy: actor.actorId, createdAt: at, updatedAt: at };
    // Insert-only: a concurrent create of the same id is a
    // duplicate, never an overwrite of the winner's rule.
    if (!await this.opts.store.insertRule(rule)) {
      throw new AutomationError("RULE_DUPLICATE", `rule already exists: ${clean.id}`);
    }
    await this.audit(actor, "rule", rule.id, "rule_registered",
      `trigger=${rule.trigger} enabled=${rule.enabled} approval=${ruleRequiresApproval(rule)}`);
    return rule;
  }

  /** The kill switch: disabling also stops already-queued runs. */
  async setRuleEnabled(actor: AutomationActor, ruleId: string, enabled: boolean): Promise<AutomationRule> {
    this.guard(actor);
    if (actor.actorKind !== "human") {
      throw new AutomationError("ACTOR_FORBIDDEN", "only a human can change a rule");
    }
    const rule = await this.opts.store.getRule(actor.tenantId, ruleId);
    if (!rule) throw new AutomationError("RULE_NOT_FOUND", "rule not found");
    rule.enabled = enabled;
    rule.updatedAt = this.now().toISOString();
    await this.opts.store.putRule(rule);
    await this.audit(actor, "rule", rule.id, enabled ? "rule_enabled" : "rule_disabled", `enabled=${enabled}`);
    return rule;
  }

  /**
   * Record a domain event in the outbox. Agents cannot forge
   * events; the producer is the domain (system) or a human.
   * Same tenant+key+hash replays; same key, different event is
   * a conflict. Ingest never evaluates rules or acts inline.
   */
  async ingest(
    actor: AutomationActor, input: DomainEventInput,
  ): Promise<{ record: OutboxRecord; replayed: boolean }> {
    this.guard(actor);
    if (actor.actorKind === "agent") {
      throw new AutomationError("ACTOR_FORBIDDEN", "agents cannot emit domain events");
    }
    if (input.tenantId !== actor.tenantId) {
      throw new AutomationError("TENANT_MISMATCH", "event tenant must be the actor tenant");
    }
    const payload = validateDomainEvent(input);
    const payloadHash = hashBinding({
      tenantId: input.tenantId, type: input.type, version: input.version,
      occasionId: input.occasionId, payload,
    });
    const prior = await this.opts.store.findOutboxByIdempotency(
      input.tenantId, input.idempotencyKey,
    );
    if (prior) {
      if (prior.payloadHash !== payloadHash) {
        throw new AutomationError("IDEMPOTENCY_CONFLICT", "key already used with a different event");
      }
      await this.audit(actor, "outbox", prior.id, "event_replayed", `hash=${payloadHash.slice(0, 12)}`);
      return { record: prior, replayed: true };
    }
    const at = this.now().toISOString();
    const record: OutboxRecord = {
      ...input, payload, id: randomUUID(), payloadHash, status: "pending",
      attempts: 0, nextAttemptAt: at, lastErrorCode: null, createdAt: at, updatedAt: at,
    };
    try {
      await this.opts.store.putOutbox(record);
    } catch (err) {
      // Concurrent emit won the UNIQUE(tenant, key) anchor between
      // our lookup and insert: same hash is a replay, a different
      // event under the key stays a conflict. Never a second row.
      if (!(err instanceof AutomationError)
        || err.code !== "IDEMPOTENCY_CONFLICT") throw err;
      const winner = await this.opts.store.findOutboxByIdempotency(
        input.tenantId, input.idempotencyKey);
      if (!winner || winner.payloadHash !== payloadHash) throw err;
      await this.audit(actor, "outbox", winner.id, "event_replayed",
        `hash=${payloadHash.slice(0, 12)}`);
      return { record: winner, replayed: true };
    }
    await this.audit(actor, "outbox", record.id, "event_ingested",
      `type=${record.type} hash=${payloadHash.slice(0, 12)}`);
    return { record, replayed: false };
  }

  /**
   * Worker sweep: evaluate due outbox records into runs, then
   * execute due runs. Safe to call repeatedly and after a crash —
   * run ids are deterministic per (record, rule) and the port
   * dedupes by idempotency key. Flag off: refuses, acts on nothing.
   */
  async processDue(
    limit: number = AUTOMATION_BATCH_LIMIT,
    tenantId?: string,
  ): Promise<{ dispatched: number; executed: number; held: number }> {
    if (!agentAutomationEnabled(this.opts.env)) {
      throw new AutomationError("AUTOMATION_DISABLED", "agent automation is off");
    }
    const batch = Math.max(0, Math.min(limit, AUTOMATION_BATCH_LIMIT));
    let dispatched = 0; let held = 0;
    for (const record of await this.opts.store.listDueOutbox(
      this.now().toISOString(), batch, tenantId)) {
      // Claim first (pending -> dispatching, one conditional
      // write): a concurrent worker loses the claim and skips, so
      // a record is evaluated by exactly one worker. A crash
      // mid-evaluation leaves the claim for recoverStale; runs
      // already created dedupe on re-evaluation.
      const claimed: OutboxRecord = {
        ...record, status: "dispatching", attempts: record.attempts + 1,
        updatedAt: this.now().toISOString(),
      };
      if (!await this.opts.store.transitionOutbox(claimed, ["pending"])) {
        continue;
      }
      try {
        held += await this.evaluate(claimed);
      } catch (err) {
        // One poison record must not block the queue: back off
        // deterministically, dead-letter when attempts run out,
        // and keep sweeping the rest of the batch.
        const code = err instanceof AutomationError ? err.code : "ACTION_FAILED";
        const dead = claimed.attempts >= OUTBOX_MAX_ATTEMPTS;
        const retry: OutboxRecord = {
          ...claimed,
          status: dead ? "dead_letter" : "pending",
          lastErrorCode: code,
          nextAttemptAt: new Date(this.now().getTime()
            + backoffMs(OUTBOX_BACKOFF_BASE_MS, claimed.attempts)).toISOString(),
          updatedAt: this.now().toISOString(),
        };
        if (await this.opts.store.transitionOutbox(retry, ["dispatching"])) {
          await this.audit(systemActor(record.tenantId), "outbox", record.id,
            dead ? "event_dead_letter" : "event_dispatch_failed",
            `attempt=${claimed.attempts} code=${code}`);
        }
        continue;
      }
      const done: OutboxRecord = {
        ...claimed, status: "dispatched", lastErrorCode: null,
        updatedAt: this.now().toISOString(),
      };
      if (!await this.opts.store.transitionOutbox(done, ["dispatching"])) {
        continue; // recovered/reclaimed elsewhere; runs dedupe anyway
      }
      await this.audit(systemActor(record.tenantId), "outbox", record.id,
        "event_dispatched", `type=${record.type} hash=${record.payloadHash.slice(0, 12)}`);
      dispatched += 1;
    }
    await this.expireStaleApprovals(batch, tenantId);
    let executed = 0;
    for (const run of await this.opts.store.listDueRuns(
      this.now().toISOString(), batch, tenantId)) {
      try {
        if (await this.execute(run)) executed += 1;
      } catch (err) {
        // Poison isolation, the outbox precedent: one run whose
        // rule/audit/store read throws backs off (or dead-letters
        // when attempts run out) and the rest of the batch still
        // executes. Failure is recorded, never fake success; a
        // run already claimed/succeeded elsewhere is untouched
        // because the recording write is CAS from queued/retry.
        await this.recordRunFailure(run, err).catch(() => {});
      }
    }
    return { dispatched, executed, held };
  }

  private async evaluate(record: OutboxRecord): Promise<number> {
    const rules = sortRules(await this.opts.store.listRules(record.tenantId))
      .filter((r) => r.enabled && r.trigger === record.type
        && conditionsMatch(r.conditions, record.payload));
    let held = 0;
    for (const rule of rules) {
      const idempotencyKey = `${record.id}:${rule.id}`;
      if (await this.opts.store.findRunByIdempotency(record.tenantId, idempotencyKey)) continue;
      const at = this.now().toISOString();
      const needsApproval = ruleRequiresApproval(rule);
      const run: AutomationRun = {
        id: `run_${hashBinding({ tenantId: record.tenantId, idempotencyKey }).slice(0, 32)}`,
        tenantId: record.tenantId, occasionId: record.occasionId,
        outboxId: record.id, ruleId: rule.id, eventType: record.type,
        action: rule.action,
        bindingHash: hashBinding({
          tenantId: record.tenantId, outboxId: record.id,
          ruleId: rule.id, action: rule.action,
        }),
        status: needsApproval ? "pending_approval" : "queued",
        requiresApproval: needsApproval,
        approval: needsApproval ? {
          requestedAt: at,
          expiresAt: new Date(this.now().getTime() + this.ttl).toISOString(),
          decidedBy: null, decision: "pending", decidedAt: null, consumedAt: null,
        } : null,
        attempts: 0, maxAttempts: rule.maxAttempts, backoffBaseMs: rule.backoffBaseMs,
        nextAttemptAt: at, idempotencyKey, resultRef: null, errorCode: null,
        createdAt: at, updatedAt: at,
      };
      // Insert-only: a lease-recovered re-evaluation racing the
      // original worker can never resurrect a decided run.
      if (!await this.opts.store.insertRun(run)) continue;
      const actor = systemActor(record.tenantId);
      await this.audit(actor, "run", run.id, "run_created",
        `rule=${rule.id} kind=${rule.action.kind} hash=${run.bindingHash.slice(0, 12)}`);
      if (needsApproval) {
        held += 1;
        await this.audit(actor, "run", run.id, "approval_requested",
          `expires=${run.approval!.expiresAt}`);
      }
    }
    return held;
  }

  /**
   * Human decision on a held run. What-you-see-is-what-you-approve:
   * the caller must send the run's binding hash back. Approving
   * only queues the draft/task/proposal — it never sends and
   * never executes a tool. The rule's human author may approve:
   * the untrusted proposer here is the automation, not the human.
   */
  async decideRun(
    actor: AutomationActor, runId: string, approve: boolean, bindingHash: string,
  ): Promise<AutomationRun> {
    this.guard(actor);
    const run = await this.mustRun(actor, runId);
    if (actor.actorKind !== "human") {
      throw new AutomationError("APPROVAL_HUMAN_ONLY", "only a human can approve");
    }
    if (run.status !== "pending_approval" || !run.approval) {
      throw new AutomationError("RUN_STATE", `run is ${run.status}`);
    }
    if (bindingHash !== run.bindingHash) {
      throw new AutomationError("APPROVAL_INVALID", "approval does not bind this run");
    }
    if (this.now().getTime() > Date.parse(run.approval.expiresAt)) {
      run.approval.decision = "expired";
      run.status = "expired";
      await this.transitionOrState(run, ["pending_approval"]);
      await this.audit(actor, "run", run.id, "approval_expired", `hash=${run.bindingHash.slice(0, 12)}`);
      throw new AutomationError("APPROVAL_EXPIRED", "approval window has passed");
    }
    run.approval.decision = approve ? "approved" : "rejected";
    run.approval.decidedBy = actor.actorId;
    run.approval.decidedAt = this.now().toISOString();
    run.status = approve ? "queued" : "rejected";
    run.nextAttemptAt = this.now().toISOString();
    await this.transitionOrState(run, ["pending_approval"]);
    await this.audit(actor, "run", run.id,
      approve ? "approval_approved" : "approval_rejected", `by=${actor.actorId}`);
    return run;
  }

  async cancelRun(actor: AutomationActor, runId: string): Promise<AutomationRun> {
    this.guard(actor);
    if (actor.actorKind !== "human") {
      throw new AutomationError("ACTOR_FORBIDDEN", "only a human can cancel a run");
    }
    const run = await this.mustRun(actor, runId);
    if (!["queued", "pending_approval", "failed_retry"].includes(run.status)) {
      throw new AutomationError("RUN_STATE", `run is ${run.status}`);
    }
    run.status = "cancelled";
    await this.transitionOrState(
      run, ["queued", "pending_approval", "failed_retry"]);
    await this.audit(actor, "run", run.id, "run_cancelled", `hash=${run.bindingHash.slice(0, 12)}`);
    return run;
  }

  /**
   * Crash recovery: runs a dead worker left "running" past the
   * lease requeue with attempts preserved. The port dedupes by
   * idempotency key, so a half-committed draft is not duplicated.
   */
  async recoverStale(leaseMs = 5 * 60 * 1000, tenantId?: string): Promise<number> {
    if (!agentAutomationEnabled(this.opts.env)) {
      throw new AutomationError("AUTOMATION_DISABLED", "agent automation is off");
    }
    let recovered = 0;
    // Outbox claims a dead worker left `dispatching` past the
    // lease return to pending; evaluation dedupes any runs the
    // dead worker already created, so nothing fires twice.
    for (const record of await this.opts.store.listDispatchingOutbox()) {
      if (tenantId !== undefined && record.tenantId !== tenantId) continue;
      if (this.now().getTime() - Date.parse(record.updatedAt) < leaseMs) continue;
      const requeued: OutboxRecord = {
        ...record, status: "pending",
        nextAttemptAt: this.now().toISOString(),
        updatedAt: this.now().toISOString(),
      };
      if (!await this.opts.store.transitionOutbox(requeued, ["dispatching"])) {
        continue;
      }
      recovered += 1;
      await this.audit(systemActor(record.tenantId), "outbox", record.id,
        "event_recovered",
        `attempts=${record.attempts} hash=${record.payloadHash.slice(0, 12)}`);
    }
    for (const run of await this.opts.store.listRunningRuns()) {
      if (tenantId !== undefined && run.tenantId !== tenantId) continue;
      if (this.now().getTime() - Date.parse(run.updatedAt) < leaseMs) continue;
      run.status = "queued";
      run.nextAttemptAt = this.now().toISOString();
      run.updatedAt = this.now().toISOString();
      if (run.approval) run.approval.consumedAt = null;
      if (!await this.opts.store.transitionRun(run, ["running"])) continue;
      await this.audit(systemActor(run.tenantId), "run", run.id, "run_recovered",
        `attempts=${run.attempts} hash=${run.bindingHash.slice(0, 12)}`);
      recovered += 1;
    }
    return recovered;
  }

  async getRun(actor: AutomationActor, runId: string): Promise<AutomationRun> {
    this.guard(actor);
    return this.mustRun(actor, runId);
  }
  async listRuns(actor: AutomationActor): Promise<AutomationRun[]> {
    this.guard(actor);
    return this.opts.store.listRuns(actor.tenantId);
  }
  async listOutbox(actor: AutomationActor): Promise<OutboxRecord[]> {
    this.guard(actor);
    return this.opts.store.listOutbox(actor.tenantId);
  }
  /** This tenant's dead letters only — visibility, never a retry. */
  async listDeadLetters(actor: AutomationActor) {
    this.guard(actor);
    const dead = await this.opts.store.listDeadLetters();
    return {
      outbox: dead.outbox.filter((r) => r.tenantId === actor.tenantId),
      runs: dead.runs.filter((r) => r.tenantId === actor.tenantId),
    };
  }
  async listAudit(actor: AutomationActor, subjectId?: string): Promise<AutomationAuditEntry[]> {
    this.guard(actor);
    return this.opts.store.listAudit(actor.tenantId, subjectId);
  }

  private async mustRun(actor: AutomationActor, runId: string): Promise<AutomationRun> {
    const run = await this.opts.store.getRun(actor.tenantId, runId);
    if (!run) throw new AutomationError("RUN_NOT_FOUND", "run not found");
    return run;
  }

  /**
   * Human decisions are compare-and-swap from the status the
   * human saw: a cancel racing execution (or an approve racing
   * a cancel) loses with RUN_STATE instead of unconditionally
   * overwriting the winner — a succeeded run is never rewritten
   * cancelled, and a cancelled run never executes.
   */
  private async transitionOrState(
    run: AutomationRun,
    expected: readonly AutomationRun["status"][],
  ): Promise<void> {
    run.updatedAt = this.now().toISOString();
    if (!await this.opts.store.transitionRun(run, expected)) {
      const current = await this.opts.store.getRun(run.tenantId, run.id);
      throw new AutomationError(
        "RUN_STATE", `run is ${current?.status ?? "missing"}`);
    }
  }

  /** Approval windows are deadlines: a sweep materializes expiry
   *  (CAS + audit) so waiting counts never promise a decision
   *  the organizer can no longer make. */
  private async expireStaleApprovals(
    batch: number, tenantId?: string,
  ): Promise<void> {
    const stale = await this.opts.store.listExpiredApprovalRuns(
      this.now().toISOString(), batch, tenantId);
    for (const run of stale) {
      if (!run.approval) continue;
      run.approval.decision = "expired";
      run.status = "expired";
      run.updatedAt = this.now().toISOString();
      if (!await this.opts.store.transitionRun(run, ["pending_approval"])) {
        continue; // decided concurrently; that decision stands
      }
      await this.audit(systemActor(run.tenantId), "run", run.id,
        "approval_expired", `hash=${run.bindingHash.slice(0, 12)}`);
    }
  }

  /** Record an infrastructure failure against a due run. */
  private async recordRunFailure(
    run: AutomationRun, err: unknown,
  ): Promise<void> {
    const code = err instanceof AutomationError ? err.code : "ACTION_FAILED";
    // Each failed sweep counts one attempt, so a permanently
    // poison run dead-letters instead of heading every sweep
    // forever. (If the claim already persisted, the CAS below
    // refuses and this increment is never written.)
    run.attempts += 1;
    run.errorCode = code;
    const dead = run.attempts >= run.maxAttempts;
    run.status = dead ? "dead_letter" : "failed_retry";
    run.nextAttemptAt = new Date(
      this.now().getTime() + backoffMs(run.backoffBaseMs, run.attempts),
    ).toISOString();
    if (run.approval) run.approval.consumedAt = null;
    run.updatedAt = this.now().toISOString();
    if (await this.opts.store.transitionRun(
      run, ["queued", "failed_retry"])) {
      await this.audit(systemActor(run.tenantId), "run", run.id,
        dead ? "execution_dead_letter" : "execution_failed",
        `attempt=${run.attempts} code=${code} next=${run.nextAttemptAt}`);
    }
  }

  private async execute(run: AutomationRun): Promise<boolean> {
    const actor = systemActor(run.tenantId);
    // Kill switch + approval re-checked at execution, not only at
    // creation: disabling a rule or losing its approval stops work.
    const rule = await this.opts.store.getRule(run.tenantId, run.ruleId);
    if (!rule?.enabled) {
      run.status = "cancelled";
      run.updatedAt = this.now().toISOString();
      if (!await this.opts.store.transitionRun(
        run, ["queued", "failed_retry"])) return false;
      await this.audit(actor, "run", run.id, "execution_denied", "rule disabled or missing");
      return false;
    }
    if (run.requiresApproval) {
      const a = run.approval;
      if (!a || a.decision !== "approved" || a.consumedAt) {
        // Unreachable through decideRun; a tampered/legacy row is
        // cancelled, never executed, and never blocks the sweep.
        run.status = "cancelled";
        run.errorCode = "APPROVAL_REQUIRED";
        run.updatedAt = this.now().toISOString();
        if (!await this.opts.store.transitionRun(
          run, ["queued", "failed_retry"])) return false;
        await this.audit(actor, "run", run.id, "execution_denied", "approval missing/invalid/consumed");
        return false;
      }
      a.consumedAt = this.now().toISOString();
    }
    // Execution claim: exactly one worker moves queued/retry ->
    // running (approval consumption rides the same write). The
    // loser skips; the port is never called twice for one claim,
    // and its idempotency key covers the crash-after-commit gap.
    run.status = "running";
    run.attempts += 1;
    run.updatedAt = this.now().toISOString();
    if (!await this.opts.store.transitionRun(
      run, ["queued", "failed_retry"])) return false;
    // Kill-switch recheck after the claim, immediately before
    // the port: a disable that landed after the first read
    // still stops the action. (A disable during the port call
    // itself cannot un-start it; the port dedupes by key.)
    const recheck = await this.opts.store.getRule(run.tenantId, run.ruleId);
    if (!recheck?.enabled) {
      run.status = "cancelled";
      run.updatedAt = this.now().toISOString();
      if (!await this.opts.store.transitionRun(run, ["running"])) return false;
      await this.audit(actor, "run", run.id, "execution_denied", "rule disabled or missing");
      return false;
    }
    await this.audit(actor, "run", run.id, "execution_started",
      `attempt=${run.attempts} hash=${run.bindingHash.slice(0, 12)}`);
    try {
      const { ref } = await this.opts.port.execute(
        {
          tenantId: run.tenantId, occasionId: run.occasionId, runId: run.id,
          idempotencyKey: run.idempotencyKey, eventType: run.eventType,
        },
        run.action,
      );
      run.status = "succeeded";
      run.resultRef = ref;
      run.errorCode = null;
      run.updatedAt = this.now().toISOString();
      if (await this.opts.store.transitionRun(run, ["running"])) {
        await this.audit(actor, "run", run.id, "execution_succeeded", `attempt=${run.attempts}`);
      }
    } catch (err) {
      const permanent = err instanceof AutomationError && !err.retryable;
      run.errorCode = err instanceof AutomationError ? err.code : "ACTION_FAILED";
      if (permanent || run.attempts >= run.maxAttempts) {
        run.status = "dead_letter";
        run.updatedAt = this.now().toISOString();
        if (await this.opts.store.transitionRun(run, ["running"])) {
          await this.audit(actor, "run", run.id, "execution_dead_letter",
            `attempt=${run.attempts} code=${run.errorCode}`);
        }
      } else {
        run.status = "failed_retry";
        run.nextAttemptAt = new Date(
          this.now().getTime() + backoffMs(run.backoffBaseMs, run.attempts),
        ).toISOString();
        // The approval authorized this exact action; a retry of
        // the same run is not new work, so it is not re-consumed
        // as a fresh decision — consumedAt resets for the retry
        // and is set again when that attempt starts.
        if (run.approval) run.approval.consumedAt = null;
        run.updatedAt = this.now().toISOString();
        if (await this.opts.store.transitionRun(run, ["running"])) {
          await this.audit(actor, "run", run.id, "execution_failed",
            `attempt=${run.attempts} code=${run.errorCode} next=${run.nextAttemptAt}`);
        }
      }
    }
    return true;
  }
}
