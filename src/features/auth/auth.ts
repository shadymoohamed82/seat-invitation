/**
 * Better Auth core (Track B slice 4): linking matrix + config +
 * instance. One file because the feature-boundary checker forbids
 * intra-feature value imports except through the index (which would
 * cycle); identities.ts is the DB-read half.
 */
import { DatabaseSync } from "node:sqlite";
import { createPgPool, getSharedPgPool } from "@/lib/pg-pool";
import { betterAuth } from "better-auth";
/**
 * Account-linking decision matrix (design slice D §3.3) — pure, so
 * every case is test-pinned without a provider round-trip.
 *
 * THE TRAP: every legacy account email is unverified. Auto-linking a
 * verified Google/Microsoft sign-in by email match is pre-account
 * hijacking (attacker pre-registers the victim's email; the victim
 * links; the attacker's password lives forever). A matching email is
 * evidence to START a challenge, never a link. Only two paths link:
 * Path A signed-in + fresh step-up, Path B signed-out + existing
 * password proof (no session before proof).
 */
export type AuthProvider = "google" | "microsoft";

export interface LinkInput {
  provider: AuthProvider;
  providerSubject: string;
  providerEmail: string | null;
  providerEmailVerified: boolean;
  /** Account this (provider, subject) identity is already linked to. */
  linkedAccountId: string | null;
  /** Signed-in account initiating an explicit link (Path A), if any. */
  sessionAccountId: string | null;
  stepUpFresh: boolean;
  /** Existing account whose email matches the provider email. */
  emailMatchAccountId: string | null;
  emailMatchVerified: boolean;
}

export type LinkAction =
  | "sign_in"
  | "link"
  | "password_challenge"
  | "create_account"
  | "refuse";

export interface LinkDecision {
  action: LinkAction;
  issueSession: boolean;
  linkToAccountId: string | null;
  reason: string;
}

const refuse = (reason: string): LinkDecision => ({
  action: "refuse",
  issueSession: false,
  linkToAccountId: null,
  reason,
});

export function decideLink(input: LinkInput): LinkDecision {
  // Case 6: unverified/missing provider email — no create/link/match.
  // (Microsoft preferred_username is never treated as verified; the
  // caller passes providerEmailVerified only on a strict boolean true
  // email_verified claim.)
  if (!input.providerSubject) return refuse("missing_subject");
  if (input.linkedAccountId) {
    // Case 3: linked to another account while signed in — no merge.
    if (input.sessionAccountId && input.sessionAccountId !== input.linkedAccountId) {
      return refuse("identity_linked_to_another_account");
    }
    // Case 1: already linked — sign in; email claims ignored.
    return {
      action: "sign_in",
      issueSession: true,
      linkToAccountId: null,
      reason: "identity_already_linked",
    };
  }
  if (input.sessionAccountId) {
    // Path A: signed-in link needs fresh step-up (≤10 min, caller-checked).
    if (!input.stepUpFresh) return refuse("step_up_required");
    return {
      action: "link",
      issueSession: false,
      linkToAccountId: input.sessionAccountId,
      reason: "signed_in_step_up_link",
    };
  }
  if (!input.providerEmail || !input.providerEmailVerified) {
    return refuse("provider_email_unverified");
  }
  if (input.emailMatchAccountId) {
    // Case 4 / THE TAKEOVER CASE: email match, signed out — password
    // challenge. No link and NO session before proof, whether or not
    // the matched account's email is verified (implicit linking is
    // off in v1; the pre-hijack claim case 7 is NOT built — named in
    // BUILD-REPORT, needs Shady's explicit approval).
    return {
      action: "password_challenge",
      issueSession: false,
      linkToAccountId: null,
      reason: "email_match_requires_password_proof",
    };
  }
  // Case 5: verified provider email, no match — new account.
  return {
    action: "create_account",
    issueSession: true,
    linkToAccountId: null,
    reason: "verified_email_no_match",
  };
}

/** Provider tokens never at rest (slice D §2.5): strip on every write. */
export function stripProviderTokens<T extends Record<string, unknown>>(account: T): T {
  return {
    ...account,
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  };
}

/**
 * Better Auth configuration (1.7.30 exact-pinned, MIT, own DB).
 *
 * Guardrails are load-bearing — do not "fix" them (design slice D
 * §3.4): every legacy account email is unverified, so implicit
 * linking by email match is pre-account hijacking. trustedProviders
 * stays EMPTY, implicit linking stays DISABLED, different-email
 * linking stays off, and the local-email-verified requirement stays
 * on for any future implicit path. Linking happens only signed-in
 * (Path A) or after password proof (Path B) — see linking.ts.
 *
 * Providers appear only when their env pair is present. Env names
 * are placeholders for Shady's console setup (secrets go straight
 * into Vercel, never chat): GOOGLE_CLIENT_ID/SECRET,
 * MICROSOFT_CLIENT_ID/SECRET, BETTER_AUTH_SECRET, BETTER_AUTH_URL.
 * Magic link + passkeys wait for the custom domain; Facebook later.
 * No automatic sending: nothing here sends email.
 */
import { hashPassword, verifyPassword } from "@/lib/host-accounts";
import { CANONICAL_SITE_BASE } from "@/lib/shared/site-url";

export type AuthEnv = Record<string, string | undefined>;

const PROVIDER_ENV: Record<AuthProvider, [string, string]> = {
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  microsoft: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"],
};

export function configuredProviders(env: AuthEnv = process.env): AuthProvider[] {
  return (Object.keys(PROVIDER_ENV) as AuthProvider[]).filter((p) =>
    Boolean(env[PROVIDER_ENV[p][0]]?.trim() && env[PROVIDER_ENV[p][1]]?.trim()),
  );
}

export type ProviderBlockerCode =
  | "BETTER_AUTH_SECRET_MISSING_OR_SHORT"
  | "BETTER_AUTH_URL_MISSING_OR_INVALID"
  | "BETTER_AUTH_URL_NOT_ORIGIN"
  | "BETTER_AUTH_URL_LOOPBACK_IN_PRODUCTION"
  | "PROVIDER_HALF_CONFIGURED"
  | "NO_PROVIDER_CONFIGURED";

/**
 * Non-blocking domain warnings (auth-decision slice). A warning
 * never hides a button by itself — the custom-domain move is a
 * legitimate in-between state — but it names the exact mismatch
 * that makes OAuth fail with redirect_uri_mismatch (the callback
 * is built from BETTER_AUTH_URL, so it must be the origin
 * registered in the Google/Microsoft consoles) and that would
 * orphan passkeys (bound to the domain / RP ID) if enrolment
 * started on the wrong host. Codes only, never env values.
 */
export type ProviderWarningCode =
  | "BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL"
  | "BETTER_AUTH_URL_PREVIEW_HOST"
  | "BETTER_AUTH_URL_NON_STANDARD_PORT";

export interface ProviderReadiness {
  /** Core env sound AND at least one full provider pair present. */
  ready: boolean;
  /** BETTER_AUTH_SECRET/URL sound on their own (names only below). */
  coreReady: boolean;
  /** Providers safe to offer: full pair AND core ready. */
  providers: AuthProvider[];
  /** Providers with exactly one of their two vars set (names only). */
  halfConfigured: AuthProvider[];
  blockers: ProviderBlockerCode[];
  /** Domain-mismatch warnings; readiness is unaffected. */
  warnings: ProviderWarningCode[];
}

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set([
  "localhost", "127.0.0.1", "::1", "0.0.0.0",
]);
const isLoopbackHost = (hostname: string) =>
  LOOPBACK_HOSTS.has(hostname) || hostname.endsWith(".localhost");

/**
 * The origin BETTER_AUTH_URL is expected to equal, derived from
 * the SAME env the caller passed (pure — siteBase() reads
 * process.env, which would lie in tests/scratch): explicit
 * NEXT_PUBLIC_SITE_URL, else Vercel's stable production host,
 * else the known canonical base. Mirrors site-url.ts host rules.
 */
function expectedAuthOrigin(env: AuthEnv): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) {
    try {
      const url = new URL(explicit);
      if (url.protocol === "https:" && !isLoopbackHost(url.hostname)) {
        return url.origin;
      }
    } catch { /* fall through to the stable hosts below */ }
  }
  const productionHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
    .replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
  if (
    productionHost &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(productionHost) &&
    !isLoopbackHost(productionHost)
  ) {
    return `https://${productionHost}`;
  }
  return CANONICAL_SITE_BASE;
}

/**
 * Flag-on readiness for social sign-in (provider checklist gate).
 * A provider pair alone is NOT enough: without a sound
 * BETTER_AUTH_SECRET (>=32 chars, checklist §1) and a valid
 * BETTER_AUTH_URL the button would render and then fail inside
 * the provider round-trip. So the status route offers providers
 * only when this verdict is core-ready — a half-finished console
 * setup hides buttons instead of breaking sign-in. Pure, env
 * names/codes only; no secret value ever leaves this function.
 * HTTPS is required, except http on localhost for scratch runs.
 * BETTER_AUTH_URL must be a bare origin (no path/query/credentials)
 * and never loopback in production; a domain that differs from
 * the canonical site origin is a named WARNING (custom-domain
 * move in progress), not a blocker. Decision + plain-language
 * explanation: docs/auth-passkeys-providers.md.
 */
export function providerReadiness(env: AuthEnv = process.env): ProviderReadiness {
  const blockers: ProviderBlockerCode[] = [];
  const warnings: ProviderWarningCode[] = [];
  const secretOk = (env.BETTER_AUTH_SECRET?.trim().length ?? 0) >= 32;
  if (!secretOk) blockers.push("BETTER_AUTH_SECRET_MISSING_OR_SHORT");
  let url: URL | null = null;
  try { url = new URL(env.BETTER_AUTH_URL?.trim() ?? ""); } catch { url = null; }
  const loopback = url !== null && isLoopbackHost(url.hostname);
  let urlOk = url !== null &&
    (url.protocol === "https:" || (url.protocol === "http:" && loopback));
  if (!urlOk) blockers.push("BETTER_AUTH_URL_MISSING_OR_INVALID");
  if (url && urlOk) {
    // BETTER_AUTH_URL is an ORIGIN: a path/query/fragment or
    // embedded credentials corrupt the OAuth callback Better
    // Auth builds from it (…/api/auth/better/callback/<provider>)
    // and the passkey origin — refuse, do not warn-and-break.
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      blockers.push("BETTER_AUTH_URL_NOT_ORIGIN");
      urlOk = false;
    }
    // A copied local .env must never pass production readiness:
    // loopback is scratch-only, whatever the scheme.
    if (loopback && env.VERCEL_ENV === "production") {
      blockers.push("BETTER_AUTH_URL_LOOPBACK_IN_PRODUCTION");
      urlOk = false;
    }
    if (urlOk && !loopback) {
      const expected = expectedAuthOrigin(env);
      if (url.origin !== expected) {
        warnings.push("BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL");
        // Per-deployment/preview vercel.app hosts change every
        // push: never the registered redirect origin, and a
        // passkey enrolled there is orphaned on the real domain.
        if (url.hostname.endsWith(".vercel.app")) {
          warnings.push("BETTER_AUTH_URL_PREVIEW_HOST");
        }
      }
      if (url.port) warnings.push("BETTER_AUTH_URL_NON_STANDARD_PORT");
    }
  }
  const halfConfigured = (Object.keys(PROVIDER_ENV) as AuthProvider[]).filter((p) => {
    const [id, secret] = PROVIDER_ENV[p];
    return Boolean(env[id]?.trim()) !== Boolean(env[secret]?.trim());
  });
  if (halfConfigured.length) blockers.push("PROVIDER_HALF_CONFIGURED");
  const configured = configuredProviders(env);
  if (!configured.length) blockers.push("NO_PROVIDER_CONFIGURED");
  const coreReady = secretOk && urlOk;
  return {
    ready: coreReady && configured.length > 0 && halfConfigured.length === 0,
    coreReady,
    providers: coreReady ? configured : [],
    halfConfigured,
    blockers,
    warnings,
  };
}

/** Sentinel for OAuth-only accounts: verifyPassword refuses it (malformed). */
export const OAUTH_ONLY_PASSWORD_HASH = "oauth-only$no-password";

/**
 * The options object handed to betterAuth(). Kept separate from the
 * instance so tests pin the guardrails without a database.
 * `database` is injected by server.ts (pg Pool in production,
 * node:sqlite locally) — raw driver, no ORM smuggled in.
 */
export function betterAuthOptions(env: AuthEnv = process.env) {
  const providers = configuredProviders(env);
  const socialProviders: Record<string, Record<string, unknown>> = {};
  if (providers.includes("google")) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      scope: ["openid", "email", "profile"],
      prompt: "select_account",
    };
  }
  if (providers.includes("microsoft")) {
    socialProviders.microsoft = {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
      tenantId: "common",
      scope: ["openid", "email", "profile"],
      prompt: "select_account",
    };
  }
  return {
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth/better",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.BETTER_AUTH_URL ? [env.BETTER_AUTH_URL] : [],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      // No email sending in v1 (no automatic sending, ever): reset
      // stays the existing reset-code bridge; magic link is
      // domain-gated and host-tapped only when it lands.
      requireEmailVerification: false,
      password: {
        // Existing scrypt$v1$ hashes keep verifying; new hashes use
        // the same format so both sign-in paths agree forever.
        hash: (password: string) => hashPassword(password),
        verify: ({ hash, password }: { hash: string; password: string }) =>
          verifyPassword(password, hash),
      },
    },
    socialProviders,
    user: {
      modelName: "host_accounts",
      fields: {
        name: "display_name",
        image: "image_url",
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      additionalFields: {
        // Legacy password column: written by the create hook for
        // OAuth-only accounts, NEVER returned by any API.
        passwordHash: {
          type: "string",
          fieldName: "password_hash",
          required: false,
          input: false,
          returned: false,
        },
      },
    },
    account: {
      modelName: "account_identities",
      fields: {
        providerId: "provider",
        accountId: "provider_subject",
        userId: "account_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        password: "password_hash",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      // Never refresh stored provider data on sign-in (tokens stripped anyway).
      updateAccountOnSignIn: false,
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        trustedProviders: [] as string[],
        allowDifferentEmails: false,
        allowUnlinkingAll: false,
        requireLocalEmailVerified: true,
        updateUserInfoOnLink: false,
      },
    },
    session: {
      modelName: "auth_sessions",
      fields: {
        userId: "account_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      // Opaque DB sessions, per-device list/revoke. Cookie cache OFF
      // so revocation takes effect immediately, honestly.
      cookieCache: { enabled: false },
      expiresIn: 60 * 60 * 24 * 90,
      updateAge: 60 * 60 * 24,
    },
    verification: {
      modelName: "auth_verifications",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    databaseHooks: {
      user: {
        create: {
          // OAuth-only accounts have no password; host_accounts
          // .password_hash is NOT NULL, so inject the sentinel that
          // verifyPassword always refuses.
          before: async (user: Record<string, unknown>) => ({
            data: { ...user, passwordHash: OAUTH_ONLY_PASSWORD_HASH },
          }),
        },
      },
      account: {
        create: {
          before: async (account: Record<string, unknown>) => ({
            data: stripProviderTokens(account),
          }),
        },
        update: {
          before: async (account: Record<string, unknown>) => ({
            data: stripProviderTokens(account),
          }),
        },
      },
    },
  };
}

type AuthInstance = ReturnType<typeof betterAuth>;
let cached: AuthInstance | null = null;

function databaseFor(env: AuthEnv, shared: boolean) {
  if (env.DATABASE_URL) {
    // Hardening slice A: NEVER a bare `new pg.Pool(...)` here. The
    // old pool had no TLS object, no timeouts (wait-forever), no
    // keepAlive and no idle-'error' listener (one dropped idle
    // client kills the instance), and it doubled the per-instance
    // budget to 4 connections. Production (process.env) shares the
    // app pool — one budget total; a custom env (tests/scripts)
    // gets its own pool with the same guarded config.
    return shared
      ? getSharedPgPool(env.DATABASE_URL)
      : createPgPool(env.DATABASE_URL);
  }
  return new DatabaseSync(env.DATABASE_PATH || "./data/seat-invitation.db");
}

export function getBetterAuth(env: AuthEnv = process.env): AuthInstance {
  if (cached && env === process.env) return cached;
  const auth = betterAuth({
    ...betterAuthOptions(env),
    database: databaseFor(env, env === process.env),
  } as Parameters<typeof betterAuth>[0]);
  if (env === process.env) cached = auth;
  return auth;
}
