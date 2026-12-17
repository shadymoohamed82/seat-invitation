"use client";

/**
 * Wedding-film ornaments + envelope skeleton (agentic8 slice D;
 * extracted verbatim from WeddingFilmSection for the file-size
 * ratchet). WeddingFilmSection re-exports EnvelopeSkeleton, so
 * the public surface is unchanged; no import cycle (this module
 * imports only the theme type and the film stylesheet).
 */
import React from "react";
import type { VenueTheme } from "@/lib/types";
import styles from "./wedding-film.module.css";

/** Garden Dusk sprigs: two own-SVG leaf stems. */
export function BotanicalSprigs({ colour }: { colour: string }) {
  return (
    <svg aria-hidden viewBox="0 0 220 28" className="relative z-10 mx-auto mt-2 h-7 w-52" fill="none" stroke={colour} strokeWidth="1.4">
      <path d="M8 24 Q60 6 104 20 M212 24 Q160 6 116 20" opacity="0.8" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <path d={`M${30 + i * 20} ${19 - i * 2} q-4 -11 -13 -13 q2 10 13 13`} />
          <path d={`M${190 - i * 20} ${19 - i * 2} q4 -11 13 -13 q-2 10 -13 13`} />
        </g>
      ))}
      <circle cx="110" cy="20" r="2.4" fill={colour} stroke="none" />
    </svg>
  );
}

/**
 * While the film fetch settles, a wedding guest sees the sealed
 * envelope's shape — never a blank page with a lost-link line.
 * Same arch, same seal position, no words that could be wrong.
 */
export function EnvelopeSkeleton({ theme }: { theme: VenueTheme }) {
  return (
    <div
      aria-busy="true"
      data-envelope-skeleton
      className={`${styles.envelope} mx-auto mt-10 flex min-h-[420px] w-full max-w-sm flex-col items-center justify-center rounded-md border px-6 shadow-sm`}
      style={
        {
          borderColor: `${theme.gold}59`,
          background: theme.surface,
          color: theme.ink,
          "--film-gold": theme.gold,
          "--film-line": `${theme.gold}73`,
        } as React.CSSProperties
      }
    >
      <span aria-hidden className={styles.flap} />
      <span
        aria-hidden
        className="flex h-16 w-16 items-center justify-center rounded-full text-base shadow-md"
        style={{ background: theme.gold, color: theme.bg }}
      >
        ◆
      </span>
    </div>
  );
}
