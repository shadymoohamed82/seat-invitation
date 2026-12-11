/**
 * Organizer identity — pure helpers (Phase 4, Direction 1+2, O4).
 *
 * CANONICAL HOME (step 1, feature boundaries): this file lives in
 * src/lib/shared/. It was the organizer pilot's identity.ts, promoted
 * because shared code (design-tokens, the guest + settings components)
 * AND the organizer feature's own modules both need these pure
 * helpers — and the boundary checker forbids feature siblings from
 * importing each other's values, so a leaf two feature modules need
 * lives in shared, not in the feature. The organizer feature's public
 * index re-exports every name below unchanged, so "@/features/organizer"
 * keeps working as the feature's public surface; import from shared
 * only when the importer cannot import the feature (shared code).
 *
 * Client-safe: no node imports, no database — the /home profile
 * section, the profile editor and the invitation-header preview all
 * share these, so a name shown in one place reads the same in the
 * others. Anything that touches the database lives in
 * src/lib/organizer-profiles.ts, never here.
 *
 * LANGUAGE FALLBACK (proposal §2b, decision D5-as-revised is about
 * colour; the name rule is §2b): names are host-typed data in two
 * scripts. Show the one matching the current language; fall back to
 * the other AS TYPED — never auto-transliterate, never
 * machine-translate a brand name. The resolver says whether it fell
 * back, so the UI can say so ("Arabic name not set — guests in
 * Arabic will see the English name") instead of silently showing
 * the other script.
 *
 * MONOGRAM: the mark when there is no usable logo — the first
 * character of the organizer name in the current language's script
 * (same derivation as the invitation seal: the event name's first
 * character, InviteScreen.tsx), rendered in the existing gold seal
 * style. A missing/unusable logo degrades to this, never to a
 * broken image or an empty circle.
 *
 * BRAND COLOUR (decision D5 as REVISED by Shady): ONE colour only,
 * allowed as a controlled accent taking gold's place in the same
 * spots (headings, buttons, details), with a contrast check on
 * black. The cinematic structure (black, typography, layout) stays
 * the product's. The check is WCAG relative luminance against
 * black; 4.5:1 is the AA bar for text. Gold #C9A227 scores ~8.7.
 */

/** The two UI languages. Kept as a local union so this module stays import-free. */
export type ProfileLang = "en" | "ar";

export const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
export const LATIN_LETTERS_RE = /[A-Za-z]/;

export function containsArabicScript(v: string): boolean {
  return ARABIC_SCRIPT_RE.test(v);
}

export function containsLatinLetters(v: string): boolean {
  return LATIN_LETTERS_RE.test(v);
}

/** A resolved name: the value to show, and whether it fell back to the other script. */
export interface ResolvedName {
  value: string | null;
  /** True when the shown value is the other script's, as typed. */
  fallback: boolean;
}

/**
 * One script pair, resolved for a language: the matching script,
 * else the other as typed (fallback: true), else null.
 */
export function resolveName(
  en: string | null | undefined,
  ar: string | null | undefined,
  lang: ProfileLang,
): ResolvedName {
  const own = lang === "en" ? en : ar;
  const other = lang === "en" ? ar : en;
  if (own) return { value: own, fallback: false };
  if (other) return { value: other, fallback: true };
  return { value: null, fallback: false };
}

/** The name fields a resolver needs — the profile shape, minus storage. */
export interface OrganizerNameFields {
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
}

/**
 * The display name for a language. The display name wins; the
 * organization name is the next fallback (in-language first, then
 * the other script) — a host who only entered an organization still
 * gets a name on the host line, and the fallback flag still tells
 * the UI when the shown value is the other script.
 */
export function resolveDisplayName(
  p: OrganizerNameFields,
  lang: ProfileLang,
): ResolvedName {
  const display = resolveName(p.displayName, p.displayNameAr, lang);
  if (display.value) return display;
  return resolveName(p.organizationName, p.organizationNameAr, lang);
}

/** The organization name for a language (same fallback rule). */
export function resolveOrganizationName(
  p: OrganizerNameFields,
  lang: ProfileLang,
): ResolvedName {
  return resolveName(p.organizationName, p.organizationNameAr, lang);
}

/**
 * The monogram letter for a language: the first grapheme of the
 * resolved display name, upper-cased for Latin (the seal's
 * `charAt(0).toUpperCase()` derivation, but grapheme-safe so an
 * astral character does not split). Null when no name exists at all.
 */
export function organizerMonogram(
  p: OrganizerNameFields,
  lang: ProfileLang,
): string | null {
  const name = resolveDisplayName(p, lang).value;
  if (!name) return null;
  const first = Array.from(name)[0];
  if (!first) return null;
  return first.toUpperCase();
}

/** The contrast bar for a brand accent on black (WCAG AA for text). */
export const ACCENT_MIN_CONTRAST_ON_BLACK = 4.5;

/** WCAG relative luminance of a #RRGGBB colour. */
export function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const linear = (c: number): number =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * The WCAG contrast ratio of a #RRGGBB accent against black,
 * rounded to one decimal. Black scores 1.0, white 21.0, gold
 * #C9A227 ~8.7.
 */
export function accentContrastOnBlack(hex: string): number {
  const ratio = (relativeLuminance(hex) + 0.05) / 0.05;
  return Math.round(ratio * 10) / 10;
}

/** True when the accent is readable on black (the D5 gate). */
export function accentPassesContrast(hex: string): boolean {
  return accentContrastOnBlack(hex) >= ACCENT_MIN_CONTRAST_ON_BLACK;
}
