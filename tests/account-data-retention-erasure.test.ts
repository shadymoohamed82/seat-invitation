/**
 * Privacy slice B — retention + erasure completeness.
 * Checks first:
 * - Every table in the backup inventory has a named erasure
 *   disposition (a new table cannot silently retain client data).
 * - Execution deletes/scrubs what slice B found surviving:
 *   deleted-guest snapshots, agent tasks/approvals, automation
 *   rules/outbox/runs, client labels, activation rows at account
 *   scope, invites bound to the erased email; audit/support/
 *   accounting trails retained with free text scrubbed and
 *   tenant/actor anonymised; foreign rows untouched.
 * - No seeded secret string survives anywhere in the database.
 * - r2: photo objects: orphan refs deleted post-commit, shared
 *   refs kept, disabled storage counted failed (never "deleted").
 * - Retention windows are constants with due/cutoff helpers;
 *   no auto-delete job is flipped by this slice.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, rows } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { BACKUP_TABLES } from "@/lib/backup-tables";
import {
  ERASURE_COVERAGE, RETENTION_WINDOWS_DAYS, deleteOrphanPhotoObjects,
  executeErasureRequest, erasurePreview, isRetentionDue,
  requestErasure, retentionCutoffIso, reviewErasureRequest,
} from "@/features/account-data";
import { makeEvent, useTempDb } from "./setup";

const SECRET = "SECRET-CLIENT-DATA-7f3a";
const R2_REF = `r2:photos/${"a".repeat(64)}.jpg`;

beforeEach(async () => { await useTempDb(); });

describe("retention policy constants", () => {
  it("every backed-up table has an erasure disposition", () => {
    for (const table of BACKUP_TABLES) {
      expect(ERASURE_COVERAGE, table).toHaveProperty(table);
    }
    expect(Object.keys(ERASURE_COVERAGE).sort())
      .toEqual([...BACKUP_TABLES].sort());
  });

  it("windows are positive and due/cutoff math is honest", () => {
    for (const days of Object.values(RETENTION_WINDOWS_DAYS)) {
      expect(days).toBeGreaterThan(0);
    }
    const now = new Date("2026-12-17T00:00:00Z");
    expect(retentionCutoffIso("deletedGuestTombstone", now))
      .toBe("2026-11-17T00:00:00.000Z");
    expect(isRetentionDue("deletedGuestTombstone", "2026-11-01T00:00:00Z", now))
      .toBe(true);
    expect(isRetentionDue("deletedGuestTombstone", "2026-12-01T00:00:00Z", now))
      .toBe(false);
    expect(isRetentionDue("deletedGuestTombstone", "not-a-date", now)).toBe(false);
  });

  it("photo object deletion: signed DELETE, shared/malformed/disabled honesty", async () => {
    const calls: { url: string; method?: string }[] = [];
    const env = {
      PHOTO_OBJECT_STORAGE: "1",
      R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
      R2_BUCKET: "photos-bucket",
      R2_ACCESS_KEY_ID: "key-id",
      R2_SECRET_ACCESS_KEY: "secret",
    };
    const ok = await deleteOrphanPhotoObjects([R2_REF, R2_REF, "r2:../evil"], {
      env,
      fetchFn: (async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), method: init?.method });
        return new Response(null, { status: 204 });
      }) as typeof fetch,
    });
    expect(ok).toEqual({ deleted: 1, failed: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toContain(`/photos-bucket/photos/${"a".repeat(64)}.jpg`);
    // Disabled storage with a live ref = failed, never deleted.
    expect(await deleteOrphanPhotoObjects([R2_REF], { env: {} }))
      .toEqual({ deleted: 0, failed: 1 });
    expect(await deleteOrphanPhotoObjects([], { env: {} }))
      .toEqual({ deleted: 0, failed: 0 });
  });
});

describe("erasure completeness (slice B)", () => {
  it("no seeded client secret survives execution; foreign data intact", async () => {
    const db = await getDb();
    const op = (await createAccount(`op-${randomUUID()}@example.com`, "pw-long-enough")).account;
    await db.prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(op.id);
    const host = (await createAccount(`host-${randomUUID()}@example.com`, "pw-long-enough")).account;
    const other = (await createAccount(`other-${randomUUID()}@example.com`, "pw-long-enough")).account;

    const ev = await makeEvent(`${SECRET} Wedding`);
    // Custom venue with an r2: photo (storage disabled in test env).
    const venueId = randomUUID();
    await db.prepare(
      `INSERT INTO venues (id, name, city, capacity, photo, theme, is_custom)
       VALUES (?, ?, 'Cairo', 100, ?, 'classic', 1)`,
    ).run(venueId, `${SECRET} Hall`, R2_REF);
    await db.prepare(
      `UPDATE events SET owner_account_id = ?, venue_id = ?,
              date = '2020-01-01T19:00:00' WHERE id = ?`,
    ).run(host.id, venueId, ev.id);
    const foreign = await makeEvent("Foreign Night");
    await db.prepare(
      `UPDATE events SET owner_account_id = ?, date = '2020-01-01T19:00:00' WHERE id = ?`,
    ).run(other.id, foreign.id);

    const guestId = randomUUID();
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, status, token, entry_code, phone, created_at)
       VALUES (?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`,
    ).run(guestId, ev.id, SECRET, `tok-${SECRET}`, `CODE-${SECRET}`, SECRET, nowIso());
    // Removed-guest tombstone: the full snapshot slice B found.
    await db.prepare(
      `INSERT INTO deleted_guests (token, event_id, event_name, guest_name, snapshot, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(`gone-${SECRET}`, ev.id, SECRET, SECRET,
      JSON.stringify({ name: SECRET, phone: SECRET, token: SECRET }), nowIso());
    await db.prepare(
      `INSERT INTO event_client_labels (event_id, owner_account_id, label, updated_at)
       VALUES (?, ?, ?, ?)`,
    ).run(ev.id, host.id, SECRET, nowIso());
    // Agent task + approval + audit (tenant = host, quotes guest).
    const taskId = randomUUID();
    await db.prepare(
      `INSERT INTO agent_tasks (id, tenant_id, event_id, tool_name, risk, status,
         input_json, input_hash, idempotency_key, requested_by, result_json,
         created_at, updated_at)
       VALUES (?, ?, ?, 'events.rename', 'write', 'succeeded', ?, 'h', ?, ?, ?, ?, ?)`,
    ).run(taskId, host.id, ev.id, JSON.stringify({ name: SECRET }),
      randomUUID(), host.id, JSON.stringify({ echo: SECRET }), nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO agent_approvals (id, task_id, tenant_id, binding_hash,
         requested_at, expires_at, decided_by, decision, decided_at)
       VALUES (?, ?, ?, 'b', ?, ?, ?, 'approved', ?)`,
    ).run(randomUUID(), taskId, host.id, nowIso(), nowIso(), host.id, nowIso());
    await db.prepare(
      `INSERT INTO agent_audit_log (id, tenant_id, task_id, tool_name, action,
         actor_id, actor_kind, detail, created_at, seq)
       VALUES (?, ?, ?, 'events.rename', 'execution_succeeded', ?, 'human', ?, ?, 1)`,
    ).run(randomUUID(), host.id, taskId, host.id, SECRET, nowIso());
    // Automation rule/outbox/run/audit.
    await db.prepare(
      `INSERT INTO automation_rules (tenant_id, id, name, enabled, trigger_type,
         conditions_json, action_json, capabilities_json, priority, max_attempts,
         backoff_base_ms, created_by, created_at, updated_at)
       VALUES (?, 'r1', ?, 1, 'guest.rsvp_confirmed', '{}', ?, '[]', 0, 3, 1000, ?, ?, ?)`,
    ).run(host.id, SECRET, JSON.stringify({ note: SECRET }), host.id, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO automation_outbox (id, tenant_id, occasion_id, event_type, version,
         idempotency_key, occurred_at, payload_json, payload_hash, status,
         next_attempt_at, created_at, updated_at)
       VALUES (?, ?, ?, 'guest.rsvp_confirmed', 1, ?, ?, ?, 'h', 'pending', ?, ?, ?)`,
    ).run(randomUUID(), host.id, ev.id, randomUUID(), nowIso(),
      JSON.stringify({ guest: SECRET }), nowIso(), nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO automation_runs (id, tenant_id, occasion_id, outbox_id, rule_id,
         event_type, action_json, binding_hash, status, requires_approval,
         approval_decided_by, attempts, max_attempts, backoff_base_ms,
         next_attempt_at, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, 'o1', 'r1', 'guest.rsvp_confirmed', ?, 'b', 'succeeded', 1,
         ?, 1, 3, 1000, ?, ?, ?, ?)`,
    ).run(randomUUID(), host.id, ev.id, JSON.stringify({ note: SECRET }),
      host.id, nowIso(), randomUUID(), nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO automation_audit_log (id, tenant_id, subject_kind, subject_id,
         action, actor_id, actor_kind, detail, created_at, seq)
       VALUES (?, ?, 'run', 'x', 'execution_succeeded', ?, 'human', ?, ?, 1)`,
    ).run(randomUUID(), host.id, host.id, SECRET, nowIso());
    // Foreign agent task must survive.
    await db.prepare(
      `INSERT INTO agent_tasks (id, tenant_id, event_id, tool_name, risk, status,
         input_json, input_hash, idempotency_key, requested_by, created_at, updated_at)
       VALUES (?, ?, ?, 'events.list', 'read', 'succeeded', '{}', 'h', ?, ?, ?, ?)`,
    ).run(randomUUID(), other.id, foreign.id, randomUUID(), other.id, nowIso(), nowIso());
    // Activation at account scope (event already past), pass note,
    // support grant reason, access-audit free text.
    await db.prepare(
      `INSERT INTO activation_requests (id, account_id, event_id, channel, note,
         status, created_at, updated_at)
       VALUES (?, ?, ?, 'whatsapp', ?, 'pending', ?, ?)`,
    ).run(randomUUID(), host.id, ev.id, SECRET, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, status, guest_cap, source,
         price_minor, currency, note, granted_at)
       VALUES (?, ?, 'refunded', 10, 'manual', 100, 'USD', ?, ?)`,
    ).run(randomUUID(), host.id, SECRET, nowIso());
    await db.prepare(
      `INSERT INTO support_access_grants (id, operator_account_id,
         target_account_id, event_id, reason, granted_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), op.id, host.id, ev.id, SECRET, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO access_audit_log (id, actor_account_id, actor_kind, action,
         event_id, target_account_id, before_json, after_json, reason, created_at)
       VALUES (?, ?, 'operator', 'pass_granted', ?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), op.id, ev.id, host.id,
      JSON.stringify({ name: SECRET }), JSON.stringify({ name: SECRET }),
      SECRET, nowIso());
    // Invite bound to the host's email inside someone else's workspace.
    const wsId = randomUUID();
    await db.prepare(
      `INSERT INTO workspaces (id, name, created_by_account_id, created_at)
       VALUES (?, 'Other WS', ?, ?)`,
    ).run(wsId, other.id, nowIso());
    const hostEmail = row<{ email: string }>(
      await db.prepare(`SELECT email FROM host_accounts WHERE id = ?`).get(host.id),
    )!.email;
    await db.prepare(
      `INSERT INTO workspace_invites (id, workspace_id, role, token_hash,
         bound_email, invited_by_account_id, created_at, expires_at)
       VALUES (?, ?, 'member', ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), wsId, randomUUID(), hostEmail.toUpperCase(), other.id,
      nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO workspace_audit_log (id, workspace_id, actor_account_id,
         action, target_account_id, created_at)
       VALUES (?, ?, ?, 'member_added', ?, ?)`,
    ).run(randomUUID(), wsId, host.id, host.id, nowIso());

    const preview = await erasurePreview(host.id);
    expect(preview.counts).toMatchObject({
      agentTasks: 1, automationRows: 3, deletedGuestTombstones: 1,
    });
    expect(JSON.stringify(preview)).not.toContain(SECRET);

    const req = await requestErasure(host.id);
    if (!req.ok) throw new Error("request failed");
    expect(await reviewErasureRequest({
      operatorAccountId: op.id, requestId: req.request.id,
      decision: "approve", reason: "identity checked",
    })).toMatchObject({ ok: true });
    const done = await executeErasureRequest({
      operatorAccountId: op.id, requestId: req.request.id,
      reason: "approved erasure", confirm: "ERASE",
    });
    if (!done.ok) throw new Error(`execute failed: ${done.code}`);
    expect(done.counts).toMatchObject({
      events: 1, guests: 1, agentTasks: 1, automationRows: 3,
      deletedGuestTombstones: 1,
      // Storage disabled in this env: the orphan r2: object is
      // honestly failed, never reported deleted.
      photoObjectsDeleted: 0, photoObjectsFailed: 1,
    });

    // The whole database, every backed-up table: no secret left.
    for (const table of BACKUP_TABLES) {
      const dump = JSON.stringify(
        rows(await db.prepare(`SELECT * FROM ${table}`).all()),
      );
      expect(dump, table).not.toContain(SECRET);
      expect(dump, table).not.toContain(hostEmail);
    }
    // Foreign event + its agent task intact; audit trails retained
    // anonymised (rows exist, tenant/actor scrubbed).
    expect(row(await db.prepare(
      `SELECT id FROM events WHERE id = ?`).get(foreign.id))).toBeTruthy();
    expect(rows(await db.prepare(
      `SELECT id FROM agent_tasks WHERE tenant_id = ?`).all(other.id)))
      .toHaveLength(1);
    const agentAudit = rows<Record<string, unknown>>(
      await db.prepare(`SELECT tenant_id, actor_id FROM agent_audit_log`).all());
    expect(agentAudit).toEqual([{ tenant_id: "erased", actor_id: "erased" }]);
    const grant = row<Record<string, unknown>>(
      await db.prepare(`SELECT reason, revoked_at FROM support_access_grants`).get());
    expect(grant?.reason).toBe("[erased]");
    expect(grant?.revoked_at).toBeTruthy();
    // Pass retained for accounting, note scrubbed.
    const pass = row<Record<string, unknown>>(
      await db.prepare(`SELECT price_minor, note FROM event_passes`).get());
    expect(pass).toMatchObject({ price_minor: 100, note: null });
  });
});
