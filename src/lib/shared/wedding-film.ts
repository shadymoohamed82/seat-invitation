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

export const MAX_WEDDING_PHOTOS = 7;
export const MAX_WEDDING_PHOTO_BYTES = 180 * 1024;
export const MAX_GIFT_LINKS = 3;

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

export interface WeddingPhoto {
  dataUrl: string;
  captionEn: string;
  captionAr: string;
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

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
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
  if (photos.length > MAX_WEDDING_PHOTOS) return { ok: false, reason: "too-many-photos" };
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

  film.mapsUrl = text(raw.mapsUrl, 500);
  if (film.mapsUrl && !isHttpsUrl(film.mapsUrl)) return { ok: false, reason: "maps-url-not-https" };

  const links = Array.isArray(raw.giftLinks) ? raw.giftLinks : [];
  if (links.length > MAX_GIFT_LINKS) return { ok: false, reason: "too-many-gift-links" };
  for (const l of links) {
    const link = (l ?? {}) as Record<string, unknown>;
    const label = text(link.label, 80);
    const url = text(link.url, 500);
    if (!label && !url) continue;
    if (!isHttpsUrl(url)) return { ok: false, reason: "gift-link-not-https" };
    film.giftLinks.push({ label: label || url, url });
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
    film.hallPhoto = { dataUrl, captionEn: text(hp.captionEn, 140), captionAr: text(hp.captionAr, 140) };
  }
  film.hallNoteEn = text(raw.hallNoteEn);
  film.hallNoteAr = text(raw.hallNoteAr);

  const program = Array.isArray(raw.program) ? raw.program : [];
  if (program.length > 6) return { ok: false, reason: "program-too-long" };
  for (const item of program) {
    const it = (item ?? {}) as Record<string, unknown>;
    const row = { time: text(it.time, 20), labelEn: text(it.labelEn, 120), labelAr: text(it.labelAr, 120) };
    if (row.time || row.labelEn || row.labelAr) film.program.push(row);
  }
  film.showCountdown = raw.showCountdown !== false;
  film.showMap = raw.showMap !== false;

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
