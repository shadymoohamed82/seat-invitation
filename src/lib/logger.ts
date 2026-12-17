/**
 * Structured JSON logging (v2.7, architecture round).
 *
 * One line per event, JSON, on stdout — so a log aggregator (or a
 * human with `grep`/`jq`) can filter by route, code and latency
 * without parsing prose. This is the built-in monitoring: no vendor,
 * no account, no DSN, nothing to pay for.
 *
 * Sentry (market-gaps2 slice A): `logError` also forwards to
 * Sentry via the zero-dependency, env-gated hook in ./sentry.ts —
 * OFF until Shady sets `SENTRY_DSN` in Vercel (free Developer plan,
 * 5,000 errors/month; steps in docs/observability-setup.md). No SDK
 * dependency, no DSN committed, scrubbed fields only.
 */

import { recordLogEvent } from "./metrics";
import { reportToSentry } from "./sentry";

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
  // Operational counters (metrics.ts): level/event/code only, the
  // message and meta never reach the registry. Counting first means
  // even a serialisation failure below is still visible as an error
  // count rather than vanishing silently.
  recordLogEvent(ev.level, ev.event, ev.code);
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
  // Fire-and-forget; no-op without SENTRY_DSN, never throws, and
  // only scrubbed event/route/code/message leave the process.
  void reportToSentry({
    event,
    route: fields?.route,
    code: fields?.code,
    message: fields?.message,
  });
}

/** Request id: the caller's x-request-id when present, else a fresh uuid. */
export function requestIdFrom(req: { headers: { get(name: string): string | null } }): string {
  return req.headers.get("x-request-id") ?? crypto.randomUUID();
}
