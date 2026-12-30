import { Cairo, Montserrat } from "next/font/google";

/**
 * One type pair everywhere (approved identity boards 2026-12-30):
 * Montserrat for Latin, Cairo for Arabic — display and UI in the
 * same voice, huge bold + thin headlines, calm body. Script/serif
 * (Great Vibes / Cormorant / Amiri, Fontsource in globals.css)
 * survive ONLY as guest-name/seal voices inside invitations.
 * next/font downloads at build time and self-hosts from our
 * origin, so CSP font-src 'self' holds and no guest phone ever
 * calls a font CDN. Both SIL OFL 1.1.
 */
export const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
  fallback: ["system-ui", "sans-serif"],
});

export const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-cairo",
  fallback: ["system-ui", "sans-serif"],
});
