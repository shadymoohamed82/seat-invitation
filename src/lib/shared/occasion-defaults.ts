/**
 * Occasion photography + music defaults — pure leaf (client-safe).
 *
 * Persona-true, honest imagery: every occasion opens on its OWN
 * own-generated photograph (market-gaps2 slice C, 2026-12-15) —
 * no occasion borrows another persona's room, because a wedding
 * ballroom dressed as a baby shower would be a lie in a pretty
 * frame. The own-SVG Atmosphere art stays underneath every photo
 * as the graceful fallback. Provenance for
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

const photo = (name: string) =>
  ({ kind: "photo", src: `/imagery/${name}.jpg`, provenance: "own-generated-photo" }) as const;

export const OCCASION_DEFAULTS: Record<OccasionKey, OccasionDefaults> = {
  wedding: {
    key: "wedding",
    designId: "arch-ivory",
    musicTrackId: "golden-hour",
    imagery: photo("weddings"),
  },
  engagement: {
    key: "engagement",
    designId: "garden-dusk",
    musicTrackId: "golden-hour",
    imagery: photo("engagement"),
  },
  "katb-kitab": {
    key: "katb-kitab",
    designId: "arch-ivory",
    musicTrackId: "evening-garden",
    imagery: photo("katb-kitab"),
  },
  henna: {
    key: "henna",
    designId: "garden-dusk",
    musicTrackId: "first-dance",
    imagery: photo("henna"),
  },
  birthday: {
    key: "birthday",
    designId: "garden-dusk",
    musicTrackId: "first-dance",
    imagery: photo("birthday"),
  },
  graduation: {
    key: "graduation",
    designId: "quiet-line",
    musicTrackId: "golden-hour",
    imagery: photo("graduation"),
  },
  "baby-shower": {
    key: "baby-shower",
    designId: "garden-dusk",
    musicTrackId: "evening-garden",
    imagery: photo("baby-shower"),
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

/**
 * Wedding world labels (Invite35) — presentation names over the
 * UNCHANGED catalogue designIds. Template versioning truth:
 * there is no per-template version field; the design document
 * carries `v: 1` (design-studio InvitationDesignDoc) and the
 * film carries `designId`. A sent invitation keeps rendering
 * its stored designId until the host switches it — no silent
 * restyle of identity. Honest limit: restyling a world's ART
 * under the same designId would reach already-sent invitations,
 * because nothing pins an art version per event; a future art
 * revision that must not touch sent invitations needs a new
 * designId (additive, no migration) or a version field then.
 */
export const WEDDING_WORLD_LABELS: Record<
  "arch-ivory" | "garden-dusk" | "quiet-line" | "winter-arch",
  { worldEn: string; worldAr: string }
> = {
  "arch-ivory": { worldEn: "The Linen Letter", worldAr: "رسالة الكتّان" },
  "garden-dusk": { worldEn: "Night of the Kosha", worldAr: "ليلة الكوشة" },
  "quiet-line": { worldEn: "The Dusk Bank", worldAr: "ضفّة المغرب" },
  "winter-arch": {
    worldEn: "Winter Arch — Christmas Edition",
    worldAr: "قوس الشتاء — إصدار الكريسماس",
  },
};
