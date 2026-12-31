/**
 * Invitation editor core — pure section rules (2026-12-15).
 *
 * Research (study, never copy): the best invitation editors are a
 * numbered list of sections beside a live phone preview; each
 * section reads Filled / To fill / Automatic; hiding a section
 * keeps its content; order moves up/down; the cover (names) is
 * never removable; edits show instantly and save without hunting
 * for a button. Waheed gate: emotion first (names + their photo
 * lead), measured 60-30-10 (calm chrome, one gold accent), one
 * focus + one next step per screen (one open section at a time),
 * choice diet (nine sections, no settings dump).
 *
 * Persona-true: capability follows data. A visible-but-empty
 * section renders nothing for guests; a hidden section leaves no
 * ghost; every section is an independent opt-in. Permissions:
 * the editor writes through the manage-gated wedding-film PUT —
 * host/team-with-manage only, guests never reach it.
 *
 * 2027 headroom: sections are data (id + status), so per-section
 * permissions, a resources/media library, section search and new
 * section kinds slot in without a new editor.
 */
import {
  EDITOR_SECTION_IDS,
  type EditorSectionId,
  type WeddingFilm,
} from "./wedding-film";

export type { EditorSectionId };

/** Ceremony order guests read in when the couple never reordered. */
export const DEFAULT_SECTION_ORDER: readonly EditorSectionId[] = EDITOR_SECTION_IDS;

/** The couple's order, completed: their sequence first, any
 *  section they never placed keeps its default relative place. */
export function resolveSectionOrder(
  order: readonly EditorSectionId[] | null | undefined,
): EditorSectionId[] {
  const placed = [...new Set(order ?? [])].filter((id) =>
    EDITOR_SECTION_IDS.includes(id),
  );
  return [...placed, ...DEFAULT_SECTION_ORDER.filter((id) => !placed.includes(id))];
}

export function isSectionHidden(
  film: Pick<WeddingFilm, "hiddenSections">,
  id: EditorSectionId,
): boolean {
  return film.hiddenSections.includes(id);
}

/** Remove a whole section (content kept, guest ghost never) or
 *  bring it back. Countdown/location also flip the legacy
 *  switches the film renderer reads, so both surfaces agree. */
export function toggleSection(
  film: WeddingFilm,
  id: EditorSectionId,
): WeddingFilm {
  const hidden = isSectionHidden(film, id)
    ? film.hiddenSections.filter((s) => s !== id)
    : [...film.hiddenSections, id];
  return {
    ...film,
    hiddenSections: hidden,
    showCountdown: !hidden.includes("countdown"),
    showMap: !hidden.includes("location"),
  };
}

/** Move one step in the couple's order; ends stay put. */
export function moveSection(
  film: WeddingFilm,
  id: EditorSectionId,
  dir: -1 | 1,
): WeddingFilm {
  return moveSectionWithin(film, id, dir, DEFAULT_SECTION_ORDER);
}

/**
 * Move one step among the sections this host actually sees.
 * Occasion hosts never see story/hall/details/gifts, so a move
 * must swap with the next VISIBLE section — swapping past an
 * invisible wedding section would look like a dead button.
 * The stored order keeps every section (wedding-era content is
 * never erased); only the visible sequence changes.
 */
export function moveSectionWithin(
  film: WeddingFilm,
  id: EditorSectionId,
  dir: -1 | 1,
  visible: readonly EditorSectionId[],
): WeddingFilm {
  const order = resolveSectionOrder(film.sectionOrder);
  const seen = order.filter((s) => visible.includes(s));
  const i = seen.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= seen.length) return film;
  [seen[i], seen[j]] = [seen[j], seen[i]];
  let next = 0;
  const merged = order.map((s) =>
    visible.includes(s) ? seen[next++] : s,
  );
  return { ...film, sectionOrder: merged };
}

/**
 * Sections an occasion host edits: exactly the sections
 * occasion guests see. Invite35/Coherence36: story, details
 * and gifts render on occasion ceremonies too, so they are
 * editable here — offering less would strand guest-visible
 * words the host cannot change. Hall stays wedding-film only.
 * The baby welcome never counts down (date clarity only), so
 * it gets no countdown section either. Vocabulary branches on
 * the label; capability still follows data (empty/hidden =
 * no guest ghost). Studio's toggle list filters this to the
 * sections Studio content can back (no ghost toggles).
 */
export function occasionEditorSections(
  eventType: string | null | undefined,
): EditorSectionId[] {
  const sections: EditorSectionId[] = [
    "countdown", "programme", "location", "story",
    "gallery", "music", "details", "gifts",
  ];
  return eventType === "baby-shower"
    ? sections.filter((s) => s !== "countdown")
    : sections;
}

export type SectionStatus = "filled" | "to-fill" | "automatic" | "hidden";

/** What the editor badge says. Automatic = works by itself from
 *  the event facts (countdown); to-fill = visible to guests only
 *  once the couple adds something. */
export function sectionStatus(
  film: WeddingFilm,
  id: EditorSectionId,
  facts: { hasVenue: boolean },
): SectionStatus {
  if (isSectionHidden(film, id)) return "hidden";
  switch (id) {
    case "countdown":
      return "automatic";
    case "programme":
      return film.program.length > 0 ? "filled" : "to-fill";
    case "location":
      return facts.hasVenue || film.mapsUrl || film.mapQuery ||
        film.locationNoteEn || film.locationNoteAr
        ? "filled"
        : "to-fill";
    case "hall":
      return film.hallChoice && film.hallChoice !== "none" ? "filled" : "to-fill";
    case "story":
      return film.storyEn || film.storyAr || film.familiesEn || film.familiesAr
        ? "filled"
        : "to-fill";
    case "gallery":
      return film.coverPhoto || film.photos.length > 0 ? "filled" : "to-fill";
    case "music":
      return film.musicTrackId ? "filled" : "to-fill";
    case "details":
      return film.dressEn || film.dressAr || film.parkingEn || film.parkingAr ||
        film.childrenEn || film.childrenAr || film.doorsTime
        ? "filled"
        : "to-fill";
    case "gifts":
      return film.giftsEn || film.giftsAr || film.giftLinks.length > 0
        ? "filled"
        : "to-fill";
  }
}

/** Sections guests actually get, in the couple's order: visible
 *  and with content (countdown/location follow their facts).
 *  This is the no-ghost rule in one place. */
export function guestSections(
  film: WeddingFilm,
  facts: { hasVenue: boolean; countdownLive: boolean },
): EditorSectionId[] {
  return resolveSectionOrder(film.sectionOrder).filter((id) => {
    if (isSectionHidden(film, id)) return false;
    if (id === "countdown") return facts.countdownLive;
    if (id === "location") return facts.hasVenue || Boolean(film.mapsUrl || film.mapQuery);
    if (id === "hall") return film.hallChoice !== "none" && (facts.hasVenue || film.hallChoice === "photo");
    return sectionStatus(film, id, facts) === "filled";
  });
}

/** Preview tap-to-edit (canvas → section): which editor section a
 *  tap on the guest preview opens. The preview promises "tap the
 *  names, photo, story or music to edit them" — every part must
 *  land somewhere real even when that section is closed or hidden
 *  (hidden stays hidden for guests; the couple edits the draft). */
export type PreviewPart = "names" | "families" | "inviteText" | "photo" | "story" | "music" | "programme" | "location" | "countdown" | "details" | "gifts";
export function previewPartSection(part: PreviewPart): EditorSectionId | "cover" {
  return { names: "cover", families: "cover", inviteText: "cover", photo: "gallery", story: "story", music: "music", programme: "programme", location: "location", countdown: "countdown", details: "details", gifts: "gifts" }[part] as EditorSectionId | "cover";
}
/** DOM event the preview shell dispatches; the editor listens and
 *  opens that section. Detail is a PreviewPart. */
export const EDITOR_OPEN_EVENT = "seat-editor-open-section";

/** Multi-photo pick plan: take only what fits the cap, say how
 *  many were left out — never silently drop a picked photo. */
export function planPhotoSelection(existing: number, picked: number, max: number): { take: number; skipped: number } {
  const room = Math.max(0, max - existing);
  const take = Math.min(room, Math.max(0, picked));
  return { take, skipped: Math.max(0, picked) - take };
}
