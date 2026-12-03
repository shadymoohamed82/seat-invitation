/**
 * Structured JSON logging (v2.7, architecture round).
 *
 * One line per event, JSON, on stdout — so a log aggregator (or a
 * human with `grep`/`jq`) can filter by route, code and latency
 * without parsing prose. This is the built-in monitoring: no vendor,
 * no account, no DSN, nothing to pay for.
 *
 * Sentry decision (recorded in ARCHITECTURE.md, re-verified
 * 2026-12-03): the Developer plan fits on paper ($0, 1 user, 5,000
 * errors/month, events dropped past quota, no pay-as-you-go) — but
 * no Sentry account or DSN exists, and wiring `@sentry/nextjs` is a
 * new dependency that needs Shady's approval. Until then this logger
 * is the monitoring. If Shady creates a Sentry account, the wiring
 * is: install `@sentry/nextjs`, set `SENTRY_DSN`, and call
 * `reportToSentry` from `logError` — the call sites below already
 * funnel through here, so that is a one-file change, not a rewrite.
 */

export type LogLevel = "info" | "warn" | "error";

export interface LogEvent {
  /** ISO timestamp (UTC). */
  ts: string;
  level: LogLevel;
  /** Short stable name, e.g. "api.error", "audit", "rate-limit". */
  event: string;
  /** Route or operation, e.g. "POST /api/invite/[token]/hold". */
  route?: string;
  /** Request id (x-request-id header, or a generated uuid). */
  requestId?: string;
  /** Unified error code from error-codes.ts, when this is an error. */
  code?: string;
  /** Latency in milliseconds, when measured. */
  latencyMs?: number;
  /** Human-readable detail — never a secret, password, token or PIN. */
  message?: string;
  /** Extra structured fields (ids only, never secrets). */
  meta?: Record<string, unknown>;
}

/**
 * Defence in depth (Wave 5, P2-12 follow-up): no credential-shaped
 * substring may ever reach a log line, even if a future code path
 * interpolates one into an error message. Host secrets, session
 * tokens and CSRF tokens are all 32 random bytes rendered base64url
 * (43 chars, no padding), so that exact shape — plus any `host=`
 * query-param value — is replaced with `[REDACTED]` here, at the
 * single funnel every log line passes through. This is a backstop,
 * not a licence to log secrets: call sites must still never pass one
 * (see LogEvent.message). A longer base64url run (e.g. a 64-char
 * SHA-256 hex hash) is NOT redacted — the boundary lookarounds only
 * match a standalone 43-char token.
 */
const TOKEN_43_RE = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
const HOST_PARAM_RE = /([?&]host=)[^&\s"']+/g;

export function redactSecrets(value: string): string {
  return value.replace(HOST_PARAM_RE, "$1[REDACTED]").replace(TOKEN_43_RE, "[REDACTED]");
}

function redactValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactSecrets(value);
  if (Array.isArray(value) && depth < 3) return value.map((v) => redactValue(v, depth + 1));
  if (value && typeof value === "object" && depth < 3) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, redactValue(v, depth + 1)]),
    );
  }
  return value;
}

/** A log line is only ever written through here, so the shape stays uniform. */
export function logEvent(ev: Omit<LogEvent, "ts">): void {
  const line: LogEvent = {
    ts: new Date().toISOString(),
    ...ev,
    message: ev.message === undefined ? undefined : redactSecrets(ev.message),
    meta: ev.meta === undefined ? undefined : (redactValue(ev.meta) as Record<string, unknown>),
  };
  const out = JSON.stringify(line);
  if (ev.level === "error") console.error(out);
  else if (ev.level === "warn") console.warn(out);
  else console.log(out);
}

export function logInfo(event: string, fields?: Omit<LogEvent, "ts" | "level" | "event">): void {
  logEvent({ level: "info", event, ...fields });
}

export function logWarn(event: string, fields?: Omit<LogEvent, "ts" | "level" | "event">): void {
  logEvent({ level: "warn", event, ...fields });
}

export function logError(event: string, fields?: Omit<LogEvent, "ts" | "level" | "event">): void {
  logEvent({ level: "error", event, ...fields });
  // Sentry hook (inert until a DSN exists — see the file header):
  // when @sentry/nextjs is installed and SENTRY_DSN is set, this is
  // where the same event is forwarded. Nothing is sent today, and
  // nothing here invents a DSN or an account.
}

/** Request id: the caller's x-request-id when present, else a fresh uuid. */
export function requestIdFrom(req: { headers: { get(name: string): string | null } }): string {
  return req.headers.get("x-request-id") ?? crypto.randomUUID();
}
