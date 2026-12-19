/**
 * Per-request deduped reads for the invitation pages (perf slice
 * 2026-12-19). generateMetadata and the page component both resolve
 * the same guest/event/venue; without React cache() each ran its
 * own queries (guest x2, event x2-3 per HTML request — pooler
 * round-trips on Postgres). cache() memoises within ONE request
 * only: nothing is shared across guests, nothing outlives the
 * response, and the client preview API read is unchanged.
 */
import { cache } from "react";
import { getDeletedEvent, getDeletedEventByToken, getEvent } from "@/features/events";
import { getDeletedGuestByToken, getGuestByToken } from "@/features/guests";
import { getVenue } from "@/features/seating";

export const cachedGuestByToken = cache(getGuestByToken);
export const cachedDeletedGuestByToken = cache(getDeletedGuestByToken);
export const cachedEvent = cache(getEvent);
export const cachedDeletedEvent = cache(getDeletedEvent);
export const cachedDeletedEventByToken = cache(getDeletedEventByToken);
export const cachedVenue = cache(getVenue);
