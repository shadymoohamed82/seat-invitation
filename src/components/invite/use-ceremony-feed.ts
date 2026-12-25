"use client";

/**
 * Design43: the ceremony feed (host's real place) for ticket
 * directions. InviteScreen lifts the feed it already fetches
 * via acceptCeremonyFeed — no extra fetch on the normal path.
 * A guest who lands straight on the card (return visit) never
 * mounts InviteScreen, so one guest-safe fetch of the same
 * feed happens then; failure leaves the venue rule alone,
 * never an invented place.
 */
import { useEffect, useRef, useState } from "react";
import type { CeremonyFeed } from "@/lib/shared/ceremony-feed";

export function useCeremonyFeed(step: string, eventId: string | null) {
  const [ceremonyFeed, setCeremonyFeed] = useState<CeremonyFeed | null>(null);
  const feedFetchedFor = useRef<string | null>(null);

  useEffect(() => {
    if (step !== "card" || !eventId) return;
    if (feedFetchedFor.current === eventId) return;
    feedFetchedFor.current = eventId;
    let cancelled = false;
    fetch(`/api/events/${eventId}/wedding-film`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body) return;
        const c = body.ceremony;
        setCeremonyFeed(
          c && typeof c === "object" && !Array.isArray(c) ? c : null);
      })
      .catch(() => {
        /* directions fall back to the venue rule alone */
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, step]);

  return {
    ceremonyFeed,
    acceptCeremonyFeed: (id: string, feed: CeremonyFeed | null) => {
      feedFetchedFor.current = id;
      setCeremonyFeed(feed);
    },
  };
}
