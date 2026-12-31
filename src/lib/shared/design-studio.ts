/**
 * Studio wiring helpers (S3 step 3) — client-safe shapes for the
 * editor panel. The document type is the server core's
 * (invitation-design.ts); only types cross here, so no
 * node:crypto ever reaches the browser bundle. The server
 * re-validates every document totally on append — these helpers
 * shape, they never authorise.
 */
import type { InvitationDesignDoc } from "../invitation-design";
import { DESIGN_PATTERNS } from "../agent-design";
import { studioFilm, type StudioOccasion, type StudioDraft } from "./studio-draft";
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
  occasion?: string | null,
): GuestDesign | null {
  if (
    headDoc?.patternId && headDoc.shape && headDoc.theme
    && headDoc.film.designId === film.designId
  ) {
    return { theme: { ...headDoc.theme }, shape: { ...headDoc.shape } };
  }
  // Same law as guests (Coherence36): non-wedding preview
  // never wears a wedding catalogue palette absent a
  // confirmed pattern — preview = published.
  const occ = occasion ?? headDoc?.occasion ?? null;
  if (occ && occ !== "wedding") return null;
  return catalogueGuestDesign(film.designId);
}


/**
 * The guest design identity of an allowlisted pattern (S4): what
 * the Studio preview wears after a teddy direction is confirmed
 * into the draft, and what guests open after publish (the head
 * revision carries the same theme+shape). Unknown id = null,
 * never an invented look.
 */
export function guestDesignForPattern(
  patternId: string | null | undefined,
): GuestDesign | null {
  const pattern = DESIGN_PATTERNS.find((p) => p.id === patternId);
  if (!pattern) return null;
  return {
    theme: { ...pattern.theme },
    shape: {
      ritual: pattern.ritual, layout: pattern.layout,
      motif: pattern.motif, nameStyle: pattern.nameStyle,
      seal: pattern.seal, groundTone: pattern.groundTone,
    },
  };
}

/**
 * Studio publish genesis document (S4): the draft becomes design
 * version 1. A teddy direction confirmed into the draft carries
 * its exact allowlisted pattern identity (shape + theme copied
 * from the pattern, server re-validates totally on append); no
 * pattern = honest nulls and the catalogue design stands. The
 * film is the same document guests read, so the keepPattern law
 * holds from the first guest open.
 */
export function studioGenesisDoc(draft: StudioDraft): InvitationDesignDoc {
  const pattern = DESIGN_PATTERNS.find((p) => p.id === draft.patternId);
  return {
    v: 1,
    occasion: draft.occasion,
    patternId: pattern?.id ?? null,
    shape: pattern
      ? {
          ritual: pattern.ritual, layout: pattern.layout,
          motif: pattern.motif, nameStyle: pattern.nameStyle,
          seal: pattern.seal, groundTone: pattern.groundTone,
        }
      : null,
    theme: pattern ? { ...pattern.theme } : null,
    film: studioFilm(draft),
  };
}
