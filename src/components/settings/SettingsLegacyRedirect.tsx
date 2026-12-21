"use client";
/**
 * Transform4: the settings route is only a redirect. Every old
 * link lands in the room that now owns the field (hash-aware);
 * a bare /settings lands in Home. Confirmation-only has no
 * Night room — night anchors land on the quiet optional line
 * in Guests, which opens the upgrade controls. Never a dead
 * anchor, never a ghost room.
 */
import { useEffect } from "react";
import { resolveSettingsAnchor, roomForSettingsHash } from "./settingsGroups";

export default function SettingsLegacyRedirect({
  eventId,
  hasNight,
}: {
  eventId: string;
  hasNight: boolean;
}) {
  useEffect(() => {
    const hash = window.location.hash;
    const room = roomForSettingsHash(hash);
    // Legacy/unknown anchors resolve to real ids (night-pin,
    // first group field, place-home) — never a dead hash.
    const anchor =
      room === "night" && !hasNight
        ? "settings-door"
        : resolveSettingsAnchor(hash);
    window.location.replace(
      `/events/${encodeURIComponent(eventId)}#${anchor}`,
    );
  }, [eventId, hasNight]);
  return null;
}
