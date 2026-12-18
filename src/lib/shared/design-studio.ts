/**
 * Studio wiring helpers (S3 step 3) — client-safe shapes for the
 * editor panel. The document type is the server core's
 * (invitation-design.ts); only types cross here, so no
 * node:crypto ever reaches the browser bundle. The server
 * re-validates every document totally on append — these helpers
 * shape, they never authorise.
 */
import type { InvitationDesignDoc } from "../invitation-design";
import type { StudioOccasion } from "./studio-draft";
import type { WeddingFilm } from "./wedding-film";
import {
  catalogueGuestDesign,
  type GuestDesign,
} from "./guest-design";

/**
 * The host's current editor film as a human design document.
 * Pattern identity (an applied direction) is kept only while the
 * film design is the one that direction left behind: the moment
 * the host hand-picks a different catalogue design, the pattern
 * no longer describes their invitation and is dropped, never
 * silently carried onto a look it does not match.
 */
export function humanDesignDoc(
  film: WeddingFilm,
  headDoc: InvitationDesignDoc | null,
  occasion: StudioOccasion,
): InvitationDesignDoc {
  const keepPattern = headDoc !== null
    && headDoc.patternId !== null
    && headDoc.film.designId === film.designId;
  return {
    v: 1,
    occasion,
    patternId: keepPattern ? headDoc.patternId : null,
    shape: keepPattern ? headDoc.shape : null,
    theme: keepPattern ? headDoc.theme : null,
    film,
  };
}

/** Launch-four occasions get the panel; legacy occasion labels
 *  (katb-kitab/henna/baby) keep their editor exactly as today —
 *  the design document's occasion vocabulary is launch-4. */
export function designOccasionFor(
  eventType: string | null | undefined,
): StudioOccasion | null {
  switch (eventType) {
    case "wedding":
    case "engagement":
    case "birthday":
    case "graduation":
      return eventType;
    default:
      return null;
  }
}

/**
 * The guest design identity for the editor preview (S3 step 4):
 * the same merge law guests get (guestInvitationSource) — head
 * pattern while the film design is still the one that direction
 * left, else the catalogue look, else the house look. Preview
 * truth: what the host sees is what guests open.
 */
export function guestDesignForEditor(
  headDoc: InvitationDesignDoc | null,
  film: WeddingFilm,
): GuestDesign | null {
  if (
    headDoc?.patternId && headDoc.shape && headDoc.theme
    && headDoc.film.designId === film.designId
  ) {
    return { theme: { ...headDoc.theme }, shape: { ...headDoc.shape } };
  }
  return catalogueGuestDesign(film.designId);
}
