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
