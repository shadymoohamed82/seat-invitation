/**
 * Content-Security-Policy construction — the one place the full
 * policy is spelled out (CSP nonce round).
 *
 * Why a per-request nonce is affordable here: every page in this
 * app already renders dynamically (21 of 23 pages export
 * `force-dynamic`; /checkin only redirects; /docs sits under a
 * root layout that reads cookies), so the usual Next.js cost of a
 * nonce — losing static prerendering — is already paid. Guest
 * speed is unchanged: no page that was static becomes dynamic.
 *
 * How Next consumes it (verified in the installed next@15.5.29
 * source, dist/server/app-render): the renderer extracts the
 * nonce from the *request* `content-security-policy` header and
 * stamps it on every script Next itself emits (bootstrap, flight
 * data). Middleware therefore sets the policy on both the request
 * headers (for Next) and the response headers (for the browser),
 * plus `x-nonce` so the root layout can hand the same nonce to
 * the next-themes inline script.
 *
 * Directive-by-directive, against real behaviour (grep-verified):
 * - script-src 'self' 'nonce-…' 'strict-dynamic': Next chunks and
 *   the Vercel Analytics script (/_vercel/insights/script.js,
 *   injected by trusted JS) load transitively under
 *   strict-dynamic; 'self' remains for browsers without it.
 *   No 'unsafe-inline', no 'unsafe-eval' in production.
 * - style-src 'self' 'unsafe-inline': honest exception. React
 *   style attributes are used ~800 times, the dashboard print
 *   view renders a <style> element, and Scalar injects styles —
 *   none can carry a nonce without touching forbidden surfaces.
 *   Inline styles cannot execute script; script-src is the XSS
 *   boundary and it stays strict.
 * - img-src 'self' data: blob:: organizer/venue photos are data:
 *   URLs stored in the DB, QR codes are canvas data: URLs, blob:
 *   covers object-URL previews.
 * - font-src 'self' data:: Fontsource fonts are self-hosted;
 *   data: covers any inlined subset.
 * - connect-src 'self': every client fetch/stream (AI assistant,
 *   analytics beacons to /_vercel/insights/*) is same-origin;
 *   no client code fetches an external origin.
 * - media-src 'self' blob:: ceremony music is /music/*.mp3;
 *   blob: covers the door camera stream if surfaced as object URL.
 * - worker-src 'self' blob:: no worker ships today (jsQR runs on
 *   the main thread); blob: keeps bundled-library workers possible
 *   without opening remote workers.
 * - object-src 'none', frame-src 'none': no <object>/<embed>/
 *   <iframe> anywhere in the product.
 * - frame-ancestors 'none', base-uri 'self', form-action 'self':
 *   clickjacking/base-hijack/form-hijack closed; no form posts
 *   off-origin (wa.me and Maps are plain links, not forms).
 *
 * Development only: 'unsafe-eval' (React Refresh) and ws: HMR in
 * connect-src. Production never carries either.
 */

const NONCE_PATTERN = /^[A-Za-z0-9+/=_-]+$/;

export function isValidNonce(nonce: string): boolean {
  return nonce.length >= 16 && NONCE_PATTERN.test(nonce);
}

/** Fresh per-request nonce (Edge + Node: Web Crypto only). */
export function generateNonce(): string {
  return btoa(crypto.randomUUID());
}

export function buildContentSecurityPolicy(
  nonce: string,
  options: { dev?: boolean } = {},
): string {
  if (!isValidNonce(nonce)) {
    throw new Error("Refusing to build CSP with a malformed nonce");
  }
  const dev = options.dev ?? process.env.NODE_ENV === "development";
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
    // Production only (Transform5 review): any stray http://
    // subresource is upgraded instead of mixed-content blocked or
    // sent clear. Dev stays plain-http for localhost HMR.
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.join("; ");
}
