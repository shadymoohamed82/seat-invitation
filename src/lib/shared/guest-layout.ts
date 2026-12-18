/**
 * Per-pattern guest layout composition — pure leaf (client-safe), S6.
 *
 * S3 carried shape.layout to guests; no surface read it, so every
 * pattern opened in the same composition, recoloured — the exact
 * same-shape failure Shady named 2026-12-15. This leaf maps each
 * layout to its composition axes (alignment, seal placement, cover,
 * photo treatment, frame, divider, section rhythm, name scale);
 * pattern-layout.module.css turns the axes into the actual guest
 * composition. Every pair of layouts differs on at least four
 * axes (pinned in tests) — difference is structural, never colour.
 *
 * House law: no design chosen, or a layout this build does not
 * know, resolves to null and the house composition stands exactly
 * as before (theme/nameStyle still dress it). No pattern id, no
 * price, no lock ever crosses in this shape.
 */
import type { GuestDesign } from "./guest-design";

export const GUEST_LAYOUTS = [
  "centered-arch",
  "letter-column",
  "editorial-grid",
  "night-arch",
  "split-arch",
  "full-bleed-names",
  "manuscript-column",
  "framed-card",
] as const;

export type GuestLayout = (typeof GUEST_LAYOUTS)[number];

export interface GuestComposition {
  layout: GuestLayout;
  /** Where the words sit: centred ceremony or start-edge letter. */
  align: "center" | "start";
  /** Where the seal lands on the sealed object. */
  seal: "center" | "start" | "end" | "center-small" | "center-large";
  /** Sealed cover treatment (photo veil / band / sliver). */
  cover: "arch" | "letter" | "band" | "tall" | "photo" | "sliver"
    | "ruled" | "salon";
  /** Open hero photo treatment. */
  photo: "arch" | "rect" | "square" | "arch-frame" | "window"
    | "foil" | "margin" | "oval";
  /** Card frame grammar. */
  frame: "arch" | "soft" | "hairline" | "night" | "window"
    | "foil" | "ruled" | "double";
  /** Divider between names and date / above sections. */
  divider: "diamond" | "sprig" | "line" | "star" | "arch"
    | "foil-line" | "marginalia" | "double-diamond";
  /** Section card rhythm below the hero. */
  section: "arch" | "letter" | "hairline" | "night" | "window"
    | "foil" | "manuscript" | "salon";
  /** Name scale — the one distinct element, sized per world. */
  nameScale: "house" | "letter" | "editorial" | "night" | "split"
    | "bleed" | "manuscript" | "salon";
}

const COMPOSITIONS: Record<GuestLayout, Omit<GuestComposition, "layout">> = {
  // The house composition itself — reference, byte-stable.
  "centered-arch": {
    align: "center", seal: "center", cover: "arch", photo: "arch",
    frame: "arch", divider: "diamond", section: "arch",
    nameScale: "house",
  },
  "letter-column": {
    align: "start", seal: "start", cover: "letter", photo: "rect",
    frame: "soft", divider: "sprig", section: "letter",
    nameScale: "letter",
  },
  "editorial-grid": {
    align: "start", seal: "start", cover: "band", photo: "square",
    frame: "hairline", divider: "line", section: "hairline",
    nameScale: "editorial",
  },
  "night-arch": {
    align: "center", seal: "center-large", cover: "tall",
    photo: "arch-frame", frame: "night", divider: "star",
    section: "night", nameScale: "night",
  },
  "split-arch": {
    align: "start", seal: "end", cover: "photo", photo: "window",
    frame: "window", divider: "arch", section: "window",
    nameScale: "split",
  },
  "full-bleed-names": {
    align: "center", seal: "center-small", cover: "sliver",
    photo: "foil", frame: "foil", divider: "foil-line",
    section: "foil", nameScale: "bleed",
  },
  "manuscript-column": {
    align: "start", seal: "start", cover: "ruled", photo: "margin",
    frame: "ruled", divider: "marginalia", section: "manuscript",
    nameScale: "manuscript",
  },
  "framed-card": {
    align: "center", seal: "center", cover: "salon", photo: "oval",
    frame: "double", divider: "double-diamond", section: "salon",
    nameScale: "salon",
  },
};

/** Composition axes for a known layout (tests + direction cards). */
export function compositionAxes(
  layout: GuestLayout,
): Omit<GuestComposition, "layout"> {
  return { ...COMPOSITIONS[layout] };
}

/**
 * The composition a guest design opens in; null = house look
 * (no design chosen, or a layout from a newer build — the theme
 * and name setting still apply, composition falls back safely).
 */
export function guestCompositionFor(
  design: GuestDesign | null | undefined,
): GuestComposition | null {
  const layout = design?.shape.layout;
  if (!layout || !(GUEST_LAYOUTS as readonly string[]).includes(layout)) {
    return null;
  }
  const known = layout as GuestLayout;
  return { layout: known, ...COMPOSITIONS[known] };
}
