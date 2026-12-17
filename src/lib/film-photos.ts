/**
 * Film photo hygiene — the one gate every film-bearing write
 * passes (wedding-film store, InvitationDesign store): magic
 * bytes sniffed and EXIF stripped server-side through
 * photo-storage, in place. Promoted to lib because two features
 * need it and features never import each other (boundary R3);
 * a design document carries a film, so it must never become an
 * EXIF bypass around saveWeddingFilm. The cover photo is cleaned
 * too — it was the one slot the film store previously skipped.
 */
import { photoDataUrl, sanitizeVenuePhotoBytes } from "./photo-storage";
import type { WeddingFilm } from "./shared/wedding-film";

function cleanPhoto(dataUrl: string): string | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  const cleaned = sanitizeVenuePhotoBytes(bytes, m[1]);
  if (!cleaned) return null;
  return photoDataUrl(cleaned, m[1]);
}

export function sanitizeFilmPhotos(
  film: WeddingFilm,
): { ok: true } | { ok: false; reason: string } {
  for (const photo of film.photos) {
    const cleaned = cleanPhoto(photo.dataUrl);
    if (!cleaned) return { ok: false, reason: "photo-not-image" };
    photo.dataUrl = cleaned;
  }
  if (film.coverPhoto) {
    const cleaned = cleanPhoto(film.coverPhoto.dataUrl);
    if (!cleaned) return { ok: false, reason: "photo-not-image" };
    film.coverPhoto.dataUrl = cleaned;
  }
  if (film.hallPhoto) {
    const cleaned = cleanPhoto(film.hallPhoto.dataUrl);
    if (!cleaned) return { ok: false, reason: "hall-photo-not-image" };
    film.hallPhoto.dataUrl = cleaned;
  }
  return { ok: true };
}
