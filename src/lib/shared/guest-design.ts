/**
 * Guest design identity — pure leaf (client-safe), S3 step 4.
 *
 * The look a guest actually opens: theme tokens + shape (ritual,
 * layout, motif, name setting, seal, ground tone) and nothing
 * else. No pattern id, no price, no lock, no internal copy ever
 * crosses to a guest surface in this shape. The server builds it
 * from an allowlisted pattern or the catalogue (invitation-design
 * core); clients only dress the ceremony with it.
 *
 * Waheed, visible: measured 60-30-10 from the pattern tokens,
 * names the one distinct element (nameStyle), one next step
 * unchanged, calm formal restraint on the wedding face.
 */
import {
  eyebrowGold,
  relativeLuminance,
  toDarkTheme,
  type VenueTheme,
} from "@/lib/types";
import {
  isWeddingDesignId,
  resolveWeddingDesign,
  type WeddingDesignId,
} from "./wedding-design";

export interface GuestDesignShape {
  ritual: string;
  layout: string;
  motif: string;
  nameStyle: "script" | "serif" | "modern";
  seal: "round" | "square";
  groundTone: "light" | "dark";
}

export interface GuestDesign {
  theme: VenueTheme;
  shape: GuestDesignShape;
}

/**
 * Catalogue shape per design id — mirrors the catalogue patterns
 * in agent-design.ts (pinned against them in tests so the two
 * can never drift apart silently).
 */
const CATALOGUE_SHAPES: Record<WeddingDesignId, GuestDesignShape> = {
  "arch-ivory": {
    ritual: "tap-the-seal", layout: "centered-arch", motif: "arch",
    nameStyle: "script", seal: "round", groundTone: "light",
  },
  "garden-dusk": {
    ritual: "scroll-letter", layout: "letter-column", motif: "botanical",
    nameStyle: "serif", seal: "round", groundTone: "light",
  },
  "quiet-line": {
    ritual: "editorial-open", layout: "editorial-grid", motif: "line",
    nameStyle: "modern", seal: "square", groundTone: "light",
  },
  "winter-arch": {
    ritual: "night-reveal", layout: "night-arch", motif: "winter",
    nameStyle: "script", seal: "round", groundTone: "dark",
  },
};

/** The catalogue look for a chosen design id; null = never chosen,
 *  the house look stands exactly as before. */
export function catalogueGuestDesign(
  designId: string | null | undefined,
): GuestDesign | null {
  if (!isWeddingDesignId(designId)) return null;
  return {
    theme: { ...resolveWeddingDesign(designId).theme },
    shape: { ...CATALOGUE_SHAPES[designId] },
  };
}

/**
 * The theme a guest surface renders the design with. A dark
 * pattern (midnight foil, winter night) is exact in both modes —
 * the night is the design. A light pattern follows the viewer's
 * dark choice through the same derivation catalogue designs use,
 * keeping its hues.
 */
export function guestDesignThemeFor(
  design: GuestDesign,
  incoming: VenueTheme,
): VenueTheme {
  // Invite35: a night world carries its night in the theme itself
  // (Kosha velvet bg is dark although its catalogue shape still
  // says groundTone "light" — that shape is pinned to the agent
  // catalogue). Dark ground = exact in both modes, like Winter.
  if (design.shape.groundTone === "dark") return design.theme;
  if (relativeLuminance(design.theme.bg) < 0.2) return design.theme;
  return relativeLuminance(incoming.bg) < 0.2
    ? toDarkTheme(design.theme)
    : design.theme;
}

/** Font voice only (ceremony surfaces own their name size):
 *  script / serif / modern setting for the one distinct element. */
export function guestDesignNameFontClass(
  nameStyle: GuestDesignShape["nameStyle"],
  lang: "en" | "ar",
): string {
  if (nameStyle === "script") return "font-script";
  if (nameStyle === "serif") return "font-serif font-medium";
  return lang === "ar"
    ? "font-serif font-semibold"
    : "font-serif font-semibold uppercase tracking-[0.14em]";
}

/** Occasion-ceremony palette from a design theme: card ground is
 *  the design surface, accent text is AA-derived on that surface.
 *  One mapping for card + sections so they can never disagree. */
export function occasionPaletteForDesign(design: GuestDesign): {
  ground: string; ink: string; muted: string;
  accent: string; accentText: string; soft: string;
} {
  const t = design.theme;
  return {
    ground: t.surface,
    ink: t.ink,
    muted: t.muted,
    accent: t.gold,
    accentText: eyebrowGold({ ...t, bg: t.surface }),
    soft: t.bg,
  };
}
