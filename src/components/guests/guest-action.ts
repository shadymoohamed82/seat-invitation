/**
 * One guest-row action (approve/remove/rename/set-phone/revoke…)
 * with an honest failure reason. Silently reloading after a refused
 * PATCH made a failed rename look saved (name-system, 2026-12-18);
 * now the caller shows the notice this returns, or null on success.
 */
import { hostFetch } from "@/lib/host-client";
import { translateKnownMessage } from "@/lib/i18n-client";
import type { GuestImportNotice } from "./GuestImportSection";
import type { Dict } from "@/lib/i18n-client";

export async function runGuestAction(
  eventId: string,
  guestId: string,
  action: string,
  extra: Record<string, unknown> | undefined,
  dict: Dict,
): Promise<GuestImportNotice | null> {
  const fail = (reason: string): GuestImportNotice => ({
    title: dict.errorTitle, reason, action: dict.errorNext,
  });
  try {
    const res = await hostFetch(`/api/events/${eventId}/guests/${guestId}`, eventId, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(extra ?? {}) }),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => null);
    return fail(
      typeof data?.error === "string"
        ? translateKnownMessage(data.error, dict)
        : dict.errorWhy,
    );
  } catch {
    return fail(dict.errorWhy);
  }
}
