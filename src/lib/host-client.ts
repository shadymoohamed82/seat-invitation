/**
 * Host secret on the client — the other half of the secret link (v1.2).
 *
 * Where the secret lives: the host arrives on the dashboard through the
 * secret link (`/events/<id>?host=<secret>`). This module reads it from
 * the URL once, keeps it in sessionStorage for the tab (so navigating
 * between dashboard / guests / settings keeps working without re-pasting
 * the link), and appends it as `?host=` to every host API call.
 *
 * WHY sessionStorage, not localStorage: the secret is a credential. A
 * tab-scoped store dies when the tab closes; a persistent store would
 * keep host access on a shared computer indefinitely. The host can
 * always re-open their link.
 *
 * The secret is NEVER shown in the UI except on the screens that create
 * or regenerate it (creation, Settings → Host access), where the host is
 * told to save it. It is never written to a cookie and never sent to
 * any guest endpoint.
 */
"use client";

function key(eventId: string): string {
  return `host-secret:${eventId}`;
}

/** The secret from the current page URL, if the host arrived via the link. */
export function hostSecretFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("host");
}

/** The secret we have for this event: URL first, then this tab's store. */
export function getHostSecret(eventId: string): string | null {
  if (typeof window === "undefined") return null;
  const fromUrl = hostSecretFromUrl();
  if (fromUrl) {
    saveHostSecret(eventId, fromUrl);
    return fromUrl;
  }
  try {
    return window.sessionStorage.getItem(key(eventId));
  } catch {
    return null;
  }
}

export function saveHostSecret(eventId: string, secret: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key(eventId), secret);
  } catch {
    // Storage unavailable (private mode) — the URL still works for
    // this page load; the host will just paste the link again.
  }
}

export function clearHostSecret(eventId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key(eventId));
  } catch {
    // Nothing to clear.
  }
}

/**
 * The CSRF token for cookie-auth mutations (v2.11, Phase 3): the
 * `si_csrf` cookie is readable by the client on purpose (it is the
 * double-submit half — the secret half lives in the httpOnly
 * session cookie and in the database). A page that is NOT signed in
 * has no such cookie, and the header is simply absent — the server
 * only enforces it when the caller's only credential IS the session
 * cookie, so secret-link calls never need it.
 */
export function getCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = /(?:^|; )si_csrf=([^;]*)/.exec(document.cookie);
  return match ? decodeURIComponent(match[1]) : null;
}

/** `{ "x-csrf-token": … }` when signed in, `{}` otherwise. */
export function csrfHeaders(): Record<string, string> {
  const token = getCsrfToken();
  return token ? { "x-csrf-token": token } : {};
}

/**
 * Append the host secret to a host API URL. Returns the URL unchanged
 * when there is no secret — the server then answers 403, and the UI
 * shows the host gate instead of a silent failure.
 */
export function withHost(url: string, eventId: string): string {
  const secret = getHostSecret(eventId);
  if (!secret) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}host=${encodeURIComponent(secret)}`;
}

/**
 * The host fetch (v2.11): `fetch(withHost(url, eventId), init)`
 * plus the CSRF header when one exists. Every dashboard mutation
 * goes through here so an account-only host (no secret link in the
 * tab — they signed in instead) passes the server's CSRF check,
 * while a secret-link host is unaffected (no cookie, no header,
 * and the server does not enforce CSRF for secret callers).
 * GETs pass through unchanged — the header is harmless on them.
 */
export function hostFetch(
  url: string,
  eventId: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(withHost(url, eventId), {
    ...init,
    headers: { ...csrfHeaders(), ...(init?.headers ?? {}) },
  });
}
