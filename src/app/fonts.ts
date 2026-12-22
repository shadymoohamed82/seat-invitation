import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";

/**
 * Shared UI sans (visual-system spec §4.1, 2026-12-22): Inter for
 * Latin, IBM Plex Sans Arabic for Arabic — one bilingual system,
 * professional/door worlds use only these. Both SIL OFL 1.1 (free,
 * commercial, embeddable). next/font downloads at build time and
 * self-hosts from our origin, so CSP font-src 'self' holds and no
 * guest phone ever calls a font CDN. Display voices (Cormorant /
 * Great Vibes / Amiri / Cairo-birthday) stay Fontsource in
 * globals.css — worlds differ by voice, UI stays one calm system.
 * Inter is variable (one file, every weight); Plex Arabic ships
 * static weights, so only the three the UI actually uses
 * (font-medium has zero call sites; 500 would preload unused).
 */
export const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  fallback: ["system-ui", "sans-serif"],
});

export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "600", "700"],
  display: "swap",
  variable: "--font-plex-arabic",
  fallback: ["system-ui", "sans-serif"],
});
