/**
 * Guest invitation source (S3 step 4) — server-only composition.
 *
 * Every guest read (wedding-film GET, ask, general reply gate)
 * resolves through here so the invitation a guest opens, the
 * answers they get and the reply gate they meet can never
 * disagree about which film is live. The caller passes the live
 * film row (another feature's store — composition stays at the
 * route, feature boundaries intact); this reads the head design
 * revision and applies the pure merge law.
 *
 * Fallback is total: no revision, migration 048 absent, or an
 * unreadable head all answer the live film exactly as before
 * step 4 — a guest invitation never breaks because the design
 * store is missing. Writes stay fail-closed in the store; only
 * this guest read is fail-soft, and only toward the film the
 * host already had live.
 */
import {
  guestInvitationSource,
  type GuestInvitationSource,
} from "@/lib/invitation-design";
import type { WeddingFilm } from "@/lib/shared/wedding-film";
import { getHeadDesignRevision } from "./store";

export async function resolveGuestInvitation(
  eventId: string,
  liveFilm: WeddingFilm | null,
  occasion?: string | null,
): Promise<GuestInvitationSource> {
  let headDoc = null;
  try {
    headDoc = (await getHeadDesignRevision(eventId))?.doc ?? null;
  } catch {
    headDoc = null;
  }
  return guestInvitationSource(headDoc, liveFilm, occasion);
}
