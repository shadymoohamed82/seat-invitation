/**
 * Access feature — operator authentication + step-up (slice 4 +
 * atlas W2-02, slice A §4).
 *
 * The operator is Shady's own account with is_operator set by
 * direct DB action — no secret URL, no shared key, no UI grant,
 * no impersonation. Every operator route resolves the session,
 * checks the flag server-side, and answers a flat 403
 * OPERATOR_REQUIRED to everyone else (anonymous included: the
 * surface does not confirm its own shape to strangers).
 *
 * STEP-UP, PASSKEY-SATISFIABLE BY SHAPE: a sensitive mutation
 * needs a fresh step-up stamp on the operator's session row
 * (migration 025: step_up_at + step_up_method, 10-minute life).
 * The credential is a discriminated union — { method: 'password' }
 * today, { method: 'passkey', assertion } when the
 * auth-modernization round lands Better Auth. Passkey is NOT
 * faked here: until that round ships, a passkey attempt is
 * refused by name and stamps nothing.
 *
 * GO-LIVE GATE (locked 2026-12-12: operator passkey mandatory
 * before the lock goes live): operatorStepUpGate refuses PASSWORD
 * step-up in ANY enforcing stage (enforce-publish or enforce,
 * slice 5 staged flip). Flipping the lock live before the
 * passkey round lands therefore locks the operator surface
 * rather than letting it run password-only — the gate is
 * structural, and its test is named GO-LIVE GATE in
 * tests/access-operator.test.ts. Slice 5's flag flip must not
 * happen until passkey step-up verifies for real
 * (evaluateFlipReadiness refuses without that attestation).
 */
import type { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { checkCsrf } from "@/lib/auth-middleware";
import { getDb, nowIso, row } from "@/lib/db";
import { ERROR_CODES } from "@/lib/error-codes";
import { SESSION_COOKIE, verifyPassword, verifySessionToken } from "@/lib/host-accounts";
import {
  accessLockMode,
  publishGateEnforced,
  type AccessLockMode,
} from "@/lib/shared/access-mode";
import { isOperatorAccount } from "@/lib/shared/operator-flag";
import type { OperatorErrorCode } from "./index";

/** How long a step-up stamp authorises operator mutations. */
export const STEP_UP_TTL_MS = 10 * 60 * 1000;

export type StepUpMethod = "password" | "passkey";

export type StepUpCredential =
  | { method: "password"; password: string }
  | { method: "passkey"; assertion: string };

/**
 * The go-live gate, pure: which step-up methods may satisfy the
 * operator surface in which lock mode. Passkey satisfies every
 * mode (its verification lands with Better Auth); password
 * satisfies off/shadow only — any enforcing stage (enforce-
 * publish included) demands the passkey.
 */
export function operatorStepUpGate(input: {
  mode: AccessLockMode;
  method: StepUpMethod;
}): { allowed: boolean; code: "OPERATOR_PASSKEY_REQUIRED" | null } {
  if (input.method === "passkey") return { allowed: true, code: null };
  return publishGateEnforced(input.mode)
    ? { allowed: false, code: "OPERATOR_PASSKEY_REQUIRED" }
    : { allowed: true, code: null };
}

export type OperatorAuth =
  | { ok: true; accountId: string; email: string; sessionId: string }
  | { ok: false; response: NextResponse };

function refuse(code: keyof typeof ERROR_CODES): OperatorAuth {
  const def = ERROR_CODES[code];
  return { ok: false, response: errorResponse(def.message, def.status, code) };
}

/** Is this session's step-up stamp fresh AND gate-satisfying now?
 *  A password stamp minted in shadow stops satisfying the moment
 *  the lock enforces — the gate is evaluated at mutation time. */
export async function hasFreshStepUp(sessionId: string): Promise<boolean> {
  const db = await getDb();
  const found = row<{ step_up_at: string | null; step_up_method: string | null }>(
    await db.prepare(`SELECT step_up_at, step_up_method FROM host_sessions WHERE id = ?`)
      .get(sessionId),
  );
  if (!found?.step_up_at || !found.step_up_method) return false;
  const ageMs = Date.now() - new Date(found.step_up_at).getTime();
  // Hard-A fail-closed: invalid or future-dated stamps (beyond a
  // small clock-skew allowance) never satisfy step-up.
  if (!Number.isFinite(ageMs) || ageMs < -60_000 || ageMs > STEP_UP_TTL_MS) return false;
  const method = found.step_up_method === "passkey" ? "passkey" : "password";
  return operatorStepUpGate({ mode: accessLockMode(), method }).allowed;
}

/**
 * Gate one operator route. Order is deliberate: operator flag
 * first (flat refusal, no shape leak), then CSRF for mutations,
 * then fresh step-up for mutations. Reads need the flag only —
 * but every read of account data is audit-logged by the route.
 */
export async function requireOperator(
  req: NextRequest,
  opts?: { mutating?: boolean; stepUp?: boolean },
): Promise<OperatorAuth> {
  const verified = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!verified || !(await isOperatorAccount(verified.account.id))) {
    return refuse("OPERATOR_REQUIRED");
  }
  if (opts?.mutating) {
    const csrfOk = await checkCsrf(req, {
      role: "host", via: "account",
      accountId: verified.account.id, accountEmail: verified.account.email,
      sessionId: verified.session.id, teamRole: null, hostAccess: null,
    });
    if (!csrfOk) return refuse("CSRF_FAILED");
    if (opts.stepUp !== false && !(await hasFreshStepUp(verified.session.id))) {
      return refuse("STEP_UP_REQUIRED");
    }
  }
  return {
    ok: true, accountId: verified.account.id,
    email: verified.account.email, sessionId: verified.session.id,
  };
}

export type StepUpResult =
  | { ok: true; method: StepUpMethod; expiresAt: string }
  | { ok: false; code: "OPERATOR_PASSKEY_REQUIRED" | "INVALID_CREDENTIALS" };

/**
 * Perform step-up for an already-operator-checked session and
 * stamp it. Password verifies against the account's scrypt hash
 * (existing host-accounts primitive — never hand-rolled crypto).
 * Passkey refuses by name until Better Auth lands: the shape is
 * ready, the verification is not faked.
 */
export async function performStepUp(input: {
  accountId: string;
  sessionId: string;
  credential: StepUpCredential;
}): Promise<StepUpResult> {
  const gate = operatorStepUpGate({
    mode: accessLockMode(), method: input.credential.method,
  });
  if (!gate.allowed) return { ok: false, code: "OPERATOR_PASSKEY_REQUIRED" };
  if (input.credential.method === "passkey") {
    // Auth-modernization round owns WebAuthn verification; until
    // it lands there is nothing honest to verify against.
    return { ok: false, code: "OPERATOR_PASSKEY_REQUIRED" };
  }
  const db = await getDb();
  const account = row<{ password_hash: string }>(
    await db.prepare(`SELECT password_hash FROM host_accounts WHERE id = ?`)
      .get(input.accountId),
  );
  if (!account || !(await verifyPassword(input.credential.password, account.password_hash))) {
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }
  const now = nowIso();
  await db.prepare(
    `UPDATE host_sessions SET step_up_at = ?, step_up_method = 'password' WHERE id = ?`,
  ).run(now, input.sessionId);
  return {
    ok: true, method: "password",
    expiresAt: new Date(Date.now() + STEP_UP_TTL_MS).toISOString(),
  };
}

/** Map an operator core refusal to its registered response. */
export function operatorErrorResponse(code: OperatorErrorCode): NextResponse {
  const def = ERROR_CODES[code];
  return errorResponse(def.message, def.status, code);
}
