/**
 * Wedding design catalogue — pure leaf (client-safe).
 *
 * Invite35 (approved wedding-worlds proposal, 2026-12-30): the
 * three catalogue ids are three wedding WORLDS, each a material
 * and a ritual, never one skeleton recoloured —
 *   arch-ivory  = The Linen Letter (رسالة الكتّان): daylight
 *                 linen envelope, flap lifts, instant-print
 *                 photo or pressed flower, Fraunces/Amiri names.
 *   garden-dusk = Night of the Kosha (ليلة الكوشة): bottle-green
 *                 velvet panels part to string lights and a rose
 *                 arch, Playfair/Naskh names, families equal.
 *   quiet-line  = The Dusk Bank (ضفّة المغرب): mashrabiya shadow
 *                 slides aside to a dusk horizon and one lotus
 *                 line, Archivo/Changa names, katb → zaffa stops.
 *   winter-arch = Winter Arch, the seasonal edition, preserved.
 * Ids never change (sent invitations keep their design); only the
 * world each id opens into was rebuilt. Each is a measured
 * 60-30-10 world (ground / ink / one accent), one distinct
 * element (the couple's names), one next step (open, then reply).
 * A design is presentation only — capability still branches on
 * data (hall/seating/meals/QR stay independent opt-ins, wedding
 * default confirmation-only). Nothing here forces a hall, a seat,
 * a meal or a QR code, and guests never see a price or a lock.
 *
 * Persistence: the chosen id rides the existing per-event film
 * record (film_json.designId) — no migration, no new table.
 * `null` = never chosen: the guest sees exactly the pre-catalogue
 * look (incoming venue/override theme, arch ornament). Tapping a
 * design card is the explicit choice that writes an id; saving
 * settings without tapping never re-themes an existing wedding.
 */
import {
  relativeLuminance,
  toDarkTheme,
  type VenueTheme,
} from "@/lib/types";

export type WeddingDesignId = "arch-ivory" | "garden-dusk" | "quiet-line" | "winter-arch";

/** The world a design id opens into (Invite35). Presentation
 *  vocabulary only — capability still branches on data. */
export type WeddingWorldId = "linen" | "kosha" | "dusk-bank" | "winter";

export interface WeddingDesign {
  id: WeddingDesignId;
  nameKey: "designArchIvory" | "designGardenDusk" | "designQuietLine" | "designWinterArch";
  descKey: "designArchIvoryDesc" | "designGardenDuskDesc" | "designQuietLineDesc" | "designWinterArchDesc";
  /** 60 ground / 30 ink / 10 accent, declared and contrast-tested. */
  theme: VenueTheme;
  ornament: "arch" | "botanical" | "line" | "winter";
  /** Invite35 world this id renders as (ceremony composition). */
  world: WeddingWorldId;
  /** How the couple's names are set — the one distinct element. */
  nameStyle: "script" | "serif" | "modern";
  seal: "round" | "square";
  /** Bundled track this design suggests (existing royalty-free set). */
  suggestedMusicTrackId: string;
}

export const WEDDING_DESIGNS: WeddingDesign[] = [
  {
    // The Linen Letter: warm linen ground, sage-olive ink, blush
    // note, gold only as a line. Daylight, couple-led, one link
    // for all guests. Contrast: ink/linen 10.9:1, muted 6.3:1,
    // dark derivation ink 11.5:1 / muted 7.2:1 — pinned in tests.
    id: "arch-ivory",
    nameKey: "designArchIvory",
    descKey: "designArchIvoryDesc",
    theme: {
      bg: "#F3EDDC",
      surface: "#FBF7EA",
      ink: "#2E3520",
      muted: "#4E5A38",
      gold: "#A07C2C",
      goldDeep: "#75591C",
      burgundy: "#9A5B63",
    },
    ornament: "arch",
    world: "linen",
    nameStyle: "script",
    seal: "round",
    suggestedMusicTrackId: "golden-hour",
  },
  {
    // Night of the Kosha: bottle-green velvet night in both modes
    // (the night IS the design, like Winter Arch), ivory ink,
    // string-light gold, one rose note. Grand, formal, families
    // equal. Contrast: ivory/velvet 13.4:1, muted 10.0:1, gold
    // text 8.1:1 — pinned in tests.
    id: "garden-dusk",
    nameKey: "designGardenDusk",
    descKey: "designGardenDuskDesc",
    theme: {
      bg: "#0D2A20",
      surface: "#14382B",
      ink: "#F6EFE0",
      muted: "#C7D5BF",
      gold: "#D9B96A",
      goldDeep: "#B08D3C",
      burgundy: "#C4707F",
    },
    ornament: "botanical",
    world: "kosha",
    nameStyle: "serif",
    seal: "round",
    suggestedMusicTrackId: "evening-garden",
  },
  {
    // The Dusk Bank: river-sand ground, deep dusk-teal ink,
    // sunset gold, terracotta note; mashrabiya shadow over a
    // dusk horizon, one lotus line. Contemporary Egyptian,
    // multi-event (katb/iklil → zaffa as plain stops). Names set
    // strong and wide (Latin only — Arabic never letterspaced).
    // Contrast: ink/sand 10.0:1, muted 5.9:1 — pinned in tests.
    id: "quiet-line",
    nameKey: "designQuietLine",
    descKey: "designQuietLineDesc",
    theme: {
      bg: "#F1E4CC",
      surface: "#FAF0DC",
      ink: "#24363B",
      muted: "#46585C",
      gold: "#A96F2E",
      goldDeep: "#7C4F1D",
      burgundy: "#8A4A3A",
    },
    ornament: "line",
    world: "dusk-bank",
    nameStyle: "modern",
    seal: "square",
    suggestedMusicTrackId: "golden-hour",
  },
  {
    // Christmas Edition — Winter Arch: a candlelit evergreen
    // NIGHT, not ivory paper with a green tint (CI250: the pale
    // ground read as Arch Ivory in green ink). Deep evergreen
    // ground and card, ivory ink, champagne foil, one burgundy
    // berry note. The arch stays the house motif; winter is
    // light and material, never a cartoon tree. Seasonal, still
    // the couple's choice. Contrast: ivory/evergreen 14.9:1,
    // muted 11.5:1, foil on card 7.9:1 — pinned in tests.
    id: "winter-arch",
    nameKey: "designWinterArch",
    descKey: "designWinterArchDesc",
    theme: {
      bg: "#0B2016",
      surface: "#122E20",
      ink: "#F7EFDC",
      muted: "#CBD8C2",
      gold: "#DDBB6B",
      goldDeep: "#B08D3C",
      burgundy: "#A63A50",
    },
    ornament: "winter",
    world: "winter",
    nameStyle: "script",
    seal: "round",
    suggestedMusicTrackId: "evening-garden",
  },
];

export const DEFAULT_WEDDING_DESIGN: WeddingDesign = WEDDING_DESIGNS[0];

export function isWeddingDesignId(value: unknown): value is WeddingDesignId {
  return WEDDING_DESIGNS.some((d) => d.id === value);
}

/**
 * A `?design=` link param (e.g. the Christmas Edition CTA) as a
 * preselected design. Only a catalogue id counts — anything else
 * (absent, repeated, unknown) is null, so the caller falls back
 * to the occasion's own suggestion, never a crash or a forced look.
 */
export function parseWeddingDesignParam(
  value: string | string[] | undefined,
): WeddingDesignId | null {
  return isWeddingDesignId(value) ? value : null;
}

/** Unknown / absent id reads as the default design, never a crash. */
export function resolveWeddingDesign(
  id: string | null | undefined,
): WeddingDesign {
  return WEDDING_DESIGNS.find((d) => d.id === id) ?? DEFAULT_WEDDING_DESIGN;
}

/**
 * The theme the film renders with. No explicit choice (null) keeps
 * the incoming theme byte-for-byte — existing weddings, venue
 * themes, host overrides and organizer accents are untouched. An
 * explicit design brings its own palette, derived to dark when
 * the viewer's incoming theme is already dark (the parent applied
 * the viewer's dark choice; the design keeps its hues).
 */
export function designThemeFor(
  designId: string | null | undefined,
  incoming: VenueTheme,
): VenueTheme {
  if (!isWeddingDesignId(designId)) return incoming;
  const design = resolveWeddingDesign(designId);
  // A night world (Kosha velvet, Winter Arch) is exact in both
  // modes — the night is the design, never re-derived paler.
  if (relativeLuminance(design.theme.bg) < 0.2) return design.theme;
  return relativeLuminance(incoming.bg) < 0.2
    ? toDarkTheme(design.theme)
    : design.theme;
}

/** World for a design id; unknown/absent = the house world
 *  (Linen Letter), exactly what a never-chosen wedding opens. */
export function weddingWorldForDesignId(
  designId: string | null | undefined,
): WeddingWorldId {
  return resolveWeddingDesign(designId).world;
}

/** Name typography per name setting; Arabic is never letterspaced
 *  or uppercased (joining script), it takes the serif setting.
 *  One source for catalogue designs and guest design shapes.
 *  Invite35: inside the ceremony the world CSS sets the display
 *  face (Fraunces/Amiri, Playfair/Naskh, Archivo/Changa); this
 *  class remains the picker/film fallback voice and the size. */
export function nameStyleClass(
  nameStyle: WeddingDesign["nameStyle"],
  lang: "en" | "ar",
  size: "envelope" | "opened",
): string {
  const base = size === "envelope" ? "text-5xl" : "text-6xl";
  if (nameStyle === "script") return `font-script ${base} leading-tight`;
  if (nameStyle === "serif") return `font-serif ${base} font-medium leading-tight`;
  // modern
  return lang === "ar"
    ? "font-serif text-5xl font-semibold leading-tight"
    : "font-serif text-4xl font-semibold uppercase leading-snug tracking-[0.14em]";
}

export function designNameClass(
  design: WeddingDesign,
  lang: "en" | "ar",
  size: "envelope" | "opened",
): string {
  return nameStyleClass(design.nameStyle, lang, size);
}
