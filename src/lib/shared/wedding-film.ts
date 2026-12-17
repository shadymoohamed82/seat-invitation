/**
 * Wedding film (Wave 4, W4-04) — pure shared rules, client-safe.
 *
 * The wedding invitation as a film ending in a real hall, on the ONE
 * link the couple sends all guests (Shady 2026-12-13). Everything is
 * optional — nothing forced: no photos = a typographic hero, no
 * music = silence, no practical rows = no gaps. Private links remain
 * a host choice and render the same film.
 *
 * Storage law (wedding-host report): couple photos are DB data URLs
 * (the photo-storage switch), capped at 7 × ~180 KB so a wedding
 * cannot eat the free database. Music is NEVER stored in the DB:
 * only the bundled royalty-free tracks below (static files, licence
 * proof in docs/music-licences.md). Host music upload waits for
 * object storage + rights confirmation — deliberately not built.
 */
import { isWeddingDesignId, type WeddingDesignId } from "./wedding-design";
import { normalizeFocalAxis, type PhotoFocal } from "./photo-focal";
import { normalizeHttpsUrl } from "./input-normalize";

export const MAX_WEDDING_PHOTOS = 7;
export const MAX_WEDDING_PHOTO_BYTES = 180 * 1024;
export const MAX_GIFT_LINKS = 3;
export const MAX_PROGRAMME_ROWS = 6;

export interface WeddingTrack {
  id: string;
  src: string;
  /** i18n key for the host-facing track name. */
  nameKey: "filmTrackGoldenHour" | "filmTrackFirstDance" | "filmTrackEveningGarden";
}

/** Bundled royalty-free tracks — original compositions made for this
 * product, served as static files. Never DB bytes, never a URL the
 * host can point at someone else's recording. */
export const WEDDING_TRACKS: WeddingTrack[] = [
  { id: "golden-hour", src: "/music/golden-hour.mp3", nameKey: "filmTrackGoldenHour" },
  { id: "first-dance", src: "/music/first-dance.mp3", nameKey: "filmTrackFirstDance" },
  { id: "evening-garden", src: "/music/evening-garden.mp3", nameKey: "filmTrackEveningGarden" },
];

export function weddingTrack(id: string | null | undefined): WeddingTrack | null {
  return WEDDING_TRACKS.find((t) => t.id === id) ?? null;
}

export type WeddingPhase = "save-the-date" | "invitation" | "thank-you";
export type WeddingPhaseMode = "auto" | WeddingPhase;

export interface WeddingPhoto extends PhotoFocal {
  dataUrl: string;
  captionEn: string;
  captionAr: string;
  /** Host-chosen focal point (photo-focal.ts): percents every
   *  crop honours via object-position. Absent = centre, the
   *  pre-focal behaviour; persisted inside the film JSON. */
}

export interface GiftLink {
  label: string;
  url: string;
}

/** How the couple chose to show their hall on the ONE link
 * (Shady 2026-12-13: the couple must have the CHOICE). null =
 * not chosen yet — guests see exactly what they saw before this
 * choice existed. Every mode is optional and changeable anytime. */
export type HallChoiceMode = "photo" | "shape" | "ready" | "none";

export interface WeddingFilm {
  /** Full-film switch: phases (save-the-date/thank-you), gifts and
   *  hall presentation on the link. It does NOT gate the default
   *  ceremony feed — adding photos/programme/music/dress is itself
   *  the opt-in there (see ceremony-feed.ts); showInCeremony is
   *  that feed's explicit hide switch. */
  enabled: boolean;
  /** Ceremony feed visibility. Default true (legacy rows included):
   *  what the couple added shows in the default ceremony. False =
   *  private draft, guests see the typographic ceremony only. */
  showInCeremony: boolean;
  /** Catalogue design the couple chose; null = never chosen, the
   *  pre-catalogue look stands (see wedding-design.ts). */
  designId: WeddingDesignId | null;
  /** The couple's hall presentation choice; null = undecided. */
  hallChoice: HallChoiceMode | null;
  /** (a) Their own hall photo — works with no venue attached. */
  hallPhoto: WeddingPhoto | null;
  /** (b) Their words about the hall shape, shown with the twin. */
  hallNoteEn: string;
  hallNoteAr: string;
  photos: WeddingPhoto[];
  /** Distinct opening/cover photo slot: the one image the
   *  invitation opens on, chosen apart from the gallery moments.
   *  Null = legacy behaviour (first gallery photo opens). Cover +
   *  gallery share the MAX_WEDDING_PHOTOS cap — the DB budget the
   *  cap protects does not grow with the new slot. */
  coverPhoto: WeddingPhoto | null;
  /** Bundled track id, or null for silence. */
  musicTrackId: string | null;
  familiesEn: string;
  familiesAr: string;
  storyEn: string;
  storyAr: string;
  /** "The night" practical block — every row optional. */
  doorsTime: string;
  locationNoteEn: string;
  locationNoteAr: string;
  mapsUrl: string;
  dressEn: string;
  dressAr: string;
  parkingEn: string;
  parkingAr: string;
  childrenEn: string;
  childrenAr: string;
  /** Gifts, display-only: the couple's words + external links. */
  giftsEn: string;
  giftsAr: string;
  giftLinks: GiftLink[];
  /** Same-link phases: host override, or auto by date. */
  phaseMode: WeddingPhaseMode;
  /** Auto: before this instant the link is a save-the-date. */
  saveTheDateUntil: string | null;
  thankYouEn: string;
  thankYouAr: string;
  /** Day program timeline — optional rows, host's choice. */
  program: { time: string; labelEn: string; labelAr: string }[];
  /** Section choices: countdown + map shown only if the couple wants. */
  showCountdown: boolean;
  showMap: boolean;
  /** Editor core (2026-12-15): the couple's own section order +
   *  removed sections. Empty order = ceremony default order; a
   *  hidden section keeps its content (hide ≠ delete) and leaves
   *  no ghost on the guest link. The cover/names are never a
   *  removable section. Logic: invitation-editor.ts. */
  sectionOrder: EditorSectionId[];
  hiddenSections: EditorSectionId[];
  /** The place exactly as it is named on the map (host-typed),
   *  used for directions when no maps link is pasted. Fixes the
   *  wrong-map bug: searching a sample/built-in hall name (or a
   *  generic venue name alone) lands guests on a different place. */
  mapQuery: string;
}

/** Guest-visible invitation sections the editor can add, remove
 *  and reorder. Capability still follows data: a visible section
 *  with no content renders nothing for guests. */
export type EditorSectionId =
  | "countdown" | "programme" | "location" | "hall" | "story"
  | "gallery" | "music" | "details" | "gifts";

export const EDITOR_SECTION_IDS: readonly EditorSectionId[] = [
  "countdown", "programme", "location", "hall", "story",
  "gallery", "music", "details", "gifts",
];

export function isEditorSectionId(v: unknown): v is EditorSectionId {
  return typeof v === "string" && (EDITOR_SECTION_IDS as readonly string[]).includes(v);
}

export function emptyWeddingFilm(): WeddingFilm {
  return {
    enabled: false,
    showInCeremony: true,
    designId: null,
    hallChoice: null,
    hallPhoto: null,
    hallNoteEn: "",
    hallNoteAr: "",
    photos: [],
    coverPhoto: null,
    musicTrackId: null,
    familiesEn: "",
    familiesAr: "",
    storyEn: "",
    storyAr: "",
    doorsTime: "",
    locationNoteEn: "",
    locationNoteAr: "",
    mapsUrl: "",
    dressEn: "",
    dressAr: "",
    parkingEn: "",
    parkingAr: "",
    childrenEn: "",
    childrenAr: "",
    giftsEn: "",
    giftsAr: "",
    giftLinks: [],
    phaseMode: "auto",
    saveTheDateUntil: null,
    thankYouEn: "",
    thankYouAr: "",
    program: [],
    showCountdown: true,
    showMap: true,
    sectionOrder: [],
    hiddenSections: [],
    mapQuery: "",
  };
}

/**
 * Which phase the ONE link shows right now. Host override wins;
 * auto derives from dates: save-the-date until the host's date,
 * thank-you from the morning after the event (event + 12h, so the
 * entry card still rules on the night itself).
 */
export function resolveWeddingPhase(
  film: Pick<WeddingFilm, "phaseMode" | "saveTheDateUntil">,
  eventDateIso: string,
  now: Date,
): WeddingPhase {
  if (film.phaseMode !== "auto") return film.phaseMode;
  const eventAt = new Date(eventDateIso).getTime();
  if (!Number.isNaN(eventAt) && now.getTime() >= eventAt + 12 * 3600_000) {
    return "thank-you";
  }
  if (film.saveTheDateUntil) {
    const until = new Date(film.saveTheDateUntil).getTime();
    if (!Number.isNaN(until) && now.getTime() < until) return "save-the-date";
  }
  return "invitation";
}

const PHOTO_DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

export function weddingPhotoBytes(dataUrl: string): number | null {
  const m = PHOTO_DATA_URL.exec(dataUrl);
  if (!m) return null;
  return Math.floor((m[2].length * 3) / 4);
}

/** A pasted link, normalized (input-normalize): a bare short link
 * gains https://, http:// upgrades; javascript:/data:/credential
 * URLs refuse. Returns the stored form, or null to refuse. */
function httpsUrlOrNull(value: string): string | null {
  return normalizeHttpsUrl(value);
}

export type WeddingFilmValidation =
  | { ok: true; film: WeddingFilm }
  | { ok: false; reason: string };

const TEXT_MAX = 600;
function text(value: unknown, max = TEXT_MAX): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Validate + normalise an untrusted film payload (host PUT body or
 * a stored row). Unknown fields drop; caps are hard refusals with a
 * plain reason, never silent truncation of photos/music. */
export function validateWeddingFilm(input: unknown): WeddingFilmValidation {
  if (!input || typeof input !== "object") return { ok: false, reason: "film-missing" };
  const raw = input as Record<string, unknown>;
  const film = emptyWeddingFilm();
  film.enabled = raw.enabled === true;
  film.showInCeremony = raw.showInCeremony !== false;
  if (raw.designId === undefined || raw.designId === null) film.designId = null;
  else if (isWeddingDesignId(raw.designId)) film.designId = raw.designId;
  else return { ok: false, reason: "design-unknown" };

  const photos = Array.isArray(raw.photos) ? raw.photos : [];
  if (raw.coverPhoto !== undefined && raw.coverPhoto !== null) {
    const cp = (raw.coverPhoto ?? {}) as Record<string, unknown>;
    const dataUrl = typeof cp.dataUrl === "string" ? cp.dataUrl : "";
    const bytes = weddingPhotoBytes(dataUrl);
    if (bytes === null) return { ok: false, reason: "cover-photo-not-image" };
    if (bytes > MAX_WEDDING_PHOTO_BYTES) return { ok: false, reason: "cover-photo-too-large" };
    film.coverPhoto = { dataUrl, captionEn: text(cp.captionEn, 140), captionAr: text(cp.captionAr, 140), focalX: normalizeFocalAxis(cp.focalX), focalY: normalizeFocalAxis(cp.focalY) };
  }
  if (photos.length > galleryPhotoCap(film)) return { ok: false, reason: "too-many-photos" };
  for (const p of photos) {
    const photo = (p ?? {}) as Record<string, unknown>;
    const dataUrl = typeof photo.dataUrl === "string" ? photo.dataUrl : "";
    const bytes = weddingPhotoBytes(dataUrl);
    if (bytes === null) return { ok: false, reason: "photo-not-image" };
    if (bytes > MAX_WEDDING_PHOTO_BYTES) return { ok: false, reason: "photo-too-large" };
    film.photos.push({
      dataUrl,
      captionEn: text(photo.captionEn, 140),
      captionAr: text(photo.captionAr, 140),
      focalX: normalizeFocalAxis(photo.focalX),
      focalY: normalizeFocalAxis(photo.focalY),
    });
  }

  const trackId = typeof raw.musicTrackId === "string" ? raw.musicTrackId : null;
  if (trackId !== null && !weddingTrack(trackId)) {
    return { ok: false, reason: "music-not-bundled" };
  }
  film.musicTrackId = trackId;

  film.familiesEn = text(raw.familiesEn, 200);
  film.familiesAr = text(raw.familiesAr, 200);
  film.storyEn = text(raw.storyEn, 1200);
  film.storyAr = text(raw.storyAr, 1200);
  film.doorsTime = text(raw.doorsTime, 40);
  film.locationNoteEn = text(raw.locationNoteEn);
  film.locationNoteAr = text(raw.locationNoteAr);
  film.dressEn = text(raw.dressEn);
  film.dressAr = text(raw.dressAr);
  film.parkingEn = text(raw.parkingEn);
  film.parkingAr = text(raw.parkingAr);
  film.childrenEn = text(raw.childrenEn);
  film.childrenAr = text(raw.childrenAr);
  film.giftsEn = text(raw.giftsEn);
  film.giftsAr = text(raw.giftsAr);
  film.thankYouEn = text(raw.thankYouEn, 1200);
  film.thankYouAr = text(raw.thankYouAr, 1200);

  const mapsUrl = text(raw.mapsUrl, 500);
  if (mapsUrl) {
    const normalized = httpsUrlOrNull(mapsUrl);
    if (!normalized) return { ok: false, reason: "maps-url-not-https" };
    film.mapsUrl = normalized;
  }

  const links = Array.isArray(raw.giftLinks) ? raw.giftLinks : [];
  if (links.length > MAX_GIFT_LINKS) return { ok: false, reason: "too-many-gift-links" };
  for (const l of links) {
    const link = (l ?? {}) as Record<string, unknown>;
    const label = text(link.label, 80);
    const url = text(link.url, 500);
    if (!label && !url) continue;
    const normalized = httpsUrlOrNull(url);
    if (!normalized) return { ok: false, reason: "gift-link-not-https" };
    film.giftLinks.push({ label: label || normalized, url: normalized });
  }

  const choice = raw.hallChoice;
  if (choice === undefined || choice === null) film.hallChoice = null;
  else if (choice === "photo" || choice === "shape" || choice === "ready" || choice === "none") {
    film.hallChoice = choice;
  } else return { ok: false, reason: "hall-choice-unknown" };
  if (raw.hallPhoto !== undefined && raw.hallPhoto !== null) {
    const hp = (raw.hallPhoto ?? {}) as Record<string, unknown>;
    const dataUrl = typeof hp.dataUrl === "string" ? hp.dataUrl : "";
    const bytes = weddingPhotoBytes(dataUrl);
    if (bytes === null) return { ok: false, reason: "hall-photo-not-image" };
    if (bytes > MAX_WEDDING_PHOTO_BYTES) return { ok: false, reason: "hall-photo-too-large" };
    film.hallPhoto = { dataUrl, captionEn: text(hp.captionEn, 140), captionAr: text(hp.captionAr, 140), focalX: normalizeFocalAxis(hp.focalX), focalY: normalizeFocalAxis(hp.focalY) };
  }
  film.hallNoteEn = text(raw.hallNoteEn);
  film.hallNoteAr = text(raw.hallNoteAr);

  const program = Array.isArray(raw.program) ? raw.program : [];
  if (program.length > MAX_PROGRAMME_ROWS) return { ok: false, reason: "program-too-long" };
  for (const item of program) {
    const it = (item ?? {}) as Record<string, unknown>;
    const row = { time: text(it.time, 20), labelEn: text(it.labelEn, 120), labelAr: text(it.labelAr, 120) };
    if (row.time || row.labelEn || row.labelAr) film.program.push(row);
  }
  film.showCountdown = raw.showCountdown !== false;
  film.showMap = raw.showMap !== false;
  // Editor sections: unknown ids drop, duplicates collapse — a
  // stored row from a newer editor never breaks an older reader.
  const sectionList = (v: unknown): EditorSectionId[] =>
    [...new Set((Array.isArray(v) ? v : []).filter(isEditorSectionId))];
  film.sectionOrder = sectionList(raw.sectionOrder);
  film.hiddenSections = sectionList(raw.hiddenSections);
  // Keep the legacy toggles and the section list in agreement:
  // hiding countdown/location in the editor flips the old switch
  // (film renderer reads it), and vice versa on legacy rows.
  if (film.hiddenSections.includes("countdown")) film.showCountdown = false;
  if (film.hiddenSections.includes("location")) film.showMap = false;
  if (raw.showCountdown === false && !film.hiddenSections.includes("countdown")) {
    film.hiddenSections.push("countdown");
  }
  if (raw.showMap === false && !film.hiddenSections.includes("location")) {
    film.hiddenSections.push("location");
  }
  film.mapQuery = text(raw.mapQuery, 200);

  const mode = raw.phaseMode;
  film.phaseMode =
    mode === "save-the-date" || mode === "invitation" || mode === "thank-you" ? mode : "auto";
  const until = typeof raw.saveTheDateUntil === "string" ? raw.saveTheDateUntil : null;
  film.saveTheDateUntil = until && !Number.isNaN(new Date(until).getTime()) ? until : null;
  return { ok: true, film };
}

/** Pick the host text for the guest's language; fall back to the
 * other language only when the chosen one is empty (host-typed data
 * is shown as typed — language purity exception for host words). */
export function filmText(en: string, ar: string, lang: "en" | "ar"): string {
  return (lang === "ar" ? ar || en : en || ar).trim();
}

/** What the guest actually sees for the hall, from the couple's
 * choice + the real hall facts. "pending" = choice made, asset not
 * there yet: the guest sees a clean typographic invitation (never
 * a fake hall) and the host is told what is missing. Undecided
 * (null) reproduces the pre-choice behaviour exactly. */
export type HallPresentation =
  | "uploaded-photo" | "venue-photo" | "twin" | "typographic" | "pending";

export interface HallFacts { hasVenue: boolean; venuePhoto: string | null }

export function resolveHallPresentation(
  film: Pick<WeddingFilm, "hallChoice" | "hallPhoto">,
  facts: HallFacts,
): HallPresentation {
  switch (film.hallChoice) {
    case "photo": return film.hallPhoto ? "uploaded-photo" : "pending";
    case "shape": return facts.hasVenue ? "twin" : "pending";
    case "ready":
      if (!facts.hasVenue) return "pending";
      return facts.venuePhoto ? "venue-photo" : "twin";
    case "none": return "typographic";
    default:
      if (facts.venuePhoto) return "venue-photo";
      return facts.hasVenue ? "twin" : "typographic";
  }
}

/** Host-facing honesty: the choice needs one more step. */
export function hallChoiceNeedsAsset(
  film: Pick<WeddingFilm, "hallChoice" | "hallPhoto">,
  facts: HallFacts,
): boolean {
  return resolveHallPresentation(film, facts) === "pending";
}

/** True when the host added anything a guest could see — the
 *  persona-true test for whether rich settings exist at all. */
export function filmHasContent(film: WeddingFilm | null | undefined): boolean {
  if (!film) return false;
  return (
    film.enabled || film.designId !== null || film.coverPhoto !== null || film.photos.length > 0 ||
    film.program.length > 0 || film.musicTrackId !== null ||
    film.hallChoice !== null || film.hallPhoto !== null ||
    film.giftLinks.length > 0 ||
    [film.familiesEn, film.familiesAr, film.storyEn, film.storyAr,
     film.doorsTime, film.locationNoteEn, film.locationNoteAr, film.mapsUrl,
     film.dressEn, film.dressAr, film.parkingEn, film.parkingAr,
     film.childrenEn, film.childrenAr, film.giftsEn, film.giftsAr,
     film.thankYouEn, film.thankYouAr, film.hallNoteEn, film.hallNoteAr,
    ].some((v) => v.trim() !== "")
  );
}

/**
 * Duplicate copy of the ceremony/film settings (slice D1).
 * COPY, never reference: photos are data URLs inside the row, so a
 * reference would couple the two events — editing or deleting the
 * source would silently change or break the copy, and a private
 * draft (showInCeremony=false) could leak through the other event.
 * The copy is deep (every array/object rebuilt) and re-validated +
 * EXIF-stripped by saveWeddingFilm on the new event, exactly like a
 * host save. Design, showInCeremony, photos/captions, programme,
 * music choice, practical rows, gifts and hall choice/photo carry
 * as setup. What resets: the date-bound phase — phaseMode back to
 * "auto" and saveTheDateUntil cleared, like the old name/date and
 * the numbers deadline, so a copy can never open as last year's
 * thank-you or save-the-date. No guest data, secret or door
 * credential lives in this shape, so none can carry.
 */
export function filmForDuplicate(film: WeddingFilm): WeddingFilm {
  return {
    ...film,
    photos: film.photos.map((photo) => ({ ...photo })),
    coverPhoto: film.coverPhoto ? { ...film.coverPhoto } : null,
    hallPhoto: film.hallPhoto ? { ...film.hallPhoto } : null,
    giftLinks: film.giftLinks.map((link) => ({ ...link })),
    program: film.program.map((row) => ({ ...row })),
    phaseMode: "auto",
    saveTheDateUntil: null,
  };
}

/** Gallery room left under the shared photo cap. */
export function galleryPhotoCap(
  film: Pick<WeddingFilm, "coverPhoto">,
): number {
  return MAX_WEDDING_PHOTOS - (film.coverPhoto ? 1 : 0);
}

/** Photos in guest order: the distinct cover opens, then every
 *  gallery moment; with no cover slot set, the first gallery
 *  photo opens exactly as before (legacy rows unchanged). */
export function effectivePhotos(
  film: Pick<WeddingFilm, "coverPhoto" | "photos">,
): WeddingPhoto[] {
  return film.coverPhoto ? [film.coverPhoto, ...film.photos] : film.photos;
}
