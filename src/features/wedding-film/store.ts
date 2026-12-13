/**
 * Wedding film store (Wave 4, W4-04) — server-only.
 *
 * One row per event in event_wedding_film (migration 030). Photos
 * arrive as data URLs and are re-checked here: magic bytes sniffed
 * and EXIF stripped through the photo-storage switch
 * (sanitizeVenuePhotoBytes), size capped at ~180 KB each, 7 max —
 * the client resize is a courtesy, this is the gate. Music is a
 * bundled track id only; no audio bytes ever enter the DB.
 */
import { getDb, nowIso, row } from "@/lib/db";
import { photoDataUrl, sanitizeVenuePhotoBytes } from "@/lib/photo-storage";
import {
  validateWeddingFilm,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";

export async function getWeddingFilm(eventId: string): Promise<WeddingFilm | null> {
  const db = await getDb();
  const r = row<{ film_json: string }>(
    await db
      .prepare(`SELECT film_json FROM event_wedding_film WHERE event_id = ?`)
      .get(eventId),
  );
  if (!r) return null;
  try {
    const parsed = validateWeddingFilm(JSON.parse(r.film_json));
    return parsed.ok ? parsed.film : null;
  } catch {
    return null;
  }
}

export type SaveWeddingFilmResult =
  | { ok: true; film: WeddingFilm }
  | { ok: false; reason: string };

function cleanPhoto(dataUrl: string): string | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  const cleaned = sanitizeVenuePhotoBytes(bytes, m[1]);
  if (!cleaned) return null;
  return photoDataUrl(cleaned, m[1]);
}

export async function saveWeddingFilm(
  eventId: string,
  input: unknown,
): Promise<SaveWeddingFilmResult> {
  const validated = validateWeddingFilm(input);
  if (!validated.ok) return validated;
  const film = validated.film;
  for (const photo of film.photos) {
    const cleaned = cleanPhoto(photo.dataUrl);
    if (!cleaned) return { ok: false, reason: "photo-not-image" };
    photo.dataUrl = cleaned;
  }
  if (film.hallPhoto) {
    const cleaned = cleanPhoto(film.hallPhoto.dataUrl);
    if (!cleaned) return { ok: false, reason: "hall-photo-not-image" };
    film.hallPhoto.dataUrl = cleaned;
  }
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO event_wedding_film (event_id, film_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(event_id) DO UPDATE SET film_json = excluded.film_json, updated_at = excluded.updated_at`,
    )
    .run(eventId, JSON.stringify(film), nowIso());
  return { ok: true, film };
}
