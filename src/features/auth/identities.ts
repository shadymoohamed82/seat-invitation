/**
 * Identity rows + operator passkey gate (migration 034).
 * Every query is scoped by account_id — whoever joins sees only
 * their own identities (per-account isolation, hard gate).
 */
import { getDb, row, rows } from "@/lib/db";

export interface AccountIdentity {
  id: string;
  accountId: string;
  provider: string;
  providerSubject: string;
  emailAtLink: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

function mapIdentity(r: Record<string, unknown>): AccountIdentity {
  return {
    id: r.id as string,
    accountId: r.account_id as string,
    provider: r.provider as string,
    providerSubject: r.provider_subject as string,
    emailAtLink: (r.email_at_link as string | null) ?? null,
    createdAt: r.created_at as string,
    lastUsedAt: (r.last_used_at as string | null) ?? null,
  };
}

/** Only this account's identities — never another host's. */
export async function listIdentities(accountId: string): Promise<AccountIdentity[]> {
  return rows<Record<string, unknown>>(
    await (await getDb())
      .prepare(
        `SELECT id, account_id, provider, provider_subject, email_at_link, created_at, last_used_at
         FROM account_identities WHERE account_id = ? ORDER BY created_at ASC`,
      )
      .all(accountId),
  ).map(mapIdentity);
}

/** Unlink only when the identity belongs to this account. */
export async function unlinkIdentity(identityId: string, accountId: string): Promise<boolean> {
  const res = await (await getDb())
    .prepare(`DELETE FROM account_identities WHERE id = ? AND account_id = ?`)
    .run(identityId, accountId);
  return res.changes > 0;
}

/**
 * Operator passkey gate (locked 2026-12-12): the operator account is
 * the master key — at least 2 enrolled passkeys are mandatory before
 * the access lock may enforce. Enrolment UI lands after the custom
 * domain (RP ID is permanent); until then this gate honestly refuses.
 */
export const OPERATOR_PASSKEY_MINIMUM = 2;

export async function operatorPasskeyGate(
  accountId: string,
): Promise<{ allowed: boolean; enrolled: number; required: number }> {
  const found = row<{ n: number }>(
    await (await getDb())
      .prepare(`SELECT COUNT(*) AS n FROM auth_passkeys WHERE account_id = ?`)
      .get(accountId),
  );
  const enrolled = Number(found?.n ?? 0);
  return {
    allowed: enrolled >= OPERATOR_PASSKEY_MINIMUM,
    enrolled,
    required: OPERATOR_PASSKEY_MINIMUM,
  };
}
