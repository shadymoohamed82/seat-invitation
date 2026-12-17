/**
 * MCP OAuth 2.1 resource-server preparation (agentic7 slice B).
 *
 * Pure contract code only: it builds the RFC 9728 Protected Resource
 * Metadata document a future transport would publish, formats the
 * WWW-Authenticate challenge, parses a Bearer credential, rejects
 * every non-OAuth credential carrier this product has, and checks
 * access-token claims. It opens no route, publishes nothing, verifies
 * no signature, and grants nothing — tools/call stays refused in
 * protocol.ts regardless of anything here. See docs/mcp-server.md.
 *
 * There is deliberately NO default authorization server and NO default
 * resource URI baked in: Seat Invitation has not chosen an
 * authorization server yet, and publishing metadata that names an
 * invented issuer would be a lie clients would act on. A caller must
 * supply both explicitly, and invalid input throws (fail-closed).
 */
import { MCP_CREATE_SCOPE, MCP_READ_SCOPE } from "./registry";
import type { McpTool, McpWriteTool } from "./types";

/**
 * Exposure gate. Nothing reads this to enable anything; it exists so
 * the OFF state is a named, test-pinned fact. Flipping it is not a
 * switch — a real server still needs the authorization-server
 * decision, signature verification, an account-bound executor, and a
 * transport, each its own reviewed slice (docs/mcp-server.md).
 */
export const MCP_OAUTH_EXPOSURE_ENABLED = false as const;

/**
 * Scopes advertised by default: read-only. seat:create exists in
 * the contract (draft creation, create-invitation.ts) but is only
 * advertised when a caller explicitly opts the write surface in —
 * which no transport may do before the exposure gate flips.
 */
export const MCP_OAUTH_SCOPES = [MCP_READ_SCOPE] as const;
export const MCP_OAUTH_WRITE_SCOPES = [MCP_CREATE_SCOPE] as const;
export const MCP_OAUTH_ALL_SCOPES = [MCP_READ_SCOPE, MCP_CREATE_SCOPE] as const;
export type McpOAuthScope = (typeof MCP_OAUTH_ALL_SCOPES)[number];

/**
 * Canonical path of the future MCP resource on the site origin. The
 * resource identifier (and therefore the token audience) is
 * `<canonical origin>/mcp` — never the site root, so a token minted
 * for some other audience can never double as an MCP token.
 */
export const MCP_RESOURCE_PATH = "/mcp";

/** RFC 9728 section 3.1 well-known prefix for the metadata document. */
const WELL_KNOWN_PREFIX = "/.well-known/oauth-protected-resource";

export interface McpOAuthConfig {
  /** Canonical resource URI, e.g. "https://seat-invitation.vercel.app/mcp". */
  resource: string;
  /**
   * Issuer identifiers of the authorization server(s) that may mint
   * tokens for this resource. At least one is required (MCP
   * authorization spec); there is no default.
   */
  authorizationServers: readonly string[];
}

/** RFC 9728 Protected Resource Metadata (the fields we can state truthfully). */
export interface McpProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  scopes_supported: McpOAuthScope[];
  /** Header only: a token in a query string or form body is never accepted. */
  bearer_methods_supported: ["header"];
  resource_name: string;
}

function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

/**
 * Parse a URL that may identify a resource or an issuer: https only
 * (http solely on loopback, for local development), and never
 * carrying userinfo, a query, or a fragment — credentials and tokens
 * must not ride inside an identifier.
 */
function parseIdentifierUrl(raw: string, label: string): URL {
  const value = typeof raw === "string" ? raw.trim() : "";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`MCP OAuth: ${label} is not an absolute URL`);
  }
  const secure =
    url.protocol === "https:" ||
    (url.protocol === "http:" && isLoopback(url.hostname));
  if (!secure) {
    throw new Error(`MCP OAuth: ${label} must use https (http only on loopback)`);
  }
  if (url.username || url.password) {
    throw new Error(`MCP OAuth: ${label} must not carry userinfo`);
  }
  if (url.search || url.hash) {
    throw new Error(`MCP OAuth: ${label} must not carry a query or fragment`);
  }
  return url;
}

/** Validate the config and return it in canonical form. Throws on any drift. */
export function validateMcpOAuthConfig(config: McpOAuthConfig): McpOAuthConfig {
  const resourceUrl = parseIdentifierUrl(config.resource, "resource");
  if (resourceUrl.pathname !== MCP_RESOURCE_PATH) {
    throw new Error(
      `MCP OAuth: resource path must be exactly ${MCP_RESOURCE_PATH}`,
    );
  }
  const resource = `${resourceUrl.origin}${MCP_RESOURCE_PATH}`;
  if (config.resource.trim() !== resource) {
    // RFC 9728 section 3.3: clients reject metadata whose resource is
    // not identical to the URL they called. Refuse non-canonical
    // spellings (case, default port, trailing dot) up front instead
    // of publishing a document every client must discard.
    throw new Error("MCP OAuth: resource must be spelled canonically");
  }
  const servers = config.authorizationServers ?? [];
  if (servers.length === 0) {
    throw new Error(
      "MCP OAuth: at least one authorization server is required; none is chosen yet",
    );
  }
  const seen = new Set<string>();
  for (const issuer of servers) {
    parseIdentifierUrl(issuer, "authorization server");
    const trimmed = issuer.trim();
    if (seen.has(trimmed)) {
      throw new Error("MCP OAuth: duplicate authorization server");
    }
    seen.add(trimmed);
  }
  return { resource, authorizationServers: [...seen] };
}

/**
 * Build the RFC 9728 metadata document. Data only — nothing serves
 * it until a transport slice wires the well-known route behind the
 * exposure gate with a real authorization server configured.
 */
export function buildMcpProtectedResourceMetadata(
  config: McpOAuthConfig,
  options?: { includeCreateScope?: boolean },
): McpProtectedResourceMetadata {
  const valid = validateMcpOAuthConfig(config);
  return {
    resource: valid.resource,
    authorization_servers: [...valid.authorizationServers],
    scopes_supported: options?.includeCreateScope
      ? [...MCP_OAUTH_ALL_SCOPES]
      : [...MCP_OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Seat Invitation",
  };
}

/**
 * Where the metadata document will live for a resource: RFC 9728
 * section 3.1 inserts the well-known string between host and path,
 * so `<origin>/mcp` maps to
 * `<origin>/.well-known/oauth-protected-resource/mcp`.
 */
export function mcpProtectedResourceMetadataUrl(resource: string): string {
  const url = parseIdentifierUrl(resource, "resource");
  if (url.pathname !== MCP_RESOURCE_PATH) {
    throw new Error(
      `MCP OAuth: resource path must be exactly ${MCP_RESOURCE_PATH}`,
    );
  }
  return `${url.origin}${WELL_KNOWN_PREFIX}${MCP_RESOURCE_PATH}`;
}

export type McpChallengeError = "invalid_token" | "insufficient_scope";

/**
 * Format the WWW-Authenticate challenge for a 401 (no/invalid token)
 * or 403 (insufficient scope) answer. Every value is either derived
 * from the validated resource URL or a fixed string — caller text
 * never reaches the header, so header injection has no surface.
 */
export function buildMcpWwwAuthenticateChallenge(input: {
  resource: string;
  error?: McpChallengeError;
  scope?: McpOAuthScope;
}): string {
  const scope = input.scope ?? MCP_READ_SCOPE;
  if (!(MCP_OAUTH_ALL_SCOPES as readonly string[]).includes(scope)) {
    throw new Error(`MCP OAuth: unsupported scope "${String(scope)}"`);
  }
  const parts = [
    `resource_metadata="${mcpProtectedResourceMetadataUrl(input.resource)}"`,
    `scope="${scope}"`,
  ];
  if (input.error !== undefined) {
    if (input.error !== "invalid_token" && input.error !== "insufficient_scope") {
      throw new Error(`MCP OAuth: unsupported challenge error`);
    }
    parts.push(`error="${input.error}"`);
  }
  return `Bearer ${parts.join(", ")}`;
}

/**
 * The scope a tool requires, read from the manifest contract.
 * Anything other than seat:read or null is drift and throws.
 */
export function requiredScopeForMcpTool(tool: McpTool): McpOAuthScope | null {
  const scope = tool._meta["seat-invitation/scope"];
  if (scope === null) return null;
  if (scope === MCP_READ_SCOPE) return MCP_READ_SCOPE;
  throw new Error(`MCP OAuth: tool ${tool.name} names unknown scope`);
}

/**
 * The scope a write tool requires. seat:create only — a write tool
 * claiming seat:read (or anything else) is drift and throws, so
 * read consent can never be stretched into creation.
 */
export function requiredScopeForMcpWriteTool(tool: McpWriteTool): McpOAuthScope {
  const scope = tool._meta["seat-invitation/scope"];
  if (scope === MCP_CREATE_SCOPE) return MCP_CREATE_SCOPE;
  throw new Error(`MCP OAuth: write tool ${tool.name} names unknown scope`);
}

/** Exact scope membership: no wildcards, no prefixes, case-sensitive. */
export function hasMcpScope(
  granted: string | readonly string[] | undefined,
  required: McpOAuthScope = MCP_READ_SCOPE,
): boolean {
  // Exact membership below: seat:read never satisfies seat:create.
  if (!granted) return false;
  const scopes = typeof granted === "string" ? granted.split(/\s+/) : granted;
  return scopes.some((scope) => scope === required);
}

// RFC 6750 b64token: the only shape an Authorization: Bearer value may take.
const BEARER_TOKEN = /^[A-Za-z0-9\-._~+/]+=*$/;
const MAX_TOKEN_LENGTH = 8192;

export type McpBearerParse =
  | { ok: true; token: string }
  | { ok: false; reason: "missing" | "not-bearer" | "malformed" };

/**
 * Parse an Authorization header value. Only the Bearer scheme is an
 * OAuth credential; Basic, cookie-style, or any other scheme is
 * refused by type, whatever value it carries.
 */
export function parseMcpBearerToken(
  authorization: string | undefined | null,
): McpBearerParse {
  if (typeof authorization !== "string" || authorization.trim() === "") {
    return { ok: false, reason: "missing" };
  }
  const match = /^Bearer[ ]+(\S+)$/i.exec(authorization.trim());
  if (!match) {
    return /^Bearer\b/i.test(authorization.trim())
      ? { ok: false, reason: "malformed" }
      : { ok: false, reason: "not-bearer" };
  }
  const token = match[1];
  if (token.length > MAX_TOKEN_LENGTH || !BEARER_TOKEN.test(token)) {
    return { ok: false, reason: "malformed" };
  }
  return { ok: true, token };
}

/**
 * Credential carriers of this product that an MCP transport must
 * never accept, by header name. The account session cookie, host
 * secret, door credential/PIN, guest token, and CSRF token are
 * browser/door credentials — an external agent presenting one is
 * either confused or replaying a secret it should never hold.
 */
const FORBIDDEN_HEADERS: ReadonlySet<string> = new Set([
  "cookie",
  "x-csrf-token",
  "x-door-credential",
  "x-door-pin",
  "x-host-secret",
  "x-guest-token",
  "x-api-key",
]);

/** Same rule for query parameters: tokens never travel in a URL. */
const FORBIDDEN_QUERY_KEYS: ReadonlySet<string> = new Set([
  "host",
  "pin",
  "door",
  "credential",
  "token",
  "access_token",
  "refresh_token",
  "guest_token",
  "secret",
  "password",
  "api_key",
  "apikey",
  "session",
  "authorization",
  "cookie",
  "csrf",
]);

export type McpCarrierCheck =
  | { ok: true }
  | { ok: false; rejected: string[] };

/**
 * Inspect a future transport request for non-OAuth credential
 * carriers. Returns carrier NAMES only, never values. `ok: true`
 * grants nothing — it only says no forbidden credential type was
 * presented; authentication is a separate, unbuilt layer.
 */
export function inspectMcpCredentialCarriers(input: {
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown> | URLSearchParams;
}): McpCarrierCheck {
  const rejected: string[] = [];
  for (const [name, value] of Object.entries(input.headers ?? {})) {
    if (value === undefined || value === "") continue;
    const lower = name.toLowerCase();
    if (FORBIDDEN_HEADERS.has(lower)) rejected.push(`header:${lower}`);
    if (lower === "authorization") {
      const header = Array.isArray(value) ? value.join(", ") : value;
      if (!parseMcpBearerToken(header).ok) rejected.push("header:authorization");
    }
  }
  const queryKeys =
    input.query instanceof URLSearchParams
      ? [...input.query.keys()]
      : Object.keys(input.query ?? {});
  for (const key of queryKeys) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_QUERY_KEYS.has(lower)) rejected.push(`query:${lower}`);
  }
  return rejected.length === 0 ? { ok: true } : { ok: false, rejected };
}

export interface McpTokenClaimsResult {
  ok: boolean;
  /** The token subject (account binding point) when ok. */
  subject?: string;
  scopes: string[];
  /** Machine-readable refusal reasons; empty when ok. */
  reasons: string[];
}

function claimScopes(claims: Record<string, unknown>): string[] {
  const scopes = new Set<string>();
  if (typeof claims.scope === "string") {
    for (const scope of claims.scope.split(/\s+/)) if (scope) scopes.add(scope);
  }
  if (Array.isArray(claims.scp)) {
    for (const scope of claims.scp) {
      if (typeof scope === "string" && scope) scopes.add(scope);
    }
  }
  return [...scopes];
}

/**
 * Check decoded access-token claims against this resource: issuer on
 * the allowlist, audience exactly this resource (RFC 8707 binding),
 * live expiry, a subject to bind the account to, and the required
 * scope (seat:read by default; seat:create for draft creation). This assumes a future layer has ALREADY verified the token
 * signature against the issuer's JWKS — claims alone authenticate
 * nobody, and nothing here executes a tool.
 */
export function validateMcpAccessTokenClaims(
  claims: Record<string, unknown>,
  config: McpOAuthConfig,
  options: {
    nowSeconds: number;
    clockSkewSeconds?: number;
    /** Scope this call needs; defaults to seat:read. The create
     *  tool passes seat:create — a read-only token is refused. */
    requiredScope?: McpOAuthScope;
  },
): McpTokenClaimsResult {
  const valid = validateMcpOAuthConfig(config);
  const skew = options.clockSkewSeconds ?? 60;
  if (!Number.isFinite(skew) || skew < 0 || skew > 300) {
    throw new Error("MCP OAuth: clock skew must be 0-300 seconds");
  }
  const reasons: string[] = [];
  if (
    typeof claims.iss !== "string" ||
    !valid.authorizationServers.includes(claims.iss)
  ) {
    reasons.push("issuer-not-allowed");
  }
  const audiences =
    typeof claims.aud === "string"
      ? [claims.aud]
      : Array.isArray(claims.aud)
        ? claims.aud.filter((a): a is string => typeof a === "string")
        : [];
  if (!audiences.includes(valid.resource)) reasons.push("audience-mismatch");
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp)) {
    reasons.push("expiry-missing");
  } else if (claims.exp <= options.nowSeconds - skew) {
    reasons.push("token-expired");
  }
  if (
    typeof claims.nbf === "number" &&
    claims.nbf > options.nowSeconds + skew
  ) {
    reasons.push("token-not-yet-valid");
  }
  const subject =
    typeof claims.sub === "string" &&
    claims.sub.length > 0 &&
    claims.sub.length <= 256 &&
    !/\s/.test(claims.sub)
      ? claims.sub
      : undefined;
  if (!subject) reasons.push("subject-missing");
  const scopes = claimScopes(claims);
  if (!hasMcpScope(scopes, options.requiredScope ?? MCP_READ_SCOPE)) {
    reasons.push("scope-missing");
  }
  return {
    ok: reasons.length === 0,
    ...(reasons.length === 0 ? { subject } : {}),
    scopes,
    reasons,
  };
}
