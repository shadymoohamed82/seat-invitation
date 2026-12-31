/**
 * Ceremony feed — the guest-safe backend projection into the
 * default ceremony (ceremony creativity round 2, slice A).
 *
 * The gap (merged ceremony report, 2026-12-15): couple photos,
 * programme and music reached a real guest only through the film
 * opt-in; the default ceremony was typographic even when the
 * couple had added everything in Settings but never found the
 * film switch. Persona-true fix: ADDING is the opt-in. What the
 * couple added feeds the default ceremony; `film.enabled` keeps
 * governing only the full film (save-the-date / thank-you phases,
 * hall presentation). Invite35: gifts joined the feed — host-typed
 * gifts/story/families/dress/doors/parking/children were silently
 * dropped for engagement/birthday/graduation (and gifts for
 * film-off weddings), AUDIT S1. The explicit privacy switch is
 * `showInCeremony` (default true, legacy rows included): false =
 * private draft, guests get the typographic ceremony alone.
 *
 * Occasion-agnostic by shape: capability follows data, the
 * occasion label is presentation vocabulary only. The same feed
 * serves wedding today and henna / katb-kitab / engagement /
 * birthday / graduation / baby ceremonies as they mount — no
 * per-occasion backend fork.
 *
 * Guest boundary law: this projection is the ONLY film-derived
 * shape a guest surface may receive for the ceremony. It never
 * carries hall choice/photo, phase internals,
 * price, lock or registration state. Every field is re-validated
 * here (defense in depth over the stored-row validation): photos
 * are capped data-URL images, music resolves through the bundled
 * track registry (never a stored URL), maps links are https only.
 * Empty in = null out: no-photo/no-content parity, the typographic
 * ceremony stands with no ghost sections (Waheed: emotion first
 * from their own photos or none, choice diet, calm real imagery).
 */
import {
  filmText,
  weddingPhotoBytes,
  weddingTrack,
  effectivePhotos,
  MAX_GIFT_LINKS,
  MAX_WEDDING_PHOTOS,
  MAX_WEDDING_PHOTO_BYTES,
  type WeddingFilm,
} from "./wedding-film";
import type { WeddingDesignId } from "./wedding-design";
import {
  catalogueGuestDesign,
  type GuestDesign,
} from "./guest-design";
import { normalizeFocalAxis } from "./photo-focal";
import type { EditorSectionId } from "./wedding-film";

export interface CeremonyFeedPhoto {
  src: string;
  captionEn: string;
  captionAr: string;
  /** Host focal point, re-normalised here (defense in depth). */
  focalX?: number;
  focalY?: number;
}

export interface CeremonyFeedProgrammeItem {
  time: string;
  labelEn: string;
  labelAr: string;
  /** This moment's own directions link (https only), when a future
   *  host surface stores one per programme line. Absent = no button. */
  mapsUrl?: string;
}

/** Wire shape: GET /api/events/[id]/wedding-film → `ceremony`. */
export interface CeremonyFeed {
  /** Event-type label, presentation vocabulary only; null = unlabelled. */
  occasion: string | null;
  designId: WeddingDesignId | null;
  photos: CeremonyFeedPhoto[];
  programme: CeremonyFeedProgrammeItem[];
  /** Bundled track file the couple chose; null = silence, no pill. */
  musicSrc: string | null;
  familiesEn: string;
  familiesAr: string;
  storyEn: string;
  storyAr: string;
  doorsTime: string;
  locationNoteEn: string;
  locationNoteAr: string;
  /** Host's own directions link (https only); null = venue search. */
  mapsUrl: string | null;
  dressEn: string;
  dressAr: string;
  parkingEn: string;
  parkingAr: string;
  childrenEn: string;
  childrenAr: string;
  /** Gifts, display-only: host words + https links (Invite35 —
   *  adding them is the opt-in, every occasion, film on or off). */
  giftsEn: string;
  giftsAr: string;
  giftLinks: { label: string; url: string }[];
  /** The couple's section choices; off stays off. */
  showCountdown: boolean;
  showMap: boolean;
  /** Editor core: couple's section order + removed sections +
   *  the place name exactly as on the map (directions query). */
  sectionOrder: EditorSectionId[];
  hiddenSections: EditorSectionId[];
  mapQuery: string;
  /** The look the host confirmed (S3 step 4): pattern or catalogue
   *  theme + shape, no pattern id. Null = house look as before. */
  design: GuestDesign | null;
}

const MAX_PROGRAMME = 6;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function httpsOrNull(value: unknown): string | null {
  const url = clean(value, 500);
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function feedPhotos(film: WeddingFilm): CeremonyFeedPhoto[] {
  const photos: CeremonyFeedPhoto[] = [];
  for (const photo of effectivePhotos(film)) {
    if (photos.length >= MAX_WEDDING_PHOTOS) break;
    const bytes = typeof photo?.dataUrl === "string" ? weddingPhotoBytes(photo.dataUrl) : null;
    if (bytes === null || bytes > MAX_WEDDING_PHOTO_BYTES) continue;
    photos.push({
      src: photo.dataUrl,
      captionEn: clean(photo.captionEn, 140),
      captionAr: clean(photo.captionAr, 140),
      focalX: normalizeFocalAxis(photo.focalX),
      focalY: normalizeFocalAxis(photo.focalY),
    });
  }
  return photos;
}

function feedProgramme(film: WeddingFilm): CeremonyFeedProgrammeItem[] {
  const programme: CeremonyFeedProgrammeItem[] = [];
  for (const item of film.program ?? []) {
    if (programme.length >= MAX_PROGRAMME) break;
    const row: CeremonyFeedProgrammeItem = {
      time: clean(item?.time, 20),
      labelEn: clean(item?.labelEn, 120),
      labelAr: clean(item?.labelAr, 120),
    };
    if (!row.time && !row.labelEn && !row.labelAr) continue;
    programme.push(row);
  }
  return programme;
}

/**
 * Project a stored film into the guest ceremony feed. Null when
 * there is no film, the couple hid it (showInCeremony=false), or
 * they added nothing a guest could see — the typographic ceremony
 * is then the whole invitation, exactly as before this feed.
 */
export function ceremonyFeedFromFilm(
  film: WeddingFilm | null | undefined,
  occasion: string | null | undefined,
  design?: GuestDesign | null,
): CeremonyFeed | null {
  if (!film || film.showInCeremony === false) return null;
  // Coherence36: a wedding catalogue palette never dresses a
  // non-wedding ceremony. Wedding: explicit design (guest
  // renderer switch) wins; absent, the catalogue identity of
  // the film's designId. Non-wedding: only an explicitly
  // confirmed pattern design (passed in) may dress it — an
  // already-published garden-dusk/quiet-line film with no
  // confirmed pattern falls back to its occasion world, and
  // the feed carries no wedding designId at all.
  const wedding = !occasion?.trim() || occasion.trim() === "wedding";
  const guestDesign = design === undefined
    ? (wedding ? catalogueGuestDesign(film.designId) : null)
    : design;
  const feed: CeremonyFeed = {
    occasion: occasion?.trim() ? occasion.trim() : null,
    designId: wedding ? (film.designId ?? null) : null,
    photos: feedPhotos(film),
    programme: feedProgramme(film),
    musicSrc: weddingTrack(film.musicTrackId)?.src ?? null,
    familiesEn: clean(film.familiesEn, 200),
    familiesAr: clean(film.familiesAr, 200),
    storyEn: clean(film.storyEn, 1200),
    storyAr: clean(film.storyAr, 1200),
    doorsTime: clean(film.doorsTime, 40),
    locationNoteEn: clean(film.locationNoteEn, 600),
    locationNoteAr: clean(film.locationNoteAr, 600),
    mapsUrl: httpsOrNull(film.mapsUrl),
    dressEn: clean(film.dressEn, 600),
    dressAr: clean(film.dressAr, 600),
    parkingEn: clean(film.parkingEn, 600),
    parkingAr: clean(film.parkingAr, 600),
    childrenEn: clean(film.childrenEn, 600),
    childrenAr: clean(film.childrenAr, 600),
    giftsEn: clean(film.giftsEn, 600),
    giftsAr: clean(film.giftsAr, 600),
    giftLinks: (film.giftLinks ?? [])
      .slice(0, MAX_GIFT_LINKS)
      .flatMap((link) => {
        const url = httpsOrNull(link?.url);
        return url ? [{ label: clean(link?.label, 80) || url, url }] : [];
      }),
    showCountdown: film.showCountdown !== false,
    showMap: film.showMap !== false,
    sectionOrder: [...(film.sectionOrder ?? [])],
    hiddenSections: [...(film.hiddenSections ?? [])],
    mapQuery: clean(film.mapQuery, 200),
    design: guestDesign,
  };
  const hasContent =
    feed.photos.length > 0 ||
    feed.programme.length > 0 ||
    feed.musicSrc !== null ||
    feed.design !== null ||
    feed.designId !== null ||
    feed.mapsUrl !== null ||
    feed.mapQuery !== "" ||
    feed.sectionOrder.length > 0 ||
    feed.hiddenSections.length > 0 ||
    feed.giftLinks.length > 0 ||
    [
      feed.familiesEn, feed.familiesAr, feed.storyEn, feed.storyAr,
      feed.doorsTime, feed.locationNoteEn, feed.locationNoteAr,
      feed.dressEn, feed.dressAr, feed.parkingEn, feed.parkingAr,
      feed.childrenEn, feed.childrenAr, feed.giftsEn, feed.giftsAr,
    ].some(Boolean);
  return hasContent ? feed : null;
}

/**
 * Localized rich props for a ceremony component. Superset of the
 * wedding ceremony's `rich` prop (photos/programme/story/mapsUrl/
 * musicSrc) plus the practical rows the visual slice renders:
 * families, dress, locationNote, doorsTime, parking, children and
 * the countdown/map choices. Empty optional text is undefined —
 * absence is clean, never an empty shell. Host-typed words follow
 * the filmText fallback (their words as typed, EN/AR purity
 * exception for host data only).
 */
export interface LocalizedCeremonyRich {
  photos: { src: string; caption?: string; focalX?: number; focalY?: number }[];
  programme: { time: string; label: string; mapsUrl?: string }[];
  story?: string;
  families?: string;
  dress?: string;
  locationNote?: string;
  doorsTime?: string;
  parking?: string;
  children?: string;
  gifts?: string;
  giftLinks: { label: string; url: string }[];
  mapsUrl: string | null;
  musicSrc: string | null;
  showCountdown: boolean;
  showMap: boolean;
  designId: WeddingDesignId | null;
  sectionOrder: EditorSectionId[];
  hiddenSections: EditorSectionId[];
  mapQuery: string;
  design: GuestDesign | null;
}

export function localizeCeremonyFeed(
  feed: CeremonyFeed,
  lang: "en" | "ar",
): LocalizedCeremonyRich {
  const pick = (en: string, ar: string) => filmText(en, ar, lang) || undefined;
  return {
    photos: feed.photos.map((photo) => ({
      src: photo.src,
      caption: pick(photo.captionEn, photo.captionAr),
      focalX: normalizeFocalAxis(photo.focalX),
      focalY: normalizeFocalAxis(photo.focalY),
    })),
    programme: feed.programme.map((item) => ({
      time: item.time,
      label: filmText(item.labelEn, item.labelAr, lang),
      ...(item.mapsUrl ? { mapsUrl: item.mapsUrl } : {}),
    })),
    story: pick(feed.storyEn, feed.storyAr),
    families: pick(feed.familiesEn, feed.familiesAr),
    dress: pick(feed.dressEn, feed.dressAr),
    locationNote: pick(feed.locationNoteEn, feed.locationNoteAr),
    doorsTime: feed.doorsTime || undefined,
    parking: pick(feed.parkingEn, feed.parkingAr),
    children: pick(feed.childrenEn, feed.childrenAr),
    gifts: pick(feed.giftsEn ?? "", feed.giftsAr ?? ""),
    giftLinks: feed.giftLinks ?? [],
    mapsUrl: feed.mapsUrl,
    musicSrc: feed.musicSrc,
    showCountdown: feed.showCountdown,
    showMap: feed.showMap,
    designId: feed.designId,
    sectionOrder: feed.sectionOrder ?? [],
    hiddenSections: feed.hiddenSections ?? [],
    mapQuery: feed.mapQuery ?? "",
    design: feed.design ?? null,
  };
}

/**
 * Occasion-ceremony rich props from the localized feed (slice A):
 * the one projection both guest surfaces and the settings live
 * preview share, so what the host previews is what guests open.
 * Invite35: carries EVERY host section (story, families, dress,
 * doors, parking, children, gifts) — the earlier narrow shape
 * silently dropped them for engagement/birthday/graduation.
 * Still guest-safe: no hall choice, price or lock state.
 */
export interface OccasionRich {
  photos: { src: string; caption?: string }[];
  programme: { time: string; label: string; mapsUrl?: string }[];
  story?: string;
  families?: string;
  dress?: string;
  doorsTime?: string;
  parking?: string;
  children?: string;
  gifts?: string;
  giftLinks: { label: string; url: string }[];
  mapsUrl: string | null;
  mapQuery: string;
  locationNote?: string;
  musicSrc: string | null;
  showCountdown: boolean;
  showMap: boolean;
  sectionOrder: EditorSectionId[];
  hiddenSections: EditorSectionId[];
  design: GuestDesign | null;
}

export function occasionRichFromFeed(rich: LocalizedCeremonyRich): OccasionRich {
  return {
    photos: rich.photos,
    programme: rich.programme,
    story: rich.story,
    families: rich.families,
    dress: rich.dress,
    doorsTime: rich.doorsTime,
    parking: rich.parking,
    children: rich.children,
    gifts: rich.gifts,
    giftLinks: rich.giftLinks ?? [],
    mapsUrl: rich.mapsUrl,
    mapQuery: rich.mapQuery,
    locationNote: rich.locationNote,
    musicSrc: rich.musicSrc,
    showCountdown: rich.showCountdown,
    showMap: rich.showMap,
    sectionOrder: rich.sectionOrder,
    hiddenSections: rich.hiddenSections,
    design: rich.design ?? null,
  };
}
