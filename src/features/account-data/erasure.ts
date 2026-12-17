/**
 * Account-data feature — safe erasure path (market gap 9.10).
 *
 * What ships: a dry-run PREVIEW (counts, blockers, what execution
 * would delete vs retain anonymised) and a recorded, cancellable
 * REQUEST. Execution itself is operator-queued, never automatic
 * (erasure-execution.ts, market-gaps2 slice B).
 * Deleting an account touches live nights guests still rely on,
 * entitlement/money records that must be retained, an audit trail
 * that must survive, workspace ownership other people depend on,
 * and backups that outlive the live database. Automating that
 * flag-off, with no operator execution surface and no retention
 * policy decided, would be unsafe — the decision, the execution
 * design and the named remainder live in
 * docs/account-data-erasure.md. The request queue is the honest
 * path a stranger can start alone today.
 *
 * Confirmation: fresh password check (the operator step-up
 * pattern). An OAuth-only account has no password (sentinel hash,
 * features/auth) and gets the named PASSWORD_CONFIRM_UNAVAILABLE
 * refusal — never a silent pass, and the preview/export-owner
 * session still works for everything except this confirmation.
 */
import { getDb, nowIso, row, rows } from "@/lib/db";
import { verifyPassword } from "@/lib/host-accounts";
import { newId } from "@/lib/tokens";
import { recordAudit } from "@/lib/audit";

export type PasswordConfirm = "ok" | "wrong" | "unavailable";

export async function confirmAccountPassword(
  accountId: string,
  password: string,
): Promise<PasswordConfirm> {
  const found = row<{ password_hash: string }>(
    await (await getDb()).prepare(
      `SELECT password_hash FROM host_accounts WHERE id = ?`,
    ).get(accountId),
  );
  if (!found) return "wrong";
  // Only a real scrypt hash can confirm. The OAuth-only sentinel
  // (and any future non-password credential) is "unavailable",
  // distinguishable from a wrong password so the UI can say why.
  if (!found.password_hash.startsWith("scrypt$v1$")) return "unavailable";
  return (await verifyPassword(password, found.password_hash)) ? "ok" : "wrong";
}

export interface ErasureBlocker {
  code: "UPCOMING_EVENT" | "ACTIVE_PASS" | "WORKSPACE_OWNER" | "OPERATOR_ACCOUNT";
  count: number;
}

export interface ErasurePreview {
  counts: {
    events: number;
    upcomingEvents: number;
    guests: number;
    halls: number;
    templates: number;
    passes: number;
    sessions: number;
    workspaceMemberships: number;
    agentTasks: number;
    automationRows: number;
    deletedGuestTombstones: number;
    designRevisions: number;
  };
  blockers: ErasureBlocker[];
  /** What execution deletes outright. */
  deletes: string[];
  /** What execution retains, anonymised, and why. */
  retained: string[];
  pendingRequest: ErasureRequest | null;
}

export interface ErasureRequest {
  id: string;
  status: string;
  requestedAt: string;
  cancelledAt: string | null;
}

const DELETES = [
  "Your sign-in identities, passkeys and sessions; your account becomes an anonymised record with no personal data.",
  "Your organizer profile, halls, setups and saved templates.",
  "Your events with their guests, seats, bookings and check-ins, including removed-guest records kept for undo and every saved invitation design version.",
  "Your client labels, activation codes and requests, and workspace memberships and invites (including invites bound to your email).",
  "Agent task and automation records for your account and events, including anything they quoted from your events.",
  "Venue photos stored as objects, once no surviving venue still uses the same photo.",
];

const RETAINED = [
  "Audit log rows stay (the trail is the record) with your account link and event details anonymised; agent/automation audit stays the same way.",
  "Entitlement/pass records stay for accounting and refund disputes with notes scrubbed, then age out on the retention window (docs/retention-policy.md).",
  "An anonymised deleted-event marker stays so old links answer honestly; it carries no name and no guest tokens.",
  "Backups are the honest exception: erasure reaches a backup file only when that file is rotated out, not instantly. Rotation is operator-run today with a 35-day target ceiling, so a backup taken just before erasure may hold your data until it is replaced.",
];

async function count(sql: string, ...params: unknown[]): Promise<number> {
  const found = row<{ n: number }>(
    await (await getDb()).prepare(sql).get(...params),
  );
  return Number(found?.n ?? 0);
}

export async function pendingErasureRequest(
  accountId: string,
): Promise<ErasureRequest | null> {
  const found = row<Record<string, unknown>>(
    await (await getDb()).prepare(
      `SELECT id, status, requested_at, cancelled_at FROM erasure_requests
       WHERE account_id = ? AND status = 'pending'`,
    ).get(accountId),
  );
  if (!found) return null;
  return {
    id: found.id as string,
    status: found.status as string,
    requestedAt: found.requested_at as string,
    cancelledAt: (found.cancelled_at as string | null) ?? null,
  };
}

/** Dry-run only: reads counts, writes nothing, names no guest. */
export async function erasurePreview(accountId: string): Promise<ErasurePreview> {
  const now = nowIso();
  const events = await count(
    `SELECT COUNT(*) AS n FROM events WHERE owner_account_id = ?`, accountId,
  );
  const upcomingEvents = await count(
    `SELECT COUNT(*) AS n FROM events
     WHERE owner_account_id = ? AND date > ? AND cancelled_at IS NULL`,
    accountId, now,
  );
  const guests = await count(
    `SELECT COUNT(*) AS n FROM guests g JOIN events e ON e.id = g.event_id
     WHERE e.owner_account_id = ?`, accountId,
  );
  const halls = await count(
    `SELECT COUNT(*) AS n FROM halls WHERE owner_account_id = ?`, accountId,
  );
  const templates = await count(
    `SELECT COUNT(*) AS n FROM event_templates WHERE owner_account_id = ?`, accountId,
  );
  const passes = await count(
    `SELECT COUNT(*) AS n FROM event_passes WHERE account_id = ?`, accountId,
  );
  const activePasses = await count(
    `SELECT COUNT(*) AS n FROM event_passes
     WHERE account_id = ? AND status IN ('available', 'active')`, accountId,
  );
  const sessions = await count(
    `SELECT COUNT(*) AS n FROM host_sessions WHERE account_id = ?`, accountId,
  );
  const workspaceMemberships = await count(
    `SELECT COUNT(*) AS n FROM workspace_members WHERE account_id = ?`, accountId,
  );
  const agentTasks = await count(
    `SELECT COUNT(*) AS n FROM agent_tasks
     WHERE tenant_id = ?
        OR event_id IN (SELECT id FROM events WHERE owner_account_id = ?)`,
    accountId, accountId,
  );
  const automationRows =
    (await count(
      `SELECT COUNT(*) AS n FROM automation_rules WHERE tenant_id = ?`, accountId,
    )) +
    (await count(
      `SELECT COUNT(*) AS n FROM automation_outbox
       WHERE tenant_id = ?
          OR occasion_id IN (SELECT id FROM events WHERE owner_account_id = ?)`,
      accountId, accountId,
    )) +
    (await count(
      `SELECT COUNT(*) AS n FROM automation_runs
       WHERE tenant_id = ?
          OR occasion_id IN (SELECT id FROM events WHERE owner_account_id = ?)`,
      accountId, accountId,
    ));
  const deletedGuestTombstones = await count(
    `SELECT COUNT(*) AS n FROM deleted_guests
     WHERE event_id IN (SELECT id FROM events WHERE owner_account_id = ?)`,
    accountId,
  );
  const designRevisions = await count(
    `SELECT COUNT(*) AS n FROM event_design_revisions
     WHERE event_id IN (SELECT id FROM events WHERE owner_account_id = ?)`,
    accountId,
  );
  const ownedWorkspacesWithMembers = await count(
    `SELECT COUNT(*) AS n FROM workspaces w
     WHERE w.created_by_account_id = ?
       AND EXISTS (SELECT 1 FROM workspace_members m
                   WHERE m.workspace_id = w.id AND m.account_id <> ?)`,
    accountId, accountId,
  );
  const account = row<{ is_operator: number }>(
    await (await getDb()).prepare(
      `SELECT is_operator FROM host_accounts WHERE id = ?`,
    ).get(accountId),
  );

  const blockers: ErasureBlocker[] = [];
  if (upcomingEvents > 0) blockers.push({ code: "UPCOMING_EVENT", count: upcomingEvents });
  if (activePasses > 0) blockers.push({ code: "ACTIVE_PASS", count: activePasses });
  if (ownedWorkspacesWithMembers > 0) {
    blockers.push({ code: "WORKSPACE_OWNER", count: ownedWorkspacesWithMembers });
  }
  if (account?.is_operator === 1) blockers.push({ code: "OPERATOR_ACCOUNT", count: 1 });

  return {
    counts: {
      events, upcomingEvents, guests, halls, templates, passes,
      sessions, workspaceMemberships, agentTasks, automationRows,
      deletedGuestTombstones, designRevisions,
    },
    blockers,
    deletes: DELETES,
    retained: RETAINED,
    pendingRequest: await pendingErasureRequest(accountId),
  };
}

export type ErasureRequestResult =
  | { ok: true; request: ErasureRequest }
  | { ok: false; code: "ERASURE_ALREADY_REQUESTED" | "ERASURE_BLOCKED" };

/**
 * Record the request. Deletes NOTHING. The operator account is
 * refused outright (sole-operator self-erasure = platform
 * lockout); other blockers are warnings the execution process
 * must clear, named in the preview the owner confirmed against.
 */
export async function requestErasure(accountId: string): Promise<ErasureRequestResult> {
  const preview = await erasurePreview(accountId);
  if (preview.blockers.some((b) => b.code === "OPERATOR_ACCOUNT")) {
    return { ok: false, code: "ERASURE_BLOCKED" };
  }
  if (preview.pendingRequest) {
    return { ok: false, code: "ERASURE_ALREADY_REQUESTED" };
  }
  const request: ErasureRequest = {
    id: newId(), status: "pending", requestedAt: nowIso(), cancelledAt: null,
  };
  try {
    await (await getDb()).prepare(
      `INSERT INTO erasure_requests (id, account_id, status, preview_json, requested_at)
       VALUES (?, ?, 'pending', ?, ?)`,
    ).run(
      request.id, accountId,
      JSON.stringify({ counts: preview.counts, blockers: preview.blockers }),
      request.requestedAt,
    );
  } catch (err) {
    // Lost race against a concurrent request: the partial unique
    // index is the backstop, the answer is the same named refusal.
    if (/UNIQUE|duplicate key/i.test(err instanceof Error ? err.message : "")) {
      return { ok: false, code: "ERASURE_ALREADY_REQUESTED" };
    }
    throw err;
  }
  await recordAudit(
    null, "account_erasure_requested", "host",
    `events=${preview.counts.events} guests=${preview.counts.guests}`,
    accountId,
  );
  return { ok: true, request };
}

/** Withdraw the pending request. False when there is none. */
export async function cancelErasureRequest(accountId: string): Promise<boolean> {
  const result = await (await getDb()).prepare(
    `UPDATE erasure_requests SET status = 'cancelled', cancelled_at = ?
     WHERE account_id = ? AND status = 'pending'`,
  ).run(nowIso(), accountId);
  if (result.changes !== 1) return false;
  await recordAudit(null, "account_erasure_cancelled", "host", undefined, accountId);
  return true;
}

/** For the operator queue later: pending requests, oldest first. */
export async function listPendingErasureRequests(): Promise<
  { id: string; accountId: string; requestedAt: string }[]
> {
  const found = rows<Record<string, unknown>>(
    await (await getDb()).prepare(
      `SELECT id, account_id, requested_at FROM erasure_requests
       WHERE status = 'pending' ORDER BY requested_at`,
    ).all(),
  );
  return found.map((r) => ({
    id: r.id as string,
    accountId: r.account_id as string,
    requestedAt: r.requested_at as string,
  }));
}
