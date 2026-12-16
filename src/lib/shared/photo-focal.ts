/**
 * Photo focal point — pure rules (slice B, 2026-12-16).
 *
 * Research (study, never copy): focal-point editors (CMS/media
 * libraries) store ONE point per photo as percentages and let
 * every crop honour it via object-position, instead of storing a
 * crop per surface. The host taps/drags the important part of
 * the photo once; cover, gallery and hall crops all keep that
 * part in frame. Absent = centre (50/50), exactly the old
 * behaviour, so legacy rows need no migration.
 *
 * Waheed: calm real imagery — the couple's faces are the emotion;
 * a centre crop that cuts them is the defect this removes. One
 * quiet control on the photo itself, no new screen, no jargon
 * for guests (guests only see the photo, better framed).
 */

export interface PhotoFocal {
  /** 0 (left edge) … 100 (right edge). Absent = 50. */
  focalX?: number;
  /** 0 (top edge) … 100 (bottom edge). Absent = 50. */
  focalY?: number;
}

export const FOCAL_CENTRE = 50;

/** Normalise one axis: finite numbers clamp to 0–100 and round
 *  to whole percents; anything else is absent (centre). Stored
 *  rows and host payloads both pass through here — a hostile or
 *  stale value can never produce a broken object-position. */
export function normalizeFocalAxis(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  return clamped === FOCAL_CENTRE ? undefined : clamped;
}

export function focalOf(photo: PhotoFocal | null | undefined): { x: number; y: number } {
  return {
    x: normalizeFocalAxis(photo?.focalX) ?? FOCAL_CENTRE,
    y: normalizeFocalAxis(photo?.focalY) ?? FOCAL_CENTRE,
  };
}

/** The CSS every guest/host crop uses. Always explicit, so the
 *  honoured point is inspectable in the rendered style. */
export function focalObjectPosition(photo: PhotoFocal | null | undefined): string {
  const { x, y } = focalOf(photo);
  return `${x}% ${y}%`;
}

export function isFocalCentred(photo: PhotoFocal | null | undefined): boolean {
  const { x, y } = focalOf(photo);
  return x === FOCAL_CENTRE && y === FOCAL_CENTRE;
}

/** Pointer position inside the photo frame → focal percents.
 *  Physical left/right, never logical start/end: a photo does
 *  not mirror in Arabic, so the point must not either. */
export function focalFromPointer(
  rect: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): { focalX: number | undefined; focalY: number | undefined } {
  const pct = (pos: number, start: number, size: number) =>
    size > 0 ? normalizeFocalAxis(((pos - start) / size) * 100) : undefined;
  return {
    focalX: pct(clientX, rect.left, rect.width),
    focalY: pct(clientY, rect.top, rect.height),
  };
}

/** Keyboard nudge (arrows on the focused photo). Physical
 *  directions for the same no-mirror reason; step in percents. */
export function nudgeFocal(
  photo: PhotoFocal | null | undefined,
  dx: number,
  dy: number,
): { focalX: number | undefined; focalY: number | undefined } {
  const { x, y } = focalOf(photo);
  return {
    focalX: normalizeFocalAxis(x + dx),
    focalY: normalizeFocalAxis(y + dy),
  };
}
