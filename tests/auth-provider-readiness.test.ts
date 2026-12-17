/**
 * Auth-decision slice — provider readiness domain validation.
 * Checks defined before code (docs/auth-passkeys-providers.md):
 * - half-configured provider pair: named, button hidden (existing
 *   gate, re-pinned here beside the new domain checks).
 * - BETTER_AUTH_URL must be a bare origin: path/query/credentials
 *   corrupt the OAuth callback built from it -> blocker.
 * - loopback BETTER_AUTH_URL in production (copied local .env)
 *   must never pass readiness; loopback scratch stays allowed.
 * - domain mismatch vs the canonical site origin is a named
 *   WARNING, not a blocker (custom-domain move in progress):
 *   preview *.vercel.app hosts and non-standard ports named too.
 * - warnings surface in the flag-on report; codes only, no values.
 * - flag OFF behaviour untouched: status route still 404s.
 */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { providerReadiness } from "@/features/auth";
import { buildFlagOnReport, formatFlagOnReport } from "@/features/access";

const CORE = {
  BETTER_AUTH_SECRET: "scratch-secret-value-at-least-32-chars-long",
  BETTER_AUTH_URL: "https://seat-invitation.vercel.app",
};
const GOOGLE = { GOOGLE_CLIENT_ID: "scratch-id", GOOGLE_CLIENT_SECRET: "scratch-secret" };

describe("provider readiness — domain validation", () => {
  it("canonical origin + full pair: ready, no blockers, no warnings", () => {
    expect(providerReadiness({ ...CORE, ...GOOGLE })).toMatchObject({
      ready: true, providers: ["google"], blockers: [], warnings: [],
    });
  });

  it("half-configured pair (either half alone): named, not ready, no button", () => {
    for (const env of [
      { ...CORE, GOOGLE_CLIENT_ID: "scratch-id" },
      { ...CORE, GOOGLE_CLIENT_SECRET: "scratch-secret" },
      { ...CORE, MICROSOFT_CLIENT_ID: "scratch-id", ...GOOGLE },
    ]) {
      const verdict = providerReadiness(env);
      expect(verdict.ready).toBe(false);
      expect(verdict.halfConfigured.length).toBe(1);
      expect(verdict.blockers).toContain("PROVIDER_HALF_CONFIGURED");
    }
    // The fully configured provider still shows; only the half hides.
    expect(providerReadiness({ ...CORE, MICROSOFT_CLIENT_ID: "x", ...GOOGLE }).providers)
      .toEqual(["google"]);
  });

  it("BETTER_AUTH_URL with path/query/credentials is not an origin: blocker, no button", () => {
    for (const bad of [
      "https://seat-invitation.vercel.app/api/auth/better",
      "https://seat-invitation.vercel.app/?lang=ar",
      "https://user:pass@seat-invitation.vercel.app",
    ]) {
      const verdict = providerReadiness({ ...CORE, BETTER_AUTH_URL: bad, ...GOOGLE });
      expect(verdict.ready).toBe(false);
      expect(verdict.providers).toEqual([]);
      expect(verdict.blockers).toContain("BETTER_AUTH_URL_NOT_ORIGIN");
    }
    // A bare trailing slash is still the origin.
    expect(providerReadiness({
      ...CORE, BETTER_AUTH_URL: "https://seat-invitation.vercel.app/", ...GOOGLE,
    }).ready).toBe(true);
  });

  it("loopback is scratch-only: allowed locally, refused in production", () => {
    const scratch = providerReadiness({
      ...CORE, BETTER_AUTH_URL: "http://localhost:3000", ...GOOGLE,
    });
    expect(scratch.ready).toBe(true);
    expect(scratch.warnings).toEqual([]); // scratch is not a domain mismatch
    const prod = providerReadiness({
      ...CORE, BETTER_AUTH_URL: "http://localhost:3000",
      VERCEL_ENV: "production", ...GOOGLE,
    });
    expect(prod.ready).toBe(false);
    expect(prod.providers).toEqual([]);
    expect(prod.blockers).toContain("BETTER_AUTH_URL_LOOPBACK_IN_PRODUCTION");
  });

  it("domain mismatch warns without blocking; preview host named separately", () => {
    const preview = providerReadiness({
      ...CORE,
      BETTER_AUTH_URL: "https://seat-invitation-abc123-scope.vercel.app",
      ...GOOGLE,
    });
    expect(preview.ready).toBe(true); // warning, not blocker
    expect(preview.warnings).toEqual([
      "BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL",
      "BETTER_AUTH_URL_PREVIEW_HOST",
    ]);
    const other = providerReadiness({
      ...CORE, BETTER_AUTH_URL: "https://example.com", ...GOOGLE,
    });
    expect(other.warnings).toEqual(["BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL"]);
    const port = providerReadiness({
      ...CORE, BETTER_AUTH_URL: "https://seat-invitation.vercel.app:8443", ...GOOGLE,
    });
    expect(port.warnings).toContain("BETTER_AUTH_URL_NON_STANDARD_PORT");
  });

  it("expected origin follows NEXT_PUBLIC_SITE_URL / Vercel production host (custom-domain move)", () => {
    // Domain moved everywhere together: no warning.
    expect(providerReadiness({
      ...CORE,
      BETTER_AUTH_URL: "https://events.example.com",
      NEXT_PUBLIC_SITE_URL: "https://events.example.com",
      ...GOOGLE,
    }).warnings).toEqual([]);
    // BETTER_AUTH_URL moved, canonical not yet: the warning is the point.
    expect(providerReadiness({
      ...CORE,
      BETTER_AUTH_URL: "https://events.example.com",
      VERCEL_PROJECT_PRODUCTION_URL: "seat-invitation.vercel.app",
      ...GOOGLE,
    }).warnings).toEqual(["BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL"]);
    expect(providerReadiness({
      ...CORE,
      BETTER_AUTH_URL: "https://events.example.com",
      VERCEL_PROJECT_PRODUCTION_URL: "events.example.com",
      ...GOOGLE,
    }).warnings).toEqual([]);
  });

  it("no env at all: blockers named, warnings empty, no values leak", () => {
    const verdict = providerReadiness({});
    expect(verdict.warnings).toEqual([]);
    expect(JSON.stringify(providerReadiness({ ...CORE, ...GOOGLE })))
      .not.toContain("scratch-secret");
  });
});

describe("flag-on report surfaces auth warnings (codes only)", () => {
  it("preview-host warning prints under AUTH_BETTER_ENABLED, secret never does", () => {
    const report = buildFlagOnReport({
      lockMode: "off",
      authBetterEnabled: false,
      teamWorkspacesEnabled: false,
      providers: providerReadiness({
        ...CORE,
        BETTER_AUTH_URL: "https://seat-invitation-abc123-scope.vercel.app",
        ...GOOGLE,
      }),
      passkeys: {
        ready: false, operatorAccounts: 0, enrolledPasskeys: 0,
        maxPasskeysPerOperator: 0, minimum: 2, warnings: [],
      },
      passkeyCeremonyAttested: false,
      flip: { ready: true, blockers: [], warnings: [] },
      reconciliation: { preCutoffUncovered: 0, backfillAuditRows: 0, recordedCutoff: null },
    });
    expect(report.auth.warnings).toContain("BETTER_AUTH_URL_PREVIEW_HOST");
    const text = formatFlagOnReport(report);
    expect(text).toContain("warning BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL");
    expect(text).toContain("warning BETTER_AUTH_URL_PREVIEW_HOST");
    expect(text).not.toContain("scratch-secret");
    expect(text).not.toContain("scratch-id");
  });
});

describe("decision doc + flag-off surface", () => {
  it("docs/auth-passkeys-providers.md: plain AR + EN, decision named, no secret values", () => {
    const doc = fs.readFileSync(
      path.join(process.cwd(), "docs/auth-passkeys-providers.md"), "utf8",
    );
    for (const needle of [
      "البصمة", "Google", "Microsoft", "Magic Link", "Facebook",
      "BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL",
      "BETTER_AUTH_URL_PREVIEW_HOST", "PROVIDER_HALF_CONFIGURED",
      "https://better-auth.com/docs/plugins/passkey",
    ]) {
      expect(doc).toContain(needle);
    }
    expect(doc).not.toMatch(/sk-[A-Za-z0-9]{10,}|GOCSPX-/);
  });

  it("flag off: status route still 404s (zero behaviour change)", async () => {
    delete process.env.AUTH_BETTER_ENABLED;
    const status = await import("@/app/api/auth/better/status/route");
    expect((await status.GET(new NextRequest("http://localhost/api/auth/better/status"))).status).toBe(404);
  });
});
