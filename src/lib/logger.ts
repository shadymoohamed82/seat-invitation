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

/** A log line is only ever written through here, so the shape stays uniform. */
export function logEvent(ev: Omit<LogEvent, "ts">): void {
  const line: LogEvent = { ts: new Date().toISOString(), ...ev };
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
