/**
 * Occasion photography + music defaults — pure leaf (client-safe).
 *
 * Persona-true, honest imagery: a couple occasion (engagement,
 * katb kitab, henna) may open on the own-generated weddings room;
 * a birthday, graduation or baby shower must NOT open on a wedding
 * ballroom — that would be a lie in a pretty frame. Those open on
 * their own code-generated Atmosphere art (own SVG, zero bytes,
 * licence = this code) until real per-occasion photography is
 * commissioned/generated and uploaded as binaries. Provenance for
 * every entry: docs/occasion-imagery-music.md. Imagery is static
 * or code — never stored in the DB; music is only the existing
 * bundled royalty-free tracks (docs/music-licences.md), suggested
 * to the host, never auto-applied to an existing event and never
 * auto-played for a guest (seal tap only, as before).
 */
import type { WeddingDesignId } from "./wedding-design";

export type OccasionKey =
  | "wedding"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower";

export const OCCASION_KEYS: OccasionKey[] = [
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
];

export interface OccasionDefaults {
  key: OccasionKey;
  /** Design the catalogue suggests first for this occasion. */
  designId: WeddingDesignId;
  /** Existing bundled track suggested for this occasion. */
  musicTrackId: string;
  imagery:
    | { kind: "photo"; src: string; provenance: "own-generated-photo" }
    | { kind: "svg"; provenance: "own-svg" };
}

const WEDDINGS_PHOTO = "/imagery/weddings.jpg";

export const OCCASION_DEFAULTS: Record<OccasionKey, OccasionDefaults> = {
  wedding: {
    key: "wedding",
    designId: "arch-ivory",
    musicTrackId: "golden-hour",
    imagery: { kind: "photo", src: WEDDINGS_PHOTO, provenance: "own-generated-photo" },
  },
  engagement: {
    key: "engagement",
    designId: "garden-dusk",
    musicTrackId: "golden-hour",
    imagery: { kind: "photo", src: WEDDINGS_PHOTO, provenance: "own-generated-photo" },
  },
  "katb-kitab": {
    key: "katb-kitab",
    designId: "arch-ivory",
    musicTrackId: "evening-garden",
    imagery: { kind: "photo", src: WEDDINGS_PHOTO, provenance: "own-generated-photo" },
  },
  henna: {
    key: "henna",
    designId: "garden-dusk",
    musicTrackId: "first-dance",
    imagery: { kind: "photo", src: WEDDINGS_PHOTO, provenance: "own-generated-photo" },
  },
  // No honest photo exists yet for these three — own SVG art is
  // the opening image, named as such, never a borrowed ballroom.
  birthday: {
    key: "birthday",
    designId: "garden-dusk",
    musicTrackId: "first-dance",
    imagery: { kind: "svg", provenance: "own-svg" },
  },
  graduation: {
    key: "graduation",
    designId: "quiet-line",
    musicTrackId: "golden-hour",
    imagery: { kind: "svg", provenance: "own-svg" },
  },
  "baby-shower": {
    key: "baby-shower",
    designId: "garden-dusk",
    musicTrackId: "evening-garden",
    imagery: { kind: "svg", provenance: "own-svg" },
  },
};

/**
 * Design-at-creation resolution: a hand-picked design always wins
 * (switching occasion type never overrides it); untouched follows
 * the occasion's persona-true suggestion; non-occasion types get
 * no design at all (never forced on a dinner/conference).
 */
export function creationDesignId(
  handPicked: WeddingDesignId | null,
  eventType: string | null | undefined,
): WeddingDesignId | null {
  const occasion = occasionDefaults(eventType);
  if (!occasion) return null;
  return handPicked ?? occasion.designId;
}

export function occasionDefaults(
  eventType: string | null | undefined,
): OccasionDefaults | null {
  return eventType && (OCCASION_KEYS as string[]).includes(eventType)
    ? OCCASION_DEFAULTS[eventType as OccasionKey]
    : null;
}
