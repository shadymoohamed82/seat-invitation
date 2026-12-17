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
 * Defence in depth (Wave 5, P2-12 follow-up; privacy-minimisation
 * slice A): no credential- or personal-data-shaped substring may
 * ever reach a log line, even if a future code path interpolates
 * one into an error message — tokens, sensitive params, emails,
 * entry codes and phone numbers are redacted here, and meta values
 * under personal-data keys (guestName, phone, …) are redacted by
 * key whatever their shape. Host secrets, session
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
/** Sensitive query/form params: value never survives, name does
 * (so `?host=[REDACTED]&tab=dashboard` stays diagnosable). */
const SENSITIVE_PARAM_RE =
  /([?&](?:host|token|code|pin|secret|password|email|phone|guest|entry_?code)=)[^&\s"']+/gi;
const SENSITIVE_KV_RE =
  /\b(token|host|code|pin|secret|password|authorization|email|phone)\s*[:=]\s*[^\s&"',;]+/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Entry-code shape (lib/entry-code.ts), any case — a door credential. */
const ENTRY_CODE_RE = /\b[A-Za-z]{2}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2}\b/g;
/** Egyptian mobile, contiguous or spaced/dashed/dotted, local or +20. */
const PHONE_EG_RE =
  /\b01[0125](?:[\s\-.]?\d){8}\b|\+?20[\s\-.]?1[0125](?:[\s\-.]?\d){8}\b/g;
/** Bare international phone: leading + then 8+ digits with separators. */
const PHONE_INTL_RE = /\+[1-9](?:[\s\-.]?\d){7,14}\b/g;

export function redactSecrets(value: string): string {
  return value
    .replace(SENSITIVE_PARAM_RE, "$1[REDACTED]")
    .replace(SENSITIVE_KV_RE, "$1=[REDACTED]")
    .replace(EMAIL_RE, "[REDACTED]")
    .replace(ENTRY_CODE_RE, "[REDACTED]")
    .replace(PHONE_EG_RE, "[REDACTED]")
    .replace(PHONE_INTL_RE, "[REDACTED]")
    .replace(TOKEN_43_RE, "[REDACTED]");
}

/** Meta keys whose VALUE is personal/credential data by definition,
 * whatever its shape (a guest name has no regex shape). `errorName`
 * is the one exception: it is an error class, not a person. */
const SENSITIVE_META_KEY_RE =
  /(?:^|_)(?:name|phone|email|token|secret|password|pin|code)(?:$|_)|(?:guest|host|entry|door|user|account|organizer)(?:Name|Phone|Email|Token|Secret|Password|Pin|Code)\b|^(?:phone|email|token|secret|password|pin|code|name)$/i;

function redactMetaValue(key: string, value: unknown, depth: number): unknown {
  if (key !== "errorName" && SENSITIVE_META_KEY_RE.test(key)) {
    return typeof value === "string" || typeof value === "number"
      ? "[REDACTED]"
      : redactValue(value, depth);
  }
  return redactValue(value, depth);
}

function redactValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactSecrets(value);
  if (Array.isArray(value) && depth < 3) return value.map((v) => redactValue(v, depth + 1));
  if (value && typeof value === "object" && depth < 3) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        redactMetaValue(k, v, depth + 1),
      ]),
    );
  }
  return value;
}

/** A log line is only ever written through here, so the shape stays uniform. */
export function logEvent(ev: Omit<LogEvent, "ts">): void {
  const line: LogEvent = {
    ts: new Date().toISOString(),
    ...ev,
    // Route is a pattern by contract, but redact anyway: a raw URL
    // smuggled into this field must not carry its token/code/query.
    route: ev.route === undefined ? undefined : redactSecrets(ev.route),
    // requestId is caller-supplied (x-request-id): keep only an
    // opaque id shape, never an email/name a client chose to send.
    requestId:
      ev.requestId === undefined
        ? undefined
        : /^[A-Za-z0-9._-]{1,64}$/.test(ev.requestId)
          ? ev.requestId
          : "[REDACTED]",
    message: ev.message === undefined ? undefined : redactSecrets(ev.message),
    meta: ev.meta === undefined ? undefined : (redactValue(ev.meta) as Record<string, unknown>),
  };
  recordLogEvent(ev.level, ev.event, ev.code);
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
