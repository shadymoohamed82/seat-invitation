/**
 * Access feature — operator passkey readiness (close-round slice 3).
 *
 * Locked rule: ≥2 operator passkeys enrolled before the lock may
 * enforce (one device lost must never lock Shady out of his own
 * operator surface). Until now flip readiness trusted a
 * coordinator attestation flag; this module makes the enrolment
 * half DB-counted truth from auth_passkeys (migration 034, public
 * keys only). It does NOT verify a WebAuthn assertion and never
 * fakes one: enrolment count + a real step-up ceremony proof
 * (auth round, custom domain RP ID) are both required — see
 * docs/operator-passkey-design.md. Read-only; safe in any mode;
 * nothing here flips a flag or enrols a key.
 */
import { getDb, rows } from "@/lib/db";

export const OPERATOR_PASSKEY_MINIMUM = 2;

export interface OperatorPasskeyVerdict {
  ready: boolean;
  enrolled: number;
  minimum: number;
  warnings: string[];
}

/** Pure verdict over one operator's enrolled keys. */
export function evaluateOperatorPasskeys(
  keys: { deviceLabel: string | null }[],
): OperatorPasskeyVerdict {
  const warnings: string[] = [];
  const labels = keys.map((k) => k.deviceLabel?.trim().toLowerCase()).filter(Boolean);
  if (keys.length >= OPERATOR_PASSKEY_MINIMUM && new Set(labels).size < 2) {
    warnings.push(
      "Passkeys do not carry two distinct device labels: confirm they live on " +
        "two different devices (e.g. phone + laptop), or one lost device locks the operator out.",
    );
  }
  return {
    ready: keys.length >= OPERATOR_PASSKEY_MINIMUM,
    enrolled: keys.length,
    minimum: OPERATOR_PASSKEY_MINIMUM,
    warnings,
  };
}

export interface OperatorPasskeyReadiness {
  /** True only when ONE operator account holds ≥2 passkeys. */
  ready: boolean;
  operatorAccounts: number;
  enrolledPasskeys: number;
  maxPasskeysPerOperator: number;
  minimum: number;
  warnings: string[];
}

/** DB-counted readiness. Passkeys on non-operator accounts never
 *  count; counts only leave this function — no credential ids,
 *  public keys, or labels of other accounts. */
export async function operatorPasskeyReadiness(): Promise<OperatorPasskeyReadiness> {
  const db = await getDb();
  const found = rows<{ account_id: string; device_label: string | null }>(
    await db
      .prepare(
        `SELECT p.account_id, p.device_label FROM auth_passkeys p
         JOIN host_accounts h ON h.id = p.account_id
         WHERE h.is_operator = 1`,
      )
      .all(),
  );
  const operators = rows<{ id: string }>(
    await db.prepare("SELECT id FROM host_accounts WHERE is_operator = 1").all(),
  );
  const byAccount = new Map<string, { deviceLabel: string | null }[]>();
  for (const row of found) {
    const list = byAccount.get(row.account_id) ?? [];
    list.push({ deviceLabel: row.device_label });
    byAccount.set(row.account_id, list);
  }
  const verdicts = [...byAccount.values()].map(evaluateOperatorPasskeys);
  const best = verdicts.sort((a, b) => b.enrolled - a.enrolled)[0];
  const warnings = [...(best?.warnings ?? [])];
  if (operators.length === 0) {
    warnings.push(
      "No operator account exists (is_operator): enrolment has nowhere " +
        "to land and nobody can grant passes under enforce.",
    );
  } else if (operators.length > 1) {
    warnings.push(
      `${operators.length} operator accounts exist; the locked design is ` +
        "Shady alone — confirm every extra operator is intentional.",
    );
  }
  if ((best?.enrolled ?? 0) < OPERATOR_PASSKEY_MINIMUM) {
    warnings.push(
      `Best operator account holds ${best?.enrolled ?? 0}/${OPERATOR_PASSKEY_MINIMUM} ` +
        "passkeys: enrol two keys on two devices before any enforcing stage.",
    );
  }
  return {
    ready: best?.ready ?? false,
    operatorAccounts: operators.length,
    enrolledPasskeys: found.length,
    maxPasskeysPerOperator: best?.enrolled ?? 0,
    minimum: OPERATOR_PASSKEY_MINIMUM,
    warnings,
  };
}
