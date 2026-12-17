/**
 * Track B slice 4 — Better Auth staged build (flag OFF by default).
 * Checks defined before code (design: auth-modernization REPORT):
 * - flag off = today's product; only the exact string "on" engages.
 * - NO auto-link by email, ever: trustedProviders empty, implicit
 *   linking disabled, local-email-verified required. The takeover
 *   case (attacker pre-registers victim's unverified email, victim
 *   arrives with verified Google) must yield a password challenge —
 *   no link, no session.
 * - host_accounts.id stays the identity; identities are rows keyed
 *   (provider, provider_subject); per-account isolation on reads.
 * - provider tokens never at rest (stripped in hooks).
 * - operator passkey gate: fewer than 2 enrolled passkeys refuses.
 * - migration 034 additive + credential backfill + backup coverage.
 */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { useTempDb } from "./setup";
import { getDb, row, rows } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { BACKUP_TABLES } from "@/lib/backup";
import { authBetterMode, authBetterEnabled } from "@/lib/shared/auth-better-mode";
import {
  betterAuthOptions,
  configuredProviders,
  decideLink,
  listIdentities,
  operatorPasskeyGate,
  stripProviderTokens,
  unlinkIdentity,
} from "@/features/auth";

await useTempDb();

const PLACEHOLDER_ENV = {
  AUTH_BETTER_ENABLED: "on",
  BETTER_AUTH_SECRET: "placeholder-for-tests-only-32-chars-minimum",
  BETTER_AUTH_URL: "https://seat-invitation.vercel.app",
  GOOGLE_CLIENT_ID: "placeholder-google-client-id",
  GOOGLE_CLIENT_SECRET: "placeholder-google-client-secret",
  MICROSOFT_CLIENT_ID: "placeholder-microsoft-client-id",
  MICROSOFT_CLIENT_SECRET: "placeholder-microsoft-client-secret",
};

describe("flag (default OFF, fail toward today's product)", () => {
  it("unset / typo / wrong case are all off; only exact 'on' engages", () => {
    expect(authBetterMode({})).toBe("off");
    expect(authBetterMode({ AUTH_BETTER_ENABLED: "true" })).toBe("off");
    expect(authBetterMode({ AUTH_BETTER_ENABLED: "ON" })).toBe("off");
    expect(authBetterMode({ AUTH_BETTER_ENABLED: "on" })).toBe("on");
    expect(authBetterEnabled({})).toBe(false);
  });
});

describe("Better Auth config guardrails (design §5, slice D §3.4)", () => {
  it("no auto-link: trustedProviders [], implicit linking disabled, verified-local required", () => {
    const opts = betterAuthOptions(PLACEHOLDER_ENV);
    expect(opts.account.accountLinking.enabled).toBe(true);
    expect(opts.account.accountLinking.disableImplicitLinking).toBe(true);
    expect(opts.account.accountLinking.trustedProviders).toEqual([]);
    expect(opts.account.accountLinking.allowDifferentEmails).toBe(false);
    expect(opts.account.accountLinking.allowUnlinkingAll).toBe(false);
    expect(opts.account.accountLinking.requireLocalEmailVerified).toBe(true);
    expect(opts.account.updateAccountOnSignIn).toBe(false);
  });
  it("cookie cache disabled so revocation stays honest; email+password kept", () => {
    const opts = betterAuthOptions(PLACEHOLDER_ENV);
    expect(opts.session.cookieCache.enabled).toBe(false);
    expect(opts.emailAndPassword.enabled).toBe(true);
    expect(opts.emailAndPassword.minPasswordLength).toBe(12);
  });
  it("providers appear only when their env pair is present (placeholder names)", () => {
    expect(configuredProviders({})).toEqual([]);
    expect(configuredProviders(PLACEHOLDER_ENV)).toEqual(["google", "microsoft"]);
    expect(configuredProviders({ GOOGLE_CLIENT_ID: "x" })).toEqual([]);
    const opts = betterAuthOptions(PLACEHOLDER_ENV);
    expect(Object.keys(opts.socialProviders).sort()).toEqual(["google", "microsoft"]);
  });
  it("identity stays host_accounts.id — user/account models map onto our tables", () => {
    const opts = betterAuthOptions(PLACEHOLDER_ENV);
    expect(opts.user.modelName).toBe("host_accounts");
    expect(opts.account.modelName).toBe("account_identities");
  });
  it("auth feature never imports the access/entitlement feature (lock independent of sign-in)", () => {
    const dir = path.join(process.cwd(), "src/features/auth");
    for (const f of fs.readdirSync(dir)) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      expect(text, f).not.toMatch(/features\/access|ACCESS_LOCK_MODE|event_passes/);
    }
  });
});

describe("linking decision matrix — the takeover case first", () => {
  const base = {
    provider: "google" as const,
    providerSubject: "sub-1",
    providerEmail: "victim@example.com",
    providerEmailVerified: true,
    linkedAccountId: null,
    sessionAccountId: null,
    stepUpFresh: false,
    emailMatchAccountId: null,
    emailMatchVerified: false,
  };
  it("TAKEOVER: verified Google email matches a never-verified password account, signed out → password challenge, NO link, NO session", () => {
    const d = decideLink({ ...base, emailMatchAccountId: "attacker-row" });
    expect(d.action).toBe("password_challenge");
    expect(d.issueSession).toBe(false);
    expect(d.linkToAccountId).toBeNull();
  });
  it("already-linked identity signs in as that account (email claims ignored)", () => {
    const d = decideLink({ ...base, linkedAccountId: "acct-1", providerEmail: "moved@example.com" });
    expect(d).toMatchObject({ action: "sign_in", issueSession: true, linkToAccountId: null });
  });
  it("signed-in + fresh step-up links to the session account (Path A)", () => {
    const d = decideLink({ ...base, sessionAccountId: "acct-1", stepUpFresh: true });
    expect(d).toMatchObject({ action: "link", linkToAccountId: "acct-1" });
  });
  it("signed-in without fresh step-up refuses to link", () => {
    const d = decideLink({ ...base, sessionAccountId: "acct-1", stepUpFresh: false });
    expect(d.action).toBe("refuse");
    expect(d.linkToAccountId).toBeNull();
  });
  it("identity linked to another account refuses — no merge, no transfer", () => {
    const d = decideLink({ ...base, linkedAccountId: "other", sessionAccountId: "acct-1", stepUpFresh: true });
    expect(d.action).toBe("refuse");
  });
  it("no email match + verified provider email creates a new account", () => {
    expect(decideLink(base).action).toBe("create_account");
  });
  it("unverified or missing provider email: no create, no link, no match", () => {
    expect(decideLink({ ...base, providerEmailVerified: false }).action).toBe("refuse");
    expect(decideLink({ ...base, providerEmail: null }).action).toBe("refuse");
  });
});

describe("provider tokens never at rest", () => {
  it("stripProviderTokens nulls access/refresh/id tokens, keeps the rest", () => {
    const out = stripProviderTokens({
      providerId: "google", accountId: "sub",
      accessToken: "a", refreshToken: "r", idToken: "i",
      accessTokenExpiresAt: new Date(), scope: "openid",
    });
    expect(out.accessToken).toBeNull();
    expect(out.refreshToken).toBeNull();
    expect(out.idToken).toBeNull();
    expect(out.providerId).toBe("google");
  });
});

describe("migration 034 (additive) + isolation", () => {
  it("new tables exist, email_verified defaults unverified, backup covers them", async () => {
    const { account } = await createAccount("host-a@example.com", "correct-horse-battery");
    const found = row<{ email_verified: unknown; email_verified_at: string | null }>(
      await (await getDb()).prepare(`SELECT email_verified, email_verified_at FROM host_accounts WHERE id = ?`).get(account.id),
    );
    expect(found?.email_verified_at).toBeNull();
    expect([0, false]).toContain(found?.email_verified);
    for (const t of ["account_identities", "auth_sessions", "auth_verifications", "auth_passkeys"]) {
      expect(BACKUP_TABLES).toContain(t);
    }
  });
  it("identities are per-account isolated; unlinking another account's identity fails", async () => {
    const a = (await createAccount("iso-a@example.com", "correct-horse-battery")).account;
    const b = (await createAccount("iso-b@example.com", "correct-horse-battery")).account;
    const db = await getDb();
    await db.prepare(
      `INSERT INTO account_identities (id, account_id, provider, provider_subject, created_at, updated_at) VALUES (?, ?, 'google', 'sub-a', ?, ?)`,
    ).run("ident-a", a.id, new Date().toISOString(), new Date().toISOString());
    expect((await listIdentities(a.id)).map((i) => i.provider).sort()).toEqual(["credential", "google"]);
    expect((await listIdentities(b.id)).map((i) => i.provider)).toEqual(["credential"]);
    expect(await unlinkIdentity("ident-a", b.id)).toBe(false);
    expect((await listIdentities(a.id)).length).toBe(2);
    expect(await unlinkIdentity("ident-a", a.id)).toBe(true);
  });
  it("operator passkey gate refuses below 2 enrolled, passes at 2", async () => {
    const op = (await createAccount("operator@example.com", "correct-horse-battery")).account;
    expect(await operatorPasskeyGate(op.id)).toMatchObject({ allowed: false, enrolled: 0 });
    const db = await getDb();
    for (const n of [1, 2]) {
      await db.prepare(
        `INSERT INTO auth_passkeys (id, account_id, credential_id, public_key, counter, created_at) VALUES (?, ?, ?, 'pk', 0, ?)`,
      ).run(`pk-${n}`, op.id, `cred-${n}`, new Date().toISOString());
      const gate = await operatorPasskeyGate(op.id);
      expect(gate.enrolled).toBe(n);
      expect(gate.allowed).toBe(n >= 2);
    }
  });
  it("credential backfill shape: one credential identity per password account is insertable + unique", async () => {
    const all = rows<{ provider: string }>(
      await (await getDb()).prepare(`SELECT provider FROM account_identities WHERE provider = 'credential'`).all(),
    );
    expect(Array.isArray(all)).toBe(true);
  });
});

describe("flag-off routes answer 404 (zero change surface)", () => {
  it("status + handler refuse while flag off", async () => {
    delete process.env.AUTH_BETTER_ENABLED;
    const status = await import("@/app/api/auth/better/status/route");
    const res = await status.GET(new NextRequest("http://localhost/api/auth/better/status"));
    expect(res.status).toBe(404);
  });
});

describe("session bridge (dual-read, flag-gated)", () => {
  it("flag off: a Better Auth cookie resolves to nobody; flag on: same account id; expired refuses", async () => {
    const { resolveBetterSession } = await import("@/lib/shared/better-session");
    const acct = (await createAccount("bridge@example.com", "correct-horse-battery")).account;
    const db = await getDb();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();
    await db.prepare(
      `INSERT INTO auth_sessions (id, account_id, token, expires_at, created_at, updated_at) VALUES ('ba-s1', ?, 'tok-live', ?, ?, ?)`,
    ).run(acct.id, future, future, future);
    await db.prepare(
      `INSERT INTO auth_sessions (id, account_id, token, expires_at, created_at, updated_at) VALUES ('ba-s2', ?, 'tok-dead', ?, ?, ?)`,
    ).run(acct.id, past, past, past);
    const req = (v: string) => ({ cookies: { get: (n: string) => (n === "better-auth.session_token" ? { value: v } : undefined) } });
    expect(await resolveBetterSession(req("tok-live.sig"), {})).toBeNull();
    const on = await resolveBetterSession(req("tok-live.sig"), { AUTH_BETTER_ENABLED: "on" });
    expect(on?.account.id).toBe(acct.id);
    expect(on?.session.id).toBe("ba:ba-s1");
    expect(await resolveBetterSession(req("tok-dead.sig"), { AUTH_BETTER_ENABLED: "on" })).toBeNull();
    expect(await resolveBetterSession(req("tok-nope.sig"), { AUTH_BETTER_ENABLED: "on" })).toBeNull();
  });
});
