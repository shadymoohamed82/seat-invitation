"use client";

/**
 * Wedding ceremony quiet chapters (Invite35 worlds): the
 * good-to-know details (doors/dress/parking/children, only what
 * the couple typed), our story, the countdown as one quiet
 * line, and the resealed closing keepsake. Chapter titles speak
 * the world's display voice; facts stay Manrope/Plex at AA.
 * Absent data stays a clean absence, never a ghost shell.
 */
import { useEffect, useState, type HTMLAttributes } from "react";
import { SansDigits } from "@/components/ui";
import type { Dict } from "@/lib/i18n-client";
import { formatDaysToGo } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import { sealInitials } from "@/components/wedding-film/film-sections";
import { countdownTilesParts, type WeddingWorldId } from "./ceremony-logic";
import { WorldDivider } from "./wedding-worlds";
import styles from "./wedding-ceremony.module.css";

export interface CeremonyNightDetails {
  doorsTime?: string;
  dress?: string;
  parking?: string;
  children?: string;
}

export function CeremonyDetails({
  rich, theme, gold, dict, lang, order = 90, tapProps,
}: {
  rich?: CeremonyNightDetails;
  theme: VenueTheme;
  gold: string;
  dict: Dict;
  lang?: string;
  order?: number;
  /** Preview tap-to-edit (editor label reused, no new keys). */
  tapProps?: HTMLAttributes<HTMLElement>;
}) {
  const dtClass = `text-xs font-bold ${lang === "ar" ? "" : "uppercase tracking-wide"}`;
  if (!(rich?.doorsTime || rich?.dress || rich?.parking || rich?.children)) {
    return null;
  }
  const rows: Array<[string, string]> = [
    ...(rich?.doorsTime ? [[dict.filmDoorsTime, rich.doorsTime] as [string, string]] : []),
    ...(rich?.dress ? [[dict.filmDress, rich.dress] as [string, string]] : []),
    ...(rich?.parking ? [[dict.filmParking, rich.parking] as [string, string]] : []),
    ...(rich?.children ? [[dict.filmChildren, rich.children] as [string, string]] : []),
  ];
  return (
    <section data-reveal data-part="section" data-chapter="details"
      className={`${styles.sectionFrame} ${styles.paper} mt-6 ${tapProps ? "cursor-pointer" : ""}`}
      style={{ order, backgroundColor: theme.surface }}
      aria-label={tapProps ? dict.editorSectionDetails : dict.ceremonyDetails} {...tapProps}>
      <h2 className={styles.chapterTitle}>{dict.ceremonyDetails}</h2>
      <dl className="relative z-[2] mx-auto mt-6 max-w-sm space-y-3 text-start">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4">
            <dt className={dtClass} style={{ color: gold }}>{label}</dt>
            <dd dir="auto" className={`${styles.factText} break-words font-semibold`}>
              <SansDigits text={value} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Gifts: the couple's own words, same chapter grammar as every
 *  occasion. Absent words = absent chapter, never a ghost. */
export function CeremonyGifts({
  gifts, order, theme, dict, tapProps,
}: {
  gifts: string;
  order: number;
  theme: VenueTheme;
  dict: Dict;
  tapProps?: HTMLAttributes<HTMLElement>;
}) {
  return (
    <section data-reveal data-part="section" data-chapter="gifts"
      className={`${styles.sectionFrame} ${styles.paper} mt-6 ${tapProps ? "cursor-pointer" : ""}`}
      style={{ order, backgroundColor: theme.surface }}
      aria-label={tapProps ? dict.editorSectionGifts : dict.filmGifts} {...tapProps}>
      <h2 className={styles.chapterTitle}>{dict.filmGifts}</h2>
      <p dir="auto" className={`${styles.factText} relative z-[2] mx-auto mt-5 max-w-sm`}>
        {gifts}
      </p>
    </section>
  );
}

export function CeremonyStory({
  story, order, theme, gold, dict, preview, tapProps,
}: {
  story: string;
  order: number;
  theme: VenueTheme;
  gold: string;
  dict: Dict;
  preview: boolean;
  tapProps: HTMLAttributes<HTMLElement>;
}) {
  return (
    <section data-reveal data-part="section" data-chapter="story"
      className={`${styles.sectionFrame} ${styles.paper} mt-6 ${preview ? "cursor-pointer" : ""}`}
      style={{ order, backgroundColor: theme.surface }}
      aria-label={preview ? dict.designEditStory : dict.filmOurStory} {...tapProps}>
      <h2 className={styles.chapterTitle}>{dict.filmOurStory}</h2>
      <p dir="auto" className={`${styles.factText} relative z-[2] mx-auto mt-5 max-w-sm`}>
        {story}
      </p>
      <span aria-hidden className="mt-5 block text-xs" style={{ color: gold }}>◆</span>
    </section>
  );
}

/**
 * Countdown as world furniture (Product41: three calm tiles in
 * the world's own frame — the grey one-liner read as leftover
 * chrome). Ticks on the minute flip only; role=timer announces
 * days-to-go, never a per-second chatter.
 */
export function CeremonyCountdownTiles({
  eventDate, dict, lang,
}: {
  eventDate: string;
  dict: Dict;
  lang: "en" | "ar";
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      setNow(new Date());
      const diff = Date.parse(eventDate) - Date.now();
      if (Number.isFinite(diff) && diff > 0 && !document.hidden) {
        timer = setTimeout(tick, (diff % 60_000) + 1);
      }
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [eventDate]);
  const parts = countdownTilesParts(eventDate, now);
  if (!parts) return null;
  const num = (n: number) =>
    n.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", {
      minimumIntegerDigits: 2, useGrouping: false,
    });
  const cells: Array<[number, string]> = [
    [parts.days, dict.filmCountdownDays],
    [parts.hours, dict.filmCountdownHours],
    [parts.minutes, dict.filmCountdownMinutes],
  ];
  return (
    <p className={styles.countdownTiles} role="timer"
      aria-label={formatDaysToGo(parts.days, lang)}>
      {cells.map(([value, label]) => (
        <span key={label} className={styles.countdownCell}>
          <b>{num(value)}</b>
          <span>{label}</span>
        </span>
      ))}
    </p>
  );
}

/**
 * Resealed closing: the invitation ends as a keepsake — seal,
 * world divider, warm words. No new action competes with the
 * reply the guest already met.
 */
export function CeremonyClosing({
  world, eventName, dict, theme,
}: {
  world: WeddingWorldId;
  eventName: string;
  dict: Dict;
  theme: VenueTheme;
}) {
  return (
    <div data-part="closing"
      className={`${styles.closing} ${styles.sectionFrame} ${styles.paper} mt-6 flex flex-col items-center gap-4`}
      style={{ order: 98, backgroundColor: theme.surface, color: theme.ink }}>
              <span aria-hidden className={styles.heroSeal}>
          <span className={`${styles.sealInitials} font-serif text-base font-bold`}>
            {sealInitials(eventName)}
          </span>
        </span>
      <WorldDivider world={world} />
      <p className={styles.factText} style={{ color: theme.muted }}>
        {dict.ceremonyClosingWarmth}
      </p>
    </div>
  );
}
