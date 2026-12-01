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
          DEFAULT: "#FAF6EF",
          deep: "#F3EDE0",
          card: "#FFFDF8",
        },
        walnut: {
          DEFAULT: "#3B2A1E",
          dark: "#2A1D13",
          soft: "#6B543F",
        },
        gold: {
          DEFAULT: "#C9A227",
          deep: "#B08D3C",
          light: "#E7C873",
          pale: "#F5E9C8",
        },
        burgundy: {
          DEFAULT: "#6D1A2D",
          deep: "#521220",
        },
      },
      fontFamily: {
        // One script for names + one serif for wording (best practice:
        // max 2–3 fonts, letterspaced caps for headings).
        script: ["var(--font-script)", "cursive"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        arabic: ["var(--font-arabic)", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
