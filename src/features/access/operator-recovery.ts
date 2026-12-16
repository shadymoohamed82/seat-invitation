/**
 * Access feature — operator recovery of a legacy no-proof event
 * (design2 security slice; guardrails §13 P1.2 follow-up).
 *
 * Close-round security A locked first host-secret provisioning
 * behind proof of ownership: the owning account session or the
 * legacy recovery code. That left one population with no path
 * back in at all — a legacy event with no owner account, no
 * recovery hash and no host secret. "Operator intervention" was
 * named in the provisioning route's comments but did not exist.
 * This module is that intervention, and nothing wider:
 *
 * - Operator only, re-checked inside the transaction (a route bug
 *   cannot mint a host secret); the route adds session + CSRF +
 *   fresh step-up before calling here.
 * - Only a truly locked event qualifies: host_secret_hash,
 *   owner_account_id and recovery_hash all NULL, and never the
 *   demo. An event with any proof path is refused — the operator
 *   does not bypass a proof that exists. The event id (visible in
 *   public guest links) is an identifier here, never proof.
 * - One CAS conditional UPDATE provisions the host secret AND a
 *   fresh recovery code together, only while all three proofs
 *   are still absent: concurrent recoveries have exactly one
 *   winner (rows=1), losers are refused, never handed a dead
 *   secret. The event can never fall back into the no-proof
 *   state, because the recovery code exists from the same write.
 * - Both audit trails land in the same transaction: the operator
 *   trail (access_audit_log, with the typed reason) and the
 *   host-visible event trail (audit_log, generic detail). Neither
 *   ever carries the secret, the recovery code, or their hashes.
 * - Nothing is sent automatically: the raw secret + recovery code
 *   return ONCE to the operator, who hands them to the host by
 *   hand after verifying them out of band.
 */
import { randomUUID } from "node:crypto";
import { nowIso, row, withTransaction } from "@/lib/db";
import { DEMO_EVENT_ID, hashSecret } from "@/lib/host-auth";
import { hashRecoveryCode, newRecoveryCode } from "@/lib/host-recovery";
import { newId, newToken } from "@/lib/tokens";

export type OperatorRecoveryErrorCode =
  | "OPERATOR_REQUIRED"
  | "REASON_REQUIRED"
  | "EVENT_NOT_FOUND"
  | "HOST_SECRET_CONFLICT";

export type OperatorRecoveryResult =
  | { ok: true; hostSecret: string; recoveryCode: string }
  | { ok: false; code: OperatorRecoveryErrorCode };

export interface RecoverLockedLegacyEventInput {
  operatorAccountId: string;
  eventId: string;
  reason: string;
}

function cleanReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const clean = reason.trim().slice(0, 500);
  return clean.length >= 3 ? clean : null;
}

export async function recoverLockedLegacyEvent(
  input: RecoverLockedLegacyEventInput,
): Promise<OperatorRecoveryResult> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  if (input.eventId === DEMO_EVENT_ID) {
    return { ok: false, code: "HOST_SECRET_CONFLICT" };
  }
  const hostSecret = newToken();
  const recoveryCode = newRecoveryCode();
  return withTransaction(async (db) => {
    const operator = row<{ is_operator: number }>(
      await db.prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`)
        .get(input.operatorAccountId),
    );
    if (operator?.is_operator !== 1) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const event = row<{ id: string }>(
      await db.prepare(`SELECT id FROM events WHERE id = ?`).get(input.eventId),
    );
    if (!event) return { ok: false, code: "EVENT_NOT_FOUND" } as const;
    // The CAS is the claim: it fires only while every proof is
    // still absent, so a concurrent winner (or a proof that
    // appeared since any earlier read) makes this rows=0.
    const claimed = await db.prepare(
      `UPDATE events
          SET host_secret_hash = ?, recovery_hash = ?
        WHERE id = ?
          AND host_secret_hash IS NULL
          AND owner_account_id IS NULL
          AND recovery_hash IS NULL`,
    ).run(hashSecret(hostSecret), hashRecoveryCode(recoveryCode), input.eventId);
    if (claimed.changes !== 1) {
      return { ok: false, code: "HOST_SECRET_CONFLICT" } as const;
    }
    const now = nowIso();
    await db.prepare(
      `INSERT INTO access_audit_log
         (id, actor_account_id, actor_kind, action, pass_id, event_id,
          target_account_id, before_json, after_json, reason, created_at)
       VALUES (?, ?, 'operator', 'host_secret_operator_recovered', NULL, ?,
               NULL, ?, ?, ?, ?)`,
    ).run(
      randomUUID(), input.operatorAccountId, input.eventId,
      JSON.stringify({ hostSecret: false, owner: false, recovery: false }),
      JSON.stringify({ hostSecret: true, owner: false, recovery: true }),
      reason, now,
    );
    await db.prepare(
      `INSERT INTO audit_log (id, event_id, action, actor, detail, created_at)
       VALUES (?, ?, 'host_secret_operator_recovered', 'system', ?, ?)`,
    ).run(
      newId(), input.eventId,
      "Operator recovered this locked legacy event and issued a new management link.",
      now,
    );
    return { ok: true, hostSecret, recoveryCode } as const;
  });
}
