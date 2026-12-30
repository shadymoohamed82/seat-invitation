import type { Config } from "tailwindcss";

/**
 * Design tokens — the approved venue identity.
 * 60-30-10: warm ivory (60%) / dark walnut wood (30%) / champagne gold (10%).
 * The identity follows the venue: each venue carries its own theme object
 * (see src/lib/venues.ts) and the pages apply it through CSS variables.
 * These Tailwind values are the default (The Grand Hall) theme.
 */
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ivory: {
          DEFAULT: "var(--brand-paper)",
          deep: "var(--paper-deep)",
          card: "var(--paper-card)",
        },
        walnut: {
          DEFAULT: "var(--walnut)",
          dark: "var(--brand-ink)",
          soft: "var(--walnut-soft)",
        },
        gold: {
          DEFAULT: "var(--brand-gold)",
          deep: "var(--gold-deep)",
          light: "var(--foil-3)",
          pale: "var(--gold-pale)",
        },
        burgundy: {
          DEFAULT: "var(--burgundy-solid)",
          deep: "var(--burgundy-deep)",
        },
      },
      fontFamily: {
        // One script for names + one serif for wording (best practice:
        // max 2–3 fonts, letterspaced caps for headings).
        script: ["var(--font-script)", "cursive"],
        serif: ["var(--font-display-en)", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        arabic: ["var(--font-arabic)", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
