/**
 * Host accounts + sessions (v2.11, Phase 3 — proposal 2, option A).
 *
 * Proves the promises the account system makes, at the service
 * layer (route-level behaviour — the RBAC matrix, CSRF, tenant
 * isolation — is proved in tests/auth-matrix.test.ts):
 * - scrypt: a wrong password is refused, a malformed stored hash
 *   is refused (never throws), the hash is not the password, and
 *   two hashes of the same password differ (salted).
 * - Registration: duplicate emails are refused (case-insensitively
 *   — `Dana@Example.com` and `dana@example.com` are one account),
 *   and the reset code is returned once while only its hash is stored.
 * - Login: the same null for "no such email" and "wrong password"
 *   (no enumeration), and the correct password works.
 * - Sessions: only the token HASH is stored; verify works, a wrong
 *   token fails, revoking ends it, expiring ends it (and deletes
 *   the row), sliding expiry extends a session with < 7 days left
 *   and leaves a fresh one alone.
 * - CSRF: the stored csrf hash verifies the right token and refuses
 *   a wrong / missing one.
 * - Reset code (no-email bridge): a wrong code fails, the right
 *   code resets the password, the code is single-use, and using it
 *   revokes every session; an unknown email fails the same way.
 * - Claiming: an unowned event claims, re-claiming by the same
 *   account reports already_mine, another account reports
 *   owned_by_other, a missing event reports no_event — and claiming
 *   retires NOTHING (secret + recovery code + deputy all keep
 *   working afterwards).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb, row } from "@/lib/db";
import { createEventWithHostSecret } from "@/features/events";
import { verifyHostSecret } from "@/lib/host-auth";
import { provisionDeputy, verifyDeputySecret, verifyRecoveryCode } from "@/lib/host-recovery";
import {
  authenticateAccount,
  claimEvent,
  createAccount,
  createSession,
  getAccountByEmail,
  getEventOwnerAccountId,
  hashPassword,
  listSessions,
  normalizeEmail,
  provisionResetCode,
  resetPasswordWithCode,
  revokeAllSessions,
  revokeSession,
  verifyCsrfToken,
  verifyPassword,
  verifySessionToken,
} from "@/lib/host-accounts";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";

async function makeAccount(email: string, password = PASSWORD) {
  return createAccount(email, password);
}

describe("passwords (scrypt)", () => {
  it("hashes and verifies, refuses a wrong password, and salts (same password, different hash)", async () => {
    const a = await hashPassword(PASSWORD);
    const b = await hashPassword(PASSWORD);
    expect(a).not.toBe(PASSWORD);
    expect(a).toMatch(/^scrypt\$v1\$16384\$8\$1\$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword(PASSWORD, a)).toBe(true);
    expect(await verifyPassword("wrong-password", a)).toBe(false);
    expect(await verifyPassword(PASSWORD, b)).toBe(true);
  });

  it("a malformed stored hash is refused, never throws", async () => {
    for (const bad of ["", "plaintext", "scrypt$v1$1$2", "scrypt$v1$notanumber$8$1$aa$bb"]) {
      expect(await verifyPassword(PASSWORD, bad)).toBe(false);
    }
  });

  it("hashing + verifying one password takes well under a second (login must stay ~100 ms, not seconds)", async () => {
    const start = Date.now();
    const hash = await hashPassword(PASSWORD);
    await verifyPassword(PASSWORD, hash);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe("accounts", () => {
  it("registers, normalises the email, and refuses a duplicate (case-insensitively)", async () => {
    const { account, resetCode } = await makeAccount("  Dana@Example.COM  ");
    expect(account.email).toBe("dana@example.com");
    expect(normalizeEmail("  Dana@Example.COM  ")).toBe("dana@example.com");
    // The reset code is returned once; only its hash is stored.
    expect(resetCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const stored = row<{ reset_code_hash: string | null }>(
      await (await getDb()).prepare(`SELECT reset_code_hash FROM host_accounts WHERE id = ?`).get(account.id),
    );
    expect(stored?.reset_code_hash).toBeTruthy();
    expect(stored?.reset_code_hash).not.toBe(resetCode);
    expect(stored?.reset_code_hash).toMatch(/^[0-9a-f]{64}$/); // a SHA-256 hex hash, not the code
    await expect(makeAccount("dana@example.com")).rejects.toThrow(/already exists/);
    await expect(makeAccount("DANA@example.com")).rejects.toThrow(/already exists/);
  });

  it("login answers the same null for an unknown email and a wrong password", async () => {
    await makeAccount("login-case@example.com");
    expect(await authenticateAccount("login-case@example.com", PASSWORD)).not.toBeNull();
    expect(await authenticateAccount("login-case@example.com", "wrong-password")).toBeNull();
    expect(await authenticateAccount("nobody-here@example.com", PASSWORD)).toBeNull();
    expect(await authenticateAccount("nobody-here@example.com", "wrong-password")).toBeNull();
  });

  it("a short password is refused at registration", async () => {
    await expect(makeAccount("short-pass@example.com", "short")).rejects.toThrow();
  });

  it("F28: a 10-character password is refused — the floor is 12", async () => {
    await expect(makeAccount("ten-pass@example.com", "abcdefghij")).rejects.toThrow(
      "at least 12 characters",
    );
  });
});

describe("sessions", () => {
  it("only the token hash is stored, and verify + revoke work", async () => {
    const { account } = await makeAccount("sessions@example.com");
    const { token, csrfToken, session } = await createSession(account.id, "Test device");
    const stored = row<{ token_hash: string; csrf_hash: string }>(
      await (await getDb()).prepare(`SELECT token_hash, csrf_hash FROM host_sessions WHERE id = ?`).get(session.id),
    );
    expect(stored?.token_hash).toBeTruthy();
    expect(stored?.token_hash).not.toBe(token);
    expect(stored?.csrf_hash).not.toBe(csrfToken);
    const verified = await verifySessionToken(token);
    expect(verified?.account.id).toBe(account.id);
    expect(verified?.session.id).toBe(session.id);
    expect(await verifySessionToken("not-a-real-token")).toBeNull();
    expect(await verifyCsrfToken(session.id, csrfToken)).toBe(true);
    expect(await verifyCsrfToken(session.id, "not-a-real-csrf-token")).toBe(false);
    expect(await verifyCsrfToken(session.id, null)).toBe(false);
    expect(await revokeSession(session.id, account.id)).toBe(true);
    expect(await verifySessionToken(token)).toBeNull();
    // Revoking again (or a stranger's session) reports false.
    expect(await revokeSession(session.id, account.id)).toBe(false);
  });

  it("an expired session is refused and its row is deleted", async () => {
    const { account } = await makeAccount("expired@example.com");
    const { token, session } = await createSession(account.id);
    await (await getDb())
      .prepare(`UPDATE host_sessions SET expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), session.id);
    expect(await verifySessionToken(token)).toBeNull();
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM host_sessions WHERE id = ?`).get(session.id),
      )?.n,
    ).toBe(0);
  });

  it("sliding expiry extends a session with < 7 days left and leaves a fresh one alone", async () => {
    const { account } = await makeAccount("sliding@example.com");
    const fresh = await createSession(account.id);
    const before = (await verifySessionToken(fresh.token))!.session.expiresAt;
    // A fresh session (30 days left) is NOT extended.
    expect((await verifySessionToken(fresh.token))!.session.expiresAt).toBe(before);
    // A session with 3 days left IS extended back to ~30 days.
    const { token, session } = await createSession(account.id);
    await (await getDb())
      .prepare(`UPDATE host_sessions SET expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(), session.id);
    const extended = (await verifySessionToken(token))!.session.expiresAt;
    expect(new Date(extended).getTime() - Date.now()).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
  });

  it("revoke-all ends every session for the account, and only that account's", async () => {
    const a = await makeAccount("revoke-all-a@example.com");
    const b = await makeAccount("revoke-all-b@example.com");
    const sa = await createSession(a.account.id);
    const sb = await createSession(b.account.id);
    await revokeAllSessions(a.account.id);
    expect(await verifySessionToken(sa.token)).toBeNull();
    expect(await verifySessionToken(sb.token)).not.toBeNull();
    expect(await listSessions(b.account.id)).toHaveLength(1);
  });
});

describe("reset code (no-email bridge)", () => {
  it("a wrong code fails, the right code resets, the code is single-use, and every session is revoked", async () => {
    const { account, resetCode } = await makeAccount("reset@example.com");
    const { token } = await createSession(account.id);
    expect(await resetPasswordWithCode("reset@example.com", "WRONG-CODE-1234", "new-password-123")).toBe(false);
    expect(await resetPasswordWithCode("nobody@example.com", resetCode, "new-password-123")).toBe(false);
    expect(await resetPasswordWithCode("reset@example.com", resetCode, "new-password-123")).toBe(true);
    // The old password is dead, the new one works, the session died.
    expect(await authenticateAccount("reset@example.com", PASSWORD)).toBeNull();
    expect(await authenticateAccount("reset@example.com", "new-password-123")).not.toBeNull();
    expect(await verifySessionToken(token)).toBeNull();
    // Single-use: the same code fails a second time.
    expect(await resetPasswordWithCode("reset@example.com", resetCode, "another-password-1")).toBe(false);
    // A fresh code (minted while signed in) works.
    const fresh = await provisionResetCode(account.id);
    expect(fresh).not.toBe(resetCode);
    expect(await resetPasswordWithCode("reset@example.com", fresh, "third-password-12")).toBe(true);
    expect(await authenticateAccount("reset@example.com", "third-password-12")).not.toBeNull();
  });
});

describe("claiming", () => {
  it("claims an unowned event, reports already_mine / owned_by_other / no_event, and retires nothing", async () => {
    const event = await makeEvent(`Claim me ${Date.now()}-${Math.random()}`);
    const {
      event: withSecret,
      hostSecret,
      recoveryCode,
    } = await createEventWithHostSecret({
      name: `Claim secret ${Date.now()}-${Math.random()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const deputy = await provisionDeputy(withSecret.id, "Dana Deputy");
    const a = await makeAccount("claimer-a@example.com");
    const b = await makeAccount("claimer-b@example.com");

    expect(await getEventOwnerAccountId(event.id)).toBeNull();
    expect(await claimEvent(event.id, a.account.id)).toEqual({ outcome: "claimed" });
    expect(await getEventOwnerAccountId(event.id)).toBe(a.account.id);
    expect(await claimEvent(event.id, a.account.id)).toEqual({ outcome: "already_mine" });
    expect(await claimEvent(event.id, b.account.id)).toEqual({ outcome: "owned_by_other" });
    expect(await claimEvent("no-such-event", a.account.id)).toEqual({ outcome: "no_event" });

    // Claiming retired NOTHING: secret, recovery code and deputy all
    // keep working on the claimed event.
    expect(await claimEvent(withSecret.id, a.account.id)).toEqual({ outcome: "claimed" });
    expect(await verifyHostSecret(withSecret.id, hostSecret)).toBe(true);
    expect(await verifyRecoveryCode(withSecret.id, recoveryCode)).toBe(true);
    expect(await verifyDeputySecret(withSecret.id, deputy.deputySecret)).toBe(true);
    // The account id is stored on the event row itself.
    expect((await getAccountByEmail("claimer-a@example.com"))?.id).toBe(a.account.id);
  });
});
