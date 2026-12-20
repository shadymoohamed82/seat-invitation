"use client";
/**
 * Transform3 settings dissolution: the ghost Access card is dead;
 * door PIN + credential live in the Night room. Old links to
 * #settings-pin / #settings-group-access land in that room — or,
 * for a confirmation-only occasion with no Night, in Guests where
 * the quiet optional-door line lives. Never a dead anchor.
 */
import { useEffect } from "react";

export default function SettingsLegacyRedirect({
  eventId,
  hasNight,
}: {
  eventId: string;
  hasNight: boolean;
}) {
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#settings-pin" || hash === "#settings-group-access") {
      window.location.replace(
        `/events/${encodeURIComponent(eventId)}#${hasNight ? "place-night" : "place-guests"}`,
      );
    }
  }, [eventId, hasNight]);
  return null;
}
