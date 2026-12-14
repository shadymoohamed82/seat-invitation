/**
 * New-event handover actions (row 5, slice 5G): name a deputy on
 * the created panel + open guests/dashboard. Extracted verbatim
 * from useNewEventForm as a per-render factory; the hook owns all
 * state, hook order, and the router.
 */
import type { Dispatch, SetStateAction } from "react";
import { translateKnownMessage, type Dict } from "@/lib/i18n-client";
import type { CreatedEvent } from "./new-event-form-helpers";

export interface NewEventHandoverActionsDeps {
  dict: Dict;
  created: CreatedEvent | null;
  deputyName: string;
  deputyBusy: boolean;
  setDeputyBusy: Dispatch<SetStateAction<boolean>>;
  setDeputyError: Dispatch<SetStateAction<string | null>>;
  setDeputyLink: Dispatch<SetStateAction<string | null>>;
  router: { push: (href: string) => void };
}

export function createNewEventHandoverActions(
  deps: NewEventHandoverActionsDeps,
) {
  const {
    dict, created, deputyName, deputyBusy, setDeputyBusy,
    setDeputyError, setDeputyLink, router,
  } = deps;

  // v2.6 (P0-1): name a deputy right on the handover screen — the
  // deputy link is shown once, like the host link.
  async function nameDeputy() {
    // Slice 6: account-born events name no deputy secret (team instead).
    if (!created?.hostSecret || !deputyName.trim() || deputyBusy) return;
    setDeputyBusy(true);
    setDeputyError(null);
    try {
      const res = await fetch(`/api/events/${created.eventId}/deputy?host=${encodeURIComponent(created.hostSecret)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: deputyName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeputyError(typeof data.error === "string" ? translateKnownMessage(data.error, dict) : dict.errorWhy);
        return;
      }
      const origin = window.location.origin;
      setDeputyLink(`${origin}/events/${created.eventId}?host=${encodeURIComponent(data.deputySecret)}`);
    } catch {
      setDeputyError(dict.errorWhy);
    } finally {
      setDeputyBusy(false);
    }
  }

  // Handover navigation — the created panel calls these; the router
  // stays in the hook so the panel renders without next/navigation.
  // Slice 6: account-born events navigate on the session alone —
  // no secret in the URL. Legacy creation keeps today's link.
  function openGuests() {
    if (!created) return;
    router.push(created.hostSecret
      ? `/events/${created.eventId}/guests?host=${created.hostSecret}`
      : `/events/${created.eventId}/guests`);
  }
  function openDashboard() {
    if (!created) return;
    router.push(created.hostSecret
      ? `/events/${created.eventId}?host=${created.hostSecret}`
      : `/events/${created.eventId}`);
  }

  return { nameDeputy, openGuests, openDashboard };
}
