/**
 * Wedding design catalogue — pure leaf (client-safe).
 *
 * Three own-identity designs a couple chooses between (the named
 * gap vs catalogue competitors, study-never-copy): each is a
 * measured 60-30-10 world (ground / ink / one accent), one distinct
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
  DEFAULT_EVENT_THEME,
  relativeLuminance,
  toDarkTheme,
  type VenueTheme,
} from "@/lib/types";

export type WeddingDesignId = "arch-ivory" | "garden-dusk" | "quiet-line" | "winter-arch";

export interface WeddingDesign {
  id: WeddingDesignId;
  nameKey: "designArchIvory" | "designGardenDusk" | "designQuietLine" | "designWinterArch";
  descKey: "designArchIvoryDesc" | "designGardenDuskDesc" | "designQuietLineDesc" | "designWinterArchDesc";
  /** 60 ground / 30 ink / 10 accent, declared and contrast-tested. */
  theme: VenueTheme;
  ornament: "arch" | "botanical" | "line" | "winter";
  /** How the couple's names are set — the one distinct element. */
  nameStyle: "script" | "serif" | "modern";
  seal: "round" | "square";
  /** Bundled track this design suggests (existing royalty-free set). */
  suggestedMusicTrackId: string;
}

export const WEDDING_DESIGNS: WeddingDesign[] = [
  {
    // The house look, named: ivory paper, champagne gold, the arch.
    id: "arch-ivory",
    nameKey: "designArchIvory",
    descKey: "designArchIvoryDesc",
    theme: { ...DEFAULT_EVENT_THEME },
    ornament: "arch",
    nameStyle: "script",
    seal: "round",
    suggestedMusicTrackId: "golden-hour",
  },
  {
    // A garden at dusk: sage-ivory ground, deep leaf ink, bronze
    // accent, botanical sprigs, names in calm serif.
    id: "garden-dusk",
    nameKey: "designGardenDusk",
    descKey: "designGardenDuskDesc",
    theme: {
      bg: "#F3F2E9",
      surface: "#FBFAF3",
      ink: "#2C382A",
      muted: "#4F5E4A",
      gold: "#8A6D3B",
      goldDeep: "#6E5626",
      burgundy: "#7A3B4F",
    },
    ornament: "botanical",
    nameStyle: "serif",
    seal: "round",
    suggestedMusicTrackId: "evening-garden",
  },
  {
    // Minimal modern: paper white, ink, one hairline, names set
    // plain and wide (Latin only — Arabic never letterspaced).
    id: "quiet-line",
    nameKey: "designQuietLine",
    descKey: "designQuietLineDesc",
    theme: {
      bg: "#FAFAF7",
      surface: "#FFFFFF",
      ink: "#1D1D1A",
      muted: "#55554E",
      gold: "#8C7A4A",
      goldDeep: "#6E5E36",
      burgundy: "#6D1A2D",
    },
    ornament: "line",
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
  return relativeLuminance(incoming.bg) < 0.2
    ? toDarkTheme(design.theme)
    : design.theme;
}

/** Name typography per name setting; Arabic is never letterspaced
 *  or uppercased (joining script), it takes the serif setting.
 *  One source for catalogue designs and guest design shapes. */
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
