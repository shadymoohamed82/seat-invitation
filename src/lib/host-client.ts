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

import { DEMO_EVENT_ID_UI } from "@/lib/i18n-client";

function key(eventId: string): string {
  return `host-secret:${eventId}`;
}

/** The secret from the current page URL, if the host arrived via the link. */
export function hostSecretFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("host");
}

const exchanged = new Set<string>();

/**
 * Exchange the URL secret for the HttpOnly host-access cookie
 * (once per event per page load), then drop the secret from this
 * tab's store — the cookie carries access from then on and API
 * calls stop appending `?host=`. Until the exchange lands, calls
 * still carry the secret (old-link path), so nothing races.
 *
 * Two refusals are never retried (ci318-b — dashboard/guests/
 * settings 400-then-429 under the screens harness):
 * - The DEMO event needs no management link (explore mode grants
 *   host openly; the exchange route answers 400 by design), so
 *   the client never asks. The secret stays in the tab store for
 *   the demo-reset call that does want it; API calls keep
 *   appending `?host=` exactly as before.
 * - An HTTP refusal (wrong secret, 429, …) keeps the marker for
 *   this page load: every component calling getHostSecret used to
 *   re-fire the same doomed exchange, burning the 5/min authEvent
 *   budget until legitimate calls 429'd. The same secret cannot
 *   become valid by asking again louder; a fresh page load (the
 *   host re-opening their link) tries once more. Only a network
 *   failure — no answer at all — clears the marker for a retry.
 * Rate limits themselves are untouched.
 */
function exchangeSecret(eventId: string, secret: string): void {
  if (eventId === DEMO_EVENT_ID_UI) return;
  const marker = `${eventId}:${secret}`;
  if (exchanged.has(marker)) return;
  exchanged.add(marker);
  void fetch(`/api/events/${encodeURIComponent(eventId)}/host-exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret }),
  })
    .then(async (res) => {
      if (!res.ok) {
        // Recovery 7B: a 403 refusal means this secret is retired
        // (account-owned event) or simply not valid — either way it
        // can never become authority again. Drop it from the tab so
        // later loads stop re-firing the doomed exchange (burning
        // the 5/min authEvent budget) and API calls stop appending
        // a dead ?host=. Account session, or the private gate, is
        // the truth from here. Other refusals (429) keep the secret:
        // it may still be valid once the budget refills.
        if (res.status === 403) clearHostSecret(eventId);
        return;
      }
      const data = await res.json().catch(() => null) as
        { role?: unknown; ok?: unknown } | null;
      // Only a real exchange answer (role minted / ok) may drop
      // the tab's working secret; a malformed 200 keeps it, so
      // the host is never locked out by an unreadable answer.
      if (typeof data?.role === "string" || data?.ok === true) {
        clearHostSecret(eventId);
      }
      // Refused: marker stays — no retry storm this page load.
    })
    .catch(() => exchanged.delete(marker));
}

/** Remove `?host=` from the address bar without a navigation. */
export function scrubHostSecretFromUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("host")) return;
  url.searchParams.delete("host");
  window.history.replaceState(window.history.state, "", url.toString());
}

/** The secret we have for this event: URL first, then this tab's store. */
export function getHostSecret(eventId: string): string | null {
  if (typeof window === "undefined") return null;
  const fromUrl = hostSecretFromUrl();
  if (fromUrl) {
    saveHostSecret(eventId, fromUrl);
    scrubHostSecretFromUrl();
    exchangeSecret(eventId, fromUrl);
    return fromUrl;
  }
  try {
    const stored = window.sessionStorage.getItem(key(eventId));
    if (stored) exchangeSecret(eventId, stored);
    return stored;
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
  // Account session CSRF first, host-access cookie CSRF second —
  // whichever ambient credential this tab holds.
  const match =
    /(?:^|; )si_csrf=([^;]*)/.exec(document.cookie) ??
    /(?:^|; )si_host_csrf=([^;]*)/.exec(document.cookie);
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
