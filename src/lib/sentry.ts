/**
 * Sentry error reporting — FREE tier, env-gated, OFF by default
 * (market-gaps2 slice A; setup steps in docs/observability-setup.md).
 *
 * Deliberately NO `@sentry/nextjs` dependency: the recorded decision
 * (ARCHITECTURE.md "Monitoring") was that the SDK needs Shady's
 * approval, and the SDK also adds bundle weight + a build plugin.
 * Instead this posts the documented Sentry envelope format directly
 * to the ingest endpoint derived from `SENTRY_DSN`. Trade-off, named
 * honestly: server errors only, no source maps, no client/browser
 * errors, no performance traces in v1. If those are ever wanted, the
 * SDK swap is contained behind `reportToSentry`.
 *
 * Safety contract (guardrails §3/§8 — no sensitive data in monitoring):
 * - No DSN in env → complete no-op. No DSN is ever committed.
 * - DSN must be https on a *.sentry.io host with a numeric project
 *   id; anything else is refused, so a tampered env value cannot
 *   turn this into an SSRF / data-exfiltration channel.
 * - Only event name, route PATTERN, error code and a scrubbed,
 *   length-capped message are sent. Never request bodies, headers,
 *   cookies, user identity or meta objects.
 * - Scrubbing redacts 43-char token shapes (guest tokens, host
 *   secrets, session/CSRF tokens), token/host/code/pin parameters,
 *   phone numbers and emails before anything leaves the process.
 * - Fire-and-forget with a short timeout; never throws, never blocks
 *   or fails the request that logged the error. Free-tier quota
 *   (5,000 errors/month) is protected by only forwarding logError.
 */

export interface SentryReport {
  event: string;
  route?: string;
  code?: string;
  message?: string;
}

export interface ParsedDsn {
  envelopeUrl: string;
  publicKey: string;
}

const MAX_MESSAGE = 1_000;
const SEND_TIMEOUT_MS = 2_000;

export function parseSentryDsn(dsn: string | undefined): ParsedDsn | null {
  if (!dsn) return null;
  let url: URL;
  try {
    url = new URL(dsn.trim());
  } catch {
    return null;
  }
  const projectId = url.pathname.replace(/\//g, "");
  const hostOk = url.hostname === "sentry.io" || url.hostname.endsWith(".sentry.io");
  if (
    url.protocol !== "https:" ||
    !hostOk ||
    !url.username ||
    !/^\d+$/.test(projectId)
  ) {
    return null;
  }
  return {
    envelopeUrl: `https://${url.hostname}/api/${projectId}/envelope/`,
    publicKey: url.username,
  };
}

const TOKEN_43_RE = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
const PARAM_RE = /\b(token|host|code|pin|secret|password|authorization)\s*[:=]\s*[^\s&"',;]+/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /\+?\d[\d\s()-]{7,}\d/g;
/** Entry-code shape (lib/entry-code.ts), any case — a door credential
 * the phone/param sweeps above do not catch on its own. */
const ENTRY_CODE_RE = /\b[A-Za-z]{2}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2}\b/g;

/** Redact anything credential- or PII-shaped; cap length. */
export function scrubForSentry(value: string): string {
  return value
    .replace(PARAM_RE, "$1=[REDACTED]")
    .replace(ENTRY_CODE_RE, "[REDACTED]")
    .replace(TOKEN_43_RE, "[REDACTED]")
    .replace(EMAIL_RE, "[REDACTED]")
    .replace(PHONE_RE, "[REDACTED]")
    .slice(0, MAX_MESSAGE);
}

export function buildSentryEnvelope(
  report: SentryReport,
  opts: { environment: string; release?: string; eventId?: string },
): string {
  const eventId = opts.eventId ?? crypto.randomUUID().replace(/-/g, "");
  const payload = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: "node",
    level: "error",
    environment: opts.environment,
    ...(opts.release ? { release: opts.release } : {}),
    logger: scrubForSentry(report.event),
    message: { formatted: scrubForSentry(report.message ?? report.event) },
    tags: {
      ...(report.code ? { code: scrubForSentry(report.code) } : {}),
      ...(report.route ? { route: scrubForSentry(report.route) } : {}),
    },
  };
  const header = JSON.stringify({ event_id: eventId, sent_at: payload.timestamp });
  const itemHeader = JSON.stringify({ type: "event" });
  return `${header}\n${itemHeader}\n${JSON.stringify(payload)}\n`;
}

type FetchFn = typeof fetch;

/**
 * Free-tier quota guard (slice C): 5,000 errors/month dies in one
 * bad night if a hot loop logs the same error per request. Cap
 * sends at 10/minute per instance and suppress an identical
 * event+route+code signature for 5 minutes after a successful
 * send. Suppressed errors still land in the structured log — only
 * the Sentry forward is throttled. In-memory only (per lambda
 * instance); that is enough to turn a flood into a trickle.
 */
export const SENTRY_MAX_SENDS_PER_MINUTE = 10;
export const SENTRY_DEDUPE_WINDOW_MS = 5 * 60_000;
let sentryWindowStart = 0;
let sentryWindowCount = 0;
const sentryLastSent = new Map<string, number>();
/** Test seam: clear the quota-guard state. */
export function __resetSentryQuotaGuard(): void {
  sentryWindowStart = 0;
  sentryWindowCount = 0;
  sentryLastSent.clear();
}
function sentryQuotaAllows(signature: string, now: number): boolean {
  if (now - sentryWindowStart >= 60_000) {
    sentryWindowStart = now;
    sentryWindowCount = 0;
  }
  if (sentryWindowCount >= SENTRY_MAX_SENDS_PER_MINUTE) return false;
  const last = sentryLastSent.get(signature);
  return last === undefined || now - last >= SENTRY_DEDUPE_WINDOW_MS;
}

/**
 * Forward one error to Sentry when configured. Returns whether a
 * send was attempted-and-accepted; false when OFF or on any failure.
 * Never throws.
 */
export async function reportToSentry(
  report: SentryReport,
  deps: { env?: Record<string, string | undefined>; fetchFn?: FetchFn; now?: number } = {},
): Promise<boolean> {
  const env = deps.env ?? process.env;
  const parsed = parseSentryDsn(env.SENTRY_DSN);
  if (!parsed) return false;
  const now = deps.now ?? Date.now();
  const signature = `${report.event}|${report.route ?? ""}|${report.code ?? ""}`;
  if (!sentryQuotaAllows(signature, now)) return false;
  const sha = env.VERCEL_GIT_COMMIT_SHA?.trim().toLowerCase();
  const body = buildSentryEnvelope(report, {
    environment: env.SENTRY_ENVIRONMENT || env.VERCEL_ENV || "production",
    release: sha && /^[0-9a-f]{7,40}$/.test(sha) ? sha.slice(0, 12) : undefined,
  });
  try {
    const res = await (deps.fetchFn ?? fetch)(parsed.envelopeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth":
          `Sentry sentry_version=7, sentry_client=seat-invitation/1.0, ` +
          `sentry_key=${parsed.publicKey}`,
      },
      body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (res.ok) {
      sentryWindowCount += 1;
      sentryLastSent.set(signature, now);
      // Bound the map: signatures are event/route/code triples, but
      // a long-lived instance must not accumulate them forever.
      if (sentryLastSent.size > 200) {
        for (const [k, t] of sentryLastSent) {
          if (now - t >= SENTRY_DEDUPE_WINDOW_MS) sentryLastSent.delete(k);
        }
      }
    }
    return res.ok;
  } catch {
    return false;
  }
}
