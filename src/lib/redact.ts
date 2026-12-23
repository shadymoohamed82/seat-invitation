/**
 * Secret/PII redaction funnel (security lane S1).
 *
 * One implementation for every place a string can leave the
 * process in a log line, an audit detail or a Sentry envelope:
 * logger.ts and sentry.ts both redact through here, so a shape
 * fixed once is fixed everywhere (the two used to carry separate
 * pattern lists, and both missed the same shapes).
 *
 * Defence in depth: no credential- or personal-data-shaped
 * substring may survive, even if a future code path interpolates
 * one into an error message. Covered shapes:
 *  - standalone 43-char base64url tokens (host secrets, session
 *    and CSRF tokens are 32 random bytes rendered base64url);
 *    longer runs (64-char SHA-256 hex) are NOT credentials and
 *    survive;
 *  - `Authorization: Bearer <secret>` and bare `Bearer <secret>`
 *    for secrets of any shape/length (cron, webhook, provider);
 *  - passwords embedded in URLs (`postgres://user:pass@host`);
 *  - sensitive query/form params (`?host=…&tab=…` keeps the rest
 *    of the URL diagnosable);
 *  - key=value / JSON credential fields, including camelCase
 *    compounds (`hostSecret`, `guestToken`, `apiKey`,
 *    `x-api-key:`) — the key name survives, the value does not;
 *  - provider key shapes (`sk-…`, `ghp_…`, `AKIA…`);
 *  - grouped activation/recovery codes (3–4 groups of 4) and
 *    session/csrf cookie values by key name, any shape;
 *  - emails, entry codes and phone numbers.
 * This is a backstop, not a licence to log secrets: call sites
 * must still never pass one.
 */
const TOKEN_43_RE = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const URL_CREDENTIAL_RE = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+(@)/gi;
/** Sensitive query/form params: value never survives, name does. */
const SENSITIVE_PARAM_RE =
  /([?&](?:host|token|code|pin|secret|password|email|phone|guest|entry_?code)=)[^&\s"']+/gi;
/**
 * Credential key=value / JSON fields. The key may be a compound
 * containing a sensitive word (`hostSecret`, `x-api-key`), quoted
 * or bare; the value may be quoted or bare. A separator is
 * required, so prose like "code VALIDATION_FAILED" survives.
 */
const SENSITIVE_KV_RE =
  /(["']?(?:[A-Za-z0-9_-]*(?:token|secret|password|passwd|api[_-]?key|authorization|cookie|credential|session|csrf|pin)[A-Za-z0-9_-]*|host|code|email|phone)["']?\s*[:=]\s*)(?!\[REDACTED\])(?:"[^"]*"|'[^']*'|[^\s&"',;}\]]+)/gi;
/**
 * Grouped single-use codes: activation (4 groups of 4,
 * features/access/activation.ts) and host recovery (3 groups of
 * 4, lib/host-recovery.ts), alphabet without 0/O/1/I/L. The
 * lookarounds keep a UUID's interior 4-char groups diagnosable.
 */
const GROUPED_CODE_RE =
  /(?<![A-Za-z0-9-])[A-HJ-KM-NP-Z2-9]{4}(?:-[A-HJ-KM-NP-Z2-9]{4}){2,3}(?![A-Za-z0-9-])/g;
const PROVIDER_KEY_RE =
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g;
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
    .replace(URL_CREDENTIAL_RE, "$1[REDACTED]$2")
    .replace(BEARER_RE, "Bearer [REDACTED]")
    .replace(SENSITIVE_PARAM_RE, "$1[REDACTED]")
    .replace(SENSITIVE_KV_RE, "$1[REDACTED]")
    .replace(PROVIDER_KEY_RE, "[REDACTED]")
    .replace(EMAIL_RE, "[REDACTED]")
    .replace(ENTRY_CODE_RE, "[REDACTED]")
    .replace(GROUPED_CODE_RE, "[REDACTED]")
    .replace(PHONE_EG_RE, "[REDACTED]")
    .replace(PHONE_INTL_RE, "[REDACTED]")
    .replace(TOKEN_43_RE, "[REDACTED]");
}
