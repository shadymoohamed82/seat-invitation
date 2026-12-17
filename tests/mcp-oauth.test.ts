/**
 * MCP OAuth preparation gate (agentic7 slice B).
 *
 * Pins the RFC 9728 metadata contract and the refusal surface around
 * it: no authorization server is invented, no non-OAuth credential
 * type (session cookie, host secret, door credential/PIN, guest
 * token, CSRF, API key, token-in-query) is ever accepted, the only
 * scope is seat:read, and nothing here turns into execution —
 * tools/call stays refused and no route exists.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  MCP_OAUTH_EXPOSURE_ENABLED,
  MCP_OAUTH_SCOPES,
  buildMcpManifest,
  buildMcpProtectedResourceMetadata,
  buildMcpWwwAuthenticateChallenge,
  handleMcpMessage,
  hasMcpScope,
  inspectMcpCredentialCarriers,
  mcpProtectedResourceMetadataUrl,
  parseMcpBearerToken,
  requiredScopeForMcpTool,
  validateMcpAccessTokenClaims,
} from "@/lib/mcp/index";
import type { JsonObject, McpOAuthConfig } from "@/lib/mcp/index";

const CONFIG: McpOAuthConfig = {
  resource: "https://seat-invitation.vercel.app/mcp",
  authorizationServers: ["https://auth.example.com"],
};

const spec = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "docs/openapi.json"), "utf8"),
) as JsonObject;

describe("RFC 9728 protected resource metadata", () => {
  it("builds the exact document for a configured resource", () => {
    expect(buildMcpProtectedResourceMetadata(CONFIG)).toEqual({
      resource: "https://seat-invitation.vercel.app/mcp",
      authorization_servers: ["https://auth.example.com"],
      scopes_supported: ["seat:read"],
      bearer_methods_supported: ["header"],
      resource_name: "Seat Invitation",
    });
    expect(MCP_OAUTH_SCOPES).toEqual(["seat:read"]);
  });

  it("derives the well-known metadata URL by path insertion", () => {
    expect(mcpProtectedResourceMetadataUrl(CONFIG.resource)).toBe(
      "https://seat-invitation.vercel.app/.well-known/oauth-protected-resource/mcp",
    );
  });

  it("refuses to invent an authorization server", () => {
    expect(() =>
      buildMcpProtectedResourceMetadata({ ...CONFIG, authorizationServers: [] }),
    ).toThrow(/at least one authorization server/);
  });

  it("rejects non-canonical, insecure, or credential-carrying identifiers", () => {
    for (const resource of [
      "https://seat-invitation.vercel.app", // site root is not the resource
      "https://seat-invitation.vercel.app/mcp/", // trailing slash
      "https://SEAT-INVITATION.vercel.app/mcp", // non-canonical spelling
      "http://seat-invitation.vercel.app/mcp", // plain http off loopback
      "https://user:pass@seat-invitation.vercel.app/mcp",
      "https://seat-invitation.vercel.app/mcp?host=secret",
      "https://seat-invitation.vercel.app/mcp#token",
      "not-a-url",
    ]) {
      expect(
        () => buildMcpProtectedResourceMetadata({ ...CONFIG, resource }),
        resource,
      ).toThrow(/MCP OAuth/);
    }
    for (const issuer of [
      "http://auth.example.com",
      "https://auth.example.com/?next=/mcp",
      "https://auth.example.com#frag",
    ]) {
      expect(
        () =>
          buildMcpProtectedResourceMetadata({
            ...CONFIG,
            authorizationServers: [issuer],
          }),
        issuer,
      ).toThrow(/MCP OAuth/);
    }
    expect(() =>
      buildMcpProtectedResourceMetadata({
        ...CONFIG,
        authorizationServers: [
          "https://auth.example.com",
          "https://auth.example.com",
        ],
      }),
    ).toThrow(/duplicate/);
  });

  it("allows http only on loopback, for local development", () => {
    const local = buildMcpProtectedResourceMetadata({
      resource: "http://localhost:3000/mcp",
      authorizationServers: ["http://127.0.0.1:8080"],
    });
    expect(local.resource).toBe("http://localhost:3000/mcp");
  });
});

describe("WWW-Authenticate challenge", () => {
  it("points at the metadata document and names the scope", () => {
    expect(buildMcpWwwAuthenticateChallenge({ resource: CONFIG.resource })).toBe(
      'Bearer resource_metadata="https://seat-invitation.vercel.app/' +
        '.well-known/oauth-protected-resource/mcp", scope="seat:read"',
    );
    expect(
      buildMcpWwwAuthenticateChallenge({
        resource: CONFIG.resource,
        error: "insufficient_scope",
      }),
    ).toContain('error="insufficient_scope"');
  });

  it("never advertises a write or offline scope", () => {
    for (const scope of ["seat:write", "offline_access", "seat:*"]) {
      expect(() =>
        buildMcpWwwAuthenticateChallenge({
          resource: CONFIG.resource,
          // @ts-expect-error deliberate drift probe
          scope,
        }),
      ).toThrow(/unsupported scope/);
    }
  });
});

describe("scope checks are exact", () => {
  it("seat:read only — no wildcard, prefix, or case folding", () => {
    expect(hasMcpScope("seat:read")).toBe(true);
    expect(hasMcpScope("openid seat:read")).toBe(true);
    expect(hasMcpScope(["seat:read"])).toBe(true);
    for (const granted of ["seat:*", "seat:readwrite", "SEAT:READ", "seat:write", ""]) {
      expect(hasMcpScope(granted), granted).toBe(false);
    }
    expect(hasMcpScope(undefined)).toBe(false);
  });

  it("every manifest tool requires seat:read or nothing", () => {
    const manifest = buildMcpManifest(spec);
    for (const tool of manifest.tools) {
      expect(requiredScopeForMcpTool(tool)).toBe(
        tool._meta["seat-invitation/auth"] === "account" ? "seat:read" : null,
      );
    }
  });
});

describe("only Bearer is an OAuth credential", () => {
  it("parses a well-formed Bearer header", () => {
    expect(parseMcpBearerToken("Bearer abc.DEF-123_~+/==")).toEqual({
      ok: true,
      token: "abc.DEF-123_~+/==",
    });
    expect(parseMcpBearerToken("bearer abc123").ok).toBe(true);
  });

  it("refuses every other credential type by scheme", () => {
    for (const header of [
      "Basic dXNlcjpwYXNz",
      "Digest username=\"x\"",
      "si_session=abc123",
      "HostSecret abc123",
    ]) {
      expect(parseMcpBearerToken(header), header).toEqual({
        ok: false,
        reason: "not-bearer",
      });
    }
    expect(parseMcpBearerToken(undefined)).toEqual({
      ok: false,
      reason: "missing",
    });
    for (const header of ["Bearer", "Bearer a b", "Bearer a,b", "Bearer a:b"]) {
      expect(parseMcpBearerToken(header).ok, header).toBe(false);
    }
  });
});

describe("non-OAuth credential carriers are rejected, values never echoed", () => {
  it("rejects cookie, door, host, guest, CSRF, and API-key headers", () => {
    const check = inspectMcpCredentialCarriers({
      headers: {
        Cookie: "si_session=supersecret",
        "X-Door-Credential": "doorsecret",
        "x-door-pin": "1234",
        "X-Host-Secret": "hostsecret",
        "X-Guest-Token": "guestsecret",
        "x-csrf-token": "csrfsecret",
        "X-Api-Key": "keysecret",
        Authorization: "Bearer abc123",
      },
    });
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.rejected).toEqual([
        "header:cookie",
        "header:x-door-credential",
        "header:x-door-pin",
        "header:x-host-secret",
        "header:x-guest-token",
        "header:x-csrf-token",
        "header:x-api-key",
      ]);
      expect(JSON.stringify(check)).not.toMatch(/supersecret|doorsecret|hostsecret|guestsecret|csrfsecret|keysecret|1234/);
    }
  });

  it("rejects credentials in the query string and non-Bearer auth", () => {
    const check = inspectMcpCredentialCarriers({
      headers: { authorization: "Basic dXNlcjpwYXNz" },
      query: new URLSearchParams("host=abc&pin=1234&access_token=xyz&date=2026-12-20"),
    });
    expect(check).toEqual({
      ok: false,
      rejected: ["header:authorization", "query:host", "query:pin", "query:access_token"],
    });
  });

  it("a clean Bearer request passes the carrier check — and grants nothing", () => {
    expect(
      inspectMcpCredentialCarriers({
        headers: { authorization: "Bearer abc123" },
        query: { date: "2026-12-20" },
      }),
    ).toEqual({ ok: true });
  });
});

describe("access-token claims are bound to this resource", () => {
  const now = 1_800_000_000;
  const good = {
    iss: "https://auth.example.com",
    aud: CONFIG.resource,
    exp: now + 600,
    sub: "account-1",
    scope: "seat:read",
  };

  it("accepts a well-bound claim set and returns the subject", () => {
    expect(validateMcpAccessTokenClaims(good, CONFIG, { nowSeconds: now })).toEqual({
      ok: true,
      subject: "account-1",
      scopes: ["seat:read"],
      reasons: [],
    });
    expect(
      validateMcpAccessTokenClaims(
        { ...good, aud: ["https://other.example.com", CONFIG.resource], scp: ["seat:read"], scope: undefined },
        CONFIG,
        { nowSeconds: now },
      ).ok,
    ).toBe(true);
  });

  it("rejects wrong issuer, wrong audience, expiry, and missing scope/subject", () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...good, iss: "https://evil.example.com" }, "issuer-not-allowed"],
      [{ ...good, aud: "https://seat-invitation.vercel.app" }, "audience-mismatch"],
      [{ ...good, aud: "https://seat-invitation.vercel.app/api" }, "audience-mismatch"],
      [{ ...good, exp: now - 3600 }, "token-expired"],
      [{ ...good, exp: undefined }, "expiry-missing"],
      [{ ...good, nbf: now + 3600 }, "token-not-yet-valid"],
      [{ ...good, scope: "seat:write" }, "scope-missing"],
      [{ ...good, sub: "" }, "subject-missing"],
      [{ ...good, sub: "two words" }, "subject-missing"],
    ];
    for (const [claims, reason] of cases) {
      const result = validateMcpAccessTokenClaims(claims, CONFIG, {
        nowSeconds: now,
      });
      expect(result.ok, reason).toBe(false);
      expect(result.reasons).toContain(reason);
      expect(result.subject).toBeUndefined();
    }
  });
});

describe("preparation is not exposure", () => {
  it("the exposure gate is OFF", () => {
    expect(MCP_OAUTH_EXPOSURE_ENABLED).toBe(false);
  });

  it("tools/call is still refused for every tool", () => {
    const manifest = buildMcpManifest(spec);
    for (const tool of manifest.tools) {
      const args: JsonObject = {};
      const required = (tool.inputSchema.required ?? []) as string[];
      for (const key of required) args[key] = "x";
      const response = handleMcpMessage(manifest, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool.name, arguments: args },
      })!;
      expect(response.result, tool.name).toBeUndefined();
      expect(response.error?.data?.code, tool.name).toBe(
        "MCP_EXECUTION_NOT_ENABLED",
      );
    }
  });

  it("no MCP or well-known OAuth route exists in the app tree", () => {
    const appDir = path.join(process.cwd(), "src/app");
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
        else if (entry.name === "route.ts") routes.push(path.join(dir, entry.name));
      }
    };
    walk(appDir);
    expect(routes.some((r) => /mcp|oauth-protected-resource/i.test(r))).toBe(false);
    for (const route of routes) {
      expect(fs.readFileSync(route, "utf8")).not.toContain("@/lib/mcp");
    }
  });
});
