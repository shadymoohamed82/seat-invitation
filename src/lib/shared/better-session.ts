/**
 * Better Auth session bridge — shared leaf (Track B slice 4).
 *
 * Dual-read, flag-gated: while AUTH_BETTER_ENABLED is off this
 * returns null without touching the database, and the legacy
 * si_session cookie is the only session. While on, a Better Auth
 * session cookie resolves to the SAME host_accounts.id identity, so
 * ownership, isolation and entitlement checks downstream do not care
 * how the host signed in.
 *
 * The cookie value is `<token>.<signature>`; the token part is the
 * bearer secret looked up in auth_sessions (expiry checked here).
 * Residual, named: Better Auth stores session tokens raw at rest
 * (legacy host_sessions stores hashes) — accepted for the staged
 * build, revisit at cutover.
 */
import { getDb, row } from "../db";
import { authBetterEnabled } from "./auth-better-mode";

export const BETTER_SESSION_COOKIES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

export interface BetterSession {
  account: { id: string; email: string; createdAt: string };
  session: {
    id: string;
    accountId: string;
    expiresAt: string;
    createdAt: string;
    lastSeenAt: string;
    deviceLabel: string | null;
  };
}

type CookieReader = {
  cookies: { get(name: string): { value: string } | undefined };
};

export async function resolveBetterSession(
  req: CookieReader,
  env: Record<string, string | undefined> = process.env,
): Promise<BetterSession | null> {
  if (!authBetterEnabled(env)) return null;
  let raw: string | undefined;
  for (const name of BETTER_SESSION_COOKIES) {
    raw = req.cookies.get(name)?.value;
    if (raw) break;
  }
  if (!raw) return null;
  const token = raw.split(".")[0];
  if (!token) return null;
  const found = row<Record<string, unknown>>(
    await (await getDb())
      .prepare(
        `SELECT s.id AS session_id, s.expires_at, s.created_at AS session_created_at,
                a.id AS account_id, a.email, a.created_at AS account_created_at
         FROM auth_sessions s JOIN host_accounts a ON a.id = s.account_id
         WHERE s.token = ?`,
      )
      .get(token),
  );
  if (!found) return null;
  const expiresAt = String(found.expires_at);
  const expiresMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) return null;
  return {
    account: {
      id: found.account_id as string,
      email: found.email as string,
      createdAt: found.account_created_at as string,
    },
    session: {
      id: `ba:${found.session_id as string}`,
      accountId: found.account_id as string,
      expiresAt,
      createdAt: String(found.session_created_at),
      lastSeenAt: String(found.session_created_at),
      deviceLabel: null,
    },
  };
}
